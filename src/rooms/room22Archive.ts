import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildArchiveRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  for (const offset of [-1.4, 1.4]) {
    addBox(ctx, { color: '#3b4252', metalness: 0.3, roughness: 0.7 }, [0.9, 2.2, 2.2], [offset, 1.1, -radius * 0.25], {
      solid: true,
    });
  }
  return finalizeTheme(ctx, 'metal');
}
