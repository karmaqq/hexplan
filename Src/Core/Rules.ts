import { tools } from '../Tools';
import * as THREE from 'three';
import { type WorldState, BRIDGE_BAY, CONFIG, DEFAULT_CONFIG, DOOR_RULES, DOORS, type DoorRule, type DoorType, driftGateReady, game, quarantine, recoveryRooms, visit } from './World';
import { matchesAction, type PlayerController } from '../Player/Controller';
import { KEEPER_MAUL } from '../Player/Keeper';
import { createItemModel, type ItemSystem, NAMES } from '../Player/Inventory';
import { cursorMode, type Prompt, type Requirement } from '../UI/UI';
import { type Box, type DeviceSound, type Maul, type RoomPlayerState, orientedTouches, beacon, LASER_HEIGHTS, PANEL_CLEAR, PANEL_HOLD, PANEL_REACH, PANEL_SLIDE_TIME, laserOn, laserWarning, panelOffset, drawClaws } from '../Rooms/RoomCore';

export type MechanicContext = {
  scene: THREE.Scene;
  world: WorldState;
  player: PlayerController;
  items: ItemSystem;
  cue: (name: "step" | "fail" | "solve", rate?: number) => void;
  slam?: (x?: number, z?: number) => void;
  clank?: (name: "chain" | "clank" | "unlatch" | "hiss", x: number, z: number) => void;
  effect?: RoomPlayerState['device'];
};

export type Mechanic = {
  update?: (dt: number) => Box[];
  prompt?: () => Prompt | null;
  dispose?: () => void;
};

const FRAME_W = 0.12;
const PANEL_THICKNESS = 0.16;
const LASER_THICKNESS = 0.06;
const BODY_CONTACT = 0.05;
const LASER_COLORS = { open: "#00ff3c", warn: "#ffd000", shut: "#ff0000" };

export type Opening = {
  cx: number;
  cz: number;
  rot: number;
  width: number;
  top: number;
  parent: THREE.Object3D;
  phase: number;
};

type Panel = {
  o: Opening;
  box: Box;
  mesh: THREE.Object3D;
  slide: number;
  progress: number;
  target: 0 | 1;
  hold: number;
};

type Laser = {
  o: Opening;
  zone: Box;
  mat: THREE.MeshStandardMaterial;
};

export class DoorSystem {
  private readonly panels: Panel[] = [];
  private readonly lasers: Laser[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private player: RoomPlayerState | null = null;
  private clock = 0;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (cursorMode() !== 'play' || !matchesAction(e, 'interact') || e.repeat || !this.player) return;
    if ((e.target as HTMLElement | null)?.tagName === "INPUT") return;
    const best = this.nearestPanel();
    if (!best || best.target === 1) return;
    best.target = 1;
    best.hold = PANEL_HOLD;
    this.player.face?.(best.o.cx, best.o.cz);
    this.player.act("push");
    this.player.mechanical("doorOpen");
  };

  private nearestPanel(): Panel | null {
    if (!this.player) return null;
    const p = this.player.position;
    let best: Panel | null = null;
    let bestDist = PANEL_REACH;
    for (const panel of this.panels) {
      const d = Math.hypot(p.x - panel.o.cx, p.z - panel.o.cz);
      if (d <= bestDist) {
        best = panel;
        bestDist = d;
      }
    }
    return best;
  }

  prompt(): Prompt | null {
    const panel = this.nearestPanel();
    if (!panel || panel.target === 1) return null;
    return {
      title: "Kapı",
      at: new THREE.Vector3(panel.o.cx, 1.7, panel.o.cz),
      ready: true,
    };
  }

  constructor() {
    window.addEventListener("keydown", this.onKey);
  }

  addPanel(o: Opening, model?: (width: number, height: number, depth: number) =>
    { group: THREE.Object3D; dispose(): void }): Box {
    const inner = o.width - FRAME_W * 2;
    const slide = o.width;
    let mesh: THREE.Object3D;
    if (model) {
      const visual = model(inner, o.top, PANEL_THICKNESS);
      mesh = visual.group;
      this.disposables.push(visual);
    } else {
      const geo = new THREE.BoxGeometry(inner, o.top, PANEL_THICKNESS);
      const mat = new THREE.MeshStandardMaterial({
        color: "#b8c6d6",
        roughness: 0.4,
        metalness: 0.45,
        emissive: new THREE.Color("#1d3550"),
        emissiveIntensity: 0.3,
      });
      mesh = new THREE.Mesh(geo, mat);
      this.disposables.push(geo, mat);
    }
    mesh.position.set(0, o.top / 2, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    o.parent.add(mesh);

    const box: Box = {
      x: o.cx,
      z: o.cz,
      w: inner,
      d: PANEL_THICKNESS,
      y0: 0,
      y1: o.top,
      rot: o.rot,
    };
    this.panels.push({ o, box, mesh, slide, progress: 0, target: 0, hold: 0 });
    return box;
  }

  addLaser(o: Opening): void {
    const inner = o.width - FRAME_W * 2;
    const mat = new THREE.MeshStandardMaterial({
      color: "#ff2d2d",
      emissive: new THREE.Color("#ff2d2d"),
      emissiveIntensity: 0.15,
      transparent: true,
      opacity: 0.9,
      toneMapped: false,
    });
    const beamGeo = new THREE.BoxGeometry(inner, 0.06, 0.06);
    this.disposables.push(beamGeo, mat);
    for (const h of LASER_HEIGHTS) {
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.position.set(0, h, 0);
      o.parent.add(beam);
    }
    const postGeo = new THREE.BoxGeometry(0.08, o.top, 0.1);
    const postMat = new THREE.MeshStandardMaterial({
      color: "#2a2f38",
      roughness: 0.6,
      metalness: 0.4,
    });
    this.disposables.push(postGeo, postMat);
    for (const sign of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sign * (inner / 2 + FRAME_W / 2), o.top / 2, 0);
      o.parent.add(post);
    }
    const zone: Box = {
      x: o.cx,
      z: o.cz,
      w: inner,
      d: LASER_THICKNESS,
      y0: 0,
      y1: CONFIG.world.wallHeight,
      rot: o.rot,
    };
    this.lasers.push({ o, zone, mat });
  }

  update(dt: number, player: RoomPlayerState): void {
    this.player = player;
    this.clock += dt;
    const p = player.position;
    const radius = CONFIG.player.radius;

    for (const panel of this.panels) {
      const near = Math.hypot(p.x - panel.o.cx, p.z - panel.o.cz);
      if (panel.target === 1) {
        if (near < PANEL_CLEAR) {
          panel.hold = PANEL_HOLD;
        } else {
          panel.hold -= dt;
          if (panel.hold <= 0) {
            panel.target = 0;
            player.mechanical("doorClose");
          }
        }
      }
      const step = dt / PANEL_SLIDE_TIME;
      panel.progress =
        panel.target === 1
          ? Math.min(1, panel.progress + step)
          : Math.max(0, panel.progress - step);
      const off = panelOffset(panel.progress, panel.slide);
      const { cos, sin } = {
        cos: Math.cos(panel.o.rot),
        sin: Math.sin(panel.o.rot),
      };
      panel.box.x = panel.o.cx + cos * off;
      panel.box.z = panel.o.cz - sin * off;
      panel.mesh.position.x = off;
    }

    for (const laser of this.lasers) {
      const on = laserOn(this.clock, laser.o.phase);
      const warn = laserWarning(this.clock, laser.o.phase);
      const flicker = warn && Math.floor(this.clock * 12) % 2 === 0;
      const color = on ? LASER_COLORS.shut : warn ? LASER_COLORS.warn : LASER_COLORS.open;
      laser.mat.color.set(color);
      laser.mat.emissive.set(color);
      laser.mat.emissiveIntensity = on ? 2 : warn ? (flicker ? 2 : 0.4) : 1.6;
      laser.mat.opacity = on || warn ? 1 : 0.85;
      if (!on || player.mauled || (__LOCAL__ && tools.ghostActive)) continue;
      if (!orientedTouches(laser.zone, p.x, p.z, radius)) continue;
      const top = p.y + CONFIG.player.height;
      const hit = LASER_HEIGHTS.some((h) => h > p.y + BODY_CONTACT && h < top);
      if (hit) {
        player.cue("fail");
        player.die?.('lazer');
        return;
      }
    }
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKey);
    for (const d of this.disposables) d.dispose();
    this.panels.length = 0;
    this.lasers.length = 0;
    this.disposables.length = 0;
    this.player = null;
  }
}

type Kind = DoorRule['kind'];

type Door = {
  a: number;
  b: number;
  flag?: string;
  type: DoorType;
  rule: DoorRule;
  group: THREE.Group;
  open: boolean;
  moat?: THREE.Group;
  bridge?: THREE.Group;
  marker?: THREE.Group;
  edge?: THREE.MeshBasicMaterial;
  sign?: { marker: THREE.Group; update: (dt: number, active: boolean) => void };
  from?: number;
  dungeon?: ReturnType<typeof createDungeonDoor>;
  style?: DoorStyle;
  pulled?: boolean;
  swing?: number;
  drive?: ReturnType<typeof clockwork>;
  lift?: number;
};

const LIFT_TIME = 1.8;
const keyOf = (flag: string) => (flag === 'ekip' ? 'exposed' : flag);

const ONE_WAY: DoorRule = { kind: "side" };

const COLORS: Record<Kind, string> = {
  seal: "#ff8a80",
  gear: "#c69738",
  bridge: "#1f8fb3",
  side: "#8b95a5",
  hatch: "#5b5f68",
};

