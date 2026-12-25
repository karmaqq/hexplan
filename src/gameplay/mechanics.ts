import * as THREE from "three";
import { CONFIG, type WorldState } from "../core/world";
import { type PlayerController } from "../player/PlayerController";
import { NAMES, type ItemSystem, type ItemId } from "../player/items";
import { type Prompt, type Requirement } from "../ui/prompt";
import { type Box } from "../rooms/registry";
import { DOORS, reachable } from "../core/level";
import { game, visit } from "../core/GameState";

/* ═════════ LockSystem ═════════ */

/* Kapı kilitleri (level.md). Kapı önünde E. Kalıcı bayrak game.openLocks'ta tutulur. */

type Kind = "seal" | "gear" | "raft" | "side";
/** Bayrağın nasıl açılacağı: eşya, açılabildiği odalar, harcanıp harcanmadığı, ön bayrak */
type Rule = { kind: Kind; item?: ItemId; from?: number[]; keep?: boolean; needs?: string };

const RULES: Record<string, Rule> = {
  muhur: { kind: "seal", item: "seal", keep: true },
  // Sigorta panosu (10) henüz boş oda: sigorta şimdilik kapıda takılır
  guc: { kind: "side", item: "fuse", from: [10] },
  // Karantina koşusu (9) kurulana kadar güç varsa kapıdan açılır
  kasa: { kind: "side", from: [9, 23], needs: "guc" },
  sal: { kind: "raft", item: "raft", from: [13] },
  disli: { kind: "gear", item: "gear", from: [29] },
  kol21: { kind: "side", from: [21] },
  kol11: { kind: "side", from: [11] },
  kacis20: { kind: "side", from: [20] },
  ses_cek: { kind: "side", from: [26] },
  kol28: { kind: "side", from: [28] },
  kol34: { kind: "side", from: [34] },
};

/** a: kuralın uygulandığı oda (sal hendeği bu tarafa kurulur) */
type Door = {
  a: number;
  b: number;
  flag?: string;
  rule: Rule;
  group: THREE.Group;
  open: boolean;
  moat?: THREE.Group;
  bridge?: THREE.Group;
};

const ONE_WAY: Rule = { kind: "side" };

const COLORS: Record<Kind, string> = { seal: "#ff8a80", gear: "#c69738", raft: "#1f8fb3", side: "#8b95a5" };

export class LockSystem {
  private readonly doors: Door[];

