import { DOORS, type DoorType } from './level';

/* ═════════ Config ═════════ */

export const CONFIG = {
  world: {
    hexRadius: 12,
    wallHeight: 5,
    wallThickness: 0.32,
    floorThickness: 0.28,
    doorWidth: 1.8,
    doorHeight: 2.35,
    boardDistance: 0.82,
    boardHeightOffset: 0.18,
    showCeiling: true,
    showLabels: true,
    ambientIntensity: 0.7,
    hemiIntensity: 0.75,
    sunIntensity: 1.1,
    sunColor: '#ffe6c2',
    ambientColor: '#c9d6ff',
    hemiSky: '#9fd7ff',
    hemiGround: '#3a2f28',
    fogDensity: 0.0095,
    background: '#111821',
    floorColor: '#313844',
    wallColor: '#7a8596',
    wallTopColor: '#9aa6b8',
    doorFrameColor: '#c7d3e2',
    activeRoomColor: '#4fa3ff',
  },
  render: {
    exposure: 1.05,
    pixelRatioCap: 2,
    shadows: true,
  },
  ui: {
    showHelp: true,
    /** Karakterin başındaki isim etiketi */
    showPlayerName: true,
    showCrosshair: true,
    /** Nişanın ekrandaki yeri (%), 50-50 orta */
    crosshairX: 50,
    crosshairY: 50,
    crosshairSize: 10,
    crosshairColor: '#ffffff',
    crosshairStyle: 'halka',
    /** Eşyayı E ile alma mesafesi; uyarı yazısı da bu mesafede görünür (m) */
    pickupReach: 1.8,
  },
  player: {
    radius: 0.34,
    height: 1.84,
    speed: 4.4,
    sprintMultiplier: 1.75,
    crouchMultiplier: 0.5,
    jumpSpeed: 6.4,
    gravity: 18,
    fov: 68,
    cameraHeight: 1.58,
    cameraDistance: 3.4,
    /** Fare tekeriyle yaklaşma / uzaklaşma sınırları */
    cameraMinDistance: 2,
    cameraMaxDistance: 9,
    cameraZoomStep: 0.6,
    /** Kameranın sağa kayması (omuz üstü) */
    shoulderOffset: 0.65,
    /** Kameranın bakış noktasından yüksekliği */
    cameraLift: 0.25,
    /** 3. şahıs yukarı / aşağı bakış sınırı (radyan) */
    pitchUp: 1.25,
    pitchDown: 1.2,
    /** Kafa bu açıya (radyan) kadar döner, sonra gövde gelir */
    headTurnLimit: 1.0,
    headPitchLimit: 0.6,
    cameraSmoothing: 0.16,
    /** 3. şahıs: karakter küçük bir alanda kamerayı oynatmadan gezinir */
    freeRoam: true,
    /** Kameranın kıpırdamadığı alanın yarıçapı */
    followDeadZone: 0.5,
    /** Alanın dışında kameranın yetişme hızı */
    followSpeed: 6,
    /** 3. şahıs fare yumuşatması (büyük = daha keskin, 0 = kapalı) */
    lookSmoothing: 30,
    /** Karakterin yürüdüğü yöne dönme hızı */
    turnSpeed: 12,
    lookSensitivity: 0.0022,
    /** Fareyi dikey ters çevirir */
    invertY: false,
    glowIntensity: 1.4,
    uvColor: '#8f4dff',
    uvRange: 3,
    uvAngle: 0.58,
    uvBrightness: 1.6,
    bodyColor: '#f0d7b2',
    accentColor: '#4fc3ff',
    visorColor: '#7dffea',
    spawnRoom: 0,
    name: 'NOVA',
  },
  audio: {
    enabled: true,
    masterVolume: 0.8,
    sfxVolume: 1,
    ambienceVolume: 0.3,
    uiVolume: 0.5,
    variation: 0.05,
    stereoWidth: 0.12,
    roomAcoustics: true,
    reverbAmount: 0.6,
    reverbLength: 1.1,
    roomShiftVolume: 0.3,
    stepVolume: 0.5,
    stepWeight: 1,
    stepTexture: 0.5,
    walkLevel: 0.65,
    runLevel: 1,
    crouchLevel: 0.3,
    stepOffset: 0,
    jumpVolume: 0.5,
    landVolume: 0.8,
    landMinSpeed: 2,
    collapseVolume: 0.7,
    windVolume: 0.5,
    fallWindStart: 5,
    fallWindFull: 14,
    runWindVolume: 0.3,
    clothVolume: 0.4,
    bumpVolume: 0.6,
    bumpMinSpeed: 2.4,
    skidVolume: 0.4,
    uvClickVolume: 0.7,
    uvHumVolume: 0.35,
    takeVolume: 0.8,
    standVolume: 0.8,
  },
  debug: {
    showGridHelper: false,
    showAxes: false,
    showFps: true,
    /** Sağ altta oda numarası, adı ve kapı sayısı (oyuncu görmez) */
    showRoomInfo: true,
    /** Kodda okunmaz; ileride serbest kamera için ayrıldı */
    freeCam: false,
    /** Merkezdeki panodan ışınlanma (yalnızca test için) */
    teleport: true,
    /** Geliştirici paneli (lil-gui). Yayında false yapılır; ESC menüsü etkilenmez */
    devPanel: true,
  },
};

