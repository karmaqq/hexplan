import { tools } from '../Tools';
import * as THREE from 'three';
import { type WorldState, BRIDGE_BAY, CONFIG, DEFAULT_CONFIG, DOOR_RULES, DOORS, type DoorRule, type DoorType, driftGateReady, game, quarantine, recoveryRooms, visit } from './World';
import { matchesAction, type PlayerController } from '../Player/Controller';
import { createItemModel, type ItemSystem, NAMES } from '../Player/Inventory';
import { cursorMode, type Prompt, type Requirement } from '../UI/UI';
import { type Box, type Maul, type RoomPlayerState, orientedTouches, LASER_HEIGHTS, PANEL_CLEAR, PANEL_HOLD, PANEL_REACH, PANEL_SLIDE_TIME, laserOn, laserWarning, panelOffset, drawClaws } from '../Rooms/RoomCore';

export type MechanicContext = {
  scene: THREE.Scene;
  world: WorldState;
  player: PlayerController;
  items: ItemSystem;
  cue: (name: "step" | "fail" | "solve", rate?: number) => void;
  slam?: (x?: number, z?: number) => void;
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
  from?: number;
  dungeon?: ReturnType<typeof createDungeonDoor>;
  style?: DoorStyle;
  pulled?: boolean;
  swing?: number;
  drive?: ReturnType<typeof clockwork>;
  lift?: number;
  latch?: (t: number) => void;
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
    if (room !== d.a && !((d.style === "terrace" || d.flag === "parmaklik27") && d.open)) {
      return (d.swing ?? 0) > 0 ? undefined : [d, "wrong"];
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
        if (d.flag && !d.open) {
          if (!ctx.items.unlockDoor(d.flag, ctx.player.currentRoomId)) return;
          d.open = true;
        }
        ctx.player.faceTowards(d.group.position.x, d.group.position.z);
        d.pulled = true;
        d.from = ctx.player.currentRoomId;
        if (d.flag === "kacis20") ctx.clank?.("unlatch", d.group.position.x, d.group.position.z);
        ctx.player.act("push");
      }
      return;
    }
    const door = lockedNearby();
    if (!door) return;
    ctx.player.faceTowards(door.group.position.x, door.group.position.z);
    if (door.rule.kind === 'seal') {
      if (!requirements(door).every(r => r.met)) {
        ctx.cue("fail");
        return;
      }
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
          const label = d.flag === "kacis20" ? "Buradan giremezsin" : d.style === "entry" ? "Buradan dönemezsin" : "Diğer taraftan açılır";
          return { title: "Kapı", at, ready: false, needs: [{ label, met: false }] };
        }
        const title = state === "shut" && d.flag === 'parmaklik27' && d.open ? 'Arşiv kestirmesini aç'
          : state === "shut" ? "Aç" : "Kilitli";
        return { title, at, ready: state === "shut" };
      }
      const door = lockedNearby();
      if (!door) {
        const { currentRoomId, group: { position } } = ctx.player;
        const shortcut = doors.find(d => d.open && !d.dungeon && d.flag === 'kol21'
          && (d.a === currentRoomId || d.b === currentRoomId)
          && Math.hypot(d.group.position.x - position.x, d.group.position.z - position.z) < 2.6);
        return shortcut ? { title: 'Sandık kestirmesi', at: new THREE.Vector3(shortcut.group.position.x, 1.7, shortcut.group.position.z), ready: false, labelOnly: true } : null;
      }
      const needs = requirements(door);
      const { x, z } = door.group.position;
      return {
        title: door.rule.kind === "bridge" ? "Köprü Geçidi" : door.rule.kind === "seal" ? "Mührü bastır"
          : door.flag === 'kol21' ? 'Sandık kestirmesini aç' : 'Kapı',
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

const DEATHS = {
  imha: '{oyuncu}, gaz hattını zamanında kapatamadın. 23’te şalteri indir, 22’de mührü yuvaya bastır.',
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
  genel: 'Öldün. Nasıl başardığını tesis de merak ediyor.',
};
export type DeathCause = keyof typeof DEATHS;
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
  die: (cause?: DeathCause) => void;
  maul: (attack: Maul) => void;
  danger: (amount: number) => void;
};

