import { tools } from '../Tools';
import { cursorMode } from "../UI/Hud";
import * as THREE from 'three';
import { BOOTS_SPEED, CROUCH_RATIO, game, CONFIG, POOL_DEPTH, basinExtent, poolAt } from '../Core/World';
import { type Box, type NoiseLevel, orientedPush, orientedTouches, findLadder, ladderPath, ladderTime, LADDER_PART, type Ladder, type Point } from '../Rooms/RoomKit';
import type { Surface } from '../Core/SoundSystem';
import { PlayerCamera } from './PlayerCamera';

const SNEAK_JUMP_SPEED = 4;
const HARD_LANDING = 9;
const SOFT_LANDING = 6.5;
const FALL_TIME = 0.35;
const LIE_TIME = 1.1;
const RISE_TIME = 0.9;
const JUMP_PUNCH = 2.2;

export const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;

class JumpIntent {
  private coyote = 0;
  private buffer = 0;

  step(dt: number, grounded: boolean): void {
    this.coyote = grounded ? COYOTE_TIME : Math.max(0, this.coyote - dt);
    this.buffer = Math.max(0, this.buffer - dt);
  }

  press(): void {
    this.buffer = JUMP_BUFFER;
  }

  get pending(): boolean {
    return this.buffer > 0;
  }

  get available(): boolean {
    return this.coyote > 0;
  }

  consume(): void {
    this.buffer = 0;
    this.coyote = 0;
  }
}

const STATION_WALK = 2.4;

export abstract class PlayerMovement extends PlayerCamera {
  get usingStation(): boolean {
    return this.station !== null;
  }

  useStation(x: number, z: number, faceX: number, faceZ: number, time: number, arrive?: () => void): void {
    this.station = { x, z, faceX, faceZ, time, walk: 0, arrive };
  }

  protected updateStation(dt: number): void {
    const s = this.station;
    if (!s) return;
    const pos = this.group.position;
    const dx = s.x - pos.x;
    const dz = s.z - pos.z;
    const gap = Math.hypot(dx, dz);
    if (this.downTime !== null || gap > 3.5) {
      this.station = null;
      return;
    }
    if (gap > 0.04 && s.walk < 1.4) {
      const step = Math.min(gap, STATION_WALK * dt);
      pos.x += (dx / gap) * step;
      pos.z += (dz / gap) * step;
      s.walk += dt;
      if (gap > 0.3) this.faceTowards(s.x, s.z);
      else this.faceTowards(s.faceX, s.faceZ);
      return;
    }
    s.walk = 1.4;
    this.faceTowards(s.faceX, s.faceZ);
    s.arrive?.();
    s.arrive = undefined;
    s.time -= dt;
    if (s.time <= 0) this.station = null;
  }

  push(x: number, z: number): void {
    this.velocity.x += x;
    this.velocity.z += z;
  }

  levitate(height: number): void {
    this.hoverTarget = height;
  }

  protected readonly intent = new JumpIntent();

  protected surface(): Surface {
    return this.group.position.y > 0.05 ? "platform" : "floor";
  }

  protected localDirection(): { forward: number; strafe: number } {
    if (this.mode === "third") return { forward: 1, strafe: 0 };
    const { x, z } = this.velocity;
    const length = Math.hypot(x, z);
    if (length < 0.15) return { forward: 1, strafe: 0 };
    const yaw = this.group.rotation.y;
    return {
      forward: (x * Math.sin(yaw) + z * Math.cos(yaw)) / length,
      strafe: (x * Math.cos(yaw) - z * Math.sin(yaw)) / length,
    };
  }

  protected updateSound(speed: number): void {
    this.audioMotion.speed = speed;
    this.audioMotion.fallSpeed = this.grounded
      ? 0
      : Math.max(0, -this.velocityY);

    const foot = this.model.footfall;
    if (foot !== null && this.downTime === null && this.hover < 0.2) {
      const gait = this.isCrouching()
        ? "crouch"
        : this.isSprinting()
          ? "run"
          : "walk";
      const { x, y, z } = this.group.position;
      const side = foot === 0 ? 0.17 : -0.17;
      const origin = this.currentRoomId === 7 || this.currentRoomId === 20
        ? { x: x + side * Math.cos(this.yaw), y: y + 0.05, z: z - side * Math.sin(this.yaw) }
        : undefined;
      this.sound?.footstep(foot, gait, this.surface(), origin);
    }

    const crouched = this.crouch > 0.5;
    if (crouched !== this.wasCrouched) this.sound?.crouch(crouched);
    this.wasCrouched = crouched;
  }

