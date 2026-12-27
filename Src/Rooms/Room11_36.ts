import { createItemModel } from '../Player/Inventory';
import * as THREE from 'three';
import { type RoomState, game, saveGame } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { beacon, garden, createRoomKit, createTheme, createUse, type Kit, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';

const CORES = [
  { item: 'coreWater', flag: 'core0', name: 'Su', color: '#37c8ff' },
  { item: 'coreSound', flag: 'core1', name: 'Ses', color: '#c07bff' },
  { item: 'coreLight', flag: 'core2', name: 'Işık', color: '#ffc83d' },
] as const;

const has = (flag: string) => game.openLocks.includes(flag);

function set(flag: string): void {
  if (has(flag)) return;
  game.openLocks.push(flag);
  saveGame();
}

type Tick = (dt: number, player: RoomPlayerState, inside: boolean, x: number, z: number) => void;
type Parts = {
  kit: Kit;
  theme: ReturnType<typeof createTheme>;
  room: RoomState;
  use: (x: number, z: number, state: () => { title: string; run?: () => void } | null) => void;
  disc: (x: number, z: number, r: number, color: string, h?: number) => THREE.Mesh;
  tick: (fn: Tick) => void;
};

function make(id: number, color: string, setup: (p: Parts) => void): RoomModule {
  return {
    id,
    build(room, radius): RoomRuntime {
      const kit = createRoomKit(room, radius, `room-${id}`);
      const theme = createTheme(kit, room, radius);
      const uses: Array<ReturnType<typeof createUse>> = [];
      const ticks: Tick[] = [];
      theme.floor([color, '#232b3a']);
      theme.freeWalls.forEach((a) => theme.hive(a, theme.flat(color, 0.6)));
      decorate(id, color, kit, theme, radius);
      setup({
        kit, theme, room,
        use: (x, z, state) => {
          uses.push(createUse(room, x, z, state));
          theme.hex(0.22, 0.9, theme.steel, x, 0.45, z);
          theme.hex(0.3, 0.12, theme.flat(color, 0.8), x, 0.96, z);
          kit.solid(x, z, 0.4, 0.4, 1);
        },
        disc: (x, z, r, c, h = 0.05) => theme.hex(r, h, theme.flat(c, 0.5), x, h / 2 + 0.01, z),
        tick: (fn) => ticks.push(fn),
      });
      return {
        group: kit.group,
        obstacles: kit.obstacles,
        surface: 'metal',
        focus: { roomId: id, focalLabel: room.label, focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'none' },
        prompt: () => uses.map((u) => u.prompt()).find(Boolean) ?? null,
        update: (dt, _uv, player) => {
          uses.forEach((u) => u.follow(player));
          const inside = player.roomId === id;
          ticks.forEach((t) => t(dt, player, inside, player.position.x - room.center.x, player.position.z - room.center.z));
        },
        dispose: () => {
          uses.forEach((u) => u.dispose());
          kit.dispose();
        },
      };
    },
  };
}

function decorate(id: number, color: string, kit: Kit, theme: Parts['theme'], radius: number): void {
  const accent = theme.flat(color, 0.7);
  const corners = theme.corners;
  const posts = (step: number) => corners.forEach((a, i) => i % step === 0 && theme.pillar(a, radius * 0.82, accent));
  if ([11, 26, 29, 32].includes(id)) {
    posts(id === 29 ? 1 : 2);
    [2.2, 3.1].forEach((r) => theme.ring(r, accent, 0, 0.03, 0));
    [2.4, 3.2].forEach((r, i) => theme.ring(r, i ? theme.steel : accent, 0, 4.4 - i * 0.4, 0, undefined, 0.07));
  } else if ([24, 25, 28, 30, 33, 34].includes(id)) {
    theme.freeWalls.forEach((a) => theme.pipes(a, accent));
    corners.forEach((a, i) => i % 2 && theme.drums(a, radius * 0.78, accent));
  } else if ([16, 35, 36].includes(id)) {
    posts(2);
    [1.4, 2.4, 3.4].forEach((r) => theme.ring(r, accent, 0, 0.03, 0));
  } else if (id === 27) {
    corners.forEach((a) => {
      const g = theme.at(a, radius * 0.6);
      theme.hex(0.6, 0.12, theme.steel, 0, 3.7, 0, g);
      theme.hex(0.1, 0.8, accent, 0, 4.15, 0, g);
    });
  } else {
    corners.forEach((a, i) => (i % 2 ? theme.drums(a, radius * 0.78, accent) : theme.pillar(a, radius * 0.82, accent)));
  }
  if (id === 21) {
    theme.freeWalls.slice(0, 2).forEach((a) => {
      const wall = theme.at(a, kit.face);
      for (let i = 0; i < 20; i++) theme.hex(0.03, 0.45, accent, -2 + i * 0.21, 1.7 + (i % 5 === 4 ? 0.3 : 0), 0.14, wall);
    });
  }
}

function note(p: Parts, x: number, z: number, text: string) {
  p.use(x, z, () => ({ title: 'Notu oku', run: () => showNotice(text) }));
  const page = p.kit.add(new THREE.BoxGeometry(0.44, 0.56, 0.026), p.theme.flat('#ffeabc', 0.42), x, 1.24, z);
  page.rotation.set(-0.85, 0, -0.14);
  for (let i = 0; i < 6; i++) p.kit.add(new THREE.BoxGeometry(i === 5 ? 0.16 : 0.32, 0.014, 0.01),
    i ? p.theme.dark : p.theme.flat('#bf4836'), 0, 0.16 - i * 0.065, 0.016, page);
}

const flip = (p: Parts, x: number, z: number, flag: string, title: string, ready: () => boolean = () => true) =>
  p.use(x, z, () => (has(flag) ? null : {
    title,
    run: ready() ? () => set(flag) : undefined,
  }));

function noiseRoom(p: Parts): void {
  const bars = Array.from({ length: 8 }, (_, i) => p.disc(-1.75 + i * 0.5, 0, 0.2, '#ff5a4f', 0.08));
  let level = 0;
  p.tick((dt, player, inside) => {
    level = inside ? Math.max(0, level + dt * (player.noise >= 2 ? player.noise * 0.2 : -0.35)) : 0;
    bars.forEach((b, i) => (b.visible = level * 8 > i));
    if (level < 1) return;
    level = 0;
    player.die('gurultu');
  });
}

function pressRoom(p: Parts): void {
  const presses = [0, 1, 2].map((i) => {
    const a = p.room.edgeAngles[0] + (i * Math.PI * 2) / 3;
    const x = Math.cos(a) * 3;
    const z = Math.sin(a) * 3;
    p.disc(x, z, 1, '#8a3b32');
    return { x, z, head: p.theme.hex(1, 0.8, p.theme.steel, x, 3.6, z) };
  });
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    time += dt;
    presses.forEach((s, i) => {
      const t = (time + i) % 3;
      const down = t > 2.4;
      s.head.position.y = down ? 0.45 : t > 1.8 ? 2.8 : 3.6;
      if (inside && down && Math.hypot(px - s.x, pz - s.z) < 0.9) player.die('pres');
    });
  });
  const switchMark = beacon(p.kit.group, -1.8, 1.84, 1.8, '#ff9662');
  p.tick(dt => switchMark(dt, !has('pres')));
  flip(p, -1.8, 1.8, 'pres', 'Pres şalteri');
}

