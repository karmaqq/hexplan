import { CONFIG, type RoomState } from '../core/world';
import { POISON_REACH, POISON_ROOM } from '../core/level';
import { ZONE, setZone } from '../world/zones';
import { createRoomKit } from './shared';
import type { RoomModule, RoomRuntime } from './types';

function buildRoom31(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-31-poison');
  setZone(ZONE.poison, room.center.x, room.center.z, kit.apothem, 0.8, '#3f6b1e', 0.06);

  const veil = document.createElement('div');
  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 220px 90px #5c9e1f';
  document.getElementById('app')?.append(veil);

  const shortest = kit.apothem * Math.sqrt(3);
  let dose = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Zehirli Sera',
      focalOffset: [0, 0.05, 0],
      focalYaw: 0,
      interactRadius: 0,
      decisionKey: 'quiet_pass',
    },
    update: (dt, _uv, player) => {
      const limit = (shortest / (CONFIG.player.speed * CONFIG.player.sprintMultiplier)) * POISON_REACH;
      dose = player.roomId === room.id ? dose + dt : Math.max(0, dose - dt * 2);
      if (dose >= limit) {
        dose = 0;
        player.die?.();
      }
      veil.style.opacity = String(Math.min(1, dose / limit));
    },
    dispose: () => {
      veil.remove();
      setZone(ZONE.poison, 0, 0, 0, 1, '#000000', 0);
      kit.dispose();
    },
  };
}

export const room31: RoomModule = { id: POISON_ROOM, build: buildRoom31 };