  constructor(
    scene: THREE.Scene,
    private readonly world: WorldState,
    private readonly player: PlayerController,
    private readonly items: ItemSystem,
    private readonly cue: (name: "fail" | "solve") => void,
  ) {
    this.doors = DOORS.filter((d) => d.flag || d.type === "T").map((d) => {
      const rule = d.flag ? RULES[d.flag] : ONE_WAY;
      // a tarafı, eylemin yapıldığı oda olsun (tek yönde sıra korunur)
      const flip = !!rule.from && !rule.from.includes(d.a);
      const group = this.createBarrier(rule.kind);
      scene.add(group);
      return {
        a: flip ? d.b : d.a,
        b: flip ? d.a : d.b,
        flag: d.flag,
        rule,
        group,
        open: !!d.flag && game.openLocks.includes(d.flag),
        ...(rule.kind === "raft" ? this.createMoat(scene) : {}),
      };
    });
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLInputElement).type === "text") return;
      if (e.code === "KeyE" && !e.repeat) this.tryOpen();
    });
  }

  private createBarrier(kind: Kind): THREE.Group {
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
    } else if (kind !== "raft") {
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

  private createMoat(scene: THREE.Scene): {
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

  /** Menzildeki açılmamış kilitli kapı (E ve uyarı aynı kapıyı görür) */
  private lockedNearby(): Door | undefined {
    const p = this.player.group.position;
    return this.doors.find(
      (d) =>
        d.flag &&
        !d.open &&
        Math.hypot(p.x - d.group.position.x, p.z - d.group.position.z) <
          (d.rule.kind === "raft" ? 3.4 : 2.2),
    );
  }

  /** Kapının açılma koşulları ve karşılanıp karşılanmadığı */
  private requirements({ rule }: Door): Requirement[] {
    const { item, from, needs } = rule;
    const list: Requirement[] = [];
    if (from && !from.includes(this.player.currentRoomId)) {
      list.push({ label: "Diğer taraftan açılır", met: false });
    }
    if (needs) list.push({ label: "Güç", met: game.openLocks.includes(needs) });
    if (item) {
      const have = this.items.has(item) ? 1 : 0;
      list.push({ label: NAMES[item], have, need: 1, met: have === 1 });
    }
    return list;
  }

  prompt(): Prompt | null {
    const door = this.lockedNearby();
    if (!door) return null;
    const needs = this.requirements(door);
    const { x, z } = door.group.position;
    return {
      title: door.rule.kind === "raft" ? "Su Geçidi" : "Kapı",
      at: new THREE.Vector3(x, 1.7, z),
      ready: needs.every((r) => r.met),
      needs,
    };
  }

  private tryOpen(): void {
    const door = this.lockedNearby();
    if (!door) return;
    this.player.faceTowards(door.group.position.x, door.group.position.z);
    if (!this.requirements(door).every((r) => r.met)) {
      this.cue("fail");
      return;
    }
    const { item, keep } = door.rule;
    if (item && !keep) this.items.consume(item);
    game.openLocks.push(door.flag!);
    // Aynı bayrağa bağlı bütün kapılar birlikte açılır
    for (const d of this.doors) if (d.flag === door.flag) d.open = true;
    this.cue("solve");
  }

  /** Kapıları yerleştirir ve kapalı olanların engellerini döndürür */
  update(): Box[] {
    const boxes: Box[] = [];
    for (const d of this.doors) {
      const a = this.world.rooms[d.a].center;
      const b = this.world.rooms[d.b].center;
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      d.group.position.set(x, 0, z);
      d.group.rotation.y = yaw;
      // Tek yön: hedef odaya girip eşikten uzaklaşınca arkadan kapanır
      const shut = d.flag
        ? !d.open
        : this.player.currentRoomId === d.b &&
          Math.hypot(this.player.group.position.x - x, this.player.group.position.z - z) > 1;
      d.group.visible = shut;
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
  }
}

/* ═════════ CodeLock ═════════ */

/* Oda 17 şifre kilidi: dört kadran. Kadranın yanında E rakamı artırır. Şifre Oda 1'de. */

const CODE = "4180";

export class CodeLock {
  private readonly group = new THREE.Group();
  private readonly digits = game.digits;
  private readonly textures: THREE.CanvasTexture[] = [];

  constructor(
    scene: THREE.Scene,
    private readonly world: WorldState,
    player: PlayerController,
    cue: (name: "step" | "solve") => void,
  ) {
    this.group.name = "code-lock";
    const post = new THREE.MeshStandardMaterial({
      color: "#2b3340",
      metalness: 0.7,
      roughness: 0.4,
    });
    this.digits.forEach((_, i) => {
      const x = (i - 1.5) * 1.1;
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.2), post);
      stand.position.set(x, 0.5, -3);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 128;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.textures.push(texture);
      const face = new THREE.Mesh(
        new THREE.PlaneGeometry(0.44, 0.44),
        new THREE.MeshBasicMaterial({ map: texture }),
      );
      face.position.set(x, 1.24, -2.89);
      this.group.add(stand, face);
      this.draw(i);
    });
    scene.add(this.group);
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLInputElement).type === "text") return;
      if (e.code !== "KeyE" || e.repeat || game.codeSolved) return;
      const p = player.group.position;
      const dist = this.digits.map((_, k) =>
        Math.hypot(
          p.x - this.group.position.x - (k - 1.5) * 1.1,
          p.z - this.group.position.z + 3,
        ),
      );
      const near = Math.min(...dist);
      const i = near < 0.8 ? dist.indexOf(near) : -1;
      if (i < 0) return;
      player.faceTowards(this.group.position.x + (i - 1.5) * 1.1, this.group.position.z - 3);
      this.digits[i] = (this.digits[i] + 1) % 10;
      const solved = this.digits.join("") === CODE;
      game.codeSolved = solved;
      this.digits.forEach((_, k) => this.draw(k));
      cue(solved ? "solve" : "step");
    });
  }

  private draw(i: number): void {
    const texture = this.textures[i];
    const ctx = (texture.image as HTMLCanvasElement).getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#07111f";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = game.codeSolved ? "#4dff9a" : "#7ce3ff";
    ctx.font = '700 92px "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(this.digits[i]), 64, 68);
    texture.needsUpdate = true;
  }

  update(): void {
    const c = this.world.rooms[17].center;
    this.group.position.set(c.x, 0, c.z);
  }
}

