import * as THREE from 'three';
import { BRIDGE_BAY, CONFIG, MAINTENANCE, POOL_DEPTH, POOL_ROOMS, QUARANTINE_TIME, SEAL_SITE as SEAL, basinExtent, buildWorldState, edgeAllowsPass, game, maintenanceOpening, poolRadius, quarantine, saveGame, type RoomState } from '../Core/World';
import { matchesAction } from '../Player/Controller';
import { createItemModel } from '../Player/Inventory';
import { createKeeper, type KeeperPose } from '../Player/Keeper';
import { tools } from '../Tools';
import { cursorMode, setChestOpen, showNotice } from '../UI/UI';
import { batchDecor, beacon, breakerHandle, createLadder, createMotes, createRoomKit, createTheme, createUse, PLATE_H, PLATE_LIFT, PLATE_W, setZone, ZONE, type Box, type DeviceSound, type RestSpot, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomCore';
import { buildCompressionTank, buildPressurePanel, buildPressureSupport, buildPressureWall, buildReservoir, createKitTracker, cylinder, frame, hose, onWall, PRESSURE_FLUID, quarterTurn, shell, socket, toward, type Kit } from './RoomModels';
import { has, make, noteStand, set } from './RoomGeometry';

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
  const signal = beacon(console3d, 0, 2, 1.2, 'alert');
  const buttonMat = theme.flat('#ff3b30', 0.2);
  const button = hex(0.2, 0.14, buttonMat, 0, 1.19, 1.15, console3d);
  const cos = Math.cos(CONSOLE_ANGLE);
  const sin = Math.sin(CONSOLE_ANGLE);
  const bx = room.center.x + cos * (kit.face - 1.15);
  const bz = room.center.z + sin * (kit.face - 1.15);
  kit.obstacles.push({ x: bx, z: bz, w: 1.12, d: 0.62, y0: 0, y1: 1.15, rot: console3d.rotation.y });
  const exitAngle = room.edgeAngles[room.neighbors.indexOf(23)];
  const exitLead = at(exitAngle, kit.face - 2.6);
  const exitMaterial = theme.flat('#ffb020', 0.6);
  for (const side of [-1, 1]) {
    kit.add(new THREE.BoxGeometry(0.08, 0.025, 1.3), exitMaterial, 0.52 * side, 0.04, 0, exitLead).rotation.y = 0.66 * side;
  }
  exitLead.visible = false;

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
  const count = document.createElement('div');
  count.className = 'quarantine-count';
  count.setAttribute('aria-live', 'polite');
  document.getElementById('app')?.append(bar, order, count);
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
      title: 'Gaz sayacını başlat',
      needs: powered ? undefined : [{ label: 'Basınç hattına güç ver', met: false }],
      run: powered ? () => {
        const x = bx - cos * 0.68 + sin * 0.16;
        const z = bz - sin * 0.68 - cos * 0.16;
        player.station(x, z, x + cos, z + sin, 3, () => {
          press = 0;
          player.act('tap');
        });
      } : undefined,
    };
  }, cos * (kit.face - 1.2), sin * (kit.face - 1.2), 1.47);

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: use.prompt,
    update: (dt, _uv, player) => {
      use.follow(player);
      let elapsed = dt;
      if (press >= 0) {
        if (player.mauled || player.roomId !== room.id) press = -1;
        else {
          press += dt;
          if (press >= 3) {
            elapsed = press - 3;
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
      const digit = press >= 0 ? String(3 - Math.floor(press)) : '';
      if (digit !== count.textContent) {
        count.textContent = digit;
        if (digit) {
          count.animate([{ transform: 'translateX(-50%) scale(1.55)', opacity: 1 },
            { transform: 'translateX(-50%) scale(.78)', opacity: .7 }], { duration: 980, easing: 'ease-out' });
          player.device('alarm', 0.36);
        }
      }
      bar.classList.toggle('on', visible);
      order.classList.toggle('on', visible);
      exitLead.visible = running && !quarantine.armed;
      exitMaterial.emissiveIntensity = running ? 1 + 0.65 * Math.sin(time * 8) ** 2 : 0.65;
      const ratio = quarantine.left / QUARANTINE_TIME;
      const urgency = running ? 1 - ratio : 0;
      const stress = running ? 0.35 + urgency * 0.65 : 0;
      if (visible) {
        const seconds = held ? quarantine.result : quarantine.left;
        const tick = Math.ceil(seconds * 100 - 1e-7);
        if (lastTick !== tick) {
          value.textContent = formatTime(seconds);
          lastTick = tick;
        }
        const tone = held ? '#75ffab' : ratio > 0.55 ? '#ffe4ac' : ratio > 0.25 ? '#ffc53d' : '#ff4a3d';
        line.style.transform = 'scaleX(' + (held ? 1 : ratio) + ')';
        line.style.background = value.style.color = tone;
        order.style.color = held ? '#75ffab' : '#ff5353';
        const text = held ? 'GAZ KESİLDİ' : quarantine.catching ? 'GAZI KES'
          : quarantine.armed ? 'MÜHRÜ KAPAT' : 'ŞALTERİ İNDİR';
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
      else draw(game.openLocks.includes('guc') ? 'HAZIR' : 'GÜÇ YOK', game.openLocks.includes('guc') ? '#ffb020' : '#54606e');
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
      count.remove();
      kit.dispose();
    },
  };
}

const room09: RoomModule = { id: 9, build: buildQuarantineRoom, always: true };

const PANEL_ANGLE = Math.PI / 3;
const LIMIT = 2;
const STILL_SPEED = 0.08;
const INSERT_TIME = 1.5;
const PRESSURE_LEVER_TIME = 1.4;
const STAND = 0.95;
const LEVER_DOWN = 2.4;
const LEVER_UP = 0.5;

function buildPressureRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'pressure-panel');
  const theme = createTheme(kit, room, radius);
  const { hex, ring } = theme;
  const cos = Math.cos(PANEL_ANGLE);
  const sin = Math.sin(PANEL_ANGLE);
  const amber = theme.flat('#ffb020', 0.55);
  const red = theme.flat('#ff4a3d', 0.4);
  const steam = theme.flat('#ff8a3d', 0.4);
  const models = kit.keep(createKitTracker());
  for (const angle of room.edgeAngles) {
    buildPressureWall(models, theme.at(angle, kit.face), kit.face, CONFIG.world.wallHeight);
  }
  const green = theme.flat('#35d07f', 0.05);

  const tiles = theme.floor(['#212d39', '#2b3742', '#202a34'], 0.56, 1);
  const heat = theme.flat('#842c22', 0.35);
  const hotEdge = theme.flat('#f7602a', 0.72);
  const window = kit.mat('#b5efff', 0.08, 0.12);
  Object.assign(window, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const reservoirs = theme.corners.flatMap((angle, i) => {
    const reach = radius * (i % 2 ? 0.8 : 0.82);
    const bank = theme.at(angle, reach);
    if (i % 2) {
      kit.solid(bank.position.x, bank.position.z, 1.3, 1.3, 2.7);
      return [buildReservoir(models, bank, steam, window, reach)];
    }
    kit.solid(bank.position.x, bank.position.z, 1.1, 1.1, 3.5);
    buildPressureSupport(models, bank);
    return [];
  });
  const reservoirDrop = PRESSURE_FLUID.rise * (PRESSURE_FLUID.chamberRadius / PRESSURE_FLUID.reservoirRadius) ** 2
    / reservoirs.length;

  const panel = theme.at(PANEL_ANGLE, kit.face);
  const { socketFace, socketGlow, pivot, lamps, gauge } = buildPressurePanel(models, panel);
  const alertRed = new THREE.Color('#ff271c');
  const fuse = createItemModel('fuse');
  fuse.rotation.y = Math.PI / 2;
  fuse.scale.setScalar(1.5);
  panel.add(fuse);
  kit.obstacles.push({
    x:room.center.x+cos*(kit.face-0.14),z:room.center.z+sin*(kit.face-0.14),
    w:4.56,d:0.52,y0:0,y1:2.74,rot:Math.PI/2-PANEL_ANGLE,
  });

  const press = new THREE.Group();
  const tank = new THREE.Group();
  kit.group.add(press, tank);
  kit.solid(0, 0, 1.88, 1.88, 2.3);
  const glass = kit.mat('#95e9ff', 0.15, 0.15);
  Object.assign(glass, { transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  const fluid = buildCompressionTank(models, kit.group, tank, press, glass, steam, red, CONFIG.world.wallHeight);
  const fracture = kit.light('#ecffff');
  const cracks = new THREE.Group();
  tank.add(cracks);
  const shards = Array.from({length: 48}, (_, i) => {
    const a = i * 2.4;
    const y = 0.25 + (i % 8) * 0.24;
    const line = kit.add(new THREE.BoxGeometry(0.014,0.32,0.014),fracture,0.9*Math.cos(a),y,0.9*Math.sin(a),cracks);
    line.rotation.set(0, Math.PI/2-a, i%2 ? 0.56 : -0.56,'YXZ');
    const shard = kit.add(new THREE.TetrahedronGeometry(0.145), glass, 0,0,0);
    shard.scale.set(0.72,1.2,0.12);
    return {shard,a,y};
  });
  const shock = kit.add(new THREE.RingGeometry(0.95,1,64).rotateX(-Math.PI/2),fracture,0,0.16,0);
  let hit = 0;
  ring(1.9, amber, 0, 0.04, 0, undefined, 0.06);
  const stripe = kit.keep(new THREE.ShaderMaterial({
    uniforms: { lightColor: { value: new THREE.Color('#e8963f') }, darkColor: { value: new THREE.Color('#1c1517') } },
    vertexShader: `
      varying vec2 floorPoint;
      void main() {
        floorPoint = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 floorPoint;
      uniform vec3 lightColor;
      uniform vec3 darkColor;
      void main() {
        float stripes = step(.48, fract((floorPoint.x + floorPoint.y) * 1.9));
        gl_FragColor = vec4(mix(darkColor, lightColor, stripes), 1.);
        #include <colorspace_fragment>
      }
    `,
  }));
  const floorStripe = kit.add(new THREE.RingGeometry(6.99, 7.49, 96).rotateX(-Math.PI / 2), stripe, 0, 0.062, 0);
  floorStripe.castShadow = false;
  const plate = theme.flat('#3b3240', 0);
  hex(1.75, 0.03, plate, 0, 0.015, 0);
  const vapor = createMotes(kit, 260, '#d6dbe6', 0.22, 0);
  const mist = document.createElement('canvas');
  mist.width = mist.height = 64;
  const paint = mist.getContext('2d');
  if (paint) {
    const gradient = paint.createRadialGradient(32,32,0,32,32,32);
    gradient.addColorStop(0,'#ffffffbd');
    gradient.addColorStop(1,'#ffffff00');
    paint.fillStyle = gradient;
    paint.fillRect(0,0,64,64);
    vapor.material.map = kit.keep(new THREE.CanvasTexture(mist));
  }

  const spot = (x: number) => {
    const tx = Math.cos(PANEL_ANGLE);
    const tz = Math.sin(PANEL_ANGLE);
    const depth = kit.face - STAND;
    const stand = [room.center.x + tx * depth - tz * x, room.center.z + tz * depth + tx * x] as const;
    return { x: stand[0], z: stand[1], faceX: stand[0] + tx, faceZ: stand[1] + tz };
  };

  const above = (x: number) => {
    const depth = kit.face - 0.5;
    return new THREE.Vector3(room.center.x + cos * depth - sin * x, 1.22, room.center.z + sin * depth + cos * x);
  };
  const socketSign = above(-1);
  const leverSign = above(1);

  let inserting = -1;
  let throwing = -1;
  let held = false;
  let busy: RoomPlayerState | null = null;

  const fuseSignal = beacon(panel, -1, 1.755, 0.49, 'use', 0.65);
  const leverSignal = beacon(panel, 1, 1.43, 0.65, 'use', 0.85);
  const use = createUse(room, cos * (kit.face - 1), sin * (kit.face - 1), (player) => {
    if (game.openLocks.includes('guc') || player.usingStation() || inserting >= 0 || throwing >= 0) return null;
    if (!game.fuseIn) {
      const slot = game.slots.indexOf('fuse');
      return {
        title: 'Sigorta yuvası',
        needs: [{ label: 'Sigorta', have: slot >= 0 ? 1 : 0, need: 1, met: slot >= 0 }],
        run: slot < 0 ? undefined : () => {
          const s = spot(-1);
          player.station(s.x, s.z, s.faceX, s.faceZ, INSERT_TIME, () => {
            const index = game.slots.indexOf('fuse');
            if (index < 0) return;
            game.slots[index] = null;
            game.fuseIn = true;
            inserting = 0;
            held = true;
            busy = player;
            const prop = createItemModel('fuse');
            prop.scale.setScalar(1.5);
            player.hold(prop);
            player.act('insert');
            saveGame();
          });
        },
      };
    }
    return {
      title: 'Şalteri kaldır',
      run: () => {
        const s = spot(1);
        player.station(s.x, s.z, s.faceX, s.faceZ, PRESSURE_LEVER_TIME, () => {
          throwing = 0;
          busy = player;
          player.act('lever');
          player.device('breaker', 1);
        });
      },
    };
  }, cos * (kit.face - 0.3), sin * (kit.face - 0.3));

  const timer = document.createElement('div');
  timer.className = 'hud-card';
  timer.style.cssText = 'position:absolute;left:50%;top:12%;transform:translateX(-50%);display:none;padding:10px 18px;background:#180e17ee;text-align:center;min-width:95px;pointer-events:none;border:1px solid currentColor';
  const digits = document.createElement('b');
  digits.style.cssText = 'display:block;font:700 29px monospace';
  const bar = document.createElement('div');
  bar.style.cssText = 'height:5px;background:currentColor;transform-origin:left;margin-top:7px';
  timer.append(digits, bar);
  const veil = document.createElement('div');
  veil.className = 'danger-veil';
  veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:none';
  document.getElementById('app')?.append(veil);
  document.getElementById('app')?.append(timer);
  const last = new THREE.Vector3();
  let stillTime = 0;
  let pressure = 0;
  let inside = false;
  let time = 0;
  let beat = 0;
  let transfer = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: () => {
      const shown = use.prompt();
      return shown && { ...shown, at: game.fuseIn ? leverSign : socketSign };
    },
    update: (dt, _uv, player) => {
      use.follow(player);
      time += dt;
      let powered = game.openLocks.includes('guc');
      const here = player.roomId === room.id;
      const free = here && !player.mauled && !hit && !powered && !player.usingStation() && inserting < 0 && throwing < 0;
      const moving = inside && player.position.distanceToSquared(last) > (STILL_SPEED * dt) ** 2;
      last.copy(player.position);
      inside = here;
      stillTime = free && !moving ? stillTime + dt : 0;
      pressure = Math.min(1, stillTime / LIMIT);
      hit = here && !powered ? Math.max(0,hit-dt) : 0;
      if (stillTime >= LIMIT - 1e-8) {
        hit = 2.55;
        player.device('glassCrack', 1);
        player.device('clank', 1);
        player.device('slam', 1);
        player.die('basinc');
        inside = false;
        stillTime = pressure = 0;
      }
      timer.style.display = pressure > 0 ? 'block' : 'none';
      veil.style.opacity = String(pressure);
      if (pressure > 0) {
        veil.style.background = 'radial-gradient(ellipse at center, transparent '+(88-70*pressure)+'%, #cb0515e6 100%)';
        digits.textContent = (Math.ceil((LIMIT - stillTime) * 10) / 10).toFixed(1).replace('.', ',') + ' sn';
        timer.style.color = pressure > 2/3 ? '#ff5648' : pressure > 1/3 ? '#ff9a35' : '#4aff9c';
        bar.style.transform = 'scaleX(' + (1-pressure) + ')';
      }
      const stage = pressure > 0 ? 1 + Math.floor(pressure * 4) : 0;
      if (stage > beat) {
        player.device(stage === 1 ? 'hiss' : 'creak', 0.28 + pressure * 0.68);
        if (stage >= 3) player.device('heartbeat', pressure);
      }
      beat = stage;

      let slide = 0;
      if (inserting >= 0) {
        inserting += dt;
        if (held && inserting > 0.55) {
          held = false;
          busy?.hold(null);
          player.device('fuseIn', 1);
        }
        slide = 1 - THREE.MathUtils.smoothstep(inserting, 0.55, 0.9);
        if (inserting > INSERT_TIME) inserting = -1;
      }
      fuse.visible = game.fuseIn && !held;
      fuse.position.set(-1, 1.2, 0.36 + slide * 0.22);
      const pulse = 0.5 + 0.5 * Math.sin(time * 7);
      socketFace.color.set(powered ? '#68ff95' : '#596772');
      socketFace.emissive.copy(socketFace.color);
      if (powered) socketGlow.color.set('#68ff95');
      else socketGlow.color.copy(theme.dark.color).lerp(alertRed, pulse);
      socketGlow.emissive.copy(socketGlow.color);

      let lift = powered ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        lift = THREE.MathUtils.smoothstep(throwing / PRESSURE_LEVER_TIME, 0.3, 0.7);
        if (!powered && throwing > PRESSURE_LEVER_TIME * 0.7) {
          game.openLocks.push('guc');
          powered = true;
          player.device('powerUp', 1);
          player.device('spark', 0.8);
          player.cue('solve');
          saveGame();
        }
        if (throwing > PRESSURE_LEVER_TIME) throwing = -1;
      }
      pivot.rotation.x = THREE.MathUtils.lerp(LEVER_DOWN, LEVER_UP, lift);

      const guide = here && !powered && !player.mauled && !player.usingStation() && throwing < 0;
      fuseSignal(dt, guide && !game.fuseIn);
      leverSignal(dt, guide && game.fuseIn && inserting < 0);
      lamps.forEach((lamp, i) => {
        const armed = game.fuseIn && !held;
        lamp.color.set(powered || (armed && i === 0) ? '#68ff95' : armed ? '#ffcf32' : '#ff241a');
        if (!armed && !powered) lamp.color.multiplyScalar(0.05 + 0.95 * pulse);
        lamp.emissive.copy(lamp.color);
        lamp.emissiveIntensity = armed || powered ? 1.35 : pulse;
      });
      const level = pressure;
      gauge.forEach((material, i) => {
        const lit = powered || i < Math.ceil(level * gauge.length);
        material.color.set(powered || i < 3 ? '#68ff95' : i < 6 ? '#ffb020' : '#ff4a3d');
        material.emissive.copy(material.color);
        material.emissiveIntensity = lit ? 1.5 : 0.05;
        if (!lit) material.color.set('#222a38');
      });
      green.emissiveIntensity = powered ? 1 : 0.05;

      const shake = here && pressure > 0.5 ? (Math.random() - 0.5) * pressure * 0.06 : 0;
      const age = hit ? 2.55 - hit : -1;
      const broken = age >= 0.16;
      if (broken && age - dt < 0.16) {
        player.device('shatter', 1);
        player.device('hiss', 1);
      }
      tank.visible = !broken;
      cracks.visible = age >= 0;
      cracks.scale.y = THREE.MathUtils.smoothstep(age,0,0.14);
      const target = hit ? 1 : pressure;
      transfer = Math.max(target, THREE.MathUtils.damp(transfer, target, 7, dt));
      fluid.scale.y = 0.12 + transfer * PRESSURE_FLUID.rise;
      fluid.position.y = 0.16 + fluid.scale.y/2;
      for (const fill of reservoirs) {
        fill.scale.y = PRESSURE_FLUID.reserve + (1 - transfer) * reservoirDrop;
        fill.position.y = 0.35 + fill.scale.y / 2;
      }
      press.position.set(shake, hit ? 2.42 - 2.05*THREE.MathUtils.smoothstep(age,0.1,0.25) : 3.85 - pressure*1.43,-shake);
      const blast = Math.max(0,age-0.16);
      shock.visible = broken && blast < 0.46;
      shock.scale.setScalar(1+blast*23);
      for (const {shard,a,y} of shards) {
        shard.visible = broken;
        if (!broken) continue;
        const t = Math.min(blast, 0.86);
        const r = 0.89 + t * (2+y);
        shard.position.set(r*Math.cos(a),Math.max(0.07,y + 2*t - 8*t*t),r*Math.sin(a));
        shard.rotation.set(t*12+a,t*7,a);
      }
      const front = radius * 0.56 * (1 - pressure);
      for (const tile of tiles) {
        const hot = pressure > 0 && tile.dist > front;
        tile.mesh.material = hot ? (tile.dist < front + 0.78 ? hotEdge : heat) : tile.base;
        tile.mesh.position.y = 0.006 + (here && pressure > 0.4 ? Math.max(0, Math.sin(time * 18 + tile.dist * 3)) * pressure * 0.03 : 0);
      }
      steam.color.set(powered ? '#35d07f' : pressure > 0.65 ? '#ff3b30' : '#ff9d35');
      steam.emissive.copy(steam.color);
      steam.emissiveIntensity = 0.32 + pressure;
      plate.emissive.set(powered ? '#35d07f' : '#ff3b30');
      plate.emissiveIntensity = powered ? 0.4 : pressure * (0.6 + Math.sin(time * (4 + pressure * 14)) * 0.4);
      vapor.material.opacity = powered ? 0 : broken ? Math.min(0.86,hit) : pressure * 0.7;
      vapor.material.size = broken ? 1.6 : 0.22;
      vapor.place((i) => {
        const a = theme.corners[i % theme.corners.length];
        const t = (time * 0.7 + i * 0.0191) % 1;
        if (broken) {
          const angle = i * 2.4;
          const r = Math.min(radius * 0.86,blast * 25) * Math.sqrt((i+1)/260);
          return [Math.cos(angle)*r, 0.24+t*4.1, Math.sin(angle)*r];
        }
        const r = radius * 0.72 - t * 2.4;
        return [Math.cos(a) * r + Math.sin(i * 7.1) * t, 0.3 + t * 2.2 + (i % 5) * 0.1, Math.sin(a) * r + Math.cos(i * 5.3) * t];
      });
    },
    dispose: () => {
      veil.remove();
      timer.remove();
      use.dispose();
      kit.dispose();
    },
  };
}

const room10: RoomModule = { id: 10, always: true, build: buildPressureRoom };

const pages = [
  {
    title: 'Gölgenin hafızası',
    mark: 'I',
    line: 'İNSANIN EN İYİ DOSTU KENDİSİDİR. EVET KENDİSİ.',
    ink: 'Ben levhadan ayrıldım. Bir nefes sonra gölgem hâlâ oradaydı.',
    art: '<ellipse cx="159" cy="138" rx="95" ry="12"/><path d="M105 131l15-50 14 50m-13-49V52m-25 23 25-21 28 24"/><circle cx="121" cy="36" r="13"/><g opacity=".5" transform="translate(95 7) skewX(-13)"><path d="M105 131l15-50 14 50m-13-49V52m-25 23 25-21 28 24"/><circle cx="121" cy="36" r="13"/></g>',
  },
  {
    title: 'Üç eksik işaret',
    mark: 'II',
    line: 'S · S · I    /    III · I · II',
    ink: 'Biri sustuğunda, biri çekildiğinde, biri kırıldığında… Üçü de aynı yuvayı hatırlıyor.',
    art: '<path d="M18 80h12l4-26 9 51 8-80 7 103 10-69 7 22h21M159 19Q90 118 159 128Q228 118 159 19ZM139 96q5 15 18 16M218 121l33-76 42 76zM200 76h37l34 9 33-27M267 91l37 9m-42-4 35 35"/><path stroke-dasharray="3 5" d="M28 139Q135 115 284 145M25 30L290 19"/>',
  },
  {
    title: 'Tutulma',
    mark: 'III',
    line: 'DÜNYA   ·   GÜNEŞ   ·   AY',
    ink: 'İki ışın aynı göğe düştüğünde, üçünün arasında sakladığımız şey yeniden parlayacak.',
    art: '<path stroke-dasharray="4 5" d="M53 126L160 24 267 126ZM53 126L160 92 267 126M160 92V24"/><circle cx="53" cy="126" r="22" fill="#59888a"/><path d="M36 116l16 3 8 10-9 15m16-32-6 10 12 5"/><circle cx="160" cy="24" r="17" fill="#dfa22f"/><path d="M245 110a23 23 0 1 0 36 22q-29 3-36-22Z" fill="#dfd5bb"/><circle cx="160" cy="92" r="30" stroke="#bf731b"/><path fill="#ffcf57" d="M139 79h42l-21 34Z"/><path d="M148 85h24l-12 18Z"/>',
  },
];

const room11 = make(11, '#97634c', p => {
  const {kit,theme}=p;
  const gold=kit.mat('#cb975b',0.3,0.56,0.16);
  const leather=kit.mat('#6f2824');
  const paper=kit.mat('#ffe3a7',0.8,0,0.36);
  const source=new THREE.Group();
  const cube=new THREE.BoxGeometry(1,1,1);
  const box=(mat: THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,parent=source)=>{
    const m=kit.add(cube,mat,x,y,z,parent);
    m.scale.set(w,h,d);
    return m;
  };
  theme.hex(0.73,0.17,theme.dark,0,0.085,0);
  theme.hex(0.42,0.95,theme.steel,0,0.53,0,undefined,0.31);
  for(const y of [0.18,0.87,0.98]) theme.ring(0.43,gold,0,y,0);
  kit.solid(0,0,1.3,0.86,1.18);
  const book=new THREE.Group();
  const floating=new THREE.Group();
  floating.rotation.y=Math.PI;
  kit.group.add(floating);
  book.rotation.x=0.26;
  book.scale.setScalar(0.84);
  let phase=0;
  floating.position.y=1.55;
  p.tick(dt=>{
    phase+=dt*1.65;
    floating.position.y=1.55+0.105*Math.sin(phase);
  });
  box(gold,0,0,0,1.42,0.07,0.92,book);
  for(const side of [-1,1]){
    const leaf=new THREE.Group();
    book.add(leaf);
    leaf.rotation.z=side*0.13;
    box(leather,side*0.32,0.06,0,0.65,0.06,0.84,leaf);
    box(paper,side*0.32,0.135,0,0.58,0.095,0.76,leaf);
    for(let j=0;j<9;j++) box(j?theme.dark:leather,side*0.32,0.187,-0.28+j*0.067,j%3?0.44:0.3,0.007,0.014,leaf);
    for(const z of [-0.39,0.39]) box(gold,side*0.61,0.096,z,0.09,0.018,0.07,leaf);
  }
  box(leather,0,0.21,0.11,0.047,0.014,0.96,book);
  for(const a of theme.freeWalls){
    const rack=new THREE.Group();
    rack.rotation.y=-Math.PI/2-a;
    rack.position.set(Math.cos(a)*(kit.face-0.5),0,Math.sin(a)*(kit.face-0.5));
    source.add(rack);
    kit.obstacles.push({x:p.room.center.x+rack.position.x,z:p.room.center.z+rack.position.z,w:5,d:0.7,y0:0,y1:3.2,rot:rack.rotation.y});
    for(const x of [-2.45,0,2.45]) box(theme.dark,x,1.56,0,0.08,3.12,0.63,rack);
    for(let i=0;i<5;i++){
      box(gold,0,0.12+i*0.72,0,5,0.07,0.61,rack);
      for(let j=-13;j<=13 && i<4;j++){
        if(!j || (i+j)%7===0) continue;
        const h=0.37+0.21*Math.abs(Math.sin(j*17+i));
        box((j+i)%3?leather:theme.steel,j*0.176,0.16+i*0.72+h/2,0,0.157,h,0.47,rack);
      }
    }
  }
  kit.keep(batchDecor(floating,book,new Set([leather])));
  kit.keep(batchDecor(kit.group,source,new Set()));
  const dialog=document.createElement('dialog');
  p.overlay('archive-reader').append(dialog);
  dialog.setAttribute('aria-label','Kadim kitap');
  dialog.innerHTML=`<article></article><button class="archive-prev" aria-label="Önceki sayfa">&lt;</button><button class="archive-next" aria-label="Sonraki sayfa">&gt;</button><button aria-label="Kapat">×</button>`;
  const [prev,next,close]=Array.from(dialog.querySelectorAll('button'));
  let page=0;
  const render=(n:number)=>{
    page=THREE.MathUtils.clamp(n,0,2);
    const data=pages[page];
    prev.disabled=page===0;
    next.disabled=page===2;
    const article=dialog.querySelector('article')!;
    article.innerHTML=`<small></small><h2></h2><svg viewBox="0 0 320 160" stroke="#5f3c29" stroke-width="2.4" stroke-linecap="round" fill="none">${data.art}</svg><div></div><p></p>`;
    article.querySelector('small')!.textContent=`✧　${data.mark}　✧`;
    article.querySelector('h2')!.textContent=data.title;
    article.querySelector('div')!.textContent=data.line;
    article.querySelector('p')!.textContent=data.ink;
  };
  prev.onclick=()=>render(page-1);
  next.onclick=()=>render(page+1);
  close.onclick=()=>dialog.close();
  dialog.onclose=()=>setChestOpen(false);
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='ArrowRight') next.click();
    if(e.key==='ArrowLeft') prev.click();
    if(matchesAction(e, 'interact') && !e.repeat) dialog.close();
  };
  kit.keep({dispose:()=>{if(dialog.open){dialog.close();setChestOpen(false);}}});
  p.watch(createUse(p.room,0,0,player=>cursorMode()!=='play'?null:{
    title:'Kadim kitabı oku',
    run:()=>{player.device('creak',0.36);setChestOpen(true);render(0);dialog.showModal();close.focus();},
  }));
});

