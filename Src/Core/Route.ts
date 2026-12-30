import { driftGateReady, SEAL_KEYS } from './World';
import { coreCall, hasCore } from './CoreBridge';
import { dust } from '../Rooms/Room03';
import * as THREE from 'three';
import { routeHeight } from '../Rooms/Room13_23';
import { BRIDGE_BAY, BRIDGE_COST, DOORS, CHEST_ROOMS, ROOM_DEFS, bagFull, game, quarantine, type GameState, type ItemId, type RoomState, type Spawn } from './World';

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
  if (from === 29 && held('gear') && !has('disli')) return 30;
  if (quarantine.left > 0) return quarantine.armed ? 22 : 23;
  if (!game.hasBoots && has('exposed')) return has('gassed') ? 17 : 31;
  if (!game.hasUv) return 0;
  if (unseen(1)) return 1;
  if (!game.headsetTaken) return 2;
  const full = !game.slots.includes(null);
  const canStash = game.chest.includes(null);
  if (full && canStash && Number.isFinite(bagFull.at)) return chestNear(from);
  if (!has('bridge')) {
    if (game.crafted) return held('bridge') ? 29 : need('bridge', 4, from);
    const parts = ['wood', 'nails', 'rope'] as const;
    const missing = (item: typeof parts[number]) => BRIDGE_COST[item] - game.counts[item]
      - game.slots.filter(s => s === item).length;
    const loaded = parts.some(item => held(item) && game.counts[item] < BRIDGE_COST[item]);
    const pending = parts.filter(item => missing(item) > 0);
    const deposited = game.counts.wood + game.counts.rope + game.counts.nails;
    if (!pending.length || (from === 4 && loaded && deposited % 2 === 1)) return 4;
    if (full) {
      const bothUseful = game.slots.every(item => item && parts.some(k => k === item && game.counts[k] < BRIDGE_COST[k]));
      if (loaded && (!canStash || bothUseful)) return 4;
      return chestNear(from);
    }
    const ground = game.pickups.filter(p => pending.some(item => item === p.item));
    if (ground.some(p => p.room === from)) return from;
    if (CHEST_ROOMS.includes(from) && pending.some(stored)) return from;
    if (pending.includes('wood') && stored('wood')) return chestNear(from);
    if (pending.includes('wood')) {
      if (unseen(3)) return 3;
      if (ground.some(p => p.room === 14)) return 14;
      if (unseen(6) && !loaded) return 6;
      for (const id of [16, 15]) if (ground.some(p => p.room === id)) return id;
      return need('wood', 16, from);
    }
    if (pending.includes('rope')) {
      if (stored('rope')) return chestNear(from);
      const rope = ground.find(p => p.item === 'rope' && p.room !== 18)?.room;
      if (rope === 19 && unseen(19)) return tour(7, 20, 19) ?? 19;
      if (from === 19 && unseen(36)) return 36;
      return rope ?? need('rope', 18, from);
    }
    return need('nails', 10, from);
  }
  if (!has('guc')) {
    if (game.fuseIn || held('fuse')) return 10;
    if (unseen(29)) return 29;
    if (full && canStash) return chestNear(from);
    return need('fuse', 5, from);
  }
  if (!has('muhur')) {
    if (held('seal')) {
      if (!has('kol21') && !has('muhur3') && !has('muhur10')) return 21;
      if (!has('muhur3')) return from === 3 ? 11 : 3;
      if (!has('muhur10')) return from === 11 ? 10 : 11;
      return from === 11 ? 12 : 11;
    }
    if (has('kasa')) return need('seal', 22, from);
    if (quarantine.left <= 0) return 9;
    return quarantine.armed ? 22 : 23;
  }
  const cores = [['coreWater', 'core0'], ['coreSound', 'core1'], ['coreLight', 'core2']] as const;
  const carryingCore = cores.some(([item, flag]) => held(item) && !has(flag));
  if (cores.every(([, flag]) => has(flag))) {
    if (!has('kol34')) return 34;
    return from === 34 || from === 35 ? 35 : 0;
  }
  if (carryingCore && (from === 29 || full || !held('coreSound'))) return 29;
  if (!has('core1') && !held('coreSound')) {
    if (!has('golge') && from === 11 && !has('muhur12') && game.slots.some(Boolean)) return 12;
    if (full) return held('gear') ? 29 : chestNear(from);
    if (stored('coreSound')) return chestNear(from);
    if (!has('golge')) return 26;
    if (!has('pres')) return 25;
    return need('coreSound', 24, from);
  }
  if (!has('disli')) {
    if (held('gear')) return 29;
    return full ? chestNear(from) : need('gear', 25, from);
  }
  if (carryingCore) return 29;
  if (!has('core0')) {
    if (held('valve') || (has('vana') && !has('drain'))) return 23;
    if (full) return chestNear(from);
    if (has('drain') || stored('coreWater')) return need('coreWater', 13, from);
    if (!has('kol28')) return 28;
    return need('valve', 27, from);
  }
  if (!has('ray1') || !game.hasBoots) return has('ray30') ? 31 : 30;
  if (!has('ray2')) return 33;
  return full ? chestNear(from) : need('coreLight', 32, from);
}

