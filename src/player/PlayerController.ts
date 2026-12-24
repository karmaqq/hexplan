import * as THREE from 'three';
import { CONFIG, type WorldState, POOL_DEPTH, poolAt } from '../core/world';
import { type WallSegment } from '../world/RoomBuilder';
import { type Box, type NoiseLevel } from '../rooms/registry';
import { orientedPush, orientedTouches } from '../rooms/boxMath';
import { roomAt } from '../ui/interface';
import { CharacterModel, type Gesture } from './character';
import {
  findMantleLedge,
  findHangLedge,
  climbPath,
  JumpIntent,
  HANG_DROP,
  HANG_CLIMB_TIME,
  MANTLE_TIME,
  type Point,
} from './movementRules';
import { type SoundSystem, type Surface } from '../audio/SoundSystem';

const MODEL_HEIGHT = 1.85;
const FIRST_PITCH_LIMIT = Math.PI / 2 - 0.12;
const MOUSE_SPIKE = 300;
const CAMERA_RADIUS = 0.18;
const CAMERA_STEP = 0.08;
const CAMERA_RETURN = 6;
const HIDE_BODY_DISTANCE = 0.9;
/** Kamera yere bundan fazla yaklaşmaz; yukarı bakarken karaktere sokulur */
const CAMERA_FLOOR = 0.25;
const AIM_RANGE = 40;
const VISOR_RANGE = 9;
const VISOR_ANGLE = 0.7;
const VISOR_POWER = 4;
const JUMP_SPEED = 6.4;
const HARD_LANDING = 9;
const SOFT_LANDING = 6.5;
const FALL_TIME = 0.35;
const LIE_TIME = 1.1;
const RISE_TIME = 0.9;
const CROUCH_RATIO = 0.73;
/* Zıplama anında gövde hafifçe çöker: ses ve poz tepki verir */
const JUMP_PUNCH = 2.2;

type KeyState = Record<string, boolean>;

export class PlayerController {
  readonly group: THREE.Group;

  get handAnchor(): THREE.Group {
    return this.model.handAnchor;
  }
  readonly camera: THREE.PerspectiveCamera;
  readonly domElement: HTMLElement;
  readonly world: WorldState;

  currentRoomId = CONFIG.player.spawnRoom;
  yaw = Math.atan2(Math.cos(Math.PI / 6), Math.sin(Math.PI / 6));
  pitch = -0.22;
  mode: 'third' | 'first' = 'third';
  uvEnabled = false;
  private bodyYaw: number | null = null;
  private uvLevel = 0;
  private uvTime = 0;
  private uvWasOn = false;
  private armWeight = 0;
  /** Eldeki fener (ItemSystem bağlar); fener seçili değilse null */
  lamp: THREE.Object3D | null = null;
  /** Nişanın dünyada değdiği nokta */
  readonly aimPoint = new THREE.Vector3();
  /** Nişanın ekran konumu (-1..1) */
  readonly aimNdc = new THREE.Vector2();
  private readonly raycaster = new THREE.Raycaster();
  private viewDistance = CONFIG.player.cameraDistance;
  readonly uvOrigin = new THREE.Vector3();
  readonly uvDirection = new THREE.Vector3(0, 0, 1);

  readonly audioMotion = { speed: 0, fallSpeed: 0, uv: false };
  /** Oyunun duyduğu gürültü (sesi kapatmak bunu etkilemez) */
  readonly noise = { level: 0 as NoiseLevel, impact: false, air: false };
  private bang = false;
  private aimTick = 0;
  private swimTime = 0;
  /** Eldeki eşya (ItemSystem bildirir) */
  holding: string | null = null;

  /** Karakter hareketi ve sesi birlikte oynatılır */
  act(name: Gesture): void {
    this.model.play(name);
    this.sound?.action(name);
  }