function sliceSuit(ctx: MechanicContext) {
  const root = ctx.player.body;
  const origin = ctx.player.group.position.clone();
  root.updateWorldMatrix(true, true);
  const cuts = LASER_HEIGHTS.map(h => h - origin.y);
  const edges = [-2, ...cuts, 4];
  const black = new THREE.MeshBasicMaterial({ color: '#050304', side: THREE.DoubleSide });
  const hot = new THREE.MeshBasicMaterial({ color: '#ff5815', toneMapped: false, side: THREE.DoubleSide });
  const buffers: THREE.BufferGeometry[] = [];
  const sources: { vertices: THREE.Vector3[]; index: THREE.BufferAttribute | null; material: THREE.Material; min: number; max: number }[] = [];
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
    const g = node.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    let min = Infinity, max = -Infinity;
    const vertices = Array.from({ length: pos.count }, (_, j) => {
      const v = new THREE.Vector3().fromBufferAttribute(pos, j).applyMatrix4(node.matrixWorld).sub(origin);
      min = Math.min(min, v.y);
      max = Math.max(max, v.y);
      return v;
    });
    sources.push({ vertices, index: g.index, material: node.material, min, max });
  });
  const parts = edges.slice(1).map((top, i) => {
    const low = edges[i];
    const group = new THREE.Group();
    ctx.scene.add(group);
    const base = Math.max(-origin.y, low);
    const tilt = (i % 2 ? 1 : -1) * 1.37;
    let rest = 0;
    const pivot = (base + Math.min(1.95, top)) / 2;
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
    return { group, pivot, base, rest, tilt };
  });
  return {
    update(t: number) {
      parts.forEach(({ group, pivot, base, rest, tilt }, i) => {
        const fall = Math.max(0, t - 0.18 - 0.045 * i) * 0.73;
        const k = THREE.MathUtils.smoothstep(fall, 0, 0.84);
        const dir = i % 2 ? 1 : -1;
        group.position.copy(origin);
        group.position.x += dir * k * (0.24 + 0.19 * i);
        group.position.z += (i - 1.5) * k * 0.32;
        group.position.y = Math.max(THREE.MathUtils.lerp(pivot - base, rest, k) + 0.008, origin.y + pivot + i * fall * 0.95 - 4.9 * fall * fall);
        group.rotation.z = tilt * k;
      });
      hot.color.setRGB(1, 0.05 + 0.26 * Math.exp(-t * 2), 0.005);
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

export function createDeathSystem(ctx: MechanicContext, typeKey: () => void): DeathSystem {
  const veil = document.createElement('div');
  const notice = document.createElement('div');
  let noticeTime = 0;
  let revealTime = 0;

  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d';
  notice.style.cssText = 'position:absolute;top:4%;left:50%;transform:translateX(-50%);width:min(660px,86%);padding:16px 22px;background:#000;color:#fff;font:700 19px/1.5 monospace;border-radius:0;pointer-events:none;z-index:30;display:none';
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

  const finish = (cause: DeathCause): void => {
    cleanAttack();
    const death = ctx.player.currentRoomId;
    const options = recoveryRooms(death);
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = ctx.items.scatter(target);
    ctx.player.respawn();
    danger(0);
    message = DEATHS[cause].replace('{oyuncu}', () => CONFIG.player.name.trim() || DEFAULT_CONFIG.player.name);
    notice.textContent = '';
    const number = document.createElement('b');
    number.style.color = '#ff912f';
    number.textContent = String(target);
    lost.replaceChildren('Eşyalarını ', number, '. odada bulabilirsin');
    lost.style.display = moved ? 'block' : 'none';
    notice.style.display = 'block';
    noticeTime = NOTICE_TIME;
    ctx.cue('fail', 0.35);
  };

  type Chunk = { mesh: THREE.Mesh; v: THREE.Vector3 };
  let doom: { cause: DeathCause; t: number; chunks: Chunk[] } | null = null;
  const chunkGeo = new THREE.IcosahedronGeometry(0.05, 0);
  const gore = new THREE.MeshBasicMaterial({ color: '#8d1016' });

  function die(cause: DeathCause = 'genel'): void {
    if (doom || (__LOCAL__ && tools.ghostActive)) return;
    if (cause !== 'isin' && cause !== 'sera' && cause !== 'seraBot' && cause !== 'lazer' && cause !== 'basinc' && cause !== 'pres' && cause !== 'gurultu' && cause !== 'vana') return finish(cause);
    cleanAttack();
    doom = { cause, t: 0, chunks: [] };
    ctx.player.mauled = true;
    ctx.player.body.visible = true;
    if(cause==='isin'){
      noticeTime=0;
      notice.style.display=lost.style.display='none';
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
    if (cause === 'lazer' || cause === 'basinc') {
      const p = ctx.player;
      p.clearTrail();
      start.copy(at);
      end.copy(at);
      const center = ctx.world.rooms[p.currentRoomId].center;
      const away = new THREE.Vector3(at.x - center.x, 0, at.z - center.z);
      if (away.lengthSq() < 0.01) away.set(1,0,0);
      away.normalize();
      if (cause === 'lazer') slices = sliceSuit(ctx);
      else {
        const dot = Math.max(...Array.from({ length: 6 }, (_, i) => away.x * Math.cos(i*Math.PI/3) + away.z * Math.sin(i*Math.PI/3)));
        end.set(center.x, 0, center.z).addScaledVector(away, (ctx.world.radius * Math.sqrt(3)/2 - 0.75) / dot);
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
        if (!slices) {
          const reveal = 1 - THREE.MathUtils.smoothstep(t, 0.03, 0.31);
          const tank = new THREE.Vector3(center.x, 1.32, center.z);
          p.camera.position.lerp(new THREE.Vector3(center.x + away.z * 4.5, 2.4, center.z - away.x * 4.5), reveal);
          focus.lerp(tank, reveal);
        }
        p.camera.lookAt(focus);
      };
      p.deathView();
      slices?.update(0);
      return;
    }
    at.y += cause === 'pres' ? 0.15 : 1.65;
    if (cause === 'gurultu') ctx.player.detachables()[2].visible = false;
    if(cause==='vana') return;
    for (let i = 0; i < 45; i++) {
      const mesh = new THREE.Mesh(chunkGeo, gore);
      mesh.position.copy(at);
      mesh.scale.setScalar(0.4 + Math.random());
      ctx.scene.add(mesh);
      const v = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(5);
      v.y = cause === 'pres' ? Math.random() : 1 + Math.random() * 3;
      doom.chunks.push({ mesh, v });
    }
  }

  const collapse = (dt: number): void => {
    const d = doom!;
    d.t += dt;
    const body = ctx.player.body;
    const k = Math.min(1, d.t / (d.cause === 'pres' ? 0.12 : 0.9));
    if (dust) dust.update(dt);
    else if (slices) slices.update(d.t);
    else if (d.cause === 'sera' || d.cause === 'seraBot') {
      const fall = THREE.MathUtils.smoothstep(d.t,0.36,1.62);
      body.rotation.z = Math.sin(d.t*6)*0.14*(1-fall);
      body.rotation.x = -1.53*fall;
      body.position.y = 0.22*fall;
      if (d.t >= 1.53 && d.t-dt < 1.53) ctx.slam?.();
    }
    else if (d.cause === 'basinc') {
      const u = THREE.MathUtils.clamp((d.t-0.12)/0.94,0,1);
      const bounce = Math.max(0,d.t-1.06);
      ctx.player.group.position.lerpVectors(start,end,u*(1.32-0.32*u));
      body.position.y = 5.2*u*(1-u)+0.26*u+Math.abs(Math.sin(bounce*12))*0.35*Math.exp(-bounce*5);
      body.rotation.z = 1.52*u + Math.sin(u*Math.PI)*0.7;
      body.rotation.x = -0.44*Math.sin(u*Math.PI);
      if (d.t >= 1.06 && d.t-dt < 1.06) ctx.slam?.();
    } else if(d.cause==='vana'){
      const snap=Math.sin(Math.PI*Math.min(1,d.t/0.24));
      body.scale.y=1-snap*0.21;
      body.rotation.x=-1.46*THREE.MathUtils.smoothstep(d.t,0.13,0.78);
      body.rotation.z=0.18*Math.sin(d.t*16)*(1-k);
      body.position.y=0.17*k;
    }else if (d.cause === 'pres') body.scale.set(1 + k * 0.7, 1 - k * 0.92, 1 + k * 0.7);
    else {
      body.rotation.x = (-Math.PI / 2) * k * k;
      body.position.y = 0.18 * k;
    }
    for (const c of d.chunks) {
      c.v.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        c.v.set(0, 0, 0);
      }
    }
    if (d.cause === 'sera' || d.cause === 'seraBot') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t,4.1,5.3));
      if (d.t < 5.5) return;
    } else if (d.cause === 'isin') {
      black.style.opacity=String(THREE.MathUtils.smoothstep(d.t,1.97,2.8));
      if(d.t<2.95) return;
    } else if (d.cause === 'lazer') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t, 3.15, 4.35));
      if (d.t < 4.75) return;
    } else {
      black.style.opacity = String(THREE.MathUtils.clamp(d.t - 1.6, 0, 1));
      if (d.t < 2.6) return;
    }
    endDoom();
    finish(d.cause);
    if (d.cause === 'isin' || d.cause === 'lazer' || d.cause === 'sera' || d.cause === 'seraBot') {
      revealTime = 0.42;
      black.style.opacity = '1';
    }
  };

  function endDoom(): void {
    if (!doom) return;
    doom.chunks.forEach((c) => c.mesh.removeFromParent());
    dust?.dispose();
    dust=undefined;
    slices?.dispose();
    slices = undefined;
    ctx.player.deathView = undefined;
    ctx.player.group.visible = true;
    ctx.player.body.visible = true;
    doom = null;
    const body = ctx.player.body;
    body.scale.set(1, 1, 1);
    body.rotation.set(0, 0, 0);
    body.position.y = 0;
    ctx.player.detachables()[2].visible = true;
    ctx.player.mauled = false;
    black.style.opacity = '0';
  }

  const KEEPER_IMPACT_TIME = 1.26;
  let scene: { attack: Maul; t: number } | null = null;

  const maul = (attack: Maul): void => {
    if ((__LOCAL__ && tools.ghostActive) || doom) { attack.end(); return; }
    if (scene) return;
    scene = { attack, t: 0 };
    ctx.player.mauled = true;
    ctx.player.body.visible = true;
  };

  function cleanAttack(): void {
    if (!scene) return;
    const { attack } = scene;
    scene = null;
    ctx.player.body.rotation.set(0, 0, 0);
    ctx.player.body.position.y = 0;
    ctx.player.mauled = false;
    black.style.opacity = '0';
    attack.end();
  }

  const play = (dt: number): void => {
    const active = scene!;
    active.t += dt;
    const { attack, t } = active;
    attack.pose(t, dt);
    const body = ctx.player.body;
    const fall = THREE.MathUtils.smoothstep(t, 0, 0.38);
    body.rotation.set(-Math.PI * 0.5 * fall, attack.yaw - ctx.player.group.rotation.y, Math.sin(t * 22) * 0.055 * (1 - fall));
    body.position.y = 0.16 * fall;
    black.style.opacity = String(THREE.MathUtils.smoothstep(t, 0.86, 1.23));
    if (t >= KEEPER_IMPACT_TIME) die('bekci');
  };

  return {
    die,
    maul,
    danger,
    update(dt: number): Box[] {
      if (scene && ctx.player.currentRoomId!==20) cleanAttack();
      if (scene) play(dt);
      if (revealTime > 0) {
        revealTime = Math.max(0, revealTime - dt);
        black.style.opacity = String(THREE.MathUtils.smoothstep(revealTime, 0, 0.42));
      }
      if (doom) collapse(dt);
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
      if (noticeTime <= 0) notice.style.display = 'none';
      return [];
    },
    dispose(): void {
      endDoom();
      cleanAttack();
      veil.remove();
      black.remove();
      notice.remove();
      lost.remove();
      chunkGeo.dispose();
      gore.dispose();
    },
  };
}