/* ═════════ HazardSystem ═════════ */

/* Kapanlar (20, 26), gürültü odası (24) ve basınç odası (25). */

const TRAPS = [
  { room: 20, door: 7 },
  { room: 26, door: 11 },
];
const CREATURE_SPEED = 2.6;

export class HazardSystem {
  private readonly creatures: THREE.Group[];
  private sprung = 0;
  private meter = 0;
  private lastRoom = -1;
  private radius = 0;

  constructor(
    scene: THREE.Scene,
    private readonly world: WorldState,
    private readonly player: PlayerController,
    private readonly purge: PurgeSystem,
  ) {
    this.creatures = TRAPS.map((t) => {
      const g = new THREE.Group();
      const skin = new THREE.MeshStandardMaterial({
        color: t.room === 20 ? "#4a2455" : "#4f6b3a",
        roughness: 0.95,
      });
      const eye = new THREE.MeshBasicMaterial({ color: "#ff3b3b" });
      const part = (
        geo: THREE.BufferGeometry,
        m: THREE.Material,
        x: number,
        y: number,
        z: number,
      ) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(x, y, z);
        mesh.castShadow = true;
        g.add(mesh);
      };
      part(new THREE.CapsuleGeometry(0.38, 0.8, 6, 12), skin, 0, 0.95, 0);
      part(new THREE.SphereGeometry(0.28, 16, 12), skin, 0, 1.75, 0.12);
      for (const s of [-1, 1]) {
        part(new THREE.SphereGeometry(0.045, 8, 8), eye, s * 0.11, 1.8, 0.37);
        part(
          new THREE.CapsuleGeometry(0.09, 0.8, 4, 8).rotateX(Math.PI / 2),
          skin,
          s * 0.45,
          1.2,
          0.45,
        );
      }
      scene.add(g);
      return g;
    });
    this.reset();
  }

  private reset(): void {
    this.sprung = 0;
    TRAPS.forEach((t, i) => {
      const c = this.world.rooms[t.room].center;
      const d = this.world.rooms[t.door].center;
      // Yaratık kapının karşı tarafında bekler
      this.creatures[i].position.set(
        c.x - (d.x - c.x) * 0.3,
        0,
        c.z - (d.z - c.z) * 0.3,
      );
    });
  }

  private die(): void {
    this.purge.die();
    this.meter = 0;
    this.reset();
  }

  /** Kapanan kapıların engellerini döndürür */
  update(dt: number): Box[] {
    const room = this.player.currentRoomId;
    const p = this.player.group.position;
    if (this.radius !== this.world.radius) {
      this.radius = this.world.radius;
      this.reset();
    }
    if (room !== this.lastRoom) {
      this.lastRoom = room;
      this.meter = 0;
      this.purge.danger(0);
    }

    const noise = this.player.noise.level;
    if (room === 24) {
      const { impact, air } = this.player.noise;
      // Zıplama ve iniş ayrı birer darbe
      if (impact) this.meter += 0.35;
      else if (noise >= 2) this.meter += dt / 1.5;
      else if (!air) this.meter = Math.max(0, this.meter - dt / 3);
    } else if (room === 25) {
      this.meter = Math.max(0, this.meter + (noise === 0 ? dt / 3 : -dt));
    }
    if (room === 24 || room === 25) {
      this.purge.danger(this.meter);
      if (this.meter >= 1) this.die();
    }

    const trap = TRAPS.findIndex((t) => t.room === this.player.currentRoomId);
    if (trap < 0) {
      if (this.sprung) this.reset();
      return [];
    }
    const c = this.world.rooms[TRAPS[trap].room].center;
    const d = this.world.rooms[TRAPS[trap].door].center;
    // Oyuncu yeterince içeri girince kapı kapanır
    if (
      !this.sprung &&
      Math.hypot(p.x - c.x, p.z - c.z) < this.world.radius * 0.6
    )
      this.sprung = TRAPS[trap].room;
    if (!this.sprung) return [];

    const creature = this.creatures[trap];
    const dx = p.x - creature.position.x;
    const dz = p.z - creature.position.z;
    const dist = Math.hypot(dx, dz);
    creature.rotation.y = Math.atan2(dx, dz);
    if (dist < 0.9) {
      this.die();
      return [];
    }
    creature.position.x += (dx / dist) * CREATURE_SPEED * dt;
    creature.position.z += (dz / dist) * CREATURE_SPEED * dt;

    const x = (c.x + d.x) / 2;
    const z = (c.z + d.z) / 2;
    const yaw = Math.atan2(d.x - c.x, d.z - c.z);
    return [-2, -1, 0, 1, 2].map((i) => {
      const t = (i * CONFIG.world.doorWidth) / 5;
      return {
        x: x + Math.cos(yaw) * t,
        z: z - Math.sin(yaw) * t,
        w: 0.4,
        d: 0.4,
        y0: 0,
        y1: CONFIG.world.wallHeight,
      };
    });
  }
}

