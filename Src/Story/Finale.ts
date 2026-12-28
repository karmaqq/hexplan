import { CONFIG, resetGame } from '../Core/World';
import * as THREE from 'three';
import { showNotice } from '../UI/Hud';
import type { RoomPlayerState } from '../Rooms/RoomKit';
import { CORES, has, set } from '../Rooms/RoomShell';

const LENGTH = 25;
const WORLD_RINGS = 8;
const FOG = 0.00045;

export const stage: { settle: (player: RoomPlayerState) => void } = { settle: () => {} };

let flight: ((dt: number, renderer: THREE.WebGLRenderer) => boolean) | undefined;
let starting = false;

export const departing = () => !!flight;

export function renderDeparture(dt: number, renderer: THREE.WebGLRenderer): boolean {
  if (!flight) return false;
  if (flight(dt, renderer)) flight = undefined;
  return true;
}

export function finale(player: RoomPlayerState, x: number, z: number): void {
  if (player.roomId !== 0 || has('final') || !has('kol34') || !CORES.every((c) => has(c.flag)) || Math.hypot(x, z) > 2.5) return;
  playFinale(player);
}

const ease = THREE.MathUtils.smoothstep;

function track(time: number, keys: ReadonlyArray<readonly [number, number]>): number {
  const next = keys.findIndex(([at]) => time < at);
  if (next === 0) return keys[0][1];
  if (next < 0) return keys[keys.length - 1][1];
  const [from, a] = keys[next - 1];
  const [to, b] = keys[next];
  return THREE.MathUtils.lerp(a, b, ease(time, from, to));
}

