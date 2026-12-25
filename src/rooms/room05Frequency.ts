import * as THREE from 'three';
import { game } from '../core/GameState';
import type { RoomState } from '../core/world';
import type { RoomModule, RoomRuntime } from './types';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA 5 — KÖR FREKANS                              */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Kulaklıksız oda sıradan bir geçittir. Kulaklıkla zeminden bir nabız gelir:  */
/*  yaklaştıkça sıklaşır, güçlenir, perdesi yükselir; bakış yönüne göre sol ya  */
/*  da sağ kulağa kayar. Yürürken kendi adımın sinyali bastırır.               */
/*  Görsel karşılığı: kaynağın üstünde titreşen toz (ses kapalıyken de yeter). */
/*  Kaynağın üstünde 2 sn kıpırdamadan durulursa kaynak sıradaki noktaya kaçar. */
/*  Üç nokta bulununca zemin kapağı açılır ve sigorta görünür (SPAWNS, oda 5). */
/*  Darbe ya da odadan çıkış ilk noktaya döndürür. Çözüm kalıcıdır.            */

/* ═══ YERLEŞİM ═══ İnce ayar buradan yapılır.
   Oda merkezine göre; x ve z metre cinsindendir. */
const LAYOUT = {
  /** Kaynak noktaları (sırayla): açı derece (x ekseninden z'ye), uzaklık oda yarıçapının oranı */
  noktalar: [
    { aci: 35, uzak: 0.55 },
    { aci: 160, uzak: 0.6 },
    { aci: 285, uzak: 0.5 },
  ],
  /** Zemin kapağı: sigortanın durduğu yer. core/GameState.ts içindeki SPAWNS ile aynı olmalı */
  kapak: { x: 0, z: -3 },
};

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
/** Toz bulutundaki parça sayısı ve yarıçapı (m) */
const MOTES = 360;
const CLOUD_RADIUS = 2.3;

/** Yürüyüş gürültüsü nabzı ne kadar bastırır: dururken net, eğilerek zayıf, yürürken ve koşarken boğuk */
function masking(still: boolean, noise: number): number {
  if (still) return 1;
  if (noise <= 1) return 0.45;
  return noise === 2 ? 0.12 : 0.04;
}

