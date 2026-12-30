import * as THREE from 'three';
import { cylinder, frame, hose, quarterTurn, ring, shell, socket, type Kit } from './IndustrialModels';

export const PRESSURE_FLUID = { chamberRadius: 0.82, reservoirRadius: 0.587, rise: 1.72, reserve: 0.15 };

export function buildPressurePanel(kit: Kit, panel: THREE.Group) {
  panel.name = 'pressure-control-panel';
  const { mats } = kit;
  const body = kit.batch(panel);
  const { add } = body;
  add(mats.iron, shell(4.22, 2.68, 0.2, 0.26), 0, 1.38, 0.108);
  add(mats.enamel, shell(3.97, 2.41, 0.106, 0.19), 0, 1.39, 0.216);
  add(mats.edge, frame(3.88, 2.3, 0.18, 0.064, 0.052), 0, 1.39, 0.273);
  add(mats.rubber, shell(2.91, 0.285, 0.059, 0.071), 0, 2.42, 0.292);
  add(mats.brass, frame(2.97, 0.329, 0.07, 0.04, 0.044), 0, 2.42, 0.314);
  for (const x of [-1, 1]) {
    add(mats.iron, shell(1.38, 1.47, 0.092, 0.19), x, 1.28, 0.277);
    add(mats.rubber, frame(1.24, 1.35, 0.17, 0.05, 0.036), x, 1.28, 0.33);
    for (const dx of [-0.48, 0.48]) {
      for (const y of [0.67, 1.88]) add(mats.edge, socket(0.035, 0.025, 6), x + dx, y, 0.351);
    }
    add(mats.rubber, socket(0.15, 0.106, 20), x, 2.155, 0.288);
    add(mats.edge, ring(0.125, 0.02), x, 2.155, 0.346);
    add(mats.iron, shell(0.27, 1.85, 0.23, 0.08), x * 1.955, 1.37, 0.221);
    for (const y of [0.55, 0.82, 1.09, 1.36, 1.63, 1.9, 2.17]) {
      add(mats.rubber, shell(0.135, 0.06, 0.027, 0.018).rotateZ(x * 0.37), x * 1.955, y, 0.344);
    }
  }
  for (const x of [-2.02, 2.02]) {
    add(mats.copper, hose([[x, 0.06, 0.21], [x, 0.34, 0.32], [x * 0.83, 0.43, 0.35],
      [x * 0.48, 0.43, 0.35], [x * 0.41, 0.56, 0.33]], 0.041, 20));
    for (const y of [0.41, 2.37]) add(mats.brass, socket(0.055, 0.042, 6), x, y, 0.273);
  }
  add(mats.brass, socket(0.5, 0.12, 12), -1, 1.2, 0.325);
  add(mats.rubber, socket(0.421, 0.039, 24), -1, 1.2, 0.397);
  for (const dx of [-0.17, 0.17]) {
    add(mats.ceramic, shell(0.105, 0.23, 0.104, 0.031), -1 + dx, 1.2, 0.418);
    for (const y of [1.135, 1.265]) add(mats.brass, socket(0.03, 0.025, 8), -1 + dx, y, 0.479);
  }
  add(mats.rubber, shell(0.33, 0.71, 0.061, 0.083), 1, 1.27, 0.328);
  for (const x of [0.72, 1.28]) {
    add(mats.brass, shell(0.133, 0.37, 0.21, 0.042), x, 1.18, 0.29);
    add(mats.edge, cylinder(0.082, 0.048, 12).rotateZ(quarterTurn), x, 1.18, 0.365);
  }
  body.finish();

  const socketFace = kit.std('#596772', 0.48, 0.38);
  socketFace.emissiveIntensity = 0.18;
  kit.mesh(panel, socketFace, socket(0.341, 0.022, 16), -1, 1.2, 0.421);
  const socketGlow = kit.std('#ff4a3d', 0.18, 0.33);
  socketGlow.emissiveIntensity = 0.8;
  kit.mesh(panel, socketGlow, ring(0.428, 0.029, 36), -1, 1.2, 0.405);
  const pivot = new THREE.Group();
  pivot.name = 'pressure-breaker-pivot';
  pivot.position.set(1, 1.18, 0.26);
  panel.add(pivot);
  const lever = kit.batch(pivot);
  for (const x of [-0.17, 0.17]) {
    lever.add(mats.edge, new THREE.CylinderGeometry(0.034, 0.05, 0.443, 12), x, 0.213);
    lever.add(mats.brass, cylinder(0.055, 0.064, 10), x, 0.38);
  }
  lever.add(mats.red, new THREE.CapsuleGeometry(0.056, 0.43, 5, 16).rotateZ(quarterTurn), 0, 0.45);
  for (const x of [-0.156, -0.078, 0, 0.078, 0.156]) {
    lever.add(mats.rubber, ring(0.055, 0.009, 16).rotateY(quarterTurn), x, 0.45);
  }
  lever.finish();
  const lamps = [-1, 1].map(x => {
    const mat = kit.std('#35d07f', 0.18, 0.29);
    kit.mesh(panel, mat, new THREE.SphereGeometry(0.107, 20, 12).scale(1, 1, 0.47), x, 2.155, 0.348);
    return mat;
  });
  const gauge = Array.from({ length: 9 }, (_, i) => {
    const mat = kit.std('#35d07f', 0.13, 0.31);
    kit.mesh(panel, mat, shell(0.18, 0.104, 0.038, 0.034), -1.2 + i * 0.3, 2.42, 0.338);
    return mat;
  });
  return { socketFace, socketGlow, pivot, lamps, gauge };
}

