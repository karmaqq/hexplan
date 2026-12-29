import { tools } from '../Tools';
import * as THREE from 'three';
import { cursorMode } from '../UI/Hud';
import { CONFIG, type WorldState, game } from '../Core/World';
import { type RestSpot, type Box } from '../Rooms/RoomKit';
import type { WallSegment } from '../Rooms/RoomBuilder';
import type { Gesture } from './Character';
import type { SoundSystem } from '../Core/SoundSystem';
import { SealSequence } from './Seal';
import { PlayerMovement } from './PlayerMovement';

const MOUSE_SPIKE = 300;
const REST_PITCH = 1.12;
const REST_HEAD = 1.55;

export class PlayerController extends PlayerMovement {
  readonly seals = new SealSequence(this);

  get sealRig() { return this.model.sealRig; }

  sealClick(): void {
    this.sound?.device('unlatch', 0.7);
    this.sound?.device('correct', 0.68);
  }

  headsetSound(on: boolean): void {
    this.sound?.headset(on);
  }

  headsetMuffle(on: boolean): void {
    this.sound?.setMuffled(on);
  }

  beginShock(origin?: THREE.Vector3): THREE.Group[] {
    const pit = origin ? undefined : this.pitAt(this.group.position);
    if ((!origin && !pit?.pit) || this.mauled) return [];
    this.releaseKeys();
    this.downTime = null;
    this.down = 0;
    this.mauled = this.stunned = true;
    this.body.visible = true;
    this.nameSprite.visible = false;
    this.clearTrail();
    const start = this.group.position.clone();
    const target = pit?.pit ? new THREE.Vector3(pit.x, -pit.pit, pit.z) : start.clone();
    const yaw = origin ? Math.atan2(origin.x - start.x, origin.z - start.z) : Math.PI / 2;
    const cameraOffset = origin
      ? new THREE.Vector3(-1.45, 2.28, -2.85).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
      : new THREE.Vector3(0.48, 3.45, 0.96);
    const focus = target.clone();
    this.deathView = () => {
      this.camera.position.copy(target).add(cameraOffset);
      this.camera.lookAt(focus);
    };
    this.shockFrame = (dt, t) => {
      const k = THREE.MathUtils.smoothstep(t, 0, 0.32);
      this.group.position.lerpVectors(start, target, k);
      this.group.rotation.y = yaw;
      this.model.shockPose(dt, t);
      focus.y = target.y + 0.88 - THREE.MathUtils.smoothstep(t, 0, 0.58) * 0.48;
    };
    this.shockFrame(0, 0);
    this.deathView();
    return this.model.shockJoints();
  }

  shockFrame?: (dt: number, t: number) => void;

  endShock(): void {
    this.shockFrame = this.deathView = undefined;
    this.mauled = this.stunned = false;
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
  }

  detachables(): THREE.Group[] {
    return this.model.detachables();
  }

  private seatTime=0;

