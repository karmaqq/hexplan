/* ═══════════════════════════════════════════════════════════════════════════ */
/*                     DÖNDÜRÜLMÜŞ KUTU MATEMATİĞİ (saf)                       */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Altıgen odaların kenarları eksenle hizalı değildir. Bu yüzden engel        */
/*  kutusu isteğe bağlı rot (Y ekseni etrafında dönüş) taşıyabilir.            */
/*  Yerel eksenler: x = teğet (kenar boyunca), z = normal (kenara dik).        */
/*  Dünya -> yerel: lx = dx·cos − dz·sin, lz = dx·sin + dz·cos                 */

export type Oriented = {
  x: number;
  z: number;
  w: number;
  d: number;
  rot?: number;
};

/** Noktanın kutunun yerel koordinatlarındaki yeri */
export function toLocal(b: Oriented, x: number, z: number): { lx: number; lz: number } {
  const rot = b.rot ?? 0;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const dx = x - b.x;
  const dz = z - b.z;
  return { lx: dx * c - dz * s, lz: dx * s + dz * c };
}

/** Yarıçaplı daire (gövde) kutuya değiyor mu */
export function orientedTouches(b: Oriented, x: number, z: number, radius: number): boolean {
  const { lx, lz } = toLocal(b, x, z);
  const dx = Math.max(Math.abs(lx) - b.w / 2, 0);
  const dz = Math.max(Math.abs(lz) - b.d / 2, 0);
  return dx * dx + dz * dz < radius * radius;
}

/**
 * Dairenin kutudan dışarı itilmesi gereken dünya vektörü.
 * Örtüşme yoksa null. Merkez kutunun içindeyse en yakın kenardan çıkarılır.
 */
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
    // Merkez içeride: en kısa eksende dışarı
    if (hx - Math.abs(lx) < hz - Math.abs(lz)) {
      px = (Math.sign(lx) || 1) * (hx + radius) - lx;
      pz = 0;
    } else {
      px = 0;
      pz = (Math.sign(lz) || 1) * (hz + radius) - lz;
    }
  }
  // Yerelden dünyaya: x̂ = (c, −s), ẑ = (s, c)
  return { x: px * c + pz * s, z: -px * s + pz * c };
}
