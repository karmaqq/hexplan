import { matchesAction } from '../Core/Bindings';
import { tools } from '../Tools';
import * as THREE from 'three';
import { beacon, createRoomKit, ZONE, setZone, drawClaws, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { type RoomState, game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { onWall } from './Room05';

export type KeeperPose = { speed: number; alert: number; sniff: number; maul?: number };

export function createKeeper(kit: ReturnType<typeof createRoomKit>) {
  const { add, mat, group, keep } = kit;
  const skin = mat('#3a4550', 0.7, 0.1, 0.12);
  const dark = mat('#17141f', 0.85, 0.05, 0.08);
  const bone = mat('#d8ccb4', 0.6, 0.05, 0.14);
  const flesh = mat('#913746', 0.55, 0.05, 0.3);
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
  add(ball, skin, 0, 0, 0.18, head).scale.set(0.33, 0.285, 0.38);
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
    for (let i=0;i<5;i++) {
      const blade = add(ball, i%2 ? skin : dark, side*(0.09+i*0.042),0.115-i*0.026,0.494-i*0.023,head);
      blade.scale.set(0.068,0.17-i*0.011,0.078);
      blade.rotation.z = -side*0.52;
      const hook = add(spike,bone,side*(0.22+i*0.036),-0.105,0.385-i*0.075,jaw);
      hook.rotation.set(2.65,0,side*0.5);
      hook.scale.setScalar(0.92-i*0.08);
    }
    for (let i=0;i<7;i++) {
      const plate = add(ball,dark,side*(0.44-0.012*i),0.22-i*0.039,0.44-i*0.145,body);
      plate.scale.set(0.19,0.34-i*0.019,0.11);
      plate.rotation.x = -0.46;
      const spine = add(spike,bone,side*(0.57-i*0.018),0.42-i*0.032,0.37-i*0.14,body);
      spine.rotation.set(-0.84,0,-side*0.74);
      spine.scale.y = 1.6-i*0.12;
    }
    const fang = add(new THREE.ConeGeometry(0.03, 0.2, 6), bone, side * 0.13, -0.16, 0.42, head);
    fang.rotation.x = Math.PI;
    add(new THREE.CylinderGeometry(0.012, 0.022, 0.26, 5), flesh, side * 0.03, 0.02, 0.56, jaw).rotation.set(Math.PI / 2 + 0.15, 0, -side * 0.18);
  }
  const ears = [-1, 1].map((side) => {
    const ear = new THREE.Group();
    ear.position.set(side * 0.22, 0.14, 0.02);
    head.add(ear);
    for (let i=0;i<4;i++) {
      const frill = add(new THREE.TorusGeometry(0.19-i*0.033,0.019,5,20,4.9),i%2 ? flesh : bone,side*0.17,0.15,0.025*i,ear);
      frill.scale.y = 1.68;
      frill.rotation.set(-0.48,side*0.72,side*0.7);
    }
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
      jaw.rotation.x = 0.08 + alert * (0.49 + 0.14*Math.sin(time*8)) + Math.max(0, breathe) * 0.06;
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

const DOOR_7 = 240;
const DOOR_19 = 300;
const NEST = { x: 0, z: 4.6 };
const PILES = [{ x: -3.4, z: -7 }];
const WALL_END = 2;
const GAP_TOP = 7.2;
const ATTACK = 3;
const HEAPS = [{ x: 3.2, z: -2.6 }, { x: -3.8, z: 1.2 }, { x: 4.8, z: 1.4 }, { x: -4.5, z: -3.5 }];
const HEAP_R = 1.1;
const ROAM = 9.1;
const REACH = 1.5;
const HEARING = [0, 3.5, 15, 30, 30];
const SPEED = [0, 1.1, 2.1, 3.8, 3.8];
const THROW_RANGE = 12;

type Mode = 'sleep' | 'alert' | 'go' | 'sniff' | 'roam' | 'maul';

function buildRoom20(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-20-keeper');
  const { group, add, mat, light, decal, keep, face, apothem } = kit;
  setZone(ZONE.lair, room.center.x, room.center.z, apothem, 0.6, '#140a10', 0.02);
  const local = (x: number, y: number, z: number) => new THREE.Vector3(room.center.x + x, y, room.center.z + z);

  const iron = mat('#474a52', 0.5, 0.75);
  const rust = mat('#714836', 0.75, 0.45);
  const stoneMat = mat('#8b858c', 0.95, 0, 0.08);
  const boneMat = mat('#cfc3a8', 0.8, 0, 0.1);
  const wood = mat('#5c4332', 0.9);

  const floorDisc = (x: number, z: number, r: number, color: string, opacity: number): void => {
    const d = add(new THREE.CircleGeometry(r, 28), light(color, opacity, true), x, 0.011, z);
    d.rotation.x = -Math.PI / 2;
    d.castShadow = false;
  };

  const boneGeo = keep(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6));
  const knobGeo = keep(new THREE.SphereGeometry(0.045, 6, 5));
  const skull = keep(new THREE.SphereGeometry(0.14, 10, 8));
  const anywhere = (): { x: number; z: number } => {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * (apothem - 0.9);
    return { x: Math.cos(a) * d, z: Math.sin(a) * d };
  };
  let count = 0;
  const heaped = HEAPS.flatMap((h) => Array.from({ length: 24 }, () => {
    const a = Math.random() * Math.PI * 2;
    const d = Math.random() * (HEAP_R - 0.2);
    return { x: h.x + Math.cos(a) * d, z: h.z + Math.sin(a) * d, y: 0.03 + (1 - d / HEAP_R) * Math.random() * 0.22 };
  }));
  while (count < 60 + heaped.length) {
    const p = count < heaped.length ? heaped[count] : { ...anywhere(), y: 0.03 };
    if (p.z < -7 && p.x < -2) continue;
    count++;
    const bit = new THREE.Group();
    bit.position.set(p.x, p.y, p.z);
    bit.rotation.y = Math.random() * 6.3;
    bit.scale.setScalar(0.6 + Math.random() * 0.7);
    group.add(bit);
    if (count % 9 === 0) add(skull, boneMat, 0, 0.09, 0, bit).scale.set(1, 0.85, 1.15);
    else {
      add(boneGeo, boneMat, 0, 0, 0, bit).rotation.z = Math.PI / 2;
      for (const s of [-0.2, 0.2]) add(knobGeo, boneMat, s, 0, 0, bit);
    }
  }
  const splat = (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
    ctx.fillStyle = 'rgba(88,5,12,0.88)';
    for (let i = 0; i < 34; i++) {
      const far = Math.random() ** 2;
      const a = Math.random() * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(w / 2 + Math.cos(a) * far * w * 0.42, h / 2 + Math.sin(a) * far * h * 0.42, (1 - far) * w * 0.11 + 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  for (let i = 0; i < 16; i++) {
    const p = anywhere();
    const d = decal(0.6 + Math.random() * 1.4, 0.6 + Math.random() * 1.4, splat);
    d.position.set(p.x, 0.013 + i * 0.0002, p.z);
    d.rotation.set(-Math.PI / 2, 0, Math.random() * 6.3);
  }

  floorDisc(NEST.x, NEST.z, 1.9, '#150c10', 0.75);
  const straw = keep(new THREE.CylinderGeometry(0.018, 0.012, 0.8, 4));
  const strawMat = mat('#7d6a44', 1);
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 0.9 + Math.random() * 1.0;
    add(straw, strawMat, NEST.x + Math.cos(a) * d, 0.04 + Math.random() * 0.08, NEST.z + Math.sin(a) * d)
      .rotation.set(Math.PI / 2, 0, -a + Math.random() - 0.5, 'YXZ');
  }

  const rock = keep(new THREE.DodecahedronGeometry(0.4));
  for (const [deg, u] of [[0, -4], [0, 3], [60, -3], [60, 4], [120, 1], [180, -3], [180, 3.6]]) {
    for (let i = 0; i < 5; i++) {
      const p = onWall(face, deg, u + (Math.random() - 0.5) * 1.8, 0.35 + Math.random() * 0.45);
      const m = add(rock, stoneMat, p.x, 0.15, p.z);
      m.rotation.set(i, u, deg);
      m.scale.setScalar(0.4 + Math.random() * 0.7);
    }
    const scar = decal(2.2, 2, drawClaws(2, 0.85));
    const p = onWall(face, deg, u * 0.6, 0.015);
    scar.position.set(p.x, 1.4, p.z);
    scar.rotation.y = p.rot;
  }

  const ringGeo = keep(new THREE.TorusGeometry(0.07, 0.018, 6, 10));
  const ribGeo = keep(new THREE.TorusGeometry(0.34, 0.025, 6, 14, Math.PI));
  for (const [deg, u] of [[0, -1.5], [0, 4.5], [60, -4.5], [60, 1], [120, -2], [120, 3.8], [180, 0], [180, -4.6], [240, 4], [300, -4]]) {
    const p = onWall(face, deg, u, 0.12);
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = p.rot;
    group.add(g);
    for (const x of [-0.35, 0.35]) {
      const len = 7 + Math.floor(Math.random() * 8);
      for (let i = 0; i < len; i++) add(ringGeo, iron, x, 3.4 - i * 0.11, 0, g).rotation.y = i % 2 ? Math.PI / 2 : 0;
      add(ringGeo, rust, x, 3.4 - len * 0.11, 0, g).scale.setScalar(2);
    }
    if (Math.abs(u) > 2) {
      for (let i = 0; i < 4; i++) add(ribGeo, boneMat, 0, 1.7 - i * 0.2, 0, g).scale.setScalar(1 - i * 0.12);
      add(skull, boneMat, 0, 2.15, 0.02, g);
    }
    const smear = decal(1.6, 1.8, splat);
    const q = onWall(face, deg, u + 0.9, 0.02);
    smear.position.set(q.x, 1.1 + Math.random() * 0.8, q.z);
    smear.rotation.y = q.rot;
  }

  const pebble = keep(new THREE.DodecahedronGeometry(0.11));
  for (const p of PILES) {
    floorDisc(p.x, p.z, 0.62, '#4fd6c8', 0.13);
    for (let i = 0; i < 9; i++) {
      const layer = i < 6 ? 0 : 1;
      const a = (i / (layer ? 3 : 6)) * Math.PI * 2;
      const d = layer ? 0.1 : 0.26;
      add(pebble, stoneMat, p.x + Math.cos(a) * d, 0.09 + layer * 0.15, p.z + Math.sin(a) * d).rotation.set(i, i * 2, 0);
    }
  }

  const exit = onWall(apothem, DOOR_19, 0);
  const rubble = keep(new THREE.DodecahedronGeometry(0.5));
  const barGeo = keep(new THREE.CylinderGeometry(0.035, 0.035, 5, 6));
  for (const [from, to] of [[-radius + 0.3, WALL_END], [GAP_TOP, radius - 0.3]]) {
  for (let z = from, i = 0; z <= to; z += 0.5, i++) {
    add(barGeo, iron, (i % 2 ? 0.12 : -0.12), 2.5, z);
    for (let j = 0; j < 3; j++) {
      const m = add(rubble, j === 1 ? wood : stoneMat, (Math.random() - 0.5) * 0.3, 0.3 + j * 0.55, z);
      m.rotation.set(i, j * 2, i + j);
      m.scale.setScalar(0.85 - j * 0.15);
    }
    if (i % 3 === 0) add(skull, boneMat, i % 2 ? 0.3 : -0.3, 1.75, z).scale.set(1, 0.9, 1.15);
  }
  for (const y of [2.3, 3.6]) add(new THREE.BoxGeometry(0.1, 0.1, to - from), rust, 0, y, (from + to) / 2);
  kit.solid(0, (from + to) / 2, 0.7, to - from, 5);
  }

  const red = new THREE.PointLight('#d0586e', 22, 15, 1.5);
  red.position.set(NEST.x, 3.2, NEST.z - 1.5);
  group.add(red);
  const fungus = light('#c0607a');
  const cap = keep(new THREE.SphereGeometry(0.09, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2));
  for (const [deg, u] of [[0, 1], [60, 0], [120, -3], [180, 0], [300, -4], [240, 3]]) {
    for (let i = 0; i < 6; i++) {
      const p = onWall(face, deg, u + Math.random() * 1.1, 0.12 + Math.random() * 0.2);
      add(cap, fungus, p.x, 0.02 + Math.random() * 0.12, p.z).scale.setScalar(0.5 + Math.random());
    }
  }

  const target = light('#4fd6c8', 0.55);
  const marker = add(new THREE.RingGeometry(0.22, 0.3, 24), target, 0, 0.04, 0);
  marker.rotation.x = -Math.PI / 2;
  marker.visible = false;

  const keeper = createKeeper(kit);
  keeper.root.scale.setScalar(1.18);

  const flyer = add(new THREE.DodecahedronGeometry(0.12), stoneMat, 0, -5, 0);
  flyer.visible = false;

  let state: RoomPlayerState | null = null;
  let mode: Mode = 'sleep';
  let timer = 0;
  let focus = 0;
  let lured = false;
  let speed = 0;
  let moved = 0;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; t: number; time: number } | null = null;
  let breath = 1;
  let crunch = 0;
  let growlWait = 0;
  let sealed = false;
  let time = 0;
  let inside = false;
  const lunge = new THREE.Vector2();
  const pos = new THREE.Vector2(NEST.x, NEST.z);
  const goal = new THREE.Vector2(NEST.x, NEST.z);
  let goalSpeed = 0;

  const sound = (name: Parameters<RoomPlayerState['device']>[0], x: number, z: number, gain: number): void => {
    if (!state) return;
    const dx = room.center.x + x - state.position.x;
    const dz = room.center.z + z - state.position.z;
    const g = gain * THREE.MathUtils.clamp(1.15 - Math.hypot(dx, dz) / 22, 0.15, 1);
    const ground = { x: room.center.x + x, y: 0.2, z: room.center.z + z };
    const moving = name === 'stone' ? ground : name === 'scratch'
      ? () => ({ x: room.center.x + pos.x, y: 0.2, z: room.center.z + pos.y })
      : keeper.mouth;
    state.device(name, g, moving);
  };

  const hear = (x: number, z: number, pace: number, urgent = false): void => {
    goal.set(x, z).clampLength(0, ROAM);
    if ((goal.y < WALL_END || goal.y > GAP_TOP) && Math.abs(goal.x) < 1.2) goal.x = 1.2 * Math.sign(goal.x || pos.x || 1);
    goalSpeed = pace;
    if ((urgent || mode === 'sleep' || mode === 'roam') && !lured && growlWait <= 0) {
      growlWait = 3;
      sound('roar', pos.x, pos.y, 0.95);
    }
    if (mode === 'sleep' || mode === 'roam') {
      mode = 'alert';
      timer = 0.45;
      sound('sniff', pos.x, pos.y, 0.8);
    } else if (mode === 'sniff') mode = 'go';
  };

  const reset = (): void => {
    keeper.root.position.set(NEST.x,0,NEST.z);
    keeper.root.rotation.y=Math.PI;
    keeper.update(0,{speed:0,alert:0,sniff:0});
    red.intensity=22;
    mode = 'sleep';
    pos.set(NEST.x, NEST.z);
    goal.copy(pos);
    speed = focus = 0;
    sealed = false;
    flight = null;
    flyer.visible = false;
    marker.visible = false;
  };

  const playerLocal = (): THREE.Vector2 =>
    new THREE.Vector2(state!.position.x - room.center.x, state!.position.z - room.center.z);
  const heapMarks = HEAPS.map((h) => beacon(kit.group, h.x, 0.75, h.z, 'take'));
  const hasStone = (): boolean => !game.lampOut && game.slots[game.selected] === 'stone';
  const near = (x: number, z: number, reach = REACH): boolean => {
    const p = playerLocal();
    return Math.hypot(p.x - x, p.y - z) < reach;
  };
  const pile = () => PILES.find((p) => near(p.x, p.z));

  const aimSpot = (): THREE.Vector2 => {
    const ray = state!.aim();
    const me = playerLocal();
    const hit = new THREE.Vector2();
    if (ray.direction.y < -0.04) {
      const t = -ray.origin.y / ray.direction.y;
      hit.set(ray.origin.x + ray.direction.x * t - room.center.x, ray.origin.z + ray.direction.z * t - room.center.z);
    } else {
      hit.set(ray.direction.x, ray.direction.z).setLength(THROW_RANGE).add(me);
    }
    hit.sub(me).clampLength(0, THROW_RANGE).add(me);
    return hit.clampLength(0, ROAM);
  };

  const onKey = (e: KeyboardEvent): void => {
    if (!state || state.roomId !== room.id || e.repeat || mode === 'maul' || !matchesAction(e, 'interact')) return;
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (near(exit.x, exit.z, 2.2)) return;
    if (hasStone() && !flight) {
      const aim = aimSpot();
      const me = playerLocal();
      const from = new THREE.Vector3(me.x, state.position.y + 1.4, me.y);
      const to = new THREE.Vector3(aim.x, 0.1, aim.y);
      flight = { from, to, t: 0, time: 0.35 + from.distanceTo(to) * 0.045 };
      state.face?.(room.center.x + aim.x, room.center.z + aim.y);
      state.act('throw');
      game.slots[game.selected] = null;
    } else if (pile() && !game.slots.includes('stone')) {
      const free = game.slots.indexOf(null);
      if (free < 0) {
        state.cue('fail');
        state.act('deny');
        showNotice('Envanter dolu');
        return;
      }
      game.slots[free] = 'stone';
      game.selected = free;
      game.lampOut = false;
      state.act('reach');
    }
  };
  window.addEventListener('keydown', onKey);

  const think = (dt: number, me: THREE.Vector2): void => {
    focus = Math.max(0, focus - dt);
    growlWait = Math.max(0, growlWait - dt);
    let want = 0;
    if (mode === 'alert') {
      timer -= dt;
      if (timer <= 0) mode = 'go';
    } else if (mode === 'go' || mode === 'roam') {
      const gap = goal.distanceTo(pos);
      if (gap < 0.25) {
        mode = mode === 'go' ? 'sniff' : 'sleep';
        timer = mode === 'sniff' ? (lured ? 8 : 3.5) : 0;
        lured = false;
        if (mode === 'sniff') sound('sniff', pos.x, pos.y, 0.9);
      } else want = goalSpeed;
    } else if (mode === 'sniff') {
      timer -= dt;
      if (timer <= 0) {
        mode = 'roam';
        goalSpeed = 0.8;
        goal.set(NEST.x, NEST.z);
      }
    }
    speed = THREE.MathUtils.damp(speed, want, 6, dt);
    if (want > 0) {
      const via = goal.clone();
      if (Math.sign(pos.x) !== Math.sign(goal.x)) {
        const lined = Math.abs(pos.y - NEST.z) < 1 || Math.abs(pos.x) < 1;
        via.set(lined ? (Math.sign(goal.x) || 1) * 1.8 : Math.sign(pos.x) * 1.6, NEST.z);
      }
      const step = Math.min(speed * dt, via.distanceTo(pos));
      const dir = via.sub(pos).normalize();
      pos.addScaledVector(dir, step);
      const yaw = Math.atan2(dir.x, dir.y);
      const diff = yaw - keeper.root.rotation.y;
      keeper.root.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-7 * dt));
      moved += step;
      if (moved > 1.1) {
        moved = 0;
        sound('scratch', pos.x, pos.y, 0.28);
      }
    }
    const blocked = (me.y < WALL_END || me.y > GAP_TOP) && Math.sign(me.x) !== Math.sign(pos.x);
    if (inside && !(__LOCAL__ && tools.ghostActive) && !blocked && me.distanceTo(pos) < ATTACK) attack(me);
  };

  const attack = (me: THREE.Vector2): void => {
    mode = 'maul';
    flight = null;
    flyer.visible = false;
    marker.visible = false;
    const victim = me.clone().clampLength(0, 7.5);
    if ((victim.y < WALL_END + 1 || victim.y > GAP_TOP - 1) && Math.abs(victim.x) < 2.2) victim.x = 2.2 * Math.sign(victim.x || 1);
    state!.position.set(room.center.x + victim.x, 0, room.center.z + victim.y);
    const face = Math.atan2(pos.x - victim.x, pos.y - victim.y);
    const start = pos.clone();
    lunge.set(victim.x - Math.sin(face) * 0.3, victim.y - Math.cos(face) * 0.3);
    let nextGrowl = 0;
    sound('growl', pos.x, pos.y, 1);
    state!.maul({
      cx: room.center.x,
      cz: room.center.z,
      apothem,
      yaw: face,
      pose: (t, dt) => {
        const k = THREE.MathUtils.clamp((t - 0.1) / 0.45, 0, 1);
        pos.lerpVectors(start, lunge, k);
        keeper.root.position.set(pos.x, Math.sin(Math.PI * k) * 0.9, pos.y);
        keeper.root.rotation.y = face + Math.PI;
        keeper.update(dt, { speed: k < 1 ? 2 : 0, alert: 1, sniff: 0, maul: k });
        if (t >= nextGrowl && t < 4.2) {
          nextGrowl = t + 0.8;
          sound('growl', pos.x, pos.y, 1);
          sound('crunch', pos.x, pos.y, 1);
        }
      },
      mouth: () => keeper.mouth(),
      end: reset,
    });
  };

  return {
    group,
    obstacles: kit.obstacles,
    prompt: () => {
      if (!state || state.roomId !== room.id || mode === 'maul') return null;
      if (hasStone()) return { title: 'Taşı fırlat', at: local(marker.position.x, 0.5, marker.position.z), ready: true };
      const p = game.slots.includes('stone') ? undefined : pile();
      return p ? { title: 'Taş al', at: local(p.x, 0.7, p.z), ready: true } : null;
    },
    update: (dt, _uv, player) => {
      state = player;
      time += dt;
      const was = inside;
      inside = player.roomId === room.id;

      keeper.root.visible = true;
      if (mode === 'maul') return;
      if (!inside) {
        if (was) reset();
        keeper.root.position.set(pos.x, 0, pos.y);
        keeper.update(dt, { speed: 0, alert: 0, sniff: 0 });
        return;
      }
      if (!was) {
        breath = 0.6;
        keeper.root.rotation.y = Math.PI;
      }

      const me = playerLocal();
      const door = onWall(apothem, DOOR_7, 0);
      if (!sealed && Math.hypot(me.x - door.x, me.y - door.z) > 2.2) {
        sealed = true;
      }

      let level: number = player.impact ? 4 : player.noise;
      const onBones = level > 0 && player.position.y < 0.15 && HEAPS.some((h) => Math.hypot(me.x - h.x, me.y - h.z) < HEAP_R);
      if (onBones) {
        level = Math.max(level, 3);
        crunch -= dt;
        if (crunch <= 0) {
          crunch = 0.42;
          player.device('crunch', 0.8);
        }
      }
      if (level > 0 && me.distanceTo(pos) < HEARING[level] && (focus <= 0 || level >= 3)) {
        hear(me.x, me.y, SPEED[level], level >= 3);
      }

      heapMarks.forEach((mark) => mark(dt, player.roomId === room.id && !game.slots.includes('stone')));
      marker.visible = hasStone();
      if (marker.visible) {
        const aim = aimSpot();
        marker.position.set(aim.x, 0.04, aim.y);
      }
      if (flight) {
        flight.t = Math.min(1, flight.t + dt / flight.time);
        flyer.visible = true;
        flyer.position.lerpVectors(flight.from, flight.to, flight.t);
        flyer.position.y += Math.sin(Math.PI * flight.t) * (0.6 + flight.time);
        flyer.rotation.x += dt * 12;
        if (flight.t >= 1) {
          const { x, z } = flight.to;
          flight = null;
          flyer.visible = false;
          sound('stone', x, z, 1);
          focus = 2.8;
          hear(x, z, 3.6);
          lured = true;
        }
      }

      think(dt, me);
      if ((mode as Mode) === 'maul') return;
      keeper.root.position.set(pos.x, 0, pos.y);
      keeper.update(dt, {
        speed,
        alert: mode === 'sleep' || mode === 'roam' ? (sealed && mode === 'sleep' ? 0.15 : 0) : 1,
        sniff: mode === 'sniff' || mode === 'alert' ? 1 : 0,
      });
      breath -= dt;
      if (breath <= 0) {
        breath = mode === 'sleep' ? 3.6 : 2.2;
        if (mode === 'sleep') sound('growl', pos.x, pos.y, 0.32);
        sound('breath', pos.x, pos.y, mode === 'sleep' ? 0.6 : 0.9);
      }
      red.intensity = THREE.MathUtils.damp(red.intensity, mode === 'go' ? 34 : 22, 3, dt);
      fungus.color.set('#c0607a').multiplyScalar(0.8 + Math.sin(time * 1.4) * 0.2);
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      setZone(ZONE.lair, 0, 0, 0, 1, '#000000', 0);
      red.dispose();
      kit.dispose();
    },
  };
}

export const room20: RoomModule = { id: 20, unlitCeiling: true, build: buildRoom20 };
