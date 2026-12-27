import { CONFIG, game, saveGame, BENCH } from '../Core/World';
import { cursorMode } from '../UI/Hud';
import type { StoryContext } from './Context';
import { currentChapter, materialList } from './Chapters';
import { LESSONS, type Lesson } from './Lessons';
import { LessonView, QuestView } from './View';

const NUDGE_AFTER = 150;
const SETTLE = 0.3;
const URGENT_SETTLE = 0.1;
const PRAISE = 0.35;
const BREATHE = 0.2;
const BENCH_REACH = 3;
const BANNER_TIME = 3.5;
const LEAVE_GRACE = 1.2;

type Active = { lesson: Lesson; held: number[]; turned: number; time: number; yaw: number; pitch: number; away: number };

export class Director {
  private readonly quest = new QuestView();
  private readonly card = new LessonView();
  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private chapter = '';
  private stage = '';
  private stuck = 0;
  private quiet = 2;
  private praise = 0;
  private waiting: { id: string; time: number } = { id: '', time: 0 };
  private active: Active | null = null;

  constructor() {
    window.addEventListener('keydown', (e) => {
      this.down.add(e.code);
      this.tapped.add(e.code);
    }, true);
    window.addEventListener('keyup', (e) => this.down.delete(e.code), true);
    window.addEventListener('blur', () => this.down.clear());
  }

  update(dt: number, c: StoryContext): void {
    const paused = cursorMode() === 'menu';
    if (c.intro === 'fly') {
      this.drop();
      this.tapped.clear();
      return;
    }
    if (!game.benchSeen && c.room === BENCH.room && Math.hypot(c.local.x - BENCH.x, c.local.z - BENCH.z) < BENCH_REACH) {
      game.benchSeen = true;
      saveGame();
    }
    if (!paused && !c.intro) this.updateQuest(dt);
    this.updateLesson(dt, c, paused);
    this.tapped.clear();
  }

  private updateQuest(dt: number): void {
    if (this.praise > 0) return;
    const chapter = currentChapter();
    const stage = chapter.stage();
    if (chapter.id !== this.chapter) {
      if (this.chapter || !game.hasUv) {
        this.quest.announce(chapter.name);
        this.quiet = Math.max(this.quiet, BANNER_TIME);
      }
      this.chapter = chapter.id;
    }
    if (stage.title !== this.stage) {
      this.stage = stage.title;
      this.stuck = 0;
    }
    this.stuck += dt;
    this.quest.render(chapter.name, stage, this.stuck > NUDGE_AFTER, materialList());
  }

  private updateLesson(dt: number, c: StoryContext, paused: boolean): void {
    if (this.praise > 0) {
      this.praise -= dt;
      if (this.praise <= 0) {
        this.card.hide();
        this.quiet = BREATHE;
      }
      return;
    }
    if (!CONFIG.ui.showHelp) {
      this.drop();
      return;
    }
    const open = (l: Lesson) => (l.repeat || !game.lessons.includes(l.id)) && (!c.intro || l.id === 'look');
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
    this.active = { lesson: next, held: next.keys.map(() => 0), turned: 0, time: 0, yaw: c.yaw, pitch: c.pitch, away: 0 };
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
    }
    const learned = active.held.map((t) => t > 0);
    const share = lesson.id === 'look'
      ? active.turned / 2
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
