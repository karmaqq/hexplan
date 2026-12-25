/* Merdiven: oyundaki tek tırmanma yolu (saf, Three.js içermez). */

export type Point = { x: number; y: number; z: number };

export type Ladder = {
  /** Gövdenin durduğu ayak noktası (dünya) */
  x: number;
  z: number;
  /** Tırmanırken bakılan yön */
  yaw: number;
  /** Üst yüzeyin yüksekliği */
  top: number;
  /** Tepede inilecek nokta */
  exitX: number;
  exitZ: number;
  /** false ise kullanılamaz (ör. parkur inikken) */
  active: boolean;
};

/** Basamaklarda geçen süre payı; kalanı tepeye çıkıştır */
export const LADDER_PART = 0.65;
/** Tepeye çıkış ayaklar kenarın bu kadar altındayken başlar */
const TOP_OUT = 1.2;
const REACH = 0.8;

export function findLadder(p: Point, ladders: readonly Ladder[]): Ladder | null {
  return ladders.find((l) => l.active && p.y < 0.3 && Math.hypot(p.x - l.x, p.z - l.z) < REACH) ?? null;
}

/** Kesintisiz tırmanışın süresi */
export const ladderTime = (l: Ladder): number => 0.9 + l.top * 0.55;

const smooth = (v: number): number => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** t 0..1: ayak noktasına yanaş, basamakları çık, üst yüzeye adım at */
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
