import { tools } from '../Tools';
import { createDome, poolStones } from '../Rooms/RoomsHazards';
import { departing, Intro, OutcomeCamera, playFinale, renderDeparture, stage } from '../Story/Scenes';
import { JournalView } from '../UI/Journal';
import { createGuide } from './Route';
import * as THREE from 'three';
import { startCursor, PromptView, PauseMenu, applyStoredSettings, resetAllSettings, installPauseGate, persistSetting, restoreDisplayMode, type DisplayMode } from '../UI/UI';
import { BRIDGE_BAY, CONFIG, WORLD_BUILD_KEYS, axialToWorld, buildWorldState, type WorldState, game, loadGame, resetRun, saveGame } from './World';
import { RoomBuilder, type Box, type RoomPlayerState } from '../Rooms/RoomCore';
import { riftEntry, riftPreview, riftSurface } from '../Rooms/RoomsFinale';
import { PlayerController } from '../Player/Controller';
import { ItemSystem } from '../Player/Inventory';
import { createDeathSystem, createElectricShock, createLockSystem, type DeathSystem, type Mechanic } from './Rules';
import { SoundSystem } from './Audio';
import { CAPSULE_HATCH_YAW, Director, capsuleExitOffset } from '../Story/Director';
import { dust } from '../Rooms/RoomsFoundation';

import '#local-tools';

type Step = (text: string, done: number) => Promise<void>;

const VIEW_FAR = 260;
const DUST_TINT = new THREE.Color('#6e5a3e');

const appearanceKey = (): string => {
  const { name, bodyColor, accentColor, visorColor } = CONFIG.player;
  return [name, bodyColor, accentColor, visorColor].join('|');
};

const RIFT_JUMP = 0.58;
const RIFT_END = 2.1;
const RIFT_TUNNEL = 1.6;
const RIFT_LIMIT = 3.2;

export class App {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly world: WorldState;
  readonly roomBuilder: RoomBuilder;
  readonly player: PlayerController;
  readonly pause: PauseMenu;
  readonly sound = new SoundSystem();

  private readonly outcome = new OutcomeCamera();
  private readonly space = createDome(125);
  private portalDue = 0;
  private readonly riftVeil = document.createElement('div');
  private readonly riftMessage = document.createElement('div');
  private readonly arrivalRift = new THREE.Mesh(new THREE.CircleGeometry(1, 40), riftSurface(null));
  private riftTrip: { room: number; drop: boolean; elapsed: number; arrived: boolean; ready: boolean; jumped: number; floor: number } | null = null;
  private riftMessages = 0;
  private riftMessageTimer = 0;
  private readonly portalCamera = new THREE.PerspectiveCamera(76, 1, 0.08, 95);
  private readonly items: ItemSystem;
  private readonly journal: JournalView;
  private readonly guide: ReturnType<typeof createGuide>;
  private readonly mechanics: Mechanic[];
  private readonly prompts: PromptView;
  private readonly death: DeathSystem;
  private readonly story: Director;
  private intro: Intro | null;
  private readonly obstacles: Box[] = [];
  private readonly roomState: RoomPlayerState;
  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private saveTimer = 0;
  private paused = false;
  private unfogged: THREE.Material[] | null = null;
  private look = appearanceKey();
  private gameTime = 0;
  private readonly ear = new THREE.Vector3();
  private readonly fps = document.createElement('output');
  private fpsSpan = 0;
  private fpsFrames = 0;

  constructor(preview = false) {
    const container = document.getElementById("app");
    if (!container) {
      throw new Error("app container bulunamadı");
    }
    this.riftVeil.className = 'rift-veil';
    this.riftMessage.className = 'death-notice rift-notice';
    this.riftMessage.hidden = true;
    this.riftMessage.setAttribute('role', 'status');
    this.arrivalRift.visible = false;
    container.append(this.riftVeil, this.riftMessage);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.localClippingEnabled = true;
    this.renderer.debug.checkShaderErrors = __LOCAL__ && !preview;
    this.renderer.shadowMap.enabled = CONFIG.render.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.render.exposure;
    container.appendChild(this.renderer.domElement);
    this.fps.className = 'fps-counter';
    this.fps.hidden = true;
    container.append(this.fps);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.world.background);
    this.scene.fog = new THREE.FogExp2(
      CONFIG.world.background,
      CONFIG.world.fogDensity,
    );

