import * as THREE from 'three';
import { actionLabel } from '../Core/Bindings';
import { coreCall, hasCore } from '../Core/CoreBridge';
import type { ItemId } from '../Core/World';

export function renderIcons(items: ItemId[], createItemModel: (id: ItemId) => THREE.Group): Map<ItemId, string> {
  const icons = new Map<ItemId, string>();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(96, 96);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffffff', 2.5);
  sun.position.set(1, 2, 2);
  scene.add(sun, new THREE.AmbientLight('#ffffff', 1.4));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  for (const id of items) {
    const model = createItemModel(id);
    const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    camera.position.set(0.7, 0.55, 0.9).setLength(sphere.radius * 3.8).add(sphere.center);
    camera.lookAt(sphere.center);
    scene.add(model);
    renderer.render(scene, camera);
    icons.set(id, renderer.domElement.toDataURL());
    scene.remove(model);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return icons;
}

export type CursorMode = 'play' | 'chest' | 'menu';

type CursorHooks = {
  onEscape: () => void;
  onUserExit: () => void;
  isEscapeCaptured?: () => boolean;
};

const BASE_RETRY = 300;
const MAX_RETRY = 1350;
const CENTER_THROTTLE = 120;
const ESC_GUARD = 110;
const FOCUS_SETTLE = 120;
const PENDING_TIMEOUT = 1600;
const MAX_BACKOFF = 4;

let canvas: HTMLElement | null = null;
let hooks: CursorHooks | null = null;
let menuOpen = false;
let chestOpen = false;
let leaving = false;
let pendingLock = false;
let lockToken = 0;
let hadLock = false;
let escapeHeld = false;
let blurPending = false;
let retryTimer = 0;
let retryAttempt = 0;
let pendingWatchdog = 0;
let centerAt = Number.NEGATIVE_INFINITY;
let escGuardUntil = 0;
let lockAt = Number.NEGATIVE_INFINITY;

export const cursorMode = (): CursorMode => (menuOpen ? 'menu' : chestOpen ? 'chest' : 'play');
export const isCursorLocked = (): boolean => canvas !== null && document.pointerLockElement === canvas;
export const cursorLockAge = (): number => performance.now() - lockAt;
export const cursorUnclaimed = (): boolean => lockAt === Number.NEGATIVE_INFINITY;

const focused = (): boolean => document.hasFocus() && !document.hidden;
const wantsLock = (): boolean => cursorMode() === 'play' && !escapeHeld && focused();

function centerCursor(force = false): void {
  const now = performance.now();
  if (!force && now - centerAt < CENTER_THROTTLE) return;
  if (!hasCore() || !focused()) return;
  centerAt = now;
  void coreCall('center_cursor').catch(error => console.warn('İmleç ortalanamadı.', error));
}

function scheduleRetry(delay = Math.min(MAX_RETRY, BASE_RETRY * 1.4 ** retryAttempt)): void {
  window.clearTimeout(retryTimer);
  retryTimer = 0;
  if (!wantsLock() || isCursorLocked() || pendingLock) return;
  retryTimer = window.setTimeout(() => {
    retryTimer = 0;
    if (wantsLock() && !isCursorLocked()) attemptLock();
  }, delay);
}

function failLock(token: number): void {
  if (token !== lockToken || !pendingLock) return;
  window.clearTimeout(pendingWatchdog);
  pendingLock = false;
  retryAttempt = Math.min(MAX_BACKOFF, retryAttempt + 1);
  scheduleRetry();
}

function attemptLock(): void {
  window.clearTimeout(retryTimer);
  retryTimer = 0;
  if (!canvas || leaving || !wantsLock()) return;
  if (isCursorLocked()) { retryAttempt = 0; return; }
  if (pendingLock) return;
  centerCursor();
  pendingLock = true;
  const token = ++lockToken;
  pendingWatchdog = window.setTimeout(() => failLock(token), PENDING_TIMEOUT);
  try {
    const result = canvas.requestPointerLock() as unknown;
    if (result && typeof (result as Promise<unknown>).catch === 'function') {
      void (result as Promise<unknown>).catch(() => failLock(token));
    }
  } catch {
    failLock(token);
  }
}

function release(): void {
  window.clearTimeout(retryTimer);
  window.clearTimeout(pendingWatchdog);
  retryTimer = 0;
  lockToken++;
  pendingLock = false;
  if (!isCursorLocked()) return;
  leaving = true;
  document.exitPointerLock();
}

function sync(): void {
  window.clearTimeout(retryTimer);
  retryTimer = 0;
  if (cursorMode() !== 'play') {
    release();
    return;
  }
  if (!wantsLock()) return;
  attemptLock();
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

export function initCursor(el: HTMLElement, nextHooks: CursorHooks): void {
  canvas = el;
  hooks = nextHooks;
  hadLock = isCursorLocked();
}

export function startCursor(): void {
  centerCursor(true);
  sync();
}

document.addEventListener('pointerlockerror', () => {
  if (pendingLock) failLock(lockToken);
});

document.addEventListener('pointerlockchange', () => {
  window.clearTimeout(pendingWatchdog);
  pendingLock = false;
  if (!canvas) return;
  if (isCursorLocked()) {
    hadLock = true;
    leaving = false;
    retryAttempt = 0;
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    if (cursorMode() !== 'play') { release(); return; }
    lockAt = performance.now();
    return;
  }
  const lost = hadLock;
  hadLock = false;
  if (lost) centerCursor();
  if (leaving) {
    leaving = false;
    sync();
    return;
  }
  if (!lost || cursorMode() !== 'play') return;
  if (!focused() || blurPending) return;
  escGuardUntil = performance.now() + ESC_GUARD;
  hooks?.onUserExit();
});

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' && e.key !== 'Escape') return;
  if (e.repeat || e.isComposing) { e.preventDefault(); return; }
  escapeHeld = true;
  if (document.querySelector('dialog[open]') || hooks?.isEscapeCaptured?.()) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (performance.now() < escGuardUntil) return;
  hooks?.onEscape();
}, true);

