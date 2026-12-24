import * as THREE from 'three';
import { type RoomState } from '../core/world';
import { type Box, type RoomThemeResult } from './registry';

/* ODA 4 — ATÖLYE. Tezgâhtaki şablon yapılacak şeyi,
   arkasındaki pano eksik malzemeyi gösterir. */

/** Dünya yeniden kurulsa da korunur */
let builtOnce = false;

export function buildRoom04Workshop(room: RoomState, radius: number): RoomThemeResult {
  const group = new THREE.Group();
  group.name = 'workshop';
  group.position.set(room.center.x, 0, room.center.z);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const obstacles: Box[] = [];

  const mat = (color: string, metalness = 0.05, roughness = 0.85) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    materials.push(m);
    return m;
  };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const solid = (x: number, z: number, w: number, d: number, h: number) =>
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0: 0, y1: h });

  const wood = mat('#8a6240');
  const darkWood = mat('#5c4332');
  const steel = mat('#aab6c4', 0.85, 0.3);

  /* Tezgâh (birleştirme noktası: -2.4, -1.6) */
  const BX = -2.4;
  const BZ = -1.6;
  add(box(2.4, 0.12, 1), wood, BX, 0.84, BZ);
  add(box(2.1, 0.06, 0.8), darkWood, BX, 0.3, BZ);
  for (const sx of [-1.08, 1.08]) for (const sz of [-0.4, 0.4]) add(box(0.12, 0.78, 0.12), darkWood, BX + sx, 0.39, BZ + sz);
  solid(BX, BZ, 2.4, 1, 0.9);
  add(box(0.22, 0.14, 0.18), steel, BX + 1.05, 0.97, BZ + 0.35); // mengene

  /* Sal şablonu ve malzeme lambaları */
  const chalk = mat('#cfe3f5');
  for (let i = -2; i <= 2; i++) add(box(0.02, 0.008, 0.7), chalk, BX + i * 0.2, 0.905, BZ);
  for (const z of [-0.22, 0.22]) add(box(1, 0.008, 0.02), chalk, BX, 0.906, BZ + z);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshBasicMaterial({ map: texture });
  materials.push(signMat);
  add(new THREE.PlaneGeometry(1.5, 0.75), signMat, BX, 1.75, BZ - 0.52);
  add(new THREE.PlaneGeometry(1.5, 0.75), signMat, BX, 1.75, BZ - 0.54).rotation.y = Math.PI;
  let shown = '';
  const drawSign = (counts: Record<string, number>, built: boolean) => {
    const rows = [['Odun', 'wood', 3], ['Çivi', 'nails', 2], ['Halat', 'rope', 1]] as const;
    const ctx = canvas.getContext('2d');
    const key = rows.map((r) => counts[r[1]] ?? 0).join() + built;
    if (!ctx || key === shown) return;
    shown = key;
    ctx.fillStyle = '#07111f';
    ctx.fillRect(0, 0, 512, 256);
    ctx.font = '700 56px "Segoe UI", sans-serif';
    rows.forEach(([name, id, need], i) => {
      const have = built ? need : counts[id] ?? 0;
      ctx.fillStyle = have >= need ? '#4dff9a' : '#eef9ff';
      ctx.fillText(name, 40, 76 + i * 72);
      ctx.fillText(`${have}/${need}`, 360, 76 + i * 72);
    });
    texture.needsUpdate = true;
  };

  /* Çekiç */
  const hammer = new THREE.Group();
  hammer.position.set(BX - 0.85, 0.94, BZ + 0.2);
  group.add(hammer);
  add(box(0.42, 0.05, 0.05), wood, 0.21, 0, 0, hammer);
  add(box(0.09, 0.09, 0.2), steel, 0.42, 0, 0, hammer);

  /* Kütük istifi */
  const logGeo = new THREE.CylinderGeometry(0.17, 0.17, 1.6, 10).rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) add(logGeo, wood, 2.4 + i * 0.35 + row * 0.175, 0.17 + row * 0.3, -2);
  }
  solid(2.92, -2, 1.45, 1.6, 0.95);

  /* Testere sehpası */
  add(box(1.4, 0.1, 0.16), darkWood, 1.8, 0.62, 1.8);
  for (const sx of [-0.55, 0.55]) add(box(0.1, 0.6, 0.6), darkWood, 1.8 + sx, 0.3, 1.8);
  add(logGeo, wood, 1.8, 0.82, 1.8).rotation.y = Math.PI / 2;
  solid(1.8, 1.8, 1.6, 0.6, 1);

  /* Alet panosu: kapısız duvarda (12'ye bakan yüz) */
  const closed = room.neighbors.indexOf(12);
  const angle = closed >= 0 ? room.edgeAngles[closed] : -Math.PI / 2;
  const depth = (radius * Math.sqrt(3)) / 2 - 0.35;
  const wall = new THREE.Group();
  wall.position.set(Math.cos(angle) * depth, 0, Math.sin(angle) * depth);
  wall.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  group.add(wall);
  add(box(3.2, 1.6, 0.08), darkWood, 0, 1.9, 0, wall);
  add(box(0.9, 0.22, 0.03), steel, -0.9, 2.2, 0.07, wall).rotation.z = -0.25; // testere
  add(new THREE.TorusGeometry(0.28, 0.05, 8, 24), mat('#c9b37e'), 0.2, 1.85, 0.09, wall); // halat
  for (const x of [0.85, 1.05, 1.25]) {
    add(box(0.05, 0.6, 0.04), steel, x, 1.9, 0.07, wall);
    add(box(0.1, 0.18, 0.06), wood, x, 1.55, 0.08, wall);
  }

  let work = 0;
  let wasBuilt = builtOnce;

  const paint = (m: THREE.MeshStandardMaterial, color: string, glow: number) => {
    m.color.set(color);
    m.emissive.set(color);
    m.emissiveIntensity = glow;
  };

  return {
    group,
    obstacles,
    surface: 'wood',
    focus: {
      roomId: room.id,
      focalLabel: 'Tezgâh',
      focalOffset: [BX, 0.9, BZ],
      focalYaw: 0,
      interactRadius: 2.4,
      decisionKey: 'raft_craft',
    },
    update: (dt, _uv, player) => {
      const built = group.userData.built === true || builtOnce;
      if (built && !wasBuilt) work = 2.4; // çekiçleme anı
      wasBuilt = builtOnce = built;

      const before = work;
      work = Math.max(0, work - dt);
      if (Math.ceil(before / 0.4) !== Math.ceil(work / 0.4)) player.cue('step', 0.7);
      hammer.rotation.z = work > 0 ? Math.abs(Math.sin(work * Math.PI * 2.5)) * 1.1 : 0;

      drawSign(group.userData.counts ?? {}, built);
      paint(chalk, built ? '#4dff9a' : '#7ce3ff', built ? 1 : 0.6);
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      texture.dispose();
    },
  };
}
