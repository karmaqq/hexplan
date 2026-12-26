import { BAG_SIZE, CHEST_SIZE } from './level';
export type ItemId = 'uvLamp' | 'headset' | 'wood' | 'nails' | 'rope' | 'raft' | 'fuse' | 'seal' | 'gear' | 'bag' | 'stone' | 'boots';

export type Spawn = { item: ItemId; room: number; x: number; z: number; y?: number; needs?: ItemId };

export const SPAWNS: readonly Spawn[] = [
  { item: 'uvLamp', room: 0, x: 0, z: 0 },
  { item: 'wood', room: 16, x: 0, z: 0 },
  { item: 'nails', room: 10, x: 2.5, z: 2 },
  { item: 'rope', room: 19, x: 0, z: 0 },
  { item: 'fuse', room: 5, x: 0, z: -3, needs: 'headset' },
  { item: 'seal', room: 22, x: 0, z: 1 },
  { item: 'gear', room: 25, x: 0, z: 0 },
  { item: 'boots', room: 17, x: 0, z: 0 },
];

const SAVE_KEY = 'hexplan-save';
const VERSION = 2;

const fresh = () => ({
  version: VERSION,
  room: 0,
  visited: [0] as number[],
  slots: [null, null] as Array<ItemId | null>,
  selected: 0,
  pickups: SPAWNS.map((s): Spawn => ({ ...s })),
  chest: [null, null, null, null] as Array<ItemId | null>,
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
  hatchOpen: false,
  digits: [0, 0, 0, 0],
  codeSolved: false,
  openLocks: [] as string[],
  journalRead: false,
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

function load(): GameState {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<GameState> | null;
    if (saved?.version === VERSION) {
      const state = { ...fresh(), ...saved };
      if (!state.hasBoots && !state.pickups.some((p) => p.item === 'boots')) {
        state.pickups.push({ item: 'boots', room: 17, x: 0, z: 0 });
      }
      fitStorage(state);
      return state;
    }
  } catch (error) {
    console.warn('Kayıt okunamadı', error);
  }
  return fresh();
}

export const game: GameState = load();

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

export function resetGame(): void {
  wiped = true;
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('Kayıt silinemedi', error);
  }
  location.reload();
}
