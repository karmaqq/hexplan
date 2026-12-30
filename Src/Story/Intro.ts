import { buildCapsule, CAPSULE_HATCH_YAW, capsuleExitOffset } from './Capsule';
import * as THREE from 'three';
import { CONFIG, DEFAULT_CONFIG, game, LAMP_STAND, lampStandOffset, saveGame } from '../Core/World';
import { setChestOpen } from '../UI/Hud';
import { CHARACTER_ITEMS, persistSetting } from '../UI/Menu';
import { createDome } from '../Rooms/Room19';
import type { PlayerController } from '../Player/PlayerController';
import type { SoundSystem } from '../Core/SoundSystem';

const DROP_HEIGHT = 170;
const SEAL_TIME = 0.56;
const FALL_TIME = 5.2;
const SETTLE_TIME = 4.8;
const SHIFT = 0.2;
const BRAKE_AT = 0.81;

type Phase = 'select' | 'seal' | 'fall' | 'settle';

export class Intro {
  private phaseName: Phase = 'select';
  private t = 0;
  private done = false;
  private readonly tube = new THREE.Group();
  private readonly openShell: (amount: number) => void;
  private readonly sky = createDome(120);
  private readonly travelLights: THREE.LineSegments;
  private readonly travelMat: THREE.LineBasicMaterial;
  private spin = 0;
  private readonly returning: boolean;
  private readonly line = document.createElement("div");

