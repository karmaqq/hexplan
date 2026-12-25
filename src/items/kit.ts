/* Eşya modellerinin ortak parça seti. */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

type V = [number, number, number];

export function createKit() {
  const g = new THREE.Group();
  const mat = (color: string, metalness = 0.1, roughness = 0.6, glow = 0.06) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive: color, emissiveIntensity: glow });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: V = [0, 0, 0], r: V = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    mesh.castShadow = true;
    g.add(mesh);
  };
  const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.25);
  const rod = (r1: number, r2: number, l: number, seg = 16) =>
    new THREE.CylinderGeometry(r1, r2, l, seg).rotateX(Math.PI / 2);
  const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 28, arc);
  return {
    g, mat, add, box, rod, ring,
    steel: mat('#aab6c4', 0.85, 0.3),
    dark: mat('#252c38', 0.6, 0.45),
    wood: mat('#8a6240', 0, 0.9),
    rope: mat('#c9b37e', 0, 1),
    brass: mat('#c69738', 0.8, 0.35),
  };
}
