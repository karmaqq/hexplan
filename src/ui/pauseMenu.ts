import type { App } from '../core/App';
import {
  SETTING_GROUPS,
  formatSetting,
  getSetting,
  persistSetting,
  setSetting,
  type SettingDef,
} from './settings';
import { cursorExitAge, initCursor, setMenuOpen } from './cursor';
import { CharacterPreview, CrosshairPreview, NameBar } from './preview';

let current: PauseMenu | null = null;

const ESC_ECHO = 300;
const DEFAULT_NOTE = 'Ayarların otomatik kaydedilir. İlerlemen silinmez.';

export function installPauseGate(): void {
  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      const menu = current;
      if (!menu) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat && cursorExitAge() > ESC_ECHO) menu.toggle();
        return;
      }
      if (!menu.isOpen) return;
      if (e.target instanceof Element && e.target.closest('.lil-gui')) return;
      menu.handleKey(e);
      e.stopImmediatePropagation();
    },
    true,
  );
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class PauseMenu {
  private readonly root = el('div', 'pause');
  private readonly refreshers: Array<() => void> = [];
  private readonly tabs: Array<{ id: string; tab: HTMLButtonElement; page: HTMLElement }> = [];
  private readonly resumeButton = el('button', 'pause-btn primary');
  private readonly resetButton = el('button', 'pause-btn');
  private readonly note = el('span', 'pause-note', DEFAULT_NOTE);
  private opened = false;
  private resetArmed = false;
  private resetTimer = 0;
  private noteTimer = 0;
  private readonly nameBar = new NameBar();
  private readonly character = new CharacterPreview();
  private readonly crosshair = new CrosshairPreview();
  private activeTab = '';

  constructor(private readonly app: App) {
    current = this;
    this.build();
    document.body.append(this.root);
    initCursor(app.renderer.domElement, () => this.show());
  }

  get isOpen(): boolean {
    return this.opened;
  }

  show(): void {
    if (this.opened) return;
    this.opened = true;
    this.refresh();
    this.root.classList.add('open');
    this.app.setPaused(true);
    setMenuOpen(true);
    this.syncPreviews();
    this.resumeButton.focus({ preventScroll: true });
  }

  hide(): void {
    if (!this.opened) return;
    this.opened = false;
    this.disarmReset();
    this.root.classList.remove('open');
    this.app.setPaused(false);
    this.syncPreviews();
    setMenuOpen(false);
  }

  toggle(): void {
    if (this.opened) this.hide();
    else this.show();
  }

  refresh(): void {
    for (const paint of this.refreshers) paint();
  }

  handleKey(e: KeyboardEvent): void {
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (e.code === 'Tab') {
      const items = Array.from(
        this.root.querySelectorAll<HTMLElement>('button:not([disabled]), input'),
      ).filter((node) => node.offsetParent !== null && node.tabIndex >= 0);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const outside = !target || !this.root.contains(target);
      if (outside || (e.shiftKey && target === first)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!e.shiftKey && target === last) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && target?.classList.contains('pause-tab')) {
      const at = this.tabs.findIndex((t) => t.tab === target);
      const next = this.tabs[(at + (e.code === 'ArrowRight' ? 1 : this.tabs.length - 1)) % this.tabs.length];
      this.select(next.id);
      next.tab.focus();
      e.preventDefault();
    }
  }

  private build(): void {
    const root = this.root;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'pause-title');

    const panel = el('div', 'pause-panel');
    const head = el('header', 'pause-head');
    const title = el('h1', 'pause-title', 'Hexplan');
    title.id = 'pause-title';
    head.append(el('div', 'pause-kicker', 'DURAKLATILDI'), title);

    const nav = el('nav', 'pause-tabs');
    nav.setAttribute('role', 'tablist');
    const body = el('div', 'pause-body');

    for (const group of SETTING_GROUPS) {
      const tab = el('button', 'pause-tab', group.title);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.addEventListener('click', () => this.select(group.id));
      const page = el('div', 'pause-page');
      page.setAttribute('role', 'tabpanel');
      if (group.id === 'arayuz') {
        const previews = el('div', 'pause-previews');
        const frame = el('div', 'pv');
        frame.append(this.nameBar.root, this.character.root, this.crosshair.root);
        previews.append(frame);
        const rows = el('div', 'pause-rows');
        for (const def of group.items) this.addRow(rows, def);
        page.classList.add('split');
        page.append(previews, rows);
        this.refreshers.push(() => {
          this.nameBar.refresh();
          this.crosshair.refresh();
          this.character.refresh();
        });
      } else {
        for (const def of group.items) this.addRow(page, def);
      }
      nav.append(tab);
      body.append(page);
      this.tabs.push({ id: group.id, tab, page });
    }
    this.select(SETTING_GROUPS[0].id);

    const foot = el('footer', 'pause-foot');
    this.resetButton.type = 'button';
    this.resetButton.textContent = 'Varsayılana dön';
    this.resetButton.addEventListener('click', () => this.askReset());
    this.resumeButton.type = 'button';
    this.resumeButton.append('Devam et ', el('kbd', '', 'ESC'));
    this.resumeButton.addEventListener('click', () => this.hide());
    foot.append(this.resetButton, this.note, this.resumeButton);

    panel.append(head, nav, body, foot);
    root.append(panel);
  }

  private syncPreviews(): void {
    this.character.setActive(this.opened && this.activeTab === 'arayuz');
  }

  private select(id: string): void {
    this.activeTab = id;
    for (const t of this.tabs) {
      const on = t.id === id;
      t.tab.setAttribute('aria-selected', String(on));
      t.tab.tabIndex = on ? 0 : -1;
      t.page.classList.toggle('active', on);
    }
    this.syncPreviews();
  }

  private askReset(): void {
    if (!this.resetArmed) {
      this.resetArmed = true;
      this.resetButton.textContent = 'Emin misin? Tekrar tıkla';
      this.resetButton.classList.add('danger');
      this.resetTimer = window.setTimeout(() => this.disarmReset(), 4000);
      return;
    }
    this.disarmReset();
    this.app.resetSettings();
    this.flash('Ayarlar varsayılana döndü. İlerlemen korundu.');
  }

  private disarmReset(): void {
    window.clearTimeout(this.resetTimer);
    this.resetArmed = false;
    this.resetButton.textContent = 'Varsayılana dön';
    this.resetButton.classList.remove('danger');
  }

  private flash(text: string): void {
    this.note.textContent = text;
    this.note.classList.add('flash');
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => {
      this.note.textContent = DEFAULT_NOTE;
      this.note.classList.remove('flash');
    }, 3000);
  }

  private commit(def: SettingDef, value: number | boolean | string, save: boolean): void {
    setSetting(def.path, value);
    const light = def.path.startsWith('ui.') || def.path.startsWith('audio.') || def.path.startsWith('player.');
    this.app.applyConfig(light ? 'light' : 'all');
    this.nameBar.refresh();
    this.crosshair.refresh();
    this.character.refresh();
    if (save) {
      persistSetting(def.path);
      this.app.gui.syncDisplay();
    }
  }

  private addRow(page: HTMLElement, def: SettingDef): void {
    if (def.section) page.append(el('div', 'pause-section', def.section));
    const row = el('div', 'pause-row');
    const id = `set-${def.path.replace('.', '-')}`;
    const label = el('label', 'pause-label', def.label);
    const control = el('div', 'pause-control');
    row.append(label, control);
    page.append(row);

    if (def.type === 'slider') {
      const slider = def;
      const input = el('input', 'pause-range');
      input.type = 'range';
      input.id = id;
      input.min = String(slider.min);
      input.max = String(slider.max);
      input.step = String(slider.step);
      const value = el('span', 'pause-value');
      label.htmlFor = id;
      const paint = (): void => {
        const v = Number(getSetting(slider.path));
        input.value = String(v);
        value.textContent = formatSetting(slider, v);
        const pct = ((v - slider.min) / (slider.max - slider.min)) * 100;
        input.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct))}%`);
      };
      input.addEventListener('input', () => {
        this.commit(slider, Number(input.value), false);
        paint();
      });
      input.addEventListener('change', () => {
        persistSetting(slider.path);
        this.app.gui.syncDisplay();
      });
      control.append(input, value);
      this.refreshers.push(paint);
      return;
    }

    if (def.type === 'text') {
      const field = def;
      const input = el('input', 'pause-text');
      input.type = 'text';
      input.id = id;
      input.maxLength = field.max;
      input.spellcheck = false;
      input.autocomplete = 'off';
      label.htmlFor = id;
      const paint = (): void => {
        if (document.activeElement !== input) input.value = String(getSetting(field.path));
      };
      const clean = (raw: string): string => raw.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, field.max);
      input.addEventListener('input', () => {
        const next = clean(input.value);
        if (next !== input.value) input.value = next;
        if (next.trim()) this.commit(field, next.trim(), false);
      });
      input.addEventListener('change', () => {
        input.value = String(getSetting(field.path));
        persistSetting(field.path);
        this.app.gui.syncDisplay();
      });
      control.append(input);
      this.refreshers.push(paint);
      return;
    }

    if (def.type === 'toggle') {
      const toggle = def;
      const button = el('button', 'pause-switch');
      button.type = 'button';
      button.id = id;
      button.setAttribute('role', 'switch');
      label.htmlFor = id;
      const paint = (): void => {
        button.setAttribute('aria-checked', String(Boolean(getSetting(toggle.path))));
      };
      button.addEventListener('click', () => {
        this.commit(toggle, !getSetting(toggle.path), true);
        paint();
      });
      control.append(button);
      this.refreshers.push(paint);
      return;
    }

    const options =
      def.type === 'choice'
        ? def.options.map((o) => ({ value: o.value, text: o.label, color: '' }))
        : def.colors.map((c) => ({ value: c.value, text: c.label, color: c.value }));
    const swatches = def.type === 'swatch';
    const group = el('div', swatches ? 'pause-swatches' : 'pause-seg');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', def.label);
    const buttons = options.map((option) => {
      const button = el('button', swatches ? 'pause-swatch' : '');
      button.type = 'button';
      button.setAttribute('role', 'radio');
      if (swatches) {
        button.style.background = option.color;
        button.title = option.text;
        button.setAttribute('aria-label', option.text);
      } else {
        button.textContent = option.text;
      }
      button.addEventListener('click', () => {
        this.commit(def, option.value, true);
        paint();
      });
      return button;
    });
    const paint = (): void => {
      const now = String(getSetting(def.path)).toLowerCase();
      buttons.forEach((button, i) => {
        button.setAttribute('aria-checked', String(String(options[i].value).toLowerCase() === now));
      });
    };
    group.append(...buttons);
    control.append(group);
    this.refreshers.push(paint);
  }
}
