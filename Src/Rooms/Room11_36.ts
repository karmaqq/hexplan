import * as THREE from 'three';
import { showNotice } from '../UI/Hud';
import { batchDecor, beacon, createUse, garden, type RoomModule, type RoomPlayerState } from './RoomKit';
import { CORES, has, make, note, set, type Parts } from './RoomShell';

const RIFT_Z = -1;
const RIFT_HALF = 0.85;
const BEND_TIME = 650;

function shadowStudy(p: Parts) {
  note(p, 0, 2, 'Duvar anılarını üç saniye tutar. Öteki odada gölgen dört saniye geriden gelir.', true);
  const angle = p.theme.freeWalls[0];
  if (angle === undefined) return;
  const wall = p.theme.at(angle, p.kit.face);
  const frame = p.kit.mat('#765745', 0.4, 0.6);
  const glow = p.kit.light('#c69878');
  const ink = p.kit.light('#302132');
  p.kit.add(new THREE.BoxGeometry(5.9, 3.4, 0.12), frame, 0, 2.02, 0.27, wall);
  p.kit.add(new THREE.PlaneGeometry(5.65, 3.16), glow, 0, 2.02, 0.339, wall);
  const shape = new THREE.Group();
  shape.visible = false;
  wall.add(shape);
  const circle = new THREE.CircleGeometry(1, 16);
  p.kit.add(circle, ink, 0, 1.68, 0, shape).scale.set(0.235, 0.252, 1);
  p.kit.add(circle, ink, 0, 1.13, 0, shape).scale.set(0.31, 0.47, 1);
  const limbs = [-1, 1].map(side => {
    const arm = new THREE.Group(), leg = new THREE.Group();
    shape.add(arm, leg);
    arm.position.set(side * 0.22, 1.4, 0);
    leg.position.set(side * 0.11, 0.84, 0);
    p.kit.add(circle, ink, 0, -0.31, 0, arm).scale.set(0.096, 0.405, 1);
    p.kit.add(circle, ink, 0, -0.36, 0, leg).scale.set(0.119, 0.46, 1);
    return { arm, leg, side };
  });
  const samples: Array<{ t: number; x: number; y: number; stride: number }> = [];
  let clock = 0, distance = 0, lastX = 0, lastZ = 0;
  p.tick((dt, player, inside, x, z) => {
    if (!inside || player.mauled) {
      samples.length = 0;
      clock = distance = 0;
      shape.visible = false;
      return;
    }
    const step = clock ? Math.hypot(x - lastX, z - lastZ) : 0;
    distance += step;
    lastX = x;
    lastZ = z;
    clock += dt;
    if (!samples.length || clock - samples[samples.length - 1].t >= 1 / 40) {
      samples.push({ t: clock, x: (x * Math.sin(angle) - z * Math.cos(angle)) * 0.185,
        y: 0.54 + Math.min(1, Math.max(0, player.position.y)) * 0.8,
        stride: Math.sin(distance * 3.8) * Math.min(1, step / Math.max(dt, 0.001)) });
    }
    const target = clock - 3;
    while (samples.length > 1 && samples[1].t <= target) samples.shift();
    const a = samples[0], b = samples[1];
    if (!b || a.t > target) return;
    shape.visible = true;
    const f = (target - a.t) / (b.t - a.t);
    shape.position.set(THREE.MathUtils.lerp(a.x, b.x, f), THREE.MathUtils.lerp(a.y, b.y, f), 0.355);
    const stride = THREE.MathUtils.lerp(a.stride, b.stride, f);
    for (const {arm, leg, side} of limbs) {
      arm.rotation.z = side * (0.25 + stride * 0.42);
      leg.rotation.z = side * (0.09 - stride * 0.45);
    }
  });
}

