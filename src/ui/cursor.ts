export const cursor = { chest: false };

let target: HTMLElement | null = null;

const style = document.createElement('style');
style.textContent = 'body.cursor-hidden, body.cursor-hidden * { cursor: none !important; }';
document.head.append(style);

const request = (): void => {
  try {
    void Promise.resolve(target?.requestPointerLock()).catch(() => undefined);
  } catch {
  }
};

export function captureCursor(el: HTMLElement): void {
  target = el;
  document.body.classList.add('cursor-hidden');
  request();
}

export function releaseCursor(): void {
  target = null;
  document.body.classList.remove('cursor-hidden');
  if (document.pointerLockElement) document.exitPointerLock();
}

const retry = (e: Event): void => {
  if (!target || document.pointerLockElement) return;
  if (e instanceof KeyboardEvent && e.code === 'Escape') return;
  request();
};
window.addEventListener('keydown', retry, true);
window.addEventListener('mousedown', retry, true);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) document.body.classList.remove('cursor-hidden');
});
