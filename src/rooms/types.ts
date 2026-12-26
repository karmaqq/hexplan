import type { Ladder } from '../world/ladders';
import type { Prompt } from '../ui/prompt';

import type * as THREE from 'three';
import type { Gesture } from '../player/character';
import type { RoomFocusSpec, RoomState } from '../core/world';

export type RoomSurface = 'floor' | 'water' | 'wood' | 'metal';

export type RoomUvState = {
  active: boolean;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
};

export type NoiseLevel = 0 | 1 | 2 | 3 | 4;

export type DeviceSound = 'lever' | 'panel' | 'hatch' | 'spark' | 'valve' | 'key' | 'correct' | 'wrong' | 'reveal'
  | 'scratch' | 'growl' | 'breath' | 'sniff' | 'chain' | 'stone' | 'crunch' | 'slam' | 'shutter' | 'cricket' | 'windChime' | 'chestOpen' | 'chestClose' | 'itemPut' | 'itemTake';

export type RestSpot = { sit?: boolean; x: number; y: number; z: number; yaw: number; exitX: number; exitZ: number };

export type Maul = {
  cx: number;
  cz: number;
  apothem: number;
  yaw: number;
  pose: (t: number, dt: number) => void;
  mouth: () => THREE.Vector3;
  end: () => void;
};

export type RoomPlayerState = {
  roomId: number;
  noise: NoiseLevel;
  impact: boolean;
  position: THREE.Vector3;
  yaw: number;
  die: () => void;
  maul: (attack: Maul) => void;
  levitate: (height: number) => void;
  push: (x: number, z: number) => void;
  electrocute: (time: number) => void;
  fire: (level: number) => void;
  cue: (name: 'step' | 'fail' | 'solve', rate?: number) => void;
  locate: (name: 'pulse' | 'flee', gain: number, pan: number, rate?: number) => void;
  act: (name: Gesture) => void;
  device: (name: DeviceSound, gain: number, pan?: number) => void;
  station: (x: number, z: number, faceX: number, faceZ: number, time: number) => void;
  aim: () => THREE.Ray;
  rest: (spot: RestSpot | null) => void;
  resting: () => boolean;
  hold: (prop: THREE.Object3D | null) => void;
  breeze: (level: number) => void;
  face?: (x: number, z: number) => void;
  teleport: (roomId: number) => void;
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
  floor?: { color: string; hole: { x: number; z: number; w: number; d: number } };
  openSky?: boolean;
  unlitCeiling?: boolean;
};
