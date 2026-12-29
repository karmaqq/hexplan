import { matchesAction } from './Bindings';
import { driftGateReady } from './World';
import { tools } from '../Tools';
import * as THREE from 'three';
import { type WorldState, BRIDGE_BAY, CONFIG, DOORS, type DoorType, type ItemId, game, quarantine } from './World';
import type { PlayerController } from '../Player/PlayerController';
import { type ItemSystem, NAMES } from '../Player/Inventory';
import { createItemModel } from '../Player/ItemModels';
import type { Prompt, Requirement } from '../UI/Hud';
import { type Box, type RoomPlayerState, orientedTouches, LASER_HEIGHTS, PANEL_CLEAR, PANEL_HOLD, PANEL_REACH, PANEL_SLIDE_TIME, laserOn, laserWarning, panelOffset, drawClaws } from '../Rooms/RoomKit';

export type MechanicContext = {
  scene: THREE.Scene;
  world: WorldState;
  player: PlayerController;
  items: ItemSystem;
  cue: (name: "step" | "fail" | "solve", rate?: number) => void;
  slam?: () => void;
  clank?: (name: "chain" | "clank" | "unlatch" | "hiss", x: number, z: number) => void;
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
  mesh: THREE.Mesh;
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
    if (!matchesAction(e, 'interact') || e.repeat || !this.player) return;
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

  addPanel(o: Opening): Box {
    const inner = o.width - FRAME_W * 2;
    const slide = o.width;
    const geo = new THREE.BoxGeometry(inner, o.top, PANEL_THICKNESS);
    const mat = new THREE.MeshStandardMaterial({
      color: "#b8c6d6",
      roughness: 0.4,
      metalness: 0.45,
      emissive: new THREE.Color("#1d3550"),
      emissiveIntensity: 0.3,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, o.top / 2, 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    o.parent.add(mesh);
    this.disposables.push(geo, mat);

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

type Kind = "seal" | "gear" | "bridge" | "side" | "hatch";
type Rule = {
  kind: Kind;
  item?: ItemId;
  from?: number[];
  keep?: boolean;
  needs?: string;
  manual?: string;
};

type Door = {
  a: number;
  b: number;
  flag?: string;
  type: DoorType;
  rule: Rule;
  group: THREE.Group;
  open: boolean;
  moat?: THREE.Group;
  bridge?: THREE.Group;
  marker?: THREE.Group;
  edge?: THREE.MeshBasicMaterial;
  from?: number;
  dungeon?: ReturnType<typeof createDungeonDoor>;
  style?: DoorStyle;
  pulled?: boolean;
  swing?: number;
  drive?: ReturnType<typeof clockwork>;
  lift?: number;
  latch?: (t: number) => void;
};

const RULES: Record<string, Rule> = {
  muhur3: { kind: "seal", item: "seal", keep: true },
  muhur10: { kind: "seal", item: "seal", keep: true },
  guc: { kind: "side", from: [10], manual: "Basınç panosundan güç ver" },
  kasa: { kind: "side", from: [9, 23], needs: "guc", manual: "Karantina şalteri" },
  bridge: { kind: "bridge", item: "bridge", from: [13] },
  disli: { kind: "gear", item: "gear", from: [29] },
  kol21: { kind: "side", from: [21] },
  muhur12: { kind: "seal", item: "seal", keep: true },
  kacis20: { kind: "hatch", from: [20] },
  teras19: { kind: "side", from: [19] },
  golge: { kind: "side", from: [26], manual: "Gölge plakaları" },
  pres: { kind: "side", from: [25], manual: "Pres şalteri" },
  ekip: { kind: "side", manual: "Serayı bul" },
  kol28: { kind: "side", from: [28] },
  parmaklik27: { kind: "side", from: [27] },
  suited: { kind: "side", from: [31], manual: "Koruyucu bot gerekli" },
  kol34: { kind: "side", from: [34], manual: "Yedek terminal" },
};

const LIFT_TIME = 1.8;
const keyOf = (flag: string) => (flag === 'ekip' ? 'exposed' : flag);

const ONE_WAY: Rule = { kind: "side" };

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
      const rule = d.flag ? RULES[d.flag] : ONE_WAY;
      if (d.flag && !RULES[d.flag])
        throw new Error("Kapı kuralı eksik: " + d.flag);
      const flip = !!rule.from && !rule.from.includes(d.a);
      const style: DoorStyle | undefined =
        d.flag === "teras19" ? "terrace" : (d.flag === "kacis20" || d.flag === "parmaklik27") ? "exit" : d.a === 7 && d.b === 20 ? "entry" : undefined;
      const dungeon = style ? createDungeonDoor(style) : undefined;
      const group = dungeon?.group ?? createBarrier(rule.kind);
      const drive = rule.kind === 'gear' ? clockwork(group) : undefined;
      ctx.scene.add(group);
      if (d.flag === 'kol21') {
        const plate = new THREE.Mesh(
          new THREE.BoxGeometry(CONFIG.world.doorWidth + 0.02, CONFIG.world.doorHeight, 0.09),
          new THREE.MeshStandardMaterial({ color: '#4a3128', metalness: 0.6, roughness: 0.75 }),
        );
        plate.position.set(0, CONFIG.world.doorHeight / 2, 0.12);
        group.add(plate);
        const iron = new THREE.MeshStandardMaterial({color:'#282932',metalness:0.7});
        const brass = new THREE.MeshStandardMaterial({color:'#b07b44',metalness:0.6});
        const w = CONFIG.world.doorWidth - 0.18, h = CONFIG.world.doorHeight-0.12;
        const piece=(geo:THREE.BufferGeometry,mat:THREE.Material,x:number,y:number,z:number)=>{
          const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);group.add(m);return m;
        };
        for (const [side,z] of [[-1,-0.09],[1,0.18]]) {
          for(const y of [0.1,0.47,h-0.48,h-0.1]){
            piece(new THREE.BoxGeometry(w,0.115,0.045),iron,0,y,z);
            for(let i=-3;i<=3;i++) piece(new THREE.SphereGeometry(0.029,6,4),brass,i*w/8,y,z+side*0.025);
          }
          for(const sign of [-1,1]) piece(new THREE.BoxGeometry(0.078,h,0.06),iron,sign*(w/2-0.05),h/2,z);
          piece(new THREE.TorusGeometry(0.103,0.021,7,20),brass,0,1.49,z+side*0.025);
        }
      }
      return {
        a: flip ? d.b : d.a,
        b: flip ? d.a : d.b,
        flag: d.flag,
        type: d.type,
        rule,
        group,
        drive,
        latch: d.flag === 'kol21' ? installLatch(group, false) : undefined,
        dungeon,
        style,
        open: !!d.flag && game.openLocks.includes(keyOf(d.flag)),
        ...(rule.kind === "bridge" ? createMoat(ctx.scene) : {}),
      };
    },
  );

  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLInputElement).type === "text") return;
    if (matchesAction(e, 'interact') && !e.repeat && !ctx.player.locked && !ctx.player.mauled && !ctx.player.usingStation) tryOpen();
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
    return doors.find(
      (d) =>
        d.flag &&
        !d.dungeon && !(d.flag === 'ekip' && d.a === 6 && !driftGateReady()) &&
        !d.open &&
        !(d.flag === "kasa" && quarantine.armed) &&
        (d.rule.kind === "bridge"
          ? d.a === ctx.player.currentRoomId && p.y > -0.25 && Math.hypot(p.x - bridgeLanding(d).x, p.z - bridgeLanding(d).z) < 1.55
          : Math.hypot(p.x - d.group.position.x, p.z - d.group.position.z) < 2.2),
    );
  }

  function hinged(): [Door, "shut" | "open" | "locked" | "wrong"] | undefined {
    const p = ctx.player.group.position;
    const room = ctx.player.currentRoomId;
    const d = doors.find(
      (o) => o.dungeon && (room === o.a || room === o.b) &&
        Math.hypot(p.x - o.group.position.x, p.z - o.group.position.z) < 2.2,
    );
    if (!d) return;
    if (room !== d.a && !(d.style === "terrace" && d.open)) {
      return d.style === "entry" || (d.swing ?? 0) > 0 ? undefined : [d, "wrong"];
    }
    return [d, d.pulled ? "open" : "shut"];
  }

  function requirements({ rule }: Door): Requirement[] {
    const { item, from, needs, manual } = rule;
    const list: Requirement[] = [];
    if (from && !from.includes(ctx.player.currentRoomId)) {
      return [{ label: "Diğer taraftan açılır", met: false }];
    }
    if (needs) list.push({ label: "Güç", met: game.openLocks.includes(needs) });
    if (item) {
      const have = ctx.items.has(item) ? 1 : 0;
      list.push({ label: NAMES[item], have, need: 1, met: have === 1 });
    }
    if (manual) list.push({ label: manual, met: false });
    return list;
  }

  function tryOpen(): void {
    const near = hinged();
    if (near) {
      const [d, state] = near;
      if (state === "shut") {
        ctx.player.faceTowards(d.group.position.x, d.group.position.z);
        if (d.flag && !d.open) {
          game.openLocks.push(d.flag);
          d.open = true;
        }
        d.pulled = true;
        d.from = ctx.player.currentRoomId;
        ctx.player.act("push");
      }
      return;
    }
    const door = lockedNearby();
    if (!door) return;
    ctx.player.faceTowards(door.group.position.x, door.group.position.z);
    if (!requirements(door).every((r) => r.met)) {
      ctx.cue("fail");
      return;
    }
    if (door.rule.kind === 'seal') {
      ctx.player.seals.unlock(door.group, door.flag!);
      return;
    }
    const { item, keep } = door.rule;
    if (door.drive) {
      const player = ctx.player;
      player.faceTowards(door.group.position.x, door.group.position.z);
      player.act('insert');
      player.cine = true;
      const start = player.carryAnchor.getWorldPosition(new THREE.Vector3());
      door.drive.begin(door.group.worldToLocal(start));
    }
    if (item && !keep) ctx.items.consume(item);
    game.openLocks.push(door.flag!);
    if(door.flag==='kol21') {
      ctx.player.act('push');
    }else if(door.flag!=='disli'){
      for(const d of doors) if(d.flag===door.flag) d.open=true;
    }
    if(!door.drive && door.flag!=='kol21') ctx.cue("solve");
  }

  return {
    prompt(): Prompt | null {
      const near = hinged();
      if (near) {
        const [d, state] = near;
        if (state === "open") return null;
        const { x, z } = d.group.position;
        const at = new THREE.Vector3(x, 1.7, z);
        if (state === "wrong") {
          const label = d.flag === "kacis20" ? "Buradan giremezsin" : "Diğer taraftan açılır";
          return { title: "Kapı", at, ready: false, needs: [{ label, met: false }] };
        }
        const title = state === "shut" ? "Aç" : "Kilitli";
        return { title, at, ready: state === "shut" };
      }
      const door = lockedNearby();
      if (!door) return null;
      const needs = requirements(door);
      const { x, z } = door.group.position;
      return {
        title: door.rule.kind === "bridge" ? "Köprü Geçidi" : door.rule.kind === "seal" ? "Mührü bastır" : "Kapı",
        at: door.rule.kind === "bridge" ? bridgeLanding(door) : new THREE.Vector3(x, 1.7, z),
        ready: needs.every((r) => r.met),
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
        d.latch?.(THREE.MathUtils.smoothstep(lift, 0, 0.23));
        d.group.position.set(x, THREE.MathUtils.smoothstep(lift, d.latch ? 0.23 : 0, 1) * CONFIG.world.doorHeight, z);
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
          if (d.style === "entry" && before > 0 && d.swing === 0 && room === d.b) ctx.slam?.();
        }
        const armed = d.flag === "kasa" && quarantine.armed;
        const unstable = d.flag === "ekip" && (d.a === 6 || d.b === 6) && !driftGateReady();
        const shut = d.drive ? d.lift! < 1 : !unstable && (d.dungeon ? (d.swing ?? 0) < 0.7 : (!!d.flag && !d.open && !armed) || rising);
        d.group.visible = !!d.dungeon || !!d.drive || shut;
        if (d.moat && d.bridge) {
          d.moat.position.copy(d.group.position);
          d.moat.rotation.y = yaw;
          d.bridge.visible = d.open;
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
        if (!shut) continue;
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
        if (d.latch || d.rule.kind === 'seal') {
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

function installLatch(group: THREE.Group, slide: boolean) {
  const steel = new THREE.MeshStandardMaterial({color: '#465262', metalness: 0.7, roughness: 0.4});
  const brass = new THREE.MeshStandardMaterial({color: '#edab52', metalness: 0.52, roughness: 0.32, emissive: '#804210'});
  const part = (w: number, h: number, d: number, x: number, y: number, z: number, parent = group, material = steel) => {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    piece.position.set(x, y, z);
    parent.add(piece);
  };
  const pivot = new THREE.Group();
  group.add(pivot);
  pivot.position.set(0, 1.14, -0.18);
  part(1.63, 0.17, 0.1, 0, 1.14, -0.04);
  if (slide) {
    for (const x of [-0.52, 0.32, 0.74]) part(0.13, 0.28, 0.23, x, 1.14, -0.16);
    part(1.08, 0.105, 0.1, 0.32, 0, 0, pivot, brass);
    part(0.09, 0.26, 0.1, 0.1, -0.1, -0.07, pivot, brass);
    return (t: number) => { pivot.position.x = -0.39 * t; };
  }
  part(0.36, 0.92, 0.11, 0, 1.14, -0.11);
  part(0.075, 0.48, 0.08, 0, 0.21, 0, pivot, brass);
  part(0.39, 0.105, 0.13, 0, 0.43, -0.04, pivot, brass);
  return (t: number) => { pivot.rotation.x = -2.65 * (1 - t); };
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

export type DoorStyle = 'entry' | 'exit' | 'terrace';

export function createDungeonDoor(style: DoorStyle) {
  const width = CONFIG.world.doorWidth - 0.04;
  const height = CONFIG.world.doorHeight;
  const wood = new THREE.MeshStandardMaterial({ color: style === 'terrace' ? '#9a6b42' : '#4a3226', roughness: 0.95 });
  const dark = new THREE.MeshStandardMaterial({ color: style === 'terrace' ? '#83592f' : '#35251d', roughness: 0.95 });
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
  } else if (style === 'terrace') {
    const brass = new THREE.MeshStandardMaterial({ color: '#d2a95c', roughness: 0.3, metalness: 0.85 });
    const glass = new THREE.MeshBasicMaterial({ color: '#ffcf85' });
    for (const z of [-0.08, 0.08]) {
      for (const [r, t, x, y, m] of [[0.09, 0.018, width - 0.25, 1.05, brass], [0.25, 0.04, width / 2, 1.65, brass]] as const) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 24), m);
        ring.position.set(x, y, z);
        hinge.add(ring);
      }
      const pane = new THREE.Mesh(new THREE.CircleGeometry(0.23, 24), glass);
      pane.position.set(width / 2, 1.65, z);
      if (z < 0) pane.rotation.y = Math.PI;
      hinge.add(pane);
    }
  }

  let slid = 0;
  let swing = 0;
  let way = -1;
  return {
    group,
    update(dt: number, open: boolean, dir: number): number {
      if (swing === 0) way = dir;
      if (open && way === dir) {
        slid = style === 'entry' ? Math.min(1, slid + dt * 2.2) : 1;
        if (slid >= 1) swing = Math.min(1, swing + dt * (style === 'exit' ? 2.6 : 1.3));
      } else {
        swing = Math.max(0, swing - dt * (style === 'terrace' ? 0.8 : 4));
        if (swing <= 0) slid = Math.max(0, slid - dt * (style === 'terrace' ? 1.6 : 5));
      }
      hinge.rotation.y = way * swing * swing * (3 - 2 * swing) * 1.75;
      bolt.position.x = -slid * 0.3;
      return swing;
    },
  };
}
