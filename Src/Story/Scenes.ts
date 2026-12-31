import { buildCapsule, CAPSULE_HATCH_YAW, capsuleExitOffset, type StoryContext } from './Director';
import * as THREE from 'three';
import { CONFIG, DEFAULT_CONFIG, game, LAMP_STAND, lampStandOffset, saveGame, buildWorldState, echoLesson, bagFull, BENCH, DOORS, frequencyLinkReady, quarantine } from '../Core/World';
import { setChestOpen, CHARACTER_ITEMS, persistSetting, cursorMode } from '../UI/UI';
import { cacheSpot, createDome } from '../Rooms/RoomsHazards';
import { type PlayerController, actionCode, actionLabel, type Action } from '../Player/Controller';
import type { SoundSystem } from '../Core/Audio';
import { ribbonMaterial } from '../Rooms/RoomsFinale';
import { suspendRoomAir, type RoomPlayerState } from '../Rooms/RoomCore';
import { CORES, has } from '../Rooms/RoomGeometry';
import type { App } from '../Core/App';
import { ALIGNMENT_BEATS } from './Records';

const DROP_HEIGHT = 170;
const SEAL_TIME = 0.56;
const FALL_TIME = 5.2;
const SETTLE_TIME = 4.8;
const CAMERA_SHIFT = 0.2;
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
    let shift = CAMERA_SHIFT;
    let az = 0;
    let dist = 4.04;
    let lift = 2.25;
    let height = DROP_HEIGHT;
    let lookHeight = 0.95;

    if (this.phaseName === 'seal') {
      const k = ease(this.t / SEAL_TIME);
      this.openShell(1 - k);
      shift *= 1 - k;
      this.spin *= Math.exp(-dt * 7);
      az = 0.44 * k;
      dist = mix(4.04, 4.04, k);
      lift = mix(2.25, 2.25, k);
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

const LANDING_TIME = 28.2;
const IMPACT = 16.3;
const EARTH = new THREE.Vector3(-0.94, 0.31, -0.72).normalize();
const FOG = 0.00045;

export const stage = {
  settle: (_player: RoomPlayerState): void => {},
  restart: (_camera: THREE.PerspectiveCamera): void => {},
};

let flight: ((dt: number, renderer: THREE.WebGLRenderer) => boolean) | undefined;
let starting = false;

export const departing = () => !!flight;

export function renderDeparture(dt: number, renderer: THREE.WebGLRenderer): boolean {
  if (!flight) return false;
  if (flight(dt, renderer)) flight = undefined;
  return true;
}

export function canLaunch(): boolean {
  return !departing() && !has('final') && has('kol34') && CORES.every(core => has(core.flag));
}

const ease = THREE.MathUtils.smoothstep;

function track(time: number, keys: ReadonlyArray<readonly [number, number]>): number {
  const next = keys.findIndex(([at]) => time < at);
  if (next === 0) return keys[0][1];
  if (next < 0) return keys[keys.length - 1][1];
  const [from, a] = keys[next - 1];
  const [to, b] = keys[next];
  const slope = (i: number) => {
    if (i === 0 || i === keys.length - 1) return 0;
    const left = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]);
    const right = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
    return left * right <= 0 ? 0 : 2 * left * right / (left + right);
  };
  const duration = to - from;
  const t = (time - from) / duration;
  const h = t * t * (3 - 2 * t);
  return THREE.MathUtils.lerp(a, b, h)
    + duration * t * (1 - t) * ((1 - t) * slope(next - 1) - t * slope(next));
}

