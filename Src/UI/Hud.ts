import * as THREE from 'three';
import { type AppConfig, ROOM_DEFS, type WorldState, CONFIG, resetGame, DOORS, type DoorType, buildClockwiseHexCoords, objective, nextRoom } from '../Core/World';
import GUI from 'lil-gui';
import type { App } from '../Core/App';
import { GUI_STORAGE_KEY } from './Menu';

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

type CrosshairUi = Pick<AppConfig['ui'], 'crosshairSize' | 'crosshairColor' | 'crosshairStyle'>;

export function crosshairShape(ui: CrosshairUi): Partial<CSSStyleDeclaration> {
  const size = ui.crosshairSize;
  const color = ui.crosshairColor;
  const cross = ui.crosshairStyle === 'artı';
  return {
    width: `${size}px`,
    height: `${size}px`,
    marginLeft: `${-size / 2}px`,
    marginTop: `${-size / 2}px`,
    border: ui.crosshairStyle === 'halka' ? `2px solid ${color}` : 'none',
    borderRadius: cross ? '0' : '50%',
    background: cross
      ? `linear-gradient(${color},${color}) center/2px 100% no-repeat, linear-gradient(${color},${color}) center/100% 2px no-repeat`
      : ui.crosshairStyle === 'nokta'
        ? color
        : 'none',
  };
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
  needs?: Requirement[];
};

export class PromptView {
  private readonly root = document.createElement('div');
  private readonly point = new THREE.Vector3();
  private shown: Prompt | null = null;
  private shownNeedKey = '';

  constructor(private readonly camera: THREE.Camera) {
    this.root.className = 'hud-card prompt';
    document.getElementById('app')?.append(this.root);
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
    this.root.style.left = `${x}%`;
    this.root.style.top = `${y}%`;

    const needKey = (best.needs ?? []).map((r) => `${r.label}|${r.have ?? ''}|${r.need ?? ''}|${r.met ? 1 : 0}`).join(';');
    if (this.shown === best && this.shownNeedKey === needKey) return;
    this.shown = best;
    this.shownNeedKey = needKey;
    this.render(best);
  }

  private render({ title, ready, go, needs = [] }: Prompt): void {
    const span = (className: string, text: string): HTMLSpanElement => {
      const el = document.createElement('span');
      el.className = className;
      el.textContent = text;
      return el;
    };
    const head = document.createElement('div');
    head.append(`${title} (`, span(ready ? (go ? 'key go' : 'key') : 'key off', 'E'), ')');
    const rows = needs.map((r) => {
      const count = r.need === undefined ? '' : ` ${r.have ?? 0}/${r.need}`;
      const row = document.createElement('div');
      row.append(span(r.met ? 'met' : 'unmet', r.label + count));
      return row;
    });
    this.root.replaceChildren(head, ...rows);
  }
}

const DOOR_NAMES: Record<DoorType, string> = {
  A: 'açık', P: 'panel', L: 'lazer', S: 'sapma', T: 'tek yön', K: 'kilit',
};

export const BOARD_NAME = 'teleport-board';
export const BOARD_W = 6.4;
export const BOARD_H = 4.1;

const HEX = 100;
const HEX_HALF = (HEX * Math.sqrt(3)) / 2;
const CANVAS_W = 1840;
const CANVAS_H = 1180;
const MAP_X = 646;
const MAP_Y = 590;
const INFO_X = 1290;
const INFO_W = 514;

const BOARD_CELLS = buildClockwiseHexCoords().map(({ q, r }, id) => ({
  id,
  x: MAP_X + HEX * Math.sqrt(3) * (q + r / 2),
  y: MAP_Y + HEX * 1.5 * r,
}));

export function roomAt(uv: THREE.Vector2): number | null {
  const px = uv.x * CANVAS_W;
  const py = (1 - uv.y) * CANVAS_H;
  const cell = BOARD_CELLS.find(({ x, y }) => {
    const dx = Math.abs(px - x);
    const dy = Math.abs(py - y);
    return dx <= HEX_HALF && dy <= HEX - dx / Math.sqrt(3);
  });
  return cell ? cell.id : null;
}

function hexPath(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    ctx.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
  }
  ctx.closePath();
}

