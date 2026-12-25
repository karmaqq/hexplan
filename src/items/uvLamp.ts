/* UV fener: eşya modeli ve elde tutulan hali. */

import * as THREE from 'three';
import { createKit } from './kit';

export function buildUvLamp(): THREE.Group {
  const { g, mat, add, box, rod, ring, steel, dark } = createKit();
  add(rod(0.035, 0.035, 0.19), dark);
  for (const z of [-0.06, -0.035, -0.01]) add(ring(0.037, 0.005), steel, [0, 0, z]);
  add(rod(0.058, 0.037, 0.06), steel, [0, 0, 0.12]);
  add(rod(0.047, 0.047, 0.008), mat('#8f4dff', 0, 0.2, 2), [0, 0, 0.153]);
  add(box(0.02, 0.012, 0.035), mat('#ff5d5d'), [0, 0.04, 0.03]);
  return g;
}

/* ═════════ handLamp ═════════ */

/* Elde tutulan UV fener. Ekseni bellidir: merceği +Z yönüne bakar. */

let lamp: THREE.Group | null = null;

/** Tek örnek: her kuşanışta yeni geometri üretilmez */
export function createHandLamp(): THREE.Group {
  if (lamp) return lamp;
  lamp = new THREE.Group();
  lamp.name = 'hand-lamp';
  const metal = new THREE.MeshStandardMaterial({ color: '#232a36', metalness: 0.7, roughness: 0.35 });
  const lens = new THREE.MeshStandardMaterial({
    color: '#b98cff',
    emissive: new THREE.Color('#8f4dff'),
    emissiveIntensity: 1.8,
  });
  const part = (r0: number, r1: number, length: number, z: number, mat: THREE.Material): void => {
    const geo = new THREE.CylinderGeometry(r0, r1, length, 20).rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.z = z;
    mesh.castShadow = true;
    lamp!.add(mesh);
  };
  part(0.032, 0.032, 0.18, 0.01, metal); // sap
  part(0.052, 0.036, 0.05, 0.12, metal); // başlık
  part(0.042, 0.042, 0.006, 0.146, lens); // mercek
  return lamp;
}