export function playFinale(player: RoomPlayerState, rehearse?: () => void): void {
  if (flight || starting) return;
  let scene: THREE.Object3D = player.body();
  while (scene.parent) scene = scene.parent;
  if (!(scene instanceof THREE.Scene)) return;
  const world = scene;

  if (!rehearse) {
    player.cue('solve');
    player.device('powerUp', 1);
    starting = true;
    stage.settle(player);
    starting = false;
    document.body.classList.add('cinematic');
  }
  const fills = ['ambient-light', 'hemi-light'].map(name => world.getObjectByName(name) as THREE.Light);
  for (const light of fills) light.intensity *= 2;

  const avatar = player.body().parent ?? player.body();
  const shown = avatar.visible;
  const sky = world.background;
  const fog = world.fog instanceof THREE.FogExp2 ? world.fog : null;
  const density = fog?.density ?? 0;
  const tint = fog?.color.clone();
  world.background = new THREE.Color('#0b1230');
  if (fog) {
    fog.density = FOG;
    fog.color.set('#0b1230');
  }

  const restoreAir = suspendRoomAir();
  const hidden: THREE.Object3D[] = [];
  world.traverse(node => {
    if (!node.visible) return;
    if (!node.userData.skyDome && !(node instanceof THREE.Points) && node.name !== 'final-capsule') return;
    hidden.push(node);
    node.visible = false;
  });

  const trash: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(asset: T): T => {
    trash.push(asset);
    return asset;
  };
  const extra = new THREE.Group();
  world.add(extra);

  const neon = keep(new THREE.MeshBasicMaterial({ color: '#7ffaff', fog: false }));
  const jet = keep(new THREE.ConeGeometry(0.48, 2.4, 8).rotateZ(Math.PI));

  const capsule = () => {
    const pod = new THREE.Group();
    const { open: door } = buildCapsule(pod);
    const assets = new Set<THREE.BufferGeometry | THREE.Material>();
    pod.traverse(node => {
      if (node instanceof THREE.Mesh) { assets.add(node.geometry); assets.add(node.material); }
    });
    assets.forEach(keep);
    const flame = new THREE.Mesh(jet, neon);
    flame.position.y = -1.48;
    pod.add(flame);
    extra.add(pod);
    return { pod, flame, door };
  };

  const rider = () => {
    const copy = player.body().clone();
    copy.visible = true;
    copy.position.set(0, 0, 0);
    return copy;
  };
  const own = capsule();
  own.pod.rotation.y = CAPSULE_HATCH_YAW;
  own.pod.add(rider());
  const stood = avatar.position.clone(), faced = avatar.rotation.y;
  avatar.visible = false;

  const dome = keep(createDome(1300));
  dome.mesh.visible = true;
  extra.add(dome.mesh);

  const optical = buildWorldState().rooms[32].center;
  const emitter = new THREE.Vector3(optical.x, 0, optical.z);
  const orbit = new THREE.Vector3(optical.x, 305, optical.z);
  const mirror = new THREE.Group();
  mirror.position.copy(orbit);
  const mirrorFace = keep(new THREE.CylinderGeometry(35, 37, 2.2, 6).rotateX(Math.PI / 2));
  const mirrorSteel = keep(new THREE.MeshBasicMaterial({ color: '#253c62' }));
  const mirrorGlass = keep(new THREE.MeshBasicMaterial({ color: '#9edaff', side: THREE.DoubleSide, toneMapped: false }));
  const frame = new THREE.Mesh(mirrorFace, mirrorSteel);
  mirror.add(frame);
  const facets = keep(new THREE.CircleGeometry(9.4, 6));
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI / 3;
    const r = i === 6 ? 0 : 18;
    const pane = new THREE.Mesh(facets, mirrorGlass);
    pane.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 1.14);
    mirror.add(pane);
  }
  const gasket = new THREE.Mesh(keep(new THREE.TorusGeometry(35, 0.65, 6, 6)), neon);
  mirror.add(gasket);
  extra.add(mirror);
  const colors = ['#8ceaff', '#cf9dff', '#fff0bc'];
  const lines = colors.map((color, i) => {
    const clock = { value: 0 };
    const mesh = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 10 + i * 4)), keep(ribbonMaterial(color, clock, { value: i })));
    mesh.frustumCulled = false;
    extra.add(mesh);
    return { mesh, clock };
  });
  const strikeClock = { value: 0 };
  const strike = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 16)), keep(ribbonMaterial('#fff3b0', strikeClock, { value: 0 })));
  strike.frustumCulled = false;
  extra.add(strike);
  const vertical = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const end = new THREE.Vector3();
  const earthHit = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const poseRay = (mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, t: number) => {
    mesh.visible = t > 0;
    end.copy(a).lerp(b, t);
    mesh.position.copy(a).lerp(end, 0.5);
    mesh.scale.x = axis.subVectors(end, a).length();
    mesh.quaternion.setFromUnitVectors(xAxis, axis.normalize());
  };
  const line = document.createElement('p');
  line.className = 'finale-caption';
  line.setAttribute('role', 'status');
  document.getElementById('app')?.append(line);

  const WORLD_RINGS = 8;
  const planet = 425;
  const surface = (x: number, z: number) => {
    const r = Math.hypot(x,z);
    const angle = Math.max(0,r-65)/planet;
    const reach = Math.min(r,65)+planet*Math.sin(angle);
    const normal = new THREE.Vector3(x/r*Math.sin(angle),Math.cos(angle),z/r*Math.sin(angle));
    const center = new THREE.Vector3(x/r*reach,CONFIG.world.wallHeight+planet*(Math.cos(angle)-1),z/r*reach);
    return { normal, center, scale: reach/r };
  };
  const radius=CONFIG.world.hexRadius;
  const cell=(q:number,r:number) => [radius*Math.sqrt(3)*(q+r/2),radius*1.5*r] as const;
  const centers: Array<{ x: number; z: number; ring: number }> = [];
  for (let q = -WORLD_RINGS; q <= WORLD_RINGS; q++) {
    for (let r = -WORLD_RINGS; r <= WORLD_RINGS; r++) {
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if(ring>0 && ring<=WORLD_RINGS){
        const [x,z]=cell(4*q-3*r,3*q+7*r);
        centers.push({x,z,ring});
      }
    }
  }
  centers.sort((a, b) => a.ring - b.ring);
  const rooms: Array<readonly [number, number]> = [];
  for (let q = -3; q <= 3; q++) {
    for (let r = -3; r <= 3; r++) {
      if (Math.abs(q + r) <= 3) rooms.push(cell(q,r));
    }
  }
  const tile = keep(new THREE.CylinderGeometry(radius,radius,6,6));
  const edge = keep(new THREE.TorusGeometry(radius-0.19, 0.15, 4, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6));
  const dim = keep(new THREE.MeshBasicMaterial({ color: '#1d2a4c' }));
  const seam = keep(new THREE.MeshBasicMaterial({ color: '#8f7ae8' }));
  const cells = new THREE.InstancedMesh(tile, dim, centers.length * rooms.length);
  const seams = new THREE.InstancedMesh(edge, seam, cells.count);
  keep(cells);
  keep(seams);
  const matrix = new THREE.Matrix4();
  let n = 0;
  centers.forEach(c => rooms.forEach(([x, z]) => {
    const { center, normal, scale } = surface(c.x+x,c.z+z);
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal);
    const axis = Math.atan2(c.x+x,c.z+z);
    const squash = new THREE.Matrix4().makeRotationY(axis)
      .scale(new THREE.Vector3(scale,1,1)).multiply(new THREE.Matrix4().makeRotationY(-axis));
    matrix.makeRotationFromQuaternion(tilt).multiply(squash);
    cells.setMatrixAt(n, matrix.setPosition(center.addScaledVector(normal,-3)));
    seams.setMatrixAt(n++, matrix.setPosition(center.addScaledVector(normal,3.12)));
  }));
  cells.frustumCulled = seams.frustumCulled = false;
  cells.count = seams.count = n;
  extra.add(cells, seams);

  const travellers = Array.from({ length: 16 }, (_, i) => {
    const home = centers[(i * 5 + 1) % 18];
    const twin = capsule();
    twin.pod.add(rider());
    twin.pod.scale.setScalar(4);
    twin.pod.visible = false;
    return { ...twin, ...surface(home.x,home.z), delay: 3 + (i % 7) * 1.4, speed: 0.09 + (i % 4) * 0.03, down: i % 2 === 1 };
  });

  const camera = new THREE.PerspectiveCamera(52, 1, 0.3, 1800);
  const look = new THREE.Vector3();
  let time = 0;

  const restore = () => {
    line.remove();
    for (const node of hidden) node.visible = true;
    restoreAir();
    world.remove(extra);
    trash.forEach((asset) => { if (!rehearse || !(asset instanceof THREE.Material)) asset.dispose(); });
    for (const light of fills) light.intensity /= 2;
    world.background = sky;
    if (fog) {
      fog.density = density;
      fog.color.copy(tint!);
    }
    avatar.visible = shown;
    avatar.position.copy(stood);
    avatar.rotation.y = faced;
    document.body.classList.remove('cinematic');
    if (!rehearse) stage.restart(camera);
  };

  if (rehearse) {
    rehearse();
    restore();
    return;
  }

  flight = (dt, renderer) => {
    time = Math.min(LANDING_TIME + 0.65, time + dt);
    dome.uniforms.time.value += dt;
    for (const twin of travellers) {
      const u = ((time - twin.delay) * twin.speed) % 1;
      twin.pod.visible = u > 0 && u < 1;
      const k = twin.down ? 1 - u : u;
      twin.pod.position.copy(twin.center).addScaledVector(twin.normal, 1+250*k*k);
      twin.pod.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),twin.normal);
      twin.pod.rotateY(time*0.6);
    }
    own.door(1 - ease(time, 0, 0.75) + ease(time, LANDING_TIME, LANDING_TIME + 0.5));
    if (time >= 0.52 && time - dt < 0.52) player.device('hiss', 0.9);
    if (time >= IMPACT && time - dt < IMPACT) player.device('breaker', 1);
    if (time >= 13 && time - dt < 13) player.device('powerUp', 0.9);
    if (time >= LANDING_TIME && time - dt < LANDING_TIME) player.device('hiss', 0.75);
    for (const beat of ALIGNMENT_BEATS) {
      const at = 12.1 + beat;
      if (time >= at && time - dt < at) player.device('panel', 0.72);
    }
    const podY = track(time, [[0.8, 0], [4, 15], [9, 130], [16, 342], [24, 74], [26.8, 12], [LANDING_TIME, 0]]);
    own.pod.position.y = podY;
    avatar.visible = time < 3 || time > 24;
    if (avatar.visible) {
      avatar.position.set(0, podY, 0);
      avatar.rotation.y = CAPSULE_HATCH_YAW;
      player.body().visible = true;
    }
    own.flame.visible = podY > 1.8;
    own.flame.scale.y = 1 + Math.sin(time * 33) * 0.1;
    const height = podY + track(time, [[0, 2.65], [7, 9], [12, 36], [19, 28], [LANDING_TIME, 2.65]]);
    const radial = track(time, [[0, 4.6], [6, 24], [12, 94], [19, 60], [LANDING_TIME, 4.6]]);
    const clearance = ease(Math.abs(height - CONFIG.world.wallHeight), 0.65, 4.1);
    const back = THREE.MathUtils.lerp(0.84, radial, clearance);
    const turn = track(time, [[0, CAPSULE_HATCH_YAW], [1.2, CAPSULE_HATCH_YAW], [13, CAPSULE_HATCH_YAW + 1.7],
      [21, CAPSULE_HATCH_YAW + 2.55], [26.8, CAPSULE_HATCH_YAW], [LANDING_TIME, CAPSULE_HATCH_YAW]]);
    camera.position.set(Math.sin(turn) * back, height, Math.cos(turn) * back);
    const reveal = ease(time, 10, 13.8) * (1 - ease(time, 17.7, 21.5));
    earthHit.copy(camera.position).addScaledVector(EARTH, 1150);
    normal.subVectors(earthHit, orbit).normalize().sub(vertical).normalize();
    mirror.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    mirrorGlass.color.set('#9edaff').lerp(new THREE.Color('#fff4c9'), ease(time, 14.2, 15.4) * (1 - ease(time, 16.9, 18.2)));
    lines.forEach(({ mesh, clock }, i) => {
      clock.value = time * 6;
      poseRay(mesh, emitter, orbit, ease(time, 12.7 + i * 0.22, 14.5 + i * 0.22));
      mesh.visible = mesh.visible && time < IMPACT + 0.5;
    });
    strikeClock.value = time * 6;
    poseRay(strike, orbit, earthHit, ease(time, 14.85, IMPACT));
    strike.visible = strike.visible && time < IMPACT + 0.5;
    dome.uniforms.rupture.value = ease(time, IMPACT, IMPACT + 2.8);
    look.set(0, podY + 1.35, 0);
    const target = orbit.clone().lerp(earthHit, ease(time, 13.7, IMPACT) * 0.65);
    look.lerp(target, reveal);
    camera.lookAt(look);
    const caption = time >= 15.1 && time < IMPACT + 0.6 ? 'YÖRÜNGE AYNASI · HEDEF DÜNYA'
      : time >= 11.7 && time < 14.7 ? 'SOĞUTMA · REFERANS · OPTİK HAT BAĞLI' : '';
    if (line.textContent !== caption) line.textContent = caption;
    camera.aspect = renderer.domElement.width / renderer.domElement.height;
    camera.updateProjectionMatrix();
    if (time >= LANDING_TIME + 0.65) {
      restore();
      return true;
    }
    renderer.render(world, camera);
    return false;
  };
}

