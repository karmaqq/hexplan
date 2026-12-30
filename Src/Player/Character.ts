import * as THREE from 'three';
import { ANKLE_HEIGHT, HIP_DROP, SCARF_LENGTH, SCARF_SEGMENTS, SHIN, THIGH, buildBody, type Arm, type Leg } from './CharacterBody';

export interface CharacterPalette {
  body: THREE.ColorRepresentation;
  accent: THREE.ColorRepresentation;
  visor: THREE.ColorRepresentation;
}

export interface CharacterMotion {
  speed: number;
  turnRate: number;
  sprinting: boolean;
  air?: number | null;
  crouch?: number;
  down?: number;
  sit?: number;
  daze?: number;
  hover?: number;
  forward?: number;
  strafe?: number;
  hold?: 'lamp' | 'carry' | 'small' | null;
  leadFoot?: 0 | 1;
  ladderTop?: number | null;
  ladder?: number | null;
}

export type Gesture = 'reach' | 'give' | 'throw' | 'press' | 'tap' | 'deny' | 'cheer' | 'stretch' | 'push' | 'take' | 'don' | 'doff' | 'lever' | 'lower' | 'valve' | 'pull' | 'insert' | 'placeTop' | 'dig' | 'hang';
const GESTURE_TIME: Record<Gesture, number> = { reach: 0.55, give: 0.65, throw: 0.6, press: 0.4, tap: 0.54, deny: 0.7, cheer: 0.9, stretch: 2.2, push: 0.75, take: 1.45, don: 0.75, doff: 0.75, lever: 1.4, lower: 1.4, valve: 2.6, pull: 1, insert: 1.5, placeTop: 1.5, dig: 3.2, hang: 3 };

export function ropeTension(progress: number): number {
  const pulse = (start: number, peak: number, end: number) =>
    THREE.MathUtils.smoothstep(progress, start, peak) * (1 - THREE.MathUtils.smoothstep(progress, peak, end));
  return 0.45 * pulse(0.16, 0.24, 0.34) + 0.65 * pulse(0.35, 0.44, 0.54) + pulse(0.55, 0.67, 0.82);
}

const damp = THREE.MathUtils.damp;
const lerp = THREE.MathUtils.lerp;

export class CharacterModel {
  readonly root = new THREE.Group();

  private aimYaw = 0;
  private aimPitch = 0;

  aimHead(yaw: number, pitch: number, dt: number): void {
    this.aimYaw = THREE.MathUtils.damp(this.aimYaw, yaw, 14, dt);
    this.aimPitch = THREE.MathUtils.damp(this.aimPitch, pitch, 14, dt);
    this.head.rotation.y += this.aimYaw;
    this.head.rotation.x -= this.aimPitch;
  }

  aimArm(yaw: number, pitch: number, weight: number): void {
    if (weight < 0.001) return;
    const { shoulder, elbow } = this.arms[1];
    const up = THREE.MathUtils.clamp(pitch, -0.7, 0.8);
    this.tPose.setFromEuler(this.tEuler.set(-0.7 - up * 0.6, yaw * 0.57, -0.22));
    shoulder.quaternion.slerp(this.tPose, weight);
    shoulder.updateWorldMatrix(true, false);
    const forward = 0.28 - up * 0.25;
    const dir = this.tDir.set(0.08 + Math.sin(yaw) * forward, 0.95, Math.cos(yaw) * forward).normalize();
    dir.applyQuaternion(this.root.getWorldQuaternion(this.tRoot));
    dir.applyQuaternion(shoulder.getWorldQuaternion(this.tShoulder).invert());
    this.tElbow.setFromUnitVectors(this.tDown, dir);
    elbow.quaternion.slerp(this.tElbow, weight);
  }

  private readonly bootGear: THREE.Object3D[];

  setBoots(on: boolean): void {
    for (const part of this.bootGear) part.visible = on;
  }

  private gesture: Gesture | null = null;
  private gestureTime = 0;
  private idle = 0;

