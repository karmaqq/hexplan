import defaults from './Defaults.json';
import { bootstrapCore, coreData, coreNumber, coreRooms } from './CoreBridge';

export const CROUCH_RATIO = 0.73;
export const BOOTS_SPEED = 1.5;
export const POISON_ROOM = 31;

export const BAG_SIZE = coreNumber('BAG_SIZE');
export const CHEST_SIZE = coreNumber('CHEST_SIZE');

export type DoorType = 'A' | 'P' | 'L' | 'S' | 'T' | 'K';

const TABLE = coreData('DOORS_TABLE');

export type Door = { a: number; b: number; type: DoorType; flag?: string };

export type DoorRule = {
  kind: 'seal' | 'gear' | 'bridge' | 'side' | 'hatch';
  item?: ItemId;
  from?: readonly number[];
  keep?: boolean;
  needs?: string;
  manual?: string;
  route?: boolean;
};

export const DOOR_RULES: Readonly<Record<string, DoorRule>> = JSON.parse(coreData('RULES_JSON'));
export const SEAL_KEYS = Object.keys(DOOR_RULES).filter(key => DOOR_RULES[key].kind === 'seal');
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
  return new Set(coreRooms({ from, flags }));
}

export function recoveryRooms(death: number): number[] {
  return coreRooms({ from: 0, flags: game.openLocks, visited: game.visited, death });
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

export function axialToWorld(q: number, r: number, radius: number): { x: number; z: number } {
  const x = radius * Math.sqrt(3) * (q + r / 2);
  const z = radius * 1.5 * r;
  return { x, z };
}

export function buildCoordIndex(coords: Axial[]): Map<string, number> {
  return new Map(coords.map((c, i) => [`${c.q},${c.r}`, i]));
}

export function edgeAllowsPass(mode: EdgeMode): boolean {
  return mode === 'two-way' || mode === 'one-way' || mode === 'drift' || mode === 'panel' || mode === 'laser';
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

function loadedLayout(): WorldLayout {
  if (!layout) throw new Error('Blood dünya düzeni yüklenmedi.');
  return layout;
}

export function worldCoords(): readonly Axial[] {
  return loadedLayout().coords;
}

export function buildWorldState(): WorldState {
  const { coords, rooms: definitions, neighbors: neighborMap, edges: allEdges } = structuredClone(loadedLayout());
  const coordIndex = buildCoordIndex(coords);
  const radius = CONFIG.world.hexRadius;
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
export function noiseBasinHeight(x: number, z: number, radius = CONFIG.world.hexRadius): number {
  const t = Math.min(1, Math.hypot(x, z) / (radius * 0.77));
  return -1.3 * (1 - t * t) ** 2;
}
export const QUARANTINE_TIME = 12;
export const echoLesson = { step: -1 };
export const bagFull = { at: Number.NEGATIVE_INFINITY };
export const carrier = { y: 0.7 };
export const BENCH = { room: 4, x: -2.4, z: -1.6 };
export const MAINTENANCE = { key: 'bakimAnahtari', gate: 'avluServis', inspected: 'avluOlceri', aligned: 'disBakimHizasi', lockerRoom: 29, courtRoom: 19 } as const;
export const RETURN_RIFT_USED = 'donusYarigiKullanildi';

export function maintenanceOpening(apothem: number) {
  return { angle: 0, offset: -0.36 * (apothem - 0.16), width: Math.max(1.66, CONFIG.player.radius * 2 + 0.38) };
}
export const quarantine = { left: 0, armed: false, catching: false, impact: -1, result: 0, hold: 0 };
export const SEAL_SITE = { x: coreNumber('SEAL_SITE_X'), z: coreNumber('SEAL_SITE_Z') };
export const BRIDGE_BAY={ reach: 1.55,landing:1.92,length:2.6};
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

const SAVE_KEY = 'hexplan-save';
const VERSION = coreNumber('VERSION');
export const BRIDGE_COST: Readonly<Record<'wood' | 'nails' | 'rope', number>> = JSON.parse(coreData('BRIDGE_COST_JSON'));

export type GameState = {
  version: number;
  room: number;
  visited: number[];
  slots: (ItemId | null)[];
  selected: number;
  pickups: Spawn[];
  chest: (ItemId | null)[];
  counts: Record<'wood' | 'nails' | 'rope', number>;
  crafted: boolean;
  headsetTaken: boolean;
  headsetOn: boolean;
  hasBoots: boolean;
  hasUv: boolean;
  lampOut: boolean;
  soundSolved: boolean;
  listenSolved: boolean;
  driftSolved: boolean;
  driftNodes: boolean[];
  listenStep: number;
  listenDone: boolean[];
  hatchOpen: boolean;
  digits: number[];
  codeSolved: boolean;
  openLocks: string[];
  journalRead: boolean;
  fuseIn: boolean;
  lessons: string[];
  introDone: boolean;
  benchSeen: boolean;
  journalRecovery?: Spawn[];
  journalFinds?: Spawn[];
  journalChest?: boolean;
  previousWatch?: 'alignment' | 'service' | 'rift' | 'walk';
};

let runTemplate: GameState | undefined;
export let game: GameState;

function journalPickups(entries: readonly Spawn[] | undefined): Spawn[] {
  return game.pickups.filter(pickup => entries?.some(entry =>
    entry.item === pickup.item && entry.room === pickup.room && entry.x === pickup.x && entry.z === pickup.z && entry.y === pickup.y));
}

export const recoveryPickups = (): Spawn[] => journalPickups(game.journalRecovery);
export const discoveredPickups = (): Spawn[] => journalPickups(game.journalFinds);

export function frequencyLinkReady(): boolean {
  return game.openLocks.includes('bridge') && game.visited.includes(29);
}

export async function loadGame(): Promise<void> {
  let raw = '';
  try {
    raw = localStorage.getItem(SAVE_KEY) ?? '';
  } catch (error) {
    console.warn('Kayıt okunamadı', error);
  }
  const response = await bootstrapCore<{ layout: WorldLayout; initial: GameState; migrated: GameState | null }>(raw);
  const { initial, migrated } = response;
  if (initial.version !== VERSION) throw new Error('Oyun çekirdeğinin kayıt sürümü uyumsuz.');
  if (raw && !migrated) console.warn('Kayıt okunamadı');
  layout = response.layout;
  runTemplate = initial;
  if (game) Object.assign(game, migrated ?? initial);
  else game = structuredClone(migrated ?? initial);
  game.journalRecovery = [];
  game.journalFinds = [];
  game.journalChest = false;
  game.previousWatch = undefined;
  if (migrated) {
    const metadata = JSON.parse(raw) as Pick<GameState, 'journalChest' | 'journalRecovery' | 'journalFinds' | 'previousWatch'> & { storyNotes?: unknown };
    game.journalChest = metadata.journalChest === true || game.lessons.includes('chest');
    if (Array.isArray(metadata.storyNotes) && metadata.storyNotes.includes('service') && !game.openLocks.includes(MAINTENANCE.inspected)) {
      game.openLocks.push(MAINTENANCE.inspected);
    }
    const previous = metadata.previousWatch;
    if (previous === 'alignment' || previous === 'service' || previous === 'rift' || previous === 'walk') game.previousWatch = previous;
    const restore = (saved: Spawn[] | undefined) => journalPickups(Array.isArray(saved)
      ? saved.filter(entry => entry && typeof entry === 'object') : []);
    game.journalRecovery = restore(metadata.journalRecovery);
    game.journalFinds = restore(metadata.journalFinds);
  }
}

export const sessionVisited = new Set([0]);

export function visit(room: number): void {
  sessionVisited.add(room);
  if (!game.visited.includes(room)) game.visited.push(room);
}

let lastSaved = '';
let wiped = false;

export function saveGame(): void {
  if (wiped) return;
  if (game.journalRecovery?.length) game.journalRecovery = recoveryPickups();
  if (game.journalFinds?.length) game.journalFinds = discoveredPickups();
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
  if (!runTemplate) throw new Error('Blood başlangıç durumu yüklenmedi.');
  const initial = structuredClone(runTemplate);
  const previousWatch = game.openLocks.includes(MAINTENANCE.aligned) ? 'alignment'
    : game.openLocks.includes(MAINTENANCE.inspected) ? 'service'
    : game.openLocks.includes(RETURN_RIFT_USED) ? 'rift' : 'walk';
  const { slots, chest, counts } = game;
  slots.splice(0, slots.length, ...initial.slots);
  chest.splice(0, chest.length, ...initial.chest);
  Object.assign(counts, initial.counts);
  Object.assign(game, initial, { slots, chest, counts, introDone: true, journalRecovery: [], journalFinds: [], journalChest: false, previousWatch });
  sessionVisited.clear();
  sessionVisited.add(0);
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
