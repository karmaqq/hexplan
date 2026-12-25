import type { Ladder } from '../player/ladder';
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

export type RoomPlayerState = {
  roomId: number;
  noise: NoiseLevel;
  impact: boolean;
  position: THREE.Vector3;
  /** Bakış yönü (radyan): ileri = (sin yaw, cos yaw), sağ = (-cos yaw, sin yaw) */
  yaw: number;
  die: () => void;
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  /** Konumlu ses (oda 5): gain 0..1, pan -1 (sol) .. 1 (sağ), rate perde çarpanı */
  locate: (name: 'pulse' | 'flee', gain: number, pan: number, rate?: number) => void;
  act: (name: Gesture) => void;
  face?: (x: number, z: number) => void;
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
};