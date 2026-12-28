import * as THREE from 'three';
import { cursorLockAge, cursorMode, roomAt } from '../UI/Hud';
import { CONFIG, type WorldState, game } from '../Core/World';
import { type RestSpot, type Box } from '../Rooms/RoomKit';
import type { WallSegment } from '../Rooms/RoomBuilder';
import { type Gesture, BootTrail } from './Character';
import type { SoundSystem } from '../Core/SoundSystem';
import { PlayerMovement } from './PlayerMovement';

const MOUSE_SPIKE = 300;
const REST_PITCH = 1.12;
const REST_HEAD = 1.55;

export class PlayerController extends PlayerMovement {
  headsetSound(on: boolean): void {
    this.sound?.headset(on);
  }

  headsetMuffle(on: boolean): void {
    this.sound?.setMuffled(on);
  }

  detachables(): THREE.Group[] {
    return this.model.detachables();
  }

  rest(spot: RestSpot | null): void {
    const from = this.resting;
    if (!spot && !from) return;
    this.resting = spot;
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    this.climb = null;
    if (spot) {
      this.yaw = spot.yaw;
      this.pitch = spot.sit ? 0.02 : REST_PITCH;
    } else if (from) {
      this.group.position.set(from.exitX, 0, from.exitZ);
      this.pivot.set(from.exitX, CONFIG.player.cameraHeight, from.exitZ);
      this.pitch = -0.1;
      this.updateCamera(0);
    }
  }

  hold(prop: THREE.Object3D | null): void {
    this.prop?.removeFromParent();
    this.prop = prop;
    this.syncProp();
  }

  protected syncProp(): void {
    if (!this.prop) return;
    const first = this.mode === "first";
    const parent: THREE.Object3D = first ? this.camera : this.model.handAnchor;
    if (this.prop.parent === parent) return;
    parent.add(this.prop);
    if (first) this.prop.position.set(0.28, -0.24, -0.55);
    else this.prop.position.set(0, -0.29, 0.06);
  }

