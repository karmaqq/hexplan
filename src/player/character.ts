import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/* ═════════ CharacterModel ═════════ */

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                             KARAKTER MODELİ                                */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Tamamen prosedürel, dış dosya gerektirmez.                                */
/*  Ayaklar y = 0'da, karakterin yüzü +Z yönüne bakar, boyu ~1.85 birim.     */


export interface CharacterPalette {
  body: THREE.ColorRepresentation;
  accent: THREE.ColorRepresentation;
  visor: THREE.ColorRepresentation;
}

export interface CharacterMotion {
  /** Gerçek yatay hız (birim/sn), çarpışma sonrası ölçülen */
  speed: number;
  /** Dönüş hızı (rad/sn), + = sola */
  turnRate: number;
  sprinting: boolean;
  /** Havadaysa dikey hız, yerdeyse null */
  air?: number | null;
  /** 0 = dik, 1 = tam çömelmiş */
  crouch?: number;
  /** 0 = ayakta, 1 = yere serilmiş */
  down?: number;
  /** Hareketin gövdeye göre yönü: ileri (-1 geri) ve yan (+1 sol) */
  forward?: number;
  strafe?: number;
  /** Eldeki eşyanın tutuş biçimi */
  hold?: 'lamp' | 'carry' | 'small' | null;
  /** Tırmanma ilerlemesi (0..1); tırmanmıyorsa null */
  climb?: number | null;
  /** Asılma ağırlığı (0 = yok, 1 = tam asılı) */
  hang?: number;
}

export type Gesture = 'reach' | 'give' | 'throw' | 'press' | 'deny' | 'cheer' | 'stretch' | 'push' | 'take';
const GESTURE_TIME: Record<Gesture, number> = { reach: 0.55, give: 0.65, throw: 0.6, press: 0.4, deny: 0.7, cheer: 0.9, stretch: 2.2, push: 0.75, take: 1.45 };

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

interface Arm {
  shoulder: THREE.Group;
  elbow: THREE.Group;
}

const THIGH = 0.34;
const SHIN = 0.32;
const ANKLE_HEIGHT = 0.14;
const HIP_DROP = 0.02;

const SCARF_SEGMENTS = 12;
const SCARF_LENGTH = 0.56;

const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;

export class CharacterModel {
  readonly root = new THREE.Group();

  private aimYaw = 0;
  private aimPitch = 0;

  /** update() sonrasında çağrılır: kafayı bakış yönüne çevirir */
  aimHead(yaw: number, pitch: number, dt: number): void {
    this.aimYaw = THREE.MathUtils.damp(this.aimYaw, yaw, 14, dt);
    this.aimPitch = THREE.MathUtils.damp(this.aimPitch, pitch, 14, dt);
    this.head.rotation.y += this.aimYaw;
    this.head.rotation.x -= this.aimPitch;
  }

  /**
   * update() ve aimHead() sonrasında çağrılır. Fener duruşu: dirsek kapalı (V),
   * el yüzün sağ önünde. weight 0 = normal kol, 1 = tam duruş.
   */
  aimArm(_target: THREE.Vector3, pitch: number, weight: number): void {
    if (weight < 0.001) return;
    const { shoulder, elbow } = this.arms[1];
    const up = THREE.MathUtils.clamp(pitch, -0.7, 0.8);
    this.tPose.setFromEuler(this.tEuler.set(-0.7 - up * 0.6, 0, -0.22));
    shoulder.quaternion.slerp(this.tPose, weight);
    shoulder.updateWorldMatrix(true, false);
    // Ön kol yukarı, hafif ileri ve yüze doğru
    const dir = this.tDir.set(0.08, 0.95, 0.28 - up * 0.25).normalize();
    dir.applyQuaternion(this.root.getWorldQuaternion(this.tRoot));
    dir.applyQuaternion(shoulder.getWorldQuaternion(this.tShoulder).invert());
    this.tElbow.setFromUnitVectors(this.tDown, dir);
    elbow.quaternion.slerp(this.tElbow, weight);
  }

  private gesture: Gesture | null = null;
  private gestureTime = 0;
  private idle = 0;

  play(name: Gesture): void {
    this.gesture = name;
    this.gestureTime = 0;
  }

