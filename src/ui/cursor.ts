export type CursorMode = 'play' | 'chest' | 'menu';

const FOCUS_GRACE = 600;
const RETRY_AFTER = 1300;

let canvas: HTMLElement | null = null;
let onUserExit: (() => void) | null = null;
let menuOpen = false;
let chestOpen = false;
let leaving = false;
let retryTimer = 0;
let blurAt = Number.NEGATIVE_INFINITY;
let exitAt = Number.NEGATIVE_INFINITY;
let lockAt = Number.NEGATIVE_INFINITY;

export const cursorMode = (): CursorMode => (menuOpen ? 'menu' : chestOpen ? 'chest' : 'play');
export const isCursorLocked = (): boolean => canvas !== null && document.pointerLockElement === canvas;
export const cursorExitAge = (): number => performance.now() - exitAt;
export const cursorLockAge = (): number => performance.now() - lockAt;

const focused = (): boolean => document.hasFocus() && !document.hidden;

function lock(again = true): void {
  window.clearTimeout(retryTimer);
  if (!canvas || cursorMode() !== 'play' || isCursorLocked() || !focused()) return;
  const retry = (): void => {
    if (again) retryTimer = window.setTimeout(() => lock(false), RETRY_AFTER);
  };
  try {
    void Promise.resolve(canvas.requestPointerLock()).catch(retry);
  } catch {
    retry();
  }
}

function release(): void {
  window.clearTimeout(retryTimer);
  if (!isCursorLocked()) return;
  leaving = true;
  document.exitPointerLock();
}

function sync(): void {
  if (cursorMode() === 'play') lock();
  else release();
}

export function setMenuOpen(on: boolean): void {
  if (menuOpen === on) return;
  menuOpen = on;
  document.body.classList.toggle('menu-open', on);
  sync();
}

export function setChestOpen(on: boolean): void {
  if (chestOpen === on) return;
  chestOpen = on;
  sync();
}

export function initCursor(el: HTMLElement, userExit: () => void): void {
  canvas = el;
  onUserExit = userExit;
}

document.addEventListener('pointerlockchange', () => {
  if (!canvas) return;
  if (isCursorLocked()) {
    leaving = false;
    lockAt = performance.now();
    return;
  }
  if (leaving) {
    leaving = false;
    return;
  }
  if (cursorMode() !== 'play') return;
  if (!focused() || performance.now() - blurAt < FOCUS_GRACE) return;
  exitAt = performance.now();
  onUserExit?.();
});

window.addEventListener('blur', () => {
  blurAt = performance.now();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) blurAt = performance.now();
});
window.addEventListener('focus', () => lock(false));

const regain = (e: Event): void => {
  if (cursorMode() !== 'play' || isCursorLocked()) return;
  if (e instanceof KeyboardEvent && (e.code === 'Escape' || e.repeat || e.altKey || e.metaKey)) return;
  lock();
};
window.addEventListener('keydown', regain, true);
window.addEventListener('mousedown', regain, true);
