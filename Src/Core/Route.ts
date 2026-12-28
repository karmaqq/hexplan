import { dust } from '../Rooms/Room03';
import * as THREE from 'three';
import { routeHeight } from '../Rooms/Room13_23';
import { BRIDGE_BAY, BRIDGE_COST, DOORS, CHEST_ROOMS, ROOM_DEFS, game, quarantine, type ItemId, type RoomState } from './World';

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

function need(item: ItemId, at: number, from: number): number {
  if (stored(item)) return chestNear(from);
  return game.pickups.find(p => p.item === item)?.room ?? at;
}

export function goal(from: number): number | null {
  const tour = (...rooms: number[]) => rooms.find(unseen) ?? null;
  if (has('final')) return null;
  if (quarantine.left > 0) return quarantine.armed ? 22 : 23;
  if (!game.hasBoots && has('exposed')) return has('gassed') ? 17 : 31;
  if (!game.hasUv) return 0;
  if (unseen(1)) return 1;
  if (!game.headsetTaken) return 2;
  if (from === 5 && !has('bridge') && !game.counts.wood && !held('wood') && unseen(15) && !unseen(6)) return 15;
  if (!has('bridge')) {
    if (game.crafted) return held('bridge') ? 29 : need('bridge', 4, from);
    const parts = ['wood', 'nails', 'rope'] as const;
    if (parts.some(item => held(item) && game.counts[item] < BRIDGE_COST[item])) return 4;
    if (game.counts.wood < BRIDGE_COST.wood) {
      if (!stored('wood') && unseen(16)) {
        const lesson = tour(3, 6, 15);
        if (lesson !== null) return lesson;
      }
      return need('wood', 16, from);
    }
    if (!game.counts.nails) return stored('nails') ? chestNear(from) : need('nails',10, from);
    if (game.counts.rope < BRIDGE_COST.rope) {
      const rope = need('rope', 19, from);
      if (stored('rope') || rope !== 19 || from === 19) return rope;
      if (from === 36) return 19;
      if (from === 18) return 36;
      return from === 1 ? 18 : 1;
    }
    return 4;
  }
  if (!has('guc')) {
    if (game.fuseIn || held('fuse')) return 10;
    if (unseen(29)) return 29;
    return need('fuse', 5, from);
  }
  if (!has('muhur')) {
    if (game.hasSeal) {
      if (has('muhur3') || has('muhur10')) {
        const remaining = has('muhur3') ? 10 : 3;
        return from === remaining ? 11 : remaining;
      }
      if (!has('kol21')) return 21;
      return tour(8) ?? 11;
    }
    if (!has('kasa') && quarantine.left <= 0) return 9;
    if (!has('kasa') && !quarantine.armed) return 23;
    return 22;
  }
  const cores = [['coreWater', 'core0'], ['coreSound', 'core1'], ['coreLight', 'core2']] as const;
  const carryingCore = cores.some(([item, flag]) => held(item) && !has(flag));
  if (cores.every(([, flag]) => has(flag))) {
    if (!has('kol34')) return 34;
    return from === 34 || from === 35 ? 35 : 0;
  }
  if (held('gear') && !has('disli')) {
    return from === 25 && !has('pres') ? 24 : 29;
  }
  if (carryingCore && (from === 29 || has('disli') || !game.slots.includes(null) || !held('coreSound'))) {
    return 29;
  }
  if (!has('core0')) {
    if (has('drain') || stored('coreWater')) return need('coreWater', 13, from);
    if (held('valve') || has('vana')) return 23;
    if (has('bolme') || stored('valve')) return need('valve', 27, from);
  }
  if (!has('core1') && !held('coreSound') && !stored('coreSound')) {
    if (!has('kol11') && !has('golge')) return from === 11 ? 12 : 11;
    return need('coreSound', 26, from);
  }
  if (!has('disli')) return need('gear', 25, from);
  if (!has('core1')) return need('coreSound', 26, from);
  if (!has('core0')) {
    if (!has('kol28')) return 28;
    return need('valve', 27, from);
  }
  if (!has('ray1') || !game.hasBoots) return has('ray30') ? 31 : 30;
  if (!has('ray2')) return 33;
  return need('coreLight', 32, from);
}

function passable(flag: string | undefined, at: number): boolean {
  if (!flag || has(flag)) return true;
  if (flag === 'ekip') return has('exposed') && (game.driftSolved || at !== 6);
  if (flag === 'bridge') return at === 13 && held('bridge');
  if (flag === 'muhur3' || flag === 'muhur10') return game.hasSeal;
  if (flag === 'disli') return at === 29 && held('gear');
  if (flag === 'kasa') return quarantine.armed;
  const opener: Record<string, number> = { kol21: 21, kol11: 11, teras19: 19, kol28: 28, kacis20: 20, pres: 25, golge: 26 };
  return opener[flag] === at;
}

export function nextRoom(from: number, target: number): number | null {
  return from === target ? null : search(from, target);
}

export function createGuide(scene: THREE.Scene, rooms: readonly RoomState[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#080c14';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.moveTo(128, 10);
  ctx.lineTo(242, 58);
  ctx.lineTo(242, 119);
  ctx.lineTo(128, 71);
  ctx.lineTo(14, 119);
  ctx.lineTo(14, 58);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.stroke();
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, fog: false, toneMapped: false,
  });
  const length = 1.5;
  const arrows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, length / 3).rotateX(-Math.PI / 2), material, 3);
  const orange = new THREE.Color('#ff920d');
  const red = new THREE.Color('#ff2510');
  const tint = new THREE.Color();
  for (let i = 0; i < arrows.count; i++) {
    arrows.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 0, (1 - i) * length / 3));
    arrows.setColorAt(i, orange);
  }
  arrows.visible = false;
  arrows.raycast = () => {};
  scene.add(arrows);
  let time = 0;
  return {
    update(dt: number, id: number): void {
      time += dt;
      const aim = goal(id);
      const next = aim === null ? null : nextRoom(id, aim);
      const room = rooms[id];
      material.opacity = id === 3 ? 1 - dust.cover : 1;
      const side = next === null ? -1 : room.neighbors.indexOf(next);
      arrows.visible = false;
      if (next === null || side < 0 || material.opacity < 0.01) return;
      const angle = room.edgeAngles[side];
      const neighbor = rooms[next].center;
      const threshold = Math.hypot(neighbor.x - room.center.x, neighbor.z - room.center.z) / 2;
      const gap = id === 13 && next === 29 && !has('bridge')
        ? BRIDGE_BAY.landing + BRIDGE_BAY.length + 0.16
        : 0.38;
      const r = threshold - gap - length / 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      arrows.position.set(room.center.x + x, routeHeight(room, x, z), room.center.z + z);
      arrows.rotation.y = -angle - Math.PI / 2;
      for (let i = 0; i < arrows.count; i++) {
        const pulse = 0.5 + 0.5 * Math.cos((time / 1.2 - i / 3) * Math.PI * 2);
        arrows.setColorAt(i, tint.lerpColors(orange, red, pulse * pulse));
      }
      arrows.instanceColor!.needsUpdate = true;
      arrows.visible = true;
    },
  };
}
