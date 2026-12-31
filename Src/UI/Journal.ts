import { BRIDGE_COST, CONFIG, MAINTENANCE, RETURN_RIFT_USED, frequencyLinkReady, game, recoveryPickups } from '../Core/World';
import { NAMES } from '../Player/Inventory';
import { cursorMode } from './UI';

type Discovery = { title: string; status: string; tone?: 'ready' | 'held' };
type Material = keyof typeof BRIDGE_COST;
const materials = Object.keys(BRIDGE_COST) as Material[];
const has = (flag: string) => game.openLocks.includes(flag);
const seen = (room: number) => game.visited.includes(room);

function mainTask(): Discovery {
  const installed = ['core0', 'core1', 'core2'].filter(has).length;
  if (has('final')) return { title: 'Kapsül yolculuğu', status: 'Tamamlandı' };
  if (has('kol34')) return { title: 'Kapsüle dön', status: 'Kapsül hazır' };
  if (installed === 3) return { title: 'Terminale eriş', status: 'Kapsül onay bekliyor' };
  if (!game.hasUv) return { title: 'Feneri al', status: '' };
  if (!game.headsetTaken) return { title: 'Keşif Yap', status: 'UV feneri alındı' };
  if (!has('bridge')) return { title: 'Geçişi onar', status: game.crafted ? 'Köprü hazır' : game.benchSeen ? 'Köprü parçalarını topla' : game.lessons.includes('bridgeSeen') ? 'Tezgâha dön' : 'Hasarlı geçidi incele' };
  if (!has('guc')) return { title: 'Gücü geri getir', status: game.fuseIn ? 'Sigorta takıldı' : 'Güç hattı devre dışı' };
  if (!has('kasa')) return { title: 'Karantina', status: 'Tüpleri zamanında kapat' };
  return { title: 'Çekirdekleri bul', status: '' };
}

function entries(): Discovery[] {
  const active: Discovery[] = [];
  const add = (when: boolean, title: string, status: string) => { if (when) active.push({ title, status }); };
  add(seen(2) && !game.headsetTaken, 'Dinleme parkuru', game.soundSolved ? 'Kulaklık hazır' : 'Keşfedildi');
  add(seen(5) && !has('guc'), 'Kör Frekans', game.listenSolved ? 'Sinyaller çözüldü' : frequencyLinkReady() ? 'Bağlantı hazır' : 'Henüz keşfedilmedi');
  const cores = [
    { title: 'Su hattı', item: 'coreWater', discovered: has('waterCoreSeen') },
    { title: 'Ses hattı', item: 'coreSound', discovered: seen(24) },
    { title: 'Işık hattı', item: 'coreLight', discovered: has('lightCoreSeen') },
  ] as const;
  cores.forEach(({ title, item, discovered }, i) => {
    const installedCore = has(`core${i}`);
    const held = game.slots.includes(item) || game.chest.includes(item);
    if (!discovered && !held && !installedCore) return;
    active.push({ title, status: installedCore ? 'Çekirdek Yerleştirildi' : held ? 'Çekirdek Alındı' : 'Çekirdek Aranıyor',
      tone: installedCore ? 'ready' : held ? 'held' : undefined });
  });
  add(has('exposed') && !game.hasBoots, 'Koruyucu ekipman', 'Dolap açıldı');
  add(seen(27) && !has('bolme'), 'Tavan düzeneği', 'Keşfedildi');
  add(has('bolme') && !has('drain'), 'Havuz vanası', has('vana') ? 'Vana takıldı' : game.slots.includes('valve') ? 'Kol alındı' : 'Vana kolu açığa çıktı');
  add(seen(29) && ['core0', 'core1', 'core2'].some(has) && !has(MAINTENANCE.key), 'Bakım gözü', 'Ödül hazır');
  add(seen(19) && has(MAINTENANCE.key) && !has(MAINTENANCE.gate), 'Avlu servisi', 'Kilitli');
  add(has(MAINTENANCE.gate) && !has(MAINTENANCE.aligned), 'Dış bakım kılavuzu', 'Hiza bekliyor');
  add(seen(35) && has('kol34') && !has(RETURN_RIFT_USED), 'Geri Çağırma yarığı', 'Hazır');
  return active;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, value?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = className;
  if (value) el.textContent = value;
  return el;
}

