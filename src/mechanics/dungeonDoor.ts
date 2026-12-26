import * as THREE from 'three';
import { CONFIG } from '../core/world';
import { drawClaws } from '../rooms/shared';

export type DoorStyle = 'entry' | 'exit' | 'terrace';

export function createDungeonDoor(style: DoorStyle) {
  const width = CONFIG.world.doorWidth - 0.04;
  const height = CONFIG.world.doorHeight;
  const wood = new THREE.MeshStandardMaterial({ color: style === 'terrace' ? '#9a6b42' : '#4a3226', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: style === 'terrace' ? '#83592f' : '#35251d', roughness: 0.95 });
  const iron = new THREE.MeshStandardMaterial({ color: '#3b3e45', roughness: 0.5, metalness: 0.75 });
  const group = new THREE.Group();
  const hinge = new THREE.Group();
  hinge.position.x = -width / 2;
  group.add(hinge);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const plank = width / 6;
  for (let i = 0; i < 6; i++) box(plank - 0.012, height, 0.12, plank * (i + 0.5), height / 2, 0, i % 2 ? wood : dark, hinge);
  const stud = new THREE.SphereGeometry(0.032, 8, 6);
  for (const y of [0.35, 1.2, 2.05]) {
    for (const z of [-0.075, 0.075]) {
      box(width - 0.06, 0.12, 0.03, width / 2, y, z, iron, hinge);
      for (let i = 0; i < 7; i++) {
        const s = new THREE.Mesh(stud, iron);
        s.position.set(0.14 + i * ((width - 0.28) / 6), y, z * 1.3);
        hinge.add(s);
      }
    }
  }
  const bolt = new THREE.Group();
  hinge.add(bolt);
  if (style === 'entry') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (ctx) drawClaws(4)(ctx, canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const claws = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.2, 2),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    claws.position.set(width / 2, 1.15, -0.11);
    claws.rotation.y = Math.PI;
    hinge.add(claws);
    box(0.62, 0.1, 0.08, width - 0.25, 1.05, -0.15, iron, bolt);
    box(0.06, 0.22, 0.06, width - 0.45, 0.98, -0.2, iron, bolt);
    box(0.08, 0.2, 0.1, width - 0.3, 1.05, -0.13, iron, hinge);
    box(0.08, 0.2, 0.1, width / 2 + 0.12, 1.05, -0.13, iron, group);
  } else if (style === 'terrace') {
    const brass = new THREE.MeshStandardMaterial({ color: '#d2a95c', roughness: 0.3, metalness: 0.85 });
    const glass = new THREE.MeshBasicMaterial({ color: '#ffcf85' });
    for (const z of [-0.08, 0.08]) {
      for (const [r, t, x, y, m] of [[0.09, 0.018, width - 0.25, 1.05, brass], [0.25, 0.04, width / 2, 1.65, brass]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 24), m);
        ring.position.set(x, y, z);
        hinge.add(ring);
      }
      const pane = new THREE.Mesh(new THREE.CircleGeometry(0.23, 24), glass);
      pane.position.set(width / 2, 1.65, z);
      if (z < 0) pane.rotation.y = Math.PI;
      hinge.add(pane);
    }
  }

  let slid = 0;
  let swing = 0;
  let way = -1;
  return {
    group,
    update(dt: number, open: boolean, dir: number): number {
      if (swing === 0) way = dir;
      if (open && way === dir) {
        slid = style === 'entry' ? Math.min(1, slid + dt * 2.2) : 1;
        if (slid >= 1) swing = Math.min(1, swing + dt * (style === 'exit' ? 2.6 : 1.3));
      } else {
        swing = Math.max(0, swing - dt * 4);
        if (swing <= 0) slid = Math.max(0, slid - dt * 5);
      }
      hinge.rotation.y = way * swing * swing * (3 - 2 * swing) * 1.75;
      bolt.position.x = -slid * 0.3;
      return swing;
    },
  };
}
