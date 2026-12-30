import * as THREE from 'three';
import { CAP_H, FRAME_W, doorOpening, batchDecor, type RoomModule, type Ladder, type Box, type RoomPlayerState, type RoomRuntime, type RoomUvState, LASER_PERIOD, PLATE_W, PLATE_H, PLATE_LIFT, drawDoorPlate } from './RoomKit';
import { createRoomFloor, roomAccent } from './RoomFloor';
import { architectureKit, dressRoom } from './RoomArchitecture';
import { RoomView } from './RoomView';
import { room00 } from './Room00';
import { room01 } from './Room01';
import { room02 } from './Room02';
import { room03 } from './Room03';
import { room04 } from './Room04';
import { room05 } from './Room05';
import { createFrequencyDoor } from './Room05Models';
import { room06 } from './Room06';
import { room07 } from './Room07';
import { room09 } from './Room09';
import { room11 } from './Room11';
import { room10 } from './Room10';
import { room22 } from './Room22';
import { room13, room23 } from './Room13_23';
import { room19 } from './Room19';
import { room20 } from './Room20';
import { soundRooms } from './Room24_25';
import { room27 } from './Room27';
import { room29 } from './Room29';
import { DOME_RADIUS, lightRooms } from './Room30_31_32_33';
import { chestRooms } from './Room08_12_14_18';
import { room21 } from './Room21';
import { storyRooms } from './Room15_16_17_26_28_34_35_36';
import { CONFIG, type WorldState, type RoomState, POOL_ROOMS, poolRadius, edgeAllowsPass, type EdgeMode, driftNumber, driftPlate, ROOM_DEFS, game } from '../Core/World';
import { DoorSystem, type Opening } from '../Core/Doors';
import type { Prompt } from '../UI/Hud';

const MODULES: RoomModule[] = [room00, room01, room02, room03, room04, room05, room06, room07, room09, room10, room11, room13, room19, room20, room21, room22, room23, ...soundRooms, room27, room29, ...lightRooms, ...chestRooms, ...storyRooms];

export const ROOMS: Record<number, RoomModule> = Object.fromEntries(
  MODULES.map((m) => [m.id, m]),
);

if (MODULES.length !== ROOM_DEFS.length || ROOM_DEFS.some(room => !ROOMS[room.id])) {
  throw new Error('Oda kaydı eksik veya tekrarlı.');
}

export function getRoomModule(id: number): RoomModule | undefined {
  return ROOMS[id];
}

export type WallSegment = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
};

const PLINTH_H = 0.18;
export const DUCT_RADIUS = 1.3;
const PILLAR_EXTRA = 0.14;
const STEP = Math.PI / 3;

type Materials = Record<
  | "floor"
  | "floorAlt"
  | "spawn"
  | "inlay"
  | "inlaySpawn"
  | "wall"
  | "trim"
  | "plinth"
  | "frame"
  | "line"
  | "locked"
  | "glow"
  | "drift"
  | "ceiling",
  THREE.MeshStandardMaterial
>;

export class RoomBuilder {
  readonly scene: THREE.Scene;
  readonly world: WorldState;
  readonly roomGroups: Map<number, THREE.Group> = new Map();
  readonly collisionSegments: WallSegment[] = [];
  readonly roomObstacles: Box[] = [];
  readonly roomLadders: Ladder[] = [];
  readonly named = new Map<string, THREE.Object3D>();
  private readonly roomOverrideGroups = new Map<number, THREE.Group>();
  private readonly roomPrompts: (() => Prompt | null)[] = [];
  private aimCacheRoom = -1;
  private aimCache: THREE.Object3D[] = [];

  private mats!: Materials;
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly labelMats: THREE.MeshBasicMaterial[] = [];
  private readonly roomGroups3d: THREE.Group[] = [];
  private readonly roomDisposers: Array<() => void> = [];
  private readonly roomUpdaters: Array<{ roomId: number; run: NonNullable<RoomRuntime["update"]>; always: boolean }> = [];
  private shell = new THREE.Group();
  private pillars: THREE.Vector2[] = [];
  private view?: RoomView;
  private activeRoomId = -1;
  private doors: DoorSystem | null = null;
  private gridAngle = 0;
  private radius = 0;

