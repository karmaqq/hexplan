import * as THREE from 'three';
import { noteStand } from './RoomShell';
import { type RoomState, ROOM_FOCUS, game, quarantine, SEAL_SITE as SEAL } from '../Core/World';
import { createRoomKit, createTheme, createMotes, type RoomModule, type RoomRuntime } from './RoomKit';

const CORES: Array<{ title: string; color: string; shape: 'water' | 'sound' | 'light' }> = [
  { title: 'SU', color: '#37c8ff', shape: 'water' },
  { title: 'IŞIK', color: '#ffc83d', shape: 'light' },
  { title: 'SES', color: '#c07bff', shape: 'sound' },
];

function drawCore(core: (typeof CORES)[number]) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const path = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) ctx.lineTo(cx + Math.sin((k * Math.PI) / 3) * r, cy + Math.cos((k * Math.PI) / 3) * r);
      ctx.closePath();
    };
    const cx = w / 2;
    const cy = h / 2;
    path(cx, cy, h / 2 - 6);
    ctx.fillStyle = '#101624';
    ctx.fill();
    ctx.strokeStyle = ctx.fillStyle = core.color;
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.shadowColor = core.color;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    if (core.shape === 'water') {
      for (let row = -1; row <= 1; row++) {
        ctx.beginPath();
        for (let x = -80; x <= 80; x += 8) ctx.lineTo(cx + x, cy - 25 + row * 36 + Math.sin(x / 20) * 11);
        ctx.stroke();
      }
    } else if (core.shape === 'sound') {
      for (let i = 1; i <= 3; i++) {
        path(cx, cy - 22, i * 24);
        ctx.stroke();
      }
    } else {
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.sin(a) * 30, cy - 22 + Math.cos(a) * 30);
        ctx.lineTo(cx + Math.sin(a) * 74, cy - 22 + Math.cos(a) * 74);
        ctx.stroke();
      }
      path(cx, cy - 22, 16);
      ctx.fill();
    }
    ctx.font = '700 38px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(core.title, cx, h - 52);
  };
}

