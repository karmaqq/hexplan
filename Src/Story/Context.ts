import type * as THREE from 'three';
import type { Ladder } from '../Rooms/RoomKit';

export type StoryContext = {
  room: number;
  position: THREE.Vector3;
  local: { x: number; z: number };
  yaw: number;
  mode: string;
  boosting: boolean;
  ladders: readonly Ladder[];
};
