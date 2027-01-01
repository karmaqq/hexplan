import './ViewerProvenance.local';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CONFIG, buildWorldState, loadGame, type ItemId, type WorldState } from '../../Src/Core/World';
import { CharacterModel, type CharacterMotion, type Gesture } from '../../Src/Player/Character';
import { createItemModel, NAMES } from '../../Src/Player/Inventory';
import { createKeeper, type KeeperPose } from '../../Src/Player/Keeper';
import { createRoomKit, RoomBuilder } from '../../Src/Rooms/RoomCore';
import { linkClone, originsOf, trackOrigins, type Origin } from './ViewerSource.local';
import { rememberBuilt } from './ViewerProvenance.local';
import './viewer.css';
import { Editor } from './ViewerEditor.local';

type ModelKind = 'room' | 'object' | 'item' | 'actor';
type Built = { root: THREE.Group; update?: (dt: number) => void; dispose?: () => void; controls?: HTMLElement };
type Model = { id: string; kind: ModelKind; title: string; room?: number; live: THREE.Object3D[]; build: () => Built };
type ViewName = 'iso' | 'top' | 'front' | 'side';
type Paint = 'normal' | 'wire' | 'clay' | 'normals';
type Light = 'studio' | 'game' | 'dark';
type Pick = { object: THREE.Object3D; instance?: number };
type Prefs = {
  id: string; view: ViewName; paint: Paint; light: Light; sort: 'name' | 'triangles' | 'draws';
  ceiling: boolean; grid: boolean; scale: boolean; hidden: boolean; box: boolean; spin: boolean;
};

const PICK_KEY = 'hexplan-viewer-pick';
const CAMERA_KEY = 'hexplan-viewer-camera';
const PREF_KEY = 'hexplan-model-viewer';
const KINDS: Record<ModelKind, string> = { room: 'Oda', object: 'Grup', item: 'Eşya', actor: 'Karakter' };
const VIEWS: Record<ViewName, string> = { iso: 'Serbest', top: 'Üst', front: 'Ön', side: 'Yan' };
const PAINTS: Record<Paint, string> = { normal: 'Gerçek', wire: 'Tel', clay: 'Kil', normals: 'Normal' };
const LIGHTS: Record<Light, string> = { studio: 'Stüdyo', game: 'Oyun', dark: 'Karanlık' };
const GESTURES: Record<Gesture, string> = {
  reach: 'Uzan', give: 'Ver', throw: 'At', press: 'Bas', tap: 'Dokun', deny: 'Reddet', cheer: 'Sevin', stretch: 'Gerin',
  push: 'İt', take: 'Al', don: 'Tak', doff: 'Çıkar', lever: 'Kol', lower: 'İndir', valve: 'Vana', pull: 'Çek',
  insert: 'Yerleştir', placeTop: 'Üste koy', dig: 'Kaz', hang: 'As',
};
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(text: string, run: () => void, title = ''): HTMLButtonElement {
  const node = element('button', text);
  node.type = 'button';
  node.title = title;
  node.onclick = run;
  return node;
}

function segment<T extends string>(labels: Record<T, string>, current: string, run: (value: T) => void, pref = ''): HTMLDivElement {
  const node = element('div', '', 'mv-seg');
  if (pref) node.dataset.pref = pref;
  for (const [value, name] of Object.entries(labels) as Array<[T, string]>) {
    const item = button(name, () => {
      mark(node, value);
      run(value);
    });
    item.dataset.value = value;
    node.append(item);
  }
  mark(node, current);
  return node;
}

