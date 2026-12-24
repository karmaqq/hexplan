import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type RoomThemeResult } from './registry';

/* Ortak sandık: içi boş gövde, yaklaşınca açılan kapak */

export function buildChestRoom(room: RoomState): RoomThemeResult {
  const group = new THREE.Group();
  group.name = `chest-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  const gold = new THREE.MeshStandardMaterial({ color: '#c69738', metalness: 0.35, roughness: 0.4 });
  const lining = new THREE.MeshStandardMaterial({ color: '#3a2418', roughness: 1 });
  const geometries: THREE.BufferGeometry[] = [];
  const add = (parent: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  };
  add(group, lining, 1.5, 0.4, 0.95, 0, 0.2, 0);
  for (const z of [-0.445, 0.445]) add(group, gold, 1.5, 0.45, 0.06, 0, 0.6, z);
  for (const x of [-0.72, 0.72]) add(group, gold, 0.06, 0.45, 0.83, x, 0.6, 0);
  const lid = new THREE.Group();
  lid.position.set(0, 0.83, -0.475);
  group.add(lid);
  add(lid, gold, 1.54, 0.12, 0.99, 0, 0.06, 0.475);
  add(lid, lining, 0.14, 0.16, 0.05, 0, 0.02, 0.96);
  return {
    group,
    obstacles: [{ x: room.center.x, z: room.center.z, w: 1.5, d: 0.95, y0: 0, y1: 0.95 }],
    surface: 'floor',
    focus: { roomId: room.id, focalLabel: 'Sandık', focalOffset: [0, 0.6, 0], focalYaw: 0, interactRadius: 2.2, decisionKey: 'shared_chest' },
    update: (dt) => {
      const target = group.userData.open ? -1.9 : 0;
      lid.rotation.x = THREE.MathUtils.damp(lid.rotation.x, target, 8, dt);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      gold.dispose();
      lining.dispose();
    },
  };
}