type LessonKey = { label: string; codes: string[] };

export type Lesson = {
  id: string;
  title: string;
  text: string;
  keys: LessonKey[];
  when: (c: StoryContext) => boolean;
  practice?: number;
  done?: (c: StoryContext, seen: { distance: number }) => boolean;
  urgent?: boolean;
  repeat?: boolean;
  danger?: boolean;
};

const key = (label: string, ...codes: string[]): LessonKey => ({ label, codes });
const W = key('W', 'KeyW');
const A = key('A', 'KeyA');
const S = key('S', 'KeyS');
const D = key('D', 'KeyD');
const actionKey = (action: Action): LessonKey => ({
  get label() { return actionLabel(action); },
  get codes() { return [actionCode(action)]; },
});
const E = actionKey('interact');
const SPACE = key('BOŞLUK', 'Space');
const SHIFT = key('SHIFT', 'ShiftLeft', 'ShiftRight');
const CROUCH = key('C', 'KeyC');

const near = (c: StoryContext, x: number, z: number, reach: number) => Math.hypot(c.local.x - x, c.local.z - z) < reach;
const echo = (step: number, title: string, text: string, keys: LessonKey[]): Lesson => ({
  id: `echo${step}`,
  title,
  text,
  keys,
  urgent: true,
  when: (c) => c.room === 2 && echoLesson.step === step,
  done: () => game.soundSolved || echoLesson.step > step,
});

