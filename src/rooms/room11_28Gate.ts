import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildGateRoom(room: RoomState, radius: number, wallHeight: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(
    ctx,
    { color: '#4b5563', metalness: 0.6, roughness: 0.35 },
    [0.5, wallHeight * 0.7, 1.4],
    [radius * 0.42, wallHeight * 0.35, 0],
    { solid: true }
  );
  return finalizeTheme(ctx, 'metal');
}