  protected updateNoise(speed: number): void {
    let level: NoiseLevel = 0;
    if (this.grounded && this.hover < 0.2 && speed > 0.3) {
      level = this.isCrouching()
        ? 1
        : speed > CONFIG.player.speed * 1.2
          ? 3
          : 2;
    }
    this.noise.level = this.climb ? 2 : level;
    this.noise.impact = this.bang;
    this.noise.air = !this.grounded;
    this.bang = false;
  }

  protected updateMovement(dt: number): void {
    if (__LOCAL__ && tools.ghostActive) {
      this.crouch = this.down = this.velocityY = 0;
      this.downTime = null;
      this.grounded = false;
      this.velocity.set(0, 0, 0);
      if (!this.station && !this.stunned && cursorMode() === 'play') {
        tools.flyCamera(this.velocity, this.keys, this.isSprinting());
        this.group.position.addScaledVector(this.velocity, dt);
      }
      this.velocity.y = 0;
      return;
    }
    this.updateStance(dt);
    const forward = this.tmpForward.set(
      Math.sin(this.yaw),
      0,
      Math.cos(this.yaw),
    );
    const right = this.tmpRight.set(-forward.z, 0, forward.x);
    const move = this.tmpMove.set(0, 0, 0);
    if (this.downTime === null && !this.station && !this.stunned) {
      const frozen = cursorMode() === "chest";
      if (!frozen && this.keys["KeyW"]) move.add(forward);
      if (!frozen && this.keys["KeyS"]) move.sub(forward);
      if (!frozen && this.keys["KeyD"]) move.add(right);
      if (!frozen && this.keys["KeyA"]) move.sub(right);
    }

    const sprint = this.isSprinting();
    const speed =
      CONFIG.player.speed *
      (this.inWater()
        ? 0.25
        : this.isCrouching()
          ? CONFIG.player.crouchMultiplier
          : sprint
            ? CONFIG.player.sprintMultiplier * (game.hasBoots ? BOOTS_SPEED : 1)
            : 1);

    move.normalize().multiplyScalar(speed);
    const rate = this.hover > 0.05 ? 2.6 : this.downTime !== null ? 6 : this.grounded ? 11 : 6;
    this.velocity.lerp(move, 1 - Math.exp(-rate * dt));

    if (move.lengthSq() > 0) this.moveHeading = Math.atan2(move.x, move.z);

    const idle = move.lengthSq() === 0;
    if (idle && this.wasSprinting && this.grounded && this.downTime === null) {
      this.sound?.skid(this.surface());
    }
    this.wasSprinting =
      !idle && sprint && this.velocity.length() > CONFIG.player.speed * 1.2;

    const { x, z } = this.group.position;
    const vx = this.velocity.x;
    const vz = this.velocity.z;
    this.group.position.addScaledVector(this.velocity, dt);
    this.resolveCollisions();
    this.resolveObstacles();
    if (dt > 0) {
      this.velocity.set(
        (this.group.position.x - x) / dt,
        0,
        (this.group.position.z - z) / dt,
      );
      const lost = Math.hypot(vx - this.velocity.x, vz - this.velocity.z);
      if (lost > CONFIG.audio.bumpMinSpeed) this.sound?.wallBump(lost);
    }
    this.updateVertical(dt);
  }

  protected jump(): void {
    if (this.mauled) return;
    if (this.station || this.stunned || this.locked) return;
    this.intent.press();
  }

  protected tryJump(): void {
    if (this.station) { this.intent.consume(); return; }
    if (this.keys["Space"] && !this.climb && this.downTime === null && this.inWater() && this.grabLadder()) return;
    if (
      this.keys["Space"] && cursorMode() !== "chest" &&
      !this.stunned &&
      this.grounded &&
      !this.climb &&
      this.downTime === null
    )
      this.intent.press();
    if (!this.intent.pending || this.climb) return;
    if (!this.intent.available) return;
    this.intent.consume();
    if (this.downTime !== null) return;
    const sneak = !!this.keys["KeyC"] || this.crouch > 0.3;
    if (!sneak && this.grounded && this.grabLadder()) return;
    this.velocityY = sneak ? SNEAK_JUMP_SPEED : CONFIG.player.jumpSpeed;
    this.grounded = false;
    this.sneaking = sneak;
    this.leadFoot = this.leadFoot === 0 ? 1 : 0;
    if (sneak) return;
    this.sound?.jump();
    this.bang = true;
    this.model.punch(JUMP_PUNCH);
  }

