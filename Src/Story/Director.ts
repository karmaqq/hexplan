import { CONFIG, game, quarantine, saveGame, BENCH } from '../Core/World';
import { cursorMode } from '../UI/Hud';
import type { StoryContext } from './Context';
import { LESSONS, type Lesson } from './Lessons';
import { LessonView } from './View';

const SETTLE = 0.3;
const URGENT_SETTLE = 0.1;
const PRAISE = 0.35;
const BREATHE = 0.2;
const BENCH_REACH = 3;
const LEAVE_GRACE = 1.2;

type Active = { lesson: Lesson; held: number[]; turned: number; time: number; yaw: number; pitch: number; away: number; x: number; z: number; distance: number };

export class Director {
  private readonly card = new LessonView();
  private readonly drift = document.createElement('div');
  private driftTime = 0;
  private inDriftRoom = false;
  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private quiet = 2;
  private praise = 0;
  private waiting: { id: string; time: number } = { id: '', time: 0 };
  private active: Active | null = null;

  constructor() {
    this.drift.className = 'drift-warning';
    this.drift.setAttribute('role', 'status');
    this.drift.innerHTML = '<b>Sapma Anomalisi</b><span>Anomaliyi çözmediğin sürece kapılar seni farklı yerlere götürür</span>';
    document.getElementById('app')?.append(this.drift);
    window.addEventListener('keydown', (e) => {
      this.down.add(e.code);
      this.tapped.add(e.code);
    }, true);
    window.addEventListener('keyup', (e) => this.down.delete(e.code), true);
    window.addEventListener('blur', () => this.down.clear());
  }

  reset(): void {
    this.drop();
    this.card.hide();
    this.down.clear();
    this.tapped.clear();
    this.praise = 0;
    this.quiet = 2;
    this.driftTime = 0;
    this.inDriftRoom = false;
    this.drift.classList.remove('on');
    this.waiting = { id: '', time: 0 };
  }

  update(dt: number, c: StoryContext): void {
    const paused = cursorMode() === 'menu';
    const inDriftRoom = c.room === 6 && !game.driftSolved && !c.intro;
    if (inDriftRoom && !this.inDriftRoom) this.driftTime = 6;
    if (!paused && inDriftRoom) this.driftTime = Math.max(0, this.driftTime - dt);
    this.inDriftRoom = inDriftRoom;
    this.drift.classList.toggle('on', inDriftRoom && this.driftTime > 0 && !paused);
    if (c.intro === 'fly') {
      this.drop();
      this.tapped.clear();
      return;
    }
    if (!game.benchSeen && c.room === BENCH.room && Math.hypot(c.local.x - BENCH.x, c.local.z - BENCH.z) < BENCH_REACH) {
      game.benchSeen = true;
      saveGame();
    }
    this.updateLesson(dt, c, paused);
    this.tapped.clear();
  }

  private updateLesson(dt: number, c: StoryContext, paused: boolean): void {
    if (quarantine.left > 0) {
      this.praise = 0;
      this.drop();
      this.card.hide();
      return;
    }
    if (this.praise > 0) {
      this.praise -= dt;
      if (this.praise <= 0) {
        this.card.hide();
        this.quiet = BREATHE;
      }
      return;
    }
    const open = (l: Lesson) => (CONFIG.ui.showHelp || l.id === 'look') && (l.repeat || !game.lessons.includes(l.id)) && (!c.intro || l.id === 'look');
    const urgent = this.active && !this.active.lesson.urgent
      && LESSONS.some((l) => l.urgent && open(l) && l.when(c));
    if (urgent) this.drop();
    if (this.active) {
      this.practise(dt, c, this.active, paused);
      return;
    }
    if (paused) return;
    this.quiet = Math.max(0, this.quiet - dt);
    const eligible = LESSONS.filter((l) => open(l) && l.when(c));
    const next = eligible.find((l) => l.urgent) ?? eligible[0];
    if (!next) {
      this.waiting = { id: '', time: 0 };
      return;
    }
    if (this.waiting.id !== next.id) this.waiting = { id: next.id, time: 0 };
    this.waiting.time += dt;
    const ready = next.urgent ? this.waiting.time > URGENT_SETTLE : this.waiting.time > SETTLE && this.quiet <= 0;
    if (!ready) return;
    this.active = { lesson: next, held: next.keys.map(() => 0), turned: 0, time: 0, yaw: c.yaw, pitch: c.pitch, away: 0, x: c.position.x, z: c.position.z, distance: 0 };
    this.card.show(next);
  }

  private practise(dt: number, c: StoryContext, active: Active, paused: boolean): void {
    const { lesson } = active;
    const live = lesson.keys.map((k) => k.codes.some((code) => this.down.has(code) || this.tapped.has(code)));
    const turn = Math.abs(Math.atan2(Math.sin(c.yaw - active.yaw), Math.cos(c.yaw - active.yaw))) + Math.abs(c.pitch - active.pitch);
    if (!paused) {
      live.forEach((on, i) => on && (active.held[i] = 1));
      active.turned += turn;
      active.yaw = c.yaw;
      active.pitch = c.pitch;
      active.time += dt;
      if (lesson.id === 'move' && c.room === 0 && live.some(Boolean)) {
        active.distance += Math.hypot(c.position.x - active.x, c.position.z - active.z);
      }
    }
    active.x = c.position.x;
    active.z = c.position.z;
    const learned = active.held.map((t) => t > 0);
    const share = lesson.id === 'look'
      ? active.turned / 2
      : lesson.id === 'move' ? active.distance / 0.75
      : learned.filter(Boolean).length / Math.max(1, learned.length);
    this.card.light(live, learned, share);

    const finished = lesson.done ? lesson.done(c, active) : learned.every(Boolean);
    if (finished) {
      if (!lesson.repeat) {
        game.lessons.push(lesson.id);
        saveGame();
      }
      this.card.complete();
      this.praise = PRAISE;
      this.active = null;
      return;
    }
    active.away = lesson.when(c) || paused ? 0 : active.away + dt;
    if (active.away > LEAVE_GRACE) {
      if (lesson.id === 'chest') {
        game.lessons.push(lesson.id);
        saveGame();
      }
      this.drop();
    }
  }

  private drop(): void {
    if (!this.active) return;
    this.active = null;
    this.quiet = 1;
    this.card.hide();
  }
}
