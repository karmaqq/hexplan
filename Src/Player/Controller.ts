import { tools } from '../Tools';
import * as THREE from 'three';
import { cursorLockAge, cursorMode, cursorUnclaimed } from '../UI/UI';
import { BOOTS_SPEED, CONFIG, CROUCH_RATIO, DEFAULT_CONFIG, POOL_DEPTH, basinExtent, game, noiseBasinHeight, poolAt, type WorldState } from '../Core/World';
import { LADDER_PART, findLadder, ladderPath, ladderTime, orientedPush, orientedTouches, type Box, type Ladder, type NoiseLevel, type Point, type RestSpot } from '../Rooms/RoomCore';
import type { WallSegment } from '../Rooms/RoomCore';
import type { SoundSystem, Surface } from '../Core/Audio';
import { CharacterModel, type Gesture, type LandingPose } from './Character';
import { SealSequence } from './Inventory';

export const ACTION_KEYS = {
  interact: 'KeyE',
  lamp: 'KeyF',
  headset: 'KeyQ',
  drop: 'KeyG',
};

export type Action = keyof typeof ACTION_KEYS;
export type Bindings = Record<Action, string>;

const FIXED_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyH', 'KeyV', 'KeyM']);
const actions = Object.keys(ACTION_KEYS) as Action[];
let bindings: Bindings = { ...ACTION_KEYS };

export function canBind(code: string): boolean {
  return /^Key[A-Z]$/.test(code) && !FIXED_KEYS.has(code);
}

export function getBindings(): Bindings {
  return { ...bindings };
}

export function loadBindings(value: unknown): void {
  const saved = value as Partial<Bindings> | null;
  const next = { ...ACTION_KEYS };
  for (const action of actions) {
    const code = saved?.[action];
    if (typeof code === 'string' && canBind(code)) next[action] = code;
  }
  bindings = new Set(Object.values(next)).size === actions.length ? next : { ...ACTION_KEYS };
}

export function bindAction(action: Action, code: string): boolean {
  if (!canBind(code)) return false;
  const other = actions.find(key => key !== action && bindings[key] === code);
  if (other) bindings[other] = bindings[action];
  bindings[action] = code;
  return true;
}

export const actionCode = (action: Action): string => bindings[action];
export const actionLabel = (action: Action): string => actionCode(action).slice(3);
export const matchesAction = (event: KeyboardEvent, action: Action): boolean =>
  event.code === actionCode(action) && !event.ctrlKey && !event.altKey && !event.metaKey;

const MODEL_HEIGHT = 1.85;
const NAME_LIFT = 0.8;
const FIRST_PITCH_LIMIT = Math.PI / 2 - 0.12;
const CAMERA_RADIUS = 0.18;
const CAMERA_STEP = 0.08;
const CAMERA_RETURN = 6;
const HIDE_BODY_DISTANCE = 0.9;
const FOLLOW_SNAP = 4;
const FOLLOW_MAX_LAG = 1.4;
const CAMERA_FLOOR = 0.25;
const CAMERA_CEILING = 0.3;
const AIM_RANGE = 40;
const UV_POWER = 4;
const LAMP_YAW_LIMIT = 1.1;
const LAMP_PITCH_LIMIT = 1.4;
const FACE_TIME = 0.45;
const REST_PITCH_MIN = 0.05;
const REST_PITCH_MAX = 1.5;
type KeyState = Record<string, boolean>;

abstract class PlayerCamera {
  readonly group: THREE.Group;

  get carryAnchor(): THREE.Group {
    return this.model.carryAnchor;
  }

  get handAnchor(): THREE.Group {
    return this.model.handAnchor;
  }
  readonly camera: THREE.PerspectiveCamera;
  readonly domElement: HTMLElement;
  readonly world: WorldState;
  currentRoomId = CONFIG.player.spawnRoom;
  yaw = Math.atan2(Math.cos(Math.PI / 6), Math.sin(Math.PI / 6));
  pitch = -0.22;
  mode: "third" | "first" = "third";
  protected viewBeforePassage: "third" | "first" | null = null;

  passageView(active: boolean): void {
    if (active) {
      this.viewBeforePassage ??= this.mode;
      this.mode = "first";
    } else if (this.viewBeforePassage !== null) {
      this.mode = this.viewBeforePassage;
      this.viewBeforePassage = null;
    }
  }
  uvEnabled = false;
  protected moveHeading: number | null = null;
  protected focusHeading = 0;
  protected focusTime = 0;
  protected readonly lampAim = new THREE.Vector3();
  protected viewYaw = 0;
  protected viewPitch = 0;
  protected lastMode: "third" | "first" = "third";
  protected readonly prevPos = new THREE.Vector3();
  protected uvLevel = 0;
  protected uvTime = 0;
  protected uvWasOn = false;
  protected armWeight = 0;

  get lampReady(): boolean {
    return (
      this.holding === "uvLamp" && (this.armWeight > 0.7 || this.swimTime > 0)
    );
  }

  get lampRaise(): number {
    return this.armWeight;
  }

  get headAnchor(): THREE.Group {
    return this.model.headAnchor;
  }
  protected station: { x: number; z: number; faceX: number; faceZ: number; time: number; walk: number; floorOnly: boolean; arrive?: () => void } | null = null;
  stunned = false;
  cine = false;
  sit = 0;
  daze = 0;
  mauled = false;
  protected resting: RestSpot | null = null;
  protected prop: THREE.Object3D | null = null;

  get isResting(): boolean {
    return this.resting !== null;
  }

  get body(): THREE.Object3D {
    return this.model.root;
  }
  lamp: THREE.Object3D | null = null;
  readonly aimPoint = new THREE.Vector3();
  readonly aimNdc = new THREE.Vector2();
  protected readonly raycaster = new THREE.Raycaster();
  protected viewDistance = CONFIG.player.cameraDistance;
  readonly uvOrigin = new THREE.Vector3();
  readonly uvDirection = new THREE.Vector3(0, 0, 1);
  readonly audioMotion = { speed: 0, fallSpeed: 0, uv: false };
  readonly noise = { level: 0 as NoiseLevel, impact: false, air: false };
  protected bang = false;
  protected sneaking = false;
  protected leadFoot: 0 | 1 = 0;
  protected swimTime = 0;
  holding: string | null = null;
  onDeath: (() => void) | null = null;
  protected hover = 0;
  protected hoverTarget = 0;
  protected sound: SoundSystem | null = null;
  protected wasCrouched = false;
  protected wasSprinting = false;
  protected readonly keys: KeyState = {};
  protected pointerLocked = false;
  protected collisionSegments: WallSegment[] = [];
  protected model!: CharacterModel;
  protected nameSprite!: THREE.Sprite;
  protected readonly uvLight: THREE.SpotLight;
  protected turnRate = 0;
  protected readonly velocity = new THREE.Vector3();
  protected obstacles: Box[] = [];
  velocityY = 0;
  protected grounded = true;
  protected crouch = 0;
  protected landing = 0;
  protected down = 0;
  protected downTime: number | null = null;
  protected readonly pivot = new THREE.Vector3();
  protected zoom = 1;

  protected climb: {
    start: Point;
    ladder: Ladder;
    t: number;
    dir: number;
  } | null = null;
  protected ladders: readonly Ladder[] = [];
  protected readonly aimTargets: THREE.Object3D[] = [];
  protected aimRefresh = 0;
  protected aimTimer = 0;
  protected aimFrame = 0;
  protected aimRoots: readonly THREE.Object3D[] = [];
  protected aimRoom = -1;
  protected readonly aimHeadPoint = new THREE.Vector3();
  protected readonly tmpForward = new THREE.Vector3();
  protected readonly tmpRight = new THREE.Vector3();
  protected readonly tmpMove = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    world: WorldState,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;

    this.group = new THREE.Group();
    this.group.name = "player";