function shadowRoom(p: Parts): void {
  const plates = [-2.6, 2.6].map(x => ({
    x, mesh: p.disc(x, 1.5, 0.8, '#c07bff'),
    mark: beacon(p.kit.group, x, 1.12, 1.5, '#deb3ff'),
    border: p.theme.ring(0.83, p.theme.flat('#8bffdc', 1), x, 0.064, 1.5),
  }));
  const delay = 4;
  const ghost = new THREE.Group();
  p.kit.group.add(ghost);
  ghost.visible = false;
  const tint = p.kit.keep(new THREE.MeshBasicMaterial({ color: '#bea0ff', transparent: true, opacity: 0.21, depthWrite: false }));
  let source: THREE.Object3D | undefined;
  const parts: THREE.Object3D[] = [], copies: THREE.Object3D[] = [];
  const trail: Array<{ t: number; x: number; y: number; z: number; yaw: number; pose: Float32Array }> = [];
  const on = (x: number, z: number, plate: number) => Math.hypot(x - plate, z - 1.5) < 0.8;
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    ghost.visible = false;
    plates.forEach(plate => {
      plate.mark(dt, !has('golge'));
      plate.border.visible = has('golge');
    });
    if (!inside || has('golge')) {
      trail.length = time = 0;
      return;
    }
    const body = player.body();
    if (source !== body) {
      source = body;
      ghost.clear();
      parts.length = copies.length = trail.length = time = 0;
      const clone = (node: THREE.Object3D, parent: THREE.Object3D) => {
        const copy = node instanceof THREE.Mesh ? new THREE.Mesh(node.geometry, tint) : new THREE.Group();
        parent.add(copy);
        parts.push(node);
        copies.push(copy);
        node.children.forEach(child => clone(child, copy));
      };
      clone(body, ghost);
    }
    time += dt;
    const sample = trail.length && trail[0].t <= time - delay ? trail.shift() : undefined;
    const pose = sample?.pose ?? new Float32Array(parts.length * 11);
    parts.forEach((node, i) => {
      const k = i * 11;
      node.position.toArray(pose, k);
      node.quaternion.toArray(pose, k + 3);
      node.scale.toArray(pose, k + 7);
      pose[k + 10] = node.visible || !i ? 1 : 0;
    });
    trail.push({ t: time, x: px, y: player.position.y, z: pz, yaw: body.parent!.rotation.y, pose });
    while (trail.length > 1 && trail[1].t <= time - delay) trail.shift();
    const past = trail[0];
    ghost.visible = time >= delay;
    const here = (plate: number) => player.position.y < 0.18 && on(px, pz, plate);
    const there = (plate: number) => ghost.visible && past.y < 0.18 && on(past.x, past.z, plate);
    plates.forEach(plate => {
      plate.border.visible = here(plate.x) || there(plate.x);
      plate.mesh.position.y = plate.border.visible ? 0.006 : 0.06;
    });
    if (!ghost.visible) return;
    ghost.position.set(past.x, past.y, past.z);
    ghost.rotation.y = past.yaw;
    copies.forEach((node, i) => {
      const k = i * 11;
      node.position.fromArray(past.pose, k);
      node.quaternion.fromArray(past.pose, k + 3);
      node.scale.fromArray(past.pose, k + 7);
      node.visible = !!past.pose[k + 10];
    });
    const [a, b] = plates;
    if ((here(a.x) && there(b.x)) || (here(b.x) && there(a.x))) {
      set('golge');
      set('ses_cek');
      player.cue('solve');
    } else if (Math.hypot(px - past.x, pz - past.z) < 0.55 && trail.some(s => Math.hypot(s.x - px, s.z - pz) > 1)) {
      trail.length = time = 0;
      player.die('golge');
    }
  });
}

