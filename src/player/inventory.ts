import * as THREE from 'three';
import { type PlayerController } from './PlayerController';
import { type WorldState } from '../core/world';
import { createItemModel } from '../items/items';
import { createHandLamp } from '../items/uvLamp';
import { HeadsetWear } from '../items/headset';
import { game, type ItemId, type Spawn } from '../core/GameState';
import { CONFIG, POOL_ROOMS } from '../core/world';
import { poolStones } from '../rooms/room13_23Piranha';
import { LAMP_STAND, lampStandOffset } from '../core/level';
import { type Prompt } from '../ui/prompt';

export type { ItemId };

/* ═════════ ItemSystem (envanter) ═════════ */

/* E al / koy / birleştir, G at, 1-4 slot seç, F fener (çıkar ve yak / söndür ve kaldır),
   Q kulaklık (tak / çıkar). */

export const RECIPE = { wood: 1, nails: 1, rope: 1 } as const;
type Material = keyof typeof RECIPE;
const ALL: ItemId[] = ['uvLamp', 'headset', 'wood', 'nails', 'rope', 'raft', 'fuse', 'seal', 'gear', 'bag'];
/** Sandık odaları (8, 12, 14, 18) kurulunca buraya yazılır */
const CHEST_ROOMS: number[] = [];
const BENCH = { room: 4, x: -2.4, z: -1.6 };
/** Kaidenin üstünde süzülen fenerin yüksekliği */
const LAMP_FLOAT_Y = LAMP_STAND.height + 0.35;
/** Uyarı yazılarında görünen adlar */
export const NAMES: Record<ItemId, string> = {
  uvLamp: 'UV Feneri', headset: 'Kulaklık', wood: 'Odun', nails: 'Çivi', rope: 'Halat',
  raft: 'Sal', fuse: 'Sigorta', seal: 'Mühür', gear: 'Dişli', bag: 'Çanta',
};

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
  /** Kaideden fener alma animasyonu */
  private taking: { model: THREE.Object3D; from: THREE.Vector3; turn: THREE.Quaternion; t: number; clicked: boolean } | null = null;
  private last = 0;
  private readonly headset: HeadsetWear;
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
    game.lampOut = false; // oyun eller boş başlar
    for (const s of game.pickups) this.show(s);
    this.restoreBench();
    this.headset = new HeadsetWear(createItemModel('headset'), camera, player);
    const row = 'position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none;';
    this.bar.style.cssText = row + 'bottom:14px';
    this.panel.style.cssText = row + 'bottom:92px';
    document.getElementById('app')?.append(this.bar, this.panel);
    this.showChest();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLInputElement).type === 'text') return;
      if (e.repeat) return;
      const n = Number(e.code.replace('Digit', '')) - 1;
      if (e.code === 'KeyF') {
        if (game.hasUv && !this.busy) this.lampToggle();
      } else if (e.code === 'KeyQ') {
        if (!this.busy) this.headset.toggle();
      } else if (e.code.startsWith('Digit') && n >= 0 && n < this.slots.length) {
        // Eldeki eşyanın tuşuna yeniden basmak eli boşaltır (-1)
        game.selected = game.selected === n && !game.lampOut ? -1 : n;
        game.lampOut = false;
      } else if (e.code === 'KeyE' || e.code === 'KeyG' || e.code === 'KeyH') {
        // Başka bir iş yapılırken fener kaldırılır; G bu basışta eşya atmaz
        const lit = game.lampOut;
        if (lit) this.lampToggle();
        if (e.code === 'KeyE') this.interact();
        else if (e.code === 'KeyG' && !lit) this.throwItem();
      } else return;
      this.render();
    });
  }

  /** Fener indirildiğinde eller boş kalır */
  private lampToggle(): void {
    game.lampOut = !game.lampOut;
    game.selected = -1;
  }

  /** Eşya havadayken durum tutarsızdır; kayıt bekler */
  get busy(): boolean {
    return this.tweens.length > 0 || this.craftTime >= 0 || this.taking !== null;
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
    if (id === 'uvLamp') return (game.hasUv = true);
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

  private near(v: THREE.Vector3, reach: number = CONFIG.ui.pickupReach): boolean {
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
    if (this.busy) return; // animasyon bitmeden yeni işlem yok
    const found = this.nearestPickup();
    if (found) {
      if (found.item !== 'uvLamp' && !this.slots.includes(null)) return;
      this.pickups.splice(this.pickups.indexOf(found), 1);
      game.pickups.splice(game.pickups.indexOf(found.source), 1);
      this.player.faceTowards(found.model.position.x, found.model.position.z);
      if (found.item === 'uvLamp') {
        game.hasUv = true; // yuvası hemen görünür
        this.render();
        this.taking = { model: found.model, from: found.model.position.clone(), turn: found.model.quaternion.clone(), t: 0, clicked: false };
        this.player.act('take');
        return;
      }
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
      this.player.act('reach');
      this.player.takeLampSound();
      this.add('headset');
      this.render();
      return;
    }
    const room = this.player.currentRoomId;
    if (CHEST_ROOMS.includes(room) && this.near(this.at(room, 0, 0, 0), 2.2)) this.useChest(room);
    else if (this.near(this.at(BENCH.room, BENCH.x, 0, BENCH.z), 2.4)) this.useBench();
  }

  /** E'ye basılınca alınacak eşya: menzildekilerin en yakını */
  private nearestPickup(): Pickup | undefined {
    const me = this.player.group.position;
    const gap = (p: Pickup) => Math.hypot(me.x - p.model.position.x, me.z - p.model.position.z);
    return this.pickups
      .filter((p) => p.model.visible && this.near(p.model.position))
      .sort((a, b) => gap(a) - gap(b))[0];
  }

  /** E ile yapılacak işin yazısı; sıra interact() ile aynıdır */
  prompt(): Prompt | null {
    if (this.busy) return null;
    const above = (v: THREE.Vector3, lift: number) => v.clone().setY(v.y + lift);
    const found = this.nearestPickup();
    if (found) {
      const fits = found.item === 'uvLamp' || this.slots.includes(null);
      return {
        title: NAMES[found.item],
        at: above(found.model.position, 0.3),
        ready: fits,
        needs: fits ? undefined : [{ label: 'Boş yuva', have: 0, need: 1, met: false }],
      };
    }
    const reward = this.scene.getObjectByName('reward-headset');
    if (reward?.visible && !game.headsetTaken) {
      const at = reward.getWorldPosition(new THREE.Vector3());
      if (this.near(at)) return { title: NAMES.headset, at: above(at, 0.45), ready: true };
    }
    const room = this.player.currentRoomId;
    if (CHEST_ROOMS.includes(room) && this.near(this.at(room, 0, 0, 0), 2.2)) {
      return { title: 'Sandık', at: this.at(room, 0, 1.2, 0), ready: true };
    }
    if (game.crafted || !this.near(this.at(BENCH.room, BENCH.x, 0, BENCH.z), 2.4)) return null;
    const materials = Object.keys(RECIPE) as Material[];
    const ready = materials.every((m) => this.counts[m] >= RECIPE[m]);
    return {
      title: ready ? 'Üret' : 'Tezgâh',
      at: this.at(BENCH.room, BENCH.x, 1.35, BENCH.z),
      ready,
      needs: materials.map((m) => ({
        label: NAMES[m], have: this.counts[m], need: RECIPE[m], met: this.counts[m] >= RECIPE[m],
      })),
    };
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
    if (game.crafted) return;
    const materials = Object.keys(RECIPE) as Material[];
    const ready = materials.every((k) => this.counts[k] >= RECIPE[k]);
    if (ready) {
      const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
      this.player.faceTowards(bench.x, bench.z);
      this.craftTime = 0;
      game.crafted = true;
      return;
    }
    const wants = (id: ItemId | null): id is Material =>
      !!id && id in RECIPE && this.counts[id as Material] < RECIPE[id as Material];
    // Seçili eşya uymuyorsa uyan ilk slot kullanılır
    const slot = wants(this.slots[game.selected]) ? game.selected : this.slots.findIndex((s) => wants(s));
    const item = this.slots[slot] as Material | undefined;
    if (!item) return;
    this.slots[slot] = null;
    const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
    this.player.faceTowards(bench.x, bench.z);
    this.player.act('give');
    const to = this.benchSpot(this.placed.length);
    const model = createItemModel(item);
    this.fly(model, this.hand(), to, () => {
      this.counts[item]++;
      this.placed.push(model);
    });
  }

  private throwItem(): void {
    const item = this.slots[game.selected];
    if (!item || game.lampOut || this.busy) return;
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
    cell.style.cssText = `position:relative;width:64px;height:64px;font-size:10px;padding:2px 5px;${active ? 'border-color:rgba(255,255,255,.85);' : 'opacity:.7;'}`;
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
    const tools: HTMLElement[] = [];
    if (game.headsetTaken) tools.push(this.cell('headset', 'Q', game.headsetOn));
    if (game.hasUv) tools.push(this.cell('uvLamp', 'F', game.lampOut));
    if (tools[0]) tools[0].style.marginLeft = '22px';
    this.bar.replaceChildren(
      ...this.slots.map((id, i) => this.cell(id, String(i + 1), i === game.selected && !game.lampOut)),
      ...tools,
    );
  }

  /**
   * Fener kaideden: el uzanır, süzülen fener hafifçe yükselip doğrulur,
   * ele gelir, elle birlikte geri çekilip bele takılır.
   */
  private animateTake(dt: number): void {
    const take = this.taking;
    if (!take) return;
    take.t += dt;
    const step = THREE.MathUtils.smoothstep;
    const lift = step(take.t, 0.3, 0.65);
    const grab = step(take.t, 0.62, 1.0);
    const stow = step(take.t, 1.15, 1.45);
    if (!take.clicked && take.t >= 0.3) {
      take.clicked = true;
      this.player.takeLampSound();
    }

    // Elin o anki yeri; 1. şahısta gövde görünmediği için kameraya göre
    let hand: THREE.Vector3;
    if (this.player.mode === 'first') {
      this.camera.updateMatrixWorld();
      hand = this.camera.localToWorld(new THREE.Vector3(0.26, -0.24 - stow * 0.45, -0.6));
    } else {
      this.player.handAnchor.updateWorldMatrix(true, false);
      hand = this.player.handAnchor.localToWorld(new THREE.Vector3(0, -0.29, 0));
    }

    const above = take.from.clone();
    above.y += 0.2 * lift;
    take.model.position.lerpVectors(above, hand, grab);
    const aim = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, this.player.group.rotation.y, 0, 'YXZ'));
    take.model.quaternion.slerpQuaternions(take.turn, aim, lift);
    take.model.scale.setScalar((1.6 - 0.6 * grab) * (1 - 0.9 * stow));

    if (take.t < 1.45) return;
    take.model.removeFromParent();
    this.taking = null;
    this.add('uvLamp');
    this.render();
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
    this.animateTake(dt);
    this.headset.update(dt, this.player.mode === 'first');
    if (this.bar.dataset.head !== String(game.headsetOn)) {
      this.bar.dataset.head = String(game.headsetOn);
      this.render();
    }
    for (const p of this.pickups) {
      // Eşyalar süzülüp döner; fener kaidesinin üstünde
      const onStand = p.item === 'uvLamp';
      const y = (onStand ? LAMP_FLOAT_Y : (p.y ?? 0.7)) + Math.sin(time * 2) * 0.06;
      // Fenerin yeri kayıttan değil kaideden gelir (eski kayıtlar da uyar)
      const spot = onStand ? lampStandOffset(this.world.radius) : p;
      p.model.position.copy(this.at(p.room, spot.x, y, spot.z));
      p.model.rotation.y = time;
      // Oda 5'teki sigorta, dinleme bulmacası çözülene kadar kapağın altında kalır
      const sealed = p.item === 'fuse' && p.room === 5 && !game.hatchOpen;
      // Sigorta zeminin altındaki bölmede süzülür
      if (p.item === 'fuse' && p.room === 5) p.model.position.y = y - 0.95;
      p.model.visible = (!p.needs || this.has(p.needs)) && !sealed;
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

    const selected = this.slots[game.selected] ?? null; // -1: eller boş
    this.player.holding = game.lampOut ? 'uvLamp' : selected;
    this.player.uvEnabled = game.lampOut && this.player.lampReady;
    // Kaldırırken fener kol inene kadar elde kalır
    const item = game.lampOut || this.player.lampRaise > 0.2 ? 'uvLamp' : selected;
    const first = this.player.mode === 'first';
    const heldKey = `${item}:${first}`;
    // Görünüm ayarı karakteri yeniden kurarsa eldeki eşya tekrar takılır
    const parent: THREE.Object3D = first ? this.camera : this.player.handAnchor;
    if (heldKey === this.heldKey && (!this.held || this.held.parent === parent)) {
      this.poseFirstPersonLamp(item, first);
      return;
    }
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
    this.poseFirstPersonLamp(item, first);
  }

  /** 1. şahısta fener ekranın altından kalkar, kaldırılırken aşağı iner */
  private poseFirstPersonLamp(item: ItemId | null, first: boolean): void {
    if (!first || item !== 'uvLamp' || !this.held) return;
    this.held.position.y = -0.24 - (1 - this.player.lampRaise) * 0.4;
  }
}
