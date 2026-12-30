import { invoke, isTauri as hasGameWindow } from '@tauri-apps/api/core';
import * as THREE from 'three';
import { actionLabel, ACTION_KEYS, bindAction, getBindings, loadBindings, type Action } from '../Player/Controller';
import { coreCall, hasCore } from '../Core/CoreBridge';
import { type ItemId, CONFIG, resetGame, restoreDefaultConfig, type AppConfig } from '../Core/World';
import { tools } from '../Tools';
import type { App } from '../Core/App';

export type DisplayMode = 'windowed' | 'fullscreen' | 'borderless';

export function quitGame(): Promise<void> {
  return invoke('quit_game');
}

export async function applyDisplayMode(mode: DisplayMode): Promise<void> {
  if (hasGameWindow()) {
    await invoke('set_display_mode', { mode });
  } else if (mode === 'fullscreen') {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  } else if (document.fullscreenElement) {
    await document.exitFullscreen();
  }
}

export function restoreDisplayMode(mode: DisplayMode): void {
  const apply = () => {
    void applyDisplayMode(mode).catch(error => console.warn('Ekran modu uygulanamadı.', error));
  };
  if (hasGameWindow()) apply();
  else if (mode === 'fullscreen') window.addEventListener('click', apply, { once: true });
}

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

export const SETTINGS_STORAGE_KEY = 'hexplan-settings';

type Sections = Pick<AppConfig, 'audio' | 'ui' | 'player' | 'render'>;
type Value = number | boolean | string;

export type SettingPath = {
  [S in keyof Sections]: `${S}.${Extract<keyof Sections[S], string>}`;
}[keyof Sections];

type Common = { section?: string };

export type SettingDef = Common &
  (
  | {
      type: 'slider';
      path: SettingPath;
      label: string;
      min: number;
      max: number;
      step: number;
      scale?: number;
      digits?: number;
      unit?: string;
    }
  | { type: 'toggle'; path: SettingPath; label: string }
  | { type: 'text'; path: SettingPath; label: string; max: number }
  | {
      type: 'choice';
      path: SettingPath;
      label: string;
      options: ReadonlyArray<{ value: number | string; label: string }>;
    }
  | {
      type: 'swatch';
      path: SettingPath;
      label: string;
      colors: ReadonlyArray<{ value: string; label: string }>;
    }
  );

export type SettingGroup = { id: string; title: string; items: SettingDef[] };

const BODY_COLORS = [
  { value: '#f0d7b2', label: 'Krem' },
  { value: '#e8e8ec', label: 'Beyaz' },
  { value: '#b8c4d0', label: 'Gümüş' },
  { value: '#8a8f98', label: 'Gri' },
  { value: '#3a3f4a', label: 'Antrasit' },
  { value: '#c9a27e', label: 'Kum' },
  { value: '#d98c6a', label: 'Bakır' },
  { value: '#7aa7e0', label: 'Gök mavisi' },
  { value: '#a8d8b9', label: 'Nane' },
  { value: '#7d8c5c', label: 'Zeytin' },
  { value: '#2f6f6a', label: 'Petrol' },
  { value: '#34497a', label: 'Lacivert' },
  { value: '#b7a6d9', label: 'Lavanta' },
  { value: '#e9a9b8', label: 'Gül kurusu' },
  { value: '#8e3b46', label: 'Bordo' },
  { value: '#6b4a3a', label: 'Kahve' },
];

const ACCENT_COLORS = [
  { value: '#4fc3ff', label: 'Mavi' },
  { value: '#ff6b6b', label: 'Kırmızı' },
  { value: '#ffd83d', label: 'Sarı' },
  { value: '#5dff9a', label: 'Yeşil' },
  { value: '#ff9f43', label: 'Turuncu' },
  { value: '#c9a0ff', label: 'Mor' },
  { value: '#ff7ac6', label: 'Pembe' },
  { value: '#ffffff', label: 'Beyaz' },
  { value: '#2ee6c5', label: 'Turkuaz' },
  { value: '#b6f23a', label: 'Limon yeşili' },
  { value: '#4a6cff', label: 'Kobalt' },
  { value: '#8b5cf6', label: 'Menekşe' },
  { value: '#e6399b', label: 'Fuşya' },
  { value: '#ff8a75', label: 'Mercan' },
  { value: '#d4a32c', label: 'Altın' },
  { value: '#23262e', label: 'Siyah' },
];