function drawScreen(ctx: CanvasRenderingContext2D, width: number, height: number, lines: readonly string[], tone: string): void {
  ctx.fillStyle = '#08130f';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = tone;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(height / 6)}px monospace`;
  lines.forEach((text, i) => ctx.fillText(text, width / 2, (height * (i + 1)) / (lines.length + 1), width - 8));
}

function terminal(p: Parts): void {
  const { kit, theme } = p;
  kit.add(new THREE.BoxGeometry(1.8, 0.1, 0.8), theme.steel, 0, 0.86, -0.3);
  for (const x of [-0.8, 0.8]) kit.add(new THREE.BoxGeometry(0.1, 0.82, 0.7), theme.dark, x, 0.41, -0.3);
  kit.add(new THREE.BoxGeometry(0.8, 0.05, 0.28), theme.dark, 0, 0.94, -0.08);
  kit.add(new THREE.BoxGeometry(0.14, 0.34, 0.1), theme.dark, 0, 1.08, -0.5);
  kit.add(new THREE.BoxGeometry(1.34, 0.86, 0.1), theme.dark, 0, 1.6, -0.5);
  kit.solid(0,-0.3,1.8,0.8,0.91);
  kit.solid(0,-0.5,0.14,0.1,1.25);
  kit.obstacles.push({x:p.room.center.x,z:p.room.center.z-0.5,w:1.34,d:0.1,y0:1.17,y1:2.03});
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 228;
  const ctx = canvas.getContext('2d');
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  kit.add(new THREE.PlaneGeometry(1.22, 0.74), kit.keep(new THREE.MeshBasicMaterial({ map })), 0, 1.6, -0.444);
  let shown = '';
  p.tick(() => {
    const state = has('kol34') ? 'open' : has('kod33') ? 'ready' : 'wait';
    if (!ctx || shown === state) return;
    shown = state;
    if (state === 'open') drawScreen(ctx, canvas.width, canvas.height, ['ODA 35', 'KİLİDİ AÇILDI'], '#5dff9a');
    else if (state === 'ready') drawScreen(ctx, canvas.width, canvas.height, ['YEDEK TERMİNAL', 'HAZIR'], '#7ce3ff');
    else drawScreen(ctx, canvas.width, canvas.height, ['KURAL EKSİK', 'DUVAR YAZISI: 33'], '#ff7a70');
    map.needsUpdate = true;
  });
  p.watch(createUse(p.room, 0, 0.6, (player) => (has('kol34') ? null : {
    title: has('kod33') ? 'Terminali çalıştır' : 'Önce 33’teki duvar yazısını oku',
    run: has('kod33') ? () => {
      set('kol34');
      player.act('press');
      player.device('correct', 0.9);
    } : undefined,
  })));
}

function bend(): void {
  const veil = document.createElement('div');
  veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,#b36bff22,#3b0d6ecc);backdrop-filter:blur(7px) hue-rotate(70deg)';
  document.getElementById('app')?.append(veil);
  veil.animate([
    { opacity: 1, transform: 'scale(1.35) rotate(5deg)' },
    { opacity: 0.7, transform: 'scale(1.12) rotate(-3deg)', offset: 0.45 },
    { opacity: 0, transform: 'scale(1) rotate(0deg)' },
  ], { duration: BEND_TIME, easing: 'ease-out' }).onfinish = () => veil.remove();
}

function riftRoom(p: Parts): void {
  const { kit, theme } = p;
  const edge = theme.flat('#c07bff', 1.6);
  const fill = kit.light('#8b3dff', 0.4);
  const rift = new THREE.Group();
  rift.position.set(0, 1.35, RIFT_Z);
  kit.group.add(rift);
  const ring = kit.add(new THREE.TorusGeometry(1, 0.06, 6, 40), edge, 0, 0, 0, rift);
  ring.scale.set(RIFT_HALF, 1.3, 1);
  const core = kit.add(new THREE.CircleGeometry(1, 40), fill, 0, 0, 0, rift);
  fill.side = THREE.DoubleSide;
  core.castShadow = ring.castShadow = false;
  const swirls = [0.35, 0.6, 0.82].map((r) => kit.add(new THREE.TorusGeometry(r, 0.018, 4, 24, Math.PI * 1.4), edge, 0, 0, 0, rift));

  let open = -1;
  let time = 0;
  let last: number | null = null;
  p.watch(createUse(p.room, 0, 1.6, (player) => (open >= 0 ? null : {
    title: 'Yarığı aç',
    run: () => {
      open = 0;
      player.act('press');
      player.device('reveal', 1);
    },
  })));
  theme.hex(0.22, 0.9, theme.steel, 0, 0.45, 1.6);
  theme.hex(0.3, 0.12, edge, 0, 0.96, 1.6);
  kit.solid(0, 1.6, 0.4, 0.4, 1);
  p.tick((dt, player, inside, x, z) => {
    time += dt;
    if (!inside) open = -1;
    if (open >= 0) open = Math.min(1, open + dt * 1.4);
    rift.visible = open >= 0;
    rift.scale.set(Math.max(0.02, open), Math.min(1, Math.max(0, open) * 2), 1);
    core.scale.set(RIFT_HALF * 0.95, 1.25 + Math.sin(time * 5) * 0.04, 1);
    swirls.forEach((s, i) => (s.rotation.z = time * (i % 2 ? -2.4 : 1.8) + i));
    const side = inside ? z - RIFT_Z : null;
    const crossed = open >= 1 && side !== null && last !== null && side * last <= 0 && side !== last && Math.abs(x) < RIFT_HALF;
    last = side;
    if (!crossed) return;
    last = null;
    open = -1;
    bend();
    player.device('powerUp', 0.6);
    player.position.x -= p.room.center.x;
    player.position.z -= p.room.center.z;
  });
}

export const storyRooms: RoomModule[] = [
  make(11, '#8c5a5a', shadowStudy),
  make(15, '#4f8a55', (p) => {
    garden(p.kit, false);
    const timber = p.kit.mat('#ad6940', 0.68);
    const enamel = p.kit.mat('#234f48', 0.42, 0.35);
    const slat = new THREE.BoxGeometry(2.42, 0.072, 0.154);
    const frame = new THREE.Group();
    for (let i = 0; i < 4; i++) p.kit.add(slat, timber, 0, 0.52, -3.56 + i * 0.17, frame);
    for (let i = 0; i < 3; i++) {
      p.kit.add(slat, timber, 0, 0.72 + i * 0.18, -3.65 - i * 0.032, frame).rotation.x = 1.39;
    }
    const leg = new THREE.BoxGeometry(0.1, 0.5, 0.1);
    const rail = new THREE.BoxGeometry(0.105, 0.09, 0.72);
    for (const x of [-0.97, 0.97]) {
      for (const z of [-3.55, -3.05]) p.kit.add(leg, enamel, x, 0.25, z, frame);
      p.kit.add(rail, enamel, x, 0.445, -3.3, frame);
      p.kit.add(leg, enamel, x, 0.78, -3.71, frame).scale.y = 1.54;
    }
    p.kit.keep(batchDecor(p.kit.group, frame, new Set([timber])));
    p.kit.solid(0, -3.3, 2.42, 0.68, 0.556);
    p.kit.solid(0, -3.7, 2.42, 0.17, 1.15);
    note(p, 0, 0, 'Burada otururduk. Işık sönmeden önce.');
  }, true),
  make(16, '#5f7896', () => {}),
  make(17, '#9a7b45', p => {
    const trim = p.theme.flat('#ffc264', 0.6);
    const board = (w: number, h: number, d: number, x: number, y: number, z: number, mat = p.theme.steel) =>
      p.kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    board(2.3, 2.55, 0.12, 0, 1.28, -0.65, p.theme.dark);
    for (const x of [-1.1, 1.1]) {
      board(0.12, 2.55, 1.1, x, 1.28, -0.15);
      board(0.05, 2.36, 0.04, x, 1.28, 0.42, trim);
    }
    for (const y of [0.22, 1.34, 2.5]) board(2.2, 0.12, 1.1, 0, y, -0.15);
    for (let i = -3; i <= 3; i++) board(0.18, 0.048, 0.05, i * 0.27, 1.34, 0.41, trim);
    p.kit.solid(0, -0.15, 2.3, 1.1, 2.55);
    board(1.94, 0.045, 0.065, 0, 2.31, -0.12, trim);
    const hook = p.kit.add(new THREE.TorusGeometry(0.085, 0.016, 6, 18, 4.6), trim, 0, 2.25, -0.075);
    hook.rotation.z = -1.58;
    for (const side of [-1, 1]) {
      board(0.51, 0.048, 0.054, side * 0.23, 2.05, -0.075, trim).rotation.z = -side * 0.46;
    }
    board(0.91, 0.03, 0.04, 0, 1.94, -0.075, trim);
    board(0.84, 0.026, 0.42, 0, 0.293, -0.045, p.theme.dark);
    board(0.76, 0.016, 0.02, 0, 0.31, 0.158, trim);
    const glass=p.kit.mat('#74c7df',0.19,0.25);
    glass.transparent=true;
    glass.opacity=0.33;
    glass.depthWrite=false;
    const panels=[-1,1].map(side=>{
      const hinge=new THREE.Group();
      p.kit.group.add(hinge);
      hinge.position.set(side*1.1,0,0.47);
      p.kit.add(new THREE.BoxGeometry(1.08,2.24,0.048),glass,-side*0.55,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.06,2.28,0.08),p.theme.steel,-side*1.065,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.05,0.36,0.1),trim,-side*0.94,1.22,0.06,hinge);
      return {hinge,side};
    });
    let opened=has('disli')?1:0;
    p.tick((dt,player)=>{
      if(player.previewTime!==undefined){
        const t=player.previewTime;
        opened=THREE.MathUtils.smoothstep(t,0.23,1.65);
        if(t>=0.23 && t-dt<0.23) player.device('creak',0.8);
      }else opened=THREE.MathUtils.damp(opened,has('disli')?1:0,5,dt);
      for(const {hinge,side} of panels) hinge.rotation.y=side*opened*1.62;
    });
  }),
  make(21, '#4a5368', (p) => note(p, 0, 0, 'Duvarda günler sayılmış. Sayım 212’de kesiliyor.')),
  make(26, '#5c4a7d', shadowRoom),
  make(28, '#5a6e62', p => {
    const plate = p.disc(0, 0, 0.95, '#8b95a5', 0.12);
    const mark = beacon(p.kit.group, 0, 1, 0);
    p.tick((dt, player, inside, x, z) => {
      if (inside && !has('kol28') && Math.hypot(x, z) < 0.95 && player.position.y < 0.16) {
        set('kol28');
        player.cue('solve');
        showNotice('Eşik açıldı · 27');
      }
      plate.position.y = has('kol28') ? -0.03 : 0.07;
      mark(dt, !has('kol28'));
    });
  }),
  make(34, '#3f6b5e', terminal),
  make(35, '#4d6fa8', riftRoom),
  make(36, '#55607a', (p) => CORES.forEach((core, i) => {
    const line = p.disc(0, (i - 1) * 0.9, 0.3, core.color);
    p.tick(() => (line.visible = has(core.flag)));
  })),
];
