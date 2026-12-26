let box: HTMLDivElement | null = null;
let timer = 0;

export function showNotice(text: string): void {
  if (!box) {
    box = document.createElement('div');
    box.className = 'hud-card';
    box.style.cssText = 'position:absolute;bottom:200px;left:50%;transform:translateX(-50%);padding:8px 16px;pointer-events:none';
    document.getElementById('app')?.append(box);
  }
  box.textContent = text;
  box.style.display = 'block';
  clearTimeout(timer);
  timer = window.setTimeout(() => { box!.style.display = 'none'; }, 1800);
}
