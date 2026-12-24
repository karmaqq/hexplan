import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type PlayerController } from './PlayerController';
import { type WorldState } from '../core/world';
import { createHandLamp } from './character';
import { game, type ItemId, type Spawn } from '../core/GameState';
import { POOL_ROOMS } from '../core/world';
import { poolStones } from '../rooms/room13_23Piranha';

export type { ItemId };

/* ═════════ itemModels ═════════ */

type V = [number, number, number];

const cache = new Map<ItemId, THREE.Group>();

/** Her çağrı kopya döndürür; geometri ve malzemeler paylaşılır. +Z ileri. */
export function createItemModel(id: ItemId): THREE.Group {
  let base = cache.get(id);
  if (!base) cache.set(id, (base = build(id)));
  return base.clone();
}

function build(id: ItemId): THREE.Group {
  const g = new THREE.Group();
  const mat = (color: string, metalness = 0.1, roughness = 0.6, glow = 0.06) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive: color, emissiveIntensity: glow });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: V = [0, 0, 0], r: V = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    mesh.castShadow = true;
    g.add(mesh);
  };
  const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.25);
  const rod = (r1: number, r2: number, l: number, seg = 16) =>
    new THREE.CylinderGeometry(r1, r2, l, seg).rotateX(Math.PI / 2);
  const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 28, arc);

  const steel = mat('#aab6c4', 0.85, 0.3);
  const dark = mat('#252c38', 0.6, 0.45);
  const wood = mat('#8a6240', 0, 0.9);
  const rope = mat('#c9b37e', 0, 1);
  const brass = mat('#c69738', 0.8, 0.35);

  switch (id) {
    case 'uvLamp':
      add(rod(0.035, 0.035, 0.19), dark);
      for (const z of [-0.06, -0.035, -0.01]) add(ring(0.037, 0.005), steel, [0, 0, z]);
      add(rod(0.058, 0.037, 0.06), steel, [0, 0, 0.12]);
      add(rod(0.047, 0.047, 0.008), mat('#8f4dff', 0, 0.2, 2), [0, 0, 0.153]);
      add(box(0.02, 0.012, 0.035), mat('#ff5d5d'), [0, 0.04, 0.03]);
      break;
    case 'headset':
      add(ring(0.12, 0.016, Math.PI), dark);
      add(ring(0.105, 0.012, Math.PI * 0.6), mat('#39424f'), [0, 0, 0], [0, 0, Math.PI * 0.2]);
      for (const s of [-1, 1]) {
        add(rod(0.058, 0.058, 0.04), dark, [s * 0.125, -0.025, 0], [0, Math.PI / 2, 0]);
        add(ring(0.044, 0.016), mat('#4a3b35', 0, 1), [s * 0.1, -0.025, 0], [0, Math.PI / 2, 0]);
        add(ring(0.032, 0.005), mat('#7dffea', 0, 0.3, 1.2), [s * 0.147, -0.025, 0], [0, Math.PI / 2, 0]);
      }
      break;
    case 'wood':
      for (const [x, y] of [[-0.055, 0], [0.055, 0], [0, 0.085]]) {
        add(rod(0.05, 0.05, 0.44, 10), wood, [x, y, 0]);
        for (const z of [-0.222, 0.222]) add(rod(0.038, 0.038, 0.006, 10), rope, [x, y, z]);
      }
      for (const z of [-0.12, 0.12]) add(ring(0.11, 0.008), rope, [0, 0.03, z]);
      break;
    case 'nails':
      add(box(0.18, 0.06, 0.13), wood);
      for (let i = 0; i < 9; i++) {
        const x = (i % 3 - 1) * 0.05;
        const z = (Math.floor(i / 3) - 1) * 0.033;
        add(new THREE.CylinderGeometry(0.006, 0.002, 0.09, 6), steel, [x, 0.065, z], [z * 4, 0, -x * 4]);
        add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 8), steel, [x * 1.2, 0.11, z * 1.2]);
      }
      break;
    case 'rope':
      for (const y of [-0.03, 0, 0.03]) add(ring(0.1, 0.018), rope, [0, y, 0], [Math.PI / 2, 0, 0]);
      add(rod(0.016, 0.016, 0.14, 8), rope, [0.1, 0.03, 0.05]);
      break;
    case 'raft':
      for (let i = -2; i <= 2; i++) add(rod(0.036, 0.036, 0.46 - Math.abs(i) * 0.025, 10), wood, [i * 0.074, 0, 0]);
      for (const z of [-0.13, 0.13]) {
        add(box(0.4, 0.022, 0.045), rope, [0, 0.042, z]);
        for (let i = -2; i <= 2; i++) add(rod(0.008, 0.008, 0.012, 6), steel, [i * 0.074, 0.056, z], [Math.PI / 2, 0, 0]);
      }
      break;
    case 'fuse':
      add(rod(0.032, 0.032, 0.11), mat('#d8f4ff', 0, 0.1, 0.2));
      add(rod(0.006, 0.006, 0.115, 6), mat('#ffb020', 0, 0.3, 2.5), [0, 0, 0.001]);
      for (const z of [-0.07, 0.07]) add(rod(0.042, 0.042, 0.035), brass, [0, 0, z]);
      break;
    case 'seal':
      add(rod(0.085, 0.085, 0.025, 6), brass);
      add(ring(0.058, 0.008), dark, [0, 0, 0.016]);
      add(new THREE.OctahedronGeometry(0.035), mat('#ff6f6f', 0.2, 0.2, 1.2), [0, 0, 0.025]);
      add(ring(0.022, 0.006), brass, [0, 0.1, 0]);
      break;
    case 'gear':
      add(ring(0.085, 0.028), brass);
      add(rod(0.03, 0.03, 0.05), steel);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(box(0.04, 0.035, 0.035), brass, [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], [0, 0, a]);
        if (i % 3 === 0) add(box(0.075, 0.016, 0.02), brass, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [0, 0, a]);
      }
      break;
    case 'bag':
      add(box(0.24, 0.27, 0.13), mat('#4f6d7a', 0, 0.95));
      add(box(0.25, 0.09, 0.14), mat('#39505a', 0, 0.95), [0, 0.11, 0]);
      add(box(0.15, 0.11, 0.04), mat('#39505a', 0, 0.95), [0, -0.06, 0.08]);
      add(ring(0.055, 0.012, Math.PI), dark, [0, 0.155, 0]);
      add(box(0.035, 0.03, 0.012), brass, [0, 0.07, 0.077]);
      break;
  }
  return g;
}

