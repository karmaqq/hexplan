/* Oda 5 düzenekleri: şalter panoları ve altında sigorta bölmesi olan zemin kapağı. */

import * as THREE from 'three';

const damp = THREE.MathUtils.damp;
const step = THREE.MathUtils.smoothstep;

type Track = { geometry: <T extends THREE.BufferGeometry>(g: T) => T; material: <T extends THREE.Material>(m: T) => T };

export function createKitTracker() {
  const list: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(v: T): T => (list.push(v), v);
  const track: Track = { geometry: keep, material: keep };
  const std = (color: string, metalness = 0.5, roughness = 0.5) =>
    keep(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  const flat = (color: string) => keep(new THREE.MeshBasicMaterial({ color }));
  const box = (parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  return { ...track, keep, std, flat, box, dispose: () => list.forEach((v) => v.dispose()) };
}

export type Kit = ReturnType<typeof createKitTracker>;

const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);

/** Duvardaki gizli bölme: sac iki yana kayar, düzenek duvarın içinden öne sürülür. Yerel +z odaya bakar. */
export function createNiche(kit: Kit, device: THREE.Group) {
  const group = new THREE.Group();
  const plate = kit.std('#2b2422', 0.45, 0.7);
  const hazard = kit.std('#b98a2a', 0.2, 0.6);
  const hole = kit.box(group, kit.flat('#07090a'), 1.2, 1.7, 0.01, 0, 0, 0.005);
  const edge = kit.flat('#36e6c8');
  const edges = [-1, 1].map((s) => kit.box(group, edge, 1.2, 0.025, 0.02, 0, s * 0.85, 0.02));
  const halves = [-1, 1].map((s) => {
    const half = new THREE.Group();
    half.position.set(s * 0.325, 0, 0.035);
    // Yerden 0.1 - 3.0 arası; grup 1.35 yüksekliğe konur
    kit.box(half, plate, 0.65, 2.9, 0.06, 0, 0.2, 0);
    kit.box(half, hazard, 0.65, 0.09, 0.08, 0, -1.23, 0);
    group.add(half);
    return { half, s };
  });
  group.add(device);
  let t = 0;
  return {
    group,
    update(dt: number, open: boolean, instant: boolean): void {
      t = instant ? +open : clamp01(t + (open ? dt / 1.3 : -dt / 0.8));
      const slide = step(t, 0.05, 0.6);
      for (const h of halves) {
        h.half.position.x = h.s * (0.325 + slide * 0.66);
        h.half.position.z = 0.035 + step(t, 0, 0.1) * 0.05;
      }
      device.position.z = -0.4 + step(t, 0.55, 1) * 0.42;
      device.visible = t > 0.5;
      hole.visible = slide > 0.01;
      for (const e of edges) e.visible = slide > 0.5;
    },
  };
}

export function createBreaker(kit: Kit) {
  const group = new THREE.Group();
  const body = kit.std('#4a5052', 0.7, 0.45);
  const lamp = kit.flat('#ff4a3a');
  kit.box(group, body, 0.8, 1.15, 0.1, 0, 0, 0.05);
  for (const x of [-0.2, 0.2]) {
    kit.box(group, kit.std('#b8863c', 0.85, 0.3), 0.08, 0.18, 0.1, x, 0.3, 0.14);
    kit.box(group, body, 0.06, 0.7, 0.03, x, 0, 0.11);
  }
  kit.box(group, lamp, 0.16, 0.08, 0.04, 0, 0.5, 0.12);
  const pivot = new THREE.Group();
  pivot.position.set(0, -0.12, 0.16);
  for (const x of [-0.2, 0.2]) kit.box(pivot, body, 0.06, 0.46, 0.06, x, 0.22, 0);
  kit.box(pivot, kit.std('#c23b2a', 0.3, 0.45), 0.58, 0.11, 0.11, 0, 0.45, 0);
  group.add(pivot);
  let t = 0;
  return {
    group,
    update(dt: number, raised: boolean, instant: boolean): void {
      t = instant ? +raised : clamp01(t + (raised ? dt : -dt));
      // Ellerle aynı anda: zorlanır, sonra mandalı aşıp oturur
      const k = step(t, 0.3, 0.55) * 0.2 + step(t, 0.55, 0.7) * 0.8;
      pivot.rotation.x = THREE.MathUtils.lerp(2.35, 0.55, k);
      lamp.color.set(k > 0.9 ? '#46ff9a' : '#ff4a3a');
    },
  };
}

export function createValve(kit: Kit) {
  const group = new THREE.Group();
  const iron = kit.std('#4a5052', 0.7, 0.45);
  const red = kit.std('#c23b2a', 0.4, 0.45);
  const lamp = kit.flat('#ff4a3a');
  kit.box(group, iron, 0.8, 0.95, 0.08, 0, 0, 0.04);
  kit.box(group, lamp, 0.16, 0.08, 0.04, 0, 0.4, 0.1);
  kit.box(group, kit.std('#8a5334', 0.75, 0.4), 0.18, 1.15, 0.14, 0, -0.1, 0.11);
  const wheel = new THREE.Group();
  wheel.position.set(0, 0, 0.3);
  wheel.add(new THREE.Mesh(kit.geometry(new THREE.TorusGeometry(0.34, 0.045, 10, 32)), red));
  for (let i = 0; i < 3; i++) kit.box(wheel, red, 0.68, 0.05, 0.04).rotation.z = (i * Math.PI) / 3;
  kit.box(wheel, iron, 0.12, 0.12, 0.14);
  group.add(wheel);
  let t = 0;
  return {
    group,
    /** Sağa (saat yönünde) iki tur; süre karakterin jestiyle aynı */
    update(dt: number, turned: boolean, instant: boolean): void {
      t = instant ? +turned : clamp01(t + (turned ? dt / 2.6 : -dt));
      wheel.rotation.z = -step(t, 0.08, 0.92) * Math.PI * 4;
      lamp.color.set(t > 0.95 ? '#46ff9a' : '#ff4a3a');
    },
  };
}

/** Şifre paneli: ekran ve nişangâhla tıklanan tuşlar. Yerel +z kullanıcıya bakar. */
export function createConsole(kit: Kit) {
  const group = new THREE.Group();
  const body = kit.std('#3d4446', 0.7, 0.45);
  kit.box(group, body, 0.24, 1, 0.16, 0, 0.5, -0.06);
  const head = new THREE.Group();
  head.position.set(0, 1.3, 0);
  head.rotation.x = -0.25;
  kit.box(head, body, 0.82, 1.05, 0.12);
  group.add(head);

  const label = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const texture = kit.keep(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = kit.material(new THREE.MeshBasicMaterial({ map: texture }));
    const draw = (text: string, color: string, back: string, size: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = back;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = color;
      ctx.font = `bold ${size}px monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, w / 2, h / 2);
      texture.needsUpdate = true;
    };
    return { material, draw };
  };
  const screen = label(512, 160);
  const screenMesh = new THREE.Mesh(kit.geometry(new THREE.PlaneGeometry(0.66, 0.21)), screen.material);
  screenMesh.position.set(0, 0.36, 0.063);
  head.add(screenMesh);

  const keyGeo = kit.geometry(new THREE.PlaneGeometry(0.17, 0.14));
  const buttons = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0'].map((key, i) => {
    const face = label(96, 80);
    face.draw(key, '#e8fbff', '#1c2a30', 52);
    const mesh = new THREE.Mesh(keyGeo, face.material);
    const slot = key === '0' ? 10 : i;
    mesh.position.set(((slot % 3) - 1) * 0.21, 0.13 - Math.floor(slot / 3) * 0.17, 0.064);
    mesh.userData.key = key;
    head.add(mesh);
    return mesh;
  });

  let shown = '';
  return {
    group,
    buttons,
    show(text: string, state: 'entry' | 'ok' | 'bad'): void {
      const key = text + state;
      if (key === shown) return;
      shown = key;
      if (state === 'ok') screen.draw('CORRECT', '#04210f', '#46ff9a', 82);
      else if (state === 'bad') screen.draw('WRONG', '#2b0503', '#ff5a47', 88);
      else screen.draw(text.padEnd(4, '_').split('').join(' '), '#7dffea', '#07181a', 80);
    },
  };
}

export const PIT = { w: 1.8, d: 1.4, depth: 1.4 };

export function createHatch(kit: Kit) {
  const group = new THREE.Group();
  const wall = kit.std('#1d1a19', 0.5, 0.7);
  const steel = kit.std('#59636a', 0.8, 0.35);
  const hazard = kit.std('#b98a2a', 0.2, 0.6);
  const brass = kit.std('#c69738', 0.85, 0.3);
  const { w, d, depth } = PIT;

  /* Bölme: taban ve dört duvar */
  kit.box(group, wall, w, 0.05, d, 0, -depth, 0);
  for (const s of [-1, 1]) {
    kit.box(group, wall, 0.05, depth, d, s * (w / 2 + 0.025), -depth / 2, 0);
    kit.box(group, wall, w, depth, 0.05, 0, -depth / 2, s * (d / 2 + 0.025));
    // Ağız çerçevesi
    kit.box(group, hazard, w + 0.3, 0.07, 0.12, 0, 0.035, s * (d / 2 + 0.06));
    kit.box(group, steel, 0.12, 0.08, d, s * (w / 2 + 0.06), 0.04, 0);
  }
  /* Çıkış basamakları (+z duvarı) */
  for (let y = -depth + 0.25; y < -0.1; y += 0.3) kit.box(group, steel, 0.6, 0.05, 0.1, -0.45, y, d / 2 - 0.05);
  /* Sigorta yuvası, baralar ve seramik izolatörler */
  kit.box(group, steel, 0.7, 0.08, 0.3, 0, -1.3, 0);
  for (const s of [-1, 1]) {
    kit.box(group, brass, 0.06, 0.22, 0.14, s * 0.14, -1.08, 0);
    kit.box(group, brass, 0.5, 0.04, 0.06, s * 0.55, -1.1, 0);
    for (const z of [-0.45, 0.45]) kit.box(group, kit.std('#d9d2c3', 0, 0.4), 0.14, 0.2, 0.14, s * 0.62, -1.17, z);
  }
  const strip = kit.flat('#36e6c8');
  kit.box(group, strip, w - 0.3, 0.03, 0.02, 0, -0.35, d / 2 - 0.01);

  /* Kablolar; biri kopuk ve kıvılcım saçar */
  const cable = (color: string, pts: [number, number, number][]) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    group.add(new THREE.Mesh(kit.geometry(new THREE.TubeGeometry(curve, 24, 0.028, 6)), kit.std(color, 0.1, 0.7)));
  };
  cable('#8e2f28', [[-0.88, -0.2, -0.4], [-0.6, -0.9, -0.5], [-0.3, -1.15, -0.2], [-0.16, -1.05, 0]]);
  cable('#1f4f6e', [[0.88, -0.3, -0.3], [0.55, -1.0, -0.45], [0.3, -1.15, -0.15], [0.16, -1.05, 0]]);
  cable('#17171a', [[-0.88, -0.5, 0.5], [0, -1.1, 0.55], [0.88, -0.45, 0.4]]);
  const tip = new THREE.Vector3(0.45, -0.8, 0.35);
  cable('#b07a1e', [[0.88, -0.25, 0.55], [0.68, -0.75, 0.5], [tip.x, tip.y, tip.z]]);

  /* Kanatlar: dış kenardan menteşeli, iki yana açılır */
  const doors = [-1, 1].map((side) => {
    const hinge = new THREE.Group();
    hinge.position.set(side * (w / 2), 0.09, 0);
    kit.box(hinge, steel, w / 2 - 0.01, 0.07, d - 0.02, -side * (w / 4), 0, 0);
    for (let i = -2; i <= 2; i++) kit.box(hinge, wall, w / 2 - 0.2, 0.015, 0.07, -side * (w / 4), 0.04, i * 0.24);
    kit.box(hinge, brass, 0.07, 0.05, 0.3, -side * (w / 2 - 0.12), 0.055, 0);
    for (const z of [-0.45, 0.45]) {
      const pin = new THREE.Mesh(kit.geometry(new THREE.CylinderGeometry(0.06, 0.06, 0.24, 10).rotateX(Math.PI / 2)), brass);
      pin.position.z = z;
      hinge.add(pin);
    }
    group.add(hinge);
    return { hinge, side };
  });

  /* Kilit sürgüleri ve üç kilit lambası */
  const bolts = [-1, 1].map((s) => ({ mesh: kit.box(group, brass, 0.3, 0.08, 0.14, 0, 0.16, s * 0.5), s }));
  const lamps = [-0.35, 0, 0.35].map((x) => {
    const mat = kit.flat('#ff4a3a');
    kit.box(group, mat, 0.16, 0.05, 0.08, x, 0.09, d / 2 + 0.2);
    return mat;
  });

  /* Kıvılcımlar: tek Points */
  const N = 40;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const sparkGeo = kit.geometry(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const sparkMat = kit.material(new THREE.PointsMaterial({
    color: '#ffd27a', size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.visible = false;
  group.add(sparks);

  const glow = new THREE.PointLight('#48d8ff', 0, 4, 2);
  glow.position.set(0, -0.45, 0);
  group.add(glow);

  let t = 0;
  let life = 0;
  let wait = 1;
  return {
    group,
    /** true döndüğü karede kıvılcım patlamıştır (ses için) */
    update(dt: number, found: number, opened: boolean, instant = false): boolean {
      // 0-0.5 sn sürgüler, 0.5-1.7 sn kanatlar
      t = instant ? (opened ? 2 : 0) : THREE.MathUtils.clamp(t + (opened ? dt : -dt), 0, 2);
      const pull = step(t, 0, 0.5);
      const swing = step(t, 0.55, 1.7);
      for (const b of bolts) b.mesh.position.z = b.s * (0.5 + pull * 0.32);
      for (const dr of doors) dr.hinge.rotation.z = -dr.side * swing * 1.95;
      lamps.forEach((m, i) => m.color.set(i < found ? '#46ff9a' : '#ff4a3a'));
      glow.intensity = swing * 5;

      let burst = false;
      wait -= dt;
      if (swing > 0.3 && wait <= 0) {
        wait = 0.6 + Math.random() * 2.2;
        life = 0.45;
        burst = true;
        for (let i = 0; i < N; i++) {
          pos.set([tip.x, tip.y, tip.z], i * 3);
          vel.set([(Math.random() - 0.6) * 1.6, Math.random() * 2.2, (Math.random() - 0.6) * 1.6], i * 3);
        }
      }
      life -= dt;
      sparks.visible = life > 0;
      if (sparks.visible) {
        for (let i = 0; i < N; i++) {
          vel[i * 3 + 1] -= 7 * dt;
          for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt;
        }
        sparkGeo.attributes.position.needsUpdate = true;
        sparkMat.opacity = Math.min(1, life * 4);
        glow.intensity += life * 12;
      }
      return burst;
    },
  };
}
