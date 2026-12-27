import * as THREE from 'three';
import { type RoomState, game, saveGame } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { createRoomKit, createTheme, createUse, type Kit, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';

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

const note = (p: Parts, x: number, z: number, text: string) =>
  p.use(x, z, () => ({ title: 'Notu oku', run: () => showNotice(text) }));

const flip = (p: Parts, x: number, z: number, flag: string, title: string, ready: () => boolean = () => true) =>
  p.use(x, z, () => (has(flag) ? null : {
    title,
    run: ready() ? () => set(flag) : undefined,
  }));

function echo(p: Parts): void {
  let moving = 0;
  const queue: number[] = [];
  p.tick((dt, player, inside) => {
    if (inside && player.noise >= 2 && (moving -= dt) <= 0) {
      moving = 0.45;
      queue.push(1);
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      if ((queue[i] -= dt) > 0) continue;
      queue.splice(i, 1);
      if (inside) player.cue('step', 0.7);
    }
  });
}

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
  flip(p, -1.8, 1.8, 'pres', 'Pres şalteri');
}

function shadowRoom(p: Parts): void {
  const plates = [-2.6, 2.6].map((x) => ({ x, mesh: p.disc(x, 1.5, 0.8, '#c07bff') }));
  const ghost = p.theme.hex(0.35, 1.7, p.theme.flat('#08070d', 0), 0, 0.86, 0);
  const trail: Array<{ t: number; x: number; z: number }> = [];
  const on = (x: number, z: number, plate: number) => Math.hypot(x - plate, z - 1.5) < 0.8;
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    if (!inside || has('golge')) {
      trail.length = time = 0;
      ghost.visible = false;
      return;
    }
    time += dt;
    trail.push({ t: time, x: px, z: pz });
    while (trail.length > 1 && trail[1].t <= time - 8) trail.shift();
    const past = trail[0];
    ghost.visible = time > 8;
    plates.forEach((plate) => (plate.mesh.position.y = on(px, pz, plate.x) || (ghost.visible && on(past.x, past.z, plate.x)) ? 0 : 0.04));
    if (!ghost.visible) return;
    ghost.position.set(past.x, 0.86, past.z);
    const [a, b] = plates;
    if ((on(px, pz, a.x) && on(past.x, past.z, b.x)) || (on(px, pz, b.x) && on(past.x, past.z, a.x))) {
      set('golge');
      set('ses_cek');
      player.cue('solve');
    } else if (Math.hypot(px - past.x, pz - past.z) < 0.55) {
      trail.length = time = 0;
      player.die('golge');
    }
  });
}

function mechanism(p: Parts): void {
  CORES.forEach((core, i) => {
    const x = (i - 1) * 1.8;
    const orb = p.theme.hex(0.35, 0.5, p.theme.flat(core.color, 1), x, 1.35, 0);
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

let ending: HTMLDivElement | null = null;

export function finale(player: RoomPlayerState, x: number, z: number): void {
  if (ending || has('final') || !CORES.every((c) => has(c.flag)) || Math.hypot(x, z) > 2.5) return;
  set('final');
  player.levitate(3);
  ending = document.createElement('div');
  ending.style.cssText = 'position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;text-align:center;padding:2rem;background:rgba(5,8,14,.85);color:#e8f4ff;font:600 1.5rem/1.6 sans-serif';
  ending.textContent = 'Platform yükseliyor. Peteğin, daha büyük bir peteğin tek odasıymış. SON';
  window.setTimeout(() => ending?.remove(), 10000);
  document.body.appendChild(ending);
}

export const storyRooms: RoomModule[] = [
  make(11, '#8c5a5a', (p) => note(p, 0, 2, 'Gölgen seni sekiz saniye geriden izler. Onu yalnız bırakma, ama dokunma.')),
  make(15, '#4f8a55', (p) => {
    p.theme.freeWalls.forEach((a) => p.theme.drums(a, 4, p.theme.flat('#7ed37f', 0.4)));
    note(p, 0, 0, 'Burada otururduk. Işık sönmeden önce.');
  }),
  make(16, '#5f7896', echo),
  make(17, '#9a7b45', (p) => [-1.6, 0, 1.6].forEach((x) => p.theme.hex(0.45, 2, p.theme.steel, x, 1, -2.4))),
  make(21, '#4a5368', (p) => note(p, 0, 0, 'Duvarda günler sayılmış. Sayım 212’de kesiliyor.')),
  make(24, '#a34b45', noiseRoom),
  make(25, '#7d5a3c', pressRoom),
  make(26, '#5c4a7d', shadowRoom),
  make(27, '#3d5f73', (p) => p.use(0, 2, () => (has('bolme') ? null : {
    title: game.lampOut ? 'Gizli bölmeyi aç' : 'UV ışığı gerek',
    run: game.lampOut ? () => set('bolme') : undefined,
  }))),
  make(28, '#5a6e62', (p) => p.disc(0, 0, 0.9, '#8b95a5')),
  make(29, '#8a7440', mechanism),
  make(30, '#5d4aa0', (p) => flip(p, 0, 0, 'ray1', 'Aynayı çevir')),
  make(32, '#4a86a8', (p) => {
    const beams = ['ray1', 'ray2'].map((flag, i) => ({ flag, mesh: p.disc(i ? 1.2 : -1.2, 0, 0.12, '#fff1b0', 3) }));
    p.tick((_dt, player, inside) => {
      beams.forEach((b) => (b.mesh.visible = has(b.flag)));
      if (!inside || has('isik') || !has('ray1') || !has('ray2')) return;
      set('isik');
      player.cue('solve');
    });
  }),
  make(33, '#66556e', (p) => {
    flip(p, -2.6, 0, 'ray2', 'Aynayı çevir');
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
