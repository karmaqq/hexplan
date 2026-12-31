import { BRIDGE_COST, CONFIG, MAINTENANCE, RETURN_RIFT_USED, frequencyLinkReady, game, quarantine, recoveryPickups } from '../Core/World';
import { NAMES } from '../Player/Inventory';
import { cursorMode } from './UI';

type Discovery = { title: string; status: string };
type Material = keyof typeof BRIDGE_COST;
const materials = Object.keys(BRIDGE_COST) as Material[];
const has = (flag: string) => game.openLocks.includes(flag);
const seen = (room: number) => game.visited.includes(room);

function mainTask(): Discovery {
  const installed = ['core0', 'core1', 'core2'].filter(has).length;
  if (has('final')) return { title: 'Kapsül yolculuğu', status: 'Tamamlandı' };
  if (has('kol34')) return { title: 'Kapsüle dön', status: 'Kapsül hazır' };
  if (installed === 3) return { title: 'Kapsülü çağır', status: 'Üç çekirdek bağlı' };
  if (!game.hasUv) return { title: 'Tesisi keşfet', status: 'Başlangıç ekipmanı eksik' };
  if (!game.headsetTaken) return { title: 'Ekipmanı tamamla', status: 'UV feneri alındı' };
  if (!has('bridge')) return { title: 'Geçişi onar', status: game.crafted ? 'Köprü hazır' : 'Köprü parçaları toplanıyor' };
  if (!has('guc')) return { title: 'Gücü geri getir', status: game.fuseIn ? 'Sigorta takıldı' : 'Güç hattı devre dışı' };
  return { title: 'Üç çekirdeği bağla', status: `${installed}/3 çekirdek bağlı` };
}

function entries(): Discovery[] {
  const active: Discovery[] = [];
  const add = (when: boolean, title: string, status: string) => { if (when) active.push({ title, status }); };
  add(seen(2) && !game.headsetTaken, 'Dinleme parkuru', game.soundSolved ? 'Kulaklık hazır' : 'Keşfedildi');
  add(seen(5) && !has('guc'), 'Kör Frekans', game.listenSolved ? 'Sinyaller çözüldü' : frequencyLinkReady() ? 'Bağlantı hazır' : 'Bağlantı bekleniyor');
  add(seen(9) && has('guc') && !has('kasa'), 'Karantina', quarantine.left > 0 ? 'Deneme sürüyor' : 'Hazır');
  add(has('kasa') && !has('muhur'), 'Mühür', 'Kilitler açık değil');
  add(seen(13) && !has('core0') && (has('guc') || seen(23)), 'Su hattı', game.slots.includes('coreWater') ? 'Çekirdek alındı' : has('drain') ? 'Havuz boşaldı' : 'Keşfedildi');
  add((seen(26) || seen(25) || seen(24)) && !has('core1'), 'Ses hattı', game.slots.includes('coreSound') ? 'Çekirdek alındı' : 'Keşfedildi');
  add(has('exposed') && !game.hasBoots, 'Koruyucu ekipman', 'Dolap açıldı');
  add(seen(30) && !has('core2'), 'Işık hattı', game.slots.includes('coreLight') ? 'Çekirdek alındı' : has('isik') ? 'Optik hat hazır' : 'Keşfedildi');
  add(seen(21) && !has('kol21'), 'Sandık kestirmesi', 'Kapalı');
  add(seen(27) && !has('parmaklik27'), 'Arşiv kestirmesi', 'Kapalı');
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
    const stored = game.journalChest ? Math.min(total - delivered - carried, game.chest.filter(slot => slot === item).length) : 0;
    return { item, total, delivered, carried, stored, missing: total - delivered - carried - stored };
  });
}

export class JournalView {
  private readonly root = node('aside', 'hud-card quest');
  private expanded = false;
  private rendered = '';

  constructor(container: HTMLElement, enabled: boolean) {
    this.root.hidden = true;
    if (!enabled) return;
    container.append(this.root);
    this.root.setAttribute('aria-label', 'Saha defteri');
    window.addEventListener('keydown', event => {
      if (event.code !== 'Tab' || !CONFIG.ui.showTasks || this.root.hidden || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || cursorMode() !== 'play' || (event.target instanceof HTMLElement && event.target.closest('input, textarea, [contenteditable]'))) return;
      event.preventDefault();
      this.expanded = !this.expanded;
      this.render();
    }, true);
  }

  reset(): void { this.expanded = false; }

  update(hidden: boolean): void {
    this.root.hidden = !this.root.isConnected || hidden || cursorMode() !== 'play';
    if (!this.root.hidden) {
      if (!CONFIG.ui.showTasks) this.expanded = false;
      this.render();
    }
  }

  private render(): void {
    const main = mainTask();
    const discoveries = this.expanded ? entries() : [];
    const parts = this.expanded ? materialStatus() : [];
    const recovered = this.expanded ? recoveryPickups().map(p => NAMES[p.item]) : [];
    const stored = this.expanded && game.journalChest ? game.chest.flatMap(item => item ? [NAMES[item]] : []) : [];
    const key = JSON.stringify([main, discoveries, parts, recovered, stored, this.expanded, CONFIG.ui.showTasks]);
    if (key === this.rendered) return;
    this.rendered = key;
    const header = node('header', 'quest-header');
    header.append(node('small', '', 'Ana görev'));
    if (CONFIG.ui.showTasks) header.append(node('kbd', '', this.expanded ? 'Tab · Daralt' : 'Tab · Defter'));
    const summary = node('section', 'quest-summary');
    summary.append(node('b', '', main.title), node('span', '', main.status));
    this.root.replaceChildren(header, summary);
    if (!this.expanded) return;

    const body = node('div', 'quest-body');
    if (discoveries.length) {
      const list = node('ul', 'quest-discoveries');
      for (const item of discoveries) {
        const row = node('li', '');
        row.append(node('b', '', item.title), node('span', '', item.status));
        list.append(row);
      }
      body.append(node('small', '', 'Aktif keşifler'), list);
    }
    if (parts.length) {
      const list = node('ul', 'quest-materials');
      for (const part of parts) {
        const row = node('li', '');
        row.append(node('b', '', NAMES[part.item]));
        if (part.delivered) row.append(node('span', 'quest-ready', part.delivered === part.total ? 'Tamamlandı' : `${part.delivered} teslim`));
        if (part.carried) row.append(node('span', 'quest-ready', `${part.carried} çantada`));
        if (part.stored) row.append(node('span', 'quest-ready', `${part.stored} sandıkta`));
        if (part.missing) row.append(node('span', 'quest-missing', `${part.missing} eksik`));
        list.append(row);
      }
      body.append(node('small', '', 'Köprü malzemeleri'), list);
    }
    if (recovered.length) body.append(node('small', '', 'Düşen eşyalar'), node('p', '', recovered.join('  /  ')));
    if (stored.length) body.append(node('small', '', `Ortak sandık · ${stored.length}/${game.chest.length}`), node('p', '', stored.join(' · ')));
    this.root.append(body);
  }
}