  play(name: Gesture): void {
    this.gesture = name;
    this.gestureTime = 0;
  }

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

    this.idle = motion.speed < 0.1 && !motion.hold && !this.gesture && !motion.sit ? this.idle + dt : 0;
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
    const w = this.gesture === 'take'
      ? THREE.MathUtils.smoothstep(t, 0, 0.22) * (1 - THREE.MathUtils.smoothstep(t, 0.5, 0.85))
      : this.gesture === 'lower' || this.gesture === 'lever' || this.gesture === 'valve' || this.gesture === 'insert' || this.gesture === 'placeTop' || this.gesture === 'dig' || this.gesture === 'hang'
        ? THREE.MathUtils.smoothstep(t, 0, 0.12) * (1 - THREE.MathUtils.smoothstep(t, 0.88, 1))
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
      case 'dig': {
        this.hips.position.y -= 0.46 * w;
        this.spine.rotation.x += 0.75 * w;
        for (const leg of this.legs) {
          set(leg.hip, -0.2);
          set(leg.knee, 1.95);
          set(leg.ankle, 0.5);
        }
        for (const [arm, s] of [[left, 1], [right, -1]] as const) {
          const scoop = Math.sin(this.gestureTime * 7 + (s > 0 ? 0 : Math.PI));
          set(arm.shoulder, -0.95 + scoop * 0.35, -s * 0.08);
          set(arm.elbow, -0.55 - scoop * 0.4);
        }
        break;
      }
      case 'hang': {
        const pull = ropeTension(t);
        for (const [arm, side] of [[left, 1], [right, -1]] as const) {
          set(arm.shoulder, -2.32 + pull * 0.48, -side * (0.35 + pull * 0.04));
          set(arm.elbow, -0.38 - pull * 0.95);
        }
        this.head.rotation.x -= (0.45 + pull * 0.14) * w;
        this.spine.rotation.x -= (0.12 + pull * 0.25) * w;
        for (const [i, leg] of this.legs.entries()) {
          set(leg.hip, (i ? -0.31 : -0.46) - pull * 0.63);
          set(leg.knee, (i ? 0.62 : 0.87) + pull * 0.48);
        }
        break;
      }
      case 'lower':
      case 'lever': {
        const swing = THREE.MathUtils.smoothstep(t, 0.3, 0.7);
        const up = this.gesture === 'lower' ? 1 - swing : swing;
        for (const [arm, s] of [[left, 1], [right, -1]] as const) {
          set(arm.shoulder, lerp(-0.8, -2.2, up), s * 0.05);
          set(arm.elbow, lerp(-0.5, -0.25, up));
        }
        this.spine.rotation.x += lerp(0.3, -0.08, up) * w;
        break;
      }
      case 'valve': {
        const a = THREE.MathUtils.smoothstep(t, 0.08, 0.92) * Math.PI * 4;
        for (const [arm, s] of [[left, 1], [right, -1]] as const) {
          set(arm.shoulder, -1.35 + Math.sin(a) * s * 0.35, s * 0.1 + Math.cos(a) * 0.22);
          set(arm.elbow, -0.45);
        }
        this.spine.rotation.z += Math.sin(a) * 0.14 * w;
        this.spine.rotation.x += 0.15 * w;
        break;
      }
      case 'placeTop': {
        const lower = THREE.MathUtils.smoothstep(t, 0.26, 0.56);
        for (const [arm, side] of [[left, 1], [right, -1]] as const) {
          set(arm.shoulder, lerp(-1.8, -1.14, lower), side * 0.12);
          set(arm.elbow, lerp(-1.05, -0.44, lower), -side * 0.1);
        }
        this.spine.rotation.x += 0.22 * lower * w;
        this.head.rotation.x += 0.22 * w;
        break;
      }
      case 'insert': {
        const push = THREE.MathUtils.smoothstep(t, 0.3, 0.6);
        set(right.shoulder, lerp(-0.95, -1.4, push), -0.08);
        set(right.elbow, lerp(-0.95, -0.15, push));
        set(left.shoulder, -0.55, 0.2);
        set(left.elbow, -0.9);
        this.spine.rotation.x += lerp(0.06, 0.2, push) * w;
        this.head.rotation.x += 0.22 * w;
        break;
      }
      case 'pull':
        set(left.shoulder, -0.9, 0.1);
        set(right.shoulder, -0.9, -0.1);
        set(left.elbow, -0.15);
        set(right.elbow, -0.15);
        this.spine.rotation.x += 0.85 * w;
        break;
      case 'don':
      case 'doff':
        set(left.shoulder, -2.1, 0.45);
        set(right.shoulder, -2.1, -0.45);
        set(left.elbow, -1.9, -0.2);
        set(right.elbow, -1.9, 0.2);
        this.head.rotation.x += 0.18 * w;
        break;
      case 'tap': {
        const push = THREE.MathUtils.smoothstep(t, 0.28, 0.57);
        const reach = THREE.MathUtils.smoothstep(t, 0, 0.35) * (1 - THREE.MathUtils.smoothstep(t, 0.65, 1));
        right.shoulder.rotation.x = lerp(right.shoulder.rotation.x, -1.6 + push * 0.2, reach);
        right.shoulder.rotation.z = lerp(right.shoulder.rotation.z, 0.16, reach);
        right.elbow.rotation.x = lerp(right.elbow.rotation.x, -0.76 + push * 0.55, reach);
        this.spine.rotation.x += 0.33 * reach;
        this.head.rotation.x += 0.2 * reach;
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

  get headAnchor(): THREE.Group {
    return this.head;
  }

  private readonly carryGrip = new THREE.Group();
  private readonly leftGrip = new THREE.Vector3();
  private readonly rightGrip = new THREE.Vector3();

  get carryAnchor(): THREE.Group {
    if (!this.carryGrip.parent) this.chest.add(this.carryGrip);
    this.arms[0].elbow.localToWorld(this.leftGrip.set(0, -0.235, 0.04));
    this.arms[1].elbow.localToWorld(this.rightGrip.set(0, -0.235, 0.04));
    this.leftGrip.lerp(this.rightGrip, 0.5);
    this.carryGrip.position.copy(this.chest.worldToLocal(this.leftGrip));
    return this.carryGrip;
  }

  get sealRig() {
    return { hips: this.hips, spine: this.spine, arms: this.arms, legs: this.legs, head: this.head };
  }

  get handAnchor(): THREE.Group {
    return this.arms[1].elbow;
  }

  private readonly hips: THREE.Group;
  private readonly spine: THREE.Group;
  private readonly chest: THREE.Group;
  private readonly head: THREE.Group;
  private readonly core: THREE.Mesh;
  private readonly eyes: THREE.Mesh[];
  private readonly legs: [Leg, Leg];
  private readonly arms: [Arm, Arm];
  private readonly scarf: THREE.BufferGeometry;

  footfall: 0 | 1 | null = null;
  footfallOffset = 0;
  private lastStep = -1;

  private readonly geometries: Set<THREE.BufferGeometry>;
  private readonly materials: Set<THREE.Material>;

  private time = 0;
  private phase = 0;
  private move = 0;
  private run = 0;
  private bank = 0;
  private blinkTimer = 2.5;
  private airWeight = 0;
  private rise = 0;
  private lead = 0;
  private fallSpeed = 0;
  private squash = 0;
  private squashSpeed = 0;
  private lastSpeed = 0;
  private accelLean = 0;
  private readonly smoothed = new Map<THREE.Object3D, { x: number; y: number; z: number }>();
  private readonly smoothJointList: THREE.Object3D[];
  private readonly antenna: THREE.Group;
  private readonly tPose = new THREE.Quaternion();
  private readonly tEuler = new THREE.Euler();
  private readonly tRoot = new THREE.Quaternion();
  private readonly tShoulder = new THREE.Quaternion();
  private readonly tElbow = new THREE.Quaternion();
  private readonly tDir = new THREE.Vector3();
  private readonly tDown = new THREE.Vector3(0, -1, 0);

  constructor(palette: CharacterPalette) {
    this.root.name = 'character';
    const body = buildBody(this.root, palette);
    this.hips = body.hips;
    this.spine = body.spine;
    this.chest = body.chest;
    this.head = body.head;
    this.arms = body.arms;
    this.legs = body.legs;
    this.core = body.core;
    this.eyes = body.eyes;
    this.antenna = body.antenna;
    this.scarf = body.scarf;
    this.bootGear = body.bootGear;
    this.geometries = body.geometries;
    this.materials = body.materials;
    this.smoothJointList = [
      this.spine,
      this.head,
      ...this.arms.flatMap((a) => [a.shoulder, a.elbow]),
      ...this.legs.flatMap((l) => [l.hip, l.knee, l.ankle]),
    ];

    this.update(0, { speed: 0, turnRate: 0, sprinting: false });
  }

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
    if (!airborne) {
      this.move = damp(this.move, moving ? 1 : 0, 10, dt);
      this.run = damp(this.run, moving && motion.sprinting ? 1 : 0, 7, dt);
      this.lead = Math.sin(this.phase) >= 0 ? 0 : 1;
    }
    const { run, time } = this;
    const move = this.move * (1 - this.airWeight);

    if (moving && !airborne) {
      const stride = lerp(2.6, 3.8, run);
      const cadence = THREE.MathUtils.clamp(motion.speed / stride, 1.1, 2.7);
      this.phase += dt * Math.PI * 2 * cadence;
    }

    this.footfall = null;
    const contact = lerp(Math.PI / 2, Math.PI * 0.9, run) + this.footfallOffset * Math.PI;
    const step = Math.floor((this.phase - contact) / Math.PI);
    if (step > this.lastStep) {
      this.lastStep = step;
      if (moving && !airborne) this.footfall = step % 2 === 0 ? 0 : 1;
    }

    const forward = motion.forward ?? 1;
    const strafe = motion.strafe ?? 0;
    const side = Math.abs(strafe);
    const ahead = Math.max(0, 1 - side);
    let reach = 0;
    this.legs.forEach((leg, i) => {
      const p = this.phase + i * Math.PI;
      const hip = -Math.sin(p) * lerp(0.55, 0.85, run) * move * ahead * Math.sign(forward || 1);
      const out = i === 0 ? 1 : -1;
      leg.hip.rotation.z = out * (0.17 + 0.17 * Math.sin(p) * Math.sign(strafe || 1)) * side * move;
      leg.ankle.rotation.z = -leg.hip.rotation.z;
      const knee = 0.04 + ((1 + Math.cos(p)) / 2) ** 2 * lerp(0.95, 1.7, run) * move;
      leg.hip.rotation.x = hip;
      leg.knee.rotation.x = knee;
      leg.ankle.rotation.x = -(hip + knee) * 0.85;
      reach = Math.max(reach, THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee));
    });

