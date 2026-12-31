import * as THREE from 'three';
import { ROOM_DEFS, type WorldState, CONFIG, resetGame, DOORS, type DoorType, worldCoords } from '../../Src/Core/World';
import GUI from 'lil-gui';
import type { App } from '../../Src/Core/App';
import { cursorMode } from '../../Src/UI/UI';
import { getRoomModule, type RoomBuildContext, type RoomPlayerState } from '../../Src/Rooms/RoomCore';
import { SETTINGS_STORAGE_KEY } from '../../Src/UI/UI';
import { install } from '../../Src/Tools';
import { ModelViewer, VIEWER_OPEN_KEY } from './ModelViewer.local';
import { isStoryPlayback, StoryViewer } from './StoryViewer.local';
const debug = {
  god: false, showFps: true, showRoomInfo: true, showAxes: false, showGridHelper: false,
  teleport: true, boardDistance: 0.82, boardHeightOffset: 0.18, opacity: 0.96,
};

const debugKey = 'hexplan-local-controls';
try {
  const saved = JSON.parse(localStorage.getItem(debugKey) ?? '{}');
  for (const key of ['showFps', 'showRoomInfo', 'showAxes', 'showGridHelper', 'teleport'] as const) {
    if (typeof saved[key] === 'boolean') debug[key] = saved[key];
  }
  for (const [key, min, max] of [['boardDistance', 0.3, 2], ['boardHeightOffset', 0, 1.5], ['opacity', 0.1, 1]] as const) {
    if (Number.isFinite(saved[key])) debug[key] = THREE.MathUtils.clamp(saved[key], min, max);
  }
} catch { console.warn('Yerel panel tercihleri okunamadı.'); }

const DOOR_NAMES: Record<DoorType, string> = {
  A: 'açık', P: 'panel', L: 'lazer', S: 'sapma', T: 'tek yön', K: 'kilit',
};

function landing(id: number) {
  return [5,11,31].includes(id) ? {x:0,z:1.85} : undefined;
}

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

let boardCells: { id: number; x: number; y: number }[] | undefined;

function getBoardCells() {
  return boardCells ??= worldCoords().map(({ q, r }, id) => ({
    id,
    x: MAP_X + HEX * Math.sqrt(3) * (q + r / 2),
    y: MAP_Y + HEX * 1.5 * r,
  }));
}