const BREAK_AT = 0.75;
const STONE_H = 0.3;
const HUB_FACE = 1.25;
const HUB_TOP = 0.04;
const STEPS = [[6.5,3.75,2,2],[0,6.75,8.4,2],[-5.15,3.12,2,1.88],[-7,0,2,2],[-6,-3.65,2,2]];
const RAIL_H = 1.6;
const ARM_W = 1.3;
const SWITCH_ANGLE = (Math.PI * 2) / 3;
const VALVE_ANGLE = Math.PI / 3;
const ACID_Y = -0.45;
const MELT_TIME = 3.8;
const LEVER_TIME = 1.4;
const TURN_TIME = 2.6;
const TURN_SOUND = 3.1;
const HINT_TIME = 7;

const DIG_TIME = 3;
const drainedAll = () => game.openLocks.includes('drain');

export function routeHeight(room: RoomState, _x: number, _z: number): number {
  return POOL_ROOMS.includes(room.id) ? 0.07 : 0.04;
}

const polar = (r: number, deg: number) => new THREE.Vector2(Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r);

function bridgePaths(room: RoomState): Array<{ points: THREE.Vector2[]; width: number }> {
  const reach = poolRadius(CONFIG.world.hexRadius) + 0.4;
  const center = new THREE.Vector2();
  const arms = room.edgeAngles
    .filter((_, k) => room.neighbors[k] !== null && edgeAllowsPass(room.edges[k]))
    .map((a) => ({ points: [center, new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(reach)], width: ARM_W }));
  return [...arms,
    { points: [center, polar(2.1, 120)], width: 1.4 },
    { points: [polar(5.1, 120), polar(reach, 120)], width: 1.4 },
  ];
}

export function poolStones(room: RoomState): THREE.Vector2[] {
  if (room.id === 23) {
    return bridgePaths(room).flatMap(({ points }) =>
      points.slice(1).flatMap((to, i) => [0.25, 0.5, 0.75, 1].map((t) => points[i].clone().lerp(to, t))));
  }
  const stones = [new THREE.Vector2()];
  room.edgeAngles.forEach((a,i)=>{
    if(room.neighbors[i]!==null && edgeAllowsPass(room.edges[i]))
      for(const r of [2,3.8,5.35]) stones.push(new THREE.Vector2(Math.cos(a)*r,Math.sin(a)*r));
  });
  return stones;
}

export function cacheSpot(room: RoomState) {
  const way=room.edgeAngles.find((_,i)=>room.neighbors[i]===null || !edgeAllowsPass(room.edges[i])) ?? 0;
  return {x:Math.cos(way+Math.PI/7)*5.2,z:Math.sin(way+Math.PI/7)*5.2};
}

