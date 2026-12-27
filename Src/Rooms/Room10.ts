import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, createTheme, createMotes, createUse, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { createItemModel } from '../Player/Inventory';

const PANEL_ANGLE = Math.PI / 3;
const FILL_TIME = 10;
const DRAIN_TIME = 4;
const STILL_SPEED = 0.5;
const INSERT_TIME = 1.5;
const LEVER_TIME = 1.4;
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
  const brass = theme.flat('#e3b341', 0.15, 0.55);
  const green = theme.flat('#35d07f', 0.05);

  const tiles = theme.floor(['#2a2f3c', '#323848', '#262b37'], 0.56, 1);
  const pistons = theme.corners.map((angle, i) => {
    if (i % 2) return theme.tank(angle, radius * 0.8, steam).fill;
    theme.pillar(angle, radius * 0.82, amber);
    return null;
  });

  const panel = theme.at(PANEL_ANGLE, kit.face);
  theme.hive(PANEL_ANGLE, amber, 0, 3.5);
  for (const x of [-2.1, 2.1]) {
    hex(0.24, 3, theme.steel, x, 1.5, 0.15, panel);
    for (const y of [0.4, 1.5, 2.6]) ring(0.27, amber, x, y, 0.15, panel);
  }
  kit.add(new THREE.BoxGeometry(3.8, 2.3, 0.16), theme.dark, 0, 1.4, 0.06, panel);
  kit.add(new THREE.BoxGeometry(4.4, 0.16, 0.4), theme.steel, 0, 2.66, 0.12, panel);

  hex(0.48, 0.12, theme.steel, -1, 1.2, 0.18, panel).rotation.x = Math.PI / 2;
  const socketGlow = theme.flat('#ff4a3d', 0.8);
  ring(0.42, socketGlow, -1, 1.2, 0.26, panel).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(0.07, 0.16, 0.2), brass, -1 + s * 0.17, 1.2, 0.33, panel);
  const fuse = createItemModel('fuse');
  fuse.rotation.y = Math.PI / 2;
  fuse.scale.setScalar(1.5);
  panel.add(fuse);

  const pivot = new THREE.Group();
  pivot.position.set(1, 1.18, 0.26);
  panel.add(pivot);
  for (const x of [0.72, 1.28]) kit.add(new THREE.BoxGeometry(0.1, 0.36, 0.24), brass, x, 1.18, 0.22, panel);
  for (const x of [-0.17, 0.17]) kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, pivot);
  hex(0.06, 0.5, red, 0, 0.45, 0, pivot).rotation.z = Math.PI / 2;
  for (const y of [0.6, 1.75]) kit.add(new THREE.BoxGeometry(0.6, 0.08, 0.1), theme.steel, 1, y, 0.18, panel);

  const lamp = (x: number) => {
    const material = theme.flat('#35d07f', 0);
    hex(0.11, 0.08, material, x, 2.1, 0.18, panel).rotation.x = Math.PI / 2;
    return material;
  };
  const lamps = [lamp(-1), lamp(1)];
  const gauge = Array.from({ length: 9 }, (_, i) => {
    const material = theme.flat('#35d07f', 0.05);
    hex(0.14, 0.06, material, -1.2 + i * 0.3, 2.42, 0.18, panel).rotation.x = Math.PI / 2;
    return material;
  });
  kit.solid(cos * (kit.face - 0.1), sin * (kit.face - 0.1), 0.6, 0.6, 2.4);

  const press = new THREE.Group();
  kit.group.add(press);
  hex(1.7, 0.5, theme.steel, 0, 0, 0, press);
  ring(1.72, red, 0, -0.2, 0, press, 0.07);
  hex(0.45, 3, theme.dark, 0, 1.7, 0, press);
  ring(1.9, amber, 0, 0.04, 0, undefined, 0.06);
  const plate = theme.flat('#3b3240', 0);
  hex(1.75, 0.03, plate, 0, 0.015, 0);
  const vapor = createMotes(kit, 260, '#d6dbe6', 0.22, 0);

  const spot = (x: number) => {
    const tx = Math.cos(PANEL_ANGLE);
    const tz = Math.sin(PANEL_ANGLE);
    const depth = kit.face - STAND;
    const stand = [room.center.x + tx * depth - tz * x, room.center.z + tz * depth + tx * x] as const;
    return { x: stand[0], z: stand[1], faceX: stand[0] + tx, faceZ: stand[1] + tz };
  };

  const above = (x: number) => {
    const depth = kit.face - 0.3;
    return new THREE.Vector3(room.center.x + cos * depth - sin * x, 1.9, room.center.z + sin * depth + cos * x);
  };
  const socketSign = above(-1);
  const leverSign = above(1);

  let inserting = -1;
  let throwing = -1;
  let held = false;
  let busy: RoomPlayerState | null = null;

  const signal = beacon(kit.group, cos * (kit.face - 0.65), 2.6, sin * (kit.face - 0.65));
  const use = createUse(room, cos * (kit.face - 1), sin * (kit.face - 1), (player) => {
    if (game.openLocks.includes('guc') || inserting >= 0 || throwing >= 0) return null;
    if (!game.fuseIn) {
      const slot = game.slots.indexOf('fuse');
      return {
        title: 'Sigorta yuvası',
        needs: [{ label: 'Gerekli: Sigorta', have: slot >= 0 ? 1 : 0, need: 1, met: slot >= 0 }],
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
        player.station(s.x, s.z, s.faceX, s.faceZ, LEVER_TIME, () => {
          throwing = 0;
          busy = player;
          player.act('lever');
          player.device('breaker', 1);
        });
      },
    };
  }, cos * (kit.face - 0.3), sin * (kit.face - 0.3));

  const last = new THREE.Vector2();
  let pressure = 0;
  let inside = false;
  let time = 0;
  let creak = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: () => {
      const shown = use.prompt();
      return shown && { ...shown, at: game.fuseIn ? leverSign : socketSign };
    },
    update: (dt, _uv, player) => {
      use.follow(player);
      signal(dt, !game.openLocks.includes('guc'));
      time += dt;
      const powered = game.openLocks.includes('guc');
      const here = player.roomId === room.id;
      const speed = inside && dt > 0 ? Math.hypot(player.position.x - last.x, player.position.z - last.y) / dt : 0;
      const still = inside && speed < STILL_SPEED && inserting < 0 && throwing < 0;
      inside = here;
      last.set(player.position.x, player.position.z);
      if (!here || powered) pressure = 0;
      else pressure = Math.min(1, Math.max(0, pressure + (still ? dt / FILL_TIME : speed > STILL_SPEED ? -dt / DRAIN_TIME : 0)));
      if (pressure >= 1) {
        pressure = 0;
        player.device('spark', 1);
        player.die('basinc');
      }
      if (here && pressure > 0.35 && (creak -= dt) <= 0) {
        creak = 2.4 - pressure * 1.6;
        player.device('creak', pressure);
        player.device('hiss', pressure * 0.6);
      }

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
      socketGlow.color.set(game.fuseIn && !held ? '#35d07f' : '#ff4a3d');
      socketGlow.emissive.copy(socketGlow.color);

      let lift = powered ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        lift = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
        if (!powered && throwing > LEVER_TIME * 0.7) {
          game.openLocks.push('guc');
          player.device('powerUp', 1);
          player.device('spark', 0.8);
          player.cue('solve');
          saveGame();
        }
        if (throwing > LEVER_TIME) throwing = -1;
      }
      pivot.rotation.x = THREE.MathUtils.lerp(LEVER_DOWN, LEVER_UP, lift);

      lamps[0].emissiveIntensity = game.fuseIn && !held ? 1.6 : 0.05;
      lamps[1].emissiveIntensity = powered ? 1.6 : 0.05;
      const level = powered ? 1 : pressure;
      gauge.forEach((material, i) => {
        const lit = i < Math.ceil(level * gauge.length);
        material.color.set(powered || i < 5 ? '#35d07f' : i < 7 ? '#ffb020' : '#ff4a3d');
        material.emissive.copy(material.color);
        material.emissiveIntensity = lit ? 1.5 : 0.05;
        if (!lit) material.color.set('#222a38');
      });
      green.emissiveIntensity = powered ? 1 : 0.05;

      const shake = here && pressure > 0.5 ? (Math.random() - 0.5) * pressure * 0.06 : 0;
      press.position.set(shake, 4.55 - pressure * 2.1, -shake);
      for (const tile of tiles) tile.mesh.position.y = 0.006 + (here && pressure > 0.4 ? Math.max(0, Math.sin(time * 18 + tile.dist * 3)) * pressure * 0.03 : 0);
      for (const fill of pistons) if (fill) fill.scale.y = 0.55 + level * 0.45 + Math.sin(time * 6 + fill.id) * pressure * 0.05;
      plate.emissive.set(powered ? '#35d07f' : '#ff3b30');
      plate.emissiveIntensity = powered ? 0.4 : pressure * (0.6 + Math.sin(time * (4 + pressure * 14)) * 0.4);
      vapor.material.opacity = powered ? 0 : pressure * 0.7;
      vapor.place((i) => {
        const a = theme.corners[i % theme.corners.length];
        const t = (time * 0.7 + i * 0.0191) % 1;
        const r = radius * 0.72 - t * 2.4;
        return [Math.cos(a) * r + Math.sin(i * 7.1) * t, 0.3 + t * 2.2 + (i % 5) * 0.1, Math.sin(a) * r + Math.cos(i * 5.3) * t];
      });
    },
    dispose: () => {
      use.dispose();
      kit.dispose();
    },
  };
}

export const room10: RoomModule = { id: 10, build: buildPressureRoom };
