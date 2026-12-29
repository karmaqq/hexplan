import { tools } from '../Tools';
import * as THREE from 'three';
import { crosshairShape } from '../UI/Hud';
import { CONFIG, POOL_DEPTH, type WorldState } from '../Core/World';
import { type RestSpot, type Box, type NoiseLevel, orientedTouches, type Ladder, type Point } from '../Rooms/RoomKit';
import type { WallSegment } from '../Rooms/RoomBuilder';
import { CharacterModel } from './Character';
import type { SoundSystem } from '../Core/SoundSystem';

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

export abstract class PlayerCamera {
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
  protected station: { x: number; z: number; faceX: number; faceZ: number; time: number; walk: number; arrive?: () => void } | null = null;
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
    if (this.mode === "first" || (__LOCAL__ && tools.ghostActive)) {
      this.group.rotation.y = this.yaw;
      return;
    }
    let target: number | null = null;
    if (this.climb) target = this.climb.ladder.yaw;
    else if (this.downTime === null) {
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

  applyCrosshair(): void {
    const ui = CONFIG.ui;
    const first = this.mode === "first";
    const cx = first ? 50 : ui.crosshairX;
    const cy = first ? 50 : ui.crosshairY;
    this.aimNdc.set(cx / 50 - 1, 1 - cy / 50);
    const el = document.getElementById("crosshair");
    if (!el) return;
    Object.assign(el.style, {
      display: ui.showCrosshair ? "" : "none",
      left: `${cx}%`,
      top: `${cy}%`,
      ...crosshairShape(ui),
    });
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
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const mat = new THREE.SpriteMaterial({ transparent: true, opacity: 0 });
      return new THREE.Sprite(mat);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(28, 30, 34, 0.45)";
    this.roundRect(ctx, 28, 18, 200, 54, 18);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px Segoe UI";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name, 128, 46);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.3, 0.48, 1);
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
      const min = this.resting.sauna ? -1.36 : this.resting.sit ? -0.6 : REST_PITCH_MIN;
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