  protected updateRest(dt: number, spot: RestSpot): void {
    this.group.position.set(spot.x, spot.y, spot.z);
    this.group.rotation.y = spot.yaw;
    this.clampPitch();
    this.noise.level = 0;
    this.noise.impact = false;
    this.noise.air = false;
    this.bang = false;
    this.audioMotion.speed = 0;
    this.audioMotion.fallSpeed = 0;
    this.crouch = 0;

    const k = 1 - Math.exp(-6 * dt);
    this.viewYaw += Math.atan2(Math.sin(this.yaw - this.viewYaw), Math.cos(this.yaw - this.viewYaw)) * k;
    this.viewPitch += (this.pitch - this.viewPitch) * k;
    const head = new THREE.Vector3(
      spot.x - Math.sin(spot.yaw) * REST_HEAD,
      spot.y + 0.42,
      spot.z - Math.cos(spot.yaw) * REST_HEAD,
    );
    if (spot.sit) head.set(spot.x, 1.2, spot.z);
    this.camera.position.lerp(head, k);
    this.camera.lookAt(
      this.camera.position.x + Math.sin(this.viewYaw) * Math.cos(this.viewPitch),
      this.camera.position.y + Math.sin(this.viewPitch),
      this.camera.position.z + Math.cos(this.viewYaw) * Math.cos(this.viewPitch),
    );
    this.setBodyVisible(false);
    this.updateAim(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  aimRay(): THREE.Ray {
    this.raycaster.setFromCamera(this.aimNdc, this.camera);
    return this.raycaster.ray.clone();
  }

  refuse(): void {
    this.sound?.cue("fail");
    this.act("deny");
  }

  sfx(name: "chestOpen" | "chestClose" | "itemPut" | "itemTake"): void {
    this.sound?.device(name, 1);
  }

  takeLampSound(): void {
    this.sound?.lampTake();
  }

  melt(amount: number): void {
    const base = this.model.root.scale.x / this.melted.width;
    this.melted = { width: 1 - amount * 0.25, height: 1 - amount * 0.65 };
    this.model.root.scale.set(base * this.melted.width, base * this.melted.height, base * this.melted.width);
  }

  private melted = { width: 1, height: 1 };

  boosting = false;
  private chestView = false;
  private readonly trail = new BootTrail();

  get crouched(): boolean {
    return this.isCrouching();
  }

  get running(): boolean {
    if (!this.isSprinting() || !this.grounded || this.locked) return false;
    return Boolean(this.keys.KeyW) !== Boolean(this.keys.KeyS) || Boolean(this.keys.KeyA) !== Boolean(this.keys.KeyD);
  }

  act(name: Gesture): void {
    this.model.play(name);
    if (name === 'placeTop') this.sound?.action('insert');
    else if (name !== 'dig' && name !== 'hang') this.sound?.action(name);
  }

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    world: WorldState,
  ) {
    super(camera, domElement, world);
    this.refreshAppearance();

    const spawn = this.world.rooms[CONFIG.player.spawnRoom].center;
    this.group.position.set(spawn.x, 0, spawn.z);
    this.group.rotation.y = this.yaw;

    this.viewYaw = this.yaw;
    this.viewPitch = this.pitch;
    this.bindEvents();
    this.applyCrosshair();
    this.updateCamera(0);
  }

  setCollisionSegments(segments: WallSegment[]): void {
    this.collisionSegments = segments;
  }

  setObstacles(obstacles: Box[]): void {
    this.obstacles = obstacles;
  }

  setSound(sound: SoundSystem): void {
    this.sound = sound;
  }

  protected bindEvents(): void {
    window.addEventListener(
      "wheel",
      (e) => {
        if (cursorMode() !== "play" || e.target !== this.domElement) return;
        const p = CONFIG.player;
        p.cameraDistance = THREE.MathUtils.clamp(
          p.cameraDistance + Math.sign(e.deltaY) * p.cameraZoomStep,
          p.cameraMinDistance,
          p.cameraMaxDistance,
        );
      },
      { passive: true },
    );
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLInputElement).type === "text") return;
      if (e.code.startsWith("Alt")) {
        e.preventDefault();
        this.releaseKeys();
        return;
      }
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === "Space") e.preventDefault();
      if (e.code === "Space" && !e.repeat) this.jump();
      if (e.code === "KeyH" && !e.repeat && this.grounded) this.collapse();
      if (e.code === "KeyV" && !e.repeat && !this.locked) {
        this.mode = this.mode === "third" ? "first" : "third";
        this.sound?.cameraToggle(this.mode === "first");
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    window.addEventListener("blur", () => this.releaseKeys());

    this.domElement.addEventListener("click", () => {
      if (cursorMode() !== "play" || !this.pointerLocked) return;
      if (cursorLockAge() < 250 || this.locked) return;
      this.tryTeleportBoard();
    });

    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === this.domElement;
      if (!this.pointerLocked && cursorMode() !== "chest") {
        this.releaseKeys();
      }
      const crosshair = document.getElementById("crosshair");
      if (crosshair) {
        crosshair.style.opacity = this.pointerLocked ? "1" : "0";
      }
    });

    document.addEventListener("mousemove", (e) => {
      if (cursorMode() !== "play" || !this.pointerLocked || this.cine) {
        return;
      }
      if (
        Math.abs(e.movementX) > MOUSE_SPIKE ||
        Math.abs(e.movementY) > MOUSE_SPIKE
      ) {
        return;
      }
      const { lookSensitivity, invertY } = CONFIG.player;
      this.yaw -= e.movementX * lookSensitivity;
      this.pitch -= e.movementY * lookSensitivity * (invertY ? -1 : 1);
      this.clampPitch();
    });
  }

  protected tryTeleportBoard(): void {
    const scene = this.group.parent;
    if (!CONFIG.debug.teleport || !scene || this.currentRoomId !== 0) return;

    const targets: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (
        obj.name === "teleport-board" ||
        obj.parent?.name === "teleport-board"
      ) {
        targets.push(obj);
      }
    });
    if (targets.length === 0) return;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(this.aimNdc, this.camera);
    const hits = raycaster.intersectObjects(targets, true);
    const hit = hits.find((h) => h.uv && h.distance <= 14);
    if (!hit || !hit.uv) return;

    const targetId = roomAt(hit.uv);
    if (targetId === null) return;
    this.teleportToRoom(targetId);
  }

  restart(): void {
    this.cine = false;
    this.yaw = Math.PI / 3;
    this.pitch = -0.22;
    this.group.rotation.set(0, this.yaw, 0);
    this.respawn();
    this.poseCamera();
  }

  respawn():void {
    this.releaseKeys();
    this.station=null;
    this.hover=this.hoverTarget=this.swimTime=0;
    this.downTime=null;
    this.intent.consume();
    this.boosting=false;
    this.trail.reset();
    this.melt(0);
    this.teleportToRoom(0);
    this.prevPos.copy(this.group.position);
  }

  teleportToRoom(roomId: number, offset?: { x: number; z: number }): void {
    const targetRoom = this.world.rooms[roomId];
    if (!targetRoom) return;

    this.climb = null;
    this.resting = null;
    const x = targetRoom.center.x + (offset?.x ?? 0);
    const z = targetRoom.center.z + (offset?.z ?? 0);
    this.group.position.set(x, 0, z);
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    for (const b of this.obstacles) {
      if (b.y1 <= 0.5 && this.touches(b, 0.1)) this.group.position.y = b.y1;
    }
    this.currentRoomId = targetRoom.id;
    this.pivot.set(
      x,
      CONFIG.player.cameraHeight,
      z,
    );
    this.updateCamera(0);
    if (roomId !== 22) this.sound?.roomEnter();
  }

  releaseKeys(): void {
    for (const code in this.keys) this.keys[code] = false;
  }

  setChestView(open: boolean): void {
    this.chestView = open;
    this.setBodyVisible(!open && this.mode !== 'first');
  }

  refreshView(): void {
    if (!this.cine) this.updateCamera(0);
  }

  private updateLocked(dt: number): void {
    this.noise.level = 0;
    this.noise.impact = false;
    this.bang = false;
    this.audioMotion.speed = 0;
    this.audioMotion.fallSpeed = 0;
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.intent.consume();
    this.model.update(dt, { speed: 0, turnRate: 0, air: null, sprinting: false, sit: this.sit, daze: this.daze });
    this.model.setBoots(game.hasBoots);
    if (this.cine) this.setBodyVisible(!this.chestView);
    else {
      this.updateCamera(dt);
      this.updateCurrentRoom();
    }
    this.syncLight(dt);
  }

  update(dt: number): void {
    this.syncMode();
    this.syncProp();
    if (this.locked) {
      this.updateLocked(dt);
      return;
    }
    if (this.mauled) {
      this.noise.level = 0;
      this.noise.impact = false;
      this.audioMotion.speed = 0;
      this.velocity.set(0, 0, 0);
      this.velocityY = 0;
      this.updateCamera(dt);
      this.syncLight(dt);
      return;
    }
    if (this.resting) {
      const wake = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyC", "Space"].some((code) => this.keys[code]);
      if (!wake) {
        this.updateRest(dt, this.resting);
        return;
      }
      this.rest(null);
      this.intent.consume();
    }
    this.prevPos.copy(this.group.position);
    this.moveHeading = null;
    const { x, z } = this.group.position;
    this.intent.step(dt, this.grounded);
    this.tryJump();
    const climbing = this.updateClimb(dt);
    if (!climbing) this.updateMovement(dt);
    this.updateStation(dt);
    const moved = Math.hypot(
      this.group.position.x - x,
      this.group.position.z - z,
    );
    const speed = !climbing && dt > 0 ? moved / dt : 0;
    this.model.footfallOffset = CONFIG.audio.stepOffset;
    const airborne = !this.grounded && !climbing;
    this.updateBody(dt);
    this.hover = THREE.MathUtils.damp(this.hover, this.hoverTarget, 2.5, dt);
    this.hoverTarget = 0;
    this.model.update(dt, {
      hover: this.hover,
      speed,
      turnRate: this.turnRate,
      air: airborne ? this.velocityY : null,
      leadFoot: this.leadFoot,
      crouch: this.crouchPose(),
      down: this.down,
      sprinting: this.isSprinting(),
      ...this.localDirection(),
      hold: this.holdStyle(),
      ladderTop: this.climbPose().ladderTop,
      ladder: this.climbPose().ladder,
    });
    this.updateHead(dt);
    this.boosting = game.hasBoots && this.isSprinting() && speed > CONFIG.player.speed * 1.2;
    this.model.setBoots(game.hasBoots);
    if (!this.trail.object.parent) this.group.parent?.add(this.trail.object);
    this.trail.update(dt, this.boosting, this.group.position);
    const wasSwimming = this.swimTime;
    this.swimTime = this.inWater() ? this.swimTime + dt : 0;
    if (
      this.swimTime > 0 &&
      (wasSwimming === 0 ||
        Math.floor(this.swimTime * 3) !== Math.floor(wasSwimming * 3))
    ) {
      this.sound?.action("splash");
    }
    this.model.struggle(this.swimTime);
    this.updateSound(speed);
    this.updateNoise(speed);
    this.updateCamera(dt);
    if (this.aimFrame++ % 3 === 0 || this.uvEnabled) this.updateAim(dt);
    this.updateArm(dt);
    this.syncLight(dt);
    this.updateCurrentRoom();
  }

  protected syncMode(): void {
    if (this.mode === this.lastMode) return;
    this.lastMode = this.mode;
    if (this.mode === "third") this.viewDistance = 0.4;
    this.applyCrosshair();
  }
}
