import * as THREE from 'three';
import { CONFIG, DEFAULT_CONFIG, restoreDefaultConfig, type AppConfig } from '../Core/World';
import { CharacterModel } from '../Player/Character';
import { crosshairShape, cursorExitAge, initCursor, setMenuOpen, cursorMode, escapeChest } from './Hud';
import type { App } from '../Core/App';

export const GUI_STORAGE_KEY = 'hexplan-gui';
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
];
const CROSSHAIR_COLORS = [
  { value: '#ffffff', label: 'Beyaz' },
  { value: '#ffd83d', label: 'Sarı' },
  { value: '#5dff9a', label: 'Yeşil' },
  { value: '#ff6b6b', label: 'Kırmızı' },
  { value: '#ff9f43', label: 'Turuncu' },
  { value: '#c9a0ff', label: 'Mor' },
];

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'arayuz',
    title: 'Arayüz',
    items: [
      { type: 'text', path: 'player.name', label: 'Karakter adı', max: 12, section: 'Karakter' },
      { type: 'swatch', path: 'player.bodyColor', label: 'Gövde', colors: BODY_COLORS },
      { type: 'swatch', path: 'player.accentColor', label: 'Vurgu / atkı', colors: ACCENT_COLORS },
      { type: 'swatch', path: 'player.visorColor', label: 'Göz / detay', colors: VISOR_COLORS },
      { type: 'toggle', path: 'ui.showPlayerName', label: 'Oyuncu adını göster' },
      { type: 'toggle', path: 'ui.showCrosshair', label: 'Nişan', section: 'Nişan' },
      {
        type: 'choice',
        path: 'ui.crosshairStyle',
        label: 'Nişan şekli',
        options: [
          { value: 'halka', label: 'Halka' },
          { value: 'nokta', label: 'Nokta' },
          { value: 'artı', label: 'Artı' },
        ],
      },
      { type: 'slider', path: 'ui.crosshairSize', label: 'Nişan boyutu', min: 4, max: 32, step: 1, unit: ' px' },
      { type: 'swatch', path: 'ui.crosshairColor', label: 'Nişan rengi', colors: CROSSHAIR_COLORS },
      { type: 'toggle', path: 'ui.showHelp', label: 'Öğretici ipuçları', section: 'Genel' },
    ],
  },
  {
    id: 'ses',
    title: 'Ses',
    items: [
      { type: 'toggle', path: 'audio.enabled', label: 'Ses açık (M)' },
      { type: 'slider', path: 'audio.masterVolume', label: 'Ana ses', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
      { type: 'slider', path: 'audio.sfxVolume', label: 'Efektler', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
      { type: 'slider', path: 'audio.ambienceVolume', label: 'Ortam sesi', min: 0, max: 1, step: 0.01, scale: 100, unit: '%' },
    ],
  },
  {
    id: 'goruntu',
    title: 'Görüntü',
    items: [
      { type: 'slider', path: 'player.fov', label: 'Görüş açısı', min: 50, max: 100, step: 1, unit: '°' },
      { type: 'slider', path: 'render.exposure', label: 'Parlaklık', min: 0.5, max: 1.8, step: 0.05, scale: 100, unit: '%' },
      { type: 'toggle', path: 'render.shadows', label: 'Gölgeler' },
      {
        type: 'choice',
        path: 'render.pixelRatioCap',
        label: 'Çözünürlük',
        options: [
          { value: 1, label: 'Düşük' },
          { value: 1.5, label: 'Orta' },
          { value: 2, label: 'Yüksek' },
        ],
      },
    ],
  },
  {
    id: 'kontrol',
    title: 'Kontroller',
    items: [
      { type: 'slider', path: 'player.lookSensitivity', label: 'Fare hassasiyeti', min: 0.0008, max: 0.005, step: 0.0001, scale: 1000, digits: 1 },
      { type: 'toggle', path: 'player.invertY', label: 'Fareyi dikey ters çevir' },
      { type: 'slider', path: 'player.cameraDistance', label: 'Kamera uzaklığı', min: 2, max: 9, step: 0.1, digits: 1, unit: ' m' },
      { type: 'slider', path: 'player.shoulderOffset', label: 'Omuz kayması (sol / sağ)', min: -1, max: 1, step: 0.05, digits: 2 },
    ],
  },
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
}

function defaultOf(path: SettingPath): Value {
  const [section, key] = split(path);
  return (DEFAULT_CONFIG[section] as Record<string, Value>)[key];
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
    return values && typeof values === 'object' ? (values as Record<string, unknown>) : {};
  } catch (error) {
    console.warn('Oyuncu ayarları okunamadı', error);
    return {};
  }
}

function writeStore(values: Record<string, unknown>): void {
  try {
    if (Object.keys(values).length === 0) localStorage.removeItem(SETTINGS_STORAGE_KEY);
    else localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 1, values }));
  } catch (error) {
    console.warn('Oyuncu ayarları kaydedilemedi', error);
  }
}

