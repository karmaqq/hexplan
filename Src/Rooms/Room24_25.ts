import * as THREE from 'three';
import { CONFIG } from '../Core/World';
import { beacon, createUse, panFrom } from './RoomKit';
import { has, make, set, type Parts } from './RoomShell';

const LEVER_TIME = 1.4;
const CYCLE = 3;
const WARN = 1.6;
const DROP = 2.3;
const HIT = 2.48;
const LIFT = 2.75;
const HIGH = 3.6;
const LOW = 0.4;
const HEAD = 0.4;
const CRUSH = 1.7;
const SIZE = 0.65;
const LX = -4.2;
const LZ = -2.4;

function noiseRoom(p: Parts): void {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, toneMapped: false }));
  sign.scale.set(1.9, 1.19, 1);
  sign.position.set(0, 2.35, 0);
  p.kit.group.add(sign);
  let shown = -1;
  const draw = (value: number) => {
    const step = Math.ceil(value * 15);
    if (step === shown) return;
    shown = step;
    const color = step < 6 ? '#00ff5a' : step < 11 ? '#ffd000' : '#ff2020';
    ctx.fillStyle = '#10151c';
    ctx.fillRect(0, 0, 512, 320);
    ctx.lineWidth = 10;
    ctx.strokeStyle = color;
    ctx.strokeRect(5, 5, 502, 310);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.font = '700 64px sans-serif';
    ctx.fillText('Sessiz ol', 256, 85);
    for (let i = 0; i < 15; i++) {
      const h = 40 + i * 10;
      ctx.fillStyle = i >= step ? '#2a333f' : i < 5 ? '#00ff5a' : i < 10 ? '#ffd000' : '#ff2020';
      ctx.fillRect(34 + i * 30, 290 - h, 22, h);
    }
    texture.needsUpdate = true;
  };
  draw(0);
  const rings = Array.from({ length: 7 }, (_, i) => {
    const mat = p.theme.flat('#8fdcff', 0.15);
    const mesh = p.theme.ring(1 + i * 0.6, mat, 0, 0.03, 0, undefined, 0.05);
    return { mesh, mat, at: 1 - i / 7, home: mesh.position.clone() };
  });
  let travel = 0;
  let level = 0;
  p.tick((dt, player, inside) => {
    const loud = player.noise >= 2;
    const rate = !loud ? -0.35 : player.noise === 2 ? 0.25 : 0.5;
    level = inside ? Math.max(0, level + dt * rate) : 0;
    draw(Math.min(1, level));
    const stage = level < 0.33 ? 0 : level < 0.66 ? 1 : 2;
    const before = travel;
    travel = level > 0 ? (travel + dt * [0.45, 0.9, 1.8][stage]) % 1 : 0;
    rings.forEach(({ mesh, mat, at, home }) => {
      const hit = level > 0 ? Math.max(0, 1 - Math.abs(at - travel) * 5) : 0;
      const shake = hit * (0.02 + stage * 0.025);
      mesh.position.set(home.x + Math.sin(travel * 260 + at * 9) * shake, home.y + hit * 0.02, home.z + Math.cos(travel * 310 + at * 7) * shake);
      mat.emissiveIntensity = 0.15 + hit * (0.8 + stage * 0.8);
    });
    if (inside && level > 0 && travel < before) player.device('hiss', 0.4 + stage * 0.3);
    if (!inside) return;
    if (level < 1 || player.mauled) return;
    level = 0;
    player.device('tinnitus', 1);
    player.die('gurultu');
  });
}

function covered(x: number, z: number): boolean {
  return [0, 1, 2].every((i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return Math.abs(x * Math.sin(a) + z * Math.cos(a)) < 0.98 * SIZE;
  });
}