export function buildReservoir(kit: Kit, group: THREE.Group, water: THREE.Material, glass: THREE.Material, reach: number) {
  group.name = 'pressure-reservoir';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, new THREE.CylinderGeometry(0.71, 0.85, 0.27, 20), 0, 0.14);
  add(mats.copper, cylinder(0.713, 0.135, 24), 0, 0.322);
  add(mats.iron, new THREE.CylinderGeometry(0.45, 0.79, 0.28, 24), 0, 2.61);
  add(mats.brass, cylinder(0.28, 0.22, 12), 0, 2.835);
  for (const y of [0.43, 2.46]) {
    add(mats.edge, ring(0.688, 0.044).rotateX(quarterTurn), 0, y);
    add(mats.copper, ring(0.71, 0.026).rotateX(quarterTurn), 0, y + 0.07);
  }
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    add(mats.iron, hose([[0.59, 0.3, 0], [0.722, 0.49, 0], [0.733, 1.48, 0], [0.711, 2.34, 0],
      [0.56, 2.59, 0]], 0.047, 18), 0, 0, 0, a);
    for (const y of [0.43, 2.44]) add(mats.brass, cylinder(0.066, 0.15, 10), 0.715 * Math.cos(a), y, -0.715 * Math.sin(a));
  }
  buildReservoirPipe(parts, kit, reach);
  parts.finish();
  const wall = kit.mesh(group, glass, new THREE.CylinderGeometry(0.672, 0.672, 2.16, 32, 1, true), 0, 1.41);
  wall.renderOrder = 2;
  const fluid = kit.mesh(group, water, cylinder(PRESSURE_FLUID.reservoirRadius, 1, 24), 0, 1.1);
  fluid.name = 'pressure-reservoir-fluid';
  return fluid;
}

function buildReservoirPipe(parts: ReturnType<Kit['batch']>, kit: Kit, reach: number) {
  const { add } = parts;
  const { mats } = kit;
  const pipe = new THREE.CurvePath<THREE.Vector3>();
  const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const outlet = point(0, 2.84, 0);
  const drop = point(0.56, 2.76, 0.62);
  const elbow = point(0.56, 0.33, 0.62);
  const run = point(0.53, 0.056, 0.96);
  const straight = point(0, 0.056, 2.04);
  const bend = point(0, 0.056, reach - 1.22);
  const inlet = point(0, 0.18, reach - 0.86);
  pipe.add(new THREE.CubicBezierCurve3(outlet, point(0, 3.37, 0), point(0.56, 3.52, 0.62), drop));
  pipe.add(new THREE.LineCurve3(drop, elbow));
  pipe.add(new THREE.CubicBezierCurve3(elbow, point(0.56, 0.114, 0.62), point(0.54, 0.056, 0.74), run));
  pipe.add(new THREE.CubicBezierCurve3(run, point(0.5, 0.056, 1.41), point(0, 0.056, 1.63), straight));
  pipe.add(new THREE.LineCurve3(straight, bend));
  pipe.add(new THREE.CubicBezierCurve3(bend, point(0, 0.056, reach - 1.08), point(0, 0.18, reach - 0.99), inlet));
  add(mats.copper, new THREE.TubeGeometry(pipe, 96, 0.078, 12));
  for (const y of [0.49, 1.24, 2.48]) {
    add(mats.brass, cylinder(0.104, 0.118, 12), drop.x, y, drop.z);
    add(mats.iron, hose([[0.44, y, 0.45], [0.47, y, 0.53], [drop.x, y, drop.z]], 0.034, 8));
  }
  for (const z of [2.27, (reach + 0.95) / 2, reach - 1.4]) {
    add(mats.iron, socket(0.106, 0.119, 12), 0, 0.056, z);
  }
  add(mats.brass, socket(0.116, 0.14, 12), 0, inlet.y, reach - 0.98);
}