function passable(flag: string | undefined, at: number): boolean {
  if (!flag || has(flag)) return true;
  if (flag === 'ekip') return has('exposed') && (driftGateReady() || at !== 6);
  if (flag === 'bridge') return at === 13 && held('bridge');
  if (SEAL_KEYS.includes(flag)) return held('seal');
  if (flag === 'disli') return at === 29 && held('gear');
  if (flag === 'kasa') return quarantine.armed;
  const opener: Record<string, number> = { kol21: 21, teras19: 19, kol28: 28, kacis20: 20, pres: 25, golge: 26, parmaklik27: 27 };
  return opener[flag] === at;
}

export function nextRoom(from: number, target: number): number | null {
  return from === target ? null : search(from, target);
}

const ROUTE_LISTS = ['openLocks', 'visited', 'slots', 'chest'] as const;
const ROUTE_FLAGS = ['hasBoots', 'hasUv', 'headsetTaken', 'driftSolved', 'crafted', 'fuseIn'] as const;
type RouteSnapshot = Pick<GameState, typeof ROUTE_LISTS[number] | typeof ROUTE_FLAGS[number] | 'counts'> & {
  id: number;
  active: boolean;
  armed: boolean;
  full: boolean;
  drift: boolean;
  pickups: Pick<Spawn, 'item' | 'room'>[];
};

function routeReader(): (id: number) => number | null {
  const native = hasCore();
  let snapshot: RouteSnapshot | undefined;
  let pending = false;
  let room = -1;
  let next: number | null = null;
  function changed(id: number, active: boolean, armed: boolean, full: boolean): boolean {
    const last = snapshot;
    return !last || id !== last.id || active !== last.active || armed !== last.armed || full !== last.full
      || game.driftNodes[0] !== last.drift
      || ROUTE_FLAGS.some(key => game[key] !== last[key])
      || game.counts.wood !== last.counts.wood || game.counts.rope !== last.counts.rope || game.counts.nails !== last.counts.nails
      || ROUTE_LISTS.some(key => game[key].length !== last[key].length || game[key].some((value, i) => value !== last[key][i]))
      || game.pickups.length !== last.pickups.length
      || game.pickups.some((p, i) => p.item !== last.pickups[i].item || p.room !== last.pickups[i].room);
  }
  return id => {
    if (room !== id) next = null;
    room = id;
    const active = quarantine.left > 0;
    const armed = quarantine.armed;
    const full = Number.isFinite(bagFull.at);
    if (pending || !changed(id, active, armed, full)) return next;
    snapshot = {
      id, active, armed, full, drift: game.driftNodes[0],
      openLocks: game.openLocks.slice(), visited: game.visited.slice(), slots: game.slots.slice(), chest: game.chest.slice(),
      counts: { ...game.counts }, pickups: game.pickups.map(({ item, room }) => ({ item, room })),
      hasBoots: game.hasBoots, hasUv: game.hasUv, headsetTaken: game.headsetTaken,
      driftSolved: game.driftSolved, crafted: game.crafted, fuseIn: game.fuseIn,
    };
    if (native) {
      pending = true;
      void coreCall<number | null>('core_route', {
        raw: JSON.stringify(game), room: id, active, armed, bagFull: full,
      }).then(result => {
        if (!changed(room, quarantine.left > 0, quarantine.armed, Number.isFinite(bagFull.at))) next = result;
      }).catch(error => console.error('Rota okunamadı', error)).finally(() => { pending = false; });
    } else {
      const target = goal(id);
      next = target === null ? null : nextRoom(id, target);
    }
    return next;
  };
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
  const nextFor = routeReader();
  let time = 0;
  return {
    update(dt: number, id: number): void {
      time += dt;
      const next = nextFor(id);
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
