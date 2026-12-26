import * as THREE from 'three';
import type { Prompt } from '../UI/Hud';
import type { Gesture } from '../Player/Character';
import { type RoomFocusSpec, type RoomState, ROOM_FOCUS } from '../Core/World';

export type RoomSurface = 'floor' | 'water' | 'wood' | 'metal';

export type RoomUvState = {
  active: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
};

export type NoiseLevel = 0 | 1 | 2 | 3 | 4;

export type DeviceSound = 'lever' | 'panel' | 'hatch' | 'spark' | 'valve' | 'key' | 'correct' | 'wrong' | 'reveal'
  | 'alarm' | 'scratch' | 'growl' | 'breath' | 'sniff' | 'chain' | 'stone' | 'crunch' | 'slam' | 'shutter' | 'cricket' | 'windChime' | 'chestOpen' | 'chestClose' | 'itemPut' | 'itemTake';

export type RestSpot = { sit?: boolean; x: number; y: number; z: number; yaw: number; exitX: number; exitZ: number };

export type Maul = {
  cx: number;
  cz: number;
  apothem: number;
  yaw: number;
  pose: (t: number, dt: number) => void;
  mouth: () => THREE.Vector3;
  end: () => void;
};

export type RoomPlayerState = {
  roomId: number;
  noise: NoiseLevel;
  impact: boolean;
  position: THREE.Vector3;
  yaw: number;
  die: () => void;
  maul: (attack: Maul) => void;
  levitate: (height: number) => void;
  push: (x: number, z: number) => void;
  electrocute: (time: number) => void;
  fire: (level: number) => void;
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  locate: (name: 'pulse' | 'flee', gain: number, pan: number, rate?: number) => void;
  act: (name: Gesture) => void;
  device: (name: DeviceSound, gain: number, pan?: number) => void;
  station: (x: number, z: number, faceX: number, faceZ: number, time: number) => void;
  aim: () => THREE.Ray;
  rest: (spot: RestSpot | null) => void;
  resting: () => boolean;
  hold: (prop: THREE.Object3D | null) => void;
  breeze: (level: number) => void;
  face?: (x: number, z: number) => void;
  teleport: (roomId: number) => void;
  anomaly: (stage: number, level: number) => void;
  mechanical: (name: 'doorOpen' | 'doorClose' | 'standDown') => void;
};

export type Box = {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  rot?: number;
  pit?: number;
};

export type RoomRuntime = {
  group: THREE.Group;
  obstacles: Box[];
  ladders?: Ladder[];
  prompt?: () => Prompt | null;
  focus: RoomFocusSpec;
  surface?: RoomSurface;
  update?: (dt: number, uv: RoomUvState, player: RoomPlayerState) => void;
  dispose: () => void;
};

export type RoomFactory = (room: RoomState, radius: number, wallHeight: number) => RoomRuntime;

export type RoomModule = {
  id: number;
  build: RoomFactory;
  floor?: { color: string; hole: { x: number; z: number; w: number; d: number } };
  openSky?: boolean;
  unlitCeiling?: boolean;
  always?: boolean;
};

export const PANEL_SLIDE_TIME = 0.6;
export const PANEL_HOLD = 2.5;
export const PANEL_REACH = 2.2;
export const PANEL_CLEAR = 1.4;

export const LASER_ON = 1.2;
export const LASER_PERIOD = 3.0;
export const LASER_WARN = 0.4;
export const LASER_HEIGHTS = [0.35, 1.0, 1.7] as const;

export function panelOffset(progress: number, slide: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return slide * p * p * (3 - 2 * p);
}

export function laserOn(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle < LASER_ON;
}

export function laserWarning(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle >= LASER_PERIOD - LASER_WARN;
}

export type Oriented = {
  x: number;
  z: number;
  w: number;
  d: number;
  rot?: number;
};

