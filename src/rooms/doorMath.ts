/* ═══════════════════════════════════════════════════════════════════════════ */
/*                      KAPI ZAMANLAMASI VE LAZER KURALLARI (saf)              */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Panel kapı ve lazer kapısının davranış sayıları. Three.js içermez.          */

/** Panelin tam açılma süresi (sn). Panel yana kayarak duvara girer. */
export const PANEL_SLIDE_TIME = 0.6;
/** Açık panel, kimse geçitte değilken bu kadar sonra kendiliğinden kapanır */
export const PANEL_HOLD = 2.5;
/** Panelin E ile açılma menzili (oyuncudan kapı merkezine) */
export const PANEL_REACH = 2.2;
/** Geçitte duran oyuncu varken panel kapanmaz */
export const PANEL_CLEAR = 1.4;

/** Lazer döngüsü: açık kalma süresi, toplam periyot ve açılmadan önceki uyarı */
export const LASER_ON = 1.2;
export const LASER_PERIOD = 3.0;
export const LASER_WARN = 0.4;
/** Lazer ışınlarının yükseklikleri (diz, bel, baş) */
export const LASER_HEIGHTS = [0.35, 1.0, 1.7] as const;

/** Panel ilerlemesi (0..1) için yanal kayma miktarı; yumuşak giriş ve çıkış */
export function panelOffset(progress: number, slide: number): number {
  const p = Math.min(1, Math.max(0, progress));
  return slide * p * p * (3 - 2 * p);
}

/** t anında lazer açık mı. phase kapıya özgü kaydırma (sn). */
export function laserOn(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle < LASER_ON;
}

/** Uyarı: açılmadan hemen önce kısa süreli yanıp sönme (görsel) */
export function laserWarning(t: number, phase: number): boolean {
  const cycle = ((t + phase) % LASER_PERIOD + LASER_PERIOD) % LASER_PERIOD;
  return cycle >= LASER_PERIOD - LASER_WARN;
}
