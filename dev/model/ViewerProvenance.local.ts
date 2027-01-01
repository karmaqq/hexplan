import * as THREE from 'three';

type Desc = { f: string; s: number; e: number; c?: string; m?: string; p?: string; name?: string; a?: Array<[number, number]>; o?: Record<string, [number, number]>; sp?: number[]; assign?: number; loop?: number };
type Frame = { f: string; s: number; e: number; name?: string };
type LoopFrame = { f: string; s: number; e: number; index: number };
type Ev = { k: string; d: Desc; c: Frame[]; l: LoopFrame[]; extra?: unknown[] };

const objProv = new WeakMap<object, Ev[]>();
const matProv = new WeakMap<object, Ev[]>();
const geoProv = new WeakMap<object, Ev[]>();
const m4Prov = new WeakMap<object, Ev[]>();
const instProv = new WeakMap<object, Map<number, Ev[]>>();
const liveObjProv = new WeakMap<object, Ev[]>();
const liveMatProv = new WeakMap<object, Ev[]>();
const loopStack: Array<{ d: Desc; index: number }> = [];
let sharedMatCounts = new WeakMap<object, number>();
let lastGeos = new WeakSet<object>();

function listOf(store: WeakMap<object, Ev[]>, key: object): Ev[] {
  const hit = store.get(key);
  if (hit) return hit;
  const list: Ev[] = [];
  store.set(key, list);
  return list;
}

function isProxyMaterial(mat: unknown): mat is THREE.Material {
  return !!mat && typeof mat === 'object' && (mat as THREE.Material).isMaterial === true;
}

function materialKey(mesh: THREE.Object3D): THREE.Material | undefined {
  if (!('material' in mesh)) return undefined;
  const mat = (mesh as THREE.Mesh).material;
  if (Array.isArray(mat)) return mat.find(isProxyMaterial);
  return isProxyMaterial(mat) ? mat : undefined;
}

function geometryKey(mesh: THREE.Object3D): THREE.BufferGeometry | undefined {
  if (!('geometry' in mesh)) return undefined;
  const geo = (mesh as THREE.Mesh).geometry;
  return geo && typeof geo === 'object' ? geo as THREE.BufferGeometry : undefined;
}

function snapshotChain(): Frame[] {
  const stack = (globalThis as { __hpL?: Desc[] }).__hpL ?? [];
  return [...stack].reverse().slice(0, 16).map(d => ({ f: d.f, s: d.s, e: d.e, name: d.name }));
}

function snapshotLoops(): LoopFrame[] {
  return loopStack.map(frame => ({ f: frame.d.f, s: frame.d.s, e: frame.d.e, index: frame.index }));
}

function pushEv(store: WeakMap<object, Ev[]>, key: object | null | undefined, ev: Ev) {
  if (!key || typeof key !== 'object') return;
  listOf(store, key).push(ev);
}

function pushInst(mesh: THREE.InstancedMesh, index: number, ev: Ev) {
  let map = instProv.get(mesh);
  if (!map) { map = new Map(); instProv.set(mesh, map); }
  const list = map.get(index) ?? [];
  list.push(ev);
  map.set(index, list);
}

function hookMatrix4() {
  const proto = THREE.Matrix4.prototype as THREE.Matrix4 & { __hexplanWrapped?: boolean };
  if (proto.__hexplanWrapped) return;
  proto.__hexplanWrapped = true;
  const names = ['makeTranslation', 'makeScale', 'makeRotationX', 'makeRotationY', 'makeRotationZ', 'compose', 'setPosition'] as const;
  for (const name of names) {
    const orig = proto[name] as (...args: unknown[]) => unknown;
    Object.defineProperty(proto, name, {
      configurable: true,
      writable: true,
      value: function (this: THREE.Matrix4, ...args: unknown[]) {
        const result = orig.apply(this, args);
        const stack = (globalThis as { __hpL?: Desc[] }).__hpL ?? [];
        const top = stack[stack.length - 1];
        if (top && top.m === name) {
          pushEv(m4Prov, this, { k: 'm4', d: top, c: snapshotChain(), l: snapshotLoops(), extra: [args] });
        }
        return result;
      },
    });
  }
}