export function createLockSystem(ctx: MechanicContext): Mechanic {
  const doors: Door[] = DOORS.filter((d) => d.flag || d.type === "T").map(
    (d) => {
      const rule = d.flag ? DOOR_RULES[d.flag] : ONE_WAY;
      if (!rule)
        throw new Error("Kapı kuralı eksik: " + d.flag);
      const flip = !!rule.from && !rule.from.includes(d.a);
      const style: DoorStyle | undefined =
        d.flag === "teras19" || d.flag === "parmaklik27" || d.flag === "kol21" ? "shortcut"
          : d.flag === "kacis20" ? "exit" : d.a === 7 && d.b === 20 ? "entry" : undefined;
      const dungeon = style ? createDungeonDoor(style) : undefined;
      const group = dungeon?.group ?? createBarrier(rule.kind);
      const drive = rule.kind === 'gear' ? clockwork(group) : undefined;
      ctx.scene.add(group);
      return {
        a: flip ? d.b : d.a,
        b: flip ? d.a : d.b,
        flag: d.flag,
        type: d.type,
        rule,
        group,
        drive,
        dungeon,
        style,
        open: !!d.flag && game.openLocks.includes(keyOf(d.flag)),
        ...(rule.kind === "bridge" ? createMoat(ctx.scene) : {}),
        sign: rule.kind === "bridge" ? createSign(ctx.scene) : undefined,
      };
    },
  );

  function createSign(scene: THREE.Scene) {
    const marker = new THREE.Group();
    scene.add(marker);
    return { marker, update: beacon(marker, 0, 2.1, 0, "use", 1.25) };
  }

  const canInteract = () => cursorMode() === 'play' && !ctx.player.locked && !ctx.player.mauled && !ctx.player.usingStation;
  const onKey = (e: KeyboardEvent): void => {
    if (!canInteract() || (e.target as HTMLInputElement | null)?.type === "text") return;
    if (matchesAction(e, 'interact') && !e.repeat) tryOpen();
  };
  window.addEventListener("keydown", onKey);

  function bridgeLanding(door: Door): THREE.Vector3 {
    const a = ctx.world.rooms[door.a].center;
    const b = ctx.world.rooms[door.b].center;
    const inset = BRIDGE_BAY.landing + BRIDGE_BAY.length + 0.3;
    const distance = Math.hypot(b.x - a.x, b.z - a.z);
    return new THREE.Vector3(
      (a.x + b.x) / 2 - (b.x - a.x) * inset / distance,
      0.95,
      (a.z + b.z) / 2 - (b.z - a.z) * inset / distance,
    );
  }

  function lockedNearby(): Door | undefined {
    const p = ctx.player.group.position;
    const room = ctx.player.currentRoomId;
    return doors.find(
      (d) =>
        d.flag &&
        !d.dungeon && (room === d.a || room === d.b) &&
        !d.open &&
        !(d.flag === "kasa" && quarantine.armed) &&
        (d.rule.kind === "bridge" && room === d.a
          ? p.y > -0.25 && Math.hypot(p.x - bridgeLanding(d).x, p.z - bridgeLanding(d).z) < BRIDGE_BAY.reach
          : Math.hypot(p.x - d.group.position.x, p.z - d.group.position.z) < 2.2),
    );
  }

  function hinged(): [Door, "shut" | "open" | "wrong"] | undefined {
    const p = ctx.player.group.position;
    const room = ctx.player.currentRoomId;
    const d = doors.find(
      (o) => o.dungeon && (room === o.a || room === o.b) &&
        Math.hypot(p.x - o.group.position.x, p.z - o.group.position.z) < 2.2,
    );
    if (!d) return;
    if (room !== d.a && !(d.style === "shortcut" && d.open)) return [d, "wrong"];
    return [d, d.pulled ? "open" : "shut"];
  }

  function requirements(rule: DoorRule): Requirement[] {
    const { item, from, needs, manual } = rule;
    const list: Requirement[] = [];
    if (from && !from.includes(ctx.player.currentRoomId)) {
      list.push({ label: "Diğer taraftan açılır", met: false });
    }
    if (needs && !game.openLocks.includes(needs)) list.push({ label: "Güç yok", met: false });
    if (rule.kind === "seal") {
      const ready = ctx.items.has('seal');
      list.push({ label: "Mühür", met: ready });
    } else if (item) {
      const have = ctx.items.has(item) ? 1 : 0;
      list.push({ label: NAMES[item], have, need: 1, met: have === 1 });
    }
    if (manual) list.push({ label: manual, met: false });
    return list;
  }

  function interaction(): { door: Door; needs: Requirement[] } | undefined {
    const hinge = hinged();
    if (hinge) {
      const [door, state] = hinge;
      if (state === "open") return;
      const label = door.style === "entry" ? "Geri dönülemez"
        : door.style === "exit" ? "Buradan girilmez" : "Diğer taraftan açılır";
      return { door, needs: state === "wrong" ? [{ label, met: false }] : [] };
    }
    const door = lockedNearby();
    if (door) return { door, needs: requirements(door.rule) };
  }

  function tryOpen(): void {
    const action = interaction();
    if (!action) return;
    const { door } = action;
    if (action.needs.some(need => !need.met)) {
      if (!door.dungeon) ctx.cue("fail");
      return;
    }
    if (door.dungeon) {
      if (door.flag && !door.open) {
        if (!ctx.items.unlockDoor(door.flag, ctx.player.currentRoomId)) return;
        door.open = true;
      }
      ctx.player.faceTowards(door.group.position.x, door.group.position.z);
      door.pulled = true;
      door.from = ctx.player.currentRoomId;
      if (door.flag === "kacis20") ctx.clank?.("unlatch", door.group.position.x, door.group.position.z);
      ctx.player.act("push");
      return;
    }
    ctx.player.faceTowards(door.group.position.x, door.group.position.z);
    if (door.rule.kind === 'seal') {
      ctx.player.seals.unlock(door.group, door.flag!);
      return;
    }
    if (!ctx.items.unlockDoor(door.flag!, ctx.player.currentRoomId)) {
      ctx.cue("fail");
      return;
    }
    if (door.drive) {
      const player = ctx.player;
      player.faceTowards(door.group.position.x, door.group.position.z);
      player.act('insert');
      player.cine = true;
      const start = player.carryAnchor.getWorldPosition(new THREE.Vector3());
      door.drive.begin(door.group.worldToLocal(start));
    }
    if(door.flag!=='disli'){
      for(const d of doors) if(d.flag===door.flag) d.open=true;
    }
    if(!door.drive) ctx.cue("solve");
  }

  return {
    prompt(): Prompt | null {
      const action = interaction();
      if (!action) return null;
      const { door, needs } = action;
      const { x, z } = door.group.position;
      return {
        title: door.rule.kind === "bridge" ? "Köprü geçidi" : door.rule.kind === "seal" ? "Mühürlü kapı" : "Kapı",
        at: door.rule.kind === "bridge" && ctx.player.currentRoomId === door.a ? bridgeLanding(door) : new THREE.Vector3(x, 1.7, z),
        ready: canInteract() && needs.every((r) => r.met),
        needs,
      };
    },
    update(dt:number): Box[] {
      const boxes: Box[] = [];
      const now = performance.now();
      for (const d of doors) {
        const unlocked = !!d.flag && !d.open && game.openLocks.includes(keyOf(d.flag));
        if (unlocked) d.open = true;
        const a = ctx.world.rooms[d.a].center;
        const b = ctx.world.rooms[d.b].center;
        const x = (a.x + b.x) / 2;
        const z = (a.z + b.z) / 2;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        d.group.rotation.y = yaw;
        const pocket = d.group.userData.pocket as THREE.Plane | undefined;
        if (pocket) {
          pocket.constant = CONFIG.world.doorHeight;
          d.group.traverse(node => {
            if (node instanceof THREE.Mesh && node.material instanceof THREE.Material && !node.material.clippingPlanes) {
              node.material.clippingPlanes = [pocket];
              node.material.needsUpdate = true;
            }
          });
        }
        if (unlocked && d.flag === "pres") {
          d.lift = -0.18;
        }
        if(unlocked && !d.dungeon && d.rule.kind!=="bridge" && d.flag!=="pres" && d.flag!=="kasa") d.lift=0;
        if (unlocked && d.flag === "ekip") d.lift = -0.2;
        if (unlocked && (d.flag === "kol34" || d.flag === "ekip")) ctx.clank?.("unlatch", x, z);
        const rising = d.lift !== undefined && d.lift < 1;
        if (rising) {
          d.lift = Math.min(1, d.lift! + dt / LIFT_TIME);
        }
        const lift = d.lift ?? 0;
        d.group.position.set(x, THREE.MathUtils.smoothstep(lift, 0, 1) * CONFIG.world.doorHeight, z);
        if (d.rule.kind === 'seal') {
          d.group.position.y = 0;
          const leaves = d.group.userData.leaves as THREE.Group[];
          leaves.forEach((leaf,i) => leaf.position.x = (i ? 1 : -1) * CONFIG.world.doorWidth * 0.5 * THREE.MathUtils.smoothstep(lift,0,1));
        }
        if (d.drive) {
          const time = d.drive.advance(dt);
          const progress = time < 0 ? Number(d.open) : THREE.MathUtils.smoothstep(time, 2.1, 4.2);
          d.group.position.set(x,0,z);
          if (time >= 0 && time < 4.2) {
            const camera = ctx.player.camera;
            camera.position.copy(d.group.localToWorld(new THREE.Vector3(1.24-0.12*time,1.72,-2.8)));
            camera.lookAt(d.group.localToWorld(new THREE.Vector3(0,1.12,0)));
            if (time-dt < 0.8 && time >= 0.8) ctx.clank?.('clank',x,z);
            if (time-dt < 1.24 && time >= 1.24) ctx.clank?.('hiss',x,z);
            if (time-dt < 1.95 && time >= 1.95) ctx.clank?.('chain',x,z);
          } else if (time >= 4.2 && time-dt < 4.2) ctx.player.cine = false;
          d.group.translateX(progress * (CONFIG.world.doorWidth + 0.1));
          d.lift = progress;
        }
        if (d.dungeon) {
          const { x: px, z: pz } = ctx.player.group.position;
          const room = ctx.player.currentRoomId;
          const side = (px - x) * Math.sin(yaw) + (pz - z) * Math.cos(yaw);
          if (d.pulled) {
            const passed = room !== d.from && Math.abs(side) > 2.2;
            const left = Math.hypot(px - x, pz - z) > 4.5 || (room !== d.a && room !== d.b);
            if (passed || left) d.pulled = false;
          }
          const before = d.swing ?? 0;
          d.swing = d.dungeon.update(dt, !!d.pulled, d.from === d.b ? 1 : -1);
          if (d.style === "entry" && before > 0 && d.swing === 0 && room === d.b) ctx.slam?.(x, z);
        }
        const armed = d.flag === "kasa" && quarantine.armed;
        const unstable = d.flag === "ekip" && (d.a === 6 || d.b === 6) && !driftGateReady();
        const shut = d.drive ? d.lift! < 1 : !unstable && (d.dungeon ? (d.swing ?? 0) < 0.7 : (!!d.flag && !d.open && !armed) || rising);
        d.group.visible = !!d.dungeon || !!d.drive || shut;
        if (d.moat && d.bridge) {
          d.moat.position.copy(d.group.position);
          d.moat.rotation.y = yaw;
          d.bridge.visible = d.open;
          if (d.sign) {
            const at = bridgeLanding(d);
            d.sign.marker.position.x = at.x;
            d.sign.marker.position.z = at.z;
            d.sign.update(dt, !d.open);
          }
          if (d.marker && d.edge) {
            d.marker.visible = !d.open;
            const player = ctx.player.group.position;
            const close = 1 - THREE.MathUtils.smoothstep(Math.hypot(player.x - x, player.z - z), 2.5, 8);
            d.edge.opacity = 0.25 + close * (0.55 + Math.sin(now / 180) * 0.2);
          }
        }
        if (d.drive) {
          boxes.push({ x:d.group.position.x,z:d.group.position.z,w:CONFIG.world.doorWidth,d:0.53,y0:0,y1:CONFIG.world.doorHeight,rot:yaw });
          continue;
        }
        const reverse = d.type === "T" && ctx.player.currentRoomId === d.b;
        if (!shut && !reverse) continue;
        for (let i = -2; i <= 2; i++) {
          const t = (i * CONFIG.world.doorWidth) / 5;
          boxes.push({
            x: x + Math.cos(yaw) * t,
            z: z - Math.sin(yaw) * t,
            w: 0.4,
            d: 0.4,
            y0: 0,
            y1: CONFIG.world.wallHeight,
          });
        }
      }
      return boxes;
    },
    dispose(): void {
      window.removeEventListener("keydown", onKey);
      for (const d of doors) {
        ctx.scene.remove(d.group);
        d.moat?.removeFromParent();
        d.sign?.marker.removeFromParent();
        if (d.dungeon || d.rule.kind === 'seal') {
          const owned = new Set<THREE.Material | THREE.BufferGeometry>();
          d.group.traverse(node => {
            if (!(node instanceof THREE.Mesh)) return;
            owned.add(node.geometry);
            owned.add(node.material);
          });
          owned.forEach(resource => resource.dispose());
        }
      }
    },
  };
}


