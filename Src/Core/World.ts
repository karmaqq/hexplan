import defaults from './Defaults.json';
import { coreCall, coreData, coreNumber, hasCore } from './CoreBridge';

export const CROUCH_RATIO = 0.73;
export const BOOTS_SPEED = 1.5;
export const POISON_ROOM = 31;

export const BAG_SIZE = coreNumber('BAG_SIZE');
export const CHEST_SIZE = coreNumber('CHEST_SIZE');

export type DoorType = 'A' | 'P' | 'L' | 'S' | 'T' | 'K';

const TABLE = coreData('DOORS_TABLE');

export type Door = { a: number; b: number; type: DoorType; flag?: string };

const rules: Record<string, { kind: string }> = JSON.parse(coreData('RULES_JSON'));
export const SEAL_KEYS = Object.keys(rules).filter(key => rules[key].kind === 'seal');
export const sealCharges = () => SEAL_KEYS.filter(k => !game.openLocks.includes(k)).length;
export const driftGateReady = () => game.driftSolved || game.driftNodes[0];

export const DOORS: Door[] = TABLE.trim().split(/\s+/).map((s) => {
  const m = /^(\d+)-(\d+)([APLSTK])(?::(\w+))?$/.exec(s)!;
  return { a: Number(m[1]), b: Number(m[2]), type: m[3] as DoorType, flag: m[4] };
});

export function driftPlate(tick: number, offset: number): number {
  const id = (tick * 17 + offset) % (ROOM_DEFS.length - 1);
  return id < 34 ? id : id + 1;
}

export function driftNumber(id: number): number {
  for (const [first, last] of [[1, 6], [7, 18], [19, 36]]) {
    if (id >= first && id <= last) return id === last ? first : id + 1;
  }
  return id;
}

export function reachable(from: number, flags: readonly string[]): Set<number> {
  const seen = new Set([from]);
  for (const id of seen) {
    for (const d of DOORS) {
      if (d.flag && !flags.includes(d.flag === 'ekip' ? 'exposed' : d.flag)) continue;
      if (d.a === id) seen.add(d.b);
      else if (d.b === id && d.type !== 'T') seen.add(d.a);
    }
  }
  return seen;
}

export const LAMP_STAND = {
  ring: 0.19 * Math.cos(Math.PI / 6),
  angle: Math.PI / 6,
  height: 0.9,
  turn: Math.PI / 3,
};

export function lampStandOffset(radius: number): { x: number; z: number } {
  const d = radius * LAMP_STAND.ring;
  return { x: Math.cos(LAMP_STAND.angle) * d, z: Math.sin(LAMP_STAND.angle) * d };
}

export const CONFIG = defaults;

export type AppConfig = typeof CONFIG;

export const WORLD_BUILD_KEYS = [
  'hexRadius',
  'wallHeight',
  'wallThickness',
  'floorThickness',
  'doorWidth',
  'doorHeight',
  'zoneDensity',
  'zoneDimming',
  'showCeiling',
  'showLabels',
  'floorColor',
  'wallColor',
  'wallTopColor',
  'doorFrameColor',
  'activeRoomColor',
] as const satisfies ReadonlyArray<keyof AppConfig['world']>;

export const DEFAULT_CONFIG: AppConfig = structuredClone(CONFIG);

export function restoreDefaultConfig(): void {
  for (const section of Object.keys(DEFAULT_CONFIG) as Array<keyof AppConfig>) {
    Object.assign(CONFIG[section], DEFAULT_CONFIG[section]);
  }
}

export type EdgeMode = 'closed' | 'two-way' | 'one-way' | 'locked' | 'drift' | 'panel' | 'laser';

export type RoomDef = {
  id: number;
  label: string;
  role: 'hub' | 'chest' | 'danger' | 'sanctuary' | 'drift' | 'mechanic' | 'empty';
  note: string;
};

export const ROOM_DEFS: RoomDef[] = JSON.parse(coreData('ROOM_DEFS_JSON'));
export const CHEST_ROOMS: readonly number[] = ROOM_DEFS.filter(room => room.role === 'chest').map(room => room.id);

