import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildOverlookRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(ctx, { color: '#52606d', roughness: 0.75 }, [2.6, 0.6, 1.1], [0, 0.3, -radius * 0.35], { solid: true });
  return finalizeTheme(ctx, 'floor');
}
