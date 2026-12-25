import * as THREE from 'three';
import type { Gesture } from '../player/character';
import { type RoomState, type RoomFocusSpec } from '../core/world';
import { buildRoom01Uv } from './room01UvCode';
import { buildRoom02Sound } from './room02Sound';
import { buildRoom03Dust } from './room03Dust';
import { buildRoom04Workshop } from './room04Workshop';
import { buildPiranhaPool } from './room13_23Piranha';
import { buildHubRoom } from './room00Hub';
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
  mechanical: (name: 'doorOpen' | 'doorClose' | 'standDown') => void;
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

/* Yapımı biten odalar. Listede olmayan her oda temiz boş odadır;
   eski oda dosyaları silinmedi, gerektiğinde buraya eklenir. */
const BUILT: Record<number, RoomThemeFactory> = {
  0: buildHubRoom,
  1: buildRoom01Uv,
  2: buildRoom02Sound,
  3: buildRoom03Dust,
  4: buildRoom04Workshop,
  13: buildPiranhaPool,
};

export const ROOM_OVERRIDES: Record<number, RoomThemeFactory> = Object.fromEntries(
  Array.from({ length: 37 }, (_, id) => [id, BUILT[id] ?? ((r, rad) => buildEmptyRoom(r, rad, false))] as [number, RoomThemeFactory]),
);