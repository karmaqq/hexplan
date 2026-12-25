/* ═══════════════════════════════════════════════════════════════════════════ */
/*                         HAREKET KURALLARI (saf)                             */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Zıplama zamanlaması. Three.js'e bağımlı değildir;      */
/*  böylece tarayıcı olmadan Node'da test edilebilir (tests/hareket.test.ts).   */
/*  Yalnızca düz TypeScript kullanır (enum, namespace, parametre özelliği yok). */

/** Kenardan ayrıldıktan sonra hâlâ zıplanabilen süre */
export const COYOTE_TIME = 0.1;
/** Zıplama tuşu, yere değmeden bu kadar önce basılmış sayılır */
export const JUMP_BUFFER = 0.12;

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
