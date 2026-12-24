import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildGearRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(ctx, { color: '#4f6d7a', roughness: 0.7 }, [1.1, 1.0, 0.8], [-1.5, 0.5, 0], { solid: true });
  addBox(ctx, { color: '#7ea16b', roughness: 0.8 }, [1.0, 0.7, 0.7], [1.4, 0.35, -0.6], { solid: true });
  return finalizeTheme(ctx, 'floor');
}