export function playFinale(player: RoomPlayerState): void {
  if (flight || starting) return;
  let scene: THREE.Object3D = player.body();
  while (scene.parent) scene = scene.parent;
  if (!(scene instanceof THREE.Scene)) return;
  const world = scene;
  const replay = has('final');

  player.cue('solve');
  player.device('powerUp', 1);
  starting = true;
  stage.settle(player);
  starting = false;
  document.body.classList.add('cinematic');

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

  const ceilings: Array<{ node: THREE.Object3D; y: number; scale: THREE.Vector3; visible: boolean; at: number }> = [];
  const spot = new THREE.Vector3();
  world.updateMatrixWorld();
  world.traverse((node) => {
    if (!node.userData.ceiling) return;
    node.getWorldPosition(spot);
    const far = Math.hypot(spot.x, spot.z);
    ceilings.push({ node, y: node.position.y, scale: node.scale.clone(), visible: node.visible, at: far < 1 ? 0.4 : 3.6 + far / 16 });
  });

  const trash: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(asset: T): T => {
    trash.push(asset);
    return asset;
  };
  const extra = new THREE.Group();
  world.add(extra);

  const hull = keep(new THREE.MeshStandardMaterial({ color: '#334768', metalness: 0.42, roughness: 0.38 }));
  const neon = keep(new THREE.MeshBasicMaterial({ color: '#7ffaff', fog: false }));
  const glass = keep(new THREE.MeshStandardMaterial({ color: '#87daff', transparent: true, opacity: 0.19, depthWrite: false }));
  const shell = keep(new THREE.CapsuleGeometry(1, 1.67, 8, 16));
  const cap = keep(new THREE.CylinderGeometry(1.08, 0.9, 0.36, 12));
  const rim = keep(new THREE.TorusGeometry(1.05, 0.044, 6, 12).rotateX(Math.PI / 2));
  const jet = keep(new THREE.ConeGeometry(0.48, 2.4, 8).rotateZ(Math.PI));

  const capsule = () => {
    const pod = new THREE.Group();
    const canopy = new THREE.Mesh(shell, glass);
    canopy.position.y = 1.05;
    pod.add(canopy);
    for (const h of [-0.16, 2.3]) {
      const band = new THREE.Mesh(cap, hull);
      const strip = new THREE.Mesh(rim, neon);
      band.position.y = h;
      strip.position.y = h + 0.12;
      pod.add(band, strip);
    }
    const flame = new THREE.Mesh(jet, neon);
    flame.position.y = -1.48;
    pod.add(flame);
    extra.add(pod);
    return { pod, flame };
  };

  const rider = () => {
    const copy = player.body().clone();
    copy.visible = true;
    copy.position.set(0, 0, 0);
    return copy;
  };
  const own = capsule();
  own.pod.add(rider());
  const arrival = capsule();
  arrival.pod.add(rider());
  arrival.pod.visible = false;
  avatar.visible = false;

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
    const y = -3;
    cells.setMatrixAt(n, matrix.makeTranslation(c.x + x, y, c.z + z));
    seams.setMatrixAt(n++, matrix.makeTranslation(c.x + x, y + 3.1, c.z + z));
  }));
  cells.frustumCulled = seams.frustumCulled = false;
  cells.count = seams.count = 0;
  extra.add(cells, seams);

  const travellers = Array.from({ length: 16 }, (_, i) => {
    const home = centers[(i * 5 + 1) % centers.length];
    const twin = capsule();
    twin.pod.add(rider());
    twin.pod.scale.setScalar(4);
    twin.pod.visible = false;
    return { ...twin, home, delay: 11 + (i % 7) * 1.1, speed: 0.09 + (i % 4) * 0.03, down: i % 2 === 1 };
  });

  const camera = new THREE.PerspectiveCamera(52, 1, 0.3, 4000);
  const look = new THREE.Vector3();
  let time = 0;

  const restore = () => {
    for (const c of ceilings) {
      c.node.position.y = c.y;
      c.node.scale.copy(c.scale);
      c.node.visible = c.visible;
    }
    world.remove(extra);
    trash.forEach((asset) => asset.dispose());
    world.background = sky;
    if (fog) {
      fog.density = density;
      fog.color.copy(tint!);
    }
    avatar.visible = shown;
    document.body.classList.remove('cinematic');
    if (replay) return;
    set('final');
    window.setTimeout(resetGame, 5000);
    showNotice('Döngü tamamlandı. Başka bir petekte biri uyanıyor.');
  };

  flight = (dt, renderer) => {
    time += dt;
    for (const c of ceilings) {
      const k = ease(time, c.at, c.at + 0.9);
      c.node.position.y = c.y + k * 6;
      c.node.scale.copy(c.scale).multiplyScalar(Math.max(0.001, 1 - k));
      c.node.visible = c.visible && k < 1;
    }
    own.pod.position.y = track(time, [[0.8, 0], [4, 7], [9, 45], [15, 190], [20, 700]]);
    own.pod.visible = time < 19;
    own.flame.scale.y = 1 + Math.sin(time * 33) * 0.1;

    const count = Math.floor(ease(time, 10.5, 17) * centers.length) * rooms.length;
    cells.count = seams.count = count;
    travellers.forEach((t) => {
      t.pod.visible = time > t.delay && count > 0;
      const phase = ((time - t.delay) * t.speed) % 1;
      t.pod.position.set(t.home.x, 8 + (t.down ? 1 - phase : phase) * 150, t.home.z);
      t.flame.scale.y = 1 + Math.sin(time * 29 + t.delay) * 0.15;
    });

    arrival.pod.visible = time > 18.5;
    arrival.pod.position.y = track(time, [[18.5, 150], [23.6, 0.2]]);
    arrival.flame.visible = time < 23.6;

    const height = track(time, [[0, 3.6], [3, 14], [9, 130], [13, 185], [18, 520], [21, 520], [24.5, 46]]);
    const back = track(time, [[0, 6], [3, 11], [9, 62], [13, 100], [18, 430], [21, 430], [24.5, 30]]);
    const turn = track(time, [[0, 0], [13, 0.7], [24.5, 0.2]]);
    camera.position.set(Math.sin(turn) * back, height, Math.cos(turn) * back);
    look.set(0, track(time, [[0, 1.4], [2, 3], [6, 8], [10, 0], [21, 0], [24.5, 2]]), 0);
    camera.lookAt(look);
    camera.aspect = renderer.domElement.width / renderer.domElement.height;
    camera.updateProjectionMatrix();
    renderer.render(world, camera);
    if (time < LENGTH) return false;
    restore();
    return true;
  };
}
