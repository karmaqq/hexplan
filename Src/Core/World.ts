export const BOOTS_SPEED = 1.5;
export const POISON_ROOM = 31;

export const CHEST_ROOMS: readonly number[] = [8, 12, 14, 18];
export const BAG_SIZE = 2;
export const CHEST_SIZE = 4;

export type DoorType = 'A' | 'P' | 'L' | 'S' | 'T' | 'K';

const TABLE = `
0-1A 0-2A 0-3A 0-4A 0-5A 0-6S
1-2A 1-6A 1-7A 1-8P 1-18A 2-3A 2-8P 2-10L
3-4A 3-10A 3-11K:muhur3 3-12A 4-5A 4-13A 4-14A
5-6A 5-14P 5-15A 5-16A 6-16A 6-17K:ekip 6-18A
7-18L 19-7K:teras19 7-20T 8-21K:kol21
9-10K:guc 9-22K:kasa 9-23A 10-11K:muhur10 11-12K:kol11 11-26A 12-27P
13-14A 13-29K:bridge 15-16A 17-18K:ekip 17-35K:ekip 18-35A 18-36P 20-19T:kacis20 19-36A
21-22A 22-23K:kasa 24-25K:pres 25-26K:golge 27-28K:kol28 28-29A 29-30K:disli
30-31A 31-32K:suited 32-33A 33-34L 34-35K:kol34 35-36A`;

export type Door = { a: number; b: number; type: DoorType; flag?: string };

export const DOORS: Door[] = TABLE.trim().split(/\s+/).map((s) => {
  const m = /^(\d+)-(\d+)([APLSTK])(?::(\w+))?$/.exec(s)!;
  return { a: Number(m[1]), b: Number(m[2]), type: m[3] as DoorType, flag: m[4] };
});

export function driftPlate(tick: number, offset: number): number {
  const id = (tick * 17 + offset) % (ROOM_DEFS.length - 1);
  return id < 34 ? id : id + 1;
}

export function driftNumber(id: number): number {
  for (const [first, last] of [[1, 6], [7, 18], [19, 36]]) {
    if (id >= first && id <= last) return id === last ? first : id + 1;
  }
  return id;
}

export function reachable(from: number, flags: readonly string[]): Set<number> {
  const seen = new Set([from]);
  for (const id of seen) {
    for (const d of DOORS) {
      if (d.flag && !flags.includes(d.flag === 'ekip' ? 'exposed' : d.flag)) continue;
      if (d.a === id) seen.add(d.b);
      else if (d.b === id && d.type !== 'T') seen.add(d.a);
    }
  }
  return seen;
}

export const LAMP_STAND = {
  ring: 0.19 * Math.cos(Math.PI / 6),
  angle: Math.PI / 6,
  height: 0.9,
  turn: Math.PI / 3,
};

export function lampStandOffset(radius: number): { x: number; z: number } {
  const d = radius * LAMP_STAND.ring;
  return { x: Math.cos(LAMP_STAND.angle) * d, z: Math.sin(LAMP_STAND.angle) * d };
}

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
    showPlayerName: true,
    showCrosshair: true,
    crosshairX: 50,
    crosshairY: 50,
    crosshairSize: 10,
    crosshairColor: '#ffffff',
    crosshairStyle: 'halka',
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
    cameraMinDistance: 2,
    cameraMaxDistance: 9,
    cameraZoomStep: 0.6,
    shoulderOffset: 0.65,
    cameraLift: 0.25,
    pitchUp: 1.25,
    pitchDown: 1.2,
    headTurnLimit: 1.0,
    headPitchLimit: 0.6,
    cameraSmoothing: 0.16,
    freeRoam: true,
    followDeadZone: 0.5,
    followSpeed: 6,
    lookSmoothing: 30,
    turnSpeed: 12,
    lookSensitivity: 0.0022,
    invertY: false,
    glowIntensity: 1.4,
    uvColor: '#8f4dff',
    uvRange: 4.5,
    uvAngle: 0.75,
    uvBrightness: 4,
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
    god: false,
    showGridHelper: false,
    showAxes: false,
    showFps: true,
    showRoomInfo: true,
    teleport: true,
    devPanel: true,
  },
};

