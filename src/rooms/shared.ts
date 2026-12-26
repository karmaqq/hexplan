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

export function createRoomKit(room: RoomState, radius: number, name: string) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(room.center.x, 0, room.center.z);
  const trash: Array<{ dispose: () => void }> = [];
  const obstacles: Box[] = [];

  const keep = <T extends { dispose: () => void }>(item: T): T => {
    trash.push(item);
    return item;
  };
  const mat = (color: string, roughness = 0.85, metalness = 0.05, glow = 0) =>
    keep(new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive: color, emissiveIntensity: glow }));
  const light = (color: string, opacity = 1, fog = false) =>
    keep(new THREE.MeshBasicMaterial({ color, fog, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }));
  const add = <M extends THREE.Material>(
    geo: THREE.BufferGeometry, material: M, x: number, y: number, z: number, parent: THREE.Object3D = group,
  ): THREE.Mesh<THREE.BufferGeometry, M> => {
    const mesh = new THREE.Mesh(keep(geo), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const solid = (x: number, z: number, w: number, d: number, h: number): void => {
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0: 0, y1: h });
  };
  const decal = (
    w: number, h: number, draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  ): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * 160);
    canvas.height = Math.round(h * 160);
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx, canvas.width, canvas.height);
    const map = keep(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    const material = keep(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    const geo = keep(new THREE.PlaneGeometry(w, h));
    const mesh = new THREE.Mesh(geo, material);
    group.add(mesh);
    return mesh;
  };

  return {
    group,
    obstacles,
    face: (radius * Math.sqrt(3)) / 2 - 0.16,
    apothem: (radius * Math.sqrt(3)) / 2,
    keep,
    mat,
    light,
    add,
    solid,
    decal,
    dispose: () => trash.forEach((t) => t.dispose()),
  };
}

export function panFrom(yaw: number, dx: number, dz: number): number {
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001) return 0;
  return ((-Math.cos(yaw) * dx + Math.sin(yaw) * dz) / dist) * Math.min(1, dist / 2);
}

export function drawClaws(sets: number, alpha = 1) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
    for (let set = 0; set < sets; set++) {
      const length = h * (0.4 + Math.random() * 0.35);
      const tilt = (Math.random() - 0.5) * 1.1;
      const bend = (Math.random() - 0.5) * 40;
      ctx.save();
      ctx.translate(w * (0.2 + Math.random() * 0.6), h * 0.5 + (Math.random() - 0.5) * (h - length));
      ctx.rotate(tilt);
      const count = 3 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        const x = (i - count / 2) * (17 + Math.random() * 6);
        const reach = length * (0.65 + Math.random() * 0.35);
        const top = -length / 2 + Math.random() * 26;
        const left: Array<[number, number]> = [];
        const right: Array<[number, number]> = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10;
          const px = x + Math.sin(t * Math.PI) * bend + (Math.random() - 0.5) * 3;
          const half = Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.08)) * (1 - t * 0.6) * 5.5;
          left.push([px - half, top + t * reach]);
          right.push([px + half, top + t * reach]);
        }
        const trace = (points: Array<[number, number]>): void => points.forEach(([a, c]) => ctx.lineTo(a, c));
        ctx.fillStyle = `rgba(5,3,5,${0.92 * alpha})`;
        ctx.beginPath();
        trace(left);
        trace(right.slice().reverse());
        ctx.fill();
        ctx.strokeStyle = `rgba(225,208,188,${0.55 * alpha})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        trace(right);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
}
