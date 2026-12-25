import * as THREE from 'three';
import { ROOM_FOCUS, type RoomState } from '../core/world';
import { game, saveGame } from '../core/GameState';
import { createDriftFx, FIELD } from './room06Fx';
import { createAnchors } from './room06Anchors';
import { createDoorLinks } from './room06Doors';
import type { RoomModule, RoomPlayerState, RoomRuntime } from './types';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ODA 6 — SAPMA HALKASI                            */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  İsteğe bağlı bulmaca, kapı kilitlemez. Üç çapa doğru kurulunca oda onarılır. */
/*  Dalga yerdeki oyuncuyu merkeze savurur ve çapaları başa sarar.             */
/*  Korunma: zıplamak ya da merkezdeki enerji alanında süzülmek.               */

const REACH = 1.6;
const PUSH = 14;

function build(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const fx = createDriftFx(room, radius, wallHeight);
  const anchors = createAnchors(room, game.driftSolved);
  const doors = createDoorLinks(room, fx.apothem);
  fx.group.add(anchors.group, doors.group);

  let player: RoomPlayerState | null = null;
  let time = 0;
  let struck = false;

  const nearest = () => {
    if (!player || player.roomId !== room.id || game.driftSolved) return null;
    const x = player.position.x - room.center.x;
    const z = player.position.z - room.center.z;
    return anchors.dials.find((d) => Math.hypot(x - d.x, z - d.z) < REACH) ?? null;
  };

  const onKey = (e: KeyboardEvent) => {
    const dial = e.code === 'KeyE' && !e.repeat ? nearest() : null;
    if (!dial || !player) return;
    dial.choice = (dial.choice + 1) % 3;
    player.act('press');
    player.device('lever', 0.7);
    game.driftSolved = anchors.dials.every((d) => d.correct());
    anchors.dials.forEach((d) => d.show(game.driftSolved));
    if (game.driftSolved) {
      player.cue('solve');
      saveGame();
    }
  };
  window.addEventListener('keydown', onKey);

  return {
    group: fx.group,
    obstacles: anchors.dials.map((d) => ({
      x: room.center.x + d.x, z: room.center.z + d.z, w: 0.6, d: 0.6, y0: 0, y1: 1.1,
    })),
    surface: 'floor',
    focus: ROOM_FOCUS[room.id],
    prompt: () => {
      const dial = nearest();
      return dial && {
        title: 'Zaman çapasını çevir',
        at: new THREE.Vector3(room.center.x + dial.x, 2.1, room.center.z + dial.z),
        ready: true,
      };
    },
    update: (dt, _uv, state) => {
      player = state;
      time += dt;
      const wave = fx.update(dt, state, game.driftSolved);
      doors.update(time, anchors.dials.map((d) => game.driftSolved || d.correct()), game.driftSolved, wave !== null);

      if (wave === null) {
        struck = false;
        return;
      }
      if (struck || state.roomId !== room.id) return;
      const x = state.position.x - room.center.x;
      const z = state.position.z - room.center.z;
      const reach = Math.max(...[0, 1, 2].map((k) => {
        const a = room.edgeAngles[k];
        return Math.abs(x * Math.cos(a) + z * Math.sin(a));
      }));
      if (wave > reach) return;
      struck = true; // cephe oyuncunun üstünden geçti
      const dist = Math.hypot(x, z);
      if (dist < FIELD || state.position.y > 0.35) return;
      state.push((-x / dist) * PUSH, (-z / dist) * PUSH);
      state.device('spark', 0.8);
      anchors.dials.forEach((d) => { d.choice = 0; d.show(false); });
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      fx.dispose();
      anchors.dispose();
      doors.dispose();
    },
  };
}

export const room06: RoomModule = { id: 6, build };
