import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addRing, finalizeTheme } from './shared';

export function buildOpenRoofRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.48, radius * 0.58, 0.03, {
    color: '#ffe8a3',
    emissive: new THREE.Color('#ffd43b'),
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  return finalizeTheme(ctx, 'floor');
}