function shadowRoom(p: Parts): void {
  const plates = [-2.6, 2.6].map(x => ({
    x, mesh: p.disc(x, 1.5, 0.8, '#c07bff'),
    mark: beacon(p.kit.group, x, 1.12, 1.5, '#deb3ff'),
    border: p.theme.ring(0.83, p.theme.flat('#8bffdc', 1), x, 0.064, 1.5),
  }));
  const delay = 1.65;
  const ghost = new THREE.Group();
  p.kit.group.add(ghost);
  ghost.visible = false;
  const tint = p.kit.keep(new THREE.MeshBasicMaterial({ color: '#bea0ff', transparent: true, opacity: 0.21, depthWrite: false }));
  let source: THREE.Object3D | undefined;
  const parts: THREE.Object3D[] = [], copies: THREE.Object3D[] = [];
  const trail: Array<{ t: number; x: number; y: number; z: number; yaw: number; pose: Float32Array }> = [];
  const on = (x: number, z: number, plate: number) => Math.hypot(x - plate, z - 1.5) < 0.8;
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    ghost.visible = false;
    plates.forEach(plate => {
      plate.mark(dt, !has('golge'));
      plate.border.visible = has('golge');
    });
    if (!inside || has('golge')) {
      trail.length = time = 0;
      return;
    }
    const body = player.body();
    if (source !== body) {
      source = body;
      ghost.clear();
      parts.length = copies.length = trail.length = time = 0;
      const clone = (node: THREE.Object3D, parent: THREE.Object3D) => {
        const copy = node instanceof THREE.Mesh ? new THREE.Mesh(node.geometry, tint) : new THREE.Group();
        parent.add(copy);
        parts.push(node);
        copies.push(copy);
        node.children.forEach(child => clone(child, copy));
      };
      clone(body, ghost);
    }
    time += dt;
    const sample = trail.length && trail[0].t <= time - delay ? trail.shift() : undefined;
    const pose = sample?.pose ?? new Float32Array(parts.length * 11);
    parts.forEach((node, i) => {
      const k = i * 11;
      node.position.toArray(pose, k);
      node.quaternion.toArray(pose, k + 3);
      node.scale.toArray(pose, k + 7);
      pose[k + 10] = node.visible || !i ? 1 : 0;
    });
    trail.push({ t: time, x: px, y: player.position.y, z: pz, yaw: body.parent!.rotation.y, pose });
    while (trail.length > 1 && trail[1].t <= time - delay) trail.shift();
    const past = trail[0];
    ghost.visible = time >= delay;
    const here = (plate: number) => player.position.y < 0.18 && on(px, pz, plate);
    const there = (plate: number) => ghost.visible && past.y < 0.18 && on(past.x, past.z, plate);
    plates.forEach(plate => {
      plate.border.visible = here(plate.x) || there(plate.x);
      plate.mesh.position.y = plate.border.visible ? 0.006 : 0.06;
    });
    if (!ghost.visible) return;
    ghost.position.set(past.x, past.y, past.z);
    ghost.rotation.y = past.yaw;
    copies.forEach((node, i) => {
      const k = i * 11;
      node.position.fromArray(past.pose, k);
      node.quaternion.fromArray(past.pose, k + 3);
      node.scale.fromArray(past.pose, k + 7);
      node.visible = !!past.pose[k + 10];
    });
    const [a, b] = plates;
    if ((here(a.x) && there(b.x)) || (here(b.x) && there(a.x))) {
      set('golge');
      set('ses_cek');
      player.cue('solve');
    } else if (Math.hypot(px - past.x, pz - past.z) < 0.55 && trail.some(s => Math.hypot(s.x - px, s.z - pz) > 1)) {
      trail.length = time = 0;
      player.die('golge');
    }
  });
}