    this.uvLight = new THREE.SpotLight(CONFIG.player.uvColor, 0);
    this.uvLight.penumbra = 0.6;
    this.uvLight.decay = 1.5;
    this.group.add(this.uvLight, this.uvLight.target);
  }

  recolor(): void {
    const { bodyColor, accentColor, visorColor } = CONFIG.player;
    this.model?.recolor({ body: bodyColor, accent: accentColor, visor: visorColor });
  }

  refreshAppearance(): void {
    if (this.model) {
      this.group.remove(this.model.root, this.nameSprite);
      this.model.dispose();
      this.nameSprite.material.map?.dispose();
      this.nameSprite.material.dispose();
    }
    const { player } = CONFIG;
    const scale = player.height / MODEL_HEIGHT;

    this.model = new CharacterModel({
      body: player.bodyColor,
      accent: player.accentColor,
      visor: player.visorColor,
    });
    this.model.root.scale.setScalar(scale);

    this.nameSprite = this.createNameSprite(player.name);
    this.nameSprite.position.set(0, player.height + 0.35, 0);
    this.group.add(this.model.root, this.nameSprite);
  }

  faceTowards(x: number, z: number): void {
    const dx = x - this.group.position.x;
    const dz = z - this.group.position.z;
    if (Math.hypot(dx, dz) < 0.15) return;
    this.focusHeading = Math.atan2(dx, dz);
    this.focusTime = FACE_TIME;
  }

  protected lampTarget(from: THREE.Vector3): THREE.Vector3 {
    const dx = this.aimPoint.x - from.x;
    const dz = this.aimPoint.z - from.z;
    const bodyYaw = this.group.rotation.y;
    const offset = Math.atan2(dx, dz) - bodyYaw;
    const relative = Math.atan2(Math.sin(offset), Math.cos(offset));
    const weight = 1 - THREE.MathUtils.smoothstep(Math.abs(relative), LAMP_YAW_LIMIT, Math.PI * 0.65);
    const yaw = bodyYaw + THREE.MathUtils.clamp(relative, -LAMP_YAW_LIMIT, LAMP_YAW_LIMIT) * weight;
    const pitch = THREE.MathUtils.clamp(Math.atan2(this.aimPoint.y - from.y, Math.hypot(dx, dz)), -LAMP_PITCH_LIMIT, LAMP_PITCH_LIMIT) * weight;
    const flat = 4 * Math.cos(pitch);
    return this.lampAim.set(from.x + Math.sin(yaw) * flat, from.y + Math.sin(pitch) * 4, from.z + Math.cos(yaw) * flat);
  }

  protected updateBody(dt: number): void {
    this.turnRate = 0;
    if (this.downTime !== null) return;
    if (this.mode === "first" || (__LOCAL__ && tools.ghostActive)) {
      this.group.rotation.y = this.yaw;
      return;
    }
    let target: number | null = null;
    if (this.climb) target = this.climb.ladder.yaw;
    else {
      if (this.moveHeading !== null) this.focusTime = 0;
      target =
        this.moveHeading ?? (this.focusTime > 0 ? this.focusHeading : null);
    }
    this.focusTime = Math.max(0, this.focusTime - dt);
    if (target === null || dt <= 0) return;
    const diff = target - this.group.rotation.y;
    const step =
      Math.atan2(Math.sin(diff), Math.cos(diff)) *
      (1 - Math.exp(-CONFIG.player.turnSpeed * dt));
    this.group.rotation.y += step;
    this.turnRate = step / dt;
  }

  protected updateHead(dt: number): void {
    const { headTurnLimit, headPitchLimit } = CONFIG.player;
    if (this.mode === "first") {
      this.model.aimHead(0, this.pitch, dt);
      return;
    }
    const raw = this.yaw - this.group.rotation.y;
    const diff = Math.atan2(Math.sin(raw), Math.cos(raw));
    const weight =
      1 - THREE.MathUtils.smoothstep(Math.abs(diff), headTurnLimit + 0.4, 2.7);
    const { x, y, z } = this.group.position;
    const flat = Math.hypot(this.aimPoint.x - x, this.aimPoint.z - z);
    const pitch = THREE.MathUtils.clamp(
      Math.atan2(
        this.aimPoint.y - y - CONFIG.player.cameraHeight,
        Math.max(flat, 0.5),
      ),
      -headPitchLimit,
      headPitchLimit,
    );
    this.model.aimHead(
      THREE.MathUtils.clamp(diff, -headTurnLimit, headTurnLimit) * weight,
      pitch * weight,
      dt,
    );
  }


  protected collectAimTargets(): void {
    this.aimTargets.length = 0;
    const roots = this.aimRoots.length > 0 ? this.aimRoots : (this.group.parent ? [this.group.parent] : []);
    const collect = (obj: THREE.Object3D): void => {
      if (obj === this.group || obj === this.camera) return;
      if (obj instanceof THREE.Mesh && obj.visible) this.aimTargets.push(obj);
      for (const child of obj.children) collect(child);
    };
    for (const root of roots) collect(root);
  }

  protected isShown(obj: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
      if (!o.visible) return false;
    }
    return true;
  }

  protected updateAim(dt: number): void {
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.aimNdc, this.camera);
    const ray = this.raycaster.ray;
    const head = this.aimHeadPoint.copy(this.group.position);
    head.y += CONFIG.player.cameraHeight;
    this.raycaster.near = Math.max(0, head.sub(ray.origin).dot(ray.direction));
    this.raycaster.far = AIM_RANGE;

    this.aimRefresh -= dt;
    this.aimTimer -= dt;
    if (this.aimRefresh <= 0 || this.aimTargets.length === 0) {
      this.collectAimTargets();
      this.aimRefresh = 1.5;
    }
    if (this.aimTimer > 0) return;
    this.aimTimer = 1 / 30;
    const hit = this.raycaster
      .intersectObjects(this.aimTargets, false)
      .find((h) => this.isShown(h.object));
    if (hit) this.aimPoint.copy(hit.point);
    else ray.at(AIM_RANGE, this.aimPoint);
  }

  protected updateArm(dt: number): void {
    const want = this.holdStyle() === "lamp" && this.swimTime === 0 ? 1 : 0;
    this.armWeight = THREE.MathUtils.damp(this.armWeight, want, 9, dt);
    this.group.updateMatrixWorld(true);
    const from = this.aimHeadPoint.copy(this.group.position);
    from.y += 1.2;
    const target = this.lampTarget(from);
    const pitch = Math.atan2(target.y - from.y, Math.hypot(target.x - from.x, target.z - from.z));
    const delta = Math.atan2(target.x - from.x, target.z - from.z) - this.group.rotation.y;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.model.aimArm(yaw, pitch, this.armWeight);

    if (!this.lamp || this.mode === "first") return;
    this.lamp.updateWorldMatrix(true, false);
    if (this.armWeight > 0.5) {
      this.lamp.lookAt(
        this.lampTarget(this.lamp.getWorldPosition(this.aimHeadPoint)),
      );
    } else this.lamp.rotation.set(Math.PI / 2, 0, 0);
  }

  protected syncLight(dt: number): void {
    if (this.uvEnabled !== this.uvWasOn) {
      this.uvWasOn = this.uvEnabled;
      this.sound?.lamp(this.uvEnabled);
    }
    this.audioMotion.uv = this.uvEnabled;
    this.uvTime = this.uvEnabled ? this.uvTime + dt : 0;
    this.uvLevel = THREE.MathUtils.damp(
      this.uvLevel,
      this.uvEnabled ? 1 : 0,
      this.uvEnabled ? 9 : 18,
      dt,
    );
    const lamp = this.lamp;
    const flicker =
      this.uvTime < 0.3 && Math.sin(this.uvTime * 90) < 0 ? 0.25 : 1;
    const { player } = CONFIG;
    this.uvLight.color.set(player.uvColor);
    this.uvLight.intensity =
      lamp && this.uvLevel > 0.02
        ? player.glowIntensity *
          UV_POWER *
          player.uvBrightness *
          this.uvLevel *
          flicker
        : 0;
    this.uvLight.angle = player.uvAngle;
    this.uvLight.distance = player.uvRange;
    if (!lamp) return;

    const from = new THREE.Vector3(0, 0, 0.15);
    const to = new THREE.Vector3(0, 0, 4.15);
    if (this.mode === "first") {
      this.camera.getWorldPosition(from);
      this.camera.getWorldDirection(this.uvDirection);
      to.copy(from).addScaledVector(this.uvDirection, 4);
    } else {
      lamp.localToWorld(from);
      lamp.localToWorld(to);
      this.uvDirection.subVectors(to, from).normalize();
    }
    this.uvOrigin.copy(from);
    this.uvLight.position.copy(this.group.worldToLocal(from));
    this.uvLight.target.position.copy(this.group.worldToLocal(to));
  }

  protected createNameSprite(name: string): THREE.Sprite {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    const font = '600 64px "Segoe UI", sans-serif';
    const label = (name.trim() || DEFAULT_CONFIG.player.name).slice(0, 12);
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(label).width) + 96;
    canvas.height = 112;
    ctx.fillStyle = "rgba(10, 18, 28, 0.78)";
    this.roundRect(ctx, 4, 8, canvas.width - 8, 88, 22);
    ctx.fill();
    ctx.fillStyle = "#4fe6ff";
    this.roundRect(ctx, canvas.width / 2 - 24, 92, 48, 8, 4);
    ctx.fill();
    ctx.font = font;
    ctx.fillStyle = "#f2f8fc";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, canvas.width / 2, 52);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    }));
    sprite.renderOrder = 10;
    sprite.scale.set(canvas.width * 0.0027, canvas.height * 0.0027, 1);
    return sprite;
  }

  protected roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  protected clampPitch(): void {
    if (this.resting) {
      const min = this.resting.sit ? -0.6 : REST_PITCH_MIN;
      this.pitch = THREE.MathUtils.clamp(this.pitch, min, REST_PITCH_MAX);
      return;
    }
    const third = this.mode === "third";
    this.pitch = THREE.MathUtils.clamp(
      this.pitch,
      third ? -CONFIG.player.pitchDown : -FIRST_PITCH_LIMIT,
      third ? CONFIG.player.pitchUp : FIRST_PITCH_LIMIT,
    );
  }

  protected holdStyle(): "lamp" | "carry" | "small" | null {
    const item = this.holding;
    if (!item || this.downTime !== null) return null;
    if (item === "uvLamp") return "lamp";
    return ["wood", "bridge", "bag", "gear"].includes(item) ? "carry" : "small";
  }

  protected crouchPose(): number {
    return Math.min(1, Math.max(this.crouch, this.landing));
  }

  setAimRoots(roots: readonly THREE.Object3D[], roomId: number): void {
    if (roomId === this.aimRoom && this.aimRoots === roots) return;
    this.aimRoom = roomId;
    this.aimRoots = roots;
    this.aimRefresh = 0;
  }

  protected circleSegmentPush(
    cx: number,
    cz: number,
    radius: number,
    ax: number,
    az: number,
    bx: number,
    bz: number,
  ): { x: number; z: number } | null {
    const abx = bx - ax;
    const abz = bz - az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq === 0) {
      return null;
    }
    let t = ((cx - ax) * abx + (cz - az) * abz) / abLenSq;
    t = Math.max(0, Math.min(1, t));
    const closestX = ax + abx * t;
    const closestZ = az + abz * t;
    const dx = cx - closestX;
    const dz = cz - closestZ;
    const distSq = dx * dx + dz * dz;
    const minDist = radius + CONFIG.world.wallThickness * 0.58;
    if (distSq >= minDist * minDist) {
      return null;
    }
    const dist = Math.sqrt(distSq) || 0.0001;
    const overlap = minDist - dist;
    return { x: (dx / dist) * overlap, z: (dz / dist) * overlap };
  }

  protected followPivot(goal: THREE.Vector3, dt: number): void {
    const smoothing = Math.min(CONFIG.player.cameraSmoothing, 0.95);
    const y =
      dt === 0
        ? goal.y
        : THREE.MathUtils.lerp(
            this.pivot.y,
            goal.y,
            1 - Math.pow(1 - smoothing, dt * 60),
          );

    const dx = goal.x - this.pivot.x;
    const dz = goal.z - this.pivot.z;
    const dist = Math.hypot(dx, dz);
    const p = CONFIG.player;
    if (
      dt === 0 ||
      this.mode === "first" ||
      !p.freeRoam ||
      dist > FOLLOW_SNAP
    ) {
      this.pivot.set(goal.x, y, goal.z);
      return;
    }
    const scale = Math.min(1, this.viewDistance / 3.4);
    const dead = p.followDeadZone * scale;
    if (dist <= dead) {
      this.pivot.y = y;
      return;
    }
    const lag = Math.min(
      (dist - dead) * Math.exp(-p.followSpeed * dt),
      FOLLOW_MAX_LAG * scale,
    );
    const keep = (dead + lag) / dist;
    let ox = dx * keep;
    let oz = dz * keep;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const excess = -(ox * fx + oz * fz) - this.viewDistance * 0.2;
    if (excess > 0) {
      ox += fx * excess;
      oz += fz * excess;
    }
    this.pivot.set(goal.x - ox, y, goal.z - oz);
  }

  get locked(): boolean {
    return this.cine || this.sit > 0;
  }

  poseCamera(): void {
    this.updateCamera(0);
  }

  protected updateCamera(dt: number): void {
    this.clampPitch();

    const goal = this.group.position.clone();
    goal.y +=
      CONFIG.player.cameraHeight *
      (1 - 0.3 * this.crouchPose() - 0.7 * this.down - 0.45 * this.sit);
    goal.y -= 0.48 * this.hover;
    if (!(__LOCAL__ && tools.ghostActive) && CONFIG.world.showCeiling && (this.currentRoomId === 2 || this.currentRoomId === 6)) {
      goal.y = Math.min(goal.y, CONFIG.world.wallHeight - CAMERA_CEILING);
    }
    this.followPivot(goal, dt);

    const rate = CONFIG.player.lookSmoothing;
    const k =
      dt === 0 || this.mode === "first" || rate <= 0
        ? 1
        : 1 - Math.exp(-rate * dt);
    this.viewYaw += (this.yaw - this.viewYaw) * k;
    this.viewPitch += (this.pitch - this.viewPitch) * k;

    const look = new THREE.Vector3(
      Math.sin(this.viewYaw) * Math.cos(this.viewPitch),
      Math.sin(this.viewPitch),
      Math.cos(this.viewYaw) * Math.cos(this.viewPitch),
    );

    if (this.mode === "first") {
      this.camera.position.copy(goal);
      this.camera.lookAt(goal.add(look));
      this.setBodyVisible(false);
      return;
    }

    const { cameraMinDistance: min, cameraMaxDistance: max } = CONFIG.player;
    const wanted = THREE.MathUtils.clamp(
      CONFIG.player.cameraDistance,
      min,
      max,
    );
    this.viewDistance =
      dt === 0
        ? wanted
        : THREE.MathUtils.damp(this.viewDistance, wanted, 10, dt);
    const desired = this.pivot
      .clone()
      .addScaledVector(look, -this.viewDistance);
    desired.x -= Math.cos(this.viewYaw) * CONFIG.player.shoulderOffset;
    desired.z += Math.sin(this.viewYaw) * CONFIG.player.shoulderOffset;
    desired.y += CONFIG.player.cameraLift;

    if (__LOCAL__ && tools.ghostActive) {
      this.camera.position.copy(desired);
      this.camera.lookAt(look.add(this.camera.position));
      this.setBodyVisible(true);
      return;
    }
    const ceiling = CONFIG.world.wallHeight - CAMERA_CEILING;
    goal.y = Math.min(goal.y, ceiling);
    desired.y = Math.min(desired.y, ceiling);
    const belowPoolDeck = this.currentRoomId === 13 && this.group.position.y < -0.25;
    const floor = (belowPoolDeck ? -POOL_DEPTH : Math.max(this.group.position.y, 0)) + CAMERA_FLOOR;
    goal.y = Math.max(floor, goal.y);
    let free = this.freeFraction(goal, desired);
    if (desired.y < floor) {
      free = Math.min(free, (goal.y - floor) / (goal.y - desired.y));
    }
    this.zoom =
      free < this.zoom || dt === 0
        ? free
        : THREE.MathUtils.damp(this.zoom, free, CAMERA_RETURN, dt);
    this.camera.position.lerpVectors(goal, desired, this.zoom);
    this.camera.position.y = Math.max(floor, this.camera.position.y);
    this.camera.lookAt(look.add(this.camera.position));
    this.setBodyVisible(
      this.camera.position.distanceTo(goal) > HIDE_BODY_DISTANCE,
    );
  }

  protected freeFraction(from: THREE.Vector3, to: THREE.Vector3): number {
    const length = from.distanceTo(to);
    const steps = Math.ceil(length / CAMERA_STEP);
    const top = CONFIG.world.wallHeight + 0.14 + CAMERA_RADIUS;
    const point = new THREE.Vector3();

    for (let i = 1; i <= steps; i++) {
      point.lerpVectors(from, to, i / steps);
      if (
        (point.y < top && this.hitsObstacle(point.x, point.z)) ||
        this.hitsSolid(point)
      ) {
        return (i - 1) / steps;
      }
    }
    return 1;
  }

  protected hitsSolid(p: THREE.Vector3): boolean {
    return this.obstacles.some((b) => {
      if (
        Math.max(b.w, b.d) < 1.2 ||
        p.y < b.y0 - CAMERA_RADIUS ||
        p.y > b.y1 + CAMERA_RADIUS
      )
        return false;
      if (b.shape) return b.shape.push(p.x, p.z, p.y - CAMERA_RADIUS, p.y + CAMERA_RADIUS, CAMERA_RADIUS) !== null;
      if (b.rot !== undefined)
        return orientedTouches(b, p.x, p.z, CAMERA_RADIUS);
      return (
        Math.abs(p.x - b.x) < b.w / 2 + CAMERA_RADIUS &&
        Math.abs(p.z - b.z) < b.d / 2 + CAMERA_RADIUS
      );
    });
  }

  protected hitsObstacle(x: number, z: number): boolean {
    const hitsWall = this.collisionSegments.some(
      (s) =>
        this.circleSegmentPush(x, z, CAMERA_RADIUS, s.ax, s.az, s.bx, s.bz) !==
        null,
    );
    if (hitsWall) return true;

    const reach = CAMERA_RADIUS + CONFIG.world.wallThickness * 0.9 * 1.12;
    const { radius, rooms } = this.world;
    return rooms.some((room) => {
      if (Math.hypot(x - room.center.x, z - room.center.z) > radius + reach) {
        return false;
      }
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 6 + (i * Math.PI) / 3;
        const cx = room.center.x + Math.cos(angle) * radius;
        const cz = room.center.z + Math.sin(angle) * radius;
        if (Math.hypot(x - cx, z - cz) < reach) return true;
      }
      return false;
    });
  }

  protected setBodyVisible(visible: boolean): void {
    this.model.root.visible = visible;
    this.nameSprite.visible = visible && !this.cine && CONFIG.ui.showPlayerName;
    if (this.nameSprite.visible) this.placeName();
  }

  protected placeName(): void {
    const at = this.model.headAnchor.getWorldPosition(this.nameSprite.position);
    this.group.worldToLocal(at);
    at.y += NAME_LIFT * this.model.root.scale.y;
  }
}