export type Axial = { q: number; r: number };

export const DIRS: Axial[] = JSON.parse(coreData('DIRS_JSON'));

export function dirAngle(dir: Axial, radius: number): number {
  const p = axialToWorld(dir.q, dir.r, radius);
  return Math.atan2(p.z, p.x);
}

export function buildClockwiseHexCoords(): Axial[] {
  const result: Axial[] = [{ q: 0, r: 0 }];
  for (let ring = 1; ring <= 3; ring++) {
    let cq = ring;
    let cr = -ring;
    const startDir = 2;
    const ringCells: Axial[] = [];
    for (let side = 0; side < 6; side++) {
      const dir = DIRS[(startDir + side) % 6];
      for (let step = 0; step < ring; step++) {
        ringCells.push({ q: cq, r: cr });
        cq += dir.q;
        cr += dir.r;
      }
    }
    const shift = ring;
    const rotated = ringCells.slice(shift).concat(ringCells.slice(0, shift));
    result.push(...rotated);
  }
  return result;
}

export function axialToWorld(q: number, r: number, radius: number): { x: number; z: number } {
  const x = radius * Math.sqrt(3) * (q + r / 2);
  const z = radius * 1.5 * r;
  return { x, z };
}

export function buildCoordIndex(coords: Axial[]): Map<string, number> {
  return new Map(coords.map((c, i) => [`${c.q},${c.r}`, i]));
}

export function getNeighbors(id: number, coords: Axial[], index: Map<string, number>): Array<number | null> {
  const { q, r } = coords[id];
  return DIRS.map((d) => {
    const target = index.get(`${q + d.q},${r + d.r}`);
    return target === undefined ? null : target;
  });
}

export function edgeAllowsPass(mode: EdgeMode): boolean {
  return mode === 'two-way' || mode === 'one-way' || mode === 'drift' || mode === 'panel' || mode === 'laser';
}

const EDGE_KEY = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

const EDGE_MODES: Record<DoorType, EdgeMode> = {
  A: 'two-way', P: 'panel', L: 'laser', S: 'drift', T: 'one-way',
  K: 'two-way',
};

const EDGE_TABLE: Record<string, EdgeMode> = Object.fromEntries(
  DOORS.map((d) => [EDGE_KEY(d.a, d.b), EDGE_MODES[d.type]]),
);

export function createAllEdges(neighbors: Array<Array<number | null>>): EdgeMode[][] {
  const edges: EdgeMode[][] = neighbors.map((n) => n.map((): EdgeMode => 'closed'));

  neighbors.forEach((list, id) => {
    list.forEach((other, i) => {
      if (other === null || other < id) return;
      const back = (i + 3) % 6;
      const key = EDGE_KEY(id, other);
      const mode = EDGE_TABLE[key] ?? 'closed';
      edges[id][i] = mode;
      edges[other][back] = mode;
    });
  });

  return edges;
}

export type RoomState = RoomDef & {
  axial: Axial;
  center: { x: number; z: number };
  neighbors: Array<number | null>;
  edges: EdgeMode[];
  edgeAngles: number[];
};

export type WorldState = {
  rooms: RoomState[];
  coordIndex: Map<string, number>;
  radius: number;
};

type WorldLayout = {
  rooms: RoomDef[];
  coords: Axial[];
  neighbors: Array<Array<number | null>>;
  edges: EdgeMode[][];
};

let layout: WorldLayout | undefined;

export function buildWorldState(): WorldState {
  const native = layout && structuredClone(layout);
  const coords = native?.coords ?? buildClockwiseHexCoords();
  const definitions = native?.rooms ?? ROOM_DEFS;
  const coordIndex = buildCoordIndex(coords);
  const radius = CONFIG.world.hexRadius;

  const neighborMap = native?.neighbors ?? definitions.map((_, id) => getNeighbors(id, coords, coordIndex));
  const allEdges = native?.edges ?? createAllEdges(neighborMap);

  const rooms: RoomState[] = definitions.map((def, id) => {
    const axial = coords[id];
    const center = axialToWorld(axial.q, axial.r, radius);
    const neighbors = neighborMap[id];
    const edges = allEdges[id];
    const edgeAngles = DIRS.map((d) => dirAngle(d, radius));
    return { ...def, axial, center, neighbors, edges, edgeAngles };
  });

  return { rooms, coordIndex, radius };
}

