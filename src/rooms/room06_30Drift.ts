import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addRing, finalizeTheme } from './shared';

export function buildDriftRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.2, radius * 0.45, 0.03, {
    color: '#9b6bff',
    emissive: new THREE.Color('#7a3eff'),
    emissiveIntensity: 1.0,
    roughness: 0.3,
  });
  return finalizeTheme(ctx, 'floor');
}