export function buildPressureSupport(kit: Kit, group: THREE.Group) {
  group.name = 'pressure-manifold-support';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  add(mats.iron, new THREE.CylinderGeometry(0.58, 0.73, 0.24, 12), 0, 0.13);
  add(mats.enamel, new THREE.CylinderGeometry(0.32, 0.45, 2.95, 12), 0, 1.75);
  add(mats.iron, new THREE.CylinderGeometry(0.55, 0.39, 0.245, 12), 0, 3.32);
  add(mats.brass, new THREE.CylinderGeometry(0.15, 0.24, 0.32, 12), 0, 3.59);
  for (const y of [0.55, 1.83, 3.05]) {
    add(mats.brass, ring(0.439 - 0.038 * y, 0.041, 24).rotateX(quarterTurn), 0, y);
  }
  for (const x of [-0.27, 0.27]) {
    add(mats.copper, hose([[x, 0.31, 0.19], [x * 1.45, 0.53, 0.29], [x * 1.43, 1.55, 0.29],
      [x * 1.28, 2.78, 0.24], [x, 3.39, 0.12]], 0.052, 20));
  }
  add(mats.iron, socket(0.192, 0.108, 20), 0, 2.15, 0.385);
  add(mats.brass, ring(0.149, 0.022), 0, 2.15, 0.45);
  add(mats.rubber, socket(0.141, 0.029), 0, 2.15, 0.451);
  add(mats.hot, shell(0.029, 0.205, 0.018, 0.009).rotateZ(0.57), 0, 2.15, 0.48);
  parts.finish();
}

export function buildPressureWall(kit: Kit, group: THREE.Group, face: number, height: number) {
  group.name = 'pressure-wall-services';
  const { mats } = kit;
  const parts = kit.batch(group);
  const { add } = parts;
  const run = face * 2 / Math.sqrt(3) - 0.64;
  const pipeY = Math.min(height - 0.39, 3.72);
  const wallDepth = 0.12;
  add(mats.copper, cylinder(0.092, run, 20).rotateZ(quarterTurn), 0, pipeY, wallDepth);
  add(mats.iron, cylinder(0.056, run, 14).rotateZ(quarterTurn), 0, pipeY + 0.26, wallDepth);
  for (const x of [-4.37, -1.64, 1.64, 4.37]) {
    add(mats.iron, cylinder(0.135, 0.18, 16).rotateZ(quarterTurn), x, pipeY, wallDepth);
    add(mats.brass, ring(0.118, 0.025, 20).rotateY(quarterTurn), x - 0.073, pipeY, wallDepth);
    add(mats.enamel, shell(0.21, 0.47, 0.079, 0.06), x, pipeY + 0.12, 0.065);
  }
  for (const side of [-1, 1]) {
    const trunkX = side * 3.03;
    const grilleX = side * 4.54;
    add(mats.enamel, shell(1.36, 2.37, 0.137, 0.16), trunkX, 1.44, 0.057);
    add(mats.iron, frame(1.24, 2.23, 0.15, 0.062, 0.041), trunkX, 1.44, 0.131);
    add(mats.iron, shell(0.93, 0.81, 0.082, 0.13), trunkX, 1.06, 0.15);
    add(mats.rubber, shell(0.71, 0.58, 0.04, 0.092), trunkX, 1.06, 0.202);
    for (const dx of [-0.21, 0, 0.21]) {
      add(mats.copper, hose([[trunkX + dx, 1.45, 0.18], [trunkX + dx, 1.71, 0.199],
        [trunkX + dx * 1.37, 1.96, 0.18], [trunkX + dx * 1.37, 2.29, 0.15]], 0.034, 12));
      add(mats.brass, cylinder(0.054, 0.083, 10), trunkX + dx * 1.37, 2.28, 0.15);
    }
    for (const y of [0.49, 2.39]) {
      for (const dx of [-0.49, 0.49]) add(mats.edge, socket(0.035, 0.025, 6), trunkX + dx, y, 0.148);
    }
    add(mats.enamel, shell(1.38, 1.56, 0.184, 0.17), grilleX, 1.54, 0.091);
    add(mats.iron, frame(1.2, 1.35, 0.135, 0.065, 0.044), grilleX, 1.54, 0.19);
    for (let row = 0; row < 5; row++) {
      add(mats.rubber, shell(0.94, 0.099, 0.047, 0.029).rotateX(-0.3), grilleX, 1.16 + row * 0.17, 0.201);
      add(mats.iron, shell(0.901, 0.048, 0.053, 0.017).rotateX(-0.3), grilleX, 1.193 + row * 0.17, 0.228);
    }
    add(mats.amber, shell(0.69, 0.087, 0.049, 0.029), grilleX, 0.99, 0.206);
  }
  parts.finish();
}