function hookUpdateMatrix() {
  const proto = THREE.Object3D.prototype as THREE.Object3D & { __hexplanUpdateMatrix?: boolean };
  if (proto.__hexplanUpdateMatrix) return;
  proto.__hexplanUpdateMatrix = true;
  const orig = proto.updateMatrix;
  proto.updateMatrix = function (this: THREE.Object3D) {
    orig.call(this);
    const list = m4Prov.get(this.matrix);
    if (list?.length) objProv.set(this, [...(objProv.get(this) ?? []), ...list.map(ev => ({ ...ev, k: 'objmatrix' as const }))]);
  };
}

export function installProvenance() {
  const g = globalThis as { __hexplanTrace?: unknown; __hpL?: Desc[]; __hpLoop?: unknown; __hexplanProv?: unknown };
  if (g.__hexplanProv) return;
  g.__hexplanProv = true;
  g.__hpL = g.__hpL ?? [];
  g.__hpLoop = function* (iter: Iterable<unknown>, d: Desc) {
    const frame = { d, index: 0 };
    loopStack.push(frame);
    let i = 0;
    try {
      for (const item of iter) {
        frame.index = i++;
        yield item;
      }
    } finally {
      const at = loopStack.lastIndexOf(frame);
      if (at >= 0) loopStack.splice(at, 1);
    }
  };
  g.__hexplanTrace = (target: unknown, kind: string, d: Desc, extra?: unknown[]) => {
    const ev: Ev = { k: kind, d, c: snapshotChain(), l: snapshotLoops(), extra };
    if (kind === 'new') {
      if (target && typeof target === 'object') {
        if ((target as THREE.Material).isMaterial) pushEv(matProv, target, ev);
        else if ((target as THREE.BufferGeometry).isBufferGeometry) pushEv(geoProv, target, ev);
      }
      return;
    }
    if (kind === 'vec') {
      const owner = extra?.[0];
      if (d.p === 'color' || d.p === 'emissive') {
        if (owner && typeof owner === 'object' && (owner as THREE.Material).isMaterial) pushEv(matProv, owner, ev);
        else if (owner && typeof owner === 'object' && 'material' in (owner as THREE.Object3D)) {
          const m = materialKey(owner as THREE.Object3D);
          if (m) pushEv(matProv, m, ev);
        }
      } else if (owner && typeof owner === 'object') {
        pushEv(objProv, owner, ev);
      }
      return;
    }
    if (kind === 'axis' || kind === 'objmatrix') {
      if (target && typeof target === 'object') pushEv(objProv, target, ev);
      return;
    }
    if (kind === 'prop' || kind === 'assign') {
      if (target && typeof target === 'object' && (target as THREE.Material).isMaterial) pushEv(matProv, target, ev);
      return;
    }
    if (kind === 'geo') {
      if (target && typeof target === 'object' && (target as THREE.BufferGeometry).isBufferGeometry) pushEv(geoProv, target, ev);
      return;
    }
    if (kind === 'm4') {
      if (target && typeof target === 'object') pushEv(m4Prov, target, ev);
      return;
    }
    if (kind === 'instance') {
      const mesh = target as THREE.InstancedMesh;
      const index = Number(extra?.[0]);
      if (mesh && typeof mesh === 'object' && mesh.isInstancedMesh && Number.isInteger(index)) pushInst(mesh, index, ev);
      return;
    }
  };
  hookMatrix4();
  hookUpdateMatrix();
}

export function linkProvenance(source: THREE.Object3D, copy: THREE.Object3D) {
  const from: THREE.Object3D[] = [];
  source.traverse(node => from.push(node));
  let i = 0;
  copy.traverse(node => {
    const src = from[i++];
    if (!src) return;
    const obj = objProv.get(src);
    if (obj?.length) objProv.set(node, obj);
    const mat = materialKey(src);
    const mat2 = materialKey(node);
    if (mat && mat2) {
      const list = matProv.get(mat);
      if (list?.length && !matProv.has(mat2)) matProv.set(mat2, list);
    }
    const geo = geometryKey(src);
    const geo2 = geometryKey(node);
    if (geo && geo2) {
      const list = geoProv.get(geo);
      if (list?.length && !geoProv.has(geo2)) geoProv.set(geo2, list);
    }
  });
}

