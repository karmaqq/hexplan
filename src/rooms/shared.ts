/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA ORTAK YARDIMCILARI                           */
/* ═══════════════════════════════════════════════════════════════════════════ */

import * as THREE from 'three';
import { ROOM_FOCUS, type RoomState } from '../core/world';
import type { Box, RoomRuntime, RoomSurface } from './types';

export type RoomBuildContext = {
  room: RoomState;
  radius: number;
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  obstacles: Box[];
};

export function createIsolatedGroup(room: RoomState, radius: number): RoomBuildContext {
  const group = new THREE.Group();
  group.name = `room-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  return { room, radius, group, geometries: [], materials: [], obstacles: [] };
}

export function addBox(
  ctx: RoomBuildContext,
  params: THREE.MeshStandardMaterialParameters,
  size: [number, number, number],
  pos: [number, number, number],
  opts?: { solid?: boolean; castShadow?: boolean; receiveShadow?: boolean },
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const mat = new THREE.MeshStandardMaterial(params);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.castShadow = opts?.castShadow ?? true;
  mesh.receiveShadow = opts?.receiveShadow ?? true;
  ctx.group.add(mesh);
  ctx.geometries.push(geo);
  ctx.materials.push(mat);

  if (opts?.solid) {
    ctx.obstacles.push({
      x: ctx.room.center.x + pos[0],
      z: ctx.room.center.z + pos[2],
      w: size[0],
      d: size[2],
      y0: pos[1] - size[1] / 2,
      y1: pos[1] + size[1] / 2,
    });
  }
  return mesh;
}

export function addRing(
  ctx: RoomBuildContext,
  inner: number,
  outer: number,
  y: number,
  params: THREE.MeshStandardMaterialParameters,
): THREE.Mesh {
  const geo = new THREE.RingGeometry(inner, outer, 6);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial(params);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = y;
  ctx.group.add(mesh);
  ctx.geometries.push(geo);
  ctx.materials.push(mat);
  return mesh;
}

export function finalizeTheme(ctx: RoomBuildContext, surface?: RoomSurface): RoomRuntime {
  const focus = ROOM_FOCUS[ctx.room.id] ?? {
    roomId: ctx.room.id,
    focalLabel: ctx.room.label,
    focalOffset: [0, 0.05, 0] as [number, number, number],
    focalYaw: 0,
    interactRadius: 0,
    decisionKey: 'none' as const,
  };
  return {
    group: ctx.group,
    obstacles: ctx.obstacles,
    surface,
    focus,
    dispose: () => {
      ctx.geometries.forEach((g) => g.dispose());
      ctx.materials.forEach((m) => m.dispose());
    },
  };
}