  private sound: SoundSystem | null = null;
  private wasCrouched = false;
  private wasSprinting = false;
  private readonly keys: KeyState = {};
  private pointerLocked = false;
  private collisionSegments: WallSegment[] = [];
  private model!: CharacterModel;
  private nameSprite!: THREE.Sprite;
  private readonly visorLight: THREE.SpotLight;
  private turnRate = 0;
  private readonly velocity = new THREE.Vector3();
  private obstacles: Box[] = [];
  private velocityY = 0;
  private grounded = true;
  private crouch = 0;
  private landing = 0;
  private down = 0;
  private downTime: number | null = null;
  private readonly pivot = new THREE.Vector3();
  private zoom = 1;
  /** Aktif tırmanma: başlangıç, iniş noktası, üst yüzey, ilerleme (0..1) */
  private climb: { start: Point; tx: number; tz: number; top: number; t: number; time: number } | null = null;
  /** Asılı durum: tutunulan kenar ve gövdenin yatay konumu */
  private hang: { x: number; z: number; top: number; tx: number; tz: number } | null = null;
  private hangCooldown = 0;
  private readonly intent = new JumpIntent();
  /** Nişan hedefleri önbelleği: sahne her karede baştan gezilmez */
  private readonly aimTargets: THREE.Object3D[] = [];
  private aimRefresh = 0;
  private readonly aimHeadPoint = new THREE.Vector3();
  /** Hareket için yeniden kullanılan geçici vektörler (her karede yeni nesne yok) */
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpMove = new THREE.Vector3();

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    world: WorldState,
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;

    this.group = new THREE.Group();
    this.group.name = 'player';

    this.visorLight = new THREE.SpotLight(
      CONFIG.player.visorColor,
      0,
      VISOR_RANGE,
      VISOR_ANGLE,
      0.85,
      2,
    );
    this.group.add(this.visorLight, this.visorLight.target);

    this.refreshAppearance();

    const spawn = this.world.rooms[CONFIG.player.spawnRoom].center;
    this.group.position.set(spawn.x, 0, spawn.z);
    this.group.rotation.y = this.yaw;

    this.bindEvents();
    this.applyCrosshair();
    this.updateCamera(0);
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