const SNEAK_JUMP_SPEED = 4;
const HARD_LANDING = 9;
const SOFT_LANDING = 6.5;
const FALL_TIME = 0.35;
const LIE_TIME = 1.1;
const RISE_TIME = 0.9;
const JUMP_PUNCH = 2.2;

const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;

class JumpIntent {
  private coyote = 0;
  private buffer = 0;

  step(dt: number, grounded: boolean): void {
    this.coyote = grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);
  }

  press(): void {
    this.buffer = JUMP_BUFFER;
  }

  get pending(): boolean {
    return this.buffer > 0;
  }

  get available(): boolean {
    return this.coyote > 0;
  }

  consume(): void {
    this.buffer = 0;
    this.coyote = 0;
  }
}

const STATION_WALK = 2.4;

abstract class PlayerMovement extends PlayerCamera {
  protected landingPose: LandingPose = 'front';
  private landingVariant = 0;
  private fallTime = FALL_TIME;
  private lieTime = LIE_TIME;

  get usingStation(): boolean {
    return this.station !== null;
  }

  useStation(x: number, z: number, faceX: number, faceZ: number, time: number, arrive?: () => void, floorOnly = false): void {
    this.station = { x, z, faceX, faceZ, time, walk: 0, floorOnly, arrive };
    if (floorOnly) this.intent.consume();
  }

