import type { Ladder } from '../world/ladders';
import type { Prompt } from '../ui/prompt';
/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA TİPLERİ                                      */
/* ═══════════════════════════════════════════════════════════════════════════ */

import type * as THREE from 'three';
import type { Gesture } from '../player/character';
import type { RoomFocusSpec, RoomState } from '../core/world';

export type RoomSurface = 'floor' | 'water' | 'wood' | 'metal';

export type RoomUvState = {
  active: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
};

/** 0 sessiz, 1 eğilerek, 2 yürüme, 3 koşu, 4 darbe */
export type NoiseLevel = 0 | 1 | 2 | 3 | 4;

export type DeviceSound = 'lever' | 'panel' | 'hatch' | 'spark' | 'valve' | 'key' | 'correct' | 'wrong' | 'reveal';

export type RoomPlayerState = {
  roomId: number;
  noise: NoiseLevel;
  impact: boolean;
  position: THREE.Vector3;
  /** Bakış yönü (radyan): ileri = (sin yaw, cos yaw), sağ = (-cos yaw, sin yaw) */
  yaw: number;
  die: () => void;
  /** Süzülme yüksekliği (m); her karede yeniden istenir, yalnız görseldir */
  levitate: (height: number) => void;
  /** Anlık yatay savurma (birim/sn) */
  push: (x: number, z: number) => void;
  /** Elektrik çarpması: süre (sn) boyunca kilitler, sonunda öldürür (mechanics/electricShock) */
  electrocute: (time: number) => void;
  /** Kazan ateşi çıtırtısı 0..1 */
  fire: (level: number) => void;
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  /** Konumlu ses (oda 5): gain 0..1, pan -1 (sol) .. 1 (sağ), rate perde çarpanı */
  locate: (name: 'pulse' | 'flee', gain: number, pan: number, rate?: number) => void;
  act: (name: Gesture) => void;
  /** Oda düzeneği sesleri; pan -1..1 */
  device: (name: DeviceSound, gain: number, pan?: number) => void;
  /** Karakteri düzeneğin başına yanaştırır */
  station: (x: number, z: number, faceX: number, faceZ: number, time: number) => void;
  /** Nişangâh ışını */
  aim: () => THREE.Ray;
  face?: (x: number, z: number) => void;
  /** Oda merkezine ışınlar (oda 6 portalları) */
  teleport: (roomId: number) => void;
  /** Sapma uğultusu: kademe 0..3, level 0..1 */
  anomaly: (stage: number, level: number) => void;
  mechanical: (name: 'doorOpen' | 'doorClose' | 'standDown') => void;
};

export type Box = {
  x: number;
  z: number;
  w: number;
  d: number;
  y0: number;
  y1: number;
  rot?: number;
  /** Sıfırdan büyükse bu dikdörtgen bir boşluktur; değer derinliği */
  pit?: number;
};

export type RoomRuntime = {
  group: THREE.Group;
  obstacles: Box[];
  ladders?: Ladder[];
  prompt?: () => Prompt | null;
  focus: RoomFocusSpec;
  surface?: RoomSurface;
  update?: (dt: number, uv: RoomUvState, player: RoomPlayerState) => void;
  dispose: () => void;
};

export type RoomFactory = (room: RoomState, radius: number, wallHeight: number) => RoomRuntime;

export type RoomModule = {
  id: number;
  build: RoomFactory;
  /** Zemine özel renk ve (oda merkezine göre) dikdörtgen boşluk */
  floor?: { color: string; hole: { x: number; z: number; w: number; d: number } };
};