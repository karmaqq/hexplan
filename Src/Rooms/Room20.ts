import * as THREE from 'three';
import { matchesAction } from '../Core/Bindings';
import { CONFIG, game, type RoomState } from '../Core/World';
import { tools } from '../Tools';
import { showNotice } from '../UI/Hud';
import { createKitTracker, cylinder, frame, hose, quarterTurn, shell, socket, type Kit } from './IndustrialModels';
import { onWall } from './Room05';
import { createKeeperAnimation, type KeeperPose } from '../Player/KeeperAnimation';
import { createKeeperModel } from '../Player/KeeperModel';
import { beacon, createRoomKit, setZone, ZONE, type DeviceSound, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';

const HEARING = [0, 2.5, 10, 18, 22];
const NOTICE = [0, 1.85, 3.1, 6.5, 10];
const LISTEN = 0.55;
const COIL = 0.56;
const LEAP = 0.61;
const RECOVER = 1.7;
const THROW_RANGE = 10;
type Mode = 'sleep' | 'listen' | 'stalk' | 'search' | 'return' | 'coil' | 'lunge' | 'impact' | 'recover';
export type { KeeperPose } from '../Player/KeeperAnimation';

export function createKeeper(kit: ReturnType<typeof createRoomKit>) {
  const model = createKeeperModel(kit.keep);
  return { ...model, update: createKeeperAnimation(model) };
}

export const KEEPER_CLEARANCE = 1.25;

export function keeperLayout(radius: number) {
  const scale = radius / 12;
  const point = (x: number, z: number) => new THREE.Vector2(x * scale, z * scale);
  const blocks = [
    { x: -3.75, z: -4.5, w: 2.98, d: 1.6, h: 2.08 },
    { x: 3.85, z: -4.75, w: 2.7, d: 1.55, h: 2.3 },
    { x: 0, z: 1.25, w: 3.5, d: 1.65, h: 2.55 },
    { x: -5.9, z: 1.7, w: 1.55, d: 2.5, h: 1.62 },
    { x: 5.95, z: 1.65, w: 1.6, d: 2.45, h: 1.94 },
  ].map(({ x, z, w, d, h }) => ({ x: x * scale, z: z * scale, w: w * scale, d: d * scale, h }));
  const grates = [
    { x: 0, z: -8.14, w: 2.85, d: 1.38 },
    { x: -4.35, z: 0.4, w: 1.56, d: 1.6 },
    { x: 4.4, z: -0.55, w: 1.6, d: 1.8 },
  ].map(({ x, z, w, d }) => ({ x: x * scale, z: z * scale, w: w * scale, d: d * scale }));
  return {
    scale,
    apothem: radius * Math.sqrt(3) / 2,
    nest: point(-0.55, 5.65),
    entry: point(-Math.sqrt(3) * 3, -9),
    exit: point(Math.sqrt(3) * 3, -9),
    stones: [point(-5, -7), point(2.1, -6.22), point(-3.27, 2.32)],
    blocks,
    grates,
  };
}

export type KeeperLayout = ReturnType<typeof keeperLayout>;

const normals = Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)));

function insetBlocks(layout: KeeperLayout, margin: number) {
  return layout.blocks.map(b => ({
    left: b.x - b.w / 2 - margin,
    right: b.x + b.w / 2 + margin,
    near: b.z - b.d / 2 - margin,
    far: b.z + b.d / 2 + margin,
  }));
}

type Rect = ReturnType<typeof insetBlocks>[number];

function crossing(a: THREE.Vector2, b: THREE.Vector2, rect: Rect) {
  let enter = 0, leave = 1;
  for (const [start, delta, lo, hi] of [
    [a.x, b.x - a.x, rect.left, rect.right],
    [a.y, b.y - a.y, rect.near, rect.far],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (start < lo || start > hi) return 1;
      continue;
    }
    const t0 = (lo - start) / delta, t1 = (hi - start) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    if (enter > leave) return 1;
  }
  return enter;
}