function createBarrier(kind: Kind): THREE.Group {
  const group = new THREE.Group();
  const width = CONFIG.world.doorWidth - 0.2;
  const height = CONFIG.world.doorHeight - 0.15;
  const mat = new THREE.MeshStandardMaterial({
    color: COLORS[kind],
    emissive: new THREE.Color(COLORS[kind]),
    emissiveIntensity: 0.35,
  });
  const bar = (w: number, h: number, d: number, x: number, y: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, 0);
    group.add(mesh);
  };
  if (kind === 'seal') {
    mat.color.set('#29303f');
    mat.emissive.set('#281626');
    mat.metalness = 0.72;
    mat.roughness = 0.32;
    const brass = new THREE.MeshStandardMaterial({ color: '#daaa5e', metalness: 0.65, roughness: 0.32 });
    const glow = new THREE.MeshBasicMaterial({ color: '#ff715c' });
    group.userData.sealGlow = glow;
    group.userData.leaves = [-1,1].map(sign => {
      const leaf = new THREE.Group();
      group.add(leaf);
      const add = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo,material);
        m.position.set(x,y,z);
        leaf.add(m);
        return m;
      };
      add(new THREE.BoxGeometry(width/2,height+0.035,0.125),mat,sign*width/4,(height+0.035)/2,0);
      for (const side of [-1,1]) {
        const z = side*0.079;
        for (const x of [0.035,width/2-0.085]) add(new THREE.BoxGeometry(0.035,height,0.025),brass,sign*x,height/2,z);
        for (const r of [0.39,0.31,0.16]) {
          const arc = add(new THREE.TorusGeometry(r,0.024,6,8,Math.PI),r===0.31?glow:brass,0,1.24,z*1.25);
          arc.rotation.z = -sign*Math.PI/2;
        }
        for (const dy of [-1,1]) {
          add(new THREE.BoxGeometry(0.037,0.54,0.025),brass,sign*0.43,1.24+dy*0.38,z).rotation.z=sign*dy*0.79;
          add(new THREE.BoxGeometry(0.018,0.45,0.025),glow,sign*0.14,1.24+dy*0.72,z);
        }
        add(new THREE.BoxGeometry(0.075,0.15,0.03),glow,sign*0.043,1.24,z*1.23);
      }
      return leaf;
    });
  } else if (kind === "side") {
    for (let i = 0; i <= 6; i++) bar(0.07, height, 0.07, width * (i / 6 - 0.5), height / 2);
    for (const y of [0.057, height - 0.057]) bar(width + 0.08, 0.114, 0.135, 0, y);
    const pocket = new THREE.Plane(new THREE.Vector3(0, -1, 0), CONFIG.world.doorHeight);
    mat.clippingPlanes = [pocket];
    group.userData.pocket = pocket;
  }
  return group;
}

function clockwork(group: THREE.Group) {
  const metal = new THREE.MeshStandardMaterial({color:'#423934',metalness:0.6,roughness:0.42});
  const rim = new THREE.MeshStandardMaterial({color:'#b67e42',metalness:0.62,roughness:0.36});
  const h = CONFIG.world.doorHeight;
  const slab = new THREE.Mesh(new THREE.BoxGeometry(CONFIG.world.doorWidth,h,0.38),metal);
  slab.position.y = h/2;
  group.add(slab);
  const drums: THREE.Group[] = [], gears: THREE.Group[] = [];
  const key = createItemModel('gear');
  group.add(key);
  key.visible = false;
  for (const side of [-1,1]) {
    const drum = new THREE.Group();
    drum.position.set(0,h/2,side*0.202);
    group.add(drum);
    drums.push(drum);
    const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.798,0.034,8,64),rim);
    drum.add(rimMesh);
    const seat = new THREE.Mesh(new THREE.TorusGeometry(0.295,0.014,6,40),rim);
    seat.position.z = side*0.016;
    drum.add(seat);
    for (let i=0;i<8;i++) {
      const a = i*Math.PI/4;
      const cog = createItemModel('gear');
      cog.position.set(0.49*Math.cos(a),0.49*Math.sin(a),0.065*side);
      cog.scale.setScalar(1.47);
      drum.add(cog);
      gears.push(cog);
    }
    if (side === 1) {
      const hub = createItemModel('gear');
      hub.scale.setScalar(2);
      hub.position.z = 0.074;
      drum.add(hub);
    }
  }
  let elapsed = -1;
  const origin = new THREE.Vector3(), seat = new THREE.Vector3(0,h/2,-0.48);
  return {
    begin(start: THREE.Vector3) { elapsed = 0; origin.copy(start); },
    advance(dt: number) {
      if (elapsed < 0 && !game.openLocks.includes('disli')) return -1;
      if (elapsed >= 4.2) return -1;
      elapsed = elapsed < 0 ? 5 : elapsed + dt;
      key.visible = true;
      const t = THREE.MathUtils.smoothstep(elapsed,0,0.8);
      key.position.lerpVectors(origin,seat,t);
      key.position.z += 0.205*THREE.MathUtils.smoothstep(elapsed,1.24,1.93);
      key.scale.setScalar(1.4+0.6*t);
      const spin = -Math.PI*2*THREE.MathUtils.smoothstep(elapsed,1.95,4.2);
      key.rotation.z = spin;
      for (const drum of drums) drum.rotation.z = spin*0.38;
      gears.forEach((cog,i) => cog.rotation.z = (i%2 ? 0.31 : 0)-spin*0.86);
      return elapsed;
    },
  };
}

function createMoat(scene: THREE.Scene): {
  moat: THREE.Group;
  bridge: THREE.Group;
  marker: THREE.Group;
  edge: THREE.MeshBasicMaterial;
} {
  const moat = new THREE.Group();
  const mid=-BRIDGE_BAY.landing-BRIDGE_BAY.length/2;
  const bridge = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({
    color: "#8a6240",
    roughness: 0.9,
  });
  for (let i = -2; i <= 2; i++) {
    const log = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.1, BRIDGE_BAY.length-0.014), wood);
    log.position.set(i * 0.3,-0.015,mid);
    bridge.add(log);
  }
  const marker = new THREE.Group();
  const edge = new THREE.MeshBasicMaterial({ color: "#ffd27a", transparent: true, opacity: 0.3, depthWrite: false });
  for (const [w,d,px,pz] of [[1.9,0.09,0,-BRIDGE_BAY.landing],[1.9,0.09,0,mid-BRIDGE_BAY.length/2],[0.09,BRIDGE_BAY.length,-0.95,mid],[0.09,BRIDGE_BAY.length,0.95,mid]] as const) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), edge);
    side.position.set(px, 0.1, pz);
    marker.add(side);
  }
  for(const side of [-1,1]) {
    const runner = new THREE.Mesh(new THREE.BoxGeometry(0.24,0.17,2.65),wood);
    runner.position.set(side*1.12,-0.23,mid);
    runner.rotation.x=-0.14;
    moat.add(runner);
    for(let i=0;i<4;i++){
      const band=new THREE.Mesh(new THREE.BoxGeometry(0.25,0.18,0.09),edge);
      band.position.z=i*0.56-1;
      runner.add(band);
    }
  }
  moat.add(bridge, marker);
  scene.add(moat);
  return { moat, bridge, marker, edge };
}

export type DoorStyle = 'entry' | 'exit' | 'shortcut';

export function createDungeonDoor(style: DoorStyle) {
  const width = CONFIG.world.doorWidth - 0.04;
  const height = CONFIG.world.doorHeight;
  const wood = new THREE.MeshStandardMaterial({ color: style === 'shortcut' ? '#775238' : '#4a3226', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: style === 'shortcut' ? '#65432e' : '#35251d', roughness: 0.95 });
  const iron = new THREE.MeshStandardMaterial({ color: '#3b3e45', roughness: 0.5, metalness: 0.75 });
  const group = new THREE.Group();
  const hinge = new THREE.Group();
  hinge.position.x = -width / 2;
  group.add(hinge);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const plank = width / 6;
  for (let i = 0; i < 6; i++) box(plank - 0.012, height, 0.12, plank * (i + 0.5), height / 2, 0, i % 2 ? wood : dark, hinge);
  const stud = new THREE.SphereGeometry(0.032, 8, 6);
  for (const y of [0.35, 1.2, 2.05]) {
    for (const z of [-0.075, 0.075]) {
      box(width - 0.06, 0.12, 0.03, width / 2, y, z, iron, hinge);
      for (let i = 0; i < 7; i++) {
        const s = new THREE.Mesh(stud, iron);
        s.position.set(0.14 + i * ((width - 0.28) / 6), y, z * 1.3);
        hinge.add(s);
      }
    }
  }
  const bolt = new THREE.Group();
  hinge.add(bolt);
  if (style === 'entry') {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');
    if (ctx) drawClaws(4)(ctx, canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const claws = new THREE.Mesh(
      new THREE.PlaneGeometry(width - 0.2, 2),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
    );
    claws.position.set(width / 2, 1.15, -0.11);
    claws.rotation.y = Math.PI;
    hinge.add(claws);
    box(0.62, 0.1, 0.08, width - 0.25, 1.05, -0.15, iron, bolt);
    box(0.06, 0.22, 0.06, width - 0.45, 0.98, -0.2, iron, bolt);
    box(0.08, 0.2, 0.1, width - 0.3, 1.05, -0.13, iron, hinge);
    box(0.08, 0.2, 0.1, width / 2 + 0.12, 1.05, -0.13, iron, group);
  } else if (style === 'shortcut') {
    const brass = new THREE.MeshStandardMaterial({ color: '#d2a95c', roughness: 0.3, metalness: 0.85 });
    for (const z of [-0.08, 0.08]) {
      box(0.18, 0.34, 0.034, width - 0.25, 1.48, z, iron, hinge);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.019, 8, 24), brass);
      ring.position.set(width - 0.25, 1.46, z * 1.4);
      hinge.add(ring);
    }
  }

  let slid = 0;
  let swing = 0;
  let way = -1;
  const openingSpeed = style === 'shortcut' ? 0.9 : style === 'exit' ? 2.6 : 1.3;
  const closingSpeed = style === 'shortcut' ? 0.9 : 4;
  return {
    group,
    update(dt: number, open: boolean, dir: number): number {
      if (swing === 0) way = dir;
      if (open && way === dir) {
        slid = style === 'entry' ? Math.min(1, slid + dt * 2.2) : 1;
        if (slid >= 1) swing = Math.min(1, swing + dt * openingSpeed);
      } else {
        swing = Math.max(0, swing - dt * closingSpeed);
        if (swing <= 0) slid = Math.max(0, slid - dt * 5);
      }
      hinge.rotation.y = way * swing * swing * (3 - 2 * swing) * 1.75;
      bolt.position.x = -slid * 0.3;
      return swing;
    },
  };
}

