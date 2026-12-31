import { actionLabel, matchesAction, type PlayerController } from './Controller';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { coreInventory } from '../Core/CoreBridge';
import { game, type ItemId, type RoomState, type WorldState, type Spawn, BRIDGE_COST as RECIPE, CONFIG, POOL_ROOMS, CHEST_ROOMS, SEAL_SITE, LAMP_STAND, BENCH, MAINTENANCE, carrier, bagFull, lampStandOffset, quarantine, recoveryPickups, saveGame, sealCharges } from '../Core/World';
import { beacon, type RoomBuilder } from '../Rooms/RoomCore';
import { cursorMode, renderIcons, setChestOpen, showNotice, type Prompt } from '../UI/UI';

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
type InventoryCommand =
  | { action: 'add'; item: ItemId }
  | { action: 'transfer'; from: Slot; to: Slot }
  | { action: 'bench' }
  | { action: 'seal'; key: string }
  | { action: 'unlock'; key: string; room: number }
  | { action: 'quarantine'; room: number }
  | { action: 'throw' | 'scatter' };
type InventoryState = Pick<typeof game, 'slots' | 'chest' | 'counts' | 'selected' | 'crafted' | 'hasUv' | 'headsetTaken' | 'hasBoots' | 'openLocks' | 'lampOut'>;
type InventoryResult = { state: InventoryState; scattered: ItemId[] } & (
  | { status: 'deposited'; item: Material; pickup: null }
  | { status: 'thrown'; item: ItemId; pickup: null }
  | { status: 'dropped'; item: null; pickup: Spawn }
  | { status: 'applied' | 'ignored' | 'full' | 'bridge' | 'crafted' | 'already'; item: null; pickup: null }
);