function relay(p: Parts, flag: 'ray1' | 'ray2') {
  const sign = flag === 'ray1' ? 1 : -1;
  const tone = sign > 0 ? '#74ebff' : '#ffbd58';
  const light = p.theme.flat(tone, 1.5);
  const mirrors = [new THREE.Vector2(-3 * sign, -3), new THREE.Vector2(3 * sign, -3)];
  const target = new THREE.Vector2(3 * sign, 3);
  const origin = new THREE.Vector2(-3 * sign, 3);
  const angles = has(flag) ? [-2 * sign, 2 * sign] : [0, -sign];
  const step = Math.PI / 8;
  const beam = () => {
    const shaft = p.kit.add(new THREE.CylinderGeometry(0.034, 0.034, 1, 8).rotateZ(Math.PI / 2), light, 0, 1.6, 0);
    p.kit.add(new THREE.CylinderGeometry(0.108, 0.108, 1, 8).rotateZ(Math.PI / 2), p.kit.light(tone, 0.18), 0, 0, 0, shaft);
    return shaft;
  };
  const rays = [beam(), beam(), beam()];
  const faces = mirrors.map(({ x, y: z }, i) => {
    p.use(x, z, () => has(flag) ? null : ({
      title: 'Ayna ' + (i + 1) + ' · ' + ((angles[i] + 8) % 8 * 22.5) + '° · Döndür',
      run: () => { angles[i] = (angles[i] + 1) % 8; },
    }));
    const frame = p.kit.add(new THREE.BoxGeometry(1.64, 1.18, 0.11), p.theme.steel, x, 1.62, z);
    const glass = p.kit.mat('#a4e7ff', 0.08, 0.36, 0.37);
    p.kit.add(new THREE.BoxGeometry(1.49, 1.04, 0.123), glass, 0, 0, 0, frame);
    p.kit.add(new THREE.BoxGeometry(1.64, 0.04, 0.14), light, 0, 0.55, 0, frame);
    const mark = beacon(p.kit.group, x, 2.78, z, tone);
    p.tick(dt => mark(dt, !has(flag)));
    return frame;
  });
  for (const v of [origin, target]) {
    p.theme.hex(0.46, 1.3, p.theme.steel, v.x, 0.65, v.y);
    p.theme.ring(0.46, light, v.x, 1.28, v.y);
    p.kit.solid(v.x, v.y, 0.85, 0.85, 1.3);
  }
  p.theme.hex(0.2, 0.6, light, origin.x, 1.6, origin.y);
  const crystal = createItemModel('coreLight');
  crystal.position.set(target.x, 1.62, target.y);
  p.kit.group.add(crystal);
  let last = '';
  p.tick((dt, player, inside) => {
    crystal.rotation.y += dt;
    const key = angles.join(',');
    if (last === key) return;
    last = key;
    faces.forEach((f, i) => f.rotation.y = -angles[i] * step);
    let start = origin, direction = new THREE.Vector2(0, -1);
    let connected = true;
    rays.forEach((ray, i) => {
      ray.visible = connected;
      if (!connected) return;
      const end = mirrors[i] ?? target;
      const delta = end.clone().sub(start);
      connected = direction.dot(delta.normalize()) > 0.999;
      const wall = Math.min(...p.room.edgeAngles.map(a => {
        const normal = new THREE.Vector2(Math.cos(a), Math.sin(a));
        const projection = direction.dot(normal);
        return projection > 0.001 ? (p.kit.face - start.dot(normal)) / projection : Infinity;
      }));
      const length = connected ? start.distanceTo(end) : wall;
      ray.position.set(start.x + direction.x * length / 2, 1.6, start.y + direction.y * length / 2);
      ray.scale.x = length;
      ray.rotation.y = -Math.atan2(direction.y, direction.x);
      if (connected && i < 2) {
        const angle = angles[i] * step;
        const normal = new THREE.Vector2(-Math.sin(angle), Math.cos(angle));
        direction.addScaledVector(normal, -2 * direction.dot(normal));
        start = end;
      }
    });
    crystal.scale.setScalar(connected ? 1.85 : 0.84);
    if (inside && connected && !has(flag)) {
      set(flag);
      player.cue('solve');
      showNotice('Işın 32. odaya ulaştı.');
    }
  });
}

