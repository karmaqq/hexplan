import * as THREE from 'three';
import { createItemModel } from '../Player/Inventory';
import { game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import type { RoomPlayerState } from './RoomKit';
import { CORES, has, make, set, type Parts } from './RoomShell';

const SPREAD = 2.2;
const REACH = 2.4;
const AIM_WIDTH = 0.7;
const SIGHT = 11;

function mechanism(p: Parts): void {
  const stands = CORES.map((core, i) => {
    const x = (i - 1) * SPREAD;
    const orb = createItemModel(core.item);
    orb.scale.setScalar(2.5);
    orb.position.set(x, 1.48, 0);
    p.kit.group.add(orb);
    p.theme.hex(0.64, 0.56, p.theme.steel, x, 0.28, 0);
    p.theme.ring(0.57, p.theme.flat(core.color, 1), x, 0.59, 0);
    p.kit.solid(x, 0, 1.15, 1.15, 0.59);
    p.tick((dt) => {
      orb.rotation.y += dt;
      orb.visible = has(core.flag);
    });
    const low = new THREE.Vector3(p.room.center.x + x, 0.2, p.room.center.z);
    return { core, x, orb, low, high: low.clone().setY(1.8) };
  });

  let viewer: RoomPlayerState | null = null;
  p.tick((_dt, player) => (viewer = player));
  const aimed = () => {
    if (!viewer || viewer.roomId !== p.room.id) return null;
    const ray = viewer.aim();
    const along = new THREE.Vector3();
    let best: (typeof stands)[number] | null = null;
    let nearest = SIGHT;
    for (const stand of stands) {
      if (ray.distanceSqToSegment(stand.low, stand.high, along) > AIM_WIDTH * AIM_WIDTH) continue;
      const gap = ray.origin.distanceTo(along);
      if (gap >= nearest) continue;
      nearest = gap;
      best = stand;
    }
    return best;
  };
  const close = (x: number) => !!viewer && Math.hypot(viewer.position.x - p.room.center.x - x, viewer.position.z - p.room.center.z) < REACH;

  p.prompt(() => {
    const stand = aimed();
    if (!stand) return null;
    const full = has(stand.core.flag);
    return {
      title: `${stand.core.name} Çekirdeği · ${full ? 'Takılı' : 'Boş'}`,
      at: stand.high.clone().setY(2.1),
      ready: !full && close(stand.x) && game.slots[game.selected] === stand.core.item,
    };
  });
  p.press(() => {
    const stand = aimed();
    if (!viewer || !stand || !close(stand.x) || has(stand.core.flag)) return;
    const held = game.slots[game.selected];
    if (!held) return;
    viewer.face?.(p.room.center.x + stand.x, p.room.center.z);
    if (held !== stand.core.item) {
      viewer.act('deny');
      return;
    }
    game.slots[game.selected] = null;
    set(stand.core.flag);
    viewer.act('give');
    viewer.device('itemPut', 1);
    showNotice(CORES.every((c) => has(c.flag)) ? 'Mekanizma uyandı. Merkeze dön.' : `${stand.core.name} Çekirdeği yerine oturdu.`);
  });
}

export const room29 = make(29, '#8a7440', mechanism);