const VISOR_COLORS = [
  { value: '#7dffea', label: 'Turkuaz' },
  { value: '#ffd83d', label: 'Sarı' },
  { value: '#ff6b6b', label: 'Kırmızı' },
  { value: '#5dff9a', label: 'Yeşil' },
  { value: '#4fc3ff', label: 'Mavi' },
  { value: '#c9a0ff', label: 'Mor' },
  { value: '#ff9f43', label: 'Turuncu' },
  { value: '#ffffff', label: 'Beyaz' },
  { value: '#ff4fd8', label: 'Neon pembe' },
  { value: '#c6ff00', label: 'Asit yeşili' },
  { value: '#00e5ff', label: 'Camgöbeği' },
  { value: '#5b7cff', label: 'Elektrik mavisi' },
  { value: '#ff2d55', label: 'Lazer kırmızı' },
  { value: '#ffb300', label: 'Kehribar' },
  { value: '#bfe9ff', label: 'Buz mavisi' },
  { value: '#ffc4dd', label: 'Toz pembe' },
];
export const CHARACTER_ITEMS: SettingGroup['items'] = [
  { type: 'text', path: 'player.name', label: 'Karakter adı', max: 12, section: 'Karakter' },
  { type: 'swatch', path: 'player.bodyColor', label: 'Gövde', colors: BODY_COLORS },
  { type: 'swatch', path: 'player.accentColor', label: 'Vurgu / atkı', colors: ACCENT_COLORS },
  { type: 'swatch', path: 'player.visorColor', label: 'Göz / detay', colors: VISOR_COLORS },
];

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'arayuz',
    title: 'Arayüz',
    items: [
      { type: 'toggle', path: 'ui.showPlayerName', label: 'Oyuncu adını göster' },
      { type: 'toggle', path: 'ui.showFps', label: 'FPS göster' },
      { type: 'toggle', path: 'ui.showHelp', label: 'Öğretici ipuçları' },
      { type: 'toggle', path: 'ui.showRoute', label: 'Önerilen rota' },
      { type: 'toggle', path: 'ui.showMarkers', label: 'Görev işaretleri' },
      { type: 'toggle', path: 'ui.showTasks', label: 'Tezgâh görev listesi' },
    ],
  },
  {
    id: 'karakter',
    title: 'Karakter',
    items: CHARACTER_ITEMS,
  },
  {
    id: 'ses',
    title: 'Ses',
    items: [
      { type: 'toggle', path: 'audio.enabled', label: "Tüm Sesler" },
      { type: 'choice', path: 'audio.output', label: 'Ses çıkışı', options: [
        { value: 'surround', label: '7.1 çevresel' },
        { value: 'headphones', label: '3B kulaklık' },
      ] },
      { type: 'slider', path: 'audio.masterVolume', label: 'Ana ses', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
      { type: 'slider', path: 'audio.sfxVolume', label: 'Efektler', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
      { type: 'slider', path: 'audio.uiVolume', label: 'Arayüz sesi', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
      { type: 'toggle', path: 'audio.roomAcoustics', label: 'Oda akustiği' },
      { type: 'slider', path: 'audio.ambienceVolume', label: 'Ortam sesi', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
    ],
  },
  {
    id: 'goruntu',
    title: 'Görüntü',
    items: [
      { type: 'choice', path: 'render.displayMode', label: 'Ekran modu', options: [
        { value: 'windowed', label: 'Pencereli' },
        { value: 'fullscreen', label: 'Tam ekran' },
        { value: 'borderless', label: 'Pencereli tam ekran' },
      ] },
      { type: 'choice', path: 'render.quality', label: 'Grafik kalitesi', options: [
        { value: 'low', label: 'Düşük' },
        { value: 'medium', label: 'Orta' },
        { value: 'high', label: 'Yüksek' },
      ] },
      { type: 'slider', path: 'render.exposure', label: 'Parlaklık', min: 0.5, max: 1.8, step: 0.05, scale: 100, unit: '%' },
    ],
  },
  {
    id: 'kontrol',
    title: 'Kontroller',
    items: [
      { type: 'slider', path: 'player.lookSensitivity', label: 'Fare hassasiyeti', min: 0.0008, max: 0.005, step: 0.0001, scale: 1000, digits: 1 },
      { type: 'toggle', path: 'player.invertY', label: 'Fareyi dikey ters çevir' },
    ],
  },
  { id: 'kayit', title: 'Kayıt', items: [] },
];

const DEFS = new Map<string, SettingDef>(
  SETTING_GROUPS.flatMap((g) => g.items).map((d): [string, SettingDef] => [d.path, d]),
);

function split(path: SettingPath): [keyof Sections, string] {
  const [section, key] = path.split('.') as [keyof Sections, string];
  return [section, key];
}

export function getSetting(path: SettingPath): Value {
  const [section, key] = split(path);
  return (CONFIG[section] as Record<string, Value>)[key];
}

export function setSetting(path: SettingPath, value: Value): void {
  const [section, key] = split(path);
  (CONFIG[section] as Record<string, Value>)[key] = value;
  if (path === 'render.quality') {
    CONFIG.render.shadows = value !== 'low';
  }
}

export function formatSetting(def: Extract<SettingDef, { type: 'slider' }>, value: number): string {
  return `${(value * (def.scale ?? 1)).toFixed(def.digits ?? 0)}${def.unit ?? ''}`;
}

function accepts(def: SettingDef, value: unknown): value is Value {
  switch (def.type) {
    case 'slider':
      return typeof value === 'number' && Number.isFinite(value);
    case 'toggle':
      return typeof value === 'boolean';
    case 'text':
      return typeof value === 'string' && value.trim().length > 0 && value.length <= def.max;
    case 'choice':
      return def.options.some((o) => o.value === value);
    case 'swatch':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  }
}

function readStore(): Record<string, unknown> {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? 'null') as { values?: unknown } | null;
    const values = raw?.values;
    return values && typeof values === 'object' && !Array.isArray(values) ? (values as Record<string, unknown>) : {};
  } catch (error) {
    console.warn('Oyuncu ayarları okunamadı', error);
    return {};
  }
}

function writeStore(values: Record<string, unknown>): boolean {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, values }));
    return true;
  } catch (error) {
    console.warn('Oyuncu ayarları kaydedilemedi', error);
    return false;
  }
}