function mechanism(p: Parts): void {
  CORES.forEach((core, i) => {
    const x = (i - 1) * 1.8;
    const orb = createItemModel(core.item);
    orb.scale.setScalar(2.5);
    orb.position.set(x, 1.48, -1);
    p.kit.group.add(orb);
    p.theme.hex(0.64, 0.56, p.theme.steel, x, 0.28, -1);
    p.theme.ring(0.57, p.theme.flat(core.color, 1), x, 0.59, -1);
    p.tick(dt => orb.rotation.y += dt);
    p.tick(() => (orb.visible = has(core.flag)));
  });
  const held = () => CORES.find((c) => c.item === game.slots[game.selected]);
  p.use(0, 1.2, () => (CORES.every((c) => has(c.flag)) ? null : {
    title: held() ? `${held()!.name} Çekirdeğini tak` : 'Çekirdek yuvaları boş',
    run: held() ? () => {
      const core = held()!;
      game.slots[game.selected] = null;
      set(core.flag);
      showNotice(CORES.every((c) => has(c.flag)) ? 'Mekanizma uyandı. Merkeze dön.' : `${core.name} Çekirdeği yerine oturdu.`);
    } : undefined,
  }));
}

export const departing = () => !!flight;
let flight: ((dt: number, renderer: THREE.WebGLRenderer) => boolean) | undefined;

export function renderDeparture(dt: number, renderer: THREE.WebGLRenderer) {
  if (!flight) return false;
  if (flight(dt, renderer)) {
    flight = undefined;
    document.body.classList.remove('cinematic');
    set('final');
    showNotice('Döngü tamamlandı. Başka bir petekte biri uyanıyor.');
  }
  return true;
}