  protected updateStation(dt: number): void {
    const s = this.station;
    if (!s) return;
    const pos = this.group.position;
    const dx = s.x - pos.x;
    const dz = s.z - pos.z;
    const gap = Math.hypot(dx, dz);
    if (this.downTime !== null || gap > 3.5) {
      this.station = null;
      return;
    }
    if (s.floorOnly && !this.grounded) return;
    if (gap > 0.04 && s.walk < 1.4) {
      const step = Math.min(gap, STATION_WALK * dt);
      pos.x += (dx / gap) * step;
      pos.z += (dz / gap) * step;
      s.walk += dt;
      if (gap > 0.3) this.faceTowards(s.x, s.z);
      else this.faceTowards(s.faceX, s.faceZ);
      return;
    }
    s.walk = 1.4;
    this.faceTowards(s.faceX, s.faceZ);
    s.time -= dt;
    if (!s.floorOnly || s.time <= 0) {
      const arrive = s.arrive;
      s.arrive = undefined;
      if (s.time <= 0) this.station = null;
      arrive?.();
    }
  }

  push(x: number, z: number): void {
    this.velocity.x += x;
    this.velocity.z += z;
  }

  levitate(height: number): void {
    this.hoverTarget = height;
  }

  protected readonly intent = new JumpIntent();

  protected surface(): Surface {
    return this.group.position.y > 0.05 ? "platform" : "floor";
  }

  protected localDirection(): { forward: number; strafe: number } {
    if (this.mode === "third") return { forward: 1, strafe: 0 };
    const { x, z } = this.velocity;
    const length = Math.hypot(x, z);
    if (length < 0.15) return { forward: 1, strafe: 0 };
    const yaw = this.group.rotation.y;
    return {
      forward: (x * Math.sin(yaw) + z * Math.cos(yaw)) / length,
      strafe: (x * Math.cos(yaw) - z * Math.sin(yaw)) / length,
    };
  }

  protected updateSound(speed: number): void {
    this.audioMotion.speed = speed;
    this.audioMotion.fallSpeed = this.grounded
      ? 0
      : Math.max(0, -this.velocityY);

    const foot = this.model.footfall;
    if (foot !== null && this.downTime === null && this.hover < 0.2) {
      const gait = this.isCrouching()
        ? "crouch"
        : this.isSprinting()
          ? "run"
          : "walk";
      const { x, y, z } = this.group.position;
      const side = foot === 0 ? 0.17 : -0.17;
      const origin = this.currentRoomId === 20
        ? { x: x + side * Math.cos(this.yaw), y: y + 0.05, z: z - side * Math.sin(this.yaw) }
        : undefined;
      this.sound?.footstep(foot, gait, this.surface(), origin);
    }

    const crouched = this.crouch > 0.5;
    if (crouched !== this.wasCrouched) this.sound?.crouch(crouched);
    this.wasCrouched = crouched;
  }

  protected updateNoise(speed: number): void {
    let level: NoiseLevel = 0;
    if (this.grounded && this.hover < 0.2 && speed > 0.3) {
      level = this.isCrouching()
        ? 1
        : speed > CONFIG.player.speed * 1.2
          ? 3
          : 2;
    }
    this.noise.level = this.climb ? 2 : level;
    this.noise.impact = this.bang;
    this.noise.air = !this.grounded;
    this.bang = false;
  }

  protected updateMovement(dt: number): void {
    if (__LOCAL__ && tools.ghostActive) {
      this.crouch = this.down = this.velocityY = 0;
      this.downTime = null;
      this.grounded = false;
      this.velocity.set(0, 0, 0);
      if (!this.station && !this.stunned && cursorMode() === 'play') {
        tools.flyCamera(this.velocity, this.keys, this.isSprinting());
        this.group.position.addScaledVector(this.velocity, dt);
      }
      this.velocity.y = 0;
      return;
    }
    this.updateStance(dt);
    const forward = this.tmpForward.set(
      Math.sin(this.yaw),
      0,
      Math.cos(this.yaw),
    );
    const right = this.tmpRight.set(-forward.z, 0, forward.x);
    const move = this.tmpMove.set(0, 0, 0);
    if (this.downTime === null && !this.station && !this.stunned) {
      const frozen = cursorMode() === "chest";
      if (!frozen && this.keys["KeyW"]) move.add(forward);
      if (!frozen && this.keys["KeyS"]) move.sub(forward);
      if (!frozen && this.keys["KeyD"]) move.add(right);
      if (!frozen && this.keys["KeyA"]) move.sub(right);
    }

    const sprint = this.isSprinting();
    const speed =
      CONFIG.player.speed *
      (this.inWater()
        ? 0.25
        : this.isCrouching()
          ? CONFIG.player.crouchMultiplier
          : sprint
            ? CONFIG.player.sprintMultiplier * (game.hasBoots ? BOOTS_SPEED : 1)
            : 1);

    move.normalize().multiplyScalar(speed);
    const rate = this.hover > 0.05 ? 2.6 : this.downTime !== null ? 6 : this.grounded ? 11 : 6;
    this.velocity.lerp(move, 1 - Math.exp(-rate * dt));

    if (move.lengthSq() > 0) this.moveHeading = Math.atan2(move.x, move.z);

    const idle = move.lengthSq() === 0;
    if (idle && this.wasSprinting && this.grounded && this.downTime === null) {
      this.sound?.skid(this.surface());
    }
    this.wasSprinting =
      !idle && sprint && this.velocity.length() > CONFIG.player.speed * 1.2;

    const { x, z } = this.group.position;
    const vx = this.velocity.x;
    const vz = this.velocity.z;
    this.group.position.addScaledVector(this.velocity, dt);
    this.resolveCollisions();
    this.resolveObstacles();
    if (dt > 0) {
      this.velocity.set(
        (this.group.position.x - x) / dt,
        0,
        (this.group.position.z - z) / dt,
      );
      const lost = Math.hypot(vx - this.velocity.x, vz - this.velocity.z);
      if (lost > CONFIG.audio.bumpMinSpeed) this.sound?.wallBump(lost);
    }
    this.updateVertical(dt);
  }

