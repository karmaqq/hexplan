import * as THREE from 'three';
import { CONFIG, QUARANTINE_TIME, game, visit, reachable, ROOM_DEFS } from './World';
import type { PlayerController } from '../Player/PlayerController';
import type { Mechanic, MechanicContext } from './Doors';
import type { Box, Maul } from '../Rooms/RoomKit';

const DEATHS = {
  imha: `Süre bitti. Karantina protokolü seni "atık" diye dosyaladı. ${QUARANTINE_TIME} saniye derken şaka yapmıyormuş.`,
  zehir: 'Karantinada dikilip zehirli havayı içine çeke çeke çektin. Nefes egzersizi için yanlış oda.',
  asit: 'Asit banyosu yaptın. Cildin artık pürüzsüz, çünkü ortada cilt kalmadı. Orası spa değildi.',
  basinc: 'Sen durdun, basınç durmadı. Oda seni düdüklü tencerede pişirdi. Burada yürümek bedava.',
  elektrik: 'Açık kabloların içine indin. Saçların hiç bu kadar dik durmamıştı. Yüksek gerilim şaka kaldırmıyor.',
  vana: 'Vana kolunu buldun. Hatta önce o seni buldu. Bu kez yerde bekliyor.',
  bekci: 'Kör Bekçi seni görmedi ama gayet iyi duydu. Kolunu bacağını ayrı ayrı sevdi. Eğilmek (C) bedavaydı.',
  lazer: 'Lazerin içinden yürüyerek geçmeyi denedin. Lazer seni ikiye böldü, itiraz etmedi. Ritmini bekle, altından ya da üstünden sıyrıl.',
  pirana: 'Balıklı havuza yüzmeye girdin. Balıklar açık büfeye dört yıldız verdi. Sal diye bir şey var.',
  sera: 'Zehirli serada manzara seyrine daldın. Bitkiler seni gübre listesine aldı. Bu zehri ancak botlarla koşarak geçersin.',
  golge: 'Kendi gölgene çarptın. 4 saniye önce nerede olduğunu unutma.',
  gurultu: 'Gürültü göstergesi doldu, seni duydu. Bu odada C ile eğilerek yürü.',
  pres: 'Presin altında kaldın. Ritmini bekle.',
  cukur: 'Boş havuza düştün. Taş yoldan ayrılma.',
  genel: 'Öldün. Nasıl başardığını tesis de merak ediyor.',
};
export type DeathCause = keyof typeof DEATHS;
const NOTICE_TIME = 10;

const ARCS = 14;
const STEPS = 6;

export type ElectricShock = Mechanic & { start: (time: number) => void };