export function persistSetting(path: SettingPath): void {
  const values = readStore();
  const current = getSetting(path);
  if (current === defaultOf(path)) delete values[path];
  else values[path] = current;
  writeStore(values);
}

export function applyStoredSettings(): void {
  for (const [path, value] of Object.entries(readStore())) {
    const def = DEFS.get(path);
    if (!def || !accepts(def, value)) continue;
    const next = def.type === 'slider' && typeof value === 'number' ? Math.min(def.max, Math.max(def.min, value)) : value;
    setSetting(path as SettingPath, next);
  }
}

export function resetAllSettings(): void {
  try {
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
    localStorage.removeItem(GUI_STORAGE_KEY);
  } catch (error) {
    console.warn('Kayıtlı ayarlar silinemedi', error);
  }
  restoreDefaultConfig();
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

export class CrosshairPreview {
  readonly root = div('pv-cross');
  private readonly mark = div('pv-mark');

  constructor() {
    this.root.append(this.mark);
  }

  refresh(): void {
    Object.assign(this.mark.style, crosshairShape(CONFIG.ui));
    this.mark.style.opacity = CONFIG.ui.showCrosshair ? '1' : '0.25';
  }
}

const IDLE = { speed: 0, turnRate: 0, sprinting: false };

export class CharacterPreview {
  readonly root = div('pv-char');
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly pivot = new THREE.Group();
  private model: CharacterModel | null = null;
  private look = '';
  private active = false;
  private frame = 0;
  private last = 0;
  private spin = 0.6;
  private disposeTimer = 0;

  constructor() {
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(2.5, 3.5, 3);
    const rim = new THREE.DirectionalLight('#8fc8ff', 1.4);
    rim.position.set(-3, 2, -2.5);
    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#2a2622', 1.1), key, rim, this.pivot);
  }

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    cancelAnimationFrame(this.frame);
    if (this.disposeTimer) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = 0;
    }
    if (!on) {
      this.disposeTimer = window.setTimeout(() => this.disposeRenderer(), 10000);
      return;
    }
    if (!this.ensureRenderer()) return;
    this.resize();
    this.refresh();
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  refresh(): void {
    const { bodyColor, accentColor, visorColor } = CONFIG.player;
    const look = `${bodyColor}|${accentColor}|${visorColor}`;
    if (look === this.look && this.model) return;
    this.look = look;
    if (this.model) {
      this.pivot.remove(this.model.root);
      this.model.dispose();
    }
    this.model = new CharacterModel({ body: bodyColor, accent: accentColor, visor: visorColor });
    this.pivot.add(this.model.root);
    this.frameModel();
  }

  private ensureRenderer(): boolean {
    if (this.renderer) return true;
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.setAttribute('aria-label', 'Karakter önizlemesi');
      this.root.replaceChildren(renderer.domElement);
      this.renderer = renderer;
      return true;
    } catch {
      this.root.textContent = 'Önizleme kullanılamıyor';
      return false;
    }
  }

  private disposeRenderer(): void {
    if (!this.renderer) return;
    this.root.replaceChildren();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer = null;
  }

  private resize(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!this.renderer || w === 0 || h === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameModel();
  }

  private frameModel(): void {
    if (!this.model) return;
    const box = new THREE.Box3().setFromObject(this.model.root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const half = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const fitH = size.y / 2 / Math.tan(half);
    const fitW = size.x / 2 / (Math.tan(half) * this.camera.aspect);
    const dist = Math.max(fitH, fitW) * 1.18 + size.z / 2;
    this.camera.position.set(0, center.y, dist);
    this.camera.lookAt(0, center.y, 0);
  }

  private readonly tick = (now: number): void => {
    if (!this.active || !this.renderer || !this.model) return;
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.spin += dt * 0.6;
    this.pivot.rotation.y = this.spin;
    this.model.update(dt, IDLE);
    this.renderer.render(this.scene, this.camera);
  };
}

let current: PauseMenu | null = null;

const ESC_ECHO = 300;
const DEFAULT_NOTE = '';

