import * as THREE from 'three';
import { make } from './RoomShell';
import { toward } from './Room30_33';
import { onWall } from './Room05';
import { setZone, ZONE } from './RoomKit';

const HALF = 1.4;

export const room21 = make(21, '#4a3128', (p) => {
  const { kit } = p;
  setZone(ZONE.cell, p.room.center.x, p.room.center.z, kit.apothem, 0.4, '#0d0806', 0.04);
  const iron = kit.mat('#6b4030', 0.8, 0.65);
  const stone = [kit.mat('#4b4845', 0.95), kit.mat('#3b3937', 0.95)];
  const bone = kit.mat('#b9ab8c', 0.9);
  const chalk = kit.mat('#a9a498', 1);
  const dirs = [toward(p, 22), toward(p, 8)];
  const gap = (x: number, z: number) => Math.min(...dirs.map((d) => {
    const t = Math.max(0, x * d.x + z * d.y);
    return Math.hypot(x - d.x * t, z - d.y * t);
  }));

  const posts: THREE.Vector2[] = [];
  const post = (x: number, z: number) => {
    if (gap(x, z) < HALF - 0.02 || posts.some((q) => Math.hypot(q.x - x, q.y - z) < 0.3)) return;
    posts.push(new THREE.Vector2(x, z));
  };
  for (const d of dirs) {
    for (const s of [-1, 1]) {
      const nx = -d.y * s, nz = d.x * s;
      for (let t = 0; t < kit.apothem - 0.25; t += 0.34) post(d.x * t + nx * HALF, d.y * t + nz * HALF);
      for (const t of [3.6, 7]) for (let u = HALF; u < 4.6; u += 0.34) post(d.x * t + nx * u, d.y * t + nz * u);
    }
  }
  for (let a = 0; a < Math.PI * 2; a += 0.2) post(Math.cos(a) * HALF, Math.sin(a) * HALF);
  const rod = new THREE.CylinderGeometry(0.055, 0.055, 2.7, 6);
  const cap = new THREE.BoxGeometry(0.19, 0.08, 0.19);
  for (const q of posts) {
    kit.add(rod, iron, q.x, 1.35, q.y);
    kit.add(cap, iron, q.x, 2.71, q.y);
    kit.solid(q.x, q.y, 0.32, 0.32, 2.8);
  }

  for (let w = 0; w < 6; w++) {
    const deg = w * 60;
    const a = THREE.MathUtils.degToRad(deg);
    const door = dirs.some((d) => d.x * Math.cos(a) + d.y * Math.sin(a) > 0.99);
    for (let row = 0; row < 8; row++) {
      for (let i = -4; i <= 4; i++) {
        const u = i * 1.24 + (row % 2) * 0.62;
        if (Math.abs(u) > kit.apothem / Math.sqrt(3) - 0.65 || (door && row < 5 && Math.abs(u) < 1.9)) continue;
        const at = onWall(kit.face, deg, u, 0.055 + ((i + row) & 1) * 0.02);
        kit.add(new THREE.BoxGeometry(1.18, 0.56, 0.08), stone[(row + i + 8) % 2], at.x, 0.31 + row * 0.6, at.z).rotation.y = at.rot;
      }
    }
    if (door) continue;
    for (let i = 0; i < 5; i++) {
      const at = onWall(kit.face, deg, -2.6 + i * 0.13, 0.13);
      const mark = kit.add(new THREE.BoxGeometry(i === 4 ? 0.62 : 0.028, i === 4 ? 0.028 : 0.36, 0.012), chalk, at.x + (i === 4 ? Math.sin(a) * 0.26 : 0), 1.5, at.z - (i === 4 ? Math.cos(a) * 0.26 : 0));
      mark.rotation.y = at.rot;
    }
    const t = onWall(kit.face, deg, 1.9, 0.28);
    kit.add(new THREE.CylinderGeometry(0.06, 0.04, 0.55, 6), iron, t.x, 2.25, t.z);
    const flame = kit.add(new THREE.ConeGeometry(0.13, 0.36, 7), kit.mat('#ff8a2a', 0.5, 0, 2.2), t.x, 2.7, t.z);
    p.tick(() => flame.scale.set(1, 0.9 + Math.random() * 0.22, 1));
    if (w % 2 === 0) {
      const light = new THREE.PointLight('#ff8636', 9, 9, 2);
      light.position.set(t.x * 0.93, 2.8, t.z * 0.93);
      kit.group.add(light);
    }
  }

  let cells = 0;
  for (let k = 0; k < 12 && cells < 8; k++) {
    const a = k * Math.PI / 6 + 0.25;
    const x = Math.cos(a) * 5.4, z = Math.sin(a) * 5.4;
    if (gap(x, z) < HALF + 1.2) continue;
    cells++;
    const body = new THREE.Group();
    body.position.set(x, 0, z);
    body.rotation.y = k * 1.9;
    kit.group.add(body);
    const part = (g: THREE.BufferGeometry, px: number, py: number, pz: number) => kit.add(g, bone, px, py, pz, body);
    part(new THREE.SphereGeometry(0.17, 10, 8), 0, 0.2, -0.62);
    part(new THREE.BoxGeometry(0.07, 0.07, 0.9), 0, 0.1, -0.05);
    for (let i = 0; i < 4; i++) part(new THREE.TorusGeometry(0.19 - i * 0.012, 0.022, 5, 12, Math.PI), 0, 0.09, -0.35 + i * 0.13);
    for (const s of [-1, 1]) {
      part(new THREE.BoxGeometry(0.06, 0.06, 0.62), s * 0.34, 0.07, -0.18).rotation.y = s * 0.5;
      part(new THREE.BoxGeometry(0.07, 0.07, 0.75), s * 0.18, 0.08, 0.72).rotation.y = s * 0.2;
    }
    part(new THREE.CylinderGeometry(0.21, 0.13, 0.13, 12), 0.62, 0.09, 0.2);
  }

  let audio: AudioContext | null = null;
  let out: GainNode;
  let next = 0, step = 0;
  p.tick((_dt, player, inside) => {
    if (!inside && !audio) return;
    if (!audio) {
      audio = new AudioContext();
      out = audio.createGain();
      out.gain.value = 0;
      out.connect(audio.destination);
    }
    if (audio.state === 'suspended') void audio.resume();
    const now = audio.currentTime;
    out.gain.setTargetAtTime(inside && !player.mauled && !document.hidden ? 0.07 : 0, now, 0.6);
    if (!inside || now < next) return;
    next = now + 2.4;
    const freq = [220, 261.6, 246.9, 196, 220, 174.6, 196, 164.8][step++ % 8];
    for (const f of [freq, freq / 2]) {
      const osc = audio.createOscillator();
      const env = audio.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(0.5, now + 0.8);
      env.gain.linearRampToValueAtTime(0, now + 3.4);
      osc.connect(env).connect(out);
      osc.start(now);
      osc.stop(now + 3.5);
    }
  });
}, true);
