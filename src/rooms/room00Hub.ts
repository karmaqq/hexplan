import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';
import { createIsolatedGroup, addRing, finalizeTheme } from './shared';
import { BOARD_H, BOARD_NAME, BOARD_W, createBoardTexture } from '../ui/interface';

export function buildHubRoom(room: RoomState, radius: number): RoomThemeResult {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.16, radius * 0.22, 0.03, {
    color: '#6fdcff',
    emissive: new THREE.Color('#4fa3ff'),
    emissiveIntensity: 1.1,
    roughness: 0.35,
  });

  const cornerAngle = Math.PI / 6;
  const dirX = Math.cos(cornerAngle);
  const dirZ = Math.sin(cornerAngle);
  const tanX = -dirZ;
  const tanZ = dirX;
  const apothem = radius * Math.cos(Math.PI / 6);
  const wallDist = apothem - 0.82;
  const boardX = dirX * wallDist;
  const boardZ = dirZ * wallDist;
  const boardY = BOARD_H / 2 + 0.18;
  const yaw = Math.atan2(-dirX, -dirZ);

  const maxSpan = Math.max(3.6, radius * 0.72);
  const boardW = Math.min(BOARD_W, maxSpan);
  const boardH = boardW * (BOARD_H / BOARD_W);

  const backGeo = new THREE.BoxGeometry(boardW + 0.22, boardH + 0.22, 0.16);
  const backMat = new THREE.MeshStandardMaterial({
    color: '#0b1018',
    roughness: 0.7,
    metalness: 0.2,
  });
  const backing = new THREE.Mesh(backGeo, backMat);
  backing.position.set(boardX + dirX * 0.12, boardY, boardZ + dirZ * 0.12);
  backing.rotation.y = yaw;
  ctx.group.add(backing);

  const texture = createBoardTexture();
  const geo = new THREE.PlaneGeometry(boardW, boardH);
  const mat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, fog: false });
  const board = new THREE.Mesh(geo, mat);
  board.name = BOARD_NAME;
  board.position.set(boardX, boardY, boardZ);
  board.rotation.y = yaw;
  ctx.group.add(board);
  ctx.geometries.push(geo);
  ctx.materials.push(mat);

  const segSpan = boardW / 3;
  for (const offset of [-segSpan, 0, segSpan]) {
    ctx.obstacles.push({
      x: room.center.x + boardX + dirX * 0.12 + tanX * offset,
      z: room.center.z + boardZ + dirZ * 0.12 + tanZ * offset,
      w: 0.42,
      d: 0.42,
      y0: 0,
      y1: boardY + boardH / 2 + 0.12,
    });
  }

  const theme = finalizeTheme(ctx, 'floor');
  const dispose = theme.dispose;
  theme.dispose = () => {
    dispose();
    backGeo.dispose();
    backMat.dispose();
    texture.dispose();
  };
  return theme;
}
