import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addRing, finalizeTheme } from './shared';

export function buildPortalRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.14, radius * 0.32, 0.04, {
    color: '#d0bfff',
    emissive: new THREE.Color('#9775fa'),
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });
  return finalizeTheme(ctx, 'floor');
}