export function toLocal(b: Oriented, x: number, z: number): { lx: number; lz: number } {
  const rot = b.rot ?? 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = x - b.x;
  const dz = z - b.z;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

export function orientedTouches(b: Oriented, x: number, z: number, radius: number): boolean {
  const { lx, lz } = toLocal(b, x, z);
  const dx = Math.max(Math.abs(lx) - b.w / 2, 0);
  const dz = Math.max(Math.abs(lz) - b.d / 2, 0);
  return dx * dx + dz * dz < radius * radius;
}

export function orientedPush(
  b: Oriented,
  x: number,
  z: number,
  radius: number,
): { x: number; z: number } | null {
  const rot = b.rot ?? 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const { lx, lz } = toLocal(b, x, z);
  const hx = b.w / 2;
  const hz = b.d / 2;
  const cx = Math.min(hx, Math.max(-hx, lx));
  const cz = Math.min(hz, Math.max(-hz, lz));
  const ex = lx - cx;
  const ez = lz - cz;
  const dist = Math.hypot(ex, ez);
  let px: number;
  let pz: number;
  if (dist > 0) {
    if (dist >= radius) return null;
    const k = (radius - dist) / dist;
    px = ex * k;
    pz = ez * k;
  } else {
    if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
      px = (Math.sign(lx) || 1) * (hx + radius) - lx;
      pz = 0;
    } else {
      px = 0;
      pz = (Math.sign(lz) || 1) * (hz + radius) - lz;
    }
  }
  return { x: px * c + pz * s, z: -px * s + pz * c };
}

export const ZONE = { dust: 0, boiler: 1, drift: 2, scratch: 3, sky: 4, lair: 5, poison: 6 } as const;
const COUNT = 7;

const area = new Float32Array(COUNT * 4);
const haze = new Float32Array(COUNT * 4);