  /** Taşıma duruşu ve tek seferlik hareketler */
  private applyActions(dt: number, motion: CharacterMotion): void {
    const [left, right] = this.arms;
    if (motion.hold === 'carry') {
      for (const [arm, side] of [[left, 1], [right, -1]] as const) {
        arm.shoulder.rotation.set(-0.55, 0, side * 0.04);
        arm.elbow.rotation.set(-1.15, 0, -side * 0.25);
      }
    } else if (motion.hold === 'small') {
      right.shoulder.rotation.set(-0.3, 0, -0.14);
      right.elbow.rotation.set(-1.25, 0, 0);
    }

    // Uzun süre boş durunca gerinir
    this.idle = motion.speed < 0.1 && !motion.hold && !this.gesture ? this.idle + dt : 0;
    if (this.idle > 9) {
      this.idle = 0;
      this.play('stretch');
    }
    if (!this.gesture) return;
    if (this.gesture === 'stretch' && motion.speed > 0.2) this.gesture = null;
    if (!this.gesture) return;
    this.gestureTime += dt;
    const t = this.gestureTime / GESTURE_TIME[this.gesture];
    if (t >= 1) {
      this.gesture = null;
      return;
    }
    // 'take': uzan, bir an tut, geri çek; diğerleri tek yumuşak dalga
    const w = this.gesture === 'take'
      ? THREE.MathUtils.smoothstep(t, 0, 0.22) * (1 - THREE.MathUtils.smoothstep(t, 0.5, 0.85))
      : Math.sin(Math.PI * t);
    const set = (joint: THREE.Group, x: number, z = joint.rotation.z) => {
      joint.rotation.x = lerp(joint.rotation.x, x, w);
      joint.rotation.z = lerp(joint.rotation.z, z, w);
    };
    switch (this.gesture) {
      case 'reach':
        set(right.shoulder, -1.1);
        set(right.elbow, -0.2);
        this.spine.rotation.x += 0.45 * w;
        break;
      case 'take':
        // Yalnız sağ el kaideye uzanır, gövde ve baş hafifçe eşlik eder
        set(right.shoulder, -1.05, -0.1);
        set(right.elbow, -0.35);
        this.spine.rotation.x += 0.2 * w;
        this.spine.rotation.y += 0.18 * w;
        this.head.rotation.x += 0.2 * w;
        break;
      case 'give':
        for (const arm of this.arms) {
          set(arm.shoulder, -1.0);
          set(arm.elbow, -0.6);
        }
        this.spine.rotation.x += 0.2 * w;
        break;
      case 'throw': {
        const back = t < 0.4;
        set(right.shoulder, back ? 0.9 : -2.1, -0.35);
        set(right.elbow, back ? -1.8 : -0.15);
        this.spine.rotation.y += (back ? -0.5 : 0.35) * w;
        break;
      }
      case 'press':
        set(right.shoulder, -1.35);
        set(right.elbow, -0.25);
        break;
      case 'deny':
        this.head.rotation.y += Math.sin(t * Math.PI * 5) * 0.5 * w;
        break;
      case 'cheer':
        set(left.shoulder, -2.7, 0.35);
        set(right.shoulder, -2.7, -0.35);
        set(left.elbow, -0.4);
        set(right.elbow, -0.4);
        break;
      case 'push':
        // Kapıya iki elle yaslanıp itmek: kollar düz öne, gövde hafifçe öne eğilir
        set(left.shoulder, -1.5, 0.2);
        set(right.shoulder, -1.5, -0.2);
        set(left.elbow, -0.05);
        set(right.elbow, -0.05);
        this.spine.rotation.x += 0.28 * w;
        break;
      case 'stretch':
        set(left.shoulder, -2.9, 0.5);
        set(right.shoulder, -2.9, -0.5);
        this.spine.rotation.x -= 0.18 * w;
        break;
    }
  }

  /** Sağ elin bağlı olduğu dirsek */
  get handAnchor(): THREE.Group {
    return this.arms[1].elbow;
  }

  private readonly hips = new THREE.Group();
  private readonly spine = new THREE.Group();
  private readonly chest = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly core: THREE.Mesh;
  private readonly eyes: THREE.Mesh[] = [];
  private readonly legs: [Leg, Leg];
  private readonly arms: [Arm, Arm];
  private readonly scarf: THREE.BufferGeometry;

  /** Bu karede yere basan ayak (0 sol, 1 sağ); basma yoksa null */
  footfall: 0 | 1 | null = null;
  /** Adım sesini animasyona göre kaydırır (adım oranı) */
  footfallOffset = 0;
  private lastStep = -1;

  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();

  private time = 0;
  private phase = 0;
  private move = 0;
  private run = 0;
  private bank = 0;
  private blinkTimer = 2.5;
  private airWeight = 0;
  private rise = 0;
  /** Koşarak zıplarken önde giden bacak */
  private lead = 0;
  private fallSpeed = 0;
  private squash = 0;
  private squashSpeed = 0;
  private lastSpeed = 0;
  private accelLean = 0;
  /** Eklemlerin bir önceki karedeki açıları */
  private readonly smoothed = new Map<THREE.Object3D, { x: number; y: number; z: number }>();
  /** Yumuşatılan eklemler; bir kez kurulur, her karede yeniden dizilmez */
  private readonly smoothJointList: THREE.Object3D[];
  private hangWeight = 0;
  private readonly antenna: THREE.Group;
  /** aimArm için yeniden kullanılan geçici nesneler */
  private readonly tPose = new THREE.Quaternion();
  private readonly tEuler = new THREE.Euler();
  private readonly tRoot = new THREE.Quaternion();
  private readonly tShoulder = new THREE.Quaternion();
  private readonly tElbow = new THREE.Quaternion();
  private readonly tDir = new THREE.Vector3();
  private readonly tDown = new THREE.Vector3(0, -1, 0);