    this.camera = new THREE.PerspectiveCamera(
      CONFIG.player.fov,
      window.innerWidth / window.innerHeight,
      0.1,
      VIEW_FAR,
    );
    this.camera.position.set(0, 10, 10);

    if (__LOCAL__) tools.prepare(this);
    this.world = buildWorldState();
    this.roomBuilder = new RoomBuilder(this.scene, this.world);
    this.roomBuilder.build();

    this.player = new PlayerController(
      this.camera,
      this.renderer.domElement,
      this.world,
    );
    this.player.setCollisionSegments(this.roomBuilder.collisionSegments);
    this.player.setSound(this.sound);
    this.scene.add(this.player.group, this.space.mesh);
    this.player.setObstacles(this.obstacles);
    this.player.setLadders(this.roomBuilder.roomLadders);

    this.items = new ItemSystem(
      this.scene,
      this.camera,
      this.player,
      this.world,
      this.roomBuilder,
      poolStones,
      !preview,
    );
    const death = this.death = createDeathSystem({
      slam: () => this.sound.device('slam', 1),
      scene: this.scene,
      world: this.world,
      player: this.player,
      items: this.items,
      cue: (name, rate) => this.sound.cue(name, rate),
      effect: (name, gain, at) => this.sound.device(name, gain, at),
    }, () => this.sound.device("key", 0.35));
    const shock = createElectricShock(this.player, () => death.die('elektrik'), () => this.sound.device("spark", 0.9));
    this.roomState = {
      roomId: 0,
      noise: 0,
      impact: false,
      body: () => this.player.body,
      stand: () => { for (let i = 0; i < 45; i++) this.player.cinematicStride(1 / 30, 0); },
      collectSeal: () => this.items.collectSeal(),
      grip: () => this.player.carryAnchor.getWorldPosition(new THREE.Vector3()),
      position: this.player.group.position,
      yaw: this.player.yaw,
      cue: (name, rate) => this.sound.cue(name, rate),
      locate: (name, gain, at, rate) =>
        name === "pulse" ? this.sound.beacon(gain, at, rate) : this.sound.beaconFlee(gain, at),
      act: (name) => this.player.act(name),
      device: (name, gain, at) => this.sound.device(name, gain, at),
      usingStation: () => this.player.usingStation,
      station: (x, z, faceX, faceZ, time, arrive, floorOnly) => {
        if (floorOnly) this.player.releaseKeys();
        this.player.useStation(x, z, faceX, faceZ, time, arrive, floorOnly);
      },
      melt: (amount) => this.player.melt(amount),
      aim: () => this.player.aimRay(),
      rest: (spot) => this.player.rest(spot),
      resting: () => this.player.isResting,
      hold: (prop) => this.player.hold(prop),
      breeze: (level) => this.sound.breeze(level),
      face: (x, z) => this.player.faceTowards(x, z),
      mechanical: (name) => this.sound.mechanical(name),
      die: (cause, impact) => death.die(cause, impact),
      cutLoose: death.cutLoose,
      maul: (attack) => death.maul(attack),
      levitate: (height) => this.player.levitate(height),
      teleport: (roomId, offset) => { if (!(__LOCAL__ && tools.ghostActive)) this.player.teleportToRoom(roomId, offset); },
      rift: (roomId, drop) => this.crossRift(roomId, drop),
      passageView: active => this.player.passageView(active),
      anomaly: (stage, level) => this.sound.anomaly(stage, level),
      push: (x, z) => { if (!(__LOCAL__ && tools.ghostActive)) this.player.push(x, z); },
      electrocute: (time, origin) => shock.start(time, origin),
      fire: (level) => this.sound.fire(level),
    };
    this.player.onDeath = () => death.die();
    stage.settle = () => {
      this.player.clearTrail();
      const quiet = () => {};
      this.roomBuilder.settle(
        { active: false, origin: this.player.uvOrigin, direction: this.player.uvDirection },
        {
          ...this.roomState,
          roomId: 0,
          noise: 0,
          impact: false,
          position: new THREE.Vector3(this.world.rooms[0].center.x, 0, this.world.rooms[0].center.z),
          cue: quiet,
          device: quiet,
          locate: quiet,
          mechanical: quiet,
          die: quiet,
          cutLoose: quiet,
          maul: quiet,
          act: quiet,
          station: quiet,
          teleport: quiet,
          push: quiet,
          electrocute: quiet,
          fire: quiet,
          melt: quiet,
          breeze: quiet,
          anomaly: quiet,
          hold: quiet,
          face: quiet,
          levitate: quiet,
          rest: quiet,
        },
      );
    };
    stage.restart = camera => this.restartRun(camera);
    this.mechanics = [
      this.createLocks(),
      death,
      shock,
    ];
    this.prompts = new PromptView(this.camera);
    this.story = new Director();