const DEATHS = {
  imha: '{oyuncu}, gaz senden daha hızlı davrandı.',
  zehir: 'Karantinada dikilip zehirli havayı içine çeke çeke çektin. Nefes egzersizi için yanlış oda.',
  asit: 'Asit banyosu yaptın. Cildin artık pürüzsüz, çünkü ortada cilt kalmadı. Orası spa değildi.',
  basinc: 'İki saniye durdun, {oyuncu}. Buhar seni duvara kadar götürdü. Bu sefer yürüyelim mi?',
  elektrik: 'Açık kabloların içine indin. Saçların hiç bu kadar dik durmamıştı. Yüksek gerilim şaka kaldırmıyor.',
  vana: 'Vana kolunu buldun. Hatta önce o seni buldu. Bu kez yerde bekliyor.',
  bekci: 'Bekçi sesini takip etti. Eğil, siperin arkasından ilerle veya bir taşı başka yöne fırlat.',
  isin: '{oyuncu}, ışığa doğru yürü dedim. İçine atla demedim. Faraş nerede?',
  lazer: '{oyuncu}, seni tek parça bekliyordum. Dört parça geldin. Bir dahaki sefere yeşili bekle.',
  pirana: 'Balıklı havuza yüzmeye girdin. Balıklar açık büfeye dört yıldız verdi. Köprü diye bir şey var.',
  sera: 'Zehirli serada manzara seyrine daldın. Bitkiler seni gübre listesine aldı. Bu zehri ancak botlarla koşarak geçersin.',
  seraBot: 'Oradaki 3. kişi mi olmaya çalışıyorsun?',
  golge: 'Dört saniye önceki senle tanıştın. Pek iyi anlaşamadınız.',
  gurultu: 'Seni üst kattan bile duydum, {oyuncu}. Biraz daha sessiz olalım. C ile eğil.',
  pres: 'Boyunu ölçmek için presin altına girmen gerekmiyordu. Önce ritmi dinle.',
  gurz: 'Gürz seni bırakmaya pek niyetli değildi, {oyuncu}.',
  giyotin: 'Tesis seni iki nüsha olarak kayda aldı, {oyuncu}.',
  alev: 'Mazgal ısınırken üzerinde bekledin. Artık sen de ısındın.',
  genel: 'Öldün. Nasıl başardığını tesis de merak ediyor.',
};
export type DeathCause = keyof typeof DEATHS;
export type DeathImpact = {
  origin?: THREE.Vector3;
  cut?: THREE.Plane;
  mace?: { head: THREE.Object3D; contact: THREE.Vector3; normal: THREE.Vector3; height: number };
};
const NOTICE_TIME = 10;

const ARCS = 14;
const STEPS = 6;

export type ElectricShock = Mechanic & { start: (time: number, origin?: THREE.Vector3) => void };

export function createElectricShock(player: PlayerController, die: () => void, zap: () => void): ElectricShock {
  const pos = new Float32Array(ARCS * STEPS * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#9fe8ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  const light = new THREE.PointLight('#48d8ff', 0, 4, 2);
  player.group.add(lines, light);
  let left = 0;
  let redraw = 0;
  let crackle = 0;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const jolt = new THREE.Vector3();

  let joints: THREE.Group[] = [];
  let elapsed = 0;
  const points: THREE.Vector3[] = [];
  const sample = () => {
    for (let i = 0; i < joints.length; i++) {
      const point = points[i] ??= new THREE.Vector3();
      player.group.worldToLocal(joints[i].getWorldPosition(point));
    }
    light.position.copy(points[1]);
  };

  const draw = () => {
    let n = 0;
    for (let i = 0; i < ARCS; i++) {
      const a = i % joints.length;
      const b = (a + 1 + Math.floor(Math.random() * (joints.length - 1))) % joints.length;
      from.randomDirection().multiplyScalar(0.13).add(points[a]);
      to.randomDirection().multiplyScalar(0.13).add(points[b]);
      prev.copy(from);
      for (let s = 1; s <= STEPS; s++) {
        next.lerpVectors(from, to, s / STEPS);
        if (s < STEPS) next.add(jolt.randomDirection().multiplyScalar(0.11));
        prev.toArray(pos, n);
        next.toArray(pos, n + 3);
        n += 6;
        prev.copy(next);
      }
    }
    geo.attributes.position.needsUpdate = true;
  };

  const stop = () => {
    player.endShock();
    joints = [];
    left = 0;
    light.intensity = 0;
    pos.fill(0);
    geo.attributes.position.needsUpdate = true;
  };

  return {
    start(time: number, origin?: THREE.Vector3): void {
      if ((__LOCAL__ && tools.ghostActive) || left > 0) return;
      joints = player.beginShock(origin);
      if (!joints.length) return;
      left = time;
      elapsed = redraw = 0;
      crackle = 0.13;
      zap();
    },
    update(dt: number) {
      if (left <= 0) return [];
      left -= dt;
      if (left <= 0) {
        stop();
        die();
        return [];
      }
      elapsed += dt;
      player.shockFrame?.(dt, elapsed);
      sample();
      light.intensity = 3 + Math.random() * 9;
      if ((redraw -= dt) <= 0) {
        redraw = 0.05;
        draw();
      }
      if ((crackle -= dt) <= 0) {
        crackle = 0.08 + Math.random() * 0.14;
        zap();
      }
      return [];
    },
    dispose(): void {
      if (left > 0) stop();
      player.group.remove(lines, light);
      geo.dispose();
      mat.dispose();
    },
  };
}

export type DeathSystem = Mechanic & {
  die: (cause?: DeathCause, impact?: DeathImpact) => void;
  updateNoiseDeath: (dt: number) => void;
  maul: (attack: Maul) => void;
  cutLoose: RoomPlayerState['cutLoose'];
  danger: (amount: number) => void;
  reset: () => void;
};

function poseSnapshot(parts: readonly THREE.Object3D[]) {
  const saved = parts.map(part => ({
    part, position: part.position.clone(), rotation: part.quaternion.clone(), scale: part.scale.clone(), visible: part.visible,
  }));
  return () => saved.forEach(({ part, position, rotation, scale, visible }) => {
    part.position.copy(position);
    part.quaternion.copy(rotation);
    part.scale.copy(scale);
    part.visible = visible;
  });
}

function deathCamera(ctx: MechanicContext, focus: THREE.Vector3, offset: THREE.Vector3, roll = 0) {
  const p = ctx.player;
  const room = ctx.world.rooms[p.currentRoomId];
  const wall = ctx.world.radius * Math.sqrt(3) / 2 - 0.28;
  let reach = 1;
  for (const a of room.edgeAngles) {
    const x = Math.cos(a), z = Math.sin(a);
    const out = offset.x * x + offset.z * z;
    if (out > 0) reach = Math.min(reach, (wall - (focus.x - room.center.x) * x - (focus.z - room.center.z) * z) / out);
  }
  p.camera.position.copy(focus).addScaledVector(offset, Math.max(0.08, reach));
  p.camera.position.y = Math.max(0.12, focus.y + offset.y);
  p.camera.lookAt(focus);
  p.camera.rotateZ(roll);
}

function deathTint(root: THREE.Object3D, tint: string) {
  const color = new THREE.Color(tint);
  const surfaces: Array<{ mesh: THREE.Mesh; original: THREE.MeshStandardMaterial; copy: THREE.MeshStandardMaterial }> = [];
  root.traverseVisible(mesh => {
    if (!(mesh instanceof THREE.Mesh) || !(mesh.material instanceof THREE.MeshStandardMaterial)) return;
    const original = mesh.material;
    const copy = original.clone();
    mesh.material = copy;
    surfaces.push({ mesh, original, copy });
  });
  return {
    update(strength: number, light: number, opacity = 1) {
      for (const { original, copy } of surfaces) {
        copy.color.copy(original.color).lerp(color, strength);
        copy.emissive.copy(original.emissive).lerp(color, Math.min(1, light));
        copy.emissiveIntensity = original.emissiveIntensity + light * 1.6;
        if (opacity < 1 && !copy.transparent) {
          copy.transparent = true;
          copy.depthWrite = false;
          copy.needsUpdate = true;
        }
        copy.opacity = original.opacity * opacity;
      }
    },
    dispose() {
      for (const { mesh, original, copy } of surfaces) {
        mesh.material = original;
        copy.dispose();
      }
    },
  };
}

function deathParticles(scene: THREE.Scene, tint: string, count: number, size: number, glow = false) {
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const color = new THREE.Color(tint);
  const material = new THREE.PointsMaterial({
    size, vertexColors: true, transparent: true, depthWrite: false,
    blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false,
  });
  const cloud = new THREE.Points(geometry, material);
  cloud.frustumCulled = false;
  scene.add(cloud);
  return {
    update(t: number, at: THREE.Vector3, strength: number, spread: number, rise: number) {
      cloud.position.copy(at);
      cloud.visible = strength > 0.01;
      material.opacity = THREE.MathUtils.clamp(strength, 0, 1);
      for (let i = 0; i < count; i++) {
        const age = (t * (0.65 + (i % 7) * 0.085) + i * 0.61803) % 1;
        const a = i * 2.39996 + t * 1.2;
        const r = spread * (0.28 + age * 0.85) * (0.6 + (i % 6) * 0.13);
        positions.setXYZ(i, Math.cos(a) * r, age * rise + Math.sin(age * Math.PI) * 0.24, Math.sin(a) * r);
        const shade = (1 - age * 0.84) * (0.5 + (i % 5) * 0.22);
        colors.setXYZ(i, color.r * shade, color.g * shade, color.b * shade);
      }
      positions.needsUpdate = colors.needsUpdate = true;
    },
    dispose() {
      cloud.removeFromParent();
      material.dispose();
      geometry.dispose();
    },
  };
}

function crossed(t: number, dt: number, moment: number): boolean {
  return t >= moment && t - dt < moment;
}

function sliceSuit(ctx: MechanicContext, blade?: THREE.Plane, root = ctx.player.body, floor = 0) {
  const origin = blade ? root.getWorldPosition(new THREE.Vector3()) : ctx.player.group.position.clone();
  root.updateWorldMatrix(true, true);
  const up = new THREE.Vector3(0, 1, 0);
  const normal = blade?.normal.clone() ?? up;
  const toCut = new THREE.Quaternion().setFromUnitVectors(normal, up);
  const fromCut = toCut.clone().invert();
  const tangent = new THREE.Vector3().crossVectors(up, normal).normalize();
  const cuts = blade ? [-blade.distanceToPoint(origin)] : LASER_HEIGHTS.map(h => h - origin.y);
  const black = new THREE.MeshBasicMaterial({ color: blade ? '#261117' : '#050304', side: THREE.DoubleSide });
  const hot = new THREE.MeshBasicMaterial({ color: blade ? '#8f313d' : '#ff5815', toneMapped: false, side: THREE.DoubleSide });
  const buffers: THREE.BufferGeometry[] = [];
  const sources: { vertices: THREE.Vector3[]; index: THREE.BufferAttribute | null; material: THREE.Material; min: number; max: number }[] = [];
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
    const g = node.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    let min = Infinity, max = -Infinity;
    const vertices = Array.from({ length: pos.count }, (_, j) => {
      const v = new THREE.Vector3().fromBufferAttribute(pos, j).applyMatrix4(node.matrixWorld).sub(origin).applyQuaternion(toCut);
      min = Math.min(min, v.y);
      max = Math.max(max, v.y);
      return v;
    });
    sources.push({ vertices, index: g.index, material: node.material, min, max });
  });
  const min = Math.min(...sources.map(source => source.min));
  const max = Math.max(...sources.map(source => source.max));
  if (blade && (cuts[0] <= min || cuts[0] >= max)) {
    hot.dispose();
    black.dispose();
    return;
  }
  const edges = blade ? [min - 0.01, ...cuts, max + 0.01] : [-2, ...cuts, 4];
  const parts = edges.slice(1).map((top, i) => {
    const low = edges[i];
    const group = new THREE.Group();
    ctx.scene.add(group);
    const base = Math.max(-origin.y, low);
    const tilt = (i % 2 ? 1 : -1) * 1.37;
    let rest = 0;
    const pivot = blade ? (low + top) / 2 : (base + Math.min(1.95, top)) / 2;
    const bounds = new THREE.Box3();
    const batches = new Map<THREE.Material, number[]>();
    const collect = (vertices: number[], material: THREE.Material) => {
      if (!vertices.length) return;
      const batch = batches.get(material);
      if (!batch) batches.set(material,vertices);
      else for (const value of vertices) batch.push(value);
    };
    const add = (vertices: number[], material: THREE.Material) => {
      if (!vertices.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geo.translate(0, -pivot, 0);
      const sin = Math.sin(tilt), cos = Math.cos(tilt);
      for (let j = 0; j < vertices.length; j += 3) {
        rest = Math.max(rest, -vertices[j]*sin - (vertices[j+1]-pivot)*cos);
      }
      geo.computeVertexNormals();
      if (blade) {
        geo.applyQuaternion(fromCut);
        geo.computeBoundingBox();
        bounds.union(geo.boundingBox!);
      }
      buffers.push(geo);
      group.add(new THREE.Mesh(geo, material));
    };
    for (const { vertices, index, material, min, max } of sources) {
      if (max < low || min > top) continue;
      const verts: number[] = [];
      const caps = new Map<number, THREE.Vector3[]>();
      const cut = (points: THREE.Vector3[], h: number, sign: number) => {
        const result: THREE.Vector3[] = [];
        for (let j = 0; j < points.length; j++) {
          const a = points[j], b = points[(j + 1) % points.length];
          const inside = (a.y - h) * sign >= 0;
          if (inside) result.push(a);
          if (inside === ((b.y - h) * sign >= 0)) continue;
          const v = a.clone().lerp(b, (h - a.y) / (b.y - a.y));
          result.push(v);
          if (!caps.has(h)) caps.set(h, []);
          caps.get(h)!.push(v);
        }
        return result;
      };
      const count = index?.count ?? vertices.length;
      const vertex = (j: number) => vertices[index?.getX(j) ?? j];
      for (let j = 0; j + 2 < count; j += 3) {
        const a = vertex(j), b = vertex(j + 1), c = vertex(j + 2);
        const bottom = Math.min(a.y, b.y, c.y), peak = Math.max(a.y, b.y, c.y);
        if (peak < low || bottom > top) continue;
        if (bottom >= low && peak <= top) {
          verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
          continue;
        }
        const poly = cut(cut([a, b, c], low, 1), top, -1);
        for (let k = 2; k < poly.length; k++) {
          const p = poly[0], q = poly[k - 1], r = poly[k];
          verts.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
        }
      }
      collect(verts, material);
      for (const [h, points] of caps) {
        if (!cuts.includes(h)) continue;
        const center = points.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(points.length);
        const face: number[] = [], rim: number[] = [];
        for (let j = 1; j < points.length; j += 2) {
          const a = points[j-1], b = points[j];
          const c = a.clone().lerp(center, 0.14), d = b.clone().lerp(center, 0.14);
          face.push(...center.toArray(), ...c.toArray(), ...d.toArray());
          rim.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray());
        }
        collect(face, black);
        collect(rim, hot);
      }
    }
    batches.forEach((vertices, material) => add(vertices, material));
    return { group, pivot, base, rest, tilt, bounds };
  });
  const rotated = new THREE.Box3();
  const matrix = new THREE.Matrix4();
  return {
    update(t: number) {
      parts.forEach(({ group, pivot, base, rest, tilt, bounds }, i) => {
        if (blade) {
          const side = i === 0 ? -1 : 1;
          const fall = Math.max(0, t - 0.045) * 0.92;
          const roll = THREE.MathUtils.smoothstep(t, 0.06, 0.87);
          group.quaternion.setFromAxisAngle(tangent, side * roll * 1.36);
          group.position.copy(origin).addScaledVector(normal, pivot + side * (0.04 + 0.89 * roll));
          rotated.copy(bounds).applyMatrix4(matrix.makeRotationFromQuaternion(group.quaternion));
          group.position.y = Math.max(floor - rotated.min.y + 0.015, origin.y + 0.4 * fall - 4.9 * fall * fall);
          return;
        }
        const fall = Math.max(0, t - 0.18 - 0.045 * i) * 0.73;
        const k = THREE.MathUtils.smoothstep(fall, 0, 0.84);
        const dir = i % 2 ? 1 : -1;
        group.position.copy(origin);
        group.position.x += dir * k * (0.24 + 0.19 * i);
        group.position.z += (i - 1.5) * k * 0.32;
        group.position.y = Math.max(THREE.MathUtils.lerp(pivot - base, rest, k) + 0.008, origin.y + pivot + i * fall * 0.95 - 4.9 * fall * fall);
        group.rotation.z = tilt * k;
      });
      if (!blade) hot.color.setRGB(1, 0.05 + 0.26 * Math.exp(-t * 2), 0.005);
    },
    dispose() {
      parts.forEach(p => p.group.removeFromParent());
      buffers.forEach(g => g.dispose());
      black.dispose();
      hot.dispose();
    },
  };
}