    const flight = Math.abs(Math.sin(this.phase)) * 0.07 * run * move;
    this.hips.position.y = ANKLE_HEIGHT + HIP_DROP + reach + flight;
    this.hips.rotation.y = -Math.sin(this.phase) * 0.08 * move * ahead;

    this.bank = damp(this.bank, THREE.MathUtils.clamp(-motion.turnRate * 0.035, -0.16, 0.16) * move, 8, dt);
    const lean = lerp(0.06, 0.27, run) * move * forward;
    this.spine.rotation.set(lean, Math.sin(this.phase) * 0.17 * move * ahead, this.bank - strafe * 0.09 * move);
    const breath = Math.sin(time * 2) * (1 - move);
    this.chest.position.y = breath * 0.006;

    this.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const armPhase = -Math.sin(this.phase + i * Math.PI + Math.PI);
      const swing = armPhase * lerp(0.55, 0.95, run) * move;
      arm.shoulder.rotation.set(swing, 0, side * (0.14 + 0.02 * breath + 0.06 * run));
      arm.elbow.rotation.set(-(0.18 + lerp(0.2, 1.25, run) * move + Math.max(0, -swing) * 0.35), 0, 0);
    });

    const look = Math.sin(time * 0.55) * Math.sin(time * 0.23) * 0.45 * (1 - move);
    this.head.rotation.set(-lean * 0.7, look - this.spine.rotation.y * 0.8, -this.bank * 0.5);

    this.blinkTimer -= dt;
    if (this.blinkTimer < -0.13) {
      this.blinkTimer = 2 + Math.random() * 3.5;
    }
    const eyeOpen = this.blinkTimer < 0 ? 0.12 : 1;
    for (const eye of this.eyes) {
      eye.scale.y = eyeOpen;
    }

    this.applyPose(dt, motion);
    this.legs.forEach((leg, i) => {
      const lead = i === (motion.leadFoot ?? 0);
      leg.hip.rotation.x += (lead ? -0.6 : 0.3) * this.airWeight;
      leg.knee.rotation.x += (lead ? 0.7 : -0.15) * this.airWeight;
    });
    this.applyLadderTop(motion.ladderTop ?? null);
    this.applyLadder(motion.ladder ?? null);
    this.applyActions(dt, motion);
    this.smoothJoints(dt);
    this.core.rotation.y += dt * 1.6;
    this.antenna.rotation.z = 0.12 + Math.sin(this.time * (2.2 + 2.5 * this.run)) * (0.025 + 0.04 * this.run);
    this.updateScarf();
  }

  private applyPose(dt: number, { speed, air = null, crouch = 0, down = 0, hover = 0, sit = 0, daze = 0 }: CharacterMotion): void {
    this.airWeight = damp(this.airWeight, air === null ? 0 : 1, 14, dt);
    if (air !== null) {
      this.rise = damp(this.rise, THREE.MathUtils.clamp(air / 4, -1, 1), 10, dt);
      this.fallSpeed = Math.max(0, -air);
    } else if (this.fallSpeed > 0) {
      this.squashSpeed += Math.min(this.fallSpeed, 9) * 0.9;
      this.fallSpeed = 0;
    }
    this.squashSpeed += (-170 * this.squash - 17 * this.squashSpeed) * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashSpeed * dt, -0.1, 0.6);

    const accel = dt > 0 ? (speed - this.lastSpeed) / dt : 0;
    this.lastSpeed = speed;
    this.accelLean = damp(this.accelLean, THREE.MathUtils.clamp(accel * 0.012, -0.18, 0.18), 7, dt);

    const w = this.airWeight;
    const up = (this.rise + 1) / 2;
    const bend = Math.max(0, this.squash);
    this.legs.forEach((leg, i) => {
      let hip = lerp(leg.hip.rotation.x, -1.2 + leg.hip.rotation.x * 0.4, crouch);
      let knee = lerp(leg.knee.rotation.x, 2.0, crouch);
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
    this.root.rotation.x = (Math.PI / 2) * down;
    this.root.position.y = 0.22 * down;

    const f = hover * (1 - down);
    const sway = Math.sin(this.time * 1.8);
    this.legs.forEach((leg, i) => {
      leg.hip.rotation.x = lerp(leg.hip.rotation.x, (i ? 0.08 : -0.08) + sway * 0.06, f);
      leg.knee.rotation.x = lerp(leg.knee.rotation.x, i ? 0.3 : 0.18, f);
      leg.ankle.rotation.x = lerp(leg.ankle.rotation.x, 0.45, f);
    });
    this.arms.forEach((arm, i) => {
      const s = arm.shoulder.rotation;
      s.x = lerp(s.x, -0.25, f);
      s.z = lerp(s.z, (i ? -1 : 1) * (1.05 + sway * 0.12), f);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -0.4, f);
    });
    this.spine.rotation.x = lerp(this.spine.rotation.x, -0.14, f);
    this.head.rotation.x = lerp(this.head.rotation.x, -0.85, f);
    const tilt = (Math.PI * 0.5 + sway * 0.035) * f;
    this.root.rotation.x += tilt;
    this.root.position.y += 0.88 * (1 - Math.cos(tilt));
    this.root.position.z = -0.88 * Math.sin(tilt);
    if (sit > 0) this.applySit(sit, daze);
  }

  private applySit(sit: number, daze: number): void {
    this.hips.position.y = lerp(this.hips.position.y, 0.19, sit);
    this.legs.forEach((leg, i) => {
      leg.hip.rotation.x = lerp(leg.hip.rotation.x, -1.45 - i * 0.12, sit);
      leg.hip.rotation.z = lerp(leg.hip.rotation.z, (i ? -1 : 1) * 0.24, sit);
      leg.knee.rotation.x = lerp(leg.knee.rotation.x, 0.15 + i * 0.55, sit);
      leg.ankle.rotation.x = lerp(leg.ankle.rotation.x, -0.15, sit);
    });
    this.arms.forEach((arm, i) => {
      const s = arm.shoulder.rotation;
      s.x = lerp(s.x, 0.6, sit);
      s.z = lerp(s.z, (i ? -1 : 1) * 0.42, sit);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -0.12, sit);
    });
    const spin = this.time * 3.2;
    this.spine.rotation.x = lerp(this.spine.rotation.x, -0.2 + Math.sin(spin * 0.5) * 0.09 * daze, sit);
    this.head.rotation.x += (0.12 + Math.cos(spin) * 0.16 * daze) * sit;
    this.head.rotation.z += Math.sin(spin) * 0.24 * daze * sit;
  }

  private applyLadder(u: number | null): void {
    if (u === null) return;
    const w = THREE.MathUtils.smoothstep(u, 0, 0.12);
    const wave = Math.sin(u * Math.PI * 6);
    this.arms.forEach((arm, i) => {
      const k = 0.5 + 0.5 * wave * (i ? -1 : 1);
      arm.shoulder.rotation.x = lerp(arm.shoulder.rotation.x, lerp(-1.9, -2.9, k), w);
      arm.shoulder.rotation.z = lerp(arm.shoulder.rotation.z, i ? -0.18 : 0.18, w);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, lerp(-1.3, -0.25, k), w);
    });
    this.legs.forEach((leg, i) => {
      const k = 0.5 - 0.5 * wave * (i ? -1 : 1);
      leg.hip.rotation.x = lerp(leg.hip.rotation.x, lerp(-0.15, -1.25, k), w);
      leg.knee.rotation.x = lerp(leg.knee.rotation.x, lerp(0.25, 1.65, k), w);
    });
    this.spine.rotation.x = lerp(this.spine.rotation.x, 0.08, w);
    this.spine.rotation.y = lerp(this.spine.rotation.y, wave * 0.14, w);
  }

  private applyLadderTop(p: number | null): void {
    if (p === null) return;
    const [left, right] = this.arms;
    const S = THREE.MathUtils.smoothstep;
    const blend = S(p, 0, 0.18) * (1 - S(p, 0.85, 1));
    const pull = S(p, 0.2, 0.55);
    const press = S(p, 0.55, 0.8);
    const set = (j: THREE.Object3D, axis: 'x' | 'z', v: number): void => {
      j.rotation[axis] = lerp(j.rotation[axis], v, blend);
    };
    for (const [arm, side, lag] of [[left, 1, 0], [right, -1, 0.07]] as const) {
      const a = S(p, 0.2 + lag, 0.55 + lag);
      set(arm.shoulder, 'x', lerp(lerp(-2.9, -1.3, a), 0.25, press));
      set(arm.shoulder, 'z', side * lerp(0.15, 0.4, a));
      set(arm.elbow, 'x', lerp(lerp(-0.15, -2.0, a), -0.25, press));
    }
    const kick = Math.sin(p * Math.PI * 3) * (1 - press) * 0.35;
    const [lead, trail] = this.legs;
    set(lead.hip, 'x', lerp(lerp(-0.3 + kick, -1.7, pull), 0, S(p, 0.75, 1)));
    set(lead.knee, 'x', lerp(lerp(0.5, 2.0, pull), 0, S(p, 0.75, 1)));
    set(trail.hip, 'x', lerp(0.25 - kick, -0.9, press));
    set(trail.knee, 'x', lerp(0.4, 1.6, press));
    set(this.spine, 'x', lerp(lerp(-0.1, 0.25, pull), 0.6, press));
  }

  shockJoints(): THREE.Group[] {
    return [this.head, this.chest, this.hips, ...this.arms.map(a => a.elbow), ...this.legs.flatMap(l => [l.knee, l.ankle])];
  }

  shockPose(dt: number, t: number): void {
    const fall = THREE.MathUtils.smoothstep(t, 0, 0.58);
    const pulse = Math.sin(t * 43) * (1 - THREE.MathUtils.smoothstep(t, 2.2, 3));
    this.update(dt, { speed: 0, turnRate: 0, sprinting: false, sit: fall });
    this.root.position.z = -0.29 * fall;
    this.root.rotation.z = pulse * 0.045;
    this.hips.position.y += 0.05 * fall;
    this.spine.rotation.x = (0.54 + pulse * 0.09) * fall;
    this.head.rotation.x = 0.42 * fall - pulse * 0.14;
    this.legs.forEach((leg, i) => {
      leg.hip.rotation.x = lerp(leg.hip.rotation.x, -2.12 + i * 0.12, fall);
      leg.knee.rotation.x = lerp(leg.knee.rotation.x, 1.42 - i * 0.16, fall);
      leg.ankle.rotation.x = lerp(leg.ankle.rotation.x, 0.52, fall);
    });
    this.arms.forEach((arm, i) => {
      arm.shoulder.rotation.x = -0.65 + pulse * 0.13;
      arm.shoulder.rotation.z = (i ? -1 : 1) * (0.29 + pulse * 0.07);
      arm.elbow.rotation.x = -0.7 + pulse * 0.15;
    });
  }

  detachables(): THREE.Group[] {
    return [this.arms[1].shoulder, this.arms[0].shoulder, this.head];
  }

  punch(strength: number): void {
    this.squashSpeed += strength;
  }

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

  dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }

  private updateScarf(): void {
    const position = this.scarf.getAttribute('position') as THREE.BufferAttribute;
    const step = SCARF_LENGTH / SCARF_SEGMENTS;
    const thick = 0.011;
    const base = lerp(0.72, lerp(1.05, 1.38, this.run), this.move);
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i <= SCARF_SEGMENTS; i++) {
      const t = i / SCARF_SEGMENTS;
      const wave = Math.sin(this.time * (3 + 7 * this.move) - t * 6) * t;
      const half = lerp(0.048, 0.07, t);

      const droop = Math.max(0, t - 0.45) * 1.1 * (1 - this.move);
      const angle = base - droop + wave * (0.07 + 0.22 * this.move);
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

  recolor(palette: CharacterPalette): void {
    const next = new CharacterModel(palette);
    const list = (root: THREE.Object3D) => {
      const meshes: THREE.Mesh[] = [];
      root.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      return meshes;
    };
    const fresh = list(next.root);
    list(this.root).forEach((mesh, i) => {
      const to = mesh.material as THREE.MeshStandardMaterial;
      const from = fresh[i]?.material as THREE.MeshStandardMaterial | undefined;
      if (!from) return;
      to.color.copy(from.color);
      if (to.emissive) to.emissive.copy(from.emissive);
    });
    next.dispose();
  }
}
