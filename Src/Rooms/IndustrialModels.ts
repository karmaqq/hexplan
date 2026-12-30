import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const quarterTurn = Math.PI / 2;
type Point = [number, number, number];
function outline(w: number, h: number, cut: number) {
  const x = w / 2;
  const y = h / 2;
  return new THREE.Shape([
    new THREE.Vector2(-x + cut, -y), new THREE.Vector2(x - cut, -y),
    new THREE.Vector2(x, -y + cut), new THREE.Vector2(x, y - cut),
    new THREE.Vector2(x - cut, y), new THREE.Vector2(-x + cut, y),
    new THREE.Vector2(-x, y - cut), new THREE.Vector2(-x, -y + cut),
  ]);
}

export function shell(w: number, h: number, d: number, cut: number) {
  const bevel = Math.min(0.012, cut * 0.32, d * 0.24);
  const raw = new THREE.ExtrudeGeometry(outline(w - 2 * bevel, h - 2 * bevel, cut), {
    depth: d - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1,
  }).translate(0, 0, -d / 2 + bevel);
  const geometry = mergeVertices(raw);
  raw.dispose();
  return geometry;
}

export function frame(w: number, h: number, cut: number, border: number, depth: number) {
  const profile = outline(w, h, cut);
  const hole = outline(w - 2 * border, h - 2 * border, cut * 0.7);
  profile.holes.push(new THREE.Path(hole.getPoints().reverse()));
  const raw = new THREE.ExtrudeGeometry(profile, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
  const geometry = mergeVertices(raw);
  raw.dispose();
  return geometry;
}

export const cylinder = (r: number, length: number, sides = 16) => new THREE.CylinderGeometry(r, r, length, sides);
export const socket = (r: number, depth: number, sides = 16) => cylinder(r, depth, sides).rotateX(quarterTurn);
export const ring = (r: number, tube: number, sides = 28) => new THREE.TorusGeometry(r, tube, 8, sides);
export const hose = (pts: Point[], radius: number, segments = 24) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), segments, radius, 8);

export function createKitTracker() {
  const resources: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(resource: T): T => {
    resources.push(resource);
    return resource;
  };
  const std = (color: string, metalness: number, roughness: number) =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const flat = (color: string) => keep(new THREE.MeshBasicMaterial({ color }));
  const mats = {
    enamel: std('#263840', 0.42, 0.48),
    iron: std('#4f6269', 0.62, 0.39),
    edge: std('#8b9fa0', 0.56, 0.32),
    rubber: std('#151e22', 0.07, 0.83),
    copper: std('#a65e37', 0.67, 0.38),
    brass: std('#b78448', 0.65, 0.4),
    amber: std('#d2a049', 0.33, 0.51),
    red: std('#a93429', 0.35, 0.42),
    ceramic: std('#b9aa90', 0.19, 0.52),
    hot: flat('#ff994e'),
    cold: flat('#67d9db'),
  };
  const mesh = <M extends THREE.Material>(parent: THREE.Object3D, mat: M, geo: THREE.BufferGeometry,
    x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(keep(geo), mat);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };
  const batch = (parent: THREE.Object3D) => {
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const transform = new THREE.Object3D();
    const add = (mat: THREE.Material, geo: THREE.BufferGeometry, x = 0, y = 0, z = 0, yaw = 0) => {
      if (!geo.index) geo.setIndex(Array.from({ length: geo.getAttribute('position').count }, (_, i) => i));
      transform.position.set(x, y, z);
      transform.rotation.y = yaw;
      transform.updateMatrix();
      geo.applyMatrix4(transform.matrix);
      const bucket = buckets.get(mat);
      if (bucket) bucket.push(geo);
      else buckets.set(mat, [geo]);
    };
    const finish = () => {
      for (const [mat, list] of buckets) {
        const geometry = list.length === 1 ? list[0] : mergeGeometries(list);
        if (list.length > 1) list.forEach(part => part.dispose());
        if (!geometry) throw new Error('Model geometrileri birleştirilemedi');
        const part = new THREE.Mesh(keep(geometry), mat);
        part.receiveShadow = mat instanceof THREE.MeshStandardMaterial;
        parent.add(part);
      }
      buckets.clear();
    };
    return { add, finish };
  };
  return { keep, std, flat, mats, mesh, batch, dispose: () => resources.forEach(resource => resource.dispose()) };
}

export type Kit = ReturnType<typeof createKitTracker>;
