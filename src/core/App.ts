import * as THREE from "three";
import { CONFIG, buildWorldState, type WorldState } from "./world";
import { RoomBuilder } from "../world/RoomBuilder";
import { PlayerController } from "../player/PlayerController";
import { Hud, GuiPanel, applyStoredWorldSizes } from "../ui/interface";
import { ItemSystem } from "../player/inventory";
import { PromptView } from "../ui/prompt";
import { createLockSystem } from "../mechanics/lockSystem";
import { createDeathSystem } from "../mechanics/deathSystem";
import type { Mechanic } from "../mechanics/types";
import { SoundSystem } from "../audio/SoundSystem";
import type { Box, RoomPlayerState } from "../rooms/types";
import type { RoomMood } from "../rooms/types";
import { game, saveGame } from "./GameState";

export class App {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly world: WorldState;
  readonly roomBuilder: RoomBuilder;
  readonly player: PlayerController;
  readonly hud: Hud;
  readonly gui: GuiPanel;
  readonly sound = new SoundSystem();

  private readonly items: ItemSystem;
  private readonly mechanics: Mechanic[];
  private readonly prompts: PromptView;
  private readonly obstacles: Box[] = [];
  private readonly roomState: RoomPlayerState;
  /** Her karede yeniden doldurulan tek engel dizisi (yeni dizi üretilmez) */
  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private readonly fpsEl = document.createElement("div");
  private fpsFrames = 0;
  private saveTimer = 0;
  private fpsSince = performance.now();

  constructor() {
    const container = document.getElementById("app");
    if (!container) {
      throw new Error("app container bulunamadı");
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, CONFIG.render.pixelRatioCap),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = CONFIG.render.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = CONFIG.render.exposure;
    container.appendChild(this.renderer.domElement);

    this.fpsEl.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:100;padding:4px 8px;border-radius:4px;" +
      "background:rgba(0,0,0,.6);color:#fff;font:12px monospace;pointer-events:none";
    document.body.appendChild(this.fpsEl);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(CONFIG.world.background);
    this.scene.fog = new THREE.FogExp2(
      CONFIG.world.background,
      CONFIG.world.fogDensity,
    );

    this.camera = new THREE.PerspectiveCamera(
      68,
      window.innerWidth / window.innerHeight,
      0.1,
      140,
    );
    this.camera.position.set(0, 10, 10);

    // Kayıtlı oda ölçüleri, nesneler yerleştirilmeden ÖNCE uygulanmalı
    applyStoredWorldSizes();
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
    this.scene.add(this.player.group);
    this.player.setObstacles(this.obstacles);
    this.player.setLadders(this.roomBuilder.roomLadders);

    this.items = new ItemSystem(
      this.scene,
      this.camera,
      this.player,
      this.world,
    );
    const death = createDeathSystem({
      scene: this.scene,
      world: this.world,
      player: this.player,
      items: this.items,
      cue: (name, rate) => this.sound.cue(name, rate),
    });
    this.roomState = {
      roomId: 0,
      noise: 0,
      impact: false,
      position: this.player.group.position,
      yaw: this.player.yaw,
      cue: (name, rate) => this.sound.cue(name, rate),
      locate: (name, gain, pan, rate) =>
        name === "pulse" ? this.sound.beacon(gain, pan, rate) : this.sound.beaconFlee(pan, gain),
      act: (name) => this.player.act(name),
      device: (name, gain, pan) => this.sound.device(name, gain, pan),
      station: (x, z, faceX, faceZ, time) => this.player.useStation(x, z, faceX, faceZ, time),
      aim: () => this.player.aimRay(),
      face: (x, z) => this.player.faceTowards(x, z),
      mechanical: (name) => this.sound.mechanical(name),
      die: () => death.die(),
    };
    this.player.onDeath = () => death.die();
    this.mechanics = [
      createLockSystem({
        scene: this.scene,
        world: this.world,
        player: this.player,
        items: this.items,
        cue: (name) => {
          this.sound.cue(name);
          this.player.act(name === "fail" ? "deny" : "cheer");
        },
      }),
      death,
    ];
    this.prompts = new PromptView(this.camera);
    this.hud = new Hud();
    this.gui = new GuiPanel(this, this.roomBuilder);

    this.setupLights();
    this.bindEvents();
    this.resume();
    this.loop = this.loop.bind(this);
  }