function buildSealArchive(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'seal-archive');
  const theme = createTheme(kit, room, radius);
  const { hex, ring } = theme;
  const gold = theme.flat('#e8b83a', 0.45, 0.5);
  const rose = theme.flat('#ff8a80', 0.8);
  const violet = theme.flat('#8f6bff', 0.5);

  theme.freeWalls.forEach((angle, i) => {
    const core = CORES[i % CORES.length];
    const wall = theme.at(angle, kit.face);
    const art = kit.decal(2.6, 2.6, drawCore(core));
    art.position.set(0, 2.3, 0.12);
    wall.add(art);
    const tint = theme.flat(core.color, 0.9);
    for (const x of [-1.9, 1.9]) {
      hex(0.3, 0.3, theme.dark, x, 0.15, 0.4, wall);
      hex(0.16, 3.4, theme.steel, x, 1.9, 0.4, wall);
      hex(0.26, 0.4, tint, x, 3.8, 0.4, wall, 0.04);
    }
  });
  theme.corners.forEach((angle, i) => {
    if (i % 2 === 0) {
      theme.pillar(angle, radius * 0.82, violet);
      return;
    }
    const stack = theme.at(angle, radius * 0.8);
    for (const [cx, cy] of [[-0.7, 0], [0.7, 0], [0, 1.1], [-0.7, 2.2], [0.7, 2.2]]) {
      hex(0.68, 0.7, theme.steel, cx, 0.68 + cy, 0, stack).rotation.x = Math.PI / 2;
      hex(0.5, 0.08, theme.dark, cx, 0.68 + cy, 0.37, stack).rotation.x = Math.PI / 2;
      for (let k = -1; k <= 1; k++) kit.add(new THREE.BoxGeometry(0.16, 0.5 + (k & 1) * 0.12, 0.12), k ? gold : violet, cx + k * 0.22, 0.62 + cy, 0.4, stack);
    }
    kit.solid(stack.position.x, stack.position.z, 1.8, 1.8, 2.8);
  });

  const dais = new THREE.Group();
  dais.position.set(SEAL.x, 0, SEAL.z);
  kit.group.add(dais);
  hex(1.5, 0.1, theme.dark, 0, 0.05, 0, dais);
  hex(1.1, 0.12, theme.steel, 0, 0.16, 0, dais);
  ring(1.45, gold, 0, 0.11, 0, dais, 0.04);
  const plinth = new THREE.Group();
  dais.add(plinth);
  hex(0.62, 0.2, theme.dark, 0, 0.32, 0, plinth);
  hex(0.4, 0.55, theme.steel, 0, 0.69, 0, plinth, 0.24);
  hex(0.3, 0.14, theme.dark, 0, 1.03, 0, plinth, 0.5);
  hex(0.52, 0.06, gold, 0, 1.13, 0, plinth);
  ring(0.34, rose, 0, 1.18, 0, plinth, 0.025);
  const socket = theme.flat('#ffa551', 1.3);
  ring(0.24, socket, 0, 0.24, 0, dais, 0.022);
  hex(0.15, 0.025, theme.dark, 0, 0.236, 0, dais);
  const halos = [0.62, 0.8, 0.98].map((r, i) => ring(r, i === 1 ? gold : rose, 0, 0.6 + i * 0.6, 0, dais, 0.022));
  const claws = Array.from({ length: 3 }, (_, i) => {
    const claw = new THREE.Group();
    claw.rotation.y = (i * Math.PI * 2) / 3;
    plinth.add(claw);
    kit.add(new THREE.BoxGeometry(0.1, 0.8, 0.14), theme.steel, 0, 0.75, 0.72, claw).rotation.x = -0.25;
    hex(0.11, 0.26, rose, 0, 1.24, 0.58, claw, 0.01);
    return claw;
  });
  const beam = kit.light('#ffd9a0', 0.13);
  const column = kit.add(new THREE.CylinderGeometry(0.42, 0.42, 3.8, 6, 1, true), beam, 0, 3, 0, dais);
  column.castShadow = false;
  beam.side = THREE.DoubleSide;
  const block = { x: room.center.x + SEAL.x, z: room.center.z + SEAL.z, w: 1, d: 1, y0: 0, y1: 1.15 };
  kit.obstacles.push(block);
  const page = noteStand(kit, room, -4.9, -2.1, {
    title: 'Bekçinin üçüncü notu', text: 'Göz gözü görmese bile bu mühür bir anahtar!', mark: 'III',
  });
  const sparks = createMotes(kit, 90, '#ffd9a0', 0.07);

  let time = 0;
  let calm = 0;
  let hum = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: page.prompt,
    update: (dt, _uv, player) => {
      page.follow(player, dt);
      time += dt;
      const taken = game.openLocks.includes('kasa');
      const lower = taken || quarantine.catching;
      calm = THREE.MathUtils.damp(calm, lower ? 1 : 0, 8, dt);
      plinth.scale.y = 1 - calm * 0.995;
      block.y1 = lower ? -1 : 1.15;
      block.y0 = lower ? -2 : 0;
      socket.color.set(taken ? '#78ffad' : '#ffa551');
      socket.emissive.copy(socket.color);
      halos.forEach((halo, i) => {
        halo.rotation.y += dt * (i % 2 ? -0.8 : 0.6) * (1 - calm * 0.85);
        halo.position.y = THREE.MathUtils.lerp(0.6 + i * 0.6 + Math.sin(time * 1.4 + i * 2) * 0.08, 0.2 + i * 0.04, calm);
      });
      claws.forEach((claw, i) => (claw.rotation.y = (i * Math.PI * 2) / 3 + time * 0.25 * (1 - calm)));
      beam.opacity = 0.13 * (1 - calm);
      column.visible = beam.opacity > 0.005;
      rose.emissiveIntensity = (1 - calm) * (0.8 + Math.sin(time * 2.2) * 0.35) + 0.08;
      sparks.material.opacity = 0.8 * (1 - calm);
      sparks.place((i) => {
        const t = (time * 0.18 + i * 0.0517) % 1;
        const a = i * 2.4 + time * 0.3;
        const r = 0.3 + (i % 5) * 0.13;
        return [SEAL.x + Math.cos(a) * r, 0.3 + t * 3, SEAL.z + Math.sin(a) * r];
      });
      if (!taken && player.roomId === room.id && (hum -= dt) <= 0) {
        hum = 4.5;
        player.device('sealHum', 0.7);
      }
    },
    dispose: () => { page.dispose(); kit.dispose(); },
  };
}

export const room22: RoomModule = { id: 22, build: buildSealArchive };
