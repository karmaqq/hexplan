import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, addRing, finalizeTheme } from './shared';

export function buildSecurityRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(
    ctx,
    { color: '#3b1d24', emissive: new THREE.Color('#ff3b3b'), emissiveIntensity: 0.8, metalness: 0.5, roughness: 0.35 },
    [1.2, 1.6, 1.2],
    [0, 0.8, -radius * 0.35],
    { solid: true }
  );
  addRing(ctx, radius * 0.35, radius * 0.42, 0.03, {
    color: '#ff4d4d',
    emissive: new THREE.Color('#c92a2a'),
    emissiveIntensity: 0.9,
    roughness: 0.4,
  });
  return finalizeTheme(ctx, 'metal');
}