export const LESSONS: Lesson[] = [
  {
    id: 'move', title: 'İlk adımlar', text: 'Biraz hareket et.', keys: [W, A, S, D],
    when: (c) => c.room === 0, done: (_c, seen) => seen.distance >= 0.75,
  },
  {
    id: 'pickup', title: 'Feneri al', text: '01’deki kayıt panosunu UV ışığında oku.', keys: [E],
    when: (c) => !game.hasUv && game.pickups.some((p) => p.item === 'uvLamp' && p.room === c.room && near(c, p.x, p.z, 4.5)),
    done: () => game.hasUv,
  },
  {
    id: 'uvLight', title: 'UV feneri', text: 'Bazı yazılar yalnız mor ışıkta görünür.', keys: [actionKey('lamp')],
    when: (c) => c.room === 1 && game.hasUv && !game.codeSolved && !game.listenDone[2], done: () => game.codeSolved,
  },
  {
    id: 'echoStart', title: 'Dinleme parkuru', text: 'Ekip kulaklığını almak için kaidede parkuru başlat.', keys: [E],
    when: (c) => c.room === 2 && !game.soundSolved && echoLesson.step < 0 && near(c, 0, 0, 3.5),
    done: () => game.soundSolved || echoLesson.step >= 0,
  },
  echo(0, 'Eğilmek', 'Eğilerek halkaya ilerle', [CROUCH]),
  echo(1, 'Yürümek', 'Sakin adımlarla ilerle', [W]),
  echo(2, 'Koşmak', 'Koşarak ilerle', [SHIFT]),
  echo(3, 'Zıplamak', 'Engelleri zıplayarak geç', [SPACE]),
  echo(4, 'Tırman', '', [SPACE, W]),
  echo(5, 'Yere atla', '', [SPACE]),
  {
    id: 'ladder', title: 'Merdiven', text: 'Merdivene tırman', keys: [SPACE],
    when: (c) => c.room !== 2 && c.room !== 13 && c.ladders.some((l) => l.active && Math.hypot(l.x - c.position.x, l.z - c.position.z) < 1.8),
    done: (c) => c.position.y > 1.4,
  },
  {
    id: 'headset', title: 'Kulaklık', text: 'Kulaklığı tak ve sesleri takip et.', keys: [actionKey('headset')],
    when: (c) => c.room === 5 && game.headsetTaken && !game.headsetOn && !game.listenSolved && frequencyLinkReady(), done: () => game.headsetOn,
  },
  {
    id:'uvRope', title:'Saklı Şeyler', text:'Yerde gizli bir şey var', keys:[], urgent:true,
    when:c=>c.room===27 && !game.openLocks.includes('bolme'), done:()=>game.lampOut,
  },
  {
    id: 'sneak', title: 'Sessiz ol', text: 'Burada bir şey dinliyor. Eğilerek ilerle.', keys: [CROUCH], urgent: true,
    when: (c) => c.room === 20,
  },
  {
    id: 'drop', title: 'Ellerin dolu', text: 'Eşyalarını sandıklara koy veya yere at.',
    keys: [actionKey('drop')], urgent: true, repeat: true,
    when: () => performance.now() - bagFull.at < 5000, done: () => game.slots.includes(null),
  },
  {
    id: 'chest', title: 'Ortak sandık', text: 'Tıkla ya da sürükleyip bırak.', keys: [], urgent: true,
    when: () => cursorMode() === 'chest', done: () => false,
  },
  {
    id: 'boots', title: 'Yeni botlar', text: 'Koşarken farkı hisset.', keys: [SHIFT, W],
    when: () => game.hasBoots, done: (c) => c.boosting,
  },
  {
    id: 'camera', title: 'Manzara', text: 'Manzaraya kendi gözünden bak.', keys: [key('V', 'KeyV')],
    when: (c) => c.room === 19, done: (c) => c.mode === 'first',
  },
];

