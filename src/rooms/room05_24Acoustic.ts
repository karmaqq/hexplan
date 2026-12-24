import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, addRing, finalizeTheme } from './shared';

export function buildAcousticRoom(room: RoomState, radius: number, intensity: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  for (let i = -2; i <= 2; i++) {
    addBox(
      ctx,
      {
        color: '#202b3c',
        emissive: new THREE.Color('#2d8cff'),
        emissiveIntensity: intensity,
        roughness: 0.6,
      },
      [0.45, 0.9, 0.2],
      [i * 1.1, 1.6, -radius * 0.52]
    );
  }
  addRing(ctx, radius * 0.25, radius * 0.3, 0.025, {
    color: '#3a7bd5',
    emissive: new THREE.Color('#2d8cff'),
    emissiveIntensity: intensity * 0.7,
    roughness: 0.4,
  });
  return finalizeTheme(ctx, 'floor');
}
