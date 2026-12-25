/* Oda 5 kazan dairesi: sabit dekor (malzeme başına tek çizim), titreyen ledler ve lambalar. */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Box } from './types';

/** Duvar düzlemi: açı (derece), duvar boyunca kayma ve içeri pay ile yerel konum */
export function onWall(face: number, deg: number, u: number, inset = 0): { x: number; z: number; rot: number } {
  const a = THREE.MathUtils.degToRad(deg);
  const d = face - inset;
  return { x: Math.cos(a) * d - Math.sin(a) * u, z: Math.sin(a) * d + Math.cos(a) * u, rot: -a - Math.PI / 2 };
}

export function buildDecor(
  group: THREE.Group, cx: number, cz: number, face: number, height: number,
  /** Sac kaplaması konmayacak yerler [açı, kayma]: oraya hareketli gizli bölme gelir */
  hidden: ReadonlyArray<readonly [number, number]>,
) {
  const mats = {
    plate: new THREE.MeshStandardMaterial({ color: '#2b2422', metalness: 0.45, roughness: 0.7 }),
    iron: new THREE.MeshStandardMaterial({ color: '#3d4446', metalness: 0.7, roughness: 0.45 }),
    copper: new THREE.MeshStandardMaterial({ color: '#8a5334', metalness: 0.75, roughness: 0.4 }),
    hazard: new THREE.MeshStandardMaterial({ color: '#b98a2a', metalness: 0.2, roughness: 0.6 }),
    cable: new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.8 }),
    glow: new THREE.MeshBasicMaterial({ color: '#ff8a34' }),
  };
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const dummy = new THREE.Object3D();
  /** y ekseninde dönüş `rot`; parça dönüşü `tilt` kendi ekseninde */
  const put = (mat: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, rot = 0, tilt: [number, number] = [0, 0]) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(tilt[0], rot, tilt[1], 'YXZ');
    dummy.updateMatrix();
    geo.applyMatrix4(dummy.matrix);
    let list = buckets.get(mat);
    if (!list) buckets.set(mat, (list = []));
    list.push(geo);
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r: number, l: number, seg = 14) => new THREE.CylinderGeometry(r, r, l, seg);
  const torus = (r: number, t: number) => new THREE.TorusGeometry(r, t, 8, 20);
  const half = Math.PI / 2;
  const ledSpots: THREE.Vector3[] = [];

  for (let deg = 0; deg < 360; deg += 60) {
    // Kapı üstünden geçen iki boru ve flanşları
    for (const [y, r, mat] of [[3.3, 0.16, mats.copper], [3.85, 0.1, mats.iron]] as const) {
      const p = onWall(face, deg, 0, r + 0.08);
      // Boru duvar boyunca köşeden köşeye uzanır, dirsekle komşusuna bağlanır
      const inner = face - r - 0.08;
      put(mat, cyl(r, (2 * inner) / Math.sqrt(3)), p.x, y, p.z, p.rot, [0, half]);
      const corner = THREE.MathUtils.degToRad(deg + 30);
      const reach = inner / Math.cos(Math.PI / 6);
      put(mat, new THREE.SphereGeometry(r * 1.2, 14, 10), Math.cos(corner) * reach, y, Math.sin(corner) * reach);
      for (const u of [-3.8, -1.3, 1.3, 3.8]) {
        const f = onWall(face, deg, u, r + 0.08);
        put(mats.iron, cyl(r * 1.35, 0.12), f.x, y, f.z, f.rot, [0, half]);
      }
    }
    // Kapının iki yanında sac kaplama, ikaz şeridi ve dikey kablo
    for (const side of [-1, 1]) {
      for (const u of [2.1, 3.5, 4.9]) {
        if (hidden.some(([a, at]) => a === deg && at === side * u)) continue;
        const p = onWall(face, deg, side * u, 0.03);
        put(mats.plate, box(1.3, 2.9, 0.06), p.x, 1.55, p.z, p.rot);
        put(mats.hazard, box(1.3, 0.09, 0.08), p.x, 0.12, p.z, p.rot);
        for (const y of [0.35, 2.75]) {
          for (const dx of [-0.55, 0.55]) {
            const b = onWall(face, deg, side * u + dx, 0.075);
            put(mats.iron, cyl(0.04, 0.03, 8), b.x, y, b.z, b.rot, [half, 0]);
          }
        }
      }
      const c = onWall(face, deg, side * 1.35, 0.12);
      put(mats.cable, cyl(0.035, height - 1.2, 8), c.x, (height - 1.2) / 2, c.z);
      for (let i = 0; i < 4; i++) {
        const l = onWall(face, deg, side * (2.4 + i * 0.55), 0.09);
        ledSpots.push(new THREE.Vector3(l.x, 2.98, l.z));
      }
    }
  }

  // Basınç göstergeleri
  for (const [deg, u] of [[0, -3.5], [180, 3.5], [300, -3.6], [120, 3.6]]) {
    const p = onWall(face, deg, u, 0.22);
    put(mats.iron, cyl(0.2, 0.12, 20), p.x, 2.3, p.z, p.rot, [half, 0]);
    const n = onWall(face, deg, u, 0.3);
    put(mats.glow, box(0.03, 0.14, 0.02), n.x, 2.33, n.z, n.rot, [0, -0.7]);
  }

  // Elektrik panoları (180° ve 300° duvarlarında)
  for (const [deg, u] of [[180, -3.5], [300, 3.6]]) {
    const p = onWall(face, deg, u, 0.2);
    put(mats.iron, box(1.5, 1.9, 0.34), p.x, 1.35, p.z, p.rot);
    for (let i = 0; i < 12; i++) {
      const du = -0.45 + (i % 4) * 0.3;
      const y = 0.95 + Math.floor(i / 4) * 0.35;
      const s = onWall(face, deg, u + du, 0.39);
      put(mats.cable, box(0.16, 0.22, 0.05), s.x, y, s.z, s.rot);
      if (i % 3 === 0) {
        const l = onWall(face, deg, u + du, 0.39);
        ledSpots.push(new THREE.Vector3(l.x, 2.1, l.z));
      }
    }
  }

  // Kazan: iki düz duvarın birleştiği köşede
  const bz = face - 1.25;
  put(mats.copper, cyl(1.15, 2.6, 24), 0, 1.5, bz);
  put(mats.copper, new THREE.SphereGeometry(1.15, 24, 10, 0, Math.PI * 2, 0, half), 0, 2.8, bz);
  for (const y of [0.45, 1.5, 2.55]) put(mats.iron, torus(1.17, 0.06), 0, y, bz, 0, [half, 0]);
  put(mats.iron, cyl(1.3, 0.2, 24), 0, 0.1, bz);
  put(mats.iron, cyl(0.28, height - 3.6), 0, 3.6 + (height - 3.6) / 2 - 0.05, bz);
  put(mats.iron, box(0.8, 0.6, 0.12), 0, 0.85, bz - 1.14);
  for (let i = 0; i < 4; i++) put(mats.glow, box(0.1, 0.4, 0.03), -0.24 + i * 0.16, 0.85, bz - 1.21);

  // Zemin kablo kanalları: panolardan kapağa
  for (const [x, z, w, d] of [[-2.9, -3, 4, 0.18], [2.9, -3, 4, 0.18], [0, -6.4, 0.18, 5]]) {
    put(mats.iron, box(w, 0.03, d), x, 0.016, z);
  }

  const geometries: THREE.BufferGeometry[] = [];
  for (const [mat, list] of buckets) {
    const merged = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    if (!merged) continue;
    geometries.push(merged);
    group.add(new THREE.Mesh(merged, mat));
  }

  /* Ledler: tek çizim, renk karıştırarak titrer */
  const ledGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const ledMat = new THREE.MeshBasicMaterial();
  const leds = new THREE.InstancedMesh(ledGeo, ledMat, ledSpots.length);
  const colors = ['#36e6c8', '#ffb347', '#ff5a47'].map((c) => new THREE.Color(c));
  const tmp = new THREE.Color();
  dummy.rotation.set(0, 0, 0);
  ledSpots.forEach((v, i) => {
    dummy.position.copy(v);
    dummy.updateMatrix();
    leds.setMatrixAt(i, dummy.matrix);
  });
  group.add(leds);

  /* Ortada eski tip sarkıt: metal tabla altında yarım küre cam; kazan ağzında ayrı ışık */
  const bulbGeo = new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, half, half);
  const capGeo = new THREE.CylinderGeometry(0.2, 0.48, 0.18, 24);
  const rimGeo = new THREE.TorusGeometry(0.45, 0.035, 8, 28).rotateX(half);
  const cordGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6);
  const bulbMat = new THREE.MeshBasicMaterial({ color: '#ffd04a' });
  const lampY = height - 1.3;
  for (const [geo, mat, y] of [
    [bulbGeo, bulbMat, lampY], [capGeo, mats.iron, lampY + 0.09], [rimGeo, mats.copper, lampY], [cordGeo, mats.cable, lampY + 0.7],
  ] as const) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    group.add(mesh);
  }
  const lamp = new THREE.PointLight('#ffc23d', 40, face + 1.5, 1.6);
  lamp.position.set(0, lampY - 0.45, 0);
  group.add(lamp);
  const fire = new THREE.PointLight('#ff6a22', 10, 6, 1.8);
  fire.position.set(0, 0.9, bz - 1.6);
  group.add(fire);
  geometries.push(ledGeo, bulbGeo, capGeo, rimGeo, cordGeo);

  const obstacles: Box[] = [{ x: cx, z: cz + bz, w: 2.5, d: 2.5, y0: 0, y1: 3 }];

  let tick = 0;
  return {
    obstacles,
    update(time: number, dt: number): void {
      // Eski ampul: sürekli hafif titrer, ara sıra cızırdayıp kararır
      const glitch = Math.sin(time * 0.9) * Math.sin(time * 2.3) > 0.7 ? (Math.sin(time * 47) > 0 ? 0.25 : 0.8) : 1;
      const k = glitch * (0.9 + Math.sin(time * 13) * 0.06 + Math.sin(time * 31) * 0.04);
      lamp.intensity = 40 * k;
      bulbMat.color.set('#ffd04a').multiplyScalar(0.35 + 0.65 * k);
      fire.intensity = 9 + Math.sin(time * 7) * 1.5 + Math.sin(time * 17) * 1;
      tick -= dt;
      if (tick > 0) return;
      tick = 0.1;
      ledSpots.forEach((_, i) => {
        const on = Math.sin(time * (1.3 + (i % 5) * 0.55) + i * 1.7) > -0.3;
        leds.setColorAt(i, tmp.copy(colors[i % 7 === 0 ? 2 : i % 2]).multiplyScalar(on ? 1 : 0.12));
      });
      if (leds.instanceColor) leds.instanceColor.needsUpdate = true;
    },
    dispose(): void {
      geometries.forEach((g) => g.dispose());
      Object.values(mats).forEach((m) => m.dispose());
      bulbMat.dispose();
      ledMat.dispose();
      leds.dispose();
    },
  };
}