/* ═════════ ItemSystem ═════════ */

/* E al / koy / birleştir, G at, 1-6 slot seç. */

export const RECIPE = { wood: 1, nails: 1, rope: 1 } as const;
type Material = keyof typeof RECIPE;
const ALL: ItemId[] = ['uvLamp', 'headset', 'wood', 'nails', 'rope', 'raft', 'fuse', 'seal', 'gear', 'bag'];
/** Sandık odaları (8, 12, 14, 18) kurulunca buraya yazılır */
const CHEST_ROOMS: number[] = [];
const BENCH = { room: 4, x: -2.4, z: -1.6 };

type Pickup = Spawn & { model: THREE.Group; source: Spawn };
type Tween = { model: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; time: number; arc: number; done: () => void };

/** Slot resimleri: her modelin bir kez çekilen küçük görüntüsü */
function renderIcons(): Map<ItemId, string> {
  const icons = new Map<ItemId, string>();
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(96, 96);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffffff', 2.5);
  sun.position.set(1, 2, 2);
  scene.add(sun, new THREE.AmbientLight('#ffffff', 1.4));
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  for (const id of ALL) {
    const model = createItemModel(id);
    const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    camera.position.set(0.7, 0.55, 0.9).setLength(sphere.radius * 3.8).add(sphere.center);
    camera.lookAt(sphere.center);
    scene.add(model);
    renderer.render(scene, camera);
    icons.set(id, renderer.domElement.toDataURL());
    scene.remove(model);
  }
  renderer.dispose();
  renderer.forceContextLoss();
  return icons;
}

