/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA KAYDI                                        */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Yeni oda: rooms/ altında dosya aç, RoomModule export et, buraya ekle.       */
/*  Silinecek oda: sadece bu listeden çıkar; başka sisteme dokunma.            */

import type { RoomModule } from './types';
import { room00 } from './room00Hub';
import { room01 } from './room01UvCode';
import { room02 } from './room02Sound';
import { room03 } from './room03Dust';
import { room04 } from './room04Workshop';
import { room05 } from './room05Frequency';
import { room06 } from './room06Drift';
import { room13 } from './room13_23Piranha';

const MODULES: RoomModule[] = [room00, room01, room02, room03, room04, room05, room06, room13];

export const ROOMS: Record<number, RoomModule> = Object.fromEntries(
  MODULES.map((m) => [m.id, m]),
);

export function getRoomModule(id: number): RoomModule | undefined {
  return ROOMS[id];
}