export function persistSetting(path: SettingPath): boolean {
  const values = readStore();
  values[path] = getSetting(path);
  return writeStore(values);
}

export function applyStoredSettings(): void {
  const stored = readStore();
  loadBindings(stored.bindings);
  for (const [path, value] of Object.entries(stored)) {
    const def = DEFS.get(path);
    if (!def || !accepts(def, value)) continue;
    if (def.type === 'slider' && typeof value === 'number') {
      const clipped = Math.min(def.max, Math.max(def.min, value));
      const snapped = def.min + Math.round((clipped - def.min) / def.step) * def.step;
      setSetting(def.path, Number(snapped.toFixed(6)));
    } else {
      setSetting(def.path, def.type === 'text' && typeof value === 'string' ? value.trim() : value);
    }
  }
}

export function resetAllSettings(): boolean {
  let cleared = true;
  for (const key of [SETTINGS_STORAGE_KEY]) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      cleared = false;
      console.warn('Kayıtlı ayarlar silinemedi', error);
    }
  }
  restoreDefaultConfig();
  loadBindings(null);
  return cleared;
}

function div(className: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

export class NameBar {
  readonly root = div('pv-name');

  refresh(): void {
    this.root.textContent = CONFIG.player.name;
  }
}

let current: PauseMenu | null = null;

const DEFAULT_NOTE = '';
const ACTION_NAMES: Record<Action, string> = {
  interact: 'Etkileşim', lamp: 'UV feneri', headset: 'Kulaklık', drop: 'Eşyayı at',
};

export function installPauseGate(): void {
  const blocked = new Set<string>();
  window.addEventListener('keyup', e => {
    blocked.delete(e.code);
  }, true);
  window.addEventListener('blur', () => blocked.clear());
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    const menu = current;
    if (!menu) return;
    if (menu.isOpen && menu.captureKey(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      blocked.add(e.code);
      return;
    }
    if (!menu.isOpen) {
      if (!e.repeat) blocked.delete(e.code);
      if (blocked.has(e.code)) e.stopImmediatePropagation();
      return;
    }
    blocked.add(e.code);
    if (e.target instanceof Element && e.target.closest('[data-controls]')) return;
    menu.handleKey(e);
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('keydown', e => {
    if (current?.isOpen) e.stopImmediatePropagation();
  });
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class PauseMenu {
  private readonly root = el('div', 'pause');
  private readonly refreshers: Array<() => void> = [];
  private readonly tabs: Array<{ id: string; tab: HTMLButtonElement; page: HTMLElement }> = [];
  private readonly resumeButton = el('button', 'pause-btn primary');
  private readonly note = el('span', 'pause-note', DEFAULT_NOTE);
  private readonly replayButton = el('button', 'pause-btn');
  private opened = false;
  private binding: Action | null = null;
  private displayPending = false;
  private readonly confirmation = el('dialog', 'pause-confirm');
  private noteTimer = 0;
  private readonly nameBar = new NameBar();
  private readonly dirty = new Set<SettingPath>();
  private readonly portrait = el('div', 'pv-char');

  constructor(private readonly app: App, preview = false) {
    current = this;
    this.build();
    window.addEventListener('pagehide', () => this.flush());
    document.body.append(this.root);
    if (!preview) initCursor(app.renderer.domElement, {
      onEscape: () => {
        const menu = current;
        if (!menu) return;
        if (menu.isOpen) menu.hide();
        else if (cursorMode() === 'chest') menu.dismissChest();
        else menu.show();
      },
      onUserExit: () => current?.show(),
      isEscapeCaptured: () => !!current?.binding,
    });
  }

  get isOpen(): boolean {
    return this.opened;
  }

  show(): void {
    if (this.opened) return;
    this.opened = true;
    if (__LOCAL__) tools.open();
    this.replayButton.style.display = this.app.canReplayFinale ? '' : 'none';
    this.refresh();
    this.root.classList.add('open');
    if (this.dirty.size) this.flash('Bazı ayarlar kaydedilemedi.', true);
    this.app.setPaused(true);
    setMenuOpen(true);
    this.tabs.find(({ tab }) => tab.getAttribute('aria-selected') === 'true')?.tab.focus({ preventScroll: true });
  }

  hide(): void {
    if (!this.opened) return;
    if (document.activeElement instanceof HTMLElement && (this.root.contains(document.activeElement) || document.activeElement.closest('[data-controls]'))) {
      document.activeElement.blur();
    }
    this.flush();
    this.opened = false;
    this.binding = null;
    window.clearTimeout(this.noteTimer);
    this.note.textContent = DEFAULT_NOTE;
    this.note.classList.remove('flash', 'error');
    this.root.classList.remove('open');
    this.app.setPaused(false);
    setMenuOpen(false);
  }

  dismissChest(): void {
    this.app.closeChest();
  }

  toggle(): void {
    if (this.opened) this.hide();
    else this.show();
  }

  refresh(): void {
    for (const paint of this.refreshers) paint();
    this.syncPreviews();
  }

  handleKey(e: KeyboardEvent): void {
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (e.code === 'Tab') {
      const items = Array.from(
        this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input'),
      ).filter((node) => node.offsetParent !== null && node.tabIndex >= 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const outside = !target || !this.root.contains(target);
      if (outside || (e.shiftKey && target === first)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!e.shiftKey && target === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if (e.code === 'Enter' && target instanceof HTMLInputElement && target.type === 'text' && !e.isComposing) {
      e.preventDefault();
      target.blur();
      this.resumeButton.focus({ preventScroll: true });
      return;
    }
    if (target?.getAttribute('role') === 'radio') {
      const keys = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End'];
      if (keys.includes(e.code)) {
        const radios = Array.from(target.parentElement!.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
        const at = radios.findIndex(b => b === target);
        const delta = e.code === 'ArrowLeft' || e.code === 'ArrowUp' ? -1 : 1;
        const next = e.code === 'Home' ? 0 : e.code === 'End' ? radios.length - 1 : (at + delta + radios.length) % radios.length;
        e.preventDefault();
        radios[next].click();
        radios[next].focus();
        return;
      }
    }
    if (['ArrowLeft','ArrowRight','Home','End'].includes(e.code) && target?.classList.contains('pause-tab')) {
      const at = this.tabs.findIndex(t => t.tab === target);
      const i = e.code === 'Home' ? 0 : e.code === 'End' ? this.tabs.length - 1
        : (at + (e.code === 'ArrowRight' ? 1 : -1) + this.tabs.length) % this.tabs.length;
      this.select(this.tabs[i].id);
      this.tabs[i].tab.focus();
      e.preventDefault();
    }
  }

  private build(): void {
    const root = this.root;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'pause-title');

    const panel = el('div', 'pause-panel');
    const head = el('header', 'pause-head');
    const title = el('h1', 'pause-title', 'Hexplan');
    title.id = 'pause-title';
    head.append(title);
    this.note.setAttribute('role', 'status');
    this.note.setAttribute('aria-live', 'polite');

    const nav = el('nav', 'pause-tabs');
    nav.setAttribute('role', 'tablist');
    const body = el('div', 'pause-body');

    for (const group of SETTING_GROUPS) {
      const tab = el('button', 'pause-tab', group.title);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', () => this.select(group.id));
      const page = el('div', 'pause-page');
      page.setAttribute('role', 'tabpanel');
      tab.id = 'pause-tab-' + group.id;
      page.id = 'pause-page-' + group.id;
      tab.setAttribute('aria-controls', page.id);
      page.setAttribute('aria-labelledby', tab.id);
      if (group.id === 'karakter') {
        const previews = el('div', 'pause-previews');
        const frame = el('div', 'pv');
        this.portrait.setAttribute('aria-label', 'Karakter renkleri önizlemesi');
        this.portrait.setAttribute('role', 'img');
        const helmet = el('span', 'pv-helmet');
        helmet.append(el('span', 'pv-visor'));
        this.portrait.append(helmet, el('span', 'pv-scarf'));
        frame.append(this.nameBar.root, this.portrait);
        previews.append(frame);
        const rows = el('div', 'pause-rows');
        for (const def of group.items) this.addRow(rows, def);
        page.classList.add('split');
        page.append(previews, rows);
      } else {
        for (const def of group.items) this.addRow(page, def);
        if (group.id === 'kontrol') this.addBindingRows(page);
        if (group.id === 'kayit') this.addResetRows(page);
      }
      nav.append(tab);
      body.append(page);
      this.tabs.push({ id: group.id, tab, page });
    }
    this.select(SETTING_GROUPS[0].id);

    const foot = el('footer', 'pause-foot');
    this.resumeButton.type = 'button';
    this.resumeButton.append('Devam et ', el('kbd', '', 'ESC'));
    this.resumeButton.addEventListener('click', () => this.hide());
    this.replayButton.type = 'button';
    this.replayButton.textContent = 'Finali tekrar izle';
    this.replayButton.addEventListener('click', () => {
      this.hide();
      this.app.replayFinale();
    });
    if (hasGameWindow()) {
      const exit = el('button', 'pause-btn', 'Oyundan çık');
      exit.type = 'button';
      exit.addEventListener('click', async () => {
        exit.disabled = true;
        this.flush();
        this.app.save();
        try {
          await quitGame();
        } catch {
          this.flash('Oyun penceresi kapatılamadı.', true);
        } finally {
          exit.disabled = false;
        }
      });
      foot.append(exit);
    }
    foot.append(this.note, this.replayButton, this.resumeButton);

    panel.append(head, nav, body, foot);
    root.append(el('div', 'pause-kicker', 'Oyun duraklatıldı'), panel, this.confirmation);
  }

  private syncPreviews(): void {
    this.nameBar.refresh();
    this.nameBar.root.hidden = !CONFIG.ui.showPlayerName;
    this.portrait.style.setProperty('--suit', CONFIG.player.bodyColor);
    this.portrait.style.setProperty('--trim', CONFIG.player.accentColor);
    this.portrait.style.setProperty('--visor', CONFIG.player.visorColor);
  }

  private flush(): void {
    if (!this.dirty.size) return;
    const values = readStore();
    for (const key of this.dirty) values[key] = getSetting(key);
    if (writeStore(values)) this.dirty.clear();
    else this.flash('Kaydedilemedi. Ayarlar bu oturumda geçerli.', true);
    if (__LOCAL__) tools.sync();
  }

  private select(id: string): void {
    this.binding = null;
    for (const t of this.tabs) {
      const on = t.id === id;
      t.tab.setAttribute('aria-selected', String(on));
      t.tab.tabIndex = on ? 0 : -1;
      t.page.classList.toggle('active', on);
    }
    this.refresh();
  }

  captureKey(event: KeyboardEvent): boolean {
    if (!this.binding) return false;
    if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return true;
    if (event.code !== 'Escape' && !bindAction(this.binding, event.code)) {
      this.flash('Atanabilir bir harf tuşuna bas. Hareket tuşları sabittir.', true);
      return true;
    }
    if (event.code !== 'Escape') {
      const saved = writeStore({ ...readStore(), bindings: getBindings() });
      if (!saved) this.flash('Tuş ayarı yalnızca bu oturumda geçerli.', true);
    }
    this.binding = null;
    this.refresh();
    return true;
  }

  private addBindingRows(page: HTMLElement): void {
    page.append(el('h2', 'pause-section', 'Tuş atama'));
    page.append(el('p', 'pause-description', 'Bir eylem seçip yeni harf tuşuna bas. Başka bir eylemin tuşunu seçersen iki tuş yer değiştirir.'));
    for (const action of Object.keys(ACTION_KEYS) as Action[]) {
      const row = el('div', 'pause-row');
      const button = el('button', 'pause-btn bind-key');
      button.type = 'button';
      button.setAttribute('aria-label', ACTION_NAMES[action] + ' tuşunu değiştir');
      const paint = () => {
        button.textContent = this.binding === action ? 'Tuşa bas…' : actionLabel(action);
      };
      button.addEventListener('click', () => { this.binding = action; this.refresh(); });
      row.append(el('span', 'pause-label', ACTION_NAMES[action]), button);
      page.append(row);
      this.refreshers.push(paint);
    }
  }

  private addResetRows(page: HTMLElement): void {
    const settings = el('button', 'pause-btn', 'Ayarları varsayılana döndür');
    const progress = el('button', 'pause-btn danger', 'İlerlemeyi sil ve baştan başla');
    settings.type = progress.type = 'button';
    settings.onclick = () => this.confirmReset(false);
    progress.onclick = () => this.confirmReset(true);
    page.append(el('h2', 'pause-section', 'Ayarlar'),
      el('p', 'pause-description', 'Ses, görüntü, karakter ve tuş tercihlerini sıfırlar. Oyun ilerlemen korunur.'), settings,
      el('h2', 'pause-section', 'Oyun ilerlemesi'),
      el('p', 'pause-description', 'Bu cihazdaki oyun ilerlemesini ve envanteri siler. Ayarların korunur.'), progress);
  }

  private confirmReset(progress: boolean): void {
    const title = el('h2', '', progress ? 'Oyunu baştan başlat?' : 'Ayarları sıfırla?');
    title.id = 'reset-title';
    const copy = el('p', '', progress
      ? 'Bu cihazdaki ilerlemen ve envanterin silinecek. Ses, görüntü, kontrol ve karakter ayarların korunacak.'
      : 'Tüm oyuncu ayarları varsayılana dönecek. Oyun ilerlemen korunacak.');
    const cancel = el('button', 'pause-btn', 'Vazgeç');
    const confirm = el('button', 'pause-btn danger', progress ? 'İlerlemeyi sil ve baştan başla' : 'Ayarları sıfırla');
    cancel.type = confirm.type = 'button';
    cancel.onclick = () => this.confirmation.close();
    confirm.onclick = () => {
      this.confirmation.close();
      if (progress) {
        this.flush();
        if (!resetGame()) this.flash('Oyun kaydı silinemedi. İlerlemen korundu.', true);
        return;
      }
      this.dirty.clear();
      const cleared = this.app.resetSettings();
      void this.setDisplay('borderless');
      this.flash(cleared ? 'Ayarlar sıfırlandı. İlerlemen korundu.' : 'Ayarlar yalnızca bu oturumda sıfırlandı.', !cleared);
    };
    const actions = el('div', 'pause-confirm-actions');
    actions.append(cancel, confirm);
    this.confirmation.setAttribute('aria-labelledby', title.id);
    this.confirmation.replaceChildren(title, copy, actions);
    this.confirmation.showModal();
    cancel.focus();
  }

  private async setDisplay(mode: DisplayMode): Promise<void> {
    if (this.displayPending) return;
    this.displayPending = true;
    try {
      await applyDisplayMode(mode);
      this.dirty.add('render.displayMode');
      setSetting('render.displayMode', mode);
      this.flush();
    } catch {
      this.flash('Bu ekran modu burada açılamadı.', true);
    } finally {
      this.displayPending = false;
      this.refresh();
    }
  }

  private flash(text: string, error = false): void {
    this.note.classList.toggle('error', error);
    this.note.textContent = text;
    this.note.classList.add('flash');
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => {
      this.note.textContent = DEFAULT_NOTE;
      this.note.classList.remove('flash');
    }, 3000);
  }

  private commit(def: SettingDef, value: number | boolean | string, save: boolean): void {
    setSetting(def.path, value);
    const light = def.path === 'render.exposure' || def.path.startsWith('ui.') || def.path.startsWith('audio.') || def.path.startsWith('player.');
    this.app.applyConfig(light ? 'light' : 'all');
    this.syncPreviews();
    this.dirty.add(def.path);
    if (save) this.flush();
  }

  private addRow(page: HTMLElement, def: SettingDef): void {
    if (def.section) page.append(el('div', 'pause-section', def.section));
    const row = el('div', 'pause-row');
    const id = `set-${def.path.replace('.', '-')}`;
    const label = el('label', 'pause-label', def.label);
    const control = el('div', 'pause-control');
    row.append(label, control);
    page.append(row);

    if (def.type === 'slider') {
      const slider = def;
      const input = el('input', 'pause-range');
      input.type = 'range';
      input.id = id;
      input.min = String(slider.min);
      input.max = String(slider.max);
      input.step = String(slider.step);
      const value = el('span', 'pause-value');
      label.htmlFor = id;
      const paint = (): void => {
        const v = Number(getSetting(slider.path));
        input.value = String(v);
        value.textContent = formatSetting(slider, v);
        input.setAttribute('aria-valuetext', value.textContent);
        const pct = ((v - slider.min) / (slider.max - slider.min)) * 100;
        input.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
      };
      input.addEventListener('input', () => {
        this.commit(slider, Number(input.value), false);
        paint();
      });
      input.addEventListener('change', () => {
        this.flush();
      });
      control.append(input, value);
      this.refreshers.push(paint);
      return;
    }

    if (def.type === 'text') {
      const field = def;
      const input = el('input', 'pause-text');
      input.type = 'text';
      input.id = id;
      input.maxLength = field.max;
      input.spellcheck = false;
      input.autocomplete = 'off';
      label.htmlFor = id;
      const paint = (): void => {
        if (document.activeElement !== input) input.value = String(getSetting(field.path));
      };
      const clean = (raw: string): string => raw.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, field.max);
      input.addEventListener('input', () => {
        const next = clean(input.value);
        if (next !== input.value) input.value = next;
        this.nameBar.root.textContent = next.trim() || String(getSetting(field.path));
      });
      input.addEventListener('change', () => {
        const name = clean(input.value).trim();
        if (name && name !== getSetting(field.path)) this.commit(field, name, false);
        input.value = String(getSetting(field.path));
        this.syncPreviews();
        this.flush();
      });
      control.append(input);
      this.refreshers.push(paint);
      return;
    }

    if (def.type === 'toggle') {
      const toggle = def;
      const button = el('button', 'pause-switch');
      button.type = 'button';
      button.id = id;
      button.setAttribute('role', 'switch');
      label.htmlFor = id;
      const paint = (): void => {
        button.setAttribute('aria-checked', String(Boolean(getSetting(toggle.path))));
      };
      button.addEventListener('click', () => {
        this.commit(toggle, !getSetting(toggle.path), true);
        paint();
      });
      control.append(button);
      this.refreshers.push(paint);
      return;
    }

    const options =
      def.type === 'choice'
        ? def.options.map((o) => ({ value: o.value, text: o.label, color: '' }))
        : def.colors.map((c) => ({ value: c.value, text: c.label, color: c.value }));
    const swatches = def.type === 'swatch';
    const group = el('div', swatches ? 'pause-swatches' : 'pause-seg');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', def.label);
    const buttons = options.map((option) => {
      const button = el('button', swatches ? 'pause-swatch' : '');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      if (swatches) {
        button.style.background = option.color;
        button.title = option.text;
        button.setAttribute('aria-label', option.text);
      } else {
        button.textContent = option.text;
      }
      button.addEventListener('click', () => {
        if (def.path === 'render.displayMode') {
          void this.setDisplay(option.value as DisplayMode);
          return;
        }
        this.commit(def, option.value, true);
        paint();
      });
      return button;
    });
    const paint = (): void => {
      const now = String(getSetting(def.path)).toLowerCase();
      const chosen = options.findIndex(option => String(option.value).toLowerCase() === now);
      buttons.forEach((button, i) => {
        button.setAttribute('aria-checked', String(i === chosen));
        button.tabIndex = i === Math.max(0, chosen) ? 0 : -1;
      });
    };
    group.append(...buttons);
    control.append(group);
    this.refreshers.push(paint);
  }
}