export function finale(player: RoomPlayerState, x: number, z: number): void {
  if (flight || player.roomId !== 0 || has('final') || !CORES.every(c => has(c.flag)) || Math.hypot(x, z) > 2.5) return;
  player.cue('solve');
  document.body.classList.add('cinematic');
  const sky = new THREE.Scene();
  sky.background = new THREE.Color('#101935');
  sky.fog = new THREE.FogExp2('#53669b', 0.004);
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 600);
  const sun = new THREE.DirectionalLight('#ffe0b8', 3.4);
  sun.position.set(8, 12, -5);
  sky.add(sun, new THREE.HemisphereLight('#e0f2ff', '#638ebb', 2));
  const hull = new THREE.MeshStandardMaterial({ color: '#334768', metalness: 0.42, roughness: 0.38 });
  const neon = new THREE.MeshBasicMaterial({ color: '#7ffaff' });
  const glass = new THREE.MeshStandardMaterial({ color: '#87daff', transparent: true, opacity: 0.19, depthWrite: false });
  const pod = new THREE.Group();
  const shell = new THREE.CapsuleGeometry(1, 1.67, 8, 16);
  const cap = new THREE.CylinderGeometry(1.08, 0.9, 0.36, 12);
  const rim = new THREE.TorusGeometry(1.05, 0.044, 6, 12).rotateX(Math.PI / 2);
  const jet = new THREE.ConeGeometry(0.48, 2.4, 8).rotateZ(Math.PI);
  const canopy = new THREE.Mesh(shell, glass);
  canopy.position.y = 1.05;
  pod.add(canopy);
  for (const h of [-0.16, 2.3]) {
    const band = new THREE.Mesh(cap, hull), strip = new THREE.Mesh(rim, neon);
    band.position.y = h;
    strip.position.y = h + 0.12;
    pod.add(band, strip);
  }
  const flame = new THREE.Mesh(jet, neon);
  flame.position.y = -1.48;
  pod.add(flame);
  const pilot = player.body().clone();
  pilot.visible = true;
  pod.add(pilot);
  sky.add(pod);
  const fleet = Array.from({ length: 12 }, (_, i) => {
    const twin = pod.clone();
    twin.rotation.y = i * 2.4;
    sky.add(twin);
    return twin;
  });
  const tile = new THREE.CylinderGeometry(2.88, 2.55, 4, 6);
  const edge = new THREE.TorusGeometry(2.82, 0.06, 4, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6);
  const cells = new THREE.InstancedMesh(tile, hull, 37 * 37);
  const seams = new THREE.InstancedMesh(edge, neon, cells.count);
  const matrix = new THREE.Matrix4();
  let n = 0;
  const grid = (visit: (a: number, b: number) => void) => {
    for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++)
      if (Math.abs(q + r) <= 3) visit(Math.sqrt(3) * (q + r / 2), 1.5 * r);
  };
  grid((a, b) => grid((u, v) => {
    const px = a * 23 + u * 3, pz = b * 23 + v * 3;
    const y = -2.06 - Math.abs(Math.sin(a * 13 + b * 41)) * 10;
    cells.setMatrixAt(n, matrix.makeTranslation(px, y, pz));
    seams.setMatrixAt(n, matrix.makeTranslation(px, y + 2, pz));
    seams.setColorAt(n++, new THREE.Color(a || b ? '#9067df' : '#beffff'));
  }));
  sky.add(cells, seams);
  let time = 0;
  flight = (dt, renderer) => {
    time += dt;
    const k = THREE.MathUtils.smoothstep(time, 0, 13);
    pod.position.y = 84 * k;
    flame.scale.y = 1 + Math.sin(time * 33) * 0.1;
    fleet.forEach((other, i) => {
      const d = 19 + (i % 4) * 10;
      other.position.set(Math.sin(i * 2.4) * d, 94 * THREE.MathUtils.smoothstep(time, 1 + i * 0.44, 11 + i * 0.4), Math.cos(i * 2.4) * d);
    });
    const distance = 5 + k * 37;
    camera.position.set(Math.sin(k * 2.6) * distance, pod.position.y + 1.7 + k * 36, Math.cos(k * 2.6) * distance);
    camera.lookAt(0, pod.position.y + 1 - 11 * k, 0);
    camera.aspect = renderer.domElement.width / renderer.domElement.height;
    camera.updateProjectionMatrix();
    renderer.render(sky, camera);
    if (time < 14) return false;
    for (const asset of [cells, seams, tile, edge, shell, cap, rim, jet, hull, neon, glass]) asset.dispose();
    return true;
  };
}

