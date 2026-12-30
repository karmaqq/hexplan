import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexCollider, type Parts } from './RoomGeometry';
import type { Box } from './RoomCore';

export const quarterTurn = Math.PI / 2;
type Point = [number, number, number];
function outline(w: number, h: number, cut: number) {
  const x = w / 2;
  const y = h / 2;
  return new THREE.Shape([
    new THREE.Vector2(-x + cut, -y), new THREE.Vector2(x - cut, -y),
    new THREE.Vector2(x, -y + cut), new THREE.Vector2(x, y - cut),
    new THREE.Vector2(x - cut, y), new THREE.Vector2(-x + cut, y),
    new THREE.Vector2(-x, y - cut), new THREE.Vector2(-x, -y + cut),
  ]);
}

export function shell(w: number, h: number, d: number, cut: number) {
  const bevel = Math.min(0.012, cut * 0.32, d * 0.24);
  const raw = new THREE.ExtrudeGeometry(outline(w - 2 * bevel, h - 2 * bevel, cut), {
    depth: d - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1,
  }).translate(0, 0, -d / 2 + bevel);
  const geometry = mergeVertices(raw);
  raw.dispose();
  return geometry;
}

export function frame(w: number, h: number, cut: number, border: number, depth: number) {
  const profile = outline(w, h, cut);
  const hole = outline(w - 2 * border, h - 2 * border, cut * 0.7);
  profile.holes.push(new THREE.Path(hole.getPoints().reverse()));
  const raw = new THREE.ExtrudeGeometry(profile, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  const geometry = mergeVertices(raw);
  raw.dispose();
  return geometry;
}

export const cylinder = (r: number, length: number, sides = 16) => new THREE.CylinderGeometry(r, r, length, sides);
export const socket = (r: number, depth: number, sides = 16) => cylinder(r, depth, sides).rotateX(quarterTurn);
export const ring = (r: number, tube: number, sides = 28) => new THREE.TorusGeometry(r, tube, 8, sides);
export const hose = (pts: Point[], radius: number, segments = 24) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), segments, radius, 8);

export function createKitTracker() {
  const resources: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(resource: T): T => {
    resources.push(resource);
    return resource;
  };
  const std = (color: string, metalness: number, roughness: number) =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const flat = (color: string) => keep(new THREE.MeshBasicMaterial({ color }));
  const mats = {
    enamel: std('#263840', 0.42, 0.48),
    iron: std('#4f6269', 0.62, 0.39),
    edge: std('#8b9fa0', 0.56, 0.32),
    rubber: std('#151e22', 0.07, 0.83),
    copper: std('#a65e37', 0.67, 0.38),
    brass: std('#b78448', 0.65, 0.4),
    amber: std('#d2a049', 0.33, 0.51),
    red: std('#a93429', 0.35, 0.42),
    ceramic: std('#b9aa90', 0.19, 0.52),
    hot: flat('#ff994e'),
    cold: flat('#67d9db'),
  };
  const mesh = <M extends THREE.Material>(parent: THREE.Object3D, mat: M, geo: THREE.BufferGeometry,
    x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(keep(geo), mat);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };
  const batch = (parent: THREE.Object3D) => {
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const transform = new THREE.Object3D();
    const add = (mat: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, yaw = 0) => {
      if (!geo.index) geo.setIndex(Array.from({ length: geo.getAttribute('position').count }, (_, i) => i));
      transform.position.set(x, y, z);
      transform.rotation.y = yaw;
      transform.updateMatrix();
      geo.applyMatrix4(transform.matrix);
      const bucket = buckets.get(mat);
      if (bucket) bucket.push(geo);
      else buckets.set(mat, [geo]);
    };
    const finish = () => {
      for (const [mat, list] of buckets) {
        const geometry = list.length === 1 ? list[0] : mergeGeometries(list);
        if (list.length > 1) list.forEach(part => part.dispose());
        if (!geometry) throw new Error('Model geometrileri birleştirilemedi');
        const part = new THREE.Mesh(keep(geometry), mat);
        part.receiveShadow = mat instanceof THREE.MeshStandardMaterial;
        parent.add(part);
      }
      buckets.clear();
    };
    return { add, finish };
  };
  return { keep, std, flat, mats, mesh, batch, dispose: () => resources.forEach(resource => resource.dispose()) };
}

export type Kit = ReturnType<typeof createKitTracker>;

const step = THREE.MathUtils.smoothstep;
const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

export function onWall(face: number, deg: number, u: number, inset = 0) {
  const a = THREE.MathUtils.degToRad(deg);
  const d = face - inset;
  return { x: Math.cos(a) * d - Math.sin(a) * u, z: Math.sin(a) * d + Math.cos(a) * u, rot: -a - quarterTurn };
}

