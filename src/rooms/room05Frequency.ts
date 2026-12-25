import * as THREE from 'three';
import { game } from '../core/GameState';
import { CONFIG } from '../core/world';
import { buildDecor, onWall } from './room05Decor';
import { PIT, createBreaker, createConsole, createHatch, createKitTracker, createNiche, createValve } from './room05Devices';
import { ZONE, setZone } from '../world/zones';
import { UV_CODE } from './room01UvCode';
import type { RoomState } from '../core/world';
import type { RoomModule, RoomPlayerState, RoomRuntime } from './types';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA 5 — KÖR FREKANS                              */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Kazan dairesi. Kulaklık takılı değilken (Q) iz duyulmaz ve görünmez.       */
/*  İz bulunur (2 sn kıpırdamadan) -> gizli düzenek ortaya çıkar -> E:          */
/*  1) duvarda şalter, 2) duvarda vana, 3) yerden yükselen şifre paneli         */
/*  (oda 1'in UV şifresi; nişangâhla tıkla ya da klavyeden yaz).                */
/*  Üçü bitince kapağın kilidi açılır; kapağı oyuncu E ile açar. İlerleme       */
/*  kalıcıdır. Açık bölmeye düşen elektriğe çarpılır ve ölür; sigorta kenardan alınır. */

/* ═══ YERLEŞİM ═══ İnce ayar buradan yapılır.
   Oda merkezine göre; x ve z metre cinsindendir. */
const LAYOUT = {
  /** İzler (sırayla). Duvar: açı (derece) ve duvar boyunca kayma. Zemin: açı ve yarıçap oranı */
  izler: [
    { tur: 'salter', aci: 60, kayma: -3.5 },
    { tur: 'vana', aci: 240, kayma: 3.5 },
    { tur: 'panel', aci: 160, uzak: 0.45 },
  ],
  /** Zemin kapağı: sigortanın durduğu yer. core/GameState.ts içindeki SPAWNS ile aynı olmalı */
  kapak: { x: 0, z: -3 },
};

/** İzin duvar üstündeki yüksekliği ve önünde durulan noktanın duvardan payı */
const PANEL_Y = 1.35;
const STAND_OFF = 0.9;
/** Düzeneğe erişim */
const USE_REACH = 1.5;
/** Bu mesafeden uzakta nabız yalnız çok zayıf duyulur (m) */
const HEAR = 14;
/** Kaynağın üstü sayılan yarıçap (m) */
const LOCK_RADIUS = 1.1;
/** Kaynağın üstünde kıpırdamadan geçirilecek süre (sn) */
const DWELL = 2;
/** Bunun altındaki hız "kıpırdamıyor" sayılır (birim/sn) */
const STILL_SPEED = 0.4;
/** Kaynağın bir sonraki noktaya sıçrama süresi (sn) */
const FLEE_TIME = 0.9;
/** Bölmede elektriğe çarpılma süresi (sn) */
const SHOCK_TIME = 3;
/** Toz bulutundaki parça sayısı ve yarıçapı (m) */
const MOTES = 360;
const CLOUD_RADIUS = 1.5;

/** Yürüyüş gürültüsü nabzı ne kadar bastırır: dururken net, eğilerek zayıf, yürürken ve koşarken boğuk */
function masking(still: boolean, noise: number): number {
  if (still) return 1;
  if (noise <= 1) return 0.45;
  return noise === 2 ? 0.12 : 0.04;
}

