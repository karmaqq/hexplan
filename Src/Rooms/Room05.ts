import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Box, ZONE, setZone, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { game, CONFIG, type RoomState } from '../Core/World';
import { UV_CODE } from './Room01';

export function onWall(face: number, deg: number, u: number, inset = 0): { x: number; z: number; rot: number } {
  const a = THREE.MathUtils.degToRad(deg);
  const d = face - inset;
  return { x: Math.cos(a) * d - Math.sin(a) * u, z: Math.sin(a) * d + Math.cos(a) * u, rot: -a - Math.PI / 2 };
}

export function buildDecor(
  group: THREE.Group, cx: number, cz: number, face: number, height: number,
  hidden: ReadonlyArray<readonly [number, number]>,
) {
  const mats = {
    plate: new THREE.MeshStandardMaterial({ color: '#2b2422', metalness: 0.45, roughness: 0.7 }),
    iron: new THREE.MeshStandardMaterial({ color: '#3d4446', metalness: 0.7, roughness: 0.45 }),
    copper: new THREE.MeshStandardMaterial({ color: '#8a5334', metalness: 0.75, roughness: 0.4 }),
    hazard: new THREE.MeshStandardMaterial({ color: '#b98a2a', metalness: 0.2, roughness: 0.6 }),
    cable: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.8 }),
    glow: new THREE.MeshBasicMaterial({ color: '#ff8a34' }),
  };
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const dummy = new THREE.Object3D();
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, rot = 0, tilt: [number, number] = [0, 0]) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(tilt[0], rot, tilt[1], 'YXZ');
    dummy.updateMatrix();
    geo.applyMatrix4(dummy.matrix);
    let list = buckets.get(mat);
    if (!list) buckets.set(mat, (list = []));
    list.push(geo);
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r: number, l: number, seg = 14) => new THREE.CylinderGeometry(r, r, l, seg);
  const torus = (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 20);
  const half = Math.PI / 2;
  const ledSpots: THREE.Vector3[] = [];

  for (let deg = 0; deg < 360; deg += 60) {
    for (const [y, r, mat] of [[3.3, 0.16, mats.copper], [3.85, 0.1, mats.iron]] as const) {
      const p = onWall(face, deg, 0, r + 0.08);
      const inner = face - r - 0.08;
      put(mat, cyl(r, (2 * inner) / Math.sqrt(3)), p.x, y, p.z, p.rot, [0, half]);
      const corner = THREE.MathUtils.degToRad(deg + 30);
      const reach = inner / Math.cos(Math.PI / 6);
      put(mat, new THREE.SphereGeometry(r * 1.2, 14, 10), Math.cos(corner) * reach, y, Math.sin(corner) * reach);
      for (const u of [-3.8, -1.3, 1.3, 3.8]) {
        const f = onWall(face, deg, u, r + 0.08);
        put(mats.iron, cyl(r * 1.35, 0.12), f.x, y, f.z, f.rot, [0, half]);
      }
    }
    for (const side of [-1, 1]) {
      for (const u of [2.1, 3.5, 4.9]) {
        if (hidden.some(([a, at]) => a === deg && at === side * u)) continue;
        const p = onWall(face, deg, side * u, 0.03);
        put(mats.plate, box(1.3, 2.9, 0.06), p.x, 1.55, p.z, p.rot);
        put(mats.hazard, box(1.3, 0.09, 0.08), p.x, 0.12, p.z, p.rot);
        for (const y of [0.35, 2.75]) {
          for (const dx of [-0.55, 0.55]) {
            const b = onWall(face, deg, side * u + dx, 0.075);
            put(mats.iron, cyl(0.04, 0.03, 8), b.x, y, b.z, b.rot, [half, 0]);
          }
        }
      }
      const c = onWall(face, deg, side * 1.35, 0.12);
      put(mats.cable, cyl(0.035, height - 1.2, 8), c.x, (height - 1.2) / 2, c.z);
      for (let i = 0; i < 4; i++) {
        const l = onWall(face, deg, side * (2.4 + i * 0.55), 0.09);
        ledSpots.push(new THREE.Vector3(l.x, 2.98, l.z));
      }
    }
  }

  for (const [deg, u] of [[0, -3.5], [180, 3.5], [300, -3.6], [120, 3.6]]) {
    const p = onWall(face, deg, u, 0.22);
    put(mats.iron, cyl(0.2, 0.12, 20), p.x, 2.3, p.z, p.rot, [half, 0]);
    const n = onWall(face, deg, u, 0.3);
    put(mats.glow, box(0.03, 0.14, 0.02), n.x, 2.33, n.z, n.rot, [0, -0.7]);
  }

  for (const [deg, u] of [[180, -3.5], [300, 3.6]]) {
    const p = onWall(face, deg, u, 0.2);
    put(mats.iron, box(1.5, 1.9, 0.34), p.x, 1.35, p.z, p.rot);
    for (let i = 0; i < 12; i++) {
      const du = -0.45 + (i % 4) * 0.3;
      const y = 0.95 + Math.floor(i / 4) * 0.35;
      const s = onWall(face, deg, u + du, 0.39);
      put(mats.cable, box(0.16, 0.22, 0.05), s.x, y, s.z, s.rot);
      if (i % 3 === 0) {
        const l = onWall(face, deg, u + du, 0.39);
        ledSpots.push(new THREE.Vector3(l.x, 2.1, l.z));
      }
    }
  }

  const bz = face - 1.25;
  put(mats.copper, cyl(1.15, 2.6, 24), 0, 1.5, bz);
  put(mats.copper, new THREE.SphereGeometry(1.15, 24, 10, 0, Math.PI * 2, 0, half), 0, 2.8, bz);
  for (const y of [0.45, 1.5, 2.55]) put(mats.iron, torus(1.17, 0.06), 0, y, bz, 0, [half, 0]);
  put(mats.iron, cyl(1.3, 0.2, 24), 0, 0.1, bz);
  put(mats.iron, cyl(0.28, height - 3.6), 0, 3.6 + (height - 3.6) / 2 - 0.05, bz);
  put(mats.iron, box(0.8, 0.6, 0.12), 0, 0.85, bz - 1.14);
  for (let i = 0; i < 4; i++) put(mats.glow, box(0.1, 0.4, 0.03), -0.24 + i * 0.16, 0.85, bz - 1.21);

  for (const [x, z, w, d] of [[-2.9, -3, 4, 0.18], [2.9, -3, 4, 0.18], [0, -6.4, 0.18, 5]]) {
    put(mats.iron, box(w, 0.03, d), x, 0.016, z);
  }

  const geometries: THREE.BufferGeometry[] = [];
  for (const [mat, list] of buckets) {
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    geometries.push(merged);
    group.add(new THREE.Mesh(merged, mat));
  }

  const ledGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const ledMat = new THREE.MeshBasicMaterial();
  const leds = new THREE.InstancedMesh(ledGeo, ledMat, ledSpots.length);
  const colors = ['#36e6c8', '#ffb347', '#ff5a47'].map((c) => new THREE.Color(c));
  const tmp = new THREE.Color();
  dummy.rotation.set(0, 0, 0);
  ledSpots.forEach((v, i) => {
    dummy.position.copy(v);
    dummy.updateMatrix();
    leds.setMatrixAt(i, dummy.matrix);
  });
  group.add(leds);

  const bulbGeo = new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, half, half);
  const capGeo = new THREE.CylinderGeometry(0.2, 0.48, 0.18, 24);
  const rimGeo = new THREE.TorusGeometry(0.45, 0.035, 8, 28).rotateX(half);
  const cordGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd04a' });
  const lampY = height - 1.3;
  for (const [geo, mat, y] of [
    [bulbGeo, bulbMat, lampY], [capGeo, mats.iron, lampY + 0.09], [rimGeo, mats.copper, lampY], [cordGeo, mats.cable, lampY + 0.7],
  ] as const) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    group.add(mesh);
  }
  const lamp = new THREE.PointLight('#ffc23d', 40, face + 1.5, 1.6);
  lamp.position.set(0, lampY - 0.45, 0);
  group.add(lamp);
  const fire = new THREE.PointLight('#ff6a22', 10, 6, 1.8);
  fire.position.set(0, 0.9, bz - 1.6);
  group.add(fire);
  geometries.push(ledGeo, bulbGeo, capGeo, rimGeo, cordGeo);

  const obstacles: Box[] = [{ x: cx, z: cz + bz, w: 2.5, d: 2.5, y0: 0, y1: 3 }];

  let tick = 0;
  return {
    obstacles,
    update(time: number, dt: number): void {
      const glitch = Math.sin(time * 0.9) * Math.sin(time * 2.3) > 0.7 ? (Math.sin(time * 47) > 0 ? 0.25 : 0.8) : 1;
      const k = glitch * (0.9 + Math.sin(time * 13) * 0.06 + Math.sin(time * 31) * 0.04);
      lamp.intensity = 40 * k;
      bulbMat.color.set('#ffd04a').multiplyScalar(0.35 + 0.65 * k);
      fire.intensity = 9 + Math.sin(time * 7) * 1.5 + Math.sin(time * 17) * 1;
      tick -= dt;
      if (tick > 0) return;
      tick = 0.1;
      ledSpots.forEach((_, i) => {
        const on = Math.sin(time * (1.3 + (i % 5) * 0.55) + i * 1.7) > -0.3;
        leds.setColorAt(i, tmp.copy(colors[i % 7 === 0 ? 2 : i % 2]).multiplyScalar(on ? 1 : 0.12));
      });
      if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
    },
    dispose(): void {
      geometries.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      bulbMat.dispose();
      ledMat.dispose();
      leds.dispose();
    },
  };
}