export function createElectricShock(player: PlayerController, die: () => void, zap: () => void): ElectricShock {
  const pos = new Float32Array(ARCS * STEPS * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#9fe8ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  const light = new THREE.PointLight('#48d8ff', 0, 4, 2);
  player.group.add(lines, light);
  let left = 0;
  let redraw = 0;
  let crackle = 0;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const jolt = new THREE.Vector3();

  const randomPoint = (v: THREE.Vector3) => {
    const a = Math.random() * Math.PI * 2;
    const r = 0.2 + Math.random() * 0.25;
    v.set(Math.cos(a) * r, Math.random() * CONFIG.player.height, Math.sin(a) * r);
  };

  const shake = (amount: number) => {
    const body = player.body;
    body.position.x = (Math.random() - 0.5) * amount;
    body.position.z = (Math.random() - 0.5) * amount;
    body.rotation.z = (Math.random() - 0.5) * amount * 1.8;
  };

  const draw = () => {
    let n = 0;
    for (let i = 0; i < ARCS; i++) {
      randomPoint(from);
      randomPoint(to);
      prev.copy(from);
      for (let s = 1; s <= STEPS; s++) {
        next.lerpVectors(from, to, s / STEPS);
        if (s < STEPS) next.add(jolt.randomDirection().multiplyScalar(0.11));
        prev.toArray(pos, n);
        next.toArray(pos, n + 3);
        n += 6;
        prev.copy(next);
      }
    }
    geo.attributes.position.needsUpdate = true;
  };

  const stop = () => {
    player.stunned = false;
    shake(0);
    light.intensity = 0;
    pos.fill(0);
    geo.attributes.position.needsUpdate = true;
  };

  return {
    start(time: number): void {
      if (left > 0) return;
      left = time;
      redraw = crackle = 0;
      player.stunned = true;
    },
    update(dt: number) {
      if (left <= 0) return [];
      left -= dt;
      if (left <= 0) {
        stop();
        die();
        return [];
      }
      shake(0.09);
      light.position.y = CONFIG.player.height * 0.6;
      light.intensity = 3 + Math.random() * 9;
      if ((redraw -= dt) <= 0) {
        redraw = 0.05;
        draw();
      }
      if ((crackle -= dt) <= 0) {
        crackle = 0.08 + Math.random() * 0.14;
        zap();
      }
      return [];
    },
    dispose(): void {
      player.group.remove(lines, light);
      geo.dispose();
      mat.dispose();
    },
  };
}

const EXCLUDED = [0, 9, 10, 13, 20, 23, 24, 25, 26, 31];

export type DeathSystem = Mechanic & {
  die: (cause?: DeathCause) => void;
  maul: (attack: Maul) => void;
  danger: (amount: number) => void;
};

export function createDeathSystem(ctx: MechanicContext): DeathSystem {
  const veil = document.createElement('div');
  const notice = document.createElement('div');
  let noticeTime = 0;

  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d';
  notice.className = 'hud-card';
  notice.style.cssText = 'top:16%;left:50%;transform:translateX(-50%);width:min(520px,90%);padding:14px 20px;text-align:center;line-height:1.5;white-space:pre-line;z-index:30;display:none';
  const black = document.createElement('div');
  black.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#000;opacity:0';
  document.getElementById('app')?.append(veil, black, notice);

  const danger = (amount: number): void => {
    veil.style.opacity = String(Math.min(1, Math.max(0, amount)));
  };

  const finish = (cause: DeathCause): void => {
    cleanAttack();
    const death = ctx.player.currentRoomId;
    const open = reachable(0, game.openLocks);
    const safe = game.visited.filter((id) => id !== death && !EXCLUDED.includes(id) && open.has(id));
    const chests = safe.filter((id) => [8, 12, 14, 18].includes(id));
    const options = chests.length ? chests : safe;
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = ctx.items.scatter(target);
    ctx.player.respawn();
    danger(0);
    const items = moved ? `Eşyaların şuraya saçıldı: Oda ${target} · ${ROOM_DEFS[target].label}` : 'Envanterin zaten boştu, kaybedecek bir şeyin yoktu.';
    notice.textContent = `${DEATHS[cause]}\n\n${items}`;
    notice.style.display = 'block';
    noticeTime = NOTICE_TIME;
    ctx.cue('fail', 0.35);
  };

  type Chunk = { mesh: THREE.Mesh; v: THREE.Vector3 };
  let doom: { cause: DeathCause; t: number; chunks: Chunk[] } | null = null;
  const chunkGeo = new THREE.IcosahedronGeometry(0.05, 0);
  const gore = new THREE.MeshBasicMaterial({ color: '#8d1016' });

  function die(cause: DeathCause = 'genel'): void {
    if (doom) return;
    if (cause !== 'pres' && cause !== 'gurultu' && cause !== 'vana') return finish(cause);
    cleanAttack();
    doom = { cause, t: 0, chunks: [] };
    ctx.player.mauled = true;
    ctx.player.body.visible = true;
    const at = ctx.player.group.position.clone();
    at.y += cause === 'pres' ? 0.15 : 1.65;
    if (cause === 'gurultu') ctx.player.detachables()[2].visible = false;
    if(cause==='vana') return;
    for (let i = 0; i < 45; i++) {
      const mesh = new THREE.Mesh(chunkGeo, gore);
      mesh.position.copy(at);
      mesh.scale.setScalar(0.4 + Math.random());
      ctx.scene.add(mesh);
      const v = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(5);
      v.y = cause === 'pres' ? Math.random() : 1 + Math.random() * 3;
      doom.chunks.push({ mesh, v });
    }
  }

  const collapse = (dt: number): void => {
    const d = doom!;
    d.t += dt;
    const body = ctx.player.body;
    const k = Math.min(1, d.t / (d.cause === 'pres' ? 0.12 : 0.9));
    if(d.cause==='vana'){
      const snap=Math.sin(Math.PI*Math.min(1,d.t/0.24));
      body.scale.y=1-snap*0.21;
      body.rotation.x=-1.46*THREE.MathUtils.smoothstep(d.t,0.13,0.78);
      body.rotation.z=0.18*Math.sin(d.t*16)*(1-k);
      body.position.y=0.17*k;
    }else if (d.cause === 'pres') body.scale.set(1 + k * 0.7, 1 - k * 0.92, 1 + k * 0.7);
    else {
      body.rotation.x = (-Math.PI / 2) * k * k;
      body.position.y = 0.18 * k;
    }
    for (const c of d.chunks) {
      c.v.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        c.v.set(0, 0, 0);
      }
    }
    black.style.opacity = String(THREE.MathUtils.clamp(d.t - 1.6, 0, 1));
    if (d.t < 2.6) return;
    endDoom();
    finish(d.cause);
  };

  function endDoom(): void {
    if (!doom) return;
    doom.chunks.forEach((c) => c.mesh.removeFromParent());
    doom = null;
    const body = ctx.player.body;
    body.scale.set(1, 1, 1);
    body.rotation.set(0, 0, 0);
    body.position.y = 0;
    ctx.player.detachables()[2].visible = true;
    ctx.player.mauled = false;
    black.style.opacity = '0';
  }

  const SEVER = [1.9, 2.7, 3.6];
  const GRIP = 0.35;
  const END = 8;
  type Bit = { obj: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; hold: number; r: number };
  const drop = new THREE.SphereGeometry(0.035, 6, 4);
  const blood = new THREE.MeshBasicMaterial({ color: '#6d0f14' });
  let scene: { attack: Maul; t: number; next: number; bits: Bit[]; hidden: THREE.Object3D[] } | null = null;
  const rand = (s: number): number => (Math.random() - 0.5) * s;

  const spray = (at: THREE.Vector3, count: number): void => {
    for (let i = 0; i < count; i++) {
      const obj = new THREE.Mesh(drop, blood);
      obj.position.copy(at);
      ctx.scene.add(obj);
      scene!.bits.push({ obj, v: new THREE.Vector3(rand(3), 1 + Math.random() * 3, rand(3)), spin: new THREE.Vector3(), hold: 0, r: 0.012 });
    }
  };

  const maul = (attack: Maul): void => {
    if (scene) return;
    scene = { attack, t: 0, next: 0, bits: [], hidden: [] };
    ctx.player.mauled = true;
    ctx.player.group.rotation.y = attack.yaw;
    ctx.player.body.visible = true;
    ctx.player.detachables().forEach((part) => (part.visible = true));
    ctx.cue('fail', 0.6);
  };

  const fly = (bit: Bit, dt: number, { cx, cz, apothem }: Maul): void => {
    const p = bit.obj.position;
    bit.v.y -= 9.8 * dt;
    p.addScaledVector(bit.v, dt);
    for (let k = 0; k < 6; k++) {
      const nx = Math.cos((k * Math.PI) / 3);
      const nz = Math.sin((k * Math.PI) / 3);
      const over = (p.x - cx) * nx + (p.z - cz) * nz - (apothem - 0.35);
      const out = bit.v.x * nx + bit.v.z * nz;
      if (over <= 0 || out <= 0) continue;
      p.x -= nx * over;
      p.z -= nz * over;
      bit.v.x -= 1.7 * out * nx;
      bit.v.z -= 1.7 * out * nz;
    }
    if (p.y < bit.r) {
      p.y = bit.r;
      bit.v.y = Math.abs(bit.v.y) > 1 ? -bit.v.y * 0.4 : 0;
      bit.v.x *= 0.8;
      bit.v.z *= 0.8;
      bit.spin.multiplyScalar(0.8);
      if (bit.r < 0.05) {
        bit.v.set(0, 0, 0);
        bit.obj.scale.set(2.4, 0.15, 2.4);
      }
    }
    bit.obj.rotation.x += bit.spin.x * dt;
    bit.obj.rotation.z += bit.spin.z * dt;
  };

  function cleanAttack(): void {
    if (!scene) return;
    const { attack, bits, hidden } = scene;
    scene = null;
    bits.forEach((b) => b.obj.removeFromParent());
    hidden.forEach((part) => (part.visible = true));
    ctx.player.body.rotation.set(0, 0, 0);
    ctx.player.body.position.y = 0;
    ctx.player.mauled = false;
    black.style.opacity = '0';
    attack.end();
  }

  const play = (dt: number): void => {
    const s = scene!;
    s.t += dt;
    const { attack, t } = s;
    const me = ctx.player.group.position;
    const yaw = ctx.player.group.rotation.y;
    attack.pose(t, dt);

    const body = ctx.player.body;
    const fall = Math.min(1, t / 0.45);
    body.rotation.x = (-Math.PI / 2) * fall * fall;
    body.position.y = 0.18 * fall;
    const fighting = t > 0.5 && t < SEVER[2];
    body.rotation.z = fighting ? Math.sin(t * 17) * 0.09 : 0;
    const parts = ctx.player.detachables();
    parts.forEach((part, i) => {
      if (fighting && part.visible) part.rotation.set(-2 + Math.sin(t * 14 + i * 2) * 0.7, Math.sin(t * 9 + i) * 0.4, part.rotation.z);
    });

    if (s.next < SEVER.length && t >= SEVER[s.next]) {
      const part = parts[s.next++];
      part.updateWorldMatrix(true, false);
      const clone = part.clone();
      part.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
      clone.visible = true;
      ctx.scene.add(clone);
      spray(clone.position, 22);
      part.visible = false;
      s.hidden.push(part);
      s.bits.push({ obj: clone, v: new THREE.Vector3(), spin: new THREE.Vector3(), hold: GRIP, r: 0.13 });
      ctx.cue('fail', 0.45 + s.next * 0.1);
    }

    for (const bit of s.bits) {
      if (bit.hold > 0) {
        bit.hold -= dt;
        bit.obj.position.copy(attack.mouth());
        if (bit.hold <= 0) {
          const a = yaw + (s.next % 2 ? 1 : -1) * (Math.PI / 2) + rand(1.2);
          const power = 5 + Math.random() * 3;
          bit.v.set(Math.sin(a) * power, 2.5 + Math.random() * 2, Math.cos(a) * power);
          bit.spin.set(rand(16), 0, rand(16));
        }
      } else fly(bit, dt, attack);
    }

    danger(t < SEVER[2] ? 0.45 + Math.sin(t * 9) * 0.3 : Math.max(0, 1 - (t - SEVER[2]) / 1.5));
    black.style.opacity = String(THREE.MathUtils.clamp((t - (END - 1.1)) / 0.9, 0, 1));
    if (t >= END) die('bekci');
  };

  return {
    die,
    maul,
    danger,
    update(dt: number): Box[] {
      if (scene && ctx.player.currentRoomId!==20) cleanAttack();
      if (scene) play(dt);
      if (doom) collapse(dt);
      visit(ctx.player.currentRoomId);
      noticeTime -= dt;
      if (noticeTime <= 0) notice.style.display = 'none';
      return [];
    },
    dispose(): void {
      endDoom();
      cleanAttack();
      veil.remove();
      black.remove();
      drop.dispose();
      blood.dispose();
      notice.remove();
    },
  };
}
