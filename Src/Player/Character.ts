import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
  landingPose?: LandingPose;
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

export type LandingPose = 'front' | 'back' | 'left' | 'right';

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
    if (time <= 0) return;
    this.root.rotation.z = Math.sin(time * 7) * 0.3;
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

  private applyPose(dt: number, { speed, air = null, crouch = 0, down = 0, landingPose = 'front', hover = 0, sit = 0, daze = 0 }: CharacterMotion): void {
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
    const sideFall = landingPose === 'left' ? 1 : landingPose === 'right' ? -1 : 0;
    const backFall = landingPose === 'back';
    this.legs.forEach((leg, i) => {
      let hip = lerp(leg.hip.rotation.x, -1.2 + leg.hip.rotation.x * 0.4, crouch);
      let knee = lerp(leg.knee.rotation.x, 2.0, crouch);
      const front = i === this.lead;
      const airHip = lerp(lerp(-0.3, -0.85, up) + i * 0.2, front ? -1.15 : 0.55, this.run);
      const airKnee = lerp(lerp(0.55, 1.45, up) - i * 0.2, front ? 0.7 : lerp(0.6, 1.3, up), this.run);
      hip = lerp(hip, airHip, w) - bend * 0.7;
      knee = lerp(knee, airKnee, w) + bend * 1.4;
      const tucked = sideFall !== 0 && Math.sign(leg.hip.position.x) === sideFall;
      leg.hip.rotation.x = lerp(hip, tucked ? -0.68 : backFall ? -0.31 + i * 0.22 : -0.15, down);
      leg.knee.rotation.x = lerp(knee, tucked ? 1.08 : backFall ? 0.65 - i * 0.32 : 0.39, down);
      leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * 0.85 * (1 - down);
    });
    this.arms.forEach((arm, i) => {
      const side = i === 0 ? 1 : -1;
      const s = arm.shoulder.rotation;
      const airX = lerp(lerp(-0.7, -1.7, up), i === this.lead ? 0.8 : -1.5, this.run);
      s.x = lerp(s.x, airX, w) + bend * 0.5;
      s.z = lerp(s.z, side * lerp(lerp(1.15, 0.35, up), 0.3, this.run), w);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, -0.55, w) - bend * 0.6;
      const bracing = sideFall !== 0 && side === sideFall;
      s.x = lerp(s.x, bracing ? -0.82 : sideFall ? -1.65 : backFall ? -0.36 - i * 0.37 : -2.36, down);
      s.z = lerp(s.z, side * (bracing ? 1.12 : sideFall ? 0.36 : 0.72), down);
      arm.elbow.rotation.x = lerp(arm.elbow.rotation.x, bracing ? -0.53 : sideFall ? -0.81 : -0.23, down);
    });
    this.hips.position.y -= 0.3 * bend;
    this.spine.rotation.x += this.accelLean + bend * 0.45;
    this.head.rotation.x -= this.accelLean * 0.6 + bend * 0.3;
    this.hips.position.y -= 0.32 * crouch;
    this.spine.rotation.x += 0.8 * crouch;
    this.head.rotation.x -= 0.5 * crouch;
    this.root.rotation.x = (sideFall ? 0.18 : backFall ? -1.54 : Math.PI / 2) * down;
    this.root.rotation.z = -sideFall * 1.52 * down;
    this.root.position.y = (sideFall ? 0.33 : backFall ? 0.25 : 0.22) * down;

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

  deathLegs(): ReadonlyArray<Pick<Leg, 'hip' | 'knee'>> {
    return this.legs;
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

type Ring = [y: number, w: number, d: number, z?: number, n?: number];
type Point = (u: number, v: number) => [number, number, number];
type Vec = [number, number, number];

const HEAD_R = 0.245;
const VISOR_AZ = 1.12;
const VISOR_EL = 0.47;
const VISOR_DROP = -0.02;

const power = (v: number, n: number): number => Math.sign(v) * Math.abs(v) ** (2 / n);

function grid(rows: number, cols: number, at: Point, flip = false): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) positions.push(...at(j / cols, i / rows));
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      if (flip) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const next = part.index ? part.toNonIndexed() : part.clone();
    next.deleteAttribute('uv');
    part.dispose();
    return next;
  });
  const merged = mergeGeometries(flat);
  flat.forEach((part) => part.dispose());
  return merged;
}