export function installPauseGate(): void {
  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      const menu = current;
      if (!menu) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!menu.isOpen && cursorMode() === 'chest') {
          if (!e.repeat) escapeChest();
          return;
        }
        if (!e.repeat && cursorExitAge() > ESC_ECHO) menu.toggle();
        return;
      }
      if (!menu.isOpen) return;
      if (e.target instanceof Element && e.target.closest('.lil-gui')) return;
      menu.handleKey(e);
      e.stopImmediatePropagation();
    },
    true,
  );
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
  private readonly resetButton = el('button', 'pause-btn');
  private readonly note = el('span', 'pause-note', DEFAULT_NOTE);
  private opened = false;
  private resetArmed = false;
  private resetTimer = 0;
  private noteTimer = 0;
  private readonly nameBar = new NameBar();
  private readonly character = new CharacterPreview();
  private readonly crosshair = new CrosshairPreview();
  private activeTab = '';

  constructor(private readonly app: App) {
    current = this;
    this.build();
    document.body.append(this.root);
    initCursor(app.renderer.domElement, () => this.show());
  }

  get isOpen(): boolean {
    return this.opened;
  }

  show(): void {
    if (this.opened) return;
    this.opened = true;
    this.refresh();
    this.root.classList.add('open');
    this.app.setPaused(true);
    setMenuOpen(true);
    this.syncPreviews();
    this.resumeButton.focus({ preventScroll: true });
  }

  hide(): void {
    if (!this.opened) return;
    this.opened = false;
    this.disarmReset();
    this.root.classList.remove('open');
    this.app.setPaused(false);
    this.syncPreviews();
    setMenuOpen(false);
  }

  toggle(): void {
    if (this.opened) this.hide();
    else this.show();
  }

  refresh(): void {
    for (const paint of this.refreshers) paint();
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
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && target?.classList.contains('pause-tab')) {
      const at = this.tabs.findIndex((t) => t.tab === target);
      const next = this.tabs[(at + (e.code === 'ArrowRight' ? 1 : this.tabs.length - 1)) % this.tabs.length];
      this.select(next.id);
      next.tab.focus();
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
    head.append(el('div', 'pause-kicker', 'DURAKLATILDI'), title);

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
      if (group.id === 'arayuz') {
        const previews = el('div', 'pause-previews');
        const frame = el('div', 'pv');
        frame.append(this.nameBar.root, this.character.root, this.crosshair.root);
        previews.append(frame);
        const rows = el('div', 'pause-rows');
        for (const def of group.items) this.addRow(rows, def);
        page.classList.add('split');
        page.append(previews, rows);
        this.refreshers.push(() => {
          this.nameBar.refresh();
          this.crosshair.refresh();
          this.character.refresh();
        });
      } else {
        for (const def of group.items) this.addRow(page, def);
      }
      nav.append(tab);
      body.append(page);
      this.tabs.push({ id: group.id, tab, page });
    }
    this.select(SETTING_GROUPS[0].id);

    const foot = el('footer', 'pause-foot');
    this.resetButton.type = 'button';
    this.resetButton.textContent = 'Varsayılana dön';
    this.resetButton.addEventListener('click', () => this.askReset());
    this.resumeButton.type = 'button';
    this.resumeButton.append('Devam et ', el('kbd', '', 'ESC'));
    this.resumeButton.addEventListener('click', () => this.hide());
    foot.append(this.resetButton, this.note, this.resumeButton);

    panel.append(head, nav, body, foot);
    root.append(panel);
  }

  private syncPreviews(): void {
    this.character.setActive(this.opened && this.activeTab === 'arayuz');
  }

  private select(id: string): void {
    this.activeTab = id;
    for (const t of this.tabs) {
      const on = t.id === id;
      t.tab.setAttribute('aria-selected', String(on));
      t.tab.tabIndex = on ? 0 : -1;
      t.page.classList.toggle('active', on);
    }
    this.syncPreviews();
  }

  private askReset(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.resetButton.textContent = 'Emin misin? Tekrar tıkla';
      this.resetButton.classList.add('danger');
      this.resetTimer = window.setTimeout(() => this.disarmReset(), 4000);
      return;
    }
    this.disarmReset();
    this.app.resetSettings();
    this.flash('Ayarlar varsayılana döndü. İlerlemen korundu.');
  }

  private disarmReset(): void {
    window.clearTimeout(this.resetTimer);
    this.resetArmed = false;
    this.resetButton.textContent = 'Varsayılana dön';
    this.resetButton.classList.remove('danger');
  }

  private flash(text: string): void {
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
    const light = def.path.startsWith('ui.') || def.path.startsWith('audio.') || def.path.startsWith('player.');
    this.app.applyConfig(light ? 'light' : 'all');
    this.nameBar.refresh();
    this.crosshair.refresh();
    this.character.refresh();
    if (save) {
      persistSetting(def.path);
      this.app.gui.syncDisplay();
    }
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
        const pct = ((v - slider.min) / (slider.max - slider.min)) * 100;
        input.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
      };
      input.addEventListener('input', () => {
        this.commit(slider, Number(input.value), false);
        paint();
      });
      input.addEventListener('change', () => {
        persistSetting(slider.path);
        this.app.gui.syncDisplay();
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
        if (next.trim()) this.commit(field, next.trim(), false);
      });
      input.addEventListener('change', () => {
        input.value = String(getSetting(field.path));
        persistSetting(field.path);
        this.app.gui.syncDisplay();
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
        this.commit(def, option.value, true);
        paint();
      });
      return button;
    });
    const paint = (): void => {
      const now = String(getSetting(def.path)).toLowerCase();
      buttons.forEach((button, i) => {
        button.setAttribute('aria-checked', String(String(options[i].value).toLowerCase() === now));
      });
    };
    group.append(...buttons);
    control.append(group);
    this.refreshers.push(paint);
  }
}
