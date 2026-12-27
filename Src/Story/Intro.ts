import * as THREE from 'three';
import { CONFIG, game, saveGame } from '../Core/World';
import { cursorMode } from '../UI/Hud';
import { DUCT_RADIUS } from '../Rooms/RoomBuilder';
import type { PlayerController } from '../Player/PlayerController';
import type { SoundSystem } from '../Core/SoundSystem';

const WAKE_TIME = 2.6;
const PAN_TIME = 3.6;
const RIDE_TIME = 8;
const SETTLE_TIME = 1;
const STAND_TIME = 1.3;
const FALL_GRAVITY = 14;
const TURNS = 2;
const CHASE = 4.2;
const FAR = 500;
const UP = new THREE.Vector3(0, 1, 0);

type Phase = 'wait' | 'wake' | 'pan' | 'ride' | 'fall' | 'settle' | 'sit' | 'stand';

export class Intro {
  private phaseName: Phase = 'wait';
  private t = 0;
  private sitTime = 0;
  private done = false;
  private readonly duct = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly length: number;
  private readonly veil = document.createElement('div');
  private readonly hint = document.createElement('div');
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly fromPos = new THREE.Vector3();
  private readonly fromTurn = new THREE.Quaternion();
  private readonly center = new THREE.Vector3();
  private readonly far: number;
  private readonly fog: number;
  private readonly yaw: number;
  private readonly pitch: number;
  private velocity = 0;
  private landed = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly sound: SoundSystem,
  ) {
    this.center.copy(player.group.position);
    this.yaw = player.yaw;
    this.pitch = player.pitch;
    this.far = camera.far;
    this.fog = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0;
    this.curve = this.route();
    this.length = this.curve.getLength();
    this.build();
    this.veil.className = 'intro-veil';
    this.hint.className = 'intro-hint';
    this.hint.textContent = 'Uyanmak için tıkla';
    document.getElementById('app')?.append(this.veil, this.hint);
    document.body.classList.add('cinematic');
    this.veil.style.opacity = '0.82';
    player.cine = true;
    player.sit = 1;
    player.daze = 0.4;
    window.addEventListener('mousedown', this.begin);
  }

  get phase(): 'fly' | 'sit' | null {
    if (this.done) return null;
    return this.phaseName === 'sit' || this.phaseName === 'stand' ? 'sit' : 'fly';
  }

  update(dt: number): void {
    if (this.done) return;
    this.t += dt;
    switch (this.phaseName) {
      case 'wait':
        this.ride(0, 0);
        break;
      case 'wake':
        this.wake();
        break;
      case 'pan':
        this.pan(dt);
        break;
      case 'ride':
        this.flight(dt);
        break;
      case 'fall':
        this.fall(dt);
        break;
      case 'settle':
        this.settle();
        break;
      case 'sit':
        this.sitting(dt);
        break;
      case 'stand':
        this.stand();
        break;
    }
  }

  private readonly begin = (): void => {
    if (this.phaseName !== 'wait' || cursorMode() !== 'play') return;
    window.removeEventListener('mousedown', this.begin);
    this.hint.remove();
    this.next('wake');
  };

  private next(phase: Phase): void {
    this.phaseName = phase;
    this.t = 0;
  }

  private route(): THREE.CatmullRomCurve3 {
    const at = (x: number, y: number, z: number) => new THREE.Vector3(this.center.x + x, y, this.center.z + z);
    const points: THREE.Vector3[] = [];
    const steps = TURNS * 8;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const radius = THREE.MathUtils.lerp(44, 9, k);
      const angle = k * TURNS * Math.PI * 2;
      points.push(at(Math.cos(angle) * radius, THREE.MathUtils.lerp(46, 17, k), Math.sin(angle) * radius));
    }
    const top = CONFIG.world.wallHeight;
    points.push(at(3, 15.5, 3.5), at(0, 12.5, 0.6), at(0, top + 3.5, 0), at(0, top + 0.4, 0));
    return new THREE.CatmullRomCurve3(points);
  }

  private build(): void {
    const skin = new THREE.MeshBasicMaterial({ color: '#6fdcff', transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false });
    const rib = new THREE.MeshBasicMaterial({ color: '#7ee7ff', transparent: true, opacity: 0.75 });
    const tube = new THREE.TubeGeometry(this.curve, 420, DUCT_RADIUS, 20);
    const hoop = new THREE.TorusGeometry(DUCT_RADIUS, 0.05, 6, 32);
    this.geometries.push(tube, hoop);
    this.materials.push(skin, rib);
    this.duct.add(new THREE.Mesh(tube, skin));
    const count = Math.floor(this.length / 3);
    const forward = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const ring = new THREE.Mesh(hoop, rib);
      ring.position.copy(this.curve.getPointAt(u));
      ring.quaternion.setFromUnitVectors(forward, this.curve.getTangentAt(u));
      this.duct.add(ring);
    }
    this.scene.add(this.duct);
  }

  private haze(amount: number): void {
    if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = this.fog * amount;
    const far = amount < 1 ? FAR : this.far;
    if (this.camera.far !== far) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
  }

  private place(at: THREE.Vector3, spinX: number, spinZ: number): void {
    const body = this.player.body;
    const half = CONFIG.player.height * 0.4;
    body.rotation.set(spinX, 0, spinZ);
    body.position.set(0, half, 0).sub(new THREE.Vector3(0, half, 0).applyEuler(body.rotation));
    this.player.group.position.set(at.x, at.y - half, at.z);
  }

  private chase(u: number, back: number): { eye: THREE.Vector3; target: THREE.Vector3 } {
    const target = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u);
    const behind = u * this.length - back;
    const eye = behind >= 0
      ? this.curve.getPointAt(behind / this.length)
      : this.curve.getPointAt(0).addScaledVector(this.curve.getTangentAt(0), behind);
    this.up.addScaledVector(tangent, -this.up.dot(tangent));
    if (this.up.lengthSq() < 1e-4) this.up.set(1, 0, 0);
    this.up.normalize();
    eye.addScaledVector(this.up, 0.45);
    return { eye, target };
  }

  private ride(u: number, spin: number): void {
    const { eye, target } = this.chase(u, CHASE);
    this.haze(0.15);
    this.place(target, spin * 1.7, spin);
    this.camera.position.copy(eye);
    this.camera.up.copy(this.up).applyAxisAngle(this.curve.getTangentAt(u), Math.sin(spin * 0.35) * 0.5);
    this.camera.lookAt(target);
  }

  private wake(): void {
    this.ride(0, Math.sin(this.t * 2) * 0.08);
    this.player.daze = 0.4 + Math.sin(this.t * 3) * 0.2;
    const blink = this.t < 1.3 ? Math.abs(Math.sin(this.t * 4.2)) * 0.5 : 0;
    this.veil.style.opacity = String(Math.max(blink, 1 - this.t / 1.6));
    if (this.t >= WAKE_TIME) {
      this.fromPos.copy(this.camera.position);
      this.fromTurn.copy(this.camera.quaternion);
      this.veil.style.opacity = '0';
      this.sound.mechanical('doorOpen');
      this.next('pan');
    }
  }

  private pan(dt: number): void {
    const k = this.t / PAN_TIME;
    const start = this.curve.getPointAt(0);
    const out = THREE.MathUtils.smootherstep(Math.min(1, k * 1.8), 0, 1);
    const back = THREE.MathUtils.smootherstep(Math.max(0, k * 2.2 - 1.2), 0, 1);
    const high = new THREE.Vector3(this.center.x + 20 - k * 30, 125, this.center.z + 95);
    this.haze(0.15);
    this.place(start, 0, 0);
    this.camera.up.copy(UP);
    this.camera.position.copy(high);
    this.camera.lookAt(this.center);
    const turn = this.camera.quaternion.clone();
    this.camera.position.lerpVectors(this.fromPos, high, out);
    this.camera.quaternion.slerpQuaternions(this.fromTurn, turn, out);
    if (back > 0) {
      this.up.copy(UP);
      const { eye, target } = this.chase(0, CHASE);
      const pos = this.camera.position.clone();
      const from = this.camera.quaternion.clone();
      this.camera.position.copy(eye);
      this.camera.lookAt(target);
      const to = this.camera.quaternion.clone();
      this.camera.position.lerpVectors(pos, eye, back);
      this.camera.quaternion.slerpQuaternions(from, to, back);
    }
    this.sound.breeze(0.2 * dt * 60);
    if (this.t >= PAN_TIME) {
      this.up.copy(UP);
      this.next('ride');
    }
  }

  private flight(dt: number): void {
    const k = Math.min(1, this.t / RIDE_TIME);
    const u = 0.35 * k + 0.65 * k * k;
    this.ride(u, this.t * (3 + k * 5));
    this.sound.breeze(Math.min(1, 0.3 + k));
    if (k < 1) return;
    this.sound.breeze(0);
    this.haze(1);
    this.duct.visible = false;
    this.velocity = 6;
    this.landed = false;
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.camera.up.copy(UP);
    this.camera.position.copy(this.center).addScaledVector(forward, -5.5).setY(2.4);
    this.player.group.rotation.y = this.yaw;
    this.player.group.position.set(this.center.x, CONFIG.world.wallHeight, this.center.z);
    this.player.body.position.set(0, 0, 0);
    this.player.body.rotation.set(0, 0, 0);
    this.sound.mechanical('doorClose');
    this.next('fall');
    this.fall(dt);
  }

  private fall(dt: number): void {
    const at = this.player.group.position;
    this.velocity += FALL_GRAVITY * dt;
    at.y = Math.max(0, at.y - this.velocity * dt);
    const air = at.y / CONFIG.world.wallHeight;
    this.player.body.rotation.set(-0.5 * air, 0, Math.sin(this.t * 14) * 0.18 * air);
    this.camera.lookAt(at.x, at.y + 0.7, at.z);
    if (at.y > 0) return;
    this.player.body.rotation.set(0, 0, 0);
    if (!this.landed) {
      this.landed = true;
      this.player.daze = 1;
      this.sound.land(11, 'floor', true);
      this.sound.bodyFall();
    }
    this.fromPos.copy(this.camera.position);
    this.fromTurn.copy(this.camera.quaternion);
    this.next('settle');
  }

  private settle(): void {
    const k = Math.min(1, this.t / SETTLE_TIME);
    const hop = k < 0.4 ? Math.sin((k / 0.4) * Math.PI) * 0.16 : 0;
    this.player.group.position.set(this.center.x, hop, this.center.z);
    this.player.yaw = this.yaw;
    this.player.pitch = this.pitch;
    this.player.poseCamera();
    const to = this.camera.position.clone();
    const turn = this.camera.quaternion.clone();
    const ease = THREE.MathUtils.smootherstep(k, 0, 1);
    this.camera.position.lerpVectors(this.fromPos, to, ease);
    this.camera.quaternion.slerpQuaternions(this.fromTurn, turn, ease);
    const shake = (1 - Math.min(1, k * 3)) * 0.12;
    this.camera.position.y += Math.sin(this.t * 60) * shake;
    if (k < 1) return;
    this.player.cine = false;
    this.sitTime = 0;
    document.body.classList.remove('cinematic');
    this.next('sit');
  }

  private sitting(dt: number): void {
    this.sitTime += dt;
    this.player.daze = Math.max(0.2, 1 - this.sitTime * 0.25);
    const looked = game.lessons.includes('look') || (!CONFIG.ui.showHelp && this.sitTime > 4);
    if (!looked || this.sitTime < 1.5) return;
    this.sound.getUp(STAND_TIME);
    this.next('stand');
  }

  private stand(): void {
    const k = Math.min(1, this.t / STAND_TIME);
    this.player.sit = 1 - THREE.MathUtils.smoothstep(k, 0, 1);
    this.player.daze = 0.2 * (1 - k);
    if (k < 1) return;
    this.player.sit = 0;
    this.finish();
  }

  private finish(): void {
    this.done = true;
    game.introDone = true;
    saveGame();
    this.scene.remove(this.duct);
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.veil.remove();
  }
}
