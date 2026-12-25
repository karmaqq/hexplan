import * as THREE from 'three';
import { type RoomState, edgeAllowsPass } from '../core/world';
import type { Box, NoiseLevel, RoomModule, RoomRuntime } from './types';
import { game } from '../core/GameState';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA 2 — DİNLEYEN DUVAR                           */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Oda, oyuncunun gürültüsünü dört sütunla ölçer. Üstteki dört küçük gösterge */
/*  sırayla hangi seviyenin istendiğini söyler. Yazı yoktur.                   */
/*  0 sus, 1 eğilerek yürü, 2 yürü, 3 koş, 4 darbe                             */


const SEQUENCE: NoiseLevel[] = [1, 3, 0, 4];
/** Seviyeyi kaç saniye tutmak gerekir */
const HOLD_TIME = 1.2;
const SILENCE_TIME = 1.5;
/** İlerleme varken yanlış seviyede bu kadar kalınırsa sıfırlanır */
const WRONG_LIMIT = 2.5;
/** Zıplamanın inişi ikinci bir darbe sayılmasın */
const IMPACT_COOLDOWN = 1;
const FAIL_TIME = 0.7;
const STEP_PITCH = [1, 1.26, 1.5, 2];

const COLUMN_X = [-1.8, -0.6, 0.6, 1.8];
const COLUMN_H = [0.8, 1.25, 1.7, 2.15];
const GLYPH_X = [-2.25, -0.75, 0.75, 2.25];
const GLYPH_Y = 2.85;
const GLYPH_W = 0.99;

const CYAN = new THREE.Color("#4fc3ff");
const GREEN = new THREE.Color("#4dff9a");
const RED = new THREE.Color("#ff4d4d");
const OFF = new THREE.Color("#1c2636");
const BLACK = new THREE.Color("#000000");

