import * as THREE from 'three';
import { linkProvenance } from './ViewerProvenance.local';

export type Origin = { file: string; line: number; column: number; text: string };
type Map4 = { rows: number[][][]; lines: string[] };

const made = new WeakMap<THREE.Object3D, string>();
const alias = new WeakMap<THREE.Object3D, THREE.Object3D>();
const parts = new Map<string, THREE.Mesh[]>();
const maps = new Map<string, Promise<Map4 | null>>();
const keyOf = (m: THREE.Mesh) => m.geometry.uuid + [m.material].flat()[0].uuid;

export function trackOrigins(): void {
  Object.assign(Error, { stackTraceLimit: 40 });
  const add = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (...objects: THREE.Object3D[]) {
    const [node] = objects;
    if (objects.length === 1 && node && !made.has(node)) {
      made.set(node, new Error().stack ?? '');
      if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh)) {
        const list = parts.get(keyOf(node));
        if (list) list.push(node);
        else parts.set(keyOf(node), [node]);
      }
    }
    return add.apply(this, objects);
  };
}

export function linkClone(source: THREE.Object3D, copy: THREE.Object3D): void {
  const from: THREE.Object3D[] = [];
  source.traverse(node => from.push(node));
  let i = 0;
  copy.traverse(node => alias.set(node, from[i++]));
  linkProvenance(source, copy);
}

function decode(mappings: string): number[][][] {
  const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const state = [0, 0, 0, 0, 0];
  return mappings.split(';').map(row => {
    state[0] = 0;
    return row.split(',').filter(Boolean).map(segment => {
      let value = 0, shift = 0, field = 0;
      for (const char of segment) {
        const digit = digits.indexOf(char);
        value += (digit & 31) << shift;
        if (digit & 32) shift += 5;
        else {
          state[field++] += value & 1 ? -(value >> 1) : value >> 1;
          value = shift = 0;
        }
      }
      return state.slice(0, 4);
    });
  });
}

async function sourceMapOf(url: string): Promise<Map4 | null> {
  const code = await (await fetch(url)).text();
  const data = /sourceMappingURL=data:application\/json[^,]*base64,([A-Za-z0-9+/=]+)\s*$/.exec(code)?.[1];
  if (!data) return null;
  const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0))));
  return { rows: decode(json.mappings), lines: (json.sourcesContent?.[0] ?? '').split('\n') };
}

export async function originsOf(object: THREE.Object3D, instance?: number): Promise<Origin[]> {
  let node = alias.get(object) ?? object;
  if (node instanceof THREE.InstancedMesh && instance !== undefined) {
    const matrix = new THREE.Matrix4();
    node.getMatrixAt(instance, matrix);
    node = parts.get(keyOf(node))?.find(part => part.matrixWorld.elements.every((v, i) => Math.abs(v - matrix.elements[i]) < 1e-4)) ?? node;
  }
  let stack = '';
  for (let at: THREE.Object3D | null = node; at && !stack; at = at.parent) stack = made.get(at) ?? '';
  const frames = [...stack.matchAll(/(https?:\/\/[^\s()]+?\/(Src\/[^\s():?]+\.ts)(?:\?[^\s():]*)?):(\d+):(\d+)/g)].slice(0, 4);
  const found: Origin[] = [];
  for (const [, url, file, line, column] of frames) {
    if (!maps.has(url)) maps.set(url, sourceMapOf(url));
    const map = await maps.get(url)!;
    const segment = map?.rows[Number(line) - 1]?.filter(s => s[0] < Number(column)).pop();
    if (map && segment) found.push({ file, line: segment[2] + 1, column: segment[3] + 1, text: map.lines[segment[2]].trim().slice(0, 90) });
  }
  const generic = (o: Origin) => Number(/^[\w.]+\.add\(\w+\);$/.test(o.text));
  return found.sort((a, b) => generic(a) - generic(b));
}
