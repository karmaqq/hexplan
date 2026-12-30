import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { App } from '../../Src/Core/App';
import { CONFIG, type ItemId } from '../../Src/Core/World';
import { CharacterModel, type CharacterMotion, type Gesture } from '../../Src/Player/Character';
import { createItemModel } from '../../Src/Player/ItemModels';
import { NAMES } from '../../Src/Player/Inventory';
import { createKeeper, type KeeperPose } from '../../Src/Rooms/Room20';
import { createRoomKit } from '../../Src/Rooms/RoomKit';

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

export const VIEWER_OPEN_KEY = 'hexplan-viewer-open';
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
const sources = import.meta.glob<string>('./{Core,Player,Rooms,Story}/*.ts', { query: '?raw', import: 'default' });

function roomFile(id: number): string {
  const shared: Array<[string, number[]]> = [
    ['Room08_12_14_18', [8, 12, 14, 18]], ['Room13_23', [13, 23]], ['Room24_25', [24, 25]],
    ['Room30_31_32_33', [30, 31, 32, 33]], ['Room15_16_17_26_28_34_35_36', [15, 16, 17, 26, 28, 34, 35, 36]],
  ];
  return `Rooms/${shared.find(([, ids]) => ids.includes(id))?.[0] ?? 'Room' + String(id).padStart(2, '0')}.ts`;
}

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