const flags = () => new Set([
  ...game.openLocks, ...(quarantine.armed ? ['armed'] : []),
  ...(game.crafted ? ['crafted'] : []),
]);
const LOCKER_ARRIVE = 4.6;
const LOCKER_TIME = 6.8;
const cores = ['core0','core1','core2'];
const doorFlags = ['guc','pres','kol28'];
const events: Array<[string, number]> = [['drain',13],['kol34',0],['crafted',4],['isik',32],['exposed',17]];

export class OutcomeCamera {
  private seen = flags();
  private camera = new THREE.PerspectiveCamera(66,1,0.05,300);
  private queue: string[] = [];
  private target = -1;
  private door?: { eye: THREE.Vector3; look: THREE.Vector3 };
  private elapsed = 0;
  private source = -1;
  private lastRoom = -1;
  private turn?: {x:number;z:number;time:number;from:number;pitch:number;id:number};

  get active(){return this.target>=0;}

  constructor() {
    window.addEventListener('mousemove', e=>{
      if(e.movementX || e.movementY) this.turn=undefined;
    },true);
    const guard = (e:Event)=>{
      if(this.target<0 || (e instanceof KeyboardEvent && e.code==='Escape')) return;
      e.stopImmediatePropagation();
    };
    for(const name of ['keydown','mousedown','wheel','mousemove']) window.addEventListener(name,guard,true);
  }