  constructor(scene: THREE.Scene, world: WorldState) {
    this.scene = scene;
    this.world = world;
  }

  build(): void {
    this.clear();
    this.createMaterials();
    this.measureGrid();
    this.doors = new DoorSystem();
    const kit = architectureKit();
    this.roomDisposers.push(kit.dispose);

    for (const room of this.world.rooms) {
      const group = new THREE.Group();
      group.name = `room-${room.id}`;
      group.position.set(room.center.x, 0, room.center.z);

      this.addFloor(group, room);
      this.addEdges(group, room);
      this.addPillars(this.shell, room);
      const batch=batchDecor(group,this.shell,new Set([this.mats.wall,this.mats.plinth,this.mats.locked]));
      this.roomDisposers.push(batch.dispose);
      this.shell=new THREE.Group();
      const mod = getRoomModule(room.id);
      if (!mod?.openSky) this.addCeiling(group, room.id);
      const skin = dressRoom(kit, room, group, this.radius, !!mod?.openSky, !!mod?.unlitCeiling);
      this.roomDisposers.push(skin.dispose);
      if (skin.update) this.roomUpdaters.push({ roomId: room.id, run: skin.update, always: false });

      this.roomGroups.set(room.id, group);
      this.scene.add(group);
      this.addRoomOverride(room);
    }
    this.view=new RoomView(this.scene,this.world,this.roomGroups,this.roomOverrideGroups);
    this.indexNamed();
  }

  update(dt: number, uv: RoomUvState, player: RoomPlayerState): void {
    const old=this.activeRoomId;
    const changed = player.roomId !== old;
    this.activeRoomId = player.roomId;
    this.view?.updateVisibility(player.roomId,changed,player.position);
    for(const entry of this.roomUpdaters){
      if(entry.always || this.view?.live.has(entry.roomId) || (changed && old===entry.roomId)){
        entry.run(dt,uv,player);
      }
    }
    this.view?.refresh();
    this.doors?.update(dt, player);
    if (this.view?.live.has(6) || game.driftSolved) this.glitchSix(dt);
  }

  preview(id:number,dt:number,uv:RoomUvState,player:RoomPlayerState):void {
    if(this.activeRoomId!==id) this.view?.select(id);
    this.activeRoomId=id;
    for (const entry of this.roomUpdaters) if (entry.roomId === id) entry.run(dt, uv, player);
    this.view?.refresh();
  }

  endPreview(id:number):void {
    this.activeRoomId=id;
    this.view?.select(id);
  }

  settle(uv: RoomUvState, player: RoomPlayerState): void {
    for (let i = 0; i < 6; i++) {
      for (const entry of this.roomUpdaters) entry.run(1, uv, player);
    }
    this.view?.select(0, true);
    this.activeRoomId = -1;
  }

  roomRoots(id: number): THREE.Group[] {
    return [this.roomGroups.get(id), this.roomOverrideGroups.get(id)]
      .filter((group): group is THREE.Group => !!group);
  }

  doorPrompt(): Prompt | null {
    return (
      this.doors?.prompt() ??
      this.roomPrompts.map((p) => p()).find(Boolean) ??
      null
    );
  }

  aimRoots(roomId: number): THREE.Object3D[] {
    if (roomId === this.aimCacheRoom && this.aimCache.length > 0) return this.aimCache;
    const roots: THREE.Object3D[] = [];
    const room = this.world.rooms[roomId];
    const ids = new Set<number>([roomId, ...(room?.neighbors.filter((n): n is number => n !== null) ?? [])]);
    for (const id of ids) {
      const group = this.roomGroups.get(id);
      if (group) roots.push(group);
      const override = this.roomOverrideGroups.get(id);
      if (override) roots.push(override);
    }
    if (roots.length === 0 && this.scene) roots.push(this.scene);
    this.aimCacheRoom = roomId;
    this.aimCache = roots;
    return roots;
  }

