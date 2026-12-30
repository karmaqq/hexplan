import { actionLabel, matchesAction } from '../Core/Bindings';
import { lightSurfaces } from './Prism';
import { createItemModel, setItemModelTime } from './ItemModels';
import { BRIDGE_COST as RECIPE } from '../Core/World';
import * as THREE from 'three';
import { game, type ItemId, type WorldState, type Spawn, CONFIG, POOL_ROOMS, CHEST_ROOMS, SEAL_SITE, LAMP_STAND, BENCH, carrier, bagFull, lampStandOffset } from '../Core/World';
import type { PlayerController } from './PlayerController';
import { beacon } from '../Rooms/RoomKit';
import { poolStones } from '../Rooms/Room13_23';
import { cursorMode, renderIcons, setChestOpen, showNotice, type Prompt } from '../UI/Hud';
import type { RoomBuilder } from '../Rooms/RoomBuilder';

const WEAR_TIME = 0.75;

class HeadsetWear {
  private wanted = false;
  private t = 0;

  constructor(
    private readonly model: THREE.Group,
    private readonly camera: THREE.Camera,
    private readonly player: PlayerController,
  ) {
    game.headsetOn = false;
  }

  reset(): void {
    this.wanted = false;
    this.t = 0;
    this.model.removeFromParent();
    this.player.headsetMuffle(false);
  }

  toggle(): void {
    if (!game.headsetTaken || this.t !== (this.wanted ? 1 : 0)) return;
    this.wanted = !this.wanted;
    this.player.act(this.wanted ? 'don' : 'doff');
    this.player.headsetSound(this.wanted);
  }

  update(dt: number, first: boolean): void {
    this.t = THREE.MathUtils.clamp(this.t + (this.wanted ? dt : -dt) / WEAR_TIME, 0, 1);
    const on = this.wanted ? this.t > 0.7 : this.t > 0.8;
    if (on !== game.headsetOn) {
      game.headsetOn = on;
      this.player.headsetMuffle(on);
    }
    const shown = this.t > 0 && (!first || this.t < 1);
    if (!shown) {
      this.model.removeFromParent();
      return;
    }
    const parent: THREE.Object3D = first ? this.camera : this.player.headAnchor;
    if (this.model.parent !== parent) parent.add(this.model);
    const k = THREE.MathUtils.smootherstep(this.t, 0, 1);
    const arc = Math.sin(Math.PI * k);
    if (first) {
      this.model.position.set(0, THREE.MathUtils.lerp(-0.45, 0.3, k), THREE.MathUtils.lerp(-0.55, -0.14, k));
      this.model.rotation.set((1 - k) * 0.5, Math.PI, 0);
      this.model.scale.setScalar(1 + k * 0.6);
    } else {
      this.model.position.set(0, THREE.MathUtils.lerp(-0.4, 0.26, k) + arc * 0.22, (1 - k) * 0.45);
      this.model.rotation.set((1 - k) * 0.8, 0, 0);
      const s = THREE.MathUtils.lerp(1.5, 2.3, k);
      this.model.scale.set(s, s * 0.9, s);
    }
  }
}

type Material = keyof typeof RECIPE;
const ALL: ItemId[] = ['uvLamp', 'headset', 'wood', 'nails', 'rope', 'bridge', 'fuse', 'seal', 'gear', 'bag', 'stone', 'boots', 'valve', 'coreWater', 'coreSound', 'coreLight'];
const CHEST_REACH = 2.4;
type Slot = { zone: 'bag' | 'chest'; i: number };
const LAMP_FLOAT_Y = LAMP_STAND.height + 0.35;
export const NAMES: Record<ItemId, string> = {
  uvLamp: 'UV Feneri', headset: 'Kulaklık', wood: 'Odun', nails: 'Çivi', rope: 'Halat',
  bridge: 'Köprü', fuse: 'Sigorta', seal: 'Mühür', gear: 'Dişli', bag: 'Çanta', stone: 'Taş', boots: 'Bot',
  valve: 'Vana Kolu', coreWater: 'Su Çekirdeği', coreSound: 'Ses Çekirdeği', coreLight: 'Işık Çekirdeği',
};

