import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addBox, finalizeTheme } from './shared';

export function buildSanctuaryRoom(room: RoomState, radius: number, decayed = false): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addBox(
    ctx,
    { color: decayed ? '#4a5d4e' : '#2f6b4f', roughness: 0.9 },
    [2.2, 0.35, 1.2],
    [radius * 0.28, 0.175, -radius * 0.18],
    { solid: true }
  );
  addBox(
    ctx,
    { color: decayed ? '#6b5e46' : '#3d8b63', roughness: 0.85 },
    [0.9, 1.4, 0.9],
    [-radius * 0.32, 0.7, radius * 0.22],
    { solid: true }
  );
  return finalizeTheme(ctx, 'floor');
}