function wrapLabel(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last && ctx.measureText(`${last} ${word}`).width <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

function drawBoard(ctx: CanvasRenderingContext2D, built: (id: number) => boolean, hover: number | null): void {
  const font = (weight: number, size: number) => `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  const text = (value: string, x: number, y: number, color: string, weight: number, size: number, width?: number) => {
    ctx.fillStyle = color;
    ctx.font = font(weight, size);
    ctx.fillText(value, x, y, width);
  };

  ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.fillStyle = '#0b0f15';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.strokeStyle = '#242d39';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, CANVAS_W - 4, CANVAS_H - 4);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { id, x, y } of BOARD_CELLS) {
    const on = built(id);
    hexPath(ctx, x, y, HEX - 4);
    ctx.fillStyle = on ? '#2dd4bf' : '#1c2430';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = on ? '#2dd4bf' : '#35414f';
    ctx.stroke();

    text(String(id), x, y - 38, on ? '#04201c' : '#8b96a3', 700, 34);
    ctx.font = font(600, 23);
    const lines = wrapLabel(ctx, ROOM_DEFS[id].label, HEX * 1.5);
    lines.forEach((line, i) => {
      text(line, x, y + 16 + (i - (lines.length - 1) / 2) * 27, on ? '#04201c' : '#8b96a3', 600, 23, HEX * 1.55);
    });
  }

  const here = BOARD_CELLS[0];
  hexPath(ctx, here.x, here.y, HEX - 14);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.stroke();

  const picked = hover === null ? undefined : BOARD_CELLS[hover];
  if (picked) {
    hexPath(ctx, picked.x, picked.y, HEX - 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 9;
    ctx.stroke();
  }

  ctx.fillStyle = '#141a22';
  ctx.fillRect(INFO_X, 36, INFO_W, CANVAS_H - 72);
  ctx.textAlign = 'left';
  const left = INFO_X + 36;
  const width = INFO_W - 72;
  const count = BOARD_CELLS.filter(({ id }) => built(id)).length;
  text('PETEK HARİTASI', left, 92, '#8b96a3', 700, 28);
  text(`${count} / ${BOARD_CELLS.length} oda kurulu`, left, 148, '#e6edf3', 700, 46, width);

  [['#2dd4bf', 'Kurulu'], ['#1c2430', 'Boş'], ['#f59e0b', 'Buradasın']].forEach(([color, label], i) => {
    const y = 222 + i * 52;
    hexPath(ctx, left + 18, y, 20);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#35414f';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(label, left + 56, y, '#e6edf3', 500, 30);
  });

  ctx.fillStyle = '#242d39';
  ctx.fillRect(left, 388, width, 2);

  if (!picked) {
    text('Bir odaya nişan al,', left, 448, '#8b96a3', 500, 32, width);
    text('tıklayınca ışınlanırsın.', left, 494, '#8b96a3', 500, 32, width);
    return;
  }

  const { id } = picked;
  const on = built(id);
  text(String(id), left, 466, '#2dd4bf', 700, 80);
  text(ROOM_DEFS[id].label, left, 546, '#e6edf3', 700, 44, width);
  text(on ? 'Kurulu' : 'Boş', left, 604, on ? '#2dd4bf' : '#f59e0b', 700, 32);
  text('KAPILAR', left, 676, '#8b96a3', 700, 26);

  DOORS.filter((d) => d.a === id || d.b === id).forEach((d, i) => {
    const other = d.a === id ? d.b : d.a;
    const kind = d.type === 'T' ? (d.a === id ? 'tek yön çıkış' : 'yalnız geliş') : DOOR_NAMES[d.type];
    const y = 728 + i * 54;
    text(String(other), left, y, '#2dd4bf', 700, 32);
    text(`${ROOM_DEFS[other].label} · ${kind}`, left + 56, y, '#e6edf3', 500, 28, width - 56);
  });
}

export function createTeleportBoard(built: (id: number) => boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  let current: number | null = null;
  if (ctx) drawBoard(ctx, built, current);

  return {
    texture,
    hover(id: number | null): void {
      if (!ctx || id === current) return;
      current = id;
      drawBoard(ctx, built, current);
      texture.needsUpdate = true;
    },
  };
}

export class Hud {
  private readonly root: HTMLElement;
  private readonly roomEl: HTMLElement;
  private readonly statsEl: HTMLElement;
  private lastRoomId = -1;
  private lastRoomShown: boolean | null = null;
  private lastStatsShown: boolean | null = null;

  constructor() {
    const root = document.getElementById('dev-info');
    const roomEl = document.getElementById('dev-room');
    const statsEl = document.getElementById('dev-stats');
    if (!root || !roomEl || !statsEl) {
      throw new Error('Sağ alt bilgi elementleri bulunamadı');
    }
    this.root = root;
    this.roomEl = roomEl;
    this.statsEl = statsEl;
  }

  setStats(text: string): void {
    this.statsEl.textContent = text;
  }

  update(roomId: number, world: WorldState): void {
    const showRoom = CONFIG.debug.showRoomInfo;
    const showStats = CONFIG.debug.showFps;
    if (showRoom !== this.lastRoomShown) {
      this.lastRoomShown = showRoom;
      this.roomEl.style.display = showRoom ? '' : 'none';
      this.lastRoomId = -1;
    }
    if (showStats !== this.lastStatsShown) {
      this.lastStatsShown = showStats;
      this.statsEl.style.display = showStats ? '' : 'none';
    }
    this.root.style.display = showRoom || showStats ? '' : 'none';
    if (!showRoom || roomId === this.lastRoomId) return;
    const room = world.rooms[roomId];
    if (!room) return;
    this.lastRoomId = roomId;
    const doors = room.edges.filter((mode) => mode !== 'closed').length;
    this.roomEl.textContent = `Oda ${room.id} · ${room.label} · ${doors} kapı`;
  }
}

type World = typeof CONFIG.world;
type Player = typeof CONFIG.player;
type Audio = typeof CONFIG.audio;
type NumberKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T] & string;
type StringKey<T> = { [K in keyof T]: T[K] extends string ? K : never }[keyof T] & string;

export function applyStoredWorldSizes(): void {
  const names = {
    hexRadius: 'Hex yarıçapı',
    wallHeight: 'Duvar yüksekliği',
    wallThickness: 'Duvar kalınlığı',
    floorThickness: 'Zemin kalınlığı',
    doorWidth: 'Kapı genişliği',
    doorHeight: 'Kapı yüksekliği',
    boardDistance: 'Pano duvar boşluğu',
    boardHeightOffset: 'Pano zemin boşluğu',
  } as const;
  try {
    const saved = JSON.parse(localStorage.getItem(GUI_STORAGE_KEY) ?? 'null')?.folders?.['Dünya']?.controllers;
    for (const key of Object.keys(names) as Array<keyof typeof names>) {
      const value = saved?.[names[key]];
      if (typeof value === 'number') CONFIG.world[key] = value;
    }
  } catch (error) {
    console.warn('Kayıtlı ölçüler okunamadı', error);
  }
}

export class GuiPanel {
  private readonly gui: GUI;
  private readonly app: App;
  private batching = false;

  constructor(app: App) {
    this.app = app;
    this.gui = new GUI({ title: 'Hexplan Kontrol' }).close();
    this.gui.domElement.style.marginTop = '8px';
    this.gui.domElement.style.maxHeight = 'calc(100vh - 16px)';
    this.gui.domElement.style.overflowY = 'auto';

    this.addWorld();
    this.addColors();
    this.addCharacter();
    this.addMovement();
    this.addCamera();
    this.addCrosshair();
    this.addLights();
    this.addRender();
    this.addAudio();
    this.addDebug();
    this.addActions();
    this.closeAllFolders();
    this.loadStoredSettings();
    if (!CONFIG.debug.devPanel) this.gui.hide();
  }

  private closeAllFolders(): void {
    this.gui.foldersRecursive().forEach((folder: GUI) => folder.close());
  }

  syncDisplay(): void {
    this.syncControllers();
    this.toggleHelper('axes-helper', CONFIG.debug.showAxes, () => new THREE.AxesHelper(10));
    this.toggleHelper('grid-helper', CONFIG.debug.showGridHelper, () => new THREE.GridHelper(100, 40, 0x444444, 0x222222));
  }

  private syncControllers(): void {
    this.gui.controllersRecursive().forEach((controller: { updateDisplay: () => unknown }) => controller.updateDisplay());
  }

  private addWorld(): void {
    const f = this.gui.addFolder('Dünya').close();
    const size = (key: NumberKey<World>, min: number, max: number, step: number, name: string): void => {
      f.add(CONFIG.world, key, min, max, step).name(name).onFinishChange(() => this.rebuild());
    };
    size('hexRadius', 2.5, 12, 0.1, 'Hex yarıçapı');
    size('wallHeight', 1.5, 6, 0.1, 'Duvar yüksekliği');
    size('wallThickness', 0.1, 0.8, 0.01, 'Duvar kalınlığı');
    size('floorThickness', 0.05, 1, 0.01, 'Zemin kalınlığı');
    size('doorWidth', 1, 3, 0.1, 'Kapı genişliği');
    size('doorHeight', 1.5, 5, 0.05, 'Kapı yüksekliği');
    size('boardDistance', 0.3, 2, 0.01, 'Pano duvar boşluğu');
    size('boardHeightOffset', 0, 1.5, 0.01, 'Pano zemin boşluğu');
    f.add(CONFIG.world, 'showCeiling').name('Tavan göster').onChange(() => this.rebuild());
    f.add(CONFIG.world, 'showLabels').name('Etiket göster').onChange(() => this.rebuild());
  }

  private addColors(): void {
    const f = this.gui.addFolder('Renkler').close();
    const color = (key: StringKey<World>, name: string): void => {
      f.addColor(CONFIG.world, key).name(name).onFinishChange(() => {
        this.app.applyConfig();
        this.rebuild();
      });
    };
    color('floorColor', 'Zemin');
    color('wallColor', 'Duvar');
    color('wallTopColor', 'Duvar üstü');
    color('doorFrameColor', 'Kapı çerçevesi');
    color('activeRoomColor', 'Başlangıç odası');
    f.addColor(CONFIG.world, 'background').name('Arka plan / sis').onChange(() => this.app.applyConfig());
  }

  private addCharacter(): void {
    const f = this.gui.addFolder('Karakter').close();
    const refresh = (): void => this.app.player.refreshAppearance();
    f.add(CONFIG.player, 'name').name('İsim').onFinishChange(refresh);
    f.add(CONFIG.player, 'height', 1, 2.5, 0.01).name('Boy').onChange(refresh);
    f.addColor(CONFIG.player, 'bodyColor').name('Gövde').onFinishChange(refresh);
    f.addColor(CONFIG.player, 'accentColor').name('Vurgu / atkı').onFinishChange(refresh);
    f.addColor(CONFIG.player, 'visorColor').name('Göz / detay rengi').onFinishChange(refresh);
    f.add(CONFIG.player, 'glowIntensity', 0, 6, 0.1).name('Fener gücü').onChange(refresh);
    f.add(CONFIG.ui, 'showPlayerName').name('İsim etiketini göster');
  }

  private addMovement(): void {
    const f = this.gui.addFolder('Hareket').close();
    const live = (key: NumberKey<Player>, min: number, max: number, step: number, name: string): void => {
      f.add(CONFIG.player, key, min, max, step).name(name);
    };
    live('speed', 1, 12, 0.1, 'Yürüme hızı');
    live('sprintMultiplier', 1, 3, 0.05, 'Koşu çarpanı');
    live('crouchMultiplier', 0.1, 1, 0.05, 'Eğilme hız çarpanı');
    live('jumpSpeed', 2, 12, 0.1, 'Zıplama hızı');
    live('gravity', 4, 40, 0.5, 'Yerçekimi');
    live('radius', 0.15, 0.8, 0.01, 'Çarpışma yarıçapı');
    f.add(CONFIG.player, 'spawnRoom', 0, this.app.world.rooms.length - 1, 1)
      .name('Başlangıç odası')
      .onFinishChange(() => {
        this.rebuild();
        this.app.recenterPlayer();
      });
  }

  private addCamera(): void {
    const f = this.gui.addFolder('Kamera').close();
    const { player } = this.app;
    f.add(player, 'mode', { 'Üçüncü şahıs': 'third', 'Birinci şahıs': 'first' }).name('Görünüm (V)').listen();
    f.add(CONFIG.player, 'fov', 35, 110, 1).name('Görüş açısı').onChange(() => this.app.applyConfig());
    f.add(CONFIG.player, 'cameraDistance', 1.2, 15, 0.1).name('Uzaklık').listen();
    f.add(CONFIG.player, 'cameraMinDistance', 1.2, 5, 0.1).name('En yakın');
    f.add(CONFIG.player, 'cameraMaxDistance', 4, 15, 0.1).name('En uzak');
    f.add(CONFIG.player, 'cameraZoomStep', 0.1, 2, 0.1).name('Teker adımı');
    f.add(CONFIG.player, 'shoulderOffset', -1.2, 1.2, 0.05).name('Omuz (sol / sağ)');
    f.add(CONFIG.player, 'cameraLift', -0.5, 2, 0.05).name('Kamera yüksekliği');
    f.add(CONFIG.player, 'pitchUp', 0.2, 1.4, 0.05).name('Yukarı bakış sınırı');
    f.add(CONFIG.player, 'pitchDown', 0.2, 1.4, 0.05).name('Aşağı bakış sınırı');
    f.add(CONFIG.player, 'headTurnLimit', 0, 1.5, 0.05).name('Kafa dönüş sınırı');
    f.add(CONFIG.player, 'headPitchLimit', 0, 1.2, 0.05).name('Kafa eğme sınırı');
    f.add(CONFIG.player, 'uvBrightness', 0.2, 4, 0.1).name('UV parlaklığı');
    f.add(CONFIG.player, 'uvRange', 1, 6, 0.5).name('UV menzili (m)');
    f.add(CONFIG.player, 'uvAngle', 0.2, 1, 0.01).name('UV açısı');
    f.addColor(CONFIG.player, 'uvColor').name('UV rengi');
    f.add(CONFIG.player, 'cameraHeight', 0.5, 4, 0.01).name('Bakış yüksekliği');
    f.add(CONFIG.player, 'cameraSmoothing', 0.02, 1, 0.01).name('Takip sertliği');
    f.add(CONFIG.player, 'lookSensitivity', 0.0005, 0.005, 0.0001).name('Fare hassasiyeti');
    f.add(CONFIG.player, 'invertY').name('Fareyi dikey ters çevir');
    f.add(CONFIG.player, 'lookSmoothing', 0, 60, 1).name('Fare yumuşatma');
    f.add(CONFIG.player, 'freeRoam').name('Serbest gezinme');
    f.add(CONFIG.player, 'followDeadZone', 0, 1.5, 0.05).name('Serbest alan');
    f.add(CONFIG.player, 'followSpeed', 1, 30, 0.5).name('Yetişme hızı');
    f.add(CONFIG.player, 'turnSpeed', 3, 30, 0.5).name('Dönüş hızı');
    f.add(CONFIG.ui, 'showHelp').name('Tuş yardımı').onChange(() => this.app.applyConfig());
    f.add(CONFIG.ui, 'pickupReach', 1, 4, 0.1).name('Eşya alma mesafesi');
  }

  private addCrosshair(): void {
    const f = this.gui.addFolder('Nişan').close();
    const preview = (open: boolean): void => {
      const el = document.getElementById('crosshair');
      if (el) el.style.opacity = open || document.pointerLockElement ? '1' : '0';
    };
    const apply = (): void => {
      this.app.player.applyCrosshair();
      preview(true);
    };
    f.onOpenClose((folder) => preview(!folder._closed));
    f.add(CONFIG.ui, 'showCrosshair').name('Göster').onChange(apply);
    f.add(CONFIG.ui, 'crosshairX', 10, 90, 0.5).name('Yatay konum %').onChange(apply);
    f.add(CONFIG.ui, 'crosshairY', 10, 90, 0.5).name('Dikey konum %').onChange(apply);
    f.add(CONFIG.ui, 'crosshairSize', 4, 32, 1).name('Boyut').onChange(apply);
    f.addColor(CONFIG.ui, 'crosshairColor').name('Renk').onChange(apply);
    f.add(CONFIG.ui, 'crosshairStyle', ['halka', 'nokta', 'artı']).name('Şekil').onChange(apply);
  }

  private addLights(): void {
    const f = this.gui.addFolder('Işık ve sis').close();
    const apply = (): void => this.app.applyConfig();
    f.add(CONFIG.world, 'ambientIntensity', 0, 3, 0.05).name('Ortam şiddeti').onChange(apply);
    f.addColor(CONFIG.world, 'ambientColor').name('Ortam rengi').onChange(apply);
    f.add(CONFIG.world, 'hemiIntensity', 0, 3, 0.05).name('Gökyüzü şiddeti').onChange(apply);
    f.addColor(CONFIG.world, 'hemiSky').name('Gökyüzü rengi').onChange(apply);
    f.addColor(CONFIG.world, 'hemiGround').name('Yer yansıması').onChange(apply);
    f.add(CONFIG.world, 'sunIntensity', 0, 5, 0.05).name('Güneş şiddeti').onChange(apply);
    f.addColor(CONFIG.world, 'sunColor').name('Güneş rengi').onChange(apply);
    f.add(CONFIG.world, 'fogDensity', 0, 0.08, 0.0005).name('Sis yoğunluğu').onChange(apply);
  }

  private addRender(): void {
    const f = this.gui.addFolder('Görüntü').close();
    const apply = (): void => this.app.applyConfig();
    f.add(CONFIG.render, 'exposure', 0.2, 3, 0.01).name('Pozlama').onChange(apply);
    f.add(CONFIG.render, 'pixelRatioCap', 0.5, 3, 0.25).name('Piksel oranı sınırı').onFinishChange(apply);
    f.add(CONFIG.render, 'shadows').name('Gölgeler').onChange(apply);
  }

  private addAudio(): void {
    const root = this.gui.addFolder('Ses').close();
    root.add(CONFIG.audio, 'enabled').name('Ses açık (M)').listen();

    const folder = (title: string): GUI => root.addFolder(title).close();
    const slider = (f: GUI, key: NumberKey<Audio>, name: string, min = 0, max = 1.5, step = 0.05): void => {
      f.add(CONFIG.audio, key, min, max, step).name(name);
    };

    const mix = folder('Mikser');
    slider(mix, 'masterVolume', 'Ana ses');
    slider(mix, 'sfxVolume', 'Efektler');
    slider(mix, 'ambienceVolume', 'Ortam');
    slider(mix, 'uiVolume', 'Arayüz');
    slider(mix, 'variation', 'Rastgelelik', 0, 0.2, 0.01);
    slider(mix, 'stereoWidth', 'Sağ/sol genişliği', 0, 1);

    const space = folder('Mekân');
    space.add(CONFIG.audio, 'roomAcoustics').name('Odaya göre akustik');
    slider(space, 'reverbAmount', 'Yankı miktarı', 0, 2);
    slider(space, 'reverbLength', 'Yankı süresi', 0.2, 3, 0.1);
    slider(space, 'roomShiftVolume', 'Oda geçişi');

    const steps = folder('Adım');
    slider(steps, 'stepVolume', 'Şiddet');
    slider(steps, 'stepWeight', 'Ağırlık');
    slider(steps, 'stepTexture', 'Taban dokusu');
    slider(steps, 'walkLevel', 'Yürüme');
    slider(steps, 'runLevel', 'Koşma');
    slider(steps, 'crouchLevel', 'Eğilerek');
    slider(steps, 'stepOffset', 'Zamanlama', -0.5, 0.5, 0.01);

    const air = folder('Zıplama ve düşme');
    slider(air, 'jumpVolume', 'Zıplama');
    slider(air, 'landVolume', 'İniş');
    slider(air, 'landMinSpeed', 'Sessiz iniş eşiği', 0, 8, 0.1);
    slider(air, 'collapseVolume', 'Yığılma ve kalkış');
    slider(air, 'windVolume', 'Rüzgâr');
    slider(air, 'fallWindStart', 'Rüzgâr başlangıç hızı', 0, 12, 0.5);
    slider(air, 'fallWindFull', 'Rüzgâr tavan hızı', 6, 30, 0.5);
    slider(air, 'runWindVolume', 'Koşu rüzgârı');

    const contact = folder('Temas');
    slider(contact, 'clothVolume', 'Kumaş');
    slider(contact, 'bumpVolume', 'Çarpma');
    slider(contact, 'bumpMinSpeed', 'Duvar çarpma eşiği', 0.5, 8, 0.1);
    slider(contact, 'skidVolume', 'Fren kayması');

    const lamp = folder('UV fener');
    slider(lamp, 'uvClickVolume', 'Aç / kapa');
    slider(lamp, 'uvHumVolume', 'Uğultu');
    slider(lamp, 'takeVolume', 'Kaideden alma');
    slider(lamp, 'standVolume', 'Kaide');

    const sound = this.app.sound;
    const tests: Record<string, () => void> = {
      'Adım (yürüme)': () => sound.footstep(0, 'walk', 'floor'),
      'Adım (koşma)': () => sound.footstep(1, 'run', 'floor'),
      'Adım (sandık üstü)': () => sound.footstep(1, 'walk', 'platform'),
      'Zıplama': () => sound.jump(),
      'Hafif iniş': () => sound.land(5, 'floor', false),
      'Sert iniş': () => sound.land(11, 'floor', true),
      'Yığılma': () => sound.bodyFall(),
      'Kalkış': () => sound.getUp(0.9),
      'Eğilme': () => sound.crouch(true),
      'Kafa çarpma': () => sound.headBump(),
      'Duvar çarpma': () => sound.wallBump(5),
      'Fren': () => sound.skid('floor'),
      'Oda geçişi': () => sound.roomEnter(),
      'Kamera': () => sound.cameraToggle(true),
    };
    const test = folder('Dinle');
    for (const name in tests) test.add(tests, name);
  }

  private addDebug(): void {
    const f = this.gui.addFolder('Debug').close();
    f.add(CONFIG.debug, 'showFps').name('FPS göster');
    f.add(CONFIG.debug, 'showRoomInfo').name('Oda bilgisi (sağ alt)');
    f.add(CONFIG.debug, 'teleport').name('Işınlanma panosu');
    f.add(CONFIG.debug, 'freeCam').name('Serbest kamera (henüz etkisiz)');
    const rooms: Record<string, number> = {};
    for (const room of ROOM_DEFS) rooms[`${room.id} · ${room.label}`] = room.id;
    f.add({ room: 0 }, 'room', rooms)
      .name('Odaya ışınlan')
      .onFinishChange((id: number | string) => this.app.player.teleportToRoom(Number(id)));
    f.add(CONFIG.debug, 'showAxes').name('Eksen göster').onChange((v: boolean) => {
      this.toggleHelper('axes-helper', v, () => new THREE.AxesHelper(10));
    });
    f.add(CONFIG.debug, 'showGridHelper').name('Grid göster').onChange((v: boolean) => {
      this.toggleHelper('grid-helper', v, () => new THREE.GridHelper(100, 40, 0x444444, 0x222222));
    });
  }

  private toggleHelper(name: string, visible: boolean, create: () => THREE.Object3D): void {
    const existing = this.app.scene.getObjectByName(name);
    if (visible && !existing) {
      const helper = create();
      helper.name = name;
      this.app.scene.add(helper);
    } else if (!visible && existing) {
      this.app.scene.remove(existing);
    }
  }

  private addActions(): void {
    const actions = {
      recenter: () => this.app.recenterPlayer(),
      rebuild: () => this.rebuild(),
      save: () => {
        try {
          localStorage.setItem(GUI_STORAGE_KEY, JSON.stringify(this.gui.save()));
        } catch (error) {
          console.warn('Ayarlar kaydedilemedi', error);
        }
      },
      copy: () => {
        void navigator.clipboard.writeText(JSON.stringify(CONFIG, null, 2));
      },
      reset: () => this.app.resetSettings(),
    };
    this.gui.add(actions, 'recenter').name('Oyuncuyu merkeze al');
    this.gui.add(actions, 'rebuild').name('Dünyayı yeniden kur');
    this.gui.add(actions, 'save').name('Ayarları kaydet');
    this.gui.add(actions, 'copy').name("Config'i panoya kopyala");
    this.gui.add(actions, 'reset').name('Varsayılana dön');
    this.gui.add({ restart: () => { if (confirm('Tüm ilerleme silinsin mi?')) resetGame(); } }, 'restart')
      .name('Oyunu sıfırla');
  }

  private loadStoredSettings(): void {
    try {
      const stored = localStorage.getItem(GUI_STORAGE_KEY);
      if (stored) {
        this.batch(() => this.gui.load(JSON.parse(stored)));
      }
    } catch (error) {
      console.warn('Kayıtlı ayarlar okunamadı', error);
    }
  }

  private batch(change: () => void): void {
    this.batching = true;
    try {
      change();
    } finally {
      this.batching = false;
    }
    this.closeAllFolders();
    this.syncControllers();
    this.rebuild();
    this.app.recenterPlayer();
    this.app.applyConfig();
    this.app.player.refreshAppearance();
  }

  private rebuild(): void {
    if (this.batching) return;
    this.app.rebuildWorld();
  }
}

export function createCountdown() {
  const root = document.createElement('div');
  root.className = 'countdown';
  const hexPath = 'M50 4 L90 27 L90 73 L50 96 L10 73 L10 27 Z';
  root.innerHTML = `<div class="countdown-dial"><svg viewBox="0 0 100 100"><path class="countdown-track" d="${hexPath}"/><path class="countdown-ring" pathLength="100" d="${hexPath}"/></svg><b></b></div>`
    + '<ol><li>23’te şalteri indir</li><li>22’ye gir</li></ol><p>Durma! Süre hızlanıyor</p>';
  document.getElementById('app')?.append(root);
  const value = root.querySelector('b')!;
  const ringPath = root.querySelector<SVGPathElement>('.countdown-ring')!;
  const steps = root.querySelectorAll('li');
  return {
    update(left: number, total: number, armed: boolean, still: boolean): void {
      root.classList.toggle('on', left > 0);
      if (left <= 0) return;
      value.textContent = left > 5 ? String(Math.ceil(left)) : left.toFixed(1);
      ringPath.style.strokeDashoffset = String(100 - (left / total) * 100);
      root.classList.toggle('critical', left <= 7);
      root.classList.toggle('still', still);
      steps[0].className = armed ? 'done' : 'now';
      steps[1].className = armed ? 'now' : '';
    },
    dispose: () => root.remove(),
  };
}

export class Guide {
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('b');
  private readonly hint = document.createElement('span');
  private readonly way = document.createElement('em');
  private readonly marker = new THREE.Group();
  private shown = '';

  constructor(scene: THREE.Scene) {
    this.root.className = 'hud-card guide';
    this.root.append(this.title, this.hint, this.way);
    document.getElementById('app')?.append(this.root);
    const material = new THREE.MeshBasicMaterial({ color: '#4fe6ff', fog: false, transparent: true, opacity: 0.9, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 4, 6), material);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.34, 6), material);
    arrow.rotation.x = Math.PI;
    this.marker.add(ring, arrow);
    scene.add(this.marker);
  }

  update(here: number, world: WorldState, from: THREE.Vector3, time: number): void {
    const goal = objective(here);
    const next = nextRoom(here, goal.room);
    const center = world.rooms[here].center;
    let way = '';
    this.marker.visible = false;
    if (next !== null) {
      const other = world.rooms[next].center;
      this.marker.position.set((center.x + other.x) / 2, CONFIG.world.doorHeight + 0.55, (center.z + other.z) / 2);
      this.marker.position.x += (center.x - other.x) * 0.02;
      this.marker.position.z += (center.z - other.z) * 0.02;
      this.marker.visible = true;
      way = 'İşaretli kapıdan geç';
    } else if (here === goal.room && goal.spot) {
      this.marker.position.set(center.x + goal.spot.x, 2.9, center.z + goal.spot.z);
      this.marker.visible = true;
      way = 'Hedef bu odada';
    } else if (here === goal.room) {
      way = 'Hedef bu odada';
    } else {
      way = 'Yol kapalı: önce bir kilit aç';
    }
    if (this.marker.visible) {
      const distance = Math.round(Math.hypot(this.marker.position.x - from.x, this.marker.position.z - from.z));
      way += ` (${distance} m)`;
      this.marker.position.y += Math.sin(time * 3) * 0.1;
      this.marker.rotation.y = time * 1.6;
    }
    const key = goal.title + goal.hint + way;
    if (key === this.shown) return;
    this.shown = key;
    this.title.textContent = goal.title;
    this.hint.textContent = goal.hint;
    this.way.textContent = way;
  }
}