export type AppConfig = typeof CONFIG;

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

export const DEFAULT_CONFIG: AppConfig = structuredClone(CONFIG);

export function restoreDefaultConfig(): void {
  for (const section of Object.keys(DEFAULT_CONFIG) as Array<keyof AppConfig>) {
    Object.assign(CONFIG[section], DEFAULT_CONFIG[section]);
  }
}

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
  { id: 4, label: 'Atölye', role: 'mechanic', note: '4 odun, 2 halat, 1 çivi / köprü' },
  { id: 5, label: 'Kör Frekans', role: 'mechanic', note: 'Kulaklık zorunlu' },
  { id: 6, label: 'Sapma Halkası', role: 'drift', note: 'İlk numara kayması' },
  { id: 7, label: 'Tırmalama Boşluğu', role: 'empty', note: 'Sahte şüphe' },
  { id: 8, label: 'Sandık A', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 9, label: 'Karantina', role: 'mechanic', note: '12 saniyelik gaz sayacı ve tahliye şalteri' },
  { id: 10, label: 'Basınç Panosu', role: 'danger', note: 'Durulamayan oda' },
  { id: 11, label: 'Mühür Kapısı', role: 'mechanic', note: 'Koşulla açılır' },
  { id: 12, label: 'Sandık B', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 13, label: 'Balıklı Havuz', role: 'mechanic', note: 'Köprü ile geçiş' },
  { id: 14, label: 'Sandık C', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 15, label: 'Sera', role: 'sanctuary', note: 'Botanik dinlenme alanı' },
  { id: 16, label: 'Yankı Odası', role: 'empty', note: 'Yankı odası' },
  { id: 17, label: 'Ekip Dolabı', role: 'mechanic', note: 'Zehirli sera için koruyucu botlar' },
  { id: 18, label: 'Sandık D', role: 'chest', note: 'Paylaşımlı sandık ağı' },
  { id: 19, label: 'Açık Tavan', role: 'sanctuary', note: 'Dış hava/ışık' },
  { id: 20, label: 'Kör Bekçi', role: 'danger', note: 'Gecikmeli gölge parkuru' },
  { id: 21, label: 'Terkedilmiş Hücre', role: 'empty', note: 'Zindan geçidi' },
  { id: 22, label: 'Mühür Arşivi', role: 'mechanic', note: 'Kilitli kayıt' },
  { id: 23, label: 'Vana Köprüsü', role: 'danger', note: 'Yüksek risk' },
  { id: 24, label: 'Gürültü Odası', role: 'danger', note: 'Sessizce Ses Çekirdeğini al' },
  { id: 25, label: 'Pres Hattı', role: 'danger', note: 'Hızlı çıkış' },
  { id: 26, label: 'Gölge Odası', role: 'danger', note: 'Tek kapılı kapan' },
  { id: 27, label: 'Ters Yüz Boşluk', role: 'empty', note: 'Psikolojik boşluk' },
  { id: 28, label: 'Eşik Kolu', role: 'mechanic', note: 'Görev kilitli' },
  { id: 29, label: 'Ana Mekanizma', role: 'mechanic', note: 'Çoklu sinerji' },
  { id: 30, label: 'Gizli Katman', role: 'drift', note: 'Gizli katman' },
  { id: 31, label: 'Solmuş Sera', role: 'sanctuary', note: 'Zehir altında ayna yönlendirme' },
  { id: 32, label: 'Seyir Cebi', role: 'sanctuary', note: 'Çıkmak istememe' },
  { id: 33, label: 'Dış Hücre', role: 'empty', note: 'Dış hücre' },
  { id: 34, label: 'Yedek Terminal', role: 'mechanic', note: 'Kapsül çağrısı' },
  { id: 35, label: 'Geri Çağırma Halkası', role: 'drift', note: 'Sıçrama eşiği' },
  { id: 36, label: 'Son Boşluk', role: 'empty', note: 'Son boşluk' },
];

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
  K: 'two-way',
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

