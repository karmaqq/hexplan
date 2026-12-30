import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CharacterPalette } from './Character';

export interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

export interface Arm {
  shoulder: THREE.Group;
  elbow: THREE.Group;
}

export const THIGH = 0.34;
export const SHIN = 0.32;
export const ANKLE_HEIGHT = 0.14;
export const HIP_DROP = 0.02;
export const SCARF_SEGMENTS = 12;
export const SCARF_LENGTH = 0.56;

type Ring = [y: number, w: number, d: number, z?: number, n?: number];
type Point = (u: number, v: number) => [number, number, number];
type Vec = [number, number, number];

const HEAD_R = 0.245;
const VISOR_AZ = 1.12;
const VISOR_EL = 0.47;
const VISOR_DROP = -0.02;

const lerp = THREE.MathUtils.lerp;
const power = (v: number, n: number): number => Math.sign(v) * Math.abs(v) ** (2 / n);

function grid(rows: number, cols: number, at: Point, flip = false): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) positions.push(...at(j / cols, i / rows));
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      if (flip) indices.push(a, c, b, b, c, d);
      else indices.push(a, b, c, b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const next = part.index ? part.toNonIndexed() : part.clone();
    next.deleteAttribute('uv');
    part.dispose();
    return next;
  });
  const merged = mergeGeometries(flat);
  flat.forEach((part) => part.dispose());
  return merged;
}

function profile(rings: Ring[]): (v: number) => Required<Ring> {
  const full = rings.map(([y, w, d, z = 0, n = 2.4]): Required<Ring> => [y, w, d, z, n]);
  const last = full.length - 1;
  return (v) => {
    const s = Math.min(last - 1e-6, v * last);
    const i = Math.floor(s);
    const t = s - i;
    const [p0, p1, p2, p3] = [full[Math.max(0, i - 1)], full[i], full[i + 1], full[Math.min(last, i + 2)]];
    return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t
      + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t
      + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)) as Required<Ring>;
  };
}

function around(ring: Required<Ring>, angle: number, inset = 0): Vec {
  const [y, w, d, z, n] = ring;
  return [power(Math.sin(angle), n) * (w - inset), y, power(Math.cos(angle), n) * (d - inset) + z];
}

function loft(rings: Ring[], cols = 32): THREE.BufferGeometry {
  const at = profile(rings);
  const rows = (rings.length - 1) * 4;
  const turn = (u: number) => u * Math.PI * 2;
  const cap = (end: 0 | 1) => {
    const ring = at(end);
    return grid(1, cols, (u, v) => {
      const [x, y, z] = around(ring, turn(u));
      return [x * v, y, ring[3] + (z - ring[3]) * v];
    }, end === 0);
  };
  return join([grid(rows, cols, (u, v) => around(at(v), turn(u))), cap(0), cap(1)]);
}

function plate(rings: Ring[], from: number, to: number, thick = 0.016, cols = 24): THREE.BufferGeometry {
  const at = profile(rings);
  const rows = (rings.length - 1) * 4;
  const angle = (u: number) => lerp(Math.min(from, to), Math.max(from, to), u);
  const edgeY = (v: 0 | 1) => grid(1, cols, (u, k) => around(at(v), angle(u), k * thick), v === 1);
  const edgeA = (u: 0 | 1) => grid(rows, 1, (k, v) => around(at(v), angle(u), k * thick), u === 0);
  return join([
    grid(rows, cols, (u, v) => around(at(v), angle(u))),
    grid(rows, cols, (u, v) => around(at(v), angle(u), thick), true),
    edgeY(0), edgeY(1), edgeA(0), edgeA(1),
  ]);
}

function box(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 3, radius);
}

function move(geometry: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  geometry.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
  return geometry.translate(x, y, z);
}

function disc(radius: number, height: number, sides = 24): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(radius, radius, height, sides);
}

function hoop(radius: number, tube: number, sides = 32): THREE.BufferGeometry {
  return new THREE.TorusGeometry(radius, tube, 8, sides);
}