export function keeperNavigation(layout: KeeperLayout) {
  const clear = KEEPER_CLEARANCE * layout.scale;
  const inner = layout.apothem - 1.48 * layout.scale;
  const walkBlocks = insetBlocks(layout, clear);
  const sightBlocks = insetBlocks(layout, 0);
  const bodyBlocks = insetBlocks(layout, clear + 0.22 * layout.scale);
  const inside = (p: THREE.Vector2, depth: number) => normals.every(n => n.dot(p) <= depth + 1e-6);
  const walkable = (p: THREE.Vector2) => inside(p, inner) &&
    walkBlocks.every(b => p.x <= b.left || p.x >= b.right || p.y <= b.near || p.y >= b.far);
  const clearLine = (a: THREE.Vector2, b: THREE.Vector2) => walkBlocks.every(r => crossing(a, b, r) >= 1);
  const nodes = walkBlocks.flatMap(b => [
    new THREE.Vector2(b.left - 0.04, b.near - 0.04),
    new THREE.Vector2(b.left - 0.04, b.far + 0.04),
    new THREE.Vector2(b.right + 0.04, b.near - 0.04),
    new THREE.Vector2(b.right + 0.04, b.far + 0.04),
  ]).filter(walkable);
  const graph = nodes.map((a, i) => nodes.flatMap((b, j) =>
    i !== j && clearLine(a, b) ? [{ index: j, distance: a.distanceTo(b) }] : []));

  const clamp = (p: THREE.Vector2, depth = inner) => {
    const result = p.clone();
    for (let i = 0; i < 2; i++) for (const n of normals) {
      const overlap = n.dot(result) - depth;
      if (overlap > 0) result.addScaledVector(n, -overlap);
    }
    return result;
  };
  const target = (p: THREE.Vector2) => {
    const q = clamp(p);
    if (walkable(q)) return q;
    const candidates = nodes.slice();
    for (const b of walkBlocks) {
      if (q.x <= b.left || q.x >= b.right || q.y <= b.near || q.y >= b.far) continue;
      candidates.push(new THREE.Vector2(b.left - 0.045, q.y), new THREE.Vector2(b.right + 0.045, q.y),
        new THREE.Vector2(q.x, b.near - 0.045), new THREE.Vector2(q.x, b.far + 0.045));
    }
    return candidates.filter(walkable).reduce((best, c) =>
      c.distanceToSquared(q) < best.distanceToSquared(q) ? c : best, layout.nest).clone();
  };
  const waypoint = (from: THREE.Vector2, to: THREE.Vector2) => {
    if (clearLine(from, to)) return to;
    const distance = nodes.map(n => clearLine(from, n) ? from.distanceTo(n) : Infinity);
    const first = nodes.map((_, i) => i);
    const seen = new Set<number>();
    let best = Infinity;
    let result = from;
    for (let i = 0; i < nodes.length; i++) {
      let next = -1;
      for (let j = 0; j < nodes.length; j++) {
        if (!seen.has(j) && distance[j] < (next < 0 ? best : distance[next])) next = j;
      }
      if (next < 0) break;
      seen.add(next);
      const remaining = nodes[next].distanceTo(to);
      if (distance[next] + remaining < best && clearLine(nodes[next], to)) {
        best = distance[next] + remaining;
        result = nodes[first[next]];
      }
      for (const edge of graph[next]) {
        const cost = distance[next] + edge.distance;
        if (cost >= distance[edge.index]) continue;
        distance[edge.index] = cost;
        first[edge.index] = first[next];
      }
    }
    return result;
  };

  return {
    target,
    waypoint,
    occluded: (a: THREE.Vector2, b: THREE.Vector2) => sightBlocks.some(r => crossing(a, b, r) < 1),
    charge: (a: THREE.Vector2, b: THREE.Vector2) => {
      const limit = clamp(b);
      const fraction = Math.min(1, ...bodyBlocks.map(r => crossing(a, limit, r)));
      return a.clone().lerp(limit, fraction < 1 ? Math.max(0, fraction - 0.025) : 1);
    },
    stone: (a: THREE.Vector2, b: THREE.Vector2) => {
      const limit = clamp(b, layout.apothem - 0.53);
      const fraction = Math.min(1, ...sightBlocks.map(r => crossing(a, limit, r)));
      return a.clone().lerp(limit, fraction < 1 ? Math.max(0, fraction - 0.02) : 1);
    },
  };
}

