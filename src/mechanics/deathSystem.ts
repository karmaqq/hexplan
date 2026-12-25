/* ═══════════════════════════════════════════════════════════════════════════ */
/*                          ÖLÜM MEKANİĞİ                                    */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Genel ölüm servisi. Odayı bilmez; sadece öldürme/yeniden doğma uygular.    */
/*  Bir oda ölümü tetiklemek isterse RoomPlayerState.die() kullanır.           */

import { game, visit } from '../core/GameState';
import { reachable } from '../core/level';
import type { Box } from '../rooms/types';
import type { Mechanic, MechanicContext } from './types';

/** Eşyaların bırakılmayacağı odalar */
const EXCLUDED = [0, 9, 10, 13, 20, 24, 25, 26];

export type DeathSystem = Mechanic & {
  die: () => void;
  danger: (amount: number) => void;
};

export function createDeathSystem(ctx: MechanicContext): DeathSystem {
  const veil = document.createElement('div');
  const notice = document.createElement('div');
  let noticeTime = 0;

  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d';
  notice.className = 'hud-card';
  notice.style.cssText = 'top:18%;left:50%;transform:translateX(-50%);padding:10px 16px;display:none';
  document.getElementById('app')?.append(veil, notice);

  const danger = (amount: number): void => {
    veil.style.opacity = String(Math.min(1, Math.max(0, amount)));
  };

  const die = (): void => {
    const death = ctx.player.currentRoomId;
    const open = reachable(0, game.openLocks);
    const safe = game.visited.filter((id) => id !== death && !EXCLUDED.includes(id) && open.has(id));
    const chests = safe.filter((id) => [8, 12, 14, 18].includes(id));
    const options = chests.length ? chests : safe;
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = ctx.items.scatter(target);
    const c = ctx.world.rooms[0].center;
    ctx.player.group.position.set(c.x, 0, c.z);
    ctx.player.currentRoomId = 0;
    ctx.player.velocityY = 0;
    danger(0);
    notice.textContent = moved ? `Öldün. Eşyaların Oda ${target}'e saçıldı.` : 'Öldün. Envanter boştu.';
    notice.style.display = 'block';
    noticeTime = 3;
    ctx.cue('fail', 0.35);
  };

  return {
    die,
    danger,
    update(dt: number): Box[] {
      visit(ctx.player.currentRoomId);
      noticeTime -= dt;
      if (noticeTime <= 0) notice.style.display = 'none';
      return [];
    },
    dispose(): void {
      veil.remove();
      notice.remove();
    },
  };
}
