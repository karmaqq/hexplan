import * as THREE from 'three';
import type { RoomState } from '../core/world';
import type { Box, RoomModule, RoomRuntime } from './types';
import { game } from '../core/GameState';
import { createLadder } from '../world/ladders';
import { createItemModel } from '../player/items';

/* ODA 2 — YANKI PİSTİ
   Kaidede E: parkur yükselir; bitince ya da odadan çıkınca iner. Her adım zeminde dalga yayar;
   dalganın rengi ve boyu gürültü seviyesidir:
   eğil (1), yürü (2), koş (3), zıpla (4), düş (5), sus (0). */

const COLORS = ['#e8f4ff', '#35e0ff', '#4dff88', '#ffd93d', '#ff8a3d', '#ff3df0'].map((c) => new THREE.Color(c));
const WANT = [1, 2, 3, 4, 5, 0];
const RIPPLES = 24;
/* ═══ YERLEŞİM ═══ İnce ayar buradan yapılır.
   x, z: oda merkezine göre metre (+x: 8 numaralı kapı, -z: 0 ile 1 arası).
   donus: derece; pozitif değer yukarıdan bakınca saat yönünün tersine çevirir.
   Yapı taşınırsa bitiş dairesini (halkalar) ve yolu da taşıyın. */
const LAYOUT = {
  tunel: { x: 0, z: -4.4, donus: 90 },
  bariyer: { x: 2.1, z: 7.8, donus: 0 },
  kule: { x: -4.2, z: 7.2, donus: 0 },
  kaide: { x: 0, z: 0 },
  tablo: { x: 5.05, z: 8.75, donus: -150 },
  /** Adım bitiş daireleri: eğil, yürü, koş, zıpla, düş, bekle */
  halkalar: [[0, -7.4], [8, -3.2], [5.6, 6.4], [0, 7.8], [-4.4, 4.4], [-1.7, 1.2]],
  /** Ok yolları (x0, z0, x1, z1): eğil, yürü, koş */
  yollar: [[0, -2.4, 0, -6.4], [1.6, -7.7, 7, -4.6], [8.6, -1.6, 6.4, 4.8]],
};
const MARKS = LAYOUT.halkalar;
const PATHS = LAYOUT.yollar;