export function rememberBuilt(root: THREE.Object3D) {
  lastGeos = new WeakSet<object>();
  sharedMatCounts = new WeakMap<object, number>();
  root.traverse(node => {
    const geo = geometryKey(node);
    if (geo) lastGeos.add(geo);
    const mat = materialKey(node);
    if (mat) sharedMatCounts.set(mat, (sharedMatCounts.get(mat) ?? 0) + 1);
  });
}

export function recordLiveObject(object: THREE.Object3D, group: 'position' | 'rotation' | 'scale', axis: 'x' | 'y' | 'z', target: { f: string; s: number; e: number }, kind: 'number' | 'radian', callInsert: unknown) {
  const list = listOf(liveObjProv, object);
  list.push({
    k: 'axis',
    d: { f: target.f, s: target.s, e: target.e, p: `${group}.${axis}`, assign: 1 },
    c: [],
    l: [],
    extra: [{ kind, callInsert }],
  });
}

export function recordLiveMaterial(mat: THREE.Material, prop: string, target: { f: string; s: number; e: number } | null, callInsert: unknown, kind: 'number' | 'string' | 'color') {
  const list = listOf(liveMatProv, mat);
  list.push({ k: 'prop', d: { f: target?.f ?? '', s: target?.s ?? 0, e: target?.e ?? 0, p: prop, assign: 1 }, c: [], l: [], extra: [{ kind, callInsert, target }] });
}

export function recordLiveGeometry(geo: THREE.BufferGeometry, paramKey: string, paramIndex: number, target: { f: string; s: number; e: number } | null, callInsert: unknown) {
  const list = listOf(geoProv, geo);
  const d: Desc = { f: target?.f ?? '', s: target?.s ?? 0, e: target?.e ?? 0, c: geo.type.replace('Geometry', ''), a: [] };
  list.push({ k: 'newparam', d, c: [], l: [], extra: [{ paramKey, paramIndex, target, callInsert }] });
}

function mergeEvents(primary: Ev[] | undefined, live: Ev[] | undefined) {
  const out = [...(primary ?? []), ...(live ?? [])];
  return out;
}

export function describeSelection(object: THREE.Object3D, instance: number | undefined, material: THREE.Material | undefined) {
  const mat = material ?? materialKey(object);
  const geo = geometryKey(object);
  const livePos = object.position.toArray();
  const liveRot = [object.rotation.x, object.rotation.y, object.rotation.z];
  const liveScale = object.scale.toArray();
  const live: Record<string, unknown> = {
    pos: livePos,
    rot: liveRot,
    scale: liveScale,
  };
  if (mat && (mat as THREE.MeshStandardMaterial).color) {
    const m = mat as THREE.MeshStandardMaterial;
    live.color = '#' + m.color.getHexString();
    if (m.emissive) live.emissive = '#' + m.emissive.getHexString();
    if (typeof m.roughness === 'number') live.roughness = m.roughness;
    if (typeof m.metalness === 'number') live.metalness = m.metalness;
    if (typeof m.emissiveIntensity === 'number') live.emissiveIntensity = m.emissiveIntensity;
    if (typeof m.opacity === 'number') live.opacity = m.opacity;
  }
  if (geo) {
    const params = (geo as THREE.BufferGeometry & { parameters?: Record<string, unknown> }).parameters;
    if (params && typeof params === 'object') {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(params)) if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
      if (Object.keys(out).length) live.geoParams = out;
    }
  }
  let instanced = false;
  let instanceEvents: Ev[] = [];
  if (instance !== undefined && (object as THREE.InstancedMesh).isInstancedMesh) {
    instanced = true;
    const map = instProv.get(object);
    instanceEvents = map?.get(instance) ?? [];
  }
  return {
    instanced,
    instance,
    live,
    objectOps: mergeEvents(objProv.get(object), liveObjProv.get(object)),
    material: mat ? {
      ops: mergeEvents(matProv.get(mat), liveMatProv.get(mat)),
      sharedMaterial: (sharedMatCounts.get(mat) ?? 0) > 1,
    } : null,
    geometry: geo ? {
      ops: geoProv.get(geo) ?? [],
      opsCount: (geoProv.get(geo) ?? []).length,
      seen: lastGeos.has(geo),
    } : null,
    instanceEvents,
  };
}

installProvenance();
