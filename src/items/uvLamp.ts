/* UV fener: slotta, kaidede ve elde aynı model; merceği +Z yönüne bakar. */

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
