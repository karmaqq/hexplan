import * as THREE from 'three';
import { CONFIG, game, saveGame } from '../Core/World';
import { setChestOpen } from '../UI/Hud';
import { CHARACTER_ITEMS, persistSetting } from '../UI/Menu';
import { createDome } from '../Rooms/Room19';
import type { PlayerController } from '../Player/PlayerController';
import type { SoundSystem } from '../Core/SoundSystem';

const DROP_HEIGHT = 22;
const SEAL_TIME = 0.56;
const FALL_TIME = 2.45;
const SETTLE_TIME = 1.22;
const SHIFT = 0.2;
const RADIUS = 0.82;
const TOP = 2.33;
const BRAKE_AT = 0.81;

type Phase = 'select' | 'seal' | 'fall' | 'settle';

export class Intro {
  private phaseName: Phase = 'select';
  private t = 0;
  private done = false;
  private readonly tube = new THREE.Group();
  private readonly doors: THREE.Group[] = [];
  private readonly pad: THREE.Group;
  private readonly ceilings: Array<{ node: THREE.Object3D; x: number; y: number }> = [];
  private readonly sky = createDome(120);
  private readonly travelLights: THREE.LineSegments;
  private readonly travelMat: THREE.LineBasicMaterial;
  private spin = 0;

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
    const glass = new THREE.MeshBasicMaterial({
      color: '#a8ecff', transparent: true, opacity: 0.11,
      side: THREE.DoubleSide, depthWrite: false, fog: false,
    });
    const metal = new THREE.MeshBasicMaterial({ color: '#244861', fog: false });
    const trim = new THREE.MeshBasicMaterial({ color: '#68ddf5', fog: false });
    const add = (parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, y: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = y;
      parent.add(mesh);
      return mesh;
    };
    this.pad = new THREE.Group();
    this.tube.add(this.pad);
    add(this.pad, new THREE.CylinderGeometry(RADIUS, RADIUS * 0.93, 0.16, 40), metal, -0.08);
    add(this.pad, new THREE.TorusGeometry(RADIUS, 0.022, 8, 40).rotateX(Math.PI / 2), trim, -0.03);
    add(this.tube, new THREE.CylinderGeometry(RADIUS * 0.8, RADIUS, 0.16, 40), metal, TOP + 0.08);
    for (let i = 0; i < 2; i++) {
      const door = new THREE.Group();
      const angle = i * Math.PI;
      add(door, new THREE.CylinderGeometry(RADIUS, RADIUS, TOP, 32, 1, true, angle, Math.PI), glass, TOP / 2);
      for (const y of [0.12, TOP - 0.1]) {
        const rim = new THREE.TorusGeometry(RADIUS, 0.027, 7, 24, Math.PI).rotateX(Math.PI / 2);
        rim.rotateY(angle + Math.PI / 2);
        add(door, rim, trim, y);
      }
      for (const z of [-RADIUS, RADIUS]) {
        const seam = add(door, new THREE.BoxGeometry(0.035, TOP - 0.16, 0.038), metal, TOP / 2);
        seam.position.z = z;
      }
      this.doors.push(door);
      this.tube.add(door);
    }
    this.tube.rotation.y = this.yaw;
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
      const y = (i % 17) * 1.38;
      lines.push(x, y, z, x, y + 0.7 + (i % 4) * 0.22, z);
    }
    const lineGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    this.travelMat = new THREE.LineBasicMaterial({ color: '#a0e4ff', transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.travelLights = new THREE.LineSegments(lineGeo, this.travelMat);
    scene.add(this.tube, this.sky.mesh, this.travelLights);
    scene.getObjectByName('room-0')?.traverse(node => {
      if (node.userData.ceiling) this.ceilings.push({ node, x: node.position.x, y: node.position.y });
    });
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

  private openShell(amount: number): void {
    this.doors.forEach((door, i) => {
      door.position.x = (i === 0 ? 1 : -1) * amount * 0.69;
    });
  }

  private openRoof(amount: number): void {
    for (const { node, x, y } of this.ceilings) {
      node.position.x = x + (CONFIG.world.hexRadius * 1.24) * amount;
      node.position.y = y + 0.2 * amount;
    }
  }

  update(dt: number): void {
    if (this.done) return;
    this.t += dt;
    this.sky.uniforms.time.value += dt;
    if (this.phaseName === 'settle') return this.settle();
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
      this.openRoof(k);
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
      az = mix(0.44, Math.PI, ease(k));
      dist = mix(4.04, 3.32, ease(k)) + speed * 0.14;
      lift = mix(2.25, 1.72, ease(k));
      lookHeight -= speed * 0.32;
      shift = 0;
      this.travelMat.opacity = speed * 0.16;
      this.player.body.rotation.x = -0.11 * speed;
      this.sound.breeze(speed);
    }
    this.player.group.position.copy(this.center).setY(height);
    this.tube.position.y = height;
    this.player.group.rotation.y = this.yaw + this.spin;
    this.player.yaw = this.yaw;
    this.player.pitch = this.pitch;

    const a = this.yaw + az;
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
      this.next('settle');
    }
  }

  private settle(): void {
    const k = Math.min(1, this.t / SETTLE_TIME);
    this.openShell(THREE.MathUtils.smoothstep(k, 0, 0.31));
    this.tube.position.y = (CONFIG.world.wallHeight + 4) * THREE.MathUtils.smoothstep(k, 0.24, 0.96);
    this.pad.position.y = -(CONFIG.world.wallHeight + 4) * THREE.MathUtils.smoothstep(k, 0.24, 0.96);
    this.openRoof(1 - THREE.MathUtils.smoothstep(k, 0.8, 1));
    this.player.group.position.copy(this.center).setY(0);
    this.player.group.rotation.y = this.yaw;
    this.player.yaw = this.yaw;
    this.player.pitch = this.pitch;
    this.player.poseCamera();
    const ease = THREE.MathUtils.smootherstep(k, 0.13, 1);
    this.camera.position.lerp(this.from, 1 - ease);
    this.camera.quaternion.slerp(this.turn, 1 - ease);
    if (k >= 1) this.finish();
  }

  private finish(): void {
    this.done = true;
    this.player.cine = false;
    game.introDone = true;
    saveGame();
    document.body.classList.remove('cinematic');
    this.openRoof(0);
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