function choice<T extends string>(labels: Record<T, string>, label: string, run: (value: T) => void): HTMLSelectElement {
  const node = element('select');
  node.setAttribute('aria-label', label);
  node.title = label;
  for (const [value, name] of Object.entries(labels) as Array<[T, string]>) node.add(new Option(name, value));
  node.onchange = () => run(node.value as T);
  return node;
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

function measureModel(roots: THREE.Object3D[]) {
  const geometries = new Set<string>();
  const materials = new Map<string, THREE.Material>();
  let triangles = 0, meshes = 0, draws = 0, lights = 0;
  for (const root of roots) {
    root.traverse(node => {
      if (node instanceof THREE.Light) lights++;
      if (!isMesh(node) || node.userData.skyDome || node.userData.localOnly) return;
      const count = node.geometry.index?.count ?? node.geometry.getAttribute('position')?.count ?? 0;
      triangles += (count / 3) * (node instanceof THREE.InstancedMesh ? node.count : 1);
      meshes++;
      draws += [node.material].flat().length;
      geometries.add(node.geometry.uuid);
      for (const material of [node.material].flat()) materials.set(material.uuid, material);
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

export class ModelViewer {
  private readonly dialog = element('dialog', '', 'model-viewer');
  private readonly search = element('input');
  private readonly category = choice({ '': 'Tüm modeller', ...KINDS }, 'Model türü', () => this.showList());
  private readonly sorting = choice({ name: 'Sıra: oda', triangles: 'Sıra: üçgen', draws: 'Sıra: çizim' }, 'Sıralama', v => this.setPref('sort', v));
  private readonly list = element('div', '', 'mv-list');
  private readonly heading = element('h2');
  private readonly viewport = element('div', '', 'mv-viewport');
  private readonly status = element('div', '', 'mv-status');
  private readonly stats = element('div', '', 'mv-block');
  private readonly partInfo = element('pre');
  private readonly sourceInfo = element('pre');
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
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true });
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
  private frame = 0;

  constructor(private readonly app: App, private readonly goTo: (room: number) => void) {
    try { Object.assign(this.prefs, JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}')); }
    catch { console.warn('Model izleyici tercihleri okunamadı.'); }
    this.layout();
    this.scene.add(this.content, this.marks, this.guides, this.lamps);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.orbit.enableDamping = true;
    this.orbit.autoRotateSpeed = 2;
    this.bind();
  }

  show(): void {
    if (this.dialog.open) return;
    this.dialog.showModal();
    try { sessionStorage.setItem(VIEWER_OPEN_KEY, '1'); }
    catch { console.warn('İzleyici durumu saklanamadı.'); }
    this.refresh();
    this.resize();
    this.clock.getDelta();
    this.draw();
  }

  private layout(): void {
    this.dialog.setAttribute('aria-label', 'Model izleyici');
    this.dialog.dataset.localOnly = '';
    const left = element('aside', '', 'mv-left');
    this.search.type = 'search';
    this.search.placeholder = 'Model veya oda ara';
    this.search.setAttribute('aria-label', this.search.placeholder);
    this.sorting.value = this.prefs.sort;
    left.append(element('h1', 'Model izleyici'), this.search, this.category, this.sorting, this.list);

    const main = element('section');
    const head = element('header');
    head.append(this.heading,
      button('Oyunda git', () => this.visit(), 'Bu odaya ışınlan ve izleyiciyi kapat'),
      button('Yenile', () => this.refresh()),
      button('Kapat', () => this.dialog.close()));
    const tools = element('div', '', 'mv-tools');
    const view = choice(VIEWS, 'Görünüm (1-4)', v => this.setView(v));
    const paint = choice(PAINTS, 'Boyama (T)', v => this.setPref('paint', v));
    const light = choice(LIGHTS, 'Işık', v => this.setPref('light', v));
    view.value = this.prefs.view;
    view.dataset.pref = 'view';
    paint.value = this.prefs.paint;
    paint.dataset.pref = 'paint';
    light.value = this.prefs.light;
    tools.append(view, paint, light);
    for (const [key, name, hint] of [
      ['ceiling', 'Tavan', 'C'], ['grid', 'Izgara 1 m', 'G'], ['scale', 'Boy ölçeği', 'B'],
      ['box', 'Sınır kutusu', 'K'], ['hidden', 'Gizliler', 'Oyunun sakladığı parçaları da göster'], ['spin', 'Döndür', 'R'],
    ] as const) {
      const node = button(name, () => this.setPref(key, !this.prefs[key]), hint);
      this.toggles.set(key, node);
      tools.append(node);
    }
    const measure = button('Ölç', () => this.toggleMeasure(), 'M: iki noktaya tıkla');
    this.toggles.set('measure', measure);
    Object.assign(this.cut, { type: 'range', min: '0', max: '1000', title: 'Yatay kesit' });
    this.cut.value = '1000';
    this.cut.setAttribute('aria-label', 'Yatay kesit');
    tools.append(measure, element('span', 'Kesit'), this.cut,
      button('PNG', () => this.savePng(), 'Bu görünümü indir'),
      button('4 görünüm', () => this.saveSheet(), 'Serbest, üst, ön ve yan tek görselde'),
      button('Görseli kopyala', () => this.copyImage()));
    main.append(head, tools, this.viewport, this.status);

    const right = element('aside', '', 'mv-right');
    const part = element('div', '', 'mv-block');
    const actions = element('div', '', 'mv-row');
    actions.append(
      button('Üst grup', () => this.pickParent(), '↑'),
      button('Yalnız bu', () => this.isolate(), 'I'),
      button('Gizle', () => this.hidePicked(), 'H'),
      button('Hepsi', () => this.load(), 'A'));
    this.note.placeholder = 'Ne yanlış, ne istiyorsun? (rapora eklenir)';
    this.note.rows = 3;
    this.note.setAttribute('aria-label', 'Rapor notu');
    part.append(element('h3', 'Seçili parça'), this.partInfo, actions,
      element('h3', 'Koddaki aday satırlar'), this.sourceInfo, this.note,
      button('Raporu kopyala', () => this.copyReport(), 'Yapay zekâya yapıştırılacak metin'));
    right.append(part, this.animation, this.stats);
    this.dialog.append(left, main, right);
    this.viewport.append(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;
    document.body.append(this.dialog, this.styles());
  }

  private bind(): void {
    const canvas = this.renderer.domElement;
    let down = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY };
      canvas.focus();
    });
    canvas.addEventListener('pointerup', e => {
      if (e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) this.click(e);
    });
    canvas.addEventListener('pointermove', e => this.hover(e));
    this.search.oninput = () => this.showList();
    this.cut.oninput = () => this.applyCut();
    this.dialog.addEventListener('close', () => {
      cancelAnimationFrame(this.frame);
      try { sessionStorage.removeItem(VIEWER_OPEN_KEY); }
      catch { console.warn('İzleyici durumu silinemedi.'); }
    });
    this.dialog.addEventListener('keydown', e => this.key(e));
    new ResizeObserver(() => this.resize()).observe(this.viewport);
  }

  private key(e: KeyboardEvent): void {
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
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
    else return;
    e.preventDefault();
  }

  private models(): Model[] {
    const models: Model[] = [];
    const taken = new Set<THREE.Object3D>();
    const usable = (node: THREE.Object3D) => !node.userData.localOnly && !!node.getObjectByProperty('isMesh', true);
    const human = (text: string) => text.replace(/[-_]+/g, ' ').trim();
    for (const room of this.app.world.rooms) {
      const nodes = this.app.roomBuilder.roomRoots(room.id);
      nodes.forEach(node => taken.add(node));
      const shell = ['Rooms/RoomBuilder.ts', 'Rooms/RoomArchitecture.ts', 'Rooms/RoomFloor.ts'];
      const own = [roomFile(room.id), 'Rooms/RoomShell.ts', 'Rooms/RoomKit.ts'];
      models.push({
        id: 'room:' + room.id, kind: 'room', title: room.label, room: room.id, live: nodes,
        build: () => this.copy(nodes, room.id, [shell, own]),
      });
      nodes.slice(1).flatMap(node => node.children).filter(node => node instanceof THREE.Group && usable(node)).forEach((group, i) => {
        models.push({
          id: `object:${room.id}:${i}`, kind: 'object', title: human(group.name) || `Grup ${i + 1}`, room: room.id, live: [group],
          build: () => this.copy([group], room.id, [own]),
        });
      });
    }
    this.app.scene.children.forEach((node, i) => {
      if (!(node instanceof THREE.Group) || !node.name || node === this.app.player.group || taken.has(node) || !usable(node)) return;
      models.push({
        id: 'scene:' + i, kind: 'object', title: human(node.name), live: [node],
        build: () => this.copy([node], undefined, [['Core/Doors.ts', 'Core/Route.ts']]),
      });
    });
    models.push({ id: 'player', kind: 'actor', title: 'Oyuncu robotu', live: [this.app.player.body], build: () => this.robot() });
    const sample = this.keeper();
    models.push({ id: 'keeper', kind: 'actor', title: 'Kör bekçi', room: 20, live: [sample.root], build: () => this.keeper() });
    sample.dispose?.();
    for (const id of Object.keys(NAMES) as ItemId[]) {
      models.push({
        id: 'item:' + id, kind: 'item', title: NAMES[id], live: [createItemModel(id)],
        build: () => {
          const root = new THREE.Group();
          const item = createItemModel(id);
          item.userData.sources = ['Player/ItemModels.ts', 'Player/Prism.ts'];
          root.add(item);
          return { root };
        },
      });
    }
    return models;
  }

  private copy(nodes: THREE.Object3D[], room: number | undefined, files: string[][]): Built {
    const root = new THREE.Group();
    const origin = room === undefined ? undefined : this.app.world.rooms[room].center;
    const shift = new THREE.Matrix4().makeTranslation(-(origin?.x ?? 0), 0, -(origin?.z ?? 0));
    nodes.forEach((node, i) => {
      node.updateWorldMatrix(true, true);
      const copy = clone(node);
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
      copy.userData.sources = files[i];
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
    const hold = choice({ '': 'Eller boş', lamp: 'Fener', carry: 'Kucakta', small: 'Küçük eşya' }, 'Elde tutuş', value => {
      motion.hold = value || null;
    });
    const gestures = element('div', '', 'mv-gestures');
    for (const [name, label] of Object.entries(GESTURES) as Array<[Gesture, string]>) {
      gestures.append(button(label, () => model.play(name), name));
    }
    panel.append(hold, gestures);
    const root = new THREE.Group();
    model.root.userData.sources = ['Player/Character.ts'];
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
    const kit = createRoomKit(this.app.world.rooms[20], this.app.world.radius, 'viewer-keeper');
    const keeper = createKeeper(kit);
    const root = new THREE.Group();
    keeper.root.userData.sources = ['Rooms/Room20.ts', 'Rooms/RoomKit.ts'];
    root.add(keeper.root);
    const pose: KeeperPose = { speed: 0, alert: 0, sniff: 0, maul: 0 };
    const panel = element('div');
    for (const [key, name, max] of [['speed', 'Hız', 4], ['alert', 'Tetikte', 1], ['sniff', 'Koklama', 1], ['maul', 'Saldırı', 1]] as const) {
      panel.append(slider(name, 0, max, 0.05, 0, value => { pose[key] = value; }));
    }
    keeper.update(0, pose);
    return { root, controls: panel, update: dt => keeper.update(dt, pose), dispose: () => kit.dispose() };
  }

  private refresh(): void {
    this.index = this.models();
    const wanted = this.prefs.id || 'room:' + this.app.player.currentRoomId;
    this.active = this.index.find(model => model.id === wanted) ?? this.index[0];
    this.showList();
    this.load();
  }

  private showList(): void {
    const query = this.search.value.toLocaleLowerCase('tr');
    const category = this.category.value;
    const sort = this.prefs.sort;
    const rows = this.index.filter(model => {
      const line = `${model.title} ${model.room ?? ''} ${this.app.world.rooms[model.room ?? -1]?.label ?? ''}`;
      return line.toLocaleLowerCase('tr').includes(query) && (!category || category === model.kind);
    }).map(model => ({ model, cost: measureModel(model.live) }));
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
    if (this.built.controls) this.animation.append(element('h3', 'Hareket'), this.timeControls(), this.built.controls);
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
    const select = this.dialog.querySelector<HTMLSelectElement>(`select[data-pref="${key}"]`);
    if (select) select.value = String(value);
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
    });
  }

  private applyLight(): void {
    const world = CONFIG.world;
    const mode = this.prefs.light;
    this.lamps.clear();
    this.renderer.toneMappingExposure = mode === 'game' ? CONFIG.render.exposure : 1;
    this.scene.background = new THREE.Color(mode === 'studio' ? '#101820' : mode === 'game' ? world.background : '#04060a');
    this.built?.root.traverse(node => {
      if (node instanceof THREE.PointLight) node.visible = mode !== 'studio';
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
    const box = bounds(this.built.root);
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
    const box = bounds(this.built.root);
    return THREE.MathUtils.lerp(box.min.y, box.max.y, Number(this.cut.value) / 1000);
  }

  private applyCut(): void {
    const height = this.cutHeight();
    this.renderer.clippingPlanes = Number.isFinite(height) ? [new THREE.Plane(new THREE.Vector3(0, -1, 0), height)] : [];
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
    this.marks.add(glow, new THREE.Box3Helper(meshBox(mesh, pick.instance), '#ff5fa2'));
  }

  private select(pick: Pick | undefined): void {
    this.picked = pick;
    this.drawMarks();
    this.partInfo.textContent = pick ? this.describe(pick) : 'Model üzerinde bir parçaya tıkla.';
    this.sourceInfo.textContent = pick ? 'Aranıyor…' : '';
    if (!pick) return;
    void this.locate(pick).then(lines => {
      if (this.picked === pick) this.sourceInfo.textContent = lines.join('\n') || 'Eşleşen satır bulunamadı.';
    });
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

  private files(object: THREE.Object3D): string[] {
    for (let at: THREE.Object3D | null = object; at; at = at.parent) if (at.userData.sources) return at.userData.sources as string[];
    return [];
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

  private async locate({ object }: Pick): Promise<string[]> {
    if (!isMesh(object)) return this.files(object).map(file => 'Src/' + file);
    const { color: tint } = this.material(object);
    const color = tint ? `#${tint.getHexString()}` : '';
    const numbers = new Set([...Object.values(paramsOf(object)), ...object.position.toArray()]
      .filter((v): v is number => typeof v === 'number' && ![0, 1, 2].includes(Math.abs(v)) && Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6)
      .map(v => String(Math.abs(Number(v.toFixed(3))))));
    const patterns = [...numbers].map(n => new RegExp(`(?<![\\w.])${n.replace(/^0\./, '0?\\.').replace(/(?<!\?\\)\./, '\\.')}(?![\\w.])`));
    const found: Array<{ score: number; text: string }> = [];
    for (const [order, file] of this.files(object).entries()) {
      const load = sources['./' + file];
      if (!load) continue;
      const lines = (await load()).split('\n');
      const declared: RegExp[] = [];
      for (const line of lines) {
        const name = color && line.toLowerCase().includes(color) ? line.match(/(?:const|let)\s+(\w+)\s*=/)?.[1] : undefined;
        if (name) declared.push(new RegExp(`\\b${name}\\b`));
      }
      lines.forEach((line, i) => {
        const literal = !!color && line.toLowerCase().includes(color);
        const hits = patterns.filter(p => p.test(line)).length;
        const used = declared.some(p => p.test(line));
        const score = hits * 3 + (used ? 3 : 0) + (literal ? 4 : 0);
        if (score >= 4) found.push({ score: score - order, text: `${file}:${i + 1}  ${line.trim().slice(0, 90)}` });
      });
    }
    return found.sort((a, b) => b.score - a.score).slice(0, 5).map(entry => entry.text);
  }

  private showStats(): void {
    if (!this.built) return;
    const root = this.built.root;
    const cost = measureModel([root]);
    const size = bounds(root).getSize(new THREE.Vector3()).toArray().map(v => num(v)).join(' × ');
    const table = element('dl');
    for (const [name, value] of [
      ['Boyut (m)', size], ['Üçgen', cost.triangles.toLocaleString('tr')], ['Mesh', cost.meshes], ['Çizim (yaklaşık)', cost.draws],
      ['Geometri', cost.geometries], ['Malzeme', cost.materials], ['İkiz malzeme', cost.twins], ['Saydam', cost.clear], ['Nokta ışığı', cost.lights],
    ] as const) table.append(element('dt', name), element('dd', String(value)));
    const warnings = element('ul');
    if (this.active?.kind === 'room') {
      const reach = this.app.world.radius + CONFIG.world.wallThickness;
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
      this.picked && this.sourceInfo.textContent ? `Aday satırlar (tahmin, doğrula):\n${this.sourceInfo.textContent}` : '',
      this.points.length ? `İşaretlenen noktalar: ${this.points.map(triple).join(' | ')}` : '',
      this.note.value.trim() ? `İstek: ${this.note.value.trim()}` : '',
    ].filter(Boolean).join('\n');
  }

  private copyReport(): void {
    navigator.clipboard.writeText(this.report()).then(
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

  private download(canvas: HTMLCanvasElement, suffix: string): void {
    const link = element('a');
    link.download = `${(this.heading.textContent ?? 'model').replace(/[^\p{L}\p{N}]+/gu, '-')}${suffix}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  private savePng(): void {
    this.download(this.snapshot(), '-' + this.prefs.view);
  }

  private saveSheet(): void {
    this.download(this.sheet(), '-4-gorunum');
  }

  private copyImage(): void {
    const canvas = this.snapshot();
    const blob = new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('png'))));
    Promise.resolve()
      .then(() => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]))
      .then(
        () => { this.status.textContent = 'Görsel panoya kopyalandı.'; },
        () => { this.status.textContent = 'Görsel kopyalanamadı; PNG ile indir.'; },
      );
  }

  private visit(): void {
    const room = this.active?.room;
    if (room === undefined) {
      this.status.textContent = 'Bu modelin bağlı olduğu bir oda yok.';
      return;
    }
    this.dialog.close();
    this.goTo(room);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.viewport;
    if (!w || !h || !this.dialog.open) return;
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / h;
    this.perspective.updateProjectionMatrix();
    this.frameModel();
  }

  private draw = (): void => {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.paused && this.built?.update) {
      this.built.update(dt * this.speed);
      if (this.picked) this.drawMarks();
    }
    this.orbit.update();
    this.renderer.render(this.scene, this.camera);
    this.frame = requestAnimationFrame(this.draw);
  };

  private styles(): HTMLStyleElement {
    const css = element('style');
    css.textContent = `
      .model-viewer{width:98vw;height:95vh;max-width:98vw;max-height:95vh;padding:0;border:1px solid #425568;border-radius:12px;background:#13202b;color:#e8f1f7;font:13px system-ui;overflow:hidden}
      .model-viewer[open]{display:grid;grid-template-columns:minmax(180px,250px) minmax(0,1fr) minmax(220px,320px);grid-template-rows:100%}
      .model-viewer::backdrop{background:#070c13dd}
      .model-viewer h1,.model-viewer h2{font-size:16px;margin:0}
      .model-viewer h3{font-size:12px;margin:6px 0;color:#8fe3ea;text-transform:uppercase}
      .model-viewer button,.model-viewer input[type=search],.model-viewer select,.model-viewer textarea{font:inherit;color:inherit;background:#192b3a;border:1px solid #405669;border-radius:6px;padding:5px 8px}
      .model-viewer button:hover,.model-viewer button[aria-pressed=true]{background:#1d5263;border-color:#65c4cf}
      .mv-left{min-height:0;display:flex;flex-direction:column;gap:8px;padding:12px;border-right:1px solid #354759}
      .mv-list{flex:1;min-height:0;display:flex;flex-direction:column;gap:4px;overflow:auto}
      .mv-list button{flex:none;text-align:left;display:grid;gap:2px}
      .mv-list small{color:#abc1ce;font-size:11px}
      .model-viewer section{min-width:0;min-height:0;display:flex;flex-direction:column}
      .model-viewer header,.mv-tools,.mv-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
      .model-viewer header{padding:10px 12px}
      .model-viewer header h2{margin-right:auto}
      .mv-tools{padding:0 12px 10px}
      .mv-tools input[type=range]{width:110px}
      .mv-viewport{flex:1;min-height:0;position:relative;overflow:hidden}
      .mv-viewport canvas{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;outline:none;cursor:default}
      .mv-status{padding:6px 12px;min-height:18px;font:12px ui-monospace,Consolas,monospace;color:#cfe8f2}
      .mv-right{min-height:0;overflow:auto;padding:8px 12px;border-left:1px solid #354759}
      .mv-block{display:flex;flex-direction:column;gap:6px;margin-bottom:12px}
      .mv-block:empty{display:none}
      .mv-block pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font:11px/1.5 ui-monospace,Consolas,monospace;user-select:text}
      .mv-block textarea{resize:vertical}
      .mv-slider{display:grid;grid-template-columns:74px 1fr 34px;align-items:center;gap:6px;margin:3px 0}
      .mv-slider input{width:100%;min-width:0}
      .mv-check{display:inline-flex;gap:4px;margin:3px 10px 3px 0}
      .mv-gestures{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:6px}
      .model-viewer dl{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:0}
      .model-viewer dd{margin:0;text-align:right}
      .model-viewer ul{margin:0;padding-left:18px;color:#ffcf83}
      @media (max-width:860px){.model-viewer[open]{grid-template-columns:1fr;grid-template-rows:30% 70% auto;overflow:auto}}
    `;
    return css;
  }
}