function buildKeeperLair(root: THREE.Group, kit: Kit, layout: KeeperLayout, face: number, height: number, ceiling: boolean) {
  const { mats } = kit;
  const room = new THREE.Group();
  room.name = 'keeper-maintenance-bay';
  root.add(room);
  const wet = kit.std('#28151a', 0.21, 0.44);
  const black = kit.std('#202025', 0.36, 0.8);
  const darkCopper = kit.std('#67402f', 0.58, 0.57);
  const amber = kit.flat('#bd712b');
  const { scale: s, nest } = layout;
  const parts = kit.batch(room);
  const { add } = parts;

  for (let deg = 0; deg < 360; deg += 60) {
    const at = (u: number, y: number, inset: number, mat: THREE.Material, geometry: THREE.BufferGeometry) => {
      const p = onWall(face, deg, u * s, inset);
      add(mat, geometry, p.x, y, p.z, p.rot);
    };
    const run = 2 * (face - 0.15) / Math.sqrt(3) - 0.38;
    at(0, height - 1.34, 0.14, darkCopper, cylinder(0.119, run, 20).rotateZ(quarterTurn));
    at(0, height - 1.01, 0.13, mats.iron, cylinder(0.069, run, 16).rotateZ(quarterTurn));
    const angle = THREE.MathUtils.degToRad(deg + 30);
    const corner = (face - 0.15) / Math.cos(Math.PI / 6);
    for (const [y, r, mat] of [[height - 1.34, 0.153, darkCopper], [height - 1.01, 0.086, mats.iron]] as const) {
      add(mat, new THREE.SphereGeometry(r, 14, 8), Math.cos(angle) * corner, y, Math.sin(angle) * corner);
    }
    for (const side of [-1, 1]) {
      for (const u of [2.65, 4.57]) {
        at(side * u, 1.58, 0.054, black, shell(1.75 * s, 2.76, 0.16, 0.18));
        at(side * u, 1.58, 0.14, mats.iron, frame(1.61 * s, 2.61, 0.17, 0.052, 0.04));
        at(side * u, 1.27, 0.147, mats.enamel, shell(1.29 * s, 1.38, 0.062, 0.16));
        for (const offset of [-0.6, 0.6]) for (const y of [0.49, 2.68]) {
          at(side * u + offset, y, 0.169, mats.brass, socket(0.034, 0.031, 6));
        }
        for (const y of [0.7, 0.83, 0.96]) {
          at(side * u, y, 0.186, mats.rubber, shell(0.94 * s, 0.046, 0.023, 0.014).rotateX(-0.3));
        }
        at(side * u, height - 1.34, 0.16, mats.iron, cylinder(0.166, 0.17, 16).rotateZ(quarterTurn));
      }
      at(side * 1.52, 1.55, 0.105, mats.rubber, cylinder(0.041, 3.1, 10));
      for (const y of [0.47, 1.74, 2.83]) at(side * 1.52, y, 0.11, mats.iron, cylinder(0.069, 0.12, 10));
    }
  }

  const cover = new THREE.Group();
  cover.name = 'keeper-cover-baffles';
  room.add(cover);
  const covers = kit.batch(cover);
  for (const [i, b] of layout.blocks.entries()) {
    covers.add(mats.iron, shell(b.w - 0.035, b.h, b.d - 0.035, 0.21), b.x, b.h / 2, b.z);
    covers.add(black, shell(b.w + 0.02, 0.16, b.d + 0.016, 0.07), b.x, 0.09, b.z);
    covers.add(mats.enamel, shell(b.w - 0.032, 0.123, b.d + 0.012, 0.06), b.x, b.h - 0.066, b.z);
    for (const side of [-1, 1]) {
      const z = b.z + side * b.d / 2;
      covers.add(mats.rubber, frame(b.w - 0.135, b.h - 0.3, 0.147, 0.096, 0.047), b.x, b.h / 2, z);
      for (const x of [-1, 0, 1]) {
        const px = b.x + x * (b.w * 0.29);
        covers.add(black, shell(b.w * 0.22, b.h * 0.59, 0.05, 0.095), px, b.h * 0.51, z + side * 0.018);
        covers.add(darkCopper, shell(0.105, b.h * 0.53, 0.065, 0.034).rotateZ(0.16 * side),
          px, b.h * 0.51, z + side * 0.055);
        for (const y of [0.27, b.h - 0.27]) covers.add(mats.edge, socket(0.04, 0.038, 6), px, y, z + side * 0.035);
      }
    }
    for (const side of [-1, 1]) {
      const x = b.x + side * (b.w / 2 - 0.22);
      covers.add(mats.brass, hose([[x, b.h - 0.018, b.z - 0.16], [x, b.h + 0.10, b.z - 0.1],
        [x, b.h + 0.10, b.z + 0.1], [x, b.h - 0.018, b.z + 0.16]], 0.027, 12));
    }
    if (i < 2) {
      const z = b.z - b.d / 2 - 0.04;
      covers.add(mats.rubber, shell(0.56, 0.093, 0.045, 0.036), b.x, 0.38, z);
      covers.add(amber, shell(0.443, 0.03, 0.021, 0.01), b.x, 0.38, z - 0.03);
    }
  }
  covers.finish();
  cover.traverse(node => { if (node instanceof THREE.Mesh) node.castShadow = true; });

  for (const g of layout.grates) {
    add(mats.rubber, shell(g.w, g.d, 0.038, 0.105).rotateX(-quarterTurn), g.x, 0.018, g.z);
    add(mats.iron, frame(g.w - 0.027, g.d - 0.027, 0.092, 0.069, 0.038).rotateX(-quarterTurn), g.x, 0.029, g.z);
    const bars = Math.ceil(g.w / 0.17);
    for (let i = 1; i < bars; i++) {
      const x = g.x + g.w * (i / bars - 0.5);
      add(mats.iron, shell(0.078, g.d - 0.083, 0.028, 0.022).rotateX(-quarterTurn), x, 0.038, g.z);
    }
    for (const side of [-1, 1]) {
      add(mats.brass, shell(g.w * 0.72, 0.063, 0.023, 0.021).rotateX(-quarterTurn), g.x, 0.054, g.z + side * (g.d / 2 - 0.091));
    }
  }

  for (const [i, p] of layout.stones.entries()) {
    add(black, shell(0.59, 0.43, 0.035, 0.087).rotateX(-quarterTurn), p.x, 0.022, p.y);
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI * 2 / 6 + i;
      add(mats.iron, new THREE.DodecahedronGeometry(0.058 + k * 0.006), p.x + Math.cos(a) * 0.155, 0.075, p.y + Math.sin(a) * 0.138);
    }
  }

  add(wet, new THREE.CircleGeometry(2.55 * s, 47).scale(1, 0.84, 1).rotateX(-quarterTurn), nest.x, 0.005, nest.y);
  for (let i = 0; i < 24; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 24) * 2.56 * s;
    const x = nest.x + Math.cos(a) * r;
    const z = nest.y + Math.sin(a) * r * 0.82;
    add(i % 3 ? mats.rubber : darkCopper, shell(0.54 + (i % 3) * 0.14, 0.11, 0.04, 0.042)
      .rotateZ(i * 1.74).rotateX(-quarterTurn), x, 0.03 + (i % 4) * 0.009, z);
  }
  for (const [u, depth, a] of [[-1.43, -0.62, 0.2], [0.79, -1.37, -0.29], [2.51, -2.32, -0.56]]) {
    for (let i = 0; i < 4; i++) {
      const x = nest.x + (u + i * 0.108) * s;
      const z = nest.y + depth * s - i * 0.09;
      add(wet, shell(0.052, (0.68 + i * 0.078) * s, 0.012, 0.015).rotateZ(a + i * 0.076).rotateX(-quarterTurn),
        x, 0.023 + i * 0.003, z);
    }
  }

  for (const [x, z, yaw] of [[-4.55, -7.46, -0.48], [-2.45, -6.53, -0.15], [-0.72, -6.45, 0.065],
    [0.97, -6.48, 0.08], [2.48, -6.76, 0.36], [4.12, -7.61, 0.56]]) {
    add(mats.enamel, shell(0.53, 0.164, 0.034, 0.049).rotateX(-quarterTurn), x * s, 0.02, z * s, yaw);
    add(amber, shell(0.39, 0.034, 0.019, 0.012).rotateX(-quarterTurn), x * s, 0.041, z * s, yaw);
  }

  const exitNormal = new THREE.Vector2(0.5, -Math.sqrt(3) / 2);
  const exitRoot = new THREE.Group();
  exitRoot.name = 'keeper-exit-service-light';
  exitRoot.position.set(layout.exit.x - exitNormal.x * 0.27, 0, layout.exit.y - exitNormal.y * 0.27);
  exitRoot.rotation.y = -Math.PI / 6;
  room.add(exitRoot);
  const threshold = kit.batch(exitRoot);
  const exitLens = kit.flat('#73b6a5');
  for (const side of [-1, 1]) {
    threshold.add(mats.iron, shell(0.166, 1.94, 0.155, 0.067), side * 1.01, 0.99, 0.035);
    threshold.add(exitLens, shell(0.042, 1.45, 0.021, 0.02), side * 1.01, 1.01, 0.123);
    for (const y of [0.25, 1.8]) threshold.add(mats.brass, socket(0.038, 0.042, 6), side * 1.01, y, 0.115);
  }
  threshold.add(mats.iron, shell(2.28, 0.215, 0.83, 0.1), 0, 2.12, 0.24);
  threshold.add(exitLens, shell(1.46, 0.027, 0.024, 0.01), 0, 2.082, 0.667);
  threshold.finish();

  if (ceiling) {
    for (const z of [-8.35, -4.53, -0.25, 4.7, 7.75]) {
      const span = (layout.apothem - Math.abs(z * s) / Math.sqrt(3)) - 0.32;
      const at = z * s;
      add(mats.enamel, shell(span * 2, 0.22, 0.23, 0.07), 0, height - 0.127, at);
      add(mats.rubber, shell(span * 1.8, 0.1, 0.12, 0.04), 0, height - 0.254, at);
      for (const side of [-1, 1]) {
        add(darkCopper, hose([[side * (span - 0.04), height - 0.97, at],
          [side * (span - 0.18), height - 0.45, at], [side * (span - 0.46), height - 0.22, at],
          [side * (span - 0.96), height - 0.21, at]], 0.07, 18));
      }
    }
    const fixture = (x: number, z: number, y: number, lens: THREE.Material) => {
      add(mats.rubber, cylinder(0.054, height - y - 0.06), x, (height + y - 0.06) / 2, z);
      add(mats.iron, shell(0.66, 0.37, 0.21, 0.105).rotateX(-quarterTurn), x, y, z);
      add(lens, shell(0.47, 0.213, 0.069, 0.069).rotateX(-quarterTurn), x, y - 0.108, z);
      for (const off of [-0.164, 0, 0.164]) {
        add(mats.iron, shell(0.034, 0.28, 0.061, 0.014).rotateX(-quarterTurn), x + off, y - 0.152, z);
      }
    };
    fixture(nest.x + 2.3 * s, nest.y - 2.1 * s, height - 1.21, amber);
    fixture(nest.x - 2.4 * s, nest.y + 1.65 * s, height - 1.06, kit.flat('#5c7098'));
    fixture(-4.22 * s, -6.9 * s, height - 0.86, amber);
    for (const offset of [-0.18, 0, 0.2]) {
      add(mats.rubber, hose([[-3.4, height - 0.18, 3.17 + offset], [-2.53, height - 0.53, 4.26 + offset],
        [-1.52, height - 0.88, 4.67 + offset], [-0.45, height - 0.59, 4.93 + offset],
        [0.97, height - 0.24, 5.21 + offset]], 0.028, 28));
    }
  }
  parts.finish();

  const key = new THREE.PointLight('#cf8a61', 47, 12, 1.85);
  key.position.set(nest.x + 2.3 * s, height - 1.55, nest.y - 2.1 * s);
  const cold = new THREE.PointLight('#637cbd', 30, 10, 1.8);
  cold.position.set(nest.x - 2.4 * s, height - 1.41, nest.y + 1.65 * s);
  const exitLight = new THREE.PointLight('#75bdab', 18, 8, 1.75);
  exitLight.position.set(layout.exit.x - 0.9, 2.8, layout.exit.y + 1.3);
  const corridor = new THREE.PointLight('#c18143', 26, 9, 1.75);
  corridor.position.set(layout.entry.x + 1.6, 1.4, layout.entry.y + 2.4);
  root.add(key, cold, exitLight, corridor);
  return { key, cold };
}