  protected jump(): void {
    if (this.mauled) return;
    if (this.station || this.stunned || this.locked) return;
    this.intent.press();
  }

  protected tryJump(): void {
    if (this.station) { this.intent.consume(); return; }
    if (this.keys["Space"] && !this.climb && this.downTime === null && this.inWater() && this.grabLadder()) return;
    if (
      this.keys["Space"] && cursorMode() !== "chest" &&
      !this.stunned &&
      this.grounded &&
      !this.climb &&
      this.downTime === null
    )
      this.intent.press();
    if (!this.intent.pending || this.climb) return;
    if (!this.intent.available) return;
    this.intent.consume();
    if (this.downTime !== null) return;
    const sneak = !!this.keys["KeyC"] || this.crouch > 0.3;
    if (!sneak && this.grounded && this.grabLadder()) return;
    this.velocityY = sneak ? SNEAK_JUMP_SPEED : CONFIG.player.jumpSpeed;
    this.grounded = false;
    this.sneaking = sneak;
    this.leadFoot = this.leadFoot === 0 ? 1 : 0;
    if (sneak) return;
    this.sound?.jump();
    this.bang = true;
    this.model.punch(JUMP_PUNCH);
  }

  protected collapse(impact = HARD_LANDING): void {
    if (this.mauled || this.locked || this.downTime !== null) return;
    this.climb = null;
    const yaw = this.group.rotation.y;
    const along = this.velocity.x * Math.sin(yaw) + this.velocity.z * Math.cos(yaw);
    const across = this.velocity.z * Math.sin(yaw) - this.velocity.x * Math.cos(yaw);
    if (Math.hypot(along, across) < 1.25) {
      const poses = ['front', 'right', 'back', 'left'] as const;
      this.landingPose = poses[this.landingVariant++ % poses.length];
    } else if (Math.abs(across) > Math.abs(along) * 0.78) {
      this.landingPose = across > 0 ? 'right' : 'left';
    } else {
      this.landingPose = along > 0 ? 'front' : 'back';
    }
    const strength = THREE.MathUtils.smoothstep(impact, HARD_LANDING, HARD_LANDING + 7);
    this.fallTime = THREE.MathUtils.lerp(FALL_TIME, 0.14, strength);
    this.lieTime = LIE_TIME + strength * 0.34;
    this.downTime = 0;
  }

  protected isCrouching(): boolean {
    return this.grounded && (!!this.keys["KeyC"] || this.crouch > 0.3);
  }

  protected isSprinting(): boolean {
    const shift = this.keys["ShiftLeft"] || this.keys["ShiftRight"];
    return !!shift && !this.isCrouching() && this.downTime === null;
  }

  protected bodyHeight(crouched: boolean): number {
    return CONFIG.player.height * (crouched ? CROUCH_RATIO : 1);
  }

  protected updateStance(dt: number): void {
    const y = this.group.position.y;
    const blocked =
      this.crouch > 0.5 &&
      this.obstacles.some(
        (b) =>
          this.touches(b, CONFIG.player.radius) &&
          b.y0 > y + 0.5 &&
          b.y0 < y + this.bodyHeight(false),
      );
    const want =
      this.downTime === null && this.hover < 0.05 && (this.keys["KeyC"] || blocked || this.sneaking)
        ? 1
        : 0;
    this.crouch = THREE.MathUtils.damp(this.crouch, want, 14, dt);
    this.landing = THREE.MathUtils.damp(this.landing, 0, 7, dt);

    if (this.downTime === null) return;
    const before = this.downTime;
    this.downTime += dt;
    const t = this.downTime;
    if (before < this.fallTime && t >= this.fallTime) {
      this.sound?.bodyFall();
      this.bang = true;
    }
    const riseAt = this.fallTime + this.lieTime;
    if (before < riseAt && t >= riseAt) this.sound?.getUp(RISE_TIME);
    const rise = (t - riseAt) / RISE_TIME;
    this.down =
      rise > 0
        ? 1 - THREE.MathUtils.smoothstep(rise, 0, 0.7)
        : Math.min(1, t / this.fallTime) ** 2;
    if (rise > 0) this.landing = Math.sin(Math.PI * Math.min(rise, 1));
    if (rise >= 1) {
      this.downTime = null;
      this.down = 0;
    }
  }

  setLadders(ladders: readonly Ladder[]): void {
    this.ladders = ladders;
  }

  protected grabLadder(): boolean {
    const l = findLadder(this.group.position, this.ladders);
    if (!l) return false;
    const { x, y, z } = this.group.position;
    this.mount(l, { x, y, z }, 0);
    return true;
  }

  protected mount(ladder: Ladder, start: Point, t: number): void {
    this.climb = { start, ladder, t, dir: t === 0 ? 1 : -1 };
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.sound?.ladder();
  }

  protected mountFromTop(): void {
    if (!this.keys["KeyS"] || !this.grounded || this.downTime !== null) return;
    const p = this.group.position;
    const l = this.ladders.find(
      (a) =>
        a.active &&
        Math.abs(p.y - a.top) < 0.15 &&
        Math.hypot(p.x - a.exitX, p.z - a.exitZ) < 0.55,
    );
    if (l) this.mount(l, { x: l.x, y: l.base ?? 0, z: l.z }, 1);
  }

  protected climbPose(): { ladderTop: number | null; ladder: number | null } {
    const c = this.climb;
    if (!c) return { ladderTop: null, ladder: null };
    return c.t < LADDER_PART
      ? { ladderTop: null, ladder: c.t / LADDER_PART }
      : { ladderTop: (c.t - LADDER_PART) / (1 - LADDER_PART), ladder: null };
  }

