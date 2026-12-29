import * as THREE from 'three';
import { CONFIG, type RoomState, ROOM_FOCUS, QUARANTINE_TIME, quarantine, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, createTheme, createMotes, createUse, type RoomModule, type RoomRuntime } from './RoomKit';

const CONSOLE_ANGLE = (-Math.PI * 2) / 3;
const SCREEN_ANGLE = -Math.PI / 3;
const ZONE_ROOMS = [9, 22, 23];
const HOLD = 2.6;
const formatTime = (seconds: number) => {
  const ticks = Math.max(0, Math.ceil(seconds * 100 - 1e-7));
  return Math.floor(ticks / 100) + ',' + String(ticks % 100).padStart(2, '0');
};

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
    else if (i % 3 === 1) {
      const { group } = theme.tank(angle, radius * 0.8, toxic);
      const glass = kit.mat('#95e9ff', 0.15, 0.15);
      Object.assign(glass, { transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
      kit.add(new THREE.CylinderGeometry(0.752, 0.752, 2.1, 32, 1, true), glass, 0, 1.4, 0, group).castShadow = false;
    }
    else theme.drums(angle, radius * 0.79, amber);
  });
  theme.freeWalls.forEach((angle) => {
    theme.pipes(angle, amber);
    if (Math.abs(Math.cos(angle - CONSOLE_ANGLE) - 1) > 0.01 && Math.abs(Math.cos(angle - SCREEN_ANGLE) - 1) > 0.01) theme.hive(angle, red);
  });

  hex(2.3, 0.1, theme.dark, 0, 0.05, 0);
  hex(1.7, 0.06, theme.steel, 0, 0.12, 0);
  ring(2.3, red, 0, 0.11, 0, undefined, 0.06);
  const core = new THREE.Group();
  kit.group.add(core);
  core.position.y = CONFIG.world.wallHeight-0.87;
  hex(0.72,0.18,theme.steel,0,0.51,0,core);
  hex(0.49,0.74,toxic,0,0,0,core,0.32);
  hex(0.54,0.14,theme.dark,0,-0.43,0,core);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    kit.add(new THREE.BoxGeometry(0.06,0.94,0.08),theme.steel,0.51*Math.cos(a),0,0.51*Math.sin(a),core).rotation.y=-a;
  }
  const coreRings = [-0.34,0.34].map(y => ring(0.58,red,0,y,0,core,0.035));

  const console3d = at(CONSOLE_ANGLE, kit.face);
  hex(0.95, 0.12, theme.dark, 0, 0.06, 1.05, console3d);
  hex(0.55, 1, theme.steel, 0, 0.55, 1.05, console3d, 0.45);
  hex(0.66, 0.14, theme.dark, 0, 1.08, 1.05, console3d);
  ring(0.36, amber, 0, 1.17, 1.15, console3d);
  const signal = beacon(console3d, 0, 2, 1.2, "#ff785c");
  const buttonMat = theme.flat('#ff3b30', 0.2);
  const button = hex(0.2, 0.14, buttonMat, 0, 1.19, 1.15, console3d);
  const cos = Math.cos(CONSOLE_ANGLE);
  const sin = Math.sin(CONSOLE_ANGLE);
  const bx = room.center.x + cos * (kit.face - 1.15);
  const bz = room.center.z + sin * (kit.face - 1.15);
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
  bar.setAttribute('role', 'timer');
  bar.innerHTML = '<b></b><i></i>';
  const order = document.createElement('div');
  order.className = 'quarantine-order';
  order.setAttribute('role', 'status');
  document.getElementById('app')?.append(bar, order);
  const veil = document.createElement('div');
  veil.className = 'danger-veil';
  document.getElementById('app')?.append(veil);

  const value = bar.firstElementChild as HTMLElement;
  const line = bar.lastElementChild as HTMLElement;
  value.style.cssText = 'display:inline-block;font-variant-numeric:tabular-nums;min-width:6ch';
  const reset = () => {
    quarantine.left = quarantine.hold = quarantine.result = 0;
    quarantine.armed = false;
    quarantine.impact = -1;
  };
  let press = -1;
  let beat = 0;
  let pulse = 0;
  let time = 0;
  let heart = 0;
  let lastTick = -1;

  const use = createUse(room, cos * (kit.face - 2), sin * (kit.face - 2), (player) => {
    if (game.openLocks.includes('kasa') || quarantine.left > 0 || press >= 0 || player.usingStation()) return null;
    const powered = game.openLocks.includes('guc');
    return {
      title: 'Parkuru başlat',
      run: powered ? () => {
        const x = bx - cos * 0.68 + sin * 0.16;
        const z = bz - sin * 0.68 - cos * 0.16;
        player.station(x, z, x + cos, z + sin, 0.44, () => {
          press = 0;
          player.act('tap');
        });
      } : undefined,
    };
  }, cos * (kit.face - 1.2), sin * (kit.face - 1.2), 1.84);

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: use.prompt,
    update: (dt, _uv, player) => {
      use.follow(player);
      let elapsed = dt;
      if (press >= 0) {
        if (player.mauled || player.roomId !== room.id) press = -1;
        else {
          press += dt;
          if (press >= 0.44) {
            elapsed = press - 0.44;
            press = -1;
            quarantine.left = QUARANTINE_TIME;
            beat = QUARANTINE_TIME;
            heart = 0.65;
            pulse = 1;
            player.device('alarm', 1);
            player.device('hiss', 1);
          }
        }
      }
      signal(dt, !game.openLocks.includes('kasa') && quarantine.left <= 0 && press < 0 && !player.usingStation());
      time += dt;
      if (quarantine.hold > 0) quarantine.hold = Math.max(0, quarantine.hold - dt);
      if (quarantine.left > 0) {
        if (!ZONE_ROOMS.includes(player.roomId) || player.mauled) reset();
        else {
          const stamp = player.roomId === 22 && quarantine.armed && quarantine.impact >= 0;
          quarantine.left -= stamp ? Math.min(elapsed, quarantine.impact) : elapsed;
          quarantine.impact = -1;
          if (quarantine.left <= 1e-9) {
            reset();
            player.device('hiss', 0.9);
            player.die('imha');
          } else if (stamp) {
            quarantine.result = quarantine.left;
            quarantine.left = 0;
            quarantine.armed = false;
            quarantine.hold = HOLD;
            player.collectSeal();
            if (!game.openLocks.includes('kasa')) game.openLocks.push('kasa');
            saveGame();
            player.device('slam', 0.72);
            player.cue('solve');
            heart = 0;
          } else {
            const next = Math.ceil(quarantine.left - 1e-9);
            if (next < beat && next > 0) {
              player.device('alarm', next <= 4 ? 0.72 : 0.42);
              pulse = 1;
              beat = next;
            }
          }
        }
      }
      const running = quarantine.left > 0;
      const done = game.openLocks.includes('kasa');
      const held = quarantine.hold > 0;
      const visible = running || held;
      bar.classList.toggle('on', visible);
      order.classList.toggle('on', visible);
      const ratio = quarantine.left / QUARANTINE_TIME;
      const urgency = running ? 1 - ratio : 0;
      const stress = running ? 0.35 + urgency * 0.65 : 0;
      if (visible) {
        const seconds = held ? quarantine.result : quarantine.left;
        const tick = Math.ceil(seconds * 100 - 1e-7);
        if (lastTick !== tick) {
          value.textContent = '⚠ KARANTİNA · ' + formatTime(seconds);
          lastTick = tick;
        }
        const tone = held ? '#75ffab' : ratio > 0.55 ? '#ffe4ac' : ratio > 0.25 ? '#ffc53d' : '#ff4a3d';
        line.style.transform = 'scaleX(' + (held ? 1 : ratio) + ')';
        line.style.background = value.style.color = tone;
        order.style.color = held ? '#75ffab' : '#ff5353';
        const text = held ? 'GAZ KESİLDİ' : (quarantine.armed
          ? player.roomId === 22 ? quarantine.catching ? 'HAT KAPANIYOR' : 'MÜHRE KOŞ' : '22. ODAYA KOŞ'
          : player.roomId === 23 ? 'ŞALTERİ İNDİR' : '23. ODAYA KOŞ');
        if (order.textContent !== text) order.textContent = text;
        if ((heart -= dt) <= 0) {
          heart = held ? 0.75 : 1.05 - urgency * 0.49;
          player.device('heartbeat', held ? 0.78 : 0.24 + stress * 0.38);
        }
        const phase = 0.75 - heart;
        const bump = (at: number) => Math.exp(-((phase - at) ** 2) * 330);
        value.style.transform = 'scale(' + (held ? 1 + 0.19 * bump(0.05) + 0.11 * bump(0.24) : 1) + ')';
      }
      pulse = Math.max(0, pulse - dt * 2.5);
      veil.style.opacity = String(running ? 0.32 * pulse + urgency * 0.38 : 0);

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
      else draw(game.openLocks.includes('guc') ? 'GAZ · 12 sn' : 'GÜÇ YOK', game.openLocks.includes('guc') ? '#ffb020' : '#54606e');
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
