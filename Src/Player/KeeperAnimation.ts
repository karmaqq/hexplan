import * as THREE from 'three';

type KeeperMode = 'sleep' | 'listen' | 'search' | 'stalk' | 'coil' | 'lunge' | 'impact' | 'recover';

export type KeeperPose = {
  speed: number;
  alert: number;
  sniff: number;
  maul?: number;
  mode?: KeeperMode;
  phase?: number;
  turn?: number;
};

type KeeperLeg = {
  upper: THREE.Group;
  lower: THREE.Group;
  paw: THREE.Group;
  side: -1 | 1;
  front: boolean;
};

type KeeperRig = {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  legs: readonly KeeperLeg[];
};

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const CYCLE = Math.PI * 2;

export function createKeeperAnimation({ root, body, head, jaw, legs }: KeeperRig) {
  const bodyBase = body.position.clone();
  const headBase = head.position.clone();
  const torso = body.children.filter(part => part instanceof THREE.Mesh).map(part => ({
    part,
    scale: part.scale.clone(),
  }));
  const feet = legs.map(leg => {
    const rest = bodyBase.clone().add(leg.upper.position).add(leg.lower.position).add(leg.paw.position);
    return {
      ...leg,
      rest,
      upperLength: leg.lower.position.length(),
      lowerLength: leg.paw.position.length(),
      upperBind: leg.lower.position.clone().normalize(),
      lowerBind: leg.paw.position.clone().normalize(),
      anchor: new THREE.Vector3(),
      toe: rest.clone(),
      planted: false,
    };
  });
  const inverseBody = new THREE.Quaternion();
  const inverseRoot = new THREE.Quaternion();
  const inverseUpper = new THREE.Quaternion();
  const toeRotation = new THREE.Quaternion();
  const desiredPaw = new THREE.Euler();
  const target = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const knee = new THREE.Vector3();
  const lower = new THREE.Vector3();
  let time = 0;
  let breathPhase = 0;
  let stride = 0;
  let pace = 0;
  let sleep = 0;
  let coil = 0;
  let pounce = 0;
  let recoil = 0;

  return (dt: number, pose: KeeperPose): void => {
    const step = clamp(dt, 0, 0.08);
    const speed = Math.max(0, pose.speed);
    const alert = clamp(pose.alert, 0, 1);
    const sniff = clamp(pose.sniff, 0, 1);
    const turn = clamp(pose.turn ?? 0, -1, 1);
    const phase = clamp(pose.phase ?? 0, 0, 1);
    const mode = pose.mode ?? (pose.maul ? 'impact' : speed > 0.05 ? 'stalk' : alert > 0.05 ? 'listen' : 'sleep');
    const run = smoothstep(speed, 2.2, 5);
    const moving = (mode === 'stalk' || mode === 'search' || mode === 'lunge' || mode === 'recover') && speed > 0.055;
    time += step;
    pace = damp(pace, moving ? 1 : 0, 11, step);
    sleep = damp(sleep, Number(mode === 'sleep'), 4.4, step);
    coil = damp(coil, mode === 'coil' ? smoothstep(phase, 0, 0.85) : mode === 'lunge' ? (1 - phase) * 0.26 : 0, 15, step);
    pounce = damp(pounce, mode === 'lunge' ? Math.sin(phase * Math.PI) : 0, 22, step);
    recoil = damp(recoil, mode === 'impact' ? 1 - phase * 0.48 : mode === 'recover' ? 0.48 * (1 - phase) : 0, 17, step);

    breathPhase = (breathPhase + step * (mode === 'listen' ? 1.6 : 1.9)) % CYCLE;
    const breathing = Math.sin(breathPhase);
    const quiet = mode === 'listen' ? 0.24 : 1;
    for (const { part, scale } of torso) {
      const breath = breathing * quiet * (0.009 + sleep * 0.006);
      part.scale.set(scale.x * (1 + breath + coil * 0.014), scale.y * (1 + breath), scale.z);
    }
    const frequency = clamp(0.74 + speed * 0.35, 0.74, 3.1);
    stride = (stride + step * frequency * pace) % 1;
    const sway = Math.sin(stride * CYCLE);
    const rebound = Math.cos(stride * CYCLE * 2);
    body.position.set(
      bodyBase.x + sway * 0.036 * pace,
      bodyBase.y + breathing * 0.019 * quiet - sleep * 0.42 - coil * 0.27 + pounce * 0.2 -
        recoil * 0.17 + (rebound - 1) * 0.035 * pace - pace * lerp(0.075, 0.045, run),
      bodyBase.z - coil * 0.22 + pounce * 0.11 + recoil * 0.1,
    );
    body.rotation.set(
      -sleep * 0.055 - coil * 0.125 - pounce * 0.19 + recoil * 0.18 + rebound * 0.022 * pace,
      sway * 0.034 * pace,
      sway * 0.038 * pace + sleep * 0.042 - recoil * 0.04 * turn,
    );

    const alerted = mode === 'listen' || mode === 'coil';
    const headTurn = mode === 'impact' ? -turn * 0.13 : turn * (alerted ? 0.63 : 0.38);
    const seek = mode === 'search' ? Math.sin(time * 3.2) * 0.12 : 0;
    const listenTilt = mode === 'listen' ? 0.09 * (1 - smoothstep(phase, 0.05, 0.6)) : 0;
    head.position.copy(headBase);
    head.position.z += sniff * 0.041 + coil * 0.12;
    head.position.y -= sleep * 0.045 + recoil * 0.07;
    head.rotation.x = damp(head.rotation.x, sleep * 0.3 + coil * 0.12 - alert * 0.1 -
      pounce * 0.13 + recoil * 0.22 + breathing * 0.013 * quiet - sniff * 0.11, 13, step);
    head.rotation.y = damp(head.rotation.y, headTurn + seek + sway * 0.029 * pace, alerted ? 24 : 12, step);
    head.rotation.z = damp(head.rotation.z, -headTurn * 0.21 + listenTilt - sleep * 0.12, 13, step);
    const bite = mode === 'impact' ? Math.max(0, Math.sin(phase * Math.PI * 2)) * 0.23 : 0;
    jaw.rotation.x = damp(jaw.rotation.x, 0.025 + (breathing + 1) * 0.012 * quiet + sleep * 0.042 +
      (mode === 'coil' ? coil * 0.055 : 0) + pounce * 0.52 + bite + recoil * 0.05, 21, step);

    inverseRoot.copy(root.quaternion).invert();
    inverseBody.copy(body.quaternion).invert();
    for (const foot of feet) {
      const walkOffset = foot.front === (foot.side === -1) ? 0 : 0.5;
      const runOffset = (foot.front ? 0 : 0.47) + (foot.side === -1 ? 0 : 0.12);
      const cycle = (stride + lerp(walkOffset, runOffset, run)) % 1;
      const duty = lerp(0.68, 0.49, run);
      const stance = moving && cycle < duty;
      const swingPhase = clamp((cycle - duty) / (1 - duty), 0, 1);
      const lift = Math.sin(swingPhase * Math.PI);
      const travel = Math.min(speed / frequency * duty, lerp(0.59, 1.09, run));
      const fore = Number(foot.front);
      const stepZ = stance ? 0.35 - cycle / duty : lerp(-0.65, 0.35, smoothstep(swingPhase, 0, 1));

      target.copy(foot.rest);
      target.x += foot.side * (sleep * 0.17 + coil * 0.045 + recoil * 0.12);
      target.z += sleep * (foot.front ? 0.145 : -0.10) + coil * (fore * 0.07 + 0.12) +
        pounce * (foot.front ? 0.46 : -0.25) + recoil * (foot.front ? 0.19 : 0);
      target.y += pounce * (foot.front ? 0.19 : 0.1);

      if (stance && pounce < 0.46) {
        if (!foot.planted) {
          foot.anchor.copy(foot.toe).applyQuaternion(root.quaternion).add(root.position);
          foot.anchor.y = root.position.y + foot.rest.y;
          foot.planted = true;
        }
        foot.toe.copy(foot.anchor).sub(root.position).applyQuaternion(inverseRoot);
        if (Math.abs(foot.toe.z - foot.rest.z) > travel * 0.58 + 0.095 ||
            Math.abs(foot.toe.x - foot.rest.x) > 0.28) {
          foot.toe.copy(target);
          foot.toe.z += travel * stepZ;
          foot.toe.y = foot.rest.y;
        }
        pivot.copy(foot.upper.position).applyQuaternion(body.quaternion).add(body.position);
        const flatReach = Math.sqrt(Math.max(0, (foot.upperLength + foot.lowerLength - 0.004) ** 2 -
          (pivot.y - foot.toe.y) ** 2));
        const dx = foot.toe.x - pivot.x;
        const dz = foot.toe.z - pivot.z;
        const distance = Math.hypot(dx, dz);
        if (distance > flatReach) {
          foot.toe.x = pivot.x + dx * flatReach / distance;
          foot.toe.z = pivot.z + dz * flatReach / distance;
        }
        foot.anchor.copy(foot.toe).applyQuaternion(root.quaternion).add(root.position);
      } else {
        foot.planted = false;
        target.z += travel * stepZ * pace;
        target.y += lift * pace * lerp(0.14, 0.23, run);
        const settle = 1 - Math.exp(-(moving ? 32 : 17) * step);
        foot.toe.lerp(target, settle);
      }

      target.copy(foot.toe).sub(body.position).applyQuaternion(inverseBody).sub(foot.upper.position);
      const reach = clamp(target.length(), Math.abs(foot.upperLength - foot.lowerLength) + 0.001,
        foot.upperLength + foot.lowerLength - 0.003);
      direction.copy(target).normalize();
      bend.set(0, 0, foot.front ? -1 : 1).addScaledVector(direction, -direction.z * (foot.front ? -1 : 1));
      bend.normalize();
      const projection = (foot.upperLength ** 2 - foot.lowerLength ** 2 + reach ** 2) / (2 * reach);
      const height = Math.sqrt(Math.max(0, foot.upperLength ** 2 - projection ** 2));
      knee.copy(direction).multiplyScalar(projection).addScaledVector(bend, height);
      foot.upper.quaternion.setFromUnitVectors(foot.upperBind, bend.copy(knee).normalize());
      inverseUpper.copy(foot.upper.quaternion).invert();
      lower.copy(direction).multiplyScalar(reach).sub(knee).applyQuaternion(inverseUpper).normalize();
      foot.lower.quaternion.setFromUnitVectors(foot.lowerBind, lower);
      desiredPaw.set((stance ? 0 : lift * pace * 0.22) + pounce * (foot.front ? -0.2 : 0.24),
        foot.side * (sleep * 0.12 + recoil * 0.11), 0);
      toeRotation.setFromEuler(desiredPaw);
      foot.paw.quaternion.copy(body.quaternion).multiply(foot.upper.quaternion).multiply(foot.lower.quaternion)
        .invert().multiply(toeRotation);
    }
  };
}
