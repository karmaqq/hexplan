import type { SoundName, SoundOrigin } from '../Core/Audio';
import { matchesAction } from '../Player/Controller';
import { type DeathCause, type DeathImpact, DoorSystem, type Opening } from '../Core/Rules';
import * as THREE from 'three';
import { cursorMode, type Prompt } from '../UI/UI';
import type { Gesture } from '../Player/Character';
import { CONFIG, type RoomState, edgeAllowsPass, type WorldState, POOL_ROOMS, poolRadius, type EdgeMode, driftNumber, driftPlate, ROOM_DEFS, game } from '../Core/World';
import { architectureKit, createRoomFloor, dressRoom, roomAccent, RoomView } from './RoomGeometry';
import { createFrequencyDoor } from './RoomModels';
import { foundationRooms } from './RoomsFoundation';
import { hazardRooms } from './RoomsHazards';
import { mechanismRooms } from './RoomsMechanisms';
import { DOME_RADIUS, lightRooms, storyRooms } from './RoomsFinale';
import { chestRooms } from './RoomsChests';

export type RoomUvState = {
  active: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
};

export type NoiseLevel = 0 | 1 | 2 | 3 | 4;

export type DeviceSound = 'glassCrack' | 'shatter' | 'lever' | 'crush' | 'dig' | 'tinnitus' | 'panel' | 'hatch' | 'spark' | 'valve' | 'key' | 'correct' | 'wrong' | 'reveal'
  | 'alarm' | 'heartbeat' | 'hiss' | 'creak' | 'fuseIn' | 'breaker' | 'powerUp' | 'bubble' | 'sizzle' | 'sealHum' | 'embers' | 'roar' | 'scratch' | 'growl' | 'breath' | 'sniff' | 'chain' | 'stone' | 'crunch' | 'slam' | 'shutter' | 'cricket' | 'windChime' | 'chomp' | 'splash' | 'chestOpen' | 'chestClose' | 'itemPut' | 'itemTake' | 'clank' | 'unlatch'
  | Extract<SoundName, `keeper${string}` | `death${string}`>;

export type RestSpot = { sit?: boolean; x: number; y: number; z: number; yaw: number; exitX: number; exitZ: number };

export type Maul = {
  yaw: number;
  mouth: () => THREE.Vector3;
  pose: (t: number, dt: number) => void;
  end: () => void;
};

export type RoomPlayerState = {
  previewTime?: number;
  body: () => THREE.Object3D;
  stand?: () => void;
  collectSeal: () => void;
  grip?: () => THREE.Vector3;
  mauled?: boolean;
  roomId: number;
  noise: NoiseLevel;
  crouched?: boolean;
  running?: boolean;
  impact: boolean;
  airborne?: boolean;
  position: THREE.Vector3;
  yaw: number;
  die: (cause: DeathCause, impact?: DeathImpact) => void;
  cutLoose: (blade: THREE.Object3D, before: number, after: number) => void;
  maul: (attack: Maul) => void;
  levitate: (height: number) => void;
  push: (x: number, z: number) => void;
  electrocute: (time: number, origin?: THREE.Vector3) => void;
  fire: (level: number) => void;
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  locate: (name: 'pulse' | 'flee', gain: number, at: number | SoundOrigin, rate?: number) => void;
  act: (name: Gesture) => void;
  device: (name: DeviceSound, gain: number, at?: number | SoundOrigin) => void;
  usingStation: () => boolean;
  station(x: number, z: number, faceX: number, faceZ: number, time: number, arrive?: () => void, floorOnly?: boolean): void;
  melt(amount: number): void;
  aim: () => THREE.Ray;
  rest: (spot: RestSpot | null) => void;
  resting: () => boolean;
  hold: (prop: THREE.Object3D | null) => void;
  breeze: (level: number) => void;
  face?: (x: number, z: number) => void;
  teleport: (roomId: number, offset?: { x: number; z: number }) => void;
  rift?: (roomId: number, drop: boolean) => boolean;
  passageView?: (active: boolean) => void;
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
  pitInset?: number;
  shape?: import('./RoomGeometry').ConvexCollider;
};

export type RoomRuntime = {
  group: THREE.Group;
  obstacles: Box[];
  ladders?: Ladder[];
  prompt?: () => Prompt | null;
  update?: (dt: number, uv: RoomUvState, player: RoomPlayerState) => void;
  dispose: () => void;
};

export type RoomFactory = (room: RoomState, radius: number, wallHeight: number) => RoomRuntime;

