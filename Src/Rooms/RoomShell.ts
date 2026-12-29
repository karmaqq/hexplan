import * as THREE from 'three';
import { type RoomState, game, saveGame } from '../Core/World';
import { cursorMode, hideNote, noteIsOpen, showNote } from '../UI/Hud';
import { createRoomKit, createTheme, createUse, type Kit, type RoomModule, type RoomPlayerState, type RoomRuntime, type RoomUvState } from './RoomKit';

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

type Tick = (dt: number, player: RoomPlayerState, inside: boolean, x: number, z: number, uv: RoomUvState) => void;
type RoomUse = Omit<ReturnType<typeof createUse>, 'follow'> & { follow(player: RoomPlayerState, dt: number): void };
export type Parts = {
  kit: Kit;
  theme: ReturnType<typeof createTheme>;
  room: RoomState;
  watch: (use: RoomUse) => void;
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
      const uses: RoomUse[] = [];
      const ticks: Tick[] = [];
      const prompts: Array<NonNullable<RoomRuntime['prompt']>> = [];
      const cleanup: Array<() => void> = [];
      if (!bare) {
        decorate(id, color, kit, theme, radius);
      }
      setup({
        kit, theme, room,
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
        update: (dt, uv, player) => {
          uses.forEach((u) => u.follow(player, dt));
          const inside = player.roomId === id;
          ticks.forEach((t) => t(dt, player, inside, player.position.x - room.center.x, player.position.z - room.center.z, uv));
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
    if (id !== 29) [2.2, 3.1].forEach((r) => theme.ring(r, accent, 0, 0.03, 0));
  } else if ([24, 25, 28, 30, 33, 34].includes(id)) {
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

type NoteStandOptions = {
  text: string;
  title?: string;
  mark?: string;
  facing?: number | 'player';
  onRead?: () => void;
};

export function noteStand(kit: Kit, room: RoomState, x: number, z: number, options: NoteStandOptions): RoomUse {
  const stand = new THREE.Group();
  stand.name = 'Not kaidesi';
  stand.position.set(x, 0, z);
  stand.rotation.y = typeof options.facing === 'number' ? options.facing : Math.hypot(x, z) > 0.001 ? Math.atan2(-x, -z) : 0;
  kit.group.add(stand);

  const brass = kit.mat('#b88442', 0.38, 0.62);
  const steel = kit.mat('#263141', 0.42, 0.55);
  kit.add(new THREE.CylinderGeometry(0.29, 0.42, 0.14, 6), steel, 0, 0.07, 0, stand);
  kit.add(new THREE.CylinderGeometry(0.095, 0.16, 1.04, 6), brass, 0, 0.64, 0, stand);
  const tray = kit.add(new THREE.BoxGeometry(0.84, 0.08, 0.82), steel, 0, 1.16, 0, stand);
  tray.rotation.x = 0.49;
  kit.add(new THREE.BoxGeometry(0.78, 0.028, 0.76), brass, 0, 0.05, 0, tray);
  const paper = kit.add(new THREE.BoxGeometry(0.53, 0.022, 0.65), kit.mat('#ffdda1', 0.9, 0, 0.36), 0, 0.08, 0, tray);
  paper.rotation.y = -0.08;
  const ink = kit.decal(0.49, 0.61, (ctx, w, h) => {
    ctx.fillStyle = '#723725';
    ctx.font = 'bold ' + Math.floor(h * 0.12) + 'px serif';
    if (options.mark) ctx.fillText(options.mark, w * 0.11, h * 0.19);
    for (let i = 0; i < 7; i++) ctx.fillRect(w * 0.12, h * (0.27 + i * 0.077), w * (i === 6 ? 0.4 : 0.74 - i % 3 * 0.055), h * 0.014);
  });
  ink.rotation.x = -Math.PI / 2;
  ink.position.y = 0.013;
  paper.add(ink);
  kit.add(new THREE.CylinderGeometry(0.06, 0.068, 0.03, 8), kit.mat('#ac292d', 0.44, 0, 0.28), 0.18, 0.025, 0.24, paper);
  kit.solid(x, z, 0.82, 0.82, 1.39);

  const owner = Symbol();
  const worldX = room.center.x + x;
  const worldZ = room.center.z + z;
  const reach = 2.25;
  const available = (player: RoomPlayerState) => player.roomId === room.id && !player.mauled && player.previewTime === undefined
    && Math.hypot(player.position.x - worldX, player.position.z - worldZ) < reach;
  const use = createUse(room, x, z, player => available(player) && cursorMode() === 'play' ? {
    title: noteIsOpen(owner) ? 'Notu kapat' : 'Notu oku',
    run: () => {
      if (noteIsOpen(owner)) {
        hideNote(owner);
        return;
      }
      player.act('reach');
      showNote(owner, options.text, options.title);
      options.onRead?.();
    },
  } : null, x, z, 1.62);
  return {
    ...use,
    follow(player, dt) {
      use.follow(player);
      if (!available(player)) {
        hideNote(owner);
        return;
      }
      if (options.facing !== 'player') return;
      const target = Math.atan2(player.position.x - worldX, player.position.z - worldZ);
      const offset = target - stand.rotation.y;
      stand.rotation.y += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-dt * 7));
    },
    dispose() {
      hideNote(owner);
      use.dispose();
    },
  };
}

export function note(p: Parts, x: number, z: number, text: string, facing?: NoteStandOptions['facing']) {
  p.watch(noteStand(p.kit, p.room, x, z, { text, facing }));
}