export type AppConfig = typeof CONFIG;

/** Değişince dünyanın yeniden kurulması gereken `CONFIG.world` anahtarları (geometri, renk, pano yeri) */
export const WORLD_BUILD_KEYS = [
  'hexRadius',
  'wallHeight',
  'wallThickness',
  'floorThickness',
  'doorWidth',
  'doorHeight',
  'boardDistance',
  'boardHeightOffset',
  'showCeiling',
  'showLabels',
  'floorColor',
  'wallColor',
  'wallTopColor',
  'doorFrameColor',
  'activeRoomColor',
] as const satisfies ReadonlyArray<keyof AppConfig['world']>;

/** Kod tabanındaki varsayılanlar. Kayıtlı ayarlar CONFIG'i ezmeden ÖNCE alınır; sıfırlama buna döner. */
export const DEFAULT_CONFIG: AppConfig = structuredClone(CONFIG);

/** CONFIG'in tüm değerlerini kod tabanındaki varsayılanlara döndürür (nesne kimlikleri korunur) */
export function restoreDefaultConfig(): void {
  for (const section of Object.keys(DEFAULT_CONFIG) as Array<keyof AppConfig>) {
    Object.assign(CONFIG[section], DEFAULT_CONFIG[section]);
  }
}

/* ═════════ rooms ═════════ */

/** closed: duvar · two-way/one-way/drift: açık geçit · panel: E ile kayan kapı · laser: zamanlı lazer geçidi · locked: kilit */
export type EdgeMode = 'closed' | 'two-way' | 'one-way' | 'locked' | 'drift' | 'panel' | 'laser';

export type RoomDef = {
  id: number;
  label: string;
  role: 'hub' | 'chest' | 'danger' | 'sanctuary' | 'drift' | 'mechanic' | 'empty';
  note: string;
};

export const ROOM_DEFS: RoomDef[] = [
  { id: 0, label: 'Merkez', role: 'hub', note: '6 kapılı nötr çıkış' },
  { id: 1, label: 'Görünmeyen Kayıt', role: 'mechanic', note: 'UV fener ile yazı' },
  { id: 2, label: 'Dinleyen Duvar', role: 'mechanic', note: 'Sese duyarlı tetik' },
  { id: 3, label: 'Toz Arşivi', role: 'empty', note: 'Toz fırtınası, sessizlikte iz' },
  { id: 4, label: 'Atölye', role: 'mechanic', note: 'Odun, çivi / sal' },
  { id: 5, label: 'Kör Frekans', role: 'mechanic', note: 'Kulaklık zorunlu' },
  { id: 6, label: 'Sapma Halkası', role: 'drift', note: 'İlk numara kayması' },
  { id: 7, label: 'Tırmalama Boşluğu', role: 'empty', note: 'Sahte şüphe' },
  { id: 8, label: 'Sandık A', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 9, label: 'Karantina', role: 'mechanic', note: '30 sn imha riski' },
  { id: 10, label: 'Basınç Panosu', role: 'danger', note: 'Durulamayan oda' },
  { id: 11, label: 'Mühür Kapısı', role: 'mechanic', note: 'Koşulla açılır' },
  { id: 12, label: 'Sandık B', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 13, label: 'Balıklı Havuz', role: 'mechanic', note: 'Sal ile geçiş' },
  { id: 14, label: 'Sandık C', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 15, label: 'Sera', role: 'sanctuary', note: 'Sığınak adayı' },
  { id: 16, label: 'Yankı Odası', role: 'empty', note: 'Yankı odası' },
  { id: 17, label: 'Ekip Dolabı', role: 'mechanic', note: '+2 slot çanta' },
  { id: 18, label: 'Sandık D', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 19, label: 'Açık Tavan', role: 'sanctuary', note: 'Dış hava/ışık' },
  { id: 20, label: 'Kör Bekçi', role: 'danger', note: 'Tek kapılı kapan' },
  { id: 21, label: 'Sessiz Çeper', role: 'empty', note: 'Sessiz çeper' },
  { id: 22, label: 'Mühür Arşivi', role: 'mechanic', note: 'Kilitli kayıt' },
  { id: 23, label: 'Vana Köprüsü', role: 'danger', note: 'Yüksek risk' },
  { id: 24, label: 'Gürültü Odası', role: 'danger', note: 'Gürültü cezası' },
  { id: 25, label: 'Pres Hattı', role: 'danger', note: 'Hızlı çıkış' },
  { id: 26, label: 'Gölge Odası', role: 'danger', note: 'Tek kapılı kapan' },
  { id: 27, label: 'Ters Yüz Boşluk', role: 'empty', note: 'Psikolojik boşluk' },
  { id: 28, label: 'Eşik Kolu', role: 'mechanic', note: 'Görev kilitli' },
  { id: 29, label: 'Ana Mekanizma', role: 'mechanic', note: 'Çoklu sinerji' },
  { id: 30, label: 'Gizli Katman', role: 'drift', note: 'Gizli katman' },
  { id: 31, label: 'Solmuş Sera', role: 'sanctuary', note: 'Bozulmuş sığınak' },
  { id: 32, label: 'Seyir Cebi', role: 'sanctuary', note: 'Çıkmak istememe' },
  { id: 33, label: 'Dış Hücre', role: 'empty', note: 'Dış hücre' },
  { id: 34, label: 'Yedek Terminal', role: 'mechanic', note: 'Kısmi harita' },
  { id: 35, label: 'Geri Çağırma Halkası', role: 'drift', note: 'Sıçrama eşiği' },
  { id: 36, label: 'Son Boşluk', role: 'empty', note: 'Son boşluk' },
];

