import * as THREE from 'three';
import type { RoomState } from '../core/world';

/* Zaman çapaları: levhadaki örneklerden kuralı çıkar, üç sahte tabelanın gerçek odasını kur */

const PLATES = [6, 18, 3].map((real, i) => ({ sign: [1, 7, 4][i], real }));
const DIALS = [
  { sign: 2, options: [2, 3, 1] },
  { sign: 10, options: [10, 11, 9] },
  { sign: 19, options: [19, 20, 36] }, // halka başa sarar
];

export function panel(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * height) / width);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  const draw = (left: string, right: string, color = '#f4f8ff') => {
    const g = canvas.getContext('2d');
    if (!g) return;
    const { width: w, height: h } = canvas;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(23,17,31,0.92)';
    g.fillRect(0, 0, w, h);
    g.font = `bold ${Math.round(h * 0.55)}px Segoe UI`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#a36bff';
    g.fillText(left, w * 0.27, h / 2);
    g.fillStyle = color;
    g.fillText(right, w * 0.73, h / 2);
    map.needsUpdate = true;
  };
  return { mesh, mat, draw, dispose: () => { geo.dispose(); mat.dispose(); map.dispose(); } };
}

export function createAnchors(room: RoomState, solved: boolean) {
  const group = new THREE.Group();
  const corner = room.edgeAngles[0] + Math.PI / 6;
  const stone = new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.7, metalness: 0.3 });
  const post = new THREE.CylinderGeometry(0.22, 0.38, 1.1, 6);
  const panels: ReturnType<typeof panel>[] = [];

  PLATES.forEach(({ sign, real }, i) => {
    const a = corner + (i * 2 * Math.PI) / 3;
    const plate = panel(2, 1);
    plate.draw(`${sign}?`, `→ ${real}`);
    plate.mesh.position.set(Math.cos(a) * 6, 0.03, Math.sin(a) * 6);
    plate.mesh.rotation.set(-Math.PI / 2, 0, -Math.PI / 2 - a);
    group.add(plate.mesh);
    panels.push(plate);
  });

  const dials = DIALS.map(({ sign, options }, i) => {
    const a = corner + ((i * 2 + 1) * Math.PI) / 3;
    const x = Math.cos(a) * 6.2;
    const z = Math.sin(a) * 6.2;
    const body = new THREE.Mesh(post, stone);
    body.position.set(x, 0.55, z);
    const screen = panel(1.4, 0.6);
    screen.mesh.position.set(x, 1.5, z);
    screen.mesh.rotation.y = -Math.PI / 2 - a; // yüzü merkeze
    group.add(body, screen.mesh);
    panels.push(screen);
    const dial = {
      x, z, choice: solved ? 2 : 0,
      correct: () => dial.choice === 2,
      show: (done: boolean) => screen.draw(`${sign}?`, `${options[dial.choice]}`, done ? '#7dffb0' : '#f4f8ff'),
    };
    dial.show(solved);
    return dial;
  });

  return {
    group,
    dials,
    dispose: () => {
      panels.forEach((p) => p.dispose());
      stone.dispose();
      post.dispose();
    },
  };
}
