/* level.md §11: kapıların ve bayrakların tek kaynağı. Three.js içermez. */

/** A açık, P panel, L aralıklı lazer, S sapma, T tek yön (ilkten ikinciye), K kilitli */
export type DoorType = 'A' | 'P' | 'L' | 'S' | 'T' | 'K';

const TABLE = `
0-1A 0-2A 0-3A 0-4A 0-5A 0-6S
1-2A 1-6A 1-7A 1-8P 1-18A 2-3A 2-8P 2-10L
3-4A 3-10A 3-11K:muhur 3-12A 4-5A 4-13A 4-14A
5-6A 5-14P 5-15A 5-16A 6-16A 6-17A 6-18A
7-18A 7-19A 7-20T 8-21K:kol21
9-10K:guc 9-22K:kasa 9-23A 10-11K:muhur 10-24K:guc 11-12K:kol11 11-26T 12-27P
13-14A 13-29K:sal 15-16A 17-18A 17-35A 18-35S 18-36P 19-20K:kacis20 19-36A
21-22A 22-23K:kasa 23-24L 24-25A 25-26K:ses_cek 27-28K:kol28 28-29A 29-30K:disli
30-31A 31-32A 32-33A 33-34L 34-35K:kol34 35-36A`;

export type Door = { a: number; b: number; type: DoorType; flag?: string };

export const DOORS: Door[] = TABLE.trim().split(/\s+/).map((s) => {
  const m = /^(\d+)-(\d+)([APLSTK])(?::(\w+))?$/.exec(s)!;
  return { a: Number(m[1]), b: Number(m[2]), type: m[3] as DoorType, flag: m[4] };
});

/** Sapma kuralı: mor tabela aynı halkada saat yönünde bir sonraki numarayı yazar */
export function driftNumber(id: number): number {
  for (const [first, last] of [[1, 6], [7, 18], [19, 36]]) {
    if (id >= first && id <= last) return id === last ? first : id + 1;
  }
  return id;
}

/** Açık bayraklarla `from` odasından yürünerek ulaşılan odalar */
export function reachable(from: number, flags: readonly string[]): Set<number> {
  const seen = new Set([from]);
  for (const id of seen) {
    for (const d of DOORS) {
      if (d.flag && !flags.includes(d.flag)) continue;
      if (d.a === id) seen.add(d.b);
      else if (d.b === id && d.type !== 'T') seen.add(d.a);
    }
  }
  return seen;
}

/**
 * Merkez odadaki UV fener kaidesi: doğuş halkasının (0.16–0.22) panoya bakan
 * düz kenarının tam ortasında durur. Oda yarıçapı değişse de yerinde kalır.
 */
export const LAMP_STAND = {
  /** Merkezden uzaklık (oda yarıçapının oranı): halka şeridinin orta çizgisi */
  ring: 0.19 * Math.cos(Math.PI / 6),
  /** Oda merkezi etrafındaki yön: panoya doğru */
  angle: Math.PI / 6,
  height: 0.9,
  /** Kendi ekseninde dönüş: kenarları halkanın kenarına paralel */
  turn: Math.PI / 3,
};

/** Kaidenin oda merkezine göre konumu */
export function lampStandOffset(radius: number): { x: number; z: number } {
  const d = radius * LAMP_STAND.ring;
  return { x: Math.cos(LAMP_STAND.angle) * d, z: Math.sin(LAMP_STAND.angle) * d };
}