export type RoomModule = {
  id: number;
  build: RoomFactory;
  floor?: { color: string; hole: { x: number; z: number; w: number; d: number } };
  openSky?: boolean;
  exteriorOpening?: (apothem: number) => { angle: number; offset: number; width: number };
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
export const LASER_HEIGHTS = [0.43, 1.01, 1.59] as const;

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

export const FRAME_W = 0.12;
export const CAP_H = 0.12;

export function doorOpening(radius: number) {
  const w = CONFIG.world;
  const width = Math.min(w.doorWidth, radius - w.wallThickness * 0.9 - 0.2);
  const top = Math.min(w.doorHeight, w.wallHeight - CAP_H);
  return { width, top, inner: width - FRAME_W * 2, clear: top - FRAME_W };
}

export const ZONE = { dust: 0, boiler: 1, drift: 2, scratch: 3, sky: 4, lair: 5, poison: 6, cell: 7 } as const;
const COUNT = 8;

const airTop = { value: CONFIG.world.wallHeight };
const area = new Float32Array(COUNT * 4);
const haze = new Float32Array(COUNT * 4);

export function setZone(
  slot: number, x: number, z: number, apothem: number, light: number, color: string, density: number,
): void {
  const n = parseInt(color.slice(1), 16);
  airTop.value = CONFIG.world.wallHeight;
  area.set([x, z, apothem, 1 - (1 - light) * CONFIG.world.zoneDimming], slot * 4);
  haze.set([(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, density * CONFIG.world.zoneDensity], slot * 4);
}

export function suspendRoomAir(): () => void {
  const previous = area.slice();
  area.fill(0);
  return () => area.set(previous);
}

for (const shader of Object.values(THREE.ShaderLib)) {
  Object.assign(shader.uniforms, { airTop, zoneArea: { value: area }, zoneHaze: { value: haze } });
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
  uniform float airTop;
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
    float eye = -a.z;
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
      eye = max(eye, abs(o) - a.z);
    }
    if (i == ${ZONE.dust} && eye <= 0.0) {
      t0 = 0.0;
      t1 = 1.0;
    }
    float dy = vZonePos.y - vZoneEye.y;
    if (abs(dy) < 0.00001) {
      if (vZoneEye.y > airTop) continue;
    } else {
      float cut = (airTop - vZoneEye.y) / dy;
      if (dy > 0.0) t1 = min(t1, cut);
      else t0 = max(t0, cut);
    }
    float ceilingMask = 1.0 - smoothstep(airTop + 0.005, airTop + 0.035, vZonePos.y);
    float wallMask = 1.0 - smoothstep(-0.04, 0.0, edge);
    gl_FragColor.rgb *= mix(1.0, a.w, ceilingMask * wallMask);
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
  base?: number;
  exitX: number;
  exitZ: number;
  active: boolean;
};

export const LADDER_PART = 0.65;
const TOP_OUT = 1.2;
const REACH = 0.8;

export function findLadder(p: Point, ladders: readonly Ladder[]): Ladder | null {
  return ladders.find((l) => l.active && p.y < (l.base === undefined ? 0.3 : l.base + 1.4) && Math.hypot(p.x - l.x, p.z - l.z) < REACH) ?? null;
}

export const ladderTime = (l: Ladder): number => 0.9 + (l.top - (l.base ?? 0)) * 0.55;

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
  const forward = smooth((u - 0.62) / 0.38);
  return { x: mix(l.x, l.exitX, forward), y: mix(hand, l.top, smooth(u / 0.6)), z: mix(l.z, l.exitZ, forward) };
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

export function finalizeTheme(ctx: RoomBuildContext): RoomRuntime {
  return {
    group: ctx.group,
    obstacles: ctx.obstacles,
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
    const size = geo instanceof THREE.BoxGeometry ? geo.parameters : null;
    mesh.castShadow = !(material instanceof THREE.MeshBasicMaterial) &&
      (!size || Math.max(size.width,size.height,size.depth)>0.32);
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

const MARK_KINDS = {
  use: { color: '#4fe6ff', icon: 'use' },
  take: { color: '#ffc857', icon: 'take' },
  alert: { color: '#ff6b5e', icon: 'alert' },
} as const;
const markMaps = new Map<string, THREE.CanvasTexture>();

function markMap(color: string, icon: 'use' | 'take' | 'alert') {
  const key = color + icon;
  let map = markMaps.get(key);
  if (map) return map;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 160;
  const g = canvas.getContext('2d')!;
  const path = (points: number[][]) => {
    g.beginPath();
    points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.closePath();
  };
  path([[64, 14], [108, 39], [108, 89], [64, 114], [20, 89], [20, 39]]);
  g.fillStyle = 'rgba(8, 16, 26, 0.72)';
  g.fill();
  g.shadowColor = color;
  g.shadowBlur = 14;
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 7;
  g.stroke();
  if (icon === 'alert') {
    g.fillRect(58, 38, 12, 34);
    g.fillRect(58, 80, 12, 12);
  } else if (icon === 'take') {
    path([[56, 38], [72, 38], [72, 62], [88, 62], [64, 90], [40, 62], [56, 62]]);
    g.fill();
  } else {
    path([[64, 44], [84, 64], [64, 84], [44, 64]]);
    g.fill();
  }
  path([[50, 130], [78, 130], [64, 148]]);
  g.fill();
  map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  markMaps.set(key, map);
  return map;
}

export function beacon(parent: THREE.Object3D, x: number, y: number, z: number, mark: string = 'use', size = 1) {
  const kind = mark in MARK_KINDS ? MARK_KINDS[mark as keyof typeof MARK_KINDS] : { color: mark, icon: 'use' as const };
  const material = new THREE.SpriteMaterial({
    map: markMap(kind.color, kind.icon), transparent: true, depthWrite: false, fog: false, toneMapped: false,
  });
  const marker = new THREE.Sprite(material);
  marker.position.set(x, y, z);
  marker.raycast = () => {};
  marker.visible = false;
  parent.add(marker);
  let clock = x + z;
  let life = 0;
  let near = 1;
  const at = new THREE.Vector3();
  marker.onBeforeRender = (_renderer, _scene, camera) => {
    const distance = at.setFromMatrixPosition(marker.matrixWorld).distanceTo(camera.position);
    near = THREE.MathUtils.smoothstep(distance, 1.5, 5);
  };
  return (dt: number, active: boolean) => {
    const on = active && CONFIG.ui.showMarkers;
    life = dt ? THREE.MathUtils.clamp(life + (on ? dt / 0.35 : -dt / 0.2), 0, 1) : on ? life : 0;
    marker.visible = life > 0;
    if (!marker.visible) return;
    clock += dt;
    const wave = Math.sin(clock * (kind.icon === 'alert' ? 5 : 2.2));
    const scale = size * (0.7 + 0.3 * life) * (1 + wave * (kind.icon === 'alert' ? 0.08 : 0.025));
    marker.scale.set(0.36 * scale, 0.45 * scale, 1);
    marker.position.y = y + (0.12 + wave * 0.035) * size;
    material.opacity = life * (0.45 + 0.5 * near);
  };
}

export function batchDecor(parent:THREE.Group, source:THREE.Group, shadows:Set<THREE.Material>) {
  const groups=new Map<string,THREE.Mesh[]>();
  source.updateMatrixWorld(true);
  source.traverse(node=>{
    if(!(node instanceof THREE.Mesh)) return;
    const key=node.geometry.uuid+node.material.uuid;
    const list=groups.get(key)??[];
    list.push(node);
    groups.set(key,list);
  });
  const batches:THREE.InstancedMesh[]=[];
  for(const list of groups.values()){
    const {geometry,material}=list[0];
    const mesh=new THREE.InstancedMesh(geometry,material,list.length);
    mesh.castShadow=!Array.isArray(material) && shadows.has(material);
    mesh.receiveShadow=true;
    list.forEach((part,i)=>mesh.setMatrixAt(i,part.matrixWorld));
    mesh.instanceMatrix.needsUpdate=true;
    mesh.computeBoundingSphere();
    parent.add(mesh);
    batches.push(mesh);
  }
  return {dispose:()=>batches.forEach(mesh=>mesh.dispose())};
}

export function garden(kit: Kit, toxic: boolean) {
  const source=new THREE.Group();
  const part=(geometry:THREE.BufferGeometry,material:THREE.Material,x:number,y:number,z:number,parent=source)=>{
    const mesh=new THREE.Mesh(geometry,material);
    mesh.position.set(x,y,z);
    parent.add(mesh);
    return mesh;
  };
  const gardenLight=kit.light(toxic?'#aace68':'#ffdb9d');
  const halo=kit.keep(new THREE.TorusGeometry(3.5,0.036,6,64));
  for(const y of CONFIG.world.showCeiling ? [CONFIG.world.wallHeight-0.62,CONFIG.world.wallHeight-0.38] : []) {
    const loop=kit.add(halo,gardenLight,0,y,0);
    loop.userData.ceiling=true;
    loop.rotation.x=Math.PI/2;
    loop.scale.setScalar(y<CONFIG.world.wallHeight-0.5?1:1.6);
    loop.castShadow=false;
  }
  const clay=kit.mat(toxic?'#44624c':'#92b8af',0.42,0.18);
  const rim=kit.mat('#c89c65',0.35,0.5);
  const soil=kit.mat('#33293c');
  const leaf=kit.keep(new THREE.SphereGeometry(1,9,6));
  const greens=(toxic?['#407839','#a3b738','#74ae48']:['#146557','#5fbf83','#2b9676']).map(c=>kit.mat(c,0.54,0,0.12));
  const bloom=(toxic?['#dee952','#9ed446']:['#ff9086','#ead5ff']).map(c=>kit.mat(c,0.5,0,0.48));
  const pollen=kit.light('#ffd481');
  const planter=kit.keep(new THREE.BoxGeometry(1.48,0.62,1.48));
  const band=kit.keep(new THREE.BoxGeometry(1.54,0.06,1.54));
  const stem=kit.keep(new THREE.CylinderGeometry(0.024,0.032,1,7));
  const shelf=kit.keep(new THREE.BoxGeometry(3.6,0.08,0.64));
  const jar=kit.keep(new THREE.CylinderGeometry(0.16,0.12,0.28,8));
  for (const offset of [-2.35,2.35]) {
    const angle=Math.PI*4/3;
    const rack=new THREE.Group();
    rack.rotation.y=-Math.PI/2-angle;
    rack.position.set(Math.cos(angle)*(kit.face-0.54)-offset*Math.sin(angle),0,Math.sin(angle)*(kit.face-0.54)+offset*Math.cos(angle));
    source.add(rack);
    kit.obstacles.push({x:kit.group.position.x+rack.position.x,z:kit.group.position.z+rack.position.z,w:3.6,d:0.7,y0:0,y1:2.6,rot:rack.rotation.y});
    for(const x of [-1.7,1.7]) part(shelf,rim,x,1.29,0,rack).scale.set(0.023,32,0.8);
    for(const y of [0.36,1.18,2]){
      part(shelf,rim,0,y,0,rack);
      for(let j=-3;j<=3;j++){
        part(jar,clay,j*0.46,y+0.18,0,rack);
        for(const side of [-1,1]){
          const sprout=part(leaf,greens[(j+4+side)%3],j*0.46+side*0.062,y+0.44,0,rack);
          sprout.scale.set(0.058,0.19,0.055);
          sprout.rotation.z=-side*0.51;
        }
        part(leaf,bloom[(j+3)%2],j*0.46,y+0.61,0,rack).scale.setScalar(0.085);
      }
    }
  }
  const dust=kit.keep(new THREE.BufferGeometry());
  const seeds=Array.from({length:115},(_,i)=>{
    const a=i*2.39996,r=3.6+Math.sin(i*0.71)*1.4;
    return new THREE.Vector3(Math.cos(a)*r,0.7+(i%17)*0.18,Math.sin(a)*r);
  });
  dust.setFromPoints(seeds);
  const specks=new THREE.Points(dust,kit.keep(new THREE.PointsMaterial({color:toxic?'#c7ed50':'#ffdfaa',size:0.044,transparent:true,opacity:0.74,depthWrite:false})));
  kit.group.add(specks);
  specks.onBeforeRender=()=>{specks.rotation.y=performance.now()*0.000045;};
  for(let i=0;i<12;i++){
    const a=i*Math.PI/3+Math.PI/6+(i<6?0.065:i===10?-0.26:-0.072), r=i<6?5.3:i===10?8.1:8.8;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    part(planter,clay,x,0.31,z);
    for(const y of [0.1,0.62]) part(band,rim,x,y,z);
    part(band,soil,x,0.64,z).scale.set(0.89,1,0.89);
    kit.solid(x,z,1.54,1.54,0.67);
    kit.solid(x,z,1.36,1.36,1.6);
    kit.solid(x,z,0.67,0.67,2.27);
    for(let j=0;j<15;j++){
      const b=j*2.4+a;
      const m=part(leaf,greens[j%3],x+Math.sin(b)*0.42,0.95+j*0.035,z+Math.cos(b)*0.42);
      m.scale.set(0.19,0.07,0.49);
      m.rotation.set(-0.36-j*0.04,b,0,'YXZ');
    }
    for(let j=-1;j<=1;j++){
      const h=j===0?1.54:0.98+j*0.12;
      const px=x+j*0.45,pz=z-j*0.28;
      part(stem,greens[0],px,0.67+h/2,pz).scale.y=h;
      const flower=new THREE.Group();
      source.add(flower);
      flower.position.set(px,0.67+h,pz);
      flower.rotation.set(-0.65,a+i*0.35+j*2,0,'YXZ');
      part(leaf,pollen,0,0,0.055,flower).scale.setScalar(0.084);
      for(let n=0;n<6;n++){
        const b=n*Math.PI/3;
        const petal=part(leaf,bloom[(i+j+1)%2],Math.cos(b)*0.139,Math.sin(b)*0.139,0,flower);
        petal.scale.set(0.145,0.077,0.052);
        petal.rotation.z=b;
      }
    }
  }
  kit.keep(batchDecor(kit.group,source,new Set([clay,greens[0]])));
}

export function createUse(room: RoomState, x: number, z: number, state: (player: RoomPlayerState) => Use | null, deviceX = x, deviceZ = z, signHeight = 2) {
  const at = new THREE.Vector3(room.center.x + x, 1.7, room.center.z + z);
  const sign = new THREE.Vector3(room.center.x + deviceX, signHeight, room.center.z + deviceZ);
  let player: RoomPlayerState | null = null;
  const current = (): Use | null => {
    if (!player || player.mauled || player.roomId !== room.id) return null;
    if (Math.hypot(player.position.x - at.x, player.position.z - at.z) > 2.4) return null;
    return state(player);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (cursorMode() !== 'play' || !matchesAction(e, 'interact') || e.repeat || (e.target as HTMLInputElement).type === 'text') return;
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

export type Kit = ReturnType<typeof createRoomKit>;

export function createTheme(kit: Kit, room: RoomState, radius: number) {
  const flat = (color: string, glow = 0, metalness = 0.15) => {
    const material = kit.mat(color, 0.75, metalness, glow);
    material.flatShading = true;
    return material;
  };
  const dark = flat('#1b2230');
  const steel = flat('#414d63', 0, 0.35);
  const pale = flat('#8b98ad');
  const hex = (r: number, h: number, material: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, top = r) =>
    kit.add(new THREE.CylinderGeometry(top, r, h, 6), material, x, y, z, parent);
  const ring = (r: number, material: THREE.Material, x: number, y: number, z: number, parent?: THREE.Object3D, tube = 0.035) => {
    const mesh = kit.add(new THREE.TorusGeometry(r, tube, 4, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6), material, x, y, z, parent);
    mesh.castShadow = false;
    return mesh;
  };
  const at = (angle: number, r: number) => {
    const group = new THREE.Group();
    group.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    group.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
    kit.group.add(group);
    return group;
  };
  const corners = room.edgeAngles.map((a) => a + Math.PI / 6);
  const freeWalls = room.edgeAngles.filter((_, k) => room.neighbors[k] === null || !edgeAllowsPass(room.edges[k]));

  const floor = (colors: string[], reach = 0.56, inner = 0) => {
    const size = 0.72;
    const materials = colors.map((c) => flat(c));
    const geo = kit.keep(new THREE.CylinderGeometry(size - 0.05, size - 0.05, 0.012, 6));
    const source=new THREE.Group();
    const dynamic=room.id===9 || room.id===10;
    const tiles: Array<{ mesh: THREE.Mesh; base: THREE.Material; dist: number }> = [];
    for (let q = -10; q <= 10; q++) {
      for (let row = -10; row <= 10; row++) {
        const x = Math.sqrt(3) * size * (q + row / 2);
        const z = 1.5 * size * row;
        const dist = Math.hypot(x, z);
        if (dist > radius * reach || dist < inner) continue;
        const base = materials[Math.abs(q * 2 + row) % materials.length];
        const mesh = new THREE.Mesh(geo, base);
        mesh.position.set(x, 0.006, z);
        mesh.receiveShadow = true;
        (dynamic?kit.group:source).add(mesh);
        tiles.push({ mesh, base, dist });
      }
    }
    if(!dynamic) kit.keep(batchDecor(kit.group,source,new Set()));
    return tiles;
  };

  const shared=new Map<string,THREE.BufferGeometry>();
  const combine=(group:THREE.Group)=>{
    const source=new THREE.Group();
    for(const m of [...group.children]) {
      if(!(m instanceof THREE.Mesh)) continue;
      const geo=m.geometry;
      const key=geo.type+JSON.stringify(geo.parameters);
      if(!shared.has(key)) shared.set(key,geo);
      m.geometry=shared.get(key)!;
      source.add(m);
    }
    kit.keep(batchDecor(group,source,new Set([steel,dark])));
  };

  const hive = (angle: number, accent: THREE.Material, offset = 0, y = 2.9) => {
    const group = at(angle, kit.face);
    const cells = [[0, 0], [1, 0], [-1, 0], [0.5, 0.87], [-0.5, -0.87], [1.5, 0.87], [-1.5, -0.87]];
    cells.forEach(([cx, cy], i) => {
      const cell = hex(0.36, i % 3 ? 0.1 : 0.2, i % 3 ? steel : dark, offset + cx * 0.66, y + cy * 0.66, 0.08, group);
      cell.rotation.x = Math.PI / 2;
      if (i % 3 === 0) hex(0.16, 0.04, accent, offset + cx * 0.66, y + cy * 0.66, 0.2, group).rotation.x = Math.PI / 2;
    });
    combine(group);
    return group;
  };

  const pillar = (angle: number, r: number, accent: THREE.Material) => {
    const group = at(angle, r);
    hex(0.75, 0.3, dark, 0, 0.15, 0, group);
    hex(0.42, 3, steel, 0, 1.8, 0, group, 0.34);
    for (const y of [0.55, 2.1, 3.05]) ring(0.46, accent, 0, y, 0, group);
    hex(0.55, 0.22, dark, 0, 3.4, 0, group);
    hex(0.2, 0.3, accent, 0, 3.66, 0, group, 0.02);
    kit.solid(group.position.x, group.position.z, 1.1, 1.1, 3.5);
    combine(group);
    return group;
  };

  const drums = (angle: number, r: number, accent: THREE.Material) => {
    const group = at(angle, r);
    for (const [x, z, h] of [[-0.55, 0, 1.15], [0.55, 0.1, 0.85], [0, 0.7, 0.55]]) {
      const at=new THREE.Vector3(x,0,z).applyQuaternion(group.quaternion).add(group.position);
      kit.obstacles.push({x:room.center.x+at.x,z:room.center.z+at.z,w:0.87,d:0.94,y0:0,y1:h+0.08,rot:group.rotation.y});
      hex(0.48, h, steel, x, h / 2, z, group);
      ring(0.49, accent, x, h * 0.7, z, group);
      hex(0.36, 0.08, dark, x, h + 0.04, z, group);
    }
    combine(group);
    return group;
  };

  const tank = (angle: number, r: number, liquid: THREE.Material) => {
    const group = at(angle, r);
    hex(0.85, 0.35, dark, 0, 0.17, 0, group);
    const fill = hex(0.6, 1.5, liquid, 0, 1.1, 0, group);
    for (let k = 0; k < 6; k += 2) {
      const a = (k * Math.PI) / 3;
      kit.add(new THREE.BoxGeometry(0.1, 2.2, 0.1), steel, Math.sin(a) * 0.68, 1.45, Math.cos(a) * 0.68, group);
    }
    hex(0.82, 0.3, dark, 0, 2.6, 0, group);
    kit.solid(group.position.x, group.position.z, 1.3, 1.3, 2.7);
    return { group, fill };
  };

  const pipes = (angle: number, accent: THREE.Material, y = 4.1) => {
    const group = at(angle, kit.face - 0.18);
    const length = radius * 0.8;
    for (const [dy, material] of [[0, steel], [0.34, dark]] as const) {
      hex(0.12, length, material, 0, y + dy, 0, group).rotation.z = Math.PI / 2;
    }
    for (let x = -length / 2 + 0.6; x < length / 2; x += 1.8) {
      hex(0.19, 0.14, accent, x, y, 0, group).rotation.z = Math.PI / 2;
    }
    combine(group);
    return group;
  };

  return { flat, dark, steel, pale, hex, ring, at, corners, freeWalls, floor, hive, pillar, drums, tank, pipes };
}

export function breakerHandle(kit: Kit, theme: ReturnType<typeof createTheme>, post: THREE.Group) {
  const lever = new THREE.Group();
  lever.position.set(0, 1.18, 0.32);
  post.add(lever);
  const lamp = theme.flat('#ff493e', 1.2);
  const grip = theme.flat('#ed532c', 0.38);
  kit.add(new THREE.BoxGeometry(0.71, 0.94, 0.28), theme.dark, 0, 1.18, 0.14, post);
  kit.add(new THREE.BoxGeometry(0.61, 0.84, 0.048), theme.steel, 0, 1.18, 0.29, post);
  for (const x of [-0.17, 0.17]) {
    kit.add(new THREE.BoxGeometry(0.09, 0.69, 0.02), theme.dark, x, 1.18, 0.32, post);
    kit.add(new THREE.BoxGeometry(0.055, 0.46, 0.065), theme.pale, x, 0.23, 0, lever);
    for (const y of [0.81, 1.55]) kit.add(new THREE.CylinderGeometry(0.024, 0.024, 0.035, 6), theme.pale, x, y, 0.32, post).rotation.x = Math.PI / 2;
  }
  theme.hex(0.072, 0.52, theme.steel, 0, 0, 0, lever).rotation.z = Math.PI / 2;
  theme.hex(0.068, 0.54, grip, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  for (const x of [-0.24, 0.24]) theme.hex(0.08, 0.045, theme.dark, x, 0.45, 0, lever).rotation.z = Math.PI / 2;
  kit.add(new THREE.BoxGeometry(0.32, 0.056, 0.05), lamp, 0, 1.7, 0.15, post);
  kit.add(new THREE.BoxGeometry(0.46, 0.14, 0.24), theme.dark, 0, 1.68, 0.04, post);
  return (down: number, active: boolean) => {
    lever.rotation.x = THREE.MathUtils.lerp(0.5, 2.4, down);
    lamp.color.set(down >= 1 ? '#67ff97' : active ? '#ffb22b' : '#ff493e');
    lamp.emissive.copy(lamp.color);
  };
}

export function createMotes(kit: Kit, count: number, color: string, size: number, opacity = 0.8) {
  const geo = kit.keep(new THREE.BufferGeometry());
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geo.setAttribute('position', position);
  const material = kit.keep(new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false }));
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  kit.group.add(points);
  return {
    points,
    material,
    place(fn: (i: number) => [number, number, number]): void {
      for (let i = 0; i < count; i++) position.setXYZ(i, ...fn(i));
      position.needsUpdate = true;
    },
  };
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

export const PLATE_W = 1.7;
export const PLATE_H = 0.78;
export const PLATE_LIFT = 0.52;

export function drawDoorPlate(ctx: CanvasRenderingContext2D, number: string, name: string, edge: string, fill: string): void {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, width - 10, height - 10);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = edge;
  ctx.font = "600 40px Segoe UI";
  ctx.fillText(name, width / 2, height * 0.26, width - 32);
  ctx.fillStyle = "#f4f8ff";
  ctx.font = "bold 84px Segoe UI";
  ctx.fillText(number, width / 2, height * 0.67, width - 32);
}

let roomModules: ReadonlyMap<number, RoomModule> | undefined;

export function getRoomModule(id: number): RoomModule | undefined {
  if (!roomModules) {
    const MODULES: RoomModule[] = [...foundationRooms, ...hazardRooms, ...mechanismRooms, ...lightRooms, ...chestRooms, ...storyRooms];
    const index = new Map(MODULES.map(module => [module.id, module]));
    if (MODULES.length !== ROOM_DEFS.length || ROOM_DEFS.some(room => !index.has(room.id))) {
      throw new Error('Oda kaydı eksik veya tekrarlı.');
    }
    roomModules = index;
  }
  return roomModules.get(id);
}

export type WallSegment = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
};

const PLINTH_H = 0.18;
export const DUCT_RADIUS = 1.3;
const PILLAR_EXTRA = 0.14;
const STEP = Math.PI / 3;

type Materials = Record<
  | "floor"
  | "floorAlt"
  | "spawn"
  | "inlay"
  | "inlaySpawn"
  | "wall"
  | "trim"
  | "plinth"
  | "frame"
  | "line"
  | "locked"
  | "glow"
  | "drift"
  | "ceiling",
  THREE.MeshStandardMaterial
>;

export class RoomBuilder {
  readonly scene: THREE.Scene;
  readonly world: WorldState;
  readonly roomGroups: Map<number, THREE.Group> = new Map();
  readonly collisionSegments: WallSegment[] = [];
  readonly roomObstacles: Box[] = [];
  readonly roomLadders: Ladder[] = [];
  readonly named = new Map<string, THREE.Object3D>();
  private readonly roomOverrideGroups = new Map<number, THREE.Group>();
  private readonly roomPrompts: (() => Prompt | null)[] = [];
  private aimCacheRoom = -1;
  private aimCache: THREE.Object3D[] = [];

  private mats!: Materials;
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly labelMats: THREE.MeshBasicMaterial[] = [];
  private readonly roomGroups3d: THREE.Group[] = [];
  private readonly roomDisposers: Array<() => void> = [];
  private readonly roomUpdaters: Array<{ roomId: number; run: NonNullable<RoomRuntime["update"]>; always: boolean }> = [];
  private shell = new THREE.Group();
  private pillars: THREE.Vector2[] = [];
  private view?: RoomView;
  private activeRoomId = -1;
  private doors: DoorSystem | null = null;
  private gridAngle = 0;
  private radius = 0;

  constructor(scene: THREE.Scene, world: WorldState) {
    this.scene = scene;
    this.world = world;
  }

  build(): void {
    this.clear();
    this.createMaterials();
    this.measureGrid();
    this.doors = new DoorSystem();
    const kit = architectureKit();
    this.roomDisposers.push(kit.dispose);

    for (const room of this.world.rooms) {
      const group = new THREE.Group();
      group.name = `room-${room.id}`;
      group.position.set(room.center.x, 0, room.center.z);

      this.addFloor(group, room);
      this.addEdges(group, room);
      this.addPillars(this.shell, room);
      const batch=batchDecor(group,this.shell,new Set([this.mats.wall,this.mats.plinth,this.mats.locked]));
      this.roomDisposers.push(batch.dispose);
      this.shell=new THREE.Group();
      const mod = getRoomModule(room.id);
      if (!mod?.openSky) this.addCeiling(group, room.id);
      const skin = dressRoom(kit, room, group, this.radius, !!mod?.openSky, !!mod?.unlitCeiling);
      this.roomDisposers.push(skin.dispose);
      if (skin.update) this.roomUpdaters.push({ roomId: room.id, run: skin.update, always: false });

      this.roomGroups.set(room.id, group);
      this.scene.add(group);
      this.addRoomOverride(room);
    }
    this.view=new RoomView(this.scene,this.world,this.roomGroups,this.roomOverrideGroups);
    this.indexNamed();
  }

  update(dt: number, uv: RoomUvState, player: RoomPlayerState, overview = false): void {
    const old=this.activeRoomId;
    const changed = player.roomId !== old;
    this.activeRoomId = player.roomId;
    this.view?.updateVisibility(player.roomId,changed,player.position,overview);
    for(const entry of this.roomUpdaters){
      if(entry.always || this.view?.live.has(entry.roomId) || (changed && old===entry.roomId)){
        entry.run(dt,uv,player);
      }
    }
    this.view?.refresh();
    this.doors?.update(dt, player);
    if (this.view?.live.has(6) || game.driftSolved) this.glitchSix(dt);
  }

  preview(id:number,dt:number,uv:RoomUvState,player:RoomPlayerState):void {
    if(this.activeRoomId!==id) this.view?.select(id);
    this.activeRoomId=id;
    for (const entry of this.roomUpdaters) if (entry.roomId === id) entry.run(dt, uv, player);
    this.view?.refresh();
  }

  endPreview(id:number):void {
    this.activeRoomId=id;
    this.view?.select(id);
  }

  settle(uv: RoomUvState, player: RoomPlayerState): void {
    for (let i = 0; i < 6; i++) {
      for (const entry of this.roomUpdaters) entry.run(1, uv, player);
    }
    this.view?.select(0, true);
    this.activeRoomId = -1;
  }

  roomRoots(id: number): THREE.Group[] {
    return [this.roomGroups.get(id), this.roomOverrideGroups.get(id)]
      .filter((group): group is THREE.Group => !!group);
  }

  doorPrompt(): Prompt | null {
    return (
      this.doors?.prompt() ??
      this.roomPrompts.map((p) => p()).find(Boolean) ??
      null
    );
  }

  aimRoots(roomId: number): THREE.Object3D[] {
    if (roomId === this.aimCacheRoom && this.aimCache.length > 0) return this.aimCache;
    const roots: THREE.Object3D[] = [];
    const room = this.world.rooms[roomId];
    const ids = new Set<number>([roomId, ...(room?.neighbors.filter((n): n is number => n !== null) ?? [])]);
    for (const id of ids) {
      const group = this.roomGroups.get(id);
      if (group) roots.push(group);
      const override = this.roomOverrideGroups.get(id);
      if (override) roots.push(override);
    }
    if (roots.length === 0 && this.scene) roots.push(this.scene);
    this.aimCacheRoom = roomId;
    this.aimCache = roots;
    return roots;
  }

  private addRoomOverride(room: RoomState): void {
    const mod = getRoomModule(room.id);
    if (!mod) return;
    const result = mod.build(room, this.radius, CONFIG.world.wallHeight);
    this.roomGroups3d.push(result.group);
    this.roomOverrideGroups.set(room.id, result.group);
    this.roomDisposers.push(result.dispose);
    this.roomObstacles.push(...result.obstacles);
    if (result.ladders) this.roomLadders.push(...result.ladders);
    if (result.prompt) this.roomPrompts.push(result.prompt);
    if (result.update) this.roomUpdaters.push({ roomId: room.id, run: result.update, always: !!getRoomModule(room.id)?.always });
    this.scene.add(result.group);
  }

  private six: { mat: THREE.MeshBasicMaterial; time: number; shown: string } | null = null;

  private sixLabel(): THREE.MeshBasicMaterial {
    this.six ??= { mat: this.createDoorLabelMaterial(6, true), time: 0, shown: "" };
    return this.six.mat;
  }

  private glitchSix(dt: number): void {
    const six = this.six;
    if (!six) return;
    six.time += dt;
    const tick = Math.floor(six.time * 7);
    const key = game.driftSolved ? "6" : String(tick);
    if (six.shown === key) return;
    six.shown = key;
    const map = six.mat.map as THREE.CanvasTexture;
    const canvas = map.image as HTMLCanvasElement;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const id = game.driftSolved ? 6 : driftPlate(tick, 3);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawDoorPlate(ctx, `${id}`, ROOM_DEFS[id].label, "#c59bff", "rgba(46, 22, 74, 0.94)");
    if (!game.driftSolved) {
      for (let i = 0; i < 3; i++) {
        const y = (tick * 37 + i * 53) % (canvas.height - 12);
        ctx.drawImage(canvas, 0, y, canvas.width, 10, ((tick + i) % 3 - 1) * 24, y, canvas.width, 10);
      }
    }
    map.needsUpdate = true;
  }

  private createDoorLabelMaterial(
    id: number,
    drift: boolean,
  ): THREE.MeshBasicMaterial {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 176;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      drawDoorPlate(ctx, `${id}`, ROOM_DEFS[id].label, drift ? "#c59bff" : "#7ee7ff", drift ? "rgba(46, 22, 74, 0.94)" : "rgba(14, 22, 34, 0.94)");
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    this.labelMats.push(mat);
    return mat;
  }

  private addDoorLabels(
    edge: THREE.Group,
    roomId: number,
    neighbor: number | null,
    mode: EdgeMode,
  ): void {
    if (!CONFIG.world.showLabels || neighbor === null) {
      return;
    }
    const drift = mode === "drift";
    const y = this.doorTop() + PLATE_LIFT;
    const zOffset = CONFIG.world.wallThickness * 0.65 + 0.04;
    const geo = this.geometry(
      "door-label",
      () => new THREE.PlaneGeometry(PLATE_W, PLATE_H),
    );

    const toNeighborMat = neighbor === 6 ? this.sixLabel() : this.createDoorLabelMaterial(
      drift ? driftNumber(neighbor) : neighbor,
      drift,
    );
    const toNeighbor = new THREE.Mesh(geo, toNeighborMat);
    toNeighbor.position.set(0, y, -zOffset);
    toNeighbor.rotation.y = Math.PI;
    if (roomId !== 6) edge.add(toNeighbor);

    const toRoomMat = roomId === 6 ? this.sixLabel() : this.createDoorLabelMaterial(
      drift ? driftNumber(roomId) : roomId,
      drift,
    );
    const toRoom = new THREE.Mesh(geo, toRoomMat);
    toRoom.position.set(0, y, zOffset);
    if (neighbor !== 6) edge.add(toRoom);
  }

  private measureGrid(): void {
    this.gridAngle = Math.PI / 6;
    this.radius = CONFIG.world.hexRadius;
    for (const room of this.world.rooms) {
      const id = room.neighbors.find((n) => n !== null);
      if (id === undefined || id === null) {
        continue;
      }
      const other = this.world.rooms[id];
      const dx = other.center.x - room.center.x;
      const dz = other.center.z - room.center.z;
      this.gridAngle = ((Math.atan2(dz, dx) % STEP) + STEP) % STEP;
      this.radius = Math.hypot(dx, dz) / Math.sqrt(3);
      return;
    }
  }

  private directionTo(room: RoomState, neighbor: number): number {
    const other = this.world.rooms[neighbor];
    const angle = Math.atan2(
      other.center.z - room.center.z,
      other.center.x - room.center.x,
    );
    return (Math.round((angle - this.gridAngle) / STEP) + 6) % 6;
  }

  private indexNamed(): void {
    this.named.clear();
    this.scene.traverse((obj) => {
      if (obj.name) this.named.set(obj.name, obj);
    });
  }

  private clear(): void {
    this.view?.dispose();
    this.activeRoomId=-1;
    for (const group of this.roomGroups.values()) {
      this.scene.remove(group);
    }
    for (const group of this.roomGroups3d) {
      this.scene.remove(group);
    }
    for (const dispose of this.roomDisposers) {
      dispose();
    }
    this.roomGroups3d.length = 0;
    this.roomDisposers.length = 0;
    this.roomObstacles.length = 0;
    this.roomUpdaters.length = 0;
    this.roomPrompts.length = 0;
    this.roomLadders.length = 0;
    this.aimCacheRoom = -1;
    this.aimCache = [];
    this.doors?.dispose();
    this.doors = null;
    this.geometries.forEach((g) => g.dispose());
    this.geometries.clear();
    if (this.mats) {
      Object.values(this.mats).forEach((m) => m.dispose());
    }
    for (const mat of this.labelMats) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.six = null;
    this.labelMats.length = 0;
    this.pillars = [];
    this.roomGroups.clear();
    this.roomOverrideGroups.clear();
    this.named.clear();
    this.collisionSegments.length = 0;
  }

  private createMaterials(): void {
    const make = (
      color: THREE.ColorRepresentation,
      roughness = 0.85,
      metalness = 0.06,
      glow = 0,
    ): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive: new THREE.Color(glow > 0 ? color : "#000000"),
        emissiveIntensity: glow,
      });

    const w = CONFIG.world;
    const shade = (
      color: THREE.ColorRepresentation,
      amount: number,
    ): THREE.Color => new THREE.Color(color).multiplyScalar(amount);

    this.mats = {
      floor: make(w.floorColor, 0.95),
      floorAlt: make(shade(w.floorColor, 0.86), 0.95),
      spawn: make(shade(w.activeRoomColor, 0.45), 0.8),
      inlay: make(shade(w.floorColor, 1.35), 0.8),
      inlaySpawn: make(w.activeRoomColor, 0.6, 0.15, 0.5),
      wall: make(w.wallColor, 0.9),
      trim: make(w.wallTopColor, 0.65, 0.15),
      plinth: make(shade(w.wallColor, 0.55), 0.8, 0.1),
      frame: make(w.doorFrameColor, 0.45, 0.3),
      line: make(shade(w.wallTopColor, 0.8), 0.6, 0.2),
      locked: make("#a44a4a", 0.65, 0.2, 0.3),
      glow: make("#6fdcff", 0.3, 0.1, 0.9),
      drift: make("#a36bff", 0.3, 0.1, 0.8),
      ceiling: make(shade(w.wallColor, 0.7), 0.95, 0, 0.14),
    };
  }

  private addFloor(group: THREE.Group, room: RoomState): void {
    const thickness = CONFIG.world.floorThickness;
    const isSpawn = room.id === CONFIG.player.spawnRoom;
    if (room.id === 13 || room.id === 24) return;
    const ground = isSpawn ? this.mats.spawn : room.id % 3 === 0 ? this.mats.floorAlt : this.mats.floor;
    const finish = createRoomFloor(room, ground);
    if (finish) {
      this.roomUpdaters.push({ roomId: room.id, run: finish.update, always: false });
      this.roomDisposers.push(() => finish.material.dispose());
    }
    const base = finish?.material ?? ground;
    if (POOL_ROOMS.includes(room.id)) {
      const holed = this.geometry("holedFloor", () => {
        const shape = new THREE.Shape();
        for (let i = 0; i < 6; i++) {
          const a = this.gridAngle + STEP / 2 + i * STEP;
          const x = Math.cos(a) * this.radius;
          const y = -Math.sin(a) * this.radius;
          if (i === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        }
        const hole = new THREE.Path();
        hole.absarc(0, 0, poolRadius(this.radius), 0, Math.PI * 2, true);
        shape.holes.push(hole);
        return this.slab(shape, thickness);
      });
      this.add(group, holed, base).name = `floor-${room.id}`;
      return;
    }

    const custom = getRoomModule(room.id)?.floor;
    if (custom) {
      const shape = new THREE.Shape();
      for (let i = 0; i < 6; i++) {
        const a = this.gridAngle + STEP / 2 + i * STEP;
        const x = Math.cos(a) * this.radius;
        const y = -Math.sin(a) * this.radius;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      const { x, z, w, d } = custom.hole;
      shape.holes.push(new THREE.Path([
        new THREE.Vector2(x - w / 2, -z - d / 2), new THREE.Vector2(x - w / 2, -z + d / 2),
        new THREE.Vector2(x + w / 2, -z + d / 2), new THREE.Vector2(x + w / 2, -z - d / 2),
      ]));
      const geo = this.geometry(`floor-${room.id}`, () => this.slab(shape, thickness));
      this.add(group, geo, base).name = `floor-${room.id}`;
      return;
    }

    const floor = this.add(
      group,
      this.hexPrism(this.radius, thickness),
      base,
    );
    floor.position.y = -thickness / 2;
    floor.name = `floor-${room.id}`;

    if (!isSpawn && finish) return;
    const inlay = this.add(
      group,
      this.hexRing(0.62, 0.66, false),
      isSpawn ? this.mats.inlaySpawn : this.mats.inlay,
    );
    inlay.position.y = 0.01;
  }

  private addCeiling(group: THREE.Group, id: number): void {
    const vent = id === 0;
    if (!CONFIG.world.showCeiling) {
      return;
    }
    const height = CONFIG.world.wallHeight;
    const finish = this.mats.ceiling.clone();
    const tint = new THREE.Color(roomAccent(id) ?? (id === 13 ? '#82cbcd' : '#62daff'));
    if (getRoomModule(id)?.unlitCeiling) finish.color.multiplyScalar(0.54);
    else finish.color.lerp(tint, 0.036);
    finish.emissive.copy(finish.color);
    this.roomDisposers.push(() => finish.dispose());
    const ceiling = this.add(group, id === 5 ? this.ventCeiling(0.42) : id === 32 ? this.ventCeiling(DOME_RADIUS) : vent ? this.ventCeiling(DUCT_RADIUS) : this.hexCeiling(), finish);
    if (id === 15 || id === 31) {
      finish.color.set(id === 15 ? '#86c8bf' : '#9ca777');
      finish.emissive.copy(finish.color);
      finish.emissiveIntensity = id === 15 ? 0.24 : 0.09;
      finish.transparent = true;
      finish.opacity = 0.33;
      finish.depthWrite = false;
      finish.roughness = 0.14;
      finish.side = THREE.DoubleSide;
    }
    ceiling.position.y = height;
    ceiling.castShadow = false;
    ceiling.userData.ceiling = true;
    if (vent) {
      const duct = this.geometry("duct", () => new THREE.CylinderGeometry(DUCT_RADIUS, DUCT_RADIUS, 0.6, 24, 1, true));
      const collar = this.add(group, duct, this.mats.trim);
      collar.position.y = height + 0.25;
      collar.castShadow = false;
      collar.userData.ceiling = true;
      const lip = this.geometry("ductLip", () => new THREE.TorusGeometry(DUCT_RADIUS, 0.07, 8, 40).rotateX(Math.PI / 2));
      const rim = this.add(group, lip, this.mats.glow);
      rim.position.y = height - 0.03;
      rim.castShadow = false;
      rim.userData.ceiling = true;
    }
  }

  private addEdges(group: THREE.Group, room: RoomState): void {
    const apothem = (this.radius * Math.sqrt(3)) / 2;
    const module = getRoomModule(room.id);
    const exterior = module?.exteriorOpening?.(apothem);
    const byDirection: (number | undefined)[] = [];
    room.neighbors.forEach((n, i) => {
      if (n !== null) {
        byDirection[this.directionTo(room, n)] = i;
      }
    });

    for (let direction = 0; direction < 6; direction++) {
      const i = byDirection[direction];
      const neighbor = i === undefined ? null : room.neighbors[i];
      if (neighbor !== null && room.id > neighbor) {
        continue;
      }
      const angle = this.gridAngle + direction * STEP;
      const mode = i === undefined ? "closed" : room.edges[i];
      const open = neighbor !== null && edgeAllowsPass(mode);

      const edge = new THREE.Group();
      edge.position.set(
        Math.cos(angle) * apothem,
        0,
        Math.sin(angle) * apothem,
      );
      edge.rotation.y = -angle + Math.PI / 2;
      group.add(edge);

      if (open) {
        this.addDoorWall(edge, mode);
        this.addDoorLabels(edge, room.id, neighbor, mode);
        this.addDoorCollision(room, angle, apothem);
        this.addOpeningBody(room, angle, apothem, edge, mode);
      } else {
        if (neighbor === null && module?.openSky && exterior && Math.cos(angle - exterior.angle) > 0.9999) {
          const start = exterior.offset - exterior.width / 2;
          const end = exterior.offset + exterior.width / 2;
          const halfWall = this.wallLength() / 2;
          this.addParapet(edge, -halfWall, -end);
          this.addParapet(edge, -start, halfWall);
          this.addCollision(room, angle, apothem, -this.radius / 2, start);
          this.addCollision(room, angle, apothem, end, this.radius / 2);
          continue;
        }
        if (room.id === 15 && neighbor === 31) {
          const h = CONFIG.world.wallHeight;
          const w = this.wallLength();
          const glass = new THREE.MeshStandardMaterial({color:'#91d9ca',transparent:true,opacity:0.16,roughness:0.12,depthWrite:false,side:THREE.DoubleSide});
          this.roomDisposers.push(()=>glass.dispose());
          const side=w*0.18, sill=0.26, lintel=1.04, clear=h-lintel-sill;
          const pane = this.add(edge,this.geometry('garden-window',()=>new THREE.PlaneGeometry(w-2*side,clear)),glass);
          pane.position.y=sill+clear/2;
          pane.castShadow=false;
          for(const sign of [-1,1]){
            this.box(edge,this.mats.wall,side,h,0.45,sign*(w-side)/2,h/2);
            this.box(edge,this.mats.frame,0.11,clear,0.22,sign*w*0.18,pane.position.y);
          }
          this.box(edge,this.mats.wall,w-2*side,lintel,0.45,0,h-lintel/2);
          this.box(edge,this.mats.trim,w-2*side,sill,0.45,0,sill/2);
          this.box(edge,this.mats.trim,w,0.14,0.53,0,h-lintel);
          this.addCap(edge);
        } else if (neighbor === null && module?.openSky) {
          this.addParapet(edge);
        } else if (neighbor !== null && mode === "locked") {
          this.addLockedWall(edge);
        } else {
          this.addSolidWall(edge);
        }
        this.addCollision(
          room,
          angle,
          apothem,
          -this.radius / 2,
          this.radius / 2,
        );
      }
    }
  }

  private wallLength(): number {
    return this.radius - CONFIG.world.wallThickness * 0.9;
  }

  private addWallBody(edge: THREE.Group, x0: number, x1: number): void {
    const t = CONFIG.world.wallThickness;
    const bodyTop = CONFIG.world.wallHeight - CAP_H;
    const width = x1 - x0;
    const x = (x0 + x1) / 2;

    this.box(
      edge,
      this.mats.plinth,
      width,
      PLINTH_H,
      t * 1.16,
      x,
      PLINTH_H / 2,
    );
    this.box(
      edge,
      this.mats.wall,
      width,
      bodyTop - PLINTH_H,
      t,
      x,
      (PLINTH_H + bodyTop) / 2,
    );
    this.box(
      edge,
      this.mats.line,
      width,
      0.04,
      t + 0.03,
      x,
      Math.min(1.05, bodyTop * 0.5),
    );
  }

  private addCap(edge: THREE.Group): void {
    const t = CONFIG.world.wallThickness;
    this.box(
      edge,
      this.mats.trim,
      this.wallLength(),
      CAP_H,
      t * 1.16,
      0,
      CONFIG.world.wallHeight - CAP_H / 2,
    );
  }

  private addSolidWall(edge: THREE.Group): void {
    const half = this.wallLength() / 2;
    this.addWallBody(edge, -half, half);
    this.addCap(edge);
  }

  private addParapet(edge: THREE.Group, start = -this.wallLength() / 2, end = this.wallLength() / 2): void {
    const t = CONFIG.world.wallThickness;
    const length = end - start;
    if (length <= 0) return;
    const center = (start + end) / 2;
    this.box(edge, this.mats.plinth, length, PLINTH_H, t * 1.16, center, PLINTH_H / 2);
    this.box(edge, this.mats.wall, length, 0.62, t, center, PLINTH_H + 0.31);
    this.box(edge, this.mats.trim, length, CAP_H, t * 1.5, center, 0.8 + CAP_H / 2);
    const posts = Math.max(1, Math.round(9 * length / this.wallLength()));
    for (let i = 0; i < posts; i++) {
      this.box(edge, this.mats.frame, 0.06, 0.3, 0.06, start + ((i + 0.5) * length) / posts, 1.07);
    }
    this.box(edge, this.mats.frame, length, 0.05, 0.1, center, 1.24);
  }

  private doorWidth(): number {
    return doorOpening(this.radius).width;
  }

  private doorTop(): number {
    return doorOpening(this.radius).top;
  }

  private addOpening(edge: THREE.Group, frame: THREE.Material): void {
    const half = this.wallLength() / 2;
    const door = this.doorWidth();
    const t = CONFIG.world.wallThickness;
    const top = this.doorTop();
    const lintel = CONFIG.world.wallHeight - CAP_H - top;

    this.addWallBody(edge, -half, -door / 2);
    this.addWallBody(edge, door / 2, half);
    if (lintel > 0.01) {
      this.box(edge, this.mats.wall, door, lintel, t, 0, top + lintel / 2);
    }
    this.addCap(edge);

    const depth = t * 1.16 + 0.05;
    for (const sign of [-1, 1]) {
      this.box(
        edge,
        frame,
        FRAME_W,
        top - FRAME_W,
        depth,
        sign * (door / 2 - FRAME_W / 2),
        (top - FRAME_W) / 2,
      );
    }
    this.box(edge, frame, door, FRAME_W, depth, 0, top - FRAME_W / 2);
  }

  private addDoorWall(edge: THREE.Group, mode: EdgeMode): void {
    const drift = mode === "drift";
    this.addOpening(edge, this.mats.frame);

    const inner = this.doorWidth() - FRAME_W * 2;
    const light = drift ? this.mats.drift : this.mats.glow;
    this.box(
      edge,
      this.mats.plinth,
      inner,
      0.02,
      CONFIG.world.wallThickness,
      0,
      0.01,
    );
    this.box(edge, light, inner - 0.1, 0.012, 0.07, 0, 0.026);
    this.box(
      edge,
      light,
      inner - 0.1,
      0.03,
      0.07,
      0,
      this.doorTop() - FRAME_W - 0.015,
    );
  }

  private addLockedWall(edge: THREE.Group): void {
    this.addOpening(edge, this.mats.frame);
    const inner = this.doorWidth() - FRAME_W * 2;
    const height = this.doorTop() - FRAME_W;
    const t = CONFIG.world.wallThickness;
    this.box(edge, this.mats.locked, inner, height, t * 0.6, 0, height / 2);
    this.box(
      edge,
      this.mats.frame,
      inner,
      0.08,
      t * 0.6 + 0.05,
      0,
      height * 0.55,
    );
  }

  private addPillars(group: THREE.Group, room: RoomState): void {
    const radius = this.radius;
    const r = CONFIG.world.wallThickness * 0.9;
    const extra = CONFIG.world.showCeiling ? 0.02 : PILLAR_EXTRA;
    const height = CONFIG.world.wallHeight + extra - CAP_H;

    for (let i = 0; i < 6; i++) {
      const angle = this.gridAngle + i * STEP + STEP / 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const worldPos = new THREE.Vector2(room.center.x + x, room.center.z + z);
      if (this.pillars.some((p) => p.distanceTo(worldPos) < r)) {
        continue;
      }
      this.pillars.push(worldPos);

      const shaft = this.geometry(
        "pillar",
        () => new THREE.CylinderGeometry(r, r, height, 12),
      );
      this.add(group, shaft, this.mats.wall).position.set(x, height / 2, z);
      const cap = this.geometry(
        "pillarCap",
        () => new THREE.CylinderGeometry(r * 1.12, r * 1.12, CAP_H, 12),
      );
      this.add(group, cap, this.mats.trim).position.set(
        x,
        height + CAP_H / 2,
        z,
      );
    }
  }

  private addOpeningBody(
    room: RoomState,
    angle: number,
    apothem: number,
    edge: THREE.Group,
    mode: EdgeMode,
  ): void {
    const cx = room.center.x + Math.cos(angle) * apothem;
    const cz = room.center.z + Math.sin(angle) * apothem;
    const rot = Math.PI / 2 - angle;
    const width = this.doorWidth();
    const top = this.doorTop();
    const lintelTop = CONFIG.world.wallHeight - CAP_H;
    this.roomObstacles.push({
      x: cx,
      z: cz,
      w: width,
      d: CONFIG.world.wallThickness,
      y0: top,
      y1: lintelTop,
      rot,
    });
    const opening: Opening = {
      cx,
      cz,
      rot,
      width,
      top,
      parent: edge,
      phase: Math.random() * LASER_PERIOD,
    };
    if (mode === "panel") {
      this.roomObstacles.push(this.doors!.addPanel(opening, room.id === 5 ? createFrequencyDoor : undefined));
    } else if (mode === "laser") {
      this.doors!.addLaser(opening);
    }
  }

  private addDoorCollision(
    room: RoomState,
    angle: number,
    apothem: number,
  ): void {
    const half = this.radius / 2;
    const door = this.doorWidth() / 2;
    this.addCollision(room, angle, apothem, -half, -door);
    this.addCollision(room, angle, apothem, door, half);
  }

  private addCollision(
    room: RoomState,
    angle: number,
    apothem: number,
    from: number,
    to: number,
  ): void {
    const cx = room.center.x + Math.cos(angle) * apothem;
    const cz = room.center.z + Math.sin(angle) * apothem;
    const tx = -Math.sin(angle);
    const tz = Math.cos(angle);
    this.collisionSegments.push({
      ax: cx + tx * from,
      az: cz + tz * from,
      bx: cx + tx * to,
      bz: cz + tz * to,
    });
  }

  private geometry(
    key: string,
    create: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry {
    let geo = this.geometries.get(key);
    if (!geo) {
      geo = create();
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private slab(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 })
      .rotateX(-Math.PI / 2)
      .translate(0, -depth, 0);
  }

  private hexPrism(radius: number, height: number): THREE.BufferGeometry {
    return this.geometry(`hex:${height}`, () => {
      const g = new THREE.CylinderGeometry(radius, radius, height, 6);
      g.rotateY(Math.PI / 3 - this.gridAngle);
      return g;
    });
  }

  private hexCeiling(): THREE.BufferGeometry {
    return this.geometry("ceiling", () => {
      const g = new THREE.CircleGeometry(
        this.radius,
        6,
        this.gridAngle + STEP / 2,
      );
      g.rotateX(Math.PI / 2);
      return g;
    });
  }

  private ventCeiling(radius: number): THREE.BufferGeometry {
    return this.geometry("ventCeiling" + radius, () => {
      const shape = new THREE.Shape();
      for (let i = 0; i <= 6; i++) {
        const a = this.gridAngle + STEP / 2 + i * STEP;
        const x = Math.cos(a) * this.radius;
        const y = Math.sin(a) * this.radius;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.holes.push(new THREE.Path().absarc(0, 0, radius, 0, Math.PI * 2, true));
      return new THREE.ShapeGeometry(shape, 24).rotateX(Math.PI / 2);
    });
  }

  private hexRing(
    inner: number,
    outer: number,
    faceDown: boolean,
  ): THREE.BufferGeometry {
    return this.geometry(`ring:${inner}:${faceDown}`, () => {
      const corner = this.gridAngle + STEP / 2;
      const g = new THREE.RingGeometry(
        this.radius * inner,
        this.radius * outer,
        6,
        1,
        faceDown ? corner : -corner,
      );
      g.rotateX(faceDown ? Math.PI / 2 : -Math.PI / 2);
      return g;
    });
  }

  private add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private box(
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
  ): void {
    const geo=this.geometry('unit-wall',()=>new THREE.BoxGeometry(1,1,1));
    const block=this.add(this.shell,geo,mat);
    block.position.set(x,y,0).applyQuaternion(parent.quaternion).add(parent.position);
    block.quaternion.copy(parent.quaternion);
    block.scale.set(w,h,d);
  }
}