  private addRoomOverride(room: RoomState): void {
    const mod = getRoomModule(room.id);
    if (!mod) return;
    const result = mod.build(room, this.radius, CONFIG.world.wallHeight);
    this.roomGroups3d.push(result.group);
    this.roomOverrideGroups.set(room.id, result.group);
    this.roomDisposers.push(result.dispose);
    this.roomObstacles.push(...result.obstacles);
    if (result.ladders) this.roomLadders.push(...result.ladders);
    if (result.prompt) this.roomPrompts.push(result.prompt);
    if (result.update) this.roomUpdaters.push({ roomId: room.id, run: result.update, always: !!getRoomModule(room.id)?.always });
    this.scene.add(result.group);
  }

  private six: { mat: THREE.MeshBasicMaterial; time: number; shown: string } | null = null;

  private sixLabel(): THREE.MeshBasicMaterial {
    this.six ??= { mat: this.createDoorLabelMaterial(6, true), time: 0, shown: "" };
    return this.six.mat;
  }

  private glitchSix(dt: number): void {
    const six = this.six;
    if (!six) return;
    six.time += dt;
    const tick = Math.floor(six.time * 7);
    const key = game.driftSolved ? "6" : String(tick);
    if (six.shown === key) return;
    six.shown = key;
    const map = six.mat.map as THREE.CanvasTexture;
    const canvas = map.image as HTMLCanvasElement;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const id = game.driftSolved ? 6 : driftPlate(tick, 3);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawDoorPlate(ctx, `${id}`, ROOM_DEFS[id].label, "#c59bff", "rgba(46, 22, 74, 0.94)");
    if (!game.driftSolved) {
      for (let i = 0; i < 3; i++) {
        const y = (tick * 37 + i * 53) % (canvas.height - 12);
        ctx.drawImage(canvas, 0, y, canvas.width, 10, ((tick + i) % 3 - 1) * 24, y, canvas.width, 10);
      }
    }
    map.needsUpdate = true;
  }