const damp = THREE.MathUtils.damp;
const step = THREE.MathUtils.smoothstep;

type Track = { geometry: <T extends THREE.BufferGeometry>(g: T) => T; material: <T extends THREE.Material>(m: T) => T };

export function createKitTracker() {
  const list: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(v: T): T => (list.push(v), v);
  const track: Track = { geometry: keep, material: keep };
  const std = (color: string, metalness = 0.5, roughness = 0.5) =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const flat = (color: string) => keep(new THREE.MeshBasicMaterial({ color }));
  const box = (parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  return { ...track, keep, std, flat, box, dispose: () => list.forEach((v) => v.dispose()) };
}

export type Kit = ReturnType<typeof createKitTracker>;

const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

export function createNiche(kit: Kit, device: THREE.Group) {
  const group = new THREE.Group();
  const plate = kit.std('#2b2422', 0.45, 0.7);
  const hazard = kit.std('#b98a2a', 0.2, 0.6);
  const hole = kit.box(group, kit.flat('#07090a'), 1.2, 1.7, 0.01, 0, 0, 0.005);
  const edge = kit.flat('#36e6c8');
  const edges = [-1, 1].map((s) => kit.box(group, edge, 1.2, 0.025, 0.02, 0, s * 0.85, 0.02));
  const halves = [-1, 1].map((s) => {
    const half = new THREE.Group();
    half.position.set(s * 0.325, 0, 0.035);
    kit.box(half, plate, 0.65, 2.9, 0.06, 0, 0.2, 0);
    kit.box(half, hazard, 0.65, 0.09, 0.08, 0, -1.23, 0);
    group.add(half);
    return { half, s };
  });
  group.add(device);
  let t = 0;
  return {
    group,
    update(dt: number, open: boolean, instant: boolean): void {
      t = instant ? +open : clamp01(t + (open ? dt / 1.3 : -dt / 0.8));
      const slide = step(t, 0.05, 0.6);
      for (const h of halves) {
        h.half.position.x = h.s * (0.325 + slide * 0.66);
        h.half.position.z = 0.035 + step(t, 0, 0.1) * 0.05;
      }
      device.position.z = -0.4 + step(t, 0.55, 1) * 0.42;
      device.visible = t > 0.5;
      hole.visible = slide > 0.01;
      for (const e of edges) e.visible = slide > 0.5;
    },
  };
}

export function createBreaker(kit: Kit) {
  const group = new THREE.Group();
  const body = kit.std('#4a5052', 0.7, 0.45);
  const lamp = kit.flat('#ff4a3a');
  kit.box(group, body, 0.8, 1.15, 0.1, 0, 0, 0.05);
  for (const x of [-0.2, 0.2]) {
    kit.box(group, kit.std('#b8863c', 0.85, 0.3), 0.08, 0.18, 0.1, x, 0.3, 0.14);
    kit.box(group, body, 0.06, 0.7, 0.03, x, 0, 0.11);
  }
  kit.box(group, lamp, 0.16, 0.08, 0.04, 0, 0.5, 0.12);
  const pivot = new THREE.Group();
  pivot.position.set(0, -0.12, 0.16);
  for (const x of [-0.2, 0.2]) kit.box(pivot, body, 0.06, 0.46, 0.06, x, 0.22, 0);
  kit.box(pivot, kit.std('#c23b2a', 0.3, 0.45), 0.58, 0.11, 0.11, 0, 0.45, 0);
  group.add(pivot);
  let t = 0;
  return {
    group,
    update(dt: number, raised: boolean, instant: boolean): void {
      t = instant ? +raised : clamp01(t + (raised ? dt : -dt));
      const k = step(t, 0.3, 0.55) * 0.2 + step(t, 0.55, 0.7) * 0.8;
      pivot.rotation.x = THREE.MathUtils.lerp(2.35, 0.55, k);
      lamp.color.set(k > 0.9 ? '#46ff9a' : '#ff4a3a');
    },
  };
}

export function createValve(kit: Kit) {
  const group = new THREE.Group();
  const iron = kit.std('#4a5052', 0.7, 0.45);
  const red = kit.std('#c23b2a', 0.4, 0.45);
  const lamp = kit.flat('#ff4a3a');
  kit.box(group, iron, 0.8, 0.95, 0.08, 0, 0, 0.04);
  kit.box(group, lamp, 0.16, 0.08, 0.04, 0, 0.4, 0.1);
  kit.box(group, kit.std('#8a5334', 0.75, 0.4), 0.18, 1.15, 0.14, 0, -0.1, 0.11);
  const wheel = new THREE.Group();
  wheel.position.set(0, 0, 0.3);
  wheel.add(new THREE.Mesh(kit.geometry(new THREE.TorusGeometry(0.34, 0.045, 10, 32)), red));
  for (let i = 0; i < 3; i++) kit.box(wheel, red, 0.68, 0.05, 0.04).rotation.z = (i * Math.PI) / 3;
  kit.box(wheel, iron, 0.12, 0.12, 0.14);
  group.add(wheel);
  let t = 0;
  return {
    group,
    update(dt: number, turned: boolean, instant: boolean): void {
      t = instant ? +turned : clamp01(t + (turned ? dt / 2.6 : -dt));
      wheel.rotation.z = -step(t, 0.08, 0.92) * Math.PI * 4;
      lamp.color.set(t > 0.95 ? '#46ff9a' : '#ff4a3a');
    },
  };
}

export function createConsole(kit: Kit) {
  const group = new THREE.Group();
  const body = kit.std('#3d4446', 0.7, 0.45);
  kit.box(group, body, 0.24, 1, 0.16, 0, 0.5, -0.06);
  const head = new THREE.Group();
  head.position.set(0, 1.3, 0);
  head.rotation.x = -0.25;
  kit.box(head, body, 0.82, 1.05, 0.12);
  group.add(head);

  const label = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const texture = kit.keep(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = kit.material(new THREE.MeshBasicMaterial({ map: texture }));
    const draw = (text: string, color: string, back: string, size: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      ctx.font = `bold ${size}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2);
      texture.needsUpdate = true;
    };
    return { material, draw };
  };
  const screen = label(512, 160);
  const screenMesh = new THREE.Mesh(kit.geometry(new THREE.PlaneGeometry(0.66, 0.21)), screen.material);
  screenMesh.position.set(0, 0.36, 0.063);
  head.add(screenMesh);

  const keyGeo = kit.geometry(new THREE.PlaneGeometry(0.17, 0.14));
  const buttons = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((key, i) => {
    const face = label(96, 80);
    face.draw(key, '#e8fbff', '#1c2a30', 52);
    const mesh = new THREE.Mesh(keyGeo, face.material);
    const slot = key === '0' ? 10 : i;
    mesh.position.set(((slot % 3) - 1) * 0.21, 0.13 - Math.floor(slot / 3) * 0.17, 0.064);
    mesh.userData.key = key;
    head.add(mesh);
    return mesh;
  });

  let shown = '';
  return {
    group,
    buttons,
    show(text: string, state: 'entry' | 'ok' | 'bad'): void {
      const key = text + state;
      if (key === shown) return;
      shown = key;
      if (state === 'ok') screen.draw('CORRECT', '#04210f', '#46ff9a', 82);
      else if (state === 'bad') screen.draw('WRONG', '#2b0503', '#ff5a47', 88);
      else screen.draw(text.padEnd(4, '_').split('').join(' '), '#7dffea', '#07181a', 80);
    },
  };
}

export const PIT = { w: 1.8, d: 1.4, depth: 1.4 };

export function createHatch(kit: Kit) {
  const group = new THREE.Group();
  const wall = kit.std('#1d1a19', 0.5, 0.7);
  const steel = kit.std('#59636a', 0.8, 0.35);
  const hazard = kit.std('#b98a2a', 0.2, 0.6);
  const brass = kit.std('#c69738', 0.85, 0.3);
  const { w, d, depth } = PIT;

  kit.box(group, wall, w, 0.05, d, 0, -depth, 0);
  for (const s of [-1, 1]) {
    kit.box(group, wall, 0.05, depth, d, s * (w / 2 + 0.025), -depth / 2, 0);
    kit.box(group, wall, w, depth, 0.05, 0, -depth / 2, s * (d / 2 + 0.025));
    kit.box(group, hazard, w + 0.3, 0.07, 0.12, 0, 0.035, s * (d / 2 + 0.06));
    kit.box(group, steel, 0.12, 0.08, d, s * (w / 2 + 0.06), 0.04, 0);
  }
  kit.box(group, steel, 0.7, 0.08, 0.3, 0, -1.3, 0);
  for (const s of [-1, 1]) {
    kit.box(group, brass, 0.06, 0.22, 0.14, s * 0.14, -1.08, 0);
    kit.box(group, brass, 0.5, 0.04, 0.06, s * 0.55, -1.1, 0);
    for (const z of [-0.45, 0.45]) kit.box(group, kit.std('#d9d2c3', 0, 0.4), 0.14, 0.2, 0.14, s * 0.62, -1.17, z);
  }
  const strip = kit.flat('#36e6c8');
  kit.box(group, strip, w - 0.3, 0.03, 0.02, 0, -0.35, d / 2 - 0.01);

  const cable = (color: string, pts: [number, number, number][]) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    group.add(new THREE.Mesh(kit.geometry(new THREE.TubeGeometry(curve, 24, 0.028, 6)), kit.std(color, 0.1, 0.7)));
  };
  cable('#8e2f28', [[-0.88, -0.2, -0.4], [-0.6, -0.9, -0.5], [-0.3, -1.15, -0.2], [-0.16, -1.05, 0]]);
  cable('#1f4f6e', [[0.88, -0.3, -0.3], [0.55, -1.0, -0.45], [0.3, -1.15, -0.15], [0.16, -1.05, 0]]);
  cable('#17171a', [[-0.88, -0.5, 0.5], [0, -1.1, 0.55], [0.88, -0.45, 0.4]]);
  const tip = new THREE.Vector3(0.45, -0.8, 0.35);
  cable('#b07a1e', [[0.88, -0.25, 0.55], [0.68, -0.75, 0.5], [tip.x, tip.y, tip.z]]);

  const doors = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * (w / 2), 0.09, 0);
    kit.box(hinge, steel, w / 2 - 0.01, 0.07, d - 0.02, -side * (w / 4), 0, 0);
    for (let i = -2; i <= 2; i++) kit.box(hinge, wall, w / 2 - 0.2, 0.015, 0.07, -side * (w / 4), 0.04, i * 0.24);
    kit.box(hinge, brass, 0.07, 0.05, 0.3, -side * (w / 2 - 0.12), 0.055, 0);
    for (const z of [-0.45, 0.45]) {
      const pin = new THREE.Mesh(kit.geometry(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 10).rotateX(Math.PI / 2)), brass);
      pin.position.z = z;
      hinge.add(pin);
    }
    group.add(hinge);
    return { hinge, side };
  });

  const bolts = [-1, 1].map((s) => ({ mesh: kit.box(group, brass, 0.3, 0.08, 0.14, 0, 0.16, s * 0.5), s }));
  const lamps = [-0.35, 0, 0.35].map((x) => {
    const mat = kit.flat('#ff4a3a');
    kit.box(group, mat, 0.16, 0.05, 0.08, x, 0.09, d / 2 + 0.2);
    return mat;
  });

  const N = 40;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const sparkGeo = kit.geometry(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = kit.material(new THREE.PointsMaterial({
    color: '#ffd27a', size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);

  const glow = new THREE.PointLight('#48d8ff', 0, 4, 2);
  glow.position.set(0, -0.45, 0);
  group.add(glow);

  let t = 0;
  let life = 0;
  let wait = 1;
  return {
    group,
    update(dt: number, found: number, opened: boolean, instant = false): boolean {
      t = instant ? (opened ? 2 : 0) : THREE.MathUtils.clamp(t + (opened ? dt : -dt), 0, 2);
      const pull = step(t, 0, 0.5);
      const swing = step(t, 0.55, 1.7);
      for (const b of bolts) b.mesh.position.z = b.s * (0.5 + pull * 0.32);
      for (const dr of doors) dr.hinge.rotation.z = -dr.side * swing * 1.95;
      lamps.forEach((m, i) => m.color.set(i < found ? '#46ff9a' : '#ff4a3a'));
      glow.intensity = swing * 5;

      let burst = false;
      wait -= dt;
      if (swing > 0.3 && wait <= 0) {
        wait = 0.6 + Math.random() * 2.2;
        life = 0.45;
        burst = true;
        for (let i = 0; i < N; i++) {
          pos.set([tip.x, tip.y, tip.z], i * 3);
          vel.set([(Math.random() - 0.6) * 1.6, Math.random() * 2.2, (Math.random() - 0.6) * 1.6], i * 3);
        }
      }
      life -= dt;
      sparks.visible = life > 0;
      if (sparks.visible) {
        for (let i = 0; i < N; i++) {
          vel[i * 3 + 1] -= 7 * dt;
          for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkMat.opacity = Math.min(1, life * 4);
        glow.intensity += life * 12;
      }
      return burst;
    },
  };
}

const LAYOUT = {
  izler: [
    { tur: 'salter', aci: 60, kayma: -3.5 },
    { tur: 'vana', aci: 240, kayma: 3.5 },
    { tur: 'panel', aci: 160, uzak: 0.45 },
  ],
  kapak: { x: 0, z: -3 },
};

const PANEL_Y = 1.35;
const STAND_OFF = 0.9;
const USE_REACH = 1.5;
const HEAR = 14;
const LOCK_RADIUS = 1.1;
const DWELL = 2;
const STILL_SPEED = 0.4;
const FLEE_TIME = 0.9;
const SHOCK_TIME = 3;
const MOTES = 360;
const CLOUD_RADIUS = 1.5;

function masking(still: boolean, noise: number): number {
  if (still) return 1;
  if (noise <= 1) return 0.45;
  return noise === 2 ? 0.12 : 0.04;
}

function buildRoom05(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-5-frequency';
  group.position.set(room.center.x, 0, room.center.z);

  const kit = createKitTracker();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => (materials.push(m), m);
  const face = (radius * Math.sqrt(3)) / 2 - CONFIG.world.wallThickness / 2;
  const hatchAt = LAYOUT.kapak;
  setZone(ZONE.boiler, room.center.x, room.center.z, (radius * Math.sqrt(3)) / 2, 0.62, '#1b100c', 0.03);

  const hidden = LAYOUT.izler.flatMap((iz) => (iz.kayma === undefined ? [] : [[iz.aci, iz.kayma] as const]));
  const decor = buildDecor(group, room.center.x, room.center.z, face, wallHeight, hidden);
  const obstacles = [...decor.obstacles];

  const hx = room.center.x + hatchAt.x;
  const hz = room.center.z + hatchAt.z;
  const hatch = createHatch(kit);
  hatch.group.position.set(hatchAt.x, 0, hatchAt.z);
  group.add(hatch.group);
  const pitBox = { x: hx, z: hz, w: PIT.w, d: PIT.d, y0: -PIT.depth - 1, y1: -PIT.depth, pit: PIT.depth };
  obstacles.push(pitBox);
  const pitWalls = [
    { x: hx - PIT.w / 2 - 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx + PIT.w / 2 + 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx, z: hz - PIT.d / 2 - 0.3, w: PIT.w, d: 0.6 },
    { x: hx, z: hz + PIT.d / 2 + 0.3, w: PIT.w, d: 0.6 },
  ].map((b) => ({ ...b, y0: -PIT.depth, y1: -0.05 }));
  obstacles.push(...pitWalls);
  const breaker = createBreaker(kit);
  const valve = createValve(kit);
  const panel = createConsole(kit);
  const niches: ReturnType<typeof createNiche>[] = [];
  const post = new THREE.Group();
  const postBox = { x: 0, z: 0, w: 0.8, d: 0.6, y0: 0, y1: 0 };
  const lids: { mesh: THREE.Mesh; s: number }[] = [];

  const sources = LAYOUT.izler.map((iz) => {
    const anchor = new THREE.Object3D();
    if (iz.kayma !== undefined) {
      const wall = onWall(face, iz.aci, iz.kayma);
      const trace = onWall(face, iz.aci, iz.kayma, 0.14);
      const stand = onWall(face, iz.aci, iz.kayma, STAND_OFF);
      anchor.position.set(trace.x, PANEL_Y, trace.z);
      anchor.rotation.y = wall.rot;
      const niche = createNiche(kit, iz.tur === 'salter' ? breaker.group : valve.group);
      niche.group.position.set(wall.x, PANEL_Y, wall.z);
      niche.group.rotation.y = wall.rot;
      group.add(niche.group);
      niches.push(niche);
      return { floor: false, anchor, stand: new THREE.Vector2(stand.x, stand.z), at: new THREE.Vector2(wall.x, wall.z) };
    }
    const a = THREE.MathUtils.degToRad(iz.aci);
    const stand = new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(radius * (iz.uzak ?? 0.5));
    const at = stand.clone().setLength(stand.length() + 1.1);
    anchor.position.set(stand.x, 0.04, stand.y);
    anchor.rotation.x = -Math.PI / 2;
    post.position.set(at.x, -2, at.y);
    post.rotation.y = Math.atan2(stand.x - at.x, stand.y - at.y);
    post.add(panel.group);
    group.add(post);
    const lidMat = kit.std('#2a211e', 0.35, 0.75);
    for (const s of [-1, 1]) {
      const mesh = kit.box(group, lidMat, 0.5, 0.012, 0.6, at.x, 0.007, at.y);
      mesh.rotation.y = post.rotation.y;
      lids.push({ mesh, s });
    }
    postBox.x = room.center.x + at.x;
    postBox.z = room.center.z + at.y;
    obstacles.push(postBox);
    return { floor: true, anchor, stand, at };
  });

  const entry = document.createElement('div');
  entry.className = 'hud-card';
  entry.style.cssText = 'position:absolute;left:50%;top:18%;transform:translateX(-50%);display:none;text-align:center;padding:10px 18px;';
  const title = document.createElement('div');
  title.textContent = 'Güvenlik kodu';
  const field = document.createElement('input');
  field.readOnly = true;
  field.tabIndex = -1;
  field.placeholder = '_ _ _ _';
  field.style.cssText = 'width:220px;padding:2px 0 2px 8px;margin-top:6px;text-align:center;font:bold 26px monospace;letter-spacing:8px;background:#07181a;color:#7dffea;border:2px solid #2c5560;border-radius:6px;';
  entry.append(title, field);
  document.getElementById('app')?.append(entry);

  const dot = document.createElement('canvas');
  dot.width = dot.height = 64;
  const dctx = dot.getContext('2d');
  if (dctx) {
    const grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 64, 64);
  }
  const dotTex = new THREE.CanvasTexture(dot);

  const marker = new THREE.Group();
  group.add(marker);
  const baseX = new Float32Array(MOTES);
  const baseZ = new Float32Array(MOTES);
  const seed = new Float32Array(MOTES);
  const pos = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) {
    const r = CLOUD_RADIUS * Math.pow(Math.random(), 0.8);
    const a = Math.random() * Math.PI * 2;
    baseX[i] = Math.cos(a) * r;
    baseZ[i] = Math.sin(a) * r;
    seed[i] = Math.random();
  }
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometries.push(cloudGeo);
  const cloudMat = track(new THREE.PointsMaterial({
    color: '#9fefff', size: 0.085, map: dotTex, transparent: true, opacity: 0, depthWrite: false,
  }));
  const cloud = new THREE.Points(cloudGeo, cloudMat);
  cloud.frustumCulled = false;
  cloud.visible = false;
  marker.add(cloud);

  const ringGeo = new THREE.RingGeometry(0.62, 0.68, 48);
  const fillGeo = new THREE.CircleGeometry(0.65, 40);
  geometries.push(ringGeo, fillGeo);
  const ringMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const fillMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  ring.position.z = 0.03;
  fill.position.z = 0.025;
  marker.add(ring, fill);

  const COUNT = sources.length;
  let elapsed = 0;
  let located = false;
  let dwell = 0;
  let fleeT = 1;
  let nextPing = 0;
  let fade = 0;
  let instant = true;
  let hasLast = false;
  let inside = false;
  let player: RoomPlayerState | null = null;
  let code = '';
  let verdict: 'entry' | 'ok' | 'bad' = 'entry';
  let wait = 0;
  let opening = -1;
  const last = new THREE.Vector2();
  const here = new THREE.Vector2();

  const done = () => Math.min(COUNT, game.listenSolved ? COUNT : game.listenStep);
  const near = (p: THREE.Vector2, reach: number) => here.distanceTo(p) < reach;
  const typing = () => inside && located && done() === 2 && near(sources[2].stand, USE_REACH);
  const hatchNear = () => inside && !game.hatchOpen && Math.hypot(here.x - hatchAt.x, here.y - hatchAt.z) < 2;

  const finish = () => {
    game.listenStep = done() + 1;
    located = false;
    if (game.listenStep >= COUNT) {
      game.listenSolved = true;
      player?.cue('solve');
    } else {
      fleeT = 0;
      nextPing = 1;
      player?.locate('flee', 0.8, 0);
    }
  };

  const press = (key: string) => {
    if (!player || !typing() || verdict !== 'entry') return;
    player.device('key', 0.8);
    player.act('press');
    if (key === '⌫') code = code.slice(0, -1);
    else if (code.length < 4) code += key;
    if (code.length < 4) return;
    verdict = code === UV_CODE ? 'ok' : 'bad';
    wait = 1.2;
    player.device(verdict === 'ok' ? 'correct' : 'wrong', 0.9);
  };

  let working = -1;
  const use = (i: number) => {
    if (!player) return;
    const src = sources[i];
    const time = i === 0 ? 1 : 2.6;
    player.station(room.center.x + src.stand.x, room.center.z + src.stand.y, room.center.x + src.at.x, room.center.z + src.at.y, time);
    player.act(i === 0 ? 'lever' : 'valve');
    player.device(i === 0 ? 'lever' : 'valve', 0.9);
    working = i;
    wait = time;
  };

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLInputElement).type === 'text' && e.target !== field) return;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    if (typing() && (digit !== undefined || e.code === 'Backspace')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) press(digit ?? '⌫');
      return;
    }
    if (e.code !== 'KeyE' || e.repeat || !player || !inside) return;
    if (located && working < 0 && done() < 2 && near(sources[done()].stand, USE_REACH)) use(done());
    else if (game.listenSolved && hatchNear() && opening < 0) {
      player.station(player.position.x, player.position.z, hx, hz, 1);
      player.act('pull');
      opening = 0.45;
    }
  };
  const caster = new THREE.Raycaster();
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || !document.pointerLockElement || !player || !typing()) return;
    caster.ray.copy(player.aim());
    const hit = caster.intersectObjects(panel.buttons, false)[0];
    if (hit) press(hit.object.userData.key as string);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('mousedown', onClick);

  return {
    group,
    obstacles,
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Kör Frekans',
      focalOffset: [0, 1.4, -3],
      focalYaw: 0,
      interactRadius: 3,
      decisionKey: 'headset_check',
    },
    prompt: () => {
      if (!inside) return null;
      const i = done();
      if (located && working < 0 && i < 2 && near(sources[i].stand, USE_REACH)) {
        const at = sources[i].at;
        return {
          title: i === 0 ? 'Şalteri kaldır' : 'Vanayı çevir',
          at: new THREE.Vector3(room.center.x + at.x, 2.1, room.center.z + at.y),
          ready: true,
        };
      }
      if (!hatchNear() || opening >= 0) return null;
      const open = game.listenSolved;
      return { title: open ? 'Aç' : 'Kilitli', at: new THREE.Vector3(hx, 0.7, hz), ready: open, go: open };
    },
    update: (dt, _uv, state) => {
      player = state;
      elapsed += dt;
      inside = state.roomId === room.id;
      const px = state.position.x - room.center.x;
      const pz = state.position.z - room.center.z;
      here.set(px, pz);
      let speed = hasLast ? Math.hypot(px - last.x, pz - last.y) / Math.max(dt, 0.001) : 0;
      if (speed > 20) speed = 0;
      last.set(px, pz);
      hasLast = true;

      if (wait > 0) {
        wait -= dt;
        if (wait <= 0) {
          if (working >= 0) {
            working = -1;
            finish();
          } else {
            if (verdict === 'ok') finish();
            code = '';
            verdict = 'entry';
          }
        }
      }
      if (opening >= 0 && !game.hatchOpen) {
        opening -= dt;
        if (opening <= 0) {
          game.hatchOpen = true;
          state.device('hatch', 1);
        }
      }

      const step = done();
      const worn = game.headsetOn && step < COUNT;
      const still = speed < STILL_SPEED && state.noise <= 1 && !state.impact;
      if (!inside) {
        dwell = 0;
        code = '';
      }

      if (fleeT < 1) fleeT = Math.min(1, fleeT + dt / FLEE_TIME);
      const target = sources[Math.min(step, COUNT - 1)];
      const dx = target.stand.x - px;
      const dz = target.stand.y - pz;
      const dist = Math.hypot(dx, dz);
      const live = inside && worn && !located && fleeT >= 1;

      if (live && dist < LOCK_RADIUS && still) dwell = Math.min(DWELL, dwell + dt);
      else dwell = Math.max(0, dwell - dt * 2);
      const dwellK = dwell / DWELL;

      const side = dist > 0.001 ? (-Math.cos(state.yaw) * dx + Math.sin(state.yaw) * dz) / dist : 0;
      const pan = side * THREE.MathUtils.smoothstep(dist, 0.3, 2);

      if (live && dwell >= DWELL) {
        located = true;
        dwell = 0;
        state.cue('step', 1 + step * 0.25);
        state.device('reveal', 0.9, pan);
      }

      const close = THREE.MathUtils.clamp(1 - dist / HEAR, 0, 1);
      if (live) {
        nextPing -= dt;
        if (nextPing <= 0) {
          const drive = Math.max(close, dwellK);
          nextPing = THREE.MathUtils.lerp(1.8, 0.3, Math.pow(drive, 0.8));
          const gain = (0.1 + 0.9 * close * close) * masking(still, state.noise);
          if (gain > 0.02) state.locate('pulse', Math.min(1, gain), pan, 0.9 + 0.35 * close + 0.45 * dwellK);
        }
      }
      const k = THREE.MathUtils.smootherstep(fleeT, 0, 1);
      const arc = Math.sin(Math.PI * fleeT);
      const from = sources[Math.max(0, Math.min(step, COUNT - 1) - 1)].anchor;
      const to = target.anchor;
      marker.position.lerpVectors(from.position, to.position, k);
      marker.position.y += arc * 1.6;
      marker.quaternion.slerpQuaternions(from.quaternion, to.quaternion, k);

      fade = THREE.MathUtils.damp(fade, worn && !located ? 1 : 0, 4, dt);
      const shimmer = THREE.MathUtils.smoothstep(7 - dist, 0, 5.8);
      marker.visible = fade > 0.01;
      if (marker.visible) {
        cloudMat.opacity = fade * (0.12 + 0.7 * shimmer);
        const spread = (target.floor ? 1 : 0.7) * (1 + arc);
        const jitter = 0.015 + 0.07 * shimmer;
        const bounce = 0.03 + 0.14 * shimmer;
        for (let i = 0; i < MOTES; i++) {
          const s = seed[i];
          const n = i * 3;
          pos[n] = baseX[i] * spread + Math.sin(elapsed * 37 + s * 61) * jitter;
          pos[n + 1] = baseZ[i] * spread + Math.cos(elapsed * 41 + s * 53) * jitter;
          pos[n + 2] = 0.05 + Math.abs(Math.sin(elapsed * 29 + s * 23)) * bounce + dwellK * s * (target.floor ? 1.6 : 0.5);
        }
        cloudGeo.attributes.position.needsUpdate = true;
        const ringShown = fade * THREE.MathUtils.smoothstep(4 - dist, 0, 2) * (fleeT >= 1 ? 1 : 0);
        ringMat.opacity = ringShown * 0.55;
        fill.scale.setScalar(Math.max(0.001, dwellK));
        fillMat.opacity = ringShown * 0.4;
      }

      niches.forEach((niche, i) => niche.update(dt, i < step || (located && i === step), instant));
      breaker.update(dt, step > 0 || working === 0, instant);
      valve.update(dt, step > 1 || working === 1, instant);

      const up = step > 2 || (located && step === 2);
      post.position.y = instant ? (up ? 0 : -2) : THREE.MathUtils.damp(post.position.y, up ? 0 : -2, 3, dt);
      post.visible = post.position.y > -1.9;
      postBox.y1 = post.visible ? 1.8 : 0;
      const gap = THREE.MathUtils.clamp((post.position.y + 2) * 2, 0, 1);
      for (const lid of lids) {
        const shift = lid.s * (0.25 + gap * 0.5);
        lid.mesh.visible = post.visible;
        lid.mesh.position.x = sources[2].at.x + Math.cos(post.rotation.y) * shift;
        lid.mesh.position.z = sources[2].at.y - Math.sin(post.rotation.y) * shift;
      }
      panel.show(step > 2 ? UV_CODE : code, step > 2 ? 'ok' : verdict);
      entry.style.display = typing() ? 'block' : 'none';
      field.value = verdict === 'ok' ? 'CORRECT' : verdict === 'bad' ? 'WRONG' : code;
      field.style.color = verdict === 'ok' ? '#46ff9a' : verdict === 'bad' ? '#ff5a47' : '#7dffea';

      if (hatch.update(dt, step, game.hatchOpen, instant) && inside) {
        state.device('spark', Math.max(0, 0.8 - Math.hypot(px - hatchAt.x, pz - hatchAt.z) * 0.08));
      }
      pitBox.pit = game.hatchOpen ? PIT.depth : 0;

      if (inside && game.hatchOpen && state.position.y < 0.2 - PIT.depth) state.electrocute(SHOCK_TIME);
      const boiler = decor.obstacles[0];
      const far = Math.hypot(state.position.x - boiler.x, state.position.z - boiler.z);
      state.fire(inside ? THREE.MathUtils.clamp(1 - far / (radius * 1.8), 0.15, 1) : 0);
      decor.update(elapsed, dt);
      instant = false;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onClick);
      entry.remove();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      dotTex.dispose();
      kit.dispose();
      decor.dispose();
    },
  };
}

export const room05: RoomModule = {
  id: 5,
  build: buildRoom05,
  floor: { color: '#2a211e', hole: { ...LAYOUT.kapak, w: PIT.w, d: PIT.d } },
};