export const POOL_ROOMS = [13, 23];
export const QUARANTINE_TIME = 12;
export const echoLesson = { step: -1 };
export const bagFull = { at: Number.NEGATIVE_INFINITY };
export const carrier = { y: 0.7 };
export const BENCH = { room: 4, x: -2.4, z: -1.6 };
export const quarantine = { left: 0, armed: false, catching: false, impact: -1, result: 0, hold: 0 };
export const SEAL_SITE = { x: coreNumber('SEAL_SITE_X'), z: coreNumber('SEAL_SITE_Z') };
export const BRIDGE_BAY={landing:1.92,length:2.6};
export const POOL_DEPTH = 2.2;
export const poolRadius = (hexRadius: number): number => hexRadius * 0.6;

export function basinExtent(x: number, z: number): number {
  return Math.max(Math.abs(x), (Math.abs(x) + Math.sqrt(3) * Math.abs(z)) / 2);
}

export function poolAt(x: number, z: number, world: WorldState): { x: number; z: number; r: number } | null {
  const r = poolRadius(world.radius);
  for (const id of POOL_ROOMS) {
    const c = world.rooms[id].center;
    if (id === 13) {
      const face = world.radius * Math.sqrt(3) / 2;
      if (basinExtent(x - c.x, z - c.z) < face) return { x: c.x, z: c.z, r: face };
    } else if (Math.hypot(x - c.x, z - c.z) < r) return { x: c.x, z: c.z, r };
  }
  return null;
}

export type ItemId = 'uvLamp' | 'headset' | 'wood' | 'nails' | 'rope' | 'bridge' | 'fuse' | 'seal' | 'gear' | 'bag' | 'stone' | 'boots' | 'valve' | 'coreWater' | 'coreSound' | 'coreLight';

export type Spawn = { item: ItemId; room: number; x: number; z: number; y?: number; needs?: ItemId };

export const SPAWNS: readonly Spawn[] = JSON.parse(coreData('SPAWNS_JSON'));

const SAVE_KEY = 'hexplan-save';
const VERSION = coreNumber('VERSION');
export const BRIDGE_COST: Readonly<Record<'wood' | 'nails' | 'rope', number>> = JSON.parse(coreData('BRIDGE_COST_JSON'));

const fresh = () => ({
  version: VERSION,
  room: 0,
  visited: [0] as number[],
  slots: Array<ItemId | null>(BAG_SIZE).fill(null),
  selected: 0,
  pickups: SPAWNS.filter((s) => s.item !== 'nails').map((s): Spawn => ({ ...s })),
  chest: Array.from({ length: CHEST_SIZE }, (_, i): ItemId | null => i === 0 ? 'nails' : null),
  counts: { wood: 0, nails: 0, rope: 0 },
  crafted: false,
  headsetTaken: false,
  headsetOn: false,
  hasBoots: false,
  hasUv: false,
  lampOut: false,
  soundSolved: false,
  listenSolved: false,
  driftSolved: false,
  driftNodes: [false, false, false],
  listenStep: 0,
  listenDone: [false, false, false],
  hatchOpen: false,
  digits: [0, 0, 0, 0],
  codeSolved: false,
  openLocks: [] as string[],
  journalRead: false,
  fuseIn: false,
  lessons: [] as string[],
  introDone: false,
  benchSeen: false,
});

export type GameState = ReturnType<typeof fresh>;