function pressRoom(p: Parts): void {
  const { theme, room } = p;
  const layout = [[0, 2.5], [60, 2.5], [120, 2.5], [180, 2.5], [240, 2.5], [300, 2.5], [90, 4.7], [270, 4.7], [330, 4.7]] as const;
  const presses = layout.map(([deg, radius]) => {
    const a = THREE.MathUtils.degToRad(deg);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const head = theme.hex(SIZE, HEAD * 2, theme.steel, x, HIGH, z);
    const rod = theme.hex(0.18, 1, theme.dark, 0, 0, 0, head);
    const glow = theme.flat('#00ff3c', 1);
    theme.hex(SIZE + 0.04, 0.14, glow, 0, -HEAD + 0.12, 0, head);
    for (let n = 0; n < 7; n++) {
      const spread = n ? 0.38 : 0;
      const tooth = p.kit.add(new THREE.ConeGeometry(0.09, 0.2, 6), theme.pale, Math.cos(n) * spread, -HEAD - 0.09, Math.sin(n) * spread, head);
      tooth.rotation.x = Math.PI;
    }
    return { x, z, head, rod, glow, last: 0 };
  });
  const height = (t: number) => {
    if (t < WARN) return HIGH;
    if (t < DROP) return HIGH - 0.3 * ((t - WARN) / (DROP - WARN)) + Math.sin(t * 70) * 0.04;
    if (t < HIT) return THREE.MathUtils.lerp(HIGH - 0.3, LOW, ((t - DROP) / (HIT - DROP)) ** 2);
    if (t < LIFT) return LOW;
    return THREE.MathUtils.lerp(LOW, HIGH, (t - LIFT) / (CYCLE - LIFT));
  };
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    time += dt;
    presses.forEach((s, i) => {
      const t = (time + (i * CYCLE) / presses.length) % CYCLE;
      const threat = t >= DROP - 0.15 && t < LIFT ? '#ff0000' : t >= WARN - 0.8 && t < LIFT ? '#ffd000' : '#00ff3c';
      s.glow.color.set(threat);
      s.glow.emissive.set(threat);
      s.glow.emissiveIntensity = threat === '#00ff3c' ? 0.8 : 1.6 + Math.sin(t * 24) * 0.7;
      const y = height(t);
      s.head.position.y = y;
      const reach = CONFIG.world.wallHeight - y - HEAD;
      s.rod.scale.y = reach;
      s.rod.position.y = HEAD + reach / 2;
      const crossed = (at: number) => s.last < at && t >= at;
      if (inside) {
        const dx = p.room.center.x + s.x - player.position.x;
        const dz = p.room.center.z + s.z - player.position.z;
        const gain = THREE.MathUtils.clamp(1 - Math.hypot(dx, dz) / 14, 0.12, 0.8);
        const pan = panFrom(player.yaw, dx, dz);
        if (crossed(WARN)) player.device('hiss', gain * 0.6, pan);
        if (crossed(HIT)) player.device('slam', gain, pan);
        if (!player.mauled && t < LIFT && y - HEAD < CRUSH && covered(px - s.x, pz - s.z)) {
          player.device('crush', 1);
          player.die('pres');
        }
      }
      s.last = t;
    });
  });

  theme.hex(0.55, 0.1, theme.dark, LX, 0.05, LZ);
  theme.hex(0.34, 1.1, theme.steel, LX, 0.6, LZ, undefined, 0.28);
  p.kit.solid(LX, LZ, 0.6, 0.6, 1.2);
  const lever = new THREE.Group();
  lever.position.set(LX, 1.18, LZ + 0.26);
  p.kit.group.add(lever);
  const knob = theme.flat('#ff9f1a', 0.6);
  for (const x of [-0.17, 0.17]) p.kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, lever);
  theme.hex(0.06, 0.5, knob, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  p.kit.add(new THREE.BoxGeometry(0.62, 0.5, 0.3), theme.dark, LX, 1.15, LZ + 0.12);
  for (const x of [-0.11, 0.11]) p.kit.add(new THREE.BoxGeometry(0.035, 0.36, 0.02), theme.pale, LX + x, 1.15, LZ + 0.28);
  const lamp = theme.flat('#ff2d2d', 1.6);
  p.kit.add(new THREE.SphereGeometry(0.055, 12, 8), lamp, LX + 0.24, 1.33, LZ + 0.28);
  p.kit.add(new THREE.SphereGeometry(0.09, 16, 12), theme.flat('#e8261c', 0.5), 0, 0.5, 0, lever);
  let throwing = -1;
  p.watch(createUse(room, LX, LZ, (player) => (has('pres') || throwing >= 0 ? null : {
    title: 'Pres şalteri',
    run: () => {
      const x = room.center.x + LX;
      const z = room.center.z + LZ;
      player.station(x, z + 0.95, x, z, LEVER_TIME, () => {
        throwing = 0;
        player.act('lever');
        player.device('breaker', 1);
      });
    },
  })));
  const mark = beacon(p.kit.group, LX, 2.2, LZ, '#ff9662');
  p.tick((dt) => {
    mark(dt, !has('pres'));
    lamp.color.set(has('pres') ? '#00ff3c' : '#ff2d2d');
    lamp.emissive.set(lamp.color);
    let up = has('pres') ? 1 : 0;
    if (throwing >= 0) {
      throwing += dt;
      up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
      if (throwing > LEVER_TIME * 0.7) set('pres');
      if (throwing > LEVER_TIME) throwing = -1;
    }
    lever.rotation.x = THREE.MathUtils.lerp(2.4, 0.5, up);
  });
}

export const soundRooms = [{ ...make(24, '#a34b45', noiseRoom), always: true }, make(25, '#7d5a3c', pressRoom)];