function materialStatus() {
  if (!game.benchSeen || game.crafted) return [];
  return materials.map(item => {
    const total = BRIDGE_COST[item];
    const delivered = Math.min(total, game.counts[item]);
    const carried = Math.min(total - delivered, game.slots.filter(slot => slot === item).length);
    return { item, total, gathered: delivered + carried };
  });
}

export class JournalView {
  private readonly root = node('aside', 'hud-card quest');
  private expanded = false;
  private rendered = '';
  private currentTask = '';
  private headsetTaken = game.headsetTaken;
  private headsetCueUntil = 0;
  private summary = node('section', 'quest-summary');
  private readonly body = node('div', 'quest-body');

  constructor(container: HTMLElement, enabled: boolean) {
    this.root.hidden = true;
    if (!enabled) return;
    container.append(this.root);
    const header = node('header', 'quest-header');
    header.append(node('small', '', 'Ana görev'));
    this.body.setAttribute('role', 'region');
    this.body.setAttribute('aria-label', 'Görev ayrıntıları');
    this.body.setAttribute('aria-keyshortcuts', 'PageUp PageDown');
    this.body.append(node('div', 'quest-content'));
    this.root.append(header, this.summary, this.body);
    this.root.setAttribute('aria-label', 'Saha defteri');
    window.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || (event.code !== 'Tab' && event.code !== 'PageUp' && event.code !== 'PageDown')
        || (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable]'))
        || !this.detailsAvailable()) return;
      if (event.code === 'PageUp' || event.code === 'PageDown') {
        const content = this.scrollableContent();
        if (!content) return;
        event.preventDefault();
        content.scrollBy(0, content.clientHeight * (event.code === 'PageUp' ? -0.85 : 0.85));
        return;
      }
      if (event.repeat) return;
      event.preventDefault();
      if (!game.benchSeen && !game.crafted && !has('bridge')) return;
      this.expanded = !this.expanded;
      this.render();
    }, true);
    window.addEventListener('wheel', event => {
      if (event.ctrlKey || event.metaKey || !event.deltaY || !this.detailsAvailable()) return;
      const content = this.scrollableContent();
      if (!content) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? content.clientHeight : 1;
      content.scrollBy(0, event.deltaY * unit);
    }, { capture: true, passive: false });
  }

  private detailsAvailable(): boolean {
    return CONFIG.ui.showTasks && !this.root.hidden && cursorMode() === 'play'
      && window.getComputedStyle(this.root).visibility === 'visible';
  }

  private scrollableContent(): Element | null {
    const content = this.body.firstElementChild;
    return this.body.classList.contains('open') && content && content.scrollHeight > content.clientHeight ? content : null;
  }

  reset(): void {
    this.expanded = false;
    this.headsetTaken = game.headsetTaken;
    this.headsetCueUntil = 0;
  }

  update(hidden: boolean): void {
    if (game.headsetTaken && !this.headsetTaken) this.headsetCueUntil = performance.now() + 1450;
    this.headsetTaken = game.headsetTaken;
    this.root.hidden = !this.root.isConnected || hidden || cursorMode() !== 'play';
    if (!this.root.hidden) {
      if (!CONFIG.ui.showTasks) this.expanded = false;
      this.render();
    }
  }

  private render(): void {
    const main = performance.now() < this.headsetCueUntil
      ? { title: 'Keşif Yap', status: 'Kulaklık alındı', tone: 'ready' }
      : mainTask();
    const discoveries = this.expanded ? entries() : [];
    const parts = this.expanded ? materialStatus() : [];
    const recovered = this.expanded ? recoveryPickups().map(p => NAMES[p.item]) : [];
    const key = JSON.stringify([main, discoveries, parts, recovered, this.expanded, CONFIG.ui.showTasks]);
    if (key === this.rendered) return;
    this.rendered = key;
    const status = main.status ? node('span', main.tone ? `quest-${main.tone}` : '', main.status) : null;
    if (this.currentTask !== main.title) {
      const previous = this.summary;
      const next = node('section', 'quest-summary quest-enter');
      next.append(node('b', '', main.title));
      if (status) next.append(status);
      previous.after(next);
      previous.classList.add('quest-exit');
      previous.setAttribute('aria-hidden', 'true');
      window.setTimeout(() => previous.remove(), 190);
      this.summary = next;
      this.currentTask = main.title;
    } else {
      this.summary.replaceChildren(node('b', '', main.title));
      if (status) this.summary.append(status);
    }
    const showBody = this.expanded && !!(discoveries.length || parts.length || recovered.length);
    const wasOpen = this.body.classList.contains('open');
    const scrollTop = wasOpen ? this.body.firstElementChild?.scrollTop ?? 0 : 0;
    const previousRows = wasOpen ? Array.from(this.body.querySelectorAll<HTMLLIElement>('[data-discovery]')) : [];
    const existing = new Map(previousRows.map(row => [row.dataset.discovery, row.dataset.status] as const));
    this.body.classList.toggle('open', showBody);
    this.body.setAttribute('aria-hidden', String(!showBody));
    if (!showBody) {
      if (wasOpen && this.expanded) this.body.firstElementChild?.classList.add('quest-discovery-exit');
      return;
    }
    const body = node('div', 'quest-content');
    const titles = new Set(discoveries.map(item => item.title));
    const retiring = previousRows.flatMap((row, index) =>
      row.dataset.discovery && !titles.has(row.dataset.discovery) ? [{ row, index }] : []);
    if (discoveries.length || retiring.length) {
      const heading = node('small', '', 'Aktif keşifler');
      const list = node('ul', 'quest-discoveries');
      for (const item of discoveries) {
        const row = node('li', wasOpen && !existing.has(item.title) ? 'quest-discovery-enter' : '');
        row.dataset.discovery = item.title;
        row.dataset.status = item.status;
        const value = node('span', item.tone ? `quest-${item.tone}` : '', item.status);
        if (existing.has(item.title) && existing.get(item.title) !== item.status) {
          value.classList.add('quest-discovery-enter');
        }
        row.append(node('b', '', item.title), value);
        list.append(row);
      }
      for (const { row, index } of retiring) {
        delete row.dataset.discovery;
        row.setAttribute('aria-hidden', 'true');
        row.classList.remove('quest-discovery-enter');
        row.classList.add('quest-discovery-exit');
        list.insertBefore(row, list.children[index] ?? null);
        window.setTimeout(() => {
          row.remove();
          if (!list.children.length) {
            list.remove();
            heading.remove();
          }
        }, 190);
      }
      body.append(heading, list);
    }
    if (parts.length) {
      const list = node('ul', 'quest-materials');
      for (const part of parts) {
        const gathered = part.gathered === part.total;
        const row = node('li', gathered ? 'quest-delivered' : '');
        row.append(node('b', '', NAMES[part.item]));
        const counter = node('span', 'quest-count');
        counter.append(node('span', part.gathered ? 'quest-ready' : '', String(part.gathered)),
          '/', node('span', gathered ? 'quest-ready' : 'quest-missing', String(part.total)));
        row.append(counter);
        list.append(row);
      }
      body.append(node('small', '', 'Köprü malzemeleri'), list);
    }
    if (recovered.length) body.append(node('small', '', 'Düşen eşyalar'), node('p', '', recovered.join('  /  ')));
    this.body.replaceChildren(body);
    body.scrollTop = scrollTop;
  }
}
