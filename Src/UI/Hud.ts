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

let menuOpen = false;
let chestOpen = false;
let surface: HTMLElement | undefined;
let locked = false;
let requested = false;
let releasing = false;
let unlockedAt = -Infinity;

export const cursorMode = (): CursorMode => (menuOpen ? 'menu' : chestOpen ? 'chest' : 'play');
export const cursorCaptured = (): boolean => locked;
export const cursorJustReleased = (): boolean => performance.now() - unlockedAt < 120;

function centerCursor(): void {
  if (hasCore() && document.hasFocus()) {
    void coreCall('center_cursor').catch(error => console.warn('İmleç ortalanamadı.', error));
  }
}

function releaseCursor(): void {
  if (surface && document.pointerLockElement === surface) {
    releasing = true;
    document.exitPointerLock();
  }
}

export function initCursor(canvas: HTMLElement, pause: () => void): void {
  surface = canvas;
  const capture = (event: Event) => {
    if (!event.isTrusted || requested || releasing || locked || cursorMode() !== 'play' || !document.hasFocus()
      || document.getElementById('loading') || document.querySelector('dialog[open]')) return;
    if (!canvas.requestPointerLock) return;
    requested = true;
    try {
      void Promise.resolve(canvas.requestPointerLock()).catch(() => { requested = false; });
    } catch {
      requested = false;
    }
  };
  canvas.addEventListener('click', capture);
  window.addEventListener('keydown', event => {
    if (event.code !== 'Escape' && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey) capture(event);
  });
  document.addEventListener('pointerlockerror', () => { requested = false; });
  document.addEventListener('pointerlockchange', () => {
    requested = false;
    const wasLocked = locked;
    locked = document.pointerLockElement === canvas;
    document.body.classList.toggle('cursor-captured', locked);
    if (locked) {
      if (cursorMode() !== 'play' || !document.hasFocus()) releaseCursor();
      return;
    }
    const expected = releasing;
    releasing = false;
    if (!wasLocked || document.hidden || !document.hasFocus()) return;
    centerCursor();
    if (!expected && cursorMode() === 'play') {
      unlockedAt = performance.now();
      pause();
    }
  });
  window.addEventListener('blur', releaseCursor);
}

export function setMenuOpen(on: boolean): void {
  menuOpen = on;
  document.body.classList.toggle('menu-open', on);
  if (on) releaseCursor();
}

export function setChestOpen(on: boolean): void {
  chestOpen = on;
  document.body.classList.toggle('chest-open', on);
  if (on) releaseCursor();
}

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

export class PromptView {
  private readonly root = document.createElement('div');
  private readonly point = new THREE.Vector3();
  private readonly task = document.createElement('div');
  private taskKey = '';
  private shown: Prompt | null = null;
  private shownNeedKey = '';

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
    for (const p of candidates) {
      if (!p) continue;
      const gap = Math.hypot(p.at.x - from.x, p.at.z - from.z);
      if (gap < bestGap) {
        best = p;
        bestGap = gap;
      }
    }
    if (best) {
      this.camera.updateMatrixWorld();
      this.point.copy(best.at).project(this.camera);
    }
    const x = (this.point.x + 1) * 50;
    const y = (1 - this.point.y) * 50;
    const onScreen = best !== null && this.point.z > -1 && this.point.z < 1 && x >= 2 && x <= 98 && y >= 2 && y <= 98;
    this.root.style.display = onScreen ? 'block' : 'none';
    if (!onScreen || !best) return;
    const needKey = actionLabel('interact') + (best.needs ?? []).map((r) => `${r.label}|${r.have ?? ''}|${r.need ?? ''}|${r.met ? 1 : 0}`).join(';');
    if (this.shown !== best || this.shownNeedKey !== needKey) {
      this.shown = best;
      this.shownNeedKey = needKey;
      this.render(best);
    }
    const height = this.root.offsetHeight;
    const top = y * window.innerHeight / 100 - height - 6;
    this.root.style.left = `${x}%`;
    this.root.style.transform = 'translateX(-50%)';
    this.root.style.top = THREE.MathUtils.clamp(top, 8, window.innerHeight - height - 12) + 'px';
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