function buildPiranhaPool(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = `piranha-pool-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  const pool = radius * Math.cos(Math.PI/6);

  const waterGeo = new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#14606e', roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = 0.09;
  const stoneMat = new THREE.MeshStandardMaterial({color:'#8d5f37', roughness:0.95});
  group.add(water);

  const wallGeo = new THREE.CylinderGeometry(radius - 0.065, radius - 0.065, POOL_DEPTH, 6, 1, true).translate(0, -POOL_DEPTH / 2, 0);
  const bottomGeo = new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2).translate(0, -POOL_DEPTH, 0);
  const pitMat = new THREE.MeshStandardMaterial({ color:'#584942',emissive:'#422e20',emissiveIntensity:0.42,roughness:1, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshStandardMaterial({ color: '#8fa58a', roughness: 1, side: THREE.DoubleSide });
  const wet = floorMat.color.clone();
  floorMat.emissive.set('#9a7643');
  const sand = new THREE.Color('#e3c48a');
  group.add(new THREE.Mesh(wallGeo, pitMat), new THREE.Mesh(bottomGeo, floorMat));

  const drops = Array.from({ length: 80 }, () => new THREE.Vector3());
  const splashGeo = new THREE.BufferGeometry().setFromPoints(drops);
  const splashMat = new THREE.PointsMaterial({ color: '#d8f6ff', size: 0.11, transparent: true, depthWrite: false });
  const splash = new THREE.Points(splashGeo, splashMat);
  splash.visible = false;
  splash.frustumCulled = false;
  group.add(splash);

  const obstacles: Box[] = [];
  const height = STONE_H + POOL_DEPTH;
  const slab = new THREE.BoxGeometry(1, 1, 1);
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a15c', roughness: 0.9 });
  const amber = new THREE.MeshBasicMaterial({ color: '#e6d2a2' });
  function block(parent: THREE.Object3D, m: THREE.Material, x: number,y: number,z: number,w: number,h: number,d: number) {
    const mesh = new THREE.Mesh(slab, m);
    mesh.scale.set(w,h,d);
    mesh.position.set(x,y,z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function bounds(x: number,z: number,w: number,d: number,rot: number,y1: number) {
    const box = { x: room.center.x+x, z: room.center.z+z,w,d,rot,y0:-POOL_DEPTH,y1 };
    obstacles.push(box);
    return box;
  }
  const stones = STEPS.map(([x,z,w,d]) => {
    const mesh = new THREE.Group();
    mesh.position.set(x,0,z);
    group.add(mesh);
    for (let px = -w/2+0.12; px < w/2-0.1; px += 0.42) block(mesh,stoneMat,px+0.08,-0.07,0,0.37,0.14,d);
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      block(mesh,brass,sx*(w/2-0.14),-height/2-0.16,sz*(d/2-0.14),0.16,height,0.16);
      block(mesh,amber,sx*(w/2-0.14),-0.26,sz*(d/2-0.14),0.2,0.09,0.2);
    }
    for (const sz of [-1,1]) block(mesh,brass,0,-1,sz*(d/2-0.14),w,0.09,0.09).rotation.z = sz*0.55*Math.min(1,2/w);
    for (const side of [-1,1]) {
      block(mesh,brass,0,-0.1,side*(d/2+0.017),w,0.19,0.025);
    }
    return {mesh,box:bounds(x,z,w,d,0,STONE_H)};
  });
  const pump = new THREE.Group();
  group.add(pump);
  const clearance = STONE_H + 1.52;
  pump.position.set(0,clearance,6.75);
  const pumpBox = bounds(0,6.75,1.36,3,0,CONFIG.world.wallHeight);
  block(pump,stoneMat,0,2,0,1.36,4,3);
  block(pump,brass,0,0.12,0,1.4,0.24,3.02);
  for(const side of [-1,1]) {
    for(let i=-4;i<=4;i++) block(pump,amber,side*0.704,0.12,i*0.32,0.015,0.24,0.12).rotation.x=0.5;
    for(const sign of [-1,1]) block(pump,amber,side*0.69,0.56,sign*0.18,0.02,0.09,0.46).rotation.x=-sign*0.6;
  }
  const arms:number[]=[];
  const deckSource=new THREE.Group();
  const weathered = new THREE.MeshStandardMaterial({color:'#705039', roughness:0.86});
  const iron = new THREE.MeshStandardMaterial({color:'#385052', roughness:0.53, metalness:0.58});
  let bridge!:Box;
  room.edgeAngles.forEach((a,i)=>{
    const id=room.neighbors[i];
    if(id===null || !edgeAllowsPass(room.edges[i])) return;
    arms.push(a);
    const c=Math.cos(a),s=Math.sin(a);
    const axis=new THREE.Group();
    axis.rotation.y=-a;
    deckSource.add(axis);
    const solid=(r:number,side:number,w:number,d:number,base:number,top:number)=>{
      const b=bounds(c*r-s*side,s*r+c*side,w,d,-a,top);
      b.y0=base;
      return b;
    };
    const strip=(start:number,end:number,width:number,mat:THREE.Material,top:number)=>{
      const len=end-start;
      const boards=Math.ceil(len/0.42), step=len/boards;
      for (let n = 0; n < boards; n++) {
        const at = start + (n + 0.5) * step;
        const wood = mat === stoneMat && (n + i) % 4 === 1 ? weathered : mat;
        block(axis, wood, at, top - 0.07, 0, step - 0.012, 0.14, width);
        for (const sign of [-1, 1]) {
          const side = sign * (width / 2 - 0.14);
          block(axis, iron, at, top + 0.002, side, 0.052, 0.006, 0.052);
        }
      }
      solid((start+end)/2,0,len,width,top-0.14,top);
      const pairs=Math.max(1,Math.ceil(len/2));
      for(let n=0;n<pairs;n++) for(const sign of [-1,1]){
        const at=start+(n+0.5)*len/pairs;
        const side=sign*(width/2-0.1);
        const h=POOL_DEPTH+top-0.165;
        block(axis,brass,at,h/2-POOL_DEPTH,side,0.14,h,0.14);
        block(axis,amber,at,top-0.26,side,0.16,0.07,0.16);
        solid(at,side,0.14,0.14,-POOL_DEPTH,top-0.14);
      }
    };
    const dock=id===29, lip=pool-BRIDGE_BAY.landing;
    const end=dock?lip-BRIDGE_BAY.length:lip;
    strip(HUB_FACE,end,1.52,stoneMat,HUB_TOP);
    strip(lip,pool,2.55,brass,0.036);
    if(!dock) return;
    const mid=(lip+end)/2;
    bridge=solid(mid,0,BRIDGE_BAY.length,1.5,-POOL_DEPTH,-POOL_DEPTH);
    const clearance=1.56;
    const beamHeight=CONFIG.world.wallHeight-clearance;
    block(axis,stoneMat,mid,clearance+beamHeight/2,0,1.46,beamHeight,3.04);
    solid(mid,0,1.46,3.04,clearance,CONFIG.world.wallHeight);
    for(const side of [-1,1]){
      block(axis,brass,mid+side*0.74,clearance+0.13,0,0.035,0.26,3.05);
      for(let k=-4;k<=4;k++)
        block(axis,amber,mid+side*0.765,clearance+0.13,k*0.32,0.024,0.19,0.095).rotation.x=0.48;
    }
  });
  const deckBatch=batchDecor(group,deckSource,new Set([stoneMat,brass,weathered]));
  const free = room.edgeAngles.filter((_, i) => room.neighbors[i] === null || !edgeAllowsPass(room.edges[i]));
  const way = free[0] ?? 0;
  const { ladder } = createLadder({ x: Math.cos(way) * 1.3, z: Math.sin(way) * 1.3, rot: -way, height: 0.04 }, brass, stoneMat);
  const hub = new THREE.Group();
  hub.rotation.y = -way;
  group.add(hub);
  const hubRadius = HUB_FACE / Math.cos(Math.PI / 6);
  const hubGeo = new THREE.CylinderGeometry(hubRadius, hubRadius, 0.14, 6);
  const hubDeck = new THREE.Mesh(hubGeo, stoneMat);
  hubDeck.position.y = HUB_TOP - 0.07;
  hubDeck.receiveShadow = true;
  hub.add(hubDeck);
  for (let x = -0.95; x <= 0.96; x += 0.38) {
    const limit = Math.min(hubRadius - Math.abs(x) / Math.sqrt(3), hubRadius);
    block(hub, weathered, x, HUB_TOP, 0, 0.02, 0.006, 2 * limit - 0.06);
  }
  for (const x of [-0.98, 0.98]) for (const z of [-0.65, 0.65]) {
    block(hub, brass, x, HUB_TOP - 0.16 - height / 2, z, 0.18, height, 0.18);
  }
  for (let i = 0; i < 3; i++) bounds(0, 0, 2 * HUB_FACE, hubRadius, -way - i * Math.PI / 3, HUB_TOP).y0 = -0.1;
  const steps = new THREE.Group();
  steps.position.set(Math.cos(way) * 1.34, 0, Math.sin(way) * 1.34);
  steps.rotation.y = -way;
  group.add(steps);
  for (let y = -POOL_DEPTH + 0.3; y < 0; y += 0.3) block(steps, stoneMat, 0, y, 0, 0.14, 0.08, 0.8);
  for (const z of [-0.45, 0.45]) block(steps, brass, 0, (0.7 - POOL_DEPTH) / 2, z, 0.1, POOL_DEPTH + 0.7, 0.1);
  Object.assign(ladder, { base: -POOL_DEPTH, active: true });
  const pillar = (lx: number, lz: number, w: number, d: number) => {
    const x = lx * Math.cos(way) - lz * Math.sin(way);
    const z = lx * Math.sin(way) + lz * Math.cos(way);
    bounds(x, z, w, d, -way, -0.1).y0 = -POOL_DEPTH;
  };
  for (const x of [-0.98, 0.98]) for (const z of [-0.65, 0.65]) pillar(x, z, 0.18, 0.18);
  pillar(1.34, 0, 0.14, 1);
  ladder.x += room.center.x; ladder.exitX += room.center.x;
  ladder.z += room.center.z; ladder.exitZ += room.center.z;

  const shellGeo = new THREE.IcosahedronGeometry(1, 0);
  const shells = new THREE.InstancedMesh(shellGeo, amber, 90);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < shells.count; i++) {
    const r = Math.sqrt((i + 0.5) / shells.count) * (pool - 0.5), t = i * 2.399;
    dummy.position.set(Math.cos(t) * r, -POOL_DEPTH + 0.03, Math.sin(t) * r);
    dummy.scale.set(0.05 + (i % 5) * 0.022, 0.035, 0.07);
    dummy.rotation.y = t;
    dummy.updateMatrix();
    shells.setMatrixAt(i, dummy.matrix);
  }
  group.add(shells);

  const art = document.createElement('canvas');
  art.width = art.height = 256;
  const pen = art.getContext('2d');
  if (pen) {
    pen.fillStyle = '#f6f1df';
    pen.fillRect(0, 0, 256, 256);
    pen.strokeStyle = pen.fillStyle = '#15202b';
    pen.lineWidth = 13;
    pen.lineCap = pen.lineJoin = 'round';
    pen.beginPath(); pen.arc(160, 100, 17, 0, Math.PI * 2); pen.fill();
    pen.beginPath(); pen.moveTo(68, 142); pen.lineTo(138, 120); pen.stroke();
    pen.beginPath(); pen.moveTo(108, 128); pen.lineTo(96, 74); pen.lineTo(146, 62); pen.stroke();
    for (const y of [163, 188]) {
      pen.beginPath(); pen.moveTo(56, y);
      for (let x = 56; x < 200; x += 36) pen.quadraticCurveTo(x + 9, y - 15, x + 18, y), pen.quadraticCurveTo(x + 27, y + 15, x + 36, y);
      pen.stroke();
    }
    pen.strokeStyle = '#d7261e';
    pen.lineWidth = 14;
    pen.beginPath(); pen.arc(128, 128, 112, 0, Math.PI * 2); pen.stroke();
    pen.beginPath(); pen.moveTo(16, 128); pen.lineTo(240, 128); pen.stroke();
  }
  const artMap = new THREE.CanvasTexture(art);
  artMap.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshBasicMaterial({ map: artMap });
  const signGeo = new THREE.PlaneGeometry(1.5, 1.5);
  const sign = new THREE.Mesh(signGeo, signMat);
  const wallAt = free[1] ?? way;
  sign.position.set(Math.cos(wallAt) * (pool - 0.22), 1.9, Math.sin(wallAt) * (pool - 0.22));
  sign.rotation.y = Math.atan2(-Math.cos(wallAt), -Math.sin(wallAt));
  group.add(sign);

  const covered = (x:number,z:number) => arms.some(a=> Math.cos(a)*x+Math.sin(a)*z>0 && Math.abs(Math.cos(a)*z-Math.sin(a)*x)<1.74);

  const bodyGeo = new THREE.SphereGeometry(0.17, 14, 10).scale(0.5, 1, 1.5);
  const bellyGeo = new THREE.SphereGeometry(0.15, 12, 8).scale(0.52, 0.7, 1.4).translate(0, -0.055, 0.03);
  const jawGeo = new THREE.ConeGeometry(0.075, 0.15, 6).rotateX(Math.PI / 2).scale(1, 0.5, 1);
  const toothGeo = new THREE.ConeGeometry(0.011, 0.04, 4);
  const tailGeo = new THREE.ConeGeometry(0.13, 0.19, 4).rotateX(Math.PI / 2).scale(0.14, 1, 1).translate(0, 0, -0.08);
  const finGeo = new THREE.ConeGeometry(0.07, 0.14, 3).scale(0.2, 1, 1);
  const eyeGeo = new THREE.SphereGeometry(0.027, 8, 6);
  const fishMat = new THREE.MeshStandardMaterial({ color: '#566a62', roughness: 0.35, metalness: 0.55 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: '#d63b22', roughness: 0.4, metalness: 0.2 });
  const toothMat = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffd21f' });
  const school = new THREE.Group();
  school.name = 'Pirana sürüsü';
  group.add(school);
  const tails: THREE.Object3D[] = [];
  const fish = Array.from({ length: 16 }, (_, i) => {
    const f = new THREE.Group();
    f.name = 'Pirana';
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      f.add(mesh);
      return mesh;
    };
    part(bodyGeo, fishMat, 0, 0, 0);
    part(bellyGeo, bellyMat, 0, 0, 0);
    part(jawGeo, bellyMat, 0, -0.085, 0.24).rotation.x = 0.3;
    for (const x of [-0.033, 0, 0.033]) {
      part(toothGeo, toothMat, x, -0.052, 0.28);
      part(toothGeo, toothMat, x * 0.8, -0.022, 0.265).rotation.x = Math.PI;
    }
    for (const x of [-0.072, 0.072]) part(eyeGeo, eyeMat, x, 0.045, 0.17);
    part(finGeo, fishMat, 0, 0.19, -0.04).rotation.x = -0.5;
    part(finGeo, bellyMat, 0, -0.17, -0.09).rotation.x = Math.PI + 0.5;
    tails.push(part(tailGeo, fishMat, 0, 0, -0.23));
    f.scale.setScalar(0.9 + (i % 4) * 0.12);
    school.add(f);
    const r = 1.9 + Math.random() * (pool - 2.4);
    let lie = i * 2.4;
    for (let n = 0; n < 90 && covered(Math.cos(lie) * r, Math.sin(lie) * r); n++) lie += 0.07;
    const rest = new THREE.Vector3(Math.cos(lie) * r, -POOL_DEPTH + 0.09, Math.sin(lie) * r);
    return { f, r, rest, scatter: new THREE.Vector2(), a: Math.random() * Math.PI * 2, v: (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.4) };
  });

  const low = -POOL_DEPTH - 0.05;
  const pose = (surface: number) => {
    const drained = THREE.MathUtils.smoothstep(-surface, 0.15, 1.9);
    const bridged=game.openLocks.includes('bridge');
    bridge.y1=bridged?0.035:-POOL_DEPTH;
    bridge.y0=bridge.y1-0.1;
    const raised = CONFIG.world.wallHeight + 0.65;
    pumpBox.y0 = pump.position.y = THREE.MathUtils.lerp(clearance, raised, drained);
    pumpBox.y1 = Math.max(pumpBox.y0, CONFIG.world.wallHeight);
    pump.visible = pump.position.y < CONFIG.world.wallHeight + 0.04;
    for (const { mesh, box } of stones) {
      box.y1 = THREE.MathUtils.lerp(STONE_H, -POOL_DEPTH-0.12, drained);
      box.y0 = box.y1 - 0.25;
      mesh.position.y = box.y1;
      mesh.visible=box.y1>-POOL_DEPTH+0.006;
    }
    floorMat.color.copy(wet).lerp(sand, drained);
    floorMat.emissiveIntensity=0.34*drained;
    water.visible = surface > -POOL_DEPTH + 0.04;
    return drained;
  };
  let time = 0;
  let surface = drainedAll() ? low : -0.12;
  let flop = drainedAll()?1:0;
  let struggle = 0;
  let wet0 = false;
  let dispersal = 0;
  let bite = 0;
  let burst = 0;
  const at = new THREE.Vector2();
  const crumble = STEPS.map(() => -1);
  let occupied=false;
  pose(surface);
  if (drainedAll()) fish.forEach((s, i) => {
    s.f.position.copy(s.rest);
    s.f.rotation.set(0, i * 1.7, Math.PI / 2);
  });
  water.position.y = surface;
  const spot = cacheSpot(room);
  const cache = new THREE.Group();
  cache.position.set(spot.x, -POOL_DEPTH, spot.z);
  cache.rotation.y = Math.atan2(-spot.x,-spot.z);
  const gallery = new THREE.Group();
  gallery.name = 'pool-maintenance-gallery';
  gallery.position.copy(cache.position);
  gallery.rotation.copy(cache.rotation);
  group.add(gallery, cache);
  for (const side of [-1, 1]) {
    for (let z = 1.15; z < 2.6; z += 0.3) {
      block(gallery, brass, 0.68 * side, 0.012, z, 0.25, 0.012, 0.045);
    }
  }
  const serviceLamp = new THREE.PointLight('#78c9bb', 5.5, 5, 2);
  serviceLamp.position.set(0, 0.77, 1.17);
  gallery.add(serviceLamp);
  gallery.visible = drainedAll();
  const timber = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.85 });
  const gilt = new THREE.MeshStandardMaterial({ color: '#e0b341', roughness: 0.3, metalness: 0.8, emissive: '#5a3d00' });
  const grain = new THREE.MeshStandardMaterial({ color: '#c9a869', roughness: 1 });
  const piece = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const mound = piece(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), grain, 0, 0, 0, cache);
  const coin = piece(new THREE.BoxGeometry(0.14, 0.09, 0.14), gilt, 0.1, 0.5, 0, mound);
  coin.rotation.set(0.5, 0.6, 0.3);
  const chest = new THREE.Group();
  cache.add(chest);
  piece(new THREE.BoxGeometry(0.62, 0.055, 0.42), timber, 0, 0.03, 0, chest);
  for (const x of [-0.283, 0.283]) piece(new THREE.BoxGeometry(0.054, 0.23, 0.42), timber, x, 0.165, 0, chest);
  for (const z of [-0.185, 0.185]) {
    piece(new THREE.BoxGeometry(0.57, 0.23, 0.05), timber, 0, 0.165, z, chest);
    for (const x of [-0.23, 0.23]) {
      piece(new THREE.BoxGeometry(0.055, 0.24, 0.013), gilt, x, 0.165, z + Math.sign(z) * 0.028, chest);
    }
  }
  for (const z of [-0.19, 0.19]) piece(new THREE.BoxGeometry(0.63, 0.028, 0.042), gilt, 0, 0.272, z, chest);
  timber.side=THREE.DoubleSide;
  const lid = new THREE.Group();
  lid.position.set(0, 0.28, -0.21);
  chest.add(lid);
  piece(new THREE.BoxGeometry(0.62,0.038,0.42),timber,0,0,0.21,lid);
  piece(new THREE.CylinderGeometry(0.21, 0.21, 0.62, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), timber, 0, 0, 0.21, lid);
  piece(new THREE.BoxGeometry(0.1, 0.12, 0.04), gilt, 0, 0, 0.43, lid);
  const gem = createItemModel('coreWater');
  gem.position.set(0, 0.27, 0);
  chest.add(gem);
  const flag = beacon(cache, 0, 0.56, 0);
  const buried = () => game.pickups.find((p) => p.item === 'coreWater' && p.room === room.id && p.y === 1);
  let dug = 0;
  let digging = false;
  let openingCache = false;
  let lidOpen = 0;
  let beat = 0;
  const dig = createUse(room, spot.x, spot.z, (player) => {
    const find = buried();
    if (!find || !drainedAll() || digging || player.usingStation() || player.position.y > -POOL_DEPTH + 0.32) return null;
    if (dug === 0) return {
      title: 'Kaz',
      run: () => {
        const x = room.center.x + spot.x;
        const z = room.center.z + spot.z;
        player.station(x + Math.sin(cache.rotation.y)*0.92, z + Math.cos(cache.rotation.y)*0.92, x, z, DIG_TIME, () => {
          digging = true;
          player.act('dig');
          beat = 0;
        });
      },
    };
    if (openingCache) return null;
    if (lidOpen < 0.75) return { title: 'Sandığı aç', run: () => {
      openingCache = true;
      player.device('creak', 0.55);
    } };
    return {
      title: 'Su Çekirdeğini al',
      run: () => {
        const free = game.slots.indexOf(null);
        if (free < 0) {
          player.device('wrong', 0.7);
          return;
        }
        game.slots[free] = 'coreWater';
        game.pickups.splice(game.pickups.indexOf(find), 1);
        player.act('reach');
        player.device('correct', 0.9);
        saveGame();
      },
    };
  });
  dig.at.y = -POOL_DEPTH + 0.9;
  const calm = new THREE.Color('#14606e');
  const bloody = new THREE.Color('#6e1f22');
  const goal = new THREE.Vector3();
  return {
    group,
    obstacles,
    ladders: [ladder],
    prompt: () => {
      const prompt = dig.prompt();
      if (!prompt) return null;
      if (prompt) prompt.at = (lidOpen > 0.75 ? gem : chest).getWorldPosition(new THREE.Vector3()).add(
        new THREE.Vector3(0, lidOpen > 0.75 ? 0.81 : dug > 0 ? 0.56 : 0.85, 0),
      );
      return prompt;
    },
    update: (dt, _uv, player) => {
      dig.follow(player);
      const find = buried();
      if (!find) dug = 1;
      flag(dt, player.previewTime === undefined && drainedAll() && !!find && !digging);
      if (digging) {
        dug = Math.min(1, dug + dt / DIG_TIME);
        if ((beat -= dt) <= 0) {
          beat = 0.55;
          player.device('dig', 0.34);
        }
        if (dug >= 1) {
          digging = false;
          player.device('creak', 0.8);
          player.device('reveal', 0.9);
        }
      }
      mound.scale.set(1 - dug * 0.3, Math.max(0.05, 0.6 * (1 - dug)), 1 - dug * 0.3);
      mound.visible = dug < 1;
      chest.visible = dug > 0 || !find;
      chest.position.y = -0.3 + 0.3 * dug;
      if (!find) chest.position.y = 0;
      if (openingCache || !find) lidOpen = Math.min(1, lidOpen + dt * 2.8);
      if (lidOpen >= 1) openingCache = false;
      lid.rotation.x = -1.9 * THREE.MathUtils.smoothstep(lidOpen, 0, 1);
      gem.visible = lidOpen > 0.2 && !!find;
      gem.rotation.y += dt;
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      surface = THREE.MathUtils.damp(surface, drainedAll() ? low : -0.12, 1.15, dt);
      pose(surface);
      const dry = drainedAll();
      gallery.visible = dry;
      if (dry || occupied !== inside || player.mauled) crumble.fill(-1);
      occupied=inside;
      const inPit = inside && py < -0.3 && basinExtent(px, pz) < pool;
      const inWater = inPit && !dry;
      if (inWater && struggle === 0) {
        at.set(px, pz);
        player.cue('fail', 1.4);
      }
      struggle = inWater ? struggle + dt : 0;
      if (inWater && !wet0) {
        player.device('splash', 1);
        burst = 0.7;
      }
      if (wet0 && !inWater && !dry) {
        dispersal = 1.25;
        fish.forEach((s, i) => {
          const bearing = i * 2.39996;
          const reach = 2.1 + (i % 5) * 0.55;
          s.scatter.set(s.f.position.x + Math.cos(bearing) * reach, s.f.position.z + Math.sin(bearing) * reach);
          s.scatter.clampLength(1.15, radius * 0.76);
        });
      }
      if (inWater || dry) dispersal = 0;
      else dispersal = Math.max(0, dispersal - dt);
      wet0 = inWater;
      bite -= dt;
      if (inWater && struggle > 0.4 && bite <= 0) {
        bite = 0.32 - Math.min(0.2, struggle * 0.06);
        player.device('chomp', 0.8);
      }
      burst = Math.max(0, burst - dt);
      tails.forEach((tail, i) => (tail.rotation.y = dry ? 0 : Math.sin(time * (inWater ? 26 : 9) + i) * 0.55));

      for (let i = 0; i < stones.length; i++) {
        const { mesh, box } = stones[i];
        const [x, z, w, d] = STEPS[i];
        const on = inside && !dry && Math.abs(px - x) < w / 2 && Math.abs(pz - z) < d / 2 && Math.abs(py - box.y1) < 0.12;
        if (on && !player.mauled && i!==1 && crumble[i] < 0) {
          crumble[i] = 0;
          player.device('creak', 0.9);
        }
        if (crumble[i] < 0) {
          mesh.rotation.set(0,0,0);
          continue;
        }
        const before = crumble[i];
        crumble[i] += dt;
        const age=crumble[i];
        const recover=THREE.MathUtils.smootherstep(age,3.5,4.95);
        const sink=THREE.MathUtils.clamp((age-BREAK_AT)/0.7,0,1);
        const fall=(POOL_DEPTH+STONE_H+0.08)*sink*sink*(1-recover);
        if(inside && before<3.6 && age>=3.6) player.device('bubble',0.38);
        if(inside && before<4.9 && age>=4.9) player.device('creak',0.36);
        if (before < BREAK_AT && crumble[i] >= BREAK_AT) {
          player.device('splash', 0.7);
          burst = 0.7;
          at.set(x, z);
        }
        if(fall>=POOL_DEPTH+STONE_H-0.01) mesh.visible=false;
        box.y1 -= fall;
        box.y0 -= fall;
        mesh.position.y -= fall;
        const shake=Math.sin(age*38)*0.042*Math.min(1,age/BREAK_AT);
        mesh.rotation.z = age<BREAK_AT ? shake : (i%2?1:-1)*0.46*sink*(1-recover);
        mesh.rotation.x = Math.sin(age*4)*0.18*sink*(1-recover);
        if (crumble[i] > 5) crumble[i] = -1;
      }

      const sunk = dry ? THREE.MathUtils.smoothstep(-surface, 0.5, POOL_DEPTH - 0.15) : 0;
      if(dry && surface < -POOL_DEPTH+0.12) flop=Math.min(1,flop+dt*1.45);
      fish.forEach((s, i) => {
        if (dry && surface < -POOL_DEPTH + 0.12) {
          s.f.position.copy(s.rest);
          const kick = Math.sin(flop*17+i)*(1-flop);
          s.f.position.y+=Math.abs(kick)*0.16;
          s.f.rotation.set(kick*0.35, i * 1.7, Math.PI / 2+kick*0.65);
          return;
        }
        s.a += s.v * dt * (inside ? 2.4 : 1) * (1 - sunk);
        if (inWater) {
          const a = i * 2.4 + time * (6 + (i % 5));
          const r = 0.25 + Math.abs(Math.sin(time * 9 + i)) * Math.max(0.15, 1.3 - struggle * 0.6);
          goal.set(px + Math.cos(a) * r, surface - 0.4 + (i % 7) * 0.06 + Math.sin(time * 11 + i) * 0.15, pz + Math.sin(a) * r);
          s.f.position.lerp(goal, 1 - Math.exp(-(2 + struggle * 4) * dt));
          s.f.lookAt(room.center.x + px, py + 0.9, room.center.z + pz);
        } else if (dispersal > 0) {
          goal.set(s.scatter.x, surface - 0.32 - (i % 4) * 0.07, s.scatter.y);
          s.f.lookAt(room.center.x + goal.x, goal.y, room.center.z + goal.z);
          s.f.position.lerp(goal, 1 - Math.exp(-2.7 * dt));
          s.a = Math.atan2(s.f.position.z, s.f.position.x);
          s.r = Math.hypot(s.f.position.x, s.f.position.z);
        } else {
          const jump = inside && !dry ? Math.max(0, Math.sin(time * 1.7 + s.r * 9) - 0.93) * 6 : 0;
          goal.set(Math.cos(s.a) * s.r, Math.max(s.rest.y, surface - 0.24 + jump), Math.sin(s.a) * s.r).lerp(s.rest, sunk);
          s.f.position.lerp(goal, 1 - Math.exp(-5 * dt));
          s.f.rotation.set(0, s.v > 0 ? -s.a : Math.PI - s.a, sunk * Math.PI / 2);
        }
      });

      splash.visible = inWater || (burst > 0 && !dry);
      if (splash.visible) {
        const cx = inWater ? px : at.x, cz = inWater ? pz : at.y;
        const position = splashGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
          const t = (time * 1.8 + i * 0.137) % 1;
          const a = i * 2.39;
          const r = 0.2 + t * (0.5 + (i % 4) * 0.2);
          position.setXYZ(i, cx + Math.cos(a) * r, surface + Math.sin(t * Math.PI) * (0.3 + (i % 5) * 0.14), cz + Math.sin(a) * r);
        }
        position.needsUpdate = true;
      }
      waterMat.color.copy(calm).lerp(bloody, Math.min(1, Math.max(0, struggle - 0.8) / 1.5));
      water.position.y = surface + Math.sin(time * (inWater ? 14 : 1.5)) * (inWater ? 0.04 : 0.012);

      if (struggle >= 2.5) {
        struggle = 0;
        player.die?.('pirana');
      }
    },
    dispose: () => {
      dig.dispose();
      cache.traverse(node=>{if(node instanceof THREE.Mesh && [grain,gilt,timber].includes(node.material)) node.geometry.dispose();});
      for(const mat of [grain,gilt,timber]) mat.dispose();
      artMap.dispose();
      shells.dispose();
      deckBatch.dispose();
      serviceLamp.dispose();
      [slab, hubGeo, shellGeo, signGeo, bellyGeo, jawGeo, toothGeo, finGeo, eyeGeo, waterGeo, bodyGeo, tailGeo, wallGeo, bottomGeo, splashGeo].forEach((g) => g.dispose());
      [signMat, bellyMat, toothMat, eyeMat, amber, brass, weathered, iron, waterMat, stoneMat, fishMat, pitMat, splashMat, floorMat].forEach((m) => m.dispose());
    },
  };
}

function buildValveBridge(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'valve-bridge');
  const theme = createTheme(kit, room, radius);
  const { hex, ring } = theme;
  const pool = poolRadius(radius);
  const acid = theme.flat('#22c81e', 0.4);
  const acidDeep = theme.flat('#146b1c', 0.5);
  const froth = theme.flat('#86f03c', 0.6);
  const amber = theme.flat('#ffb020', 0.6);
  const deck = theme.flat('#344541', 0, 0.52);
  const treads = new THREE.Group();
  const grip = kit.keep(new THREE.BoxGeometry(1, 1, 1));
  acid.transparent = true;
  acid.opacity = 0.9;
  acid.depthWrite = false;
  acidDeep.side = THREE.DoubleSide;

  kit.add(new THREE.CylinderGeometry(pool, pool, POOL_DEPTH, 48, 1, true), acidDeep, 0, -POOL_DEPTH / 2, 0);
  kit.add(new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2), acidDeep, 0, -POOL_DEPTH, 0);
  const surfaceGeo = new THREE.RingGeometry(0.01, pool - 0.02, 48, 14).rotateX(-Math.PI / 2);
  const surface = kit.add(surfaceGeo, acid, 0, ACID_Y, 0);
  surface.castShadow = false;
  const rest = Float32Array.from(surfaceGeo.attributes.position.array);
  kit.add(new THREE.TorusGeometry(pool + 0.04, 0.12, 6, 48).rotateX(Math.PI / 2), theme.steel, 0, 0.02, 0);
  kit.add(new THREE.TorusGeometry(pool - 0.04, 0.035, 6, 48).rotateX(Math.PI / 2), acid, 0, ACID_Y + 0.04, 0);

  const bubbleGeo = kit.keep(new THREE.IcosahedronGeometry(1, 1));
  const bubbles = Array.from({ length: 70 }, () => {
    const mesh = new THREE.Mesh(bubbleGeo, froth);
    kit.group.add(mesh);
    return { mesh, x: 0, z: 0, age: Math.random(), life: 0.6 + Math.random() * 1.4, size: 0.05 + Math.random() * 0.17 };
  });
  const scatter = (b: (typeof bubbles)[number]) => {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (pool - 0.35);
    b.x = Math.cos(a) * r;
    b.z = Math.sin(a) * r;
  };
  bubbles.forEach(scatter);
  const fumes = createMotes(kit, 220, '#9dff5c', 0.16, 0.35);
  const melt = createMotes(kit, 130, '#d9ff8a', 0.13, 0.95);
  melt.points.visible = false;

  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, rot: number) =>
    kit.obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0, y1, rot });

  let lift = 0.012;
  bridgePaths(room).forEach(({ points, width }) => {
    points.slice(1).forEach((to, i) => {
      const from = points[i];
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const span = from.distanceTo(to);
      const length = span + width * 0.6;
      const rot = -Math.atan2(to.y - from.y, to.x - from.x);
      const slab = new THREE.Group();
      slab.position.set(mid.x, (lift += 0.004), mid.y);
      slab.rotation.y = rot;
      kit.group.add(slab);
      kit.add(new THREE.BoxGeometry(length, 0.14, width), deck, 0, -0.07, 0, slab);
      for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(span, 0.03, 0.08), amber, 0, 0.002, s * (width / 2 - 0.08), slab);
      const treadBank = new THREE.Group();
      treadBank.position.copy(slab.position);
      treadBank.rotation.y = rot;
      treads.add(treadBank);
      for (let x = -span / 2 + 0.22; x < span / 2 - 0.12; x += 0.32) {
        const bar = kit.add(grip, theme.dark, x, 0.004, 0, treadBank);
        bar.scale.set(0.072, 0.012, width - 0.32);
      }
      hex(0.3, POOL_DEPTH, theme.dark, 0, -POOL_DEPTH / 2 - 0.14, 0, slab);
      ring(0.34, amber, 0, ACID_Y + 0.14, 0, slab);
      box(mid.x, mid.y, length, width, -0.3, 0, rot);
    });
  });
  kit.keep(batchDecor(kit.group, treads, new Set()));
  hex(1.2, 0.16, deck, 0, -0.05, 0);
  ring(1.05, amber, 0, 0.04, 0);

  const from = pool - 0.1;
  const length = radius - from;
  for (const edgeAngle of room.edgeAngles) {
    const a = edgeAngle + Math.PI / 6;
    const x = Math.cos(a) * (from + length / 2);
    const z = Math.sin(a) * (from + length / 2);
    for (const y of [RAIL_H * 0.5, RAIL_H - 0.04]) kit.add(new THREE.BoxGeometry(length, 0.08, 0.08), theme.steel, x, y, z).rotation.y = -a;
    for (let r = from; r <= radius; r += 1.2) {
      hex(0.08, RAIL_H, theme.dark, Math.cos(a) * r, RAIL_H / 2, Math.sin(a) * r);
      hex(0.11, 0.1, acid, Math.cos(a) * r, RAIL_H + 0.05, Math.sin(a) * r);
    }
    box(x, z, length, 0.25, -POOL_DEPTH, RAIL_H, -a);
  }

  theme.freeWalls.forEach((angle) => {
    theme.pipes(angle, acid, 3.6);
    theme.hive(angle, acid, 0, 2.3);
    const spout = theme.at(angle, kit.face - 0.5);
    for (const x of [-3, 3]) {
      hex(0.45, 1.6, theme.steel, x, 0.8, 0, spout);
      hex(0.36, 0.5, acid, x, 1.85, 0, spout);
      hex(0.5, 0.18, theme.dark, x, 2.2, 0, spout);
      kit.solid(spout.position.x + Math.cos(spout.rotation.y) * x, spout.position.z - Math.sin(spout.rotation.y) * x, 0.8, 0.8, 2.3);
    }
  });

  const post = (angle: number, r: number) => {
    const group = theme.at(angle, r);
    hex(0.55, 0.1, theme.dark, 0, 0.05, 0, group);
    hex(0.34, 1.1, theme.steel, 0, 0.6, 0, group, 0.28);
    ring(0.42, amber, 0, 0.12, 0, group);
    kit.solid(group.position.x, group.position.z, 0.6, 0.6, 1.1);
    return group;
  };
  const switchPost = post(SWITCH_ANGLE, pool + 2);
  const moveBreaker = breakerHandle(kit, theme, switchPost);
  const switchMark = beacon(switchPost, 0, 2.7, 0.12, 'alert', 1.8);
  for (const r of [2.45, 4.75]) {
    const at = polar(r, 120);
    kit.add(new THREE.BoxGeometry(0.12, 0.045, 1.4), amber, at.x, 0.044, at.y).rotation.y = -SWITCH_ANGLE;
  }
  const landing = polar(3.6, 120);
  const bypass = new THREE.Group();
  bypass.position.set(landing.x, -0.66, landing.y);
  bypass.rotation.y = -SWITCH_ANGLE;
  kit.group.add(bypass);
  kit.add(new THREE.BoxGeometry(2.2, 0.14, 1.4), theme.steel, 0, -0.07, 0, bypass);
  const safeEdge = theme.flat('#6cff9a', 0.85);
  for (const side of [-1, 1]) kit.add(new THREE.BoxGeometry(2.2, 0.025, 0.06), safeEdge, 0, 0.012, side * 0.63, bypass);
  const returnDeck = { x: room.center.x + landing.x, z: room.center.z + landing.y, w: 2.2, d: 1.4, rot: -SWITCH_ANGLE, y0: -3, y1: -3 };
  kit.obstacles.push(returnDeck);
  const valve = post(VALVE_ANGLE, pool + 2);
  const signal = beacon(valve, 0, 1.65, 0);
  const wheel = new THREE.Group();
  valve.add(wheel);
  wheel.position.y = 1.31;
  const handle = createItemModel('valve');
  handle.scale.setScalar(2.1);
  handle.rotation.x = -Math.PI / 2;
  wheel.add(handle);

  const fitted = () => game.openLocks.includes('vana') || drainedAll();
  wheel.visible = fitted();
  kit.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 6), amber, 0, 1.17, 0, valve);
  kit.add(new THREE.BoxGeometry(0.16, 0.04, 0.16), theme.dark, 0, 1.235, 0, valve);
  const hint = document.createElement('div');
  hint.className = 'hud-card lesson';
  hint.textContent = 'Balıklar artık susuz. Havuzun ortasına giden yol açıldı.';
  document.getElementById('app')?.append(hint);
  let turning = -1;
  let fitting = -1;
  let fittingSlot = -1;
  let fade = 0;
  const slot = createUse(room, Math.cos(VALVE_ANGLE) * (pool + 1.6), Math.sin(VALVE_ANGLE) * (pool + 1.6), (player) => {
    if (drainedAll() || turning >= 0 || fitting >= 0 || player.usingStation()) return null;
    if (!fitted()) return {
      title: 'Vana yuvası',
      run: game.slots[game.selected] === 'valve' ? () => {
        const slotIndex = game.selected;
        const cos = Math.cos(VALVE_ANGLE);
        const sin = Math.sin(VALVE_ANGLE);
        const x = room.center.x + cos * (pool + 1.3);
        const z = room.center.z + sin * (pool + 1.3);
        player.station(x, z, x + cos, z + sin, 1.5, () => {
          if (game.slots[slotIndex] !== 'valve') return;
          fitting = 0;
          fittingSlot = slotIndex;
          player.act('placeTop');
        });
      } : undefined,
    };
    return {
      title: 'Vanayı çevir',
      run: () => {
        const cos = Math.cos(VALVE_ANGLE);
        const sin = Math.sin(VALVE_ANGLE);
        const x = room.center.x + cos * (pool + 1.1);
        const z = room.center.z + sin * (pool + 1.1);
        player.station(x, z, x + cos, z + sin, TURN_TIME, () => {
          turning = 0;
          player.act('valve');
          player.device('valve', 1);
        });
      },
    };
  });

  let throwing = -1;
  const use = createUse(room, Math.cos(SWITCH_ANGLE) * (pool + 1), Math.sin(SWITCH_ANGLE) * (pool + 1), (player) => {
    if (quarantine.armed || game.openLocks.includes('kasa') || throwing >= 0 || player.usingStation() ||
        Math.abs(player.position.y) > 0.12 || Math.hypot(player.position.x - room.center.x, player.position.z - room.center.z) < pool) return null;
    if (quarantine.left <= 0) return { title: 'Tahliye şalteri', needs: [{ label: '09’da karantina sayacını başlat', met: false }] };
    return {
      title: 'Karantina şalteri',
      run: () => {
        const cos = Math.cos(SWITCH_ANGLE);
        const sin = Math.sin(SWITCH_ANGLE);
        const x = room.center.x + cos * (pool + 1.1);
        const z = room.center.z + sin * (pool + 1.1);
        player.station(x, z, x + cos, z + sin, LEVER_TIME, () => {
          throwing = 0;
          player.act('lower');
        });
      },
    };
  }, Math.cos(SWITCH_ANGLE) * (pool + 1.8), Math.sin(SWITCH_ANGLE) * (pool + 1.8), 1.86);

  let time = 0;
  let burn = 0;
  let pop = 0;
  let sizzle = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: () => use.prompt() ?? slot.prompt(),
    update: (dt, _uv, player) => {
      use.follow(player);
      slot.follow(player);
      wheel.visible = fitted();
      signal(dt, !drainedAll() && quarantine.left <= 0);
      switchMark(dt, quarantine.left > 0 && !quarantine.armed && throwing < 0);
      if (turning >= 0) {
        turning += dt;
        wheel.rotation.y = -THREE.MathUtils.smoothstep(turning / TURN_TIME, 0.08, 0.92) * Math.PI * 4;
        if (turning >= TURN_SOUND) {
          turning = -1;
          if (!drainedAll()) game.openLocks.push('drain');
          hint.classList.add('on');
          fade = window.setTimeout(() => hint.classList.remove('on'), HINT_TIME * 1000);
          saveGame();
        }
      }
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      const touching = inside && py < ACID_Y && Math.hypot(px, pz) < pool;

      if (fitting >= 0) {
        fitting += dt;
        if (fitting >= 0.84) {
          fitting = -1;
          if (game.slots[fittingSlot] === 'valve') {
            game.slots[fittingSlot] = null;
            game.openLocks.push('vana');
            player.device('fuseIn', 0.55);
            saveGame();
          }
          fittingSlot = -1;
        }
      }
      const secured = game.openLocks.includes('kasa');
      if (quarantine.left <= 0) throwing = -1;
      let up = quarantine.armed || secured ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
        if (!quarantine.armed && throwing >= LEVER_TIME * 0.7) {
          quarantine.armed = true;
          player.device('breaker', 0.52);
        }
        if (throwing > LEVER_TIME) throwing = -1;
      }
      moveBreaker(up, quarantine.left > 0);
      const safe = quarantine.armed || secured;
      bypass.position.y = THREE.MathUtils.damp(bypass.position.y, safe ? 0.025 : -0.66, 13, dt);
      bypass.visible = bypass.position.y > -0.5;
      returnDeck.y1 = safe && bypass.position.y > -0.03 ? 0 : -3;
      returnDeck.y0 = returnDeck.y1 - 0.14;

      const position = surfaceGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < position.count; i++) {
        const x = rest[i * 3];
        const z = rest[i * 3 + 2];
        const thrash = touching ? Math.max(0, 1 - Math.hypot(x - px, z - pz) / 2) * Math.sin(time * 16 + x * 5) * 0.14 : 0;
        position.setY(i, Math.sin(x * 1.7 + time * 2.1) * 0.045 + Math.cos(z * 2.3 - time * 1.6) * 0.04 + thrash);
      }
      position.needsUpdate = true;
      surfaceGeo.computeVertexNormals();
      acid.emissiveIntensity = 0.4 + Math.sin(time * 2.4) * 0.1;

      bubbles.forEach((b, i) => {
        b.age += dt / b.life * (touching ? 1.8 : 1);
        if (b.age >= 1) {
          b.age = 0;
          scatter(b);
          if (touching && i % 2) {
            b.x = px + (Math.random() - 0.5) * 1.4;
            b.z = pz + (Math.random() - 0.5) * 1.4;
          }
        }
        b.mesh.position.set(b.x, ACID_Y + b.age * 0.1, b.z);
        b.mesh.scale.setScalar(b.size * Math.sin(Math.min(1, b.age * 1.15) * Math.PI * 0.85) + 0.001);
      });
      fumes.place((i) => {
        const a = i * 2.39;
        const r = ((i * 0.618) % 1) * (pool - 0.3);
        const t = (time * 0.22 + i * 0.0731) % 1;
        return [Math.cos(a) * r + Math.sin(time + i) * 0.1, ACID_Y + t * 1.7, Math.sin(a) * r];
      });
      if (inside && (pop -= dt) <= 0) {
        pop = 0.18 + Math.random() * 0.5;
        player.device('bubble', 0.5);
      }

      if (touching && burn === 0) player.device('sizzle', 1);
      burn = inside && (touching || (burn > 0 && py < -0.3)) ? burn + dt : 0;
      melt.points.visible = burn > 0;
      if (burn > 0) {
        const k = Math.min(1, burn / MELT_TIME);
        player.melt(k);
        if ((sizzle -= dt) <= 0) {
          sizzle = 0.5 - k * 0.3;
          player.device('sizzle', 0.7);
        }
        melt.place((i) => {
          const t = (time * 1.6 + i * 0.083) % 1;
          const a = i * 2.4;
          const r = 0.15 + t * (0.3 + (i % 4) * 0.16);
          return [px + Math.cos(a) * r, ACID_Y + Math.sin(t * Math.PI) * (0.25 + (i % 6) * 0.14), pz + Math.sin(a) * r];
        });
        if (burn >= MELT_TIME) {
          burn = 0;
          melt.points.visible = false;
          player.melt(0);
          player.die('asit');
        }
      }
    },
    dispose: () => {
      use.dispose();
      slot.dispose();
      window.clearTimeout(fade);
      hint.remove();
      kit.dispose();
    },
  };
}

const room13: RoomModule = { id: 13, build: buildPiranhaPool };
const room23: RoomModule = { id: 23, build: buildValveBridge };

const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}`;

const FRAG = `
uniform float time;
uniform float reveal;
uniform float known;
uniform float rupture;
uniform vec3 traces;
uniform vec3 earthPosition;
varying vec3 vDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
  return v;
}
float stars(vec3 d, float scale, float rare) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = hash(cell);
  if (h < rare) return 0.0;
  vec3 offset = vec3(hash(cell + 7.1), hash(cell + 3.3), hash(cell + 9.7)) * 0.5 + 0.25;
  float twinkle = 0.7 + 0.3 * sin(time * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(0.2, 0.0, length(fract(p) - offset)) * twinkle;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  vec3 sky = vec3(0.003, 0.006, 0.024);
  float milky = exp(-pow(dot(d, normalize(vec3(0.6, 0.25, 0.75))) * 3.2, 2.0));
  sky += vec3(0.13, 0.11, 0.2) * milky * fbm(d * 7.0) * smoothstep(0.1, 0.5, h);
  float s = stars(d, 70.0, 0.94) + stars(d, 140.0, 0.93) * 0.55 + stars(d, 36.0, 0.985) * 1.3 + stars(d, 190.0, 0.9) * milky * 0.6;
  sky += vec3(0.85, 0.9, 1.0) * s;

  vec3 moonDir = normalize(vec3(0.72, 0.52, -0.46));
  float m = dot(d, moonDir);
  float disc = smoothstep(0.99925, 0.99945, m);
  float shade = smoothstep(0.99920, 0.99945, dot(d, normalize(moonDir + vec3(-0.022, 0.012, 0.0))));
  sky += vec3(0.95, 0.92, 0.8) * disc * (1.0 - shade * 0.9) * (0.85 + 0.15 * noise(d * 180.0));
  sky += vec3(0.25, 0.27, 0.4) * pow(max(0.0, m), 180.0) * 0.6;

  float slot = floor(time / 11.0);
  float t = fract(time / 11.0) * 11.0;
  if (t < 1.1 && h > 0.2) {
    vec3 a = normalize(vec3(hash(vec3(slot, 1.0, 2.0)) * 2.0 - 1.0, 0.75, hash(vec3(slot, 5.0, 3.0)) * 2.0 - 1.0));
    vec3 dir = normalize(cross(a, vec3(0.2, 1.0, 0.1)));
    vec3 head = a + dir * t * 0.45;
    float along = clamp(dot(d - head, -dir), 0.0, 0.14);
    float gap = length(d - normalize(head - dir * along));
    sky += vec3(0.9, 0.95, 1.0) * smoothstep(0.0035, 0.0, gap) * (1.0 - along / 0.14) * sin(t / 1.1 * 3.14159);
  }

  if (h > 0.12) {
    vec2 p = d.xz / (h + 0.3) * 5.2;
    const vec2 size = vec2(1.0, 1.7320508);
    vec2 a = mod(p, size) - size * 0.5;
    vec2 b = mod(p - size * 0.5, size) - size * 0.5;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    vec2 cell = p - g;
    vec2 q = abs(g);
    float edge = 0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)));
    float line = smoothstep(0.035, 0.0, edge) + smoothstep(0.16, 0.0, edge) * 0.25;
    float ring = length(cell);
    float wave = smoothstep(0.0, 1.0, reveal * 7.0 - ring);
    float breathe = 0.75 + 0.25 * sin(time * 0.5 - ring * 0.9);
    float glow = (0.042 + 0.38 * wave) * breathe;
    float fade = smoothstep(0.12, 0.45, h);
    sky += vec3(0.35, 0.8, 0.85) * line * glow * fade;
    for(int i=0;i<3;i++){
      float angle=float(i)*2.094395;
      vec2 axis=vec2(cos(angle),sin(angle));
      float along=dot(cell,axis);
      float stripe=abs(dot(cell,vec2(-axis.y,axis.x)));
      vec3 tone=i==0?vec3(0.12,0.72,1.0):i==1?vec3(0.76,0.31,1.0):vec3(1.0,0.68,0.14);
      float path=step(0.6,along)*(1.0-smoothstep(0.42,0.9,stripe));
      sky+=tone*traces[i]*path*(line+0.14)*(0.72+0.28*sin(time*3.0-along))*fade;
    }
    float home = 1.0 - step(0.3, ring);
    sky += vec3(1.0, 0.72, 0.32) * home * (line * 0.9 + 0.13) * max(wave, known * 0.55) * fade;
  }

  vec3 toEarth = earthPosition - cameraPosition;
  vec3 earth = normalize(toEarth);
  float axis = dot(d, earth);
  vec3 offset = (d - axis * earth) * length(toEarth) / 230.0;
  float r = length(offset);
  float size = 1.0 - smoothstep(0.08, 0.82, rupture);
  if (axis > 0.0 && size > 0.001) {
    float q = r / size;
    sky += vec3(0.09, 0.38, 0.92) * exp(-abs(q - 1.0) * 38.0) * size * (1.0 - smoothstep(0.0, 0.35, rupture));
    if (q < 1.0) {
      vec3 local = offset / size;
      vec3 normal = local - earth * sqrt(1.0 - q * q);
      float sun = max(0.0, dot(normal, normalize(vec3(0.9, 0.5, 0.34))));
      float coast = fbm(normal * 4.5);
      vec3 surface = mix(vec3(0.015,0.15,0.48),vec3(0.2,0.38,0.21),smoothstep(0.49,0.54,coast));
      float cloud = fbm(normal * 13.0 + vec3(time * 0.009,0.0,0.0));
      surface = mix(surface,vec3(0.92),smoothstep(0.48,0.64,cloud));
      vec3 lit = surface * (0.055 + sun) + vec3(0.1,0.46,0.95) * pow(q, 9.0) * (0.25 + sun) * (1.0 - smoothstep(0.0, 0.35, rupture));
      float cracks = smoothstep(0.55, 0.63, abs(sin(coast * 39.0 + q * 8.0)));
      sky = lit + vec3(1.0, 0.21, 0.035) * cracks * smoothstep(0.0, 0.4, rupture) * 1.6;
    }
  }
  if (axis > 0.0 && rupture > 0.0) {
    float flash = exp(-r * r * 40.0) * smoothstep(0.65, 0.82, rupture) * (1.0 - smoothstep(0.82, 1.0, rupture));
    sky += vec3(1.0, 0.95, 0.74) * flash * 3.0;
  }
  gl_FragColor = vec4(sky, 1.0);
}`;

export function earthCenter() {
  const { x, z } = buildWorldState().rooms[32].center;
  return new THREE.Vector3(x + 1190, CONFIG.world.wallHeight + 370, z + 330);
}

export function createDome(size: number) {
  const uniforms = { time: { value: 0 }, reveal: { value: 0 }, known: { value: 0 }, rupture: { value: 0 }, traces: { value: new THREE.Vector3() }, earthPosition: { value: earthCenter() } };
  const geo = new THREE.SphereGeometry(size, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.userData.skyDome = true;
  mesh.visible = false;
  return {
    mesh,
    uniforms,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

const DOOR_20 = 120;
const REACH = 1.8;

function courtyardService(room: RoomState, kit: ReturnType<typeof createRoomKit>) {
  const { add, mat, light, face, apothem, solid } = kit;
  const { width, offset: z } = maintenanceOpening(apothem);
  const gateX = face - 3.3;
  const end = apothem + 3.22;
  const length = end - gateX;
  const middle = (gateX + end) / 2;
  const height = Math.max(2.2, CONFIG.player.height + 0.34);
  const brass = mat('#886c45', 0.6, 0.5);
  const guard = mat('#485755', 0.78, 0.5);
  const lamp = light('#e4ad62');
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, atZ: number) =>
    add(new THREE.BoxGeometry(w, h, d), m, x, y, atZ);
  box(length, 0.048, width, guard, middle, -0.007, z);
  for (const side of [-1, 1]) {
    const edgeZ = z + side * (width / 2 + 0.065);
    solid(middle, edgeZ, length, 0.13, height);
    box(length, 0.24, 0.13, guard, middle, 0.12, edgeZ);
    for (let x = gateX + 0.05; x < end; x += x < apothem ? 0.24 : 0.45) box(0.047, height, 0.048, brass, x, height / 2, edgeZ);
    for (const y of [0.62, height - 0.07]) box(length, 0.065, 0.08, guard, middle, y, edgeZ);
    box(0.12, 0.11, 0.085, lamp, gateX - 0.015, 0.35, edgeZ);
  }
  const survey = exteriorSurvey(room, kit, end, z, width, height);
  const shutter = new THREE.Group();
  shutter.position.set(gateX, 0, z);
  kit.group.add(shutter);
  for (const across of [-0.66, -0.33, 0, 0.33, 0.66]) {
    add(new THREE.BoxGeometry(0.07, height, 0.08), brass, 0, height / 2, across, shutter);
  }
  for (const y of [0.14, 0.89, height - 0.08]) {
    add(new THREE.BoxGeometry(0.12, 0.09, width), guard, 0, y, 0, shutter);
  }
  box(0.25, height + 0.15, 0.19, guard, gateX, height / 2, z - width / 2 - 0.14);
  box(0.14, 0.24, 0.22, brass, gateX - 0.15, 1.15, z - width / 2 - 0.14);
  const lockLight = light('#e4ad62');
  box(0.016, 0.055, 0.12, lockLight, gateX - 0.226, 1.17, z - width / 2 - 0.14);
  const collision = { x: room.center.x + gateX, z: room.center.z + z, w: 0.18, d: width, y0: 0, y1: height };
  kit.obstacles.push(collision);
  const logX = face - 0.91;
  const logZ = z + width / 2 - 0.18;
  box(0.45, 0.62, 0.34, guard, logX, 0.31, logZ);
  solid(logX, logZ, 0.45, 0.34, 0.62);
  const vane = new THREE.Group();
  vane.position.set(logX, 0.95, logZ);
  kit.group.add(vane);
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.32, 8), brass, 0, -0.16, 0, vane);
  for (let i = 0; i < 3; i++) {
    const arm = new THREE.Group();
    arm.rotation.y = i * Math.PI * 2 / 3;
    vane.add(arm);
    add(new THREE.BoxGeometry(0.42, 0.045, 0.15), brass, 0.2, 0.02, 0, arm);
  }
  const unlock = createUse(room, gateX - 0.48, z, player => {
    if (has(MAINTENANCE.gate) || player.previewTime !== undefined || player.position.x > room.center.x + gateX) return null;
    return {
      title: 'Servis kilidi',
      needs: [{ label: 'Bakım anahtarı', met: has(MAINTENANCE.key) }],
      run: has(MAINTENANCE.key) ? () => {
        set(MAINTENANCE.gate);
        player.act('reach');
        player.device('unlatch', 0.85);
      } : undefined,
    };
  }, gateX - 0.19, z - 0.7, 1.34);
  const log = createUse(room, logX, z, player => {
    if (!has(MAINTENANCE.gate) || player.previewTime !== undefined || player.position.x <= room.center.x + gateX + 0.45
      || Math.abs(player.position.z - room.center.z - z) > width / 2) return null;
    return { title: 'Rüzgâr ölçerini kontrol et', run: () => {
      set(MAINTENANCE.inspected);
      showNotice('Rüzgâr ölçeri çalışıyor');
    } };
  }, logX, logZ, 1.28);
  let open = Number(has(MAINTENANCE.gate));
  const pose = () => {
    shutter.position.y = open * (height + 0.16);
    shutter.visible = open < 0.995;
    collision.y0 = shutter.visible ? shutter.position.y : -0.22;
    collision.y1 = shutter.visible ? shutter.position.y + height : -0.19;
  };
  pose();
  return {
    prompt: () => unlock.prompt() ?? survey.prompt() ?? log.prompt(),
    update(dt: number, player: RoomPlayerState) {
      unlock.follow(player);
      log.follow(player);
      survey.update(dt, player);
      open = Math.min(Number(has(MAINTENANCE.gate)), open + dt * 1.2);
      pose();
      lockLight.color.set(has(MAINTENANCE.gate) ? '#88ddba' : '#e4ad62');
      vane.rotation.y += dt * (0.25 + open * 0.65);
    },
    dispose() { unlock.dispose(); log.dispose(); survey.dispose(); },
  };
}

function exteriorSurvey(room: RoomState, kit: ReturnType<typeof createRoomKit>, entry: number, z: number, passage: number, height: number) {
  const { add, mat, light, group, solid } = kit;
  const width = 4.2;
  const far = entry + 3.2;
  const length = far - entry;
  const deck = mat('#37474e', 0.71, 0.49);
  const rail = mat('#7b8c90', 0.6, 0.44);
  const trim = light('#93c6bc');
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, atZ: number) =>
    add(new THREE.BoxGeometry(w, h, d), material, x, y, atZ);
  box(length + 0.08, 0.15, width, deck, (entry + far) / 2 - 0.04, -0.072, z);
  for (const side of [-1, 1]) {
    const outside = z + side * width / 2;
    const wall = (x: number, atZ: number, w: number, d: number) => {
      solid(x, atZ, w, d, height);
      box(w, 0.22, d, deck, x, 0.11, atZ);
      box(w, 0.085, d, rail, x, height, atZ);
      const alongX = w > d;
      const distance = alongX ? w : d;
      const count = Math.ceil(distance / 0.34);
      for (let i = 0; i <= count; i++) {
        const offset = distance * (i / count - 0.5);
        box(0.048, height, 0.048, rail, x + (alongX ? offset : 0), height / 2, atZ + (alongX ? 0 : offset));
      }
    };
    wall((entry + far) / 2, outside, length, 0.13);
    wall(entry, z + side * (width + passage) / 4, 0.13, (width - passage) / 2);
    wall(far, z + side * width / 4, 0.13, width / 2);
    box(length - 0.2, 0.018, 0.025, trim, (entry + far) / 2, 0.013, outside - side * 0.15);
  }
  const x = entry + 1.05;
  const consoleZ = z + 0.54;
  const target = new THREE.Vector3(far - 0.36, 1.04, z - 1.23);
  const head = new THREE.Group();
  head.position.set(x, target.y, consoleZ);
  group.add(head);
  box(0.46, 0.89, 0.53, deck, x, 0.445, consoleZ);
  solid(x, consoleZ, 0.46, 0.53, 0.89);
  add(new THREE.CylinderGeometry(0.145, 0.145, 0.56, 12).rotateX(Math.PI / 2), rail, 0, 0, 0, head);
  box(0.69, 0.92, 0.36, deck, target.x, 0.48, target.z);
  solid(target.x, target.z, 0.69, 0.36, 0.92);
  const signal = light('#e2b577');
  add(new THREE.SphereGeometry(0.145, 10, 8), signal, target.x, target.y, target.z);
  const beamMaterial = light('#a5e6d4', 0.34);
  const beam = add(new THREE.CylinderGeometry(0.015, 0.015, 1, 6).rotateX(Math.PI / 2), beamMaterial, 0, 0, 0);
  const aim = Math.atan2(target.x - x, target.z - consoleZ);
  const mark = target.distanceTo(head.position);
  const steps = [-0.55, 0.58, 0];
  let detent = has(MAINTENANCE.aligned) ? 2 : 0;
  let yaw = aim + steps[detent];
  const control = createUse(room, x, consoleZ, player => {
    if (!has(MAINTENANCE.gate) || player.previewTime !== undefined || player.position.x < room.center.x + entry
      || Math.abs(player.position.z - room.center.z - z) >= width / 2) return null;
    const aligned = has(MAINTENANCE.aligned);
    return { title: aligned ? 'Kılavuz hizasını kontrol et' : 'Kılavuz başlığını çevir', run: () => {
      if (!aligned) {
        detent = (detent + 1) % steps.length;
        player.device('lever', 0.45);
        if (steps[detent] !== 0) return;
        set(MAINTENANCE.aligned);
        player.device('windChime', 0.58);
      }
      showNotice('Dış kılavuz hizalı');
    } };
  }, x, consoleZ, 1.49);
  return {
    prompt: control.prompt,
    update(dt: number, player: RoomPlayerState) {
      control.follow(player);
      yaw = THREE.MathUtils.damp(yaw, aim + steps[detent], 7, dt);
      head.rotation.y = yaw;
      beam.visible = has(MAINTENANCE.gate);
      beam.position.set(x + Math.sin(yaw) * mark / 2, target.y, consoleZ + Math.cos(yaw) * mark / 2);
      beam.rotation.y = yaw;
      beam.scale.z = mark;
      signal.color.set(has(MAINTENANCE.aligned) ? '#9de5c4' : '#e2b577');
    },
    dispose: control.dispose,
  };
}