  reset(app: App): void {
    this.cancel(app);
    this.queue.length = 0;
    this.lastRoom = -1;
    this.seen = flags();
  }

  cancel(app:App) {
    if(this.target>=0){
      if(this.target===19) app.previewRoom(19,0,-1);
      app.roomBuilder.endPreview(app.player.currentRoomId);
      app.player.releaseKeys();
    }
    this.target=-1;
    document.body.classList.remove('shot');
    this.turn=undefined;
    this.door=undefined;
  }

  observe(app:App, blocked:boolean) {
    const next=flags();
    const previous=this.seen;
    this.seen=next;
    const fresh=(key:string)=>next.has(key)&&!previous.has(key);
    const p=app.player;
    const id=p.currentRoomId;
    const arrivedAtStands = this.lastRoom === 13 && id === 29 && next.has('bridge') && !next.has('kaideGoruldu');
    this.lastRoom = id;
    if(blocked || p.stunned || p.mauled || p.cine){
      this.cancel(app);
      return;
    }
    if(next.has('armed') && !previous.has('armed') && id===23){
      const hub=app.world.rooms[23].center;
      this.turn={x:hub.x,z:hub.z,time:0,from:p.yaw,pitch:p.pitch,id};
    }
    for(const key of [...doorFlags, ...events.map(([name])=>name), ...cores]) if(fresh(key)) this.queue.push(key);
    if(arrivedAtStands) this.queue.unshift('kaideGoruldu');
    if(this.active || !this.queue.length || quarantine.left>0 || p.usingStation || document.querySelector('.journal-sheet.on')) return;
    const key=this.queue.shift()!;
    this.door=undefined;
    let target=events.find(([name])=>name===key)?.[1] ?? -1;
    if (key === 'kaideGoruldu') {
      if (id !== 29) return;
      target = 29;
      game.openLocks.push(key);
    }
    if(cores.includes(key)) {
      if(cores.every(k=>next.has(k))) return;
      target=19;
    }
    const found=DOORS.find(d=>d.flag===key);
    if(found && doorFlags.includes(key)){
      target=found.b===id?found.b:found.a;
      const other=target===found.a?found.b:found.a;
      const near=app.world.rooms[target].center, far=app.world.rooms[other].center;
      const look=new THREE.Vector3((near.x+far.x)/2,1.2,(near.z+far.z)/2);
      const eye=new THREE.Vector3(near.x-look.x,0,near.z-look.z).setLength(5.5).add(look);
      eye.y=2.9;
      eye.x+=(near.z-far.z)*0.09;
      eye.z-=(near.x-far.x)*0.09;
      this.door={eye,look};
    }
    if(target<0) return;
    this.turn=undefined;
    this.source=id;
    this.target=target;
    this.elapsed=0;
    document.body.classList.add('shot');
    p.releaseKeys();
    app.save();
  }