export const storyRooms: RoomModule[] = [
  make(11, '#8c5a5a', (p) => note(p, 0, 2, 'Gölgen seni 1,65 saniye geriden izler. Onu yalnız bırakma, ama dokunma.')),
  make(15, '#4f8a55', (p) => {
    garden(p.kit, false);
    note(p, 0, 0, 'Burada otururduk. Işık sönmeden önce.');
  }),
  make(16, '#5f7896', () => {}),
  make(17, '#9a7b45', p => {
    const trim = p.theme.flat('#ffc264', 0.6);
    const board = (w: number, h: number, d: number, x: number, y: number, z: number, mat = p.theme.steel) =>
      p.kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    board(2.3, 2.55, 0.12, 0, 1.28, -0.65, p.theme.dark);
    for (const x of [-1.1, 1.1]) {
      board(0.12, 2.55, 1.1, x, 1.28, -0.15);
      board(0.05, 2.36, 0.04, x, 1.28, 0.42, trim);
    }
    for (const y of [0.22, 1.34, 2.5]) board(2.2, 0.12, 1.1, 0, y, -0.15);
    for (let i = -3; i <= 3; i++) board(0.18, 0.048, 0.05, i * 0.27, 1.34, 0.41, trim);
    p.kit.solid(0, -0.15, 2.3, 1.1, 2.55);
    for (let i = 0; i < 10; i++) {
      const x = i % 2 ? 0.17 : -0.17, z = 1 + i * 0.55;
      board(0.19, 0.01, 0.13, x, 0.023, z + 0.13, trim);
      for (let j = 0; j < 4; j++) board(0.21, 0.01, 0.04, x, 0.023, z - j * 0.06, trim);
    }
  }),
  make(21, '#4a5368', (p) => note(p, 0, 0, 'Duvarda günler sayılmış. Sayım 212’de kesiliyor.')),
  make(24, '#a34b45', noiseRoom),
  make(25, '#7d5a3c', pressRoom),
  make(26, '#5c4a7d', shadowRoom),
  make(27, '#3d5f73', (p) => p.use(0, 2, () => (has('bolme') ? null : {
    title: game.lampOut ? 'Gizli bölmeyi aç' : 'UV ışığı gerek',
    run: game.lampOut ? () => set('bolme') : undefined,
  }))),
  make(28, '#5a6e62', p => {
    const plate = p.disc(0, 0, 0.95, '#8b95a5', 0.12);
    const mark = beacon(p.kit.group, 0, 1, 0);
    p.tick((dt, player, inside, x, z) => {
      if (inside && !has('kol28') && Math.hypot(x, z) < 0.95 && player.position.y < 0.16) {
        set('kol28');
        player.cue('solve');
        showNotice('Eşik açıldı · 27');
      }
      plate.position.y = has('kol28') ? -0.03 : 0.07;
      mark(dt, !has('kol28'));
    });
  }),
  make(29, '#8a7440', mechanism),
  make(30, '#5d4aa0', (p) => relay(p, 'ray1')),
  make(32, '#4a86a8', (p) => {
    const beams = ['ray1', 'ray2'].map((flag, i) => {
      const x = i ? 2.8 : -2.8;
      const mesh = p.kit.add(new THREE.CylinderGeometry(0.045, 0.045, Math.hypot(x * 2, 3), 8),
        p.theme.flat(i ? '#ffbd58' : '#74ebff', 1.5), x, 2.22, 0);
      mesh.rotation.z = -Math.atan2(x * 2, 3);
      return { flag, mesh };
    });
    p.theme.ring(0.68, p.theme.flat('#ffcf78', 1), 0, 0.08, 0);
    p.tick((_dt, player, inside) => {
      beams.forEach((b) => (b.mesh.visible = has(b.flag)));
      if (!inside || has('isik') || !has('ray1') || !has('ray2')) return;
      set('isik');
      player.cue('solve');
    });
  }),
  make(33, '#66556e', (p) => {
    relay(p, 'ray2');
    p.use(2.6, 0, () => ({ title: 'Duvar yazısı', run: () => { set('kod33'); showNotice('Kodun yarısı: "Sapan sayı bir sonrakidir."'); } }));
  }),
  make(34, '#3f6b5e', (p) => flip(p, 0, 0, 'kol34', 'Terminali çalıştır', () => has('kod33'))),
  make(35, '#4d6fa8', (p) => {
    let guest: RoomPlayerState | null = null;
    p.tick((_dt, player) => (guest = player));
    p.use(0, 0, () => ({ title: 'Merkeze dön', run: () => guest?.teleport(0) }));
  }),
  make(36, '#55607a', (p) => CORES.forEach((core, i) => {
    const line = p.disc(0, (i - 1) * 0.9, 0.3, core.color);
    p.tick(() => (line.visible = has(core.flag)));
  })),
];
