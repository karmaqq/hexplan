import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildMechanismRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(ctx, { color: '#5c677d', metalness: 0.55, roughness: 0.35 }, [1.6, 1.2, 1.6], [0, 0.6, 0], { solid: true });
  addBox(
    ctx,
    { color: '#7ee7ff', emissive: new THREE.Color('#38bdf8'), emissiveIntensity: 0.6, roughness: 0.3 },
    [0.4, 1.8, 0.4],
    [0, 0.9, 0]
  );
  return finalizeTheme(ctx, 'metal');
}