  rest(spot: RestSpot | null): void {
    const from = this.resting;
    if (!spot && !from) return;
    this.seatTime=0;
    if(from?.sauna) this.sealRig.spine.visible=true;
    this.resting = spot;
    this.velocity.set(0, 0, 0);
    this.velocityY = 0;
    this.grounded = true;
    this.climb = null;
    if (spot) {
      this.yaw = spot.yaw;
      this.pitch = spot.sauna ? -0.26 : spot.sit ? 0.02 : REST_PITCH;
      if(spot.sauna){
        this.yaw-=0.34;
        this.viewYaw=this.yaw;
        this.viewPitch=this.pitch;
        this.camera.position.copy(this.group.position).y+=CONFIG.player.cameraHeight;
      }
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
    this.seatTime+=dt;
    const settle=THREE.MathUtils.smootherstep(this.seatTime,0,0.78);
    if(spot.sauna){
      this.group.position.lerp(new THREE.Vector3(spot.x,spot.y,spot.z),Math.min(1,dt*7+settle));
    } else this.group.position.set(spot.x, spot.y, spot.z);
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
    if(spot.sauna){
      head.copy(this.group.position);
      head.y+=THREE.MathUtils.lerp(CONFIG.player.cameraHeight,1.26,settle)+0.013*Math.sin(this.seatTime*2.3);
      this.camera.position.copy(head);
    } else this.camera.position.lerp(head, k);
    this.camera.lookAt(
      this.camera.position.x + Math.sin(this.viewYaw) * Math.cos(this.viewPitch),
      this.camera.position.y + Math.sin(this.viewPitch),
      this.camera.position.z + Math.cos(this.viewYaw) * Math.cos(this.viewPitch),
    );
    this.setBodyVisible(false);
    if(spot.sauna){
      const {hips,spine,legs}=this.sealRig;
      this.body.visible=true;
      spine.visible=false;
      hips.position.y=THREE.MathUtils.lerp(0.82,0.61/this.body.scale.y,settle);
      legs.forEach((leg,i)=>{
        leg.hip.rotation.set(-1.42*settle,0,(i?1:-1)*0.1);
        leg.knee.rotation.set(1.51*settle,0,0);
        leg.ankle.rotation.set(-0.09*settle,0,0);
      });
    }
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

  deathView?: () => void;

  clearTrail(): void {
    this.boosting = false;
    this.trail.reset();
  }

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
    if (name === 'lower') this.sound?.action('lever');
    else if (name === 'tap') this.sound?.action('press');
    else if (name === 'placeTop') this.sound?.action('insert');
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

  restart(): void {
    this.cine = false;
    this.yaw = Math.PI / 3;
    this.pitch = -0.22;
    this.group.rotation.set(0, this.yaw, 0);
    this.respawn();
    this.poseCamera();
  }

  respawn():void {
    this.seals.reset();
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
    if(this.resting?.sauna) this.sealRig.spine.visible=true;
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
    this.hover = this.hoverTarget = 0;
    this.currentRoomId = targetRoom.id;
    this.pivot.set(
      x,
      CONFIG.player.cameraHeight,
      z,
    );
    this.updateCamera(0);
    if (roomId !== 22) this.sound?.roomEnter();
  }

  cinematicStride(dt: number, speed: number): void {
    this.model.update(dt, { speed, turnRate: 0, air: null, sprinting: false });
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
      if (this.deathView) this.deathView();
      else this.updateCamera(dt);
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
    const free = (__LOCAL__ && tools.ghostActive);
    const floating = !free && this.currentRoomId === 6 && this.downTime === null && !this.stunned;
    if (!floating) this.hover = this.hoverTarget = 0;
    this.hover = THREE.MathUtils.damp(this.hover, Math.min(1, this.hoverTarget * 1.8), 3.8, dt);
    if (free) {
      this.intent.consume();
      this.climb = null;
    } else {
      this.intent.step(dt, this.grounded);
      if (this.hoverTarget > 0.02 || this.hover > 0.05) this.intent.consume();
      else this.tryJump();
    }
    const climbing = !free && this.updateClimb(dt);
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
    this.hoverTarget = 0;
    this.model.update(dt, {
      hover: this.hover,
      speed,
      turnRate: this.turnRate,
      air: airborne && this.hover < 0.05 ? this.velocityY : null,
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

const SPARKS = 130;

class BootTrail {
  readonly object: THREE.InstancedMesh;
  private readonly sparks = Array.from({ length: SPARKS }, () => ({
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    life: 0,
    total: 1,
  }));
  private readonly last = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private next = 0;
  private owed = 0;
  private foot = 1;

  constructor() {
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.object = new THREE.InstancedMesh(new THREE.BoxGeometry(0.028, 0.028, 1), material, SPARKS);
    this.object.frustumCulled = false;
    const tones = ['#4fe6ff', '#9ff4ff', '#2a8cff', '#ffffff'].map((c) => new THREE.Color(c));
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < SPARKS; i++) {
      this.object.setMatrixAt(i, this.dummy.matrix);
      this.object.setColorAt(i, tones[i % tones.length]);
    }
  }

  reset():void {
    this.owed=0;
    this.object.visible=false;
    for(const spark of this.sparks) spark.life=0;
  }

  update(dt: number, active: boolean, position: THREE.Vector3): void {
    if(!active && !this.sparks.some(s=>s.life>0)){
      this.object.visible=false;
      this.last.copy(position);
      return;
    }
    this.object.visible=true;
    const dx = position.x - this.last.x;
    const dz = position.z - this.last.z;
    const gap = Math.hypot(dx, dz);
    this.last.copy(position);
    if (active && gap > 0.001 && gap < 1.5) {
      const fx = dx / gap;
      const fz = dz / gap;
      this.owed += dt * 90;
      for (; this.owed >= 1; this.owed--) {
        const spark = this.sparks[(this.next = (this.next + 1) % SPARKS)];
        this.foot = -this.foot;
        const spread = (Math.random() - 0.5) * 1.6;
        const push = 2 + Math.random() * 3;
        spark.position.set(position.x - fz * this.foot * 0.14 - fx * 0.15, position.y + 0.07, position.z + fx * this.foot * 0.14 - fz * 0.15);
        spark.velocity.set(-fx * push - fz * spread, Math.random() * 1.3, -fz * push + fx * spread);
        spark.total = spark.life = 0.22 + Math.random() * 0.28;
      }
    }
    this.sparks.forEach((spark, i) => {
      spark.life = Math.max(0, spark.life - dt);
      const k = spark.life / spark.total;
      spark.position.addScaledVector(spark.velocity, dt);
      this.dummy.position.copy(spark.position);
      this.dummy.lookAt(spark.position.x + spark.velocity.x, spark.position.y + spark.velocity.y, spark.position.z + spark.velocity.z);
      this.dummy.scale.set(k, k, k * (0.2 + spark.velocity.length() * 0.12));
      this.dummy.updateMatrix();
      this.object.setMatrixAt(i, this.dummy.matrix);
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}