export function buildDecor(group: THREE.Group, kit: Kit, cx: number, cz: number, face: number, height: number,
  hidden: ReadonlyArray<readonly [number, number]>, showCeiling: boolean) {
  const { mats } = kit;
  const wall = new THREE.Group();
  wall.name = 'frequency-wall-cladding';
  group.add(wall);
  const parts = kit.batch(wall);
  const ledSpots: THREE.Vector3[] = [];
  const cladding = (deg: number, u: number) => {
    const put = (mat: THREE.Material, geo: THREE.BufferGeometry, y: number, inset: number, offset = 0) => {
      const p = onWall(face, deg, u + offset, inset);
      parts.add(mat, geo, p.x, y, p.z, p.rot);
    };
    put(mats.enamel, shell(1.26, 2.8, 0.13, 0.16), 1.54, 0.01);
    put(mats.iron, frame(1.12, 2.43, 0.11, 0.044, 0.045), 1.59, 0.079);
    put(mats.rubber, shell(0.96, 1.58, 0.04, 0.12), 1.43, 0.072);
    put(mats.enamel, shell(0.82, 1.35, 0.07, 0.13), 1.43, 0.104);
    for (const y of [0.96, 1.12, 1.28]) {
      put(mats.rubber, shell(0.61, 0.065, 0.026, 0.023), y, 0.143);
      put(mats.iron, shell(0.59, 0.028, 0.024, 0.009), y + 0.028, 0.158);
    }
    put(mats.amber, shell(0.91, 0.13, 0.065, 0.04), 0.39, 0.101);
    for (const x of [-0.46, 0.46]) {
      for (const y of [0.53, 2.64]) put(mats.edge, socket(0.043, 0.036, 6), y, 0.102, x);
    }
  };
  for (let deg = 0; deg < 360; deg += 60) {
    for (const [y, r, mat] of [[3.3, 0.16, mats.copper], [3.85, 0.1, mats.iron]] as const) {
      const inset = r + 0.08;
      const p = onWall(face, deg, 0, inset);
      const run = (2 * (face - inset)) / Math.sqrt(3);
      parts.add(mat, cylinder(r, run - r * 0.8).rotateZ(quarterTurn), p.x, y, p.z, p.rot);
      const corner = THREE.MathUtils.degToRad(deg + 30);
      const reach = (face - inset) / Math.cos(Math.PI / 6);
      parts.add(mat, new THREE.SphereGeometry(r * 1.18, 16, 10), Math.cos(corner) * reach, y, Math.sin(corner) * reach);
      for (const u of [-3.8, -1.3, 1.3, 3.8]) {
        const f = onWall(face, deg, u, inset);
        parts.add(mats.iron, cylinder(r * 1.35, 0.15).rotateZ(quarterTurn), f.x, y, f.z, f.rot);
        parts.add(mats.edge, ring(r * 1.28, 0.022).rotateY(quarterTurn),
          f.x + Math.sin(THREE.MathUtils.degToRad(deg)) * 0.065, y,
          f.z - Math.cos(THREE.MathUtils.degToRad(deg)) * 0.065, f.rot);
      }
    }
    for (const side of [-1, 1]) {
      for (const u of [2.1, 3.5, 4.9]) {
        if (!hidden.some(([a, at]) => a === deg && at === side * u)) cladding(deg, side * u);
      }
      const c = onWall(face, deg, side * 1.35, 0.12);
      parts.add(mats.rubber, cylinder(0.044, height - 1.2, 10), c.x, (height - 1.2) / 2, c.z);
      for (const y of [0.45, 1.4, 2.35, 3.2]) parts.add(mats.iron, cylinder(0.066, 0.075, 10), c.x, y, c.z);
      for (let i = 0; i < 4; i++) {
        const l = onWall(face, deg, side * (2.4 + i * 0.55), 0.095);
        parts.add(mats.rubber, socket(0.067, 0.05, 10), l.x, 2.98, l.z, l.rot);
        const tip = onWall(face, deg, side * (2.4 + i * 0.55), 0.132);
        ledSpots.push(new THREE.Vector3(tip.x, 2.98, tip.z));
      }
    }
  }
  for (const [deg, u] of [[0, -3.5], [180, 3.5], [300, -3.6], [120, 3.6]]) {
    const p = onWall(face, deg, u, 0.22);
    const tip = onWall(face, deg, u, 0.31);
    const needle = onWall(face, deg, u, 0.338);
    parts.add(mats.iron, socket(0.21, 0.17, 24), p.x, 2.3, p.z, p.rot);
    parts.add(mats.brass, ring(0.16, 0.024), tip.x, 2.3, tip.z, tip.rot);
    parts.add(mats.rubber, socket(0.144, 0.024), tip.x, 2.3, tip.z, tip.rot);
    parts.add(mats.hot, shell(0.027, 0.22, 0.014, 0.008).rotateZ(-0.65), needle.x, 2.3, needle.z, needle.rot);
  }
  for (const [deg, u] of [[180, -3.5], [300, 3.6]]) {
    const p = onWall(face, deg, u, 0.2);
    parts.add(mats.iron, shell(1.48, 1.86, 0.34, 0.17), p.x, 1.35, p.z, p.rot);
    const cover = onWall(face, deg, u, 0.384);
    parts.add(mats.enamel, shell(1.22, 1.58, 0.09, 0.14), cover.x, 1.35, cover.z, cover.rot);
    for (const x of [-0.39, 0, 0.39]) {
      const vent = onWall(face, deg, u + x, 0.438);
      for (let i = 0; i < 7; i++) {
        parts.add(mats.rubber, shell(0.24, 0.07, 0.035, 0.025).rotateX(-0.27),
          vent.x, 0.82 + i * 0.16, vent.z, vent.rot);
      }
      const led = onWall(face, deg, u + x, 0.448);
      parts.add(mats.brass, socket(0.067, 0.031, 12), led.x, 2.04, led.z, led.rot);
      const tip = onWall(face, deg, u + x, 0.475);
      ledSpots.push(new THREE.Vector3(tip.x, 2.04, tip.z));
    }
  }
  parts.finish();

  const bz = face - 1.25;
  buildBoiler(group, kit, bz, height);
  const lampY = height - 1.3;
  buildCeilingLamp(group, kit, lampY, height);
  if (showCeiling) buildCanopy(group, kit, face, height);
  const lamp = new THREE.PointLight('#ffc23d', 40, face + 1.5, 1.6);
  lamp.position.set(0, lampY - 0.45, 0);
  group.add(lamp);
  const fire = new THREE.PointLight('#ff6a22', 10, 6, 1.8);
  fire.position.set(0, 0.9, bz - 1.6);
  group.add(fire);

  const leds = kit.keep(new THREE.InstancedMesh(kit.keep(new THREE.SphereGeometry(0.035, 10, 8)),
    kit.flat('#ffffff'), ledSpots.length));
  const transform = new THREE.Matrix4();
  ledSpots.forEach((v, i) => leds.setMatrixAt(i, transform.makeTranslation(v.x, v.y, v.z)));
  group.add(leds);
  const colors = ['#36e6c8', '#ffb347', '#ff5a47'].map(c => new THREE.Color(c));
  const tmp = new THREE.Color();
  const obstacles: Box[] = [{ x: cx, z: cz + bz, w: 2.5, d: 2.5, y0: 0, y1: 3 }];
  let tick = 0;
  return {
    obstacles,
    update(time: number, dt: number): void {
      const glitch = Math.sin(time * 0.9) * Math.sin(time * 2.3) > 0.7 ? (Math.sin(time * 47) > 0 ? 0.25 : 0.8) : 1;
      const k = glitch * (0.9 + Math.sin(time * 13) * 0.06 + Math.sin(time * 31) * 0.04);
      lamp.intensity = 40 * k;
      fire.intensity = 9 + Math.sin(time * 7) * 1.5 + Math.sin(time * 17);
      tick -= dt;
      if (tick > 0) return;
      tick = 0.1;
      ledSpots.forEach((_, i) => {
        const on = Math.sin(time * (1.3 + (i % 5) * 0.55) + i * 1.7) > -0.3;
        leds.setColorAt(i, tmp.copy(colors[i % 7 === 0 ? 2 : i % 2]).multiplyScalar(on ? 1 : 0.12));
      });
      if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
    },
  };
}

function buildBoiler(parent: THREE.Group, kit: Kit, z: number, height: number) {
  const group = new THREE.Group();
  group.name = 'frequency-pressure-tank';
  group.position.z = z;
  parent.add(group);
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  const profile = [[0, 0.12], [0.96, 0.12], [1.11, 0.28], [1.15, 0.45], [1.15, 2.7],
    [1.1, 2.93], [0.98, 3.17], [0.76, 3.38], [0.48, 3.51], [0.27, 3.55], [0, 3.55]];
  add(mats.copper, new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 48));
  add(mats.iron, new THREE.CylinderGeometry(1.14, 1.23, 0.19, 32), 0, 0.105);
  add(mats.iron, cylinder(0.23, height - 3.54, 24), 0, (height + 3.48) / 2);
  for (const y of [0.43, 1.5, 2.57]) {
    add(mats.iron, cylinder(1.19, 0.14, 48), 0, y);
    for (const offset of [-0.07, 0.07]) add(mats.edge, ring(1.173, 0.027, 48).rotateX(quarterTurn), 0, y + offset);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      add(mats.brass, socket(0.046, 0.035, 6), Math.sin(a) * 1.19, y, Math.cos(a) * 1.19, a);
    }
  }
  add(mats.iron, shell(0.96, 0.72, 0.2, 0.13), 0, 0.85, -1.108, Math.PI);
  add(mats.rubber, frame(0.82, 0.55, 0.09, 0.078, 0.05), 0, 0.85, -1.228, Math.PI);
  add(mats.hot, shell(0.69, 0.4, 0.023, 0.05), 0, 0.85, -1.216, Math.PI);
  for (const x of [-0.25, -0.125, 0, 0.125, 0.25]) {
    add(mats.iron, shell(0.056, 0.455, 0.049, 0.016), x, 0.85, -1.248, Math.PI);
  }
  for (const x of [-0.36, 0.36]) {
    add(mats.brass, socket(0.1, 0.09, 12), x, 1.97, -1.11);
    add(mats.rubber, hose([[x, 1.97, -1.14], [x * 1.8, 1.91, -1.17], [x * 2.38, 1.72, -0.87],
      [x * 2.68, 1.26, -0.62], [x * 2.9, 0.49, -0.42]], 0.055));
  }
  for (const y of [3.6, height - 0.15]) {
    add(mats.iron, cylinder(0.33, 0.12), 0, y);
    add(mats.brass, ring(0.31, 0.026).rotateX(quarterTurn), 0, y + 0.056);
  }
  parts.finish();
}

function buildCeilingLamp(parent: THREE.Group, kit: Kit, y: number, height: number) {
  const { mats } = kit;
  const parts = kit.batch(parent);
  const { add } = parts;
  add(mats.iron, cylinder(0.095, height - y - 0.06, 12), 0, (height + y - 0.06) / 2);
  add(mats.enamel, new THREE.CylinderGeometry(0.27, 0.56, 0.24, 12), 0, y);
  add(mats.edge, ring(0.535, 0.031).rotateX(quarterTurn), 0, y - 0.12);
  add(mats.hot, new THREE.SphereGeometry(0.45, 24, 10, 0, Math.PI * 2, quarterTurn, quarterTurn)
    .scale(1, 0.22, 1), 0, y - 0.115);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    add(mats.iron, hose([[0, -0.25, 0], [0.25, -0.243, 0], [0.42, -0.211, 0], [0.53, -0.123, 0]], 0.023, 10),
      0, y, 0, a);
  }
  parts.finish();
}

