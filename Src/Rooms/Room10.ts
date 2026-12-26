import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS, game, saveGame } from '../Core/World';
import { createRoomKit, createUse, createSurface, addFloorPlate, type RoomModule, type RoomRuntime } from './RoomKit';

const PANEL_ANGLE = Math.PI / 3;
const FILL_TIME = 10;
const DRAIN_TIME = 4;
const STILL_SPEED = 0.5;

function buildPressureRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'pressure-panel');
  const cos = Math.cos(PANEL_ANGLE);
  const sin = Math.sin(PANEL_ANGLE);
  const panel = new THREE.Group();
  panel.position.set(cos * kit.face, 0, sin * kit.face);
  panel.rotation.y = Math.atan2(-cos, -sin);
  kit.group.add(panel);

  addFloorPlate(kit.group, kit, radius, createSurface(kit, 'plate', '#3a3f4a', 4, 0.6, 0.45));
  const steel = createSurface(kit, 'plate', '#4a5361', 2, 0.45, 0.6);
  const dark = kit.mat('#1c2129', 0.8);
  kit.add(new THREE.BoxGeometry(3.4, 2.4, 0.2), steel, 0, 1.4, 0.05, panel);
  kit.add(new THREE.BoxGeometry(0.5, 0.7, 0.08), dark, -1, 1.3, 0.18, panel);
  const fuse = kit.add(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 12), kit.mat('#e3b341', 0.4, 0.5, 0.5), -1, 1.3, 0.26, panel);
  kit.add(new THREE.BoxGeometry(3.6, 0.22, 0.24), createSurface(kit, 'hazard', '#22252c', 3), 0, 0.13, 0.08, panel);
  const tag = (text: string, x: number, y: number) => {
    const plate = kit.decal(0.9, 0.24, (ctx, w, h) => {
      ctx.fillStyle = '#e3b341';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#16120a';
      ctx.font = `700 ${h * 0.68}px "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2 + 2);
    });
    plate.position.set(x, y, 0.2);
    panel.add(plate);
  };
  tag('SİGORTA', -1, 1.82);
  tag('GÜÇ', 1, 1.82);
  const lever = new THREE.Group();
  lever.position.set(1, 1.3, 0.22);
  panel.add(lever);
  kit.add(new THREE.BoxGeometry(0.1, 0.7, 0.1), kit.mat('#b33a32', 0.5, 0.3), 0, 0.3, 0, lever);
  kit.add(new THREE.BoxGeometry(2.2, 0.22, 0.04), dark, 0, 2.2, 0.17, panel);
  const fill = kit.light('#35d07f');
  const bar = kit.add(new THREE.BoxGeometry(2.1, 0.14, 0.04), fill, 0, 2.2, 0.2, panel);
  kit.solid(cos * (kit.face - 0.1), sin * (kit.face - 0.1), 0.6, 0.6, 2.4);

  const plateMat = kit.mat('#3a3f4a', 0.6, 0.6);
  kit.add(new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.03, 6), plateMat, 0, 0.015, 0);

  const use = createUse(room, cos * (kit.face - 1), sin * (kit.face - 1), (player) => {
    if (game.openLocks.includes('guc')) return null;
    const stand = () => player.station(use.at.x, use.at.z, room.center.x + cos * kit.face, room.center.z + sin * kit.face, game.fuseIn ? 2 : 1);
    if (!game.fuseIn) {
      const slot = game.slots.indexOf('fuse');
      return {
        title: 'Sigorta yuvası',
        needs: [{ label: 'Gerekli: Sigorta', have: slot >= 0 ? 1 : 0, need: 1, met: slot >= 0 }],
        run: slot < 0 ? undefined : () => {
          game.slots[slot] = null;
          game.fuseIn = true;
          stand();
          player.act('press');
          player.device('key', 0.9);
          saveGame();
        },
      };
    }
    return {
      title: 'Güç kolu',
      run: () => {
        stand();
        player.act('lever');
        player.device('lever', 1);
        game.openLocks.push('guc');
        player.cue('solve');
        saveGame();
      },
    };
  }, cos * (kit.face - 0.3), sin * (kit.face - 0.3));

  const last = new THREE.Vector2();
  let pressure = 0;
  let inside = false;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: use.prompt,
    update: (dt, _uv, player) => {
      use.follow(player);
      const powered = game.openLocks.includes('guc');
      const here = player.roomId === room.id;
      const speed = inside && dt > 0 ? Math.hypot(player.position.x - last.x, player.position.z - last.y) / dt : 0;
      const still = inside && speed < STILL_SPEED;
      inside = here;
      last.set(player.position.x, player.position.z);
      if (!here || powered) pressure = 0;
      else pressure = Math.min(1, Math.max(0, pressure + (still ? dt / FILL_TIME : -dt / DRAIN_TIME)));
      if (pressure >= 1) {
        pressure = 0;
        player.device('spark', 1);
        player.die();
      }
      fuse.visible = game.fuseIn;
      lever.rotation.x = powered ? 2.3 : 0.5;
      bar.scale.x = powered ? 1 : Math.max(0.02, pressure);
      bar.position.x = -1.05 * (1 - bar.scale.x);
      fill.color.set(powered || pressure < 0.55 ? '#35d07f' : pressure < 0.8 ? '#f59e0b' : '#f87171');
      plateMat.emissive.set('#ff3b30');
      plateMat.emissiveIntensity = pressure * 0.5;
    },
    dispose: () => {
      use.dispose();
      kit.dispose();
    },
  };
}

export const room10: RoomModule = { id: 10, build: buildPressureRoom };
