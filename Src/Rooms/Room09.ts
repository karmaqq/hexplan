import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS, QUARANTINE_TIME, quarantine, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, createTheme, createMotes, createUse, type RoomModule, type RoomRuntime } from './RoomKit';

const CONSOLE_ANGLE = (-Math.PI * 2) / 3;
const SCREEN_ANGLE = -Math.PI / 3;
const ZONE_ROOMS = [9, 22, 23];
const EXPOSE_TIME = 5;
const RECOVER_TIME = 2;
const STILL_SPEED = 0.6;
const STILL_DRAIN = 1.8;

function buildQuarantineRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'quarantine');
  const theme = createTheme(kit, room, radius);
  const { hex, ring, at } = theme;
  const red = theme.flat('#ff3b30', 0.15);
  const amber = theme.flat('#ffb020', 0.5);
  const toxic = theme.flat('#b7e63a', 0.6);
  const alert = theme.flat('#b3231c', 0.9);

  const tiles = theme.floor(['#252d3d', '#2b3447', '#222a38']);
  const reach = radius * 0.56;
  theme.corners.forEach((angle, i) => {
    if (i % 3 === 0) theme.pillar(angle, radius * 0.82, red);
    else if (i % 3 === 1) theme.tank(angle, radius * 0.8, toxic);
    else theme.drums(angle, radius * 0.79, amber);
  });
  theme.freeWalls.forEach((angle) => {
    theme.pipes(angle, amber);
    if (Math.abs(Math.cos(angle - CONSOLE_ANGLE) - 1) > 0.01 && Math.abs(Math.cos(angle - SCREEN_ANGLE) - 1) > 0.01) theme.hive(angle, red);
  });

  hex(2.3, 0.1, theme.dark, 0, 0.05, 0);
  hex(1.7, 0.06, theme.steel, 0, 0.12, 0);
  ring(2.3, red, 0, 0.11, 0, undefined, 0.06);
  const core = hex(0.55, 1.1, toxic, 0, 4.1, 0, undefined, 0.3);
  const coreRings = [0.95, 1.35].map((r) => ring(r, red, 0, 4.1, 0));

  const console3d = at(CONSOLE_ANGLE, kit.face);
  hex(0.95, 0.12, theme.dark, 0, 0.06, 0.35, console3d);
  hex(0.55, 1, theme.steel, 0, 0.55, 0.35, console3d, 0.45);
  hex(0.66, 0.14, theme.dark, 0, 1.08, 0.35, console3d);
  ring(0.36, amber, 0, 1.17, 0.45, console3d);
  const signal = beacon(console3d, 0, 2, 0.5, "#ff785c");
  const buttonMat = theme.flat('#ff3b30', 0.2);
  const button = hex(0.2, 0.14, buttonMat, 0, 1.19, 0.45, console3d);
  const cos = Math.cos(CONSOLE_ANGLE);
  const sin = Math.sin(CONSOLE_ANGLE);
  const bx = room.center.x + cos * (kit.face - 0.45);
  const bz = room.center.z + sin * (kit.face - 0.45);
  kit.obstacles.push({ x: bx, z: bz, w: 1.12, d: 0.62, y0: 0, y1: 1.15, rot: console3d.rotation.y });

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const screen = kit.keep(new THREE.MeshBasicMaterial({ map, fog: false, transparent: true }));
  const screenWall = at(SCREEN_ANGLE, kit.face);
  kit.add(new THREE.PlaneGeometry(2.6, 1.3), screen, 0, 2.6, 0.2, screenWall);

  let shown = '';
  const draw = (label: string, color: string) => {
    if (!ctx || shown === label + color) return;
    shown = label + color;
    const shape = () => {
      ctx.beginPath();
      [[70, 8], [442, 8], [504, 128], [442, 248], [70, 248], [8, 128]].forEach(([x, y]) => ctx.lineTo(x, y));
      ctx.closePath();
    };
    ctx.clearRect(0, 0, 512, 256);
    shape();
    ctx.fillStyle = '#0c111b';
    ctx.fill();
    ctx.lineWidth = 10;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${label.length > 3 ? 62 : 140}px "Segoe UI", sans-serif`;
    ctx.fillText(label, 256, 132, 400);
    map.needsUpdate = true;
  };

  const vents = theme.corners.map((a) => [Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68] as const);
  for (const [x, z] of vents) {
    hex(0.5, 0.08, theme.dark, x, 0.04, z);
    ring(0.34, toxic, x, 0.1, z);
  }
  const gas = createMotes(kit, 420, '#b7e63a', 0.3, 0);

  const particles = gas.points.geometry.getAttribute('position');
  const paths = Array.from({ length: particles.count }, (_, i) => ({
    vent: vents[i % vents.length], dx: Math.cos(i * 2.4) * 1.6, dz: Math.sin(i * 2.4) * 1.6,
    height: 0.8 + (i % 7) * 0.28, phase: i * 0.0137,
  }));
  let drift = 0;
  const bar = document.createElement('div');
  bar.className = 'q-timer';
  bar.innerHTML = '<b></b><i></i>';
  const order = document.createElement('div');
  order.className = 'quarantine-order';
  order.setAttribute('role', 'status');
  document.getElementById('app')?.append(bar, order);
  const veil = document.createElement('div');
  veil.className = 'danger-veil';
  document.getElementById('app')?.append(veil);

  const reset = () => {
    quarantine.left = 0;
    quarantine.armed = false;
  };
  let press = -1;
  let beat = 0;
  let pulse = 0;
  let exposure = 0;
  let heart = 0;
  let hiss = 0;
  let time = 0;
  let watched = false;
  const last = new THREE.Vector2();

  const use = createUse(room, cos * (kit.face - 1.3), sin * (kit.face - 1.3), (player) => {
    if (game.openLocks.includes('kasa') || quarantine.left > 0 || press >= 0 || player.usingStation()) return null;
    const powered = game.openLocks.includes('guc');
    return {
      title: 'Karantina düğmesi',
      needs: [{ label: 'Güç', met: powered }],
      run: powered ? () => {
        const x = bx - cos * 0.68 + sin * 0.16;
        const z = bz - sin * 0.68 - cos * 0.16;
        player.station(x, z, x + cos, z + sin, 0.44, () => {
          press = 0;
          player.act('tap');
        });
      } : undefined,
    };
  }, cos * (kit.face - 0.5), sin * (kit.face - 0.5), 1.84);

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: use.prompt,
    update: (dt, _uv, player) => {
      use.follow(player);
      if (press >= 0) {
        if (player.mauled || player.roomId !== room.id) press = -1;
        else {
          press += dt;
          if (press >= 0.44) {
            press = -1;
            quarantine.left = QUARANTINE_TIME;
            beat = QUARANTINE_TIME * 2;
            pulse = 1;
            player.device('alarm', 1);
            player.device('hiss', 1);
          }
        }
      }
      signal(dt, !game.openLocks.includes('kasa') && quarantine.left <= 0 && press < 0 && !player.usingStation());
      time += dt;
      const done = game.openLocks.includes('kasa');
      const zone = ZONE_ROOMS.includes(player.roomId);
      const speed = watched && dt > 0 ? Math.hypot(player.position.x - last.x, player.position.z - last.y) / dt : 9;
      watched = zone;
      last.set(player.position.x, player.position.z);
      const still = zone && speed < STILL_SPEED;

      if (quarantine.left > 0) {
        if (!zone) reset();
        else if (quarantine.armed && player.roomId === 22) {
          reset();
          game.openLocks.push('kasa');
          saveGame();
        } else {
          quarantine.left -= dt * (still ? STILL_DRAIN : 1);
          const next = Math.ceil(quarantine.left);
          const half = next * 2;
          if (half !== beat && next > 0 && next < QUARANTINE_TIME) {
            player.device('alarm', next <= 7 ? 1 : 0.55);
            pulse = 1;
          }
          beat = half;
          if (quarantine.left <= 0) {
            reset();
            if (player.roomId !== 22) player.die('imha');
          }
        }
      }

      const running = quarantine.left > 0;
      bar.classList.toggle('on', running);
      order.classList.toggle('on', running);
      if (running) {
        const ratio = quarantine.left / QUARANTINE_TIME;
        const tone = ratio > 0.55 ? '#46d97a' : ratio > 0.25 ? '#ffc53d' : '#ff4a3d';
        const line = bar.lastElementChild as HTMLElement;
        line.style.transform = 'scaleX(' + ratio + ')';
        line.style.background = tone;
        const seconds = String(Math.ceil(quarantine.left));
        if (bar.firstElementChild!.textContent !== seconds) bar.firstElementChild!.textContent = seconds;
        const text = quarantine.armed
          ? '22. ODAYA GİT'
          : player.roomId === 23 ? 'ŞALTERİ AÇ' : '23. ODAYA GİT';
        if (order.textContent !== text) order.textContent = text;
      }
      const threatened = !done && quarantine.left > 0 && player.roomId === room.id;
      if (!threatened) exposure = 0;
      else exposure = Math.min(1, Math.max(0, exposure + (still ? dt / EXPOSE_TIME : -dt / RECOVER_TIME)));
      if (exposure >= 1) {
        exposure = 0;
        reset();
        player.die('zehir');
      }

      const urgency = running ? 1 - quarantine.left / QUARANTINE_TIME : 0;
      const stress = Math.max(exposure, running ? 0.35 + urgency * 0.65 : 0);
      if (zone && stress > 0.2 && (heart -= dt) <= 0) {
        heart = 1.1 - stress * 0.75;
        player.device('heartbeat', 0.4 + stress * 0.6);
      }
      if (threatened && exposure > 0.25 && (hiss -= dt) <= 0) {
        hiss = 1.2;
        player.device('hiss', exposure);
      }
      pulse = Math.max(0, pulse - dt * 2.5);
      veil.style.opacity = String(Math.min(0.9, pulse * 0.45 + exposure * 0.8));

      if (!kit.group.visible || kit.group.parent?.visible === false) return;
      const blink = Math.sin(time * (3 + stress * 12)) > 0;
      for (const tile of tiles) tile.mesh.material = running && tile.dist > reach * (1 - urgency) && blink ? alert : tile.base;
      red.emissiveIntensity = done ? 0 : 0.2 + stress * 1.6 * Math.abs(Math.sin(time * (2 + stress * 8)));
      core.rotation.y += dt * (0.4 + stress * 6);
      core.scale.setScalar(1 + stress * 0.25 * Math.abs(Math.sin(time * 9)));
      coreRings.forEach((r, i) => (r.rotation.y += dt * (i ? -1 : 1) * (0.3 + stress * 4)));
      gas.material.opacity = done ? 0 : Math.max(0.12, stress * 0.6);
      if (!done) {
        drift += dt * (0.2 + stress * 0.5);
        for (let i = 0; i < paths.length; i++) {
          const p = paths[i];
          const t = (drift + p.phase) % 1;
          const r = 1 - t * stress * 0.7;
          particles.setXYZ(i, p.vent[0] * r + p.dx * t, 0.1 + t * p.height, p.vent[1] * r + p.dz * t);
        }
        particles.needsUpdate = true;
      }

      if (running) draw(String(Math.ceil(quarantine.left)), '#ff5a4f');
      else if (done) draw('KASA AÇIK', '#35d07f');
      else draw(game.openLocks.includes('guc') ? 'DURMA' : 'GÜÇ YOK', game.openLocks.includes('guc') ? '#ffb020' : '#54606e');
      buttonMat.emissiveIntensity = !done && game.openLocks.includes('guc') ? 0.7 + Math.sin(time * 4) * 0.4 : 0.1;
      const pushed = running ? 1 : THREE.MathUtils.smoothstep(press, 0.21, 0.32);
      button.position.y = THREE.MathUtils.damp(button.position.y, 1.19 - pushed * 0.065, 38, dt);
    },
    dispose: () => {
      reset();
      use.dispose();
      veil.remove();
      bar.remove();
      order.remove();
      kit.dispose();
    },
  };
}

export const room09: RoomModule = { id: 9, build: buildQuarantineRoom, always: true };