    this.visorLight.color.set(player.visorColor);
  }

  /** Dururken önce kafa döner; sınır aşılınca veya yürüyünce gövde gelir */
  private updateLook(speed: number, dt: number): void {
    const { headTurnLimit, headPitchLimit } = CONFIG.player;
    const first = this.mode === 'first';
    let body = this.bodyYaw ?? this.yaw;
    let diff = Math.atan2(Math.sin(this.yaw - body), Math.cos(this.yaw - body));
    if (first) body = this.yaw;
    else if (speed > 0.2 || this.uvEnabled) body += diff * (1 - Math.exp(-12 * dt));
    else if (Math.abs(diff) > headTurnLimit) body += diff - Math.sign(diff) * headTurnLimit;
    this.bodyYaw = body;
    this.group.rotation.y = body;
    diff = Math.atan2(Math.sin(this.yaw - body), Math.cos(this.yaw - body));
    let pitch = this.pitch;
    if (!first) {
      // Kafa, kameraya değil nişanın değdiği noktaya bakar
      const { x, y, z } = this.group.position;
      const flat = Math.hypot(this.aimPoint.x - x, this.aimPoint.z - z);
      pitch = Math.atan2(this.aimPoint.y - y - CONFIG.player.cameraHeight, Math.max(flat, 0.5));
      pitch = THREE.MathUtils.clamp(pitch, -headPitchLimit, headPitchLimit);
    }
    this.model.aimHead(THREE.MathUtils.clamp(diff, -headTurnLimit, headTurnLimit), pitch, dt);
  }

  /** Nişan ayarlarını ekrana uygular */
  applyCrosshair(): void {
    const ui = CONFIG.ui;
    this.aimNdc.set(ui.crosshairX / 50 - 1, 1 - ui.crosshairY / 50);
    const el = document.getElementById('crosshair');
    if (!el) return;
    const size = ui.crosshairSize;
    const color = ui.crosshairColor;
    const cross = ui.crosshairStyle === 'artı';
    Object.assign(el.style, {
      display: ui.showCrosshair ? '' : 'none',
      left: `${ui.crosshairX}%`,
      top: `${ui.crosshairY}%`,
      width: `${size}px`,
      height: `${size}px`,
      marginLeft: `${-size / 2}px`,
      marginTop: `${-size / 2}px`,
      border: ui.crosshairStyle === 'halka' ? `2px solid ${color}` : 'none',
      borderRadius: cross ? '0' : '50%',
      background: cross
        ? `linear-gradient(${color},${color}) center/2px 100% no-repeat, linear-gradient(${color},${color}) center/100% 2px no-repeat`
        : ui.crosshairStyle === 'nokta' ? color : 'none',
    });
  }

  /** Nişandan ışın atıp ilk değdiği yüzeyi bulur (oyuncu ve eldekiler hariç) */
  /** Nişan hedeflerini toplar; yarım saniyede bir yenilenir */
  private collectAimTargets(): void {
    this.aimTargets.length = 0;
    const collect = (obj: THREE.Object3D): void => {
      if (obj === this.group || obj === this.camera) return;
      if (obj instanceof THREE.Mesh) this.aimTargets.push(obj);
      for (const child of obj.children) collect(child);
    };
    if (this.group.parent) collect(this.group.parent);
  }

  /** Gösterilen bir nesne mi: kendisi ve tüm ataları görünür olmalı */
  private isShown(obj: THREE.Object3D): boolean {
    for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
      if (!o.visible) return false;
    }
    return true;
  }

  private updateAim(dt: number): void {
    this.camera.updateMatrixWorld(true);
    this.raycaster.setFromCamera(this.aimNdc, this.camera);
    const ray = this.raycaster.ray;
    // Kamerayla karakter arasında kalan yüzeyler hedef sayılmaz
    const head = this.aimHeadPoint.copy(this.group.position);
    head.y += CONFIG.player.cameraHeight;
    this.raycaster.near = Math.max(0, head.sub(ray.origin).dot(ray.direction));
    this.raycaster.far = AIM_RANGE;

    this.aimRefresh -= dt;
    if (this.aimRefresh <= 0 || this.aimTargets.length === 0) {
      this.collectAimTargets();
      this.aimRefresh = 0.5;
    }
    const hit = this.raycaster
      .intersectObjects(this.aimTargets, false)
      .find((h) => this.isShown(h.object));
    if (hit) this.aimPoint.copy(hit.point);
    else ray.at(AIM_RANGE, this.aimPoint);
  }

  /** Fener açıkken sağ kol nişanı takip eder */
  private updateArm(dt: number): void {
    const want = this.holdStyle() === 'lamp' && this.swimTime === 0 ? 1 : 0;
    this.armWeight = THREE.MathUtils.damp(this.armWeight, want, 12, dt);
    this.group.updateMatrixWorld(true);
    const flat = Math.hypot(this.aimPoint.x - this.group.position.x, this.aimPoint.z - this.group.position.z);
    const pitch = Math.atan2(this.aimPoint.y - this.group.position.y - 1.2, Math.max(flat, 0.3));
    this.model.aimArm(this.aimPoint, pitch, this.armWeight);

    if (!this.lamp) return;
    this.lamp.updateWorldMatrix(true, false);
    // Açıkken fener tam nişana döner, kapalıyken eli takip eder
    if (this.armWeight > 0.5 || this.mode === 'first') this.lamp.lookAt(this.aimPoint);
    else this.lamp.rotation.set(Math.PI / 2, 0, 0);
  }

  private syncLight(dt: number): void {
    if (this.uvEnabled !== this.uvWasOn) {
      this.uvWasOn = this.uvEnabled;
      this.sound?.lamp(this.uvEnabled);
    }
    this.audioMotion.uv = this.uvEnabled;
    // Fener açılırken kısa bir titremeyle yanar, kapanırken hızla söner
    this.uvTime = this.uvEnabled ? this.uvTime + dt : 0;
    this.uvLevel = THREE.MathUtils.damp(this.uvLevel, this.uvEnabled ? 1 : 0, this.uvEnabled ? 9 : 18, dt);
    const uv = this.uvLevel > 0.02;
    const flicker = this.uvTime < 0.3 && Math.sin(this.uvTime * 90) < 0 ? 0.25 : 1;
    const { player } = CONFIG;
    this.visorLight.color.set(uv ? player.uvColor : player.visorColor);
    this.visorLight.intensity =
      player.glowIntensity * VISOR_POWER * (uv ? player.uvBrightness * this.uvLevel * flicker : 1);
    this.visorLight.angle = uv ? player.uvAngle : VISOR_ANGLE;
    this.visorLight.distance = uv ? player.uvRange : VISOR_RANGE;
    this.visorLight.penumbra = uv ? 0.6 : 0.85;
    this.visorLight.decay = uv ? 1.5 : 2;

    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    if (uv && this.lamp) {
      // UV fenerin ucundan nişana
      this.lamp.updateWorldMatrix(true, false);
      this.lamp.localToWorld(from.set(0, 0, 0.14));
      to.subVectors(this.aimPoint, from).normalize().multiplyScalar(4).add(from);
    } else {
      const anchor = this.model.visorAnchor;
      anchor.updateWorldMatrix(true, false);
      anchor.getWorldPosition(from);
      anchor.localToWorld(to.set(0, 0, 4));
    }
    this.uvOrigin.copy(from);
    this.uvDirection.subVectors(to, from).normalize();
    this.visorLight.position.copy(this.group.worldToLocal(from));
    this.visorLight.target.position.copy(this.group.worldToLocal(to));
  }

  private createNameSprite(name: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const mat = new THREE.SpriteMaterial({ transparent: true, opacity: 0 });
      return new THREE.Sprite(mat);
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(10, 16, 24, 0.55)';
    this.roundRect(ctx, 28, 18, 200, 54, 18);
    ctx.fill();
    ctx.strokeStyle = '#7dffea';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#eaffff';
    ctx.font = 'bold 34px Segoe UI';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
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

  private roundRect(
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

  setCollisionSegments(segments: WallSegment[]): void {
    this.collisionSegments = segments;
  }

  setObstacles(obstacles: Box[]): void {
    this.obstacles = obstacles;
  }

  setSound(sound: SoundSystem): void {
    this.sound = sound;
  }

  private surface(): Surface {
    return this.group.position.y > 0.05 ? 'platform' : 'floor';
  }

  private bindEvents(): void {
    window.addEventListener('wheel', (e) => {
      // Ayar panelinde kaydırırken kamera oynamasın
      if ((e.target as HTMLElement).tagName !== 'CANVAS') return;
      const p = CONFIG.player;
      p.cameraDistance = THREE.MathUtils.clamp(
        p.cameraDistance + Math.sign(e.deltaY) * p.cameraZoomStep,
        p.cameraMinDistance,
        p.cameraMaxDistance,
      );
    }, { passive: true });
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLInputElement).type === 'text') return;
      if (e.code.startsWith('Alt')) {
        e.preventDefault();
        this.releaseKeys();
        return;
      }
      this.keys[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.jump();
      if (e.code === 'KeyH' && !e.repeat && this.grounded) this.collapse();
      if (e.code === 'KeyV' && !e.repeat) {
        this.mode = this.mode === 'third' ? 'first' : 'third';
        this.sound?.cameraToggle(this.mode === 'first');
      }
      if (e.code === 'KeyF' && !e.repeat) {
        // Elde fener yoksa açılmaz
        if (this.lamp) this.uvEnabled = !this.uvEnabled;
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener('blur', () => this.releaseKeys());

    this.domElement.addEventListener('click', () => {
      if (!this.pointerLocked) {
        this.domElement.requestPointerLock();
        return;
      }
      this.tryTeleportBoard();
    });
    

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      if (!this.pointerLocked) {
        this.releaseKeys();
      }
      const crosshair = document.getElementById('crosshair');
      if (crosshair) {
        crosshair.style.opacity = this.pointerLocked ? '1' : '0';
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.pointerLocked) {
        return;
      }
      if (
        Math.abs(e.movementX) > MOUSE_SPIKE ||
        Math.abs(e.movementY) > MOUSE_SPIKE
      ) {
        return;
      }
      this.yaw -= e.movementX * CONFIG.player.lookSensitivity;
      this.pitch -= e.movementY * CONFIG.player.lookSensitivity;
      this.clampPitch();
    });
  }

  private tryTeleportBoard(): void {
    const scene = this.group.parent;
    if (!CONFIG.debug.teleport || !scene || this.currentRoomId !== 0) return; // pano yalnızca merkez odadan

    const targets: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (obj.name === 'teleport-board' || obj.parent?.name === 'teleport-board') {
        targets.push(obj);
      }
    });
    if (targets.length === 0) return;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(this.aimNdc, this.camera);
    const hits = raycaster.intersectObjects(targets, true);
    const hit = hits.find((h) => h.uv && h.distance <= 14);
    if (!hit || !hit.uv) return;

    const targetId = roomAt(hit.uv);
    if (targetId === null) return;
    const targetRoom = this.world.rooms[targetId];
    if (!targetRoom) return;

    this.climb = null;
    this.hang = null;
    this.group.position.set(targetRoom.center.x, 0, targetRoom.center.z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    // Merkezde alçak bir platform varsa (pirana taşı) üstüne in
    for (const b of this.obstacles) {
      if (b.y1 <= 0.5 && this.touches(b, 0.1)) this.group.position.y = b.y1;
    }
    this.currentRoomId = targetRoom.id;
    this.pivot.set(targetRoom.center.x, CONFIG.player.cameraHeight, targetRoom.center.z);
    this.updateCamera(0);
    this.sound?.roomEnter();
  }

  private releaseKeys(): void {
    for (const code in this.keys) this.keys[code] = false;
  }

  private clampPitch(): void {
    const third = this.mode === 'third';
    this.pitch = THREE.MathUtils.clamp(
      this.pitch,
      third ? -CONFIG.player.pitchDown : -FIRST_PITCH_LIMIT,
      third ? CONFIG.player.pitchUp : FIRST_PITCH_LIMIT,
    );
  }

  update(dt: number): void {
    const { x, z } = this.group.position;
    this.intent.step(dt, this.grounded);
    this.hangCooldown = Math.max(0, this.hangCooldown - dt);
    this.tryJump();
    const climbing = this.updateClimb(dt);
    const hanging = !climbing && this.updateHang(dt);
    if (!climbing && !hanging) {
      this.updateMovement(dt);
      if (this.hang === null && !this.grounded && this.downTime === null) this.tryGrab();
    }
    const moved = Math.hypot(
      this.group.position.x - x,
      this.group.position.z - z,
    );
    const speed = !climbing && !hanging && dt > 0 ? moved / dt : 0;
    this.model.footfallOffset = CONFIG.audio.stepOffset;
    const airborne = !this.grounded && !climbing && !hanging;
    this.model.update(dt, {
      speed,
      turnRate: this.turnRate,
      air: airborne ? this.velocityY : null,
      crouch: this.crouchPose(),
      down: this.down,
      sprinting: this.isSprinting(),
      ...this.localDirection(),
      hold: this.holdStyle(),
      climb: this.climb ? this.climb.t : null,
      hang: hanging ? 1 : 0,
    });
    this.updateLook(speed, dt);
    const wasSwimming = this.swimTime;
    this.swimTime = this.inWater() ? this.swimTime + dt : 0;
    // Suya giriş ve çırpınma sesleri
    if (this.swimTime > 0 && (wasSwimming === 0 || Math.floor(this.swimTime * 3) !== Math.floor(wasSwimming * 3))) {
      this.sound?.action('splash');
    }
    this.model.struggle(this.swimTime);
    this.updateSound(speed);
    this.updateNoise(speed);
    this.updateCamera(dt);
    // Ağır işlem: fener kapalıyken her 3 karede bir yeterli
    if (this.aimTick++ % 3 === 0 || this.uvEnabled) this.updateAim(dt);
    this.updateArm(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  private localDirection(): { forward: number; strafe: number } {
    const { x, z } = this.velocity;
    const length = Math.hypot(x, z);
    if (length < 0.15) return { forward: 1, strafe: 0 };
    const yaw = this.group.rotation.y;
    return {
      forward: (x * Math.sin(yaw) + z * Math.cos(yaw)) / length,
      strafe: (x * Math.cos(yaw) - z * Math.sin(yaw)) / length,
    };
  }

  private holdStyle(): 'lamp' | 'carry' | 'small' | null {
    const item = this.holding;
    if (!item || this.downTime !== null) return null;
    if (item === 'uvLamp') return 'lamp';
    return ['wood', 'raft', 'bag', 'rope'].includes(item) ? 'carry' : 'small';
  }

  private updateSound(speed: number): void {
    this.audioMotion.speed = speed;
    this.audioMotion.fallSpeed = this.grounded ? 0 : Math.max(0, -this.velocityY);

    const foot = this.model.footfall;
    if (foot !== null && this.downTime === null) {
      const gait = this.isCrouching()
        ? 'crouch'
        : this.isSprinting()
          ? 'run'
          : 'walk';
      this.sound?.footstep(foot, gait, this.surface());
    }

    const crouched = this.crouch > 0.5;
    if (crouched !== this.wasCrouched) this.sound?.crouch(crouched);
    this.wasCrouched = crouched;
  }

  private updateNoise(speed: number): void {
    let level: NoiseLevel = 0;
    if (this.grounded && speed > 0.3) {
      level = this.isCrouching() ? 1 : speed > CONFIG.player.speed * 1.2 ? 3 : 2;
    }
    this.noise.level = this.climb ? 2 : level;
    this.noise.impact = this.bang;
    this.noise.air = !this.grounded;
    this.bang = false;
  }

  private updateMovement(dt: number): void {
    this.updateStance(dt);
    const forward = this.tmpForward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = this.tmpRight.set(-forward.z, 0, forward.x);
    const move = this.tmpMove.set(0, 0, 0);
    if (this.downTime === null) {
      if (this.keys['KeyW']) move.add(forward);
      if (this.keys['KeyS']) move.sub(forward);
      if (this.keys['KeyD']) move.add(right);
      if (this.keys['KeyA']) move.sub(right);
    }

    const sprint = this.isSprinting();
    const speed =
      CONFIG.player.speed *
      (this.inWater() ? 0.25 : this.isCrouching() ? 0.5 : sprint ? CONFIG.player.sprintMultiplier : 1);

    move.normalize().multiplyScalar(speed);
    const rate = this.downTime !== null ? 6 : this.grounded ? 11 : 6;
    this.velocity.lerp(move, 1 - Math.exp(-rate * dt));

    this.turnRate = 0;
    if (move.lengthSq() > 0) {
      const diff = Math.atan2(move.x, move.z) - this.group.rotation.y;
      const step =
        Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-10 * dt));
      this.group.rotation.y += step;
      this.turnRate = dt > 0 ? step / dt : 0;
    }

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

  /** Zıplama tuşu: yalnızca niyet kaydedilir; asıl karar tryJump'ta verilir */
  private jump(): void {
    this.intent.press();
  }

  /** Bekleyen zıplama isteği: asılıyken çekilme, yerdeyken tırmanma ya da zıplama */
  private tryJump(): void {
    if (!this.intent.pending || this.climb) return;
    if (this.hang) {
      this.intent.consume();
      this.pullUp();
      return;
    }
    if (!this.intent.available) return;
    this.intent.consume();
    if (this.downTime !== null || this.crouch > 0.3) return;
    const pos = this.group.position;
    const ledge = this.grounded
      ? findMantleLedge(pos, this.group.rotation.y, this.obstacles, CONFIG.player.radius)
      : null;
    if (ledge) {
      this.startClimb(pos, ledge.tx, ledge.tz, ledge.top, false);
      return;
    }
    this.velocityY = JUMP_SPEED;
    this.grounded = false;
    this.sound?.jump();
    this.bang = true;
    this.model.punch(JUMP_PUNCH);
  }

  private collapse(): void {
    this.climb = null;
    this.hang = null;
    if (this.downTime === null) this.downTime = 0;
  }

  private crouchPose(): number {
    return Math.min(1, Math.max(this.crouch, this.landing));
  }

  private isCrouching(): boolean {
    return this.grounded && (!!this.keys['KeyC'] || this.crouch > 0.3);
  }

  private isSprinting(): boolean {
    const shift = this.keys['ShiftLeft'] || this.keys['ShiftRight'];
    return !!shift && !this.isCrouching() && this.downTime === null;
  }

  private bodyHeight(crouched: boolean): number {
    return CONFIG.player.height * (crouched ? CROUCH_RATIO : 1);
  }

  private updateStance(dt: number): void {
    const y = this.group.position.y;
    const blocked =
      this.crouch > 0.5 &&
      this.obstacles.some(
        (b) =>
          this.touches(b, CONFIG.player.radius) &&
          b.y0 > y + 0.5 &&
          b.y0 < y + this.bodyHeight(false),
      );
    // Kirişin altına girerken otomatik eğilir: C'ye basmak gerekmez
    const low = this.lowCeiling(y);
    const want =
      this.downTime === null && (this.keys['KeyC'] || blocked || low) ? 1 : 0;
    this.crouch = THREE.MathUtils.damp(this.crouch, want, 14, dt);
    this.landing = THREE.MathUtils.damp(this.landing, 0, 7, dt);

    if (this.downTime === null) return;
    const before = this.downTime;
    this.downTime += dt;
    const t = this.downTime;
    if (before < FALL_TIME && t >= FALL_TIME) {
      this.sound?.bodyFall();
      this.bang = true;
    }
    const riseAt = FALL_TIME + LIE_TIME;
    if (before < riseAt && t >= riseAt) this.sound?.getUp(RISE_TIME);
    const rise = (t - FALL_TIME - LIE_TIME) / RISE_TIME;
    this.down =
      rise > 0
        ? 1 - THREE.MathUtils.smoothstep(rise, 0, 0.7)
        : Math.min(1, t / FALL_TIME) ** 2;
    if (rise > 0) this.landing = Math.sin(Math.PI * Math.min(rise, 1));
    if (rise >= 1) {
      this.downTime = null;
      this.down = 0;
    }
  }

  /** Havadayken yakın bir kenar ayağın üstündeyse tutunulur */
  private tryGrab(): void {
    if (this.hangCooldown > 0) return;
    const pos = this.group.position;
    const hit = findHangLedge(pos, this.group.rotation.y, this.obstacles, CONFIG.player.radius);
    if (!hit) return;
    this.hang = { x: pos.x, z: pos.z, top: hit.top, tx: hit.tx, tz: hit.tz };
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = false;
    this.sound?.hang();
  }

  /** Asılı gövde kenara bağlı kalır. S ya da C ile bırakılır. Asılıyken true döner. */
  private updateHang(dt: number): boolean {
    const h = this.hang;
    if (!h) return false;
    const pos = this.group.position;
    // Gövde dışarıdan taşındıysa (ölüm, ışınlanma) asılma biter
    if (Math.hypot(pos.x - h.x, pos.z - h.z) > 0.6) {
      this.hang = null;
      return false;
    }
    pos.x = h.x;
    pos.z = h.z;
    pos.y = THREE.MathUtils.damp(pos.y, h.top - HANG_DROP, 18, dt);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = false;
    if (this.keys['KeyS'] || this.keys['KeyC']) {
      this.dropHang();
      return false;
    }
    return true;
  }

  private dropHang(): void {
    this.hang = null;
    this.hangCooldown = 0.45;
    this.velocityY = -1.2;
    this.sound?.drop();
  }

  private pullUp(): void {
    const h = this.hang;
    if (!h) return;
    this.hang = null;
    this.startClimb(this.group.position, h.tx, h.tz, h.top, true);
  }

  private startClimb(from: Point, tx: number, tz: number, top: number, fromHang: boolean): void {
    this.climb = {
      start: { x: from.x, y: from.y, z: from.z },
      tx,
      tz,
      top,
      t: 0,
      time: fromHang ? HANG_CLIMB_TIME : MANTLE_TIME,
    };
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    if (fromHang) this.sound?.pullUp();
    else this.sound?.vault();
  }

  /** Tırmanırken true döner; bu sırada normal hareket ve çarpışma çalışmaz */
  private updateClimb(dt: number): boolean {
    const c = this.climb;
    if (!c) return false;
    c.t = Math.min(1, c.t + dt / c.time);
    const p = climbPath(c.t, c.start, c.top, c.tx, c.tz);
    this.group.position.set(p.x, p.y, p.z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    if (c.t >= 1) {
      this.climb = null;
      this.sound?.vaultEnd();
    }
    return true;
  }

  /** Ayakta geçilemeyen ama eğilerek geçilebilen engel (kiriş) yakınında mı */
  private lowCeiling(y: number): boolean {
    const standing = this.bodyHeight(false);
    const crouched = this.bodyHeight(true);
    return this.obstacles.some(
      (b) =>
        b.y0 > crouched + 0.02 &&
        b.y0 < standing &&
        b.y1 > y + 0.5 &&
        this.touches(b, CONFIG.player.radius + 0.3),
    );
  }

  private touches(b: Box, radius: number): boolean {
    const { x, z } = this.group.position;
    if (b.rot !== undefined) return orientedTouches(b, x, z, radius);
    const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0);
    const dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0);
    return dx * dx + dz * dz < radius * radius;
  }

  private resolveObstacles(): void {
    const pos = this.group.position;
    const radius = CONFIG.player.radius;
    const height = this.bodyHeight(this.crouch > 0.5);
    for (const b of this.obstacles) {
      if (
        b.y1 <= pos.y + 0.05 ||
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

  private inWater(): boolean {
    const p = this.group.position;
    return p.y < -0.3 && poolAt(p.x, p.z, this.world) !== null;
  }

  private updateVertical(dt: number): void {
    const pos = this.group.position;
    const pool = poolAt(pos.x, pos.z, this.world);
    if (pos.y < -0.3) {
      // Çukurdayken havuz duvarından dışarı çıkılamaz
      const near = pool ?? poolAt(this.pivot.x, this.pivot.z, this.world);
      if (near) {
        const dx = pos.x - near.x;
        const dz = pos.z - near.z;
        const d = Math.hypot(dx, dz);
        const max = near.r - CONFIG.player.radius;
        if (d > max) {
          pos.x = near.x + (dx / d) * max;
          pos.z = near.z + (dz / d) * max;
        }
        // Batıp çıkarak çırpınma
        const bob = -1.35 + Math.sin(performance.now() / 130) * 0.22;
        pos.y = THREE.MathUtils.damp(pos.y, Math.max(bob, -POOL_DEPTH), 3, dt);
        this.velocityY = 0;
        this.grounded = false;
        return;
      }
    }
    const before = pos.y;
    const height = this.bodyHeight(this.crouch > 0.5);
    this.velocityY -= CONFIG.player.gravity * dt;
    pos.y += this.velocityY * dt;

    let ground = pool ? -POOL_DEPTH : 0;
    for (const b of this.obstacles) {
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
      this.sound?.land(impact, this.surface(), impact > HARD_LANDING);
      if (impact >= CONFIG.audio.landMinSpeed) this.bang = true;
      if (impact > HARD_LANDING) this.collapse();
      else if (impact > SOFT_LANDING) this.landing = 0.9;
    }
    pos.y = ground;
    this.velocityY = 0;
    this.grounded = true;
  }

  private resolveCollisions(): void {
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

  private resolvePillars(): void {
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

  private circleSegmentPush(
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

  private updateCamera(dt: number): void {
    this.clampPitch();

    const goal = this.group.position.clone();
    goal.y +=
      CONFIG.player.cameraHeight *
      (1 - 0.3 * this.crouchPose() - 0.7 * this.down);
    // Yatayda gecikme yok (nişan yüzmesin); yalnızca yükseklik yumuşatılır
    const smoothing = Math.min(CONFIG.player.cameraSmoothing, 0.95);
    const y = dt === 0 ? goal.y : THREE.MathUtils.lerp(this.pivot.y, goal.y, 1 - Math.pow(1 - smoothing, dt * 60));
    this.pivot.set(goal.x, y, goal.z);

    const look = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );

    if (this.mode === 'first') {
      this.camera.position.copy(goal);
      this.camera.lookAt(goal.add(look));
      this.setBodyVisible(false);
      return;
    }

    const { cameraMinDistance: min, cameraMaxDistance: max } = CONFIG.player;
    const wanted = THREE.MathUtils.clamp(CONFIG.player.cameraDistance, min, max);
    this.viewDistance = dt === 0 ? wanted : THREE.MathUtils.damp(this.viewDistance, wanted, 10, dt);
    const desired = this.pivot
      .clone()
      .addScaledVector(look, -this.viewDistance);
    desired.x -= Math.cos(this.yaw) * CONFIG.player.shoulderOffset;
    desired.z += Math.sin(this.yaw) * CONFIG.player.shoulderOffset;
    desired.y += CONFIG.player.cameraLift;

    let free = this.freeFraction(goal, desired);
    const floor = Math.max(this.group.position.y, 0) + CAMERA_FLOOR;
    if (desired.y < floor && goal.y > floor) {
      free = Math.min(free, (goal.y - floor) / (goal.y - desired.y));
    }
    this.zoom =
      free < this.zoom || dt === 0
        ? free
        : THREE.MathUtils.damp(this.zoom, free, CAMERA_RETURN, dt);
    this.camera.position.lerpVectors(goal, desired, this.zoom);
    // Kamera hedefe değil bakış yönüne döner: nişan her açıda gezebilir
    this.camera.lookAt(look.add(this.camera.position));
    this.setBodyVisible(
      this.camera.position.distanceTo(goal) > HIDE_BODY_DISTANCE,
    );
  }

  private freeFraction(from: THREE.Vector3, to: THREE.Vector3): number {
    const length = from.distanceTo(to);
    const steps = Math.ceil(length / CAMERA_STEP);
    const top = CONFIG.world.wallHeight + 0.14 + CAMERA_RADIUS;
    const point = new THREE.Vector3();

    for (let i = 1; i <= steps; i++) {
      point.lerpVectors(from, to, i / steps);
      if (point.y < top && this.hitsObstacle(point.x, point.z)) {
        return (i - 1) / steps;
      }
    }
    return 1;
  }

  private hitsObstacle(x: number, z: number): boolean {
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

  private setBodyVisible(visible: boolean): void {
    this.model.root.visible = visible;
    // Fener açıkken isim etiketi nişanın önünü kapatmasın
    this.nameSprite.visible = visible && !this.uvEnabled;
  }

  private updateCurrentRoom(): void {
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