  protected collapse(): void {
    if (this.mauled || this.locked) return;
    this.climb = null;
    if (this.downTime === null) this.downTime = 0;
  }

  protected isCrouching(): boolean {
    return this.grounded && (!!this.keys["KeyC"] || this.crouch > 0.3);
  }

  protected isSprinting(): boolean {
    const shift = this.keys["ShiftLeft"] || this.keys["ShiftRight"];
    return !!shift && !this.isCrouching() && this.downTime === null;
  }

  protected bodyHeight(crouched: boolean): number {
    return CONFIG.player.height * (crouched ? CROUCH_RATIO : 1);
  }

  protected updateStance(dt: number): void {
    const y = this.group.position.y;
    const blocked =
      this.crouch > 0.5 &&
      this.obstacles.some(
        (b) =>
          this.touches(b, CONFIG.player.radius) &&
          b.y0 > y + 0.5 &&
          b.y0 < y + this.bodyHeight(false),
      );
    const want =
      this.downTime === null && this.hover < 0.05 && (this.keys["KeyC"] || blocked || this.sneaking)
        ? 1
        : 0;
    this.crouch = THREE.MathUtils.damp(this.crouch, want, 14, dt);
    this.landing = THREE.MathUtils.damp(this.landing, 0, 7, dt);

    if (this.downTime === null) return;
    const before = this.downTime;
    this.downTime += dt;
    const t = this.downTime;
    if (before < FALL_TIME && t >= FALL_TIME) {
      this.sound?.bodyFall();
      this.bang = true;
    }
    const riseAt = FALL_TIME + LIE_TIME;
    if (before < riseAt && t >= riseAt) this.sound?.getUp(RISE_TIME);
    const rise = (t - FALL_TIME - LIE_TIME) / RISE_TIME;
    this.down =
      rise > 0
        ? 1 - THREE.MathUtils.smoothstep(rise, 0, 0.7)
        : Math.min(1, t / FALL_TIME) ** 2;
    if (rise > 0) this.landing = Math.sin(Math.PI * Math.min(rise, 1));
    if (rise >= 1) {
      this.downTime = null;
      this.down = 0;
    }
  }

  setLadders(ladders: readonly Ladder[]): void {
    this.ladders = ladders;
  }

  protected grabLadder(): boolean {
    const l = findLadder(this.group.position, this.ladders);
    if (!l) return false;
    const { x, y, z } = this.group.position;
    this.mount(l, { x, y, z }, 0);
    return true;
  }

  protected mount(ladder: Ladder, start: Point, t: number): void {
    this.climb = { start, ladder, t, dir: t === 0 ? 1 : -1 };
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.sound?.ladder();
  }

  protected mountFromTop(): void {
    if (!this.keys["KeyS"] || !this.grounded || this.downTime !== null) return;
    const p = this.group.position;
    const l = this.ladders.find(
      (a) =>
        a.active &&
        Math.abs(p.y - a.top) < 0.15 &&
        Math.hypot(p.x - a.exitX, p.z - a.exitZ) < 0.55,
    );
    if (l) this.mount(l, { x: l.x, y: l.base ?? 0, z: l.z }, 1);
  }

  protected climbPose(): { ladderTop: number | null; ladder: number | null } {
    const c = this.climb;
    if (!c) return { ladderTop: null, ladder: null };
    return c.t < LADDER_PART
      ? { ladderTop: null, ladder: c.t / LADDER_PART }
      : { ladderTop: (c.t - LADDER_PART) / (1 - LADDER_PART), ladder: null };
  }