function buildRoom20(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-20-keeper');
  const models = kit.keep(createKitTracker());
  const layout = keeperLayout(radius);
  const nav = keeperNavigation(layout);
  const { scale } = layout;
  const { key, cold } = buildKeeperLair(kit.group, models, layout, kit.face, wallHeight, CONFIG.world.showCeiling);
  for (const b of layout.blocks) kit.solid(b.x, b.z, b.w, b.d, b.h);
  setZone(ZONE.lair, room.center.x, room.center.z, layout.apothem, 0.66, '#150e15', 0.025);

  const model = createKeeper(kit);
  model.root.name = 'keeper';
  model.root.scale.setScalar(scale);
  kit.group.add(model.root);

  const stone = models.std('#736970', 0.1, 0.8);
  const flyer = models.mesh(kit.group, stone, new THREE.DodecahedronGeometry(0.12));
  const marker = models.mesh(kit.group, models.flat('#7cccba'), new THREE.RingGeometry(0.17, 0.209, 24).rotateX(-Math.PI / 2));
  marker.raycast = () => {};
  const stoneMarks = layout.stones.map(p => beacon(kit.group, p.x, 0.47, p.y, 'take', 0.51));
  const pos = layout.nest.clone();
  const goal = layout.nest.clone();
  const direction = new THREE.Vector2();
  const pawWorld = new THREE.Vector3();
  const mouthWorld = new THREE.Vector3();
  const chargeStart = new THREE.Vector2();
  const chargeEnd = new THREE.Vector2();
  let state: RoomPlayerState | undefined;
  let inside = false;
  let mode: Mode = 'sleep';
  let timer = 0;
  let speed = 0;
  let yaw = Math.PI;
  let foot = 0;
  let stride = 0;
  let breath = 0.36;
  let grateRattle = 0;
  let suspicion = 0;
  let memory = 0;
  let decoy = 0;
  let time = 0;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; elapsed: number; duration: number } | undefined;

  const at = (x: number, y: number, z: number) => new THREE.Vector3(room.center.x + x, y, room.center.z + z);
  const mouth = () => model.mouth.getWorldPosition(mouthWorld);
  const hearSound = (name: DeviceSound, gain: number, origin: THREE.Vector3 | (() => THREE.Vector3) = mouth) =>
    state?.device(name, gain, origin);
  const localPlayer = () => new THREE.Vector2(state!.position.x - room.center.x, state!.position.z - room.center.z);
  const nearExit = (p: THREE.Vector2) => p.distanceTo(layout.exit) < 1.73 * scale;
  const atDoor = (p: THREE.Vector2) => p.distanceTo(layout.exit) < 2.25 || p.distanceTo(layout.entry) < 1.8;
  const hasStone = () => !game.lampOut && game.slots[game.selected] === 'stone';
  const pile = (p: THREE.Vector2) => layout.stones.find(stones => stones.distanceTo(p) < 1.45);
  const bearing = (p: THREE.Vector2) => Math.atan2(p.x - pos.x, p.y - pos.y);
  const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const turn = (target: number, rate: number, dt: number) => {
    yaw += THREE.MathUtils.clamp(angleDiff(target, yaw), -rate * dt, rate * dt);
  };
  const syncPose = (dt: number, pose: KeeperPose) => {
    model.root.position.set(pos.x, 0, pos.y);
    model.root.rotation.y = yaw;
    model.update(dt, pose);
  };
  const enter = (next: Mode, duration = 0) => {
    mode = next;
    timer = duration;
  };
  const reset = () => {
    enter('sleep');
    pos.copy(layout.nest);
    goal.copy(pos);
    yaw = Math.PI;
    memory = suspicion = speed = decoy = stride = grateRattle = 0;
    breath = 0.32;
    flight = undefined;
    marker.visible = flyer.visible = false;
    for (const mark of stoneMarks) mark(0, false);
    syncPose(0, { mode: 'sleep', speed: 0, alert: 0, sniff: 0 });
  };
  reset();

  const aimSpot = (me: THREE.Vector2) => {
    const ray = state!.aim();
    const hit = new THREE.Vector2(ray.direction.x, ray.direction.z).setLength(THROW_RANGE).add(me);
    if (ray.direction.y < -0.055) {
      const t = -ray.origin.y / ray.direction.y;
      hit.set(ray.origin.x + ray.direction.x * t - room.center.x, ray.origin.z + ray.direction.z * t - room.center.z);
    }
    hit.sub(me).clampLength(0, THROW_RANGE).add(me);
    return nav.stone(me, hit);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!state || state.roomId !== room.id || state.mauled || mode === 'impact' ||
        e.repeat || !matchesAction(e, 'interact') || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    const me = localPlayer();
    if (atDoor(me)) return;
    if (hasStone() && !flight) {
      const target = aimSpot(me);
      const from = new THREE.Vector3(me.x, state.position.y + 1.32, me.y);
      const to = new THREE.Vector3(target.x, 0.08, target.y);
      flight = { from, to, elapsed: 0, duration: 0.28 + from.distanceTo(to) * 0.057 };
      game.slots[game.selected] = null;
      state.act('throw');
      return;
    }
    if (!pile(me) || game.slots.includes('stone')) return;
    const slot = game.slots.indexOf(null);
    if (slot < 0) {
      state.act('deny');
      showNotice('Envanter dolu');
      return;
    }
    game.slots[slot] = 'stone';
    game.selected = slot;
    game.lampOut = false;
    state.act('reach');
  };
  window.addEventListener('keydown', onKey);

  const investigate = (p: THREE.Vector2, thrown: boolean) => {
    goal.copy(nav.target(p));
    memory = thrown ? 4 : 2.05;
    if (!thrown && (mode === 'listen' || mode === 'stalk')) return;
    hearSound('keeperListen', 0.47);
    enter('listen', LISTEN);
  };
  const updateStone = (dt: number) => {
    if (!flight) return;
    flight.elapsed += dt;
    const t = Math.min(1, flight.elapsed / flight.duration);
    flyer.visible = true;
    flyer.position.lerpVectors(flight.from, flight.to, t);
    flyer.position.y += Math.sin(Math.PI * t) * 0.85;
    flyer.rotation.x += 13 * dt;
    if (t < 1) return;
    const { x, z } = flight.to;
    flight = undefined;
    flyer.visible = false;
    hearSound('stone', 0.95, at(x, 0.09, z));
    if (mode === 'coil' || mode === 'lunge' || mode === 'recover') return;
    decoy = 5.2;
    suspicion = 0;
    investigate(new THREE.Vector2(x, z), true);
  };
  const sampleNoise = (me: THREE.Vector2, dt: number) => {
    if (!state) return;
    let level: number = state.impact ? 4 : state.noise;
    const grating = state.position.y < 0.18 && level > 0 && layout.grates.some(g =>
      Math.abs(g.x - me.x) < g.w / 2 && Math.abs(g.z - me.y) < g.d / 2);
    grateRattle = Math.max(0, grateRattle - dt);
    if (grating) {
      level = Math.max(level, state.crouched ? 2 : 3);
      if (grateRattle === 0) {
        grateRattle = state.crouched ? 0.63 : 0.34;
        hearSound('keeperClaw', state.crouched ? 0.2 : 0.52, at(me.x, 0.04, me.y));
      }
    }
    if (decoy > 0 || nearExit(me) || mode === 'coil' || mode === 'lunge' || mode === 'recover') return;
    const distance = me.distanceTo(pos);
    const concealed = nav.occluded(pos, me);
    const audible = distance < HEARING[level] * (concealed ? 0.47 : 1) * scale;
    const close = !concealed && distance < 1.86 * scale;
    suspicion = THREE.MathUtils.clamp(suspicion + (close ? 4.8 : audible ? NOTICE[level] : -2.9) * dt, 0, 1);
    if (suspicion < 1 && !(audible && (mode === 'stalk' || mode === 'listen'))) return;
    if (audible || close) investigate(me, false);
  };

  const walk = (dt: number, velocity: number) => {
    const via = nav.waypoint(pos, goal);
    direction.copy(via).sub(pos);
    const gap = direction.length();
    if (gap < 0.04) {
      speed = 0;
      return;
    }
    direction.multiplyScalar(1 / gap);
    const facing = Math.atan2(direction.x, direction.y);
    turn(facing, 7.1, dt);
    const aligned = Math.max(0, Math.cos(angleDiff(facing, yaw)));
    speed = THREE.MathUtils.damp(speed, velocity * aligned, 7.5, dt);
    const step = Math.min(gap, speed * dt);
    pos.addScaledVector(direction, step);
    stride += step;
    if (stride < (velocity > 3 ? 0.83 : 0.68) * scale) return;
    stride = 0;
    const paw = model.legs[foot++ % model.legs.length].paw;
    paw.getWorldPosition(pawWorld);
    hearSound('keeperPaw', velocity > 3 ? 0.51 : 0.32, pawWorld.clone().setY(0.09));
  };
  const coilAt = (me: THREE.Vector2) => {
    if (nav.occluded(pos, me)) return false;
    direction.copy(me).sub(pos).normalize();
    const wanted = Math.min(5.8 * scale, pos.distanceTo(me) + 0.38 * scale);
    chargeStart.copy(pos);
    chargeEnd.copy(nav.charge(pos, pos.clone().addScaledVector(direction, wanted)));
    if (chargeEnd.distanceTo(pos) < 0.68 * scale) return false;
    speed = 0;
    enter('coil', COIL);
    hearSound('keeperClaw', 0.46, at(pos.x, 0.1, pos.y));
    return true;
  };
  const contact = (me: THREE.Vector2, from: THREE.Vector2) => {
    if (!state || state.mauled || state.previewTime !== undefined || (__LOCAL__ && tools.ghostActive) ||
        state.position.y > 1.15 || nearExit(me) || nav.occluded(pos, me)) return false;
    direction.copy(chargeEnd).sub(chargeStart).normalize();
    const dx = me.x - pos.x, dz = me.y - pos.y;
    const forward = direction.x * dx + direction.y * dz;
    const across = direction.x * dz - direction.y * dx;
    return forward >= -from.distanceTo(pos) - 0.15 && forward < 1.55 * scale && Math.abs(across) < 0.86 * scale;
  };
  const attack = (me: THREE.Vector2) => {
    if (!state) return;
    enter('impact');
    speed = 0;
    flight = undefined;
    flyer.visible = marker.visible = false;
    hearSound('keeperImpact', 1.02, at(me.x, 0.52, me.y));
    syncPose(0, { mode: 'impact', speed: 0, alert: 1, sniff: 0 });
    state.maul({
      yaw: Math.atan2(pos.x - me.x, pos.y - me.y),
      pose: (t, dt) => syncPose(dt, { mode: 'impact', speed: 0, alert: 1, sniff: 0, phase: Math.min(1, t / 0.8) }),
      end: reset,
    });
  };

  const tick = (dt: number, me: THREE.Vector2): KeeperPose => {
    timer = Math.max(0, timer - dt);
    memory = Math.max(0, memory - dt);
    decoy = Math.max(0, decoy - dt);
    const distance = pos.distanceTo(me);
    const look = bearing(goal);
    if (mode === 'sleep') {
      breath -= dt;
      if (breath <= 0) {
        hearSound('keeperSleep', 0.46);
        breath = 2.6 + Math.random() * 0.62;
      }
    } else if (mode === 'listen') {
      turn(look, 2.75, dt);
      if (timer === 0) enter('stalk');
    } else if (mode === 'stalk') {
      if (!decoy && !nearExit(me) && memory > 0.25 && distance > 0.45 * scale && distance < 6.4 * scale &&
          Math.abs(angleDiff(bearing(me), look)) < 0.52 && coilAt(me)) {
        return { mode: 'coil', speed: 0, phase: 0, alert: 1, sniff: 0 };
      }
      if (pos.distanceTo(goal) < 0.24 || memory === 0) {
        speed = 0;
        enter('search', decoy ? 2.4 : 1.25);
      } else walk(dt, decoy ? 4.3 : 4.05);
    } else if (mode === 'search') {
      turn(look + Math.sin(time * 2.8) * 0.68, 1.6, dt);
      if (timer === 0) {
        goal.copy(layout.nest);
        enter('return');
      }
    } else if (mode === 'return') {
      walk(dt, 1.7);
      if (pos.distanceTo(goal) < 0.24) {
        speed = 0;
        suspicion = 0;
        enter('sleep');
      }
    } else if (mode === 'coil') {
      turn(bearing(chargeEnd), 7, dt);
      if (timer === 0) {
        enter('lunge', LEAP);
        hearSound('keeperCharge', 1);
      } else return { mode, speed: 0, alert: 1, sniff: 0, phase: 1 - timer / COIL };
    } else if (mode === 'lunge') {
      const phase = 1 - timer / LEAP;
      const previous = pos.clone();
      const travel = phase * phase * (2 - phase);
      pos.lerpVectors(chargeStart, chargeEnd, travel);
      speed = pos.distanceTo(previous) / Math.max(dt, 1e-6);
      if (contact(me, previous)) {
        attack(me);
        return { mode: 'impact', speed: 0, alert: 1, sniff: 0 };
      }
      if (timer > 0) return { mode, speed, alert: 1, sniff: 0, phase };
      speed = 0;
      hearSound('keeperImpact', 0.69, at(pos.x, 0.09, pos.y));
      hearSound('keeperRecover', 0.49);
      enter('recover', RECOVER);
    } else if (mode === 'recover') {
      if (timer > 0) return { mode, speed: 0, alert: 0.75, sniff: 0, phase: 1 - timer / RECOVER };
      enter('search', 1.15);
      suspicion = 0;
      memory = 0;
    }
    return {
      mode: mode === 'return' ? 'stalk' : mode,
      speed,
      alert: mode === 'sleep' ? 0 : 0.85,
      sniff: mode === 'search' || mode === 'listen' ? 1 : 0,
      turn: THREE.MathUtils.clamp(angleDiff(look, yaw) / 0.9, -1, 1),
    };
  };

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: () => {
      if (!state || state.roomId !== room.id || state.mauled || mode === 'impact') return null;
      const me = localPlayer();
      if (atDoor(me)) return null;
      if (hasStone() && !flight) return { title: 'Taşı fırlat', at: at(marker.position.x, 0.44, marker.position.z), ready: true };
      const p = !game.slots.includes('stone') && pile(me);
      return p ? { title: 'Taş al', at: at(p.x, 0.47, p.y), ready: true } : null;
    },
    update: (dt, _uv, player) => {
      state = player;
      const here = player.roomId === room.id;
      time += dt;
      if (!here) {
        if (inside) {
          hearSound('keeperListen', 0);
          reset();
        }
        inside = false;
        syncPose(dt, { mode: 'sleep', speed: 0, alert: 0, sniff: 0 });
        return;
      }
      inside = true;
      if (mode === 'impact') return;
      const me = localPlayer();
      const carrying = hasStone();
      stoneMarks.forEach(mark => mark(dt, !game.slots.includes('stone')));
      marker.visible = carrying && !flight && !atDoor(me);
      if (marker.visible) {
        const aim = aimSpot(me);
        marker.position.set(aim.x, 0.061, aim.y);
      }
      updateStone(dt);
      sampleNoise(me, dt);
      syncPose(dt, tick(dt, me));
      key.intensity = 47 + Math.sin(time * 1.6) * 2.2;
      cold.intensity = 30 + Math.sin(time * 0.51) * 1.6;
    },
    dispose: () => {
      hearSound('keeperListen', 0);
      window.removeEventListener('keydown', onKey);
      setZone(ZONE.lair, 0, 0, 0, 1, '#000000', 0);
      kit.dispose();
    },
  };
}

export const room20: RoomModule = { id: 20, unlitCeiling: true, build: buildRoom20 };
