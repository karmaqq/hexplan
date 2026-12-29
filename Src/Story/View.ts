import type { Lesson } from './Lessons';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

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
    this.row.classList.toggle('movement-keys', lesson.id === 'move');
    this.row.replaceChildren(...this.caps);
    this.root.className = `hud-card lesson on${lesson.danger ? ' danger' : ''}`;
  }

  light(live: boolean[], learned: boolean[], progress: number, keys: Lesson['keys']): void {
    this.caps.forEach((cap, i) => { if (cap.textContent !== keys[i]?.label) cap.textContent = keys[i]?.label ?? ''; });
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
