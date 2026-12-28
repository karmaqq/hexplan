import * as THREE from 'three';
import { type RoomState, game, CHEST_ROOMS } from '../Core/World';
import { beacon, createRoomKit, type RoomModule, type RoomRuntime } from './RoomKit';

const BACK = 2;

function buildChestRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, `room-chest-${room.id}`);
  const { group, add, mat, light, decal, keep } = kit;
  const yaw = Math.atan2(-room.center.x, -room.center.z);
  group.rotation.y = yaw;

  const solid = (x: number, z: number, w: number, d: number, h: number): void => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    kit.obstacles.push({
      x: room.center.x + x * cos + z * sin,
      z: room.center.z - x * sin + z * cos,
      w, d, y0: 0, y1: h, rot: yaw,
    });
  };

  const wood = mat('#7a4f2c', 0.85);
  const dark = mat('#3b2a1e', 0.9);
  const brass = mat('#c69738', 0.35, 0.8, 0.12);
  const stone = mat('#6d6a66', 0.95);
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) =>
    add(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);

  add(new THREE.CylinderGeometry(1.7, 1.85, 0.08, 6), stone, 0, 0.04, -BACK);
  const rug = decal(2.2, 7, (ctx, w, h) => {
    ctx.fillStyle = '#5a2326';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d2a93f';
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);
    for (let y = 120; y < h - 80; y += 160) {
      ctx.beginPath();
      ctx.moveTo(w * 0.28, y);
      ctx.lineTo(w * 0.5, y - 60);
      ctx.lineTo(w * 0.72, y);
      ctx.stroke();
    }
  });
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0, 0.012, 2.9);

  const chest = new THREE.Group();
  chest.name = `chest-${room.id}`;
  chest.position.set(0, 0.08, -BACK);
  group.add(chest);
  const mark=beacon(group,0,1.85,-BACK);
  mark(0,false);
  box(1.5, 0.08, 1.05, dark, 0, 0.04, 0, chest);
  for (const z of [-0.49, 0.49]) box(1.5, 0.52, 0.07, wood, 0, 0.34, z, chest);
  for (const x of [-0.715, 0.715]) box(0.07, 0.52, 0.91, wood, x, 0.34, 0, chest);
  box(1.36, 0.04, 0.91, mat('#5a2326', 1), 0, 0.26, 0, chest);
  box(1.36, 0.14, 0.03, dark, 0, 0.35, 0, chest);
  box(0.03, 0.14, 0.91, dark, 0, 0.35, 0, chest);
  for (const x of [-0.55, 0.55]) box(0.09, 0.54, 1.08, brass, x * 1.32, 0.33, 0, chest).scale.x = 0.7;
  box(0.2, 0.22, 0.04, brass, 0, 0.45, 0.54, chest);
  const items = new THREE.Group();
  items.name = 'chest-items';
  chest.add(items);
  const lid = new THREE.Group();
  lid.position.set(0, 0.6, -0.52);
  chest.add(lid);
  box(1.54, 0.14, 1.08, wood, 0, 0.07, 0.53, lid);
  box(1.2, 0.1, 0.72, wood, 0, 0.18, 0.53, lid);
  for (const x of [-0.72, 0.72]) box(0.08, 0.17, 1.11, brass, x, 0.07, 0.53, lid);
  box(0.14, 0.16, 0.05, brass, 0, 0.03, 1.09, lid);
  solid(0,-BACK,1.55,1.1,0.91);
  const bodyBox=kit.obstacles[kit.obstacles.length-1];
  solid(0,-BACK-0.52,1.54,0.16,0.68);
  const lidBox=kit.obstacles[kit.obstacles.length-1];
  lidBox.y0=0.68;

  const flame = light('#ffd27a');
  const corners = room.edgeAngles.map((edge) => {
    const v = edge + Math.PI / 6;
    const wx = Math.cos(v) * 7;
    const wz = Math.sin(v) * 7;
    return { x: wx * Math.cos(yaw) - wz * Math.sin(yaw), z: wx * Math.sin(yaw) + wz * Math.cos(yaw) };
  }).filter((c) => Math.abs(c.x) < 5);
  for (const { x, z } of corners) {
    add(new THREE.CylinderGeometry(0.24, 0.3, 0.18, 6), stone, x, 0.09, z);
    add(new THREE.CylinderGeometry(0.05, 0.08, 2, 8), dark, x, 1.18, z);
    add(new THREE.CylinderGeometry(0.22, 0.1, 0.12, 6), brass, x, 2.2, z);
    add(new THREE.OctahedronGeometry(0.16), flame, x, 2.46, z).scale.y = 1.4;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      add(new THREE.BoxGeometry(0.025, 0.46, 0.025), brass, x + Math.cos(a) * 0.2, 2.48, z + Math.sin(a) * 0.2);
    }
    add(new THREE.ConeGeometry(0.32, 0.22, 6), brass, x, 2.82, z);
    add(new THREE.SphereGeometry(0.05, 8, 6), brass, x, 2.97, z);
    solid(x, z, 0.4, 0.4, 2.9);
  }
  for (const side of [-1, 1]) {
    for (const [dx, y, dz, s] of [[0, 0.45, 0, 0.9], [0, 0.45, 1, 0.9], [0.05, 1.22, 0.45, 0.62]]) {
      const x = side * (6.6 + dx);
      solid(x, -1 + dz, s * 1.04, s * 1.04, y + s / 2);
      kit.obstacles[kit.obstacles.length - 1].y0 = y - s / 2;
      const crate = box(s, s, s, wood, x, y, -1 + dz, group);
      for (const h of [-0.3, 0.3]) box(1.04, 0.08, 1.04, dark, 0, h * s, 0, crate).scale.setScalar(s);
    }
  }

  const glow = keep(new THREE.PointLight('#ffcf80', 14, 13, 1.6));
  glow.position.set(0, 3.4, -BACK + 0.6);
  group.add(glow);

  let open = 0;
  return {
    group,
    obstacles: kit.obstacles,
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Sandık Odası',
      focalOffset: [0, 0.05, 0],
      focalYaw: 0,
      interactRadius: 0,
      decisionKey: 'quiet_pass',
    },
    update: (dt,_uv,player) => {
      mark(dt,room.id===14 && player.roomId===14 && !game.lessons.includes('chest') && !chest.userData.open && !game.crafted && !game.counts.nails);
      open = THREE.MathUtils.damp(open, chest.userData.open ? 1 : 0, 7, dt);
      lid.rotation.x = -open * 1.85;
      const dz=Math.cos(lid.rotation.x)*0.53+Math.sin(lid.rotation.x)*0.07;
      bodyBox.y1=0.68+0.23*(1-open);
      lidBox.x=room.center.x+(-BACK-0.52+dz)*Math.sin(yaw);
      lidBox.z=room.center.z+(-BACK-0.52+dz)*Math.cos(yaw);
      lidBox.d=1.08*Math.abs(Math.cos(lid.rotation.x))+0.14*Math.abs(Math.sin(lid.rotation.x));
      lidBox.y1=0.68+1.08*Math.abs(Math.sin(lid.rotation.x))+0.14*Math.abs(Math.cos(lid.rotation.x));
    },
    dispose: kit.dispose,
  };
}

export const chestRooms: RoomModule[] = CHEST_ROOMS.map((id) => ({ id, build: buildChestRoom }));
