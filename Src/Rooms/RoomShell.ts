import * as THREE from 'three';
import { type RoomState, game, saveGame } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { createRoomKit, createTheme, createUse, type Kit, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';

export const CORES = [
  { item: 'coreWater', flag: 'core0', name: 'Su', color: '#37c8ff' },
  { item: 'coreSound', flag: 'core1', name: 'Ses', color: '#c07bff' },
  { item: 'coreLight', flag: 'core2', name: 'Işık', color: '#ffc83d' },
] as const;

export const has = (flag: string) => game.openLocks.includes(flag);

export function set(flag: string): void {
  if (has(flag)) return;
  game.openLocks.push(flag);
  saveGame();
}

type Tick = (dt: number, player: RoomPlayerState, inside: boolean, x: number, z: number) => void;
export type Parts = {
  kit: Kit;
  theme: ReturnType<typeof createTheme>;
  room: RoomState;
  use: (x: number, z: number, state: () => { title: string; needs?: Array<{ label: string; met: boolean }>; run?: () => void } | null) => void;
  watch: (use: ReturnType<typeof createUse>) => void;
  disc: (x: number, z: number, r: number, color: string, h?: number) => THREE.Mesh;
  tick: (fn: Tick) => void;
  prompt: (fn: NonNullable<RoomRuntime['prompt']>) => void;
  press: (fn: () => void) => void;
  overlay: (className: string) => HTMLDivElement;
};

export function make(id: number, color: string, setup: (p: Parts) => void, bare = false): RoomModule {
  return {
    id,
    build(room, radius): RoomRuntime {
      const kit = createRoomKit(room, radius, `room-${id}`);
      const theme = createTheme(kit, room, radius);
      const uses: Array<ReturnType<typeof createUse>> = [];
      const ticks: Tick[] = [];
      const prompts: Array<NonNullable<RoomRuntime['prompt']>> = [];
      const cleanup: Array<() => void> = [];
      if (!bare) {
        theme.floor([color, '#232b3a']);
        theme.freeWalls.forEach((a) => theme.hive(a, theme.flat(color, 0.6)));
        decorate(id, color, kit, theme, radius);
      }
      setup({
        kit, theme, room,
        use: (x, z, state) => {
          uses.push(createUse(room, x, z, state));
          theme.hex(0.22, 0.9, theme.steel, x, 0.45, z);
          theme.hex(0.3, 0.12, theme.flat(color, 0.8), x, 0.96, z);
          kit.solid(x, z, 0.4, 0.4, 1);
        },
        watch: (use) => uses.push(use),
        disc: (x, z, r, c, h = 0.05) => theme.hex(r, h, theme.flat(c, 0.5), x, h / 2 + 0.01, z),
        tick: (fn) => ticks.push(fn),
        prompt: (fn) => prompts.push(fn),
        press: (fn) => {
          const onKey = (e: KeyboardEvent) => {
            if (e.code === 'KeyE' && !e.repeat && (e.target as HTMLInputElement).type !== 'text') fn();
          };
          window.addEventListener('keydown', onKey);
          cleanup.push(() => window.removeEventListener('keydown', onKey));
        },
        overlay: (className) => {
          const node = document.createElement('div');
          node.className = className;
          document.getElementById('app')?.append(node);
          cleanup.push(() => node.remove());
          return node;
        },
      });
      return {
        group: kit.group,
        obstacles: kit.obstacles,
        surface: 'metal',
        focus: { roomId: id, focalLabel: room.label, focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'none' },
        prompt: () => [...prompts, ...uses.map((u) => u.prompt)].reduce<ReturnType<NonNullable<RoomRuntime['prompt']>>>((found, next) => found ?? next(), null),
        update: (dt, _uv, player) => {
          uses.forEach((u) => u.follow(player));
          const inside = player.roomId === id;
          ticks.forEach((t) => t(dt, player, inside, player.position.x - room.center.x, player.position.z - room.center.z));
        },
        dispose: () => {
          uses.forEach((u) => u.dispose());
          cleanup.forEach((fn) => fn());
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

export function note(p: Parts, x: number, z: number, text: string, turns = false) {
  p.use(x, z, () => ({ title: 'Notu oku', run: () => showNotice(text) }));
  const page = p.kit.add(new THREE.BoxGeometry(0.44, 0.56, 0.026), p.theme.flat('#ffeabc', 0.42), x, 1.24, z);
  page.rotation.set(-0.85, 0, -0.14, 'YXZ');
  for (let i = 0; i < 6; i++) p.kit.add(new THREE.BoxGeometry(i === 5 ? 0.16 : 0.32, 0.014, 0.01),
    i ? p.theme.dark : p.theme.flat('#bf4836'), 0, 0.16 - i * 0.065, 0.016, page);
  if (turns) p.tick((_dt, _player, inside, px, pz) => {
    if (inside) page.rotation.y = Math.atan2(px - x, pz - z);
  });
}
