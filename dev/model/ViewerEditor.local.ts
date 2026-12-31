import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import type { Origin } from './ViewerSource.local';

type Host = { scene: THREE.Scene; dom: HTMLElement; camera: () => THREE.Camera; orbit: { enabled: boolean }; invalidate: () => void };
type Snapshot = { p: number[]; r: number[]; s: number[]; color: string; rough: number; metal: number; glow: number; alpha: number };
type Target = { mesh: THREE.Object3D; instance?: number; proxy: THREE.Object3D; material?: THREE.MeshStandardMaterial };

const COLORS = 'hexplan-viewer-syntax';
const palette: Record<string, string> = { keyword: '#98b8dc', string: '#8ebd9a', number: '#d8b473', call: '#d5a6e0', comment: '#6f757d', text: '#d4d7dc' };
const TOKEN = /(\/\/.*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b(const|let|var|function|return|if|else|for|of|in|new|class|export|import|from|type|true|false|null|undefined|this|while|switch|case|break)\b|\b([A-Za-z_]\w*)(?=\()/g;
const KINDS = ['comment', 'string', 'number', 'keyword', 'call'];
const AXES = ['x', 'y', 'z'] as const;
const num = (v: number) => String(Number(v.toFixed(3)) || 0);
const esc = (s: string) => s.replace(/[&<>]/g, c => c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

function btn(text: string, run: () => void, title = ''): HTMLButtonElement {
  const node = el('button', '', text);
  node.title = title;
  node.onclick = run;
  return node;
}

export class Editor {
  readonly panel = el('div', 'mv-editor');
  readonly tools = el('div');
  private readonly title = el('strong', '', 'Bir parça seç');
  private readonly note = el('span', 'mv-note');
  private readonly fields = el('div', 'mv-fields');
  private readonly area = el('textarea');
  private readonly view = el('pre');
  private readonly swatches = el('div', 'mv-swatches');
  private readonly gizmo: TransformControls;
  private target?: Target;
  private initial?: Snapshot;
  private history: Snapshot[] = [];
  private origins: Origin[] = [];
  private source?: { file: string; code: string; hash: string; start: number; count: number };
  private armed = false;

  constructor(private readonly host: Host) {
    this.gizmo = new TransformControls(host.camera(), host.dom);
    this.gizmo.size = 0.8;
    host.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('change', host.invalidate);
    this.gizmo.addEventListener('dragging-changed', e => {
      host.orbit.enabled = !e.value;
      if (e.value) this.remember();
    });
    this.gizmo.addEventListener('objectChange', () => { this.commit(); this.renderFields(); });
    for (const [mode, name, key] of [['', 'Seç', 'Q'], ['translate', 'Taşı', 'W'], ['rotate', 'Döndür', 'E'], ['scale', 'Boyutlandır / esnet', 'Y']] as const) {
      const node = btn(name, () => this.mode(mode), key);
      node.dataset.mode = mode;
      this.tools.append(node);
    }
    this.tools.append(btn('Kod', () => sessionStorage.setItem('hexplan-viewer-code', this.panel.classList.toggle('open') ? '1' : '')));
    this.panel.classList.toggle('open', !!sessionStorage.getItem('hexplan-viewer-code'));
    this.mode('');

    const bar = el('div', 'mv-editbar');
    bar.append(this.title, this.note,
      btn('Geri al', () => this.undo(), 'Ctrl+Z: son ayar'),
      btn('Ayarları koda aktar', () => this.transfer()),
      btn('Önizle', () => void this.send('draft'), 'Diske yazmadan dene (Ctrl+Enter)'),
      btn('Taslağı at', () => void this.send('discard')),
      btn('Kaydet', () => this.save(), 'Ctrl+S'),
      btn('Kaydı geri al', () => void this.send('revert')));
    bar.querySelectorAll('button')[4].className = 'main';
    for (const [kind, value] of Object.entries({ ...palette, ...JSON.parse(localStorage.getItem(COLORS) ?? '{}') as Record<string, string> })) this.swatch(kind, value);
    this.area.spellcheck = false;
    this.area.wrap = 'off';
    this.area.oninput = () => { this.disarm(); this.paint(); };
    this.area.onscroll = () => { this.view.scrollTop = this.area.scrollTop; this.view.scrollLeft = this.area.scrollLeft; };
    this.area.onkeydown = e => {
      if (e.key === 'Tab') { e.preventDefault(); this.area.setRangeText('  ', this.area.selectionStart, this.area.selectionEnd, 'end'); this.paint(); }
      if (e.ctrlKey && e.key === 's') { e.preventDefault(); this.save(); }
      if (e.ctrlKey && e.key === 'Enter') void this.send('draft');
    };
    const code = el('div', 'mv-code');
    code.append(this.view, this.area);
    this.panel.append(bar, this.fields, this.swatches, code);
  }

  mode(mode: '' | 'translate' | 'rotate' | 'scale'): void {
    if (mode) this.gizmo.setMode(mode);
    this.gizmo.enabled = !!mode;
    this.gizmo.getHelper().visible = !!mode && !!this.target;
    this.tools.querySelectorAll<HTMLElement>('[data-mode]').forEach(n => n.setAttribute('aria-pressed', String(n.dataset.mode === mode)));
    this.host.invalidate();
  }

  camera(): void {
    this.gizmo.camera = this.host.camera();
  }

  select(mesh?: THREE.Object3D, instance?: number, origins: Origin[] = [], material?: THREE.Material): void {
    this.gizmo.detach();
    this.target?.proxy.removeFromParent();
    this.target = undefined;
    this.history = [];
    this.origins = origins;
    this.fields.replaceChildren();
    if (!mesh?.parent) return;
    let proxy = mesh;
    if (mesh instanceof THREE.InstancedMesh && instance !== undefined) {
      proxy = new THREE.Object3D();
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(instance, matrix);
      matrix.decompose(proxy.position, proxy.quaternion, proxy.scale);
      mesh.add(proxy);
    }
    this.target = { mesh, instance, proxy, material: material instanceof THREE.MeshStandardMaterial ? material : undefined };
    this.initial = this.snapshot();
    this.gizmo.attach(proxy);
    this.gizmo.getHelper().visible = this.gizmo.enabled;
    this.renderFields();
    if (origins[0]) void this.open(origins[0]);
  }

  private async open({ file, line }: Origin): Promise<void> {
    const data = await (await fetch('/__hexplan/code?file=' + encodeURIComponent(file), { headers: { 'x-hexplan-dev': '1' } })).json();
    if (data.error) { this.note.textContent = data.error; return; }
    const lines = (data.code as string).split('\n');
    const start = Math.max(0, line - 26);
    const count = Math.min(lines.length - start, 55);
    this.source = { file, code: data.code, hash: data.hash, start, count };
    this.title.textContent = `${file}:${start + 1}-${start + count}`;
    this.note.textContent = data.draft ? 'Taslak görüntüleniyor, diske yazılmadı.' : '';
    this.area.value = lines.slice(start, start + count).join('\n');
    this.paint();
    this.area.scrollTop = (line - start - 6) * 18;
  }

  private full(): string {
    const { code, start, count } = this.source!;
    const lines = code.split('\n');
    const eol = code.includes('\r\n') ? '\r' : '';
    const edited = this.area.value.split('\n').map(l => l.replace(/\r$/, '') + eol);
    lines.splice(start, count, ...edited);
    return lines.join('\n');
  }

  private paint(): void {
    const text = this.area.value;
    let html = '', last = 0;
    for (const match of text.matchAll(TOKEN)) {
      const kind = KINDS[match.slice(1).findIndex(Boolean)];
      const hex = /^.(#[0-9a-f]{6}).$/i.exec(match[0])?.[1];
      html += esc(text.slice(last, match.index)) + `<span style="color:var(--syn-${kind})${hex ? `;border-bottom:3px solid ${hex}` : ''}">${esc(match[0])}</span>`;
      last = match.index + match[0].length;
    }
    this.view.innerHTML = html + esc(text.slice(last)) + '\n';
    const found = [...new Set(text.match(/#[0-9a-f]{6}\b/gi) ?? [])];
    this.swatches.querySelectorAll('.lit').forEach(n => n.remove());
    for (const hex of found) {
      const input = el('input', 'lit');
      input.type = 'color';
      input.value = hex.toLowerCase();
      input.title = `Koddaki ${hex} rengini değiştir`;
      input.onchange = () => { this.area.value = this.area.value.replaceAll(hex, input.value); this.paint(); };
      this.swatches.append(input);
    }
  }

  private swatch(kind: string, value: string): void {
    const set = (v: string) => document.documentElement.style.setProperty('--syn-' + kind, v);
    const label = el('label', '', kind);
    const input = el('input', 'mv-hex');
    input.value = value;
    input.maxLength = 7;
    set(value);
    input.onchange = () => {
      if (!/^#[0-9a-f]{6}$/i.test(input.value)) return;
      set(input.value);
      const saved = JSON.parse(localStorage.getItem(COLORS) ?? '{}');
      localStorage.setItem(COLORS, JSON.stringify({ ...saved, [kind]: input.value }));
    };
    label.append(input);
    this.swatches.append(label);
  }

  private snapshot(): Snapshot {
    const { proxy: o, material: m } = this.target!;
    return {
      p: o.position.toArray(), r: [o.rotation.x, o.rotation.y, o.rotation.z], s: o.scale.toArray(),
      color: m ? '#' + m.color.getHexString() : '', rough: m?.roughness ?? 0, metal: m?.metalness ?? 0, glow: m?.emissiveIntensity ?? 0, alpha: m?.opacity ?? 1,
    };
  }

  private apply(v: Snapshot): void {
    const { proxy: o, material: m } = this.target!;
    o.position.fromArray(v.p);
    o.rotation.set(v.r[0], v.r[1], v.r[2]);
    o.scale.fromArray(v.s);
    if (m) {
      m.color.set(v.color);
      Object.assign(m, { roughness: v.rough, metalness: v.metal, emissiveIntensity: v.glow, opacity: v.alpha, transparent: m.transparent || v.alpha < 1 });
      m.needsUpdate = true;
    }
    this.commit();
    this.renderFields();
  }

  private commit(): void {
    const { mesh, instance, proxy } = this.target!;
    if (mesh instanceof THREE.InstancedMesh && instance !== undefined) {
      proxy.updateMatrix();
      mesh.setMatrixAt(instance, proxy.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    this.host.invalidate();
  }

  private remember(): void {
    if (this.target) this.history.push(this.snapshot());
  }

  undo(): void {
    const last = this.history.pop();
    if (last) this.apply(last);
  }

  private renderFields(): void {
    if (!this.target) return;
    const now = this.snapshot();
    const field = (name: string, value: string | number, set: (v: Snapshot, raw: string) => void, type = 'number', step = 0.05) => {
      const label = el('label', '', name);
      const input = el('input');
      input.type = type;
      input.step = String(step);
      input.value = typeof value === 'number' ? num(value) : value;
      input.onchange = () => {
        if (type === 'number' && !Number.isFinite(input.valueAsNumber)) return;
        this.remember();
        const next = this.snapshot();
        set(next, input.value);
        this.apply(next);
      };
      label.append(input);
      return label;
    };
    const nodes = ([['p', 'Konum', 0.05], ['r', 'Açı °', 5], ['s', 'Ölçek', 0.05]] as const).flatMap(([key, name, step]) =>
      AXES.map((axis, i) => field(`${name} ${axis}`, key === 'r' ? THREE.MathUtils.radToDeg(now.r[i]) : now[key][i],
        (v, raw) => { v[key][i] = key === 'r' ? THREE.MathUtils.degToRad(Number(raw)) : Number(raw); }, 'number', step)));
    if (this.target.material) {
      nodes.push(field('Renk', now.color, (v, raw) => { v.color = raw; }, 'color'),
        field('Hex', now.color, (v, raw) => { if (/^#[0-9a-f]{6}$/i.test(raw)) v.color = raw; }, 'text'));
      for (const [key, name] of [['rough', 'Pürüz'], ['metal', 'Metal'], ['glow', 'Işıma'], ['alpha', 'Opaklık']] as const) {
        nodes.push(field(name, now[key], (v, raw) => { v[key] = Math.max(0, Number(raw)); }));
      }
    }
    this.fields.replaceChildren(...nodes);
  }

  private transfer(): void {
    if (!this.target || !this.initial || !this.source) return;
    const before = this.initial, after = this.snapshot();
    let text = this.area.value;
    const done: string[] = [], missed: string[] = [];
    const literal = (v: number) => `-?${num(Math.abs(v)).replace(/^0\./, '0?\\.').replace(/\.(?=\d)/, '\\.')}(?![\\d.])`;
    const swap = (name: string, pattern: RegExp, value: string) => {
      const hits = [...text.matchAll(pattern)];
      if (hits.length !== 1) { missed.push(name); return; }
      const { index } = hits[0];
      text = text.slice(0, index) + hits[0][1] + value + text.slice(index + hits[0][0].length);
      done.push(name);
    };
    for (const [key, name, owner] of [['p', 'konum', 'position'], ['r', 'açı', 'rotation'], ['s', 'ölçek', 'scale']] as const) {
      if (before[key].every((v, i) => Math.abs(v - after[key][i]) < 1e-4)) continue;
      const triple = before[key].map(literal).join('\\s*,\\s*');
      if (key === 'p' || new RegExp(`${owner}\\.set\\(`).test(text)) {
        swap(name, new RegExp(`(${key === 'p' ? '(?:,|position\\.set\\()' : owner + '\\.set\\('}\\s*)${triple}`, 'g'), after[key].map(num).join(', '));
      } else {
        AXES.forEach((axis, i) => {
          if (Math.abs(before[key][i] - after[key][i]) >= 1e-4) swap(`${name} ${axis}`, new RegExp(`(${owner}\\.${axis}\\s*=\\s*)${literal(before[key][i])}`, 'g'), num(after[key][i]));
        });
      }
    }
    if (before.color !== after.color) swap('renk', new RegExp(`(['"])${before.color}(?=['"])`, 'gi'), after.color);
    for (const [key, name] of [['rough', 'pürüz'], ['metal', 'metal'], ['glow', 'ışıma'], ['alpha', 'opaklık']] as const) {
      if (before[key] !== after[key]) missed.push(name);
    }
    this.area.value = text;
    this.paint();
    this.note.textContent = [done.length ? `Koda işlendi: ${done.join(', ')}` : '', missed.length ? `Elle yaz: ${missed.join(', ')}` : ''].filter(Boolean).join(' · ') || 'Değişiklik yok.';
  }

  private disarm(): void {
    this.armed = false;
    this.panel.querySelector('.main')!.textContent = 'Kaydet';
  }

  private save(): void {
    if (!this.source) return;
    if (!this.armed) {
      this.armed = true;
      this.panel.querySelector('.main')!.textContent = 'Onayla: diske yaz';
      return;
    }
    this.disarm();
    void this.send('save');
  }

  private async send(action: 'draft' | 'save' | 'discard' | 'revert'): Promise<void> {
    if (!this.source) return;
    const { file, hash } = this.source;
    const response = await fetch('/__hexplan/code', {
      method: 'POST', headers: { 'x-hexplan-dev': '1' },
      body: JSON.stringify({ action, file, base: hash, code: this.full() }),
    });
    if (!response.ok) { this.note.textContent = (await response.json()).error ?? 'İşlem yapılamadı.'; return; }
    location.reload();
  }
}