export function roomAt(uv: THREE.Vector2): number | null {
  const px = uv.x * CANVAS_W;
  const py = (1 - uv.y) * CANVAS_H;
  const cell = getBoardCells().find(({ x, y }) => {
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
  const cells = getBoardCells();
  for (const { id, x, y } of cells) {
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

  const here = cells[0];
  hexPath(ctx, here.x, here.y, HEX - 14);
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 6;
  ctx.stroke();

  const picked = hover === null ? undefined : cells[hover];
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
  const count = cells.filter(({ id }) => built(id)).length;
  text('PETEK HARİTASI', left, 92, '#8b96a3', 700, 28);
  text(`${count} / ${cells.length} oda kurulu`, left, 148, '#e6edf3', 700, 46, width);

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
  private readonly warning = document.createElement('div');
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
    this.warning.style.cssText = 'position:absolute;left:12px;top:12px;display:none;background:#260d08ee;border-left:4px solid #ff9528;color:#ffcf83;padding:9px 14px;z-index:34;pointer-events:none;font:700 14px monospace';
    document.getElementById('app')?.append(this.warning);
  }

  setStats(text: string): void {
    this.statsEl.textContent = text;
  }

  update(roomId: number, world: WorldState): void {
    this.warning.style.display = debug.god ? 'block' : 'none';
    const text = 'Hayalet · WASD · Space ↑ · C ↓';
    if (this.warning.textContent !== text) this.warning.textContent = text;
    const showRoom = debug.showRoomInfo;
    const showStats = debug.showFps;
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

export class GuiPanel {
  private readonly gui: GUI;
  private readonly app: App;
  private readonly changes = new Map<string, unknown>();
  private viewer?: ModelViewer;
  private storyViewer?: StoryViewer;

  constructor(app: App) {
    this.app = app;
    this.gui = new GUI({ title: 'Hexplan · Geliştirici', width: 300 });
    this.gui.domElement.dataset.controls = '';
    this.addDebug();
    this.gui.domElement.style.marginTop = '8px';
    this.gui.domElement.style.maxHeight = 'calc(100vh - 16px)';
    this.gui.domElement.style.overflowY = 'auto';

    this.addWorld();
    this.addColors();
    this.addCharacter();
    this.addMovement();
    this.addCamera();
    this.addLights();
    this.addRender();
    this.addAudio();
    this.addActions();
    const controllers = this.gui.controllersRecursive();
    for (const [section, values] of Object.entries({ ...CONFIG, debug })) {
      for (const key of Object.keys(values)) {
        if (['displayMode', 'quality', 'showFps', 'output'].includes(key)) continue;
        if (controllers.filter(c => c.object === values && c.property === key).length !== 1) {
          throw new Error('Kontrol eksik veya tekrarlı: ' + section + '.' + key);
        }
      }
    }
    this.gui.onFinishChange(({ object, property }) => {
      if (object === debug) {
        try { localStorage.setItem(debugKey, JSON.stringify({ ...debug, god: false })); }
        catch { console.warn('Yerel panel tercihleri yazılamadı.'); }
        return;
      }
      for (const [section, values] of Object.entries(CONFIG)) {
        if (object === values) {
          this.changes.set(section + '.' + property, Reflect.get(object, property));
          this.app.pause.refresh();
        }
      }
    });
    this.open();
  }

  open(): void {
    this.gui.open();
    this.gui.domElement.scrollTop = 0;
    this.gui.foldersRecursive().forEach(folder => folder.open(folder._title === 'Debug' || folder._title === 'İşlemler'));
    this.syncDisplay();
  }

  reset(): void {
    this.changes.clear();
    this.syncDisplay();
  }

  syncDisplay(): void {
    this.syncControllers();
    this.toggleHelper('axes-helper', debug.showAxes, () => new THREE.AxesHelper(10));
    this.toggleHelper('grid-helper', debug.showGridHelper, () => new THREE.GridHelper(100, 40, 0x444444, 0x222222));
  }

  private syncControllers(): void {
    this.gui.controllersRecursive().forEach((controller: { updateDisplay: () => unknown }) => controller.updateDisplay());
  }

  private addWorld(): void {
    const f = this.gui.addFolder('Dünya').close();
    const size = (key: NumberKey<World>, min: number, max: number, step: number, name: string): void => {
      f.add(CONFIG.world, key, min, max, step).name(name).onFinishChange(() => this.rebuild());
    };
    size('hexRadius', 10, 16, 0.1, 'Hex yarıçapı');
    size('wallHeight', 4, 8, 0.1, 'Duvar yüksekliği');
    size('wallThickness', 0.1, 0.8, 0.01, 'Duvar kalınlığı');
    size('floorThickness', 0.05, 1, 0.01, 'Zemin kalınlığı');
    size('doorWidth', 1, 3, 0.1, 'Kapı genişliği');
    size('doorHeight', 1.5, 5, 0.05, 'Kapı yüksekliği');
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
    f.add(CONFIG.player, 'name').name('Karakter adı').onFinishChange((s: string) => {
      CONFIG.player.name = s.trim().slice(0, 12) || 'NOVA';
      this.app.applyConfig();
      this.syncControllers();
    });
    for (const [key, label] of [['bodyColor','Gövde'], ['accentColor','Atkı'], ['visorColor','Göz']] as const) {
      f.addColor(CONFIG.player, key).name(label).onChange(() => this.app.applyConfig());
    }
    f.add(CONFIG.player, 'height', 1, 2.5, 0.01).name('Boy').onChange(refresh).onFinishChange(() => this.rebuild());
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
    f.add(CONFIG.player, 'cameraMinDistance', 1.2, 4, 0.1).name('En yakın');
    f.add(CONFIG.player, 'cameraMaxDistance', 4.1, 15, 0.1).name('En uzak');
    f.add(CONFIG.player, 'cameraZoomStep', 0.1, 2, 0.1).name('Teker adımı');
    f.add(CONFIG.player, 'shoulderOffset', -1.2, 1.2, 0.05).name('Omuz (sol / sağ)');
    f.add(CONFIG.player, 'cameraLift', -0.5, 2, 0.05).name('Kamera yüksekliği');
    f.add(CONFIG.player, 'pitchUp', 0.2, 1.4, 0.05).name('Yukarı bakış sınırı');
    f.add(CONFIG.player, 'pitchDown', 0.2, 1.4, 0.05).name('Aşağı bakış sınırı');
    f.add(CONFIG.player, 'headTurnLimit', 0, 1.5, 0.05).name('Kafa dönüş sınırı');
    f.add(CONFIG.player, 'headPitchLimit', 0, 1.2, 0.05).name('Kafa eğme sınırı');
    const lamp = this.gui.addFolder('UV fener');
    lamp.add(CONFIG.player, 'glowIntensity', 0, 6, 0.1).name('Fener gücü');
    lamp.add(CONFIG.player, 'uvBrightness', 0.2, 4, 0.1).name('UV parlaklığı');
    lamp.add(CONFIG.player, 'uvRange', 1, 6, 0.5).name('UV menzili (m)');
    lamp.add(CONFIG.player, 'uvAngle', 0.2, 1, 0.01).name('UV açısı');
    lamp.addColor(CONFIG.player, 'uvColor').name('UV rengi');
    f.add(CONFIG.player, 'cameraHeight', 0.5, 4, 0.01).name('Bakış yüksekliği');
    f.add(CONFIG.player, 'cameraSmoothing', 0.02, 0.95, 0.01).name('Takip sertliği');
    f.add(CONFIG.player, 'lookSensitivity', 0.0005, 0.005, 0.0001).name('Fare hassasiyeti');
    f.add(CONFIG.player, 'invertY').name('Fareyi dikey ters çevir');
    f.add(CONFIG.player, 'lookSmoothing', 0, 60, 1).name('Fare yumuşatma');
    f.add(CONFIG.player, 'freeRoam').name('Serbest gezinme');
    f.add(CONFIG.player, 'followDeadZone', 0, 1.5, 0.05).name('Serbest alan');
    f.add(CONFIG.player, 'followSpeed', 1, 30, 0.5).name('Yetişme hızı');
    f.add(CONFIG.player, 'turnSpeed', 3, 30, 0.5).name('Dönüş hızı');
    const interaction = this.gui.addFolder('Etkileşim');
    interaction.add(CONFIG.ui, 'showHelp').name('Öğretici ipuçları').onChange(() => this.app.applyConfig());
    interaction.add(CONFIG.ui, 'showMarkers').name('Görev işaretleri');
    interaction.add(CONFIG.ui, 'showRoute').name('Önerilen rota');
    interaction.add(CONFIG.ui, 'showTasks').name('Saha defteri ayrıntıları');
    interaction.add(CONFIG.ui, 'pickupReach', 1, 4, 0.1).name('Eşya alma mesafesi');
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
    f.add(CONFIG.world, 'zoneDimming', 0, 1, 0.01).name('Oda karartması').onFinishChange(() => this.rebuild());
    f.add(CONFIG.world, 'zoneDensity', 0, 2, 0.01).name('Oda sisi çarpanı').onFinishChange(() => this.rebuild());
    f.add(CONFIG.world, 'fogDensity', 0, 0.08, 0.0005).name('Sis yoğunluğu').onChange(apply);
  }

  private addRender(): void {
    const f = this.gui.addFolder('Görüntü').close();
    const apply = (): void => this.app.applyConfig();
    f.add(CONFIG.render, 'exposure', 0.2, 3, 0.01).name('Pozlama').onChange(apply);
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
    slider(air, 'fallWindFull', 'Rüzgâr tavan hızı', 12.5, 30, 0.5);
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
  }

  private addDebug(): void {
    const f = this.gui.addFolder('Debug').close();
    f.add({ models: () => this.showModels() }, 'models').name('Model izleyici');
    f.add({ story: () => (this.storyViewer ??= new StoryViewer(this.app)).show() }, 'story').name('Story Viewer');
    f.add(debug, 'god').name('Tanrı Modu');
    f.add(debug, 'showFps').name('FPS göster');
    f.add(debug, 'showRoomInfo').name('Oda bilgisi');
    f.add(debug, 'teleport').name('Işınlanma panosu');
    const board = f.addFolder('Oda 0 · Pano');
    board.add(debug, 'boardDistance', 0.3, 2, 0.01).name('Duvar boşluğu').onFinishChange(() => this.rebuild());
    board.add(debug, 'boardHeightOffset', 0, 1.5, 0.01).name('Zemin boşluğu').onFinishChange(() => this.rebuild());
    board.add(debug, 'opacity', 0.1, 1, 0.01).name('Opaklık');
    const rooms: Record<string, number> = {};
    for (const room of ROOM_DEFS) rooms[`${room.id} · ${room.label}`] = room.id;
    f.add({ room: -1 }, 'room', { 'Oda seç': -1, ...rooms })
      .name('Odaya ışınlan')
      .onFinishChange((id: number | string) => this.app.player.teleportToRoom(Number(id), landing(Number(id))));
    f.add(debug, 'showAxes').name('Eksen göster').onChange((v: boolean) => {
      this.toggleHelper('axes-helper', v, () => new THREE.AxesHelper(10));
    });
    f.add(debug, 'showGridHelper').name('Grid göster').onChange((v: boolean) => {
      this.toggleHelper('grid-helper', v, () => new THREE.GridHelper(100, 40, 0x444444, 0x222222));
    });
  }

  showModels(): void {
    this.viewer ??= new ModelViewer(this.app, (id) => this.app.player.teleportToRoom(id, landing(id)));
    this.viewer.show();
  }

  private toggleHelper(name: string, visible: boolean, create: () => THREE.Object3D): void {
    const existing = this.app.scene.getObjectByName(name);
    if (visible && !existing) {
      const helper = create();
      helper.name = name;
      this.app.scene.add(helper);
    } else if (!visible && existing) {
      this.app.scene.remove(existing);
      if (existing instanceof THREE.AxesHelper || existing instanceof THREE.GridHelper) existing.dispose();
    }
  }

  private addActions(): void {
    const actions = {
      recenter: () => this.app.recenterPlayer(),
      rebuild: () => this.rebuild(),
      save: () => {
        if (!this.changes.size) return alert('Kaydedilecek değişiklik yok.');
        const hot = import.meta.hot;
        if (!hot) return alert('Yerel sunucu bağlantısı yok.');
        hot.send('hex:defaults', Object.fromEntries(this.changes));
      },
      copy: () => {
        void navigator.clipboard.writeText(JSON.stringify(CONFIG, null, 2));
      },
      reset: () => this.app.resetSettings(),
    };
    import.meta.hot?.on('hex:result', (ok: boolean) => {
      if (ok) {
        try {
          const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) ?? 'null');
          if (saved?.values) {
            for (const path of this.changes.keys()) delete saved.values[path];
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(saved));
          }
        } catch { console.warn('Yerel oyuncu tercihleri korunuyor.'); }
        this.changes.clear();
      }
      alert(ok ? 'Defaults.json güncellendi.' : 'Ayarlar yazılamadı.');
    });
    const folder = this.gui.addFolder('İşlemler');
    folder.add(actions, 'recenter').name('Oyuncuyu merkeze al');
    folder.add(actions, 'rebuild').name('Dünyayı yeniden kur');
    folder.add(actions, 'save').name('Değişiklikleri koda yaz');
    folder.add(actions, 'copy').name("Config'i panoya kopyala");
    folder.add(actions, 'reset').name('Varsayılana dön');
    folder.add({ restart: () => { if (confirm('Tüm ilerleme silinsin mi?')) resetGame(); } }, 'restart')
      .name('Oyunu sıfırla');
  }

  private rebuild(): void {
    this.app.rebuildWorld();
  }
}

function hub(ctx: RoomBuildContext) {
  const { radius, room } = ctx;
  const cornerAngle = Math.PI / 6;
  const dirX = Math.cos(cornerAngle);
  const dirZ = Math.sin(cornerAngle);
  const apothem = radius * Math.cos(Math.PI / 6);
  const wallDist = apothem - debug.boardDistance;
  const boardX = dirX * wallDist;
  const boardZ = dirZ * wallDist;
  const boardY = debug.boardHeightOffset;
  const yaw = Math.atan2(-dirX, -dirZ);

  const maxSpan = Math.max(3.6, radius * 0.72);
  const boardW = Math.min(BOARD_W, maxSpan);
  const boardH = boardW * (BOARD_H / BOARD_W);

  const panel = createTeleportBoard((id) => !!getRoomModule(id));
  const { texture } = panel;
  const geo = new THREE.PlaneGeometry(boardW, boardH);
  const mat = new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    fog: false,
    transparent: true,
    opacity: debug.opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const board = new THREE.Mesh(geo, mat);
  board.name = BOARD_NAME;
  board.userData.localOnly = true;
  board.position.set(boardX, boardY + boardH / 2, boardZ);
  board.rotation.y = yaw;
  board.visible = debug.teleport;
  ctx.group.add(board);
  ctx.geometries.push(geo);
  ctx.materials.push(mat);

  const caster = new THREE.Raycaster();
  const aim = (ray: THREE.Ray) => {
    caster.ray.copy(ray);
    const hit = caster.intersectObject(board, false)[0];
    return hit?.uv && hit.distance <= 14 ? roomAt(hit.uv) : null;
  };
  const click = () => {
    const player = app.player;
    if (!debug.teleport || player.currentRoomId !== 0 || player.locked || cursorMode() !== 'play') return;
    const target = aim(player.aimRay());
    if (target !== null) player.teleportToRoom(target, landing(target));
  };
  app.renderer.domElement.addEventListener('click', click);
  return {
    update(player: RoomPlayerState) {
      board.visible = debug.teleport;
      mat.opacity = debug.opacity;
      panel.hover(board.visible && player.roomId === room.id ? aim(player.aim()) : null);
    },
    dispose() {
      app.renderer.domElement.removeEventListener('click', click);
      texture.dispose();
    },
  };
}

let app: App;
let panel: GuiPanel;
let hud: Hud;
let frames = 0;
let since = performance.now();
const side = new THREE.Vector3();

install({
  get ghostActive() { return debug.god; },
  storyPlayback: isStoryPlayback,
  prepare(instance) { app = instance; },
  mount() {
    if (isStoryPlayback) return;
    const style = document.createElement('style');
    style.textContent = `
      #dev-info {
        position: absolute;
        right: 14px;
        bottom: 12px;
        text-align: right;
        font: 12px/1.6 ui-monospace, "Cascadia Mono", Consolas, monospace;
        color: rgba(255, 255, 255, 0.78);
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
        pointer-events: none;
        user-select: none;
      }
      body:is(.shot,.cinematic) #dev-info { visibility:hidden }
      body:not(.menu-open) [data-controls] { display:none !important }
      body.menu-open [data-controls] { z-index:1001; right:8px; --width:300px; --widget-height:23px }
      @media (max-width: 760px) {
        body.menu-open [data-controls] { top:auto; bottom:4px; width:calc(100% - 16px); max-height:39vh !important }
      }
    `;
    document.head.append(style);
    document.getElementById('app')!.insertAdjacentHTML('beforeend', `<div id="dev-info">
        <div id="dev-room"></div>
        <div id="dev-stats"></div>
      </div>`);
    hud = new Hud();
    panel = new GuiPanel(app);
    let reopen = false;
    try { reopen = sessionStorage.getItem(VIEWER_OPEN_KEY) === '1'; }
    catch { console.warn('İzleyici durumu okunamadı.'); }
    if (reopen) setTimeout(() => {
      if (!app.pause.isOpen) app.pause.toggle();
      panel.showModels();
    });
  },
  hub(ctx) { return isStoryPlayback ? { update() {}, dispose() {} } : hub(ctx); },
  reset() { if (!isStoryPlayback) panel.reset(); },
  sync() { if (!isStoryPlayback) panel.syncDisplay(); },
  open() { if (!isStoryPlayback) panel.open(); },
  frame() {
    if (isStoryPlayback) return;
    hud.update(app.player.currentRoomId, app.world);
    frames++;
    const now = performance.now();
    if (now - since < 500) return;
    const fps = frames * 1000 / (now - since);
    hud.setStats(`${Math.round(fps)} FPS  ${(1000 / fps).toFixed(1)} ms  ${app.renderer.info.render.calls} çizim  DPR ${app.renderer.getPixelRatio().toFixed(2)}`);
    frames = 0;
    since = now;
  },
  flyCamera(move, keys, sprint) {
    const axis = (a: string, b: string) => Number(!!keys[a]) - Number(!!keys[b]);
    const forward = app.player.aimRay().direction;
    side.setFromMatrixColumn(app.camera.matrixWorld, 0);
    move.copy(forward).multiplyScalar(axis('KeyW', 'KeyS')).addScaledVector(side, axis('KeyD', 'KeyA'));
    move.y += axis('Space', 'KeyC');
    move.normalize().multiplyScalar(CONFIG.player.speed * (sprint ? 4 : 1.6));
  },
});
