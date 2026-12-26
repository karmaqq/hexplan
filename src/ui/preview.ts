import * as THREE from 'three';
import { CONFIG } from '../core/world';
import { CharacterModel } from '../player/character';
import { crosshairShape } from './crosshair';

function div(className: string): HTMLDivElement {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

export class NameBar {
  readonly root = div('pv-name');

  refresh(): void {
    this.root.textContent = CONFIG.player.name;
  }
}

export class CrosshairPreview {
  readonly root = div('pv-cross');
  private readonly mark = div('pv-mark');

  constructor() {
    this.root.append(this.mark);
  }

  refresh(): void {
    Object.assign(this.mark.style, crosshairShape(CONFIG.ui));
    this.mark.style.opacity = CONFIG.ui.showCrosshair ? '1' : '0.25';
  }
}

const IDLE = { speed: 0, turnRate: 0, sprinting: false };

export class CharacterPreview {
  readonly root = div('pv-char');
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private readonly pivot = new THREE.Group();
  private model: CharacterModel | null = null;
  private look = '';
  private active = false;
  private frame = 0;
  private last = 0;
  private spin = 0.6;
  private disposeTimer = 0;

  constructor() {
    const key = new THREE.DirectionalLight('#ffffff', 2.4);
    key.position.set(2.5, 3.5, 3);
    const rim = new THREE.DirectionalLight('#8fc8ff', 1.4);
    rim.position.set(-3, 2, -2.5);
    this.scene.add(new THREE.HemisphereLight('#dfe9ff', '#2a2622', 1.1), key, rim, this.pivot);
  }

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    cancelAnimationFrame(this.frame);
    if (this.disposeTimer) {
      window.clearTimeout(this.disposeTimer);
      this.disposeTimer = 0;
    }
    if (!on) {
      this.disposeTimer = window.setTimeout(() => this.disposeRenderer(), 10000);
      return;
    }
    if (!this.ensureRenderer()) return;
    this.resize();
    this.refresh();
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.tick);
  }

  refresh(): void {
    const { bodyColor, accentColor, visorColor } = CONFIG.player;
    const look = `${bodyColor}|${accentColor}|${visorColor}`;
    if (look === this.look && this.model) return;
    this.look = look;
    if (this.model) {
      this.pivot.remove(this.model.root);
      this.model.dispose();
    }
    this.model = new CharacterModel({ body: bodyColor, accent: accentColor, visor: visorColor });
    this.pivot.add(this.model.root);
    this.frameModel();
  }

  private ensureRenderer(): boolean {
    if (this.renderer) return true;
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.domElement.setAttribute('aria-label', 'Karakter önizlemesi');
      this.root.replaceChildren(renderer.domElement);
      this.renderer = renderer;
      return true;
    } catch {
      this.root.textContent = 'Önizleme kullanılamıyor';
      return false;
    }
  }

  private disposeRenderer(): void {
    if (!this.renderer) return;
    this.root.replaceChildren();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer = null;
  }

  private resize(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!this.renderer || w === 0 || h === 0) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.frameModel();
  }

  private frameModel(): void {
    if (!this.model) return;
    const box = new THREE.Box3().setFromObject(this.model.root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const half = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const fitH = size.y / 2 / Math.tan(half);
    const fitW = size.x / 2 / (Math.tan(half) * this.camera.aspect);
    const dist = Math.max(fitH, fitW) * 1.18 + size.z / 2;
    this.camera.position.set(0, center.y, dist);
    this.camera.lookAt(0, center.y, 0);
  }

  private readonly tick = (now: number): void => {
    if (!this.active || !this.renderer || !this.model) return;
    this.frame = requestAnimationFrame(this.tick);
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.spin += dt * 0.6;
    this.pivot.rotation.y = this.spin;
    this.model.update(dt, IDLE);
    this.renderer.render(this.scene, this.camera);
  };
}