  private createDoorLabelMaterial(
    id: number,
    drift: boolean,
  ): THREE.MeshBasicMaterial {
    const canvas = document.createElement("canvas");
    canvas.width = 384;
    canvas.height = 176;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      drawDoorPlate(ctx, `${id}`, ROOM_DEFS[id].label, drift ? "#c59bff" : "#7ee7ff", drift ? "rgba(46, 22, 74, 0.94)" : "rgba(14, 22, 34, 0.94)");
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
    });
    this.labelMats.push(mat);
    return mat;
  }

  private addDoorLabels(
    edge: THREE.Group,
    roomId: number,
    neighbor: number | null,
    mode: EdgeMode,
  ): void {
    if (!CONFIG.world.showLabels || neighbor === null) {
      return;
    }
    const drift = mode === "drift";
    const y = this.doorTop() + PLATE_LIFT;
    const zOffset = CONFIG.world.wallThickness * 0.65 + 0.04;
    const geo = this.geometry(
      "door-label",
      () => new THREE.PlaneGeometry(PLATE_W, PLATE_H),
    );

    const toNeighborMat = neighbor === 6 ? this.sixLabel() : this.createDoorLabelMaterial(
      drift ? driftNumber(neighbor) : neighbor,
      drift,
    );
    const toNeighbor = new THREE.Mesh(geo, toNeighborMat);
    toNeighbor.position.set(0, y, -zOffset);
    toNeighbor.rotation.y = Math.PI;
    if (roomId !== 6) edge.add(toNeighbor);

    const toRoomMat = roomId === 6 ? this.sixLabel() : this.createDoorLabelMaterial(
      drift ? driftNumber(roomId) : roomId,
      drift,
    );
    const toRoom = new THREE.Mesh(geo, toRoomMat);
    toRoom.position.set(0, y, zOffset);
    if (neighbor !== 6) edge.add(toRoom);
  }

  private measureGrid(): void {
    this.gridAngle = Math.PI / 6;
    this.radius = CONFIG.world.hexRadius;
    for (const room of this.world.rooms) {
      const id = room.neighbors.find((n) => n !== null);
      if (id === undefined || id === null) {
        continue;
      }
      const other = this.world.rooms[id];
      const dx = other.center.x - room.center.x;
      const dz = other.center.z - room.center.z;
      this.gridAngle = ((Math.atan2(dz, dx) % STEP) + STEP) % STEP;
      this.radius = Math.hypot(dx, dz) / Math.sqrt(3);
      return;
    }
  }

  private directionTo(room: RoomState, neighbor: number): number {
    const other = this.world.rooms[neighbor];
    const angle = Math.atan2(
      other.center.z - room.center.z,
      other.center.x - room.center.x,
    );
    return (Math.round((angle - this.gridAngle) / STEP) + 6) % 6;
  }

  private indexNamed(): void {
    this.named.clear();
    this.scene.traverse((obj) => {
      if (obj.name) this.named.set(obj.name, obj);
    });
  }

  private clear(): void {
    this.view?.dispose();
    this.activeRoomId=-1;
    for (const group of this.roomGroups.values()) {
      this.scene.remove(group);
    }
    for (const group of this.roomGroups3d) {
      this.scene.remove(group);
    }
    for (const dispose of this.roomDisposers) {
      dispose();
    }
    this.roomGroups3d.length = 0;
    this.roomDisposers.length = 0;
    this.roomObstacles.length = 0;
    this.roomUpdaters.length = 0;
    this.roomPrompts.length = 0;
    this.roomLadders.length = 0;
    this.aimCacheRoom = -1;
    this.aimCache = [];
    this.doors?.dispose();
    this.doors = null;
    this.geometries.forEach((g) => g.dispose());
    this.geometries.clear();
    if (this.mats) {
      Object.values(this.mats).forEach((m) => m.dispose());
    }
    for (const mat of this.labelMats) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.six = null;
    this.labelMats.length = 0;
    this.pillars = [];
    this.roomGroups.clear();
    this.roomOverrideGroups.clear();
    this.named.clear();
    this.collisionSegments.length = 0;
  }

  private createMaterials(): void {
    const make = (
      color: THREE.ColorRepresentation,
      roughness = 0.85,
      metalness = 0.06,
      glow = 0,
    ): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive: new THREE.Color(glow > 0 ? color : "#000000"),
        emissiveIntensity: glow,
      });

    const w = CONFIG.world;
    const shade = (
      color: THREE.ColorRepresentation,
      amount: number,
    ): THREE.Color => new THREE.Color(color).multiplyScalar(amount);

    this.mats = {
      floor: make(w.floorColor, 0.95),
      floorAlt: make(shade(w.floorColor, 0.86), 0.95),
      spawn: make(shade(w.activeRoomColor, 0.45), 0.8),
      inlay: make(shade(w.floorColor, 1.35), 0.8),
      inlaySpawn: make(w.activeRoomColor, 0.6, 0.15, 0.5),
      wall: make(w.wallColor, 0.9),
      trim: make(w.wallTopColor, 0.65, 0.15),
      plinth: make(shade(w.wallColor, 0.55), 0.8, 0.1),
      frame: make(w.doorFrameColor, 0.45, 0.3),
      line: make(shade(w.wallTopColor, 0.8), 0.6, 0.2),
      locked: make("#a44a4a", 0.65, 0.2, 0.3),
      glow: make("#6fdcff", 0.3, 0.1, 0.9),
      drift: make("#a36bff", 0.3, 0.1, 0.8),
      ceiling: make(shade(w.wallColor, 0.7), 0.95, 0, 0.14),
    };
  }

  private addFloor(group: THREE.Group, room: RoomState): void {
    const thickness = CONFIG.world.floorThickness;
    const isSpawn = room.id === CONFIG.player.spawnRoom;
    if (room.id === 13) return;
    const ground = isSpawn ? this.mats.spawn : room.id % 3 === 0 ? this.mats.floorAlt : this.mats.floor;
    const finish = createRoomFloor(room, ground);
    if (finish) {
      this.roomUpdaters.push({ roomId: room.id, run: finish.update, always: false });
      this.roomDisposers.push(() => finish.material.dispose());
    }
    const base = finish?.material ?? ground;
    if (POOL_ROOMS.includes(room.id)) {
      const holed = this.geometry("holedFloor", () => {
        const shape = new THREE.Shape();
        for (let i = 0; i < 6; i++) {
          const a = this.gridAngle + STEP / 2 + i * STEP;
          const x = Math.cos(a) * this.radius;
          const y = -Math.sin(a) * this.radius;
          if (i === 0) shape.moveTo(x, y);
          else shape.lineTo(x, y);
        }
        const hole = new THREE.Path();
        hole.absarc(0, 0, poolRadius(this.radius), 0, Math.PI * 2, true);
        shape.holes.push(hole);
        return this.slab(shape, thickness);
      });
      this.add(group, holed, base).name = `floor-${room.id}`;
      return;
    }

    const custom = getRoomModule(room.id)?.floor;
    if (custom) {
      const shape = new THREE.Shape();
      for (let i = 0; i < 6; i++) {
        const a = this.gridAngle + STEP / 2 + i * STEP;
        const x = Math.cos(a) * this.radius;
        const y = -Math.sin(a) * this.radius;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      const { x, z, w, d } = custom.hole;
      shape.holes.push(new THREE.Path([
        new THREE.Vector2(x - w / 2, -z - d / 2), new THREE.Vector2(x - w / 2, -z + d / 2),
        new THREE.Vector2(x + w / 2, -z + d / 2), new THREE.Vector2(x + w / 2, -z - d / 2),
      ]));
      const geo = this.geometry(`floor-${room.id}`, () => this.slab(shape, thickness));
      this.add(group, geo, base).name = `floor-${room.id}`;
      return;
    }

    const floor = this.add(
      group,
      this.hexPrism(this.radius, thickness),
      base,
    );
    floor.position.y = -thickness / 2;
    floor.name = `floor-${room.id}`;

    if (!isSpawn && finish) return;
    const inlay = this.add(
      group,
      this.hexRing(0.62, 0.66, false),
      isSpawn ? this.mats.inlaySpawn : this.mats.inlay,
    );
    inlay.position.y = 0.01;
  }

  private addCeiling(group: THREE.Group, id: number): void {
    const vent = id === 0;
    if (!CONFIG.world.showCeiling) {
      return;
    }
    const height = CONFIG.world.wallHeight;
    const finish = this.mats.ceiling.clone();
    const tint = new THREE.Color(roomAccent(id) ?? (id === 13 ? '#82cbcd' : '#62daff'));
    if (getRoomModule(id)?.unlitCeiling) finish.color.multiplyScalar(0.54);
    else finish.color.lerp(tint, 0.036);
    finish.emissive.copy(finish.color);
    this.roomDisposers.push(() => finish.dispose());
    const ceiling = this.add(group, id === 5 ? this.ventCeiling(0.42) : id === 32 ? this.ventCeiling(DOME_RADIUS) : vent ? this.ventCeiling(DUCT_RADIUS) : this.hexCeiling(), finish);
    if (id === 15 || id === 31) {
      finish.color.set(id === 15 ? '#86c8bf' : '#9ca777');
      finish.emissive.copy(finish.color);
      finish.emissiveIntensity = id === 15 ? 0.24 : 0.09;
      finish.transparent = true;
      finish.opacity = 0.33;
      finish.depthWrite = false;
      finish.roughness = 0.14;
      finish.side = THREE.DoubleSide;
    }
    ceiling.position.y = height;
    ceiling.castShadow = false;
    ceiling.userData.ceiling = true;
    if (vent) {
      const duct = this.geometry("duct", () => new THREE.CylinderGeometry(DUCT_RADIUS, DUCT_RADIUS, 0.6, 24, 1, true));
      const collar = this.add(group, duct, this.mats.trim);
      collar.position.y = height + 0.25;
      collar.castShadow = false;
      collar.userData.ceiling = true;
      const lip = this.geometry("ductLip", () => new THREE.TorusGeometry(DUCT_RADIUS, 0.07, 8, 40).rotateX(Math.PI / 2));
      const rim = this.add(group, lip, this.mats.glow);
      rim.position.y = height - 0.03;
      rim.castShadow = false;
      rim.userData.ceiling = true;
    }
  }

  private addEdges(group: THREE.Group, room: RoomState): void {
    const apothem = (this.radius * Math.sqrt(3)) / 2;
    const byDirection: (number | undefined)[] = [];
    room.neighbors.forEach((n, i) => {
      if (n !== null) {
        byDirection[this.directionTo(room, n)] = i;
      }
    });

    for (let direction = 0; direction < 6; direction++) {
      const i = byDirection[direction];
      const neighbor = i === undefined ? null : room.neighbors[i];
      if (neighbor !== null && room.id > neighbor) {
        continue;
      }
      const angle = this.gridAngle + direction * STEP;
      const mode = i === undefined ? "closed" : room.edges[i];
      const open = neighbor !== null && edgeAllowsPass(mode);

      const edge = new THREE.Group();
      edge.position.set(
        Math.cos(angle) * apothem,
        0,
        Math.sin(angle) * apothem,
      );
      edge.rotation.y = -angle + Math.PI / 2;
      group.add(edge);

      if (open) {
        this.addDoorWall(edge, mode);
        this.addDoorLabels(edge, room.id, neighbor, mode);
        this.addDoorCollision(room, angle, apothem);
        this.addOpeningBody(room, angle, apothem, edge, mode);
      } else {
        if (room.id === 15 && neighbor === 31) {
          const h = CONFIG.world.wallHeight;
          const w = this.wallLength();
          const glass = new THREE.MeshStandardMaterial({color:'#91d9ca',transparent:true,opacity:0.16,roughness:0.12,depthWrite:false,side:THREE.DoubleSide});
          this.roomDisposers.push(()=>glass.dispose());
          const side=w*0.18, sill=0.26, lintel=1.04, clear=h-lintel-sill;
          const pane = this.add(edge,this.geometry('garden-window',()=>new THREE.PlaneGeometry(w-2*side,clear)),glass);
          pane.position.y=sill+clear/2;
          pane.castShadow=false;
          for(const sign of [-1,1]){
            this.box(edge,this.mats.wall,side,h,0.45,sign*(w-side)/2,h/2);
            this.box(edge,this.mats.frame,0.11,clear,0.22,sign*w*0.18,pane.position.y);
          }
          this.box(edge,this.mats.wall,w-2*side,lintel,0.45,0,h-lintel/2);
          this.box(edge,this.mats.trim,w-2*side,sill,0.45,0,sill/2);
          this.box(edge,this.mats.trim,w,0.14,0.53,0,h-lintel);
          this.addCap(edge);
        } else if (neighbor === null && getRoomModule(room.id)?.openSky) {
          this.addParapet(edge);
        } else if (neighbor !== null && mode === "locked") {
          this.addLockedWall(edge);
        } else {
          this.addSolidWall(edge);
        }
        this.addCollision(
          room,
          angle,
          apothem,
          -this.radius / 2,
          this.radius / 2,
        );
      }
    }
  }

  private wallLength(): number {
    return this.radius - CONFIG.world.wallThickness * 0.9;
  }

  private addWallBody(edge: THREE.Group, x0: number, x1: number): void {
    const t = CONFIG.world.wallThickness;
    const bodyTop = CONFIG.world.wallHeight - CAP_H;
    const width = x1 - x0;
    const x = (x0 + x1) / 2;

    this.box(
      edge,
      this.mats.plinth,
      width,
      PLINTH_H,
      t * 1.16,
      x,
      PLINTH_H / 2,
    );
    this.box(
      edge,
      this.mats.wall,
      width,
      bodyTop - PLINTH_H,
      t,
      x,
      (PLINTH_H + bodyTop) / 2,
    );
    this.box(
      edge,
      this.mats.line,
      width,
      0.04,
      t + 0.03,
      x,
      Math.min(1.05, bodyTop * 0.5),
    );
  }

  private addCap(edge: THREE.Group): void {
    const t = CONFIG.world.wallThickness;
    this.box(
      edge,
      this.mats.trim,
      this.wallLength(),
      CAP_H,
      t * 1.16,
      0,
      CONFIG.world.wallHeight - CAP_H / 2,
    );
  }

  private addSolidWall(edge: THREE.Group): void {
    const half = this.wallLength() / 2;
    this.addWallBody(edge, -half, half);
    this.addCap(edge);
  }

  private addParapet(edge: THREE.Group): void {
    const t = CONFIG.world.wallThickness;
    const length = this.wallLength();
    this.box(edge, this.mats.plinth, length, PLINTH_H, t * 1.16, 0, PLINTH_H / 2);
    this.box(edge, this.mats.wall, length, 0.62, t, 0, PLINTH_H + 0.31);
    this.box(edge, this.mats.trim, length, CAP_H, t * 1.5, 0, 0.8 + CAP_H / 2);
    for (let i = -4; i <= 4; i++) {
      this.box(edge, this.mats.frame, 0.06, 0.3, 0.06, (i * length) / 9, 1.07);
    }
    this.box(edge, this.mats.frame, length, 0.05, 0.1, 0, 1.24);
  }

  private doorWidth(): number {
    return doorOpening(this.radius).width;
  }

  private doorTop(): number {
    return doorOpening(this.radius).top;
  }

  private addOpening(edge: THREE.Group, frame: THREE.Material): void {
    const half = this.wallLength() / 2;
    const door = this.doorWidth();
    const t = CONFIG.world.wallThickness;
    const top = this.doorTop();
    const lintel = CONFIG.world.wallHeight - CAP_H - top;

    this.addWallBody(edge, -half, -door / 2);
    this.addWallBody(edge, door / 2, half);
    if (lintel > 0.01) {
      this.box(edge, this.mats.wall, door, lintel, t, 0, top + lintel / 2);
    }
    this.addCap(edge);

    const depth = t * 1.16 + 0.05;
    for (const sign of [-1, 1]) {
      this.box(
        edge,
        frame,
        FRAME_W,
        top - FRAME_W,
        depth,
        sign * (door / 2 - FRAME_W / 2),
        (top - FRAME_W) / 2,
      );
    }
    this.box(edge, frame, door, FRAME_W, depth, 0, top - FRAME_W / 2);
  }

  private addDoorWall(edge: THREE.Group, mode: EdgeMode): void {
    const drift = mode === "drift";
    this.addOpening(edge, this.mats.frame);

    const inner = this.doorWidth() - FRAME_W * 2;
    const light = drift ? this.mats.drift : this.mats.glow;
    this.box(
      edge,
      this.mats.plinth,
      inner,
      0.02,
      CONFIG.world.wallThickness,
      0,
      0.01,
    );
    this.box(edge, light, inner - 0.1, 0.012, 0.07, 0, 0.026);
    this.box(
      edge,
      light,
      inner - 0.1,
      0.03,
      0.07,
      0,
      this.doorTop() - FRAME_W - 0.015,
    );
  }

  private addLockedWall(edge: THREE.Group): void {
    this.addOpening(edge, this.mats.frame);
    const inner = this.doorWidth() - FRAME_W * 2;
    const height = this.doorTop() - FRAME_W;
    const t = CONFIG.world.wallThickness;
    this.box(edge, this.mats.locked, inner, height, t * 0.6, 0, height / 2);
    this.box(
      edge,
      this.mats.frame,
      inner,
      0.08,
      t * 0.6 + 0.05,
      0,
      height * 0.55,
    );
  }

  private addPillars(group: THREE.Group, room: RoomState): void {
    const radius = this.radius;
    const r = CONFIG.world.wallThickness * 0.9;
    const extra = CONFIG.world.showCeiling ? 0.02 : PILLAR_EXTRA;
    const height = CONFIG.world.wallHeight + extra - CAP_H;

    for (let i = 0; i < 6; i++) {
      const angle = this.gridAngle + i * STEP + STEP / 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const worldPos = new THREE.Vector2(room.center.x + x, room.center.z + z);
      if (this.pillars.some((p) => p.distanceTo(worldPos) < r)) {
        continue;
      }
      this.pillars.push(worldPos);

      const shaft = this.geometry(
        "pillar",
        () => new THREE.CylinderGeometry(r, r, height, 12),
      );
      this.add(group, shaft, this.mats.wall).position.set(x, height / 2, z);
      const cap = this.geometry(
        "pillarCap",
        () => new THREE.CylinderGeometry(r * 1.12, r * 1.12, CAP_H, 12),
      );
      this.add(group, cap, this.mats.trim).position.set(
        x,
        height + CAP_H / 2,
        z,
      );
    }
  }

  private addOpeningBody(
    room: RoomState,
    angle: number,
    apothem: number,
    edge: THREE.Group,
    mode: EdgeMode,
  ): void {
    const cx = room.center.x + Math.cos(angle) * apothem;
    const cz = room.center.z + Math.sin(angle) * apothem;
    const rot = Math.PI / 2 - angle;
    const width = this.doorWidth();
    const top = this.doorTop();
    const lintelTop = CONFIG.world.wallHeight - CAP_H;
    this.roomObstacles.push({
      x: cx,
      z: cz,
      w: width,
      d: CONFIG.world.wallThickness,
      y0: top,
      y1: lintelTop,
      rot,
    });
    const opening: Opening = {
      cx,
      cz,
      rot,
      width,
      top,
      parent: edge,
      phase: Math.random() * LASER_PERIOD,
    };
    if (mode === "panel") {
      this.roomObstacles.push(this.doors!.addPanel(opening, room.id === 5 ? createFrequencyDoor : undefined));
    } else if (mode === "laser") {
      this.doors!.addLaser(opening);
    }
  }

  private addDoorCollision(
    room: RoomState,
    angle: number,
    apothem: number,
  ): void {
    const half = this.radius / 2;
    const door = this.doorWidth() / 2;
    this.addCollision(room, angle, apothem, -half, -door);
    this.addCollision(room, angle, apothem, door, half);
  }

  private addCollision(
    room: RoomState,
    angle: number,
    apothem: number,
    from: number,
    to: number,
  ): void {
    const cx = room.center.x + Math.cos(angle) * apothem;
    const cz = room.center.z + Math.sin(angle) * apothem;
    const tx = -Math.sin(angle);
    const tz = Math.cos(angle);
    this.collisionSegments.push({
      ax: cx + tx * from,
      az: cz + tz * from,
      bx: cx + tx * to,
      bz: cz + tz * to,
    });
  }

  private geometry(
    key: string,
    create: () => THREE.BufferGeometry,
  ): THREE.BufferGeometry {
    let geo = this.geometries.get(key);
    if (!geo) {
      geo = create();
      this.geometries.set(key, geo);
    }
    return geo;
  }

  private slab(shape: THREE.Shape, depth: number): THREE.BufferGeometry {
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 48 })
      .rotateX(-Math.PI / 2)
      .translate(0, -depth, 0);
  }

  private hexPrism(radius: number, height: number): THREE.BufferGeometry {
    return this.geometry(`hex:${height}`, () => {
      const g = new THREE.CylinderGeometry(radius, radius, height, 6);
      g.rotateY(Math.PI / 3 - this.gridAngle);
      return g;
    });
  }

  private hexCeiling(): THREE.BufferGeometry {
    return this.geometry("ceiling", () => {
      const g = new THREE.CircleGeometry(
        this.radius,
        6,
        this.gridAngle + STEP / 2,
      );
      g.rotateX(Math.PI / 2);
      return g;
    });
  }

  private ventCeiling(radius: number): THREE.BufferGeometry {
    return this.geometry("ventCeiling" + radius, () => {
      const shape = new THREE.Shape();
      for (let i = 0; i <= 6; i++) {
        const a = this.gridAngle + STEP / 2 + i * STEP;
        const x = Math.cos(a) * this.radius;
        const y = Math.sin(a) * this.radius;
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      }
      shape.holes.push(new THREE.Path().absarc(0, 0, radius, 0, Math.PI * 2, true));
      return new THREE.ShapeGeometry(shape, 24).rotateX(Math.PI / 2);
    });
  }

  private hexRing(
    inner: number,
    outer: number,
    faceDown: boolean,
  ): THREE.BufferGeometry {
    return this.geometry(`ring:${inner}:${faceDown}`, () => {
      const corner = this.gridAngle + STEP / 2;
      const g = new THREE.RingGeometry(
        this.radius * inner,
        this.radius * outer,
        6,
        1,
        faceDown ? corner : -corner,
      );
      g.rotateX(faceDown ? Math.PI / 2 : -Math.PI / 2);
      return g;
    });
  }

  private add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  private box(
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
  ): void {
    const geo=this.geometry('unit-wall',()=>new THREE.BoxGeometry(1,1,1));
    const block=this.add(this.shell,geo,mat);
    block.position.set(x,y,0).applyQuaternion(parent.quaternion).add(parent.position);
    block.quaternion.copy(parent.quaternion);
    block.scale.set(w,h,d);
  }
}