  protected updateClimb(dt: number): boolean {
    if (!this.climb) this.mountFromTop();
    const c = this.climb;
    if (!c) return false;
    if (!c.ladder.active || this.downTime !== null) {
      this.climb = null;
      this.grounded = false;
      return false;
    }
    let dir = (this.keys["KeyW"] ? 1 : 0) - (this.keys["KeyS"] ? 1 : 0);
    if (dir === 0 && c.t > LADDER_PART) dir = c.dir;
    if (dir !== 0) c.dir = dir;
    const rung = Math.floor(c.t * 7);
    c.t = THREE.MathUtils.clamp(c.t + (dir * dt) / ladderTime(c.ladder), 0, 1);
    if (Math.floor(c.t * 7) !== rung) this.sound?.ladder();
    const p = ladderPath(c.t, c.start, c.ladder);
    this.group.position.set(p.x, p.y, p.z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    if (c.t >= 1 && dir > 0) {
      this.climb = null;
      this.sound?.ladderEnd();
    } else if (c.t <= 0 && dir < 0) {
      this.climb = null;
    }
    return true;
  }

  protected touches(b: Box, radius: number): boolean {
    const { x, z } = this.group.position;
    if (b.rot !== undefined) return orientedTouches(b, x, z, radius);
    const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0);
    const dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0);
    return dx * dx + dz * dz < radius * radius;
  }

  protected pitAt(pos: THREE.Vector3, height = pos.y): Box | undefined {
    const support = height < -0.01 ? 0 : CONFIG.player.radius * 0.9;
    return this.obstacles.find(b => b.pit && Math.abs(pos.x - b.x) + (b.pitInset ?? support) < b.w / 2 &&
      Math.abs(pos.z - b.z) + (b.pitInset ?? support) < b.d / 2);
  }

  protected resolveObstacles(): void {
    const pos = this.group.position;
    const radius = CONFIG.player.radius;
    const height = this.bodyHeight(this.crouch > 0.5);
    const pit = pos.y < -0.01 && this.pitAt(this.prevPos);
    if (pit) {
      const dx = Math.max(0, pit.w / 2 - radius);
      const dz = Math.max(0, pit.d / 2 - radius);
      pos.x = THREE.MathUtils.clamp(pos.x, pit.x - dx, pit.x + dx);
      pos.z = THREE.MathUtils.clamp(pos.z, pit.z - dz, pit.z + dz);
    }
    for (const b of this.obstacles) {
      if (b.shape) {
        const push = b.shape.push(pos.x, pos.z, pos.y + 0.05, pos.y + height, radius);
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
        continue;
      }
      const floorSkip = b.y1 <= 0 ? pos.y > b.y1 - 0.35 : b.y1 <= pos.y + 0.05;
      if (
        b.pit !== undefined ||
        floorSkip ||
        b.y0 >= pos.y + height ||
        !this.touches(b, radius)
      )
        continue;
      if (b.rot !== undefined) {
        const push = orientedPush(b, pos.x, pos.z, radius);
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
        continue;
      }
      const cx = THREE.MathUtils.clamp(pos.x, b.x - b.w / 2, b.x + b.w / 2);
      const cz = THREE.MathUtils.clamp(pos.z, b.z - b.d / 2, b.z + b.d / 2);
      const dist = Math.hypot(pos.x - cx, pos.z - cz);
      if (dist > 0) {
        pos.x += ((pos.x - cx) / dist) * (radius - dist);
        pos.z += ((pos.z - cz) / dist) * (radius - dist);
      } else if (
        b.w / 2 - Math.abs(pos.x - b.x) <
        b.d / 2 - Math.abs(pos.z - b.z)
      ) {
        pos.x = b.x + (Math.sign(pos.x - b.x) || 1) * (b.w / 2 + radius);
      } else {
        pos.z = b.z + (Math.sign(pos.z - b.z) || 1) * (b.d / 2 + radius);
      }
    }
  }

  protected inWater(): boolean {
    if ((__LOCAL__ && tools.ghostActive)) return false;
    const p = this.group.position;
    const pool = poolAt(p.x, p.z, this.world);
    return p.y < -0.3 && pool !== null && !this.emptied(pool);
  }

  private emptied(pool: { x: number; z: number }): boolean {
    const { center } = this.world.rooms[13];
    return pool.x === center.x && pool.z === center.z && game.openLocks.includes('drain');
  }

  protected updateVertical(dt: number): void {
    const pos = this.group.position;
    const pool = poolAt(pos.x, pos.z, this.world);
    if (pos.y < -0.3) {
      const near = pool ?? poolAt(this.prevPos.x, this.prevPos.z, this.world);
      if (near) {
        const dx = pos.x - near.x;
        const dz = pos.z - near.z;
        const center = this.world.rooms[13].center;
        const d = near.x === center.x && near.z === center.z ? basinExtent(dx, dz) : Math.hypot(dx, dz);
        const max = near.r - CONFIG.player.radius;
        if (d > max) {
          pos.x = near.x + (dx / d) * max;
          pos.z = near.z + (dz / d) * max;
        }
        if (!this.emptied(near)) {
          const bob = -1.35 + Math.sin(performance.now() / 130) * 0.22;
          pos.y = THREE.MathUtils.damp(pos.y, Math.max(bob, -POOL_DEPTH), 3, dt);
          this.velocityY = 0;
          this.grounded = false;
          return;
        }
      }
    }
    const ceiling = Math.max(0, CONFIG.world.wallHeight - CONFIG.player.height - 0.06);
    if (this.hoverTarget > 0.02 || this.hover > 0.05) {
      const lift = Number(!!this.keys.Space) - Number(!!this.keys.KeyC);
      const target = THREE.MathUtils.clamp(this.hoverTarget + lift * 0.42 * this.hover, 0, ceiling);
      this.velocityY += ((target - pos.y) * 16 - this.velocityY * 8) * dt;
      pos.y = THREE.MathUtils.clamp(pos.y + this.velocityY * dt, 0, ceiling);
      this.grounded = false;
      return;
    }
    const before = pos.y;
    const height = this.bodyHeight(this.crouch > 0.5);
    this.velocityY -= CONFIG.player.gravity * dt;
    pos.y += this.velocityY * dt;

    if (this.currentRoomId === 2 && CONFIG.world.showCeiling && pos.y > ceiling) {
      pos.y = ceiling;
      if (this.velocityY > 0) {
        this.sound?.headBump();
        this.bang = true;
        this.velocityY = 0;
      }
    }
    const groundPit = this.pitAt(pos, before);
    let ground = groundPit?.pit ? -groundPit.pit : pool ? -POOL_DEPTH : 0;
    if (this.currentRoomId === 24) {
      const center = this.world.rooms[24].center;
      ground = noiseBasinHeight(pos.x - center.x, pos.z - center.z, this.world.radius);
      const previous = noiseBasinHeight(this.prevPos.x - center.x, this.prevPos.z - center.z, this.world.radius);
      if (this.grounded && Math.abs(before - previous) < 0.07) pos.y = ground;
    }
    for (const b of this.obstacles) {
      if (b.shape) {
        const surface = b.shape.heights(pos.x, pos.z);
        if (!surface) continue;
        if (surface.high <= before + 0.05) ground = Math.max(ground, surface.high);
        else if (this.velocityY > 0 && before + height <= surface.low + 0.05 && pos.y + height > surface.low) {
          pos.y = surface.low - height;
          this.velocityY = 0;
          this.sound?.headBump();
          this.bang = true;
        }
        continue;
      }
      if (!this.touches(b, CONFIG.player.radius * 0.7)) continue;
      if (b.y1 <= before + 0.05) ground = Math.max(ground, b.y1);
      else if (
        this.velocityY > 0 &&
        before + height <= b.y0 + 0.05 &&
        pos.y + height > b.y0
      ) {
        pos.y = b.y0 - height;
        this.velocityY = 0;
        this.sound?.headBump();
        this.bang = true;
      }
    }

    if (pos.y > ground) {
      this.grounded = false;
      return;
    }
    const impact = -this.velocityY;
    if (!this.grounded) {
      pos.y = ground;
      if (!this.sneaking || impact > SNEAK_JUMP_SPEED + 1) {
        this.sound?.land(impact, this.surface(), impact > HARD_LANDING);
        if (impact >= CONFIG.audio.landMinSpeed) this.bang = true;
      }
      this.sneaking = false;
      if (impact > HARD_LANDING) this.collapse(impact);
      else if (impact > SOFT_LANDING) this.landing = 0.9;
    }
    pos.y = ground;
    this.velocityY = 0;
    this.grounded = true;
  }

  protected resolveCollisions(): void {
    const radius = CONFIG.player.radius;
    const pos = this.group.position;

    for (let iter = 0; iter < 3; iter++) {
      for (const seg of this.collisionSegments) {
        const push = this.circleSegmentPush(
          pos.x,
          pos.z,
          radius,
          seg.ax,
          seg.az,
          seg.bx,
          seg.bz,
        );
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
      }
      this.resolvePillars();
    }
  }

  protected resolvePillars(): void {
    const pos = this.group.position;
    const minDist =
      CONFIG.player.radius + CONFIG.world.wallThickness * 0.9 * 1.12;
    for (const room of this.world.rooms) {
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 6 + (i * Math.PI) / 3;
        const dx =
          pos.x - (room.center.x + Math.cos(angle) * this.world.radius);
        const dz =
          pos.z - (room.center.z + Math.sin(angle) * this.world.radius);
        const dist = Math.hypot(dx, dz);
        if (dist > 0 && dist < minDist) {
          const push = (minDist - dist) / dist;
          pos.x += dx * push;
          pos.z += dz * push;
        }
      }
    }
  }

  protected updateCurrentRoom(): void {
    let bestId = this.currentRoomId;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const room of this.world.rooms) {
      const dx = this.group.position.x - room.center.x;
      const dz = this.group.position.z - room.center.z;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        bestId = room.id;
      }
    }
    this.currentRoomId = bestId;
  }
}

const MOUSE_SPIKE = 140;
const LOCK_SETTLE = 90;
const REST_PITCH = 1.12;
const REST_HEAD = 1.55;

export class PlayerController extends PlayerMovement {
  readonly seals = new SealSequence(this);

  get sealRig() { return this.model.sealRig; }

  sealClick(): void {
    this.sound?.device('unlatch', 0.7);
    this.sound?.device('correct', 0.68);
  }

  headsetSound(on: boolean): void {
    this.sound?.headset(on);
  }

  headsetMuffle(on: boolean): void {
    this.sound?.setMuffled(on);
  }