window.addEventListener('keyup', (e) => {
  if (e.code !== 'Escape' && e.key !== 'Escape') return;
  escapeHeld = false;
  if (cursorMode() === 'play') sync();
}, true);

function onFocus(): void {
  blurPending = false;
  if (cursorMode() !== 'play') return;
  centerCursor(true);
  scheduleRetry(FOCUS_SETTLE);
}

window.addEventListener('focus', onFocus);
window.addEventListener('blur', () => {
  blurPending = true;
  escapeHeld = false;
  window.clearTimeout(pendingWatchdog);
  window.clearTimeout(retryTimer);
  retryTimer = 0;
  lockToken++;
  pendingLock = false;
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    blurPending = true;
    escapeHeld = false;
    window.clearTimeout(pendingWatchdog);
    window.clearTimeout(retryTimer);
    retryTimer = 0;
    lockToken++;
    pendingLock = false;
  } else onFocus();
});

const regain = (e: Event): void => {
  if (e.target instanceof Element && e.target.closest('.pause, [data-controls]')) return;
  if (cursorMode() !== 'play' || isCursorLocked() || retryTimer || pendingLock) return;
  if (e instanceof KeyboardEvent && (e.code === 'Escape' || e.repeat || e.altKey || e.metaKey)) return;
  attemptLock();
};
window.addEventListener('mousedown', regain, true);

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

let noteOwner: symbol | undefined;
let noteView: { card: HTMLElement; heading: HTMLElement; body: HTMLElement } | undefined;
let noteTimer = 0;

export const noteIsOpen = (owner: symbol): boolean => noteOwner === owner;

export function hideNote(owner: symbol): void {
  if (!noteIsOpen(owner)) return;
  window.clearTimeout(noteTimer);
  noteOwner = undefined;
  noteView?.card.classList.remove('on');
}

export function showNote(owner: symbol, text: string, title?: string): void {
  if (!noteView) {
    const card = document.createElement('aside');
    card.className = 'hud-card journal-sheet';
    card.setAttribute('role', 'status');
    const heading = document.createElement('b');
    const body = document.createElement('p');
    card.append(heading, body);
    document.getElementById('app')?.append(card);
    noteView = { card, heading, body };
  }
  window.clearTimeout(noteTimer);
  noteOwner = owner;
  noteView.heading.hidden = !title;
  noteView.heading.textContent = title ?? '';
  noteView.body.textContent = text;
  noteView.card.classList.add('on');
  noteTimer = window.setTimeout(() => hideNote(owner), Math.max(4200, text.length * 62));
}

export type Requirement = {
  label: string;
  have?: number;
  need?: number;
  met: boolean;
};

export type Prompt = {
  title: string;
  at: THREE.Vector3;
  ready: boolean;
  go?: boolean;
  labelOnly?: boolean;
  needs?: Requirement[];
};