    this.journal = new JournalView(container, !preview);
    this.guide = createGuide(this.scene, this.world.rooms);
    this.setupLights();
    applyStoredSettings();
    if (!preview) restoreDisplayMode(CONFIG.render.displayMode as DisplayMode);
    this.applyConfig();
    this.pause = new PauseMenu(this, preview);
    if (__LOCAL__) tools.mount();
    this.bindEvents();
    this.resume();
    this.intro = !game.introDone && CONFIG.player.spawnRoom === 0
      ? new Intro(this.scene, this.camera, this.player, this.sound)
      : null;

    this.loop = this.loop.bind(this);
  }

  private createLocks(): Mechanic {
    return createLockSystem({
      slam: (x, z) => this.sound.device("slam", 1, x !== undefined && z !== undefined ? { x, y: 1.05, z } : 0),
      clank: (name, x, z) => {
        const dx = x - this.player.group.position.x;
        const dz = z - this.player.group.position.z;
        const gain = THREE.MathUtils.clamp(1.2 - Math.hypot(dx, dz) / 30, 0.25, 1);
        this.sound.device(name, gain, { x, y: 1.2, z });
      },
      scene: this.scene,
      world: this.world,
      player: this.player,
      items: this.items,
      cue: (name) => {
        this.sound.cue(name);
        this.player.act(name === "fail" ? "deny" : "cheer");
      },
    });
  }

  private restartRun(camera: THREE.PerspectiveCamera): void {
    this.death.reset();
    resetRun();
    window.clearTimeout(this.riftMessageTimer);
    this.riftMessage.hidden = true;
    this.riftMessages = 0;
    this.mechanics[0].dispose?.();
    this.roomBuilder.build();
    this.mechanics[0] = this.createLocks();
    this.obstacles.length = 0;
    this.player.setCollisionSegments(this.roomBuilder.collisionSegments);
    this.items.reset(this.gameTime);
    this.player.restart();
    this.roomState.roomId = 0;
    this.story.reset();
    this.guide.reset();
    this.journal.reset();
    this.outcome.reset(this);
    this.roomBuilder.endPreview(0);
    this.intro = new Intro(this.scene, this.camera, this.player, this.sound, camera);
    this.warmup();
    this.save();
  }

  async load(step: Step): Promise<void> {
    await this.sound.preload(done => step('Sesler sentezleniyor…', 0.15 + done * 0.5));
    await step('Odalar, ışıklar, gölgeler ve dokular ayarlanıyor…', 0.7);
    this.warmup();
    await step('Final sahnesi önceden kuruluyor…', 0.9);
    playFinale(this.roomState, () => this.warmup());
    await step('Her şey hazır', 1);
  }

  start(): void {
    this.stop();
    if (CONFIG.audio.enabled) this.sound.unlock();
    this.clock.start();
    this.loop();
  }

  stop(): void {
    cancelAnimationFrame(this.frameId);
  }

  private warmup(): void {
    const { renderer, scene, camera } = this;
    const undo: Array<() => void> = [];
    const set = <T, K extends keyof T>(target: T, key: K, value: T[K]): void => {
      const old = target[key];
      target[key] = value;
      undo.push(() => { target[key] = old; });
    };
    const lit = new Set<THREE.Object3D>();
    scene.traverseVisible(node => { if (node instanceof THREE.Light) lit.add(node); });
    const anisotropy = renderer.capabilities.getMaxAnisotropy();
    scene.traverse(node => {
      if (node instanceof THREE.Light) {
        if (!lit.has(node)) set(node.layers, 'mask', 1 << 3);
        return;
      }
      set(node, 'visible', true);
      set(node, 'frustumCulled', false);
      if (!(node instanceof THREE.Mesh)) return;
      for (const material of [node.material].flat() as THREE.MeshStandardMaterial[]) {
        if (material.map && material.map.anisotropy !== anisotropy) {
          material.map.anisotropy = anisotropy;
          material.map.needsUpdate = true;
        }
      }
    });
    const target = new THREE.WebGLRenderTarget(4, 4);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(null);
      target.dispose();
      for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    }
  }

  closeChest(): void {
    this.items.closeChest();
  }

  get canReplayFinale(): boolean {
    return game.openLocks.includes('final') && !departing() && !this.intro?.phase;
  }

  replayFinale(): void {
    if (!this.canReplayFinale) return;
    playFinale(this.roomState);
    this.player.cine = departing();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  setPaused(on: boolean): void {
    if (this.paused === on) return;
    if(on) this.outcome.cancel(this);
    this.paused = on;
    if (!on) this.clock.getDelta();
    this.sound.setPaused(on);
    this.player.releaseKeys();
    if (on) this.save();
  }

  applyConfig(mode: 'all' | 'light' = 'all'): void {
    const { render } = CONFIG;
    this.renderer.toneMappingExposure = render.exposure;
    this.camera.fov = CONFIG.player.fov;
    this.camera.updateProjectionMatrix();
    const look = appearanceKey();
    if (look !== this.look) {
      this.look = look;
      this.player.refreshAppearance();
    }
    if (mode === 'light') return;
    if (this.renderer.shadowMap.enabled !== render.shadows) {
      this.renderer.shadowMap.enabled = render.shadows;
      this.scene.traverse((obj: THREE.Object3D) => {
        const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => (m.needsUpdate = true));
        else if (material) material.needsUpdate = true;
      });
    }
    this.applyLights();
    this.applyBackground();
  }

  private applyLights(): void {
    const w = CONFIG.world;
    this.scene.traverse((obj: THREE.Object3D) => {
      if (obj instanceof THREE.HemisphereLight) {
        obj.intensity = w.hemiIntensity;
        obj.color.set(w.hemiSky);
        obj.groundColor.set(w.hemiGround);
      } else if (obj.name === "ambient-light") {
        const light = obj as THREE.AmbientLight;
        light.intensity = w.ambientIntensity;
        light.color.set(w.ambientColor);
      } else if (obj.name === "sun-light") {
        const light = obj as THREE.DirectionalLight;
        light.intensity = w.sunIntensity;
        light.color.set(w.sunColor);
      }
    });
  }

  private applyBackground(): void {
    const w = CONFIG.world;
    this.scene.background = new THREE.Color(w.background);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(w.background);
      this.scene.fog.density = w.fogDensity;
    }
  }

  rebuildWorld(): void {
    const moved = this.world.radius !== CONFIG.world.hexRadius;
    this.world.radius = CONFIG.world.hexRadius;
    for (const room of this.world.rooms) {
      const p = axialToWorld(room.axial.q, room.axial.r, CONFIG.world.hexRadius);
      room.center.x = p.x;
      room.center.z = p.z;
    }
    this.roomBuilder.build();
    this.player.setCollisionSegments(this.roomBuilder.collisionSegments);
    if (moved) this.recenterPlayer();
    this.warmup();
  }

  recenterPlayer(): void {
    this.player.teleportToRoom(CONFIG.player.spawnRoom);
  }

  resetSettings(): boolean {
    const signature = (): string => JSON.stringify([CONFIG.player.height, CONFIG.player.spawnRoom, ...WORLD_BUILD_KEYS.map(k => CONFIG.world[k])]);
    const before = signature();
    const cleared = resetAllSettings();
    if (signature() !== before) this.rebuildWorld();
    this.applyConfig();
    if (__LOCAL__) tools.reset();
    this.pause.refresh();
    return cleared;
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(
      CONFIG.world.ambientColor,
      CONFIG.world.ambientIntensity,
    );
    ambient.name = "ambient-light";
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(
      CONFIG.world.hemiSky,
      CONFIG.world.hemiGround,
      CONFIG.world.hemiIntensity,
    );
    hemi.name = "hemi-light";
    hemi.position.set(0, 20, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(
      CONFIG.world.sunColor,
      CONFIG.world.sunIntensity,
    );
    sun.name = "sun-light";
    sun.position.set(44, 68, 28);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(4096);
    const d = 75;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 180;
    sun.shadow.bias = -0.00022;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight("#8fb3ff", 0.35);
    fill.name = "fill-light";
    fill.position.set(-18, 16, -20);
    this.scene.add(fill);
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyM' || e.repeat || this.paused || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target instanceof HTMLInputElement) return;
      CONFIG.audio.enabled = !CONFIG.audio.enabled;
      persistSetting('audio.enabled');
    });
    window.addEventListener("pagehide", () => this.save());
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  private resume(): void {
    game.room = this.player.currentRoomId;
  }

  save(): void {
    if (this.items.busy) return;
    game.room = this.player.currentRoomId;
    saveGame();
  }

  renderOutcome(camera: THREE.PerspectiveCamera, room: number): void {
    const shown = this.space.mesh.visible;
    this.space.mesh.visible = room === 0 || room === 32 || room === 19;
    try { this.renderer.render(this.scene, camera); }
    finally { this.space.mesh.visible = shown; }
  }

  previewRoom(id:number,dt:number,previewTime:number):void {
    this.journal.update(true);
    this.prompts.update([],this.player.group.position);
    this.roomBuilder.preview(id,dt,{
      active:false,origin:this.player.uvOrigin,direction:this.player.uvDirection,
    },{...this.roomState,previewTime,die:()=>{},cutLoose:()=>{},maul:()=>{},electrocute:()=>{},push:()=>{},station:()=>{},teleport:()=>{},rift:undefined});
    this.mechanics[0].update?.(dt);
  }

  private step(dt: number): void {
    if (this.updateRift(dt)) return;
    const list = this.obstacles;
    list.length = 0;
    for (const b of this.roomBuilder.roomObstacles) list.push(b);
    for (const m of this.mechanics) {
      const boxes = m.update?.(dt);
      if (boxes) for (const b of boxes) list.push(b);
    }
    this.outcome.look(this,dt);
    this.player.update(dt);
    this.death.updateNoiseDeath(dt);
    this.player.seals.update(dt);
    const room = this.roomState;
    room.roomId = this.player.currentRoomId;
    room.mauled = this.player.mauled;
    room.noise = this.player.noise.level;
    room.impact = this.player.noise.impact;
    room.airborne = this.player.noise.air;
    room.yaw = this.player.yaw;
    room.crouched = this.player.crouched;
    room.running = this.player.running;
    this.player.setAimRoots(this.roomBuilder.aimRoots(room.roomId), room.roomId);
    this.roomBuilder.update(
      dt,
      {
        active: this.player.uvEnabled,
        origin: this.player.uvOrigin,
        direction: this.player.uvDirection,
      },
      room,
      !!this.intro?.phase,
    );
    this.gameTime+=dt;
    this.items.update(this.gameTime);
    const introducing = !!this.intro?.phase;
    const hudHidden = introducing || departing() || this.player.mauled || this.player.seals.active;
    const goal = this.guide.update(dt, room.roomId, this.player.group.position, hudHidden);
    this.journal.update(hudHidden, goal, room.roomId);
    this.intro?.update(dt);
    if (introducing && !this.intro?.phase) this.look = appearanceKey();
    this.outcome.observe(this,!!this.intro?.phase || departing());
    this.prompts.update(
      hudHidden ? [] : [this.items.prompt(), ...this.mechanics.map((m) => m.prompt?.() ?? null), this.roomBuilder.doorPrompt()],
      this.player.group.position,
    );
    this.sound.update(
      this.player.audioMotion,
      this.world.rooms[this.player.currentRoomId],
      this.ear.copy(this.player.group.position).setY(this.player.group.position.y + CONFIG.player.cameraHeight),
      this.player.yaw,
    );
    this.saveTimer += dt;
    if (this.saveTimer >= 1) {
      this.saveTimer = 0;
      this.save();
    }
  }

  private crossRift(room: number, drop: boolean): boolean {
    if (this.riftTrip || this.player.mauled || (__LOCAL__ && tools.ghostActive)) return false;
    const trip = { room, drop, elapsed: 0, arrived: false, ready: !drop, jumped: 0, floor: 0 };
    this.riftTrip = trip;
    if (drop) {
      void Promise.all(this.roomBuilder.roomRoots(room).map(root => this.renderer.compileAsync(root, this.camera, this.scene)))
        .catch(error => console.error('Oda önceden hazırlanamadı', error))
        .finally(() => { trip.ready = true; });
    }
    this.player.cine = true;
    this.journal.update(true);
    this.prompts.update([], this.player.group.position);
    this.guide.update(1, this.player.currentRoomId, this.player.group.position, true);
    this.player.releaseKeys();
    window.clearTimeout(this.riftMessageTimer);
    this.riftMessage.hidden = true;
    this.riftVeil.classList.add('on');
    this.sound.device('spark', 0.85);
    return true;
  }

  private updateRift(dt: number): boolean {
    const trip = this.riftTrip;
    if (!trip) return false;
    trip.elapsed += dt;
    const wait = trip.elapsed;
    const leave = trip.drop ? RIFT_TUNNEL : RIFT_JUMP;
    if (!trip.arrived && wait >= leave && (trip.ready || wait >= RIFT_LIMIT)) {
      trip.arrived = true;
      trip.jumped = wait;
      this.player.teleportToRoom(trip.room, trip.drop ? undefined : riftEntry());
      trip.floor = this.player.group.position.y;
      const at = this.player.group.position;
      this.arrivalRift.position.copy(at).add(trip.drop ? new THREE.Vector3(0, 2.35, 0) :
        new THREE.Vector3(capsuleExitOffset(0.95).x, 1.3, capsuleExitOffset(0.95).z));
      this.arrivalRift.rotation.set(trip.drop ? -Math.PI / 2 : 0, trip.drop ? 0 : CAPSULE_HATCH_YAW, 0);
      this.scene.add(this.arrivalRift);
      this.arrivalRift.visible = true;
      if (!trip.drop) {
        this.player.faceTowards(this.world.rooms[0].center.x, this.world.rooms[0].center.z);
        this.player.cine = false;
      }
      this.roomBuilder.endPreview(trip.room);
    }
    const time = trip.arrived ? wait - trip.jumped + RIFT_JUMP : Math.min(wait, RIFT_JUMP);
    if (trip.arrived) {
      const closing = THREE.MathUtils.smootherstep(time, 1.58, 2.08);
      this.arrivalRift.material.uniforms.time.value = time;
      this.arrivalRift.scale.set(1.2 * (1 - closing), 1.3 * (1 - closing), 1);
      if (time >= 1.58 && time - dt < 1.58) this.sound.device('spark', 0.45);
      if (trip.drop) {
        const fall = THREE.MathUtils.clamp((time - .58) / .56, 0, 1);
        const hit = Math.max(0, time - 1.14);
        const bounce = Math.sin(Math.PI * Math.min(1, hit / .26)) * .17;
        this.player.cinematicStride(dt, 0);
        this.player.group.position.y = trip.floor + 2.15 * (1 - fall ** 2) + bounce;
        this.player.body.rotation.x = (1 - THREE.MathUtils.smootherstep(time, 1.3, 1.95)) * Math.PI / 2;
        this.player.body.rotation.z = hit ? Math.sin(hit * 24) * .13 * Math.exp(-hit * 7) : Math.sin(time * 11) * .16 * (1 - fall);
        if (time >= 1.14 && time - dt < 1.14) this.sound.land(4, 'floor', true);
        this.player.poseCamera();
        if (hit) this.camera.position.y += Math.sin(hit * 40) * .13 * Math.exp(-hit * 9);
      }
    }
    const pulse = !trip.drop ? Math.sin(Math.PI * Math.min(1, time / RIFT_END))
      : THREE.MathUtils.smoothstep(wait, 0, 0.35) * (trip.arrived ? 1 - THREE.MathUtils.smoothstep(time, 1.2, RIFT_END) : 1);
    const blink = !trip.drop ? 0 : trip.arrived ? 1 - THREE.MathUtils.clamp((wait - trip.jumped) / 0.3, 0, 1)
      : THREE.MathUtils.clamp((wait - leave + 0.22) / 0.22, 0, 1);
    this.riftVeil.style.setProperty('--rift-blink', String(blink));
    this.riftVeil.style.opacity = String(Math.max(0, pulse));
    this.riftVeil.style.transform = `scale(1.06) rotate(${Math.sin(wait * 27) * pulse * 1.2}deg)`;
    this.riftVeil.style.setProperty('--rift-bubble-scale', String(trip.drop ? 1.04 + 0.12 * Math.sin(wait * 4.2) : 0.92 + 0.18 * Math.min(1, time / RIFT_END)));
    if (trip.arrived && time >= RIFT_END) {
      this.riftTrip = null;
      this.riftVeil.classList.remove('on');
      this.scene.remove(this.arrivalRift);
      if (trip.drop) {
        this.player.body.rotation.set(0, 0, 0);
        this.player.cine = false;
        this.player.releaseKeys();
        const messages = [
          'Anomali geçişi',
          'Konum değişti',
        ];
        this.riftMessage.textContent = messages[this.riftMessages++ % messages.length];
        this.riftMessage.hidden = false;
        this.riftMessageTimer = window.setTimeout(() => { this.riftMessage.hidden = true; }, 4000);
      }
    }
    return trip.drop || !trip.arrived;
  }

  private veilDust(): void {
    const blind = !(__LOCAL__ && tools.ghostActive) && this.player.currentRoomId === 3 ? dust.blind : 0;
    const reach = this.camera.position.distanceTo(this.player.group.position) + 8;
    this.hideUnfogged(blind > 0.2);
    const far = blind > 0 ? VIEW_FAR * Math.pow(reach / VIEW_FAR, blind) : VIEW_FAR;
    if (far === VIEW_FAR && this.camera.far === VIEW_FAR) return;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
    (this.scene.background as THREE.Color).set(CONFIG.world.background).lerp(DUST_TINT, blind);
  }

  private hideUnfogged(hide: boolean): void {
    if (hide === !!this.unfogged) return;
    if (!hide) {
      for (const material of this.unfogged!) material.visible = true;
      this.unfogged = null;
      return;
    }
    const found = new Set<THREE.Material>();
    for (const root of this.scene.children) {
      if (root === this.player.group) continue;
      root.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        for (const material of [node.material].flat() as Array<THREE.Material & { fog?: boolean }>) {
          if (material.visible && !material.fog) found.add(material);
        }
      });
    }
    this.unfogged = [...found];
    for (const material of this.unfogged) material.visible = false;
  }

  private renderPortal(): void {
    const { target, open } = riftPreview;
    if (!target || this.player.currentRoomId !== 35 || this.paused) return;
    const now = performance.now();
    if (!open || now < this.portalDue) return;
    this.portalDue = now + 180;
    this.drawPortal(target);
  }

  private drawPortal(target: THREE.WebGLRenderTarget): void {
    const home = this.world.rooms[0].center;
    const camera = this.portalCamera;
    const entry = riftEntry();
    camera.position.set(home.x + entry.x, CONFIG.player.cameraHeight, home.z + entry.z);
    camera.lookAt(home.x, 0.66, home.z);
    const roots = this.roomBuilder.roomRoots(0);
    const visible = new Set(roots);
    const altered = this.scene.children.filter(node =>
      node instanceof THREE.Group && node !== this.player.group && node.visible !== visible.has(node),
    );
    for (const node of altered) node.visible = !node.visible;
    const savedTarget = this.renderer.getRenderTarget();
    const shadowUpdate = this.renderer.shadowMap.autoUpdate;
    this.renderer.shadowMap.autoUpdate = false;
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, camera);
    } finally {
      this.renderer.setRenderTarget(savedTarget);
      this.renderer.shadowMap.autoUpdate = shadowUpdate;
      for (const node of altered) node.visible = !node.visible;
    }
  }

  private loop(): void {
    this.frameId = requestAnimationFrame(this.loop);
    const delta = this.clock.getDelta();
    if (this.renderer.getPixelRatio() !== window.devicePixelRatio) this.renderer.setPixelRatio(window.devicePixelRatio);
    this.fps.hidden = !CONFIG.ui.showFps;
    if (CONFIG.ui.showFps) {
      this.fpsSpan += delta;
      this.fpsFrames++;
      if (this.fpsSpan >= 0.5) {
        this.fps.value = `${Math.round(this.fpsFrames / this.fpsSpan)} FPS`;
        this.fpsSpan = this.fpsFrames = 0;
      }
    } else {
      this.fpsSpan = this.fpsFrames = 0;
    }
    const flightDt = this.paused ? 0 : Math.min(delta, 0.1);
    if (departing() && this.riftTrip?.arrived && !this.riftTrip.drop) this.updateRift(flightDt);
    if (renderDeparture(flightDt, this.renderer)) {
      this.outcome.cancel(this);
      this.player.cine = departing() || !!this.intro?.phase;
      return;
    }
    if (this.paused) {
      if (__LOCAL__) this.player.refreshView();
    } else {
      if(this.outcome.render(this,Math.min(delta,0.08))){
        return;
      }
      const span=Math.min(delta,0.25);
      const slices=Math.max(1,Math.ceil(span/0.05));
      for(let i=0;i<slices;i++){
        this.step(span/slices);
        if(this.outcome.active || departing() || this.paused) break;
      }
    }
    document.body.classList.toggle('scripted-camera', this.player.cine);
    this.veilDust();
    const here = this.player.currentRoomId;
    const { position } = this.player.group;
    const { center } = this.world.rooms[here];
    const dock = this.world.rooms[29].center;
    this.story.update(Math.min(delta, 0.05), {
      room: here,
      position,
      local: { x: position.x - center.x, z: position.z - center.z },
      yaw: this.player.yaw,
      pitch: this.player.pitch,
      intro: this.intro?.phase ?? null,
      mode: this.player.mode,
      boosting: this.player.boosting,
      ladders: this.roomBuilder.roomLadders,
      bridgeLanding: here === 13 ? (() => {
        const inset = BRIDGE_BAY.landing + BRIDGE_BAY.length + 0.3;
        const share = 0.5 - inset / Math.hypot(dock.x - center.x, dock.z - center.z);
        return { x: center.x + (dock.x - center.x) * share, z: center.z + (dock.z - center.z) * share };
      })() : undefined,
    });
    this.space.mesh.visible = (__LOCAL__ && tools.ghostActive) || [5,15,31,32].includes(here);
    this.space.mesh.position.copy(this.camera.position);
    this.space.uniforms.time.value += delta;
    this.renderPortal();
    this.renderer.render(this.scene, this.camera);
    if (__LOCAL__) tools.frame();
  }
}

installPauseGate();

void (async () => {
  const screen = document.getElementById('loading');
  if (!screen) return;
  const step: Step = async (text, done) => {
    screen.querySelector('p')!.textContent = text;
    screen.querySelector('progress')!.value = done;
    await new Promise(resolve => setTimeout(resolve, 0));
  };
  try {
    await step('Harita ve odalar yükleniyor…', 0.05);
    await loadGame();
    const app = new App();
    await app.load(step);
    screen.remove();
    app.start();
    startCursor();
  } catch (error) {
    console.error(error);
    screen.querySelector('p')!.textContent = 'Yükleme başarısız oldu. Oyunu yeniden başlat.';
  }
})();
