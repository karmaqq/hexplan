import { CONFIG, DEFAULT_CONFIG, restoreDefaultConfig, type AppConfig } from '../core/world';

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
      { type: 'toggle', path: 'ui.showHelp', label: 'Tuş yardımı', section: 'Genel' },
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