  private walkToLocker(app:App,cam:THREE.PerspectiveCamera):number {
    const hall=app.world.rooms[6].center, home=app.world.rooms[17].center;
    const gate=new THREE.Vector3((hall.x+home.x)/2,0,(hall.z+home.z)/2);
    const ahead=new THREE.Vector3(home.x-hall.x,0,home.z-hall.z).normalize();
    const point=(along:number,y:number)=>gate.clone().addScaledVector(ahead,along).setY(y);
    const points=[point(-6,2.3),point(-2,1.75),point(1.5,1.65)];
    if(gate.z-home.z<2) points.push(new THREE.Vector3(home.x+(gate.x<home.x?-3.6:3.6),1.7,home.z+1.6));
    points.push(new THREE.Vector3(home.x,1.75,home.z+4.2));
    const u=THREE.MathUtils.smoothstep(this.elapsed,0,LOCKER_ARRIVE);
    cam.position.copy(new THREE.CatmullRomCurve3(points,false,'centripetal').getPointAt(u));
    const sign=point(0,2.55);
    const locker=new THREE.Vector3(home.x,1.35,home.z);
    cam.lookAt(sign.lerp(locker,THREE.MathUtils.smoothstep(u,0.14,0.38)));
    return cam.position.clone().sub(gate).dot(ahead)<0?6:17;
  }