function tube(points: Vec[], radius: number, closed = false): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
  return new THREE.TubeGeometry(curve, points.length * 3, radius, 8, closed);
}

function onHead(azimuth: number, elevation: number, radius: number): Vec {
  return [
    Math.sin(azimuth) * Math.cos(elevation) * radius,
    Math.sin(elevation) * radius,
    Math.cos(azimuth) * Math.cos(elevation) * radius,
  ];
}

function visorAt(angle: number, reach: number, radius: number): Vec {
  return onHead(
    power(Math.cos(angle), 3.6) * VISOR_AZ * reach,
    power(Math.sin(angle), 3.6) * VISOR_EL * reach + VISOR_DROP,
    radius,
  );
}

function createMaterials(palette: CharacterPalette, own: (m: THREE.Material) => void) {
  const make = (params: THREE.MeshPhysicalMaterialParameters) => {
    const material = new THREE.MeshPhysicalMaterial(params);
    own(material);
    return material;
  };
  const glow = (color: THREE.ColorRepresentation) =>
    make({ color, emissive: new THREE.Color(color), emissiveIntensity: 1.6, roughness: 0.3 });
  const cloth = { color: palette.accent, roughness: 0.9, metalness: 0, side: THREE.DoubleSide };
  return {
    shell: make({ color: palette.body, roughness: 0.42, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
    suit: make({ color: '#39435c', roughness: 0.82, metalness: 0.05 }),
    joint: make({ color: '#1e2536', roughness: 0.42, metalness: 0.5 }),
    trim: make({ color: palette.accent, roughness: 0.34, metalness: 0.25, clearcoat: 0.6 }),
    cloth: make(cloth),
    scarf: make({ ...cloth, flatShading: true }),
    glass: make({ color: '#070c18', roughness: 0.06, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.04 }),
    shine: make({ color: '#bfe4ff', roughness: 0.1, transparent: true, opacity: 0.16, depthWrite: false }),
    glow: glow(palette.visor),
    hide: make({ color: '#161d2e', roughness: 0.45, metalness: 0.45 }),
    brass: make({ color: '#e3b341', roughness: 0.35, metalness: 0.6 }),
    neon: glow('#4fe6ff'),
  };
}

export function buildBody(root: THREE.Group, palette: CharacterPalette) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const bootGear: THREE.Object3D[] = [];
  const mat = createMaterials(palette, (m) => materials.add(m));

  const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh => {
    const item = new THREE.Mesh(geometry, material);
    item.castShadow = !material.transparent;
    item.receiveShadow = true;
    parent.add(item);
    geometries.add(geometry);
    return item;
  };
  const dress = (parent: THREE.Object3D, parts: [THREE.Material, THREE.BufferGeometry][]): THREE.Mesh[] => {
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const [material, geometry] of parts) {
      const list = groups.get(material);
      if (list) list.push(geometry);
      else groups.set(material, [geometry]);
    }
    return [...groups].map(([material, list]) => mesh(join(list), material, parent));
  };
  const joint = (parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    parent.add(group);
    return group;
  };

  const hips = joint(root, 0, ANKLE_HEIGHT + THIGH + SHIN + HIP_DROP, 0);
  const spine = joint(hips, 0, 0.04, 0);
  const chest = joint(spine, 0, 0, 0);
  const head = joint(chest, 0, 0.55, 0);

  dress(hips, [
    [mat.suit, loft([[-0.085, 0.07, 0.065], [-0.05, 0.14, 0.1], [0.02, 0.16, 0.112], [0.085, 0.13, 0.095]])],
    [mat.trim, plate([[0.035, 0.172, 0.126], [0.09, 0.158, 0.116]], -Math.PI, Math.PI, 0.02, 48)],
    [mat.joint, move(hoop(0.036, 0.011, 6), 0, 0.062, 0.128, 0, 0, Math.PI / 6)],
    [mat.glow, move(disc(0.024, 0.016, 6), 0, 0.062, 0.128, Math.PI / 2)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.shell, plate([[-0.075, 0.172, 0.118], [-0.02, 0.19, 0.132], [0.038, 0.176, 0.126]], s * 0.95, s * 2.05)],
      [mat.joint, move(box(0.055, 0.075, 0.042, 0.014), s * 0.095, 0.035, -0.125, 0, -s * 0.5)],
      [mat.trim, move(box(0.058, 0.018, 0.046, 0.007), s * 0.095, 0.068, -0.125, 0, -s * 0.5)],
    ]),
  ]);

  const chestPlate: Ring[] = [
    [0.212, 0.188, 0.142], [0.27, 0.224, 0.168], [0.35, 0.244, 0.18], [0.43, 0.222, 0.16], [0.485, 0.14, 0.112],
  ];
  dress(chest, [
    [mat.suit, loft([[0.02, 0.12, 0.09], [0.09, 0.128, 0.094], [0.2, 0.18, 0.128], [0.34, 0.224, 0.158], [0.44, 0.196, 0.14], [0.505, 0.09, 0.08]])],
    ...[0.06, 0.108, 0.156].map((y, i): [THREE.Material, THREE.BufferGeometry] =>
      [mat.joint, plate([[y, 0.142 + i * 0.022, 0.108 + i * 0.017], [y + 0.036, 0.15 + i * 0.022, 0.114 + i * 0.017]], -1.05, 1.05)]),
    [mat.shell, plate(chestPlate, 0.035, 1.3)],
    [mat.shell, plate(chestPlate, -1.3, -0.035)],
    [mat.shell, plate(chestPlate, Math.PI - 1.15, Math.PI + 1.15)],
    [mat.trim, plate([[0.19, 0.182, 0.14], [0.21, 0.194, 0.149]], -1.3, 1.3, 0.02)],
    [mat.joint, move(hoop(0.064, 0.016, 6), 0, 0.33, 0.184, 0, 0, Math.PI / 6)],
    [mat.glass, move(disc(0.06, 0.012, 6), 0, 0.33, 0.174, Math.PI / 2)],
    [mat.shell, move(box(0.25, 0.25, 0.11, 0.045), 0, 0.225, -0.19)],
    [mat.trim, move(box(0.17, 0.034, 0.02, 0.008), 0, 0.318, -0.248)],
    [mat.joint, move(box(0.17, 0.15, 0.025, 0.012), 0, 0.215, -0.244)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.glow, move(new THREE.CapsuleGeometry(0.012, 0.095, 4, 10), s * 0.05, 0.215, -0.257)],
      [mat.joint, move(disc(0.037, 0.17), s * 0.142, 0.19, -0.18)],
      [mat.trim, move(hoop(0.037, 0.007), s * 0.142, 0.255, -0.18, Math.PI / 2)],
      [mat.shell, move(new THREE.SphereGeometry(0.037, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), s * 0.142, 0.275, -0.18)],
      [mat.glow, move(disc(0.022, 0.008), s * 0.142, 0.103, -0.18)],
      [mat.joint, move(disc(0.052, 0.07), s * 0.205, 0.39, 0, 0, 0, Math.PI / 2)],
    ]),
    [mat.joint, move(disc(0.07, 0.11), 0, 0.525, 0)],
    [mat.trim, move(hoop(0.072, 0.008), 0, 0.548, 0, Math.PI / 2)],
    [mat.cloth, move(hoop(0.104, 0.043), 0, 0.492, 0, Math.PI / 2 + 0.12)],
    [mat.cloth, move(hoop(0.093, 0.028), 0, 0.53, 0, Math.PI / 2 - 0.08)],
  ]);
  const core = mesh(new THREE.OctahedronGeometry(0.038, 0), mat.glow, chest);
  core.position.set(0, 0.33, 0.193);

  const scarf = createScarfGeometry();
  const scarfMesh = mesh(scarf, mat.scarf, chest);
  scarfMesh.position.set(-0.11, 0.495, -0.11);
  scarfMesh.frustumCulled = false;

  const skull = joint(head, 0, 0.205, 0);
  skull.scale.set(1.08, 0.95, 1);
  const rim = Array.from({ length: 40 }, (_, i) => visorAt((i / 40) * Math.PI * 2, 1, HEAD_R + 0.009));
  const crest = Array.from({ length: 16 }, (_, i): Vec => {
    const a = lerp(0.68, Math.PI + 0.12, i / 15);
    return [0, Math.sin(a) * (HEAD_R + 0.004), Math.cos(a) * (HEAD_R + 0.004)];
  });
  const sweep = (elevation: number, from: number, to: number, radius: number): Vec[] =>
    Array.from({ length: 14 }, (_, i) => onHead(lerp(from, to, i / 13), elevation, radius));
  dress(skull, [
    [mat.shell, new THREE.SphereGeometry(HEAD_R, 48, 36)],
    [mat.glass, grid(10, 56, (u, v) => visorAt(u * Math.PI * 2, v, HEAD_R + 0.008), true)],
    [mat.joint, tube(rim, 0.014, true)],
    [mat.shine, tube(sweep(0.3, -0.82, -0.2, HEAD_R + 0.012), 0.007)],
    [mat.trim, tube(crest, 0.021)],
    [mat.joint, tube(sweep(-0.63, -1.2, 1.2, HEAD_R + 0.001), 0.012)],
    ...[-0.16, 0, 0.16].map((a): [THREE.Material, THREE.BufferGeometry] =>
      [mat.joint, tube([onHead(a, -0.76, HEAD_R + 0.001), onHead(a, -0.92, HEAD_R + 0.001)], 0.008)]),
    [mat.glow, tube(sweep(-0.36, Math.PI - 0.62, Math.PI + 0.62, HEAD_R + 0.001), 0.009)],
    ...[-1, 1].flatMap((s): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.joint, move(new THREE.CylinderGeometry(0.084, 0.1, 0.05, 32), s * (HEAD_R + 0.004), -0.015, 0, 0, 0, -s * Math.PI / 2)],
      [mat.shell, move(disc(0.068, 0.028, 32), s * (HEAD_R + 0.038), -0.015, 0, 0, 0, Math.PI / 2)],
      [mat.glow, move(hoop(0.046, 0.008), s * (HEAD_R + 0.053), -0.015, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.022, 0.014, 6), s * (HEAD_R + 0.056), -0.015, 0, 0, 0, Math.PI / 2)],
    ]),
  ]);
  const eyes = [-0.34, 0.34].map((azimuth) => {
    const eye = mesh(new THREE.CapsuleGeometry(0.023, 0.038, 4, 14), mat.glow, skull);
    eye.position.set(...onHead(azimuth, VISOR_DROP, HEAD_R + 0.011));
    eye.rotation.y = azimuth;
    eye.scale.z = 0.3;
    eye.castShadow = false;
    return eye;
  });

  const antenna = joint(skull, -(HEAD_R + 0.02), 0.045, -0.02);
  antenna.rotation.set(-0.5, 0, 0.12);
  dress(antenna, [
    [mat.joint, move(new THREE.CylinderGeometry(0.007, 0.014, 0.2, 8), 0, 0.1, 0)],
    [mat.trim, move(disc(0.017, 0.035, 12), 0, 0.045, 0)],
    [mat.glow, move(new THREE.SphereGeometry(0.026, 14, 12), 0, 0.215, 0)],
  ]);

  const createArm = (side: 1 | -1): Arm => {
    const shoulder = joint(chest, side * 0.262, 0.39, 0);
    dress(shoulder, [
      [mat.joint, new THREE.SphereGeometry(0.06, 20, 14)],
      [mat.shell, move(new THREE.SphereGeometry(0.096, 28, 14, 0, Math.PI * 2, 0, 1.75), side * 0.006, 0.004, 0, 0, 0, -side * 0.3)],
      [mat.trim, move(hoop(0.093, 0.011), side * 0.001, -0.013, 0, Math.PI / 2, side * 0.3)],
      [mat.shell, move(new THREE.SphereGeometry(0.066, 24, 10, 0, Math.PI * 2, 0, 1.1), side * 0.03, 0.045, 0, 0, 0, -side * 0.55)],
      [mat.suit, loft([[-0.215, 0.042, 0.042], [-0.14, 0.055, 0.058], [-0.06, 0.05, 0.05]], 20)],
      [mat.joint, move(hoop(0.053, 0.008, 24), 0, -0.155, 0, Math.PI / 2)],
    ]);

    const elbow = joint(shoulder, 0, -0.23, 0);
    const finger = (z: number, length: number): [THREE.Material, THREE.BufferGeometry][] => [
      [mat.joint, move(new THREE.CapsuleGeometry(0.0145, length, 4, 8), side * 0.008, -0.312, z, 0, 0, -side * 0.12)],
      [mat.joint, move(new THREE.CapsuleGeometry(0.0135, length * 0.7, 4, 8), -side * 0.008, -0.336, z, 0, 0, -side * 0.95)],
    ];
    dress(elbow, [
      [mat.joint, new THREE.SphereGeometry(0.047, 18, 12)],
      [mat.joint, move(disc(0.034, 0.112, 20), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.017, 0.12, 6), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.shell, loft([[-0.2, 0.066, 0.07], [-0.165, 0.078, 0.084], [-0.085, 0.064, 0.068], [-0.04, 0.048, 0.05]], 28)],
      [mat.trim, plate([[-0.205, 0.075, 0.079], [-0.178, 0.085, 0.09]], -Math.PI, Math.PI, 0.02, 32)],
      [mat.glow, move(box(0.012, 0.07, 0.02, 0.005), side * 0.072, -0.12, 0, 0, 0, side * 0.1)],
      [mat.joint, move(disc(0.034, 0.045), 0, -0.217, 0)],
      [mat.joint, move(box(0.058, 0.082, 0.098, 0.024), 0, -0.262, 0.002)],
      [mat.shell, move(box(0.022, 0.062, 0.088, 0.01), side * 0.031, -0.258, 0.002)],
      ...finger(0.032, 0.028),
      ...finger(0, 0.032),
      ...finger(-0.031, 0.026),
      [mat.joint, move(new THREE.CapsuleGeometry(0.017, 0.034, 4, 8), -side * 0.026, -0.268, 0.058, -0.55, 0, -side * 0.35)],
    ]);

    return { shoulder, elbow };
  };

  const createLeg = (side: 1 | -1): Leg => {
    const hip = joint(hips, side * 0.108, -HIP_DROP, 0);
    dress(hip, [
      [mat.joint, new THREE.SphereGeometry(0.072, 18, 12)],
      [mat.suit, loft([[-0.31, 0.056, 0.058], [-0.2, 0.068, 0.072], [-0.07, 0.086, 0.09], [-0.02, 0.078, 0.078]], 24)],
      [mat.shell, plate([[-0.27, 0.074, 0.08], [-0.17, 0.09, 0.097], [-0.075, 0.094, 0.099]], -1, 1)],
      [mat.shell, plate([[-0.235, 0.075, 0.078], [-0.09, 0.095, 0.096]], side * 1.2, side * 2.1)],
      [mat.joint, move(hoop(0.066, 0.009, 28), 0, -0.285, 0, Math.PI / 2)],
    ]);

    const knee = joint(hip, 0, -THIGH, 0);
    dress(knee, [
      [mat.joint, new THREE.SphereGeometry(0.06, 18, 12)],
      [mat.joint, move(disc(0.042, 0.142, 20), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, move(disc(0.02, 0.152, 6), 0, 0, 0, 0, 0, Math.PI / 2)],
      [mat.trim, plate([[-0.062, 0.05, 0.074], [-0.005, 0.072, 0.092], [0.052, 0.052, 0.076]], -0.85, 0.85, 0.022)],
      [mat.shell, loft([[-0.29, 0.064, 0.068], [-0.22, 0.072, 0.082, -0.006], [-0.12, 0.084, 0.096, -0.012], [-0.045, 0.06, 0.064]], 28)],
      [mat.trim, plate([[-0.27, 0.073, 0.079], [-0.21, 0.08, 0.089], [-0.11, 0.092, 0.09]], -0.2, 0.2, 0.014, 8)],
      [mat.glow, move(box(0.013, 0.085, 0.022, 0.006), side * 0.081, -0.14, -0.012)],
    ]);

    const ankle = joint(knee, 0, -SHIN, 0);
    dress(ankle, [
      [mat.joint, new THREE.SphereGeometry(0.05, 16, 12)],
      [mat.hide, loft([[-0.14, 0.078, 0.128, 0.045, 3.2], [-0.126, 0.09, 0.145, 0.045, 3.2], [-0.104, 0.086, 0.14, 0.045, 3.2]])],
      [mat.joint, loft([[-0.11, 0.084, 0.136, 0.044, 3], [-0.07, 0.08, 0.128, 0.038, 2.8], [-0.035, 0.072, 0.092, 0.01], [0.022, 0.07, 0.074, 0]])],
      [mat.shell, plate([[-0.108, 0.09, 0.143, 0.045, 3], [-0.072, 0.084, 0.134, 0.04, 2.8], [-0.048, 0.072, 0.108, 0.026]], -1.15, 1.15, 0.018)],
      [mat.trim, move(hoop(0.074, 0.012), 0, 0.02, 0.002, Math.PI / 2)],
      [mat.trim, move(box(0.07, 0.016, 0.03, 0.006), 0, -0.036, 0.1, 0.42)],
    ]);

    const gear = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Group, x: number, y: number, z: number) => {
      const item = mesh(geometry, material, parent);
      item.position.set(x, y, z);
      item.visible = false;
      bootGear.push(item);
      return item;
    };
    gear(new THREE.CylinderGeometry(0.102, 0.11, 0.18, 8), mat.hide, knee, 0, -0.25, 0);
    gear(new THREE.TorusGeometry(0.106, 0.016, 6, 8), mat.neon, knee, 0, -0.165, 0).rotation.x = Math.PI / 2;
    gear(new THREE.TorusGeometry(0.11, 0.012, 6, 8), mat.brass, knee, 0, -0.27, 0).rotation.x = Math.PI / 2;
    gear(box(0.21, 0.155, 0.32, 0.04), mat.hide, ankle, 0, -0.05, 0.05);
    gear(box(0.19, 0.085, 0.1, 0.03), mat.brass, ankle, 0, -0.078, 0.19);
    gear(box(0.225, 0.04, 0.34, 0.015), mat.hide, ankle, 0, -0.126, 0.05);
    gear(new THREE.BoxGeometry(0.018, 0.05, 0.19), mat.neon, ankle, side * 0.115, -0.015, -0.03).rotation.x = 0.45;
    gear(new THREE.BoxGeometry(0.014, 0.035, 0.13), mat.brass, ankle, side * 0.118, -0.07, -0.06).rotation.x = 0.45;

    return { hip, knee, ankle };
  };

  const arms: [Arm, Arm] = [createArm(1), createArm(-1)];
  const legs: [Leg, Leg] = [createLeg(1), createLeg(-1)];

  return { hips, spine, chest, head, arms, legs, core, eyes, antenna, scarf, bootGear, geometries, materials };
}

function createScarfGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array((SCARF_SEGMENTS + 1) * 4 * 3);
  const indices: number[] = [];
  for (let i = 0; i < SCARF_SEGMENTS; i++) {
    for (let side = 0; side < 4; side++) {
      const a = i * 4 + side;
      const b = i * 4 + ((side + 1) % 4);
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
  }
  const last = SCARF_SEGMENTS * 4;
  indices.push(last, last + 1, last + 2, last, last + 2, last + 3);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}
