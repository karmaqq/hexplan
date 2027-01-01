import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { describeSelection, recordLiveGeometry, recordLiveMaterial, recordLiveObject } from './ViewerProvenance.local';
import type { Origin } from './ViewerSource.local';

type Target = { f: string; s: number; e: number; line?: number; column?: number; endLine?: number; endColumn?: number };
type CallInsert = { file: string; s: number; e: number; paramIndex: number; arraySpan?: { f: string; s: number; e: number }; itemIndex?: number };
type Field = {
  key: string; label: string; kind: 'number' | 'radian' | 'color' | 'string' | 'readonly';
  value: unknown; live?: unknown; editable: boolean; shared: boolean; badge: string; reason?: string;
  target?: Target | null; constTarget?: { span: Target; label?: string } | null; callInsert?: CallInsert | null;
  contextLabel?: string; targetLabel?: string; exprText?: string; exprSpan?: Target | null; group?: string; axis?: string; paramIndex?: number; rawKind?: string;
};
type ProvResult = { ok: boolean; objectFields?: Field[]; materialFields?: Field[]; geometryFields?: Field[]; notes?: string[]; error?: string };
type DraftInfo = { file: string; hash: string; base: string; backup?: boolean };
type Host = {
  scene: THREE.Scene;
  dom: HTMLElement;
  camera: () => THREE.Camera;
  orbit: { enabled: boolean };
  invalidate: () => void;
  rebuild?: () => Promise<void>;
  onOpenOrigin?: (file: string, line: number, column: number) => void;
  status?: (text: string) => void;
};