export class ItemSystem {
  private readonly slots = game.slots;
  private pickups: Pickup[] = [];
  private tweens: Tween[] = [];
  private held: THREE.Group | null = null;
  private heldKey = '';
  private readonly chest = game.chest;
  private chestViews: THREE.Object3D[] = [];
  private readonly counts: Record<Material, number> = game.counts;
  private placed: THREE.Object3D[] = [];
  private craftTime = -1;
  private last = 0;
  private readonly icons = renderIcons();
  private readonly bar = document.createElement('div');
  private readonly panel = document.createElement('div');

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly player: PlayerController,
    private readonly world: WorldState,
  ) {
    scene.add(camera);
    for (const s of game.pickups) this.show(s);
    this.restoreBench();
    const row = 'position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none;';
    this.bar.style.cssText = row + 'bottom:14px';
    this.panel.style.cssText = row + 'bottom:92px';
    document.getElementById('app')?.append(this.bar, this.panel);
    this.showChest();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLInputElement).type === 'text') return;
      if (e.repeat) return;
      const n = Number(e.code.replace('Digit', '')) - 1;
      if (e.code.startsWith('Digit') && n >= 0 && n < this.slots.length) { game.selected = n; game.lampOut = false; }
      else if (e.code === 'KeyQ' && game.hasUv) game.lampOut = !game.lampOut;
      else if (e.code === 'KeyE') this.interact();
      else if (e.code === 'KeyG') this.throwItem();
      else return;
      this.render();
    });
  }

  /** Eşya havadayken durum tutarsızdır; kayıt bekler */
  get busy(): boolean {
    return this.tweens.length > 0 || this.craftTime >= 0;
  }

  /** Kayıttan: tezgâha konmuş ama henüz birleşmemiş parçalar */
  private restoreBench(): void {
    if (game.crafted) return;
    for (const item of Object.keys(RECIPE) as Material[]) {
      for (let i = 0; i < this.counts[item]; i++) {
        const model = createItemModel(item);
        model.position.copy(this.benchSpot(this.placed.length));
        this.scene.add(model);
        this.placed.push(model);
      }
    }
  }

  private benchSpot(n: number): THREE.Vector3 {
    return this.at(BENCH.room, BENCH.x - 0.8 + (n % 3) * 0.8, 0.98, BENCH.z - 0.22 + Math.floor(n / 3) * 0.44);
  }

  has(id: ItemId): boolean {
    if (id === 'uvLamp') return game.hasUv;
    if (id === 'headset') return game.headsetTaken;
    return this.slots.includes(id);
  }

  consume(id: ItemId): void {
    const i = this.slots.indexOf(id);
    if (i >= 0) this.slots[i] = null;
    this.render();
  }

  scatter(room: number): boolean {
    let count = 0;
    this.slots.forEach((item, i) => {
      if (!item) return;
      this.place({ item, room, x: -1.6 + count++ * 0.8, z: 2.6 });
      this.slots[i] = null;
    });
    this.render();
    return count > 0;
  }

  /** Kayda giren yeni bir yer eşyası */
  private place(s: Spawn): void {
    game.pickups.push(s);
    this.show(s);
  }

  private show(s: Spawn): void {
    const model = createItemModel(s.item);
    model.scale.setScalar(1.6);
    model.visible = false;
    this.scene.add(model);
    this.pickups.push({ ...s, model, source: s });
  }

  private add(id: ItemId): boolean {
    if (id === 'uvLamp') return (game.hasUv = game.lampOut = true);
    if (id === 'headset') return (game.headsetTaken = true);
    const free = this.slots.indexOf(null);
    if (free < 0) return false;
    this.slots[free] = id;
    game.selected = free;
    return true;
  }

  private at(room: number, x: number, y: number, z: number): THREE.Vector3 {
    const c = this.world.rooms[room].center;
    return new THREE.Vector3(c.x + x, y, c.z + z);
  }

  private hand(): THREE.Vector3 {
    return this.player.group.position.clone().add(new THREE.Vector3(0, 1.1, 0));
  }

  private near(v: THREE.Vector3, reach = 1.8): boolean {
    const p = this.player.group.position;
    return Math.hypot(p.x - v.x, p.z - v.z) < reach;
  }

  /** Modeli kavisli bir yolla taşır */
  private fly(model: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, done: () => void, time = 0.45, arc = 0.8): void {
    model.position.copy(from);
    this.scene.add(model);
    this.tweens.push({ model, from, to, t: 0, time, arc, done });
  }

  private interact(): void {
    if (this.tweens.length || this.craftTime >= 0) return; // animasyon bitmeden yeni işlem yok
    // Menzildekilerden en yakını alınır
    const me = this.player.group.position;
    const gap = (p: Pickup) => Math.hypot(me.x - p.model.position.x, me.z - p.model.position.z);
    const found = this.pickups
      .filter((p) => p.model.visible && this.near(p.model.position))
      .sort((a, b) => gap(a) - gap(b))[0];
    if (found) {
      if (found.item !== 'uvLamp' && !this.slots.includes(null)) return;
      this.pickups.splice(this.pickups.indexOf(found), 1);
      game.pickups.splice(game.pickups.indexOf(found.source), 1);
      this.player.faceTowards(found.model.position.x, found.model.position.z);
      this.player.act('reach');
      this.fly(found.model, found.model.position.clone(), this.hand(), () => {
        found.model.removeFromParent();
        this.add(found.item);
        this.render();
      }, 0.3, 0.3);
      return;
    }
    const reward = this.scene.getObjectByName('reward-headset');
    if (reward?.visible && !game.headsetTaken && this.near(reward.getWorldPosition(new THREE.Vector3()))) {
      const at = reward.getWorldPosition(new THREE.Vector3());
      this.player.faceTowards(at.x, at.z);
      this.add('headset');
      this.render();
      return;
    }
    const room = this.player.currentRoomId;
    if (CHEST_ROOMS.includes(room) && this.near(this.at(room, 0, 0, 0), 2.2)) this.useChest(room);
    else if (this.near(this.at(BENCH.room, BENCH.x, 0, BENCH.z), 2.4)) this.useBench();
  }

  private useChest(room: number): void {
    const center = this.at(room, 0, 0, 0);
    this.player.faceTowards(center.x, center.z);
    this.player.act('give');
    const item = this.slots[game.selected];
    if (item === 'raft') return; // büyük eşya sandığa girmez
    const inside = this.at(room, 0, 0.55, 0);
    if (item) {
      if (this.chest.length >= 8) return;
      this.slots[game.selected] = null;
      const model = createItemModel(item);
      this.fly(model, this.hand(), inside, () => {
        model.removeFromParent();
        this.chest.push(item);
        this.showChest();
      }, 0.6);
    } else {
      const top = this.chest.at(-1);
      if (!top || !this.slots.includes(null)) return;
      this.chest.pop();
      this.showChest();
      const model = createItemModel(top);
      this.fly(model, inside, this.hand(), () => {
        model.removeFromParent();
        this.add(top);
        this.render();
      }, 0.5);
    }
  }

  private useBench(): void {
    const wants = (id: ItemId | null): id is Material =>
      !!id && id in RECIPE && this.counts[id as Material] < RECIPE[id as Material];
    // Seçili eşya uymuyorsa uyan ilk slot kullanılır
    const slot = wants(this.slots[game.selected]) ? game.selected : this.slots.findIndex((s) => wants(s));
    const item = this.slots[slot] as Material | undefined;
    if (!item || game.crafted) return;
    this.slots[slot] = null;
    const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
    this.player.faceTowards(bench.x, bench.z);
    this.player.act('give');
    const to = this.benchSpot(this.placed.length);
    const model = createItemModel(item);
    this.fly(model, this.hand(), to, () => {
      this.counts[item]++;
      this.placed.push(model);
      if ((Object.keys(RECIPE) as Material[]).every((k) => this.counts[k] >= RECIPE[k])) {
        this.craftTime = 0;
        game.crafted = true;
      }
    });
  }

  private throwItem(): void {
    const item = this.slots[game.selected];
    if (!item || game.lampOut || this.tweens.length) return;
    this.slots[game.selected] = null;
    this.player.act('throw');
    const room = this.player.currentRoomId;
    const c = this.world.rooms[room].center;
    const yaw = this.player.group.rotation.y;
    const p = this.player.group.position;
    const off = new THREE.Vector2(p.x + Math.sin(yaw) * 2.4 - c.x, p.z + Math.cos(yaw) * 2.4 - c.z);
    off.clampLength(0, this.world.radius * 0.75); // duvarın dışına düşmesin
    // Havuz odasında suya ya da boş kenara düşen eşya alınamaz: en yakın taşa konur
    if (POOL_ROOMS.includes(room)) {
      const stones = poolStones(this.world.rooms[room]);
      const best = stones.reduce((a, b) => (off.distanceToSquared(a) <= off.distanceToSquared(b) ? a : b));
      off.copy(best);
    }
    const model = createItemModel(item);
    model.scale.setScalar(1.6);
    this.fly(model, this.hand(), this.at(room, off.x, 0.7, off.y), () => {
      model.removeFromParent();
      this.place({ item, room, x: off.x, z: off.y });
    }, 0.55, 1);
  }

  private showChest(): void {
    this.chestViews.forEach((v) => v.removeFromParent());
    this.chestViews = CHEST_ROOMS.flatMap((room) => this.chest.map((id, i) => {
      const view = createItemModel(id);
      view.scale.setScalar(0.8);
      view.position.copy(this.at(room, -0.48 + (i % 4) * 0.32, 0.6, -0.18 + Math.floor(i / 4) * 0.36));
      this.scene.add(view);
      return view;
    }));
    this.render();
  }

  private cell(id: ItemId | null, label: string, active: boolean): HTMLElement {
    const cell = document.createElement('div');
    cell.className = 'hud-card';
    cell.style.cssText = `position:relative;width:64px;height:64px;font-size:10px;padding:2px 5px;${active ? 'border-color:#d6f7ff;' : 'opacity:.7;'}`;
    cell.textContent = label;
    if (id) {
      const img = document.createElement('img');
      img.src = this.icons.get(id) ?? '';
      img.style.cssText = 'position:absolute;inset:4px;width:56px;height:56px';
      cell.append(img);
    }
    return cell;
  }

  private render(): void {
    this.bar.replaceChildren(...this.slots.map((id, i) => this.cell(id, String(i + 1), i === game.selected && !game.lampOut)),
      ...(game.hasUv ? [this.cell('uvLamp', 'Q', game.lampOut)] : []),
      ...(game.headsetTaken ? [this.cell('headset', '', true)] : []));
  }

  private animate(dt: number): void {
    for (const tween of [...this.tweens]) {
      tween.t = Math.min(1, tween.t + dt / tween.time);
      tween.model.position.lerpVectors(tween.from, tween.to, tween.t);
      tween.model.position.y += Math.sin(Math.PI * tween.t) * tween.arc;
      tween.model.rotation.y += dt * 7;
      if (tween.t >= 1) {
        tween.done();
        this.tweens.splice(this.tweens.indexOf(tween), 1);
      }
    }
    if (this.craftTime < 0) return;
    // Parçalar havalanır, dönerek ortada birleşir, sal tezgâha iner
    this.craftTime += dt;
    const mid = this.at(BENCH.room, BENCH.x, 1.5, BENCH.z);
    const pull = THREE.MathUtils.smoothstep(this.craftTime, 0.3, 2.2);
    this.placed.forEach((m, i) => {
      const a = (i / this.placed.length) * Math.PI * 2 + this.craftTime * 5;
      const r = (1 - pull) * 0.8;
      m.position.lerp(new THREE.Vector3(mid.x + Math.cos(a) * r, mid.y, mid.z + Math.sin(a) * r), Math.min(1, dt * 6));
      m.rotation.y += dt * 9;
      m.scale.setScalar(1 - pull * 0.6);
    });
    if (this.craftTime >= 2.4) {
      this.placed.forEach((m) => m.removeFromParent());
      this.placed = [];
      this.craftTime = -1;
      this.place({ item: 'raft', room: BENCH.room, x: BENCH.x, z: BENCH.z, y: 1.2 });
    }
  }

  update(time: number): void {
    const dt = Math.min(0.05, time - this.last);
    this.last = time;
    this.animate(dt);
    for (const p of this.pickups) {
      p.model.position.copy(this.at(p.room, p.x, (p.y ?? 0.7) + Math.sin(time * 2) * 0.06, p.z));
      p.model.rotation.y = time;
      p.model.visible = (!p.needs || this.has(p.needs));
    }
    const room = this.player.currentRoomId;
    let open: ItemId[] | null = null;
    for (const id of CHEST_ROOMS) {
      const near = id === room && this.near(this.at(id, 0, 0, 0), 2.2);
      const chest = this.scene.getObjectByName(`chest-${id}`);
      if (chest) chest.userData.open = near;
      if (near) open = this.chest;
    }
    const key = open ? open.join() + '|' : '';
    if (this.panel.dataset.key !== key) {
      this.panel.dataset.key = key;
      this.panel.replaceChildren(...(open ? Array.from({ length: 8 }, (_, i) => this.cell(open![i] ?? null, '', !!open![i])) : []));
    }

    const item = game.lampOut ? 'uvLamp' : this.slots[game.selected];
    this.player.holding = item;
    if (item !== 'uvLamp') this.player.uvEnabled = false;
    const first = this.player.mode === 'first';
    const heldKey = `${item}:${first}`;
    // Görünüm ayarı karakteri yeniden kurarsa eldeki eşya tekrar takılır
    const parent: THREE.Object3D = first ? this.camera : this.player.handAnchor;
    if (heldKey === this.heldKey && (!this.held || this.held.parent === parent)) return;
    this.heldKey = heldKey;
    this.held?.removeFromParent();
    this.player.lamp = null;
    this.held = !item ? null : item === 'uvLamp' ? createHandLamp() : createItemModel(item);
    if (!this.held) return;
    if (first) {
      this.held.position.set(0.28, -0.24, -0.55);
      this.held.rotation.y = Math.PI;
    } else {
      this.held.position.set(0, -0.29, item === 'uvLamp' ? 0 : 0.08);
    }
    parent.add(this.held);
    if (item === 'uvLamp') this.player.lamp = this.held;
  }
}