function buildCanopy(parent: THREE.Group, kit: Kit, face: number, height: number) {
  const canopy = new THREE.Group();
  canopy.name = 'frequency-ceiling-conduits';
  parent.add(canopy);
  const { mats } = kit;
  const parts = kit.batch(canopy);
  const y = height - 0.16;
  const arc = Math.PI / 3 - 0.09;
  for (const [ratio, tube, mat] of [[0.28, 0.068, mats.iron], [0.47, 0.088, mats.copper],
    [0.65, 0.064, mats.iron], [0.81, 0.088, mats.copper]] as const) {
    const r = face * ratio;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3 + 0.045;
      parts.add(mat, new THREE.TorusGeometry(r, tube, 8, 18, arc).rotateZ(a).rotateX(quarterTurn), 0, y);
      for (const angle of [a, a + arc]) {
        const x = r * Math.cos(angle);
        const z = r * Math.sin(angle);
        parts.add(mats.iron, socket(tube + 0.039, 0.19, 12), x, y, z, -angle);
        parts.add(mats.brass, cylinder(tube + 0.027, 0.13, 10), x, y + 0.083, z);
      }
    }
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const r = face * 0.55;
    parts.add(mats.enamel, shell(face * 0.57, 0.22, 0.13, 0.09).rotateX(-quarterTurn),
      r * Math.cos(a), height - 0.075, r * Math.sin(a), -a);
  }
  parts.finish();
}

export function createFrequencyDoor(w: number, h: number, depth: number) {
  const group = new THREE.Group();
  group.name = 'frequency-sliding-door';
  const kit = createKitTracker();
  const { mats } = kit;
  const parts = kit.batch(group);
  parts.add(mats.iron, shell(w, h, depth * 0.62, 0.105));
  for (const side of [-1, 1]) {
    const z = side * depth * 0.32;
    parts.add(mats.enamel, shell(w - 0.20, h - 0.24, depth * 0.2, 0.13), 0, 0, z);
    parts.add(mats.edge, frame(w - 0.31, h - 0.36, 0.11, 0.054, depth * 0.15), 0, 0, side * depth * 0.41);
    parts.add(mats.rubber, shell(w * 0.64, 0.78, depth * 0.13, 0.13), 0, -0.34, side * depth * 0.41);
    for (const y of [-0.6, -0.45, -0.3, -0.15]) {
      parts.add(mats.iron, shell(w * 0.54, 0.05, depth * 0.13, 0.019), 0, y, side * depth * 0.435);
    }
    for (const x of [-1, 1]) {
      parts.add(mats.brass, shell(0.1, 0.48, depth * 0.15, 0.035).rotateZ(-x * 0.25),
        x * w * 0.23, 0.44, side * depth * 0.402);
      parts.add(mats.amber, shell(0.043, 0.32, depth * 0.08, 0.012).rotateZ(-x * 0.25),
        x * w * 0.23, 0.44, side * depth * 0.46);
    }
  }
  parts.finish();
  group.traverse(node => {
    if (node instanceof THREE.Mesh) node.castShadow = true;
  });
  return { group, dispose: kit.dispose };
}

export function createNiche(kit: Kit, device: THREE.Group, valve: boolean) {
  const group = new THREE.Group();
  group.name = valve ? 'frequency-valve-niche' : 'frequency-breaker-niche';
  const { mats } = kit;
  const frameParts = kit.batch(group);
  frameParts.add(mats.iron, frame(1.36, 1.8, 0.14, 0.078, 0.074), 0, 0, 0.049);
  for (const y of [-0.86, 0.86]) {
    frameParts.add(mats.rubber, shell(1.27, 0.052, 0.041, 0.015), 0, y, 0.088);
    for (const x of [-0.52, 0.52]) frameParts.add(mats.edge, socket(0.032, 0.024, 6), x, y, 0.112);
  }
  frameParts.finish();
  const hole = kit.mesh(group, mats.rubber, shell(1.2, 1.68, 0.024, 0.08), 0, 0, 0.018);
  const edges = [-1, 1].map(s =>
    kit.mesh(group, mats.cold, shell(1.08, 0.024, 0.019, 0.008), 0, s * 0.811, 0.088));
  const halves = [-1, 1].map(s => {
    const half = new THREE.Group();
    half.name = s < 0 ? 'left-shutter' : 'right-shutter';
    const parts = kit.batch(half);
    parts.add(mats.enamel, shell(0.632, 2.82, 0.075, 0.085), 0, 0.2, 0.091);
    parts.add(mats.iron, shell(0.53, 1.85, 0.048, 0.1), 0, 0.13, 0.139);
    parts.add(mats.rubber, frame(0.443, 1.54, 0.07, 0.033, 0.027), 0, 0.13, 0.167);
    parts.add(mats.amber, shell(0.46, 0.13, 0.05, 0.045), 0, -0.98, 0.137);
    parts.add(mats.brass, shell(0.081, 0.39, 0.041, 0.025), -s * 0.19, 0, 0.184);
    for (const y of [-0.67, 0.91, 1.32]) {
      parts.add(mats.edge, socket(0.036, 0.034, 6), s * 0.19, y, y > 1 ? 0.142 : 0.184);
    }
    for (let i = 0; i < 5; i++) {
      parts.add(mats.enamel, shell(0.24, 0.045, 0.035, 0.02).rotateZ(s * 0.38),
        s * 0.027, 0.29 + i * 0.09, 0.169);
    }
    parts.finish();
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
  group.name = 'frequency-breaker';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, shell(0.8, 1.15, 0.103, 0.13), 0, 0, 0.07);
  add(mats.enamel, shell(0.688, 0.98, 0.069, 0.1), 0, 0, 0.133);
  add(mats.rubber, frame(0.61, 0.75, 0.07, 0.033, 0.024), 0, 0.015, 0.177);
  for (const x of [-0.2, 0.2]) {
    add(mats.ceramic, shell(0.13, 0.28, 0.087, 0.047), x, 0.265, 0.19);
    for (const y of [0.2, 0.27, 0.34]) add(mats.brass, shell(0.116, 0.029, 0.033, 0.009), x, y, 0.236);
    add(mats.rubber, hose([[x, 0.37, 0.22], [x, 0.46, 0.22], [x * 1.4, 0.52, 0.16]], 0.023, 12));
    add(mats.edge, socket(0.034, 0.026, 6), x * 1.47, -0.413, 0.163);
  }
  add(mats.iron, cylinder(0.078, 0.53, 14).rotateZ(quarterTurn), 0, -0.12, 0.16);
  for (const x of [-0.283, 0.283]) {
    add(mats.brass, cylinder(0.098, 0.047, 12).rotateZ(quarterTurn), x, -0.12, 0.16);
  }
  add(mats.rubber, shell(0.21, 0.087, 0.047, 0.029), 0, 0.439, 0.168);
  parts.finish();
  const lamp = kit.flat('#ff4a3a');
  kit.mesh(group, lamp, shell(0.146, 0.038, 0.023, 0.015), 0, 0.439, 0.197);
  const pivot = new THREE.Group();
  pivot.name = 'breaker-pivot';
  pivot.position.set(0, -0.12, 0.16);
  group.add(pivot);
  const lever = kit.batch(pivot);
  for (const x of [-0.2, 0.2]) {
    lever.add(mats.iron, new THREE.CylinderGeometry(0.044, 0.058, 0.44, 12), x, 0.226);
    lever.add(mats.brass, cylinder(0.065, 0.067, 12), x, 0.38);
  }
  lever.add(mats.red, new THREE.CapsuleGeometry(0.06, 0.455, 5, 12).rotateZ(quarterTurn), 0, 0.45);
  for (const x of [-0.17, -0.085, 0, 0.085, 0.17]) {
    lever.add(mats.rubber, ring(0.061, 0.01, 16).rotateY(quarterTurn), x, 0.45);
  }
  lever.finish();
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
  group.name = 'frequency-valve';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, shell(0.8, 0.95, 0.103, 0.12), 0, 0, 0.073);
  add(mats.enamel, frame(0.7, 0.83, 0.1, 0.051, 0.036), 0, 0, 0.132);
  add(mats.copper, cylinder(0.093, 1.2, 20), 0, -0.102, 0.152);
  for (const y of [-0.55, -0.34, 0.31]) {
    add(mats.brass, cylinder(0.121, 0.096, 8), 0, y, 0.15);
    add(mats.edge, ring(0.121, 0.013).rotateX(quarterTurn), 0, y + 0.035, 0.15);
  }
  add(mats.iron, socket(0.168, 0.14, 20), 0, 0, 0.211);
  add(mats.brass, socket(0.093, 0.16, 10), 0, 0, 0.261);
  for (const x of [-0.275, 0.275]) {
    for (const y of [-0.35, 0.35]) add(mats.edge, socket(0.038, 0.034, 6), x, y, 0.151);
  }
  add(mats.rubber, shell(0.19, 0.066, 0.039, 0.022), 0, 0.409, 0.161);
  parts.finish();
  const lamp = kit.flat('#ff4a3a');
  kit.mesh(group, lamp, shell(0.129, 0.032, 0.022, 0.012), 0, 0.409, 0.187);

  const wheel = new THREE.Group();
  wheel.name = 'valve-handwheel';
  wheel.position.set(0, 0, 0.3);
  group.add(wheel);
  const wheelParts = kit.batch(wheel);
  wheelParts.add(mats.red, ring(0.34, 0.046, 48));
  wheelParts.add(mats.iron, ring(0.327, 0.022, 48), 0, 0, -0.038);
  wheelParts.add(mats.iron, socket(0.123, 0.104, 12));
  wheelParts.add(mats.brass, socket(0.072, 0.074, 6), 0, 0, 0.052);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    wheelParts.add(mats.red, shell(0.066, 0.28, 0.059, 0.023).translate(0, 0.205, 0).rotateZ(a));
    wheelParts.add(mats.rubber, ring(0.044, 0.014, 16).rotateY(quarterTurn).translate(0, 0.344, 0).rotateZ(a));
  }
  wheelParts.finish();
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

