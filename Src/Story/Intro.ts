import * as THREE from 'three';
import { CONFIG, game, saveGame } from '../Core/World';
import { setChestOpen } from '../UI/Hud';
import { CHARACTER_ITEMS, persistSetting } from '../UI/Menu';
import { createDome } from '../Rooms/Room19';
import type { PlayerController } from '../Player/PlayerController';
import type { SoundSystem } from '../Core/SoundSystem';

const DROP_HEIGHT = 16;
const CENTER_TIME = 1.3;
const SEAL_TIME = 2.8;
const VACUUM_TIME = 2.2;
const FALL_TIME = 3.6;
const SETTLE_TIME = 1.6;
const SHIFT = 0.2;
const RADIUS = 0.8;
const TOP = DROP_HEIGHT + 2.4;

type Phase = 'select' | 'center' | 'seal' | 'vacuum' | 'fall' | 'settle';

export class Intro {
  private phaseName: Phase = 'select';
  private t = 0;
  private done = false;
  private readonly tube = new THREE.Group();
  private readonly lid: THREE.Mesh;
  private readonly floor: THREE.Mesh;
  private readonly rings: THREE.Mesh[] = [];
  private readonly sky = createDome(40);
  private spin = 0;
  private fogBase = 0;
  private readonly light = new THREE.DirectionalLight('#dfefff', 2);
  private readonly screen = document.createElement('div');
  private readonly center = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private readonly yaw: number;
  private readonly pitch: number;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly sound: SoundSystem,
  ) {
    this.center.copy(player.group.position);
    this.yaw = player.yaw;
    this.pitch = player.pitch;
    const glass = new THREE.MeshBasicMaterial({ color: '#9fe8ff', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const metal = new THREE.MeshBasicMaterial({ color: '#5fd8ee', fog: false });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = y;
      this.tube.add(mesh);
      return mesh;
    };
    add(new THREE.CylinderGeometry(RADIUS, RADIUS, TOP - DROP_HEIGHT + 0.4, 32, 1, true), glass, (TOP + DROP_HEIGHT - 0.4) / 2);
    const hoop = new THREE.TorusGeometry(RADIUS, 0.04, 8, 40).rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) this.rings.push(add(hoop, metal, DROP_HEIGHT + i * 0.8));
    const disc = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.1, 32);
    this.lid = add(disc, metal, TOP + 1.2);
    this.floor = add(disc, glass, DROP_HEIGHT - 0.06);
    this.tube.position.set(this.center.x, 0, this.center.z);
    this.sky.mesh.position.set(this.center.x, 0, this.center.z);
    this.sky.mesh.visible = true;
    this.light.position.set(this.center.x + 3, DROP_HEIGHT + 6, this.center.z + 4);
    this.light.target = player.group;
    if (scene.fog instanceof THREE.FogExp2) this.fogBase = scene.fog.density;
    this.tube.position.y = 8;
    this.tube.visible = false;
    scene.add(this.tube, this.sky.mesh, this.light);
    scene.traverse((o) => { if (o instanceof THREE.Light && !o.layers.isEnabled(2)) o.layers.enable(1); });
    for (const o of [this.tube, this.sky.mesh, player.group]) o.traverse((c) => c.layers.enable(1));
    camera.layers.set(1);
    player.cine = true;
    this.buildScreen();
    setChestOpen(true);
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
          this.player.group.traverse((c) => c.layers.enable(1));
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
    window.setTimeout(() => this.screen.remove(), CENTER_TIME * 1000);
    setChestOpen(false);
    this.spin = Math.atan2(Math.sin(this.spin), Math.cos(this.spin));
    this.sound.device('lever', 0.6);
    this.next('center');
  }

  private next(phase: Phase): void {
    this.phaseName = phase;
    this.t = 0;
  }

  update(dt: number): void {
    if (this.done) return;
    this.t += dt;
    this.sky.uniforms.time.value += dt;
    if (this.phaseName === 'settle') return this.settle();
    const body = this.player.group.position;
    const ease = (k: number) => THREE.MathUtils.smootherstep(k, 0, 1);
    const mix = THREE.MathUtils.lerp;
    let shift = 0;
    let az = 0;
    let dist = 5;
    let lift = 1.3;
    let height = DROP_HEIGHT;

    if (this.phaseName === 'select') {
      shift = SHIFT;
    } else if (this.phaseName === 'center') {
      shift = SHIFT * (1 - ease(this.t / CENTER_TIME));
      if (this.t >= CENTER_TIME) {
        this.tube.visible = true;
        this.sound.mechanical('doorOpen');
        this.next('seal');
      }
    } else if (this.phaseName === 'seal') {
      const k = ease(this.t / SEAL_TIME);
      this.spin *= Math.exp(-dt * 4);
      this.tube.position.y = 8 * (1 - ease(this.t / (SEAL_TIME * 0.65)));
      this.lid.position.y = mix(TOP + 1.2, TOP, ease((this.t / SEAL_TIME - 0.65) / 0.3));
      az = 0.4 * k;
      dist = mix(5, 4.2, k);
      lift = mix(1.3, 3.6, k);
      if (this.t >= SEAL_TIME) {
        this.sound.device('breaker', 1);
        this.sound.device('hiss', 1);
        this.sound.vacuum(VACUUM_TIME);
        this.next('vacuum');
      }
    } else if (this.phaseName === 'vacuum') {
      const k = Math.min(1, this.t / VACUUM_TIME);
      this.rings.forEach((r, i) => r.scale.setScalar(1 + Math.max(0, Math.sin(this.t * (8 + k * 18) - i)) * 0.09 * k));
      az = mix(0.4, 0.9, ease(k));
      dist = mix(4.2, 3.8, ease(k));
      lift = mix(3.6, 3, ease(k));
      height += Math.sin(this.t * 40) * 0.012 * k;
      if (k >= 1) {
        this.floor.visible = false;
        this.camera.layers.set(0);
        this.sound.device('hatch', 1);
        this.next('fall');
      }
    }
    if (this.phaseName === 'fall') {
      const k = Math.min(1, this.t / FALL_TIME);
      height = DROP_HEIGHT * (1 - Math.pow(k, 1.8));
      az = mix(0.9, Math.PI, ease(k));
      lift = mix(3, 1.9, ease(k));
      const vent = Math.min(1, Math.abs(height + lift - CONFIG.world.wallHeight) / 4);
      dist = mix(0.9, mix(3.8, 4.5, k), ease(vent));
      this.light.intensity = 2 * (1 - k);
      if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = mix(0.07, this.fogBase, ease(k));
      this.player.body.rotation.set(-0.2 * Math.sin(k * Math.PI), 0, 0);
      this.sound.breeze(k);
    }
    body.set(this.center.x, height, this.center.z);
    this.player.group.rotation.y = this.yaw + this.spin;
    this.player.yaw = this.yaw;
    this.player.pitch = this.pitch;

    const a = this.yaw + az;
    this.camera.position.set(this.center.x + Math.sin(a) * dist, height + lift, this.center.z + Math.cos(a) * dist);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.center.x, height + 0.9, this.center.z);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (shift > 0.001 && w > h) this.camera.setViewOffset(w, h, w * shift, 0, w, h);
    else this.camera.clearViewOffset();

    if (this.phaseName === 'fall' && this.t >= FALL_TIME) {
      this.player.body.rotation.set(0, 0, 0);
      this.sound.breeze(0);
      this.sound.land(6, 'floor', true);
      this.from.copy(this.camera.position);
      this.turn.copy(this.camera.quaternion);
      this.next('settle');
    }
  }

  private settle(): void {
    const k = Math.min(1, this.t / SETTLE_TIME);
    this.player.group.position.set(this.center.x, 0, this.center.z);
    this.player.yaw = this.yaw;
    this.player.pitch = this.pitch;
    this.player.poseCamera();
    const to = this.camera.position.clone();
    const turn = this.camera.quaternion.clone();
    const ease = THREE.MathUtils.smootherstep(k, 0, 1);
    this.camera.position.lerpVectors(this.from, to, ease);
    this.camera.quaternion.slerpQuaternions(this.turn, turn, ease);
    if (k >= 1) this.finish();
  }

  private finish(): void {
    this.done = true;
    this.player.cine = false;
    game.introDone = true;
    saveGame();
    document.body.classList.remove('cinematic');
    this.scene.remove(this.tube, this.sky.mesh);
    this.light.intensity = 0;
    this.tube.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.sky.dispose();
  }
}