  start(): void {
    cancelAnimationFrame(this.frameId);
    this.clock.start();
    this.loop();
  }

  private moodK = 0;
  private mood: RoomMood | null = null;

  /** Odanın havası: ışıklar ve sis oyuncu girince yumuşakça değişir, çıkınca geri döner */
  private applyMood(dt: number): void {
    const next = this.roomBuilder.mood(this.player.currentRoomId);
    if (next) this.mood = next;
    const mood = this.mood;
    if (!mood) return;
    this.moodK = THREE.MathUtils.damp(this.moodK, next ? 1 : 0, 2.5, dt);
    if (!next && this.moodK < 0.005) {
      this.moodK = 0;
      this.mood = null;
    }
    const scale = (name: string, base: number, to: number): void => {
      const light = this.scene.getObjectByName(name) as THREE.Light | undefined;
      if (light) light.intensity = base * THREE.MathUtils.lerp(1, to, this.moodK);
    };
    const w = CONFIG.world;
    scale("ambient-light", w.ambientIntensity, mood.ambient);
    scale("hemi-light", w.hemiIntensity, mood.ambient);
    scale("sun-light", w.sunIntensity, mood.sun);
    scale("fill-light", 0.35, mood.sun);
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.set(w.background).lerp(new THREE.Color(mood.fog), this.moodK);
    (this.scene.background as THREE.Color).copy(fog.color);
    fog.density = w.fogDensity * THREE.MathUtils.lerp(1, mood.fogScale, this.moodK);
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
    sun.position.set(22, 34, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const d = 42;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 100;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight("#8fb3ff", 0.35);
    fill.name = "fill-light";
    fill.position.set(-18, 16, -20);
    this.scene.add(fill);
  }

  private bindEvents(): void {
    window.addEventListener("pagehide", () => this.save());
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  /**
   * Yüklemede oyuncu merkezde doğar. Kapanda ya da imha odasında sayfayı
   * yenilemek kaçış olmasın diye bu durum ölüm sayılır.
   */
  private resume(): void {
    /* Tehlike odaları modülü eklendiğinde buraya bağlanır */
    game.room = this.player.currentRoomId;
  }

  private save(): void {
    if (this.items.busy) return;
    game.room = this.player.currentRoomId;
    saveGame();
  }

  private updateFps(): void {
    this.fpsEl.style.display = CONFIG.debug.showFps ? "" : "none";
    this.fpsFrames++;
    const now = performance.now();
    const elapsed = now - this.fpsSince;
    if (elapsed < 500) return;
    const fps = (this.fpsFrames * 1000) / elapsed;
    this.fpsEl.textContent = `${Math.round(fps)} FPS  ${(1000 / fps).toFixed(1)} ms  ${this.renderer.info.render.calls} çizim`;
    this.fpsFrames = 0;
    this.fpsSince = now;
  }

  private loop(): void {
    this.frameId = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const list = this.obstacles;
    list.length = 0;
    for (const b of this.roomBuilder.roomObstacles) list.push(b);
    for (const m of this.mechanics) {
      const boxes = m.update?.(dt);
      if (boxes) for (const b of boxes) list.push(b);
    }
    this.player.update(dt);
    const room = this.roomState;
    room.roomId = this.player.currentRoomId;
    room.noise = this.player.noise.level;
    room.impact = this.player.noise.impact;
    room.yaw = this.player.yaw;
    this.roomBuilder.update(
      dt,
      {
        active: this.player.uvEnabled,
        origin: this.player.uvOrigin,
        direction: this.player.uvDirection,
      },
      room,
    );
    this.items.update(this.clock.elapsedTime);
    this.applyMood(dt);
    this.prompts.update(
      [this.items.prompt(), ...this.mechanics.map((m) => m.prompt?.() ?? null), this.roomBuilder.doorPrompt()],
      this.player.group.position,
    );
    this.sound.update(
      this.player.audioMotion,
      this.world.rooms[this.player.currentRoomId],
    );
    this.hud.update(this.player.currentRoomId, this.world, this.player.mode);
    this.renderer.render(this.scene, this.camera);
    this.saveTimer += dt;
    if (this.saveTimer >= 1) {
      this.saveTimer = 0;
      this.save();
    }
    this.updateFps();
  }
}