  beginShock(origin?: THREE.Vector3): THREE.Group[] {
    const pit = origin ? undefined : this.pitAt(this.group.position);
    if ((!origin && !pit?.pit) || this.mauled) return [];
    this.releaseKeys();
    this.downTime = null;
    this.down = 0;
    this.mauled = this.stunned = true;
    this.body.visible = true;
    this.nameSprite.visible = false;
    this.clearTrail();
    const start = this.group.position.clone();
    const target = pit?.pit ? new THREE.Vector3(pit.x, -pit.pit, pit.z) : start.clone();
    const yaw = origin ? Math.atan2(origin.x - start.x, origin.z - start.z) : Math.PI / 2;
    const cameraOffset = origin
      ? new THREE.Vector3(-1.45, 2.28, -2.85).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      : new THREE.Vector3(0.48, 3.45, 0.96);
    const focus = target.clone();
    this.deathView = () => {
      this.camera.position.copy(target).add(cameraOffset);
      this.camera.lookAt(focus);
    };
    this.shockFrame = (dt, t) => {
      const k = THREE.MathUtils.smoothstep(t, 0, 0.32);
      this.group.position.lerpVectors(start, target, k);
      this.group.rotation.y = yaw;
      this.model.shockPose(dt, t);
      focus.y = target.y + 0.88 - THREE.MathUtils.smoothstep(t, 0, 0.58) * 0.48;
    };
    this.shockFrame(0, 0);
    this.deathView();
    return this.model.shockJoints();
  }

  shockFrame?: (dt: number, t: number) => void;

  endShock(): void {
    this.shockFrame = this.deathView = undefined;
    this.mauled = this.stunned = false;
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
  }

  detachables(): THREE.Group[] {
    return this.model.detachables();
  }

  deathLegs() {
    return this.model.deathLegs();
  }


  rest(spot: RestSpot | null): void {
    const from = this.resting;
    if (!spot && !from) return;
    this.resting = spot;
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    this.climb = null;
    if (spot) {
      this.yaw = spot.yaw;
      this.pitch = spot.sit ? 0.02 : REST_PITCH;
    } else if (from) {
      this.group.position.set(from.exitX, 0, from.exitZ);
      this.pivot.set(from.exitX, CONFIG.player.cameraHeight, from.exitZ);
      this.pitch = -0.1;
      this.updateCamera(0);
    }
  }

  hold(prop: THREE.Object3D | null): void {
    this.prop?.removeFromParent();
    this.prop = prop;
    this.syncProp();
  }

  protected syncProp(): void {
    if (!this.prop) return;
    const first = this.mode === "first";
    const parent: THREE.Object3D = first ? this.camera : this.model.handAnchor;
    if (this.prop.parent === parent) return;
    parent.add(this.prop);
    if (first) this.prop.position.set(0.28, -0.24, -0.55);
    else this.prop.position.set(0, -0.29, 0.06);
  }

