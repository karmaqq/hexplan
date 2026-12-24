import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addRing, finalizeTheme } from './shared';

export function buildEmptyRoom(room: RoomState, radius: number, subtle: boolean): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.78, radius * 0.81, 0.015, {
    color: subtle ? '#495057' : '#343a40',
    roughness: 0.9,
  });
  return finalizeTheme(ctx, 'floor');
}
