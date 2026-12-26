import * as THREE from 'three';
import { createKit } from './kit';
import { buildUvLamp } from './uvLamp';
import { buildHeadset } from './headset';
import type { ItemId } from '../core/GameState';

const cache = new Map<ItemId, THREE.Group>();

export function createItemModel(id: ItemId): THREE.Group {
  let base = cache.get(id);
  if (!base) cache.set(id, (base = build(id)));
  return base.clone();
}

function build(id: ItemId): THREE.Group {
  if (id === 'uvLamp') return buildUvLamp();
  if (id === 'headset') return buildHeadset();
  const { g, mat, add, box, rod, ring, steel, dark, wood, rope, brass } = createKit();
  switch (id) {
    case 'wood':
      for (const [x, y] of [[-0.055, 0], [0.055, 0], [0, 0.085]]) {
        add(rod(0.05, 0.05, 0.44, 10), wood, [x, y, 0]);
        for (const z of [-0.222, 0.222]) add(rod(0.038, 0.038, 0.006, 10), rope, [x, y, z]);
      }
      for (const z of [-0.12, 0.12]) add(ring(0.11, 0.008), rope, [0, 0.03, z]);
      break;
    case 'nails':
      add(box(0.18, 0.06, 0.13), wood);
      for (let i = 0; i < 9; i++) {
        const x = (i % 3 - 1) * 0.05;
        const z = (Math.floor(i / 3) - 1) * 0.033;
        add(new THREE.CylinderGeometry(0.006, 0.002, 0.09, 6), steel, [x, 0.065, z], [z * 4, 0, -x * 4]);
        add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 8), steel, [x * 1.2, 0.11, z * 1.2]);
      }
      break;
    case 'rope':
      for (const y of [-0.03, 0, 0.03]) add(ring(0.1, 0.018), rope, [0, y, 0], [Math.PI / 2, 0, 0]);
      add(rod(0.016, 0.016, 0.14, 8), rope, [0.1, 0.03, 0.05]);
      break;
    case 'raft':
      for (let i = -2; i <= 2; i++) add(rod(0.036, 0.036, 0.46 - Math.abs(i) * 0.025, 10), wood, [i * 0.074, 0, 0]);
      for (const z of [-0.13, 0.13]) {
        add(box(0.4, 0.022, 0.045), rope, [0, 0.042, z]);
        for (let i = -2; i <= 2; i++) add(rod(0.008, 0.008, 0.012, 6), steel, [i * 0.074, 0.056, z], [Math.PI / 2, 0, 0]);
      }
      break;
    case 'fuse': {
      const glass = mat('#bfe9ff', 0.1, 0.05, 0.15);
      Object.assign(glass, { transparent: true, opacity: 0.28, depthWrite: false });
      add(rod(0.042, 0.042, 0.14, 24), glass);
      const turns = Array.from({ length: 97 }, (_, i) => {
        const a = (i / 96) * Math.PI * 16;
        return new THREE.Vector3(Math.cos(a) * 0.022, Math.sin(a) * 0.022, (i / 96 - 0.5) * 0.11);
      });
      const wire = mat('#ff9d2e', 0.6, 0.3, 1.6);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(turns), 192, 0.0035, 6), wire);
      for (const s of [-1, 1]) {
        add(rod(0.006, 0.006, 0.03, 6), wire, [0.011, 0, s * 0.062]);
        add(rod(0.05, 0.05, 0.04, 24), brass, [0, 0, s * 0.088]);
        add(ring(0.047, 0.006), steel, [0, 0, s * 0.07]);
        add(rod(0.018, 0.018, 0.022), steel, [0, 0, s * 0.117]);
      }
      break;
    }
    case 'seal':
      add(rod(0.085, 0.085, 0.025, 6), brass);
      add(ring(0.058, 0.008), dark, [0, 0, 0.016]);
      add(new THREE.OctahedronGeometry(0.035), mat('#ff6f6f', 0.2, 0.2, 1.2), [0, 0, 0.025]);
      add(ring(0.022, 0.006), brass, [0, 0.1, 0]);
      break;
    case 'gear':
      add(ring(0.085, 0.028), brass);
      add(rod(0.03, 0.03, 0.05), steel);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(box(0.04, 0.035, 0.035), brass, [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], [0, 0, a]);
        if (i % 3 === 0) add(box(0.075, 0.016, 0.02), brass, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [0, 0, a]);
      }
      break;
    case 'stone':
      add(new THREE.DodecahedronGeometry(0.09), mat('#8b858c', 0.95, 0, 0.08));
      break;
    case 'boots':
      for (const x of [-0.08, 0.08]) {
        add(box(0.11, 0.18, 0.12), dark, [x, 0.07, -0.03]);
        add(box(0.12, 0.07, 0.24), dark, [x, -0.04, 0.03]);
        add(box(0.13, 0.025, 0.26), brass, [x, -0.09, 0.03]);
      }
      break;
    case 'bag':
      add(box(0.24, 0.27, 0.13), mat('#4f6d7a', 0, 0.95));
      add(box(0.25, 0.09, 0.14), mat('#39505a', 0, 0.95), [0, 0.11, 0]);
      add(box(0.15, 0.11, 0.04), mat('#39505a', 0, 0.95), [0, -0.06, 0.08]);
      add(ring(0.055, 0.012, Math.PI), dark, [0, 0.155, 0]);
      add(box(0.035, 0.03, 0.012), brass, [0, 0.07, 0.077]);
      break;
  }
  return g;
}
