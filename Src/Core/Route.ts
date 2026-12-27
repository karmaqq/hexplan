import * as THREE from 'three';
import { routeHeight } from '../Rooms/Room13_23';
import { DOORS, CHEST_ROOMS, game, quarantine, type ItemId, type RoomState } from './World';

export type Goal = { room: number; color: string };

const C = { learn: '#8fe6ff', raft: '#d99a55', power: '#ffd23f', seal: '#ff7a70', sound: '#c07bff', water: '#37c8ff', light: '#fff0a8', home: '#ffffff' };

const has = (flag: string) => game.openLocks.includes(flag);
const held = (item: ItemId) => game.slots.includes(item);
const stored = (item: ItemId) => game.chest.includes(item);

function need(item: ItemId, at: number, color: string, from: number): Goal {
  if (stored(item)) return { room: CHEST_ROOMS.includes(from) ? from : CHEST_ROOMS[0], color };
  return { room: at, color };
}

export function goal(from: number): Goal | null {
  const to = (room: number, color: string): Goal => ({ room, color });
  if (has('final')) return null;
  if (!game.hasUv) return to(0, C.learn);
  if (!game.headsetTaken) return to(2, C.learn);
  if (!has('sal')) {
    if (game.crafted) return held('raft') ? to(29, C.raft) : need('raft', 4, C.raft, from);
    const parts = [['wood', 16], ['nails', 10], ['rope', 19]] as const;
    if (parts.some(([item]) => held(item))) return to(4, C.raft);
    const missing = parts.find(([item]) => !game.counts[item]);
    return missing ? need(missing[0], missing[1], C.raft, from) : to(4, C.raft);
  }
  if (!has('guc')) return game.fuseIn || held('fuse') ? to(10, C.power) : need('fuse', 5, C.power, from);
  if (!has('muhur')) {
    if (held('seal')) return to(11, C.seal);
    if (!has('kasa') && quarantine.left <= 0) return to(9, C.seal);
    if (!has('kasa') && !quarantine.armed) return to(23, C.seal);
    return need('seal', 22, C.seal, from);
  }
  if (held('coreSound') && !has('disli') && !held('gear') && !stored('gear') && game.slots.includes(null)) return to(25, C.sound);
  const cores = [['coreWater', 'core0'], ['coreSound', 'core1'], ['coreLight', 'core2']] as const;
  if (cores.some(([item, flag]) => held(item) && !has(flag))) return to(29, C.home);
  if (!has('core1')) return has('golge') ? need('coreSound', 26, C.sound, from) : to(26, C.sound);
  if (!has('disli')) {
    if (held('gear')) return to(29, C.sound);
    return need('gear', 25, C.sound, from);
  }
  if (!has('core0')) {
    if (has('drain')) return need('coreWater', 13, C.water, from);
    return held('valve') || has('vana') ? to(23, C.water) : need('valve', 27, C.water, from);
  }
  if (!has('core2')) {
    if (!game.hasBoots) return to(17, C.light);
    if (!has('ray1')) return to(has('ray30') ? 31 : 30, C.light);
    if (!has('ray2')) return to(33, C.light);
    return has('isik') ? need('coreLight', 32, C.light, from) : to(32, C.light);
  }
  return to(0, C.home);
}

function passable(flag: string | undefined, at: number): boolean {
  if (!flag || has(flag)) return true;
  if (flag === 'sal') return at === 13 && held('raft');
  if (flag === 'muhur') return held('seal');
  if (flag === 'disli') return at === 29 && held('gear');
  if (flag === 'kasa') return quarantine.armed;
  return ({ kol21: 21, kol11: 11, teras19: 19, kol28: 28 } as Record<string, number>)[flag] === at;
}

export function nextRoom(from: number, target: number): number | null {
  if (from === target) return null;
  const first = new Map<number, number>([[from, from]]);
  for (const [id] of first) {
    for (const d of DOORS) {
      const other = d.a === id ? d.b : d.b === id && d.type !== 'T' ? d.a : null;
      if (other === null || first.has(other) || !passable(d.flag, id)) continue;
      if (other === 20 || (other === 31 && !game.hasBoots)) continue;
      const step = id === from ? other : first.get(id)!;
      if (other === target) return step;
      first.set(other, step);
    }
  }
  return null;
}

export function createGuide(scene: THREE.Scene, rooms: readonly RoomState[]) {
  const geo = new THREE.CircleGeometry(0.14, 6).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false });
  const dots = Array.from({ length: 9 }, () => {
    const dot = new THREE.Mesh(geo, material.clone());
    scene.add(dot);
    return dot;
  });
  let time = 0;
  return {
    update(dt: number, id: number): void {
      time += dt;
      const aim = goal(id);
      const next = aim ? nextRoom(id, aim.room) : null;
      const room = rooms[id];
      const side = next === null ? -1 : room.neighbors.indexOf(next);
      dots.forEach((dot, i) => {
        dot.visible = side >= 0;
        if (!dot.visible) return;
        const angle = room.edgeAngles[side];
        const r = id === 13 ? 1.6 + i * (next === 29 ? 0.72 : 0.95) : 2.4 + i * 0.55;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        dot.position.set(room.center.x + x, routeHeight(room, x, z), room.center.z + z);
        dot.material.color.set(aim!.color);
        dot.material.opacity = 0.2 + 0.65 * Math.max(0, Math.sin(time * 3 - i * 0.7));
      });
    },
  };
}
