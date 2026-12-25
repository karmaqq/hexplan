import * as THREE from 'three';
import { CONFIG, type RoomState, POOL_DEPTH, poolRadius, edgeAllowsPass } from '../core/world';
import type { Box, RoomModule, RoomRuntime } from './types';

/* ODA 13 ve 23: pirana havuzu. Basamak taşlarından atla; suya değen ölür.
   Kapıların kenar boşlukları korkulukla ayrılır: birinden diğerine yalnız taşlardan geçilir. */

const STONE = 1.8;
const STONE_H = 0.3;
const GAP_STEP = 2.9; // taş merkezleri arası
const RAIL_H = 1.6; // zıplayarak aşılamaz
const RAIL_REACH = 3; // korkuluk suyun içine bu kadar uzanır

/** Taş merkezleri (odaya göre): ortadan açık her kapıya doğru birer kol */
export function poolStones(room: RoomState): THREE.Vector2[] {
  const pool = poolRadius(CONFIG.world.hexRadius);
  const count = Math.floor((pool - STONE / 2) / GAP_STEP);
  const stones = [new THREE.Vector2(0, 0)];
  room.edges.forEach((mode, k) => {
    if (room.neighbors[k] === null || !edgeAllowsPass(mode)) return;
    const a = room.edgeAngles[k];
    for (let i = 1; i <= count; i++) stones.push(new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(i * GAP_STEP));
  });
  return stones;
}

