import { CONFIG, driftGateReady, SEAL_KEYS } from './World';
import { coreCall, hasCore } from './CoreBridge';
import { dust } from '../Rooms/RoomsFoundation';
import * as THREE from 'three';
import { routeHeight } from '../Rooms/RoomsHazards';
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

const COUNT = 3;
const SPACING = 0.5;
const HOVER = 0.14;
const APPEAR = 0.75;
const VANISH = 0.32;

const vertexShader = `
  uniform float time, ghost;
  varying vec2 point;
  void main() {
    point = (uv - 0.5) * vec2(1.5, 0.95);
    vec3 moved = position;
    moved.x += sin(time * 3.1 + position.z * 9.0) * 0.018 * ghost;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(moved, 1.0);
  }`;

const fragmentShader = `
  uniform float time, opacity, reveal, glow, haze, soft, strength;
  varying vec2 point;
  float hex(vec2 p) {
    vec2 s = vec2(1.0, 1.7320508);
    vec2 a = mod(p, s) - s * 0.5;
    vec2 b = mod(p - s * 0.5, s) - s * 0.5;
    vec2 c = abs(dot(a, a) < dot(b, b) ? a : b);
    return max(c.x, dot(c, s * 0.5));
  }
  void main() {
    float line = point.y + 0.4;
    float edge = reveal * 0.85;
    if (line > edge) discard;
    float tip = 1.0 - smoothstep(0.3, 0.55, abs(point.x));
    float d = abs(point.y - 0.17 + abs(point.x) * 0.62);
    float body = 1.0 - smoothstep(0.03, 0.09 + soft * 0.12, d);
    float aura = exp(-d * (11.0 - soft * 5.0)) * 0.45;
    float trail = smoothstep(0.34, 0.0, 0.17 - abs(point.x) * 0.62 - point.y) * step(point.y, 0.17 - abs(point.x) * 0.62) * 0.22;
    float cells = smoothstep(0.34, 0.5, hex(point * 17.0 - vec2(0.0, time * 1.6)));
    float scan = 0.78 + 0.22 * sin(point.y * 95.0 - time * 7.0);
    float front = smoothstep(0.09, 0.0, edge - line) * (1.0 - step(0.999, reveal));
    float flicker = 0.92 + 0.08 * sin(time * 17.0) * sin(time * 7.3);
    float grain = fract(sin(dot(floor(gl_FragCoord.xy / 3.0) + floor(time * 14.0), vec2(12.9898, 78.233))) * 43758.5453);
    float light = (body * (0.34 + 0.5 * cells) + aura + trail * cells) * tip * mix(scan, 1.0, soft);
    light *= (1.0 + glow + front * 2.0) * flicker * (1.0 - haze * 0.6 * step(0.55, grain));
    vec3 color = mix(vec3(0.03, 0.8, 0.36), vec3(0.62, 1.0, 0.76), clamp(body * glow + front, 0.0, 1.0));
    color = mix(color, vec3(0.55, 0.45, 0.25), haze * 0.65);
    gl_FragColor = vec4(color, light * opacity * strength);
    #include <colorspace_fragment>
  }`;

const LAYERS = [
  { lift: -0.12, strength: 0.28, soft: 1, ghost: 0 },
  { lift: 0, strength: 0.85, soft: 0, ghost: 0 },
  { lift: 0.11, strength: 0.22, soft: 0.35, ghost: 1 },
];

interface RouteTarget {
  key: string;
  position: THREE.Vector3;
  heading: number;
}

function createHologram(scene: THREE.Scene) {
  const plane = new THREE.PlaneGeometry(1.5, 0.95).rotateX(-Math.PI / 2);
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const chevrons = Array.from({ length: COUNT }, (_, i) => {
    const uniforms = {
      time: { value: 0 }, opacity: { value: 0 }, reveal: { value: 0 }, glow: { value: 0 }, haze: { value: 0 },
    };
    const group = new THREE.Group();
    for (const layer of LAYERS) {
      const sheet = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        uniforms: { ...uniforms, soft: { value: layer.soft }, strength: { value: layer.strength }, ghost: { value: layer.ghost } },
        vertexShader, fragmentShader, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      sheet.position.y = layer.lift;
      sheet.raycast = () => {};
      group.add(sheet);
    }
    group.position.z = (1 - i) * SPACING;
    root.add(group);
    return { group, uniforms };
  });

  let shown = '';
  let life = 0;
  let time = 0;
  const near = new THREE.Vector3();

  return {
    update(dt: number, target: RouteTarget | null, player: THREE.Vector3, cover: number): void {
      time += dt;
      const same = !!target && target.key === shown;
      life = THREE.MathUtils.clamp(life + (same ? dt / APPEAR : -dt / VANISH), 0, 1);
      if (!same && life === 0 && target) {
        shown = target.key;
        root.position.copy(target.position);
        root.rotation.y = target.heading;
      }
      root.visible = life > 0 && cover < 0.99;
      if (!root.visible) return;
      root.updateMatrixWorld();
      chevrons.forEach(({ group, uniforms }, i) => {
        const reveal = THREE.MathUtils.smoothstep(life * 1.8 - i * 0.4, 0, 1);
        const wave = Math.pow(0.5 + 0.5 * Math.cos((time / 1.4 - i / COUNT) * Math.PI * 2), 3);
        near.setFromMatrixPosition(group.matrixWorld);
        const distance = Math.hypot(near.x - player.x, near.z - player.z);
        const approach = 1 - THREE.MathUtils.smoothstep(distance, 0.6, 2.2);
        const underfoot = 1 - THREE.MathUtils.smoothstep(distance, 0.25, 0.8);
        const opacity = reveal * (1 - cover) * (1 - 0.65 * underfoot);
        group.position.y = HOVER * reveal + Math.sin(time * 2.2 - i * 0.9) * 0.018 + approach * 0.05;
        group.scale.setScalar(0.85 + 0.15 * reveal + wave * 0.05);
        uniforms.time.value = time;
        uniforms.reveal.value = reveal;
        uniforms.opacity.value = opacity;
        uniforms.glow.value = wave * 0.55 + approach * 0.35;
        uniforms.haze.value = cover;
      });
    },
  };
}

export function createGuide(scene: THREE.Scene, rooms: readonly RoomState[]) {
  const hologram = createHologram(scene);
  const nextFor = routeReader();
  const position = new THREE.Vector3();
  const length = 1.5;
  return {
    update(dt: number, id: number, player: THREE.Vector3): void {
      const next = CONFIG.ui.showRoute ? nextFor(id) : null;
      const room = rooms[id];
      const side = next === null ? -1 : room.neighbors.indexOf(next);
      const cover = id === 3 ? dust.cover : 0;
      if (next === null || side < 0) {
        hologram.update(dt, null, player, cover);
        return;
      }
      const angle = room.edgeAngles[side];
      const neighbor = rooms[next].center;
      const threshold = Math.hypot(neighbor.x - room.center.x, neighbor.z - room.center.z) / 2;
      const gap = id === 13 && next === 29 && !has('bridge')
        ? BRIDGE_BAY.landing + BRIDGE_BAY.length + 0.16
        : 0.38;
      const r = threshold - gap - length / 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      position.set(room.center.x + x, routeHeight(room, x, z), room.center.z + z);
      hologram.update(dt, { key: `${id}:${next}:${gap}`, position, heading: -angle - Math.PI / 2 }, player, cover);
    },
  };
}