function label(kit: Kit, w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const material = kit.keep(new THREE.MeshBasicMaterial({ map }));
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
    map.needsUpdate = true;
  };
  return { material, draw };
}

export function createConsole(kit: Kit) {
  const group = new THREE.Group();
  group.name = 'frequency-console';
  const { mats } = kit;
  const pedestal = kit.batch(group);
  pedestal.add(mats.iron, shell(0.72, 0.51, 0.073, 0.11).rotateX(-quarterTurn), 0, 0.042, -0.06);
  pedestal.add(mats.enamel, shell(0.42, 0.36, 0.12, 0.08).rotateX(-quarterTurn), 0, 0.096, -0.06);
  pedestal.add(mats.enamel, shell(0.25, 0.99, 0.22, 0.049), 0, 0.54, -0.064);
  pedestal.add(mats.brass, shell(0.37, 0.13, 0.31, 0.054), 0, 0.944, -0.061);
  for (const x of [-0.116, 0.116]) {
    pedestal.add(mats.iron, hose([[x * 1.95, 0.084, -0.16], [x * 1.32, 0.25, -0.154], [x, 0.44, -0.14],
      [x, 0.89, -0.14], [x * 1.57, 1.04, -0.09]], 0.027, 24));
    pedestal.add(mats.edge, cylinder(0.037, 0.026, 6), x * 2.35, 0.084, 0.073);
  }
  pedestal.finish();
  const head = new THREE.Group();
  head.position.set(0, 1.3, 0);
  head.rotation.x = -0.25;
  group.add(head);
  const panel = kit.batch(head);
  panel.add(mats.iron, shell(0.82, 1.05, 0.158, 0.12), 0, 0, -0.017);
  panel.add(mats.enamel, shell(0.746, 0.967, 0.058, 0.1), 0, 0, 0.067);
  panel.add(mats.rubber, frame(0.697, 0.25, 0.065, 0.024, 0.05), 0, 0.346, 0.115);
  panel.add(mats.rubber, shell(0.659, 0.655, 0.032, 0.087), 0, -0.101, 0.101);
  for (const x of [-0.319, 0.319]) {
    for (const y of [-0.399, 0.245]) panel.add(mats.edge, socket(0.023, 0.024, 6), x, y, 0.112);
  }
  const screen = label(kit, 512, 160);
  kit.mesh(head, screen.material, new THREE.PlaneGeometry(0.631, 0.166), 0, 0.346, 0.123);
  const tape = label(kit, 320, 96);
  tape.draw('no:1', '#fff8db', '#080808', 65);
  const tag = kit.mesh(head, tape.material, new THREE.PlaneGeometry(0.18, 0.052), 0.21, 0.483, 0.139);
  tag.rotation.z = -0.16;
  panel.add(mats.brass, shell(0.198, 0.069, 0.022, 0.019).rotateZ(-0.16), 0.21, 0.483, 0.123);

  const labelGeo = kit.keep(new THREE.PlaneGeometry(0.123, 0.094));
  const keyGeo = kit.keep(new THREE.PlaneGeometry(0.17, 0.14));
  const rayMaterial = kit.keep(new THREE.MeshBasicMaterial({ visible: false }));
  const buttons = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((key, i) => {
    const x = ((i % 3) - 1) * 0.21;
    const y = 0.13 - Math.floor(i / 3) * 0.17;
    panel.add(key === '⌫' ? mats.brass : mats.iron, shell(0.176, 0.142, 0.062, 0.024), x, y, 0.135);
    const face = label(kit, 96, 80);
    face.draw(key, '#e8fbff', key === '⌫' ? '#5c4031' : '#1c2a30', 61);
    const legend = new THREE.Mesh(labelGeo, face.material);
    legend.position.set(x, y, 0.17);
    const hit = new THREE.Mesh(keyGeo, rayMaterial);
    hit.position.copy(legend.position);
    hit.userData.key = key;
    head.add(legend, hit);
    return hit;
  });
  for (const [i, mat] of [mats.cold, mats.hot, mats.iron].entries()) {
    panel.add(mats.rubber, socket(0.032, 0.024, 10), 0.188 + i * 0.045, -0.363, 0.129);
    panel.add(mat, socket(0.016, 0.015, 10), 0.188 + i * 0.045, -0.363, 0.149);
  }
  panel.finish();
  let shown = '';
  return {
    group,
    buttons,
    show(text: string, state: 'entry' | 'ok' | 'bad'): void {
      const key = text + state;
      if (key === shown) return;
      shown = key;
      if (state === 'ok') screen.draw('DOĞRU', '#04210f', '#46ff9a', 82);
      else if (state === 'bad') screen.draw('YANLIŞ', '#2b0503', '#ff5a47', 88);
      else screen.draw(text.padEnd(4, '_').split('').join(' '), '#7dffea', '#07181a', 80);
    },
  };
}

export const PIT = { w: 1.8, d: 1.4, depth: 1.4 };
const HATCH_LEAF = { w: PIT.w / 2 - 0.028, d: PIT.d - 0.046, thickness: 0.072 };

function dangerPlate(kit: Kit) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#341c16';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = '#df9e47';
  ctx.lineWidth = 12;
  ctx.strokeRect(14, 14, 484, 292);
  ctx.fillStyle = '#ffd681';
  ctx.beginPath();
  ctx.moveTo(256, 46);
  ctx.lineTo(341, 192);
  ctx.lineTo(171, 192);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#341c16';
  ctx.beginPath();
  ctx.moveTo(257, 76);
  ctx.lineTo(230, 132);
  ctx.lineTo(252, 132);
  ctx.lineTo(243, 177);
  ctx.lineTo(282, 116);
  ctx.lineTo(259, 116);
  ctx.lineTo(272, 76);
  ctx.fill();
  ctx.fillStyle = '#ffd681';
  ctx.font = '900 53px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('YÜKSEK GERİLİM', 256, 261, 431);
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  return kit.keep(new THREE.MeshBasicMaterial({ map, toneMapped: false }));
}