  protected updateClimb(dt: number): boolean {
    if (!this.climb) this.mountFromTop();
    const c = this.climb;
    if (!c) return false;
    if (!c.ladder.active || this.downTime !== null) {
      this.climb = null;
      this.grounded = false;
      return false;
    }
    let dir = (this.keys["KeyW"] ? 1 : 0) - (this.keys["KeyS"] ? 1 : 0);
    if (dir === 0 && c.t > LADDER_PART) dir = c.dir;
    if (dir !== 0) c.dir = dir;
    const rung = Math.floor(c.t * 7);
    c.t = THREE.MathUtils.clamp(c.t + (dir * dt) / ladderTime(c.ladder), 0, 1);
    if (Math.floor(c.t * 7) !== rung) this.sound?.ladder();
    const p = ladderPath(c.t, c.start, c.ladder);
    this.group.position.set(p.x, p.y, p.z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    if (c.t >= 1 && dir > 0) {
      this.climb = null;
      this.sound?.ladderEnd();
    } else if (c.t <= 0 && dir < 0) {
      this.climb = null;
    }
    return true;
  }

  protected touches(b: Box, radius: number): boolean {
    const { x, z } = this.group.position;
    if (b.rot !== undefined) return orientedTouches(b, x, z, radius);
    const dx = Math.max(Math.abs(x - b.x) - b.w / 2, 0);
    const dz = Math.max(Math.abs(z - b.z) - b.d / 2, 0);
    return dx * dx + dz * dz < radius * radius;
  }

  protected pitAt(pos: THREE.Vector3, height = pos.y): Box | undefined {
    const support = height < -0.01 ? 0 : CONFIG.player.radius * 0.9;
    return this.obstacles.find(b => b.pit && Math.abs(pos.x - b.x) + (b.pitInset ?? support) < b.w / 2 &&
      Math.abs(pos.z - b.z) + (b.pitInset ?? support) < b.d / 2);
  }

  protected resolveObstacles(): void {
    const pos = this.group.position;
    const radius = CONFIG.player.radius;
    const height = this.bodyHeight(this.crouch > 0.5);
    const pit = pos.y < -0.01 && this.pitAt(this.prevPos);
    if (pit) {
      const dx = Math.max(0, pit.w / 2 - radius);
      const dz = Math.max(0, pit.d / 2 - radius);
      pos.x = THREE.MathUtils.clamp(pos.x, pit.x - dx, pit.x + dx);
      pos.z = THREE.MathUtils.clamp(pos.z, pit.z - dz, pit.z + dz);
    }
    for (const b of this.obstacles) {
      if (b.shape) {
        const push = b.shape.push(pos.x, pos.z, pos.y + 0.05, pos.y + height, radius);
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
        continue;
      }
      const floorSkip = b.y1 <= 0 ? pos.y > b.y1 - 0.35 : b.y1 <= pos.y + 0.05;
      if (
        b.pit !== undefined ||
        floorSkip ||
        b.y0 >= pos.y + height ||
        !this.touches(b, radius)
      )
        continue;
      if (b.rot !== undefined) {
        const push = orientedPush(b, pos.x, pos.z, radius);
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
        continue;
      }
      const cx = THREE.MathUtils.clamp(pos.x, b.x - b.w / 2, b.x + b.w / 2);
      const cz = THREE.MathUtils.clamp(pos.z, b.z - b.d / 2, b.z + b.d / 2);
      const dist = Math.hypot(pos.x - cx, pos.z - cz);
      if (dist > 0) {
        pos.x += ((pos.x - cx) / dist) * (radius - dist);
        pos.z += ((pos.z - cz) / dist) * (radius - dist);
      } else if (
        b.w / 2 - Math.abs(pos.x - b.x) <
        b.d / 2 - Math.abs(pos.z - b.z)
      ) {
        pos.x = b.x + (Math.sign(pos.x - b.x) || 1) * (b.w / 2 + radius);
      } else {
        pos.z = b.z + (Math.sign(pos.z - b.z) || 1) * (b.d / 2 + radius);
      }
    }
  }

  protected inWater(): boolean {
    if ((__LOCAL__ && tools.ghostActive)) return false;
    const p = this.group.position;
    const pool = poolAt(p.x, p.z, this.world);
    return p.y < -0.3 && pool !== null && !this.emptied(pool);
  }

  private emptied(pool: { x: number; z: number }): boolean {
    const { center } = this.world.rooms[13];
    return pool.x === center.x && pool.z === center.z && game.openLocks.includes('drain');
  }

  protected updateVertical(dt: number): void {
    const pos = this.group.position;
    const pool = poolAt(pos.x, pos.z, this.world);
    if (pos.y < -0.3) {
      const near = pool ?? poolAt(this.prevPos.x, this.prevPos.z, this.world);
      if (near) {
        const dx = pos.x - near.x;
        const dz = pos.z - near.z;
        const center = this.world.rooms[13].center;
        const d = near.x === center.x && near.z === center.z ? basinExtent(dx, dz) : Math.hypot(dx, dz);
        const max = near.r - CONFIG.player.radius;
        if (d > max) {
          pos.x = near.x + (dx / d) * max;
          pos.z = near.z + (dz / d) * max;
        }
        if (!this.emptied(near)) {
          const bob = -1.35 + Math.sin(performance.now() / 130) * 0.22;
          pos.y = THREE.MathUtils.damp(pos.y, Math.max(bob, -POOL_DEPTH), 3, dt);
          this.velocityY = 0;
          this.grounded = false;
          return;
        }
      }
    }
    const ceiling = Math.max(0, CONFIG.world.wallHeight - CONFIG.player.height - 0.06);
    if (this.hoverTarget > 0.02 || this.hover > 0.05) {
      const lift = Number(!!this.keys.Space) - Number(!!this.keys.KeyC);
      const target = THREE.MathUtils.clamp(this.hoverTarget + lift * 0.42 * this.hover, 0, ceiling);
      this.velocityY += ((target - pos.y) * 16 - this.velocityY * 8) * dt;
      pos.y = THREE.MathUtils.clamp(pos.y + this.velocityY * dt, 0, ceiling);
      this.grounded = false;
      return;
    }
    const before = pos.y;
    const height = this.bodyHeight(this.crouch > 0.5);
    this.velocityY -= CONFIG.player.gravity * dt;
    pos.y += this.velocityY * dt;

    if (this.currentRoomId === 2 && CONFIG.world.showCeiling && pos.y > ceiling) {
      pos.y = ceiling;
      if (this.velocityY > 0) {
        this.sound?.headBump();
        this.bang = true;
        this.velocityY = 0;
      }
    }
    const groundPit = this.pitAt(pos, before);
    let ground = groundPit?.pit ? -groundPit.pit : pool ? -POOL_DEPTH : 0;
    for (const b of this.obstacles) {
      if (b.shape) {
        const surface = b.shape.heights(pos.x, pos.z);
        if (!surface) continue;
        if (surface.high <= before + 0.05) ground = Math.max(ground, surface.high);
        else if (this.velocityY > 0 && before + height <= surface.low + 0.05 && pos.y + height > surface.low) {
          pos.y = surface.low - height;
          this.velocityY = 0;
          this.sound?.headBump();
          this.bang = true;
        }
        continue;
      }
      if (!this.touches(b, CONFIG.player.radius * 0.7)) continue;
      if (b.y1 <= before + 0.05) ground = Math.max(ground, b.y1);
      else if (
        this.velocityY > 0 &&
        before + height <= b.y0 + 0.05 &&
        pos.y + height > b.y0
      ) {
        pos.y = b.y0 - height;
        this.velocityY = 0;
        this.sound?.headBump();
        this.bang = true;
      }
    }

    if (pos.y > ground) {
      this.grounded = false;
      return;
    }
    const impact = -this.velocityY;
    if (!this.grounded) {
      pos.y = ground;
      if (!this.sneaking || impact > SNEAK_JUMP_SPEED + 1) {
        this.sound?.land(impact, this.surface(), impact > HARD_LANDING);
        if (impact >= CONFIG.audio.landMinSpeed) this.bang = true;
      }
      this.sneaking = false;
      if (impact > HARD_LANDING) this.collapse();
      else if (impact > SOFT_LANDING) this.landing = 0.9;
    }
    pos.y = ground;
    this.velocityY = 0;
    this.grounded = true;
  }

  protected resolveCollisions(): void {
    const radius = CONFIG.player.radius;
    const pos = this.group.position;

    for (let iter = 0; iter < 3; iter++) {
      for (const seg of this.collisionSegments) {
        const push = this.circleSegmentPush(
          pos.x,
          pos.z,
          radius,
          seg.ax,
          seg.az,
          seg.bx,
          seg.bz,
        );
        if (push) {
          pos.x += push.x;
          pos.z += push.z;
        }
      }
      this.resolvePillars();
    }
  }

  protected resolvePillars(): void {
    const pos = this.group.position;
    const minDist =
      CONFIG.player.radius + CONFIG.world.wallThickness * 0.9 * 1.12;
    for (const room of this.world.rooms) {
      for (let i = 0; i < 6; i++) {
        const angle = Math.PI / 6 + (i * Math.PI) / 3;
        const dx =
          pos.x - (room.center.x + Math.cos(angle) * this.world.radius);
        const dz =
          pos.z - (room.center.z + Math.sin(angle) * this.world.radius);
        const dist = Math.hypot(dx, dz);
        if (dist > 0 && dist < minDist) {
          const push = (minDist - dist) / dist;
          pos.x += dx * push;
          pos.z += dz * push;
        }
      }
    }
  }

  protected updateCurrentRoom(): void {
    let bestId = this.currentRoomId;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const room of this.world.rooms) {
      const dx = this.group.position.x - room.center.x;
      const dz = this.group.position.z - room.center.z;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        bestId = room.id;
      }
    }
    this.currentRoomId = bestId;
  }
}