function buildRoom05(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-5-frequency';
  group.position.set(room.center.x, 0, room.center.z);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => (materials.push(m), m);

  const points = LAYOUT.noktalar.map(({ aci, uzak }) => {
    const a = THREE.MathUtils.degToRad(aci);
    return new THREE.Vector2(Math.cos(a) * radius * uzak, Math.sin(a) * radius * uzak);
  });
  const hatch = new THREE.Vector2(LAYOUT.kapak.x, LAYOUT.kapak.z);

  /* ─────────────── Zemin kapağı ve ilerleme lambaları ─────────────── */
  const baseGeo = new THREE.BoxGeometry(1.6, 0.03, 1.6);
  const glowGeo = new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2);
  const halfGeo = new THREE.BoxGeometry(0.65, 0.05, 1.3);
  const lampGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.03, 20);
  geometries.push(baseGeo, glowGeo, halfGeo, lampGeo);

  const base = new THREE.Mesh(baseGeo, track(new THREE.MeshStandardMaterial({ color: '#10181c', metalness: 0.5, roughness: 0.6 })));
  base.position.set(hatch.x, 0.015, hatch.y);
  const glowMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(hatch.x, 0.035, hatch.y);
  const halfMat = track(new THREE.MeshStandardMaterial({ color: '#27353b', metalness: 0.7, roughness: 0.4 }));
  const halves = [-1, 1].map((side) => {
    const m = new THREE.Mesh(halfGeo, halfMat);
    m.position.set(hatch.x + side * 0.35, 0.055, hatch.y);
    return { mesh: m, side };
  });
  group.add(base, glow, ...halves.map((h) => h.mesh));

  const lampOff = new THREE.Color('#1b2a30');
  const lampArmed = new THREE.Color('#2c5560');
  const lampFound = new THREE.Color('#35e0ff');
  const lamps = [-0.45, 0, 0.45].map((dx) => {
    const mat = track(new THREE.MeshStandardMaterial({ color: lampOff, emissive: lampOff, emissiveIntensity: 0.2, roughness: 0.4 }));
    const m = new THREE.Mesh(lampGeo, mat);
    m.position.set(hatch.x + dx, 0.05, hatch.y + 1.15);
    group.add(m);
    return mat;
  });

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
  group.add(cloud);

  /** Kilit yarıçapını gösteren ince halka ve süre dolarken dolan daire */
  const ringGeo = new THREE.RingGeometry(LOCK_RADIUS - 0.05, LOCK_RADIUS, 48).rotateX(-Math.PI / 2);
  const fillGeo = new THREE.CircleGeometry(LOCK_RADIUS, 40).rotateX(-Math.PI / 2);
  geometries.push(ringGeo, fillGeo);
  const ringMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const fillMat = track(new THREE.MeshBasicMaterial({ color: '#35e0ff', transparent: true, opacity: 0, depthWrite: false }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  const fill = new THREE.Mesh(fillGeo, fillMat);
  ring.position.y = 0.025;
  fill.position.y = 0.024;
  group.add(ring, fill);

  /* ─────────────── Durum ─────────────── */
  let elapsed = 0;
  let step = 0; // bulunmayı bekleyen nokta; points.length ise çözüldü
  let dwell = 0;
  let fleeT = 1; // 1: kaynak yerinde, <1: sıçrıyor
  let fleeFrom = 0;
  let nextPing = 0;
  let fade = 0;
  let open = game.listenSolved ? 1 : 0;
  let hasLast = false;
  const last = new THREE.Vector2();
  const center = points[0].clone();

  const resetRun = () => {
    step = 0;
    dwell = 0;
    fleeT = 1;
    center.copy(points[0]);
  };

  return {
    group,
    obstacles: [],
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Kör Frekans',
      focalOffset: [0, 1.4, -3],
      focalYaw: 0,
      interactRadius: 3,
      decisionKey: 'headset_check',
    },
    update: (dt, _uv, player) => {
      elapsed += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const pz = player.position.z - room.center.z;
      let speed = hasLast ? Math.hypot(px - last.x, pz - last.y) / Math.max(dt, 0.001) : 0;
      if (speed > 20) speed = 0; // ışınlanma
      last.set(px, pz);
      hasLast = true;

      const solved = game.listenSolved;
      const armed = game.headsetTaken && !solved;
      const impact = inside && player.impact;
      const still = speed < STILL_SPEED && player.noise <= 1 && !impact;

      /* Çıkış ya da darbe ilk noktaya döndürür */
      if (!inside) {
        if (step > 0 || dwell > 0 || fleeT < 1) resetRun();
      } else if (armed && impact && (step > 0 || dwell > 0.25)) {
        player.cue('fail');
        resetRun();
      }

      /* Sıçrama: kaynak eski noktadan yenisine yay çizerek gider */
      if (fleeT < 1) {
        fleeT = Math.min(1, fleeT + dt / FLEE_TIME);
        const k = THREE.MathUtils.smootherstep(fleeT, 0, 1);
        center.lerpVectors(points[fleeFrom], points[Math.min(step, points.length - 1)], k);
      } else {
        center.copy(points[Math.min(step, points.length - 1)]);
      }

      const dx = center.x - px;
      const dz = center.y - pz;
      const dist = Math.hypot(dx, dz);
      const live = inside && armed && step < points.length;
      const settled = fleeT >= 1;

      /* Süre: kaynağın üstünde kıpırdamadan durmak */
      if (live && settled && dist < LOCK_RADIUS && still) dwell = Math.min(DWELL, dwell + dt);
      else dwell = Math.max(0, dwell - dt * 2);
      const dwellK = dwell / DWELL;

      // Bakış yönünün sağı: (-cos yaw, sin yaw). Tam üstündeyken kayma kalmaz
      const side = dist > 0.001 ? (-Math.cos(player.yaw) * dx + Math.sin(player.yaw) * dz) / dist : 0;
      const pan = side * THREE.MathUtils.smoothstep(dist, 0.3, 2);

      if (live && settled && dwell >= DWELL) {
        step += 1;
        dwell = 0;
        if (step >= points.length) {
          game.listenSolved = true;
          player.cue('solve');
          player.mechanical('doorOpen');
        } else {
          fleeFrom = step - 1;
          fleeT = 0;
          nextPing = 0.6;
          player.cue('step', 1 + step * 0.25);
          player.locate('flee', 0.8, pan);
        }
      }

      /* Nabız: yakınlaştıkça sıklaşır ve güçlenir; yürüyüş gürültüsü bastırır */
      const near = THREE.MathUtils.clamp(1 - dist / HEAR, 0, 1);
      if (live && settled) {
        nextPing -= dt;
        if (nextPing <= 0) {
          const drive = Math.max(near, dwellK);
          nextPing = THREE.MathUtils.lerp(1.8, 0.3, Math.pow(drive, 0.8));
          const gain = (0.1 + 0.9 * near * near) * masking(still, player.noise);
          if (gain > 0.02) player.locate('pulse', Math.min(1, gain), pan, 0.9 + 0.35 * near + 0.45 * dwellK);
        }
      }

      /* Görünüm: toz, halka, kapak ve lambalar */
      fade = THREE.MathUtils.damp(fade, armed ? 1 : 0, 3, dt);
      const shimmer = armed ? THREE.MathUtils.smoothstep(7 - dist, 0, 5.8) : 0;
      cloud.visible = fade > 0.01;
      cloudMat.opacity = fade * (0.12 + 0.7 * shimmer);
      if (cloud.visible) {
        const arc = Math.sin(Math.PI * fleeT);
        const spread = 1 + arc * 1.6;
        const jitter = 0.02 + 0.09 * shimmer;
        const bounce = 0.04 + 0.18 * shimmer;
        const lift = dwellK;
        for (let i = 0; i < MOTES; i++) {
          const s = seed[i];
          const k = i * 3;
          pos[k] = center.x + baseX[i] * spread + Math.sin(elapsed * 37 + s * 61) * jitter;
          pos[k + 1] = 0.03 + Math.abs(Math.sin(elapsed * 29 + s * 23)) * bounce + lift * (0.2 + s * 1.6) + arc * (0.4 + s * 2.2);
          pos[k + 2] = center.y + baseZ[i] * spread + Math.cos(elapsed * 41 + s * 53) * jitter;
        }
        cloudGeo.attributes.position.needsUpdate = true;
      }
      const ringShown = fade * THREE.MathUtils.smoothstep(4 - dist, 0, 2) * (settled ? 1 : 0);
      ring.position.set(center.x, 0.025, center.y);
      fill.position.set(center.x, 0.024, center.y);
      ringMat.opacity = ringShown * 0.55;
      fill.scale.setScalar(Math.max(0.001, dwellK));
      fillMat.opacity = ringShown * 0.4;
      ring.visible = fill.visible = ringShown > 0.01;

      open = THREE.MathUtils.damp(open, solved ? 1 : 0, 2.2, dt);
      for (const h of halves) h.mesh.position.x = hatch.x + h.side * (0.35 + open * 0.8);
      glowMat.opacity = open * 0.9;
      lamps.forEach((mat, i) => {
        const found = solved || i < step;
        const color = found ? lampFound : game.headsetTaken ? lampArmed : lampOff;
        mat.color.copy(color);
        mat.emissive.copy(color);
        mat.emissiveIntensity = found ? 1.4 : game.headsetTaken ? 0.45 : 0.2;
      });
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      dotTex.dispose();
    },
  };
}

export const room05: RoomModule = { id: 5, build: buildRoom05 };
