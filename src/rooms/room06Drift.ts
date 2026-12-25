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
/*  İsteğe bağlı bulmaca. Üç kaide, ikişer kapının numarasını düzeltir.       */
/*  Bozuk kapıdaki mor portal yanlış odaya atar. Her kaidede sapma daralır.   */
/*  Dalga yerdeki oyuncuyu savurur ve çözülmemiş kaideleri başa sarar.        */

const REACH = 1.6;
const PUSH = 14;

function build(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const fx = createDriftFx(room, radius, wallHeight);
  if (game.driftSolved) game.driftNodes = [true, true, true]; // eski kayıt
  const anchors = createAnchors(room, game.driftNodes);
  const doors = createDoorLinks(room, fx.apothem, anchors.dials);
  fx.group.add(anchors.group, doors.group);
  const solvedCount = () => anchors.dials.filter((d) => d.solved).length;

  let player: RoomPlayerState | null = null;
  let time = 0;
  let struck = false;

  const nearest = () => {
    if (!player || player.roomId !== room.id) return null;
    const x = player.position.x - room.center.x;
    const z = player.position.z - room.center.z;
    return anchors.dials.find((d) => !d.solved && Math.hypot(x - d.x, z - d.z) < REACH) ?? null;
  };

  const onKey = (e: KeyboardEvent) => {
    const dial = e.code === 'KeyE' && !e.repeat ? nearest() : null;
    if (!dial || !player) return;
    dial.next();
    dial.show();
    player.act('press');
    player.device('lever', 0.7);
    if (!dial.solved) return;
    game.driftNodes = anchors.dials.map((d) => d.solved);
    game.driftSolved = solvedCount() === 3;
    player.cue('solve', 0.85 + solvedCount() * 0.12);
    if (game.driftSolved) player.device('reveal', 1);
    saveGame();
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
        title: 'Sapma kaidesini ayarla',
        at: new THREE.Vector3(room.center.x + dial.x, 2.1, room.center.z + dial.z),
        ready: true,
      };
    },
    update: (dt, _uv, state) => {
      player = state;
      time += dt;
      const stage = solvedCount();
      const wave = fx.update(dt, state, stage);
      anchors.update(time);
      doors.update(time);
      const x = state.position.x - room.center.x;
      const z = state.position.z - room.center.z;
      const inside = state.roomId === room.id;
      state.anomaly(stage, inside ? 1 : Math.max(0, 0.5 - (Math.hypot(x, z) - fx.apothem) / 8));
      const target = doors.crossed(x, z, inside);
      if (target !== null) {
        state.device('spark', 1);
        state.teleport(target);
        return;
      }

      if (wave === null) {
        struck = false;
        return;
      }
      if (struck || state.roomId !== room.id) return;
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
      anchors.dials.forEach((d) => { if (!d.solved) { d.choice = 0; d.show(); } });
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