  constructor(palette: CharacterPalette) {
    this.root.name = 'character';

    /* ─────────────── Malzemeler ─────────────── */
    const shell = this.material({ color: palette.body, roughness: 0.38, metalness: 0.15 });
    const suit = this.material({ color: '#414c66', roughness: 0.75, metalness: 0.1 });
    const joint = this.material({ color: '#2a3245', roughness: 0.5, metalness: 0.4 });
    const trim = this.material({ color: palette.accent, roughness: 0.4, metalness: 0.3 });
    const cloth = this.material({
      color: palette.accent,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
    });
    const scarfMat = this.material({
      color: palette.accent,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    const glass = this.material({ color: '#080d18', roughness: 0.08, metalness: 0.7 });
    const glow = this.material({
      color: palette.visor,
      emissive: new THREE.Color(palette.visor),
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });

    /* ─────────────── İskelet ─────────────── */
    this.root.add(this.hips);
    this.hips.position.y = ANKLE_HEIGHT + THIGH + SHIN + HIP_DROP;
    this.hips.add(this.spine);
    this.spine.position.y = 0.04;
    this.spine.add(this.chest);

    /* ─────────────── Kalça ve Kemer ─────────────── */
    this.mesh(new RoundedBoxGeometry(0.31, 0.15, 0.21, 4, 0.065), suit, this.hips);
    const belt = this.mesh(new THREE.CylinderGeometry(0.158, 0.158, 0.05, 32), trim, this.hips);
    belt.position.y = 0.065;
    belt.scale.z = 0.74;
    const buckle = this.mesh(new RoundedBoxGeometry(0.07, 0.045, 0.03, 2, 0.012), glow, this.hips);
    buckle.position.set(0, 0.065, 0.118);

    /* ─────────────── Gövde ─────────────── */
    const torsoProfile = [
      [0.001, 0], [0.135, 0], [0.15, 0.08], [0.2, 0.23], [0.232, 0.33],
      [0.215, 0.41], [0.13, 0.475], [0.001, 0.49],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = this.mesh(new THREE.LatheGeometry(torsoProfile, 36), suit, this.chest);
    torso.position.y = 0.02;
    torso.scale.z = 0.74;

    // Göğüs ve sırt zırhı: gövde yüzeyini takip eden kısmi kabuklar
    const plateProfile = [
      [0.19, 0.17], [0.218, 0.23], [0.246, 0.33], [0.23, 0.41], [0.16, 0.47],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const plateMat = this.material({
      color: palette.body,
      roughness: 0.38,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    for (const center of [0, Math.PI]) {
      const plate = this.mesh(
        new THREE.LatheGeometry(plateProfile, 24, center - 1.05, 2.1),
        plateMat,
        this.chest
      );
      plate.position.y = 0.02;
      plate.scale.z = 0.76;
    }

    // Göğüs çekirdeği
    const coreRing = this.mesh(new THREE.TorusGeometry(0.058, 0.014, 10, 32), joint, this.chest);
    coreRing.position.set(0, 0.33, 0.186);
    this.core = this.mesh(new THREE.OctahedronGeometry(0.043, 0), glow, this.chest);
    this.core.position.set(0, 0.33, 0.19);

    /* ─────────────── Sırt Çantası ─────────────── */
    const pack = this.mesh(new RoundedBoxGeometry(0.25, 0.26, 0.11, 4, 0.045), shell, this.chest);
    pack.position.set(0, 0.23, -0.185);
    for (const x of [-0.062, 0.062]) {
      const strip = this.mesh(new THREE.CapsuleGeometry(0.016, 0.12, 4, 10), glow, this.chest);
      strip.position.set(x, 0.22, -0.242);
    }

    /* ─────────────── Boyun ve Atkı ─────────────── */
    const neck = this.mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 20), joint, this.chest);
    neck.position.y = 0.52;
    const collar = this.mesh(new THREE.TorusGeometry(0.108, 0.043, 12, 32), cloth, this.chest);
    collar.position.y = 0.495;
    collar.rotation.x = Math.PI / 2 + 0.12;

    this.scarf = this.createScarfGeometry();
    const scarfMesh = this.mesh(this.scarf, scarfMat, this.chest);
    scarfMesh.position.set(-0.11, 0.495, -0.11);
    scarfMesh.frustumCulled = false;

    /* ─────────────── Kafa ─────────────── */
    this.chest.add(this.head);
    this.head.position.y = 0.55;

    const skull = new THREE.Group();
    skull.position.y = 0.205;
    skull.scale.set(1.08, 0.95, 1);
    this.head.add(skull);

    const R = 0.245;
    this.mesh(new THREE.SphereGeometry(R, 40, 32), shell, skull);

    // Vizör: kask yüzeyine oturan küre dilimi (+Z yönü phi = PI/2)
    this.mesh(
      new THREE.SphereGeometry(R + 0.006, 40, 20, Math.PI / 2 - 1.1, 2.2, 1.12, 0.93),
      glass,
      skull
    );

    for (const x of [-0.078, 0.078]) {
      const y = -0.01;
      const z = Math.sqrt((R + 0.012) ** 2 - x * x - y * y);
      const eye = this.mesh(new THREE.CapsuleGeometry(0.022, 0.04, 4, 12), glow, skull);
      eye.position.set(x, y, z);
      eye.rotation.y = Math.atan2(x, z);
      eye.scale.z = 0.35;
      eye.castShadow = false;
      this.eyes.push(eye);
    }

    // Tepe şeridi
    const crest = this.mesh(new THREE.TorusGeometry(R + 0.002, 0.018, 8, 48, 2.4), trim, skull);
    crest.rotation.set(0, Math.PI / 2, 0.25);

    // Ense ışığı: oyun kamerası karakteri çoğunlukla arkadan görür
    const napeRadius = Math.sqrt(R * R - 0.075 * 0.075) + 0.002;
    const nape = this.mesh(new THREE.TorusGeometry(napeRadius, 0.013, 8, 32, 1.2), glow, skull);
    nape.position.y = -0.075;
    nape.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - 0.6);

    // Kulaklıklar
    for (const side of [-1, 1]) {
      const ear = this.mesh(new THREE.CylinderGeometry(0.082, 0.09, 0.055, 24), joint, skull);
      ear.position.set(side * (R + 0.008), -0.01, 0);
      ear.rotation.z = Math.PI / 2;
      const ring = this.mesh(new THREE.TorusGeometry(0.046, 0.011, 8, 24), glow, skull);
      ring.position.set(side * (R + 0.037), -0.01, 0);
      ring.rotation.y = Math.PI / 2;
    }

    // Anten (tek tarafta, geriye yatık)
    const antenna = new THREE.Group();
    antenna.position.set(-(R + 0.012), 0.04, -0.01);
    antenna.rotation.set(-0.5, 0, 0.12);
    this.antenna = antenna;
    skull.add(antenna);
    const stem = this.mesh(new THREE.CylinderGeometry(0.009, 0.013, 0.22, 8), joint, antenna);
    stem.position.y = 0.11;
    const tip = this.mesh(new THREE.SphereGeometry(0.028, 14, 12), glow, antenna);
    tip.position.y = 0.23;

    /* ─────────────── Kollar ve Bacaklar ─────────────── */
    // +X karakterin solu
    this.arms = [this.createArm(1, shell, suit, joint, trim), this.createArm(-1, shell, suit, joint, trim)];
    this.legs = [this.createLeg(1, shell, suit, joint, trim), this.createLeg(-1, shell, suit, joint, trim)];
    this.smoothJointList = [
      this.spine,
      this.head,
      ...this.arms.flatMap((a) => [a.shoulder, a.elbow]),
      ...this.legs.flatMap((l) => [l.hip, l.knee, l.ankle]),
    ];

    this.update(0, { speed: 0, turnRate: 0, sprinting: false });
  }

  /* ─────────────────── Güncelle ─────────────────── */
  /** Suda çırpınma; time = 0 iken duruşu sıfırlar. update() sonrasında çağrılır. */
  struggle(time: number): void {
    this.root.rotation.z = time > 0 ? Math.sin(time * 7) * 0.3 : 0;
    if (time <= 0) return;
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const wave = Math.sin(time * 13 + i * Math.PI);
      arm.shoulder.rotation.set(-2.3 + wave * 0.8, 0, side * (0.5 + wave * 0.35));
      arm.elbow.rotation.set(-0.6 - wave * 0.5, 0, 0);
    });
  }

  update(dt: number, motion: CharacterMotion): void {
    this.time += dt;
    const moving = motion.speed > 0.15;
    const airborne = motion.air != null;
    // Havada yürüyüş döngüsü durur, kalkıştaki koşu/yürüyüş hali korunur
    if (!airborne) {
      this.move = damp(this.move, moving ? 1 : 0, 10, dt);
      this.run = damp(this.run, moving && motion.sprinting ? 1 : 0, 7, dt);
      this.lead = Math.sin(this.phase) >= 0 ? 0 : 1;
    }
    const { run, time } = this;
    const move = this.move * (1 - this.airWeight);

    // Adım sıklığı gerçek hıza bağlı: duvara dayanınca yerinde yürümez
    if (moving && !airborne) {
      const stride = lerp(2.6, 3.8, run);
      const cadence = THREE.MathUtils.clamp(motion.speed / stride, 1.1, 2.7);
      this.phase += dt * Math.PI * 2 * cadence;
    }

    // Yürürken topuk vuruşu çeyrek döngüde, koşarken kalçanın indiği anda
    this.footfall = null;
    const contact = lerp(Math.PI / 2, Math.PI * 0.9, run) + this.footfallOffset * Math.PI;
    const step = Math.floor((this.phase - contact) / Math.PI);
    if (step > this.lastStep) {
      this.lastStep = step;
      if (moving && !airborne) this.footfall = step % 2 === 0 ? 0 : 1;
    }

    /* Bacaklar */
    const forward = motion.forward ?? 1;
    const strafe = motion.strafe ?? 0;
    const side = Math.abs(strafe);
    const ahead = Math.max(0, 1 - side); // yan adımda ileri salınım azalır
    let reach = 0;
    this.legs.forEach((leg, i) => {
      const p = this.phase + i * Math.PI;
      const hip = -Math.sin(p) * lerp(0.55, 0.85, run) * move * ahead * Math.sign(forward || 1);
      // Yan adım: bacaklar açılıp kapanır, birbirini geçmez
      const out = i === 0 ? 1 : -1;
      leg.hip.rotation.z = out * (0.17 + 0.17 * Math.sin(p) * Math.sign(strafe || 1)) * side * move;
      leg.ankle.rotation.z = -leg.hip.rotation.z;
      const knee = 0.04 + ((1 + Math.cos(p)) / 2) ** 2 * lerp(0.95, 1.7, run) * move;
      leg.hip.rotation.x = hip;
      leg.knee.rotation.x = knee;
      leg.ankle.rotation.x = -(hip + knee) * 0.85;
      reach = Math.max(reach, THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee));
    });

    // Kalça yüksekliği basan bacaktan hesaplanır: ayak yerden kopmaz
    const flight = Math.abs(Math.sin(this.phase)) * 0.07 * run * move;
    this.hips.position.y = ANKLE_HEIGHT + HIP_DROP + reach + flight;
    this.hips.rotation.y = -Math.sin(this.phase) * 0.08 * move * ahead;

    /* Gövde */
    this.bank = damp(this.bank, THREE.MathUtils.clamp(-motion.turnRate * 0.035, -0.16, 0.16) * move, 8, dt);
    const lean = lerp(0.06, 0.27, run) * move * forward;
    this.spine.rotation.set(lean, Math.sin(this.phase) * 0.17 * move * ahead, this.bank - strafe * 0.09 * move);
    const breath = Math.sin(time * 2) * (1 - move);
    this.chest.position.y = breath * 0.006;

    /* Kollar: bacaklarla ters fazda */
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const armPhase = -Math.sin(this.phase + i * Math.PI + Math.PI);
      // İki kol aynı genlikte sallanır; faz bacaklara ters (karşı kol öne)
      const swing = armPhase * lerp(0.55, 0.95, run) * move;
      // set(): aimArm'ın bıraktığı y/z açıları her karede sıfırlanır
      arm.shoulder.rotation.set(swing, 0, side * (0.14 + 0.02 * breath + 0.06 * run));
      arm.elbow.rotation.set(-(0.18 + lerp(0.2, 1.25, run) * move + Math.max(0, -swing) * 0.35), 0, 0);
    });

    /* Kafa: gövde eğimini dengeler, dururken etrafa bakınır */
    const look = Math.sin(time * 0.55) * Math.sin(time * 0.23) * 0.45 * (1 - move);
    this.head.rotation.set(-lean * 0.7, look - this.spine.rotation.y * 0.8, -this.bank * 0.5);

    /* Göz kırpma */
    this.blinkTimer -= dt;
    if (this.blinkTimer < -0.13) {
      this.blinkTimer = 2 + Math.random() * 3.5;
    }
    const eyeOpen = this.blinkTimer < 0 ? 0.12 : 1;
    for (const eye of this.eyes) {
      eye.scale.y = eyeOpen;
    }

    this.applyPose(dt, motion);
    this.applyClimb(motion.climb ?? null);
    this.applyHang(dt, motion.hang ?? 0);
    this.applyActions(dt, motion);
    this.smoothJoints(dt);
    this.core.rotation.y += dt * 1.6;
    // Anten koşarken daha hızlı sallanır: hiperaktif duruş
    this.antenna.rotation.z = 0.12 + Math.sin(this.time * (2.2 + 2.5 * this.run)) * (0.025 + 0.04 * this.run);
    this.updateScarf();
  }

  /* ─────────────────── Zıplama, Çömelme, Yığılma ─────────────────── */
  private applyPose(dt: number, { speed, air = null, crouch = 0, down = 0 }: CharacterMotion): void {
    // Havaya geçiş ve yükselme/düşme pozu kademeli karışır
    this.airWeight = damp(this.airWeight, air === null ? 0 : 1, 14, dt);
    if (air !== null) {
      this.rise = damp(this.rise, THREE.MathUtils.clamp(air / 4, -1, 1), 10, dt);
      this.fallSpeed = Math.max(0, -air);
    } else if (this.fallSpeed > 0) {
      this.squashSpeed += Math.min(this.fallSpeed, 9) * 0.9; // iniş darbesi
      this.fallSpeed = 0;
    }
    // Yaylı esneme: iner, hafif geri teper, oturur
    this.squashSpeed += (-170 * this.squash - 17 * this.squashSpeed) * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashSpeed * dt, -0.1, 0.6);

    // Hızlanırken öne, frenlerken geriye yaslanır
    const accel = dt > 0 ? (speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = speed;
    this.accelLean = damp(this.accelLean, THREE.MathUtils.clamp(accel * 0.012, -0.18, 0.18), 7, dt);

    const w = this.airWeight;
    const up = (this.rise + 1) / 2; // 0 = düşüyor, 1 = yükseliyor
    const bend = Math.max(0, this.squash);
    this.legs.forEach((leg, i) => {
      let hip = lerp(leg.hip.rotation.x, -1.2 + leg.hip.rotation.x * 0.4, crouch);
      let knee = lerp(leg.knee.rotation.x, 2.0, crouch);
      // Havada bacaklar hafif asimetrik: heykel gibi durmaz
      // Yürürken dizler toplanır, koşarken uzun adım açılır
      const front = i === this.lead;
      const airHip = lerp(lerp(-0.3, -0.85, up) + i * 0.2, front ? -1.15 : 0.55, this.run);
      const airKnee = lerp(lerp(0.55, 1.45, up) - i * 0.2, front ? 0.7 : lerp(0.6, 1.3, up), this.run);
      hip = lerp(hip, airHip, w) - bend * 0.7;
      knee = lerp(knee, airKnee, w) + bend * 1.4;
      leg.hip.rotation.x = lerp(hip, -0.15, down);
      leg.knee.rotation.x = lerp(knee, 0.45, down);
      leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * 0.85 * (1 - down);
    });
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const s = arm.shoulder.rotation;
      // Koşarken kollar bacaklara ters açılır
      const airX = lerp(lerp(-0.7, -1.7, up), i === this.lead ? 0.8 : -1.5, this.run);
      s.x = lerp(s.x, airX, w) + bend * 0.5;
      s.z = lerp(s.z, side * lerp(lerp(1.15, 0.35, up), 0.3, this.run), w);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -0.55, w) - bend * 0.6;
      s.x = lerp(s.x, -2.4, down);
      s.z = lerp(s.z, side * 0.7, down);
    });
    this.hips.position.y -= 0.3 * bend;
    this.spine.rotation.x += this.accelLean + bend * 0.45;
    this.head.rotation.x -= this.accelLean * 0.6 + bend * 0.3;
    this.hips.position.y -= 0.32 * crouch;
    this.spine.rotation.x += 0.8 * crouch;
    this.head.rotation.x -= 0.5 * crouch;
    // Ayakların çevresinde öne devrilir
    this.root.rotation.x = (Math.PI / 2) * down;
    this.root.position.y = 0.22 * down;
  }

  /* ─────────────────── Tırmanma / Üst Geçme ─────────────────── */
  /** p: 0..1 ilerleme. Kollar öne uzanır, bir diz kalkar, gövde çekilir. */
  private applyClimb(p: number | null): void {
    if (p === null) return;
    const [left, right] = this.arms;
    const reach =
      THREE.MathUtils.smoothstep(p, 0, 0.35) *
      (1 - THREE.MathUtils.smoothstep(p, 0.8, 1));
    const pull = THREE.MathUtils.smoothstep(p, 0.35, 0.75);

    for (const [arm, side] of [[left, 1], [right, -1]] as const) {
      arm.shoulder.rotation.x = lerp(arm.shoulder.rotation.x, lerp(-2.7, -1.0, pull), reach);
      arm.shoulder.rotation.z = lerp(arm.shoulder.rotation.z, side * 0.25, reach);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, lerp(-0.2, -1.5, pull), reach);
    }

    const [up, push] = this.legs;
    up.hip.rotation.x = lerp(up.hip.rotation.x, -1.25, reach);
    up.knee.rotation.x = lerp(up.knee.rotation.x, 1.7, reach);
    push.hip.rotation.x = lerp(push.hip.rotation.x, 0.25, reach);
    push.knee.rotation.x = lerp(push.knee.rotation.x, 0.2, reach);
    this.spine.rotation.x = lerp(this.spine.rotation.x, 0.3, reach);
  }

  /** Birinci şahıs: kafa (ve anten, göz, maske) gizlenir */
  setHeadVisible(visible: boolean): void {
    this.head.visible = visible;
  }

  /** Asılma: kollar kenarı kavrar, bacaklar sarkar, kafa kenara bakar */
  private applyHang(dt: number, want: number): void {
    this.hangWeight = damp(this.hangWeight, want, 10, dt);
    const w = this.hangWeight;
    if (w < 0.001) return;
    const [left, right] = this.arms;
    for (const [arm, side] of [[left, 1], [right, -1]] as const) {
      arm.shoulder.rotation.x = lerp(arm.shoulder.rotation.x, -2.85, w);
      arm.shoulder.rotation.z = lerp(arm.shoulder.rotation.z, side * 0.16, w);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -0.12, w);
    }
    const [a, b] = this.legs;
    const sway = Math.sin(this.time * 2.2) * 0.06 * w;
    a.hip.rotation.x = lerp(a.hip.rotation.x, 0.1 + sway, w);
    a.knee.rotation.x = lerp(a.knee.rotation.x, 0.5, w);
    b.hip.rotation.x = lerp(b.hip.rotation.x, 0.25 - sway, w);
    b.knee.rotation.x = lerp(b.knee.rotation.x, 0.35, w);
    this.spine.rotation.x = lerp(this.spine.rotation.x, -0.12, w);
    this.head.rotation.x = lerp(this.head.rotation.x, -0.35, w);
  }

  /** Zıplamaya hazırlık ve iniş dışında kısa bir çömelme darbesi (yaylı esneme) */
  punch(strength: number): void {
    this.squashSpeed += strength;
  }

  /* ─────────────────── Eklem Yumuşatma ─────────────────── */
  /** Poz değişimlerindeki ani sıçramaları siler */
  private smoothJoints(dt: number): void {
    const k = 1 - Math.exp(-28 * dt);
    for (const joint of this.smoothJointList) {
      const r = joint.rotation;
      const current = this.smoothed.get(joint);
      if (!current) {
        this.smoothed.set(joint, { x: r.x, y: r.y, z: r.z });
        continue;
      }
      current.x += (r.x - current.x) * k;
      current.y += (r.y - current.y) * k;
      current.z += (r.z - current.z) * k;
      r.set(current.x, current.y, current.z);
    }
  }

  /* ─────────────────── Kaynakları Bırak ─────────────────── */
  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }

  /* ─────────────────── Kol Oluştur ─────────────────── */
  private createArm(
    side: 1 | -1,
    shell: THREE.Material,
    suit: THREE.Material,
    joint: THREE.Material,
    trim: THREE.Material
  ): Arm {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.262, 0.39, 0);
    this.chest.add(shoulder);

    const pad = this.mesh(new THREE.SphereGeometry(0.089, 24, 18), shell, shoulder);
    pad.scale.set(1, 0.92, 1);
    const band = this.mesh(new THREE.TorusGeometry(0.073, 0.012, 8, 28), trim, shoulder);
    band.position.y = -0.048;
    band.rotation.x = Math.PI / 2;

    const upper = this.mesh(new THREE.CapsuleGeometry(0.057, 0.14, 6, 14), suit, shoulder);
    upper.position.y = -0.12;

    const elbow = new THREE.Group();
    elbow.position.y = -0.23;
    shoulder.add(elbow);
    this.mesh(new THREE.SphereGeometry(0.058, 16, 12), joint, elbow);

    const forearm = this.mesh(new THREE.CylinderGeometry(0.06, 0.076, 0.17, 20), shell, elbow);
    forearm.position.y = -0.115;
    const cuff = this.mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 20), trim, elbow);
    cuff.position.y = -0.2;

    const hand = this.mesh(new RoundedBoxGeometry(0.095, 0.115, 0.105, 4, 0.042), joint, elbow);
    hand.position.y = -0.265;
    const thumb = this.mesh(new THREE.CapsuleGeometry(0.021, 0.035, 4, 8), joint, elbow);
    thumb.position.set(-side * 0.04, -0.25, 0.045);
    thumb.rotation.x = -0.5;

    return { shoulder, elbow };
  }

  /* ─────────────────── Bacak Oluştur ─────────────────── */
  private createLeg(
    side: 1 | -1,
    shell: THREE.Material,
    suit: THREE.Material,
    joint: THREE.Material,
    trim: THREE.Material
  ): Leg {
    const hip = new THREE.Group();
    hip.position.set(side * 0.108, -HIP_DROP, 0);
    this.hips.add(hip);

    const thigh = this.mesh(new THREE.CapsuleGeometry(0.078, THIGH - 0.09, 6, 16), suit, hip);
    thigh.position.y = -THIGH / 2;

    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    hip.add(knee);
    this.mesh(new THREE.SphereGeometry(0.072, 16, 12), joint, knee);
    const cap = this.mesh(new RoundedBoxGeometry(0.1, 0.095, 0.055, 3, 0.025), trim, knee);
    cap.position.set(0, -0.012, 0.064);

    const shin = this.mesh(new THREE.CylinderGeometry(0.069, 0.092, 0.25, 24), shell, knee);
    shin.position.y = -0.17;

    const ankle = new THREE.Group();
    ankle.position.y = -SHIN;
    knee.add(ankle);
    const boot = this.mesh(new RoundedBoxGeometry(0.175, 0.13, 0.27, 5, 0.058), joint, ankle);
    boot.position.set(0, -0.058, 0.045);
    const sole = this.mesh(new RoundedBoxGeometry(0.158, 0.034, 0.25, 3, 0.015), trim, ankle);
    sole.position.set(0, -ANKLE_HEIGHT + 0.017, 0.045);
    const lip = this.mesh(new THREE.TorusGeometry(0.083, 0.017, 8, 28), joint, ankle);
    lip.position.y = 0.012;
    lip.rotation.x = Math.PI / 2;

    return { hip, knee, ankle };
  }

  /* ─────────────────── Atkı ─────────────────── */
  private createScarfGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array((SCARF_SEGMENTS + 1) * 4 * 3);
    const indices: number[] = [];
    for (let i = 0; i < SCARF_SEGMENTS; i++) {
      for (let side = 0; side < 4; side++) {
        const a = i * 4 + side;
        const b = i * 4 + ((side + 1) % 4);
        indices.push(a, a + 4, b, b, a + 4, b + 4);
      }
    }
    const last = SCARF_SEGMENTS * 4;
    indices.push(last, last + 1, last + 2, last, last + 2, last + 3);
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    return geometry;
  }

  private updateScarf(): void {
    const position = this.scarf.getAttribute('position') as THREE.BufferAttribute;
    const step = SCARF_LENGTH / SCARF_SEGMENTS;
    const thick = 0.011;
    // Dikeyden açı: dururken sarkar, koşunca arkaya savrulur
    const base = lerp(0.72, lerp(1.05, 1.38, this.run), this.move);
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i <= SCARF_SEGMENTS; i++) {
      const t = i / SCARF_SEGMENTS;
      const wave = Math.sin(this.time * (3 + 7 * this.move) - t * 6) * t;
      const half = lerp(0.048, 0.07, t);

      // Sırt çantasını geçtikten sonra yerçekimiyle aşağı döner
      const droop = Math.max(0, t - 0.45) * 1.1 * (1 - this.move);
      const angle = base - droop + wave * (0.07 + 0.22 * this.move);
      // Hareket ederken kumaş kendi ekseninde hafif burulur
      const twist = Math.sin(this.time * 4 - t * 4) * t * 0.7 * this.move + 0.2 * t;

      const wx = Math.cos(twist) * half;
      const wy = Math.sin(twist) * half;
      const ny = Math.sin(angle) * thick;
      const nz = -Math.cos(angle) * thick;
      position.setXYZ(i * 4, x - wx, y - wy + ny, z + nz);
      position.setXYZ(i * 4 + 1, x + wx, y + wy + ny, z + nz);
      position.setXYZ(i * 4 + 2, x + wx, y + wy - ny, z - nz);
      position.setXYZ(i * 4 + 3, x - wx, y - wy - ny, z - nz);

      y -= Math.cos(angle) * step;
      z -= Math.sin(angle) * step;
      x -= step * 0.12 + wave * 0.006;
    }
    position.needsUpdate = true;
    this.scarf.computeVertexNormals();
  }

  /* ─────────────────── Yardımcılar ─────────────────── */
  private material(params: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial(params);
    this.materials.add(mat);
    return mat;
  }

  private mesh(geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.geometries.add(geometry);
    return mesh;
  }
}

/* ═════════ handLamp ═════════ */

/* Elde tutulan UV fener. Ekseni bellidir: merceği +Z yönüne bakar. */

let lamp: THREE.Group | null = null;

/** Tek örnek: her kuşanışta yeni geometri üretilmez */
export function createHandLamp(): THREE.Group {
  if (lamp) return lamp;
  lamp = new THREE.Group();
  lamp.name = 'hand-lamp';
  const metal = new THREE.MeshStandardMaterial({ color: '#232a36', metalness: 0.7, roughness: 0.35 });
  const lens = new THREE.MeshStandardMaterial({
    color: '#b98cff',
    emissive: new THREE.Color('#8f4dff'),
    emissiveIntensity: 1.8,
  });
  const part = (r0: number, r1: number, length: number, z: number, mat: THREE.Material): void => {
    const geo = new THREE.CylinderGeometry(r0, r1, length, 20).rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.castShadow = true;
    lamp!.add(mesh);
  };
  part(0.032, 0.032, 0.18, 0.01, metal); // sap
  part(0.052, 0.036, 0.05, 0.12, metal); // başlık
  part(0.042, 0.042, 0.006, 0.146, lens); // mercek
  return lamp;
}