function fitStorage(state: GameState): void {
  const extra = state.slots.splice(BAG_SIZE).filter((id): id is ItemId => !!id && id !== 'stone');
  if (state.chest.length !== CHEST_SIZE) {
    const old = state.chest.filter((id): id is ItemId => !!id);
    extra.push(...old.splice(CHEST_SIZE));
    state.chest = Array.from({ length: CHEST_SIZE }, (_, i) => old[i] ?? null);
  }
  extra.forEach((item, n) => {
    const free = state.chest.indexOf(null);
    if (free >= 0) state.chest[free] = item;
    else state.pickups.push({ item, room: 8, x: -1.6 + n * 0.8, z: 2.6 });
  });
  while (state.slots.length < BAG_SIZE) state.slots.push(null);
  if (state.selected >= BAG_SIZE) state.selected = 0;
}

function restoreLost(state: GameState): void {
  const open = (flag: string) => state.openLocks.includes(flag);
  const lost = (item: ItemId) => !state.slots.includes(item) && !state.chest.includes(item) && !state.pickups.some((p) => p.item === item);
  const respawn = (item: ItemId) => state.pickups.push(...SPAWNS.filter((s) => s.item === item).map((s): Spawn => ({ ...s })));
  if (!state.hasUv && lost('uvLamp')) respawn('uvLamp');
  if (!state.fuseIn && !open('guc') && lost('fuse')) respawn('fuse');
  if (open('kol11') && !open('muhur12')) state.openLocks.push('muhur12');
  if (SEAL_KEYS.every(open) && !open('muhur')) state.openLocks.push('muhur');
  if (open('muhur')) {
    if (!open('muhur12')) state.openLocks = state.openLocks.filter(k => k !== 'muhur');
    for (const key of ['muhur3', 'muhur10']) if (!open(key)) state.openLocks.push(key);
  }
  if (open('kasa') && !open('muhur') && lost('seal')) {
    const free = state.slots.indexOf(null);
    if (free >= 0) state.slots[free] = 'seal';
    else state.pickups.push({ item: 'seal', room: 22, ...SEAL_SITE });
  }
  (['coreWater', 'coreSound', 'coreLight'] as const).forEach((item, i) => {
    if (!open(`core${i}`) && lost(item)) respawn(item);
  });
  if (!open('disli') && lost('gear')) respawn('gear');
  if (!state.crafted) {
    for (const item of ['wood', 'rope'] as const) {
      const held = [...state.slots, ...state.chest].filter(id => id === item).length;
      const floor = state.pickups.filter(p => p.item === item);
      let missing = BRIDGE_COST[item] - state.counts[item] - held - floor.length;
      const sites = SPAWNS.filter(p => p.item === item);
      sites.sort((a,b) => Number(floor.some(p => p.room === a.room)) - Number(floor.some(p => p.room === b.room)));
      for (const site of sites) if (missing-- > 0) state.pickups.push({ ...site });
    }
    if (!state.counts.nails && lost('nails')) {
      const free = state.chest.indexOf(null);
      if (free >= 0) state.chest[free] = 'nails';
      else respawn('nails');
    }
  } else if (!open('bridge') && lost('bridge')) {
    state.pickups.push({ item: 'bridge', room: 4, x: -2.4, z: -1.6, y: 1.2 });
  }
}

function readSave(): (Partial<GameState> & { hasSeal?: boolean }) | null {
  try {
    return JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
  } catch (error) {
    console.warn('Kayıt okunamadı', error);
    return null;
  }
}

