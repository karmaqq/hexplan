import * as THREE from 'three';

function turn(a: THREE.Vector2, b: THREE.Vector2, x: number, z: number) {
  return (b.x - a.x) * (z - a.y) - (b.y - a.y) * (x - a.x);
}

export class ConvexCollider {
  readonly bounds = new THREE.Box3();
  private readonly source: THREE.Vector3[] = [];
  private readonly vertices: THREE.Vector3[] = [];
  private readonly triangles: number[] = [];
  private readonly edges: Array<[number, number]> = [];

  constructor(geometry: THREE.BufferGeometry) {
    const positions = geometry.getAttribute('position');
    const index = geometry.index;
    const unique = new Map<string, number>();
    const edgeKeys = new Set<string>();
    for (let i = 0; i < (index?.count ?? positions.count); i++) {
      const vertex = new THREE.Vector3().fromBufferAttribute(positions, index ? index.getX(i) : i);
      const key = vertex.toArray().join(',');
      let id = unique.get(key);
      if (id === undefined) {
        id = this.source.length;
        unique.set(key, id);
        this.source.push(vertex);
        this.vertices.push(vertex.clone());
      }
      this.triangles.push(id);
    }
    for (let i = 0; i < this.triangles.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = this.triangles[i + j];
        const b = this.triangles[i + (j + 1) % 3];
        const key = a < b ? `${a}/${b}` : `${b}/${a}`;
        if (a === b || edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        this.edges.push([a, b]);
      }
    }
  }

  move(matrix: THREE.Matrix4) {
    this.bounds.makeEmpty();
    this.vertices.forEach((v, i) => this.bounds.expandByPoint(v.copy(this.source[i]).applyMatrix4(matrix)));
  }

  push(x: number, z: number, low: number, high: number, radius: number) {
    const { min, max } = this.bounds;
    if (low >= max.y || high <= min.y || x + radius <= min.x || x - radius >= max.x ||
        z + radius <= min.z || z - radius >= max.z) return null;

    const points: THREE.Vector2[] = [];
    for (const p of this.vertices) {
      if (p.y >= low && p.y <= high) points.push(new THREE.Vector2(p.x, p.z));
    }
    for (const [a, b] of this.edges) {
      const p = this.vertices[a];
      const q = this.vertices[b];
      for (const height of [low, high]) {
        if (height <= Math.min(p.y, q.y) || height >= Math.max(p.y, q.y)) continue;
        const t = (height - p.y) / (q.y - p.y);
        points.push(new THREE.Vector2(THREE.MathUtils.lerp(p.x, q.x, t), THREE.MathUtils.lerp(p.z, q.z, t)));
      }
    }
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    const chain = (ordered: THREE.Vector2[]) => {
      const result: THREE.Vector2[] = [];
      for (const p of ordered) {
        while (result.length > 1 && turn(result[result.length - 2], result[result.length - 1], p.x, p.y) <= 1e-10) result.pop();
        result.push(p);
      }
      return result.slice(0, -1);
    };
    const hull = chain(points).concat(chain(points.reverse()));
    if (hull.length < 3) return null;

    let inside = true;
    let nearest = Infinity;
    let dx = 0, dz = 0, nx = 0, nz = 0;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      const ex = b.x - a.x, ez = b.y - a.y;
      const lengthSquared = ex * ex + ez * ez;
      if (lengthSquared < 1e-12) continue;
      if (turn(a, b, x, z) < 0) inside = false;
      const t = THREE.MathUtils.clamp(((x - a.x) * ex + (z - a.y) * ez) / lengthSquared, 0, 1);
      const px = x - (a.x + t * ex), pz = z - (a.y + t * ez);
      const distance = Math.hypot(px, pz);
      if (distance >= nearest) continue;
      nearest = distance;
      dx = px;
      dz = pz;
      const length = Math.sqrt(lengthSquared);
      nx = ez / length;
      nz = -ex / length;
    }
    if (inside) return { x: nx * (nearest + radius), z: nz * (nearest + radius) };
    if (nearest >= radius) return null;
    if (nearest < 1e-7) return { x: nx * radius, z: nz * radius };
    const scale = (radius - nearest) / nearest;
    return { x: dx * scale, z: dz * scale };
  }

  heights(x: number, z: number) {
    const { min, max } = this.bounds;
    if (x < min.x || x > max.x || z < min.z || z > max.z) return null;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < this.triangles.length; i += 3) {
      const a = this.vertices[this.triangles[i]];
      const b = this.vertices[this.triangles[i + 1]];
      const c = this.vertices[this.triangles[i + 2]];
      const denom = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(denom) < 1e-10) continue;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / denom;
      const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / denom;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const y = u * a.y + v * b.y + w * c.y;
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    return Number.isFinite(high) ? { low, high } : null;
  }
}