  private readonly screen = document.createElement('div');
  private readonly center = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly exit = capsuleExitOffset();
  private readonly stand = new THREE.Vector3();
  private readonly targetYaw: number;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly sound: SoundSystem,
    arrival?: THREE.PerspectiveCamera,
  ) {
    const origin = player.world.rooms[0].center;
    this.center.set(origin.x, 0, origin.z);
    const stand = lampStandOffset(player.world.radius);
    this.stand.set(origin.x + stand.x, LAMP_STAND.height + 0.35, origin.z + stand.z);
    const angle = Math.atan2(stand.x - this.exit.x, stand.z - this.exit.z);
    const turn = angle - CAPSULE_HATCH_YAW;
    this.targetYaw = CAPSULE_HATCH_YAW + Math.atan2(Math.sin(turn), Math.cos(turn));
    this.openShell = buildCapsule(this.tube).open;
    this.tube.rotation.y = CAPSULE_HATCH_YAW;
    this.openShell(1);
    this.tube.position.copy(this.center).setY(DROP_HEIGHT);
    this.sky.mesh.position.copy(this.center);
    this.sky.mesh.visible = true;
    const lines: number[] = [];
    for (let i = 0; i < 38; i++) {
      const angle = i * 2.39996;
      const radius = 1.8 + (i % 8) * 0.37;
      const x = this.center.x + Math.sin(angle) * radius;
      const z = this.center.z + Math.cos(angle) * radius;
      const y = (i % 17) * DROP_HEIGHT / 17;
      lines.push(x, y, z, x, y + 0.7 + (i % 4) * 0.22, z);
    }
    const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.travelMat = new THREE.LineBasicMaterial({ color: '#a0e4ff', transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.travelLights = new THREE.LineSegments(lineGeo, this.travelMat);
    scene.add(this.tube, this.sky.mesh, this.travelLights);
    player.cine = true;
    this.returning = !!arrival;
    if (arrival) {
      this.from.copy(arrival.position);
      this.turn.copy(arrival.quaternion);
      this.tube.position.y = 0;
      this.openShell(1);
      this.next('settle');
    } else {
      this.buildScreen();
      setChestOpen(true);
    }
    document.body.classList.add('cinematic');
  }

  get phase(): 'fly' | 'sit' | null {
    return this.done ? null : 'fly';
  }

  private buildScreen(): void {
    this.screen.className = 'start-screen';
    const panel = document.createElement('div');
    panel.className = 'start-panel';
    panel.innerHTML = '<h1>HEXPLAN</h1>';
    for (const item of CHARACTER_ITEMS) {
      const label = document.createElement('label');
      label.textContent = item.label;
      const row = document.createElement('div');
      if (item.type === 'text') {
        const input = document.createElement('input');
        input.maxLength = item.max;
        input.value = CONFIG.player.name;
        input.oninput = () => {
          CONFIG.player.name = input.value;
          persistSetting(item.path);
          this.player.refreshAppearance();
        };
        row.append(input);
      } else if (item.type === 'swatch') {
        const key = item.path.split('.')[1] as 'bodyColor' | 'accentColor' | 'visorColor';
        for (const color of item.colors) {
          const swatch = document.createElement('button');
          swatch.className = 'start-swatch';
          swatch.style.background = color.value;
          swatch.title = color.label;
          swatch.classList.toggle('on', CONFIG.player[key] === color.value);
          swatch.onclick = () => {
            CONFIG.player[key] = color.value;
            persistSetting(item.path);
            this.player.recolor();
            row.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === swatch));
          };
          row.append(swatch);
        }
      }
      panel.append(label, row);
    }
    const start = document.createElement('button');
    start.className = 'start-button';
    start.textContent = 'BAŞLA';
    start.onclick = () => this.begin();
    panel.append(start);
    this.screen.append(panel);
    let drag = false;
    this.screen.onpointerdown = (e) => {
      drag = e.target === this.screen;
      if (drag) this.screen.setPointerCapture(e.pointerId);
    };
    this.screen.onpointerup = () => (drag = false);
    this.screen.onpointermove = (e) => {
      if (drag) this.spin += e.movementX * 0.012;
    };
    document.getElementById('app')?.append(this.screen);
  }

  private begin(): void {
    if (this.phaseName !== 'select') return;
    this.screen.classList.add('leaving');
    window.setTimeout(() => this.screen.remove(), SEAL_TIME * 1000);
    setChestOpen(false);
    this.spin = Math.atan2(Math.sin(this.spin), Math.cos(this.spin));
    this.sound.device('lever', 0.55);
    this.next('seal');
  }

  private next(phase: Phase): void {
    this.phaseName = phase;
    this.t = 0;
  }

  update(dt: number): void {
    if (this.done) return;
    this.t += dt;
    this.sky.uniforms.time.value += dt;
    if (this.phaseName === 'settle') return this.settle(dt);
    const ease = (k: number) => THREE.MathUtils.smootherstep(k, 0, 1);
    const mix = THREE.MathUtils.lerp;
    let shift = SHIFT;
    let az = 0;
    let dist = 3.18;
    let lift = 1.27;
    let height = DROP_HEIGHT;
    let lookHeight = 0.95;

    if (this.phaseName === 'seal') {
      const k = ease(this.t / SEAL_TIME);
      this.openShell(1 - k);
      shift *= 1 - k;
      this.spin *= Math.exp(-dt * 7);
      az = 0.44 * k;
      dist = mix(3.18, 4.04, k);
      lift = mix(1.27, 2.25, k);
      if (this.t >= SEAL_TIME) {
        const extra = this.t - SEAL_TIME;
        this.sound.device('hiss', 0.55);
        this.next('fall');
        this.t = extra;
      }
    }
    if (this.phaseName === 'fall') {
      const k = Math.min(1, this.t / FALL_TIME);
      const drop = k < BRAKE_AT ? k * k / BRAKE_AT : 1 - (1 - k) ** 2 / (1 - BRAKE_AT);
      const speed = Math.min(k / BRAKE_AT, (1 - k) / (1 - BRAKE_AT));
      height = DROP_HEIGHT * (1 - drop);
      az = mix(0.44, 0, ease(Math.max(0, (k - 0.58) / 0.42)));
      dist = mix(4.04, 3.32, ease(k)) + speed * 0.14;
      lift = mix(2.25, 1.72, ease(k));
      const through = 1 - THREE.MathUtils.smoothstep(Math.abs(height + lift - CONFIG.world.wallHeight - 0.25), 0.65, 3.4);
      dist = mix(dist, 1.15, through);
      lookHeight += through * 0.42;
      lookHeight -= speed * 0.32;
      shift = 0;
      this.travelMat.opacity = speed * 0.16;
      this.player.body.rotation.x = -0.11 * speed;
      this.sound.breeze(speed);
    }
    this.player.group.position.copy(this.center).setY(height);
    this.tube.position.y = height;
    this.sky.mesh.position.y = height;
    this.player.group.rotation.y = CAPSULE_HATCH_YAW + this.spin;
    this.player.yaw = CAPSULE_HATCH_YAW;
    this.player.pitch = 0;

    const a = CAPSULE_HATCH_YAW + az;
    this.camera.position.set(this.center.x + Math.sin(a) * dist, height + lift, this.center.z + Math.cos(a) * dist);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.center.x, height + lookHeight, this.center.z);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (shift > 0.001 && w > h) this.camera.setViewOffset(w, h, w * shift, 0, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();

    if (this.phaseName === 'fall' && this.t >= FALL_TIME) {
      this.sound.breeze(0);
      this.sound.land(4, 'floor', true);
      this.from.copy(this.camera.position);
      this.turn.copy(this.camera.quaternion);
      this.sound.device('hiss', 0.7);
      this.next('settle');
    }
  }

  private settle(dt: number): void {
    const ease = THREE.MathUtils.smootherstep;
    const passing = ease(this.t, 0.75, 2.02);
    const hatch = this.returning ? 1 : ease(this.t, 0.04, 0.68);
    this.openShell(hatch);
    this.tube.position.y = (CONFIG.world.wallHeight + 6) * ease(this.t, 2.65, 4.24);
    const position = this.player.group.position;
    position.set(this.center.x + this.exit.x * passing, 0, this.center.z + this.exit.z * passing);

    const turned = ease(this.t, 1.83, 3.25);
    const yaw = THREE.MathUtils.lerp(CAPSULE_HATCH_YAW, this.returning ? CAPSULE_HATCH_YAW : this.targetYaw, turned);
    this.player.group.rotation.y = yaw;
    this.player.yaw = yaw;
    this.player.pitch = Math.atan2(this.stand.y - CONFIG.player.cameraHeight,
      Math.hypot(this.stand.x - position.x, this.stand.z - position.z)) * (this.returning ? 0 : turned);
    const step = (this.t - 0.75) / (2.02 - 0.75);
    this.player.cinematicStride(dt, step > 0 && step < 1 ? 2 * Math.sin(step * Math.PI) : 0);

    if (this.t > 2.94 && !this.line.isConnected) {
      this.line.textContent = (CONFIG.player.name.trim() || DEFAULT_CONFIG.player.name) + ': Burası tanıdık geldi.';
      this.line.style.cssText = 'position:absolute;left:50%;bottom:13%;transform:translateX(-50%);background:#081425df;border-radius:10px;padding:10px 20px;font:600 clamp(16px,2vw,24px) system-ui;color:white;text-align:center;pointer-events:none;z-index:40;width:max-content;max-width:85%';
      this.line.setAttribute('role', 'status');
      document.getElementById('app')?.append(this.line);
    }

    this.player.poseCamera();
    const handoff = ease(this.t, this.returning ? 2.3 : 0.86, 4.4);
    this.camera.position.lerp(this.from, 1 - handoff);
    this.camera.quaternion.slerp(this.turn, 1 - handoff);
    if (handoff < 0.77) this.player.body.visible = true;
    if (this.t >= SETTLE_TIME) this.finish();
  }

  private finish(): void {
    this.line.remove();
    this.done = true;
    this.player.cine = false;
    this.player.releaseKeys();
    game.introDone = true;
    saveGame();
    document.body.classList.remove('cinematic');
    this.scene.remove(this.tube, this.sky.mesh, this.travelLights);
    this.travelLights.geometry.dispose();
    this.travelMat.dispose();
    this.tube.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.sky.dispose();
  }
}