export function setZone(
  slot: number, x: number, z: number, apothem: number, light: number, color: string, density: number,
): void {
  const n = parseInt(color.slice(1), 16);
  area.set([x, z, apothem, light], slot * 4);
  haze.set([(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, density], slot * 4);
}

for (const shader of Object.values(THREE.ShaderLib)) {
  Object.assign(shader.uniforms, { zoneArea: { value: area }, zoneHaze: { value: haze } });
}

const chunk = THREE.ShaderChunk;
chunk.fog_pars_vertex += `
#ifdef USE_FOG
  varying vec3 vZonePos;
  varying vec3 vZoneEye;
#endif`;
chunk.fog_vertex += `
#ifdef USE_FOG
  mat4 zoneWorld = inverse(viewMatrix);
  vZonePos = (zoneWorld * mvPosition).xyz;
  vZoneEye = zoneWorld[3].xyz;
#endif`;
chunk.fog_pars_fragment += `
#ifdef USE_FOG
  varying vec3 vZonePos;
  varying vec3 vZoneEye;
  uniform vec4 zoneArea[${COUNT}];
  uniform vec4 zoneHaze[${COUNT}];
#endif`;
chunk.fog_fragment += `
#ifdef USE_FOG
  for (int i = 0; i < ${COUNT}; i++) {
    vec4 a = zoneArea[i];
    if (a.z <= 0.0) continue;
    vec2 from = vZoneEye.xz - a.xy;
    vec2 to = vZonePos.xz - a.xy;
    vec2 ray = to - from;
    float t0 = 0.0;
    float t1 = 1.0;
    float edge = -a.z;
    for (int k = 0; k < 3; k++) {
      float angle = float(k) * 1.0471976;
      vec2 n = vec2(cos(angle), sin(angle));
      float o = dot(from, n);
      float d = dot(ray, n);
      if (abs(d) < 0.0001) d = 0.0001;
      float p = (-a.z - o) / d;
      float q = (a.z - o) / d;
      t0 = max(t0, min(p, q));
      t1 = min(t1, max(p, q));
      edge = max(edge, abs(dot(to, n)) - a.z);
    }
    if (edge < -0.02) gl_FragColor.rgb *= a.w;
    float len = max(t1 - t0, 0.0) * distance(vZoneEye, vZonePos) * zoneHaze[i].w;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, zoneHaze[i].rgb, 1.0 - exp(-len * len));
  }
#endif`;

export type Point = { x: number; y: number; z: number };

export type Ladder = {
  x: number;
  z: number;
  yaw: number;
  top: number;
  exitX: number;
  exitZ: number;
  active: boolean;
};

export const LADDER_PART = 0.65;
const TOP_OUT = 1.2;
const REACH = 0.8;

export function findLadder(p: Point, ladders: readonly Ladder[]): Ladder | null {
  return ladders.find((l) => l.active && p.y < 0.3 && Math.hypot(p.x - l.x, p.z - l.z) < REACH) ?? null;
}

export const ladderTime = (l: Ladder): number => 0.9 + l.top * 0.55;

const smooth = (v: number): number => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function ladderPath(t: number, from: Point, l: Ladder): Point {
  const hand = l.top - TOP_OUT;
  if (t < LADDER_PART) {
    const snap = smooth(t / 0.12);
    return { x: mix(from.x, l.x, snap), y: mix(from.y, hand, t / LADDER_PART), z: mix(from.z, l.z, snap) };
  }
  const u = (t - LADDER_PART) / (1 - LADDER_PART);
  const forward = smooth((u - 0.4) / 0.6);
  return { x: mix(l.x, l.exitX, forward), y: mix(hand, l.top, smooth(u / 0.65)), z: mix(l.z, l.exitZ, forward) };
}

const STAND = 0.4;
const STEP_IN = 0.55;

export type LadderSpec = {
  x: number;
  z: number;
  rot: number;
  height: number;
};

export function createLadder(
  spec: LadderSpec,
  rail: THREE.Material,
  rung: THREE.Material,
): { mesh: THREE.Group; ladder: Ladder } {
  const mesh = new THREE.Group();
  const add = (w: number, h: number, d: number, mat: THREE.Material, y: number, z: number): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(0.02, y, z);
    m.castShadow = true;
    mesh.add(m);
  };
  for (let y = 0.25; y < spec.height - 0.05; y += 0.3) add(0.14, 0.06, 0.8, rung, y, 0);
  for (const z of [-0.45, 0.45]) add(0.1, spec.height + 0.5, 0.07, rail, (spec.height + 0.5) / 2, z);

  const nx = Math.cos(spec.rot);
  const nz = -Math.sin(spec.rot);
  const ladder: Ladder = {
    x: spec.x + nx * STAND,
    z: spec.z + nz * STAND,
    yaw: Math.atan2(-nx, -nz),
    top: spec.height,
    exitX: spec.x - nx * STEP_IN,
    exitZ: spec.z - nz * STEP_IN,
    active: false,
  };
  return { mesh, ladder };
}

export type RoomBuildContext = {
  room: RoomState;
  radius: number;
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  obstacles: Box[];
};