  protected updateRest(dt: number, spot: RestSpot): void {
    this.group.position.set(spot.x, spot.y, spot.z);
    this.group.rotation.y = spot.yaw;
    this.clampPitch();
    this.noise.level = 0;
    this.noise.impact = false;
    this.noise.air = false;
    this.bang = false;
    this.audioMotion.speed = 0;
    this.audioMotion.fallSpeed = 0;
    this.crouch = 0;

    const k = 1 - Math.exp(-6 * dt);
    this.viewYaw += Math.atan2(Math.sin(this.yaw - this.viewYaw), Math.cos(this.yaw - this.viewYaw)) * k;
    this.viewPitch += (this.pitch - this.viewPitch) * k;
    const head = new THREE.Vector3(
      spot.x - Math.sin(spot.yaw) * REST_HEAD,
      spot.y + 0.42,
      spot.z - Math.cos(spot.yaw) * REST_HEAD,
    );
    if (spot.sit) head.set(spot.x, 1.2, spot.z);
    this.camera.position.lerp(head, k);
    this.camera.lookAt(
      this.camera.position.x + Math.sin(this.viewYaw) * Math.cos(this.viewPitch),
      this.camera.position.y + Math.sin(this.viewPitch),
      this.camera.position.z + Math.cos(this.viewYaw) * Math.cos(this.viewPitch),
    );
    this.setBodyVisible(false);

    this.updateAim(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  aimRay(): THREE.Ray {
    this.raycaster.setFromCamera(this.aimNdc, this.camera);
    return this.raycaster.ray.clone();
  }

  refuse(): void {
    this.sound?.cue("fail");
    this.act("deny");
  }

  sfx(name: "chestOpen" | "chestClose" | "itemPut" | "itemTake"): void {
    this.sound?.device(name, 1);
  }

  takeLampSound(): void {
    this.sound?.lampTake();
  }

  melt(amount: number): void {
    const base = this.model.root.scale.x / this.melted.width;
    this.melted = { width: 1 - amount * 0.25, height: 1 - amount * 0.65 };
    this.model.root.scale.set(base * this.melted.width, base * this.melted.height, base * this.melted.width);
  }

  private melted = { width: 1, height: 1 };

  deathView?: () => void;

  clearTrail(): void {
    this.boosting = false;
    this.trail.reset();
  }

  boosting = false;
  private chestView = false;
  private readonly trail = new BootTrail();

  get crouched(): boolean {
    return this.isCrouching();
  }

  get running(): boolean {
    if (!this.isSprinting() || !this.grounded || this.locked) return false;
    return Boolean(this.keys.KeyW) !== Boolean(this.keys.KeyS) || Boolean(this.keys.KeyA) !== Boolean(this.keys.KeyD);
  }

  act(name: Gesture): void {
    this.model.play(name);
    if (name === 'lower') this.sound?.action('lever');
    else if (name === 'tap') this.sound?.action('press');
    else if (name === 'placeTop') this.sound?.action('insert');
    else if (name !== 'dig' && name !== 'hang') this.sound?.action(name);
  }

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    world: WorldState,
  ) {
    super(camera, domElement, world);
    this.refreshAppearance();

    const spawn = this.world.rooms[CONFIG.player.spawnRoom].center;
    this.group.position.set(spawn.x, 0, spawn.z);
    this.group.rotation.y = this.yaw;

    this.viewYaw = this.yaw;
    this.viewPitch = this.pitch;
    this.bindEvents();
    this.updateCamera(0);
  }

  setCollisionSegments(segments: WallSegment[]): void {
    this.collisionSegments = segments;
  }

  setObstacles(obstacles: Box[]): void {
    this.obstacles = obstacles;
  }

  setSound(sound: SoundSystem): void {
    this.sound = sound;
  }

  protected bindEvents(): void {
    if (__LOCAL__) window.addEventListener(
      "wheel",
      (e) => {
        if (cursorMode() !== "play" || e.target !== this.domElement) return;
        const p = CONFIG.player;
        p.cameraDistance = THREE.MathUtils.clamp(
          p.cameraDistance + Math.sign(e.deltaY) * p.cameraZoomStep,
          p.cameraMinDistance,
          p.cameraMaxDistance,
        );
      },
      { passive: true },
    );
    window.addEventListener("keydown", (e) => {
      if (cursorMode() !== "play" || (e.target as HTMLInputElement).type === "text") return;
      if (e.code.startsWith("Alt")) {
        e.preventDefault();
        this.releaseKeys();
        return;
      }
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === "Space") e.preventDefault();
      if (e.code === "Space" && !e.repeat) this.jump();
      if (e.code === "KeyH" && !e.repeat && this.grounded) this.collapse();
      if (e.code === "KeyV" && !e.repeat && !this.locked && this.viewBeforePassage === null) {
        this.mode = this.mode === "third" ? "first" : "third";
        this.sound?.cameraToggle(this.mode === "first");
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener("blur", () => this.releaseKeys());

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      if (!this.pointerLocked && cursorMode() !== "chest") {
        this.releaseKeys();
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (cursorMode() !== "play" || !(this.pointerLocked || cursorUnclaimed()) || this.cine
          || (!cursorUnclaimed() && cursorLockAge() < LOCK_SETTLE)) {
        return;
      }
      if (
        Math.abs(e.movementX) > MOUSE_SPIKE ||
        Math.abs(e.movementY) > MOUSE_SPIKE
      ) {
        return;
      }
      const { lookSensitivity, invertY } = CONFIG.player;
      this.yaw -= e.movementX * lookSensitivity;
      this.pitch -= e.movementY * lookSensitivity * (invertY ? -1 : 1);
      this.clampPitch();
    });
  }

  restart(): void {
    this.cine = false;
    this.yaw = Math.PI / 3;
    this.pitch = -0.22;
    this.group.rotation.set(0, this.yaw, 0);
    this.respawn();
    this.poseCamera();
  }

  respawn(room = 0, offset?: { x: number; z: number }): void {
    this.seals.reset();
    this.releaseKeys();
    this.station=null;
    this.hover=this.hoverTarget=this.swimTime=0;
    this.downTime = null;
    this.down = this.landing = 0;
    this.intent.consume();
    this.boosting=false;
    this.trail.reset();
    this.melt(0);
    this.passageView(false);
    this.teleportToRoom(room, offset);
    this.prevPos.copy(this.group.position);
  }

  teleportToRoom(roomId: number, offset?: { x: number; z: number }): void {
    const targetRoom = this.world.rooms[roomId];
    if (!targetRoom) return;

    this.climb = null;
    this.resting = null;
    const x = targetRoom.center.x + (offset?.x ?? 0);
    const z = targetRoom.center.z + (offset?.z ?? 0);
    this.group.position.set(x, 0, z);
    if (roomId === 24) this.group.position.y = noiseBasinHeight(x - targetRoom.center.x, z - targetRoom.center.z, this.world.radius);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    for (const b of this.obstacles) {
      if (b.y1 <= 0.5 && this.touches(b, 0.1)) this.group.position.y = b.y1;
    }
    this.hover = this.hoverTarget = 0;
    this.currentRoomId = targetRoom.id;
    this.pivot.set(
      x,
      CONFIG.player.cameraHeight,
      z,
    );
    this.updateCamera(0);
    if (roomId !== 22) this.sound?.roomEnter();
  }

  cinematicStride(dt: number, speed: number): void {
    this.model.update(dt, { speed, turnRate: 0, air: null, sprinting: false });
  }

  releaseKeys(): void {
    for (const code in this.keys) this.keys[code] = false;
  }

  setChestView(open: boolean): void {
    this.chestView = open;
    this.setBodyVisible(!open && this.mode !== 'first');
  }

  refreshView(): void {
    if (!this.cine) this.updateCamera(0);
  }

  private updateLocked(dt: number): void {
    this.noise.level = 0;
    this.noise.impact = false;
    this.bang = false;
    this.audioMotion.speed = 0;
    this.audioMotion.fallSpeed = 0;
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.intent.consume();
    this.model.update(dt, { speed: 0, turnRate: 0, air: null, sprinting: false, sit: this.sit, daze: this.daze });
    this.model.setBoots(game.hasBoots);
    if (this.cine) this.setBodyVisible(!this.chestView);
    else {
      this.updateCamera(dt);
      this.updateCurrentRoom();
    }
    this.syncLight(dt);
  }

  update(dt: number): void {
    this.syncMode();
    this.syncProp();
    if (this.mauled) {
      this.noise.level = 0;
      this.noise.impact = false;
      this.audioMotion.speed = 0;
      this.velocity.set(0, 0, 0);
      this.velocityY = 0;
      if (this.deathView) this.deathView();
      else this.updateCamera(dt);
      this.syncLight(dt);
      return;
    }
    if (this.locked) {
      this.updateLocked(dt);
      return;
    }
    if (this.resting) {
      const wake = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyC", "Space"].some((code) => this.keys[code]);
      if (!wake) {
        this.updateRest(dt, this.resting);
        return;
      }
      this.rest(null);
      this.intent.consume();
    }
    this.prevPos.copy(this.group.position);
    this.moveHeading = null;
    const { x, z } = this.group.position;
    const free = (__LOCAL__ && tools.ghostActive);
    const floating = !free && this.currentRoomId === 6 && this.downTime === null && !this.stunned;
    if (!floating) this.hover = this.hoverTarget = 0;
    this.hover = THREE.MathUtils.damp(this.hover, Math.min(1, this.hoverTarget * 1.8), 3.8, dt);
    if (free) {
      this.intent.consume();
      this.climb = null;
    } else {
      this.intent.step(dt, this.grounded);
      if (this.hoverTarget > 0.02 || this.hover > 0.05) this.intent.consume();
      else this.tryJump();
    }
    const climbing = !free && this.updateClimb(dt);
    if (!climbing) this.updateMovement(dt);
    this.updateStation(dt);
    const moved = Math.hypot(
      this.group.position.x - x,
      this.group.position.z - z,
    );
    const speed = !climbing && dt > 0 ? moved / dt : 0;
    this.model.footfallOffset = CONFIG.audio.stepOffset;
    const airborne = !this.grounded && !climbing;
    this.updateBody(dt);
    this.hoverTarget = 0;
    this.model.update(dt, {
      hover: this.hover,
      speed,
      turnRate: this.turnRate,
      air: airborne && this.hover < 0.05 ? this.velocityY : null,
      leadFoot: this.leadFoot,
      crouch: this.crouchPose(),
      down: this.down,
      landingPose: this.landingPose,
      sprinting: this.isSprinting(),
      ...this.localDirection(),
      hold: this.holdStyle(),
      ladderTop: this.climbPose().ladderTop,
      ladder: this.climbPose().ladder,
    });
    this.updateHead(dt);
    this.boosting = game.hasBoots && this.isSprinting() && speed > CONFIG.player.speed * 1.2;
    this.model.setBoots(game.hasBoots);
    if (!this.trail.object.parent) this.group.parent?.add(this.trail.object);
    this.trail.update(dt, this.boosting, this.group.position);
    const wasSwimming = this.swimTime;
    this.swimTime = this.inWater() ? this.swimTime + dt : 0;
    if (
      this.swimTime > 0 &&
      (wasSwimming === 0 ||
        Math.floor(this.swimTime * 3) !== Math.floor(wasSwimming * 3))
    ) {
      this.sound?.action("splash");
    }
    this.model.struggle(this.swimTime);
    this.updateSound(speed);
    this.updateNoise(speed);
    this.updateCamera(dt);
    if (this.aimFrame++ % 3 === 0 || this.uvEnabled) this.updateAim(dt);
    this.updateArm(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  protected syncMode(): void {
    if (this.mode === this.lastMode) return;
    this.lastMode = this.mode;
    if (this.mode === "third") this.viewDistance = 0.4;
  }
}

const SPARKS = 130;

class BootTrail {
  readonly object: THREE.InstancedMesh;
  private readonly sparks = Array.from({ length: SPARKS }, () => ({
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    life: 0,
    total: 1,
  }));
  private readonly last = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private next = 0;
  private owed = 0;
  private foot = 1;

  constructor() {
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, 0.028, 1), material, SPARKS);
    this.object.frustumCulled = false;
    const tones = ['#4fe6ff', '#9ff4ff', '#2a8cff', '#ffffff'].map((c) => new THREE.Color(c));
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < SPARKS; i++) {
      this.object.setMatrixAt(i, this.dummy.matrix);
      this.object.setColorAt(i, tones[i % tones.length]);
    }
  }

  reset():void {
    this.owed=0;
    this.object.visible=false;
    for(const spark of this.sparks) spark.life=0;
  }

  update(dt: number, active: boolean, position: THREE.Vector3): void {
    if(!active && !this.sparks.some(s=>s.life>0)){
      this.object.visible=false;
      this.last.copy(position);
      return;
    }
    this.object.visible=true;
    const dx = position.x - this.last.x;
    const dz = position.z - this.last.z;
    const gap = Math.hypot(dx, dz);
    this.last.copy(position);
    if (active && gap > 0.001 && gap < 1.5) {
      const fx = dx / gap;
      const fz = dz / gap;
      this.owed += dt * 90;
      for (; this.owed >= 1; this.owed--) {
        const spark = this.sparks[(this.next = (this.next + 1) % SPARKS)];
        this.foot = -this.foot;
        const spread = (Math.random() - 0.5) * 1.6;
        const push = 2 + Math.random() * 3;
        spark.position.set(position.x - fz * this.foot * 0.14 - fx * 0.15, position.y + 0.07, position.z + fx * this.foot * 0.14 - fz * 0.15);
        spark.velocity.set(-fx * push - fz * spread, Math.random() * 1.3, -fz * push + fx * spread);
        spark.total = spark.life = 0.22 + Math.random() * 0.28;
      }
    }
    this.sparks.forEach((spark, i) => {
      spark.life = Math.max(0, spark.life - dt);
      const k = spark.life / spark.total;
      spark.position.addScaledVector(spark.velocity, dt);
      this.dummy.position.copy(spark.position);
      this.dummy.lookAt(spark.position.x + spark.velocity.x, spark.position.y + spark.velocity.y, spark.position.z + spark.velocity.z);
      this.dummy.scale.set(k, k, k * (0.2 + spark.velocity.length() * 0.12));
      this.dummy.updateMatrix();
      this.object.setMatrixAt(i, this.dummy.matrix);
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}
