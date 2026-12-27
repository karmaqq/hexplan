import * as THREE from 'three';
import { createItemModel } from '../Player/Inventory';
import { carrier, game } from '../Core/World';
import { drawPipe } from './RoomKit';
import { has, make, set, type Parts } from './RoomShell';

const DROP_X = 0;
const DROP_Z = -1.5;
const TOP = 4.6;
const REST = 0.7;
const OPEN_TIME = 0.8;
const DROP_TIME = 2.2;

function invertedRoom(p: Parts): void {
  const { kit, theme } = p;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, parent?: THREE.Object3D) =>
    kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const wood = theme.flat('#8a6240');
  const red = theme.flat('#c94b3c', 0.2);

  const bench = new THREE.Group();
  bench.position.set(-2.8, 5, -0.6);
  bench.rotation.z = Math.PI;
  kit.group.add(bench);
  box(2.2, 0.12, 1, 0, 0.9, 0, wood, bench);
  for (const x of [-1, 1]) for (const z of [-0.4, 0.4]) box(0.1, 0.9, 0.1, x, 0.45, z, theme.steel, bench);
  box(0.5, 0.08, 0.08, -0.6, 1, 0.1, theme.pale, bench).rotation.y = 0.5;
  box(0.34, 0.24, 0.26, 0.55, 1.08, -0.1, red, bench);
  theme.hex(0.11, 0.22, theme.pale, 0.1, 1.07, 0.3, bench);
  kit.add(new THREE.TorusGeometry(0.22, 0.04, 6, 6).rotateX(Math.PI / 2), red, -0.1, 1, -0.2, bench);
  box(0.5, 0.08, 0.5, 0, 0.55, 1.1, wood, bench);
  for (const x of [-0.18, 0.18]) for (const z of [0.92, 1.28]) box(0.06, 0.55, 0.06, x, 0.27, z, theme.steel, bench);
  for (const [x, z, length] of [[2.4, 0.4, 1.6], [2.9, -0.8, 1.1], [1.7, -2.6, 0.8]] as const) {
    box(0.03, length, 0.03, x, 5 - length / 2, z, theme.dark);
    theme.hex(0.24, 0.3, theme.steel, x, 5 - length - 0.15, z);
  }

  const violet = new THREE.MeshBasicMaterial({ color: '#b36bff', transparent: true, opacity: 0.85 });
  kit.keep(violet);
  const trail = new THREE.Group();
  kit.group.add(trail);
  for (let z = 1.4; z > DROP_Z + 0.2; z -= 0.45) box(0.12, 0.012, 0.24, DROP_X, 0.04, z, violet, trail);
  for (let y = 0.4; y < TOP - 0.3; y += 0.5) box(0.05, 0.2, 0.05, DROP_X + 0.75, y, DROP_Z, violet, trail);
  kit.add(new THREE.TorusGeometry(0.75, 0.03, 4, 6).rotateX(Math.PI / 2), violet, DROP_X, 0.04, DROP_Z, trail);

  box(1.5, 0.12, 1.5, DROP_X, 4.94, DROP_Z, theme.dark);
  for (const s of [-1, 1]) {
    box(0.08, 0.5, 1.5, DROP_X + s * 0.75, 4.7, DROP_Z, theme.steel);
    box(1.5, 0.5, 0.08, DROP_X, 4.7, DROP_Z + s * 0.75, theme.steel);
  }
  const doors = [-1, 1].map((s) => {
    const hinge = new THREE.Group();
    hinge.position.set(DROP_X + s * 0.75, 4.45, DROP_Z);
    kit.group.add(hinge);
    box(0.74, 0.06, 1.48, -s * 0.37, 0, 0, theme.steel, hinge);
    return { hinge, s };
  });
  const sign = kit.decal(0.6, 0.6, drawPipe);
  sign.position.set(DROP_X, 4.72, DROP_Z + 0.8);

  const tray = new THREE.Group();
  tray.position.set(DROP_X, 0, DROP_Z);
  kit.group.add(tray);
  theme.hex(0.5, 0.08, theme.steel, 0, 0, 0, tray);
  for (const s of [-1, 1]) box(0.025, 4.5, 0.025, s * 0.44, 2.25, 0, theme.dark, tray);
  const badge = kit.decal(0.34, 0.34, drawPipe);
  badge.position.set(0, -0.2, 0.46);
  tray.add(badge);
  const prop = createItemModel('valve');
  prop.scale.setScalar(1.6);
  kit.group.add(prop);

  p.use(0, 2, () => (has('bolme') ? null : {
    title: 'Gizli bölme',
    needs: [{ label: 'UV feneri açık (F)', met: game.lampOut }],
    run: game.lampOut ? () => {
      set('bolme');
      opening = 0;
      sound = true;
    } : undefined,
  }));

  let opening = has('bolme') ? OPEN_TIME + DROP_TIME : -1;
  let sound = false;
  carrier.y = opening < 0 ? TOP : REST;
  p.tick((dt, player) => {
    if (sound) {
      sound = false;
      player.device('hatch', 1);
      player.device('chain', 0.9);
    }
    const before = opening;
    if (opening >= 0) opening = Math.min(OPEN_TIME + DROP_TIME, opening + dt);
    if (before < OPEN_TIME + DROP_TIME && opening >= OPEN_TIME + DROP_TIME) player.device('fuseIn', 0.8);
    const swing = THREE.MathUtils.smoothstep(opening, 0, OPEN_TIME);
    const fall = THREE.MathUtils.smoothstep(opening, OPEN_TIME * 0.6, OPEN_TIME + DROP_TIME);
    carrier.y = THREE.MathUtils.lerp(TOP, REST, fall);
    for (const { hinge, s } of doors) hinge.rotation.z = s * swing * 1.5;
    tray.visible = opening >= 0;
    tray.position.y = carrier.y - 0.28;
    prop.visible = opening >= 0 && carrier.y > 0.75 && game.pickups.some((s) => s.item === 'valve' && s.room === p.room.id);
    prop.position.set(DROP_X, carrier.y, DROP_Z);
    prop.rotation.y += dt;
    trail.visible = game.lampOut && !has('bolme');
  });
}

export const room27 = make(27, '#3d5f73', invertedRoom);