export function buildCompressionTank(kit: Kit, root: THREE.Group, tank: THREE.Group, press: THREE.Group,
  glass: THREE.Material, steam: THREE.Material, alert: THREE.Material, height: number) {
  const { mats } = kit;
  tank.name = 'pressure-glass-chamber';
  press.name = 'pressure-moving-press';
  const base = kit.batch(root);
  base.add(mats.iron, new THREE.CylinderGeometry(0.922, 1.0, 0.17, 24), 0, 0.089);
  base.add(mats.brass, ring(0.929, 0.033, 32).rotateX(quarterTurn), 0, 0.141);
  base.add(mats.enamel, new THREE.CylinderGeometry(0.64, 0.55, 1.22, 18), 0, height - 0.56);
  for (const y of [height - 1.14, height - 1, height - 0.16]) {
    base.add(mats.copper, ring(0.619, 0.045, 32).rotateX(quarterTurn), 0, y);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * quarterTurn;
    base.add(mats.copper, hose([[0.39, height - 1.02, 0], [0.58, height - 0.8, 0], [0.9, height - 0.36, 0],
      [1.55, height - 0.29, 0], [2.17, height - 0.28, 0]], 0.081, 20), 0, 0, 0, a);
    base.add(mats.brass, cylinder(0.12, 0.22, 12).rotateZ(quarterTurn), 1.79 * Math.cos(a), height - 0.29, -1.79 * Math.sin(a), a);
    base.add(mats.iron, socket(0.141, 0.185, 14).rotateY(quarterTurn), 2.13 * Math.cos(a), height - 0.28, -2.13 * Math.sin(a), a);
    base.add(mats.brass, cylinder(0.128, 0.32, 12), 2.18 * Math.cos(a), height - 0.161, -2.18 * Math.sin(a));
  }
  base.finish();
  const cage = kit.batch(tank);
  cage.add(mats.iron, new THREE.CylinderGeometry(0.87, 1.0, 0.18, 24), 0, 2.095);
  cage.add(mats.brass, ring(0.91, 0.048, 36).rotateX(quarterTurn), 0, 1.99);
  for (const y of [0.32, 1.88]) {
    cage.add(mats.iron, ring(0.92, 0.042, 36).rotateX(quarterTurn), 0, y);
    cage.add(mats.copper, ring(0.925, 0.026, 36).rotateX(quarterTurn), 0, y + 0.064);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    cage.add(mats.iron, hose([[0.86, 0.16, 0], [0.968, 0.42, 0], [0.974, 1.13, 0], [0.959, 1.82, 0],
      [0.88, 2.09, 0]], 0.047, 20), 0, 0, 0, a);
    for (const y of [0.35, 1.91]) cage.add(mats.brass, cylinder(0.07, 0.135, 10), 0.947 * Math.cos(a), y, -0.947 * Math.sin(a));
  }
  cage.finish();
  const window = kit.mesh(tank, glass, new THREE.CylinderGeometry(0.89, 0.89, 1.96, 40, 1, true), 0, 1.12);
  window.renderOrder = 2;
  const fluid = kit.mesh(tank, steam, cylinder(PRESSURE_FLUID.chamberRadius, 1, 40), 0, 0.3);
  fluid.name = 'pressure-chamber-fluid';

  const ram = kit.batch(press);
  ram.add(mats.iron, new THREE.CylinderGeometry(1.42, 1.7, 0.38, 24), 0, 0.014);
  ram.add(mats.enamel, new THREE.CylinderGeometry(1.17, 1.41, 0.17, 24), 0, 0.208);
  ram.add(mats.rubber, cylinder(1.53, 0.061, 28), 0, -0.207);
  ram.add(alert, ring(1.64, 0.054, 44).rotateX(quarterTurn), 0, -0.15);
  ram.add(mats.edge, new THREE.CylinderGeometry(0.36, 0.42, 2.52, 20), 0, 1.35);
  for (const y of [0.32, 0.47]) ram.add(mats.brass, cylinder(0.48, 0.115, 16), 0, y);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ram.add(mats.brass, cylinder(0.072, 0.067, 6), 1.25 * Math.cos(a), 0.259, 1.25 * Math.sin(a));
    ram.add(mats.iron, shell(0.48, 0.09, 0.049, 0.037).rotateX(-quarterTurn),
      1.31 * Math.cos(a), -0.242, 1.31 * Math.sin(a), -a);
  }
  ram.finish();
  return fluid;
}
