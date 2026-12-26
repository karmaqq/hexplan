import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS } from '../Core/World';
import { createRoomKit, createSurface, addFloorPlate, type RoomModule, type RoomRuntime } from './RoomKit';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const frame = (title: string, color: string, shape: Draw): Draw => (ctx, w, h) => {
  ctx.fillStyle = '#cdbf9f';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#4a3b28';
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.lineWidth = 10;
  shape(ctx, w, h);
  ctx.fillStyle = '#2b2118';
  ctx.font = '700 40px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, h - 30);
};

const water = frame('SU', '#1f6f8f', (ctx, w, h) => {
  for (let row = 0; row < 3; row++) {
    ctx.beginPath();
    for (let x = 30; x <= w - 30; x += 8) ctx.lineTo(x, h * 0.3 + row * 40 + Math.sin(x / 22) * 12);
    ctx.stroke();
  }
});

const sound = frame('SES', '#7a3f9d', (ctx, w, h) => {
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(w / 2, h * 0.42, i * 30, 0, Math.PI * 2);
    ctx.stroke();
  }
});

const beams = frame('IŞIK', '#b7791f', (ctx, w, h) => {
  ctx.beginPath();
  ctx.moveTo(30, h * 0.2);
  ctx.lineTo(w / 2, h * 0.5);
  ctx.lineTo(w - 30, h * 0.2);
  ctx.moveTo(w / 2, h * 0.5);
  ctx.lineTo(w / 2, h * 0.72);
  ctx.stroke();
});

function buildSealArchive(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'seal-archive');
  const wall = (angle: number, offset: number) => ({
    x: Math.cos(angle) * offset,
    z: Math.sin(angle) * offset,
    yaw: Math.atan2(-Math.cos(angle), -Math.sin(angle)),
  });

  [[Math.PI / 3, water], [Math.PI / 2 + Math.PI / 6, sound]].forEach(([angle, draw]) => {
    const spot = wall(angle as number, kit.face - 0.03);
    const art = kit.decal(2.2, 2, draw as Draw);
    art.position.set(spot.x, 2.1, spot.z);
    art.rotation.y = spot.yaw;
  });
  const third = wall(0, kit.face - 0.03);
  const art = kit.decal(2.2, 2, beams);
  art.position.set(third.x, 2.1, third.z);
  art.rotation.y = third.yaw;

  addFloorPlate(kit.group, kit, radius, createSurface(kit, 'wood', '#4a3526', 5, 0.85));
  const wood = createSurface(kit, 'wood', '#5c4332', 1, 0.9);
  const paper = createSurface(kit, 'paper', '#b7aa8c', 1, 0.95);
  for (const angle of [Math.PI / 6, Math.PI / 2, (Math.PI * 5) / 6]) {
    const spot = wall(angle, radius * 0.7);
    const shelf = new THREE.Group();
    shelf.position.set(spot.x, 0, spot.z);
    shelf.rotation.y = spot.yaw;
    kit.group.add(shelf);
    for (const y of [0.4, 1.1, 1.8]) {
      kit.add(new THREE.BoxGeometry(2.4, 0.08, 0.6), wood, 0, y, 0, shelf);
      for (let i = 0; i < 6; i++) kit.add(new THREE.BoxGeometry(0.22, 0.3 + (i % 3) * 0.08, 0.4), paper, -0.95 + i * 0.36, y + 0.22, 0, shelf);
    }
    for (const x of [-1.2, 1.2]) kit.add(new THREE.BoxGeometry(0.1, 2.1, 0.6), wood, x, 1.05, 0, shelf);
    kit.solid(spot.x, spot.z, 1.4, 1.4, 2.1);
  }

  const stone = createSurface(kit, 'stone', '#5b6275', 2, 0.7);
  kit.add(new THREE.RingGeometry(0.8, 0.92, 6).rotateX(-Math.PI / 2), kit.mat('#c9a227', 0.4, 0.6, 0.25), 0, 0.012, 1);
  kit.add(new THREE.CylinderGeometry(0.35, 0.45, 0.45, 6), stone, 0, 0.225, 1);
  kit.solid(0, 1, 0.6, 0.6, 0.45);

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'wood',
    focus: ROOM_FOCUS[room.id],
    dispose: kit.dispose,
  };
}

export const room22: RoomModule = { id: 22, build: buildSealArchive };