function profile(rings: Ring[]): (v: number) => Required<Ring> {
  const full = rings.map(([y, w, d, z = 0, n = 2.4]): Required<Ring> => [y, w, d, z, n]);
  const last = full.length - 1;
  return (v) => {
    const s = Math.min(last - 1e-6, v * last);
    const i = Math.floor(s);
    const t = s - i;
    const [p0, p1, p2, p3] = [full[Math.max(0, i - 1)], full[i], full[i + 1], full[Math.min(last, i + 2)]];
    return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
      + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
      + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)) as Required<Ring>;
  };
}

function around(ring: Required<Ring>, angle: number, inset = 0): Vec {
  const [y, w, d, z, n] = ring;
  return [power(Math.sin(angle), n) * (w - inset), y, power(Math.cos(angle), n) * (d - inset) + z];
}

function loft(rings: Ring[], cols = 32): THREE.BufferGeometry {
  const at = profile(rings);
  const rows = (rings.length - 1) * 4;
  const turn = (u: number) => u * Math.PI * 2;
  const cap = (end: 0 | 1) => {
    const ring = at(end);
    return grid(1, cols, (u, v) => {
      const [x, y, z] = around(ring, turn(u));
      return [x * v, y, ring[3] + (z - ring[3]) * v];
    }, end === 0);
  };
  return join([grid(rows, cols, (u, v) => around(at(v), turn(u))), cap(0), cap(1)]);
}

function plate(rings: Ring[], from: number, to: number, thick = 0.016, cols = 24): THREE.BufferGeometry {
  const at = profile(rings);
  const rows = (rings.length - 1) * 4;
  const angle = (u: number) => lerp(Math.min(from, to), Math.max(from, to), u);
  const edgeY = (v: 0 | 1) => grid(1, cols, (u, k) => around(at(v), angle(u), k * thick), v === 1);
  const edgeA = (u: 0 | 1) => grid(rows, 1, (k, v) => around(at(v), angle(u), k * thick), u === 0);
  return join([
    grid(rows, cols, (u, v) => around(at(v), angle(u))),
    grid(rows, cols, (u, v) => around(at(v), angle(u), thick), true),
    edgeY(0), edgeY(1), edgeA(0), edgeA(1),
  ]);
}

function box(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 3, radius);
}

function move(geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  geometry.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
  return geometry.translate(x, y, z);
}

function disc(radius: number, height: number, sides = 24): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, height, sides);
}

function hoop(radius: number, tube: number, sides = 32): THREE.BufferGeometry {
  return new THREE.TorusGeometry(radius, tube, 8, sides);
}

function tube(points: Vec[], radius: number, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  return new THREE.TubeGeometry(curve, points.length * 3, radius, 8, closed);
}

function onHead(azimuth: number, elevation: number, radius: number): Vec {
  return [
    Math.sin(azimuth) * Math.cos(elevation) * radius,
    Math.sin(elevation) * radius,
    Math.cos(azimuth) * Math.cos(elevation) * radius,
  ];
}

function visorAt(angle: number, reach: number, radius: number): Vec {
  return onHead(
    power(Math.cos(angle), 3.6) * VISOR_AZ * reach,
    power(Math.sin(angle), 3.6) * VISOR_EL * reach + VISOR_DROP,
    radius,
  );
}

