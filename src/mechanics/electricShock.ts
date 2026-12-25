/* Elektrik çarpması mekaniği: oyuncuyu kilitler, gövdeyi titretip akım çizer, süre bitince öldürür.
   Işık ve çizgiler açılıştan beri sahnededir ve gizlenmez: ışık sayısı değişirse Three.js
   bütün shader'ları yeniden derler ve oyun takılır. */

import * as THREE from 'three';
import { CONFIG } from '../core/world';
import type { PlayerController } from '../player/PlayerController';
import type { Mechanic } from './types';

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