/* ═════════ PurgeSystem ═════════ */

/* Oda 9 imha sayacı ve ölüm kuralı: oyuncu 0'da doğar, eşyalar bilinen bir odaya taşınır. */

/** Karantina (9) henüz boş oda: sayaç kapalı. Açmak için 9 yapın. */
const PURGE_ROOM: number = -1;
const LIMIT = 30;
/** Eşyaların taşınmadığı odalar: merkez, havuz, tehlikeler, dönüşsüz odalar */
const EXCLUDED = [0, 9, 10, 13, 20, 24, 25, 26];

export class PurgeSystem {
  private readonly veil = document.createElement("div");
  private readonly notice = document.createElement("div");
  private time = 0;
  private noticeTime = 0;

  constructor(
    private readonly world: WorldState,
    private readonly player: PlayerController,
    private readonly items: ItemSystem,
    private readonly cue: (name: "step" | "fail", rate?: number) => void,
  ) {
    this.veil.style.cssText =
      "position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d";
    this.notice.className = "hud-card";
    this.notice.style.cssText =
      "top:18%;left:50%;transform:translateX(-50%);padding:10px 16px;display:none";
    document.getElementById("app")?.append(this.veil, this.notice);
  }

  update(dt: number): void {
    const room = this.player.currentRoomId;
    visit(room);
    this.noticeTime -= dt;
    if (this.noticeTime <= 0) this.notice.style.display = "none";

    if (room !== PURGE_ROOM) {
      if (this.time > 0) this.danger(0);
      this.time = 0;
      return;
    }
    const before = Math.floor(this.time);
    this.time += dt;
    // Sona doğru sıklaşan ve kızaran uyarı
    const progress = this.time / LIMIT;
    if (Math.floor(this.time) !== before) this.cue("step", 0.8 + progress);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * (4 + progress * 14));
    this.veil.style.opacity = String(progress * (0.5 + 0.5 * pulse));
    if (this.time >= LIMIT) this.die();
  }

  danger(amount: number): void {
    this.veil.style.opacity = String(Math.min(1, amount));
  }

  die(): void {
    const death = this.player.currentRoomId;
    const open = reachable(0, game.openLocks);
    const safe = game.visited.filter(
      (id) => id !== death && !EXCLUDED.includes(id) && open.has(id),
    );
    const chests = safe.filter((id) => [8, 12, 14, 18].includes(id));
    const options = chests.length ? chests : safe;
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = this.items.scatter(target);
    const c = this.world.rooms[0].center;
    this.player.group.position.set(c.x, 0, c.z);
    this.player.currentRoomId = 0;
    this.time = 0;
    this.danger(0);
    this.cue("fail");
    if (moved) {
      this.notice.textContent = `Eşyaların: Oda ${target}`;
      this.notice.style.display = "block";
      this.noticeTime = 6;
    }
  }
}