function createMaterials(palette: CharacterPalette, own: (m: THREE.Material) => void) {
  const make = (params: THREE.MeshPhysicalMaterialParameters) => {
    const material = new THREE.MeshPhysicalMaterial(params);
    own(material);
    return material;
  };
  const glow = (color: THREE.ColorRepresentation) =>
    make({ color, emissive: new THREE.Color(color), emissiveIntensity: 1.6, roughness: 0.3 });
  const cloth = { color: palette.accent, roughness: 0.9, metalness: 0, side: THREE.DoubleSide };
  return {
    shell: make({ color: palette.body, roughness: 0.42, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
    suit: make({ color: '#39435c', roughness: 0.82, metalness: 0.05 }),
    joint: make({ color: '#1e2536', roughness: 0.42, metalness: 0.5 }),
    trim: make({ color: palette.accent, roughness: 0.34, metalness: 0.25, clearcoat: 0.6 }),
    cloth: make(cloth),
    scarf: make({ ...cloth, flatShading: true }),
    glass: make({ color: '#070c18', roughness: 0.06, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04 }),
    shine: make({ color: '#bfe4ff', roughness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }),
    glow: glow(palette.visor),
    hide: make({ color: '#161d2e', roughness: 0.45, metalness: 0.45 }),
    brass: make({ color: '#e3b341', roughness: 0.35, metalness: 0.6 }),
    neon: glow('#4fe6ff'),
  };
}

function buildBody(root: THREE.Group, palette: CharacterPalette) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const bootGear: THREE.Object3D[] = [];
  const mat = createMaterials(palette, (m) => materials.add(m));

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh => {
    const item = new THREE.Mesh(geometry, material);
    item.castShadow = !material.transparent;
    item.receiveShadow = true;
    parent.add(item);
    geometries.add(geometry);
    return item;
  };
  const dress = (parent: THREE.Object3D, parts: [THREE.Material, THREE.BufferGeometry][]): THREE.Mesh[] => {
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const [material, geometry] of parts) {
      const list = groups.get(material);
      if (list) list.push(geometry);
      else groups.set(material, [geometry]);
    }
    return [...groups].map(([material, list]) => mesh(join(list), material, parent));
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  };

  const hips = joint(root, 0, ANKLE_HEIGHT + THIGH + SHIN + HIP_DROP, 0);
  const spine = joint(hips, 0, 0.04, 0);
  const chest = joint(spine, 0, 0, 0);
  const head = joint(chest, 0, 0.55, 0);

  dress(hips, [
    [mat.suit, loft([[-0.085, 0.07, 0.065], [-0.05, 0.14, 0.1], [0.02, 0.16, 0.112], [0.085, 0.13, 0.095]])],
    [mat.trim, plate([[0.035, 0.172, 0.126], [0.09, 0.158, 0.116]], -Math.PI, Math.PI, 0.02, 48)],
    [mat.joint, move(hoop(0.036, 0.011, 6), 0, 0.062, 0.128, 0, 0, Math.PI / 6)],
    [mat.glow, move(disc(0.024, 0.016, 6), 0, 0.062, 0.128, Math.PI / 2)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.shell, plate([[-0.075, 0.172, 0.118], [-0.02, 0.19, 0.132], [0.038, 0.176, 0.126]], s * 0.95, s * 2.05)],
      [mat.joint, move(box(0.055, 0.075, 0.042, 0.014), s * 0.095, 0.035, -0.125, 0, -s * 0.5)],
      [mat.trim, move(box(0.058, 0.018, 0.046, 0.007), s * 0.095, 0.068, -0.125, 0, -s * 0.5)],
    ]),
  ]);

  const chestPlate: Ring[] = [
    [0.212, 0.188, 0.142], [0.27, 0.224, 0.168], [0.35, 0.244, 0.18], [0.43, 0.222, 0.16], [0.485, 0.14, 0.112],
  ];
  dress(chest, [
    [mat.suit, loft([[0.02, 0.12, 0.09], [0.09, 0.128, 0.094], [0.2, 0.18, 0.128], [0.34, 0.224, 0.158], [0.44, 0.196, 0.14], [0.505, 0.09, 0.08]])],
    ...[0.06, 0.108, 0.156].map((y, i): [THREE.Material, THREE.BufferGeometry] =>
      [mat.joint, plate([[y, 0.142 + i * 0.022, 0.108 + i * 0.017], [y + 0.036, 0.15 + i * 0.022, 0.114 + i * 0.017]], -1.05, 1.05)]),
    [mat.shell, plate(chestPlate, 0.035, 1.3)],
    [mat.shell, plate(chestPlate, -1.3, -0.035)],
    [mat.shell, plate(chestPlate, Math.PI - 1.15, Math.PI + 1.15)],
    [mat.trim, plate([[0.19, 0.182, 0.14], [0.21, 0.194, 0.149]], -1.3, 1.3, 0.02)],
    [mat.joint, move(hoop(0.064, 0.016, 6), 0, 0.33, 0.184, 0, 0, Math.PI / 6)],
    [mat.glass, move(disc(0.06, 0.012, 6), 0, 0.33, 0.174, Math.PI / 2)],
    [mat.shell, move(box(0.25, 0.25, 0.11, 0.045), 0, 0.225, -0.19)],
    [mat.trim, move(box(0.17, 0.034, 0.02, 0.008), 0, 0.318, -0.248)],
    [mat.joint, move(box(0.17, 0.15, 0.025, 0.012), 0, 0.215, -0.244)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.glow, move(new THREE.CapsuleGeometry(0.012, 0.095, 4, 10), s * 0.05, 0.215, -0.257)],
      [mat.joint, move(disc(0.037, 0.17), s * 0.142, 0.19, -0.18)],
      [mat.trim, move(hoop(0.037, 0.007), s * 0.142, 0.255, -0.18, Math.PI / 2)],
      [mat.shell, move(new THREE.SphereGeometry(0.037, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), s * 0.142, 0.275, -0.18)],
      [mat.glow, move(disc(0.022, 0.008), s * 0.142, 0.103, -0.18)],
      [mat.joint, move(disc(0.052, 0.07), s * 0.205, 0.39, 0, 0, 0, Math.PI / 2)],
    ]),
    [mat.joint, move(disc(0.07, 0.11), 0, 0.525, 0)],
    [mat.trim, move(hoop(0.072, 0.008), 0, 0.548, 0, Math.PI / 2)],
    [mat.cloth, move(hoop(0.104, 0.043), 0, 0.492, 0, Math.PI / 2 + 0.12)],
    [mat.cloth, move(hoop(0.093, 0.028), 0, 0.53, 0, Math.PI / 2 - 0.08)],
  ]);
  const core = mesh(new THREE.OctahedronGeometry(0.038, 0), mat.glow, chest);
  core.position.set(0, 0.33, 0.193);

  const scarf = createScarfGeometry();
  const scarfMesh = mesh(scarf, mat.scarf, chest);
  scarfMesh.position.set(-0.11, 0.495, -0.11);
  scarfMesh.frustumCulled = false;

  const skull = joint(head, 0, 0.205, 0);
  skull.scale.set(1.08, 0.95, 1);
  const rim = Array.from({ length: 40 }, (_, i) => visorAt((i / 40) * Math.PI * 2, 1, HEAD_R + 0.009));
  const crest = Array.from({ length: 16 }, (_, i): Vec => {
    const a = lerp(0.68, Math.PI + 0.12, i / 15);
    return [0, Math.sin(a) * (HEAD_R + 0.004), Math.cos(a) * (HEAD_R + 0.004)];
  });
  const sweep = (elevation: number, from: number, to: number, radius: number): Vec[] =>
    Array.from({ length: 14 }, (_, i) => onHead(lerp(from, to, i / 13), elevation, radius));
  dress(skull, [
    [mat.shell, new THREE.SphereGeometry(HEAD_R, 48, 36)],
    [mat.glass, grid(10, 56, (u, v) => visorAt(u * Math.PI * 2, v, HEAD_R + 0.008), true)],
    [mat.joint, tube(rim, 0.014, true)],
    [mat.shine, tube(sweep(0.3, -0.82, -0.2, HEAD_R + 0.012), 0.007)],
    [mat.trim, tube(crest, 0.021)],
    [mat.joint, tube(sweep(-0.63, -1.2, 1.2, HEAD_R + 0.001), 0.012)],
    ...[-0.16, 0, 0.16].map((a): [THREE.Material, THREE.BufferGeometry] =>
      [mat.joint, tube([onHead(a, -0.76, HEAD_R + 0.001), onHead(a, -0.92, HEAD_R + 0.001)], 0.008)]),
    [mat.glow, tube(sweep(-0.36, Math.PI - 0.62, Math.PI + 0.62, HEAD_R + 0.001), 0.009)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.joint, move(new THREE.CylinderGeometry(0.084, 0.1, 0.05, 32), s * (HEAD_R + 0.004), -0.015, 0, 0, 0, -s * Math.PI / 2)],
      [mat.shell, move(disc(0.068, 0.028, 32), s * (HEAD_R + 0.038), -0.015, 0, 0, 0, Math.PI / 2)],
      [mat.glow, move(hoop(0.046, 0.008), s * (HEAD_R + 0.053), -0.015, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.022, 0.014, 6), s * (HEAD_R + 0.056), -0.015, 0, 0, 0, Math.PI / 2)],
    ]),
  ]);
  const eyes = [-0.34, 0.34].map((azimuth) => {
    const eye = mesh(new THREE.CapsuleGeometry(0.023, 0.038, 4, 14), mat.glow, skull);
    eye.position.set(...onHead(azimuth, VISOR_DROP, HEAD_R + 0.011));
    eye.rotation.y = azimuth;
    eye.scale.z = 0.3;
    eye.castShadow = false;
    return eye;
  });

  const antenna = joint(skull, -(HEAD_R + 0.02), 0.045, -0.02);
  antenna.rotation.set(-0.5, 0, 0.12);
  dress(antenna, [
    [mat.joint, move(new THREE.CylinderGeometry(0.007, 0.014, 0.2, 8), 0, 0.1, 0)],
    [mat.trim, move(disc(0.017, 0.035, 12), 0, 0.045, 0)],
    [mat.glow, move(new THREE.SphereGeometry(0.026, 14, 12), 0, 0.215, 0)],
  ]);

  const createArm = (side: 1 | -1): Arm => {
    const shoulder = joint(chest, side * 0.262, 0.39, 0);
    dress(shoulder, [
      [mat.joint, new THREE.SphereGeometry(0.06, 20, 14)],
      [mat.shell, move(new THREE.SphereGeometry(0.096, 28, 14, 0, Math.PI * 2, 0, 1.75), side * 0.006, 0.004, 0, 0, 0, -side * 0.3)],
      [mat.trim, move(hoop(0.093, 0.011), side * 0.001, -0.013, 0, Math.PI / 2, side * 0.3)],
      [mat.shell, move(new THREE.SphereGeometry(0.066, 24, 10, 0, Math.PI * 2, 0, 1.1), side * 0.03, 0.045, 0, 0, 0, -side * 0.55)],
      [mat.suit, loft([[-0.215, 0.042, 0.042], [-0.14, 0.055, 0.058], [-0.06, 0.05, 0.05]], 20)],
      [mat.joint, move(hoop(0.053, 0.008, 24), 0, -0.155, 0, Math.PI / 2)],
    ]);

    const elbow = joint(shoulder, 0, -0.23, 0);
    const finger = (z: number, length: number): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.joint, move(new THREE.CapsuleGeometry(0.0145, length, 4, 8), side * 0.008, -0.312, z, 0, 0, -side * 0.12)],
      [mat.joint, move(new THREE.CapsuleGeometry(0.0135, length * 0.7, 4, 8), -side * 0.008, -0.336, z, 0, 0, -side * 0.95)],
    ];
    dress(elbow, [
      [mat.joint, new THREE.SphereGeometry(0.047, 18, 12)],
      [mat.joint, move(disc(0.034, 0.112, 20), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.017, 0.12, 6), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.shell, loft([[-0.2, 0.066, 0.07], [-0.165, 0.078, 0.084], [-0.085, 0.064, 0.068], [-0.04, 0.048, 0.05]], 28)],
      [mat.trim, plate([[-0.205, 0.075, 0.079], [-0.178, 0.085, 0.09]], -Math.PI, Math.PI, 0.02, 32)],
      [mat.glow, move(box(0.012, 0.07, 0.02, 0.005), side * 0.072, -0.12, 0, 0, 0, side * 0.1)],
      [mat.joint, move(disc(0.034, 0.045), 0, -0.217, 0)],
      [mat.joint, move(box(0.058, 0.082, 0.098, 0.024), 0, -0.262, 0.002)],
      [mat.shell, move(box(0.022, 0.062, 0.088, 0.01), side * 0.031, -0.258, 0.002)],
      ...finger(0.032, 0.028),
      ...finger(0, 0.032),
      ...finger(-0.031, 0.026),
      [mat.joint, move(new THREE.CapsuleGeometry(0.017, 0.034, 4, 8), -side * 0.026, -0.268, 0.058, -0.55, 0, -side * 0.35)],
    ]);

    return { shoulder, elbow };
  };

  const createLeg = (side: 1 | -1): Leg => {
    const hip = joint(hips, side * 0.108, -HIP_DROP, 0);
    dress(hip, [
      [mat.joint, new THREE.SphereGeometry(0.072, 18, 12)],
      [mat.suit, loft([[-0.31, 0.056, 0.058], [-0.2, 0.068, 0.072], [-0.07, 0.086, 0.09], [-0.02, 0.078, 0.078]], 24)],
      [mat.shell, plate([[-0.27, 0.074, 0.08], [-0.17, 0.09, 0.097], [-0.075, 0.094, 0.099]], -1, 1)],
      [mat.shell, plate([[-0.235, 0.075, 0.078], [-0.09, 0.095, 0.096]], side * 1.2, side * 2.1)],
      [mat.joint, move(hoop(0.066, 0.009, 28), 0, -0.285, 0, Math.PI / 2)],
    ]);

    const knee = joint(hip, 0, -THIGH, 0);
    dress(knee, [
      [mat.joint, new THREE.SphereGeometry(0.06, 18, 12)],
      [mat.joint, move(disc(0.042, 0.142, 20), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.02, 0.152, 6), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, plate([[-0.062, 0.05, 0.074], [-0.005, 0.072, 0.092], [0.052, 0.052, 0.076]], -0.85, 0.85, 0.022)],
      [mat.shell, loft([[-0.29, 0.064, 0.068], [-0.22, 0.072, 0.082, -0.006], [-0.12, 0.084, 0.096, -0.012], [-0.045, 0.06, 0.064]], 28)],
      [mat.trim, plate([[-0.27, 0.073, 0.079], [-0.21, 0.08, 0.089], [-0.11, 0.092, 0.09]], -0.2, 0.2, 0.014, 8)],
      [mat.glow, move(box(0.013, 0.085, 0.022, 0.006), side * 0.081, -0.14, -0.012)],
    ]);

    const ankle = joint(knee, 0, -SHIN, 0);
    dress(ankle, [
      [mat.joint, new THREE.SphereGeometry(0.05, 16, 12)],
      [mat.hide, loft([[-0.14, 0.078, 0.128, 0.045, 3.2], [-0.126, 0.09, 0.145, 0.045, 3.2], [-0.104, 0.086, 0.14, 0.045, 3.2]])],
      [mat.joint, loft([[-0.11, 0.084, 0.136, 0.044, 3], [-0.07, 0.08, 0.128, 0.038, 2.8], [-0.035, 0.072, 0.092, 0.01], [0.022, 0.07, 0.074, 0]])],
      [mat.shell, plate([[-0.108, 0.09, 0.143, 0.045, 3], [-0.072, 0.084, 0.134, 0.04, 2.8], [-0.048, 0.072, 0.108, 0.026]], -1.15, 1.15, 0.018)],
      [mat.trim, move(hoop(0.074, 0.012), 0, 0.02, 0.002, Math.PI / 2)],
      [mat.trim, move(box(0.07, 0.016, 0.03, 0.006), 0, -0.036, 0.1, 0.42)],
    ]);

    const gear = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Group, x: number, y: number, z: number) => {
      const item = mesh(geometry, material, parent);
      item.position.set(x, y, z);
      item.visible = false;
      bootGear.push(item);
      return item;
    };
    gear(new THREE.CylinderGeometry(0.102, 0.11, 0.18, 8), mat.hide, knee, 0, -0.25, 0);
    gear(new THREE.TorusGeometry(0.106, 0.016, 6, 8), mat.neon, knee, 0, -0.165, 0).rotation.x = Math.PI / 2;
    gear(new THREE.TorusGeometry(0.11, 0.012, 6, 8), mat.brass, knee, 0, -0.27, 0).rotation.x = Math.PI / 2;
    gear(box(0.21, 0.155, 0.32, 0.04), mat.hide, ankle, 0, -0.05, 0.05);
    gear(box(0.19, 0.085, 0.1, 0.03), mat.brass, ankle, 0, -0.078, 0.19);
    gear(box(0.225, 0.04, 0.34, 0.015), mat.hide, ankle, 0, -0.126, 0.05);
    gear(new THREE.BoxGeometry(0.018, 0.05, 0.19), mat.neon, ankle, side * 0.115, -0.015, -0.03).rotation.x = 0.45;
    gear(new THREE.BoxGeometry(0.014, 0.035, 0.13), mat.brass, ankle, side * 0.118, -0.07, -0.06).rotation.x = 0.45;

    return { hip, knee, ankle };
  };

  const arms: [Arm, Arm] = [createArm(1), createArm(-1)];
  const legs: [Leg, Leg] = [createLeg(1), createLeg(-1)];

  return { hips, spine, chest, head, arms, legs, core, eyes, antenna, scarf, bootGear, geometries, materials };
}

function createScarfGeometry(): THREE.BufferGeometry {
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
