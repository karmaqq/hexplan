import * as THREE from "three";
import { CONFIG, type WorldState, POOL_DEPTH, poolAt } from "../core/world";
import { type WallSegment } from "../world/RoomBuilder";
import type { Box, NoiseLevel } from "../rooms/types";
import { orientedPush, orientedTouches } from "../rooms/boxMath";
import { roomAt } from "../ui/interface";
import {
  findLadder,
  ladderPath,
  ladderTime,
  LADDER_PART,
  type Ladder,
  type Point,
} from "../world/ladders";
import { CharacterModel, type Gesture } from "./character";
import { JumpIntent } from "./movementRules";
import { type SoundSystem, type Surface } from "../audio/SoundSystem";

const MODEL_HEIGHT = 1.85;
const FIRST_PITCH_LIMIT = Math.PI / 2 - 0.12;
const MOUSE_SPIKE = 300;
const CAMERA_RADIUS = 0.18;
const CAMERA_STEP = 0.08;
const CAMERA_RETURN = 6;
const HIDE_BODY_DISTANCE = 0.9;
/** Karakter bir karede bundan uzağa taşınırsa (ışınlanma, ölüm) kamera anında yetişir */
const FOLLOW_SNAP = 4;
/** Serbest alanın dışında kameranın en fazla geride kalacağı mesafe */
const FOLLOW_MAX_LAG = 1.4;
/** Kamera yere bundan fazla yaklaşmaz; yukarı bakarken karaktere sokulur */
const CAMERA_FLOOR = 0.25;
const CAMERA_CEILING = 0.3;
/** Çömelik sessiz zıplamanın hızı: yaklaşık yarım metre */
const SNEAK_JUMP_SPEED = 4;
const AIM_RANGE = 40;
const UV_POWER = 4;
/** 1. şahısta demetin nişanla buluştuğu sabit mesafe (m) */
const UV_FOCUS = 6;
/** 3. şahısta fenerin hafif yukarı açısı (radyan) */
const LAMP_PITCH = 0.08;
/** Etkileşimde eşyaya dönmeye ayrılan süre (sn) */
const FACE_TIME = 0.45;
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
  mode: "third" | "first" = "third";
  uvEnabled = false;
  /** Tuşlarla istenen yürüme yönü (dünya açısı); tuş yoksa null */
  private moveHeading: number | null = null;
  /** E ile etkileşimde dönülecek yön ve kalan süre */
  private focusHeading = 0;
  private focusTime = 0;
  private readonly lampAim = new THREE.Vector3();
  /** Kameranın yumuşatılmış bakış açıları */
  private viewYaw = 0;
  private viewPitch = 0;
  private lastMode: "third" | "first" = "third";
  /** Bu karenin başındaki konum (havuz duvarı hesabı için) */
  private readonly prevPos = new THREE.Vector3();
  private uvLevel = 0;
  private uvTime = 0;
  private uvWasOn = false;
  private armWeight = 0;
  /** Kol yeterince kalktı mı: fener ancak o zaman yanar */
  get lampReady(): boolean {
    return (
      this.holding === "uvLamp" && (this.armWeight > 0.7 || this.swimTime > 0)
    );
  }

  /** Kolun fener duruşundaki ağırlığı (0 indirilmiş, 1 kalkık) */
  get lampRaise(): number {
    return this.armWeight;
  }

  get headAnchor(): THREE.Group {
    return this.model.headAnchor;
  }

  headsetSound(on: boolean): void {
    this.sound?.headset(on);
  }

  headsetMuffle(on: boolean): void {
    this.sound?.setMuffled(on);
  }

  /** Düzenek başında: karakter yerine yanaşır, yüzünü döner, süre boyunca yürümez */
  private station: { x: number; z: number; faceX: number; faceZ: number; time: number } | null = null;

  useStation(x: number, z: number, faceX: number, faceZ: number, time: number): void {
    this.station = { x, z, faceX, faceZ, time };
  }

  private updateStation(dt: number): void {
    const s = this.station;
    if (!s) return;
    const pos = this.group.position;
    pos.x = THREE.MathUtils.damp(pos.x, s.x, 10, dt);
    pos.z = THREE.MathUtils.damp(pos.z, s.z, 10, dt);
    this.faceTowards(s.faceX, s.faceZ);
    s.time -= dt;
    if (s.time <= 0 || this.downTime !== null) this.station = null;
  }

  /** Çarpılmışken yürüyemez ve zıplayamaz (mechanics/electricShock) */
  stunned = false;

  /** Karakter gövdesi (titreme gibi etkiler için) */
  get body(): THREE.Object3D {
    return this.model.root;
  }

  /** Nişangâhtan çıkan ışın (kopya) */
  aimRay(): THREE.Ray {
    this.raycaster.setFromCamera(this.aimNdc, this.camera);
    return this.raycaster.ray.clone();
  }

  takeLampSound(): void {
    this.sound?.lampTake();
  }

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
  /** Sessiz zıplama havada sürüyor */
  private sneaking = false;
  /** Her zıplamada değişen öndeki ayak */
  private leadFoot: 0 | 1 = 0;
  private aimTick = 0;
  private swimTime = 0;
  /** Eldeki eşya (ItemSystem bildirir) */
  holding: string | null = null;
  /** Ölüm mekaniği tarafından bağlanır */
  onDeath: (() => void) | null = null;

  /** Karakter hareketi ve sesi birlikte oynatılır */
  private hover = 0;
  private hoverTarget = 0;

  push(x: number, z: number): void {
    this.velocity.x += x;
    this.velocity.z += z;
  }

  levitate(height: number): void {
    this.hoverTarget = height;
  }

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
  /** Oyuncunun tek ışık kaynağı: eldeki UV fener */
  private readonly uvLight: THREE.SpotLight;
  private turnRate = 0;
  private readonly velocity = new THREE.Vector3();
  private obstacles: Box[] = [];
  velocityY = 0;
  private grounded = true;
  private crouch = 0;
  private landing = 0;
  private down = 0;
  private downTime: number | null = null;
  private readonly pivot = new THREE.Vector3();
  private zoom = 1;
  /** Aktif tırmanma: başlangıç, iniş noktası, üst yüzey, ilerleme (0..1) */
  private climb: {
    start: Point;
    ladder: Ladder;
    t: number;
    dir: number;
  } | null = null;
  private ladders: readonly Ladder[] = [];
  /** Asılı durum: tutunulan kenar ve gövdenin yatay konumu */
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
    this.group.name = "player";

    // Kapalıyken şiddeti 0; sahneden çıkarılmaz (gölgelendiriciler yeniden derlenmesin)
    this.uvLight = new THREE.SpotLight(CONFIG.player.uvColor, 0);
    this.uvLight.penumbra = 0.6;
    this.uvLight.decay = 1.5;
    this.group.add(this.uvLight, this.uvLight.target);

    this.refreshAppearance();

    const spawn = this.world.rooms[CONFIG.player.spawnRoom].center;
    this.group.position.set(spawn.x, 0, spawn.z);
    this.group.rotation.y = this.yaw;

    this.viewYaw = this.yaw;
    this.viewPitch = this.pitch;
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
  }

  /** 3. şahısta karakteri etkileşime girdiği noktaya döndürür */
  faceTowards(x: number, z: number): void {
    const dx = x - this.group.position.x;
    const dz = z - this.group.position.z;
    if (Math.hypot(dx, dz) < 0.15) return;
    this.focusHeading = Math.atan2(dx, dz);
    this.focusTime = FACE_TIME;
  }

  /**
   * Fenerin tutulduğu nokta. 1. şahıs: ekran merkezinde sabit uzaklık;
   * ışının çarptığı yüzeye bağlı değildir, dönerken titremez.
   * 3. şahıs: karakterin önü; kameradan etkilenmez.
   */
  private lampTarget(from: THREE.Vector3): THREE.Vector3 {
    if (this.mode === "first") {
      this.camera.updateMatrixWorld();
      return this.camera.localToWorld(this.lampAim.set(0, 0, -UV_FOCUS));
    }
    const yaw = this.group.rotation.y;
    const flat = Math.cos(LAMP_PITCH) * 4;
    return this.lampAim.set(
      from.x + Math.sin(yaw) * flat,
      from.y + Math.sin(LAMP_PITCH) * 4,
      from.z + Math.cos(yaw) * flat,
    );
  }

  /**
   * Gövdenin yönünü belirleyen tek yer. 1. şahıs: fareyle birlikte döner.
   * 3. şahıs: yürüdüğü yöne döner; dururken kamera dönse de yerinde kalır.
   */
  private updateBody(dt: number): void {
    this.turnRate = 0;
    if (this.mode === "first") {
      this.group.rotation.y = this.yaw;
      return;
    }
    const pos = this.group.position;
    let target: number | null = null;
    if (this.climb) target = this.climb.ladder.yaw;
    else if (this.downTime === null) {
      // Yürümek etkileşim dönüşünü iptal eder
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

  /** Kafa bakış yönünü takip eder; bakış arkaya kayınca yumuşakça düz konuma döner */
  private updateHead(dt: number): void {
    const { headTurnLimit, headPitchLimit } = CONFIG.player;
    if (this.mode === "first") {
      this.model.aimHead(0, this.pitch, dt);
      return;
    }
    const raw = this.yaw - this.group.rotation.y;
    const diff = Math.atan2(Math.sin(raw), Math.cos(raw));
    // Arkaya bakarken kafa sağa / sola sıçramasın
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

  /** Nişan ayarlarını ekrana uygular */
  applyCrosshair(): void {
    const ui = CONFIG.ui;
    // 1. şahısta nişan her zaman ekranın merkezindedir
    const first = this.mode === "first";
    const cx = first ? 50 : ui.crosshairX;
    const cy = first ? 50 : ui.crosshairY;
    this.aimNdc.set(cx / 50 - 1, 1 - cy / 50);
    const el = document.getElementById("crosshair");
    if (!el) return;
    const size = ui.crosshairSize;
    const color = ui.crosshairColor;
    const cross = ui.crosshairStyle === "artı";
    Object.assign(el.style, {
      display: ui.showCrosshair ? "" : "none",
      left: `${cx}%`,
      top: `${cy}%`,
      width: `${size}px`,
      height: `${size}px`,
      marginLeft: `${-size / 2}px`,
      marginTop: `${-size / 2}px`,
      border: ui.crosshairStyle === "halka" ? `2px solid ${color}` : "none",
      borderRadius: cross ? "0" : "50%",
      background: cross
        ? `linear-gradient(${color},${color}) center/2px 100% no-repeat, linear-gradient(${color},${color}) center/100% 2px no-repeat`
        : ui.crosshairStyle === "nokta"
          ? color
          : "none",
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
    const want = this.holdStyle() === "lamp" && this.swimTime === 0 ? 1 : 0;
    this.armWeight = THREE.MathUtils.damp(this.armWeight, want, 9, dt);
    this.group.updateMatrixWorld(true);
    const flat = Math.hypot(
      this.aimPoint.x - this.group.position.x,
      this.aimPoint.z - this.group.position.z,
    );
    const pitch =
      this.mode === "first"
        ? Math.atan2(
            this.aimPoint.y - this.group.position.y - 1.2,
            Math.max(flat, 0.3),
          )
        : LAMP_PITCH;
    this.model.aimArm(this.aimPoint, pitch, this.armWeight);

    if (!this.lamp) return;
    this.lamp.updateWorldMatrix(true, false);
    // Kol kalkıkken fener hedefine döner, değilse eli takip eder
    if (this.armWeight > 0.5 || this.mode === "first") {
      this.lamp.lookAt(
        this.lampTarget(this.lamp.getWorldPosition(this.lampAim)),
      );
    } else this.lamp.rotation.set(Math.PI / 2, 0, 0);
  }

  private syncLight(dt: number): void {
    if (this.uvEnabled !== this.uvWasOn) {
      this.uvWasOn = this.uvEnabled;
      this.sound?.lamp(this.uvEnabled);
    }
    this.audioMotion.uv = this.uvEnabled;
    // Fener açılırken kısa bir titremeyle yanar, kapanırken hızla söner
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

    // UV fenerin ucundan, fenerin tutulduğu yöne
    lamp.updateWorldMatrix(true, false);
    const from = lamp.localToWorld(new THREE.Vector3(0, 0, 0.15));
    const to = this.lampTarget(from)
      .clone()
      .sub(from)
      .normalize()
      .multiplyScalar(4)
      .add(from);
    this.uvOrigin.copy(from);
    this.uvDirection.subVectors(to, from).normalize();
    this.uvLight.position.copy(this.group.worldToLocal(from));
    this.uvLight.target.position.copy(this.group.worldToLocal(to));
  }

  private createNameSprite(name: string): THREE.Sprite {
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
    return this.group.position.y > 0.05 ? "platform" : "floor";
  }

  private bindEvents(): void {
    window.addEventListener(
      "wheel",
      (e) => {
        // Ayar panelinde kaydırırken kamera oynamasın
        if ((e.target as HTMLElement).tagName !== "CANVAS") return;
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
      if ((e.target as HTMLInputElement).type === "text") return;
      if (e.code.startsWith("Alt")) {
        e.preventDefault();
        this.releaseKeys();
        return;
      }
      this.keys[e.code] = true;
      if (e.code === "Space") e.preventDefault();
      if (e.code === "Space" && !e.repeat) this.jump();
      if (e.code === "KeyH" && !e.repeat && this.grounded) this.collapse();
      if (e.code === "KeyV" && !e.repeat) {
        this.mode = this.mode === "third" ? "first" : "third";
        this.sound?.cameraToggle(this.mode === "first");
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener("blur", () => this.releaseKeys());

    this.domElement.addEventListener("click", () => {
      if (!this.pointerLocked) {
        this.domElement.requestPointerLock();
        return;
      }
      this.tryTeleportBoard();
    });

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      if (!this.pointerLocked) {
        this.releaseKeys();
      }
      const crosshair = document.getElementById("crosshair");
      if (crosshair) {
        crosshair.style.opacity = this.pointerLocked ? "1" : "0";
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (!this.pointerLocked) {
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

  private tryTeleportBoard(): void {
    const scene = this.group.parent;
    if (!CONFIG.debug.teleport || !scene || this.currentRoomId !== 0) return; // pano yalnızca merkez odadan

    const targets: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (
        obj.name === "teleport-board" ||
        obj.parent?.name === "teleport-board"
      ) {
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
    this.teleportToRoom(targetId);
  }

  /** Odanın merkezine ışınlar (merkezdeki pano ve geliştirici paneli kullanır) */
  teleportToRoom(roomId: number): void {
    const targetRoom = this.world.rooms[roomId];
    if (!targetRoom) return;

    this.climb = null;
    this.group.position.set(targetRoom.center.x, 0, targetRoom.center.z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    // Merkezde alçak bir platform varsa (pirana taşı) üstüne in
    for (const b of this.obstacles) {
      if (b.y1 <= 0.5 && this.touches(b, 0.1)) this.group.position.y = b.y1;
    }
    this.currentRoomId = targetRoom.id;
    this.pivot.set(
      targetRoom.center.x,
      CONFIG.player.cameraHeight,
      targetRoom.center.z,
    );
    this.updateCamera(0);
    this.sound?.roomEnter();
  }

  /** Basılı tuşları bırakır (duraklatma, odak kaybı, fare kilidinin çözülmesi) */
  releaseKeys(): void {
    for (const code in this.keys) this.keys[code] = false;
  }

  /** Kamerayı bulunduğu yere göre yeniden kurar; duraklatılmışken panel ayarları görünsün diye */
  refreshView(): void {
    this.updateCamera(0);
  }

  private clampPitch(): void {
    const third = this.mode === "third";
    this.pitch = THREE.MathUtils.clamp(
      this.pitch,
      third ? -CONFIG.player.pitchDown : -FIRST_PITCH_LIMIT,
      third ? CONFIG.player.pitchUp : FIRST_PITCH_LIMIT,
    );
  }

  update(dt: number): void {
    this.syncMode();
    this.prevPos.copy(this.group.position);
    this.moveHeading = null;
    const { x, z } = this.group.position;
    this.intent.step(dt, this.grounded);
    this.tryJump();
    const climbing = this.updateClimb(dt);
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
    this.hover = THREE.MathUtils.damp(this.hover, this.hoverTarget, 2.5, dt);
    this.hoverTarget = 0;
    this.model.update(dt, {
      hover: this.hover,
      speed,
      turnRate: this.turnRate,
      air: airborne ? this.velocityY : null,
      leadFoot: this.leadFoot,
      crouch: this.crouchPose(),
      down: this.down,
      sprinting: this.isSprinting(),
      ...this.localDirection(),
      hold: this.holdStyle(),
      ladderTop: this.climbPose().ladderTop,
      ladder: this.climbPose().ladder,
    });
    this.updateHead(dt);
    const wasSwimming = this.swimTime;
    this.swimTime = this.inWater() ? this.swimTime + dt : 0;
    // Suya giriş ve çırpınma sesleri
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
    // Ağır işlem: fener kapalıyken her 3 karede bir yeterli
    if (this.aimTick++ % 3 === 0 || this.uvEnabled) this.updateAim(dt);
    this.updateArm(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  /** Görünüm V ile ya da ayar panelinden değişince bir kez çalışır */
  private syncMode(): void {
    if (this.mode === this.lastMode) return;
    this.lastMode = this.mode;
    // 3. şahsa geçerken kamera kafadan geriye doğru açılır
    if (this.mode === "third") this.viewDistance = 0.4;
    this.applyCrosshair();
  }

  private localDirection(): { forward: number; strafe: number } {
    // Serbest yürüyüşte karakter döndüğü yöne hep ileri adım atar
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

  private holdStyle(): "lamp" | "carry" | "small" | null {
    const item = this.holding;
    if (!item || this.downTime !== null) return null;
    if (item === "uvLamp") return "lamp";
    return ["wood", "raft", "bag"].includes(item) ? "carry" : "small";
  }

  private updateSound(speed: number): void {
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
      this.sound?.footstep(foot, gait, this.surface());
    }

    const crouched = this.crouch > 0.5;
    if (crouched !== this.wasCrouched) this.sound?.crouch(crouched);
    this.wasCrouched = crouched;
  }

  private updateNoise(speed: number): void {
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

  private updateMovement(dt: number): void {
    this.updateStance(dt);
    const forward = this.tmpForward.set(
      Math.sin(this.yaw),
      0,
      Math.cos(this.yaw),
    );
    const right = this.tmpRight.set(-forward.z, 0, forward.x);
    const move = this.tmpMove.set(0, 0, 0);
    if (this.downTime === null && !this.station && !this.stunned) {
      if (this.keys["KeyW"]) move.add(forward);
      if (this.keys["KeyS"]) move.sub(forward);
      if (this.keys["KeyD"]) move.add(right);
      if (this.keys["KeyA"]) move.sub(right);
    }

    const sprint = this.isSprinting();
    const speed =
      CONFIG.player.speed *
      (this.inWater()
        ? 0.25
        : this.isCrouching()
          ? CONFIG.player.crouchMultiplier
          : sprint
            ? CONFIG.player.sprintMultiplier
            : 1);

    move.normalize().multiplyScalar(speed);
    const rate = this.downTime !== null ? 6 : this.grounded ? 11 : 6;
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

  /** Zıplama tuşu: yalnızca niyet kaydedilir; asıl karar tryJump'ta verilir */
  private jump(): void {
    if (this.station || this.stunned) return;
    this.intent.press();
  }

  /** Bekleyen zıplama isteği: asılıyken çekilme, yerdeyken tırmanma ya da zıplama */
  private tryJump(): void {
    // Boşluk basılı tutuldukça yere değer değmez yeniden zıplanır
    if (
      this.keys["Space"] &&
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

  private collapse(): void {
    this.climb = null;
    if (this.downTime === null) this.downTime = 0;
  }

  private crouchPose(): number {
    return Math.min(1, Math.max(this.crouch, this.landing));
  }

  private isCrouching(): boolean {
    return this.grounded && (!!this.keys["KeyC"] || this.crouch > 0.3);
  }

  private isSprinting(): boolean {
    const shift = this.keys["ShiftLeft"] || this.keys["ShiftRight"];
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
    const want =
      this.downTime === null && (this.keys["KeyC"] || blocked || this.sneaking)
        ? 1
        : 0;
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

  setLadders(ladders: readonly Ladder[]): void {
    this.ladders = ladders;
  }

  /** Ayaktaki merdivene Boşluk ile tutunur */
  private grabLadder(): boolean {
    const l = findLadder(this.group.position, this.ladders);
    if (!l) return false;
    const { x, y, z } = this.group.position;
    this.mount(l, { x, y, z }, 0);
    return true;
  }

  private mount(ladder: Ladder, start: Point, t: number): void {
    this.climb = { start, ladder, t, dir: t === 0 ? 1 : -1 };
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.sound?.ladder();
  }

  /** Tepede merdiven ağzındayken S ile inişe geçilir */
  private mountFromTop(): void {
    if (!this.keys["KeyS"] || !this.grounded || this.downTime !== null) return;
    const p = this.group.position;
    const l = this.ladders.find(
      (a) =>
        a.active &&
        Math.abs(p.y - a.top) < 0.15 &&
        Math.hypot(p.x - a.exitX, p.z - a.exitZ) < 0.55,
    );
    if (l) this.mount(l, { x: l.x, y: 0, z: l.z }, 1);
  }

  private climbPose(): { ladderTop: number | null; ladder: number | null } {
    const c = this.climb;
    if (!c) return { ladderTop: null, ladder: null };
    return c.t < LADDER_PART
      ? { ladderTop: null, ladder: c.t / LADDER_PART }
      : { ladderTop: (c.t - LADDER_PART) / (1 - LADDER_PART), ladder: null };
  }

  /** Merdivendeyken true döner: W çıkar, S indirir; tuş yoksa asılı bekler */
  private updateClimb(dt: number): boolean {
    if (!this.climb) this.mountFromTop();
    const c = this.climb;
    if (!c) return false;
    if (!c.ladder.active || this.downTime !== null) {
      this.climb = null;
      this.grounded = false;
      return false;
    }
    let dir = (this.keys["KeyW"] ? 1 : 0) - (this.keys["KeyS"] ? 1 : 0);
    // Kenarın üstündeki geçişte havada beklenmez: hareket son yönde tamamlanır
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
    // Üste varınca ya da dibe inince merdiven bırakılır
    if (c.t >= 1 && dir > 0) {
      this.climb = null;
      this.sound?.ladderEnd();
    } else if (c.t <= 0 && dir < 0) {
      this.climb = null;
    }
    return true;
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
      const near = pool ?? poolAt(this.prevPos.x, this.prevPos.z, this.world);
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
    // Açık zemin boşluğu: gövdenin merkezi içindeyse taban aşağıdadır
    for (const b of this.obstacles) {
      if (b.pit && Math.abs(pos.x - b.x) < b.w / 2 && Math.abs(pos.z - b.z) < b.d / 2) ground = -b.pit;
    }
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
      // Sessiz zıplamanın inişi duyulmaz; yüksekten düşüş yine ses çıkarır
      if (!this.sneaking || impact > SNEAK_JUMP_SPEED + 1) {
        this.sound?.land(impact, this.surface(), impact > HARD_LANDING);
        if (impact >= CONFIG.audio.landMinSpeed) this.bang = true;
      }
      this.sneaking = false;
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

  /**
   * Kameranın takip noktası. Serbest gezinme açıkken karakter küçük bir alanda
   * kamerayı oynatmadan yürür; dışına çıkınca kamera yumuşakça peşinden gelir.
   */
  private followPivot(goal: THREE.Vector3, dt: number): void {
    // Yükseklik: eğilme ve zıplamada sarsılmasın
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
    // Yakın zoomda alan küçülür: karakter kameranın içine girmesin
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
    // Kameraya doğru yürürken daha erken geri çekil: ayaklar ekrandan çıkmasın
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const excess = -(ox * fx + oz * fz) - this.viewDistance * 0.2;
    if (excess > 0) {
      ox += fx * excess;
      oz += fz * excess;
    }
    this.pivot.set(goal.x - ox, y, goal.z - oz);
  }

  private updateCamera(dt: number): void {
    this.clampPitch();

    const goal = this.group.position.clone();
    goal.y +=
      CONFIG.player.cameraHeight *
      (1 - 0.3 * this.crouchPose() - 0.7 * this.down);
    goal.y += this.hover;
    this.followPivot(goal, dt);

    // 1. şahısta fare birebir; 3. şahısta çok hafif yumuşatılır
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

    // Kamera tavanın üstüne çıkmaz
    const ceiling = CONFIG.world.wallHeight - CAMERA_CEILING;
    goal.y = Math.min(goal.y, ceiling);
    desired.y = Math.min(desired.y, ceiling);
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
      if (
        (point.y < top && this.hitsObstacle(point.x, point.z)) ||
        this.hitsSolid(point)
      ) {
        return (i - 1) / steps;
      }
    }
    return 1;
  }

  /** Lento, kapı paneli, kule gibi geniş engeller (ince direkler kamerayı zıplatmasın) */
  private hitsSolid(p: THREE.Vector3): boolean {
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
    this.nameSprite.visible = visible && !this.uvEnabled && CONFIG.ui.showPlayerName;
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