function mark(node: Element, value: string): void {
  node.querySelectorAll<HTMLElement>('button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.value === value)));
}

function icon(path: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.innerHTML = `<path d="${path}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  return svg;
}

function slider(name: string, min: number, max: number, step: number, value: number, run: (value: number) => void): HTMLLabelElement {
  const row = element('label', '', 'mv-slider');
  const input = element('input');
  const out = element('output', String(value));
  Object.assign(input, { type: 'range', min: String(min), max: String(max), step: String(step) });
  input.value = String(value);
  input.oninput = () => {
    out.value = input.value;
    run(Number(input.value));
  };
  row.append(element('span', name), input, out);
  return row;
}

function check(name: string, run: (value: boolean) => void): HTMLLabelElement {
  const row = element('label', '', 'mv-check');
  const input = element('input');
  input.type = 'checkbox';
  input.onchange = () => run(input.checked);
  row.append(input, element('span', name));
  return row;
}

const num = (value: number, digits = 2) => String(Number(value.toFixed(digits)) || 0);
const triple = (v: THREE.Vector3) => `x ${num(v.x)}, y ${num(v.y)}, z ${num(v.z)}`;
const isMesh = (node: THREE.Object3D): node is THREE.Mesh => node instanceof THREE.Mesh;
const paramsOf = (mesh: THREE.Mesh) => (mesh.geometry as { parameters?: Record<string, unknown> }).parameters ?? {};

function shown(node: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let at: THREE.Object3D | null = node; at && at !== root; at = at.parent) if (!at.visible) return false;
  return true;
}

function meshBox(mesh: THREE.Mesh, instance?: number): THREE.Box3 {
  if (mesh instanceof THREE.InstancedMesh && instance === undefined) {
    mesh.computeBoundingBox();
    return mesh.boundingBox!.clone().applyMatrix4(mesh.matrixWorld);
  }
  const matrix = mesh.matrixWorld.clone();
  if (mesh instanceof THREE.InstancedMesh && instance !== undefined) {
    const local = new THREE.Matrix4();
    mesh.getMatrixAt(instance, local);
    matrix.multiply(local);
  }
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox!.clone().applyMatrix4(matrix);
}

function bounds(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3();
  root.updateWorldMatrix(true, true);
  root.traverse(node => {
    if (isMesh(node) && shown(node, root)) box.union(meshBox(node));
  });
  return box;
}

function measureModel(roots: THREE.Object3D[], originals?: Map<THREE.Mesh, THREE.Material | THREE.Material[]>) {
  const geometries = new Set<string>();
  const materials = new Map<string, THREE.Material>();
  let triangles = 0, meshes = 0, draws = 0, lights = 0;
  for (const root of roots) {
    root.traverse(node => {
      if (node instanceof THREE.Light) lights++;
      if (!isMesh(node) || node.userData.skyDome || node.userData.localOnly || (originals && !shown(node, root))) return;
      const used = [originals?.get(node) ?? node.material].flat();
      const count = node.geometry.index?.count ?? node.geometry.getAttribute('position')?.count ?? 0;
      triangles += (count / 3) * (node instanceof THREE.InstancedMesh ? node.count : 1);
      meshes++;
      draws += used.length;
      geometries.add(node.geometry.uuid);
      for (const material of used) materials.set(material.uuid, material);
    });
  }
  const looks = new Set<string>();
  let twins = 0, clear = 0;
  for (const material of materials.values()) {
    if (material.transparent) clear++;
    if (!(material instanceof THREE.MeshStandardMaterial) || material.map) continue;
    const look = [material.color.getHex(), material.roughness, material.metalness, material.emissive.getHex(),
      material.emissiveIntensity, material.transparent, material.opacity, material.side, material.flatShading].join();
    if (looks.has(look)) twins++;
    else looks.add(look);
  }
  return { triangles: Math.round(triangles), meshes, draws, lights, geometries: geometries.size, materials: materials.size, twins, clear };
}

class ModelViewer {
  private readonly dialog = element('main', '', 'model-viewer');
  private readonly search = element('input');
  private category = '';
  private readonly list = element('div', '', 'mv-list');
  private readonly heading = element('h2');
  private readonly viewport = element('div', '', 'mv-viewport');
  private readonly status = element('div', '', 'mv-status');
  private readonly stats = element('div', '', 'mv-block');
  private readonly partInfo = element('pre');
  private readonly sourceInfo = element('div', '', 'mv-source');
  private origins: Origin[] = [];
  private readonly clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e9);
  private box = new THREE.Box3();
  private glow?: THREE.Mesh;
  private glowBox?: THREE.Box3Helper;
  private pointer?: PointerEvent;
  private dirty = true;
  private editor!: Editor;
  private readonly costs = new Map<string, ReturnType<typeof measureModel>>();
  private readonly note = element('textarea');
  private readonly animation = element('div', '', 'mv-block');
  private readonly cut = element('input');
  private readonly toggles = new Map<string, HTMLButtonElement>();
  private readonly scene = new THREE.Scene();
  private readonly content = new THREE.Group();
  private readonly marks = new THREE.Group();
  private readonly guides = new THREE.Group();
  private readonly lamps = new THREE.Group();
  private readonly perspective = new THREE.PerspectiveCamera(42, 1, 0.02, 2000);
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 2000);
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.perspective;
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  private readonly orbit = new OrbitControls<THREE.PerspectiveCamera | THREE.OrthographicCamera>(this.perspective, this.renderer.domElement);
  private readonly caster = new THREE.Raycaster();
  private readonly clock = new THREE.Clock();
  private readonly paints: Record<Exclude<Paint, 'normal'>, THREE.Material> = {
    wire: new THREE.MeshBasicMaterial({ color: '#8fe3ea', wireframe: true }),
    clay: new THREE.MeshStandardMaterial({ color: '#b9c2c9', roughness: 0.8 }),
    normals: new THREE.MeshNormalMaterial(),
  };
  private readonly originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly prefs: Prefs = {
    id: '', view: 'iso', paint: 'normal', light: 'studio', sort: 'name',
    ceiling: false, grid: true, scale: false, hidden: false, box: false, spin: false,
  };
  private index: Model[] = [];
  private active?: Model;
  private built?: Built;
  private picked?: Pick;
  private dummy?: CharacterModel;
  private measuring = false;
  private points: THREE.Vector3[] = [];
  private speed = 1;
  private paused = false;

  constructor(private readonly world: WorldState, private readonly builder: RoomBuilder, private readonly source: THREE.Scene) {
    try { Object.assign(this.prefs, JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}')); }
    catch { console.warn('Model izleyici tercihleri okunamadı.'); }
    this.layout();
    this.scene.add(this.content, this.marks, this.guides, this.lamps);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.localClippingEnabled = true;
    this.orbit.enableDamping = true;
    this.orbit.autoRotateSpeed = 2;
    this.bind();
    this.index = this.models();
    this.active = this.index.find(model => model.id === this.prefs.id) ?? this.index[0];
    this.showList();
    this.load();
    this.restoreCamera();
    this.restorePick();
    this.draw();
  }

  private layout(): void {
    const left = element('aside', '', 'mv-pane mv-left');
    const title = element('h1', 'hexplan ');
    title.append(element('small', '/ modeller'));
    this.search.type = 'search';
    this.search.placeholder = 'Model veya oda ara';
    this.search.setAttribute('aria-label', this.search.placeholder);
    left.append(title, this.search,
      segment({ '': 'Tümü', ...KINDS }, '', value => { this.category = value; this.showList(); }),
      segment({ name: 'Oda', triangles: 'Üçgen', draws: 'Çizim' }, this.prefs.sort, value => this.setPref('sort', value)),
      this.list);

    const main = element('section');
    const head = element('header');
    head.append(this.heading,
      segment(PAINTS, this.prefs.paint, value => this.setPref('paint', value), 'paint'),
      segment(LIGHTS, this.prefs.light, value => this.setPref('light', value), 'light'));
    this.editor = new Editor({
      scene: this.scene,
      dom: this.renderer.domElement,
      camera: () => this.camera,
      orbit: this.orbit,
      invalidate: () => { this.dirty = true; this.follow(); },
      rebuild: () => this.rebuildLive(),
      onOpenOrigin: () => { this.dirty = true; },
      status: text => { this.status.textContent = text; },
    });
    main.append(head, this.viewport, this.status);

    const bar = element('footer', '', 'mv-bar');
    const group = (name: string, tone: string, ...nodes: Node[]) => {
      const box = element('div', '', 'mv-group ' + tone);
      const row = element('div');
      row.append(...nodes);
      box.append(element('b', name), row);
      bar.append(box);
    };
    const tool = (name: string, path: string, run: () => void, hint: string) => {
      const node = button(name, run, hint);
      node.prepend(icon(path));
      return node;
    };
    const toggle = (key: 'ceiling' | 'grid' | 'scale' | 'box' | 'hidden' | 'spin', name: string, path: string, hint: string) => {
      const node = tool(name, path, () => this.setPref(key, !this.prefs[key]), hint);
      this.toggles.set(key, node);
      return node;
    };
    const measure = tool('Ölç', 'M3 17L17 3l4 4L7 21zM8 12l2 2M12 8l2 2', () => this.toggleMeasure(), 'M: iki noktaya tıkla');
    this.toggles.set('measure', measure);
    Object.assign(this.cut, { type: 'range', min: '0', max: '1000', title: 'Yatay kesit' });
    this.cut.value = '1000';
    this.cut.setAttribute('aria-label', 'Yatay kesit');
    group('Görünüm', '', segment(VIEWS, this.prefs.view, value => this.setView(value), 'view'),
      toggle('spin', 'Döndür', 'M20 12a8 8 0 1 1-3-6M17 2v5h5', 'R'));
    group('İnceleme', 'g1',
      toggle('ceiling', 'Tavan', 'M3 8l9-5 9 5', 'C'), toggle('grid', 'Izgara', 'M3 9h18M3 15h18M9 3v18M15 3v18', 'G'),
      toggle('scale', 'Boy', 'M12 3v2M12 8v7M8 11h8M9 21l3-6 3 6', 'B'), toggle('box', 'Kutu', 'M4 4h16v16H4z', 'K'),
      toggle('hidden', 'Gizliler', 'M3 12q9-10 18 0q-9 10-18 0M12 12h.01', 'Oyunun sakladığı parçalar'),
      measure, element('span', 'Kesit'), this.cut);
    group('Düzenle', '', this.editor.tools);
    group('Dışa aktar', 'g2',
      tool('PNG', 'M12 3v12M7 11l5 5 5-5M4 20h16', () => void this.save(this.snapshot(), this.prefs.view), 'dev/model/shots içine kaydet'),
      tool('4 görünüm', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', () => void this.save(this.sheet(), '4-gorunum'), 'Tek görselde'),
      tool('Kopyala', 'M9 9h11v11H9zM5 15H4V4h11v1', () => this.copyImage(), 'Görseli panoya al'),
      tool('Yenile', 'M20 12a8 8 0 1 1-3-6M17 2v5h5', () => void this.rebuildLive(), 'Modeli yeniden kur'));

    const right = element('aside', '', 'mv-pane mv-right');
    const part = element('div', '', 'mv-block');
    const actions = element('div', '', 'mv-row');
    actions.append(
      button('Üst grup', () => this.pickParent(), '↑'), button('Yalnız bu', () => this.isolate(), 'I'),
      button('Gizle', () => this.hidePicked(), 'H'), button('Hepsini göster', () => this.load(), 'A'));
    this.note.placeholder = 'Ne yanlış, ne istiyorsun? (rapora eklenir)';
    this.note.rows = 3;
    this.note.setAttribute('aria-label', 'Rapor notu');
    const report = button('Raporu kopyala', () => this.copyReport(), 'Yapay zekâya yapıştırılacak metin');
    report.className = 'main';
    part.append(this.partInfo, actions, element('h3', 'Kodda oluşturulduğu yer'), this.sourceInfo, this.note, report);
    const editPane = element('div', '', 'mv-block');
    editPane.append(this.editor.panel);
    const panes: Record<string, HTMLElement> = { part, edit: editPane, animation: this.animation, stats: this.stats };
    const body = element('div', '', 'mv-body');
    const open = (name: string) => Object.entries(panes).forEach(([key, node]) => { node.hidden = key !== name; });
    body.append(...Object.values(panes));
    open('part');
    right.append(segment({ part: 'Parça', edit: 'Düzenle', animation: 'Hareket', stats: 'Bütçe' }, 'part', open), body);

    this.dialog.append(left, main, right, bar);
    this.viewport.append(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;
    document.body.replaceChildren(this.dialog);
  }

  private bind(): void {
    const canvas = this.renderer.domElement;
    let down = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY };
      canvas.focus();
    });
    canvas.addEventListener('pointerup', e => {
      if (e.button === 0 && this.orbit.enabled && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) this.click(e);
    });
    canvas.addEventListener('pointermove', e => { this.pointer = e; });
    this.search.oninput = () => this.showList();
    this.cut.oninput = () => this.applyCut();
    window.addEventListener('keydown', e => this.key(e));
    const keep = () => sessionStorage.setItem(CAMERA_KEY, JSON.stringify({
      id: this.active?.id, at: this.camera.position, to: this.orbit.target, zoom: this.camera.zoom,
    }));
    window.addEventListener('pagehide', keep);
    new ResizeObserver(() => this.resize()).observe(this.viewport);
  }

  private restoreCamera(): void {
    try {
      const saved = JSON.parse(sessionStorage.getItem(CAMERA_KEY) ?? 'null');
      if (!saved || saved.id !== this.active?.id) return;
      this.resize();
      this.frameModel();
      this.camera.position.copy(saved.at);
      this.orbit.target.copy(saved.to);
      this.camera.zoom = saved.zoom;
      this.camera.updateProjectionMatrix();
    } catch { console.warn('Kamera geri yüklenemedi.'); }
  }

  private key(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName?.toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || !!target?.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      if (this.editor.ownsTarget(target)) return;
    }
    if (typing) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const modes = { KeyQ: '', KeyW: 'translate', KeyE: 'rotate', KeyY: 'scale' } as const;
    if (e.code in modes) { this.editor.mode(modes[e.code as keyof typeof modes]); e.preventDefault(); return; }
    const toggle = { KeyC: 'ceiling', KeyG: 'grid', KeyB: 'scale', KeyK: 'box', KeyR: 'spin' } as const;
    const view = { Digit1: 'iso', Digit2: 'top', Digit3: 'front', Digit4: 'side' } as const;
    if (e.code in toggle) {
      const key = toggle[e.code as keyof typeof toggle];
      this.setPref(key, !this.prefs[key]);
    } else if (e.code in view) this.setView(view[e.code as keyof typeof view]);
    else if (e.code === 'KeyT') {
      const all = Object.keys(PAINTS) as Paint[];
      this.setPref('paint', all[(all.indexOf(this.prefs.paint) + 1) % all.length]);
    } else if (e.code === 'KeyF') this.frameModel();
    else if (e.code === 'KeyM') this.toggleMeasure();
    else if (e.code === 'KeyH') this.hidePicked();
    else if (e.code === 'KeyI') this.isolate();
    else if (e.code === 'KeyA') this.load();
    else if (e.code === 'ArrowUp') this.pickParent();
    else if (e.code === 'Escape') this.select(undefined);
    else return;
    e.preventDefault();
  }

  private models(): Model[] {
    const models: Model[] = [];
    const taken = new Set<THREE.Object3D>();
    const usable = (node: THREE.Object3D) => !node.userData.localOnly && !!node.getObjectByProperty('isMesh', true);
    const human = (text: string) => text.replace(/[-_]+/g, ' ').trim();
    for (const room of this.world.rooms) {
      const nodes = this.builder.roomRoots(room.id);
      nodes.forEach(node => taken.add(node));
      models.push({
        id: 'room:' + room.id, kind: 'room', title: room.label, room: room.id, live: nodes,
        build: () => this.copy(nodes, room.id),
      });
      nodes.slice(1).flatMap(node => node.children).filter(node => node instanceof THREE.Group && usable(node)).forEach((group, i) => {
        models.push({
          id: `object:${room.id}:${i}`, kind: 'object', title: human(group.name) || `Grup ${i + 1}`, room: room.id, live: [group],
          build: () => this.copy([group], room.id),
        });
      });
    }
    this.source.children.forEach((node, i) => {
      if (!(node instanceof THREE.Group) || !node.name || taken.has(node) || !usable(node)) return;
      models.push({
        id: 'scene:' + i, kind: 'object', title: human(node.name), live: [node],
        build: () => this.copy([node]),
      });
    });
    models.push({ id: 'player', kind: 'actor', title: 'Oyuncu robotu', live: [this.robot().root], build: () => this.robot() });
    const sample = this.keeper();
    models.push({ id: 'keeper', kind: 'actor', title: 'Kör bekçi', room: 20, live: [sample.root], build: () => this.keeper() });
    for (const id of Object.keys(NAMES) as ItemId[]) {
      models.push({
        id: 'item:' + id, kind: 'item', title: NAMES[id], live: [createItemModel(id)],
        build: () => {
          const root = new THREE.Group();
          const item = createItemModel(id);
          root.add(item);
          return { root };
        },
      });
    }
    return models;
  }

  private copy(nodes: THREE.Object3D[], room?: number): Built {
    if (room !== undefined) this.builder.endPreview(room);
    const root = new THREE.Group();
    const origin = room === undefined ? undefined : this.world.rooms[room].center;
    const shift = new THREE.Matrix4().makeTranslation(-(origin?.x ?? 0), 0, -(origin?.z ?? 0));
    nodes.forEach(node => {
      node.updateWorldMatrix(true, true);
      const copy = clone(node);
      linkClone(node, copy);
      const dropped: THREE.Object3D[] = [];
      copy.traverse(child => {
        const foreignLight = child instanceof THREE.Light && !(child instanceof THREE.PointLight);
        if (child.userData.localOnly || child.userData.skyDome || foreignLight) dropped.push(child);
        else child.layers.set(0);
      });
      dropped.forEach(child => child.removeFromParent());
      copy.visible = true;
      copy.matrixAutoUpdate = false;
      copy.matrix.multiplyMatrices(shift, node.matrixWorld);
      root.add(copy);
    });
    return { root };
  }

  private robot(): Built {
    const model = new CharacterModel({ body: CONFIG.player.bodyColor, accent: CONFIG.player.accentColor, visor: CONFIG.player.visorColor });
    model.setBoots(false);
    const motion: CharacterMotion = { speed: 0, turnRate: 0, sprinting: false };
    let ladder = false;
    let phase = 0;
    let air = 0;
    let flying = false;
    const panel = element('div');
    for (const [key, name, min, max, step] of [
      ['speed', 'Hız', 0, 8, 0.1], ['turnRate', 'Dönüş', -6, 6, 0.1], ['crouch', 'Eğilme', 0, 1, 0.05],
      ['sit', 'Oturma', 0, 1, 0.05], ['daze', 'Sersemlik', 0, 1, 0.05], ['down', 'Yığılma', 0, 1, 0.05], ['hover', 'Süzülme', 0, 1, 0.05],
    ] as const) {
      panel.append(slider(name, min, max, step, 0, value => { motion[key] = value; }));
    }
    panel.append(
      check('Havada', on => { flying = on; }),
      slider('Dikey hız', -8, 8, 0.5, 0, value => { air = value; }),
      check('Koşu', on => { motion.sprinting = on; }),
      check('Merdiven', on => { ladder = on; }),
      check('Bot', on => model.setBoots(on)));
    const hold = segment({ '': 'Boş', lamp: 'Fener', carry: 'Kucakta', small: 'Küçük' }, '', value => {
      motion.hold = value || null;
    });
    const gestures = element('div', '', 'mv-gestures');
    for (const [name, label] of Object.entries(GESTURES) as Array<[Gesture, string]>) {
      gestures.append(button(label, () => model.play(name), name));
    }
    panel.append(hold, gestures);
    const root = new THREE.Group();
    root.add(model.root);
    model.update(0, motion);
    return {
      root,
      controls: panel,
      update: dt => {
        phase = (phase + dt) % 1;
        motion.air = flying ? air : null;
        motion.ladder = ladder ? phase : null;
        model.update(dt, motion);
      },
      dispose: () => model.dispose(),
    };
  }

  private keeper(): Built {
    const kit = createRoomKit(this.world.rooms[20], this.world.radius, 'viewer-keeper');
    const keeper = createKeeper(kit.keep);
    const root = new THREE.Group();
    root.add(keeper.root);
    const pose: KeeperPose = { speed: 0, alert: 0, sniff: 0, maul: 0 };
    const panel = element('div');
    for (const [key, name, max] of [['speed', 'Hız', 4], ['alert', 'Tetikte', 1], ['sniff', 'Koklama', 1], ['maul', 'Saldırı', 1]] as const) {
      panel.append(slider(name, 0, max, 0.05, 0, value => { pose[key] = value; }));
    }
    keeper.update(0, pose);
    return { root, controls: panel, update: dt => keeper.update(dt, pose), dispose: () => kit.dispose() };
  }

  private showList(): void {
    const query = this.search.value.toLocaleLowerCase('tr');
    const category = this.category;
    const sort = this.prefs.sort;
    const rows = this.index.filter(model => {
      const line = `${model.title} ${model.room ?? ''} ${this.world.rooms[model.room ?? -1]?.label ?? ''}`;
      return line.toLocaleLowerCase('tr').includes(query) && (!category || category === model.kind);
    }).map(model => {
      const cost = this.costs.get(model.id) ?? measureModel(model.live);
      this.costs.set(model.id, cost);
      return { model, cost };
    });
    if (sort !== 'name') rows.sort((a, b) => b.cost[sort] - a.cost[sort]);
    this.list.replaceChildren(...rows.map(({ model, cost }) => {
      const row = button('', () => {
        this.active = model;
        this.setPref('id', model.id);
        this.load();
      });
      row.dataset.model = model.id;
      row.setAttribute('aria-pressed', String(model === this.active));
      const where = model.room === undefined ? '' : ' · Oda ' + model.room;
      row.append(element('strong', model.title),
        element('small', `${KINDS[model.kind]}${where} · ${cost.triangles.toLocaleString('tr')} üçgen · ${cost.draws} çizim`));
      return row;
    }));
  }

  private load(): void {
    this.built?.dispose?.();
    this.content.clear();
    this.originals.clear();
    this.points = [];
    const model = this.active;
    this.built = model?.build();
    this.heading.textContent = model ? (model.room === undefined ? '' : `Oda ${model.room} · `) + model.title : 'Model bulunamadı';
    this.list.querySelectorAll<HTMLButtonElement>('button').forEach(node => {
      node.setAttribute('aria-pressed', String(node.dataset.model === model?.id));
    });
    this.animation.replaceChildren();
    this.select(undefined);
    if (!this.built) return;
    this.content.add(this.built.root);
    rememberBuilt(this.built.root);
    if (this.built.controls) this.animation.append(this.timeControls(), this.built.controls);
    else this.animation.append(element('span', 'Bu modelde hareket yok.'));
    this.cut.value = '1000';
    this.apply();
    this.frameModel();
  }

  private timeControls(): HTMLElement {
    const panel = element('div');
    const pause = button(this.paused ? 'Sürdür' : 'Duraklat', () => {
      this.paused = !this.paused;
      pause.textContent = this.paused ? 'Sürdür' : 'Duraklat';
    });
    const row = element('div', '', 'mv-row');
    row.append(pause, button('1 kare ilerlet', () => {
      this.paused = true;
      pause.textContent = 'Sürdür';
      this.built?.update?.(1 / 30);
      this.follow();
      this.dirty = true;
    }));
    panel.append(row, slider('Zaman', 0.05, 2, 0.05, this.speed, value => { this.speed = value; }));
    return panel;
  }

  private setPref<K extends keyof Prefs>(key: K, value: Prefs[K]): void {
    this.prefs[key] = value;
    try { localStorage.setItem(PREF_KEY, JSON.stringify(this.prefs)); }
    catch { console.warn('Model izleyici tercihleri yazılamadı.'); }
    if (key === 'id') return;
    if (key === 'sort') this.showList();
    const group = this.dialog.querySelector(`[data-pref="${key}"]`);
    if (group) mark(group, String(value));
    this.apply();
  }

  private setView(view: ViewName): void {
    this.setPref('view', view);
    this.frameModel();
  }

  private apply(): void {
    this.applyVisibility();
    this.applyPaint();
    this.applyLight();
    this.box = this.built ? bounds(this.built.root) : new THREE.Box3();
    this.applyGuides();
    this.applyCut();
    this.orbit.autoRotate = this.prefs.spin;
    for (const [key, node] of this.toggles) {
      node.setAttribute('aria-pressed', String(key === 'measure' ? this.measuring : this.prefs[key as keyof Prefs]));
    }
    this.showStats();
  }

  private applyVisibility(): void {
    const roofless = !this.prefs.ceiling || this.prefs.view === 'top';
    this.built?.root.traverse(node => {
      node.userData.wasShown ??= node.visible;
      if (node.userData.manualHidden) node.visible = false;
      else if (node.userData.ceiling && this.active?.kind === 'room') node.visible = !roofless;
      else node.visible = this.prefs.hidden || node.userData.wasShown;
    });
  }

  private applyPaint(): void {
    this.built?.root.traverse(node => {
      if (!isMesh(node)) return;
      const original = this.originals.get(node) ?? node.material;
      this.originals.set(node, original);
      node.material = this.prefs.paint === 'normal' ? original : this.paints[this.prefs.paint];
      for (const material of [node.material].flat()) material.clippingPlanes = [this.clip];
    });
  }

  private applyLight(): void {
    const world = CONFIG.world;
    const mode = this.prefs.light;
    this.lamps.clear();
    this.renderer.toneMappingExposure = mode === 'game' ? CONFIG.render.exposure : 1;
    this.scene.background = new THREE.Color(mode === 'studio' ? '#101820' : mode === 'game' ? world.background : '#04060a');
    this.built?.root.traverse(node => {
      if (node instanceof THREE.PointLight) node.visible &&= mode !== 'studio';
    });
    const sun = (color: string, intensity: number, x: number, y: number, z: number) => {
      const light = new THREE.DirectionalLight(color, intensity);
      light.position.set(x, y, z);
      this.lamps.add(light);
    };
    if (mode === 'dark') {
      this.lamps.add(new THREE.AmbientLight('#667799', 0.12));
    } else if (mode === 'studio') {
      this.lamps.add(new THREE.HemisphereLight('#eaf5ff', '#536876', 2.4));
      sun('#fff2d1', 2.1, 5, 8, 4);
    } else {
      this.lamps.add(new THREE.AmbientLight(world.ambientColor, world.ambientIntensity),
        new THREE.HemisphereLight(world.hemiSky, world.hemiGround, world.hemiIntensity));
      sun(world.sunColor, world.sunIntensity, 22, 34, 14);
      sun('#8fb3ff', 0.35, -18, 16, -20);
    }
  }

  private applyGuides(): void {
    for (const node of this.guides.children) {
      if (node instanceof THREE.GridHelper || node instanceof THREE.AxesHelper || node instanceof THREE.Box3Helper) node.dispose();
    }
    this.guides.clear();
    if (!this.built) return;
    const box = this.box;
    if (box.isEmpty()) return;
    const inRoom = this.active?.room !== undefined && this.active.kind !== 'actor';
    const floor = inRoom || this.active?.kind === 'actor' ? 0 : box.min.y;
    if (this.prefs.grid) {
      const size = 2 * Math.ceil(Math.max(1, Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)) + 1);
      const grid = new THREE.GridHelper(size, size, '#4d7288', '#27404f');
      grid.position.y = floor + 0.005;
      const axes = new THREE.AxesHelper(Math.min(2, size / 4));
      axes.position.y = floor + 0.01;
      this.guides.add(grid, axes);
    }
    if (this.prefs.box) this.guides.add(new THREE.Box3Helper(box, '#ffd166'));
    if (this.prefs.scale) {
      this.dummy ??= this.createDummy();
      this.dummy.root.position.set(box.max.x + 0.7, floor, inRoom ? 0 : (box.min.z + box.max.z) / 2);
      this.guides.add(this.dummy.root);
    }
  }

  private createDummy(): CharacterModel {
    const dummy = new CharacterModel({ body: '#7b8794', accent: '#c2703d', visor: '#9fe8ff' });
    dummy.setBoots(false);
    dummy.update(0, { speed: 0, turnRate: 0, sprinting: false });
    return dummy;
  }

  private cutHeight(): number {
    if (Number(this.cut.value) >= 1000 || !this.built) return Infinity;
    return THREE.MathUtils.lerp(this.box.min.y, this.box.max.y, Number(this.cut.value) / 1000);
  }

  private applyCut(): void {
    const height = this.cutHeight();
    this.clip.constant = Number.isFinite(height) ? height : 1e9;
    this.dirty = true;
  }

  private frameModel(): void {
    if (!this.built) return;
    const box = bounds(this.built.root);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const target = box.getCenter(new THREE.Vector3());
    const reach = Math.max(0.15, size.length() / 2);
    const view = this.prefs.view;
    const aspect = this.perspective.aspect;
    this.camera = view === 'iso' ? this.perspective : this.flat;
    if (view === 'iso') {
      const distance = reach / Math.sin(THREE.MathUtils.degToRad(this.perspective.fov / 2)) / Math.min(1, aspect);
      this.perspective.position.set(0.55, 0.65, 0.75).normalize().multiplyScalar(distance).add(target);
      this.perspective.near = Math.max(0.005, reach * 0.01);
      this.perspective.far = reach * 40;
      this.perspective.updateProjectionMatrix();
    } else {
      const width = view === 'side' ? size.z : size.x;
      const height = view === 'top' ? size.z : size.y;
      const half = Math.max(0.1, height / 2, width / 2 / aspect) * 1.15;
      Object.assign(this.flat, { left: -half * aspect, right: half * aspect, top: half, bottom: -half, zoom: 1, far: reach * 20 });
      const away = view === 'top' ? new THREE.Vector3(0, 1, 0.0001) : view === 'front' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      this.flat.position.copy(away).multiplyScalar(reach * 4).add(target);
      this.flat.updateProjectionMatrix();
    }
    this.orbit.object = this.camera;
    this.editor?.camera();
    this.orbit.enableRotate = view === 'iso';
    this.orbit.target.copy(target);
    this.orbit.update();
  }

  private cast(e: PointerEvent): THREE.Intersection | undefined {
    if (!this.built) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2);
    this.caster.setFromCamera(pointer, this.camera);
    const height = this.cutHeight();
    return this.caster.intersectObject(this.built.root, true)
      .find(hit => isMesh(hit.object) && shown(hit.object, this.content) && hit.point.y <= height);
  }

  private space(): string {
    return this.active?.room !== undefined && this.active.kind !== 'actor' ? 'oda yerel' : 'model yerel';
  }

  private hover(e: PointerEvent): void {
    if (e.buttons || this.measuring) return;
    const hit = this.cast(e);
    this.status.textContent = hit
      ? `${this.space()}: ${triple(hit.point)}`
      : 'Tıkla: parça seç · 1-4 görünüm · F ortala · T boyama · C tavan · M ölç';
  }

  private click(e: PointerEvent): void {
    const hit = this.cast(e);
    if (!this.measuring) {
      this.select(hit ? { object: hit.object, instance: hit.instanceId } : undefined);
      return;
    }
    if (!hit) return;
    if (this.points.length === 2) this.points = [];
    this.points.push(hit.point.clone());
    this.drawMarks();
    const [a, b] = this.points;
    this.status.textContent = b
      ? `Uzaklık ${num(a.distanceTo(b), 3)} m · yatay ${num(Math.hypot(b.x - a.x, b.z - a.z), 3)} m · dikey ${num(b.y - a.y, 3)} m`
      : `İlk nokta ${triple(a)} · ikinciye tıkla`;
  }

  private toggleMeasure(): void {
    this.measuring = !this.measuring;
    this.points = [];
    this.drawMarks();
    this.status.textContent = this.measuring ? 'Ölçmek için iki noktaya tıkla' : '';
    this.apply();
  }

  private drawMarks(): void {
    this.dirty = true;
    this.glow = this.glowBox = undefined;
    for (const node of this.marks.children) {
      if (node instanceof THREE.Box3Helper) node.dispose();
      if (node instanceof THREE.Line) {
        node.geometry.dispose();
        (node.material as THREE.Material).dispose();
      }
      if (node.userData.glow) ((node as THREE.Mesh).material as THREE.Material).dispose();
    }
    this.marks.clear();
    const top = { depthTest: false, transparent: true };
    if (this.points.length) {
      const points = this.points.length === 2 ? this.points : [this.points[0], this.points[0].clone().setY(this.points[0].y + 0.3)];
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: '#ffd166', ...top }));
      line.renderOrder = 10;
      this.marks.add(line);
    }
    const pick = this.picked;
    if (!pick) return;
    if (!isMesh(pick.object)) {
      this.marks.add(new THREE.Box3Helper(bounds(pick.object), '#ff5fa2'));
      return;
    }
    const mesh = pick.object;
    mesh.updateWorldMatrix(true, false);
    const glow = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ color: '#ff5fa2', opacity: 0.45, ...top, depthWrite: false }));
    glow.userData.glow = true;
    glow.renderOrder = 9;
    glow.matrixAutoUpdate = false;
    glow.matrix.copy(mesh.matrixWorld);
    if (mesh instanceof THREE.InstancedMesh && pick.instance !== undefined) {
      const local = new THREE.Matrix4();
      mesh.getMatrixAt(pick.instance, local);
      glow.matrix.multiply(local);
    }
    this.glow = glow;
    this.glowBox = new THREE.Box3Helper(meshBox(mesh, pick.instance), '#ff5fa2');
    this.marks.add(glow, this.glowBox);
  }

  private follow(): void {
    const mesh = this.picked?.object;
    if (!mesh || !isMesh(mesh) || !this.glow || !this.glowBox) return;
    mesh.updateWorldMatrix(true, false);
    this.glow.matrix.copy(mesh.matrixWorld);
    if (mesh instanceof THREE.InstancedMesh && this.picked!.instance !== undefined) {
      const local = new THREE.Matrix4();
      mesh.getMatrixAt(this.picked!.instance, local);
      this.glow.matrix.multiply(local);
    }
    this.glowBox.box.copy(meshBox(mesh, this.picked!.instance));
  }

  private select(pick: Pick | undefined): void {
    this.picked = pick;
    this.editor.select();
    if (pick) sessionStorage.setItem(PICK_KEY, JSON.stringify({ id: this.active?.id, path: this.trail(pick.object), instance: pick.instance }));
    this.drawMarks();
    this.partInfo.textContent = pick ? this.describe(pick) : 'Model üzerinde bir parçaya tıkla.';
    this.origins = [];
    this.sourceInfo.textContent = pick ? 'Aranıyor…' : '';
    if (!pick) return;
    void originsOf(pick.object, pick.instance).then(origins => {
      if (this.picked !== pick) return;
      this.origins = origins;
      this.editor.select(pick.object, pick.instance, origins, isMesh(pick.object) ? this.material(pick.object) : undefined);
      this.sourceInfo.textContent = origins.length ? '' : 'Bu parça için kayıt yok.';
      this.sourceInfo.append(...origins.map(o => {
        const row = button('', () => this.openInEditor(`${o.file}:${o.line}:${o.column}`), 'VS Code’da aç');
        row.append(element('strong', `${o.file}:${o.line}`), element('code', o.text));
        return row;
      }));
    });
  }

  private trail(node: THREE.Object3D): number[] {
    const path: number[] = [];
    for (let at = node; at !== this.built?.root && at.parent; at = at.parent) path.unshift(at.parent.children.indexOf(at));
    return path;
  }

  private restorePick(): void {
    const saved = JSON.parse(sessionStorage.getItem(PICK_KEY) ?? 'null');
    if (!saved || saved.id !== this.active?.id) return;
    let node: THREE.Object3D | undefined = this.built?.root;
    for (const i of saved.path) node = node?.children[i];
    if (node) this.select({ object: node, instance: saved.instance });
  }

  private openInEditor(file: string): void {
    void fetch('/__open-in-editor?file=' + encodeURIComponent(file));
  }

  private pickParent(): void {
    const parent = this.picked?.object.parent;
    if (parent && parent !== this.built?.root && parent !== this.content) this.select({ object: parent });
  }

  private hidePicked(): void {
    if (!this.picked) return;
    this.picked.object.userData.manualHidden = true;
    this.select(undefined);
    this.apply();
  }

  private isolate(): void {
    const keep = this.picked?.object;
    if (!keep) return;
    let at: THREE.Object3D = keep;
    while (at !== this.built?.root && at.parent) {
      for (const sibling of at.parent.children) if (sibling !== at) sibling.userData.manualHidden = true;
      at = at.parent;
    }
    this.apply();
    this.frameModel();
  }

  private path(object: THREE.Object3D): string {
    const names: string[] = [];
    for (let at: THREE.Object3D | null = object; at && at !== this.built?.root; at = at.parent) {
      const order = at.parent ? at.parent.children.indexOf(at) : 0;
      names.unshift(at.name || `${at.type}[${order}]`);
    }
    return names.join(' > ');
  }

  private material(mesh: THREE.Mesh): THREE.MeshStandardMaterial {
    return [this.originals.get(mesh) ?? mesh.material].flat()[0] as THREE.MeshStandardMaterial;
  }

  private describe(pick: Pick): string {
    const { object, instance } = pick;
    object.updateWorldMatrix(true, true);
    const box = isMesh(object) ? meshBox(object, instance) : bounds(object);
    const lines = [
      `Yol: ${this.path(object)}${instance === undefined ? '' : ` (örnek ${instance})`}`,
      `Merkez: ${triple(box.getCenter(new THREE.Vector3()))}`,
      `Alt / üst: ${num(box.min.y)} / ${num(box.max.y)}`,
      `Boyut: ${box.getSize(new THREE.Vector3()).toArray().map(v => num(v)).join(' × ')} m`,
    ];
    if (!isMesh(object)) return [...lines, `Alt nesne: ${object.children.length}`].join('\n');
    const values = Object.entries(paramsOf(object)).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k} ${num(v as number, 4)}`);
    lines.push(`Geometri: ${object.geometry.type}${values.length ? ` (${values.join(', ')})` : ''}`);
    const material = this.material(object);
    lines.push(`Malzeme: ${material.type}${material.color ? ` #${material.color.getHexString()}` : ''}`);
    if (material.roughness !== undefined) {
      lines.push(`Pürüz ${num(material.roughness)} · metal ${num(material.metalness)} · ışıma ${num(material.emissiveIntensity)}`);
    }
    if (material.transparent) lines.push(`Saydamlık ${num(material.opacity)}`);
    return lines.join('\n');
  }

  private showStats(): void {
    if (!this.built) return;
    const root = this.built.root;
    const cost = measureModel([root], this.originals);
    const size = bounds(root).getSize(new THREE.Vector3()).toArray().map(v => num(v)).join(' × ');
    const table = element('dl');
    for (const [name, value] of [
      ['Boyut (m)', size], ['Üçgen', cost.triangles.toLocaleString('tr')], ['Mesh', cost.meshes], ['Çizim (yaklaşık)', cost.draws],
      ['Geometri', cost.geometries], ['Malzeme', cost.materials], ['İkiz malzeme', cost.twins], ['Saydam', cost.clear], ['Nokta ışığı', cost.lights],
    ] as const) table.append(element('dt', name), element('dd', String(value)));
    const warnings = element('ul');
    if (this.active?.kind === 'room') {
      const reach = this.world.radius + CONFIG.world.wallThickness;
      const middle = new THREE.Vector3();
      let outside = 0, sunk = 0;
      root.children[1]?.traverse(node => {
        if (!isMesh(node) || node instanceof THREE.InstancedMesh || !shown(node, root)) return;
        const part = meshBox(node);
        part.getCenter(middle);
        if (Math.hypot(middle.x, middle.z) > reach) outside++;
        if (part.max.y < -CONFIG.world.floorThickness) sunk++;
      });
      if (outside) warnings.append(element('li', `${outside} oda parçasının merkezi hex dışında`));
      if (sunk) warnings.append(element('li', `${sunk} oda parçası tamamen zeminin altında`));
      if (cost.twins > 8) warnings.append(element('li', `${cost.twins} malzeme birebir aynı; ortaklaştırılabilir`));
    }
    this.stats.replaceChildren(element('h3', 'Bütçe'), table, warnings);
  }

  private report(): string {
    const model = this.active;
    return [
      'Hexplan model raporu',
      `Model: ${this.heading.textContent} (${model ? KINDS[model.kind] : ''})`,
      `Koordinat: ${this.space()}, y yukarı, metre`,
      this.picked ? this.describe(this.picked) : 'Parça seçilmedi.',
      this.origins.length ? `Oluşturulduğu yer:\n${this.origins.map(o => `${o.file}:${o.line}  ${o.text}`).join('\n')}` : '',
      this.points.length ? `İşaretlenen noktalar: ${this.points.map(triple).join(' | ')}` : '',
      this.note.value.trim() ? `İstek: ${this.note.value.trim()}` : '',
    ].filter(Boolean).join('\n');
  }

  private copyReport(): void {
    const text = this.report();
    void navigator.clipboard.writeText(text).catch(() => {
      const area = element('textarea');
      area.value = text;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      if (!ok) throw new Error('copy');
    }).then(
      () => { this.status.textContent = 'Rapor panoya kopyalandı.'; },
      () => { this.status.textContent = 'Panoya yazılamadı.'; },
    );
  }

  private snapshot(): HTMLCanvasElement {
    this.renderer.render(this.scene, this.camera);
    const source = this.renderer.domElement;
    const canvas = element('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source, 0, 0);
    const size = Math.max(14, Math.round(canvas.width / 55));
    ctx.font = `600 ${size}px system-ui`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#ffffff';
    const label = `${this.heading.textContent} · ${VIEWS[this.prefs.view]}`;
    ctx.strokeText(label, size, size * 1.6);
    ctx.fillText(label, size, size * 1.6);
    return canvas;
  }

  private sheet(): HTMLCanvasElement {
    const before = this.prefs.view;
    const eye = this.camera.position.clone();
    const target = this.orbit.target.clone();
    const zoom = this.camera.zoom;
    const shots = (Object.keys(VIEWS) as ViewName[]).map(view => {
      this.prefs.view = view;
      this.applyVisibility();
      this.frameModel();
      return this.snapshot();
    });
    this.prefs.view = before;
    this.applyVisibility();
    this.frameModel();
    this.camera.position.copy(eye);
    this.camera.zoom = zoom;
    this.camera.updateProjectionMatrix();
    this.orbit.target.copy(target);
    this.orbit.update();
    const canvas = element('canvas');
    const { width, height } = shots[0];
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d')!;
    shots.forEach((shot, i) => ctx.drawImage(shot, (i % 2) * width, Math.floor(i / 2) * height));
    ctx.fillStyle = '#4d7288';
    ctx.fillRect(width - 1, 0, 2, canvas.height);
    ctx.fillRect(0, height - 1, canvas.width, 2);
    return canvas;
  }

  private async save(canvas: HTMLCanvasElement, suffix: string): Promise<void> {
    const name = `${(this.heading.textContent ?? 'model').replace(/[^\p{L}\p{N}]+/gu, '-')}-${suffix}.png`;
    const body = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve));
    const response = await fetch('/__hexplan/shot?ad=' + encodeURIComponent(name), { method: 'POST', headers: { 'x-hexplan-dev': '1' }, body });
    this.status.textContent = response.ok ? `Kaydedildi: dev/model/shots/${name}` : 'Görsel kaydedilemedi.';
    if (response.ok) this.openInEditor('dev/model/shots/' + name);
  }

  private copyImage(): void {
    const canvas = this.snapshot();
    const blob = new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('png'))));
    Promise.resolve()
      .then(() => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]))
      .then(
        () => { this.status.textContent = 'Görsel panoya kopyalandı.'; },
        () => this.save(canvas, this.prefs.view),
      );
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.viewport;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / h;
    this.perspective.updateProjectionMatrix();
    this.flat.left = -this.flat.top * w / h;
    this.flat.right = this.flat.top * w / h;
    this.flat.updateProjectionMatrix();
    this.dirty = true;
  }

  private draw = (): void => {
    requestAnimationFrame(this.draw);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.pointer) {
      this.hover(this.pointer);
      this.pointer = undefined;
    }
    if (!this.paused && this.built?.update) {
      this.built.update(dt * this.speed);
      this.follow();
      this.dirty = true;
    }
    if (!this.orbit.update() && !this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };

  private hp = 0;
  private rebuilding = false;

  private async rebuildLive(): Promise<void> {
    if (this.rebuilding || !this.active) return;
    this.rebuilding = true;
    this.hp += 1;
    const model = this.active;
    const hp = this.hp;
    const prevCamPos = this.camera.position.clone();
    const prevTarget = this.orbit.target.clone();
    const prevZoom = this.camera.zoom;
    const pickedPath = this.picked ? this.trail(this.picked.object) : null;
    const pickedInstance = this.picked?.instance;
    try {
      let next: Built | undefined;
      if (model.kind === 'room' && model.room !== undefined) {
        const roomId = model.room;
        const mod = await import(/* @vite-ignore */ '/Src/Rooms/RoomCore.ts?hp=' + hp);
        const tempScene = new THREE.Scene();
        const liveBuilder = new mod.RoomBuilder(tempScene, this.world) as RoomBuilder;
        liveBuilder.build();
        next = { root: new THREE.Group() };
        const roots = liveBuilder.roomRoots(roomId);
        roots.forEach(node => {
          node.updateWorldMatrix(true, true);
          const copy = clone(node);
          linkClone(node, copy);
          copy.visible = true;
          copy.matrixAutoUpdate = false;
          const origin = this.world.rooms[roomId].center;
          const shift = new THREE.Matrix4().makeTranslation(-origin.x, 0, -origin.z);
          copy.matrix.multiplyMatrices(shift, node.matrixWorld);
          next!.root.add(copy);
        });
      } else if (model.kind === 'item' && model.id.startsWith('item:')) {
        const itemId = model.id.slice(5) as ItemId;
        const mod = await import(/* @vite-ignore */ '/Src/Player/Inventory.ts?hp=' + hp);
        const item = mod.createItemModel(itemId) as THREE.Group;
        const root = new THREE.Group();
        root.add(item);
        next = { root };
      } else if (model.id === 'player') {
        const mod = await import(/* @vite-ignore */ '/Src/Player/Character.ts?hp=' + hp);
        const cm = new mod.CharacterModel({ body: CONFIG.player.bodyColor, accent: CONFIG.player.accentColor, visor: CONFIG.player.visorColor });
        cm.setBoots(false);
        const root = new THREE.Group();
        root.add(cm.root);
        cm.update(0, { speed: 0, turnRate: 0, sprinting: false });
        next = { root, dispose: () => cm.dispose() };
      } else if (model.id === 'keeper') {
        const [coreMod, keeperMod] = await Promise.all([
          import(/* @vite-ignore */ '/Src/Rooms/RoomCore.ts?hp=' + hp),
          import(/* @vite-ignore */ '/Src/Player/Keeper.ts?hp=' + hp),
        ]);
        const kit = coreMod.createRoomKit(this.world.rooms[20], this.world.radius, 'viewer-keeper');
        const keeper = keeperMod.createKeeper(kit.keep);
        const root = new THREE.Group();
        root.add(keeper.root);
        next = { root, dispose: () => kit.dispose() };
      } else {
        next = model.build();
      }
      if (!next) return;
      this.built?.dispose?.();
      this.content.clear();
      this.originals.clear();
      this.points = [];
      this.built = next;
      this.content.add(next.root);
      rememberBuilt(next.root);
      this.box = bounds(next.root);
      this.applyVisibility();
      this.applyPaint();
      this.applyLight();
      this.applyGuides();
      this.applyCut();
      this.camera.position.copy(prevCamPos);
      this.orbit.target.copy(prevTarget);
      this.camera.zoom = prevZoom;
      this.camera.updateProjectionMatrix();
      this.orbit.update();
      this.editor.camera();
      if (pickedPath) {
        let node: THREE.Object3D | undefined = next.root;
        for (const i of pickedPath) node = node?.children[i];
        if (node) await this.select({ object: node, instance: pickedInstance });
        else this.select(undefined);
      } else {
        this.select(undefined);
      }
      this.dirty = true;
      this.status.textContent = 'Önizleme güncellendi.';
    } catch (error: any) {
      console.error(error);
      this.status.textContent = 'Canlı yeniden kurulum başarısız: ' + (error?.message ?? String(error));
    } finally {
      this.rebuilding = false;
    }
  }
}

trackOrigins();
loadGame().then(() => {
  const world = buildWorldState();
  const scene = new THREE.Scene();
  const builder = new RoomBuilder(scene, world);
  builder.build();
  const viewer = new ModelViewer(world, builder, scene);
  if (!viewer) throw new Error('İzleyici açılamadı.');
}).catch(error => {
  console.error(error);
  document.body.textContent = 'Model izleyici açılamadı: ' + error.message + ' ';
  const reset = document.createElement('button');
  reset.textContent = 'Taslağı geri al';
  reset.onclick = () => void fetch('/__hexplan/code', { method: 'POST', headers: { 'x-hexplan-dev': '1' }, body: JSON.stringify({ action: 'discard', file: 'Src/Rooms/RoomCore.ts' }) }).then(() => location.reload());
  document.body.append(reset);
});
