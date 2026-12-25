export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.12;

export class JumpIntent {
  private coyote = 0;
  private buffer = 0;

  step(dt: number, grounded: boolean): void {
    this.coyote = grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);
  }

  press(): void {
    this.buffer = JUMP_BUFFER;
  }

  get pending(): boolean {
    return this.buffer > 0;
  }

  get available(): boolean {
    return this.coyote > 0;
  }

  consume(): void {
    this.buffer = 0;
    this.coyote = 0;
  }
}
