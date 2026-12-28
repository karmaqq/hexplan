import { dust } from '../Rooms/Room03';
import * as THREE from 'three';
import { routeHeight } from '../Rooms/Room13_23';
import { DOORS, CHEST_ROOMS, ROOM_DEFS, game, quarantine, type ItemId, type RoomState } from './World';

export type Goal = { room: number; color: string };

const C = { learn: '#8fe6ff', raft: '#d99a55', power: '#ffd23f', seal: '#ff7a70', sound: '#c07bff', water: '#37c8ff', light: '#fff0a8', home: '#ffffff' };

const has = (flag: string) => game.openLocks.includes(flag);
const held = (item: ItemId) => game.slots.includes(item);
const stored = (item: ItemId) => game.chest.includes(item);

const unseen = (id: number) => !game.visited.includes(id);

const exits = ROOM_DEFS.map((_, id) => DOORS
  .filter(d => d.a === id || (d.b === id && d.type !== 'T'))
  .map(d => ({ room: d.a === id ? d.b : d.a, flag: d.flag, laser: d.type === 'L' }))
  .sort((a, b) => Number(a.laser) - Number(b.laser)));

function search(from: number, target?: number): number | null {
  const first = new Map<number, number>([[from, from]]);
  for (const [id, initial] of first) {
    for (const { room, flag } of exits[id]) {
      if (first.has(room) || !passable(flag, id)) continue;
      if (room !== target && (room === 20 || (room === 31 && !game.hasBoots))) continue;
      const step = id === from ? room : initial;
      if (target === undefined && CHEST_ROOMS.includes(room)) return room;
      if (room === target) return step;
      first.set(room, step);
    }
  }
  return null;
}

function chestNear(from: number): number {
  if (CHEST_ROOMS.includes(from)) return from;
  return search(from) ?? from;
}

function need(item: ItemId, at: number, color: string, from: number): Goal {
  return { room: stored(item) ? chestNear(from) : game.pickups.find(p=>p.item===item)?.room ?? at, color };
}

export function goal(from: number): Goal | null {
  const to = (room: number, color: string): Goal => ({ room, color });
  const tour = (color: string, ...rooms: number[]) => {
    const room = rooms.find(unseen);
    return room === undefined ? null : to(room, color);
  };
  if (has('final')) return null;
  if (!game.hasUv) return to(0, C.learn);
  if (unseen(1)) return to(1, C.learn);
  if (!game.headsetTaken) return to(2, C.learn);
  if (!has('sal')) {
    if (game.crafted) return held('raft') ? to(29, C.raft) : need('raft', 4, C.raft, from);
    const parts = ['wood', 'nails', 'rope'] as const;
    if (parts.some(item => held(item) && !game.counts[item])) return to(4, C.raft);
    if (!game.counts.wood) {
      if (!stored('wood') && unseen(16)) {
        const lesson = tour(C.raft, 3, 6, 15);
        if (lesson) return lesson;
      }
      return need('wood', 16, C.raft, from);
    }
    if (!game.counts.nails) return stored('nails') ? to(14,C.raft) : need('nails',10,C.raft,from);
    if (!game.counts.rope) {
      if (stored('rope') || !unseen(19)) return need('rope', 19, C.raft, from);
      if (unseen(18)) return to(18, C.raft);
      if (!game.journalRead) return to(7, C.raft);
      return tour(C.raft, 20) ?? need('rope', 19, C.raft, from);
    }
    return to(4, C.raft);
  }
  if (!has('guc')) {
    if (game.fuseIn || held('fuse')) return to(10, C.power);
    if (unseen(29)) return to(29, C.raft);
    if (game.hatchOpen || stored('fuse')) return need('fuse', 5, C.power, from);
    return tour(C.power, 36) ?? need('fuse', 5, C.power, from);
  }
  if (!has('muhur')) {
    if (held('seal')) {
      if (!has('kol21')) return to(21, C.seal);
      return tour(C.seal, 8) ?? to(11, C.seal);
    }
    if (stored('seal')) return need('seal', 22, C.seal, from);
    if (!has('kasa') && quarantine.left <= 0) return to(9, C.seal);
    if (!has('kasa') && !quarantine.armed) return to(23, C.seal);
    return need('seal', 22, C.seal, from);
  }
  const cores = [['coreWater', 'core0'], ['coreSound', 'core1'], ['coreLight', 'core2']] as const;
  const carryingCore = cores.some(([item, flag]) => held(item) && !has(flag));
  if (cores.every(([, flag]) => has(flag))) {
    if (!has('kol34')) return to(has('kod33') ? 34 : 33, C.home);
    return to(from === 34 || from === 35 ? 35 : 0, C.home);
  }
  if (held('gear') && !has('disli')) {
    return to(from === 25 && !has('pres') ? 24 : 29, C.sound);
  }
  if (carryingCore && (from === 29 || has('disli') || !game.slots.includes(null) || !held('coreSound'))) {
    return to(29, C.home);
  }
  if (!has('core0')) {
    if (has('drain') || stored('coreWater')) return need('coreWater', 13, C.water, from);
    if (held('valve') || has('vana')) return to(23, C.water);
    if (has('bolme') || stored('valve')) return need('valve', 27, C.water, from);
  }
  if (!has('core1') && !held('coreSound') && !stored('coreSound')) {
    return (has('golge') ? null : tour(C.sound, 12)) ?? need('coreSound', 26, C.sound, from);
  }
  if (!has('disli')) return need('gear', 25, C.sound, from);
  if (!has('core1')) return need('coreSound', 26, C.sound, from);
  if (!game.hasBoots && !has('core2')) {
    if (from === 31) return to(30, C.light);
    if (!unseen(31)) return to(17, C.light);
    return to(has('ray30') || has('ray1') ? 31 : 30, C.light);
  }
  if (!has('core0')) {
    if (!has('kol28')) return to(28, C.water);
    return need('valve', 27, C.water, from);
  }
  if (!has('ray1')) return to(has('ray30') ? 31 : 30, C.light);
  if (!has('ray2')) return to(33, C.light);
  if ((from === 33 || from === 34) && !has('kol34')) {
    return to(has('kod33') ? 34 : 33, C.home);
  }
  return need('coreLight', 32, C.light, from);
}

function passable(flag: string | undefined, at: number): boolean {
  if (!flag || has(flag)) return true;
  if (flag === 'sal') return at === 13 && held('raft');
  if (flag === 'muhur') return held('seal');
  if (flag === 'disli') return at === 29 && held('gear');
  if (flag === 'kasa') return quarantine.armed;
  const opener: Record<string, number> = { kol21: 21, kol11: 11, teras19: 19, kol28: 28, kacis20: 20, pres: 25, ses_cek: 26, kol34: 34 };
  return opener[flag] === at;
}

export function nextRoom(from: number, target: number): number | null {
  return from === target ? null : search(from, target);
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
      const side = next === null || (id === 3 && dust.thick) ? -1 : room.neighbors.indexOf(next);
      dots.forEach((dot, i) => {
        dot.visible = side >= 0;
        if (!dot.visible) return;
        const angle = room.edgeAngles[side];
        const r = id === 13 ? 1.6 + i * (next === 29 && !has('sal') ? 0.48 : 0.95) : 2.4 + i * 0.55;
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        dot.position.set(room.center.x + x, routeHeight(room, x, z), room.center.z + z);
        dot.material.color.set(aim!.color);
        dot.material.opacity = 0.2 + 0.65 * Math.max(0, Math.sin(time * 3 - i * 0.7));
      });
    },
  };
}
