import * as THREE from 'three';
import { ROOM_FOCUS, type RoomState } from '../core/world';
import { ZONE, setZone } from '../world/zones';
import type { RoomPlayerState } from './types';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA 6 — GÖRSEL ETKİLER                           */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Kırılmış zaman-mekân: merkezde süzdüren enerji alanı, duvarlardan içeri    */
/*  çöken dalga, takılan saat, asılı kalmış enkaz ve üç örnek levhası.         */

export const FIELD = 3.4; // enerji alanı yarıçapı
const LIFT = 1.25; // süzülme yüksekliği
const PERIOD = 7; // dalga aralığı (sn)
const TRAVEL = 2.8; // dalganın merkeze varışı (sn)
const PURPLE = '#a36bff';

export function createDriftFx(room: RoomState, radius: number, wallHeight: number) {
  const group = new THREE.Group();
  group.name = 'room-6-drift';
  group.position.set(room.center.x, 0, room.center.z);
  const apothem = (radius * Math.sqrt(3)) / 2;
  const corner = room.edgeAngles[0] + Math.PI / 6;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (trash.push(x), x);

  /** Efektler nişan ışınını kesmez */
  const add = <T extends THREE.Object3D>(o: T) => {
    o.raycast = () => {};
    group.add(o);
    return o;
  };
  const glow = (opacity: number, color = PURPLE) => keep(new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }));

  /* ─────────────── Enerji perdesi (alan ve dalga aynı gölgelendirici) ─────────────── */
  const veil = (height: number) => {
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform float power; varying vec2 vUv;
        void main(){
          float row = floor(vUv.y * 28.0);
          float tear = step(0.86, fract(sin(row * 91.7 + floor(time * 9.0)) * 437.5));
          float x = vUv.x * 6.2832 * 6.0 + tear * 2.5;
          float flow = pow(0.5 + 0.5 * sin(x + sin(vUv.y * 9.0 - time * 2.4) * 2.0), 8.0);
          float band = pow(0.5 + 0.5 * sin(vUv.y * 38.0 - time * 5.0), 12.0);
          float fade = pow(1.0 - vUv.y, 1.3);
          float a = (0.08 + flow * 0.35 + band * 0.25 + tear * 0.18) * fade * power;
          gl_FragColor = vec4(mix(vec3(0.42, 0.12, 0.9), vec3(0.85, 0.7, 1.0), flow * band), a);
        }`,
    }));
    const geo = keep(new THREE.CylinderGeometry(1, 1, height, 6, 1, true));
    const mesh = add(new THREE.Mesh(geo, mat));
    mesh.position.y = height / 2;
    mesh.rotation.y = Math.PI / 2 - corner;
    return { mesh, mat };
  };
  const field = veil(wallHeight - 0.4);
  field.mesh.scale.set(FIELD, 1, FIELD);
  const wave = veil(2.8);

  const hexLine = (inner: number, outer: number, y: number, opacity: number) => {
    const geo = keep(new THREE.RingGeometry(inner, outer, 6).rotateX(-Math.PI / 2));
    const mat = glow(opacity);
    const mesh = add(new THREE.Mesh(geo, mat));
    mesh.position.y = y;
    mesh.rotation.y = -corner;
    return { mesh, mat };
  };
  const rings = [0.35, 0.65, 1].map((s) => hexLine(FIELD * s - 0.06, FIELD * s, 0.02 + s * 0.002, 0.7));
  const front = hexLine(0.95, 1, 0.035, 0);
  const rim = hexLine((apothem - 0.45) * 1.1547, (apothem - 0.3) * 1.1547, 0.025, 0.15);

  /* ─────────────── Kırıklar: zeminde merkezden, duvarlarda köşelerden ─────────────── */
  const segments: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const segment = (a: THREE.Vector3, b: THREE.Vector3, width: number) => {
    dummy.position.copy(a).add(b).multiplyScalar(0.5);
    dummy.lookAt(dummy.position.clone().add(b).sub(a));
    dummy.scale.set(width, width * 0.4, a.distanceTo(b));
    dummy.updateMatrix();
    segments.push(dummy.matrix.clone());
  };
  const jitter = (n: number) => (Math.random() - 0.5) * n;
  for (let i = 0; i < 6; i++) {
    const a = corner + (i * Math.PI) / 3;
    let prev = new THREE.Vector3(Math.cos(a) * FIELD, 0.015, Math.sin(a) * FIELD);
    for (let d = FIELD + 1; d < radius - 0.8; d += 1) {
      const bend = a + jitter(0.9) / d;
      const next = new THREE.Vector3(Math.cos(bend) * d, 0.015, Math.sin(bend) * d);
      segment(prev, next, 0.11 * (1 - d / radius) + 0.02);
      if (Math.random() < 0.5) segment(next, next.clone().add(new THREE.Vector3(jitter(2), 0, jitter(2))), 0.025);
      prev = next;
    }
    const wall = radius - 0.45;
    let up = new THREE.Vector3(Math.cos(a) * wall, 0, Math.sin(a) * wall);
    for (let y = 0.6; y < wallHeight - 0.3; y += 0.6) {
      const off = jitter(0.5);
      const next = new THREE.Vector3(Math.cos(a) * wall - Math.sin(a) * off, y, Math.sin(a) * wall + Math.cos(a) * off);
      segment(up, next, 0.07);
      up = next;
    }
  }
  const crackMat = glow(0.7);
  const cracks = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), crackMat, segments.length));
  segments.forEach((m, i) => cracks.setMatrixAt(i, m));
  trash.push(cracks);

  /* ─────────────── Asılı kalmış enkaz: taş parçaları ve kopuk kapı kasaları ─────────────── */
  const stone = keep(new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.85, flatShading: true }));
  const edge = keep(new THREE.LineBasicMaterial({ color: PURPLE }));
  const rock = keep(new THREE.TetrahedronGeometry(0.42));
  const beam = keep(new THREE.BoxGeometry(0.16, 1.5, 0.16));
  const rockEdge = keep(new THREE.EdgesGeometry(rock));
  const beamEdge = keep(new THREE.EdgesGeometry(beam));
  const debris = Array.from({ length: 30 }, (_, i) => {
    const frame = i < 6;
    const piece = add(new THREE.Mesh(frame ? beam : rock, stone));
    piece.add(new THREE.LineSegments(frame ? beamEdge : rockEdge, edge));
    const a = (i / 30) * Math.PI * 2 * 7;
    const r = FIELD + 0.8 + Math.random() * (apothem - FIELD - 2);
    piece.scale.setScalar(frame ? 1 : 0.35 + Math.random() * 0.8);
    return { piece, a, r, y: 3 + Math.random() * (wallHeight - 3.8), seed: Math.random() * 10 };
  });

  /* ─────────────── Bozuk saat: halkalar ve geriye takılan akrep/yelkovan ─────────────── */
  const clock = add(new THREE.Group());
  clock.position.y = wallHeight - 1.1;
  const gears = [1.1, 1.6, 2.1].map((r, i) => {
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.035, 6, 48, Math.PI * (1.85 - i * 0.3))), glow(0.8));
    clock.add(ring);
    return ring;
  });
  const hands = [0.9, 1.5].map((len) => {
    const geo = keep(new THREE.BoxGeometry(len, 0.04, 0.07).translate(len / 2, 0, 0));
    const hand = new THREE.Mesh(geo, glow(0.9, '#e6d6ff'));
    clock.add(hand);
    return hand;
  });

  /* ─────────────── Girdap zerreleri (tamamı GPU'da) ─────────────── */
  const COUNT = 1600;
  const seeds = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT * 3; i++) seeds[i] = Math.random();
  const moteGeo = keep(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const moteMat = keep(new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, radius: { value: apothem }, chaos: { value: 1 }, top: { value: wallHeight - 0.5 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time; uniform float radius; uniform float chaos; uniform float top; varying float vGlow;
      void main(){
        float a = position.x * 6.2832 + time * (0.12 + position.z * 0.25);
        float r = sqrt(position.z) * radius * 0.92 + sin(time * 2.0 + position.y * 40.0) * chaos * 0.25;
        float y = fract(position.y + time * (0.02 + 0.05 * position.x)) * top;
        vec4 mv = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
        vGlow = 0.55 + 0.45 * sin(time * 4.0 + position.x * 90.0);
        gl_PointSize = (18.0 + 40.0 * position.y * position.y) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 5.0) * (1.0 - smoothstep(0.8, 1.0, d));
        gl_FragColor = vec4(mix(vec3(0.5, 0.2, 1.0), vec3(1.0, 0.9, 1.0), a * vGlow), a * vGlow);
      }`,
  }));
  add(new THREE.Points(moteGeo, moteMat)).frustumCulled = false;

  /* ─────────────── Cep evren: altıgen yüzlü, süzülen mor küre ─────────────── */
  const orb = add(new THREE.Group());
  orb.name = 'drift-pocket'; // ileride etkileşim bağlanacak
  const hexGeo = keep(new THREE.CircleGeometry(0.1, 6));
  const shellDots = keep(new THREE.IcosahedronGeometry(1, 3)).attributes.position;
  const spots = new Map<string, THREE.Vector3>();
  for (let i = 0; i < shellDots.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(shellDots, i);
    spots.set(v.toArray().map((n) => n.toFixed(3)).join(), v);
  }
  const shells = [1, 0.62].map((size, k) => {
    const mesh = new THREE.InstancedMesh(hexGeo, glow(k ? 0.45 : 0.75, k ? '#e6d6ff' : PURPLE), spots.size);
    const d = new THREE.Object3D();
    [...spots.values()].forEach((v, i) => {
      d.position.copy(v).multiplyScalar(size);
      d.lookAt(d.position.clone().multiplyScalar(2));
      d.scale.setScalar(size * (1.15 + 0.25 * Math.sin(i * 7.3)));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    });
    mesh.raycast = () => {};
    orb.add(mesh);
    trash.push(mesh);
    return mesh;
  });
  const heart = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.32, 1)), glow(0.55));
  heart.raycast = () => {};
  orb.add(heart);

  setZone(ZONE.drift, room.center.x, room.center.z, apothem, 0.6, '#160a26', 0.057);

  let time = 0;
  let surging = false;
  // Kademeye göre sapma yarıçapı: tüm oda, kaide hizası, merkez hex, yok
  const RADII = [apothem, 6.2, FIELD, 0.05];
  let reach = -1;

  return {
    group,
    apothem,
    /** Dalga yoldaysa o anki iç yarıçapı, değilse null. stage: çözülen kaide sayısı */
    update: (dt: number, player: RoomPlayerState, stage: number): number | null => {
      time += dt;
      const calm = stage === 3;
      reach = reach < 0 ? RADII[stage] : THREE.MathUtils.damp(reach, RADII[stage], 1.2, dt);
      const chaos = THREE.MathUtils.clamp((reach - 0.05) / (apothem - 0.05), 0, 1);
      const inside = player.roomId === room.id;
      const dist = Math.hypot(player.position.x - room.center.x, player.position.z - room.center.z);

      // Alanın kenarından içeri girdikçe yumuşakça yükselir
      if (inside && !calm) player.levitate(LIFT * THREE.MathUtils.smoothstep(reach - dist, 0, 1.2));
      field.mesh.scale.set(reach * 1.1547, 1, reach * 1.1547);
      field.mesh.visible = !calm;
      moteMat.uniforms.time.value = time;
      moteMat.uniforms.radius.value = calm ? 1.6 : reach;
      moteMat.uniforms.chaos.value = chaos;
      setZone(ZONE.drift, room.center.x, room.center.z, apothem, 0.6, '#160a26', 0.012 + 0.045 * chaos);
      orb.visible = calm && reach < 1.5;
      orb.position.y = 2.3 + Math.sin(time * 0.9) * 0.18;
      orb.scale.setScalar(THREE.MathUtils.clamp(1.5 - reach, 0.01, 1.1));
      shells[0].rotation.set(time * 0.13, time * 0.3, 0);
      shells[1].rotation.set(-time * 0.4, -time * 0.22, time * 0.17);
      heart.scale.setScalar(1 + 0.15 * Math.sin(time * 2.4));

      // Dalga: duvar dibi uyarır, sonra altıgen merkeze çöker
      const t = time % PERIOD;
      const start = PERIOD - TRAVEL;
      const p = calm ? 0 : Math.max(0, (t - start) / TRAVEL);
      const warn = THREE.MathUtils.clamp(t - (start - 1.2), 0, 1) * (1 - p) * (calm ? 0 : 1);
      const size = Math.max(0.05, apothem * (1 - p * p)) * 1.1547;
      const strength = p > 0 ? Math.sin(Math.min(1, p * 1.15) * Math.PI) : 0;
      wave.mesh.visible = front.mesh.visible = p > 0;
      wave.mesh.scale.set(size, 1, size);
      front.mesh.scale.set(size, 1, size);
      wave.mat.uniforms.power.value = strength * 1.6;
      front.mat.opacity = strength;
      rim.mat.opacity = 0.15 + warn * 0.75 * (0.6 + 0.4 * Math.sin(time * 38));
      if (p > 0 && !surging && inside) player.device('spark', 0.35);
      surging = p > 0;

      const hit = p > 0.75 ? Math.sin(((p - 0.75) / 0.25) * Math.PI) : 0;
      field.mat.uniforms.time.value = wave.mat.uniforms.time.value = time;
      field.mat.uniforms.power.value = 0.55 + chaos * 0.7 + hit;
      crackMat.opacity = 0.12 + chaos * (0.55 + 0.2 * Math.sin(time * 1.7)) + strength * 0.3;
      rings.forEach((ring, i) => {
        ring.mesh.scale.setScalar(Math.max(0.3, reach / FIELD));
        ring.mat.opacity = 0.35 + 0.35 * Math.sin(time * 3 - i * 1.4) + hit * 0.4;
      });

      // Zaman takılır: parçalar kesik kesik ilerler, ara sıra geri sarar
      const stutter = calm ? time : Math.floor(time * 8) / 8 - (time % 5 > 4.4 ? (time % 5 - 4.4) * 3 : 0);
      for (const d of debris) {
        const local = d.seed > 5 ? stutter : time;
        const a = d.a + local * 0.04;
        const shake = (strength * 0.18 + chaos * chaos * 0.09) * Math.sin(time * 47 + d.seed);
        d.piece.position.set(
          Math.cos(a) * d.r + shake,
          d.y + Math.sin(local * 0.8 + d.seed) * 0.25,
          Math.sin(a) * d.r - shake,
        );
        d.piece.rotation.set(d.seed + local * 0.3, local * 0.2, d.seed * 2);
      }
      gears.forEach((ring, i) => {
        ring.rotation.set(Math.PI / 2 + Math.sin(time * 0.5 + i * 2) * 0.35, 0, stutter * (i % 2 ? -0.7 : 0.5));
      });
      hands[0].rotation.y = stutter * 0.6;
      hands[1].rotation.y = Math.floor(stutter * 3) * 0.52;

      return p > 0 ? size / 1.1547 : null;
    },
    dispose: () => trash.forEach((x) => x.dispose()),
  };
}