function buildRoom02Sound(
  room: RoomState,
  radius: number,
): RoomRuntime {
  const group = new THREE.Group();
  group.name = "room-override-2-sound";
  group.position.set(room.center.x, 0, room.center.z);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const obstacles: Box[] = [];

  /* Düzenek odanın kapısız duvarına kurulur (2 numarada 9'a bakan duvar) */
  const closed = room.neighbors.findIndex(
    (n, i) => n !== null && !edgeAllowsPass(room.edges[i]),
  );
  const angle = closed >= 0 ? room.edgeAngles[closed] : -Math.PI / 2;
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  const wallDistance = (radius * Math.sqrt(3)) / 2 - 0.7;
  const yaw = Math.atan2(-dirX, -dirZ);

  // Yerel eksen: +X oyuncunun sağı, +Z oda merkezi
  const rig = new THREE.Group();
  rig.position.set(dirX * wallDistance, 0, dirZ * wallDistance);
  rig.rotation.y = yaw;
  group.add(rig);

  const material = (
    color: string,
    roughness = 0.5,
    metalness = 0.3,
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    materials.push(mat);
    return mat;
  };

  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh => {
    geometries.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const box = (w: number, h: number, d: number): THREE.BoxGeometry =>
    new THREE.BoxGeometry(w, h, d);

  /** Yerel (x, z) noktasındaki kare engeli dünya koordinatına çevirir */
  const solid = (x: number, z: number, size: number, height: number): void => {
    obstacles.push({
      x: room.center.x + rig.position.x + Math.cos(yaw) * x + Math.sin(yaw) * z,
      z: room.center.z + rig.position.z - Math.sin(yaw) * x + Math.cos(yaw) * z,
      w: size,
      d: size,
      y0: 0,
      y1: height,
    });
  };

  const paint = (
    mat: THREE.MeshStandardMaterial,
    color: THREE.Color,
    glow: number,
  ): void => {
    mat.color.copy(color);
    mat.emissive.copy(glow > 0 ? color : BLACK);
    mat.emissiveIntensity = glow;
  };

  /* ─────────────── Ses ölçer sütunları ─────────────── */
  const columns = COLUMN_X.map((x, i) => {
    const mat = material("#1c2636");
    mesh(box(0.55, COLUMN_H[i], 0.35), mat, rig, x, COLUMN_H[i] / 2, 0);
    solid(x, 0, 0.55, COLUMN_H[i]);
    return mat;
  });

  /* ─────────────── İstenen sıra: küçük ses ölçerler ─────────────── */
  mesh(
    box(6.1, 1.65, 0.08),
    material("#0d121b", 0.85, 0.2),
    rig,
    0,
    GLYPH_Y + 0.38,
    -0.12,
  );

  const glyphs = GLYPH_X.map((x, i) => {
    const bars = [0, 1, 2, 3].map((b) => {
      const h = 0.28 + b * 0.24;
      const mat = material("#1c2636");
      mesh(
        box(0.18, h, 0.05),
        mat,
        rig,
        x - 0.405 + b * 0.27,
        GLYPH_Y + h / 2,
        -0.04,
      );
      return mat;
    });
    const geo = box(GLYPH_W, 0.09, 0.05);
    geo.translate(GLYPH_W / 2, 0, 0); // soldan dolar
    const fillMat = material("#1c2636");
    const fill = mesh(geo, fillMat, rig, x - GLYPH_W / 2, GLYPH_Y - 0.2, -0.04);
    return { want: SEQUENCE[i], bars, fill, fillMat };
  });

  /* ─────────────── Zemin halkası: gürültüyle parlar ─────────────── */
  const ringGeo = new THREE.RingGeometry(radius * 0.25, radius * 0.28, 6);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = material("#3a7bd5", 0.4);
  mesh(ringGeo, ringMat, group, 0, 0.025, 0).castShadow = false;

  /* ─────────────── Ödül: kaidedeki kulaklık ─────────────── */
  const PEDESTAL_Z = 1.5;
  mesh(box(0.9, 0.75, 0.9), material("#2a3245"), rig, 0, 0.375, PEDESTAL_Z);
  const lidMat = material("#1c2636");
  mesh(box(0.7, 0.04, 0.7), lidMat, rig, 0, 0.77, PEDESTAL_Z);
  solid(0, PEDESTAL_Z, 0.9, 0.8);

  const headset = new THREE.Group();
  const headsetMat = material("#7dffea", 0.3);
  paint(headsetMat, new THREE.Color("#7dffea"), 0.9);
  mesh(
    new THREE.TorusGeometry(0.22, 0.035, 8, 24, Math.PI),
    headsetMat,
    headset,
    0,
    0,
    0,
  );
  for (const side of [-1, 1]) {
    const cup = new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16);
    cup.rotateZ(Math.PI / 2);
    mesh(cup, headsetMat, headset, side * 0.22, -0.02, 0);
  }
  headset.position.set(0, 0.4, PEDESTAL_Z);
  headset.visible = game.soundSolved && !game.headsetTaken;
  headset.name = "reward-headset";
  rig.add(headset);

  /* ─────────────── Bulmaca durumu ─────────────── */
  const state = {
    step: game.soundSolved ? SEQUENCE.length : 0,
    hold: 0,
    wrong: 0,
    solved: game.soundSolved,
  };
  group.userData.state = state;
  let cooldown = 0;
  let failTimer = 0;
  let spike = 0;
  let rise = game.soundSolved ? 1 : 0;
  let elapsed = 0;

  const restart = (): void => {
    state.step = 0;
    state.hold = 0;
    state.wrong = 0;
  };

  return {
    group,
    obstacles,
    surface: "floor",
    focus: {
      roomId: room.id,
      focalLabel: "Dinleyen Duvar",
      focalOffset: [rig.position.x, 1.4, rig.position.z],
      focalYaw: yaw,
      interactRadius: 3,
      decisionKey: "noise_control",
    },
    update: (dt, _uv, player) => {
      elapsed += dt;
      const inside = player.roomId === room.id;
      const level: NoiseLevel = inside ? player.noise : 0;
      const impact = inside && player.impact;

      cooldown = Math.max(0, cooldown - dt);
      failTimer = Math.max(0, failTimer - dt);
      spike = impact ? 0.4 : Math.max(0, spike - dt);

      const fail = (): void => {
        restart();
        failTimer = FAIL_TIME;
        player.cue("fail");
      };
      const accept = (): void => {
        state.step++;
        state.hold = 0;
        state.wrong = 0;
        if (state.step < SEQUENCE.length) {
          player.cue("step", STEP_PITCH[state.step - 1]);
        } else {
          state.solved = game.soundSolved = true;
          player.cue("solve");
        }
      };

      if (!inside) {
        if (!state.solved) restart();
      } else if (!state.solved && failTimer === 0) {
        const want = SEQUENCE[state.step];
        const needed = want === 0 ? SILENCE_TIME : HOLD_TIME;
        if (impact) {
          if (cooldown === 0) {
            cooldown = IMPACT_COOLDOWN;
            if (want === 4) accept();
            else if (state.step > 0) fail();
          }
        } else if (level === want) {
          state.wrong = 0;
          state.hold += dt;
          if (state.hold >= needed) accept();
        } else {
          state.hold = Math.max(0, state.hold - dt);
          // Durup düşünmek serbest: sessizlik hiçbir zaman sıfırlamaz
          state.wrong = state.step > 0 && level > 0 ? state.wrong + dt : 0;
          if (state.wrong > WRONG_LIMIT) fail();
        }
      }

      headset.visible = state.solved && !game.headsetTaken;

      /* Görseller */
      const loud = spike > 0 ? 4 : level;
      const failing = failTimer > 0;
      columns.forEach((mat, i) => {
        const lit = i < loud;
        paint(
          mat,
          failing ? RED : lit ? CYAN : OFF,
          failing ? 0.6 : lit ? 1.3 : 0,
        );
      });
      glyphs.forEach((glyph, i) => {
        const done = state.solved || i < state.step;
        const current = !done && i === state.step;
        const color = failing ? RED : done ? GREEN : CYAN;
        const glow = done
          ? 1.1
          : current
            ? 1.2 + 0.5 * Math.sin(elapsed * 5)
            : 0.35;
        glyph.bars.forEach((mat, b) => {
          const lit = b < glyph.want;
          paint(
            mat,
            lit ? color : failing ? RED : OFF,
            lit ? glow : failing ? 0.3 : 0,
          );
        });
        const needed = glyph.want === 0 ? SILENCE_TIME : HOLD_TIME;
        const amount = done
          ? 1
          : current
            ? Math.min(1, state.hold / needed)
            : 0;
        glyph.fill.visible = amount > 0.01;
        glyph.fill.scale.x = Math.max(0.01, amount);
        paint(glyph.fillMat, done ? GREEN : CYAN, 1.2);
      });
      paint(
        ringMat,
        failing ? RED : state.solved ? GREEN : CYAN,
        0.15 + loud * 0.35,
      );
      paint(lidMat, state.solved ? GREEN : OFF, state.solved ? 1 : 0);

      if (state.solved) {
        rise = Math.min(1, rise + dt / 1.5);
        headset.position.y = THREE.MathUtils.lerp(
          0.4,
          1.35,
          THREE.MathUtils.smoothstep(rise, 0, 1),
        );
        headset.rotation.y += dt * 1.2;
      }
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export const room02: RoomModule = { id: 2, build: buildRoom02Sound };