  look(app:App,dt:number){
    const turn=this.turn;
    if(!turn) return;
    const p=app.player;
    if(p.currentRoomId!==turn.id || p.stunned || p.mauled || p.cine || (turn.id===23&&!quarantine.armed)){
      this.turn=undefined;
      return;
    }
    if(p.usingStation){
      turn.from=p.yaw;
      turn.pitch=p.pitch;
      return;
    }
    const pos=p.group.position;
    const delta=Math.atan2(turn.x-pos.x,turn.z-pos.z)-turn.from;
    turn.time+=dt;
    const t=THREE.MathUtils.smoothstep(turn.time,0,turn.id===23?0.32:0.54);
    p.yaw=turn.from+t*Math.atan2(Math.sin(delta),Math.cos(delta));
    p.pitch=THREE.MathUtils.lerp(turn.pitch,-0.06,t);
    if(t===1) this.turn=undefined;
  }

  render(app:App,dt:number) {
    if(this.target<0) return false;
    const p=app.player;
    const id=this.target;
    const duration=id===17?LOCKER_TIME:id===0?3.6:id===13?5.8:this.door?2.7:2.1;
    this.elapsed+=dt;
    if(this.elapsed>=duration || p.currentRoomId!==this.source || p.cine || p.mauled || p.stunned || quarantine.left>0){
      this.cancel(app);
      return false;
    }
    const t=THREE.MathUtils.smoothstep(this.elapsed,0,duration);
    const {x,z}=app.world.rooms[id].center;
    const cam=this.camera;
    let room=id;
    cam.aspect=app.camera.aspect;
    cam.updateProjectionMatrix();
    if(this.door){
      cam.position.copy(this.door.eye).lerp(this.door.look,t*0.18);
      cam.lookAt(this.door.look);
    }else if(id===4){
      const position=p.group.position;
      const bench=new THREE.Vector3(x+BENCH.x,1.05,z+BENCH.z);
      const across=bench.clone().sub(position).setY(0).normalize();
      cam.position.copy(bench).addScaledVector(across,3.1);
      cam.position.y=2.25;
      cam.lookAt(bench.lerp(position.clone().add(new THREE.Vector3(0,1.25,0)),0.45));
    }else if(id===29){
      cam.position.set(x+2.15-0.65*t,3.3-0.24*t,z+5.35-0.35*t);
      cam.lookAt(x,0.62,z);
    }else if(id===17){
      room=this.walkToLocker(app,cam);
    }else if(id===13){
      cam.position.set(x+3.8-t,4.45,z+5.8-1.5*t);
      const pan=THREE.MathUtils.smootherstep(this.elapsed,2.1,5.1);
      const site=cacheSpot(app.world.rooms[13]);
      cam.position.lerp(new THREE.Vector3(x+site.x*0.52,0.12,z+site.z*0.52),pan);
      cam.lookAt(x-0.6+(site.x+0.6)*pan,-0.25-1.78*pan,z-0.45+(site.z+0.45)*pan);
    }else if(id===0){
      const front=CAPSULE_HATCH_YAW+0.3-0.3*t;
      cam.position.set(x+Math.sin(front)*6.4,2.1,z+Math.cos(front)*6.4);
      cam.lookAt(x, 1.2+5*(1-THREE.MathUtils.smoothstep(this.elapsed,0,2.6)),z);
    }else if(id===32){
      const angle=app.world.rooms[32].edgeAngles[app.world.rooms[32].neighbors.indexOf(31)]+0.19;
      const back=3.1+t*0.8;
      cam.position.set(x-Math.sin(angle)*back,1.72-t*0.4,z+Math.cos(angle)*back);
      cam.lookAt(x,1.93+3.5*THREE.MathUtils.smoothstep(t,0.35,1),z);
    }else if(id===19){
      cam.position.set(x,2,z+1);
      cam.lookAt(x,10,z-2.6+t*2);
    }else{
      cam.position.set(x+3-t,4.4,z+4.6-t);
      cam.lookAt(x,0.1,z);
    }
    app.previewRoom(room,dt,this.elapsed);
    const hidden = p.group.children.filter(node => node.visible && !(node instanceof THREE.Light));
    if (id === 32 || id === 0) {
      p.clearTrail();
      for(const node of hidden) node.visible = false;
    }
    try { app.renderOutcome(cam, id); }
    finally { for (const node of hidden) node.visible = true; }
    return true;
  }
}