export function createIsolatedGroup(room: RoomState, radius: number): RoomBuildContext {
  const group = new THREE.Group();
  group.name = `room-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  return { room, radius, group, geometries: [], materials: [], obstacles: [] };
}

export function addRing(
  ctx: RoomBuildContext,
  inner: number,
  outer: number,
  y: number,
  params: THREE.MeshStandardMaterialParameters,
): THREE.Mesh {
  const geo = new THREE.RingGeometry(inner, outer, 6);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial(params);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  ctx.group.add(mesh);
  ctx.geometries.push(geo);
  ctx.materials.push(mat);
  return mesh;
}

export function finalizeTheme(ctx: RoomBuildContext, surface?: RoomSurface): RoomRuntime {
  const focus = ROOM_FOCUS[ctx.room.id] ?? {
    roomId: ctx.room.id,
    focalLabel: ctx.room.label,
    focalOffset: [0, 0.05, 0] as [number, number, number],
    focalYaw: 0,
    interactRadius: 0,
    decisionKey: 'none' as const,
  };
  return {
    group: ctx.group,
    obstacles: ctx.obstacles,
    surface,
    focus,
    dispose: () => {
      ctx.geometries.forEach((g) => g.dispose());
      ctx.materials.forEach((m) => m.dispose());
    },
  };
}

export function createRoomKit(room: RoomState, radius: number, name: string) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(room.center.x, 0, room.center.z);
  const trash: Array<{ dispose: () => void }> = [];
  const obstacles: Box[] = [];

  const keep = <T extends { dispose: () => void }>(item: T): T => {
    trash.push(item);
    return item;
  };
  const mat = (color: string, roughness = 0.85, metalness = 0.05, glow = 0) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: color, emissiveIntensity: glow }));
  const light = (color: string, opacity = 1, fog = false) =>
    keep(new THREE.MeshBasicMaterial({ color, fog, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
  const add = <M extends THREE.Material>(
    geo: THREE.BufferGeometry, material: M, x: number, y: number, z: number, parent: THREE.Object3D = group,
  ): THREE.Mesh<THREE.BufferGeometry, M> => {
    const mesh = new THREE.Mesh(keep(geo), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const solid = (x: number, z: number, w: number, d: number, h: number): void => {
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0: 0, y1: h });
  };
  const decal = (
    w: number, h: number, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  ): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * 160);
    canvas.height = Math.round(h * 160);
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx, canvas.width, canvas.height);
    const map = keep(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    const material = keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    const geo = keep(new THREE.PlaneGeometry(w, h));
    const mesh = new THREE.Mesh(geo, material);
    group.add(mesh);
    return mesh;
  };

  return {
    group,
    obstacles,
    face: (radius * Math.sqrt(3)) / 2 - 0.16,
    apothem: (radius * Math.sqrt(3)) / 2,
    keep,
    mat,
    light,
    add,
    solid,
    decal,
    dispose: () => trash.forEach((t) => t.dispose()),
  };
}

export type Use = { title: string; needs?: Array<{ label: string; met: boolean }>; run?: () => void };

export function createUse(room: RoomState, x: number, z: number, state: (player: RoomPlayerState) => Use | null, deviceX = x, deviceZ = z) {
  const at = new THREE.Vector3(room.center.x + x, 1.7, room.center.z + z);
  const sign = new THREE.Vector3(room.center.x + deviceX, 1.6, room.center.z + deviceZ);
  let player: RoomPlayerState | null = null;
  const current = (): Use | null => {
    if (!player || player.roomId !== room.id) return null;
    if (Math.hypot(player.position.x - at.x, player.position.z - at.z) > 2.4) return null;
    return state(player);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyE' || e.repeat || (e.target as HTMLInputElement).type === 'text') return;
    current()?.run?.();
  };
  window.addEventListener('keydown', onKey);
  return {
    at,
    follow(next: RoomPlayerState): void {
      player = next;
    },
    prompt() {
      const use = current();
      return use ? { title: use.title, at: sign, ready: !!use.run, needs: use.needs } : null;
    },
    dispose: () => window.removeEventListener('keydown', onKey),
  };
}

export type SurfaceKind = 'plate' | 'stone' | 'wood' | 'hazard' | 'paper';

type Kit = { keep: <T extends { dispose: () => void }>(item: T) => T };

function paintSurface(ctx: CanvasRenderingContext2D, kind: SurfaceKind, color: string): void {
  const S = 256;
  const shade = (a: number, light = false) => (light ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`);
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, w, h);
  };
  rect(0, 0, S, S, color);
  for (let i = 0; i < 2600; i++) rect(Math.random() * S, Math.random() * S, 2, 2, shade(Math.random() * 0.18, i % 3 === 0));
  if (kind === 'plate') {
    for (const at of [0, 128]) {
      rect(at, 0, 3, S, shade(0.45));
      rect(0, at, S, 3, shade(0.45));
      rect(at + 3, 0, 2, S, shade(0.14, true));
      rect(0, at + 3, S, 2, shade(0.14, true));
    }
    for (const x of [16, 112, 144, 240]) for (const y of [16, 112, 144, 240]) {
      rect(x - 4, y - 4, 8, 8, shade(0.4));
      rect(x - 3, y - 3, 4, 4, shade(0.3, true));
    }
  } else if (kind === 'stone') {
    for (let row = 0; row < 4; row++) {
      rect(0, row * 64, S, 4, shade(0.45));
      for (let x = row % 2 ? 40 : 0; x < S; x += 96) rect(x, row * 64, 4, 64, shade(0.45));
    }
  } else if (kind === 'wood') {
    for (let y = 0; y < S; y += 42) rect(0, y, S, 3, shade(0.5));
    for (let i = 0; i < 140; i++) rect(Math.random() * S, Math.random() * S, 30 + Math.random() * 90, 1.5, shade(0.22, i % 4 === 0));
  } else if (kind === 'hazard') {
    ctx.fillStyle = '#d99a1b';
    for (let x = -S; x < S; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 32, 0);
      ctx.lineTo(x + 32 + S, S);
      ctx.lineTo(x + S, S);
      ctx.fill();
    }
  } else {
    for (let i = 0; i < 40; i++) rect(Math.random() * S, Math.random() * S, Math.random() * 40, Math.random() * 6, shade(0.07));
  }
}