function buildRoom19(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-19-sky');
  const { group, add, mat, light, decal, solid, keep, face, apothem } = kit;
  setZone(ZONE.sky, room.center.x, room.center.z, apothem, 0.66, '#1b2244', 0.006);
  const scaled = (x: number, z: number) => ({ x: x * radius / 12, z: z * radius / 12 });
  const FIRE = scaled(5.85, 3.4);
  const BED = scaled(7, -0.45);
  const SCOPE = scaled(3.25, -6.65);
  const LOUNGE = scaled(4.5, -5.3);
  const SEATS = [scaled(5.85, 5.85), scaled(3.6, 3.4), scaled(8.03, 3.4)];

  const dome = createDome(55);
  group.add(dome.mesh);
  const service = courtyardService(room, kit);

  const wood = mat('#7a5236', 0.9);
  const darkWood = mat('#4a3226', 0.95);
  const stone = mat('#6d6a70', 0.95);
  const cloth = mat('#e8dcc4', 1, 0, 0.06);
  const plum = mat('#8c4a66', 1, 0, 0.07);
  const teal = mat('#3d7d7a', 1, 0, 0.07);
  const mustard = mat('#c4933f', 1, 0, 0.08);
  const brass = mat('#c9a35c', 0.35, 0.8, 0.05);
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (top: number, bottom: number, h: number, seg = 16) => new THREE.CylinderGeometry(top, bottom, h, seg);

  const courtyard = mat('#56676d', 0.97);
  const paving = mat('#404d58', 0.93);
  const inlay = mat('#839b98', 0.73, 0.28, 0.12);
  const courtRadius = apothem * 0.43;
  const court = add(cyl(courtRadius, courtRadius, 0.065, 6), courtyard, 0, -0.018, 0);
  court.castShadow = false;
  for (const r of [courtRadius, courtRadius * 0.63, 0.86]) {
    const band = add(new THREE.RingGeometry(r - 0.053, r, 6, 1, Math.PI / 2).rotateX(-Math.PI / 2), inlay, 0, 0.019, 0);
    band.castShadow = false;
  }
  const paver = keep(box(1.56, 0.035, 0.58));
  for (const id of [7, 20, 36]) {
    const angle = room.edgeAngles[room.neighbors.indexOf(id)];
    const path = new THREE.Group();
    path.rotation.y = Math.PI / 2 - angle;
    group.add(path);
    for (let z = courtRadius + 0.35; z < apothem - 0.63; z += 0.65) {
      const tile = add(paver, paving, 0, 0.004, z, path);
      tile.castShadow = false;
    }
  }
  const apron = add(box(1.65, 0.04, 5.2), paving, apothem * 0.8, 0.004, 0.1);
  apron.castShadow = false;
  for (const z of [-2.4, 2.6]) {
    add(box(1.72, 0.035, 0.065), inlay, apothem * 0.8, 0.019, z).castShadow = false;
  }

  const rug = decal(3.8, 3.2, (ctx, w, h) => {
    ctx.fillStyle = '#7d2f33';
    ctx.fillRect(14, 0, w - 28, h);
    for (const [pad, color] of [[30, '#e4cfa4'], [44, '#27505a'], [74, '#b9782f'], [86, '#7d2f33']] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(pad, pad - 16, w - pad * 2, h - (pad - 16) * 2);
    }
    const diamond = (x: number, y: number, r: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 1.3, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 1.3, y);
      ctx.fill();
    };
    for (let i = -1; i <= 1; i++) {
      const x = w / 2 + i * w * 0.25;
      diamond(x, h / 2, 78, '#e4cfa4');
      diamond(x, h / 2, 56, '#27505a');
      diamond(x, h / 2, 30, '#b9782f');
    }
    ctx.strokeStyle = '#e4cfa4';
    ctx.lineWidth = 4;
    for (let y = 8; y < h; y += 14) {
      for (const [a, b] of [[0, 14], [w, w - 14]]) {
        ctx.beginPath();
        ctx.moveTo(a, y);
        ctx.lineTo(b, y);
        ctx.stroke();
      }
    }
  });
  rug.position.set(LOUNGE.x, 0.012, LOUNGE.z);
  rug.rotation.x = -Math.PI / 2;
  rug.material.fog = true;

  const rock = keep(new THREE.DodecahedronGeometry(0.16));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    add(rock, stone, FIRE.x + Math.cos(a) * 0.56, 0.1, FIRE.z + Math.sin(a) * 0.56).rotation.set(a, a * 2, 0);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    const log = add(cyl(0.07, 0.08, 0.78, 8), darkWood, FIRE.x, 0.12 + i * 0.035, FIRE.z);
    log.rotation.set(Math.PI / 2, 0, a, 'YXZ');
  }
  solid(FIRE.x, FIRE.z, 1.1, 1.1, 0.45);
  const flames = [
    ['#ff5a1e', 0.3, 0.75], ['#ff9a2e', 0.21, 0.6], ['#ffd86a', 0.12, 0.4],
    ['#ff7a24', 0.14, 0.45], ['#ff7a24', 0.13, 0.4],
  ].map(([color, r, h], i) => {
    const m = light(color as string, 0.72);
    m.blending = THREE.AdditiveBlending;
    const geo = new THREE.ConeGeometry(r as number, h as number, 7, 1, true);
    geo.translate(0, (h as number) / 2, 0);
    const side = i > 2 ? (i === 3 ? 1 : -1) : 0;
    return add(geo, m, FIRE.x + side * 0.2, 0.16, FIRE.z + side * 0.1);
  });
  const fireLight = new THREE.PointLight('#ff9442', 26, 12, 1.6);
  fireLight.position.set(FIRE.x, 1.0, FIRE.z);
  group.add(fireLight);

  for (const s of SEATS) {
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = Math.atan2(FIRE.x - s.x, FIRE.z - s.z);
    group.add(g);
    for (const z of [-0.14, 0.14]) add(box(1.7, 0.08, 0.26), wood, 0, 0.44, z, g);
    for (const y of [0.7, 0.92]) add(box(1.7, 0.14, 0.06), wood, 0, y, -0.3, g);
    for (const x of [-0.75, 0.75]) {
      add(box(0.09, 0.44, 0.5), darkWood, x, 0.22, 0, g);
      add(box(0.09, 0.6, 0.07), darkWood, x, 0.72, -0.31, g);
    }
    add(box(0.45, 0.09, 0.4), s.z > 5 ? mustard : teal, 0.4, 0.52, 0.02, g);
    const side = Math.abs(s.x - FIRE.x) > 1;
    solid(s.x, s.z, side ? 0.55 : 1.7, side ? 1.7 : 0.55, 0.5);
  }

  add(cyl(0.45, 0.45, 0.06, 20), wood, LOUNGE.x, 0.3, LOUNGE.z);
  add(cyl(0.12, 0.2, 0.28), darkWood, LOUNGE.x, 0.14, LOUNGE.z);
  solid(LOUNGE.x, LOUNGE.z, 0.8, 0.8, 0.33);
  [plum, teal, mustard].forEach((m, i) => {
    const a = i * 2.1 + 0.6;
    add(cyl(0.36, 0.4, 0.16, 14), m, LOUNGE.x + Math.cos(a) * 1.05, 0.09, LOUNGE.z + Math.sin(a) * 1.05);
    add(box(0.28, 0.05, 0.2), m, LOUNGE.x, 0.355 + i * 0.05, LOUNGE.z).rotation.y = i * 0.5;
  });
  for (let i = 0; i < 9; i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2;
    const col = i - [0, 4, 7][row];
    add(cyl(0.11, 0.11, 0.7, 8), i % 2 ? wood : darkWood, -0.9 + col * 0.23 + row * 0.115, 0.11 + row * 0.19, 6.4).rotation.x = Math.PI / 2;
  }
  solid(-0.55, 6.4, 1, 0.75, 0.5);

  const TEA = { x: FIRE.x + 0.72, z: FIRE.z + 1.42 };
  add(cyl(0.3, 0.34, 0.22, 10), stone, TEA.x, 0.11, TEA.z);
  add(cyl(0.13, 0.17, 0.2), brass, TEA.x, 0.32, TEA.z);
  add(cyl(0.09, 0.11, 0.13), brass, TEA.x, 0.485, TEA.z);
  add(new THREE.SphereGeometry(0.035, 8, 6), darkWood, TEA.x, 0.57, TEA.z);
  add(cyl(0.02, 0.035, 0.2, 8), brass, TEA.x + 0.19, 0.36, TEA.z).rotation.z = -0.9;
  add(new THREE.TorusGeometry(0.09, 0.015, 6, 14), darkWood, TEA.x - 0.16, 0.34, TEA.z);
  for (const [dx, dz] of [[0.36, 0.34], [-0.05, 0.48]]) add(cyl(0.055, 0.035, 0.11, 8), light('#c2551e', 0.85), TEA.x + dx, 0.07, TEA.z + dz);

  add(box(2.7, 0.24, 1.6), darkWood, BED.x, 0.18, BED.z);
  add(box(2.55, 0.18, 1.45), cloth, BED.x, 0.39, BED.z);
  add(box(1.25, 0.06, 1.5), teal, BED.x + 0.55, 0.5, BED.z);
  add(box(0.16, 0.075, 1.52), mustard, BED.x + 0.2, 0.503, BED.z);
  for (const [z, m] of [[-0.42, plum], [0.4, mustard]] as const) {
    const pillow = add(new THREE.SphereGeometry(0.3, 14, 10), m, BED.x - 1.0, 0.56, BED.z + z);
    pillow.scale.set(0.8, 0.45, 1.2);
  }
  for (const [sx, sz] of [[-1.25, -0.7], [-1.25, 0.7], [1.25, -0.7], [1.25, 0.7]]) {
    add(box(0.14, 0.14, 0.14), brass, BED.x + sx, 0.08, BED.z + sz);
  }
  solid(BED.x, BED.z, 2.7, 1.6, 0.48);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = add(cyl(0.025, 0.03, 1.25, 8), darkWood, SCOPE.x + Math.cos(a) * 0.24, 0.58, SCOPE.z + Math.sin(a) * 0.24);
    leg.rotation.set(Math.sin(a) * -0.4, 0, Math.cos(a) * 0.4);
  }
  const tube = new THREE.Group();
  tube.position.set(SCOPE.x, 1.25, SCOPE.z);
  tube.rotation.set(0, -0.6, 0.8);
  group.add(tube);
  add(cyl(0.11, 0.09, 1.05), brass, 0, 0, 0, tube).rotation.z = -Math.PI / 2;
  add(cyl(0.13, 0.13, 0.12), darkWood, 0.52, 0, 0, tube).rotation.z = -Math.PI / 2;
  add(cyl(0.05, 0.05, 0.16), darkWood, -0.58, 0, 0, tube).rotation.z = -Math.PI / 2;
  solid(SCOPE.x, SCOPE.z, 0.6, 0.6, 1.3);

  const leafGeo = keep(new THREE.IcosahedronGeometry(0.2, 0));
  const bloomGeo = keep(new THREE.SphereGeometry(0.04, 6, 5));
  const greens = ['#4f7a4a', '#6a9454', '#3f6b52'].map((c) => mat(c, 1, 0, 0.1));
  const blooms = ['#ffd3e0', '#ffe27a', '#b9c8ff'].map((c) => light(c));
  for (const [deg, u] of [[0, 4.2], [60, -2.6], [60, 2.4], [300, -2.2], [300, 3.0]]) {
    const p = onWall(face, deg, u, 0.62);
    const pot = add(box(1.5, 0.45, 0.55), wood, p.x, 0.22, p.z);
    pot.rotation.y = p.rot;
    solid(p.x, p.z, 0.9, 0.9, 0.5);
    for (let i = 0; i < 11; i++) {
      const q = onWall(face, deg, u + (i / 10 - 0.5) * 1.3, 0.62 + (Math.random() - 0.5) * 0.25);
      const y = 0.52 + Math.random() * 0.2;
      add(leafGeo, greens[i % 3], q.x, y, q.z).rotation.set(i, i * 2, 0);
      if (i % 2 === 0) add(bloomGeo, blooms[i % 3], q.x, y + 0.2, q.z);
    }
  }

  const corner = (deg: number) => {
    const a = THREE.MathUtils.degToRad(deg);
    return new THREE.Vector3(Math.cos(a) * radius, wallHeight - 0.25, Math.sin(a) * radius);
  };
  const bulbGeo = keep(new THREE.SphereGeometry(0.055, 8, 6));
  const bulbMat = light('#ffd58a');
  const wireMat = keep(new THREE.LineBasicMaterial({ color: '#2a2430' }));
  const strands: THREE.Vector3[] = [];
  const sockets: THREE.Vector3[] = [];
  for (const [from, to, sag] of [[330, 30, 0.9], [30, 90, 0.9], [270, 330, 0.9], [270, 30, 1.5], [330, 90, 1.5], [150, 270, 1.1]]) {
    const a = corner(from);
    const b = corner(to);
    const points = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(Math.PI * t) * sag;
      return p;
    });
    for (let i = 1; i < points.length; i++) strands.push(points[i - 1], points[i]);
    for (let i = 1; i < points.length; i += 2) sockets.push(points[i]);
  }
  group.add(new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(strands)), wireMat));
  const bulbs = keep(new THREE.InstancedMesh(bulbGeo, bulbMat, sockets.length));
  const lampPose = new THREE.Matrix4();
  sockets.forEach((point, i) => bulbs.setMatrixAt(i, lampPose.makeTranslation(point.x, point.y - 0.07, point.z)));
  bulbs.computeBoundingSphere();
  group.add(bulbs);

  const lanternMat = light('#ffbf6b', 0.92);
  for (const [x, z] of [[8.6, -2.3], [8.6, 2.3], [5.3, -4.6], [-1.6, 6.6], [6.0, 5.2]]) {
    add(box(0.26, 0.06, 0.26), darkWood, x, 0.03, z);
    add(box(0.18, 0.26, 0.18), lanternMat, x, 0.19, z);
    add(new THREE.ConeGeometry(0.19, 0.13, 4), darkWood, x, 0.39, z).rotation.y = Math.PI / 4;
  }

  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = dotCanvas.height = 32;
  const dctx = dotCanvas.getContext('2d');
  if (dctx) {
    const g = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = g;
    dctx.fillRect(0, 0, 32, 32);
  }
  const dot = keep(new THREE.CanvasTexture(dotCanvas));
  const cloud = (count: number, color: string, size: number) => {
    const pos = new Float32Array(count * 3);
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = keep(new THREE.PointsMaterial({ color, size: size * 1.7, map: dot, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    const points = new THREE.Points(geo, m);
    points.frustumCulled = false;
    group.add(points);
    return { pos, geo };
  };
  const flies = cloud(45, '#d8ff8a', 0.07);
  const flyHome = Array.from({ length: 45 }, () => {
    const a = (Math.random() * 130 - 65) * (Math.PI / 180);
    const d = 4.5 + Math.random() * 5;
    return [Math.cos(a) * d, 0.5 + Math.random() * 2.2, Math.sin(a) * d, Math.random() * 100];
  });
  const embers = cloud(24, '#ffb45a', 0.045);
  const steam = cloud(10, '#3a4250', 0.09);

  const bedSpot: RestSpot = {
    x: room.center.x + BED.x + 0.9,
    y: 0.48,
    z: room.center.z + BED.z,
    yaw: Math.PI / 2,
    exitX: room.center.x + BED.x,
    exitZ: room.center.z + BED.z + 1.3,
  };
  const seats = SEATS.map((s) => {
    const yaw = Math.atan2(FIRE.x - s.x, FIRE.z - s.z);
    const spot: RestSpot = {
      sit: true,
      x: room.center.x + s.x,
      y: 0,
      z: room.center.z + s.z,
      yaw,
      exitX: room.center.x + s.x + Math.sin(yaw) * 0.85,
      exitZ: room.center.z + s.z + Math.cos(yaw) * 0.85,
    };
    return { ...s, spot };
  });
  const seat = () => seats.find((s) => near(s.x, s.z));

  let state: RoomPlayerState | null = null;
  let looking = 0;

  const near = (x: number, z: number): boolean =>
    !!state && state.roomId === room.id &&
    Math.hypot(state.position.x - room.center.x - x, state.position.z - room.center.z - z) < REACH;

  const onKey = (e: KeyboardEvent): void => {
    if (!matchesAction(e, 'interact') || e.repeat || !state || state.roomId !== room.id) return;
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (state.resting()) state.rest(null);
    else if (near(BED.x, BED.z)) state.rest(bedSpot);
    else if (seat()) state.rest(seat()!.spot);
    else if (near(SCOPE.x, SCOPE.z) && looking <= 0) {
      looking = 12;
      state.face?.(room.center.x + SCOPE.x, room.center.z + SCOPE.z);
      state.act('reach');
      state.device('windChime', 0.5);
    }
  };
  window.addEventListener('keydown', onKey);

  let time = 0;
  let cricket = 2;
  let breath = 3;

  return {
    group,
    obstacles: kit.obstacles,
    prompt: () => {
      if (!state || state.resting()) return null;
      const servicePrompt = service.prompt();
      if (servicePrompt) return servicePrompt;
      const at = (x: number, y: number, z: number) => new THREE.Vector3(room.center.x + x, y, room.center.z + z);
      if (near(BED.x, BED.z)) return { title: 'Uzan', at: at(BED.x, 1.1, BED.z), ready: true };
      const bank = seat();
      if (bank) return { title: 'Otur', at: at(bank.x, 1.1, bank.z), ready: true };
      if (near(SCOPE.x, SCOPE.z) && looking <= 0) return { title: 'Teleskoptan bak', at: at(SCOPE.x, 1.75, SCOPE.z), ready: true };
      return null;
    },
    update: (dt, _uv, player) => {
      state = player;
      service.update(dt, player);
      time += dt;
      const dx = player.position.x - room.center.x;
      const dz = player.position.z - room.center.z;
      const far = Math.hypot(dx, dz);
      const inside = player.roomId === room.id;
      const resting = inside && player.resting();

      dome.mesh.visible = player.previewTime===undefined ? far < radius * 2.2 : player.previewTime>=0;
      looking = Math.max(0, looking - dt);
      const u = dome.uniforms;
      u.time.value = time;
      u.known.value = game.journalRead ? 1 : 0;
      for(let i=0;i<3;i++) u.traces.value.setComponent(i,game.openLocks.includes('core'+i)?1:0);
      if(player.previewTime!==undefined){
        u.reveal.value=THREE.MathUtils.smoothstep(player.previewTime,0,1.55);
        return;
      }
      u.reveal.value = THREE.MathUtils.damp(u.reveal.value, looking > 0 ? 1 : resting ? 0.55 : game.journalRead ? 0.7 : 0, looking > 0 || resting ? 0.5 : 1.5, dt);

      player.breeze(inside ? 1 : THREE.MathUtils.clamp(1 - (far - apothem) / 6, 0, 1) * 0.4);

      if (!dome.mesh.visible) return;

      const flick = 0.82 + Math.sin(time * 11) * 0.1 + Math.sin(time * 23.7) * 0.08;
      fireLight.intensity = 26 * flick;
      flames.forEach((f, i) => {
        f.scale.set(1 + Math.sin(time * 9 + i) * 0.12, flick + Math.sin(time * (7 + i * 2.3) + i * 2) * 0.22, 1 + Math.cos(time * 8 + i) * 0.12);
        f.rotation.y = time * (i % 2 ? 1.4 : -1.1);
      });
      for (let i = 0; i < 24; i++) {
        const t = (time * 0.35 + i / 24) % 1;
        embers.pos.set([FIRE.x + Math.sin(i * 7 + time) * 0.25 * t, 0.3 + t * 1.9, FIRE.z + Math.cos(i * 5 + time * 0.8) * 0.25 * t], i * 3);
      }
      for (let i = 0; i < 10; i++) {
        const t = (time * 0.3 + i / 10) % 1;
        steam.pos.set([TEA.x + 0.28 + Math.sin(i * 3 + time) * 0.05, 0.45 + t * 0.55, TEA.z], i * 3);
      }
      flyHome.forEach(([x, y, z, s], i) => {
        flies.pos.set([
          x + Math.sin(time * 0.3 + s) * 0.8,
          y + Math.sin(time * 0.7 + s * 2) * 0.3,
          z + Math.cos(time * 0.23 + s) * 0.8,
        ], i * 3);
      });
      embers.geo.attributes.position.needsUpdate = true;
      steam.geo.attributes.position.needsUpdate = true;
      flies.geo.attributes.position.needsUpdate = true;

      bulbMat.color.set('#ffd58a').multiplyScalar(0.92 + Math.sin(time * 1.3) * 0.08);
      const heat = Math.hypot(dx - FIRE.x, dz - FIRE.z);
      if (inside || far < radius * 1.4) player.fire(inside ? THREE.MathUtils.clamp(1.1 - heat / 10, 0.2, 1) : 0.08);
      if (!inside) return;

      cricket -= dt;
      if (cricket <= 0) {
        cricket = 0.8 + Math.random() * 2.6;
        const angle = Math.random() * Math.PI * 2;
        player.device('cricket', 0.25 + Math.random() * 0.4, {
          x: room.center.x + Math.sin(angle) * apothem * 0.85,
          y: 0.15,
          z: room.center.z + Math.cos(angle) * apothem * 0.85,
        });
      }
      if (game.openLocks.includes('kacis20')) return;
      breath -= dt;
      if (breath <= 0) {
        breath = 4 + Math.random() * 3;
        const p = onWall(apothem, DOOR_20, 0);
        const bx = room.center.x + p.x - player.position.x;
        const bz = room.center.z + p.z - player.position.z;
        const gain = THREE.MathUtils.clamp(1 - Math.hypot(bx, bz) / 8, 0, 1);
        if (gain > 0.05) player.device('breath', gain * 0.8, { x: room.center.x + p.x, y: 1.4, z: room.center.z + p.z });
      }
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      service.dispose();
      setZone(ZONE.sky, 0, 0, 0, 1, '#000000', 0);
      fireLight.dispose();
      dome.dispose();
      kit.dispose();
    },
  };
}

const room19: RoomModule = { id: MAINTENANCE.courtRoom, openSky: true, exteriorOpening: maintenanceOpening, build: buildRoom19 };

const HEARING = [0, 2.5, 10, 18, 22];
const NOTICE = [0, 1.85, 3.1, 6.5, 10];
const LISTEN = 0.55;
const COIL = 0.56;
const LEAP = 0.61;
const RECOVER = 1.7;
const THROW_RANGE = 10;
type Mode = 'sleep' | 'listen' | 'stalk' | 'search' | 'return' | 'coil' | 'lunge' | 'impact' | 'recover';
export const KEEPER_CLEARANCE = 1.25;

export function keeperLayout(radius: number) {
  const scale = radius / 12;
  const point = (x: number, z: number) => new THREE.Vector2(x * scale, z * scale);
  const blocks = [
    { x: -3.75, z: -4.5, w: 2.98, d: 1.6, h: 2.08 },
    { x: 3.85, z: -4.75, w: 2.7, d: 1.55, h: 2.3 },
    { x: 0, z: 1.25, w: 3.5, d: 1.65, h: 2.55 },
    { x: -5.9, z: 1.7, w: 1.55, d: 2.5, h: 1.62 },
    { x: 5.95, z: 1.65, w: 1.6, d: 2.45, h: 1.94 },
  ].map(({ x, z, w, d, h }) => ({ x: x * scale, z: z * scale, w: w * scale, d: d * scale, h }));
  const grates = [
    { x: 0, z: -8.14, w: 2.85, d: 1.38 },
    { x: -4.35, z: 0.4, w: 1.56, d: 1.6 },
    { x: 4.4, z: -0.55, w: 1.6, d: 1.8 },
  ].map(({ x, z, w, d }) => ({ x: x * scale, z: z * scale, w: w * scale, d: d * scale }));
  return {
    scale,
    apothem: radius * Math.sqrt(3) / 2,
    nest: point(-0.55, 5.65),
    entry: point(-Math.sqrt(3) * 3, -9),
    exit: point(Math.sqrt(3) * 3, -9),
    stones: [point(-5, -7), point(2.1, -6.22), point(-3.27, 2.32)],
    blocks,
    grates,
  };
}

export type KeeperLayout = ReturnType<typeof keeperLayout>;

const normals = Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)));

