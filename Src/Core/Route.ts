import { CONFIG, BRIDGE_BAY, bagFull, game, quarantine, type GameState, type RoomState, type Spawn } from './World';
import { routeCore, type CoreRoute } from './CoreBridge';
import { dust } from '../Rooms/RoomsFoundation';
import * as THREE from 'three';
import { routeHeight } from '../Rooms/RoomsHazards';
import { beacon } from '../Rooms/RoomCore';

const has = (flag: string) => game.openLocks.includes(flag);

const ROUTE_LISTS = ['openLocks', 'visited', 'lessons', 'slots', 'chest'] as const;
const ROUTE_FLAGS = ['hasBoots', 'hasUv', 'headsetTaken', 'driftSolved', 'crafted', 'benchSeen', 'fuseIn'] as const;
type RouteSnapshot = Pick<GameState, typeof ROUTE_LISTS[number] | typeof ROUTE_FLAGS[number] | 'counts'> & {
  id: number;
  active: boolean;
  armed: boolean;
  full: boolean;
  drift: boolean;
  pickups: Pick<Spawn, 'item' | 'room'>[];
};

function routeReader() {
  let snapshot: RouteSnapshot | undefined;
  let generation = 0;
  let pending = false;
  let room = -1;
  let resolvedRoom = -1;
  let result: CoreRoute | null = null;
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
  function read(id: number): CoreRoute | null {
    room = id;
    const active = quarantine.left > 0;
    const armed = quarantine.armed;
    const full = Number.isFinite(bagFull.at);
    if (pending || !changed(id, active, armed, full)) return result;
    snapshot = {
      id, active, armed, full, drift: game.driftNodes[0],
      openLocks: game.openLocks.slice(), visited: game.visited.slice(), lessons: game.lessons.slice(), slots: game.slots.slice(), chest: game.chest.slice(),
      counts: { ...game.counts }, pickups: game.pickups.map(({ item, room }) => ({ item, room })),
      hasBoots: game.hasBoots, hasUv: game.hasUv, headsetTaken: game.headsetTaken,
      driftSolved: game.driftSolved, crafted: game.crafted, benchSeen: game.benchSeen, fuseIn: game.fuseIn,
    };
    pending = true;
    const requested = generation;
    void routeCore({ raw: JSON.stringify(game), room: id, active, armed, bagFull: full }).then(value => {
      if (requested !== generation || changed(room, quarantine.left > 0, quarantine.armed, Number.isFinite(bagFull.at))) return;
      resolvedRoom = id;
      result = value;
    }).catch(error => {
      if (requested === generation) console.error('Rota okunamadı', error);
    }).finally(() => { if (requested === generation) pending = false; });
    return result;
  }
  return {
    read,
    next: (id: number) => resolvedRoom === id ? result?.next ?? null : null,
    reset() {
      generation++;
      snapshot = undefined;
      pending = false;
      result = null;
      resolvedRoom = -1;
    },
  };
}

const COUNT = 3;
const SPACING = 0.5;
const HOVER = 0.14;
const APPEAR = 0.32;
const VANISH = 0.14;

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
  const doorway = new THREE.Group();
  const doorwayMark = beacon(doorway, 0, 0, 0, '#9cfad0', 0.8);
  scene.add(doorway);
  const route = routeReader();
  const position = new THREE.Vector3();
  const length = 1.5;
  return {
    reset: route.reset,
    update(dt: number, id: number, player: THREE.Vector3, hidden: boolean): CoreRoute | null {
      const goal = hidden ? null : route.read(id);
      const next = !hidden && CONFIG.ui.showRoute ? route.next(id) : null;
      const room = rooms[id];
      const side = next === null ? -1 : room.neighbors.indexOf(next);
      const cover = id === 3 ? dust.cover : 0;
      const atBridge = id === 13 && next === 29 && !has('bridge');
      doorway.visible = side >= 0 && cover < 0.8 && !atBridge;
      doorwayMark(dt, doorway.visible);
      if (next === null || side < 0) {
        hologram.update(dt, null, player, cover);
        return goal;
      }
      const angle = room.edgeAngles[side];
      const neighbor = rooms[next].center;
      const threshold = Math.hypot(neighbor.x - room.center.x, neighbor.z - room.center.z) / 2;
      doorway.position.set(room.center.x + Math.cos(angle) * (threshold - 0.5), 2.85,
        room.center.z + Math.sin(angle) * (threshold - 0.5));
      const gap = atBridge
        ? BRIDGE_BAY.landing + BRIDGE_BAY.length + 0.16
        : 0.38;
      const r = threshold - gap - length / 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      position.set(room.center.x + x, routeHeight(room, x, z), room.center.z + z);
      hologram.update(dt, { key: `${id}:${next}:${gap}`, position, heading: -angle - Math.PI / 2 }, player, cover);
      return goal;
    },
  };
}
