import * as THREE from "three";
import { CONFIG } from "../core/world";
import { DOORS, type DoorType } from "../core/level";
import { game } from "../core/GameState";
import { createDungeonDoor, type DoorStyle } from "./dungeonDoor";
import { NAMES, type ItemId } from "../player/inventory";
import { type Box } from "../rooms/types";
import { type Prompt, type Requirement } from "../ui/prompt";
import type { Mechanic, MechanicContext } from "./types";

type Kind = "seal" | "gear" | "raft" | "side" | "hatch";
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
  sealed?: boolean;
  moat?: THREE.Group;
  bridge?: THREE.Group;
  from?: number;
  dungeon?: ReturnType<typeof createDungeonDoor>;
  style?: DoorStyle;
  pulled?: boolean;
  swing?: number;
};

const RULES: Record<string, Rule> = {
  muhur: { kind: "seal", item: "seal", keep: true },
  guc: { kind: "side", item: "fuse", from: [10] },
  kasa: { kind: "side", from: [9, 23], needs: "guc" },
  sal: { kind: "raft", item: "raft", from: [13] },
  disli: { kind: "gear", item: "gear", from: [29] },
  kol21: { kind: "side", from: [21] },
  kol11: { kind: "side", from: [11] },
  kacis20: { kind: "hatch", from: [20], manual: "Zinciri çek" },
  teras19: { kind: "side", from: [19] },
  ses_cek: { kind: "side", from: [26] },
  kol28: { kind: "side", from: [28] },
  kol34: { kind: "side", from: [34] },
};

const ONE_WAY: Rule = { kind: "side" };

