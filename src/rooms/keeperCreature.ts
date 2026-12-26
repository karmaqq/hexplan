import * as THREE from 'three';
import type { createRoomKit } from './shared';

export type KeeperPose = { speed: number; alert: number; sniff: number; maul?: number };

export function createKeeper(kit: ReturnType<typeof createRoomKit>) {
  const { add, mat, group, keep } = kit;
  const skin = mat('#6e5560', 0.7, 0.1, 0.12);
  const dark = mat('#38272f', 0.85, 0.05, 0.08);
  const bone = mat('#d8ccb4', 0.6, 0.05, 0.14);
  const flesh = mat('#b0525c', 0.55, 0.05, 0.3);
  const ball = keep(new THREE.SphereGeometry(1, 16, 12));
  const spike = keep(new THREE.ConeGeometry(0.06, 0.32, 6));
  const claw = keep(new THREE.ConeGeometry(0.035, 0.24, 6));

  const root = new THREE.Group();
  root.name = 'keeper';
  group.add(root);
  const body = new THREE.Group();
  body.position.y = 0.92;
  root.add(body);
  add(ball, skin, 0, 0, -0.1, body).scale.set(0.5, 0.46, 0.78);
  add(ball, skin, 0, 0.14, 0.3, body).scale.set(0.58, 0.5, 0.48);
  for (let i = 0; i < 7; i++) {
    const s = add(spike, bone, 0, 0.6 - Math.abs(i - 2) * 0.07, 0.45 - i * 0.19, body);
    s.rotation.x = -0.5;
  }

  const head = new THREE.Group();
  head.position.set(0, 0.16, 0.75);
  body.add(head);
  add(ball, skin, 0, 0, 0.18, head).scale.set(0.27, 0.23, 0.38);
  add(ball, dark, 0, -0.02, 0.53, head).scale.set(0.09, 0.06, 0.07);
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.13, 0.08);
  head.add(jaw);
  add(ball, dark, 0, -0.04, 0.2, jaw).scale.set(0.2, 0.07, 0.3);
  add(ball, flesh, 0, 0.005, 0.2, jaw).scale.set(0.13, 0.025, 0.24);
  const tooth = keep(new THREE.ConeGeometry(0.018, 0.09, 5));
  for (let i = -3; i <= 3; i++) {
    add(tooth, bone, i * 0.045, 0.04, 0.45 - Math.abs(i) * 0.025, jaw);
    add(tooth, bone, i * 0.05, -0.12, 0.49 - Math.abs(i) * 0.025, head).rotation.x = Math.PI;
  }
  const rib = keep(new THREE.TorusGeometry(0.5, 0.022, 6, 18, Math.PI * 0.55));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const r = add(rib, bone, side * 0.02, 0.02, 0.36 - i * 0.2, body);
      r.rotation.set(0, 0, side > 0 ? -0.35 : Math.PI - 0.6);
      r.scale.setScalar(1.02 - i * 0.06);
    }
    for (let i = 0; i < 3; i++) {
      const cord = add(new THREE.CylinderGeometry(0.018, 0.028, 0.55, 5), flesh, side * (0.1 + i * 0.06), -0.08 - i * 0.05, 0.62, body);
      cord.rotation.set(1.25, 0, side * 0.2);
    }
  }
  for (const [x, y, z, s] of [[0.45, 0.18, 0.2, 0.08], [-0.4, 0.3, -0.05, 0.11], [0.3, 0.36, -0.35, 0.06]]) {
    add(ball, flesh, x, y, z, body).scale.setScalar(s);
  }
  const tail: THREE.Group[] = [];
  let link: THREE.Object3D = body;
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Group();
    seg.position.set(0, i ? -0.04 : 0, i ? -0.24 : -0.78);
    link.add(seg);
    add(ball, i % 2 ? dark : skin, 0, 0, -0.12, seg).scale.set(0.15 - i * 0.019, 0.13 - i * 0.017, 0.18);
    add(spike, bone, 0, 0.13 - i * 0.014, -0.12, seg).scale.setScalar(0.75 - i * 0.09);
    tail.push(seg);
    link = seg;
  }
  for (const side of [-1, 1]) {
    add(ball, dark, side * 0.13, 0.08, 0.43, head).scale.set(0.075, 0.05, 0.05);
    for (let i = -1; i <= 1; i++) add(new THREE.BoxGeometry(0.008, 0.1, 0.008), bone, side * 0.13 + i * 0.035, 0.08, 0.485, head).rotation.z = i * 0.3;
    const fang = add(new THREE.ConeGeometry(0.03, 0.2, 6), bone, side * 0.13, -0.16, 0.42, head);
    fang.rotation.x = Math.PI;
    add(new THREE.CylinderGeometry(0.012, 0.022, 0.26, 5), flesh, side * 0.03, 0.02, 0.56, jaw).rotation.set(Math.PI / 2 + 0.15, 0, -side * 0.18);
  }
  const ears = [-1, 1].map((side) => {
    const ear = new THREE.Group();
    ear.position.set(side * 0.22, 0.14, 0.02);
    head.add(ear);
    const leaf = add(new THREE.ConeGeometry(0.17, 0.55, 8), skin, side * 0.12, 0.2, -0.05, ear);
    leaf.scale.z = 0.25;
    leaf.rotation.z = -side * 0.55;
    const inner = add(new THREE.ConeGeometry(0.1, 0.38, 8), flesh, side * 0.11, 0.18, -0.018, ear);
    inner.scale.z = 0.15;
    inner.rotation.z = -side * 0.55;
    return ear;
  });

  const limbs = [[-0.46, 0.45, 0], [0.46, 0.45, Math.PI], [-0.38, -0.55, Math.PI], [0.38, -0.55, 0]].map(([x, z, phase], i) => {
    const front = i < 2;
    const side = Math.sign(x);
    const shoulder = new THREE.Group();
    shoulder.position.set(x, 0, z);
    body.add(shoulder);
    add(new THREE.CylinderGeometry(0.13, 0.09, 0.62, 8), skin, side * 0.14, -0.2, 0, shoulder).rotation.z = side * 0.7;
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.33, -0.42, 0);
    shoulder.add(elbow);
    add(ball, dark, 0, 0, 0, elbow).scale.setScalar(0.11);
    add(new THREE.CylinderGeometry(0.085, 0.055, 0.5, 8), dark, 0, -0.24, 0, elbow);
    add(ball, dark, 0, -0.47, 0.05, elbow).scale.set(0.12, 0.07, 0.15);
    for (let c = -1; c <= 1; c++) {
      add(claw, bone, c * 0.07, -0.47, 0.25, elbow).rotation.set(Math.PI / 2, 0, -c * 0.25, 'ZXY');
    }
    return { shoulder, elbow, phase, front };
  });

  let stride = 0;
  let time = 0;
  return {
    root,
    mouth: (): THREE.Vector3 => jaw.localToWorld(new THREE.Vector3(0, 0, 0.42)),
    update(dt: number, { speed, alert, sniff, maul = 0 }: KeeperPose): void {
      time += dt;
      stride += dt * speed * 3.2;
      const moving = Math.min(1, speed);
      const rest = (1 - moving) * (1 - alert);
      const breathe = Math.sin(time * (1.6 + alert * 3));
      body.position.y = 0.92 - rest * 0.34 + breathe * 0.025 + Math.abs(Math.sin(stride)) * 0.06 * moving;
      body.rotation.z = Math.sin(stride) * 0.06 * moving;
      body.scale.set(1 + breathe * 0.025, 1 + breathe * 0.035, 1);
      limbs.forEach((l) => {
        const swing = Math.sin(stride + l.phase) * moving;
        l.shoulder.rotation.x = swing * 0.55;
        l.shoulder.position.y = rest * 0.14 + Math.max(0, Math.cos(stride + l.phase)) * 0.12 * moving;
        l.elbow.rotation.x = -Math.max(0, -swing) * 0.5 - rest * (l.front ? 0.9 : 0.4);
      });
      head.rotation.x = rest * 0.45 - alert * 0.15 + Math.sin(time * 13) * 0.14 * sniff;
      head.rotation.y = Math.sin(time * 2.7) * 0.5 * sniff + Math.sin(time * 0.5) * 0.12 * (1 - moving);
      jaw.rotation.x = 0.08 + alert * 0.3 + Math.max(0, breathe) * 0.06;
      tail.forEach((seg, i) => {
        seg.rotation.y = Math.sin(time * (1.3 + alert * 4) - i * 0.7) * 0.22;
      });
      body.rotation.x = 0.3 * maul;
      if (maul > 0) {
        body.position.y = 0.92 - 0.22 * maul + Math.abs(Math.sin(time * 9)) * 0.1;
        head.rotation.x = 0.55 * maul + Math.sin(time * 11) * 0.35;
        head.rotation.y = Math.sin(time * 15) * 0.45;
        jaw.rotation.x = 0.25 + Math.abs(Math.sin(time * 10)) * 0.55;
        limbs.forEach((l, i) => {
          if (!l.front) return;
          l.shoulder.rotation.x = -0.7 - Math.sin(time * 12 + i * 3) * 0.3;
          l.elbow.rotation.x = -0.3;
        });
      }
      ears.forEach((ear, i) => {
        ear.rotation.z = (i ? -1 : 1) * (rest * 0.7 - alert * 0.1) + Math.sin(time * 9 + i * 2) * 0.12 * alert;
      });
    },
  };
}