function buildPiranhaPool(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = `piranha-pool-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  const pool = poolRadius(radius);

  const waterGeo = new THREE.CircleGeometry(pool, 48).rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#14606e', roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = 0.09;
  const rimGeo = new THREE.TorusGeometry(pool, 0.09, 8, 64).rotateX(Math.PI / 2);
  const stoneGeo = new THREE.BoxGeometry(STONE, STONE_H + POOL_DEPTH, STONE);
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#77706a', roughness: 0.95 });
  const rim = new THREE.Mesh(rimGeo, stoneMat);
  rim.position.y = 0.05;
  group.add(water, rim);

  // Çukur: iç duvar ve dip
  const wallGeo = new THREE.CylinderGeometry(pool, pool, POOL_DEPTH, 48, 1, true).translate(0, -POOL_DEPTH / 2, 0);
  const bottomGeo = new THREE.CircleGeometry(pool, 48).rotateX(-Math.PI / 2).translate(0, -POOL_DEPTH, 0);
  const pitMat = new THREE.MeshStandardMaterial({ color: '#0b2a31', roughness: 1, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(wallGeo, pitMat), new THREE.Mesh(bottomGeo, pitMat));

  // Sıçrayan su damlaları
  const drops = Array.from({ length: 80 }, () => new THREE.Vector3());
  const splashGeo = new THREE.BufferGeometry().setFromPoints(drops);
  const splashMat = new THREE.PointsMaterial({ color: '#d8f6ff', size: 0.11, transparent: true, depthWrite: false });
  const splash = new THREE.Points(splashGeo, splashMat);
  splash.visible = false;
  splash.frustumCulled = false;
  group.add(splash);

  const obstacles: Box[] = [];
  for (const { x, y: z } of poolStones(room)) {
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    stone.position.set(x, (STONE_H - POOL_DEPTH) / 2, z);
    stone.castShadow = stone.receiveShadow = true;
    group.add(stone);
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w: STONE, d: STONE, y0: -POOL_DEPTH, y1: STONE_H });
  }

  // Altı köşede korkuluk: suyun içinden köşe sütununa
  const from = pool - RAIL_REACH;
  const length = radius - from;
  const railGeo = new THREE.BoxGeometry(length, 0.08, 0.08);
  const postGeo = new THREE.BoxGeometry(0.1, RAIL_H, 0.1);
  const railMat = new THREE.MeshStandardMaterial({ color: '#39424f', metalness: 0.7, roughness: 0.4 });
  for (const edgeAngle of room.edgeAngles) {
    const a = edgeAngle + Math.PI / 6;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    for (const y of [RAIL_H * 0.5, RAIL_H - 0.04]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(cos * (from + length / 2), y, sin * (from + length / 2));
      rail.rotation.y = -a;
      group.add(rail);
    }
    for (let r = from; r <= radius; r += 1.2) {
      const post = new THREE.Mesh(postGeo, railMat);
      post.position.set(cos * r, RAIL_H / 2, sin * r);
      group.add(post);
    }
    for (let r = from; r <= radius; r += 0.2) {
      obstacles.push({ x: room.center.x + cos * r, z: room.center.z + sin * r, w: 0.25, d: 0.25, y0: -POOL_DEPTH, y1: RAIL_H });
    }
  }

  const bodyGeo = new THREE.SphereGeometry(0.16, 10, 8).scale(0.55, 0.8, 1.6);
  const tailGeo = new THREE.ConeGeometry(0.12, 0.2, 4).rotateX(Math.PI / 2).translate(0, 0, -0.34);
  const fishMat = new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 });
  const fish = Array.from({ length: room.id === 23 ? 26 : 16 }, (_, i) => {
    const f = new THREE.Group();
    f.add(new THREE.Mesh(bodyGeo, fishMat), new THREE.Mesh(tailGeo, fishMat));
    group.add(f);
    return { f, r: 0.8 + Math.random() * (pool - 1.2), a: Math.random() * Math.PI * 2, v: (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.4) };
  });

  let time = 0;
  let struggle = 0; // suda geçen süre
  const calm = new THREE.Color('#14606e');
  const bloody = new THREE.Color('#6e1f22');
  const goal = new THREE.Vector3();
  return {
    group,
    obstacles,
    surface: 'water',
    focus: { roomId: room.id, focalLabel: 'Pirana Havuzu', focalOffset: [0, 0.35, 0], focalYaw: 0, interactRadius: 3.6, decisionKey: 'piranha_crossing' },
    update: (dt, _uv, player) => {
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      const inWater = inside && py < -0.3 && Math.hypot(px, pz) < pool;
      if (inWater && struggle === 0) player.cue('fail', 1.4);
      struggle = inWater ? struggle + dt : 0;

      fish.forEach((s, i) => {
        s.a += s.v * dt * (inside ? 2.4 : 1);
        if (inWater) {
          // Üzerine çullan: oyuncunun çevresinde daralan, hızlı bir sürü
          const a = i * 2.4 + time * (6 + (i % 5));
          const r = 0.25 + Math.abs(Math.sin(time * 9 + i)) * Math.max(0.15, 1.3 - struggle * 0.6);
          goal.set(px + Math.cos(a) * r, py + 0.3 + (i % 7) * 0.2 + Math.sin(time * 11 + i) * 0.15, pz + Math.sin(a) * r);
          s.f.position.lerp(goal, 1 - Math.exp(-(2 + struggle * 4) * dt));
          s.f.lookAt(room.center.x + px, py + 0.9, room.center.z + pz);
        } else {
          const jump = inside ? Math.max(0, Math.sin(time * 1.7 + s.r * 9) - 0.93) * 6 : 0;
          goal.set(Math.cos(s.a) * s.r, -0.15 + jump, Math.sin(s.a) * s.r);
          s.f.position.lerp(goal, 1 - Math.exp(-5 * dt));
          s.f.rotation.set(0, s.v > 0 ? -s.a : Math.PI - s.a, 0);
        }
      });

      splash.visible = inWater;
      if (inWater) {
        const position = splashGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
          const t = (time * 1.8 + i * 0.137) % 1;
          const a = i * 2.39;
          const r = 0.2 + t * (0.5 + (i % 4) * 0.2);
          position.setXYZ(i, px + Math.cos(a) * r, 0.1 + Math.sin(t * Math.PI) * (0.3 + (i % 5) * 0.14), pz + Math.sin(a) * r);
        }
        position.needsUpdate = true;
      }
      waterMat.color.copy(calm).lerp(bloody, Math.min(1, Math.max(0, struggle - 0.8) / 1.5));
      water.position.y = 0.09 + Math.sin(time * (inWater ? 14 : 1.5)) * (inWater ? 0.04 : 0.012);

      if (struggle > 2.8) {
        struggle = 0;
        player.die?.();
      }
    },
    dispose: () => {
      [railGeo, postGeo, waterGeo, rimGeo, stoneGeo, bodyGeo, tailGeo, wallGeo, bottomGeo, splashGeo].forEach((g) => g.dispose());
      [railMat, waterMat, stoneMat, fishMat, pitMat, splashMat].forEach((m) => m.dispose());
    },
  };
}

export const room13: RoomModule = { id: 13, build: buildPiranhaPool };
