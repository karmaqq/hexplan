import type { CheckItem, Stage } from './Chapters';
import type { Lesson } from './Lessons';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

export class QuestView {
  private readonly root = make('div', 'hud-card quest');
  private readonly chapter = make('small');
  private readonly title = make('b');
  private readonly hint = make('span');
  private readonly list = make('ul');
  private readonly materials = make('div', 'hud-card materials');
  private readonly banner = make('div', 'banner');
  private shown = '';

  constructor() {
    this.root.append(this.chapter, this.title, this.hint);
    this.materials.append(make('small', '', 'MALZEMELER'), this.list);
    this.root.style.display = this.materials.style.display = 'none';
    document.getElementById('app')?.append(this.root, this.materials, this.banner);
  }

  render(chapter: string, stage: Stage, nudged: boolean, items: CheckItem[] | null): void {
    const hint = nudged && stage.nudge ? stage.nudge : stage.hint;
    const key = [chapter, stage.title, hint, items?.map((i) => i.label + i.done).join()].join('|');
    if (key === this.shown) return;
    this.shown = key;
    this.root.style.display = '';
    this.materials.style.display = items ? '' : 'none';
    this.chapter.textContent = chapter;
    this.title.textContent = stage.title;
    this.hint.textContent = hint;
    this.list.replaceChildren(...(items ?? []).map((item) => {
      const row = make('li', item.done ? 'done' : '');
      row.append(make('i'), make('span', '', item.label));
      return row;
    }));
    this.root.classList.remove('fresh');
    void this.root.offsetWidth;
    this.root.classList.add('fresh');
  }

  announce(name: string): void {
    this.banner.textContent = name;
    this.banner.classList.remove('on');
    void this.banner.offsetWidth;
    this.banner.classList.add('on');
  }
}

export class LessonView {
  private readonly root = make('div', 'hud-card lesson');
  private readonly title = make('b');
  private readonly text = make('span');
  private readonly row = make('div', 'lesson-keys');
  private readonly bar = make('i', 'lesson-bar');
  private caps: HTMLElement[] = [];

  constructor() {
    this.root.append(this.title, this.text, this.row, this.bar);
    document.getElementById('app')?.append(this.root);
  }

  show(lesson: Lesson): void {
    this.title.textContent = lesson.title;
    this.text.textContent = lesson.text;
    this.caps = lesson.keys.map((k) => make('kbd', '', k.label));
    this.row.replaceChildren(...this.caps);
    this.root.className = 'hud-card lesson on';
  }

  light(live: boolean[], learned: boolean[], progress: number): void {
    this.caps.forEach((cap, i) => {
      cap.classList.toggle('live', live[i]);
      cap.classList.toggle('ok', learned[i]);
    });
    this.bar.style.transform = `scaleX(${Math.min(1, progress)})`;
  }

  complete(): void {
    this.caps.forEach((cap) => cap.classList.add('ok'));
    this.bar.style.transform = 'scaleX(1)';
    this.root.classList.add('done');
  }

  hide(): void {
    this.root.classList.remove('on');
  }
}