const COLORS: Record<Kind, string> = {
  seal: "#ff8a80",
  gear: "#c69738",
  raft: "#1f8fb3",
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
        d.flag === "teras19" ? "terrace" : d.flag === "kacis20" ? "exit" : d.a === 7 && d.b === 20 ? "entry" : undefined;
      const dungeon = style ? createDungeonDoor(style) : undefined;
      const group = dungeon?.group ?? createBarrier(rule.kind);
      ctx.scene.add(group);
      return {
        a: flip ? d.b : d.a,
        b: flip ? d.a : d.b,
        flag: d.flag,
        type: d.type,
        rule,
        group,
        dungeon,
        style,
        open: !!d.flag && game.openLocks.includes(d.flag),
        ...(rule.kind === "raft" ? createMoat(ctx.scene) : {}),
      };
    },
  );

  let last = performance.now();

  const onKey = (e: KeyboardEvent): void => {
    if ((e.target as HTMLInputElement).type === "text") return;
    if (e.code === "KeyE" && !e.repeat) tryOpen();
  };
  window.addEventListener("keydown", onKey);

  function lockedNearby(): Door | undefined {
    const p = ctx.player.group.position;
    return doors.find(
      (d) =>
        d.flag &&
        !d.dungeon &&
        !d.open &&
        Math.hypot(p.x - d.group.position.x, p.z - d.group.position.z) <
          (d.rule.kind === "raft" ? 3.4 : 2.2),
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
    const locked =
      (d.style === "terrace" && !d.open && !game.openLocks.includes("kacis20")) ||
      (d.style === "exit" && !d.open);
    return [d, locked ? "locked" : d.pulled ? "open" : "shut"];
  }

  function requirements({ rule }: Door): Requirement[] {
    const { item, from, needs, manual } = rule;
    const list: Requirement[] = [];
    if (from && !from.includes(ctx.player.currentRoomId)) {
      list.push({ label: "Diğer taraftan açılır", met: false });
    }
    if (manual && from?.includes(ctx.player.currentRoomId)) list.push({ label: manual, met: false });
    if (needs) list.push({ label: "Güç", met: game.openLocks.includes(needs) });
    if (item) {
      const have = ctx.items.has(item) ? 1 : 0;
      list.push({ label: NAMES[item], have, need: 1, met: have === 1 });
    }
    return list;
  }

  function tryOpen(): void {
    const near = hinged();
    if (near) {
      const [d, state] = near;
      if (state === "shut") {
        ctx.player.faceTowards(d.group.position.x, d.group.position.z);
        if (d.flag === "teras19" && !d.open) {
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
    const { item, keep } = door.rule;
    if (item && !keep) ctx.items.consume(item);
    game.openLocks.push(door.flag!);
    for (const d of doors) if (d.flag === door.flag) d.open = true;
    ctx.cue("solve");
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
          const label = d.style === "exit" ? "Buradan giremezsin" : "Diğer taraftan açılır";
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
        title: door.rule.kind === "raft" ? "Su Geçidi" : "Kapı",
        at: new THREE.Vector3(x, 1.7, z),
        ready: needs.every((r) => r.met),
        needs,
      };
    },
    update(): Box[] {
      const boxes: Box[] = [];
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      for (const d of doors) {
        if (d.flag && !d.open && game.openLocks.includes(d.flag)) d.open = true;
        const a = ctx.world.rooms[d.a].center;
        const b = ctx.world.rooms[d.b].center;
        const x = (a.x + b.x) / 2;
        const z = (a.z + b.z) / 2;
        const yaw = Math.atan2(b.x - a.x, b.z - a.z);
        d.group.position.set(x, 0, z);
        d.group.rotation.y = yaw;
        if (d.dungeon) {
          const { x: px, z: pz } = ctx.player.group.position;
          const room = ctx.player.currentRoomId;
          const side = (px - x) * Math.sin(yaw) + (pz - z) * Math.cos(yaw);
          if (d.pulled) {
            const passed = room !== d.from && Math.abs(side) > 2.2;
            const left = Math.hypot(px - x, pz - z) > 4.5 || (room !== d.a && room !== d.b);
            if (passed || left) d.pulled = false;
          }
          d.swing = d.dungeon.update(dt, !!d.pulled);
        } else if (!d.flag) {
          const { x: px, z: pz } = ctx.player.group.position;
          d.sealed =
            ctx.player.currentRoomId === d.b &&
            (d.sealed || Math.hypot(px - x, pz - z) > 1);
        }
        const shut = d.dungeon ? (d.swing ?? 0) < 0.7 : d.flag ? !d.open : !!d.sealed;
        d.group.visible = !!d.dungeon || shut;
        if (d.moat && d.bridge) {
          d.moat.position.copy(d.group.position);
          d.moat.rotation.y = yaw;
          d.bridge.visible = d.open;
        }
        if (!shut) continue;
        if (d.rule.kind === "raft") {
          for (let i = -3; i <= 3; i++) {
            for (let j = 0; j < 5; j++) {
              const t = i * 0.45;
              const lz = -0.35 - j * 0.45;
              boxes.push({
                x: x + Math.cos(yaw) * t + Math.sin(yaw) * lz,
                z: z - Math.sin(yaw) * t + Math.cos(yaw) * lz,
                w: 0.5,
                d: 0.5,
                y0: 0,
                y1: CONFIG.world.wallHeight,
              });
            }
          }
          continue;
        }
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
      for (const d of doors) ctx.scene.remove(d.group);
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
  if (kind === "side") {
    for (let x = -width / 2; x <= width / 2; x += width / 6)
      bar(0.07, height, 0.07, x, height / 2);
  } else if (kind !== "raft" && kind !== "hatch") {
    bar(width, height, 0.12, 0, height / 2);
    const emblem = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.05, 8, kind === "gear" ? 8 : 6),
      new THREE.MeshBasicMaterial({ color: "#f4f8ff" }),
    );
    emblem.position.set(0, 1.3, 0);
    for (const z of [-0.08, 0.08]) {
      const face = emblem.clone();
      face.position.z = z;
      group.add(face);
    }
  }
  return group;
}

function createMoat(scene: THREE.Scene): {
  moat: THREE.Group;
  bridge: THREE.Group;
} {
  const moat = new THREE.Group();
  const water = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.03, 2.2),
    new THREE.MeshStandardMaterial({
      color: COLORS.raft,
      roughness: 0.1,
      transparent: true,
      opacity: 0.85,
    }),
  );
  water.position.set(0, 0.02, -1.25);
  const bridge = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({
    color: "#8a6240",
    roughness: 0.9,
  });
  for (let i = -2; i <= 2; i++) {
    const log = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 2.4), wood);
    log.position.set(i * 0.3, 0.06, -1.25);
    bridge.add(log);
  }
  moat.add(water, bridge);
  scene.add(moat);
  return { moat, bridge };
}