function insetBlocks(layout: KeeperLayout, margin: number) {
  return layout.blocks.map(b => ({
    left: b.x - b.w / 2 - margin,
    right: b.x + b.w / 2 + margin,
    near: b.z - b.d / 2 - margin,
    far: b.z + b.d / 2 + margin,
  }));
}

type Rect = ReturnType<typeof insetBlocks>[number];

function crossing(a: THREE.Vector2, b: THREE.Vector2, rect: Rect) {
  let enter = 0, leave = 1;
  for (const [start, delta, lo, hi] of [
    [a.x, b.x - a.x, rect.left, rect.right],
    [a.y, b.y - a.y, rect.near, rect.far],
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (start < lo || start > hi) return 1;
      continue;
    }
    const t0 = (lo - start) / delta, t1 = (hi - start) / delta;
    enter = Math.max(enter, Math.min(t0, t1));
    leave = Math.min(leave, Math.max(t0, t1));
    if (enter > leave) return 1;
  }
  return enter;
}

export function keeperNavigation(layout: KeeperLayout) {
  const clear = KEEPER_CLEARANCE * layout.scale;
  const inner = layout.apothem - 1.48 * layout.scale;
  const walkBlocks = insetBlocks(layout, clear);
  const sightBlocks = insetBlocks(layout, 0);
  const bodyBlocks = insetBlocks(layout, clear + 0.22 * layout.scale);
  const inside = (p: THREE.Vector2, depth: number) => normals.every(n => n.dot(p) <= depth + 1e-6);
  const walkable = (p: THREE.Vector2) => inside(p, inner) &&
    walkBlocks.every(b => p.x <= b.left || p.x >= b.right || p.y <= b.near || p.y >= b.far);
  const clearLine = (a: THREE.Vector2, b: THREE.Vector2) => walkBlocks.every(r => crossing(a, b, r) >= 1);
  const nodes = walkBlocks.flatMap(b => [
    new THREE.Vector2(b.left - 0.04, b.near - 0.04),
    new THREE.Vector2(b.left - 0.04, b.far + 0.04),
    new THREE.Vector2(b.right + 0.04, b.near - 0.04),
    new THREE.Vector2(b.right + 0.04, b.far + 0.04),
  ]).filter(walkable);
  const graph = nodes.map((a, i) => nodes.flatMap((b, j) =>
    i !== j && clearLine(a, b) ? [{ index: j, distance: a.distanceTo(b) }] : []));

  const clamp = (p: THREE.Vector2, depth = inner) => {
    const result = p.clone();
    for (let i = 0; i < 2; i++) for (const n of normals) {
      const overlap = n.dot(result) - depth;
      if (overlap > 0) result.addScaledVector(n, -overlap);
    }
    return result;
  };
  const target = (p: THREE.Vector2) => {
    const q = clamp(p);
    if (walkable(q)) return q;
    const candidates = nodes.slice();
    for (const b of walkBlocks) {
      if (q.x <= b.left || q.x >= b.right || q.y <= b.near || q.y >= b.far) continue;
      candidates.push(new THREE.Vector2(b.left - 0.045, q.y), new THREE.Vector2(b.right + 0.045, q.y),
        new THREE.Vector2(q.x, b.near - 0.045), new THREE.Vector2(q.x, b.far + 0.045));
    }
    return candidates.filter(walkable).reduce((best, c) =>
      c.distanceToSquared(q) < best.distanceToSquared(q) ? c : best, layout.nest).clone();
  };
  const waypoint = (from: THREE.Vector2, to: THREE.Vector2) => {
    if (clearLine(from, to)) return to;
    const distance = nodes.map(n => clearLine(from, n) ? from.distanceTo(n) : Infinity);
    const first = nodes.map((_, i) => i);
    const seen = new Set<number>();
    let best = Infinity;
    let result = from;
    for (let i = 0; i < nodes.length; i++) {
      let next = -1;
      for (let j = 0; j < nodes.length; j++) {
        if (!seen.has(j) && distance[j] < (next < 0 ? best : distance[next])) next = j;
      }
      if (next < 0) break;
      seen.add(next);
      const remaining = nodes[next].distanceTo(to);
      if (distance[next] + remaining < best && clearLine(nodes[next], to)) {
        best = distance[next] + remaining;
        result = nodes[first[next]];
      }
      for (const edge of graph[next]) {
        const cost = distance[next] + edge.distance;
        if (cost >= distance[edge.index]) continue;
        distance[edge.index] = cost;
        first[edge.index] = first[next];
      }
    }
    return result;
  };

  return {
    target,
    waypoint,
    occluded: (a: THREE.Vector2, b: THREE.Vector2) => sightBlocks.some(r => crossing(a, b, r) < 1),
    charge: (a: THREE.Vector2, b: THREE.Vector2) => {
      const limit = clamp(b);
      const fraction = Math.min(1, ...bodyBlocks.map(r => crossing(a, limit, r)));
      return a.clone().lerp(limit, fraction < 1 ? Math.max(0, fraction - 0.025) : 1);
    },
    stone: (a: THREE.Vector2, b: THREE.Vector2) => {
      const limit = clamp(b, layout.apothem - 0.53);
      const fraction = Math.min(1, ...sightBlocks.map(r => crossing(a, limit, r)));
      return a.clone().lerp(limit, fraction < 1 ? Math.max(0, fraction - 0.02) : 1);
    },
  };
}