export type RoomDecisionKey =
  | 'spawn_route'
  | 'uv_decode'
  | 'noise_control'
  | 'quiet_pass'
  | 'bridge_craft'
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
  4: { roomId: 4, focalLabel: 'Tezgâh', focalOffset: [-2.4, 0.6, -1.6], focalYaw: 0.4, interactRadius: 2.4, decisionKey: 'bridge_craft' },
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
  20: { roomId: 20, focalLabel: 'Gölge Parkuru', focalOffset: [0, 1.0, 0], focalYaw: 0, interactRadius: 3.2, decisionKey: 'trap_escape' },
  21: { roomId: 21, focalLabel: 'Terkedilmiş Hücre', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' },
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

export const POOL_ROOMS = [13, 23];
export const QUARANTINE_TIME = 12;
export const echoLesson = { step: -1 };
export const bagFull = { at: Number.NEGATIVE_INFINITY };
export const carrier = { y: 0.7 };
export const BENCH = { room: 4, x: -2.4, z: -1.6 };
export const quarantine = { left: 0, armed: false, catching: false, impact: -1, result: 0, hold: 0 };
export const SEAL_SITE = { x: 0, z: 1 };
export const BRIDGE_BAY={landing:1.92,length:2.6};
export const POOL_DEPTH = 2.2;
export const poolRadius = (hexRadius: number): number => hexRadius * 0.6;

export function basinExtent(x: number, z: number): number {
  return Math.max(Math.abs(x), (Math.abs(x) + Math.sqrt(3) * Math.abs(z)) / 2);
}

export function poolAt(x: number, z: number, world: WorldState): { x: number; z: number; r: number } | null {
  const r = poolRadius(world.radius);
  for (const id of POOL_ROOMS) {
    const c = world.rooms[id].center;
    if (id === 13) {
      const face = world.radius * Math.sqrt(3) / 2;
      if (basinExtent(x - c.x, z - c.z) < face) return { x: c.x, z: c.z, r: face };
    } else if (Math.hypot(x - c.x, z - c.z) < r) return { x: c.x, z: c.z, r };
  }
  return null;
}

export type ItemId = 'uvLamp' | 'headset' | 'wood' | 'nails' | 'rope' | 'bridge' | 'fuse' | 'seal' | 'gear' | 'bag' | 'stone' | 'boots' | 'valve' | 'coreWater' | 'coreSound' | 'coreLight';

export type Spawn = { item: ItemId; room: number; x: number; z: number; y?: number; needs?: ItemId };

export const SPAWNS: readonly Spawn[] = [
  { item: 'uvLamp', room: 0, x: 0, z: 0 },
  { item: 'wood', room: 16, x: 0, z: 0 },
  { item: 'wood', room: 15, x: 2, z: -2 },
  { item: 'wood', room: 3, x: -2, z: 2 },
  { item: 'wood', room: 14, x: 3, z: 1 },
  { item: 'rope', room: 18, x: -3, z: 1 },
  { item: 'nails', room: 10, x: 2.5, z: 2 },
  { item: 'rope', room: 19, x: 0, z: 0 },
  { item: 'fuse', room: 5, x: 0, z: -3, needs: 'headset' },
  { item: 'gear', room: 25, x: 4.2, z: 2.4 },
  { item: 'boots', room: 17, x: 0, z: 0.75 },
  { item: 'valve', room: 27, x: 0, z: -1.5 },
  { item: 'coreWater', room: 13, x: 0, z: 0, y: 1 },
  { item: 'coreSound', room: 24, x: 0, z: 0 },
  { item: 'coreLight', room: 32, x: 0, z: 0, y: 1.26 },
];

const SAVE_KEY = 'hexplan-save';
const VERSION = 5;
export const BRIDGE_COST = { wood: 4, nails: 1, rope: 2 } as const;

const fresh = () => ({
  version: VERSION,
  room: 0,
  visited: [0] as number[],
  slots: [null, null] as Array<ItemId | null>,
  selected: 0,
  pickups: SPAWNS.filter((s) => s.item !== 'nails').map((s): Spawn => ({ ...s })),
  chest: ['nails', null, null, null] as Array<ItemId | null>,
  counts: { wood: 0, nails: 0, rope: 0 },
  crafted: false,
  headsetTaken: false,
  headsetOn: false,
  hasBoots: false,
  hasUv: false,
  lampOut: false,
  soundSolved: false,
  listenSolved: false,
  driftSolved: false,
  driftNodes: [false, false, false],
  listenStep: 0,
  listenDone: [false, false, false],
  hatchOpen: false,
  digits: [0, 0, 0, 0],
  codeSolved: false,
  openLocks: [] as string[],
  journalRead: false,
  fuseIn: false,
  lessons: [] as string[],
  introDone: false,
  benchSeen: false,
});

export type GameState = ReturnType<typeof fresh>;

function fitStorage(state: GameState): void {
  const extra = state.slots.splice(BAG_SIZE).filter((id): id is ItemId => !!id && id !== 'stone');
  if (state.chest.length !== CHEST_SIZE) {
    const old = state.chest.filter((id): id is ItemId => !!id);
    extra.push(...old.splice(CHEST_SIZE));
    state.chest = Array.from({ length: CHEST_SIZE }, (_, i) => old[i] ?? null);
  }
  extra.forEach((item, n) => {
    const free = state.chest.indexOf(null);
    if (free >= 0) state.chest[free] = item;
    else state.pickups.push({ item, room: 8, x: -1.6 + n * 0.8, z: 2.6 });
  });
  while (state.slots.length < BAG_SIZE) state.slots.push(null);
  if (state.selected >= BAG_SIZE) state.selected = 0;
}

function restoreLost(state: GameState): void {
  const open = (flag: string) => state.openLocks.includes(flag);
  const lost = (item: ItemId) => !state.slots.includes(item) && !state.chest.includes(item) && !state.pickups.some((p) => p.item === item);
  const respawn = (item: ItemId) => state.pickups.push(...SPAWNS.filter((s) => s.item === item).map((s): Spawn => ({ ...s })));
  if (!state.hasUv && lost('uvLamp')) respawn('uvLamp');
  if (!state.fuseIn && !open('guc') && lost('fuse')) respawn('fuse');
  if (open('muhur')) {
    for (const key of ['muhur3', 'muhur10']) if (!open(key)) state.openLocks.push(key);
  }
  if (open('kasa') && !open('muhur') && lost('seal')) {
    const free = state.slots.indexOf(null);
    if (free >= 0) state.slots[free] = 'seal';
    else state.pickups.push({ item: 'seal', room: 22, ...SEAL_SITE });
  }
  (['coreWater', 'coreSound', 'coreLight'] as const).forEach((item, i) => {
    if (!open(`core${i}`) && lost(item)) respawn(item);
  });
  if (!open('disli') && lost('gear')) respawn('gear');
  if (!state.crafted) {
    for (const item of ['wood', 'rope'] as const) {
      const held = [...state.slots, ...state.chest].filter(id => id === item).length;
      const floor = state.pickups.filter(p => p.item === item);
      let missing = BRIDGE_COST[item] - state.counts[item] - held - floor.length;
      const sites = SPAWNS.filter(p => p.item === item);
      sites.sort((a,b) => Number(floor.some(p => p.room === a.room)) - Number(floor.some(p => p.room === b.room)));
      for (const site of sites) if (missing-- > 0) state.pickups.push({ ...site });
    }
    if (!state.counts.nails && lost('nails')) {
      const free = state.chest.indexOf(null);
      if (free >= 0) state.chest[free] = 'nails';
      else respawn('nails');
    }
  } else if (!open('bridge') && lost('bridge')) {
    state.pickups.push({ item: 'bridge', room: 4, x: -2.4, z: -1.6, y: 1.2 });
  }
}

function load(): GameState {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Partial<GameState> | null;
    if (saved && (saved.version === VERSION || saved.version === 4 || saved.version === 3)) {
      const state = { ...fresh(), ...saved, version: VERSION };
      if ('hasSeal' in state) {
        if (state.hasSeal && !state.openLocks.includes('kasa')) state.openLocks.push('kasa');
        delete state.hasSeal;
      }
      if (saved.version === 3) {
        const migrate = (id: ItemId | null) => String(id) === 'raft' ? 'bridge' as const : id;
        state.slots = state.slots.map(migrate);
        state.chest = state.chest.map(migrate);
        for (const p of state.pickups) p.item = migrate(p.item)!;
        state.openLocks = state.openLocks.map(f => f === 'sal' ? 'bridge' : f)
          .filter(f => f !== 'kol34' || [0,1,2].every(i => state.openLocks.includes('core'+i)));
      }
      if (state.openLocks.includes('ray30') && !state.openLocks.includes('exposed')) state.openLocks.push('exposed');
      if (state.hasBoots && !state.openLocks.includes('suited')) state.openLocks.push('suited');
      if (!saved.listenDone) state.listenDone = state.listenDone.map((_, i) => state.listenSolved || i < state.listenStep);
      if (saved.introDone === undefined) state.introDone = state.hasUv || state.lessons.includes('look');
      if (!state.hasBoots && !state.pickups.some((p) => p.item === 'boots')) {
        state.pickups.push({ item: 'boots', room: 17, x: 0, z: 0.75 });
      }
      if (saved.version !== VERSION) {
        if (state.room === 24 && !state.openLocks.includes('pres')) state.openLocks.push('pres');
        if ((state.room === 24 || state.room === 25) && !state.openLocks.includes('golge')) state.openLocks.push('golge');
        for (const p of state.pickups) {
          if (p.item === 'coreSound' && p.room === 26 && !p.x && !p.z) p.room = 24;
        }
      }
      fitStorage(state);
      for (const p of state.pickups) if (p.item === 'gear' && p.room === 25 && p.x === 0 && p.z === 0) Object.assign(p, { x: 4.2, z: 2.4 });
      for (const p of state.pickups) if (p.item === 'boots' && p.room === 17 && p.x === 0 && p.z === 0) p.z = 0.75;
      for (const p of state.pickups) if (p.item === 'coreLight' && p.room === 32 && p.x === 0 && p.z === 0) p.y = 1.26;
      restoreLost(state);
      return state;
    }
  } catch (error) {
    console.warn('Kayıt okunamadı', error);
  }
  return fresh();
}

export const game: GameState = load();

export function visit(room: number): void {
  if (!game.visited.includes(room)) game.visited.push(room);
}

let lastSaved = '';
let wiped = false;

export function saveGame(): void {
  if (wiped) return;
  const data = JSON.stringify(game);
  if (data === lastSaved) return;
  try {
    localStorage.setItem(SAVE_KEY, data);
    lastSaved = data;
  } catch (error) {
    console.warn('Oyun kaydedilemedi', error);
  }
}

export function resetRun(): void {
  const initial = fresh();
  const { slots, chest, counts } = game;
  slots.splice(0, slots.length, ...initial.slots);
  chest.splice(0, chest.length, ...initial.chest);
  Object.assign(counts, initial.counts);
  Object.assign(game, initial, { slots, chest, counts, introDone: true });
  quarantine.left = 0;
  quarantine.armed = false;
  quarantine.catching = false;
  quarantine.impact = -1;
  quarantine.result = quarantine.hold = 0;
  echoLesson.step = -1;
  bagFull.at = Number.NEGATIVE_INFINITY;
  carrier.y = 0.7;
  saveGame();
}

export function resetGame(): void {
  wiped = true;
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('Kayıt silinemedi', error);
  }
  location.reload();
}