function scatterAsh(ctx: MechanicContext) {
  const p=ctx.player, origin=p.group.position.clone();
  const samples:THREE.Vector3[]=[];
  p.body.updateWorldMatrix(true,true);
  p.body.traverseVisible(node=>{
    if(!(node instanceof THREE.Mesh)) return;
    const position=node.geometry.getAttribute('position');
    if(!position) return;
    const count=Math.min(110,position.count);
    for(let j=0;j<count;j++){
      const vertex=new THREE.Vector3().fromBufferAttribute(position,Math.floor(j*position.count/count));
      vertex.applyMatrix4(node.matrixWorld).sub(origin);
      if(vertex.lengthSq()<6) samples.push(vertex);
    }
  });
  const count=3200;
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(new Float32Array(count*3),3);
  const color=new THREE.BufferAttribute(new Float32Array(count*3),3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',color);
  const material=new THREE.PointsMaterial({vertexColors:true,size:0.024,toneMapped:false});
  const ash=new THREE.Points(geometry,material);
  ash.frustumCulled=false;
  ash.position.set(origin.x,0,origin.z);
  ctx.scene.add(ash);
  const grains=Array.from({length:count},(_,i)=>{
    const v=samples[Math.floor(Math.random()*samples.length)]??new THREE.Vector3(0,0.9,0);
    const a=Math.random()*Math.PI*2;
    const speed=0.2+Math.random()**2*1.65;
    const ember=i%9===0;
    position.setXYZ(i,v.x+Math.random()*0.03-0.015,origin.y+v.y,v.z+Math.random()*0.03-0.015);
    return {vx:speed*Math.sin(a),vz:speed*Math.cos(a),vy:Math.random()*(ember?2.3:1.15),
      gravity:ember?3.8:5+Math.random()*5,shade:0.034+Math.random()**3*0.32,
      heat:ember?1.5:0.15+Math.random()*0.46,floor:0.025+Math.random()*0.033,settled:false};
  });
  const hidden=[...p.group.children.filter(child=>child instanceof THREE.Sprite),...p.camera.children.filter(child=>!('isLight' in child))].filter(node=>node.visible);
  hidden.forEach(node=>node.visible=false);
  p.clearTrail();
  const center=ctx.world.rooms[p.currentRoomId].center;
  const back=new THREE.Vector3(center.x-origin.x,0,center.z-origin.z);
  if(back.lengthSq()<1) back.copy(p.camera.position).sub(origin).setY(0);
  if(back.lengthSq()<0.1) back.z=1;
  back.normalize();
  const stands:THREE.Vector3[]=[];
  ctx.scene.traverseVisible(obj=>{
    if(obj.name==='beam-stand'){
      const offset=obj.getWorldPosition(new THREE.Vector3()).sub(origin).setY(0);
      if(offset.lengthSq()<25) stands.push(offset);
    }
  });
  const up=new THREE.Vector3(0,1,0);
  const candidate=new THREE.Vector3();
  const room=ctx.world.rooms[p.currentRoomId];
  const inward=back.clone();
  let best=-Infinity;
  for(let i=0;i<16;i++){
    candidate.copy(inward).applyAxisAngle(up,0.43+i*Math.PI/8);
    const x=origin.x-center.x+candidate.x*3.15,z=origin.z-center.z+candidate.z*3.15;
    if(room.edgeAngles.some(a=>x*Math.cos(a)+z*Math.sin(a)>ctx.world.radius*Math.sqrt(3)/2-0.5)) continue;
    let score=0.02*candidate.dot(inward);
    for(const offset of stands){
      const ahead=offset.dot(candidate);
      const d=THREE.MathUtils.clamp(ahead,0,3.15);
      const gap=offset.lengthSq()-2*ahead*d+d*d;
      score-=Math.max(0,1.44-gap);
    }
    if(score>best){best=score;back.copy(candidate);}
  }
  const focus=origin.clone();
  let elapsed=0;
  p.deathView=()=>{
    p.body.visible=false;
    const drop=THREE.MathUtils.smoothstep(elapsed,0.08,1.35);
    focus.y=THREE.MathUtils.lerp(origin.y+0.93,0.16,drop);
    p.camera.position.copy(origin).addScaledVector(back,3.15-drop*0.63);
    p.camera.position.y=THREE.MathUtils.lerp(Math.min(4,origin.y+1.67),1.24,drop);
    p.camera.lookAt(focus);
  };
  function update(dt:number){
    elapsed+=dt;
    const drag=Math.exp(-dt*1.55);
    grains.forEach((g,i)=>{
      if(!g.settled){
        g.vy-=dt*g.gravity;
        const y=position.getY(i)+g.vy*dt;
        position.setXYZ(i,position.getX(i)+g.vx*dt,Math.max(g.floor,y),position.getZ(i)+g.vz*dt);
        g.vx*=drag;
        g.vz*=drag;
        g.settled=y<=g.floor;
      }
      const heat=Math.max(0,1-elapsed/g.heat)**2;
      color.setXYZ(i,g.shade+heat*2,g.shade+heat*heat*0.88,g.shade*1.06+heat**5*0.37);
    });
    position.needsUpdate=color.needsUpdate=true;
  }
  update(0);
  p.deathView();
  return {update,dispose(){
    hidden.forEach(node=>node.visible=true);
    ash.removeFromParent();
    material.dispose();
    geometry.dispose();
  }};
}

type DeathStage = {
  duration: number;
  update: (t: number, dt: number) => void;
  dispose?: () => void;
};

function deathStage(ctx: MechanicContext, cause: DeathCause, impact: DeathImpact): DeathStage | undefined {
  const p = ctx.player;
  const body = p.body;
  const start = p.group.position.clone();
  const focus = start.clone();
  const offset = new THREE.Vector3(Math.cos(p.yaw) * 3.15 - Math.sin(p.yaw) * 1.5, 0.65,
    -Math.sin(p.yaw) * 3.15 - Math.cos(p.yaw) * 1.5);
  const [right, left, head] = p.detachables();
  const legs = p.deathLegs();
  const upright = body.scale.clone();
  const sound = (name: DeviceSound, gain: number, at = p.group.position) => ctx.effect?.(name, gain, at.clone());
  const camera = (at: THREE.Vector3, height: number, roll = 0) => {
    focus.copy(at).y += height;
    deathCamera(ctx, focus, offset, roll);
  };
  const knockdown = (fall: number, twitch: number, pitch: number) => {
    body.position.y = 0.24 * fall;
    body.rotation.set(pitch * fall, 0, twitch * 0.16);
    right.rotation.set(-0.56 - twitch * 0.3, 0, -0.29 - fall * 0.28);
    left.rotation.set(-0.62 + twitch * 0.35, 0, 0.24 + fall * 0.37);
    legs.forEach(({ hip, knee }, i) => {
      hip.rotation.x = (i ? 0.44 : -0.52) * fall + twitch * 0.15;
      knee.rotation.x = fall * (i ? 0.62 : 0.27) + Math.abs(twitch) * 0.18;
    });
  };

  if (cause === 'gurz' && impact.mace) {
    const { head: mace, contact, normal, height } = impact.mace;
    const grip = contact.clone().addScaledVector(normal, CONFIG.player.radius * 0.62);
    const torso = new THREE.Vector3();
    const bodyOffset = new THREE.Vector3();
    const anchorRotation = new THREE.Quaternion();
    const inverseBind = mace.getWorldQuaternion(new THREE.Quaternion()).invert();
    const playerRotation = p.group.quaternion.clone();
    const inversePlayer = playerRotation.clone().invert();
    const bindBody = playerRotation.clone().multiply(body.quaternion);
    sound('deathMace', 0.92, mace.getWorldPosition(torso));
    return { duration: 3.04, update(t) {
      const latch = THREE.MathUtils.smoothstep(t, 0, 0.12);
      mace.getWorldQuaternion(anchorRotation);
      const swingBack = new THREE.Euler().setFromQuaternion(anchorRotation, 'YXZ').z;
      const twitch = Math.sin(t * 23) * Math.exp(-t * 1.28);
      knockdown(latch * 0.15, twitch, -0.48);
      body.quaternion.copy(inversePlayer).multiply(anchorRotation).multiply(inverseBind).multiply(bindBody);
      body.rotateX(-0.12 * latch);
      body.rotateZ(twitch * 0.09 * latch);
      mace.localToWorld(torso.copy(grip));
      bodyOffset.set(0, height, 0).applyQuaternion(body.quaternion).add(body.position).applyQuaternion(playerRotation);
      p.group.position.copy(start).lerp(torso.sub(bodyOffset), latch);
      right.rotation.x = -1.52 + twitch * 0.29;
      left.rotation.x = -0.87 - twitch * 0.34;
      head.rotation.x = 0.34 + twitch * 0.16;
      camera(p.group.position, height, swingBack * 0.17);
    } };
  }

  if (cause === 'alev') {
    const sparks = deathParticles(ctx.scene, '#ff6318', 180, 0.068, true);
    const smoke = deathParticles(ctx.scene, '#4b3c33', 85, 0.19);
    const suit = deathTint(body, '#201613');
    const light = new THREE.PointLight('#ff671d', 4, 4);
    const at = start.clone();
    ctx.scene.add(light);
    sound('deathBurn', 0.84, impact.origin);
    return { duration: 4.1, update(t, dt) {
      const fall = THREE.MathUtils.smoothstep(t, 2.08, 2.85);
      const flame = THREE.MathUtils.smoothstep(t, 0, 0.27) * (1 - THREE.MathUtils.smoothstep(t, 2.35, 3.47));
      const char = THREE.MathUtils.smoothstep(t, 0.7, 2.93);
      knockdown(fall, Math.sin(t * 17) * flame, 1.53);
      body.position.x = Math.sin(t * 11) * (1 - fall) * 0.075;
      if (t < 2.45) {
        right.rotation.x -= flame * (0.88 + Math.sin(t * 13) * 0.24);
        left.rotation.x -= flame * (0.88 - Math.sin(t * 13) * 0.32);
      }
      at.copy(p.group.position).y += 0.16 + 0.17 * (1 - fall);
      sparks.update(t, at, flame, 0.43 + fall * 0.29, 2.13 - fall * 1.28);
      smoke.update(t, at, char * 0.47, 0.61, 2.48);
      light.position.copy(at).y += 0.62;
      light.intensity = 9 * flame * (1 + Math.sin(t * 69) * 0.29);
      suit.update(char * 0.91, flame * 0.28);
      if (crossed(t, dt, 2.77)) sound('slam', 0.59);
      camera(start, 1.23 - fall * 0.87);
    }, dispose() { sparks.dispose(); smoke.dispose(); suit.dispose(); light.removeFromParent(); } };
  }

  if (cause === 'zehir' || cause === 'imha') {
    const suit = deathTint(body, '#45a53b');
    const bubbles = deathParticles(ctx.scene, '#82ed47', 160, 0.089, true);
    const mist = deathParticles(ctx.scene, '#42682f', 140, 0.22);
    const at = start.clone().setY(start.y + 0.13);
    sound('deathGasp', 0.86, at);
    return { duration: 3.55, update(t, dt) {
      const melt = THREE.MathUtils.smoothstep(t, 0.18, 2.89);
      const buckle = THREE.MathUtils.smoothstep(t, 0.28, 1.54);
      knockdown(buckle * 0.7, Math.sin(t * 22) * (1 - melt), 1.41);
      body.scale.set(upright.x * (1 + melt * 0.13), upright.y * (1 - melt * 0.95), upright.z * (1 + melt * 0.16));
      suit.update(0.34 + 0.64 * melt, 0.39, 1 - THREE.MathUtils.smoothstep(t, 1.84, 2.94));
      const vapor = Math.sin(THREE.MathUtils.smoothstep(t, 0, 3.38) * Math.PI);
      bubbles.update(t, at, vapor, 0.36 + melt * 0.29, 0.76 + vapor * 0.54);
      mist.update(t, at, vapor * 0.52, 0.66, 1.51);
      if (crossed(t, dt, 0.84)) sound('deathAcid', 0.51, at);
      camera(at, 0.79 - 0.52 * melt, 0.08 * melt);
    }, dispose() { suit.dispose(); bubbles.dispose(); mist.dispose(); } };
  }

  if (cause === 'pirana') {
    sound('splash', 0.94);
    return { duration: 2.45, update(t, dt) {
      const sink = THREE.MathUtils.smoothstep(t, 0.39, 1.6);
      knockdown(sink, Math.sin(t * 24) * (1 - sink), 1.47);
      p.group.position.y = start.y - sink * 0.9 + Math.sin(t * 10) * (1 - sink) * 0.12;
      if (crossed(t, dt, 0.23) || crossed(t, dt, 0.69)) sound('chomp', 0.64);
      camera(start, 1.12 - sink * 0.62, 0.1 * sink);
    } };
  }

  if (cause === 'pres' || cause === 'gurz') {
    return { duration: 2.44, update(t) {
      const crush = THREE.MathUtils.smoothstep(t, 0, 0.14);
      const sag = THREE.MathUtils.smoothstep(t, 0.32, 1.38);
      body.scale.set(upright.x * (1 + crush * 0.37), upright.y * (1 - crush * 0.92), upright.z * (1 + crush * 0.29));
      body.rotation.z = sag * 0.21;
      camera(start, 0.34 + (1 - crush) * 0.57, 0.09 * crush);
    } };
  }
}

export function createDeathSystem(ctx: MechanicContext, typeKey: () => void): DeathSystem {
  const veil = document.createElement('div');
  const notice = document.createElement('div');
  let noticeTime = 0;
  let revealTime = 0;
  let shadowAttempts = 0;

  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d';
  notice.className = 'death-notice';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const lost = document.createElement('div');
  lost.style.cssText = 'position:absolute;bottom:22%;left:50%;transform:translateX(-50%);padding:10px 18px;background:#000d;color:white;font:600 17px system-ui;pointer-events:none;display:none;z-index:30';
  let message = '';
  let dust: ReturnType<typeof scatterAsh> | undefined;
  let slices: ReturnType<typeof sliceSuit> | undefined;
  const start = new THREE.Vector3(), end = new THREE.Vector3();
  const black = document.createElement('div');
  black.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#000;opacity:0';
  document.getElementById('app')?.append(veil, black, notice, lost);

  const danger = (amount: number): void => {
    veil.style.opacity = String(Math.min(1, Math.max(0, amount)));
  };

  const clearNotice = (): void => {
    noticeTime = 0;
    notice.hidden = true;
    lost.style.display = 'none';
  };

  const finish = (cause: DeathCause): void => {
    cleanAttack();
    const death = ctx.player.currentRoomId;
    if (cause === 'golge' && death === 26) {
      shadowAttempts += 1;
      if (shadowAttempts < 3) {
        const room = ctx.world.rooms[26];
        const angle = room.edgeAngles[room.neighbors.indexOf(11)];
        const inset = ctx.world.radius * Math.sqrt(3) / 2 - 2.1;
        ctx.player.respawn(26, { x: Math.cos(angle) * inset, z: Math.sin(angle) * inset });
        ctx.player.faceTowards(room.center.x, room.center.z);
        danger(0);
        message = shadowAttempts === 1 ? 'Eşik seni geri çağırdı. İki yankı daha duyuluyor.'
          : 'Eşik hâlâ açık. İçeriden son bir yankı geliyor.';
        notice.textContent = '';
        lost.style.display = 'none';
        notice.hidden = false;
        noticeTime = NOTICE_TIME;
        return;
      }
      shadowAttempts = 0;
    }
    const options = recoveryRooms(death);
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = ctx.items.scatter(target);
    ctx.player.respawn();
    danger(0);
    message = DEATHS[cause].replace('{oyuncu}', () => CONFIG.player.name.trim() || DEFAULT_CONFIG.player.name);
    notice.textContent = '';
    const number = document.createElement('b');
    number.style.color = '#ff912f';
    number.textContent = String(target).padStart(2, '0');
    lost.replaceChildren('Eşyaların · Oda ', number);
    lost.style.display = moved ? 'block' : 'none';
    notice.hidden = false;
    noticeTime = NOTICE_TIME;
    ctx.cue('fail', 0.35);
  };

  type Chunk = { mesh: THREE.Mesh; v: THREE.Vector3 };
  let doom: { cause: DeathCause; t: number; restore: () => void; stage?: DeathStage } | null = null;
  let noiseDeath: {
    t: number; head: THREE.Object3D; scale: THREE.Vector3; visible: boolean; chunks: Chunk[]; popped: boolean;
  } | null = null;
  const chunkGeo = new THREE.IcosahedronGeometry(0.05, 0);
  const gore = new THREE.MeshBasicMaterial({ color: '#8d1016' });
  const looseCuts = new Map<THREE.Object3D, { pieces: NonNullable<ReturnType<typeof sliceSuit>>; age: number; room: number }>();
  const bounds = new THREE.Box3();
  const localBounds = new THREE.Matrix4();

  const cutLoose: RoomPlayerState['cutLoose'] = (blade, before, after) => {
    blade.updateWorldMatrix(true, false);
    localBounds.copy(blade.matrixWorld).invert();
    const point = blade.getWorldPosition(new THREE.Vector3());
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(blade.getWorldDirection(new THREE.Vector3()), point);
    for (const model of ctx.items.looseModels(ctx.player.currentRoomId)) {
      bounds.setFromObject(model, true).applyMatrix4(localBounds);
      if (bounds.max.x < -1.14 || bounds.min.x > 1.14 || bounds.min.z > 0 || bounds.max.z < 0
        || bounds.min.y > before + 0.46 || bounds.max.y < after) continue;
      const split = sliceSuit(ctx, plane, model);
      if (!split) continue;
      ctx.items.cutModel(model, true);
      split.update(0);
      looseCuts.set(model, { pieces: split, age: 0, room: ctx.player.currentRoomId });
      ctx.effect?.('deathBlade', 0.35, model.position);
    }
  };

  function restoreCut(model: THREE.Object3D, pieces: NonNullable<ReturnType<typeof sliceSuit>>): void {
    pieces.dispose();
    ctx.items.cutModel(model, false);
    looseCuts.delete(model);
  }

  function noiseBurst(at: THREE.Vector3): Chunk[] {
    return Array.from({ length: 35 }, () => {
      const mesh = new THREE.Mesh(chunkGeo, gore);
      mesh.position.copy(at);
      mesh.scale.setScalar(0.4 + Math.random());
      ctx.scene.add(mesh);
      const v = new THREE.Vector3((Math.random() - 0.5) * 5, 0.9 + Math.random() * 2.6, (Math.random() - 0.5) * 5);
      return { mesh, v };
    });
  }

  function clearNoiseDeath(): void {
    const noise = noiseDeath;
    if (!noise) return;
    noiseDeath = null;
    noise.head.scale.copy(noise.scale);
    noise.head.visible = noise.visible;
    noise.chunks.forEach(({ mesh }) => mesh.removeFromParent());
    if (noise.popped) ctx.player.mauled = false;
  }

  function updateNoiseDeath(dt: number): void {
    const noise = noiseDeath;
    if (!noise) return;
    noise.t += dt;
    if (noise.t < 1.37) {
      const pressure = THREE.MathUtils.smoothstep(noise.t, 0.06, 1.32);
      const shiver = Math.sin(noise.t * 82) * pressure;
      noise.head.scale.copy(noise.scale).multiplyScalar(1 + 0.16 * pressure + 0.012 * shiver);
      noise.head.rotation.x += 0.11 * shiver;
      noise.head.rotation.z += 0.13 * shiver;
      return;
    }
    if (!noise.popped) {
      const at = noise.head.getWorldPosition(new THREE.Vector3());
      noise.popped = true;
      noise.head.visible = false;
      noise.chunks = noiseBurst(at);
      ctx.effect?.('deathBurst', 0.87, at);
      ctx.player.mauled = true;
      ctx.player.releaseKeys();
    }
    for (const { mesh, v } of noise.chunks) {
      v.y -= 9.8 * dt;
      mesh.position.addScaledVector(v, dt);
    }
    if (noise.t >= 1.69) {
      clearNoiseDeath();
      finish('gurultu');
    }
  }

  function die(cause: DeathCause = 'genel', impact: DeathImpact = {}): void {
    if (doom || scene || noiseDeath?.popped || (__LOCAL__ && tools.ghostActive)) return;
    const p = ctx.player;
    if (cause === 'gurultu') {
      if (!noiseDeath) {
        const head = p.detachables()[2];
        noiseDeath = { t: 0, head, scale: head.scale.clone(), visible: head.visible, chunks: [], popped: false };
      }
      return;
    }
    clearNoiseDeath();
    const sprites = p.group.children.filter(child => child instanceof THREE.Sprite);
    const limbs = p.deathLegs().flatMap(({ hip, knee }) => [hip, knee]);
    const restore = poseSnapshot([p.body, ...p.detachables(), ...limbs, ...sprites]);
    p.body.visible = true;
    const stage = deathStage(ctx, cause, impact);
    if (!stage && cause !== 'isin' && cause !== 'sera' && cause !== 'seraBot' && cause !== 'lazer' && cause !== 'giyotin'
      && cause !== 'basinc' && cause !== 'vana' && cause !== 'golge') {
      restore();
      return finish(cause);
    }
    doom = { cause, t: 0, restore, stage };
    clearNotice();
    p.releaseKeys();
    p.mauled = true;
    p.body.visible = true;
    sprites.forEach(sprite => { sprite.visible = false; });
    if (stage) {
      p.clearTrail();
      p.deathView = () => {};
      stage.update(0, 0);
      return;
    }
    if(cause==='isin'){
      dust=scatterAsh(ctx);
      return;
    }
    const at = ctx.player.group.position.clone();
    if (cause === 'sera' || cause === 'seraBot') {
      const p = ctx.player;
      const center = ctx.world.rooms[31].center;
      const skull = ctx.scene.getObjectByName('greenhouse-skull')?.getWorldPosition(new THREE.Vector3())
        ?? new THREE.Vector3(center.x,1,center.z);
      const inward = new THREE.Vector3(center.x-at.x,0,center.z-at.z).normalize();
      if (!inward.lengthSq()) inward.set(0,0,1);
      const eye = at.clone().addScaledVector(inward,at.distanceTo(new THREE.Vector3(center.x,at.y,center.z))>4 ? 2.5 : -0.4);
      eye.x += inward.z*2.1;
      eye.z -= inward.x*2.1;
      const closeup = skull.clone().add(new THREE.Vector3(1.42,0.92,-0.4));
      p.deathView = () => {
        const t = doom?.t ?? 0;
        const fall = THREE.MathUtils.smoothstep(t,0.36,1.62);
        const gaze = THREE.MathUtils.smoothstep(t,1.48,3.22);
        const focus = at.clone().setY(1.34-fall).lerp(skull,gaze);
        p.camera.position.copy(eye).setY(1.75-fall*1.12).lerp(closeup,gaze);
        p.camera.lookAt(focus);
        p.camera.rotateZ(0.15*Math.sin(t*2)*(1-gaze)-fall*0.18);
      };
      return;
    }
    if (cause === 'lazer' || cause === 'giyotin' || cause === 'basinc') {
      const p = ctx.player;
      p.clearTrail();
      start.copy(at);
      end.copy(at);
      const center = ctx.world.rooms[p.currentRoomId].center;
      const source = impact.origin ?? new THREE.Vector3(center.x, 1.32, center.z);
      const away = new THREE.Vector3(at.x - source.x, 0, at.z - source.z);
      if (away.lengthSq() < 0.01) away.set(1,0,0);
      away.normalize();
      if (cause !== 'basinc') {
        slices = sliceSuit(ctx, impact.cut);
        if (cause === 'giyotin') ctx.effect?.('deathBlade', 0.93, at);
      }
      else {
        let reach = Infinity;
        let stop = -1;
        const wall = ctx.world.radius * Math.sqrt(3) / 2 - 0.62;
        const room = ctx.world.rooms[p.currentRoomId];
        for (const [side, angle] of room.edgeAngles.entries()) {
          const x = Math.cos(angle), z = Math.sin(angle);
          const out = away.x * x + away.z * z;
          if (out <= 0.001) continue;
          const distance = (wall - (at.x - center.x) * x - (at.z - center.z) * z) / out;
          if (distance < reach) { reach = distance; stop = side; }
        }
        end.copy(start).addScaledVector(away, Math.max(0.06, reach)).setY(0);
        if (stop >= 0 && room.edges[stop] !== 'closed') {
          const angle = room.edgeAngles[stop];
          const tangent = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
          const along = (end.x - center.x) * tangent.x + (end.z - center.z) * tangent.z;
          const jamb = CONFIG.world.doorWidth / 2 + 0.45;
          if (Math.abs(along) < jamb) end.addScaledVector(tangent, Math.sign(along || 1) * jamb - along);
        }
        ctx.effect?.('deathPressure', 0.97, source);
      }
      p.deathView = () => {
        const t = doom?.t ?? 0;
        const k = THREE.MathUtils.smoothstep(t, 0.18, 0.56);
        const focus = start.clone().lerp(end, k);
        p.body.visible = !slices;
        p.group.children.forEach(child => { if (child instanceof THREE.Sprite) child.visible = false; });
        p.camera.position.copy(focus).addScaledVector(away, -3.6);
        p.camera.position.y += 1.65 + (slices ? 0 : Math.sin(t*95)*0.22*(1-k));
        if (slices) {
          const follow = THREE.MathUtils.smoothstep(t, 0.35, 1.65);
          focus.y = THREE.MathUtils.lerp(start.y + 0.91, 0.24, follow);
          p.camera.position.y = THREE.MathUtils.lerp(start.y + 1.75, 2.15, follow);
        } else {
          focus.copy(p.group.position);
          focus.y += p.body.position.y + 0.84 * Math.cos(p.body.rotation.z);
          const follow = THREE.MathUtils.smoothstep(t,0.09,1.13);
          p.camera.position.copy(p.group.position).addScaledVector(away,-3.2);
          p.camera.position.x += away.z * (1.8-follow);
          p.camera.position.z -= away.x * (1.8-follow);
          p.camera.position.y = 1.45 + 0.6 * Math.sin(Math.PI*follow);
        }
        if (cause === 'basinc') {
          const reveal = 1 - THREE.MathUtils.smoothstep(t, 0.025, 0.19);
          p.camera.position.lerp(new THREE.Vector3(center.x + away.z * 4.5, 2.4, center.z - away.x * 4.5), reveal);
          focus.lerp(source, reveal * 0.72);
          deathCamera(ctx, focus, p.camera.position.clone().sub(focus), Math.sin(t * 46) * 0.03 * (1 - THREE.MathUtils.smoothstep(t, 0.25, 1.1)));
          return;
        }
        p.camera.lookAt(focus);
      };
      p.deathView();
      slices?.update(0);
      return;
    }
    const side = new THREE.Vector3(Math.cos(p.yaw) * 2.85, 0.63, -Math.sin(p.yaw) * 2.85);
    const focus = at.clone();
    p.deathView = () => {
      const t = doom?.t ?? 0;
      const low = THREE.MathUtils.smoothstep(t, 0.26, 1.42);
      focus.copy(at).y += THREE.MathUtils.lerp(1.12, cause === 'golge' ? 0.12 : 0.4, low);
      deathCamera(ctx, focus, side, cause === 'golge' ? -0.19 * low : 0.13 * low);
    };
    p.deathView();
  }

  const collapse = (dt: number): void => {
    const d = doom!;
    d.t += dt;
    const body = ctx.player.body;
    const k = Math.min(1, d.t / 0.9);
    if (d.stage) d.stage.update(d.t, dt);
    else if (dust) dust.update(dt);
    else if (slices) slices.update(d.t);
    else if (d.cause === 'sera' || d.cause === 'seraBot') {
      const kneel = THREE.MathUtils.smoothstep(d.t, 0.18, 0.68);
      const fall = THREE.MathUtils.smoothstep(d.t, 0.72, 1.64);
      const effort = (1 - fall) * Math.sin(d.t * 15);
      body.rotation.z = effort * 0.11 + fall * 0.28;
      body.rotation.x = 0.36 * kneel + 1.18 * fall;
      body.position.y = -0.31 * kneel + 0.51 * fall;
      const [right, left, head] = ctx.player.detachables();
      right.rotation.set(-0.42 - kneel * 1.31 + fall * 1.54, 0.21 * (1 - fall), -0.25 - fall * 0.41);
      left.rotation.set(-0.29 - kneel * 0.59 + effort * 0.13, 0, 0.26 + fall * 0.44);
      head.rotation.x = kneel * 0.37 + effort * 0.08 - fall * 0.13;
      ctx.player.deathLegs().forEach(({ hip, knee }, i) => {
        hip.rotation.x = kneel * (-0.94 + i * 0.36) + fall * 0.57;
        knee.rotation.x = kneel * (1.38 - i * 0.31) - fall * 1.04;
      });
      if (crossed(d.t, dt, 0.19)) ctx.effect?.('deathGasp', 0.77);
      if (crossed(d.t, dt, 1.53)) ctx.slam?.();
    }
    else if (d.cause === 'basinc') {
      const u = THREE.MathUtils.clamp((d.t - 0.085) / 0.51, 0, 1);
      const slide = THREE.MathUtils.smoothstep(d.t, 0.64, 1.38);
      const rebound = Math.sin(Math.PI * slide) * 0.58 + slide * 0.28;
      const launch = 1 - (1 - u) ** 1.55;
      const wallGap = start.distanceTo(end);
      ctx.player.group.position.lerpVectors(start, end, launch - rebound / (wallGap + 1));
      body.position.y = Math.sin(u * Math.PI / 2) * 1.15 * (1 - slide) + Math.sin(u * Math.PI) * 0.58 + slide * 0.24;
      body.rotation.z = -0.55 * Math.sin(u * Math.PI) + slide * 0.45;
      body.rotation.x = -0.83 * u - slide * 0.69;
      const [right, left, head] = ctx.player.detachables();
      right.rotation.x = -1.28 * (1 - slide) * u;
      left.rotation.x = -1.49 * (1 - slide) * u;
      right.rotation.z = -0.75 * u;
      left.rotation.z = 0.64 * u;
      head.rotation.x = -0.28 * (1 - slide) * u;
      if (crossed(d.t, dt, 0.595)) {
        ctx.effect?.('slam', 1, end);
        ctx.effect?.('deathBurst', 0.52, end);
      }
      if (crossed(d.t, dt, 1.38)) ctx.effect?.('slam', 0.55, end);
    } else if(d.cause==='vana'){
      const snap=Math.sin(Math.PI*Math.min(1,d.t/0.24));
      body.scale.y=1-snap*0.21;
      body.rotation.x=-1.46*THREE.MathUtils.smoothstep(d.t,0.13,0.78);
      body.rotation.z=0.18*Math.sin(d.t*16)*(1-k);
      body.position.y=0.17*k;
    }else if (d.cause === 'golge') {
      const sink = THREE.MathUtils.smoothstep(d.t, 0.55, 1.6);
      body.rotation.z = Math.sin(d.t * 58) * 0.13 * (1 - sink);
      body.rotation.y = sink * sink * 6;
      body.position.y = 0.38 * Math.sin(Math.PI * Math.min(1, d.t / 0.75));
      body.scale.set(1 + sink * 0.3, Math.max(0.04, 1 - sink * 0.96), 1 + sink * 0.3);
      black.style.background = '#14082b';
    }else {
      body.rotation.x = (-Math.PI / 2) * k * k;
      body.position.y = 0.18 * k;
    }
    if (d.stage) {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t, d.stage.duration - 0.65, d.stage.duration - 0.03));
      if (d.t < d.stage.duration) return;
    } else if (d.cause === 'sera' || d.cause === 'seraBot') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t,4.1,5.3));
      if (d.t < 5.5) return;
    } else if (d.cause === 'isin') {
      black.style.opacity=String(THREE.MathUtils.smoothstep(d.t,1.97,2.8));
      if(d.t<2.95) return;
    } else if (d.cause === 'giyotin') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t, 2.15, 2.83));
      if (d.t < 2.87) return;
    } else if (d.cause === 'lazer') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t, 3.15, 4.35));
      if (d.t < 4.75) return;
    } else {
      black.style.opacity = String(THREE.MathUtils.clamp(d.t - 1.6, 0, 1));
      if (d.t < 2.6) return;
    }
    endDoom();
    finish(d.cause);
    revealTime = 0.42;
    black.style.opacity = '1';
  };

  function endDoom(): void {
    if (!doom) return;
    doom.stage?.dispose?.();
    dust?.dispose();
    dust=undefined;
    slices?.dispose();
    slices = undefined;
    ctx.player.deathView = undefined;
    ctx.player.group.visible = true;
    doom.restore();
    doom = null;
    ctx.player.mauled = false;
    black.style.opacity = '0';
    black.style.background = '#000';
  }

  type Tear = { part: THREE.Object3D; hold: number; velocity: THREE.Vector3; spin: number; side: number };
  let scene: { attack: Maul; t: number; next: number; pieces: Tear[]; start: THREE.Vector3; from: THREE.Vector3; front: boolean; restore: () => void } | null = null;

  const maul = (attack: Maul): void => {
    if ((__LOCAL__ && tools.ghostActive) || doom || noiseDeath?.popped) { attack.end(); return; }
    if (scene) return;
    clearNoiseDeath();
    const p = ctx.player;
    const from = new THREE.Vector3(Math.sin(attack.yaw), 0, Math.cos(attack.yaw));
    const front = from.x * Math.sin(p.group.rotation.y) + from.z * Math.cos(p.group.rotation.y) >= 0;
    const restore = poseSnapshot([p.body, ...p.detachables(), ...p.group.children.filter(child => child instanceof THREE.Sprite)]);
    scene = { attack, t: 0, next: 0, pieces: [], from, front, start: p.group.position.clone(), restore };
    clearNotice();
    p.releaseKeys();
    p.clearTrail();
    p.mauled = true;
    p.body.visible = true;
    p.group.children.forEach(child => { if (child instanceof THREE.Sprite) child.visible = false; });
  };

  function cleanAttack(): void {
    if (!scene) return;
    const { attack, pieces, restore } = scene;
    scene = null;
    pieces.forEach(piece => piece.part.removeFromParent());
    restore();
    ctx.player.deathView = undefined;
    ctx.player.mauled = false;
    black.style.opacity = '0';
    attack.end();
  }

  const play = (dt: number): void => {
    const active = scene!;
    active.t += dt;
    const { attack, t, from, front } = active;
    const p = ctx.player;
    const body = p.body;
    const parts = p.detachables();
    const fall = THREE.MathUtils.smoothstep(t, 0, KEEPER_MAUL.pin);
    const fight = THREE.MathUtils.smoothstep(t, 0.32, 0.63) * (1 - THREE.MathUtils.smoothstep(t, 2.52, 3.43));
    const shake = Math.sin(t * 32) * fight;
    p.group.position.copy(active.start).addScaledVector(from, -fall * 0.53 + shake * 0.08);
    body.rotation.set((front ? -1.48 : 1.54) * fall, 0, shake * 0.09);
    body.position.y = 0.22 * fall;
    parts.forEach((part, i) => {
      if (part.visible && i < 2) part.rotation.set(-0.56 - 1.16 * fight + fight * Math.sin(t * 23 + i), 0.2 * shake, (i ? -1 : 1) * 0.26);
    });
    attack.pose(t, dt);
    if (crossed(t, dt, KEEPER_MAUL.pin)) ctx.effect?.('slam', 0.68, p.group.position);
    const tear = KEEPER_MAUL.tears[active.next];
    if (tear !== undefined && crossed(t, dt, tear - 0.22)) ctx.effect?.('keeperClaw', 0.78, p.group.position);
    if (tear !== undefined && t >= tear) {
      const part = parts[active.next];
      part.updateWorldMatrix(true, false);
      const copy = part.clone();
      part.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      copy.visible = true;
      ctx.scene.add(copy);
      part.visible = false;
      const side = active.next % 2 ? -1 : 1;
      active.pieces.push({ part: copy, hold: KEEPER_MAUL.grip, velocity: new THREE.Vector3(), spin: side * 8, side });
      active.next++;
      ctx.effect?.('deathRend', 0.93, attack.mouth());
    }
    for (const piece of active.pieces) {
      if (piece.hold > 0) {
        piece.hold = Math.max(0, piece.hold - dt);
        piece.part.position.copy(attack.mouth());
        piece.part.rotateZ(dt * piece.spin * 1.8);
        if (piece.hold === 0) {
          piece.velocity.set(from.z * 4.1 * piece.side - from.x * 0.85, 2.45, -from.x * 4.1 * piece.side - from.z * 0.85);
        }
        continue;
      }
      piece.velocity.y -= 9.8 * dt;
      piece.part.position.addScaledVector(piece.velocity, dt);
      piece.part.rotateX(dt * piece.spin);
      const room = ctx.world.rooms[p.currentRoomId];
      for (const angle of room.edgeAngles) {
        const x = Math.cos(angle), z = Math.sin(angle);
        const over = (piece.part.position.x - room.center.x) * x + (piece.part.position.z - room.center.z) * z
          - (ctx.world.radius * Math.sqrt(3) / 2 - 0.38);
        if (over <= 0) continue;
        piece.part.position.x -= x * over;
        piece.part.position.z -= z * over;
        const speed = Math.max(0, piece.velocity.x * x + piece.velocity.z * z) * 1.34;
        piece.velocity.x -= x * speed;
        piece.velocity.z -= z * speed;
      }
      if (piece.part.position.y < 0.15) {
        piece.part.position.y = 0.15;
        piece.velocity.y *= -0.18;
        piece.velocity.x *= 0.78;
        piece.velocity.z *= 0.78;
        piece.spin *= 0.54;
      }
    }
    p.deathView = () => {
      const intent = new THREE.Vector3(from.z * 3.3 + from.x * 0.52, 1.11, -from.x * 3.3 + from.z * 0.52);
      deathCamera(ctx, p.group.position.clone().setY(0.83), intent, shake * 0.055);
    };
    danger(fight * (0.43 + shake * 0.12));
    black.style.opacity = String(THREE.MathUtils.smoothstep(t, 3.61, KEEPER_MAUL.end));
    if (t >= KEEPER_MAUL.end) {
      finish('bekci');
      revealTime = 0.42;
      black.style.opacity = '1';
    }
  };

  function reset(): void {
    endDoom();
    cleanAttack();
    clearNoiseDeath();
    looseCuts.forEach(({ pieces }, model) => restoreCut(model, pieces));
    revealTime = shadowAttempts = 0;
    clearNotice();
    black.style.opacity = '0';
    danger(0);
  }

  return {
    die,
    updateNoiseDeath,
    maul,
    cutLoose,
    danger,
    reset,
    update(dt: number): Box[] {
      if (scene && ctx.player.currentRoomId!==20) cleanAttack();
      if (scene) play(dt);
      if (revealTime > 0) {
        revealTime = Math.max(0, revealTime - dt);
        black.style.opacity = String(THREE.MathUtils.smoothstep(revealTime, 0, 0.42));
      }
      if (doom) collapse(dt);
      for (const [model, cut] of looseCuts) {
        if (!model.parent || !ctx.items.isCutModel(model) || ctx.player.currentRoomId !== cut.room) restoreCut(model, cut.pieces);
        else if (cut.age < 1.8) {
          cut.age += dt;
          cut.pieces.update(cut.age);
        }
      }
      visit(ctx.player.currentRoomId);
      noticeTime -= dt;
      const elapsed = NOTICE_TIME - noticeTime;
      if (elapsed >= 5) lost.style.display = 'none';
      if (noticeTime > 0 && notice.textContent !== message) {
        const count = Math.ceil(message.length * Math.min(1, elapsed / 2.45));
        if (count > (notice.textContent?.length ?? 0)) {
          if (message[count-1] !== ' ') typeKey();
          notice.textContent = message.slice(0, count);
        }
      }
      if (noticeTime <= 0) notice.hidden = true;
      return [];
    },
    dispose(): void {
      reset();
      veil.remove();
      black.remove();
      notice.remove();
      lost.remove();
      chunkGeo.dispose();
      gore.dispose();
    },
  };
}
