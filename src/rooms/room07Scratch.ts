import * as THREE from 'three';
import { game } from '../core/GameState';
import type { RoomState } from '../core/world';
import { ZONE, setZone } from '../world/zones';
import { onWall } from './room05Decor';
import { createRoomKit, drawClaws, panFrom } from './shared';
import type { RoomModule, RoomPlayerState, RoomRuntime } from './types';

const DOOR_20 = 60;
const SPOTS = [-3.9, 3.0, 4.8];
const HEARD_FROM = [7];
const DUST = 70;
const NOTE = [
  'Ey bu eşiğe gelen',
  'Gözlerini aldılar, kulaklarını unuttular.',
  'Susan geçer. Koşan kalır.',
  'Taş konuşsun, sen sus.',
];

function buildRoom07(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-07-scratch');
  const { group, add, mat, light, decal, keep, face, apothem } = kit;
  setZone(ZONE.scratch, room.center.x, room.center.z, apothem, 0.55, '#0b0d14', 0.022);

  const iron = mat('#3a3d44', 0.55, 0.7);
  const rust = mat('#6b4636', 0.8, 0.4);

  const floorMark = (mesh: THREE.Mesh, deg: number, u: number, inset: number, y = 0.014): void => {
    const p = onWall(face, deg, u, inset);
    mesh.position.set(p.x, y, p.z);
    mesh.rotation.set(-Math.PI / 2, p.rot, 0, 'YXZ');
  };

  const blood = decal(2.2, 1.8, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(92,6,12,0.92)';
    const blob = (x: number, y: number, r: number): void => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let i = 0; i < 26; i++) blob(w / 2 + (Math.random() - 0.5) * w * 0.55, Math.random() * h * 0.3, 10 + Math.random() * 26);
    for (let i = 0; i < 40; i++) blob(w / 2 + (Math.random() - 0.5) * w * 0.8, h * 0.3 + Math.random() * h * 0.65, 2 + Math.random() * 7);
  });
  floorMark(blood, DOOR_20, 0, 0.9, 0.016);

  const noteAt = onWall(face, DOOR_20, -2.2, 0.03);
  const paper = decal(0.8, 1, (ctx, w, h) => {
    ctx.fillStyle = '#d9c9a0';
    ctx.fillRect(6, 6, w - 12, h - 12);
    ctx.strokeStyle = '#4a2b1c';
    ctx.lineWidth = 3;
    for (let y = 40; y < h - 24; y += 16) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20 - Math.random() * 30, y);
      ctx.stroke();
    }
    ctx.fillStyle = '#8b1a1a';
    ctx.beginPath();
    ctx.arc(w / 2, 18, 9, 0, Math.PI * 2);
    ctx.fill();
  });
  paper.position.set(noteAt.x, 1.45, noteAt.z);
  paper.rotation.y = noteAt.rot;
  const book = onWall(face, DOOR_20, -2.2, 0.7);

  const hint = decal(0.68, 0.17, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(16,18,24,0.92)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f4f1e8';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Notu Oku (E)', w / 2, h / 2);
  });
  const hintAt = onWall(face, DOOR_20, -2.2, 0.04);
  hint.position.set(hintAt.x, 1.07, hintAt.z);
  hint.rotation.y = hintAt.rot;
  hint.visible = false;

  const sheet = document.createElement('div');
  sheet.className = 'hud-card';
  sheet.style.cssText = 'top:16%;left:50%;transform:translateX(-50%);width:min(420px,88vw);padding:14px 20px;line-height:1.6;display:none;pointer-events:none';
  NOTE.forEach((line, i) => {
    const p = document.createElement('p');
    p.textContent = line;
    if (i === 0) p.style.fontWeight = '700';
    sheet.append(p);
  });
  document.getElementById('app')?.append(sheet);

  let reader: RoomPlayerState | null = null;
  const nearBook = (): boolean =>
    !!reader && reader.roomId === room.id &&
    Math.hypot(reader.position.x - room.center.x - book.x, reader.position.z - room.center.z - book.z) < 1.7;
  const onKey = (e: KeyboardEvent): void => {
    if (e.code !== 'KeyE' || e.repeat) return;
    if (sheet.style.display !== 'none') sheet.style.display = 'none';
    else if (nearBook()) {
      sheet.style.display = 'block';
      game.journalRead = true;
      reader!.act('reach');
    }
  };
  window.addEventListener('keydown', onKey);

  const bucket = add(new THREE.CylinderGeometry(0.22, 0.17, 0.42, 12, 1, true), rust, -5.2, 0.2, 3.6);
  bucket.rotation.z = 1.45;
  (bucket.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const link = keep(new THREE.TorusGeometry(0.09, 0.022, 6, 12));
  for (let i = 0; i < 14; i++) add(link, iron, -4.2 + i * 0.14, 0.04, 3.1 + Math.sin(i * 0.8) * 0.2).rotation.x = i % 2 ? 1.57 : 0.7;

  const lampMat = light('#c8d4ee', 1, true);
  add(new THREE.SphereGeometry(0.14, 12, 8), lampMat, -1.5, 4.55, -0.5);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 6), iron, -1.5, 4.8, -0.5);
  const lamp = new THREE.PointLight('#8da4d8', 9, 11, 1.7);
  lamp.position.set(-1.5, 4.3, -0.5);
  group.add(lamp);

  const dustPos = new Float32Array(DUST * 3).fill(-10);
  const dustVel = new Float32Array(DUST);
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = keep(new THREE.PointsMaterial({ color: '#cbb79a', size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  const marks = SPOTS.map((u, i) => {
    const mesh = decal(1.5, 1.6, drawClaws(3));
    const p = onWall(face, DOOR_20, u, 0.015 + i * 0.001);
    mesh.position.set(p.x, 1.45, p.z);
    mesh.rotation.y = p.rot;
    mesh.visible = false;
    return mesh;
  });

  const shed = (u: number): void => {
    for (let i = 0; i < DUST; i++) {
      const p = onWall(face, DOOR_20, u + (Math.random() - 0.5) * 1.0, 0.05 + Math.random() * 0.22);
      dustPos.set([p.x, 0.9 + Math.random() * 1.1, p.z], i * 3);
      dustVel[i] = Math.random() * 0.4;
    }
  };

  let wait = 1.6;
  let flash = 0;
  let spot = 0;
  let time = 0;

  return {
    group,
    obstacles: kit.obstacles,
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Tırmalama',
      focalOffset: [0, 0.05, 0],
      focalYaw: 0,
      interactRadius: 0,
      decisionKey: 'quiet_pass',
    },
    update: (dt, _uv, player) => {
      reader = player;
      if (sheet.style.display !== 'none' && !nearBook()) sheet.style.display = 'none';
      time += dt;
      hint.visible = nearBook() && sheet.style.display === 'none';
      const inside = player.roomId === room.id;

      wait -= dt;
      if (inside && (player.noise >= 3 || player.impact)) wait = Math.min(wait, 0.7);
      if (wait <= 0) {
        wait = 3.5 + Math.random() * 4.5;
        if (HEARD_FROM.includes(player.roomId)) {
          spot = (spot + 1) % SPOTS.length;
          const p = onWall(face, DOOR_20, SPOTS[spot], -0.3);
          const dx = room.center.x + p.x - player.position.x;
          const dz = room.center.z + p.z - player.position.z;
          const far = Math.hypot(dx, dz);
          const gain = THREE.MathUtils.clamp(1.1 - far / 20, 0, 1) * (inside ? 1 : 0.35);
          if (gain > 0.03) {
            player.device('scratch', gain, panFrom(player.yaw, dx, dz));
            flash = 1;
            marks[spot].visible = true;
            shed(SPOTS[spot]);
            if (inside && Math.random() < 0.18) player.device('growl', gain * 0.3, panFrom(player.yaw, dx, dz));
          }
        }
      }

      flash = Math.max(0, flash - dt * 0.9);
      marks.forEach((m, i) => m.material.color.setScalar(i === spot ? 1 + flash * 1.4 : 1));
      lamp.intensity = Math.sin(time * 1.7) * Math.sin(time * 5.3) > 0.72 ? 3 : 9;
      lampMat.color.set('#c8d4ee').multiplyScalar(lamp.intensity / 9);

      for (let i = 0; i < DUST; i++) {
        const k = i * 3 + 1;
        if (dustPos[k] < 0) continue;
        dustVel[i] += 2.2 * dt;
        dustPos[k] -= dustVel[i] * dt;
        if (dustPos[k] < 0.02) dustPos[k] = -10;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      sheet.remove();
      setZone(ZONE.scratch, 0, 0, 0, 1, '#000000', 0);
      lamp.dispose();
      kit.dispose();
    },
  };
}

export const room07: RoomModule = { id: 7, unlitCeiling: true, build: buildRoom07 };