function hatchAssembly(kit: Kit, group: THREE.Group) {
  const { w, d, depth } = PIT;
  const { mats } = kit;
  const base = kit.batch(group);
  const { add } = base;
  add(mats.rubber, shell(w + 0.07, d + 0.07, 0.056, 0.025).rotateX(-quarterTurn), 0, -depth - 0.028);
  add(mats.iron, shell(0.71, 0.36, 0.08, 0.082).rotateX(-quarterTurn), 0, -1.334);
  add(mats.brass, shell(0.81, 0.52, 0.055, 0.104), 0, -0.49, -d / 2 + 0.029);
  kit.mesh(group, dangerPlate(kit), new THREE.PlaneGeometry(0.71, 0.44375), 0, -0.49, -d / 2 + 0.06);
  const blue = kit.std('#2f5969', 0.15, 0.67);
  for (const s of [-1, 1]) {
    add(mats.enamel, shell(d + 0.025, depth, 0.08, 0.03).rotateY(quarterTurn),
      s * (w / 2 + 0.038), -depth / 2);
    add(mats.enamel, shell(w + 0.065, depth, 0.083, 0.034), 0, -depth / 2, s * (d / 2 + 0.038));
    add(mats.iron, shell(0.167, d + 0.13, 0.09, 0.04).rotateX(-quarterTurn),
      s * (w / 2 + 0.058), 0.043);
    add(mats.amber, shell(w + 0.324, 0.138, 0.07, 0.042).rotateX(-quarterTurn),
      0, 0.035, s * (d / 2 + 0.073));
    for (const x of [-0.79, -0.53, 0.53, 0.79]) {
      add(mats.rubber, shell(0.122, 0.059, 0.022, 0.017).rotateZ(s * 0.29).rotateX(-quarterTurn),
        x, 0.076, s * (d / 2 + 0.078));
    }
    for (const z of [-0.52, -0.22, 0.22, 0.52]) {
      add(mats.iron, shell(0.113, 0.944, 0.044, 0.035).rotateY(quarterTurn),
        s * (w / 2 - 0.016), -0.73, z);
    }
    for (const z of [-0.45, 0.45]) {
      add(mats.edge, cylinder(0.041, 0.035, 6), s * (w / 2 + 0.069), 0.09, z);
      add(mats.iron, new THREE.CylinderGeometry(0.095, 0.137, 0.09, 12), s * 0.62, -1.319, z);
      add(mats.ceramic, cylinder(0.082, 0.18, 12), s * 0.62, -1.198, z);
      for (const y of [-1.25, -1.193, -1.14]) {
        add(mats.ceramic, ring(0.082, 0.019, 16).rotateX(quarterTurn), s * 0.62, y, z);
      }
      add(mats.brass, cylinder(0.047, 0.087, 8), s * 0.62, -1.092, z);
    }
    add(mats.rubber, shell(0.18, 0.25, 0.22, 0.04), s * 0.14, -1.173);
    add(mats.brass, cylinder(0.046, 0.145, 10), s * 0.14, -1.025);
    add(mats.brass, cylinder(0.028, 0.48).rotateZ(quarterTurn), s * 0.55, -1.1);
    add(mats.iron, shell(0.24, 0.22, 0.085, 0.036), s * 0.52, 0.115, -d / 2 - 0.034);
  }
  add(mats.rubber, shell(w - 0.24, 0.087, 0.043, 0.03), 0, -0.35, d / 2 - 0.019);
  for (const x of [-0.49, 0, 0.49]) add(mats.cold, shell(0.428, 0.025, 0.019, 0.009), x, -0.35, d / 2 - 0.048);
  const tip = new THREE.Vector3(0.45, -0.8, 0.35);
  add(mats.red, hose([[-0.88, -0.2, -0.4], [-0.6, -0.9, -0.5], [-0.3, -1.15, -0.2], [-0.16, -1.05, 0]], 0.026));
  add(blue, hose([[0.88, -0.3, -0.3], [0.55, -1.0, -0.45], [0.3, -1.15, -0.15], [0.16, -1.05, 0]], 0.029));
  add(mats.rubber, hose([[-0.88, -0.5, 0.5], [0, -1.1, 0.55], [0.88, -0.45, 0.4]], 0.037));
  add(mats.amber, hose([[0.88, -0.25, 0.55], [0.68, -0.75, 0.5], [tip.x, tip.y, tip.z]], 0.024));

  const doors = [-1, 1].map(side => {
    const hinge = new THREE.Group();
    hinge.name = side === -1 ? 'hatch-left-hinge' : 'hatch-right-hinge';
    hinge.position.set(side * (w / 2), 0.09, 0);
    group.add(hinge);
    const leaf = kit.batch(hinge);
    const face = -side * (w / 4);
    const plate = shell(HATCH_LEAF.w, HATCH_LEAF.d, HATCH_LEAF.thickness, 0.09).rotateX(-quarterTurn).translate(face, 0, 0);
    const shape = new ConvexCollider(plate);
    leaf.add(mats.iron, plate);
    leaf.add(mats.enamel, shell(w / 2 - 0.134, d - 0.175, 0.038, 0.11).rotateX(-quarterTurn), face, 0.028);
    leaf.add(mats.rubber, frame(w / 2 - 0.18, d - 0.23, 0.085, 0.037, 0.018).rotateX(-quarterTurn), face, 0.05);
    leaf.add(mats.rubber, shell(0.47, 0.91, 0.042, 0.086).rotateX(quarterTurn), face, -0.043);
    for (let i = -2; i <= 2; i++) {
      leaf.add(mats.edge, shell(0.49, 0.045, 0.036, 0.014).rotateZ(side * 0.32).rotateX(-quarterTurn),
        face, 0.055, i * 0.19);
      leaf.add(mats.iron, shell(0.38, 0.053, 0.041, 0.021).rotateX(quarterTurn), face, -0.07, i * 0.168);
    }
    const handleX = -side * (w / 2 - 0.151);
    leaf.add(mats.brass, hose([[handleX, 0.053, -0.138], [handleX, 0.093, -0.094], [handleX, 0.101, 0],
      [handleX, 0.093, 0.094], [handleX, 0.053, 0.138]], 0.028, 14));
    for (const z of [-0.45, 0.45]) {
      leaf.add(mats.brass, cylinder(0.061, 0.244, 14).rotateX(quarterTurn), 0, 0, z);
      for (const offset of [-0.087, 0.087]) leaf.add(mats.edge, ring(0.06, 0.014, 16), 0, 0, z + offset);
    }
    leaf.finish();
    return { hinge, side, shape };
  });
  const bolts = [-1, 1].map(s => {
    const mesh = new THREE.Group();
    mesh.name = 'hatch-locking-pin';
    mesh.position.y = 0.16;
    group.add(mesh);
    const piston = kit.batch(mesh);
    piston.add(mats.brass, socket(0.043, 0.28, 12));
    piston.add(mats.edge, socket(0.057, 0.062, 8), 0, 0, -s * 0.12);
    piston.add(mats.rubber, ring(0.054, 0.014, 16), 0, 0, s * 0.07);
    piston.finish();
    return { mesh, s };
  });
  const lamps = [-0.35, 0, 0.35].map(x => {
    const mat = kit.flat('#ff4a3a');
    add(mats.enamel, shell(0.251, 0.152, 0.074, 0.043).rotateX(-quarterTurn), x, 0.049, d / 2 + 0.2);
    kit.mesh(group, mat, shell(0.185, 0.065, 0.024, 0.025).rotateX(-quarterTurn), x, 0.091, d / 2 + 0.2);
    return mat;
  });
  base.finish();
  return { tip, doors, bolts, lamps };
}

function coilAssembly(parent: THREE.Group, kit: Kit, height: number) {
  const group = new THREE.Group();
  group.name = 'frequency-tesla-coil';
  parent.add(group);
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  const glow = kit.flat('#8fdfff');
  add(mats.iron, new THREE.CylinderGeometry(0.443, 0.527, 0.18, 12), 0, 0.115);
  add(mats.enamel, new THREE.CylinderGeometry(0.327, 0.45, 0.19, 12), 0, 0.235);
  add(mats.iron, cylinder(0.155, 1.21, 20), 0, 0.95);
  add(mats.iron, ring(0.445, 0.037, 36).rotateX(quarterTurn), 0, 0.152);
  add(glow, ring(0.31, 0.019, 36).rotateX(quarterTurn), 0, 0.34);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const x = Math.sin(a) * 0.417;
    const z = Math.cos(a) * 0.417;
    add(mats.brass, cylinder(0.041, 0.036, 6), x, 0.195, z);
    add(mats.ceramic, hose([[0, 0.26, 0.35], [0, 0.4, 0.32], [0, 0.48, 0.258]], 0.034, 10), 0, 0, 0, a);
  }
  const turns = Array.from({ length: 289 }, (_, i) => {
    const k = i / 288;
    const a = k * Math.PI * 40;
    return new THREE.Vector3(0.188 * Math.sin(a), 0.38 + 1.15 * k, 0.188 * Math.cos(a));
  });
  add(mats.copper, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(turns), 288, 0.021, 7));
  for (const y of [0.37, 1.508]) {
    add(mats.ceramic, cylinder(0.215, 0.085, 24), 0, y);
    add(mats.brass, ring(0.21, 0.021).rotateX(quarterTurn), 0, y + 0.029);
  }
  add(mats.edge, ring(0.33, 0.125, 40).rotateX(quarterTurn), 0, 1.58);
  add(mats.iron, ring(0.251, 0.025, 32).rotateX(quarterTurn), 0, 1.475);
  add(mats.brass, new THREE.CylinderGeometry(0.09, 0.173, 0.07, 12), 0, 1.597);
  add(glow, new THREE.SphereGeometry(0.104, 20, 12), 0, 1.69);
  add(mats.enamel, new THREE.CylinderGeometry(0.6, 0.49, 0.11, 16), 0, height - 0.058);
  add(mats.copper, ring(0.44, 0.045, 36).rotateX(quarterTurn), 0, height - 0.08);
  add(mats.iron, new THREE.CylinderGeometry(0.18, 0.095, 0.13, 12), 0, height - 0.125);
  parts.finish();
  return { group, glow };
}

