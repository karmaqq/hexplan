/* ═══════════════════════════════════════════════════════════════════════════ */
/*                         HAREKET KURALLARI (saf)                             */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Tırmanma, asılma ve zıplama zamanlaması. Three.js'e bağımlı değildir;      */
/*  böylece tarayıcı olmadan Node'da test edilebilir (tests/hareket.test.ts).   */
/*  Yalnızca düz TypeScript kullanır (enum, namespace, parametre özelliği yok). */

/** Çarpışan kutu. rooms/types.ts içindeki Box ile aynı biçimde. */
export type Solid = {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  /** true ise tırmanılamaz ve tutunulamaz (kapı paneli gibi) */
  noClimb?: boolean;
  /** Döndürülmüş kutular (kapı kenarı, lento) tırmanış aramasına girmez */
  rot?: number;
};

export type Point = { x: number; y: number; z: number };

/** Yerden tırmanılabilen en düşük ve en yüksek kenar (ayak hizasından) */
export const MANTLE_MIN = 0.35;
export const MANTLE_MAX = 1.6;
/** Gövde kenara en fazla bu kadar uzaksa tırmanma / tutunma başlar */
export const MANTLE_REACH = 0.42;
export const MANTLE_TIME = 0.55;
export const HANG_CLIMB_TIME = 0.75;
/** Asılı gövdenin ayak hizası, kenarın bu kadar altında olur */
export const HANG_DROP = 1.95;
/** Havadayken kenar ayaktan bu aralıkta ise tutunulur */
export const HANG_MIN = 0.9;
export const HANG_MAX = 2.6;
export const HANG_REACH = 0.42;
/** Kenardan ayrıldıktan sonra hâlâ zıplanabilen süre */
export const COYOTE_TIME = 0.1;
/** Zıplama tuşu, yere değmeden bu kadar önce basılmış sayılır */
export const JUMP_BUFFER = 0.12;
/** Hareket yönü kenarın yönüyle en az bu kadar örtüşmeli (cos) */
const FACING_MIN = 0.6;
/** Tırmanılacak kenarın üstünde en az bu kadar boşluk olmalı */
const CLEARANCE = 1.6;
/** Kenarın içine doğru hedef mesafesi: gövde yüzeyin 0.3 birim içine iner */
const LAND_INSET = 0.3;

export type LedgeHit = {
  /** Kenarın yüksekliği (üst yüzey) */
  top: number;
  /** Tırmanma bitince gövdenin ineceği x, z */
  tx: number;
  tz: number;
  /** Gövdenin kutuya uzaklığı */
  dist: number;
};

const clamp = (v: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, v));

const smoothstep = (x: number, a: number, b: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Kenarın üstünde, hedef noktanın hemen üzerinde bir engel var mı */
function blockedAbove(
  tx: number,
  tz: number,
  top: number,
  self: Solid,
  obstacles: readonly Solid[],
  radius: number,
): boolean {
  return obstacles.some(
    (o) =>
      o !== self &&
      o.y0 < top + CLEARANCE &&
      o.y1 > top + 0.05 &&
      Math.abs(tx - o.x) < o.w / 2 + radius &&
      Math.abs(tz - o.z) < o.d / 2 + radius,
  );
}

/**
 * Gövdenin önündeki en yakın kenarı bulur.
 * minRise / maxRise: kenarın ayak hizasından yüksekliği aralığı.
 * grab: true ise havadaki tutunma kuralları (yüksek kenar, tırmanılamayan kutular hariç).
 */
function findLedge(
  p: Point,
  yaw: number,
  obstacles: readonly Solid[],
  radius: number,
  minRise: number,
  maxRise: number,
  reach: number,
  grab: boolean,
): LedgeHit | null {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let best: LedgeHit | null = null;

  for (const b of obstacles) {
    if (b.rot !== undefined || (grab && b.noClimb)) continue;
    const top = b.y1;
    const rise = top - p.y;
    if (rise < minRise || rise > maxRise) continue;
    // Asılı gövdenin ayakları zeminin altına inemez
    if (grab && top - HANG_DROP < 0) continue;

    // Gövdeye en yakın kenar noktası
    const cx = clamp(p.x, b.x - b.w / 2, b.x + b.w / 2);
    const cz = clamp(p.z, b.z - b.d / 2, b.z + b.d / 2);
    const dist = Math.hypot(p.x - cx, p.z - cz);
    if (dist < 0.05 || dist > radius + reach) continue;

    // Kenar, gövdenin gittiği yönde olmalı
    const facing = ((cx - p.x) * fx + (cz - p.z) * fz) / dist;
    if (facing < FACING_MIN) continue;

    // İniş noktası kutunun içinde ve kenardan yeterince uzakta olmalı
    const step = dist + LAND_INSET;
    const tx = p.x + fx * step;
    const tz = p.z + fz * step;
    if (Math.abs(tx - b.x) > b.w / 2 - 0.1 || Math.abs(tz - b.z) > b.d / 2 - 0.1) continue;
    if (blockedAbove(tx, tz, top, b, obstacles, radius)) continue;

    if (!best || dist < best.dist) best = { top, tx, tz, dist };
  }
  return best;
}

/** Yerdeyken önündeki alçak kenara tırmanma */
export function findMantleLedge(
  p: Point,
  yaw: number,
  obstacles: readonly Solid[],
  radius: number,
): LedgeHit | null {
  return findLedge(p, yaw, obstacles, radius, MANTLE_MIN, MANTLE_MAX, MANTLE_REACH, false);
}

/** Havadayken yüksek bir kenara tutunma */
export function findHangLedge(
  p: Point,
  yaw: number,
  obstacles: readonly Solid[],
  radius: number,
): LedgeHit | null {
  return findLedge(p, yaw, obstacles, radius, HANG_MIN, HANG_MAX, HANG_REACH, true);
}

/**
 * Tırmanma yolu, t: 0..1. Önce yukarı çıkar (duvara takılmaz), sonra üste doğru ilerler.
 */
export function climbPath(
  t: number,
  start: Point,
  top: number,
  tx: number,
  tz: number,
): Point {
  const up = smoothstep(t, 0, 0.5);
  const across = smoothstep(t, 0.4, 1);
  return {
    x: start.x + (tx - start.x) * across,
    y: start.y + (top - start.y) * up,
    z: start.z + (tz - start.z) * across,
  };
}

/**
 * Zıplama niyeti: coyote süresi (kenardan ayrılınca kısa bir pencere)
 * ve zıplama tamponu (yere değmeden önce basılan tuş).
 */
export class JumpIntent {
  private coyote = 0;
  private buffer = 0;

  /** Her karede çağrılır */
  step(dt: number, grounded: boolean): void {
    this.coyote = grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);
  }

  /** Zıplama tuşuna basıldı */
  press(): void {
    this.buffer = JUMP_BUFFER;
  }

  /** Bekleyen bir zıplama isteği var mı */
  get pending(): boolean {
    return this.buffer > 0;
  }

  /** Şu an zıplanabilir mi (yerde ya da coyote penceresinde) */
  get available(): boolean {
    return this.coyote > 0;
  }

  /** İstek kullanıldı; tampon ve coyote sıfırlanır */
  consume(): void {
    this.buffer = 0;
    this.coyote = 0;
  }
}