const TOKEN = /\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|switch|case|break|continue|new|class|extends|export|import|from|default|type|interface|readonly|private|public|protected|async|await|try|catch|finally|throw|typeof|instanceof|in|of|this|super|true|false|null|undefined|void)\b|0x[\da-fA-F]+|\b\d+(?:\.\d+)?\b|\b[A-Za-z_$][\w$]*(?=\s*\()|#[0-9a-fA-F]{3,8}\b/g;
const KEYWORDS = new Set(['const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'switch', 'case', 'break', 'continue', 'new', 'class', 'extends', 'export', 'import', 'from', 'default', 'type', 'interface', 'readonly', 'private', 'public', 'protected', 'async', 'await', 'try', 'catch', 'finally', 'throw', 'typeof', 'instanceof', 'in', 'of', 'this', 'super', 'true', 'false', 'null', 'undefined', 'void']);

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fmt = (v: unknown) => isNum(v) ? String(Number(v.toFixed(4))).replace(/\.?0+$/, '') : String(v ?? '');
const deg = (rad: number) => Math.round(rad * 180 / Math.PI * 100) / 100;

function offsetToLineCol(text: string, offset: number) {
  let line = 1, col = 1;
  const limit = clamp(offset, 0, text.length);
  for (let i = 0; i < limit; i++) {
    if (text[i] === '\n') { line++; col = 1; }
    else col++;
  }
  return { line, column: col };
}

function lineColToOffset(text: string, line: number, column: number) {
  let l = 1, i = 0;
  while (i < text.length && l < line) {
    if (text[i] === '\n') l++;
    i++;
  }
  return clamp(i + Math.max(0, column - 1), 0, text.length);
}

function paintLine(line: string) {
  let html = '';
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(line); m; m = TOKEN.exec(line)) {
    html += esc(line.slice(last, m.index));
    const token = m[0];
    let cls = 'syn-text';
    if (token.startsWith('//')) cls = 'syn-comment';
    else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) cls = 'syn-string';
    else if (KEYWORDS.has(token)) cls = 'syn-keyword';
    else if (/^0x[\da-fA-F]+$/.test(token) || /^\d/.test(token)) cls = 'syn-number';
    else if (/^#[0-9a-fA-F]{3,8}$/.test(token)) cls = 'syn-color';
    else if (/^[A-Za-z_$]/.test(token)) cls = 'syn-call';
    const style = cls === 'syn-color' ? ` style="text-decoration:underline;text-decoration-color:${token}"` : '';
    html += `<span class="${cls}"${style}>${esc(token)}</span>`;
    last = m.index + token.length;
  }
  html += esc(line.slice(last));
  return html || ' ';
}

export class Editor {
  readonly panel = document.createElement('div');
  readonly tools = document.createElement('div');

  private readonly host: Host;
  private readonly gizmo: TransformControls;
  private readonly helper: any;
  private readonly proxy = new THREE.Object3D();
  private attached: THREE.Object3D | null = null;
  private attachedKind: 'object' | 'instance' | null = null;
  private mesh: THREE.InstancedMesh | null = null;
  private instanceId: number | undefined;
  private material: THREE.MeshStandardMaterial | undefined;
  private origins: Origin[] = [];
  private fields: Field[] = [];
  private notes: string[] = [];
  private source = { file: '', code: '', diskCode: '', hash: '', base: '', draft: false };
  private drafts: DraftInfo[] = [];
  private selectionSpan: { s: number; e: number } | null = null;
  private errorLines = new Set<number>();
  private busy = false;
  private draftTimer = 0;
  private patchTimer = 0;
  private dragging = false;
  private dragStart: { pos: THREE.Vector3; rot: THREE.Euler; scale: THREE.Vector3 } | null = null;

  private readonly bar = document.createElement('div');
  private readonly note = document.createElement('span');
  private readonly inspector = document.createElement('div');
  private readonly codeWrap = document.createElement('div');
  private readonly ta = document.createElement('textarea');
  private readonly search = document.createElement('input');
  private readonly fileLabel = document.createElement('span');
  private readonly saveBtn = document.createElement('button');
  private dirty = false;

  constructor(host: Host) {
    this.host = host;
    this.panel.className = 'mv-editor open';
    this.tools.className = 'mv-editbar';
    this.bar.className = 'mv-editbar';
    this.note.className = 'mv-note';
    this.inspector.className = 'mv-inspector';
    this.codeWrap.className = 'mv-code';
    this.ta.className = 'mv-code-input';
    this.ta.spellcheck = false;
    this.ta.wrap = 'off';
    this.search.className = 'mv-search';
    this.search.type = 'search';
    this.search.placeholder = 'Kodda ara';
    this.fileLabel.className = 'mv-file';
    this.saveBtn.className = 'main';
    this.saveBtn.textContent = 'Kaydet';
    this.saveBtn.onclick = () => void this.save();

    this.gizmo = new TransformControls(host.camera(), host.dom);
    this.gizmo.setMode('translate');
    (this.gizmo as any).visible = false;
    this.helper = (this.gizmo as any).getHelper?.() ?? this.gizmo;
    this.helper.visible = false;
    host.scene.add(this.helper);
    this.gizmo.addEventListener('dragging-changed', (e: { value?: unknown }) => {
      const dragging = !!(e as { value?: unknown }).value;
      this.dragging = dragging;
      this.host.orbit.enabled = !dragging;
      if (dragging) {
        this.dragStart = { pos: this.proxy.position.clone(), rot: this.proxy.rotation.clone(), scale: this.proxy.scale.clone() };
      } else {
        this.commitProxy();
        void this.patchDraggedFields();
      }
    });
    this.gizmo.addEventListener('objectChange', () => {
      this.commitProxy();
      this.syncInspectorLiveValues();
      this.host.invalidate();
    });

    this.tools.append(
      this.modeBtn('', 'Seç (Q)', 'Q'),
      this.modeBtn('translate', 'Taşı (W)', 'W'),
      this.modeBtn('rotate', 'Döndür (E)', 'E'),
      this.modeBtn('scale', 'Ölçekle (Y)', 'Y'),
      this.spaceBtn(),
      this.snapBtn(),
    );

    this.bar.append(this.saveBtn, this.fileLabel, this.search);

    this.ta.addEventListener('input', () => { this.dirty = true; this.syncSave(); });
    this.ta.addEventListener('keydown', e => this.onCodeKey(e));
    this.search.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); this.find(this.search.value, e.shiftKey); } });

    this.codeWrap.append(this.ta);
    this.panel.append(this.tools, this.inspector, this.note, this.bar, this.codeWrap);
    this.setMode('translate');
    this.refreshDrafts().catch(() => undefined);
  }

  private btn(text: string, run: () => void, title = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.title = title;
    b.onclick = run;
    return b;
  }

  private modeBtn(mode: '' | 'translate' | 'rotate' | 'scale', label: string, key: string) {
    const b = this.btn(label, () => this.setMode(mode));
    b.dataset.mode = mode;
    b.dataset.key = key;
    b.title = key;
    return b;
  }

  private spaceBtn() {
    const b = this.btn('Yerel', () => {
      const next = this.gizmo.space === 'local' ? 'world' : 'local';
      this.gizmo.setSpace(next);
      b.textContent = next === 'local' ? 'Yerel' : 'Dünya';
      b.setAttribute('aria-pressed', String(next === 'world'));
    });
    b.title = 'Dönüşüm uzayı';
    return b;
  }

  private snapBtn() {
    const b = this.btn('Adım', () => {
      const on = b.getAttribute('aria-pressed') === 'true';
      this.gizmo.setTranslationSnap(on ? null : 0.05);
      this.gizmo.setRotationSnap(on ? null : THREE.MathUtils.degToRad(5));
      this.gizmo.setScaleSnap(on ? null : 0.05);
      b.setAttribute('aria-pressed', String(!on));
    });
    b.title = '0.05m / 5Â° / 0.05';
    b.setAttribute('aria-pressed', 'false');
    return b;
  }

  setMode(mode: '' | 'translate' | 'rotate' | 'scale') {
    this.tools.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    if (!mode) {
      this.gizmo.detach();
      this.helper.visible = false;
      this.gizmo.enabled = false;
      (this.gizmo as any).visible = false;
      return;
    }
    this.gizmo.enabled = true;
    (this.gizmo as any).visible = true;
    this.helper.visible = !!this.attached;
    this.gizmo.setMode(mode);
    if (this.attached) this.gizmo.attach(this.proxy);
  }

  camera() {
    const cam = this.host.camera();
    const g = this.gizmo as unknown as { camera?: THREE.Camera };
    if (g.camera !== cam) {
      this.gizmo.camera = cam;
    }
    this.gizmo.setSize(cam instanceof THREE.OrthographicCamera ? 0.9 : 1);
  }

  mode(mode: string) {
    if (mode === '' || mode === 'translate' || mode === 'rotate' || mode === 'scale') this.setMode(mode);
  }

  async select(object?: THREE.Object3D, instance?: number, origins: Origin[] = [], material?: THREE.Material) {
    this.origins = origins;
    this.material = material as THREE.MeshStandardMaterial | undefined;
    this.instanceId = instance;
    this.mesh = object instanceof THREE.InstancedMesh ? object : null;
    this.attached = object ?? null;
    this.attachedKind = object ? (instance !== undefined && object instanceof THREE.InstancedMesh ? 'instance' : 'object') : null;
    this.proxy.position.set(0, 0, 0);
    this.proxy.rotation.set(0, 0, 0);
    this.proxy.scale.set(1, 1, 1);
    this.proxy.quaternion.identity();
    if (object) {
      object.updateWorldMatrix(true, false);
      if (instance !== undefined && object instanceof THREE.InstancedMesh) {
        const m = new THREE.Matrix4();
        object.getMatrixAt(instance, m);
        m.decompose(this.proxy.position, this.proxy.quaternion, this.proxy.scale);
        this.proxy.rotation.setFromQuaternion(this.proxy.quaternion);
      } else {
        const worldP = new THREE.Vector3();
        const worldQ = new THREE.Quaternion();
        const worldS = new THREE.Vector3();
        object.matrixWorld.decompose(worldP, worldQ, worldS);
        this.proxy.position.copy(worldP);
        this.proxy.quaternion.copy(worldQ);
        this.proxy.scale.copy(worldS);
        this.proxy.rotation.setFromQuaternion(worldQ);
      }
    }
    if (object && this.gizmo.enabled) {
      this.gizmo.attach(this.proxy);
      this.helper.visible = true;
    } else {
      this.gizmo.detach();
      this.helper.visible = false;
    }
    this.camera();
    await this.refreshInspector();
    this.renderInspector();
    const origin = origins[0];
    if (origin && this.source.file !== origin.file) void this.openFile(origin.file, { s: 0, e: 0, line: origin.line, column: origin.column, endLine: origin.line, endColumn: origin.column + 1 });
  }
  private status(text: string) {
    this.note.textContent = text;
    this.host.status?.(text);
  }

  private syncSave() {
    this.saveBtn.textContent = this.dirty ? 'Kaydet*' : 'Kaydet';
  }

  private renderCode() {
    this.fileLabel.textContent = this.source.file ? this.source.file : 'Dosya yok';
  }

  private setCode(code: string, keepSelection = false) {
    const start = this.ta.selectionStart;
    const end = this.ta.selectionEnd;
    this.ta.value = code;
    this.fileLabel.textContent = this.source.file ? this.source.file : 'Dosya yok';
    if (keepSelection) this.ta.setSelectionRange(clamp(start, 0, code.length), clamp(end, 0, code.length));
  }

  private async refreshDrafts() {
    if (!this.source.file) return;
    const r = await this.getCode(this.source.file);
    if (r?.ok) this.applyCodeResponse(r);
  }

  private applyCodeResponse(r: any) {
    if (!r) return;
    if (typeof r.file === 'string') this.source.file = r.file;
    if (typeof r.code === 'string') this.source.code = r.code;
    if (typeof r.diskCode === 'string') this.source.diskCode = r.diskCode;
    if (typeof r.hash === 'string') this.source.hash = r.hash;
    if (typeof r.base === 'string') this.source.base = r.base;
    if (typeof r.draft === 'boolean') this.source.draft = r.draft;
    if (Array.isArray(r.drafts)) this.drafts = r.drafts;

    const active = this.drafts.length;

  }

  private async api(path: string, body?: unknown, method = 'POST') {
    const res = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', 'x-hexplan-dev': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({ ok: false, error: 'Geçersiz yanıt.' }));
    if (!res.ok && json && typeof json === 'object' && !('ok' in json)) (json as any).ok = false;
    return json;
  }

  private async getCode(file: string) {
    return await this.api('/__hexplan/code?file=' + encodeURIComponent(file), undefined, 'GET');
  }

  private async openFile(file: string, span?: { s: number; e: number; line?: number; column?: number; endLine?: number; endColumn?: number }) {
    const r = await this.getCode(file);
    if (!r?.ok) { this.status('Dosya açılamadı: ' + (r?.error ?? 'bilinmeyen hata')); return; }
    this.applyCodeResponse(r);
    this.errorLines.clear();
    this.setCode(r.code ?? '', false);
    this.dirty = false;
    this.syncSave();
    this.selectionSpan = span ? { s: span.s, e: span.e } : null;
    if (span) this.revealSpan(span);
    this.status(`${file} açıldı.`);
  }

  private revealSpan(span: { s: number; e: number; line?: number; column?: number; endLine?: number; endColumn?: number }) {
    const code = this.ta.value;
    const start = Number.isInteger(span.s) ? span.s : lineColToOffset(code, span.line ?? 1, span.column ?? 1);
    const end = Number.isInteger(span.e) ? span.e : (span.endLine ? lineColToOffset(code, span.endLine, span.endColumn ?? 1) : start);
    this.ta.focus();
    this.ta.setSelectionRange(clamp(start, 0, code.length), clamp(end, 0, code.length));
    const line = offsetToLineCol(code, start).line;
    const lineHeight = 20;
    this.ta.scrollTop = Math.max(0, (line - 4) * lineHeight);
  }

  private onCodeKey(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); this.search.focus(); this.search.select(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = this.ta.selectionStart;
      const end = this.ta.selectionEnd;
      const value = this.ta.value;
      const before = value.slice(0, start);
      const selected = value.slice(start, end);
      const after = value.slice(end);
      if (selected.includes('\n')) {
        const lineStart = before.lastIndexOf('\n') + 1;
        const block = value.slice(lineStart, end);
        const next = e.shiftKey ? block.replace(/^  /gm, '') : block.replace(/^/gm, '  ');
        this.ta.value = value.slice(0, lineStart) + next + after;
        const delta = next.length - block.length;
        this.ta.setSelectionRange(lineStart, end + delta);
      } else if (e.shiftKey) {
        const lineStart = before.lastIndexOf('\n') + 1;
        if (value.slice(lineStart, lineStart + 2) === '  ') {
          this.ta.value = value.slice(0, lineStart) + value.slice(lineStart + 2);
          this.ta.setSelectionRange(start - 2, end - 2);
        }
      } else {
        this.ta.value = before + '  ' + after;
        this.ta.setSelectionRange(start + 2, start + 2);
      }
      return;
    }
    if (e.key === 'Enter') {
      const start = this.ta.selectionStart;
      const end = this.ta.selectionEnd;
      if (start !== end) return;
      const before = this.ta.value.slice(0, start);
      const line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = (line.match(/^\s*/) ?? [''])[0];
      const extra = /[{([\[]\s*$/.test(line) ? '  ' : '';
      const insert = '\n' + indent + extra;
      e.preventDefault();
      this.ta.value = before + insert + this.ta.value.slice(end);
      this.ta.setSelectionRange(start + insert.length, start + insert.length);
      this.dirty = true; this.syncSave();
    }
  }

  private find(needle: string, backward = false) {
    if (!needle) return;
    const hay = this.ta.value;
    const start = backward ? this.ta.selectionStart - 1 : this.ta.selectionEnd;
    let at = backward ? hay.lastIndexOf(needle, Math.max(0, start)) : hay.indexOf(needle, Math.max(0, start));
    if (at < 0) at = backward ? hay.lastIndexOf(needle) : hay.indexOf(needle);
    if (at < 0) { this.status('Bulunamadı: ' + needle); return; }
    this.ta.focus();
    this.ta.setSelectionRange(at, at + needle.length);
    const line = hay.slice(0, at).split('\n').length;
    this.ta.scrollTop = Math.max(0, (line - 4) * 20);
  }

  private async pullCode() {
    if (!this.source.file) return;
    const r = await this.getCode(this.source.file);
    if (!r?.ok || typeof r.code !== 'string') return;
    this.applyCodeResponse(r);
    this.setCode(r.code, false);
  }

  private async save() {
    if (!this.source.file) { this.status('Açık dosya yok.'); return; }
    const r = await this.api('/__hexplan/code', { action: 'draft', file: this.source.file, code: this.ta.value, base: this.source.base });
    this.applyCodeResponse(r);
    if (!r?.ok) {
      this.status(r?.message ?? r?.error ?? 'Sözdizimi hatası.');
      return;
    }
    const s = await this.api('/__hexplan/code', { action: 'save', file: this.source.file, code: this.ta.value, base: r.base ?? this.source.base });
    this.applyCodeResponse(s.ok ? s : r);
    if (!s?.ok) {
      this.status(s?.error ?? 'Kaydedilemedi.');
      return;
    }
    this.source.code = this.ta.value;
    this.source.hash = (s.hash ?? s.base ?? s.hashes?.[this.source.file]) ?? this.source.hash;
    this.source.base = (s.base ?? s.hashes?.[this.source.file]) ?? this.source.base;
    this.source.draft = false;
    this.dirty = false;
    this.syncSave();
    await this.rebuild();
    this.status('Kaydedildi: ' + this.source.file);
  }

  private async rebuild() {
    if (!this.host.rebuild) return;
    this.busy = true;
    try {
      await this.host.rebuild();
      await this.refreshInspector();
    } catch (error: any) {
      this.status('Yeniden kurulum başarısız: ' + (error?.message ?? String(error)));
    } finally {
      this.busy = false;
    }
  }

  private currentTarget(): THREE.Object3D | null {
    return this.attached;
  }
  private collectFields(result: ProvResult) {
    this.fields = [...(result.objectFields ?? []), ...(result.materialFields ?? []), ...(result.geometryFields ?? [])];
    this.notes = result.notes ?? [];
  }

  private async refreshInspector() {
    const object = this.currentTarget();
    if (!object) { this.fields = []; this.notes = []; this.renderInspector(); return; }
    const payload = describeSelection(object, this.instanceId, this.material);
    const r = await this.api('/__hexplan/provenance', { payload });
    if (!r?.ok) { this.status('Provenance çözümlenemedi: ' + (r?.error ?? 'bilinmeyen hata')); return; }
    this.collectFields(r as ProvResult);
    this.applyCodeResponse(r);
  }

  private syncInspectorLiveValues() {
    const obj = this.currentTarget();
    if (!obj) return;
    for (const f of this.fields) {
      if (f.group === 'position' && f.axis) f.live = (obj.position as any)[f.axis];
      if (f.group === 'rotation' && f.axis) f.live = deg((obj.rotation as any)[f.axis]);
      if (f.group === 'scale' && f.axis) f.live = (obj.scale as any)[f.axis];
    }
    this.inspector.querySelectorAll<HTMLInputElement>('input[data-key]').forEach(input => {
      const f = this.fields.find(x => x.key === input.dataset.key);
      if (!f) return;
      if (document.activeElement === input) return;
      if (f.kind === 'color') input.value = typeof f.live === 'string' ? f.live : String(input.value);
      else input.value = fmt(f.live ?? f.value);
    });
  }

  private renderInspector() {
    this.inspector.replaceChildren();
    const title = document.createElement('div');
    title.className = 'mv-inspector-title';
    title.textContent = this.attached ? 'Seçili Parça' : 'Parça seçilmedi';
    this.inspector.append(title);

    const origins = document.createElement('div');
    origins.className = 'mv-origin-list';
    for (const o of this.origins.slice(0, 4)) {
      const b = this.btn(`${o.file}:${o.line}`, () => {
        void this.openFile(o.file, { s: 0, e: 0, line: o.line, column: o.column, endLine: o.line, endColumn: o.column + 1 });
        this.host.onOpenOrigin?.(o.file, o.line, o.column);
      }, o.text);
      b.className = 'mv-origin';
      origins.append(b);
    }
    if (!this.origins.length) {
      const empty = document.createElement('div');
      empty.className = 'mv-muted';
      empty.textContent = 'Kaynak izlenemedi.';
      origins.append(empty);
    }
    this.inspector.append(origins);

    for (const group of [
      { key: 'position', label: 'Konum' },
      { key: 'rotation', label: 'Açı (derece)' },
      { key: 'scale', label: 'Ölçek' },
      { key: 'material', label: 'Malzeme' },
      { key: 'geometry', label: 'Geometri' },
    ]) {
      const items = this.fields.filter(f => f.group === group.key);
      if (!items.length) continue;
      const head = document.createElement('div');
      head.className = 'mv-grouphead';
      head.textContent = group.label;
      this.inspector.append(head);
      for (const field of items) this.inspector.append(this.renderField(field));
    }

    for (const note of this.notes) {
      const n = document.createElement('div');
      n.className = 'mv-noteitem';
      n.textContent = note;
      this.inspector.append(n);
    }
  }

  private renderField(field: Field) {
    const row = document.createElement('div');
    row.className = 'mv-field';
    const label = document.createElement('label');
    label.className = 'mv-field-label';
    label.textContent = field.label;
    label.title = [field.contextLabel, field.reason, field.targetLabel].filter(Boolean).join('\n');
    const input = document.createElement('input');
    input.dataset.key = field.key;
    input.className = 'mv-input';
    if (field.kind === 'color') {
      input.type = 'color';
      input.value = typeof (field.live ?? field.value) === 'string' ? String(field.live ?? field.value) : '#ffffff';
    } else {
      input.type = 'number';
      input.step = field.kind === 'radian' || field.group === 'rotation' ? '1' : '0.01';
      input.value = fmt(field.live ?? field.value);
    }
    input.disabled = !field.editable && !this.canPreviewField(field);
    input.addEventListener('input', () => {
      this.applyFieldLive(field, input.value);
      this.schedulePatch(field, input.value);
    });
    input.addEventListener('change', () => { void this.patchField(field, input.value); });

    const badge = document.createElement('span');
    const badgeClass = field.badge === 'Paylaşılan' ? ' shared' : (field.badge === 'İfade' || field.badge === 'Döngü değişkeni' || field.badge === 'Bağlı değil') ? ' expr' : '';
    badge.className = 'mv-badge' + badgeClass;
    badge.textContent = field.badge;
    badge.title = field.reason ?? '';

    const open = this.btn('Kodda aç', () => void this.openFieldTarget(field), field.targetLabel || 'Kaynak konumu');
    open.className = 'mv-open';

    row.append(label, input, badge, open);
    return row;
  }

  private canPreviewField(field: Field) {
    return field.group === 'position' || field.group === 'rotation' || field.group === 'scale' || field.group === 'material' || field.group === 'geometry';
  }

  private async openFieldTarget(field: Field) {
    const span = field.target ?? field.exprSpan ?? field.constTarget?.span;
    if (!span?.f) { this.status('Bu alan için kaynak hedefi bulunamadı.'); return; }
    await this.openFile(span.f, span);
  }

  private applyFieldLive(field: Field, raw: string) {
    const obj = this.currentTarget();
    if (!obj) return;
    if (field.group === 'position' && field.axis) {
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      (obj.position as any)[field.axis] = v;
      field.live = v;
      this.commitProxy();
      return;
    }
    if (field.group === 'rotation' && field.axis) {
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      (obj.rotation as any)[field.axis] = v * Math.PI / 180;
      field.live = v;
      this.commitProxy();
      return;
    }
    if (field.group === 'scale' && field.axis) {
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      (obj.scale as any)[field.axis] = v;
      field.live = v;
      this.commitProxy();
      return;
    }
    if (field.group === 'material' && this.material) {
      if (field.key === 'mat.color') { this.material.color.set(raw); field.live = raw; }
      else if (field.key === 'mat.emissive') { this.material.emissive.set(raw); field.live = raw; }
      else {
        const v = Number(raw);
        if (!Number.isFinite(v)) return;
        const prop = field.key.replace('mat.', '');
        if (prop in this.material) (this.material as any)[prop] = v;
        field.live = v;
      }
      this.host.invalidate();
      return;
    }
    if (field.group === 'geometry' && this.mesh && field.paramIndex !== undefined) {
      const v = Number(raw);
      if (!Number.isFinite(v)) return;
      field.live = v;
      this.rebuildGeometryParam(this.mesh, field, v);
      this.host.invalidate();
    }
  }

  private rebuildGeometryParam(mesh: THREE.Mesh, field: Field, value: number) {
    const geo = mesh.geometry as THREE.BufferGeometry & { parameters?: Record<string, unknown> };
    const params = geo.parameters;
    if (!params) return;
    const keys = Object.keys(params);
    const ctor = (THREE as any)[geo.type];
    if (typeof ctor !== 'function') { this.status('Bu geometri türü yeniden oluşturulamıyor: ' + geo.type); return; }
    const args = keys.map(k => k === field.label || `geo.${k}` === field.key ? value : params[k]);
    const next = new ctor(...args);
    mesh.geometry.dispose();
    mesh.geometry = next;
  }

  private schedulePatch(field: Field, raw: string) {
    if (!field.editable) return;
    window.clearTimeout(this.patchTimer);
    this.patchTimer = window.setTimeout(() => void this.patchField(field, raw), 250);
  }

  private async patchField(field: Field, raw: string) {
    if (!field.editable) {
      this.status('Bu alan kod literaline bağlı değil; yalnızca önizleme uygulandı.');
      return;
    }
    const edit = this.editForField(field, raw);
    if (!edit) { this.status('Bu alan için düzenleme hedefi oluşturulamadı.'); return; }
    const r = await this.api('/__hexplan/code', { action: 'patch', edits: [edit] });
    this.applyCodeResponse(r);
    if (!r?.ok) {
      const err = (r?.errors && r.errors[0]) || r?.error || 'Değişiklik uygulanamadı.';
      this.status(String(err));
      return;
    }
    if (field.target) {
      const newText = this.literalFor(field, raw);
      field.target.e = field.target.s + newText.length;
      field.value = field.kind === 'radian' ? Number(raw) : (field.kind === 'color' ? raw : Number(raw));
    }
    await this.pullCode();
    this.dirty = true;
    this.syncSave();
    await this.rebuild();
  }

  private literalFor(field: Field, raw: string) {
    if (field.kind === 'color') {
      const quote = "'";
      return quote + String(raw) + quote;
    }
    if (field.kind === 'radian') {
      const degVal = Number(raw);
      const rad = degVal * Math.PI / 180;
      const units: Array<[number, string]> = [[Math.PI, 'Math.PI'], [Math.PI / 2, 'Math.PI / 2'], [Math.PI / 3, 'Math.PI / 3'], [Math.PI / 4, 'Math.PI / 4'], [Math.PI / 6, 'Math.PI / 6']];
      for (const [v, text] of units) {
        if (Math.abs(Math.abs(rad) - v) < 1e-6) return (rad < 0 ? '-' : '') + text;
      }
      return String(Number(rad.toFixed(6))).replace(/\.?0+$/, '');
    }
    return String(Number(Number(raw).toFixed(6))).replace(/\.?0+$/, '');
  }

  private editForField(field: Field, raw: string) {
    const target = field.target;
    const constTarget = field.constTarget?.span;
    const callInsert = field.callInsert;
    if (callInsert) {
      const out: any = { file: callInsert.file, kind: field.kind, value: field.kind === 'color' ? raw : Number(raw), callInsert, label: field.label };
      if (callInsert.arraySpan && callInsert.itemIndex !== undefined) {
        out.callInsert = { ...callInsert, arraySpan: callInsert.arraySpan, itemIndex: callInsert.itemIndex };
      }
      return out;
    }
    if (!target) return null;
    return {
      file: target.f,
      s: target.s,
      e: target.e,
      kind: field.kind,
      value: field.kind === 'color' ? raw : Number(raw),
      label: field.label,
      useConstTarget: false,
      constTarget: constTarget ? { f: constTarget.f, s: constTarget.s, e: constTarget.e } : null,
    };
  }

  private commitProxy() {
    const obj = this.attached;
    if (!obj) return;
    if (this.attachedKind === 'instance' && this.mesh && this.instanceId !== undefined) {
      this.proxy.updateMatrix();
      this.mesh.setMatrixAt(this.instanceId, this.proxy.matrix);
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.computeBoundingSphere();
      return;
    }
    obj.position.copy(this.proxy.position);
    obj.quaternion.copy(this.proxy.quaternion);
    obj.scale.copy(this.proxy.scale);
    obj.rotation.setFromQuaternion(this.proxy.quaternion);
    obj.updateMatrix();
  }

  private async patchDraggedFields() {
    if (!this.dragStart) return;
    const obj = this.currentTarget();
    if (!obj) return;
    const edits: any[] = [];
    const changed: string[] = [];
    const pushAxis = (group: 'position' | 'rotation' | 'scale', axis: 'x' | 'y' | 'z', before: number, after: number) => {
      const delta = Math.abs(after - before);
      const eps = group === 'rotation' ? 0.0005 : 0.0002;
      if (delta < eps) return;
      const field = this.fields.find(f => f.group === group && f.axis === axis);
      if (!field || !field.editable) return;
      const raw = group === 'rotation' ? String(deg(after)) : String(Number(after.toFixed(6)));
      const edit = this.editForField(field, raw);
      if (edit) { edits.push(edit); changed.push(field.label); }
    };
    pushAxis('position', 'x', this.dragStart.pos.x, this.proxy.position.x);
    pushAxis('position', 'y', this.dragStart.pos.y, this.proxy.position.y);
    pushAxis('position', 'z', this.dragStart.pos.z, this.proxy.position.z);
    pushAxis('rotation', 'x', this.dragStart.rot.x, this.proxy.rotation.x);
    pushAxis('rotation', 'y', this.dragStart.rot.y, this.proxy.rotation.y);
    pushAxis('rotation', 'z', this.dragStart.rot.z, this.proxy.rotation.z);
    pushAxis('scale', 'x', this.dragStart.scale.x, this.proxy.scale.x);
    pushAxis('scale', 'y', this.dragStart.scale.y, this.proxy.scale.y);
    pushAxis('scale', 'z', this.dragStart.scale.z, this.proxy.scale.z);
    this.dragStart = null;
    if (!edits.length) {
      this.status(this.fields.some(f => (f.group === 'position' || f.group === 'rotation' || f.group === 'scale') && !f.editable)
        ? 'Gizmo hareketi uygulandı; bazı eksenler kod literaline bağlı olmadığı için yalnızca önizleme kaldı.'
        : 'Değişen düzenlenebilir eksen yok.');
      await this.refreshInspector();
      this.renderInspector();
      return;
    }
    const r = await this.api('/__hexplan/code', { action: 'patch', edits });
    this.applyCodeResponse(r);
    if (!r?.ok) {
      this.status((r?.errors && r.errors[0]) || r?.error || 'Gizmo değişikliği koda yazılamadı.');
      return;
    }
    await this.pullCode();
    this.dirty = true;
    this.syncSave();
    await this.refreshInspector();
    this.renderInspector();
    await this.rebuild();
  }
  ownsTarget(target: EventTarget | null) {
    return !!target && target instanceof Node && this.panel.contains(target);
  }
}