export function createSurface(kit: Kit, kind: SurfaceKind, color: string, repeat = 1, roughness = 0.8, metalness = 0.1) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) paintSurface(ctx, kind, color);
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 4;
  return kit.keep(new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness, metalness }));
}

export function addFloorPlate(
  group: THREE.Group, kit: Kit, radius: number, material: THREE.Material,
): void {
  const geo = kit.keep(new THREE.CircleGeometry(radius * 0.6, 6, Math.PI / 6).rotateX(-Math.PI / 2));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = 0.004;
  mesh.receiveShadow = true;
  group.add(mesh);
}

export function panFrom(yaw: number, dx: number, dz: number): number {
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return 0;
  return ((-Math.cos(yaw) * dx + Math.sin(yaw) * dz) / dist) * Math.min(1, dist / 2);
}

export function drawClaws(sets: number, alpha = 1) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
    for (let set = 0; set < sets; set++) {
      const length = h * (0.4 + Math.random() * 0.35);
      const tilt = (Math.random() - 0.5) * 1.1;
      const bend = (Math.random() - 0.5) * 40;
      ctx.save();
      ctx.translate(w * (0.2 + Math.random() * 0.6), h * 0.5 + (Math.random() - 0.5) * (h - length));
      ctx.rotate(tilt);
      const count = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        const x = (i - count / 2) * (17 + Math.random() * 6);
        const reach = length * (0.65 + Math.random() * 0.35);
        const top = -length / 2 + Math.random() * 26;
        const left: Array<[number, number]> = [];
        const right: Array<[number, number]> = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          const px = x + Math.sin(t * Math.PI) * bend + (Math.random() - 0.5) * 3;
          const half = Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.08)) * (1 - t * 0.6) * 5.5;
          left.push([px - half, top + t * reach]);
          right.push([px + half, top + t * reach]);
        }
        const trace = (points: Array<[number, number]>): void => points.forEach(([a, c]) => ctx.lineTo(a, c));
        ctx.fillStyle = `rgba(5,3,5,${0.92 * alpha})`;
        ctx.beginPath();
        trace(left);
        trace(right.slice().reverse());
        ctx.fill();
        ctx.strokeStyle = `rgba(225,208,188,${0.55 * alpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        trace(right);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
}