const VERT = `varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position,1.); p = position.xz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = `
uniform float time; uniform vec4 rip[${RIPPLES}]; uniform vec3 pal[6]; varying vec2 p;
void main(){
  vec2 cell = floor(p/.34), f = fract(p/.34)-.5;
  float dotm = 1.-smoothstep(.22,.34,length(f));
  vec3 col = vec3(.012,.018,.04) + vec3(.03,.06,.12)*dotm*(.7+.3*sin(time*1.3+cell.x*.6+cell.y*.4));
  for(int i=0;i<${RIPPLES};i++){
    float age = time-rip[i].z, lv = rip[i].w;
    if(age<0.||age>3.) continue;
    float d = length(p-rip[i].xy), front = age*(1.4+lv*.8), x = d-front;
    float wave = (.5+.5*cos(x*(9.-lv))) * exp(-abs(x)*(2.6-lv*.3)) * exp(-age*(2.2-lv*.3));
    col += pal[int(lv)] * wave * (.35+.9*dotm) * (.6+lv*.18);
  }
  float ring = 1.-smoothstep(.02,.06,abs(fract(length(p)/2.2)-.5)*2.2);
  col += vec3(.02,.09,.14)*ring;
  gl_FragColor = vec4(col,1.);
}`;

function buildRoom02(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.position.set(room.center.x, 0, room.center.z);
  const course = new THREE.Group();
  group.add(course);

  const std = (color: string, glow = 0, metalness = 0.6) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.35, emissive: color, emissiveIntensity: glow });
  const hull = std('#27324a'), trim = std('#8fa4c8'), neon = COLORS.map((c) => std('#' + c.getHexString(), 0.9));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = course) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cube = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  /* Yapılar kendi yerel ekseninde kurulur; konum ve dönüş LAYOUT'tan gelir */
  const obstacles: Box[] = [];
  const parts: { box: Box; y0: number; y1: number }[] = [];
  type Place = { x: number; z: number; donus: number };
  const structure = (at: Place) => {
    const g = new THREE.Group();
    const rot = THREE.MathUtils.degToRad(at.donus);
    g.position.set(at.x, 0, at.z);
    g.rotation.y = rot;
    course.add(g);
    /** Yerel nokta -> dünya */
    const world = (lx: number, lz: number) => ({
      x: room.center.x + at.x + lx * Math.cos(rot) + lz * Math.sin(rot),
      z: room.center.z + at.z - lx * Math.sin(rot) + lz * Math.cos(rot),
    });
    /* Parkur inikken kutu zeminin altında tutulur (nesne paylaşılır) */
    const solid = (lx: number, lz: number, w: number, d: number, y0: number, y1: number) => {
      const box = { ...world(lx, lz), w, d, rot, y0: -9, y1: -9 };
      obstacles.push(box);
      parts.push({ box, y0, y1 });
    };
    return { g, rot, world, solid };
  };

  /* 1: eğilme tüneli (yalnız C ile geçilir) */
  const tunnel = structure(LAYOUT.tunel);
  for (const x of [-1.5, -0.5, 0.5, 1.5]) {
    for (const z of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.11, 0.15, 1.6, 8), hull, x, 0.8, z, tunnel.g);
      add(new THREE.TorusGeometry(0.15, 0.03, 8, 20), neon[1], x, 0.25, z, tunnel.g).rotation.x = Math.PI / 2;
      tunnel.solid(x, z, 0.25, 0.25, 0, 1.75);
    }
    add(cube(0.4, 0.28, 2.2), hull, x, 1.6, 0, tunnel.g);
    add(cube(0.42, 0.05, 1.8), neon[1], x, 1.47, 0, tunnel.g);
    tunnel.solid(x, 0, 0.4, 2.2, 1.45, 1.75);
  }

  /* 2 ve 3: seyrek 3, sık 5 ok; yolun yönünü gösterir */
  [3, 5].forEach((count, n) => {
    const [x0, z0, x1, z1] = PATHS[n + 1];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const g = new THREE.Group();
      g.position.set(x0 + (x1 - x0) * t, 0.06, z0 + (z1 - z0) * t);
      g.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      for (const s of [-1, 1]) add(cube(0.14, 0.04, 0.8), neon[n + 2], s * 0.26, 0, 0, g).rotation.y = -s * 0.75;
      course.add(g);
    }
  });

  /* 4: sıçrama noktası (+x yanı) ve bariyer */
  const barrier = structure(LAYOUT.bariyer);
  add(new THREE.RingGeometry(0.45, 0.6, 6).rotateX(-Math.PI / 2), neon[4], 1.4, 0.06, -0.1, barrier.g);
  add(cube(0.22, 0.14, 1.9), neon[4], 0, 0.5, 0, barrier.g);
  for (const z of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.1, 0.18, 1.5, 8), trim, 0, 0.75, z, barrier.g);
    add(new THREE.OctahedronGeometry(0.18), neon[4], 0, 1.7, z, barrier.g);
  }
  barrier.solid(0, 0, 0.25, 2, 0, 0.55);

  /* 5: kule; merdiven yerel +x yüzünde */
  const tower = structure(LAYOUT.kule);
  add(cube(1.4, 2.3, 1.9), hull, 0, 1.15, 0, tower.g);
  add(cube(1.5, 0.1, 2), trim, 0, 2.35, 0, tower.g);
  tower.solid(0, 0, 1.5, 2, 0, 2.4);
  const { mesh: ladderMesh, ladder } = createLadder(
    { ...tower.world(0.75, 0), rot: tower.rot, height: 2.4 }, trim, neon[5],
  );
  ladderMesh.position.x = 0.75;
  tower.g.add(ladderMesh);

  /* Zemin, başlangıç plakası, hedef dairesi */
  const uniforms = {
    time: { value: 0 },
    rip: { value: Array.from({ length: RIPPLES }, () => new THREE.Vector4(0, 0, -9, 0)) },
    pal: { value: COLORS },
  };
  const floorGeo = new THREE.CircleGeometry(radius * 0.97, 6, Math.PI / 6).rotateX(-Math.PI / 2);
  add(floorGeo, new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG }), 0, 0.02, 0, group);
  const mark = add(new THREE.TorusGeometry(1.1, 0.05, 8, 48), std('#ffffff', 1), 0, 0.09, 0, group);
  mark.rotation.x = Math.PI / 2;

  const PX = LAYOUT.kaide.x, PZ = LAYOUT.kaide.z;
  /* Kaide: ince, yuvarlak sütun; üstü açık, kulaklık her yönden görünür */
  const profile = [[0, 0], [0.95, 0], [0.9, 0.08], [0.42, 0.2], [0.2, 0.45], [0.22, 0.75], [0.55, 0.92], [0.5, 0.98], [0, 0.95]];
  add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), std('#cfd8ea', 0.08, 0.85), PX, 0, PZ, group);
  const halos = [[0.56, 0.99], [0.97, 0.05], [0.24, 0.6]].map(([r0, y]) => {
    const h = add(new THREE.TorusGeometry(r0, 0.025, 8, 64), neon[1], PX, y, PZ, group);
    h.rotation.x = Math.PI / 2;
    return h;
  });
  obstacles.push({ x: room.center.x + PX, z: room.center.z + PZ, w: 1.2, d: 1.2, y0: 0, y1: 1 });
  const headset = createItemModel('headset');
  headset.name = 'reward-headset';
  const fly = createItemModel('headset');
  fly.visible = false;
  group.add(headset, fly);

  /* Duvar ipucu: adımların renk ve dalga boyu, soldan sağa */
  const wall = new THREE.Group();
  wall.position.set(LAYOUT.tablo.x, 0, LAYOUT.tablo.z);
  wall.rotation.y = THREE.MathUtils.degToRad(LAYOUT.tablo.donus);
  group.add(wall);
  add(cube(7.4, 2.4, 0.08), std('#0b1020'), 0, 2.4, 0, wall);
  const bars = WANT.flatMap((lv, i) =>
    [0, 1, 2, 3, 4].map((b) => {
      const h = lv === 0 ? 0.06 : lv * 0.34 * (1 - Math.abs(b - 2) * 0.25);
      const m = add(cube(0.12, h, 0.06), neon[lv], -3 + i * 1.2 + (b - 2) * 0.18, 2.4, 0.08, wall);
      return { m, i, b };
    }),
  );

  let up = false, rise = 0, step = 0, progress = 0, wrong = 0, clock = 0, next = 0, slot = 0, doneAt = 0;
  let peakY = 0, inside = false, open = game.soundSolved ? 1 : 0, taken = game.headsetTaken, flight = 1;
  const promptAt = new THREE.Vector3(room.center.x + PX, 1.4, room.center.z + PZ);
  /* Parkur tamamen gizliyken ve kaidede kulaklık yokken başlatılır: E yazıları çakışmaz */
  const canStart = () => inside && !up && rise === 0 && flight >= 1 && (!game.soundSolved || taken) && Math.hypot(local.x - PX, local.z - PZ) < 1.9;
  const last = new THREE.Vector3(), local = new THREE.Vector3();
  let toggle = false, shown = 0, shownFor = 0;
  let crouchKey = false;
  const onCrouch = (e: KeyboardEvent) => {
    if (e.code === 'KeyC') crouchKey = e.type === 'keydown';
  };
  window.addEventListener('keydown', onCrouch);
  window.addEventListener('keyup', onCrouch);
  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'KeyE' && !e.repeat && canStart()) toggle = true;
  };
  window.addEventListener('keydown', onKey);

  const ripple = (level: number, x = local.x, z = local.z) =>
    uniforms.rip.value[slot++ % RIPPLES].set(x, z, clock, level);

  return {
    group,
    obstacles,
    ladders: [ladder],
    prompt: () =>
      canStart()
        ? { title: 'Parkuru başlat', at: promptAt, ready: true }
        : null,
    surface: 'floor',
    focus: { roomId: room.id, focalLabel: 'Yankı Pisti', focalOffset: [0, 1, 0], focalYaw: 0, interactRadius: 1.2, decisionKey: 'noise_control' },
    update: (dt, _uv, player) => {
      clock += dt;
      uniforms.time.value = clock;
      inside = player.roomId === room.id;
      local.copy(player.position).sub(group.position);
      const dist = Math.hypot(local.x - last.x, local.z - last.z);
      const y = local.y;

      /* Zıplama ile düşüşü iniş yüksekliği ayırır */
      peakY = Math.max(peakY, y);
      const impact = inside && player.impact;
      const level = impact ? (peakY - y > 1.6 ? 5 : 4) : inside ? player.noise : 0;
      if (impact || Math.abs(y - last.y) < 0.001) peakY = y;
      last.copy(local);

      if (impact) {
        ripple(level);
        ripple(level, local.x + 0.01);
      } else if (level > 0 && clock >= next) {
        ripple(level);
        next = clock + [0, 0.55, 0.38, 0.24, 0.3][level];
      }

      if (toggle) {
        toggle = false;
        up = true;
        step = progress = wrong = 0;
        ripple(0, PX, PZ);
        player.mechanical('doorOpen');
      }

      if (up && rise === 1 && inside && step < WANT.length) {
        const want = WANT[step];
        let done = false;
        /* Her adım yalnız bitiş dairesinin içinde tamamlanır */
        const inRing = Math.hypot(local.x - MARKS[step][0], local.z - MARKS[step][1]) < (want >= 4 ? 1.6 : 1.2);
        if (step < 3) {
          const [x0, z0, x1, z1] = PATHS[step];
          const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
          const t = THREE.MathUtils.clamp(((local.x - x0) * dx + (local.z - z0) * dz) / (len * len), 0, 1);
          const onPath = Math.hypot(local.x - x0 - dx * t, local.z - z0 - dz * t) < 1.2;
          if (onPath && !inRing) {
            if (level === want) {
              progress = Math.min(1, progress + dist / (len * 0.65));
              wrong = 0;
            } else if (level > 0) wrong += dt;
            if (wrong > 0.8) {
              progress = wrong = 0;
              for (let k = 0; k < 3; k++) ripple(4);
              player.cue('fail');
            }
          }
          done = inRing && progress >= 1;
        } else if (want >= 4) {
          done = impact && level === want && inRing;
        } else {
          /* Bekleme: dairede ayakta ve kıpırtısız */
          progress = inRing && !crouchKey && level === 0 && dist < 0.004 ? progress + dt / 2 : 0;
          done = progress >= 1;
        }
        if (done) {
          ripple(want, MARKS[step][0], MARKS[step][1]);
          step++;
          progress = wrong = 0;
          if (step === WANT.length) {
            game.soundSolved = true;
            doneAt = clock;
            for (let i = 0; i < 6; i++) ripple(i, 0, 0);
            player.cue('solve');
          } else player.cue('step', 1 + step * 0.14);
        }
      }
      // Bitince parkur kendiliğinden iner
      if (up && step === WANT.length && clock - doneAt > 4 && Math.hypot(local.x - PX, local.z - PZ) < 5) up = false;

      /* Odadan çıkılınca parkur iner */
      if (up && !inside) {
        up = false;
        player.mechanical('doorClose');
      }

      /* Parkur yükselir / iner */
      rise = THREE.MathUtils.clamp(rise + (up ? dt : -dt) / 1.2, 0, 1);
      const k = THREE.MathUtils.smoothstep(rise, 0, 1);
      course.visible = rise > 0;
      ladder.active = rise === 1;
      course.scale.y = Math.max(0.001, k);
      for (const p of parts) {
        p.box.y0 = rise === 1 ? p.y0 : -9;
        p.box.y1 = rise === 1 ? p.y1 : -9;
      }

      const active = up && step < WANT.length;
      const [mx, mz] = active ? MARKS[step] : [PX, PZ];
      mark.visible = active;
      mark.position.set(mx, 0.09, mz);
      mark.material = neon[active ? WANT[step] : game.soundSolved ? 2 : 1];
      mark.scale.setScalar(1 + 0.04 * Math.sin(clock * 4));
      /* Kulaklık sütunun üstünden yükselir */
      open = THREE.MathUtils.clamp(open + (game.soundSolved ? dt / 1.6 : -dt), 0, 1);
      const lift = THREE.MathUtils.smoothstep(open, 0, 1);
      headset.visible = game.soundSolved && !game.headsetTaken;
      headset.position.set(PX, 1 + lift * 0.65 + Math.sin(clock * 2) * 0.05, PZ);
      headset.scale.setScalar(0.5 + lift * 1.7);
      headset.rotation.y += dt * 1.2;
      halos.forEach((h, i) => h.scale.setScalar(1 + 0.02 * Math.sin(clock * 3 + i)));
      /* E ile alınca kulaklık yay çizerek başa uçar */
      if (game.headsetTaken && !taken) {
        taken = true;
        flight = 0;
        ripple(5, PX, PZ);
      }
      flight = Math.min(1, flight + dt / 0.8);
      fly.visible = flight < 1;
      fly.position.lerpVectors(headset.position, local.clone().setY(local.y + 1.7), THREE.MathUtils.smoothstep(flight, 0, 1));
      fly.position.y += Math.sin(flight * Math.PI) * 0.7;
      fly.scale.setScalar(2.2 - flight * 1.2);
      fly.rotation.y += dt * 9;
      /* İpucu tablosu: boşta durur, yalnız çıkan sesin rengi oynar */
      shownFor = Math.max(0, shownFor - dt);
      if (level > 0) {
        shown = level;
        shownFor = level >= 4 ? 0.8 : 0.3;
      }
      const sound = shownFor > 0 ? shown : up && step === 5 && progress > 0 ? 0 : -1;
      for (const { m, i, b } of bars) m.scale.y = WANT[i] === sound ? 1 + 0.5 * Math.sin(clock * 12 - b) : 1;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onCrouch);
      window.removeEventListener('keyup', onCrouch);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.parent !== headset) o.geometry.dispose();
      });
    },
  };
}

export const room02: RoomModule = { id: 2, build: buildRoom02 };
