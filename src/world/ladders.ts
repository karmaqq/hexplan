import * as THREE from 'three';

export type Point = { x: number; y: number; z: number };

export type Ladder = {
  x: number;
  z: number;
  yaw: number;
  top: number;
  exitX: number;
  exitZ: number;
  active: boolean;
};

export const LADDER_PART = 0.65;
const TOP_OUT = 1.2;
const REACH = 0.8;

export function findLadder(p: Point, ladders: readonly Ladder[]): Ladder | null {
  return ladders.find((l) => l.active && p.y < 0.3 && Math.hypot(p.x - l.x, p.z - l.z) < REACH) ?? null;
}

export const ladderTime = (l: Ladder): number => 0.9 + l.top * 0.55;

const smooth = (v: number): number => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export function ladderPath(t: number, from: Point, l: Ladder): Point {
  const hand = l.top - TOP_OUT;
  if (t < LADDER_PART) {
    const snap = smooth(t / 0.12);
    return { x: mix(from.x, l.x, snap), y: mix(from.y, hand, t / LADDER_PART), z: mix(from.z, l.z, snap) };
  }
  const u = (t - LADDER_PART) / (1 - LADDER_PART);
  const forward = smooth((u - 0.4) / 0.6);
  return { x: mix(l.x, l.exitX, forward), y: mix(hand, l.top, smooth(u / 0.65)), z: mix(l.z, l.exitZ, forward) };
}

const STAND = 0.4;
const STEP_IN = 0.55;

export type LadderSpec = {
  x: number;
  z: number;
  rot: number;
  height: number;
};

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