export function createHatch(kit: Kit, x: number, z: number) {
  const group = new THREE.Group();
  group.name = 'frequency-floor-hatch';
  const { tip, doors, bolts, lamps } = hatchAssembly(kit, group);
  const transform = new THREE.Matrix4();
  const leaves = doors.map(({ hinge, side, shape }) => {
    const box: Box = { x, z, w: 0, d: 0, y0: 0, y1: 0, shape };
    const move = (angle: number) => {
      hinge.rotation.z = angle;
      shape.move(transform.makeRotationZ(angle).setPosition(x + hinge.position.x, hinge.position.y, z));
      const { min, max } = shape.bounds;
      box.x = (min.x + max.x) / 2;
      box.w = max.x - min.x;
      box.d = max.z - min.z;
      box.y0 = min.y;
      box.y1 = max.y;
    };
    move(0);
    return { box, move, side };
  });
  const N = 40;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const sparkGeo = kit.keep(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = kit.keep(new THREE.PointsMaterial({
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
  let previousSwing = 0;
  return {
    group,
    obstacles: leaves.map(leaf => leaf.box),
    get accessible() { return t >= 1.45; },
    update(dt: number, found: number, opened: boolean, instant = false): boolean {
      t = instant ? (opened ? 2 : 0) : THREE.MathUtils.clamp(t + (opened ? dt : -dt), 0, 2);
      const pull = step(t, 0, 0.5);
      const swing = step(t, 0.55, 1.7);
      for (const b of bolts) b.mesh.position.z = b.s * (0.5 + pull * 0.32);
      if (swing !== previousSwing) for (const leaf of leaves) leaf.move(-leaf.side * swing * 1.95);
      previousSwing = swing;
      lamps.forEach((m, i) => m.color.set(i < found ? '#46ff9a' : '#ff4a3a'));
      glow.intensity = found >= 3 && !opened ? 2.5 : swing * 5;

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

export function coil(parent: THREE.Group, kit: Kit, height: number, powered: () => boolean) {
  const { group, glow } = coilAssembly(parent, kit, height);
  const points=new THREE.BufferAttribute(new Float32Array(6*16*6),3);
  const arcs=new THREE.LineSegments(kit.keep(new THREE.BufferGeometry().setAttribute('position',points)),
    kit.keep(new THREE.LineBasicMaterial({color:'#a3c9ff',transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})));
  arcs.frustumCulled=false;
  group.add(arcs);
  let last=-1;
  return (time:number)=>{
    const frame=Math.floor(time*19);
    if(frame===last) return;
    last=frame;
    arcs.visible = powered();
    glow.color.set(arcs.visible?'#9ffaff':'#354453');
    if(!arcs.visible) return;
    for(let n=0;n<6;n++){
      let x=0,y=1.69,z=0;
      for(let j=0;j<16;j++){
        const k=(j+1)/16,a=n*1.57+time*1.4+k*1.3;
        const r=(n<2?0.34:0.91)*Math.sin(k*Math.PI)+(Math.random()-0.5)*0.28;
        const i=(n*16+j)*2;
        points.setXYZ(i,x,y,z);
        x=Math.cos(a)*r; z=Math.sin(a)*r;
        y=1.69+k*(n<2?height-1.78:-1.33)+Math.random()*0.085;
        points.setXYZ(i+1,x,y,z);
      }
    }
    points.needsUpdate=true;
  };
}

export const PRESSURE_FLUID = { chamberRadius: 0.82, reservoirRadius: 0.587, rise: 1.72, reserve: 0.15 };

export function buildPressurePanel(kit: Kit, panel: THREE.Group) {
  panel.name = 'pressure-control-panel';
  const { mats } = kit;
  const body = kit.batch(panel);
  const { add } = body;
  add(mats.iron, shell(4.22, 2.68, 0.2, 0.26), 0, 1.38, 0.108);
  add(mats.enamel, shell(3.97, 2.41, 0.106, 0.19), 0, 1.39, 0.216);
  add(mats.edge, frame(3.88, 2.3, 0.18, 0.064, 0.052), 0, 1.39, 0.273);
  add(mats.rubber, shell(2.91, 0.285, 0.059, 0.071), 0, 2.42, 0.292);
  add(mats.brass, frame(2.97, 0.329, 0.07, 0.04, 0.044), 0, 2.42, 0.314);
  for (const x of [-1, 1]) {
    add(mats.iron, shell(1.38, 1.47, 0.092, 0.19), x, 1.28, 0.277);
    add(mats.rubber, frame(1.24, 1.35, 0.17, 0.05, 0.036), x, 1.28, 0.33);
    for (const dx of [-0.48, 0.48]) {
      for (const y of [0.67, 1.88]) add(mats.edge, socket(0.035, 0.025, 6), x + dx, y, 0.351);
    }
    add(mats.rubber, socket(0.15, 0.106, 20), x, 2.155, 0.288);
    add(mats.edge, ring(0.125, 0.02), x, 2.155, 0.346);
    add(mats.iron, shell(0.27, 1.85, 0.23, 0.08), x * 1.955, 1.37, 0.221);
    for (const y of [0.55, 0.82, 1.09, 1.36, 1.63, 1.9, 2.17]) {
      add(mats.rubber, shell(0.135, 0.06, 0.027, 0.018).rotateZ(x * 0.37), x * 1.955, y, 0.344);
    }
  }
  for (const x of [-2.02, 2.02]) {
    add(mats.copper, hose([[x, 0.06, 0.21], [x, 0.34, 0.32], [x * 0.83, 0.43, 0.35],
      [x * 0.48, 0.43, 0.35], [x * 0.41, 0.56, 0.33]], 0.041, 20));
    for (const y of [0.41, 2.37]) add(mats.brass, socket(0.055, 0.042, 6), x, y, 0.273);
  }
  add(mats.brass, socket(0.5, 0.12, 12), -1, 1.2, 0.325);
  add(mats.rubber, socket(0.421, 0.039, 24), -1, 1.2, 0.397);
  for (const dx of [-0.17, 0.17]) {
    add(mats.ceramic, shell(0.105, 0.23, 0.104, 0.031), -1 + dx, 1.2, 0.418);
    for (const y of [1.135, 1.265]) add(mats.brass, socket(0.03, 0.025, 8), -1 + dx, y, 0.479);
  }
  add(mats.rubber, shell(0.33, 0.71, 0.061, 0.083), 1, 1.27, 0.328);
  for (const x of [0.72, 1.28]) {
    add(mats.brass, shell(0.133, 0.37, 0.21, 0.042), x, 1.18, 0.29);
    add(mats.edge, cylinder(0.082, 0.048, 12).rotateZ(quarterTurn), x, 1.18, 0.365);
  }
  body.finish();

  const socketFace = kit.std('#596772', 0.48, 0.38);
  socketFace.emissiveIntensity = 0.18;
  kit.mesh(panel, socketFace, socket(0.341, 0.022, 16), -1, 1.2, 0.421);
  const socketGlow = kit.std('#ff4a3d', 0.18, 0.33);
  socketGlow.emissiveIntensity = 0.8;
  kit.mesh(panel, socketGlow, ring(0.428, 0.029, 36), -1, 1.2, 0.405);
  const pivot = new THREE.Group();
  pivot.name = 'pressure-breaker-pivot';
  pivot.position.set(1, 1.18, 0.26);
  panel.add(pivot);
  const lever = kit.batch(pivot);
  for (const x of [-0.17, 0.17]) {
    lever.add(mats.edge, new THREE.CylinderGeometry(0.034, 0.05, 0.443, 12), x, 0.213);
    lever.add(mats.brass, cylinder(0.055, 0.064, 10), x, 0.38);
  }
  lever.add(mats.red, new THREE.CapsuleGeometry(0.056, 0.43, 5, 16).rotateZ(quarterTurn), 0, 0.45);
  for (const x of [-0.156, -0.078, 0, 0.078, 0.156]) {
    lever.add(mats.rubber, ring(0.055, 0.009, 16).rotateY(quarterTurn), x, 0.45);
  }
  lever.finish();
  const lamps = [-1, 1].map(x => {
    const mat = kit.std('#35d07f', 0.18, 0.29);
    kit.mesh(panel, mat, new THREE.SphereGeometry(0.107, 20, 12).scale(1, 1, 0.47), x, 2.155, 0.348);
    return mat;
  });
  const gauge = Array.from({ length: 9 }, (_, i) => {
    const mat = kit.std('#35d07f', 0.13, 0.31);
    kit.mesh(panel, mat, shell(0.18, 0.104, 0.038, 0.034), -1.2 + i * 0.3, 2.42, 0.338);
    return mat;
  });
  return { socketFace, socketGlow, pivot, lamps, gauge };
}

export function buildReservoir(kit: Kit, group: THREE.Group, water: THREE.Material, glass: THREE.Material, reach: number) {
  group.name = 'pressure-reservoir';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, new THREE.CylinderGeometry(0.71, 0.85, 0.27, 20), 0, 0.14);
  add(mats.copper, cylinder(0.713, 0.135, 24), 0, 0.322);
  add(mats.iron, new THREE.CylinderGeometry(0.45, 0.79, 0.28, 24), 0, 2.61);
  add(mats.brass, cylinder(0.28, 0.22, 12), 0, 2.835);
  for (const y of [0.43, 2.46]) {
    add(mats.edge, ring(0.688, 0.044).rotateX(quarterTurn), 0, y);
    add(mats.copper, ring(0.71, 0.026).rotateX(quarterTurn), 0, y + 0.07);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    add(mats.iron, hose([[0.59, 0.3, 0], [0.722, 0.49, 0], [0.733, 1.48, 0], [0.711, 2.34, 0],
      [0.56, 2.59, 0]], 0.047, 18), 0, 0, 0, a);
    for (const y of [0.43, 2.44]) add(mats.brass, cylinder(0.066, 0.15, 10), 0.715 * Math.cos(a), y, -0.715 * Math.sin(a));
  }
  buildReservoirPipe(parts, kit, reach);
  parts.finish();
  const wall = kit.mesh(group, glass, new THREE.CylinderGeometry(0.672, 0.672, 2.16, 32, 1, true), 0, 1.41);
  wall.renderOrder = 2;
  const fluid = kit.mesh(group, water, cylinder(PRESSURE_FLUID.reservoirRadius, 1, 24), 0, 1.1);
  fluid.name = 'pressure-reservoir-fluid';
  return fluid;
}

function buildReservoirPipe(parts: ReturnType<Kit['batch']>, kit: Kit, reach: number) {
  const { add } = parts;
  const { mats } = kit;
  const pipe = new THREE.CurvePath<THREE.Vector3>();
  const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const outlet = point(0, 2.84, 0);
  const drop = point(0.56, 2.76, 0.62);
  const elbow = point(0.56, 0.33, 0.62);
  const run = point(0.53, 0.056, 0.96);
  const straight = point(0, 0.056, 2.04);
  const bend = point(0, 0.056, reach - 1.22);
  const inlet = point(0, 0.18, reach - 0.86);
  pipe.add(new THREE.CubicBezierCurve3(outlet, point(0, 3.37, 0), point(0.56, 3.52, 0.62), drop));
  pipe.add(new THREE.LineCurve3(drop, elbow));
  pipe.add(new THREE.CubicBezierCurve3(elbow, point(0.56, 0.114, 0.62), point(0.54, 0.056, 0.74), run));
  pipe.add(new THREE.CubicBezierCurve3(run, point(0.5, 0.056, 1.41), point(0, 0.056, 1.63), straight));
  pipe.add(new THREE.LineCurve3(straight, bend));
  pipe.add(new THREE.CubicBezierCurve3(bend, point(0, 0.056, reach - 1.08), point(0, 0.18, reach - 0.99), inlet));
  add(mats.copper, new THREE.TubeGeometry(pipe, 96, 0.078, 12));
  for (const y of [0.49, 1.24, 2.48]) {
    add(mats.brass, cylinder(0.104, 0.118, 12), drop.x, y, drop.z);
    add(mats.iron, hose([[0.44, y, 0.45], [0.47, y, 0.53], [drop.x, y, drop.z]], 0.034, 8));
  }
  for (const z of [2.27, (reach + 0.95) / 2, reach - 1.4]) {
    add(mats.iron, socket(0.106, 0.119, 12), 0, 0.056, z);
  }
  add(mats.brass, socket(0.116, 0.14, 12), 0, inlet.y, reach - 0.98);
}

export function buildPressureSupport(kit: Kit, group: THREE.Group) {
  group.name = 'pressure-manifold-support';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, new THREE.CylinderGeometry(0.58, 0.73, 0.24, 12), 0, 0.13);
  add(mats.enamel, new THREE.CylinderGeometry(0.32, 0.45, 2.95, 12), 0, 1.75);
  add(mats.iron, new THREE.CylinderGeometry(0.55, 0.39, 0.245, 12), 0, 3.32);
  add(mats.brass, new THREE.CylinderGeometry(0.15, 0.24, 0.32, 12), 0, 3.59);
  for (const y of [0.55, 1.83, 3.05]) {
    add(mats.brass, ring(0.439 - 0.038 * y, 0.041, 24).rotateX(quarterTurn), 0, y);
  }
  for (const x of [-0.27, 0.27]) {
    add(mats.copper, hose([[x, 0.31, 0.19], [x * 1.45, 0.53, 0.29], [x * 1.43, 1.55, 0.29],
      [x * 1.28, 2.78, 0.24], [x, 3.39, 0.12]], 0.052, 20));
  }
  add(mats.iron, socket(0.192, 0.108, 20), 0, 2.15, 0.385);
  add(mats.brass, ring(0.149, 0.022), 0, 2.15, 0.45);
  add(mats.rubber, socket(0.141, 0.029), 0, 2.15, 0.451);
  add(mats.hot, shell(0.029, 0.205, 0.018, 0.009).rotateZ(0.57), 0, 2.15, 0.48);
  parts.finish();
}

export function buildPressureWall(kit: Kit, group: THREE.Group, face: number, height: number) {
  group.name = 'pressure-wall-services';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  const run = face * 2 / Math.sqrt(3) - 0.64;
  const pipeY = Math.min(height - 0.39, 3.72);
  const wallDepth = 0.12;
  add(mats.copper, cylinder(0.092, run, 20).rotateZ(quarterTurn), 0, pipeY, wallDepth);
  add(mats.iron, cylinder(0.056, run, 14).rotateZ(quarterTurn), 0, pipeY + 0.26, wallDepth);
  for (const x of [-4.37, -1.64, 1.64, 4.37]) {
    add(mats.iron, cylinder(0.135, 0.18, 16).rotateZ(quarterTurn), x, pipeY, wallDepth);
    add(mats.brass, ring(0.118, 0.025, 20).rotateY(quarterTurn), x - 0.073, pipeY, wallDepth);
    add(mats.enamel, shell(0.21, 0.47, 0.079, 0.06), x, pipeY + 0.12, 0.065);
  }
  for (const side of [-1, 1]) {
    const trunkX = side * 3.03;
    const grilleX = side * 4.54;
    add(mats.enamel, shell(1.36, 2.37, 0.137, 0.16), trunkX, 1.44, 0.057);
    add(mats.iron, frame(1.24, 2.23, 0.15, 0.062, 0.041), trunkX, 1.44, 0.131);
    add(mats.iron, shell(0.93, 0.81, 0.082, 0.13), trunkX, 1.06, 0.15);
    add(mats.rubber, shell(0.71, 0.58, 0.04, 0.092), trunkX, 1.06, 0.202);
    for (const dx of [-0.21, 0, 0.21]) {
      add(mats.copper, hose([[trunkX + dx, 1.45, 0.18], [trunkX + dx, 1.71, 0.199],
        [trunkX + dx * 1.37, 1.96, 0.18], [trunkX + dx * 1.37, 2.29, 0.15]], 0.034, 12));
      add(mats.brass, cylinder(0.054, 0.083, 10), trunkX + dx * 1.37, 2.28, 0.15);
    }
    for (const y of [0.49, 2.39]) {
      for (const dx of [-0.49, 0.49]) add(mats.edge, socket(0.035, 0.025, 6), trunkX + dx, y, 0.148);
    }
    add(mats.enamel, shell(1.38, 1.56, 0.184, 0.17), grilleX, 1.54, 0.091);
    add(mats.iron, frame(1.2, 1.35, 0.135, 0.065, 0.044), grilleX, 1.54, 0.19);
    for (let row = 0; row < 5; row++) {
      add(mats.rubber, shell(0.94, 0.099, 0.047, 0.029).rotateX(-0.3), grilleX, 1.16 + row * 0.17, 0.201);
      add(mats.iron, shell(0.901, 0.048, 0.053, 0.017).rotateX(-0.3), grilleX, 1.193 + row * 0.17, 0.228);
    }
    add(mats.amber, shell(0.69, 0.087, 0.049, 0.029), grilleX, 0.99, 0.206);
  }
  parts.finish();
}

export function buildCompressionTank(kit: Kit, root: THREE.Group, tank: THREE.Group, press: THREE.Group,
  glass: THREE.Material, steam: THREE.Material, alert: THREE.Material, height: number) {
  const { mats } = kit;
  tank.name = 'pressure-glass-chamber';
  press.name = 'pressure-moving-press';
  const base = kit.batch(root);
  base.add(mats.iron, new THREE.CylinderGeometry(0.922, 1.0, 0.17, 24), 0, 0.089);
  base.add(mats.brass, ring(0.929, 0.033, 32).rotateX(quarterTurn), 0, 0.141);
  base.add(mats.enamel, new THREE.CylinderGeometry(0.64, 0.55, 1.22, 18), 0, height - 0.56);
  for (const y of [height - 1.14, height - 1, height - 0.16]) {
    base.add(mats.copper, ring(0.619, 0.045, 32).rotateX(quarterTurn), 0, y);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * quarterTurn;
    base.add(mats.copper, hose([[0.39, height - 1.02, 0], [0.58, height - 0.8, 0], [0.9, height - 0.36, 0],
      [1.55, height - 0.29, 0], [2.17, height - 0.28, 0]], 0.081, 20), 0, 0, 0, a);
    base.add(mats.brass, cylinder(0.12, 0.22, 12).rotateZ(quarterTurn), 1.79 * Math.cos(a), height - 0.29, -1.79 * Math.sin(a), a);
    base.add(mats.iron, socket(0.141, 0.185, 14).rotateY(quarterTurn), 2.13 * Math.cos(a), height - 0.28, -2.13 * Math.sin(a), a);
    base.add(mats.brass, cylinder(0.128, 0.32, 12), 2.18 * Math.cos(a), height - 0.161, -2.18 * Math.sin(a));
  }
  base.finish();
  const cage = kit.batch(tank);
  cage.add(mats.iron, new THREE.CylinderGeometry(0.87, 1.0, 0.18, 24), 0, 2.095);
  cage.add(mats.brass, ring(0.91, 0.048, 36).rotateX(quarterTurn), 0, 1.99);
  for (const y of [0.32, 1.88]) {
    cage.add(mats.iron, ring(0.92, 0.042, 36).rotateX(quarterTurn), 0, y);
    cage.add(mats.copper, ring(0.925, 0.026, 36).rotateX(quarterTurn), 0, y + 0.064);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    cage.add(mats.iron, hose([[0.86, 0.16, 0], [0.968, 0.42, 0], [0.974, 1.13, 0], [0.959, 1.82, 0],
      [0.88, 2.09, 0]], 0.047, 20), 0, 0, 0, a);
    for (const y of [0.35, 1.91]) cage.add(mats.brass, cylinder(0.07, 0.135, 10), 0.947 * Math.cos(a), y, -0.947 * Math.sin(a));
  }
  cage.finish();
  const window = kit.mesh(tank, glass, new THREE.CylinderGeometry(0.89, 0.89, 1.96, 40, 1, true), 0, 1.12);
  window.renderOrder = 2;
  const fluid = kit.mesh(tank, steam, cylinder(PRESSURE_FLUID.chamberRadius, 1, 40), 0, 0.3);
  fluid.name = 'pressure-chamber-fluid';

  const ram = kit.batch(press);
  ram.add(mats.iron, new THREE.CylinderGeometry(1.42, 1.7, 0.38, 24), 0, 0.014);
  ram.add(mats.enamel, new THREE.CylinderGeometry(1.17, 1.41, 0.17, 24), 0, 0.208);
  ram.add(mats.rubber, cylinder(1.53, 0.061, 28), 0, -0.207);
  ram.add(alert, ring(1.64, 0.054, 44).rotateX(quarterTurn), 0, -0.15);
  ram.add(mats.edge, new THREE.CylinderGeometry(0.36, 0.42, 2.52, 20), 0, 1.35);
  for (const y of [0.32, 0.47]) ram.add(mats.brass, cylinder(0.48, 0.115, 16), 0, y);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ram.add(mats.brass, cylinder(0.072, 0.067, 6), 1.25 * Math.cos(a), 0.259, 1.25 * Math.sin(a));
    ram.add(mats.iron, shell(0.48, 0.09, 0.049, 0.037).rotateX(-quarterTurn),
      1.31 * Math.cos(a), -0.242, 1.31 * Math.sin(a), -a);
  }
  ram.finish();
  return fluid;
}

export const ECHO_COLORS = ['#e8f4ff', '#35e0ff', '#4dff88', '#ffd93d', '#ff8a3d', '#ff3df0'].map((c) => new THREE.Color(c));
export const ECHO_RIPPLES = 24;

const VERT = `varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position,1.); p = position.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `
uniform float time; uniform vec4 rip[${ECHO_RIPPLES}]; uniform vec3 pal[6]; varying vec2 p;
void main(){
  vec2 cell = floor(p/.34), f = fract(p/.34)-.5;
  float dotm = 1.-smoothstep(.22,.34,length(f));
  vec3 col = vec3(.012,.018,.04) + vec3(.03,.06,.12)*dotm*(.7+.3*sin(time*1.3+cell.x*.6+cell.y*.4));
  for(int i=0;i<${ECHO_RIPPLES};i++){
    float age = time-rip[i].z, lv = rip[i].w;
    if(age<0.||age>3.) continue;
    float d = length(p-rip[i].xy), front = age*(1.4+lv*.8), x = d-front;
    float wave = (.5+.5*cos(x*(9.-lv))) * exp(-abs(x)*(2.6-lv*.3)) * exp(-age*(2.2-lv*.3));
    col += pal[int(lv)] * wave * (.35+.9*dotm) * (.6+lv*.18);
  }
  float ring = 1.-smoothstep(.02,.06,abs(fract(length(p)/2.2)-.5)*2.2);
  col += vec3(.02,.09,.14)*ring;
  gl_FragColor = vec4(col,1.);
}`;

export function echoFloor(radius: number) {
  const uniforms = {
    time: { value: 0 },
    rip: { value: Array.from({ length: ECHO_RIPPLES }, () => new THREE.Vector4(0, 0, -9, 0)) },
    pal: { value: ECHO_COLORS },
  };
  const floorGeo = new THREE.CircleGeometry(radius * 0.97, 6, Math.PI / 6).rotateX(-Math.PI / 2);
  return { uniforms, floorGeo, material: new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG }) };
}

export function toward(p: Parts, neighbor: number): THREE.Vector2 {
  const a = p.room.edgeAngles[p.room.neighbors.indexOf(neighbor)];
  return new THREE.Vector2(Math.cos(a), Math.sin(a));
}