function loadBrowserSave(): GameState {
  try {
    const saved = readSave();
    if (saved && (saved.version === VERSION || saved.version === 4 || saved.version === 3)) {
      const state = { ...fresh(), ...saved, version: VERSION };
      if ('hasSeal' in state) {
        if (state.hasSeal && !state.openLocks.includes('kasa')) state.openLocks.push('kasa');
        delete state.hasSeal;
      }
      if (saved.version === 3) {
        const migrate = (id: ItemId | null) => String(id) === 'raft' ? 'bridge' as const : id;
        state.slots = state.slots.map(migrate);
        state.chest = state.chest.map(migrate);
        for (const p of state.pickups) p.item = migrate(p.item)!;
        state.openLocks = state.openLocks.map(f => f === 'sal' ? 'bridge' : f)
          .filter(f => f !== 'kol34' || [0,1,2].every(i => state.openLocks.includes('core'+i)));
      }
      if (state.openLocks.includes('ray30') && !state.openLocks.includes('exposed')) state.openLocks.push('exposed');
      if (!saved.listenDone) state.listenDone = state.listenDone.map((_, i) => state.listenSolved || i < state.listenStep);
      if (saved.introDone === undefined) state.introDone = state.hasUv || state.lessons.includes('look');
      if (!state.hasBoots && !state.pickups.some((p) => p.item === 'boots')) {
        state.pickups.push({ item: 'boots', room: 17, x: 0, z: 0.75 });
      }
      if (saved.version !== VERSION) {
        if (state.room === 24 && !state.openLocks.includes('pres')) state.openLocks.push('pres');
        if ((state.room === 24 || state.room === 25) && !state.openLocks.includes('golge')) state.openLocks.push('golge');
        for (const p of state.pickups) {
          if (p.item === 'coreSound' && p.room === 26 && !p.x && !p.z) p.room = 24;
        }
      }
      fitStorage(state);
      for (const p of state.pickups) if (p.item === 'gear' && p.room === 25 && p.x === 0 && p.z === 0) Object.assign(p, { x: 4.2, z: 2.4 });
      for (const p of state.pickups) if (p.item === 'boots' && p.room === 17 && p.x === 0 && p.z === 0) p.z = 0.75;
      for (const p of state.pickups) if (p.item === 'coreLight' && p.room === 32 && p.x === 0 && p.z === 0) p.y = 1.26;
      restoreLost(state);
      return state;
    }
  } catch (error) {
    console.warn('Kayıt okunamadı', error);
  }
  return fresh();
}

let runTemplate: GameState | undefined;
export const game: GameState = hasCore() ? fresh() : loadBrowserSave();

export async function loadGame(): Promise<void> {
  if (!hasCore()) return;
  const saved = readSave();
  const legacy = saved && (saved.version === VERSION || saved.version === 4 || saved.version === 3) ? saved : null;
  const response = await coreCall<{ layout: WorldLayout; initial: GameState; migrated: GameState | null }>(
    'core_bootstrap', { raw: legacy ? JSON.stringify(legacy) : '' },
  );
  const { initial, migrated } = response;
  if (initial.version !== VERSION) throw new Error('Oyun çekirdeğinin kayıt sürümü uyumsuz.');
  layout = response.layout;
  runTemplate = initial;
  if (legacy) {
    if (migrated) {
      const { hasSeal: _legacy, ...fields } = legacy;
      Object.assign(game, { ...fields, ...migrated });
      return;
    }
    console.warn('Kayıt okunamadı');
  }
  Object.assign(game, structuredClone(initial));
}

export function visit(room: number): void {
  if (!game.visited.includes(room)) game.visited.push(room);
}

let lastSaved = '';
let wiped = false;

export function saveGame(): void {
  if (wiped) return;
  const data = JSON.stringify(game);
  if (data === lastSaved) return;
  try {
    localStorage.setItem(SAVE_KEY, data);
    lastSaved = data;
  } catch (error) {
    console.warn('Oyun kaydedilemedi', error);
  }
}

export function resetRun(): void {
  const initial = runTemplate ? structuredClone(runTemplate) : fresh();
  const { slots, chest, counts } = game;
  slots.splice(0, slots.length, ...initial.slots);
  chest.splice(0, chest.length, ...initial.chest);
  Object.assign(counts, initial.counts);
  Object.assign(game, initial, { slots, chest, counts, introDone: true });
  quarantine.left = 0;
  quarantine.armed = false;
  quarantine.catching = false;
  quarantine.impact = -1;
  quarantine.result = quarantine.hold = 0;
  echoLesson.step = -1;
  bagFull.at = Number.NEGATIVE_INFINITY;
  carrier.y = 0.7;
  saveGame();
}

export function resetGame(): boolean {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('Kayıt silinemedi', error);
    return false;
  }
  wiped = true;
  location.reload();
  return true;
}