function buildKeeperLair(root: THREE.Group, kit: Kit, layout: KeeperLayout, face: number, height: number, ceiling: boolean) {
  const { mats } = kit;
  const room = new THREE.Group();
  room.name = 'keeper-maintenance-bay';
  root.add(room);
  const wet = kit.std('#28151a', 0.21, 0.44);
  const black = kit.std('#202025', 0.36, 0.8);
  const darkCopper = kit.std('#67402f', 0.58, 0.57);
  const amber = kit.flat('#bd712b');
  const { scale: s, nest } = layout;
  const parts = kit.batch(room);
  const { add } = parts;

  for (let deg = 0; deg < 360; deg += 60) {
    const at = (u: number, y: number, inset: number, mat: THREE.Material, geometry: THREE.BufferGeometry) => {
      const p = onWall(face, deg, u * s, inset);
      add(mat, geometry, p.x, y, p.z, p.rot);
    };
    const run = 2 * (face - 0.15) / Math.sqrt(3) - 0.38;
    at(0, height - 1.34, 0.14, darkCopper, cylinder(0.119, run, 20).rotateZ(quarterTurn));
    at(0, height - 1.01, 0.13, mats.iron, cylinder(0.069, run, 16).rotateZ(quarterTurn));
    const angle = THREE.MathUtils.degToRad(deg + 30);
    const corner = (face - 0.15) / Math.cos(Math.PI / 6);
    for (const [y, r, mat] of [[height - 1.34, 0.153, darkCopper], [height - 1.01, 0.086, mats.iron]] as const) {
      add(mat, new THREE.SphereGeometry(r, 14, 8), Math.cos(angle) * corner, y, Math.sin(angle) * corner);
    }
    for (const side of [-1, 1]) {
      for (const u of [2.65, 4.57]) {
        at(side * u, 1.58, 0.054, black, shell(1.75 * s, 2.76, 0.16, 0.18));
        at(side * u, 1.58, 0.14, mats.iron, frame(1.61 * s, 2.61, 0.17, 0.052, 0.04));
        at(side * u, 1.27, 0.147, mats.enamel, shell(1.29 * s, 1.38, 0.062, 0.16));
        for (const offset of [-0.6, 0.6]) for (const y of [0.49, 2.68]) {
          at(side * u + offset, y, 0.169, mats.brass, socket(0.034, 0.031, 6));
        }
        for (const y of [0.7, 0.83, 0.96]) {
          at(side * u, y, 0.186, mats.rubber, shell(0.94 * s, 0.046, 0.023, 0.014).rotateX(-0.3));
        }
        at(side * u, height - 1.34, 0.16, mats.iron, cylinder(0.166, 0.17, 16).rotateZ(quarterTurn));
      }
      at(side * 1.52, 1.55, 0.105, mats.rubber, cylinder(0.041, 3.1, 10));
      for (const y of [0.47, 1.74, 2.83]) at(side * 1.52, y, 0.11, mats.iron, cylinder(0.069, 0.12, 10));
    }
  }

  const cover = new THREE.Group();
  cover.name = 'keeper-cover-baffles';
  room.add(cover);
  const covers = kit.batch(cover);
  for (const [i, b] of layout.blocks.entries()) {
    covers.add(mats.iron, shell(b.w - 0.035, b.h, b.d - 0.035, 0.21), b.x, b.h / 2, b.z);
    covers.add(black, shell(b.w + 0.02, 0.16, b.d + 0.016, 0.07), b.x, 0.09, b.z);
    covers.add(mats.enamel, shell(b.w - 0.032, 0.123, b.d + 0.012, 0.06), b.x, b.h - 0.066, b.z);
    for (const side of [-1, 1]) {
      const z = b.z + side * b.d / 2;
      covers.add(mats.rubber, frame(b.w - 0.135, b.h - 0.3, 0.147, 0.096, 0.047), b.x, b.h / 2, z);
      for (const x of [-1, 0, 1]) {
        const px = b.x + x * (b.w * 0.29);
        covers.add(black, shell(b.w * 0.22, b.h * 0.59, 0.05, 0.095), px, b.h * 0.51, z + side * 0.018);
        covers.add(darkCopper, shell(0.105, b.h * 0.53, 0.065, 0.034).rotateZ(0.16 * side),
          px, b.h * 0.51, z + side * 0.055);
        for (const y of [0.27, b.h - 0.27]) covers.add(mats.edge, socket(0.04, 0.038, 6), px, y, z + side * 0.035);
      }
    }
    for (const side of [-1, 1]) {
      const x = b.x + side * (b.w / 2 - 0.22);
      covers.add(mats.brass, hose([[x, b.h - 0.018, b.z - 0.16], [x, b.h + 0.10, b.z - 0.1],
        [x, b.h + 0.10, b.z + 0.1], [x, b.h - 0.018, b.z + 0.16]], 0.027, 12));
    }
    if (i < 2) {
      const z = b.z - b.d / 2 - 0.04;
      covers.add(mats.rubber, shell(0.56, 0.093, 0.045, 0.036), b.x, 0.38, z);
      covers.add(amber, shell(0.443, 0.03, 0.021, 0.01), b.x, 0.38, z - 0.03);
    }
  }
  covers.finish();
  cover.traverse(node => { if (node instanceof THREE.Mesh) node.castShadow = true; });

  for (const g of layout.grates) {
    add(mats.rubber, shell(g.w, g.d, 0.038, 0.105).rotateX(-quarterTurn), g.x, 0.018, g.z);
    add(mats.iron, frame(g.w - 0.027, g.d - 0.027, 0.092, 0.069, 0.038).rotateX(-quarterTurn), g.x, 0.029, g.z);
    const bars = Math.ceil(g.w / 0.17);
    for (let i = 1; i < bars; i++) {
      const x = g.x + g.w * (i / bars - 0.5);
      add(mats.iron, shell(0.078, g.d - 0.083, 0.028, 0.022).rotateX(-quarterTurn), x, 0.038, g.z);
    }
    for (const side of [-1, 1]) {
      add(mats.brass, shell(g.w * 0.72, 0.063, 0.023, 0.021).rotateX(-quarterTurn), g.x, 0.054, g.z + side * (g.d / 2 - 0.091));
    }
  }

  for (const [i, p] of layout.stones.entries()) {
    add(black, shell(0.59, 0.43, 0.035, 0.087).rotateX(-quarterTurn), p.x, 0.022, p.y);
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI * 2 / 6 + i;
      add(mats.iron, new THREE.DodecahedronGeometry(0.058 + k * 0.006), p.x + Math.cos(a) * 0.155, 0.075, p.y + Math.sin(a) * 0.138);
    }
  }

  add(wet, new THREE.CircleGeometry(2.55 * s, 47).scale(1, 0.84, 1).rotateX(-quarterTurn), nest.x, 0.005, nest.y);
  for (let i = 0; i < 24; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt(i / 24) * 2.56 * s;
    const x = nest.x + Math.cos(a) * r;
    const z = nest.y + Math.sin(a) * r * 0.82;
    add(i % 3 ? mats.rubber : darkCopper, shell(0.54 + (i % 3) * 0.14, 0.11, 0.04, 0.042)
      .rotateZ(i * 1.74).rotateX(-quarterTurn), x, 0.03 + (i % 4) * 0.009, z);
  }
  for (const [u, depth, a] of [[-1.43, -0.62, 0.2], [0.79, -1.37, -0.29], [2.51, -2.32, -0.56]]) {
    for (let i = 0; i < 4; i++) {
      const x = nest.x + (u + i * 0.108) * s;
      const z = nest.y + depth * s - i * 0.09;
      add(wet, shell(0.052, (0.68 + i * 0.078) * s, 0.012, 0.015).rotateZ(a + i * 0.076).rotateX(-quarterTurn),
        x, 0.023 + i * 0.003, z);
    }
  }

  for (const [x, z, yaw] of [[-4.55, -7.46, -0.48], [-2.45, -6.53, -0.15], [-0.72, -6.45, 0.065],
    [0.97, -6.48, 0.08], [2.48, -6.76, 0.36], [4.12, -7.61, 0.56]]) {
    add(mats.enamel, shell(0.53, 0.164, 0.034, 0.049).rotateX(-quarterTurn), x * s, 0.02, z * s, yaw);
    add(amber, shell(0.39, 0.034, 0.019, 0.012).rotateX(-quarterTurn), x * s, 0.041, z * s, yaw);
  }

  const exitNormal = new THREE.Vector2(0.5, -Math.sqrt(3) / 2);
  const exitRoot = new THREE.Group();
  exitRoot.name = 'keeper-exit-service-light';
  exitRoot.position.set(layout.exit.x - exitNormal.x * 0.27, 0, layout.exit.y - exitNormal.y * 0.27);
  exitRoot.rotation.y = -Math.PI / 6;
  room.add(exitRoot);
  const threshold = kit.batch(exitRoot);
  const exitLens = kit.flat('#73b6a5');
  for (const side of [-1, 1]) {
    threshold.add(mats.iron, shell(0.166, 1.94, 0.155, 0.067), side * 1.01, 0.99, 0.035);
    threshold.add(exitLens, shell(0.042, 1.45, 0.021, 0.02), side * 1.01, 1.01, 0.123);
    for (const y of [0.25, 1.8]) threshold.add(mats.brass, socket(0.038, 0.042, 6), side * 1.01, y, 0.115);
  }
  threshold.add(mats.iron, shell(2.28, 0.215, 0.83, 0.1), 0, 2.12, 0.24);
  threshold.add(exitLens, shell(1.46, 0.027, 0.024, 0.01), 0, 2.082, 0.667);
  threshold.finish();

  if (ceiling) {
    for (const z of [-8.35, -4.53, -0.25, 4.7, 7.75]) {
      const span = (layout.apothem - Math.abs(z * s) / Math.sqrt(3)) - 0.32;
      const at = z * s;
      add(mats.enamel, shell(span * 2, 0.22, 0.23, 0.07), 0, height - 0.127, at);
      add(mats.rubber, shell(span * 1.8, 0.1, 0.12, 0.04), 0, height - 0.254, at);
      for (const side of [-1, 1]) {
        add(darkCopper, hose([[side * (span - 0.04), height - 0.97, at],
          [side * (span - 0.18), height - 0.45, at], [side * (span - 0.46), height - 0.22, at],
          [side * (span - 0.96), height - 0.21, at]], 0.07, 18));
      }
    }
    const fixture = (x: number, z: number, y: number, lens: THREE.Material) => {
      add(mats.rubber, cylinder(0.054, height - y - 0.06), x, (height + y - 0.06) / 2, z);
      add(mats.iron, shell(0.66, 0.37, 0.21, 0.105).rotateX(-quarterTurn), x, y, z);
      add(lens, shell(0.47, 0.213, 0.069, 0.069).rotateX(-quarterTurn), x, y - 0.108, z);
      for (const off of [-0.164, 0, 0.164]) {
        add(mats.iron, shell(0.034, 0.28, 0.061, 0.014).rotateX(-quarterTurn), x + off, y - 0.152, z);
      }
    };
    fixture(nest.x + 2.3 * s, nest.y - 2.1 * s, height - 1.21, amber);
    fixture(nest.x - 2.4 * s, nest.y + 1.65 * s, height - 1.06, kit.flat('#5c7098'));
    fixture(-4.22 * s, -6.9 * s, height - 0.86, amber);
    for (const offset of [-0.18, 0, 0.2]) {
      add(mats.rubber, hose([[-3.4, height - 0.18, 3.17 + offset], [-2.53, height - 0.53, 4.26 + offset],
        [-1.52, height - 0.88, 4.67 + offset], [-0.45, height - 0.59, 4.93 + offset],
        [0.97, height - 0.24, 5.21 + offset]], 0.028, 28));
    }
  }
  parts.finish();

  const key = new THREE.PointLight('#cf8a61', 47, 12, 1.85);
  key.position.set(nest.x + 2.3 * s, height - 1.55, nest.y - 2.1 * s);
  const cold = new THREE.PointLight('#637cbd', 30, 10, 1.8);
  cold.position.set(nest.x - 2.4 * s, height - 1.41, nest.y + 1.65 * s);
  const exitLight = new THREE.PointLight('#75bdab', 18, 8, 1.75);
  exitLight.position.set(layout.exit.x - 0.9, 2.8, layout.exit.y + 1.3);
  const corridor = new THREE.PointLight('#c18143', 26, 9, 1.75);
  corridor.position.set(layout.entry.x + 1.6, 1.4, layout.entry.y + 2.4);
  root.add(key, cold, exitLight, corridor);
  return { key, cold };
}