function applyInventory(command: InventoryCommand): InventoryResult {
  const { slots, chest, counts, selected, crafted, hasUv, headsetTaken, hasBoots, openLocks, lampOut } = game;
  const state: InventoryState = { slots, chest, counts, selected, crafted, hasUv, headsetTaken, hasBoots, openLocks, lampOut };
  const result = coreInventory<InventoryResult>({ ...command, state });
  if (result.status === 'applied' || result.status === 'crafted' || result.status === 'deposited' || result.status === 'dropped' || result.status === 'thrown') {
    const next = result.state;
    slots.splice(0, slots.length, ...next.slots);
    chest.splice(0, chest.length, ...next.chest);
    openLocks.splice(0, openLocks.length, ...next.openLocks);
    Object.assign(counts, next.counts);
    Object.assign(game, next, { slots, chest, counts, openLocks });
    if (result.pickup) game.pickups.push(result.pickup);
  }
  return result;
}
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
    private readonly findPoolStones: (room: RoomState) => THREE.Vector2[],
    private readonly showHud = true,
  ) {
    this.icons = showHud ? renderIcons(ALL, createItemModel) : new Map();
    scene.add(camera);
    game.lampOut = false;
    for (const s of game.pickups) this.show(s);
    this.restoreBench();
    this.headset = new HeadsetWear(createItemModel('headset'), camera, player);
    this.bar.className = 'hotbar';
    for (const tag of this.tags) {
      tag.style.cssText = 'position:fixed;transform:translate(-50%,-100%);display:none;pointer-events:none;z-index:20;font:600 15px "Segoe UI",sans-serif;color:#fff;text-shadow:0 1px 3px #000,0 0 6px #000;white-space:nowrap';
    }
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
    const result = applyInventory({ action: 'quarantine', room: this.player.currentRoomId });
    if (result.status === 'dropped') {
      this.show(result.pickup);
      showNotice('Çanta dolu. Mühür yerde. G ile yer açıp E ile al.');
    }
    this.render();
  }

  unlockDoor(key: string, room: number): boolean {
    const { status } = applyInventory({ action: 'unlock', key, room });
    if (status === 'applied') this.render();
    return status === 'applied' || status === 'already';
  }

  scatter(room: number): boolean {
    const { scattered } = applyInventory({ action: 'scatter' });
    const drops = scattered.map((item, i) => ({ item, room, x: -1.6 + i * 0.8, z: 2.6 }));
    game.journalRecovery = [...recoveryPickups(), ...drops];
    game.pickups.push(...drops);
    for (const pickup of drops) this.show(pickup);
    this.render();
    return drops.length > 0;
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
    return applyInventory({ action: 'add', item: id }).status === 'applied';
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
        this.add(found.item);
        this.render();
        this.taking = { model: found.model, from: found.model.position.clone(), turn: found.model.quaternion.clone(), t: 0, clicked: false };
        this.player.act('take');
        return;
      }
      this.player.act('reach');
      this.fly(found.model, found.model.position.clone(), this.hand(), () => {
        found.model.removeFromParent();
        if (!this.add(found.item)) this.place(found.source);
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
      if (found.item !== 'uvLamp' && !game.journalFinds?.includes(found.source)) {
        (game.journalFinds ??= []).push(found.source);
        saveGame();
      }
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
    return this.benchPrompt();
  }

  private benchPrompt(): Prompt | null {
    if (game.crafted) return null;
    const at = this.at(BENCH.room, BENCH.x, 1.62, BENCH.z);
    if (!this.near(at, 2.4)) return null;
    const materials = Object.keys(RECIPE) as Material[];
    const ready = materials.every((m) => this.counts[m] >= RECIPE[m]);
    const deliver = game.slots.some(item => materials.some(m => m === item && this.counts[m] < RECIPE[m]));
    return {
      title: ready ? 'Köprüyü kur' : deliver ? 'Parçayı teslim et' : 'Köprü tezgâhı',
      at,
      ready: ready || deliver,
      needs: materials.map((m) => ({
        label: NAMES[m], have: this.counts[m], need: RECIPE[m], met: this.counts[m] >= RECIPE[m],
      })),
    };
  }

  private useBench(): void {
    const result = applyInventory({ action: 'bench' });
    if (result.status === 'crafted') {
      const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
      this.player.faceTowards(bench.x, bench.z);
      this.craftTime = 0;
      return;
    }
    if (result.status !== 'deposited') return;
    const bench = this.at(BENCH.room, BENCH.x, 0, BENCH.z);
    this.player.faceTowards(bench.x, bench.z);
    this.player.act('give');
    const to = this.benchSpot(this.placed.length);
    const model = createItemModel(result.item);
    this.fly(model, this.hand(), to, () => {
      this.placed.push(model);
    });
  }

  private throwItem(): void {
    if (this.busy) return;
    const result = applyInventory({ action: 'throw' });
    if (result.status !== 'thrown') return;
    const { item } = result;
    this.player.act('throw');
    const room = this.player.currentRoomId;
    const c = this.world.rooms[room].center;
    const yaw = this.player.group.rotation.y;
    const p = this.player.group.position;
    const off = new THREE.Vector2(p.x + Math.sin(yaw) * 2.4 - c.x, p.z + Math.cos(yaw) * 2.4 - c.z);
    off.clampLength(0, this.world.radius * 0.75);
    if (POOL_ROOMS.includes(room)) {
      const stones = this.findPoolStones(this.world.rooms[room]);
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
    const to = this.slotOf(e.clientX, e.clientY);
    if (!to) return;
    if (to.zone === drag.from.zone && to.i === drag.from.i) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) return;
      this.moveToOtherSide(drag.from);
      return;
    }
    this.transfer(drag.from, to);
  }

  private moveToOtherSide(from: Slot): void {
    if (!this.chestAt || !this.list(from.zone)[from.i]) return;
    const zone = from.zone === 'bag' ? 'chest' : 'bag';
    const i = this.list(zone).indexOf(null);
    if (i < 0) {
      this.refuse(zone === 'bag' ? 'Çanta dolu' : 'Sandık dolu');
      return;
    }
    this.transfer(from, { zone, i });
  }

  private endDrag(): void {
    this.drag?.ghost.remove();
    document.body.classList.remove('chest-dragging');
    this.drag = null;
  }

  private transfer(from: Slot, to: Slot): void {
    if (this.busy || !this.chestAt) return;
    const { status } = applyInventory({ action: 'transfer', from, to });
    if (status === 'bridge') {
      this.refuse('Sandığa sığmıyor');
      return;
    }
    if (status !== 'applied') return;
    saveGame();
    if (from.zone !== to.zone) {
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
    if (!game.journalChest) {
      game.journalChest = true;
      saveGame();
    }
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

  private cell(id: ItemId | null, label: string, active: boolean, slot?: Slot, toolName?: string): HTMLElement {
    const cell = document.createElement(slot && this.chestAt ? 'button' : 'div');
    cell.className = 'inventory-slot';
    cell.classList.toggle('is-selected', active);
    cell.classList.toggle('is-empty', !id && !toolName);
    const key = document.createElement('kbd');
    key.textContent = label;
    cell.append(key);
    const name = document.createElement('span');
    name.className = 'inventory-name';
    name.textContent = id ? NAMES[id] : toolName ?? 'Boş';
    if (slot) {
      cell.dataset.slot = `${slot.zone}:${slot.i}`;
      if (cell instanceof HTMLButtonElement) {
        cell.type = 'button';
        cell.tabIndex = id ? 0 : -1;
        cell.setAttribute('aria-label', `${slot.zone === 'bag' ? 'Çanta' : 'Sandık'} ${slot.i + 1} · ${name.textContent}`);
        if (id) cell.addEventListener('click', event => { if (event.detail === 0) this.moveToOtherSide(slot); });
      }
    }
    if (id && this.icons.has(id)) {
      const img = document.createElement('img');
      img.src = this.icons.get(id)!;
      img.alt = '';
      img.draggable = false;
      cell.append(img);
    } else if (toolName) {
      const sign = document.createElement('i');
      sign.className = 'inventory-key';
      sign.setAttribute('aria-hidden', 'true');
      cell.append(sign);
    }
    cell.append(name);
    return cell;
  }

  private tray(label: string, items: HTMLElement[]): HTMLElement {
    const tray = document.createElement('section');
    tray.className = 'inventory-tray';
    const title = document.createElement('b');
    title.textContent = label;
    const row = document.createElement('div');
    row.className = 'inventory-slots';
    row.append(...items);
    tray.append(title, row);
    return tray;
  }

  private render(): void {
    if (!this.showHud) return;
    const focus = this.bar.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.slot : undefined;
    const tools: HTMLElement[] = [];
    if (game.headsetTaken) tools.push(this.cell('headset', actionLabel('headset'), game.headsetOn));
    if (game.hasUv) tools.push(this.cell('uvLamp', actionLabel('lamp'), game.lampOut));
    if (game.hasBoots) tools.push(this.cell('boots', 'SHIFT', this.player.boosting));
    if (game.openLocks.includes(MAINTENANCE.key)) tools.push(this.cell(null, '', false, undefined, 'Bakım anahtarı'));
    const bag = this.slots.map((id, i) => this.cell(id, String(i + 1), i === game.selected && !game.lampOut, { zone: 'bag', i }));
    const trays = [this.tray(`Çanta · ${this.slots.filter(Boolean).length}/${this.slots.length}`, bag)];
    if (this.chestAt) {
      const cells = this.chest.map((id, i) => this.cell(id, String(i + 1), false, { zone: 'chest', i }));
      trays.push(this.tray(`Ortak sandık · ${this.chest.filter(Boolean).length}/${this.chest.length}`, cells));
    }
    if (tools.length) trays.push(this.tray('Aletler', tools));
    this.bar.classList.toggle('has-chest', !!this.chestAt);
    this.bar.replaceChildren(...trays);
    if (this.chestAt) {
      const hint = document.createElement('small');
      hint.className = 'inventory-help';
      hint.textContent = 'Tıkla veya Enter · Boş göze aktar     Sürükle · Gözü seç';
      this.bar.append(hint);
    }
    if (focus) this.bar.querySelector<HTMLElement>(`[data-slot="${focus}"]`)?.focus({ preventScroll: true });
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
      const barKey = `${game.headsetTaken}:${game.hasUv}:${game.lampOut}:${game.hasBoots}:${game.openLocks.includes(MAINTENANCE.key)}:${this.player.boosting}:${game.headsetOn}:${game.selected}:${this.slots.join()}:${this.chestAt ? this.chest.join() : '-'}:${actionLabel('lamp')}:${actionLabel('headset')}`;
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

type V = [number, number, number];

function createKit() {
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
  return {
    g, mat, add, box, rod, ring,
    steel: mat('#aab6c4', 0.85, 0.3),
    dark: mat('#252c38', 0.6, 0.45),
    wood: mat('#8a6240', 0, 0.9),
    rope: mat('#c9b37e', 0, 1),
    brass: mat('#c69738', 0.8, 0.35),
  };
}

function buildUvLamp(): THREE.Group {
  const { g, mat, add, box, rod, ring, steel, dark } = createKit();
  add(rod(0.035, 0.035, 0.19), dark);
  for (const z of [-0.06, -0.035, -0.01]) add(ring(0.037, 0.005), steel, [0, 0, z]);
  add(rod(0.058, 0.037, 0.06), steel, [0, 0, 0.12]);
  add(rod(0.047, 0.047, 0.008), mat('#8f4dff', 0, 0.2, 2), [0, 0, 0.153]);
  add(box(0.02, 0.012, 0.035), mat('#ff5d5d'), [0, 0.04, 0.03]);
  return g;
}

function buildHeadset(): THREE.Group {
  const { g, mat, add, rod, ring, dark } = createKit();
  add(ring(0.12, 0.016, Math.PI), dark);
  add(ring(0.105, 0.012, Math.PI * 0.6), mat('#39424f'), [0, 0, 0], [0, 0, Math.PI * 0.2]);
  for (const s of [-1, 1]) {
    add(rod(0.058, 0.058, 0.04), dark, [s * 0.125, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.044, 0.016), mat('#4a3b35', 0, 1), [s * 0.1, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.032, 0.005), mat('#7dffea', 0, 0.3, 1.2), [s * 0.147, -0.025, 0], [0, Math.PI / 2, 0]);
  }
  return g;
}

const cache = new Map<ItemId, THREE.Group>();

const coreTime = { value: 0 };

export function createItemModel(id: ItemId): THREE.Group {
  let base = cache.get(id);
  if (!base) cache.set(id, (base = build(id)));
  return base.clone();
}

function build(id: ItemId): THREE.Group {
  if (id === 'uvLamp') return buildUvLamp();
  if (id === 'headset') return buildHeadset();
  const { g, mat, add, box, rod, ring, steel, dark, wood, rope, brass } = createKit();
  switch (id) {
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
    case 'bridge':
      for (let i = -2; i <= 2; i++) add(rod(0.036, 0.036, 0.46 - Math.abs(i) * 0.025, 10), wood, [i * 0.074, 0, 0]);
      for (const z of [-0.13, 0.13]) {
        add(box(0.4, 0.022, 0.045), rope, [0, 0.042, z]);
        for (let i = -2; i <= 2; i++) add(rod(0.008, 0.008, 0.012, 6), steel, [i * 0.074, 0.056, z], [Math.PI / 2, 0, 0]);
      }
      break;
    case 'fuse': {
      const glass = mat('#bfe9ff', 0.1, 0.05, 0.15);
      Object.assign(glass, { transparent: true, opacity: 0.28, depthWrite: false });
      add(rod(0.042, 0.042, 0.14, 24), glass);
      const turns = Array.from({ length: 97 }, (_, i) => {
        const a = (i / 96) * Math.PI * 16;
        return new THREE.Vector3(Math.cos(a) * 0.022, Math.sin(a) * 0.022, (i / 96 - 0.5) * 0.11);
      });
      const wire = mat('#ff9d2e', 0.6, 0.3, 1.6);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(turns), 192, 0.0035, 6), wire);
      for (const s of [-1, 1]) {
        add(rod(0.006, 0.006, 0.03, 6), wire, [0.011, 0, s * 0.062]);
        add(rod(0.05, 0.05, 0.04, 24), brass, [0, 0, s * 0.088]);
        add(ring(0.047, 0.006), steel, [0, 0, s * 0.07]);
        add(rod(0.018, 0.018, 0.022), steel, [0, 0, s * 0.117]);
      }
      break;
    }
    case 'seal':
      add(rod(0.085, 0.085, 0.025, 6), brass);
      add(ring(0.058, 0.008), dark, [0, 0, 0.016]);
      add(new THREE.OctahedronGeometry(0.035), mat('#ff6f6f', 0.2, 0.2, 1.2), [0, 0, 0.025]);
      for (const s of [-1, 1]) add(ring(0.078, 0.005), mat('#ffba62', 0.3, 0.2, 1.4), [0, 0, s * 0.014]);
      break;
    case 'gear': {
      add(ring(0.085, 0.028), brass);
      add(rod(0.03, 0.03, 0.05), steel);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(box(0.04, 0.035, 0.035), brass, [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], [0, 0, a]);
        if (i % 3 === 0) add(box(0.075, 0.016, 0.02), brass, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [0, 0, a]);
      }
      const pieces = g.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && m.material === brass);
      const merged = mergeGeometries(pieces.map(m => {
        m.updateMatrix();
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        return geo.applyMatrix4(m.matrix);
      }));
      g.remove(...pieces);
      add(merged,brass);
      break;
    }
    case 'valve': {
      const red = mat('#ba382c', 0.48, 0.35);
      add(ring(0.125, 0.019), red);
      for (let i = 0; i < 3; i++) add(box(0.24, 0.019, 0.021), red, [0, 0, 0], [0, 0, i * Math.PI / 3]);
      add(rod(0.038, 0.038, 0.056, 6), steel);
      add(rod(0.019, 0.019, 0.059, 6), dark);
      break;
    }
    case 'coreWater': {
      const fluid = new THREE.ShaderMaterial({
        uniforms: { clock: coreTime },
        vertexShader: `
          uniform float clock;
          varying vec3 p, n, v;
          void main() {
            p = normal;
            n = normalMatrix * normal;
            float wave = sin(9.*p.y+clock*2.)*cos(7.*p.x-clock)*sin(p.z*8.+clock);
            vec4 pos = modelViewMatrix * vec4(position*(1.+0.038*wave),1.);
            v = -pos.xyz;
            gl_Position = projectionMatrix * pos;
          }`,
        fragmentShader: `
          uniform float clock;
          varying vec3 p, n, v;
          void main() {
            vec3 q = p*5.;
            for(int i=1;i<5;i++) q += sin(q.yzx*float(i)+clock*0.72)/float(i);
            float foam = pow(1.-abs(sin(q.x+q.y+q.z)),5.);
            float rim = pow(1.-max(0.,dot(normalize(n),normalize(v))),2.);
            gl_FragColor = vec4(mix(vec3(.006,.12,.42),vec3(.19,1.,1.),.2+.18*sin(q.y)+foam*.65+rim),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      add(new THREE.SphereGeometry(0.158, 48, 32), fluid);
      const film = mat('#92edff', 0.15, 0.09, 0.4);
      Object.assign(film, { transparent: true, opacity: 0.19, depthWrite: false });
      add(new THREE.SphereGeometry(0.166, 36, 24), film);
      break;
    }
    case 'coreSound': {
      const metal = mat('#101522', 0.72, 0.22, 0.05);
      metal.onBeforeCompile = shader => {
        shader.uniforms.clock = coreTime;
        shader.vertexShader = 'uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          vec3 axis = normalize(vec3(cos(clock*.76),sin(clock*.92),sin(clock*.76)));
          float r = acos(clamp(abs(dot(normal,axis)),0.,1.));
          float wave = sin(39.*r-clock*4.);
          float pit = (1.-smoothstep(.18,1.14,r))*(.16+.085*tanh(4.*wave)+.04*sin(clock*3.));
          vec3 transformed = position*(1.-pit+.018*sin(normal.y*18.+clock*2.));
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
          #include <normal_fragment_begin>
          normal = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        `);
      };
      add(new THREE.SphereGeometry(0.17, 112, 80), metal);
      break;
    }
    case 'coreLight': {
      const lens = new THREE.ShaderMaterial({
        uniforms: { clock: coreTime },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `
          varying vec3 facet;
          void main() {
            facet = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          }`,
        fragmentShader: `
          uniform float clock;
          varying vec3 facet;
          void main() {
            float radius = length(facet.xy);
            float a = atan(facet.y,facet.x+0.00001);
            float phase = a + clock*.43 + facet.z*12.;
            vec3 glass = 0.5 + 0.5*cos(phase + vec3(0.,-2.0944,2.0944));
            float bevel = pow(abs(cos(3.*a)),12.);
            vec3 color = .055 + .5*glass*glass + .2*bevel;
            gl_FragColor = vec4(mix(vec3(1.),color,smoothstep(.035,.098,radius)),.62);
            #include <colorspace_fragment>
          }`,
      });
      add(rod(0.182, 0.182, 0.064, 3), lens);
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI * 2 / 3;
        add(box(0.316, 0.013, 0.072), brass, [-0.091*Math.sin(a), 0.091*Math.cos(a), 0], [0, 0, a]);
      }
      prismHeart(g);
      break;
    }
    case 'stone':
      add(new THREE.DodecahedronGeometry(0.09), mat('#8b858c', 0.95, 0, 0.08));
      break;
    case 'boots':
      for (const x of [-0.08, 0.08]) {
        add(box(0.11, 0.18, 0.12), dark, [x, 0.07, -0.03]);
        add(box(0.12, 0.07, 0.24), dark, [x, -0.04, 0.03]);
        add(box(0.13, 0.025, 0.26), dark, [x, -0.09, 0.03]);
        add(box(0.122, 0.032, 0.138), brass, [x, 0.14, -0.03]);
        add(box(0.124, 0.045, 0.084), steel, [x, -0.035, 0.119]);
        for (const y of [0.015, 0.052, 0.089]) add(box(0.085, 0.012, 0.016), rope, [x, y, 0.032]);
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

function setItemModelTime(time: number): void {
  coreTime.value = time;
}

const origin = new Float32Array(4);
const phase = new Float32Array(2);
const point = new THREE.Vector3();

for (const shader of [THREE.ShaderLib.standard, THREE.ShaderLib.physical]) {
  Object.assign(shader.uniforms, { prismOrigin: { value: origin }, prismPhase: { value: phase } });
  shader.fragmentShader = 'uniform vec4 prismOrigin;\nuniform vec2 prismPhase;\n' +
    shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      if (prismOrigin.w > 0.0) {
        vec3 toPrism = (viewMatrix * vec4(prismOrigin.xyz, 1.)).xyz + vViewPosition;
        float dist2 = dot(toPrism, toPrism);
        if (dist2 < prismOrigin.w * prismOrigin.w) {
          float dist = sqrt(max(0.0001, dist2));
          vec3 beam = toPrism / dist;
          vec3 delta = -toPrism * mat3(viewMatrix);
          float angle = atan(delta.z, delta.x + 0.0001);
          float hue = angle + prismPhase.x + 1.08 * sin(delta.y * 1.25 + dist * 1.32 + prismPhase.y)
            + 0.5 * sin(delta.x * 1.5 - delta.z * 0.86 + prismPhase.y);
          vec3 tint = 0.5 + 0.5 * cos(hue + vec3(0., -2.0944, 2.0944));
          tint = mix(vec3(1.), tint*tint, smoothstep(0.08,0.69,length(delta.xz)));
          float face = max(0.,dot(normal,beam));
          float fade = 1. - smoothstep(0.04, 1., dist / prismOrigin.w);
          float power = fade * fade * (0.11 + face * 0.89) / (1. + 0.26*dist2);
          totalEmissiveRadiance += tint * (0.34 + diffuseColor.rgb) * power * 1.9;
        }
      }
    `);
}

function lightSurfaces(source: THREE.Object3D | undefined, time: number, yaw: number, radius: number) {
  origin[3] = 0;
  if (!source) return;
  for (let node: THREE.Object3D | null = source; node; node = node.parent) {
    if (!node.visible) return;
  }
  source.getWorldPosition(point).toArray(origin);
  origin[3] = radius;
  phase[0] = time * 0.38 + yaw;
  phase[1] = time * 0.57;
}

function prismHeart(group: THREE.Group) {
  group.name = 'light-core';
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, transparent:true, depthWrite:false }));
  heart.renderOrder = 1;
  group.add(heart);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const aura = ctx.createRadialGradient(96,96,0,96,96,96);
  aura.addColorStop(0,'#ffffff');
  aura.addColorStop(0.14,'#fffef5ff');
  aura.addColorStop(0.21,'#ffeab4a0');
  aura.addColorStop(0.34,'#a9edff44');
  aura.addColorStop(0.63,'#bf94ff20');
  aura.addColorStop(1,'#977aff00');
  ctx.fillStyle = aura;
  ctx.fillRect(0,0,192,192);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false, toneMapped:false,
  }));
  halo.scale.setScalar(0.58);
  halo.renderOrder = 2;
  group.add(halo);
}

const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const IMPACT = 0.94;
const PALM = new THREE.Vector3(0, -0.269, 0.064);
const UP = new THREE.Vector3(0, 1, 0);
const FRONT = new THREE.Vector3(0, 0, 1);
const SIZE = 2.1;

type Reader = { door: THREE.Group; key: string };

export class SealSequence {
  private readonly seal = createItemModel('seal');
  private readonly from = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly palm = new THREE.Vector3();
  private readonly view = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly face = new THREE.Quaternion();
  private reader?: Reader;
  private t = -1;
  private spin = 0;

  constructor(private readonly p: PlayerController) {}

  get active(): boolean { return this.t >= 0; }

  reset(): void {
    if (this.active) this.p.cine = false;
    this.t = -1;
    this.reader = undefined;
    this.seal.removeFromParent();
    quarantine.catching = false;
    quarantine.impact = -1;
  }

  private begin(): void {
    const p = this.p;
    this.t = 0;
    p.releaseKeys();
    p.cine = true;
    game.lampOut = false;
    p.body.visible = true;
    p.clearTrail();
    this.from.copy(p.group.position);
    this.side.crossVectors(UP, this.forward);
    p.group.rotation.y = Math.atan2(this.forward.x, this.forward.z);
  }

  unlock(door: THREE.Group, key: string): void {
    if (!game.slots.includes('seal') || this.active || this.p.locked || game.openLocks.includes(key)) return;
    this.reader = { door, key };
    this.target.copy(door.position).setY(1.24);
    this.forward.set(Math.sin(door.rotation.y), 0, Math.cos(door.rotation.y));
    if (this.p.group.position.clone().sub(door.position).dot(this.forward) > 0) this.forward.negate();
    this.begin();
  }

  update(dt: number): void {
    const p = this.p;
    const scene = p.group.parent;
    if (!scene) return;
    const center = p.world.rooms[22].center;
    if (!this.active) {
      if (p.currentRoomId !== 22 || game.openLocks.includes('kasa')) {
        if (this.seal.parent) this.seal.removeFromParent();
        return;
      }
      this.target.set(center.x + SEAL_SITE.x, 0, center.z + SEAL_SITE.z);
      this.spin += dt;
      if (this.seal.parent !== scene) scene.add(this.seal);
      this.seal.position.copy(this.target).setY(1.62 + 0.06 * Math.sin(2 * this.spin));
      this.seal.rotation.set(0, this.spin * 1.9, 0);
      this.seal.scale.setScalar(SIZE);
      if (!quarantine.armed || quarantine.left <= 0 || p.locked || p.mauled || p.usingStation) return;
      this.forward.subVectors(this.target, p.group.position).setY(0);
      if (this.forward.length() > 2.25) return;
      if (this.forward.lengthSq() < 0.01) this.forward.set(1, 0, 0);
      this.forward.normalize();
      quarantine.catching = true;
      this.begin();
      return;
    }
    const before = this.t;
    this.t += dt;
    if (this.reader) this.openDoor(before, this.reader);
    else this.capture(before);
  }

  private carry(contact: number, grounded: boolean): void {
    const hand = this.p.sealRig.arms[0].elbow;
    hand.localToWorld(this.palm.copy(PALM));
    const scene = this.p.group.parent!;
    if (this.seal.parent !== scene) scene.add(this.seal);
    const blend = grounded ? smooth(this.t, 0.19, 0.4) : 1;
    this.seal.position.copy(this.target).setY(1.62).lerp(this.palm, blend);
    this.focus.copy(this.target);
    if (grounded) this.focus.y = 0.27;
    else this.focus.addScaledVector(this.forward, -0.18);
    this.seal.position.lerp(this.focus, contact);
    hand.getWorldQuaternion(this.rotation);
    this.face.setFromUnitVectors(FRONT, grounded ? UP : this.view.copy(this.forward).negate());
    this.seal.quaternion.copy(this.rotation).slerp(this.face, contact);
    if (grounded && blend < 1) {
      this.face.setFromAxisAngle(UP, this.spin * 1.9);
      this.seal.quaternion.slerp(this.face, 1 - blend);
    }
    this.seal.scale.setScalar(mix(SIZE, 0.88, blend) + contact * 0.36);
  }

  private capture(before: number): void {
    const p = this.p, t = this.t;
    if (p.currentRoomId !== 22 || (!game.openLocks.includes('kasa') && quarantine.left <= 0)) { this.reset(); return; }
    const { hips, spine, head, legs, arms } = p.sealRig;
    const leap = Math.min(1, t / 0.71);
    const air = 4 * leap * (1 - leap);
    const reach = smooth(t, 0.03, 0.34) * (1 - smooth(t, 0.47, 0.81));
    const down = smooth(t, 0.54, IMPACT) * (1 - smooth(t, 1.19, 1.85));
    const show = smooth(t, 1.4, 1.92) * (1 - smooth(t, 2.33, 2.74));
    const contact = smooth(t, 0.76, IMPACT) * (1 - smooth(t, 1.18, 1.44));
    this.view.copy(this.target).addScaledVector(this.forward, -0.62).addScaledVector(this.side, -0.24);
    p.group.position.lerpVectors(this.from, this.view, 1 - (1 - leap) ** 2);
    p.group.position.y = this.from.y * (1 - leap) + air * 0.52 + 0.22 * smooth(t, 0.52, 0.73);
    hips.position.y = mix(0.82, 0.43, down);
    spine.rotation.set(0.23 * air + 1.05 * down, 0, -0.09 * air);
    head.rotation.x = -0.36 * air - 0.5 * down + 0.22 * show;
    legs.forEach((l, i) => {
      l.hip.rotation.x = (i ? 0.28 : -1.05) * air - (i ? 0.25 : 1.54) * down;
      l.knee.rotation.x = 1.03 * air + (i ? 1.75 : 1.6) * down;
      l.ankle.rotation.x = -0.5 * air - (i ? 1.4 : 0.1) * down;
    });
    arms[0].shoulder.rotation.set(-1.72 * reach - 1.42 * down - 0.72 * show, 0, 0.05);
    arms[0].elbow.rotation.x = -0.16 - 1.42 * show;
    arms[1].shoulder.rotation.set(0.95 * air - 0.6 * down, 0, -0.28 - air * 0.48);
    arms[1].elbow.rotation.x = -0.35 - 0.54 * down;
    this.carry(contact, true);
    if (before < IMPACT && t >= IMPACT) quarantine.impact = IMPACT - before;
    this.view.copy(this.target).addScaledVector(this.side, 3.2 - 1.95 * show)
      .addScaledVector(this.forward, 0.94 + 0.54 * show).setY(1.51 + air * 0.45 - 0.62 * down);
    this.focus.copy(p.group.position).addScaledVector(this.forward, 0.35);
    this.focus.y += 0.94 - 0.58 * down;
    this.focus.lerp(this.palm, show * 0.82);
    p.camera.position.copy(this.view);
    p.camera.lookAt(this.focus);
    if (t >= 2.74) this.finish();
  }

  private openDoor(before: number, reader: Reader): void {
    const p = this.p, t = this.t;
    const arm = p.sealRig.arms[0];
    const reach = smooth(t, 0.24, 0.74) * (1 - smooth(t, 1.03, 1.49));
    const contact = smooth(t, 0.54, 0.76) * (1 - smooth(t, 0.9, 1.16));
    this.view.copy(this.target).setY(0).addScaledVector(this.forward, -0.74).addScaledVector(this.side, -0.26);
    p.group.position.lerpVectors(this.from, this.view, smooth(t, 0, 0.42));
    p.sealRig.spine.rotation.x = 0.16 * reach;
    arm.shoulder.rotation.set(-1.6 * reach, 0, 0);
    arm.elbow.rotation.x = -0.14;
    this.carry(contact, false);
    this.view.copy(this.target).addScaledVector(this.forward, -1.56).addScaledVector(this.side, 1.38).setY(1.56);
    p.camera.position.copy(this.view);
    p.camera.lookAt(this.target);
    if (before < 0.76 && t >= 0.76 && applyInventory({ action: 'seal', key: reader.key }).status === 'applied') {
      reader.door.userData.sealGlow.color.set('#73ffab');
      p.sealClick();
      saveGame();
    }
    if (game.openLocks.includes('muhur')) this.seal.scale.multiplyScalar(1 - smooth(t, 0.84, 1.45));
    if (t >= 1.68) {
      if (game.openLocks.includes('muhur')) showNotice('Mühür tükendi');
      else showNotice('Mühür · ' + sealCharges() + ' yük kaldı');
      this.finish();
    }
  }

  private finish(): void {
    const p = this.p;
    p.group.position.y = 0;
    p.yaw = p.group.rotation.y;
    p.pitch = -0.16;
    this.reset();
    p.poseCamera();
  }
}
