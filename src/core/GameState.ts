/* Oyunun tüm ilerlemesi tek yerde. Sahne nesneleri yalnızca bunu gösterir. */

export type ItemId = 'uvLamp' | 'headset' | 'wood' | 'nails' | 'rope' | 'raft' | 'fuse' | 'seal' | 'gear' | 'bag';

export type Spawn = { item: ItemId; room: number; x: number; z: number; y?: number; needs?: ItemId };

export const SPAWNS: readonly Spawn[] = [
  { item: 'uvLamp', room: 0, x: 2, z: 0 },
  { item: 'wood', room: 16, x: 0, z: 0 },
  { item: 'wood', room: 6, x: -3, z: 2 },
  { item: 'wood', room: 14, x: 3, z: 2 },
  { item: 'nails', room: 10, x: 2.5, z: 2 },
  { item: 'nails', room: 18, x: -3, z: 2 },
  { item: 'rope', room: 19, x: 0, z: 0 },
  { item: 'fuse', room: 5, x: 0, z: -3, needs: 'headset' },
  { item: 'bag', room: 17, x: 0, z: 1.5 },
  { item: 'seal', room: 22, x: 0, z: 1 },
  { item: 'gear', room: 25, x: 0, z: 0 },
];

const SAVE_KEY = 'hexplan-save';
const VERSION = 1;

const fresh = () => ({
  version: VERSION,
  room: 0,
  visited: [0] as number[],
  slots: [null, null, null, null] as Array<ItemId | null>,
  selected: 0,
  pickups: SPAWNS.map((s): Spawn => ({ ...s })),
  chest: [] as ItemId[],
  counts: { wood: 0, nails: 0, rope: 0 },
  crafted: false,
  headsetTaken: false,
  soundSolved: false,
  digits: [0, 0, 0, 0],
  codeSolved: false,
  openLocks: [] as string[],
});

export type GameState = ReturnType<typeof fresh>;

function load(): GameState {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<GameState> | null;
    if (saved?.version === VERSION) return { ...fresh(), ...saved };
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

/** Kaydı siler ve baştan başlatır */
export function resetGame(): void {
  wiped = true;
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('Kayıt silinemedi', error);
  }
  location.reload();
}
