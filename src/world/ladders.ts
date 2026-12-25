/* Merdiven dünya öğesi: görseli ve tırmanış verisi birlikte üretilir. */

import * as THREE from 'three';
import type { Ladder } from '../player/ladder';

/** Gövdenin basamaklardan uzaklığı ve tepede kenardan içeri adım */
const STAND = 0.4;
const STEP_IN = 0.55;

export type LadderSpec = {
  /** Merdivenin yaslandığı yüzün orta noktası (dünya) */
  x: number;
  z: number;
  /** Yüzün dönüşü (radyan); 0 iken merdiven +x'e bakar */
  rot: number;
  height: number;
};

/** mesh yerelde yüze yaslanır (+x dışarı); konumlandırmak çağıranındır */
export function createLadder(
  spec: LadderSpec,
  rail: THREE.Material,
  rung: THREE.Material,
): { mesh: THREE.Group; ladder: Ladder } {
  const mesh = new THREE.Group();
  const add = (w: number, h: number, d: number, mat: THREE.Material, y: number, z: number): void => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(0.02, y, z);
    m.castShadow = true;
    mesh.add(m);
  };
  for (let y = 0.25; y < spec.height - 0.05; y += 0.3) add(0.14, 0.06, 0.8, rung, y, 0);
  for (const z of [-0.45, 0.45]) add(0.1, spec.height + 0.5, 0.07, rail, (spec.height + 0.5) / 2, z);

  const nx = Math.cos(spec.rot);
  const nz = -Math.sin(spec.rot);
  const ladder: Ladder = {
    x: spec.x + nx * STAND,
    z: spec.z + nz * STAND,
    yaw: Math.atan2(-nx, -nz),
    top: spec.height,
    exitX: spec.x - nx * STEP_IN,
    exitZ: spec.z - nz * STEP_IN,
    active: false,
  };
  return { mesh, ladder };
}
