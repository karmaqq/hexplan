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

function noiseRoom(p: Parts): void {
  const bars = Array.from({ length: 8 }, (_, i) => p.disc(-1.75 + i * 0.5, 0, 0.2, '#ff5a4f', 0.08));
  const meter = p.overlay('q-timer');
  const label = document.createElement('b');
  const line = document.createElement('i');
  meter.append(label, line);
  const lesson = p.overlay('hud-card lesson danger');
  let level = 0;
  p.tick((dt, player, inside) => {
    const loud = player.noise >= 2;
    const rate = !loud ? -0.35 : player.noise === 2 ? 0.25 : 0.5;
    level = inside ? Math.max(0, level + dt * rate) : 0;
    bars.forEach((b, i) => (b.visible = level * 8 > i));
    meter.classList.toggle('on', inside);
    lesson.classList.toggle('on', inside);
    if (!inside) return;
    label.textContent = loud ? 'Gürültü yükseliyor' : 'Gürültü';
    line.style.width = `${Math.min(1, level) * 100}%`;
    line.style.background = level < 0.4 ? '#46d97a' : level < 0.7 ? '#ffc53d' : '#ff4a3d';
    lesson.textContent = loud ? 'Çok ses çıkarıyorsun. C tuşuyla eğil.' : 'Sessiz oda: C ile eğilerek yürü.';
    if (level < 1) return;
    level = 0;
    meter.classList.remove('on');
    lesson.classList.remove('on');
    player.die('gurultu');
  });
}

function covered(x: number, z: number): boolean {
  return [0, 1, 2].every((i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return Math.abs(x * Math.sin(a) + z * Math.cos(a)) < 0.98;
  });
}

function pressRoom(p: Parts): void {
  const { theme, room } = p;
  const presses = [0, 1, 2].map((i) => {
    const a = room.edgeAngles[0] + (i * Math.PI * 2) / 3;
    const x = Math.cos(a) * 3;
    const z = Math.sin(a) * 3;
    p.disc(x, z, 1, '#8a3b32');
    const alarm = theme.flat('#ff3b30', 0.1);
    theme.ring(1.04, alarm, x, 0.08, z, undefined, 0.05);
    const head = theme.hex(1, HEAD * 2, theme.steel, x, HIGH, z);
    const rod = theme.hex(0.18, 1, theme.dark, 0, 0, 0, head);
    return { x, z, head, rod, alarm, last: 0 };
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
      const t = (time + i) % CYCLE;
      const y = height(t);
      s.head.position.y = y;
      const reach = CONFIG.world.wallHeight - y - HEAD;
      s.rod.scale.y = reach;
      s.rod.position.y = HEAD + reach / 2;
      s.alarm.emissiveIntensity = t >= WARN && t < LIFT ? 1.2 + Math.sin(t * 30) * 0.8 : 0.1;
      const crossed = (at: number) => s.last < at && t >= at;
      if (inside) {
        const dx = p.room.center.x + s.x - player.position.x;
        const dz = p.room.center.z + s.z - player.position.z;
        const gain = THREE.MathUtils.clamp(1 - Math.hypot(dx, dz) / 14, 0.12, 0.8);
        const pan = panFrom(player.yaw, dx, dz);
        if (crossed(WARN)) player.device('hiss', gain * 0.6, pan);
        if (crossed(HIT)) player.device('slam', gain, pan);
        if (t < LIFT && y - HEAD < CRUSH && covered(px - s.x, pz - s.z)) player.die('pres');
      }
      s.last = t;
    });
  });

  theme.hex(0.55, 0.1, theme.dark, 0, 0.05, 0);
  theme.hex(0.34, 1.1, theme.steel, 0, 0.6, 0, undefined, 0.28);
  p.kit.solid(0, 0, 0.6, 0.6, 1.2);
  const lever = new THREE.Group();
  lever.position.set(0, 1.18, 0.26);
  p.kit.group.add(lever);
  const knob = theme.flat('#ff9f1a', 0.6);
  for (const x of [-0.17, 0.17]) p.kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, lever);
  theme.hex(0.06, 0.5, knob, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  let throwing = -1;
  p.watch(createUse(room, 0, 0, (player) => (has('pres') || throwing >= 0 ? null : {
    title: 'Pres şalteri',
    run: () => {
      const { x, z } = room.center;
      player.station(x, z + 0.95, x, z, LEVER_TIME, () => {
        throwing = 0;
        player.act('lever');
        player.device('breaker', 1);
      });
    },
  })));
  const mark = beacon(p.kit.group, 0, 2.2, 0, '#ff9662');
  p.tick((dt) => {
    mark(dt, !has('pres'));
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
