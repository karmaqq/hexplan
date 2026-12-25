/* Kulaklık: eşya modeli ve kafaya takıp çıkarma. */

import * as THREE from 'three';
import { createKit } from './kit';
import { game } from '../core/GameState';
import type { PlayerController } from '../player/PlayerController';

export function buildHeadset(): THREE.Group {
  const { g, mat, add, rod, ring, dark } = createKit();
  add(ring(0.12, 0.016, Math.PI), dark);
  add(ring(0.105, 0.012, Math.PI * 0.6), mat('#39424f'), [0, 0, 0], [0, 0, Math.PI * 0.2]);
  for (const s of [-1, 1]) {
    add(rod(0.058, 0.058, 0.04), dark, [s * 0.125, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.044, 0.016), mat('#4a3b35', 0, 1), [s * 0.1, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.032, 0.005), mat('#7dffea', 0, 0.3, 1.2), [s * 0.147, -0.025, 0], [0, Math.PI / 2, 0]);
  }
  return g;
}

/** Takma ya da çıkarma süresi (sn); character.ts 'don' / 'doff' jestiyle aynı */
const WEAR_TIME = 0.75;

/** Q ile tak / çıkar. game.headsetOn yalnız kulaklık kulaklara oturunca true olur. */
export class HeadsetWear {
  private wanted = false;
  private t = 0;

  constructor(
    private readonly model: THREE.Group,
    private readonly camera: THREE.Camera,
    private readonly player: PlayerController,
  ) {
    game.headsetOn = false; // oyun kulaklık çıkarılmış başlar
  }

  toggle(): void {
    if (!game.headsetTaken || this.t !== (this.wanted ? 1 : 0)) return;
    this.wanted = !this.wanted;
    this.player.act(this.wanted ? 'don' : 'doff');
    this.player.headsetSound(this.wanted);
  }

  update(dt: number, first: boolean): void {
    this.t = THREE.MathUtils.clamp(this.t + (this.wanted ? dt : -dt) / WEAR_TIME, 0, 1);
    const on = this.wanted ? this.t > 0.7 : this.t > 0.8;
    if (on !== game.headsetOn) {
      game.headsetOn = on;
      this.player.headsetMuffle(on);
    }
    // 1. şahısta kafa gizlidir: yalnız hareket sırasında gözün önünden geçer
    const shown = this.t > 0 && (!first || this.t < 1);
    if (!shown) {
      this.model.removeFromParent();
      return;
    }
    const parent: THREE.Object3D = first ? this.camera : this.player.headAnchor;
    if (this.model.parent !== parent) parent.add(this.model);
    const k = THREE.MathUtils.smootherstep(this.t, 0, 1);
    const arc = Math.sin(Math.PI * k);
    if (first) {
      this.model.position.set(0, THREE.MathUtils.lerp(-0.45, 0.3, k), THREE.MathUtils.lerp(-0.55, -0.14, k));
      this.model.rotation.set((1 - k) * 0.5, Math.PI, 0);
      this.model.scale.setScalar(1 + k * 0.6);
    } else {
      this.model.position.set(0, THREE.MathUtils.lerp(-0.4, 0.26, k) + arc * 0.22, (1 - k) * 0.45);
      this.model.rotation.set((1 - k) * 0.8, 0, 0);
      const s = THREE.MathUtils.lerp(1.5, 2.3, k);
      this.model.scale.set(s, s * 0.9, s);
    }
  }
}
