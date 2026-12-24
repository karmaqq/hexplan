import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildPressureRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(
    ctx,
    { color: '#4d2626', emissive: new THREE.Color('#d9480f'), emissiveIntensity: 0.45, roughness: 0.6 },
    [radius * 0.65, 0.08, radius * 0.65],
    [0, 0.04, 0],
    { castShadow: false }
  );
  return finalizeTheme(ctx, 'metal');
}