function buildRoom20(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-20-keeper');
  const models = kit.keep(createKitTracker());
  const layout = keeperLayout(radius);
  const nav = keeperNavigation(layout);
  const { scale } = layout;
  const { key, cold } = buildKeeperLair(kit.group, models, layout, kit.face, wallHeight, CONFIG.world.showCeiling);
  for (const b of layout.blocks) kit.solid(b.x, b.z, b.w, b.d, b.h);
  setZone(ZONE.lair, room.center.x, room.center.z, layout.apothem, 0.66, '#150e15', 0.025);

  const model = createKeeper(kit.keep);
  model.root.name = 'keeper';
  model.root.scale.setScalar(scale);
  kit.group.add(model.root);

  const stone = models.std('#736970', 0.1, 0.8);
  const flyer = models.mesh(kit.group, stone, new THREE.DodecahedronGeometry(0.12));
  const marker = models.mesh(kit.group, models.flat('#7cccba'), new THREE.RingGeometry(0.17, 0.209, 24).rotateX(-Math.PI / 2));
  marker.raycast = () => {};
  const stoneMarks = layout.stones.map(p => beacon(kit.group, p.x, 0.47, p.y, 'take', 0.51));
  const pos = layout.nest.clone();
  const goal = layout.nest.clone();
  const direction = new THREE.Vector2();
  const pawWorld = new THREE.Vector3();
  const mouthWorld = new THREE.Vector3();
  const chargeStart = new THREE.Vector2();
  const chargeEnd = new THREE.Vector2();
  let state: RoomPlayerState | undefined;
  let inside = false;
  let mode: Mode = 'sleep';
  let timer = 0;
  let speed = 0;
  let yaw = Math.PI;
  let foot = 0;
  let stride = 0;
  let breath = 0.36;
  let grateRattle = 0;
  let suspicion = 0;
  let memory = 0;
  let decoy = 0;
  let time = 0;
  let flight: { from: THREE.Vector3; to: THREE.Vector3; elapsed: number; duration: number } | undefined;

  const at = (x: number, y: number, z: number) => new THREE.Vector3(room.center.x + x, y, room.center.z + z);
  const mouth = () => model.mouth.getWorldPosition(mouthWorld);
  const hearSound = (name: DeviceSound, gain: number, origin: THREE.Vector3 | (() => THREE.Vector3) = mouth) =>
    state?.device(name, gain, origin);
  const localPlayer = () => new THREE.Vector2(state!.position.x - room.center.x, state!.position.z - room.center.z);
  const nearExit = (p: THREE.Vector2) => p.distanceTo(layout.exit) < 1.73 * scale;
  const atDoor = (p: THREE.Vector2) => p.distanceTo(layout.exit) < 2.25 || p.distanceTo(layout.entry) < 1.8;
  const hasStone = () => !game.lampOut && game.slots[game.selected] === 'stone';
  const pile = (p: THREE.Vector2) => layout.stones.find(stones => stones.distanceTo(p) < 1.45);
  const bearing = (p: THREE.Vector2) => Math.atan2(p.x - pos.x, p.y - pos.y);
  const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const turn = (target: number, rate: number, dt: number) => {
    yaw += THREE.MathUtils.clamp(angleDiff(target, yaw), -rate * dt, rate * dt);
  };
  const syncPose = (dt: number, pose: KeeperPose) => {
    model.root.position.set(pos.x, 0, pos.y);
    model.root.rotation.y = yaw;
    model.update(dt, pose);
  };
  const enter = (next: Mode, duration = 0) => {
    mode = next;
    timer = duration;
  };
  const reset = () => {
    enter('sleep');
    pos.copy(layout.nest);
    goal.copy(pos);
    yaw = Math.PI;
    memory = suspicion = speed = decoy = stride = grateRattle = 0;
    breath = 0.32;
    flight = undefined;
    marker.visible = flyer.visible = false;
    for (const mark of stoneMarks) mark(0, false);
    syncPose(0, { mode: 'sleep', speed: 0, alert: 0, sniff: 0 });
  };
  reset();

  const aimSpot = (me: THREE.Vector2) => {
    const ray = state!.aim();
    const hit = new THREE.Vector2(ray.direction.x, ray.direction.z).setLength(THROW_RANGE).add(me);
    if (ray.direction.y < -0.055) {
      const t = -ray.origin.y / ray.direction.y;
      hit.set(ray.origin.x + ray.direction.x * t - room.center.x, ray.origin.z + ray.direction.z * t - room.center.z);
    }
    hit.sub(me).clampLength(0, THROW_RANGE).add(me);
    return nav.stone(me, hit);
  };

  const onKey = (e: KeyboardEvent) => {
    if (!state || state.roomId !== room.id || state.mauled || mode === 'impact' ||
        e.repeat || !matchesAction(e, 'interact') || (e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    const me = localPlayer();
    if (atDoor(me)) return;
    if (hasStone() && !flight) {
      const target = aimSpot(me);
      const from = new THREE.Vector3(me.x, state.position.y + 1.32, me.y);
      const to = new THREE.Vector3(target.x, 0.08, target.y);
      flight = { from, to, elapsed: 0, duration: 0.28 + from.distanceTo(to) * 0.057 };
      game.slots[game.selected] = null;
      state.act('throw');
      return;
    }
    if (!pile(me) || game.slots.includes('stone')) return;
    const slot = game.slots.indexOf(null);
    if (slot < 0) {
      state.act('deny');
      showNotice('Envanter dolu');
      return;
    }
    game.slots[slot] = 'stone';
    game.selected = slot;
    game.lampOut = false;
    state.act('reach');
  };
  window.addEventListener('keydown', onKey);

  const investigate = (p: THREE.Vector2, thrown: boolean) => {
    goal.copy(nav.target(p));
    memory = thrown ? 4 : 2.05;
    if (!thrown && (mode === 'listen' || mode === 'stalk')) return;
    hearSound('keeperListen', 0.47);
    enter('listen', LISTEN);
  };
  const updateStone = (dt: number) => {
    if (!flight) return;
    flight.elapsed += dt;
    const t = Math.min(1, flight.elapsed / flight.duration);
    flyer.visible = true;
    flyer.position.lerpVectors(flight.from, flight.to, t);
    flyer.position.y += Math.sin(Math.PI * t) * 0.85;
    flyer.rotation.x += 13 * dt;
    if (t < 1) return;
    const { x, z } = flight.to;
    flight = undefined;
    flyer.visible = false;
    hearSound('stone', 0.95, at(x, 0.09, z));
    if (mode === 'coil' || mode === 'lunge' || mode === 'recover') return;
    decoy = 5.2;
    suspicion = 0;
    investigate(new THREE.Vector2(x, z), true);
  };
  const sampleNoise = (me: THREE.Vector2, dt: number) => {
    if (!state) return;
    let level: number = state.impact ? 4 : state.noise;
    const grating = state.position.y < 0.18 && level > 0 && layout.grates.some(g =>
      Math.abs(g.x - me.x) < g.w / 2 && Math.abs(g.z - me.y) < g.d / 2);
    grateRattle = Math.max(0, grateRattle - dt);
    if (grating) {
      level = Math.max(level, state.crouched ? 2 : 3);
      if (grateRattle === 0) {
        grateRattle = state.crouched ? 0.63 : 0.34;
        hearSound('keeperClaw', state.crouched ? 0.2 : 0.52, at(me.x, 0.04, me.y));
      }
    }
    if (decoy > 0 || nearExit(me) || mode === 'coil' || mode === 'lunge' || mode === 'recover') return;
    const distance = me.distanceTo(pos);
    const concealed = nav.occluded(pos, me);
    const audible = distance < HEARING[level] * (concealed ? 0.47 : 1) * scale;
    const close = !concealed && distance < 1.86 * scale;
    suspicion = THREE.MathUtils.clamp(suspicion + (close ? 4.8 : audible ? NOTICE[level] : -2.9) * dt, 0, 1);
    if (suspicion < 1 && !(audible && (mode === 'stalk' || mode === 'listen'))) return;
    if (audible || close) investigate(me, false);
  };

  const walk = (dt: number, velocity: number) => {
    const via = nav.waypoint(pos, goal);
    direction.copy(via).sub(pos);
    const gap = direction.length();
    if (gap < 0.04) {
      speed = 0;
      return;
    }
    direction.multiplyScalar(1 / gap);
    const facing = Math.atan2(direction.x, direction.y);
    turn(facing, 7.1, dt);
    const aligned = Math.max(0, Math.cos(angleDiff(facing, yaw)));
    speed = THREE.MathUtils.damp(speed, velocity * aligned, 7.5, dt);
    const step = Math.min(gap, speed * dt);
    pos.addScaledVector(direction, step);
    stride += step;
    if (stride < (velocity > 3 ? 0.83 : 0.68) * scale) return;
    stride = 0;
    const paw = model.legs[foot++ % model.legs.length].paw;
    paw.getWorldPosition(pawWorld);
    hearSound('keeperPaw', velocity > 3 ? 0.51 : 0.32, pawWorld.clone().setY(0.09));
  };
  const coilAt = (me: THREE.Vector2) => {
    if (nav.occluded(pos, me)) return false;
    direction.copy(me).sub(pos).normalize();
    const wanted = Math.min(5.8 * scale, pos.distanceTo(me) + 0.38 * scale);
    chargeStart.copy(pos);
    chargeEnd.copy(nav.charge(pos, pos.clone().addScaledVector(direction, wanted)));
    if (chargeEnd.distanceTo(pos) < 0.68 * scale) return false;
    speed = 0;
    enter('coil', COIL);
    hearSound('keeperClaw', 0.46, at(pos.x, 0.1, pos.y));
    return true;
  };
  const contact = (me: THREE.Vector2, from: THREE.Vector2) => {
    if (!state || state.mauled || state.previewTime !== undefined || (__LOCAL__ && tools.ghostActive) ||
        state.position.y > 1.15 || nearExit(me) || nav.occluded(pos, me)) return false;
    direction.copy(chargeEnd).sub(chargeStart).normalize();
    const dx = me.x - pos.x, dz = me.y - pos.y;
    const forward = direction.x * dx + direction.y * dz;
    const across = direction.x * dz - direction.y * dx;
    return forward >= -from.distanceTo(pos) - 0.15 && forward < 1.55 * scale && Math.abs(across) < 0.86 * scale;
  };
  const attack = (me: THREE.Vector2) => {
    if (!state) return;
    enter('impact');
    speed = 0;
    flight = undefined;
    flyer.visible = marker.visible = false;
    hearSound('keeperImpact', 1.02, at(me.x, 0.52, me.y));
    syncPose(0, { mode: 'impact', speed: 0, alert: 1, sniff: 0 });
    state.maul({
      yaw: Math.atan2(pos.x - me.x, pos.y - me.y),
      pose: (t, dt) => syncPose(dt, { mode: 'impact', speed: 0, alert: 1, sniff: 0, phase: Math.min(1, t / 0.8) }),
      end: reset,
    });
  };

  const tick = (dt: number, me: THREE.Vector2): KeeperPose => {
    timer = Math.max(0, timer - dt);
    memory = Math.max(0, memory - dt);
    decoy = Math.max(0, decoy - dt);
    const distance = pos.distanceTo(me);
    const look = bearing(goal);
    if (mode === 'sleep') {
      breath -= dt;
      if (breath <= 0) {
        hearSound('keeperSleep', 0.46);
        breath = 2.6 + Math.random() * 0.62;
      }
    } else if (mode === 'listen') {
      turn(look, 2.75, dt);
      if (timer === 0) enter('stalk');
    } else if (mode === 'stalk') {
      if (!decoy && !nearExit(me) && memory > 0.25 && distance > 0.45 * scale && distance < 6.4 * scale &&
          Math.abs(angleDiff(bearing(me), look)) < 0.52 && coilAt(me)) {
        return { mode: 'coil', speed: 0, phase: 0, alert: 1, sniff: 0 };
      }
      if (pos.distanceTo(goal) < 0.24 || memory === 0) {
        speed = 0;
        enter('search', decoy ? 2.4 : 1.25);
      } else walk(dt, decoy ? 4.3 : 4.05);
    } else if (mode === 'search') {
      turn(look + Math.sin(time * 2.8) * 0.68, 1.6, dt);
      if (timer === 0) {
        goal.copy(layout.nest);
        enter('return');
      }
    } else if (mode === 'return') {
      walk(dt, 1.7);
      if (pos.distanceTo(goal) < 0.24) {
        speed = 0;
        suspicion = 0;
        enter('sleep');
      }
    } else if (mode === 'coil') {
      turn(bearing(chargeEnd), 7, dt);
      if (timer === 0) {
        enter('lunge', LEAP);
        hearSound('keeperCharge', 1);
      } else return { mode, speed: 0, alert: 1, sniff: 0, phase: 1 - timer / COIL };
    } else if (mode === 'lunge') {
      const phase = 1 - timer / LEAP;
      const previous = pos.clone();
      const travel = phase * phase * (2 - phase);
      pos.lerpVectors(chargeStart, chargeEnd, travel);
      speed = pos.distanceTo(previous) / Math.max(dt, 1e-6);
      if (contact(me, previous)) {
        attack(me);
        return { mode: 'impact', speed: 0, alert: 1, sniff: 0 };
      }
      if (timer > 0) return { mode, speed, alert: 1, sniff: 0, phase };
      speed = 0;
      hearSound('keeperImpact', 0.69, at(pos.x, 0.09, pos.y));
      hearSound('keeperRecover', 0.49);
      enter('recover', RECOVER);
    } else if (mode === 'recover') {
      if (timer > 0) return { mode, speed: 0, alert: 0.75, sniff: 0, phase: 1 - timer / RECOVER };
      enter('search', 1.15);
      suspicion = 0;
      memory = 0;
    }
    return {
      mode: mode === 'return' ? 'stalk' : mode,
      speed,
      alert: mode === 'sleep' ? 0 : 0.85,
      sniff: mode === 'search' || mode === 'listen' ? 1 : 0,
      turn: THREE.MathUtils.clamp(angleDiff(look, yaw) / 0.9, -1, 1),
    };
  };

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: () => {
      if (!state || state.roomId !== room.id || state.mauled || mode === 'impact') return null;
      const me = localPlayer();
      if (atDoor(me)) return null;
      if (hasStone() && !flight) return { title: 'Taşı fırlat', at: at(marker.position.x, 0.44, marker.position.z), ready: true };
      const p = !game.slots.includes('stone') && pile(me);
      return p ? { title: 'Taş al', at: at(p.x, 0.47, p.y), ready: true } : null;
    },
    update: (dt, _uv, player) => {
      state = player;
      const here = player.roomId === room.id;
      time += dt;
      if (!here) {
        if (inside) {
          hearSound('keeperListen', 0);
          reset();
        }
        inside = false;
        syncPose(dt, { mode: 'sleep', speed: 0, alert: 0, sniff: 0 });
        return;
      }
      inside = true;
      if (mode === 'impact') return;
      const me = localPlayer();
      const carrying = hasStone();
      stoneMarks.forEach(mark => mark(dt, !game.slots.includes('stone')));
      marker.visible = carrying && !flight && !atDoor(me);
      if (marker.visible) {
        const aim = aimSpot(me);
        marker.position.set(aim.x, 0.061, aim.y);
      }
      updateStone(dt);
      sampleNoise(me, dt);
      syncPose(dt, tick(dt, me));
      key.intensity = 47 + Math.sin(time * 1.6) * 2.2;
      cold.intensity = 30 + Math.sin(time * 0.51) * 1.6;
    },
    dispose: () => {
      hearSound('keeperListen', 0);
      window.removeEventListener('keydown', onKey);
      setZone(ZONE.lair, 0, 0, 0, 1, '#000000', 0);
      kit.dispose();
    },
  };
}

const room20: RoomModule = { id: 20, unlitCeiling: true, build: buildRoom20 };

const HALF = 1.14;

const room21 = make(21, '#4a3128', (p) => {
  const { kit } = p;
  setZone(ZONE.cell, p.room.center.x, p.room.center.z, kit.apothem, 0.4, '#0d0806', 0.04);
  const iron = kit.mat('#6b4030', 0.8, 0.65);
  const stone = [kit.mat('#4b4845', 0.95), kit.mat('#3b3937', 0.95)];
  const bone = kit.mat('#c7b99c', 0.9, 0.02, 0.19);
  const chalk = kit.mat('#a9a498', 1);
  const dirs = [toward(p, 22), toward(p, 8)];
  const source = new THREE.Group();
  const roof = new THREE.Group();
  const vault = new THREE.Group();
  vault.userData.ceiling = true;
  if (CONFIG.world.showCeiling) kit.group.add(vault);
  const height = CONFIG.world.wallHeight;
  const labelTop = CONFIG.world.doorHeight + PLATE_LIFT + PLATE_H/2;
  const spring = Math.max(3.38,labelTop+0.15);
  const rise = Math.min(1.08,height-spring-0.19);
  const bays = [1.91,4.68,7.45,kit.face-0.45];
  const arch = new THREE.TorusGeometry(1,0.11,8,28,Math.PI);
  const torches: THREE.Vector2[] = [];
  let time = 0;
  p.tick(dt => time += dt);
  const block = new THREE.BoxGeometry(1,1,1);
  const rod = new THREE.CylinderGeometry(0.038,0.046,3,8);
  const skull = new THREE.SphereGeometry(1,12,9);
  const rib = new THREE.TorusGeometry(0.17,0.014,5,14,Math.PI);
  const bowl = new THREE.LatheGeometry([[0,0],[0.11,0],[0.185,0.12],[0.16,0.12],[0.09,0.026],[0,0.026]].map(([x,y])=>new THREE.Vector2(x,y)),16);
  const rust = kit.mat('#8a4c2b',0.89,0.3);
  const soot = kit.mat('#201a19',0.93);
  const lining = kit.mat('#354047', 0.63, 0.48);
  const laneLight = kit.light('#d8a464', 0.88);
  const laneWidth = Math.min(2 * HALF - 0.24, Math.max(1.16, CONFIG.player.radius * 2 + 0.44));
  const laneHeight = CONFIG.player.height + 0.32;
  for (const d of dirs) {
    const row = new THREE.Group();
    row.rotation.y = Math.atan2(d.x,d.y);
    source.add(row);
    const roofRow = new THREE.Group();
    roofRow.rotation.copy(row.rotation);
    roof.add(roofRow);
    if (rise > 0.2) {
      for (const z of bays) {
        const rib = kit.add(arch,stone[0],0,spring,z,roofRow);
        rib.scale.set(1.04,rise,1.45);
        for (const sign of [-1,1]) {
          kit.add(block,stone[0],sign*1.033,(spring+3)/2,z,roofRow).scale.set(0.16,spring-3,0.3);
          kit.add(block,rust,sign*1.016,spring-0.05,z,roofRow).scale.set(0.2,0.1,0.35);
        }
      }
    }
    const box = (x:number,y:number,z:number,w:number,h:number,depth:number,material:THREE.Material,parent=row) => {
      const part = kit.add(block,material,x,y,z,parent);
      part.scale.set(w,h,depth);
      return part;
    };
    for (const [from, to] of [[2.15, 3.84], [5.48, 6.92]]) {
      const span = to - from;
      const z = (from + to) / 2;
      for (const side of [-1, 1]) {
        const x = side * (laneWidth / 2 + 0.065);
        const at = new THREE.Vector3(x, 0, z).applyQuaternion(row.quaternion);
        kit.obstacles.push({ x: p.room.center.x + at.x, z: p.room.center.z + at.z,
          w: 0.13, d: span, rot: row.rotation.y, y0: 0, y1: laneHeight });
        box(x, laneHeight / 2, z, 0.13, laneHeight, span, lining);
        box(x - side * 0.068, 0.22, z, 0.018, 0.035, span - 0.13, laneLight);
        for (const end of [from, to]) box(x, laneHeight / 2, end, 0.18, laneHeight, 0.08, rust);
      }
      if (CONFIG.world.showCeiling) {
        box(0, laneHeight + 0.06, z, laneWidth + 0.26, 0.12, span, lining, roofRow);
        const ceiling = new THREE.Vector3(0, 0, z).applyQuaternion(row.quaternion);
        kit.obstacles.push({ x: p.room.center.x + ceiling.x, z: p.room.center.z + ceiling.z,
          w: laneWidth + 0.26, d: span, rot: row.rotation.y, y0: laneHeight, y1: laneHeight + 0.12 });
        for (const x of [-0.27, 0.27]) {
          const pipe = kit.add(rod, rust, x, laneHeight - 0.018, z, roofRow);
          pipe.rotation.x = Math.PI / 2;
          pipe.scale.y = span / 3;
        }
      }
      for (let grate = from + 0.11; grate < to; grate += 0.17) {
        box(0, 0.018, grate, laneWidth - 0.11, 0.012, 0.041, iron).castShadow = false;
      }
    }
    for (const side of [-1,1]) {
      const x = side*HALF;
      const start = -Math.sign(d.y)*x/Math.sqrt(3);
      const end = kit.face-0.08;
      const span = end-start;
      const mid = (start+end)/2;
      const at = new THREE.Vector3(x,0,mid).applyQuaternion(row.quaternion);
      kit.obstacles.push({x:p.room.center.x+at.x,z:p.room.center.z+at.z,w:0.18,d:span,rot:row.rotation.y,y0:0,y1:height});
      for (const y of [0.17,1.16,2.88]) box(x,y,mid,0.128,0.09,span,iron);
      if (height > 3) box(x,(height+3)/2,mid,0.17,height-3,span,stone[1],roofRow);
      if (rise > 0.2) box(x-0.076*side,spring+0.06,mid,0.14,0.14,span,stone[0],roofRow);
      const count = Math.ceil(span/0.235);
      for (let i=0;i<count;i++) kit.add(rod,i%5 ? iron : rust,x,1.5,start+(i+0.5)*span/count,row);
      for (let i=0;i<3;i++) {
        const z = bays[i];
        box(x,1.5,z,0.17,3,0.16,rust);
        const far = bays[i+1];
        const length = far-z;
        box(side*3.23,1.5,z,4,3,0.14,soot);
        if(i===2) box(side*3.23,1.5,far,4,3,0.14,soot);
        box(side*5.12,1.5,z+length/2,0.16,3,length,soot);
        for(let course=0;course<7;course++){
          const y=0.21+course*0.43;
          for(let j=0;j<5;j++){
            const u=1.59+j*0.76+(course%2)*0.16;
            box(side*u,y,z,0.745,0.41,0.19,stone[(j+course)%2]);
            box(side*5.12,y,z+(j+0.5)*length/5,0.22,0.41,length/5-0.018,stone[(j+course)%2]);
          }
        }
        const total=3+Math.floor(Math.random()*12);
        for(let j=0;j<total;j++){
          const strike=j%5===4;
          const mark=box(side*(2.04+Math.floor(j/5)*0.63+(strike?0.15:(j%5)*0.1)),1.45+0.03*Math.sin(j),z+(strike?0.116:0.104),strike?0.54:0.022,strike?0.024:0.34,0.012,chalk);
          mark.rotation.z=strike?0.56:Math.random()*0.14;
        }
        const body = new THREE.Group();
        body.position.set(side*2.78,0,z+1.32);
        body.rotation.y = side*(0.25+i*0.38);
        row.add(body);
        kit.add(skull,bone,0,0.165,-0.71,body).scale.set(0.132,0.146,0.159);
        box(0,0.136,-0.55,0.16,0.092,0.11,bone,body);
        box(0,0.065,-0.19,0.05,0.05,0.71,bone,body);
        for(let k=0;k<7;k++) kit.add(rib,bone,0,0.065,-0.43+k*0.069,body).scale.setScalar(1.14-k*0.058);
        for(const sign of [-1,1]) {
          kit.add(skull,soot,sign*0.052,0.293,-0.685,body).scale.set(0.036,0.017,0.043);
          kit.add(skull,bone,sign*0.085,0.082,0.115,body).scale.set(0.094,0.054,0.105);
          for(let j=0;j<2;j++) {
            box(sign*(0.244+j*0.032),0.063,-0.29+j*0.31,0.034,0.04,0.31,bone,body).rotation.y=sign*(j ? -0.28 : 0.43);
            box(sign*(0.128+j*0.059),0.061,0.36+j*0.43,0.049,0.052,0.43,bone,body).rotation.y=sign*0.14;
          }
          const ankle = sign*0.218;
          kit.add(skull,bone,ankle,0.057,1.004,body).scale.set(0.064,0.052,0.075);
          kit.add(skull,bone,ankle,0.143,1.064,body).scale.set(0.067,0.038,0.035);
          for (let toe=0;toe<5;toe++) {
            const spread = (toe-2)*0.023;
            const x = ankle+sign*spread;
            const length = 0.102-toe*0.008;
            box(x,0.104,1.048,0.019,0.124,0.021,bone,body).rotation.x=0.46;
            box(x,0.157+length*0.49,1.079,0.018,length,0.022,bone,body).rotation.x=-0.15;
          }
          for(let k=0;k<4;k++) box(sign*(0.21+k*0.026),0.049,0.217,0.013,0.019,0.104,bone,body);
        }
        kit.add(bowl,rust,side*1.62,0.014,z+0.43,row);
      }
    }
  }
  const brick = new THREE.BoxGeometry(1.18,0.56,0.08);
  for (let w = 0; w < 6; w++) {
    const deg = w * 60;
    const a = THREE.MathUtils.degToRad(deg);
    const door = dirs.some((d) => d.x * Math.cos(a) + d.y * Math.sin(a) > 0.99);
    for (let row = 0; row*0.6+0.59 < height; row++) {
      for (let i = -4; i <= 4; i++) {
        const u = i * 1.24 + (row % 2) * 0.62;
        if (Math.abs(u) > kit.apothem / Math.sqrt(3) - 0.65 || (door && row*0.6+0.03 <= labelTop+0.12 &&
          Math.abs(u)-0.59 < Math.max(PLATE_W,CONFIG.world.doorWidth)/2+0.12)) continue;
        const at = onWall(kit.face, deg, u, 0.055 + ((i + row) & 1) * 0.02);
        kit.add(brick, stone[(row + i + 8) % 2], at.x, 0.31 + row * 0.6, at.z, source).rotation.y = at.rot;
      }
    }
    if (door) {
      const side = w === 2 ? 1 : -1;
      const point = onWall(kit.face,deg,side*0.91,kit.face-4.68);
      const holder = kit.add(block,iron,point.x,2.13,point.z,source);
      holder.rotation.y = point.rot;
      holder.scale.set(0.46,0.085,0.12);
      const inner = onWall(kit.face,deg,side*0.77,kit.face-4.68);
      kit.add(new THREE.CylinderGeometry(0.083,0.046,0.42,8),rust,inner.x,2.27,inner.z);
      kit.add(new THREE.CylinderGeometry(0.14,0.08,0.14,8),iron,inner.x,2.51,inner.z);
      const flame = kit.add(new THREE.ConeGeometry(0.085,0.26,8),kit.light('#ffad52'),inner.x,2.7,inner.z);
      flame.castShadow = false;
      p.tick(() => flame.scale.y = 1+0.045*Math.sin(time*4+w));
      const light = new THREE.PointLight('#ffad64',5.5,6,2);
      light.position.set(inner.x,2.76,inner.z);
      kit.group.add(light);
      torches.push(new THREE.Vector2(inner.x,inner.z));
      continue;
    }
    const t = onWall(kit.face, deg, 1.9, 0.28);
    kit.add(new THREE.CylinderGeometry(0.06, 0.04, 0.55, 6), iron, t.x, 2.25, t.z);
    const flame = kit.add(new THREE.ConeGeometry(0.13, 0.36, 7), kit.mat('#ff8a2a', 0.5, 0, 2.2), t.x, 2.7, t.z);
    torches.push(new THREE.Vector2(t.x,t.z));
    p.tick(() => flame.scale.y = 1 + 0.05*Math.sin(time*4+w) + 0.025*Math.sin(time*7.4+w));
    const light = new THREE.PointLight('#ff8636', 9, 9, 2);
    light.position.set(t.x * 0.93, 2.8, t.z * 0.93);
    kit.group.add(light);
  }

  kit.keep(batchDecor(kit.group,source,new Set([iron])));
  kit.keep(batchDecor(vault,roof,new Set()));
  let nearTorch = false;
  let cooldown = 0;
  p.tick((dt,player,inside,x,z) => {
    cooldown = Math.max(0,cooldown-dt);
    const near = inside && !player.mauled && player.previewTime === undefined
      && torches.some(t => Math.hypot(t.x-x,t.y-z) < (nearTorch ? 4.2 : 3.4));
    if (near && !nearTorch && !cooldown) {
      player.device('embers',0.075);
      cooldown = 16;
    }
    nearTorch = near;
  });
}, true);
room21.unlitCeiling = true;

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
  const sealMark = beacon(dais, 0, 2.95, 0, 'alert', 1.8);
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
    prompt: page.prompt,
    update: (dt, _uv, player) => {
      page.follow(player, dt);
      time += dt;
      const taken = game.openLocks.includes('kasa');
      sealMark(dt, !taken && quarantine.left > 0 && quarantine.armed);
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

const room22: RoomModule = { id: 22, build: buildSealArchive };

export const hazardRooms: RoomModule[] = [room09, room10, room11, room13, room19, room20, room21, room22, room23];
