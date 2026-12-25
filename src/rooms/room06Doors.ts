import * as THREE from 'three';
import type { RoomState } from '../core/world';
import { panel } from './room06Anchors';

/* Kapı bağlantıları: kırık eşik taşları, merkezden kapılara enerji damarları, mor kapıda hayalet tabela */

export function createDoorLinks(room: RoomState, apothem: number) {
  const group = new THREE.Group();
  const shard = new THREE.BoxGeometry(0.22, 0.34, 0.14);
  const vein = new THREE.BoxGeometry(1, 0.012, 0.09);
  const dim = new THREE.MeshStandardMaterial({ color: '#3a3248', roughness: 0.8, flatShading: true });
  const purple = new THREE.MeshBasicMaterial({ color: '#a36bff' });
  const veins: { mat: THREE.MeshBasicMaterial; pair: number }[] = [];
  const shards: { mesh: THREE.Mesh; side: number; y: number; loose: boolean }[] = [];
  let ghost: ReturnType<typeof panel> | null = null;

  room.edgeAngles.forEach((angle, i) => {
    const neighbor = room.neighbors[i];
    if (neighbor === null || room.edges[i] === 'closed') return;
    const drift = room.edges[i] === 'drift';
    const door = new THREE.Group(); // yerel +x kapıya bakar
    door.rotation.y = -angle;
    group.add(door);

    const mat = new THREE.MeshBasicMaterial({ color: '#a36bff', transparent: true, opacity: 0.1, depthWrite: false });
    const line = new THREE.Mesh(vein, mat);
    const length = apothem - 4;
    line.scale.x = length;
    line.position.set(3.5 + length / 2, 0.02, 0);
    door.add(line);
    veins.push({ mat, pair: Math.floor(i / 2) });

    for (let k = 0; k < 12; k++) {
      const mesh = new THREE.Mesh(shard, drift && k % 3 === 0 ? purple : dim);
      const side = (k % 2 ? 1 : -1) * (1.15 + (k % 3) * 0.12);
      const y = 0.3 + Math.floor(k / 2) * 0.5;
      mesh.position.set(apothem - 0.55, y, side);
      door.add(mesh);
      shards.push({ mesh, side, y, loose: drift });
    }
    if (drift) {
      ghost = panel(1.6, 0.7);
      ghost.mesh.position.set(apothem - 0.7, 3.6, 0);
      ghost.mesh.rotation.y = -Math.PI / 2;
      door.add(ghost.mesh);
      ghost.draw(`${neighbor}?`, '??');
    }
  });
  group.traverse((o) => { o.raycast = () => {}; });
  const driftNeighbor = room.neighbors[room.edges.indexOf('drift')];
  let shown = false;

  return {
    group,
    /** lit: hangi kapı çiftlerinin damarı yanıyor (çapa sırası) */
    update: (time: number, lit: boolean[], calm: boolean, wave: boolean) => {
      veins.forEach(({ mat, pair }) => {
        mat.opacity = lit[pair] ? 0.75 + 0.25 * Math.sin(time * 3 - pair) : 0.1;
      });
      shards.forEach(({ mesh, side, y, loose }, k) => {
        const amp = calm ? 0 : (loose ? 0.16 : 0.06) * (wave ? 2.5 : 1);
        mesh.position.set(apothem - 0.55 - Math.abs(Math.sin(time + k)) * amp, y + Math.sin(time * 1.3 + k) * amp, side);
        mesh.rotation.set(Math.sin(time * 0.7 + k) * amp * 4, k * amp, Math.cos(time + k) * amp * 2);
      });
      if (!ghost) return;
      if (calm && !shown) ghost.draw('GERÇEK', `${driftNeighbor}`);
      shown = calm;
      ghost.mat.opacity = calm ? 1 : 0.45 + 0.4 * Number(Math.sin(time * 23) * Math.sin(time * 5) > -0.2);
    },
    dispose: () => {
      shard.dispose(); vein.dispose(); dim.dispose(); purple.dispose();
      veins.forEach((v) => v.mat.dispose());
      ghost?.dispose();
    },
  };
}
