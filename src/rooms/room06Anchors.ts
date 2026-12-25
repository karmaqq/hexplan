import * as THREE from 'three';
import type { RoomState } from '../core/world';

/* Üç sapma kaidesi. Her biri karşılıklı iki kapının numarasını yönetir; E ile aday çift değişir. */

const SHIFTS = [[1, -1, 0, 2], [2, 1, -1, 0], [-1, 2, 1, 0]]; // 0 = doğru aday; ilk aday hep yanlış
export const PURPLE = '#a36bff';
export const GREEN = '#7dffb0';

export function panel(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = Math.round((384 * height) / width);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  let last = '';
  const draw = (text: string, color: string) => {
    const g = canvas.getContext('2d');
    if (!g || last === text + color) return;
    last = text + color;
    const { width: w, height: h } = canvas;
    g.fillStyle = color === GREEN ? '#0d2a1e' : '#22103a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = color;
    g.lineWidth = 8;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.font = `bold ${Math.round(h * 0.56)}px Segoe UI`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 2);
    map.needsUpdate = true;
  };
  return { mesh, draw, dispose: () => { geo.dispose(); mat.dispose(); map.dispose(); } };
}

export function createAnchors(room: RoomState, solved: boolean[]) {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.6, metalness: 0.4, flatShading: true });
  const post = new THREE.CylinderGeometry(0.22, 0.4, 1.1, 6);
  const gem = new THREE.OctahedronGeometry(0.17);
  const panels: ReturnType<typeof panel>[] = [];

  const dials = [0, 1, 2].map((i) => {
    const a = room.edgeAngles[0] + Math.PI / 2 + (i * 2 * Math.PI) / 3;
    const x = Math.cos(a) * 6.2;
    const z = Math.sin(a) * 6.2;
    // Kaidenin ekseni kendisine dik olan kapı çiftidir
    const doors = [0, 1, 2, 3, 4, 5].filter((e) => Math.abs(Math.cos(room.edgeAngles[e] - a)) < 0.1);
    const body = new THREE.Mesh(post, stone);
    body.position.set(x, 0.55, z);
    const core = new THREE.Mesh(gem, new THREE.MeshBasicMaterial({ color: PURPLE }));
    core.position.set(x, 1.98, z);
    const screen = panel(1.4, 0.55);
    screen.mesh.position.set(x, 1.48, z);
    screen.mesh.rotation.y = -Math.PI / 2 - a; // yüzü merkeze
    group.add(body, core, screen.mesh);
    panels.push(screen);
    const dial = {
      x, z, doors, core,
      solved: solved[i],
      choice: 0,
      /** Kaidenin seçili adayına göre bir kapının numarası */
      number: (edge: number) => {
        const shift = dial.solved ? 0 : SHIFTS[i][dial.choice];
        return ((room.neighbors[edge] ?? 0) + shift + 37) % 37;
      },
      next: () => {
        dial.choice = (dial.choice + 1) % 4;
        dial.solved = SHIFTS[i][dial.choice] === 0;
      },
      show: () => {
        const color = dial.solved ? GREEN : PURPLE;
        screen.draw(doors.map((e) => dial.number(e)).join('  ·  '), color);
        core.material.color.set(color);
      },
    };
    dial.show();
    return dial;
  });

  return {
    group,
    dials,
    update: (time: number) => dials.forEach(({ core }, i) => {
      core.rotation.y = time * 1.4 + i;
      core.position.y = 1.98 + Math.sin(time * 2 + i * 2) * 0.05;
    }),
    dispose: () => {
      panels.forEach((p) => p.dispose());
      dials.forEach((d) => d.core.material.dispose());
      stone.dispose(); post.dispose(); gem.dispose();
    },
  };
}