type Pickup = Spawn & { model: THREE.Group; source: Spawn };
const mountedFuse = (p: Spawn) => p.item === 'fuse' && p.room === 5 && p.needs === 'headset';
type Tween = { model: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; t: number; time: number; arc: number; done: () => void };

export class ItemSystem {
  private readonly slots = game.slots;
  private pickups: Pickup[] = [];
  private tweens: Tween[] = [];
  private held: THREE.Group | null = null;
  private heldKey = '';
  private readonly chest = game.chest;
  private chestAt: THREE.Vector3 | null = null;
  private chestId: number | null = null;
  private drag: { from: Slot; ghost: HTMLElement; x: number; y: number } | null = null;
  private readonly counts: Record<Material, number> = game.counts;
  private placed: THREE.Object3D[] = [];
  private craftTime = -1;
  private taking: { model: THREE.Object3D; from: THREE.Vector3; turn: THREE.Quaternion; t: number; clicked: boolean } | null = null;
  private last = 0;
  private readonly headset: HeadsetWear;
  private readonly icons: Map<ItemId, string>;
  private readonly bar = document.createElement('div');
  private readonly tags = [0, 1, 2, 3].map(() => document.createElement('div'));
  private readonly ray = new THREE.Raycaster();
  private readonly seat = { position: new THREE.Vector3(), turn: new THREE.Quaternion() };
  private view = 0;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly player: PlayerController,
    private readonly world: WorldState,
    private readonly roomBuilder: RoomBuilder,
    private readonly showHud = true,
  ) {
    this.icons = showHud ? renderIcons(ALL, createItemModel) : new Map();
    scene.add(camera);
    game.lampOut = false;
    for (const s of game.pickups) this.show(s);
    this.restoreBench();
    this.headset = new HeadsetWear(createItemModel('headset'), camera, player);
    const row = 'position:absolute;left:50%;transform:translateX(-50%);display:flex;gap:6px;pointer-events:none;';
    this.bar.style.cssText = row + 'bottom:14px';
    this.bar.className = 'hotbar';
    for (const tag of this.tags) {
      tag.style.cssText = 'position:fixed;transform:translate(-50%,-100%);display:none;pointer-events:none;z-index:20;font:600 15px "Segoe UI",sans-serif;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;white-space:nowrap';
    }
    this.bar.style.zIndex = '20';
    window.addEventListener('pointerdown', (e) => this.grab(e));
    window.addEventListener('pointermove', (e) => this.moveGhost(e));
    window.addEventListener('pointerup', (e) => this.drop(e));
    window.addEventListener('pointercancel', () => this.endDrag());
    window.addEventListener('blur', () => this.endDrag());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.endDrag();
    });
    document.getElementById('app')?.append(this.bar, ...this.tags);
    this.render();
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLInputElement).type === 'text') return;
      if (e.repeat || player.mauled) return;
      const mode = cursorMode();
      if (mode !== 'play' && !(mode === 'chest' && matchesAction(e, 'interact'))) return;
      if (player.locked && !(this.chestId !== null && matchesAction(e, 'interact'))) return;
      const n = Number(e.code.replace('Digit', '')) - 1;
      if (matchesAction(e, 'lamp')) {
        if (game.hasUv && !this.busy) this.lampToggle();
      } else if (matchesAction(e, 'headset')) {
        if (!this.busy) this.headset.toggle();
      } else if (e.code.startsWith('Digit') && n >= 0 && n < this.slots.length) {
        game.selected = game.selected === n && !game.lampOut ? -1 : n;
        game.lampOut = false;
      } else if (matchesAction(e, 'interact') || matchesAction(e, 'drop') || e.code === 'KeyH') {
        const lit = game.lampOut;
        if (lit) this.lampToggle();
        if (matchesAction(e, 'interact')) this.interact();
        else if (matchesAction(e, 'drop') && !lit) this.throwItem();
      } else return;
      this.render();
    });
  }

  reset(time: number): void {
    this.closeChest();
    this.headset.reset();
    for (const pickup of this.pickups) pickup.model.removeFromParent();
    for (const tween of this.tweens) tween.model.removeFromParent();
    for (const model of this.placed) model.removeFromParent();
    this.taking?.model.removeFromParent();
    this.held?.removeFromParent();
    this.pickups = [];
    this.tweens = [];
    this.placed = [];
    this.taking = null;
    this.held = null;
    this.heldKey = '';
    this.craftTime = -1;
    this.view = 0;
    this.last = time;
    this.player.holding = null;
    this.player.lamp = null;
    this.player.uvEnabled = false;
    for (const pickup of game.pickups) this.show(pickup);
    this.render();
  }

  private lampToggle(): void {
    game.lampOut = !game.lampOut;
    game.selected = -1;
  }

  get busy(): boolean {
    return this.tweens.length > 0 || this.craftTime >= 0 || this.taking !== null;
  }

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
    return this.at(BENCH.room, BENCH.x - 0.84 + (n % 4) * 0.56, 1.015, BENCH.z - 0.235 + Math.floor(n / 4) * 0.47);
  }

  has(id: ItemId): boolean {
    if (id === 'uvLamp') return game.hasUv;
    if (id === 'headset') return game.headsetTaken;
    return this.slots.includes(id);
  }

  collectSeal(): void {
    if (!this.add('seal')) {
      this.place({ item: 'seal', room: 22, ...SEAL_SITE });
      showNotice('Çanta dolu. Mühür yerde. G ile yer açıp E ile al.');
    }
    this.render();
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
      if (item === 'stone') {
        this.slots[i] = null;
        return;
      }
      this.place({ item, room, x: -1.6 + count++ * 0.8, z: 2.6 });
      this.slots[i] = null;
    });
    this.render();
    return count > 0;
  }

  private place(s: Spawn): void {
    game.pickups.push(s);
    this.show(s);
  }

  private show(s: Spawn): void {
    const model = createItemModel(s.item);
    model.scale.setScalar(1.6);
    const top = new THREE.Box3().setFromObject(model).max.y;
    model.userData.pulse = beacon(model, 0, (top + 0.36) / model.scale.y, 0, 'take', 1 / model.scale.y);
    model.visible = false;
    this.scene.add(model);
    this.pickups.push({ ...s, model, source: s });
  }

  private add(id: ItemId): boolean {
    if (id === 'uvLamp') return (game.hasUv = true);
    if (id === 'headset') return (game.headsetTaken = true);
    if (id === 'boots') {
      return (game.hasBoots = true);
    }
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

  private fly(model: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, done: () => void, time = 0.45, arc = 0.8): void {
    model.position.copy(from);
    this.scene.add(model);
    this.tweens.push({ model, from, to, t: 0, time, arc, done });
  }

  private interact(): void {
    if (this.player.mauled) return;
    if (this.chestId !== null) {
      this.closeChest();
      return;
    }
    if (this.busy) return;
    const found = this.nearestPickup();
    if (found) {
      if (!this.fits(found.item)) {
        bagFull.at = performance.now();
        this.player.refuse();
        return;
      }
      found.model.userData.pulse(0, false);
      this.pickups.splice(this.pickups.indexOf(found), 1);
      game.pickups.splice(game.pickups.indexOf(found.source), 1);
      this.player.faceTowards(found.model.position.x, found.model.position.z);
      if (found.item === 'uvLamp') {
        game.hasUv = true;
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
    const chest = this.nearestChest();
    if (chest) {
      this.player.faceTowards(chest.at.x, chest.at.z);
      this.openChest(chest.id, chest.at);
      return;
    }
    if (this.near(this.at(BENCH.room, BENCH.x, 0, BENCH.z), 2.4)) this.useBench();
  }

  private nearestPickup(): Pickup | undefined {
    const me = this.player.group.position;
    const gap = (p: Pickup) => Math.hypot(me.x - p.model.position.x, me.z - p.model.position.z);
    return this.pickups
      .filter((p) => {
        if (!p.model.visible || !this.near(p.model.position)) return false;
        if (mountedFuse(p)) return game.hatchOpen && this.player.crouched && Math.abs(me.y) < 0.05 && gap(p) < 1.55;
        if (p.item !== 'boots' || p.room !== 17) return true;
        return game.openLocks.includes('exposed') && me.z > p.model.position.z + 0.44
          && Math.abs(me.x - p.model.position.x) < 1.05;
      })
      .sort((a, b) => gap(a) - gap(b))[0];
  }

  prompt(): Prompt | null {
    if (this.busy) return null;
    const above = (v: THREE.Vector3, lift: number) => v.clone().setY(v.y + lift);
    const found = this.nearestPickup();
    if (found) {
      const fits = this.fits(found.item);
      return {
        title: NAMES[found.item],
        at: above(found.model.position, found.item === 'uvLamp' ? 0.91 : mountedFuse(found) ? 0.46 : 0.7),
        ready: fits,
      };
    }
    const chest = this.nearestChest();
    if (this.chestId !== null) {
      const open = this.named(`chest-${this.chestId}`);
      return open && { title: 'Sandığı kapat', at: open.localToWorld(new THREE.Vector3(0, 1.15, -0.62)), ready: true };
    }
    if (chest) return { title: 'Sandık', at: above(chest.at, 1.35), ready: true };
    return this.benchPrompt(false);
  }

  benchPrompt(tracker: boolean): Prompt | null {
    if (game.crafted || (tracker && !game.benchSeen)) return null;
    const at = this.at(BENCH.room, BENCH.x, 1.62, BENCH.z);
    if (!tracker && !this.near(at, 2.4)) return null;
    const materials = Object.keys(RECIPE) as Material[];
    const ready = materials.every((m) => this.counts[m] >= RECIPE[m]);
    const have = (m: Material) => Math.min(RECIPE[m],
      this.counts[m] + (tracker ? this.slots.filter((s) => s === m).length : 0));
    return {
      title: ready ? 'Üret' : 'Tezgâh',
      at,
      ready,
      needs: materials.map((m) => ({
        label: NAMES[m], have: have(m), need: RECIPE[m], met: have(m) >= RECIPE[m],
      })),
    };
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
    const slot = wants(this.slots[game.selected]) ? game.selected : this.slots.findIndex((s) => wants(s));
    const item = this.slots[slot] as Material | undefined;
    if (!item) return;
    this.slots[slot] = null;
    const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
    this.player.faceTowards(bench.x, bench.z);
    this.player.act('give');
    const to = this.benchSpot(this.placed.length);
    const model = createItemModel(item);
    this.counts[item]++;
    this.fly(model, this.hand(), to, () => {
      this.placed.push(model);
    });
  }

  private throwItem(): void {
    const item = this.slots[game.selected];
    if (!item || item === 'stone' || game.lampOut || this.busy) return;
    this.slots[game.selected] = null;
    this.player.act('throw');
    const room = this.player.currentRoomId;
    const c = this.world.rooms[room].center;
    const yaw = this.player.group.rotation.y;
    const p = this.player.group.position;
    const off = new THREE.Vector2(p.x + Math.sin(yaw) * 2.4 - c.x, p.z + Math.cos(yaw) * 2.4 - c.z);
    off.clampLength(0, this.world.radius * 0.75);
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

  private fits(id: ItemId): boolean {
    return id === 'uvLamp' || id === 'boots' || this.slots.includes(null);
  }

  private refuse(text: string): void {
    showNotice(text);
    this.player.refuse();
  }

  private list(zone: Slot['zone']): Array<ItemId | null> {
    return zone === 'bag' ? this.slots : this.chest;
  }

  private slotOf(x: number, y: number): Slot | null {
    const target = document.elementFromPoint(x, y);
    const data = target?.closest<HTMLElement>('[data-slot]')?.dataset.slot;
    if (data) {
      const [zone, i] = data.split(':');
      return { zone: zone as Slot['zone'], i: Number(i) };
    }
    if (!(target instanceof HTMLCanvasElement)) return null;
    const chest = this.chestId === null ? null : this.named(`chest-${this.chestId}`);
    if (!chest) return null;
    this.ray.setFromCamera(new THREE.Vector2((x / window.innerWidth) * 2 - 1, 1 - (y / window.innerHeight) * 2), this.camera);
    const height = chest.localToWorld(new THREE.Vector3(0, 0.4, 0)).y;
    const hit = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    if (!hit) return null;
    chest.worldToLocal(hit);
    if (Math.abs(hit.x) > 0.68 || Math.abs(hit.z) > 0.455) return null;
    return { zone: 'chest', i: (hit.x > 0 ? 1 : 0) + (hit.z > 0 ? 2 : 0) };
  }

  private grab(e: PointerEvent): void {
    this.endDrag();
    const from = this.chestAt ? this.slotOf(e.clientX, e.clientY) : null;
    const id = from && this.list(from.zone)[from.i];
    if (!this.chestAt || !from || !id || e.button !== 0) return;
    e.preventDefault();
    const ghost = document.createElement('img');
    ghost.src = this.icons.get(id) ?? '';
    ghost.style.cssText = 'position:fixed;width:64px;height:64px;margin:-32px 0 0 -32px;pointer-events:none;z-index:800';
    document.body.append(ghost);
    this.drag = { from, ghost, x: e.clientX, y: e.clientY };
    document.body.classList.add('chest-dragging');
    this.moveGhost(e);
  }

  private moveGhost(e: PointerEvent): void {
    if (!this.drag) return;
    this.drag.ghost.style.left = `${e.clientX}px`;
    this.drag.ghost.style.top = `${e.clientY}px`;
  }

  private drop(e: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    this.endDrag();
    let to = this.slotOf(e.clientX, e.clientY);
    if (!to) return;
    if (to.zone === drag.from.zone && to.i === drag.from.i) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) return;
      const zone = drag.from.zone === 'bag' ? 'chest' : 'bag';
      const i = this.list(zone).indexOf(null);
      if (i < 0) {
        this.refuse(zone === 'bag' ? 'Envanter dolu' : 'Sandık dolu');
        return;
      }
      to = { zone, i };
    }
    this.transfer(drag.from, to);
  }

  private endDrag(): void {
    this.drag?.ghost.remove();
    document.body.classList.remove('chest-dragging');
    this.drag = null;
  }

  private transfer(from: Slot, to: Slot): void {
    if (this.busy || !this.chestAt) return;
    const a = this.list(from.zone)[from.i];
    const b = this.list(to.zone)[to.i];
    if (!a) return;
    if ((to.zone === 'chest' && a === 'bridge') || (from.zone === 'chest' && b === 'bridge')) {
      this.refuse('Sandığa sığmıyor');
      return;
    }
    this.list(from.zone)[from.i] = b;
    this.list(to.zone)[to.i] = a;
    if (from.zone !== to.zone) {
      game.lampOut = false;
      game.selected = from.zone === 'bag' ? from.i : to.i;
      this.player.faceTowards(this.chestAt.x, this.chestAt.z);
      this.player.act(to.zone === 'chest' ? 'give' : 'reach');
      this.player.sfx(to.zone === 'chest' ? 'itemPut' : 'itemTake');
    }
    this.render();
  }

  private named(name: string): THREE.Object3D | null {
    return this.roomBuilder.named.get(name) ?? this.scene.getObjectByName(name) ?? null;
  }

  private nearestChest(): { id: number; at: THREE.Vector3 } | null {
    const room = this.player.currentRoomId;
    for (const id of CHEST_ROOMS) {
      if (id !== room) continue;
      const chest = this.named(`chest-${id}`);
      if (!chest) return null;
      const at = chest.getWorldPosition(new THREE.Vector3());
      return this.near(at, CHEST_REACH) ? { id, at } : null;
    }
    return null;
  }

  private openChest(id: number, at: THREE.Vector3): void {
    this.chestId = id;
    this.chestAt = at;
    document.body.classList.add('chest-interaction');
    const chest = this.named(`chest-${id}`);
    if (chest) {
      chest.userData.open = true;
      this.fillChest(chest, 0);
    }
    this.seat.position.copy(this.camera.position);
    this.seat.turn.copy(this.camera.quaternion);
    this.view = 0;
    this.player.cine = true;
    this.player.setChestView(true);
    setChestOpen(true);
    this.player.sfx('chestOpen');
    this.render();
  }

  closeChest(): void {
    if (this.chestId === null) return;
    this.endDrag();
    this.chestId = null;
    this.chestAt = null;
    document.body.classList.remove('chest-interaction');
    this.player.cine = false;
    this.player.setChestView(false);
    for (const tag of this.tags) tag.style.display = 'none';
    setChestOpen(false);
    this.player.sfx('chestClose');
    this.render();
  }

  private updateChest(dt: number): void {
    for (const id of CHEST_ROOMS) {
      const chest = this.named(`chest-${id}`);
      if (!chest) continue;
      chest.userData.open = this.chestId === id;
      if (this.chestId === id || this.player.currentRoomId === id) this.fillChest(chest, dt);
    }
    if (this.chestId !== null && this.player.mauled) this.closeChest();
    this.frameChest(dt);
  }

  private frameChest(dt: number): void {
    const open = this.chestId !== null;
    if (!open && this.view <= 0) return;
    this.view = THREE.MathUtils.clamp(this.view + (open ? dt : -dt) / 0.45, 0, 1);
    const k = THREE.MathUtils.smoothstep(this.view, 0, 1);
    const chest = this.named(`chest-${this.chestId ?? this.player.currentRoomId}`);
    if (!chest) return;
    const eye = chest.localToWorld(new THREE.Vector3(0, 2.15, 1.5));
    const look = new THREE.Matrix4().lookAt(eye, chest.localToWorld(new THREE.Vector3(0, 0.35, 0)), new THREE.Vector3(0, 1, 0));
    const turn = new THREE.Quaternion().setFromRotationMatrix(look);
    if (open) {
      this.camera.position.lerpVectors(this.seat.position, eye, k);
      this.camera.quaternion.slerpQuaternions(this.seat.turn, turn, k);
    } else {
      this.camera.position.lerp(eye, k);
      this.camera.quaternion.slerp(turn, k);
      return;
    }
    this.camera.updateMatrixWorld();
    this.tags.forEach((tag, i) => {
      const id = this.chest[i];
      tag.style.display = id && this.view >= 1 ? 'block' : 'none';
      if (!id) return;
      const at = chest.localToWorld(new THREE.Vector3(i % 2 ? 0.34 : -0.34, 0.78, i < 2 ? -0.23 : 0.23)).project(this.camera);
      tag.textContent = NAMES[id];
      tag.style.left = `${((at.x + 1) / 2) * window.innerWidth}px`;
      tag.style.top = `${((1 - at.y) / 2) * window.innerHeight}px`;
    });
  }

  private fillChest(chest: THREE.Object3D, dt: number): void {
    const holder = chest.getObjectByName('chest-items');
    if (!holder) return;
    const key = this.chest.join();
    if (holder.userData.key !== key) {
      const before: Array<ItemId | null> | undefined = holder.userData.items;
      holder.userData.key = key;
      holder.userData.items = [...this.chest];
      holder.clear();
      this.chest.forEach((id, i) => {
        if (!id) return;
        const model = createItemModel(id);
        const bounds = new THREE.Box3().setFromObject(model);
        const size = bounds.getSize(new THREE.Vector3());
        const scale = Math.min(1.6, 0.55 / size.x, 0.38 / size.z, 0.42 / size.y);
        model.scale.setScalar(scale);
        const y = 0.29 - bounds.min.y * scale;
        model.position.set(i % 2 ? 0.34 : -0.34, y + (before && before[i] !== id ? 0.6 : 0), i < 2 ? -0.23 : 0.23);
        model.userData.y = y;
        holder.add(model);
      });
    }
    for (const model of holder.children) {
      model.position.y = THREE.MathUtils.damp(model.position.y, model.userData.y, 12, dt);
    }
  }

  private cell(id: ItemId | null, label: string, active: boolean, slot?: string): HTMLElement {
    const cell = document.createElement('div');
    cell.className = 'hud-card';
    cell.style.cssText = `position:relative;width:64px;height:64px;font-size:10px;padding:2px 5px;${active ? 'border-color:rgba(255,255,255,.85);' : 'opacity:.7;'}`;
    cell.textContent = label;
    if (slot) {
      cell.dataset.slot = slot;
      if (this.chestAt) {
        cell.style.pointerEvents = 'auto';
      }
    }
    if (id) {
      const img = document.createElement('img');
      img.src = this.icons.get(id) ?? '';
      const large = (slot === 'bag:0' || slot === 'bag:1') && id.startsWith('core');
      img.style.cssText = large ? 'position:absolute;inset:0;width:64px;height:64px'
        : 'position:absolute;inset:4px;width:56px;height:56px';
      img.draggable = false;
      cell.append(img);
    }
    return cell;
  }

  private render(): void {
    if (!this.showHud) return;
    const tools: HTMLElement[] = [];
    if (game.headsetTaken) tools.push(this.cell('headset', actionLabel('headset'), game.headsetOn));
    if (game.hasUv) tools.push(this.cell('uvLamp', actionLabel('lamp'), game.lampOut));
    if (game.hasBoots) tools.push(this.cell('boots', 'SHIFT', this.player.boosting));
    if (tools[0]) tools[0].style.marginLeft = '22px';
    this.bar.replaceChildren(
      ...this.slots.map((id, i) => this.cell(id, String(i + 1), i === game.selected && !game.lampOut, `bag:${i}`)),
      ...tools,
    );
  }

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
    take.model.userData.pulse?.(0, false);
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
      this.place({ item: 'bridge', room: BENCH.room, x: BENCH.x, z: BENCH.z, y: 1.2 });
    }
  }

  update(time: number): void {
    if (this.slots.includes(null)) bagFull.at = Number.NEGATIVE_INFINITY;
    const dt = Math.min(0.05, time - this.last);
    this.last = time;
    this.animate(dt);
    this.animateTake(dt);
    this.headset.update(dt, this.player.mode === 'first');
    if (this.player.currentRoomId !== 20) {
      this.slots.forEach((s, i) => {
        if (s === 'stone') this.slots[i] = null;
      });
    }
    if (this.showHud) {
      const barKey = `${game.headsetTaken}:${game.hasBoots}:${this.player.boosting}:${game.headsetOn}:${game.selected}:${this.slots.join()}:${actionLabel('lamp')}:${actionLabel('headset')}`;
      if (this.bar.dataset.head !== barKey) {
        this.bar.dataset.head = barKey;
        this.render();
      }
    }
    for (const p of this.pickups) {
      const mounted = mountedFuse(p);
      const inLens = p.item === 'coreLight' && p.room === 32 && p.x === 0 && p.z === 0 && p.y === 1.26;
      const onStand = p.item === 'uvLamp';
      const lowered = p.item === 'valve' && p.room === 27;
      const y = (onStand ? LAMP_FLOAT_Y : lowered ? carrier.y : (p.y ?? 0.7)) + Math.sin(time * 2) * (lowered ? 0 : 0.06);
      const spot = onStand ? lampStandOffset(this.world.radius) : p;
      p.model.position.copy(this.at(p.room, spot.x, y, spot.z));
      if (inLens) {
        const room = this.world.rooms[32];
        p.model.scale.setScalar(2.28);
        p.model.position.y = 1.9;
        p.model.rotation.z = Math.PI;
        p.model.rotation.y = -room.edgeAngles[room.neighbors.indexOf(31)];
      } else if (mounted) {
        p.model.position.y = -0.98;
        p.model.rotation.y = Math.PI / 2;
      } else if (p.item === 'boots' && p.room === 17) {
        p.model.position.copy(this.at(17, 0, 0.47, -0.05));
        p.model.rotation.y = 0;
      } else p.model.rotation.y = time;
      const available = !inLens && !mounted && !(p.item === 'boots' && p.room === 17);
      p.model.userData.pulse(dt, available && p.room === this.player.currentRoomId && !this.player.mauled);
      const sealed = (p.item === 'seal' && this.player.seals.active)
        || (mounted && !game.hatchOpen)
        || (p.item === 'valve' && (!game.openLocks.includes('bolme') || (p.room === 27 && carrier.y > 0.75)))
        || (p.item === 'coreWater' && p.room === 13 && p.y === 1)
        || (p.item === 'coreLight' && !game.openLocks.includes('isik'));
      p.model.visible = (!p.needs || this.has(p.needs)) && !sealed;
    }
    this.updateChest(dt);

    const selected = this.slots[game.selected] ?? null;
    this.player.holding = game.lampOut ? 'uvLamp' : selected;
    this.player.uvEnabled = game.lampOut && this.player.lampReady;
    const item = game.lampOut || this.player.lampRaise > 0.2 ? 'uvLamp' : selected;
    const first = this.player.mode === 'first';
    setItemModelTime(time);
    this.syncHeld(item, first);
    const held = item === 'coreLight' ? this.held : undefined;
    const installed = game.openLocks.includes('core2');
    const source = held ?? (installed ? this.roomBuilder.named.get('installed-prism')
      : this.tweens.find(t => t.model.name === 'light-core')?.model
        ?? this.pickups.find(p => p.item === 'coreLight' && p.model.visible)?.model);
    lightSurfaces(source, time, held ? this.player.yaw : 0, installed ? 7.2 : 4.8);
  }

  private syncHeld(item: ItemId | null, first: boolean): void {
    const heldKey = `${item}:${first}`;
    const carry = item === 'gear' || item === 'bridge' || item === 'wood' || item === 'bag';
    const parent: THREE.Object3D = first ? this.camera : carry ? this.player.carryAnchor : this.player.handAnchor;
    if (this.held) this.held.visible = this.chestId === null && !this.player.mauled && !this.player.seals.active;
    if (heldKey === this.heldKey && (!this.held || this.held.parent === parent)) return;
    this.heldKey = heldKey;
    this.held?.removeFromParent();
    this.player.lamp = null;
    this.held = item ? createItemModel(item) : null;
    if (!this.held) return;
    if (first && item === 'coreLight') {
      this.held.scale.setScalar(0.82);
      this.held.position.set(0.235,-0.15,-0.60);
      this.held.rotation.set(-0.1,-0.24,0);
    } else if (first && item === 'bridge') {
      this.held.scale.setScalar(0.83);
      this.held.position.set(0.115, -0.235, -0.77);
      this.held.rotation.set(0.24, -0.19, -0.055);
    } else if (carry) {
      const gear = item === 'gear';
      this.held.scale.setScalar(first ? (gear ? 1.24 : 0.92) : (gear ? 2.12 : 1.28));
      this.held.position.set(0, first ? -0.21 : 0.025, first ? -0.68 : 0.035);
      this.held.rotation.set(first ? -0.24 : 0.12, item === 'wood' ? Math.PI / 2 : 0, 0);
    } else if (item === 'uvLamp') {
      if (first) { this.held.position.set(0.28, -0.24, -0.55); this.held.rotation.y = Math.PI; }
      else this.held.position.set(0, -0.29, 0);
    } else {
      const flat = item === 'seal' || item === 'valve';
      const upright = item === 'fuse';
      const lift = item === 'nails' || item === 'rope' ? 0.055 : 0.085;
      if (first) {
        this.held.position.set(0.235, -0.175, -0.52);
        this.held.rotation.set(upright ? 1.3 : -0.2, flat ? -0.28 : 0, 0);
      } else {
        this.held.position.set(0, -0.255, lift);
        this.held.rotation.x = upright ? 0 : Math.PI / 2;
      }
    }
    this.held.visible = this.chestId === null && !this.player.mauled && !this.player.seals.active;
    parent.add(this.held);
    if (item === 'uvLamp') this.player.lamp = this.held;
  }
}
