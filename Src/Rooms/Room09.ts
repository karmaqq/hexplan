import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS, QUARANTINE_TIME, quarantine, game, saveGame } from '../Core/World';
import { createRoomKit, createUse, createSurface, addFloorPlate, type RoomModule, type RoomRuntime } from './RoomKit';

const CONSOLE_ANGLE = (-Math.PI * 2) / 3;
const SCREEN_ANGLE = -Math.PI / 3;
const ZONE_ROOMS = [9, 22, 23];

function buildQuarantineRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'quarantine');
  const wall = (angle: number) => {
    const group = new THREE.Group();
    group.position.set(Math.cos(angle) * kit.face, 0, Math.sin(angle) * kit.face);
    group.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
    kit.group.add(group);
    return group;
  };

  addFloorPlate(kit.group, kit, radius, createSurface(kit, 'plate', '#333b49', 4, 0.6, 0.45));
  const console3d = wall(CONSOLE_ANGLE);
  kit.add(new THREE.BoxGeometry(2.2, 0.02, 1.6), createSurface(kit, 'hazard', '#22252c', 2), 0, 0.012, 1.1, console3d);
  kit.add(new THREE.BoxGeometry(1.4, 1.1, 0.7), createSurface(kit, 'plate', '#4a5568', 1, 0.45, 0.6), 0, 0.55, 0.35, console3d);
  const buttonMat = kit.mat('#5a2020', 0.4, 0.2);
  const button = kit.add(new THREE.CylinderGeometry(0.2, 0.24, 0.14, 20), buttonMat, 0, 1.17, 0.45, console3d);
  const cos = Math.cos(CONSOLE_ANGLE);
  const sin = Math.sin(CONSOLE_ANGLE);
  kit.solid(cos * (kit.face - 0.35), sin * (kit.face - 0.35), 1, 1, 1.1);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const screen = kit.keep(new THREE.MeshBasicMaterial({ map, fog: false }));
  kit.add(new THREE.PlaneGeometry(2.6, 1.3), screen, 0, 2.6, 0.08, wall(SCREEN_ANGLE));

  let shown = '';
  const draw = (label: string, color: string) => {
    if (!ctx || shown === label + color) return;
    shown = label + color;
    ctx.fillStyle = '#0b0f15';
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${label.length > 3 ? 64 : 150}px "Segoe UI", sans-serif`;
    ctx.fillText(label, 256, 132, 480);
    map.needsUpdate = true;
  };

  const lampMat = kit.mat('#ff3b30', 0.4, 0.1, 0.1);
  kit.add(new THREE.TorusGeometry(radius * 0.3, 0.06, 8, 6).rotateX(Math.PI / 2), lampMat, 0, 0.05, 0);

  const hud = document.createElement('div');
  hud.style.cssText = 'position:absolute;top:24px;left:50%;transform:translateX(-50%);width:280px;padding:10px 0 12px;text-align:center;'
    + 'background:rgba(11,15,21,0.88);border:2px solid #f87171;border-radius:14px;color:#e6edf3;font:600 13px "Segoe UI",sans-serif;pointer-events:none;display:none';
  const title = document.createElement('div');
  title.textContent = 'KARANTİNA';
  const count = document.createElement('div');
  count.style.cssText = 'font-size:52px;line-height:1.15;font-weight:800;font-variant-numeric:tabular-nums';
  const hint = document.createElement('div');
  const track = document.createElement('div');
  track.style.cssText = 'height:6px;margin:8px 16px 0;background:#242d39;border-radius:3px;overflow:hidden';
  const fill = document.createElement('div');
  fill.style.cssText = 'height:100%;background:#f87171';
  track.append(fill);
  hud.append(title, count, hint, track);
  const veil = document.createElement('div');
  veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 40px #ff2d2d';
  document.getElementById('app')?.append(veil, hud);
  let pulse = 0;

  const show = (dt: number): void => {
    const running = quarantine.left > 0;
    pulse = Math.max(0, pulse - dt * 3);
    hud.style.display = running ? 'block' : 'none';
    veil.style.opacity = running ? String(pulse * 0.45) : '0';
    if (!running) return;
    count.textContent = `${pulse > 0.3 ? '🔊 ' : '🔈 '}${Math.ceil(quarantine.left)}`;
    hint.textContent = quarantine.armed ? "22 numaralı odaya gir" : "23'teki şalteri indir";
    fill.style.width = `${(quarantine.left / QUARANTINE_TIME) * 100}%`;
  };

  const use = createUse(room, cos * (kit.face - 1.3), sin * (kit.face - 1.3), (player) => {
    if (game.openLocks.includes('kasa') || quarantine.left > 0) return null;
    const powered = game.openLocks.includes('guc');
    return {
      title: 'Karantina düğmesi',
      needs: [{ label: 'Güç', met: powered }],
      run: powered ? () => {
        quarantine.left = QUARANTINE_TIME;
        player.act('press');
        player.device('alarm', 1);
        pulse = 1;
        beat = QUARANTINE_TIME * 2;
      } : undefined,
    };
  }, cos * (kit.face - 0.5), sin * (kit.face - 0.5));

  const reset = () => {
    quarantine.left = 0;
    quarantine.armed = false;
  };
  let beat = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: use.prompt,
    update: (dt, _uv, player) => {
      use.follow(player);
      if (quarantine.left > 0) {
        if (!ZONE_ROOMS.includes(player.roomId)) reset();
        else if (quarantine.armed && player.roomId === 22) {
          reset();
          game.openLocks.push('kasa');
          player.cue('solve');
          saveGame();
        } else {
          quarantine.left -= dt;
          const next = Math.ceil(quarantine.left);
          const half = next <= 5 ? Math.ceil(quarantine.left * 2) : next * 2;
          if (half !== beat && next > 0 && next !== QUARANTINE_TIME) {
            player.device('alarm', next <= 5 ? 1 : 0.6);
            pulse = 1;
          }
          beat = half;
          if (quarantine.left <= 0) {
            reset();
            if (player.roomId !== 22) player.die();
          }
        }
      }
      show(dt);
      const running = quarantine.left > 0;
      const done = game.openLocks.includes('kasa');
      if (running) draw(String(Math.ceil(quarantine.left)), '#f87171');
      else if (done) draw('KASA AÇIK', '#35d07f');
      else draw(game.openLocks.includes('guc') ? 'HAZIR' : 'GÜÇ YOK', game.openLocks.includes('guc') ? '#f59e0b' : '#54606e');
      lampMat.emissiveIntensity = running ? 0.4 + Math.abs(Math.sin(quarantine.left * Math.PI * 2)) * 2 : 0.1;
      buttonMat.emissive.set('#ff3b30');
      buttonMat.emissiveIntensity = !done && game.openLocks.includes('guc') ? 0.8 : 0;
      button.position.y = running ? 1.13 : 1.17;
    },
    dispose: () => {
      reset();
      use.dispose();
      hud.remove();
      veil.remove();
      kit.dispose();
    },
  };
}

export const room09: RoomModule = { id: 9, build: buildQuarantineRoom, always: true };