/* ═════════ hexGrid ═════════ */

export type Axial = { q: number; r: number };

export const DIRS: Axial[] = [
  { q: 1, r: -1 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
];

export function dirAngle(dir: Axial, radius: number): number {
  const p = axialToWorld(dir.q, dir.r, radius);
  return Math.atan2(p.z, p.x);
}

export function buildClockwiseHexCoords(): Axial[] {
  const result: Axial[] = [{ q: 0, r: 0 }];
  for (let ring = 1; ring <= 3; ring++) {
    let cq = ring;
    let cr = -ring;
    const startDir = 2;
    const ringCells: Axial[] = [];
    for (let side = 0; side < 6; side++) {
      const dir = DIRS[(startDir + side) % 6];
      for (let step = 0; step < ring; step++) {
        ringCells.push({ q: cq, r: cr });
        cq += dir.q;
        cr += dir.r;
      }
    }
    const shift = ring;
    const rotated = ringCells.slice(shift).concat(ringCells.slice(0, shift));
    result.push(...rotated);
  }
  return result;
}

export function axialToWorld(q: number, r: number, radius: number): { x: number; z: number } {
  const x = radius * Math.sqrt(3) * (q + r / 2);
  const z = radius * 1.5 * r;
  return { x, z };
}

export function buildCoordIndex(coords: Axial[]): Map<string, number> {
  return new Map(coords.map((c, i) => [`${c.q},${c.r}`, i]));
}

export function getNeighbors(id: number, coords: Axial[], index: Map<string, number>): Array<number | null> {
  const { q, r } = coords[id];
  return DIRS.map((d) => {
    const target = index.get(`${q + d.q},${r + d.r}`);
    return target === undefined ? null : target;
  });
}

export function edgeAllowsPass(mode: EdgeMode): boolean {
  return mode === 'two-way' || mode === 'one-way' || mode === 'drift' || mode === 'panel' || mode === 'laser';
}

const EDGE_KEY = (a: number, b: number): string => (a < b ? `${a}-${b}` : `${b}-${a}`);

const EDGE_MODES: Record<DoorType, EdgeMode> = {
  A: 'two-way', P: 'panel', L: 'laser', S: 'drift', T: 'one-way',
  K: 'two-way', // kilit engelini LockSystem koyar
};

const EDGE_TABLE: Record<string, EdgeMode> = Object.fromEntries(
  DOORS.map((d) => [EDGE_KEY(d.a, d.b), EDGE_MODES[d.type]]),
);

export function createAllEdges(neighbors: Array<Array<number | null>>): EdgeMode[][] {
  const edges: EdgeMode[][] = neighbors.map((n) => n.map((): EdgeMode => 'closed'));

  neighbors.forEach((list, id) => {
    list.forEach((other, i) => {
      if (other === null || other < id) return;
      const back = (i + 3) % 6;
      const key = EDGE_KEY(id, other);
      const mode = EDGE_TABLE[key] ?? 'closed';
      edges[id][i] = mode;
      edges[other][back] = mode;
    });
  });

  return edges;
}

/* ═════════ WorldState ═════════ */

export type RoomState = RoomDef & {
  axial: Axial;
  center: { x: number; z: number };
  neighbors: Array<number | null>;
  edges: EdgeMode[];
  edgeAngles: number[];
};

export type WorldState = {
  rooms: RoomState[];
  coordIndex: Map<string, number>;
  radius: number;
};

export function buildWorldState(): WorldState {
  const coords = buildClockwiseHexCoords();
  const coordIndex = buildCoordIndex(coords);
  const radius = CONFIG.world.hexRadius;

  const neighborMap = ROOM_DEFS.map((_, id) => getNeighbors(id, coords, coordIndex));
  const allEdges = createAllEdges(neighborMap);

  const rooms: RoomState[] = ROOM_DEFS.map((def, id) => {
    const axial = coords[id];
    const center = axialToWorld(axial.q, axial.r, radius);
    const neighbors = neighborMap[id];
    const edges = allEdges[id];
    const edgeAngles = DIRS.map((d) => dirAngle(d, radius));
    return { ...def, axial, center, neighbors, edges, edgeAngles };
  });

  return { rooms, coordIndex, radius };
}

/* ═════════ RoomFocus ═════════ */

export type RoomDecisionKey =
  | 'spawn_route'
  | 'uv_decode'
  | 'noise_control'
  | 'quiet_pass'
  | 'raft_craft'
  | 'headset_check'
  | 'drift_verify'
  | 'shared_chest'
  | 'security_purge'
  | 'pressure_escape'
  | 'mission_lock'
  | 'piranha_crossing'
  | 'sanctuary_stay'
  | 'bag_expand'
  | 'skylight_vent'
  | 'trap_escape'
  | 'archive_read'
  | 'mechanism_sync'
  | 'terminal_scan'
  | 'portal_jump'
  | 'none';

export type RoomFocusSpec = {
  roomId: number;
  focalLabel: string;
  focalOffset: [number, number, number];
  focalYaw: number;
  interactRadius: number;
  decisionKey: RoomDecisionKey;
};

export const ROOM_FOCUS: Record<number, RoomFocusSpec> = {
  0: { roomId: 0, focalLabel: '6-Yön Çıkışı', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'spawn_route' },
  1: { roomId: 1, focalLabel: 'UV Panel', focalOffset: [0, 1.5, -4.8], focalYaw: 0, interactRadius: 2.8, decisionKey: 'uv_decode' },
  2: { roomId: 2, focalLabel: 'Akustik Dizi', focalOffset: [0, 1.4, -4.6], focalYaw: 0, interactRadius: 3.0, decisionKey: 'noise_control' },
  3: { roomId: 3, focalLabel: 'Toz Odası', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  4: { roomId: 4, focalLabel: 'Tezgâh', focalOffset: [-2.4, 0.6, -1.6], focalYaw: 0.4, interactRadius: 2.4, decisionKey: 'raft_craft' },
  5: { roomId: 5, focalLabel: 'Kulaklık Eşikleri', focalOffset: [0, 1.4, -4.6], focalYaw: 0, interactRadius: 3.0, decisionKey: 'headset_check' },
  6: { roomId: 6, focalLabel: 'Sapma Halkası', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 2.6, decisionKey: 'drift_verify' },
  7: { roomId: 7, focalLabel: 'Sahte İz', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  8: { roomId: 8, focalLabel: 'Sandık A', focalOffset: [0, 0.6, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'shared_chest' },
  9: { roomId: 9, focalLabel: 'İmha Kulesi', focalOffset: [0, 1.1, -3.6], focalYaw: 0, interactRadius: 2.8, decisionKey: 'security_purge' },
  10: { roomId: 10, focalLabel: 'Basınç Plakası', focalOffset: [0, 0.1, 0], focalYaw: 0, interactRadius: 3.4, decisionKey: 'pressure_escape' },
  11: { roomId: 11, focalLabel: 'Görev Kapısı', focalOffset: [4.2, 1.5, 0], focalYaw: -Math.PI / 2, interactRadius: 2.5, decisionKey: 'mission_lock' },
  12: { roomId: 12, focalLabel: 'Sandık B', focalOffset: [0, 0.6, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'shared_chest' },
  13: { roomId: 13, focalLabel: 'İskele Hattı', focalOffset: [0, 0.35, 0], focalYaw: 0, interactRadius: 3.6, decisionKey: 'piranha_crossing' },
  14: { roomId: 14, focalLabel: 'Sandık C', focalOffset: [0, 0.6, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'shared_chest' },
  15: { roomId: 15, focalLabel: 'Sera Yatağı', focalOffset: [2.8, 0.4, -1.8], focalYaw: 0.3, interactRadius: 2.8, decisionKey: 'sanctuary_stay' },
  16: { roomId: 16, focalLabel: 'Yankı Noktası', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  17: { roomId: 17, focalLabel: 'Ekipman Rafı', focalOffset: [0, 0.6, -0.3], focalYaw: 0, interactRadius: 2.6, decisionKey: 'bag_expand' },
  18: { roomId: 18, focalLabel: 'Sandık D', focalOffset: [0, 0.6, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'shared_chest' },
  19: { roomId: 19, focalLabel: 'Işık Kuyusu', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 3.2, decisionKey: 'skylight_vent' },
  20: { roomId: 20, focalLabel: 'Kapan Çekirdeği', focalOffset: [0, 1.0, 0], focalYaw: 0, interactRadius: 3.2, decisionKey: 'trap_escape' },
  21: { roomId: 21, focalLabel: 'Boş Çeper', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  22: { roomId: 22, focalLabel: 'Arşiv Koridoru', focalOffset: [0, 1.2, -2.8], focalYaw: 0, interactRadius: 3.0, decisionKey: 'archive_read' },
  23: { roomId: 23, focalLabel: 'Havuz Çekirdeği', focalOffset: [0, 1.0, 0], focalYaw: 0, interactRadius: 3.2, decisionKey: 'piranha_crossing' },
  24: { roomId: 24, focalLabel: 'Yüksek Akustik', focalOffset: [0, 1.4, -4.6], focalYaw: 0, interactRadius: 3.2, decisionKey: 'noise_control' },
  25: { roomId: 25, focalLabel: 'Hızlı Çıkış', focalOffset: [0, 0.1, 0], focalYaw: 0, interactRadius: 3.4, decisionKey: 'pressure_escape' },
  26: { roomId: 26, focalLabel: 'Kapan Çekirdeği', focalOffset: [0, 1.0, 0], focalYaw: 0, interactRadius: 3.2, decisionKey: 'trap_escape' },
  27: { roomId: 27, focalLabel: 'Boşluk', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  28: { roomId: 28, focalLabel: 'Eşik Kilidi', focalOffset: [4.2, 1.5, 0], focalYaw: -Math.PI / 2, interactRadius: 2.5, decisionKey: 'mission_lock' },
  29: { roomId: 29, focalLabel: 'Mekanizma', focalOffset: [0, 1.0, 0], focalYaw: 0, interactRadius: 2.8, decisionKey: 'mechanism_sync' },
  30: { roomId: 30, focalLabel: 'Gizli Sapma', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 2.6, decisionKey: 'drift_verify' },
  31: { roomId: 31, focalLabel: 'Bozuk Sera', focalOffset: [2.8, 0.4, -1.8], focalYaw: 0.3, interactRadius: 2.8, decisionKey: 'sanctuary_stay' },
  32: { roomId: 32, focalLabel: 'Seyir Sekisi', focalOffset: [0, 0.5, -3.6], focalYaw: 0, interactRadius: 2.8, decisionKey: 'sanctuary_stay' },
  33: { roomId: 33, focalLabel: 'Dış Hücre', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
  34: { roomId: 34, focalLabel: 'Yedek Terminal', focalOffset: [0, 0.9, -3.6], focalYaw: 0, interactRadius: 2.5, decisionKey: 'terminal_scan' },
  35: { roomId: 35, focalLabel: 'Portal Halkası', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 2.8, decisionKey: 'portal_jump' },
  36: { roomId: 36, focalLabel: 'Son Boşluk', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
};

/* ═════════ pool ═════════ */

/* Pirana havuzlarının ortak ölçüleri (zemin, oyuncu fiziği ve oda dekoru kullanır) */

export const POOL_ROOMS = [13];
export const POOL_DEPTH = 2.2;
export const poolRadius = (hexRadius: number): number => hexRadius * 0.6;

/** (x, z) bir havuzun üstündeyse merkezini ve yarıçapını döndürür */
export function poolAt(x: number, z: number, world: WorldState): { x: number; z: number; r: number } | null {
  const r = poolRadius(world.radius);
  for (const id of POOL_ROOMS) {
    const c = world.rooms[id].center;
    if (Math.hypot(x - c.x, z - c.z) < r) return { x: c.x, z: c.z, r };
  }
  return null;
}