const SWITCH_MARGIN = 0.35;

export class PromptView {
  private readonly root = document.createElement('div');
  private readonly point = new THREE.Vector3();
  private readonly task = document.createElement('div');
  private taskKey = '';
  private title = '';
  private contentKey = '';

  constructor(private readonly camera: THREE.Camera) {
    this.root.className = 'hud-card prompt';
    this.task.className = 'hud-card materials';
    this.task.hidden = true;
    document.getElementById('app')?.append(this.root, this.task);
  }

  bench(prompt: Prompt | null): void {
    this.task.hidden = !prompt || cursorMode() === 'menu';
    if (!prompt) return;
    const needs = prompt.needs ?? [];
    const heading = prompt.ready ? 'TEZGÂH · KÖPRÜYÜ ÜRET'
      : needs.every(n => n.met) ? 'TEZGÂHA DÖN · MALZEMELERİ BIRAK' : 'TEZGÂH · KÖPRÜ';
    const key = heading + needs.map(n => n.have).join(',');
    if (this.taskKey === key) return;
    this.taskKey = key;
    const title = document.createElement('small');
    title.textContent = heading;
    const list = document.createElement('ul');
    for (const need of needs) {
      const row = document.createElement('li');
      row.classList.toggle('done', need.met);
      row.append(document.createElement('i'), need.label + ' ' + need.have + '/' + need.need);
      list.append(row);
    }
    this.task.replaceChildren(title, list);
  }

  update(candidates: ReadonlyArray<Prompt | null>, from: THREE.Vector3): void {
    let best: Prompt | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    let kept: Prompt | null = null;
    let keptGap = Number.POSITIVE_INFINITY;
    for (const p of candidates) {
      if (!p) continue;
      const gap = Math.hypot(p.at.x - from.x, p.at.z - from.z);
      if (gap < bestGap) {
        best = p;
        bestGap = gap;
      }
      if (p.title === this.title && gap < keptGap) {
        kept = p;
        keptGap = gap;
      }
    }
    if (kept && keptGap - bestGap < SWITCH_MARGIN) best = kept;
    let onScreen = false;
    let x = 0;
    let y = 0;
    if (best) {
      this.camera.updateMatrixWorld();
      this.point.copy(best.at).project(this.camera);
      x = (this.point.x + 1) * 0.5 * window.innerWidth;
      y = (1 - this.point.y) * 0.5 * window.innerHeight;
      onScreen = this.point.z > -1 && this.point.z < 1
        && x >= window.innerWidth * 0.02 && x <= window.innerWidth * 0.98
        && y >= window.innerHeight * 0.02 && y <= window.innerHeight * 0.98;
    }
    if (!onScreen || !best) {
      this.title = '';
      this.contentKey = '';
      this.root.classList.remove('on');
      return;
    }
    this.title = best.title;
    const contentKey = [
      best.title, best.ready, best.go, best.labelOnly, actionLabel('interact'),
      ...(best.needs ?? []).map((r) => `${r.label}|${r.have ?? ''}|${r.need ?? ''}|${r.met ? 1 : 0}`),
    ].join(';');
    if (contentKey !== this.contentKey) {
      this.contentKey = contentKey;
      this.render(best);
    }
    const width = this.root.offsetWidth;
    const height = this.root.offsetHeight;
    const left = THREE.MathUtils.clamp(x - width / 2, 8, Math.max(8, window.innerWidth - width - 8));
    const top = THREE.MathUtils.clamp(y - height - 6, 8, Math.max(8, window.innerHeight - height - 12));
    this.root.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    this.root.classList.add('on');
  }

  private render({ title, ready, go, labelOnly, needs = [] }: Prompt): void {
    if (labelOnly) {
      this.root.textContent = title;
      return;
    }
    const span = (className: string, text: string): HTMLSpanElement => {
      const el = document.createElement('span');
      el.className = className;
      el.textContent = text;
      return el;
    };
    const head = document.createElement('div');
    head.append(title);
    if (ready) head.append(' ', span(go ? 'key go' : 'key', actionLabel('interact')));
    const rows = needs.map((r) => {
      const count = r.need === undefined ? '' : ` ${r.have ?? 0}/${r.need}`;
      const row = document.createElement('div');
      row.append(span(r.met ? 'met' : 'unmet', r.label + count));
      return row;
    });
    this.root.replaceChildren(head, ...rows);
  }
}
