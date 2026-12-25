import * as THREE from "three";
import {
  CONFIG,
  WORLD_BUILD_KEYS,
  axialToWorld,
  buildWorldState,
  type WorldState,
} from "./world";
import { RoomBuilder } from "../world/RoomBuilder";
import { PlayerController } from "../player/PlayerController";
import { Hud, GuiPanel, applyStoredWorldSizes } from "../ui/interface";
import { PauseMenu } from "../ui/pauseMenu";
import { applyStoredSettings, resetAllSettings } from "../ui/settings";
import { ItemSystem } from "../player/inventory";
import { PromptView } from "../ui/prompt";
import { createLockSystem } from "../mechanics/lockSystem";
import { createDeathSystem } from "../mechanics/deathSystem";
import { createElectricShock } from "../mechanics/electricShock";
import type { Mechanic } from "../mechanics/types";
import { SoundSystem } from "../audio/SoundSystem";
import type { Box, RoomPlayerState } from "../rooms/types";
import "../world/zones";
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
  readonly pause: PauseMenu;
  readonly sound = new SoundSystem();

  private readonly items: ItemSystem;
  private readonly mechanics: Mechanic[];
  private readonly prompts: PromptView;
  private readonly obstacles: Box[] = [];
  private readonly roomState: RoomPlayerState;
  /** Her karede yeniden doldurulan tek engel dizisi (yeni dizi üretilmez) */
  private readonly clock = new THREE.Clock();
  private frameId = 0;
  private fpsFrames = 0;
  private saveTimer = 0;
  private fpsSince = performance.now();
  /** ESC menüsü açıkken oyun durur; çizim ve geliştirici paneli çalışmaya devam eder */
  private paused = false;
  /** Duraklatmada geçen toplam süre: eşya animasyonları oyun saatiyle işler */
  private pausedTime = 0;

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
    const shock = createElectricShock(this.player, () => death.die(), () => this.sound.device("spark", 0.9));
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
      levitate: (height) => this.player.levitate(height),
      teleport: (roomId) => this.player.teleportToRoom(roomId),
      anomaly: (stage, level) => this.sound.anomaly(stage, level),
      push: (x, z) => this.player.push(x, z),
      electrocute: (time) => shock.start(time),
      fire: (level) => this.sound.fire(level),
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
      shock,
    ];
    this.prompts = new PromptView(this.camera);
    this.hud = new Hud();
    this.gui = new GuiPanel(this);

    this.setupLights();
    // Oyuncunun ESC menüsündeki seçimleri geliştirici paneli kaydının üstüne yazılır
    applyStoredSettings();
    this.applyConfig();
    this.pause = new PauseMenu(this);
    this.bindEvents();
    this.resume();
    this.loop = this.loop.bind(this);
  }

  start(): void {
    cancelAnimationFrame(this.frameId);
    this.clock.start();
    this.loop();
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /**
   * Duraklatma: benzetim, oyun saati ve ses durur; çizim sürer. Duraklatırken
   * oyun bir kez kaydedilir. Basılı tuşlar bırakılır, devam edince takılı kalmaz.
   */
  setPaused(on: boolean): void {
    if (this.paused === on) return;
    this.paused = on;
    this.sound.setPaused(on);
    this.player.releaseKeys();
    if (on) this.save();
  }

  /* ─────────────────── Ayarları uygulama ─────────────────── */

  /**
   * CONFIG'deki görüntü ve arayüz ayarlarını ekrana yansıtır: pozlama, çözünürlük, gölge,
   * görüş açısı, ışık, sis, tuş yardımı, nişan. Hafiftir (karakter modelini ve dünyayı kurmaz);
   * ESC menüsü, geliştirici paneli, sıfırlama ve açılış aynı yolu kullanır.
   */
  applyConfig(): void {
    const { render } = CONFIG;
    this.renderer.toneMappingExposure = render.exposure;
    const ratio = Math.min(window.devicePixelRatio, render.pixelRatioCap);
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
    if (this.renderer.shadowMap.enabled !== render.shadows) {
      this.renderer.shadowMap.enabled = render.shadows;
      // Gölge kipi değişince malzemeler yeniden derlenmeli
      this.scene.traverse((obj: THREE.Object3D) => {
        const material = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => (m.needsUpdate = true));
        else if (material) material.needsUpdate = true;
      });
    }
    this.camera.fov = CONFIG.player.fov;
    this.camera.updateProjectionMatrix();
    this.applyLights();
    this.applyBackground();
    const help = document.getElementById("help");
    if (help) help.style.display = CONFIG.ui.showHelp ? "" : "none";
    this.player.applyCrosshair();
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

  /** Dünyayı CONFIG'deki ölçü ve renklerle yeniden kurar; hex yarıçapı değiştiyse oyuncuyu başlangıca alır */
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
  }

  recenterPlayer(): void {
    const spawn = this.world.rooms[CONFIG.player.spawnRoom].center;
    this.player.group.position.set(spawn.x, 0, spawn.z);
  }

  /**
   * Tüm ayarları kod tabanındaki varsayılanlara döndürür (ESC menüsü ve geliştirici paneli ortak).
   * Kayıtlı ayarlar silinir; oyun ilerlemesi (kayıt, envanter, kapılar) korunur.
   */
  resetSettings(): void {
    const signature = (): string => JSON.stringify(WORLD_BUILD_KEYS.map((k) => CONFIG.world[k]));
    const before = signature();
    resetAllSettings();
    if (signature() !== before) this.rebuildWorld();
    this.applyConfig();
    this.player.refreshAppearance();
    this.gui.syncDisplay();
    this.pause.refresh();
  }

  /* ─────────────────── Kurulum ─────────────────── */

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
    this.fpsFrames++;
    const now = performance.now();
    const elapsed = now - this.fpsSince;
    if (elapsed < 500) return;
    const fps = (this.fpsFrames * 1000) / elapsed;
    this.hud.setStats(
      `${Math.round(fps)} FPS  ${(1000 / fps).toFixed(1)} ms  ${this.renderer.info.render.calls} çizim`,
    );
    this.fpsFrames = 0;
    this.fpsSince = now;
  }

  /** Bir karelik oyun benzetimi; duraklatılmışken çağrılmaz */
  private step(dt: number): void {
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
    this.items.update(this.clock.elapsedTime - this.pausedTime);
    this.prompts.update(
      [this.items.prompt(), ...this.mechanics.map((m) => m.prompt?.() ?? null), this.roomBuilder.doorPrompt()],
      this.player.group.position,
    );
    this.sound.update(
      this.player.audioMotion,
      this.world.rooms[this.player.currentRoomId],
    );
    this.saveTimer += dt;
    if (this.saveTimer >= 1) {
      this.saveTimer = 0;
      this.save();
    }
  }

  private loop(): void {
    this.frameId = requestAnimationFrame(this.loop);
    const delta = this.clock.getDelta();
    if (this.paused) {
      this.pausedTime += delta;
      // Geliştirici paneli kamerayı oynatırsa duraklatılmışken de görünsün
      if (CONFIG.debug.devPanel) this.player.refreshView();
    } else {
      this.step(Math.min(delta, 0.05));
    }
    this.hud.update(this.player.currentRoomId, this.world);
    this.renderer.render(this.scene, this.camera);
    this.updateFps();
  }
}
