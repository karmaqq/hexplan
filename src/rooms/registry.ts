import * as THREE from 'three';
import type { Gesture } from '../player/character';
import { type RoomState, type RoomFocusSpec } from '../core/world';
import { buildRoom01Uv } from './room01UvCode';
import { buildRoom02Sound } from './room02Sound';
import { buildRoom03Dust } from './room03Dust';
import { buildRoom04Workshop } from './room04Workshop';
import { buildChestRoom } from './chestRooms';
import { buildPiranhaPool } from './room13_23Piranha';
import { buildMapTerminal } from './room34Terminal';
import { buildHubRoom } from './room00Hub';
import { buildAcousticRoom } from './room05_24Acoustic';
import { buildDriftRoom } from './room06_30Drift';
import { buildSecurityRoom } from './room09Security';
import { buildPressureRoom } from './room10_25Pressure';
import { buildGateRoom } from './room11_28Gate';
import { buildSanctuaryRoom } from './room15_31Sanctuary';
import { buildGearRoom } from './room17Gear';
import { buildOpenRoofRoom } from './room19OpenRoof';
import { buildArchiveRoom } from './room22Archive';
import { buildMechanismRoom } from './room29Mechanism';
import { buildOverlookRoom } from './room32Overlook';
import { buildPortalRoom } from './room35Portal';
import { buildEmptyRoom } from './emptyRooms';

export type RoomSurface = 'floor' | 'water' | 'wood' | 'metal';

export type RoomUvState = {
  active: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
};

/** 0 sessiz, 1 eğilerek, 2 yürüme, 3 koşu, 4 darbe */
export type NoiseLevel = 0 | 1 | 2 | 3 | 4;

export type RoomPlayerState = {
  roomId: number;
  noise: NoiseLevel;
  /** Yalnızca darbenin olduğu karede true */
  impact: boolean;
  /** Oyuncunun dünya konumu */
  position: THREE.Vector3;
  /** Oyuncuyu öldürür (merkeze döner, eşyalar taşınır) */
  die?: () => void;
  /** Bulmaca geri bildirim sesi */
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  /** Karaktere jest yaptırır (ör. kapıyı iterken 'push') */
  act: (name: Gesture) => void;
  /** Karakteri etkileşime girdiği noktaya döndürür */
  face?: (x: number, z: number) => void;
  /** Kapı kayması gibi mekanik sesler */
  mechanical: (name: 'doorOpen' | 'doorClose') => void;
};

export type Box = {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  /** Tırmanılamaz ve tutunulamaz (kapı paneli gibi) */
  noClimb?: boolean;
  /** Y ekseni etrafında dönüş (kenar hizalı kapı ve lento için) */
  rot?: number;
};

export type RoomThemeResult = {
  group: THREE.Group;
  obstacles: Box[];
  surface?: RoomSurface;
  focus: RoomFocusSpec;
  update?: (dt: number, uv: RoomUvState, player: RoomPlayerState) => void;
  dispose: () => void;
};

export type RoomThemeFactory = (
  room: RoomState,
  radius: number,
  wallHeight: number
) => RoomThemeResult;

export const ROOM_OVERRIDES: Record<number, RoomThemeFactory> = {
  0: buildHubRoom,
  1: buildRoom01Uv,
  2: buildRoom02Sound,
  3: buildRoom03Dust,
  4: buildRoom04Workshop,
  5: (r, rad) => buildAcousticRoom(r, rad, 0.9),
  6: buildDriftRoom,
  7: (r, rad) => buildEmptyRoom(r, rad, true),
  8: buildChestRoom,
  9: buildSecurityRoom,
  10: buildPressureRoom,
  11: buildGateRoom,
  12: buildChestRoom,
  13: buildPiranhaPool,
  14: buildChestRoom,
  15: (r, rad) => buildSanctuaryRoom(r, rad, false),
  16: (r, rad) => buildEmptyRoom(r, rad, true),
  17: buildGearRoom,
  18: buildChestRoom,
  19: buildOpenRoofRoom,
  20: (r, rad) => buildEmptyRoom(r, rad, true), // yaratık HazardSystem'de
  21: (r, rad) => buildEmptyRoom(r, rad, false),
  22: buildArchiveRoom,
  23: buildPiranhaPool,
  24: (r, rad) => buildAcousticRoom(r, rad, 1.35),
  25: buildPressureRoom,
  26: (r, rad) => buildEmptyRoom(r, rad, true), // yaratık HazardSystem'de
  27: (r, rad) => buildEmptyRoom(r, rad, true),
  28: buildGateRoom,
  29: buildMechanismRoom,
  30: buildDriftRoom,
  31: (r, rad) => buildSanctuaryRoom(r, rad, true),
  32: buildOverlookRoom,
  33: (r, rad) => buildEmptyRoom(r, rad, false),
  34: buildMapTerminal,
  35: buildPortalRoom,
  36: (r, rad) => buildEmptyRoom(r, rad, false),
};