function buildRoom05(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-5-frequency';
  group.position.set(room.center.x, 0, room.center.z);

  const kit = createKitTracker();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => (materials.push(m), m);
  const face = (radius * Math.sqrt(3)) / 2 - CONFIG.world.wallThickness / 2;
  const hatchAt = LAYOUT.kapak;
  // Kazan dairesi her yerden loş ve isli görünür
  setZone(ZONE.boiler, room.center.x, room.center.z, (radius * Math.sqrt(3)) / 2, 0.62, '#1b100c', 0.03);

  const hidden = LAYOUT.izler.flatMap((iz) => (iz.kayma === undefined ? [] : [[iz.aci, iz.kayma] as const]));
  const decor = buildDecor(group, room.center.x, room.center.z, face, wallHeight, hidden);
  const obstacles = [...decor.obstacles];

  const hx = room.center.x + hatchAt.x;
  const hz = room.center.z + hatchAt.z;
  const hatch = createHatch(kit);
  hatch.group.position.set(hatchAt.x, 0, hatchAt.z);
  group.add(hatch.group);
  // Açık bölme: taban aşağıda, içerideyken dört yandan duvar
  const pitBox = { x: hx, z: hz, w: PIT.w, d: PIT.d, y0: -PIT.depth - 1, y1: -PIT.depth, pit: 0 };
  obstacles.push(pitBox);
  const pitWalls = [
    { x: hx - PIT.w / 2 - 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx + PIT.w / 2 + 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx, z: hz - PIT.d / 2 - 0.3, w: PIT.w, d: 0.6 },
    { x: hx, z: hz + PIT.d / 2 + 0.3, w: PIT.w, d: 0.6 },
  ].map((b) => ({ ...b, y0: -PIT.depth, y1: -0.05 }));
  obstacles.push(...pitWalls);
  /* ─────────────── İzler ve düzenekler ─────────────── */
  const breaker = createBreaker(kit);
  const valve = createValve(kit);
  const panel = createConsole(kit);
  const niches: ReturnType<typeof createNiche>[] = [];
  const post = new THREE.Group();
  const postBox = { x: 0, z: 0, w: 0.8, d: 0.6, y0: 0, y1: 0 };
  const lids: { mesh: THREE.Mesh; s: number }[] = [];

  const sources = LAYOUT.izler.map((iz) => {
    const anchor = new THREE.Object3D();
    if (iz.kayma !== undefined) {
      const wall = onWall(face, iz.aci, iz.kayma);
      const trace = onWall(face, iz.aci, iz.kayma, 0.14);
      const stand = onWall(face, iz.aci, iz.kayma, STAND_OFF);
      anchor.position.set(trace.x, PANEL_Y, trace.z);
      anchor.rotation.y = wall.rot;
      const niche = createNiche(kit, iz.tur === 'salter' ? breaker.group : valve.group);
      niche.group.position.set(wall.x, PANEL_Y, wall.z);
      niche.group.rotation.y = wall.rot;
      group.add(niche.group);
      niches.push(niche);
      return { floor: false, anchor, stand: new THREE.Vector2(stand.x, stand.z), at: new THREE.Vector2(wall.x, wall.z) };
    }
    const a = THREE.MathUtils.degToRad(iz.aci);
    const stand = new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(radius * (iz.uzak ?? 0.5));
    const at = stand.clone().setLength(stand.length() + 1.1);
    anchor.position.set(stand.x, 0.04, stand.y);
    anchor.rotation.x = -Math.PI / 2;
    post.position.set(at.x, -2, at.y);
    post.rotation.y = Math.atan2(stand.x - at.x, stand.y - at.y);
    post.add(panel.group);
    group.add(post);
    // Panel yerden çıkmadan önce zeminde iz bırakmayan iki kapak
    const lidMat = kit.std('#2a211e', 0.35, 0.75);
    for (const s of [-1, 1]) {
      const mesh = kit.box(group, lidMat, 0.5, 0.012, 0.6, at.x, 0.007, at.y);
      mesh.rotation.y = post.rotation.y;
      lids.push({ mesh, s });
    }
    postBox.x = room.center.x + at.x;
    postBox.z = room.center.z + at.y;
    obstacles.push(postBox);
    return { floor: true, anchor, stand, at };
  });

  /* Klavyeyle giriş kutusu */
  const entry = document.createElement('div');
  entry.className = 'hud-card';
  entry.style.cssText = 'position:absolute;left:50%;top:18%;transform:translateX(-50%);display:none;text-align:center;padding:10px 18px;';
  const title = document.createElement('div');
  title.textContent = 'Güvenlik kodu';
  const field = document.createElement('input');
  field.readOnly = true;
  field.tabIndex = -1;
  field.placeholder = '_ _ _ _';
  field.style.cssText = 'width:150px;margin-top:6px;text-align:center;font:bold 26px monospace;letter-spacing:8px;background:#07181a;color:#7dffea;border:2px solid #2c5560;border-radius:6px;';
  entry.append(title, field);
  document.getElementById('app')?.append(entry);

  /* ─────────────── Titreyen toz: kaynağın görsel karşılığı ─────────────── */
  const dot = document.createElement('canvas');
  dot.width = dot.height = 64;
  const dctx = dot.getContext('2d');
  if (dctx) {
    const grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 64, 64);
  }
  const dotTex = new THREE.CanvasTexture(dot);

  const marker = new THREE.Group();
  group.add(marker);
  const baseX = new Float32Array(MOTES);
  const baseZ = new Float32Array(MOTES);
  const seed = new Float32Array(MOTES);
  const pos = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) {
    const r = CLOUD_RADIUS * Math.pow(Math.random(), 0.8);
    const a = Math.random() * Math.PI * 2;
    baseX[i] = Math.cos(a) * r;
    baseZ[i] = Math.sin(a) * r;
    seed[i] = Math.random();
  }
  const cloudGeo = new THREE.BufferGeometry();
  cloudGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometries.push(cloudGeo);
  const cloudMat = track(new THREE.PointsMaterial({
    color: '#9fefff', size: 0.085, map: dotTex, transparent: true, opacity: 0, depthWrite: false,
  }));
  const cloud = new THREE.Points(cloudGeo, cloudMat);
  cloud.frustumCulled = false;
  cloud.visible = false;
  marker.add(cloud);

  /** Kilit yarıçapını gösteren ince halka ve süre dolarken dolan daire */
  const ringGeo = new THREE.RingGeometry(0.62, 0.68, 48);
  const fillGeo = new THREE.CircleGeometry(0.65, 40);
  geometries.push(ringGeo, fillGeo);
  const ringMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const fillMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  ring.position.z = 0.03;
  fill.position.z = 0.025;
  marker.add(ring, fill);

  /* ─────────────── Durum ─────────────── */
  const COUNT = sources.length;
  let elapsed = 0;
  let located = false; // sıradaki iz bulundu, düzenek kullanılmayı bekliyor
  let dwell = 0;
  let fleeT = 1;
  let nextPing = 0;
  let fade = 0;
  let instant = true; // ilk karede kayıttaki hal animasyonsuz kurulur
  let hasLast = false;
  let inside = false;
  let player: RoomPlayerState | null = null;
  let code = '';
  let verdict: 'entry' | 'ok' | 'bad' = 'entry';
  let wait = 0; // karar ekranda kalırken ya da kapak açılırken geçen süre
  let opening = -1;
  const last = new THREE.Vector2();
  const here = new THREE.Vector2();

  const done = () => Math.min(COUNT, game.listenSolved ? COUNT : game.listenStep);
  const near = (p: THREE.Vector2, reach: number) => here.distanceTo(p) < reach;
  const typing = () => inside && located && done() === 2 && near(sources[2].stand, USE_REACH);
  const hatchNear = () => inside && !game.hatchOpen && Math.hypot(here.x - hatchAt.x, here.y - hatchAt.z) < 2;

  const finish = () => {
    game.listenStep = done() + 1;
    located = false;
    if (game.listenStep >= COUNT) {
      game.listenSolved = true;
      player?.cue('solve');
    } else {
      fleeT = 0;
      nextPing = 1;
      player?.locate('flee', 0.8, 0);
    }
  };

  const press = (key: string) => {
    if (!player || !typing() || verdict !== 'entry') return;
    player.device('key', 0.8);
    player.act('press');
    if (key === '⌫') code = code.slice(0, -1);
    else if (code.length < 4) code += key;
    if (code.length < 4) return;
    verdict = code === UV_CODE ? 'ok' : 'bad';
    wait = 1.2;
    player.device(verdict === 'ok' ? 'correct' : 'wrong', 0.9);
  };

  /** Şalter ve vana: karakter yanaşır, iş bitince düzenek sayılır */
  let working = -1;
  const use = (i: number) => {
    if (!player) return;
    const src = sources[i];
    const time = i === 0 ? 1 : 2.6;
    player.station(room.center.x + src.stand.x, room.center.z + src.stand.y, room.center.x + src.at.x, room.center.z + src.at.y, time);
    player.act(i === 0 ? 'lever' : 'valve');
    player.device(i === 0 ? 'lever' : 'valve', 0.9);
    working = i;
    wait = time;
  };

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLInputElement).type === 'text' && e.target !== field) return;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    if (typing() && (digit !== undefined || e.code === 'Backspace')) {
      // Şifre yazılırken rakamlar slot seçmez
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) press(digit ?? '⌫');
      return;
    }
    if (e.code !== 'KeyE' || e.repeat || !player || !inside) return;
    if (located && working < 0 && done() < 2 && near(sources[done()].stand, USE_REACH)) use(done());
    else if (game.listenSolved && hatchNear() && opening < 0) {
      player.station(player.position.x, player.position.z, hx, hz, 1);
      player.act('pull');
      opening = 0.45;
    }
  };
  const caster = new THREE.Raycaster();
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || !document.pointerLockElement || !player || !typing()) return;
    caster.ray.copy(player.aim());
    const hit = caster.intersectObjects(panel.buttons, false)[0];
    if (hit) press(hit.object.userData.key as string);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('mousedown', onClick);

  return {
    group,
    obstacles,
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Kör Frekans',
      focalOffset: [0, 1.4, -3],
      focalYaw: 0,
      interactRadius: 3,
      decisionKey: 'headset_check',
    },
    prompt: () => {
      if (!inside) return null;
      const i = done();
      if (located && working < 0 && i < 2 && near(sources[i].stand, USE_REACH)) {
        const at = sources[i].at;
        return {
          title: i === 0 ? 'Şalteri kaldır' : 'Vanayı çevir',
          at: new THREE.Vector3(room.center.x + at.x, 2.1, room.center.z + at.y),
          ready: true,
        };
      }
      if (!hatchNear() || opening >= 0) return null;
      const open = game.listenSolved;
      return { title: open ? 'Aç' : 'Kilitli', at: new THREE.Vector3(hx, 0.7, hz), ready: open, go: open };
    },
    update: (dt, _uv, state) => {
      player = state;
      elapsed += dt;
      inside = state.roomId === room.id;
      const px = state.position.x - room.center.x;
      const pz = state.position.z - room.center.z;
      here.set(px, pz);
      let speed = hasLast ? Math.hypot(px - last.x, pz - last.y) / Math.max(dt, 0.001) : 0;
      if (speed > 20) speed = 0; // ışınlanma
      last.set(px, pz);
      hasLast = true;

      if (wait > 0) {
        wait -= dt;
        if (wait <= 0) {
          if (working >= 0) {
            working = -1;
            finish();
          } else {
            if (verdict === 'ok') finish();
            code = '';
            verdict = 'entry';
          }
        }
      }
      if (opening >= 0 && !game.hatchOpen) {
        opening -= dt;
        if (opening <= 0) {
          game.hatchOpen = true;
          state.device('hatch', 1);
        }
      }

      const step = done();
      const worn = game.headsetOn && step < COUNT;
      const still = speed < STILL_SPEED && state.noise <= 1 && !state.impact;
      if (!inside) {
        dwell = 0;
        code = '';
      }

      if (fleeT < 1) fleeT = Math.min(1, fleeT + dt / FLEE_TIME);
      const target = sources[Math.min(step, COUNT - 1)];
      const dx = target.stand.x - px;
      const dz = target.stand.y - pz;
      const dist = Math.hypot(dx, dz);
      const live = inside && worn && !located && fleeT >= 1;

      if (live && dist < LOCK_RADIUS && still) dwell = Math.min(DWELL, dwell + dt);
      else dwell = Math.max(0, dwell - dt * 2);
      const dwellK = dwell / DWELL;

      // Bakış yönünün sağı: (-cos yaw, sin yaw). Tam üstündeyken kayma kalmaz
      const side = dist > 0.001 ? (-Math.cos(state.yaw) * dx + Math.sin(state.yaw) * dz) / dist : 0;
      const pan = side * THREE.MathUtils.smoothstep(dist, 0.3, 2);

      if (live && dwell >= DWELL) {
        located = true;
        dwell = 0;
        state.cue('step', 1 + step * 0.25);
        state.device('reveal', 0.9, pan);
      }

      const close = THREE.MathUtils.clamp(1 - dist / HEAR, 0, 1);
      if (live) {
        nextPing -= dt;
        if (nextPing <= 0) {
          const drive = Math.max(close, dwellK);
          nextPing = THREE.MathUtils.lerp(1.8, 0.3, Math.pow(drive, 0.8));
          const gain = (0.1 + 0.9 * close * close) * masking(still, state.noise);
          if (gain > 0.02) state.locate('pulse', Math.min(1, gain), pan, 0.9 + 0.35 * close + 0.45 * dwellK);
        }
      }
      /* İz: yüzeye yapışık titreşen toz; sıçrarken yay çizer */
      const k = THREE.MathUtils.smootherstep(fleeT, 0, 1);
      const arc = Math.sin(Math.PI * fleeT);
      const from = sources[Math.max(0, Math.min(step, COUNT - 1) - 1)].anchor;
      const to = target.anchor;
      marker.position.lerpVectors(from.position, to.position, k);
      marker.position.y += arc * 1.6;
      marker.quaternion.slerpQuaternions(from.quaternion, to.quaternion, k);

      fade = THREE.MathUtils.damp(fade, worn && !located ? 1 : 0, 4, dt);
      const shimmer = THREE.MathUtils.smoothstep(7 - dist, 0, 5.8);
      marker.visible = fade > 0.01;
      if (marker.visible) {
        cloudMat.opacity = fade * (0.12 + 0.7 * shimmer);
        const spread = (target.floor ? 1 : 0.7) * (1 + arc);
        const jitter = 0.015 + 0.07 * shimmer;
        const bounce = 0.03 + 0.14 * shimmer;
        for (let i = 0; i < MOTES; i++) {
          const s = seed[i];
          const n = i * 3;
          pos[n] = baseX[i] * spread + Math.sin(elapsed * 37 + s * 61) * jitter;
          pos[n + 1] = baseZ[i] * spread + Math.cos(elapsed * 41 + s * 53) * jitter;
          pos[n + 2] = 0.05 + Math.abs(Math.sin(elapsed * 29 + s * 23)) * bounce + dwellK * s * (target.floor ? 1.6 : 0.5);
        }
        cloudGeo.attributes.position.needsUpdate = true;
        const ringShown = fade * THREE.MathUtils.smoothstep(4 - dist, 0, 2) * (fleeT >= 1 ? 1 : 0);
        ringMat.opacity = ringShown * 0.55;
        fill.scale.setScalar(Math.max(0.001, dwellK));
        fillMat.opacity = ringShown * 0.4;
      }

      /* Gizli bölmeler, yerden çıkan panel, kapak */
      niches.forEach((niche, i) => niche.update(dt, i < step || (located && i === step), instant));
      breaker.update(dt, step > 0 || working === 0, instant);
      valve.update(dt, step > 1 || working === 1, instant);

      const up = step > 2 || (located && step === 2);
      post.position.y = instant ? (up ? 0 : -2) : THREE.MathUtils.damp(post.position.y, up ? 0 : -2, 3, dt);
      post.visible = post.position.y > -1.9;
      postBox.y1 = post.visible ? 1.8 : 0;
      const gap = THREE.MathUtils.clamp((post.position.y + 2) * 2, 0, 1);
      for (const lid of lids) {
        const shift = lid.s * (0.25 + gap * 0.5);
        lid.mesh.visible = post.visible; // panel gizliyken zeminde iz kalmaz
        lid.mesh.position.x = sources[2].at.x + Math.cos(post.rotation.y) * shift;
        lid.mesh.position.z = sources[2].at.y - Math.sin(post.rotation.y) * shift;
      }
      panel.show(step > 2 ? UV_CODE : code, step > 2 ? 'ok' : verdict);
      entry.style.display = typing() ? 'block' : 'none';
      field.value = verdict === 'ok' ? 'CORRECT' : verdict === 'bad' ? 'WRONG' : code;
      field.style.color = verdict === 'ok' ? '#46ff9a' : verdict === 'bad' ? '#ff5a47' : '#7dffea';

      if (hatch.update(dt, step, game.hatchOpen, instant) && inside) {
        state.device('spark', Math.max(0, 0.8 - Math.hypot(px - hatchAt.x, pz - hatchAt.z) * 0.08));
      }
      pitBox.pit = game.hatchOpen ? PIT.depth : 0;

      // Bölmeye düşen çarpılır ve ölür
      if (inside && game.hatchOpen && state.position.y < 0.2 - PIT.depth) state.electrocute(SHOCK_TIME);
      const boiler = decor.obstacles[0];
      const far = Math.hypot(state.position.x - boiler.x, state.position.z - boiler.z);
      state.fire(inside ? THREE.MathUtils.clamp(1 - far / (radius * 1.8), 0.15, 1) : 0);
      decor.update(elapsed, dt);
      instant = false;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onClick);
      entry.remove();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      dotTex.dispose();
      kit.dispose();
      decor.dispose();
    },
  };
}

export const room05: RoomModule = {
  id: 5,
  build: buildRoom05,
  floor: { color: '#2a211e', hole: { ...LAYOUT.kapak, w: PIT.w, d: PIT.d } },
};
