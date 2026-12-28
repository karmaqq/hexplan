
import * as THREE from 'three';
import { createDome } from '../Rooms/Room19';
import { suspendRoomAir, type RoomPlayerState } from '../Rooms/RoomKit';
import { CORES, has } from '../Rooms/RoomShell';

const LANDING_TIME = 23.6;
const FOG = 0.00045;

export const stage = {
  settle: (_player: RoomPlayerState): void => {},
  restart: (): void => {},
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
  return THREE.MathUtils.lerp(a, b, ease(time, from, to));
}

export function playFinale(player: RoomPlayerState): void {
  if (flight || starting) return;
  let scene: THREE.Object3D = player.body();
  while (scene.parent) scene = scene.parent;
  if (!(scene instanceof THREE.Scene)) return;
  const world = scene;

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

  const restoreAir = suspendRoomAir();
  const hidden: THREE.Object3D[] = [];
  world.traverse(node => {
    if (!node.visible) return;
    if (!node.userData.ceiling && !node.userData.skyDome && !(node instanceof THREE.Points) && node.name !== 'final-capsule') return;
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

  const dome = keep(createDome(1300));
  dome.mesh.visible = true;
  extra.add(dome.mesh);

  const camera = new THREE.PerspectiveCamera(52, 1, 0.3, 1400);
  const look = new THREE.Vector3();
  let time = 0;

  const restore = () => {
    for (const node of hidden) node.visible = true;
    restoreAir();
    world.remove(extra);
    trash.forEach((asset) => asset.dispose());
    world.background = sky;
    if (fog) {
      fog.density = density;
      fog.color.copy(tint!);
    }
    avatar.visible = shown;
    document.body.classList.remove('cinematic');
    stage.restart();
  };

  flight = (dt, renderer) => {
    time = Math.min(LANDING_TIME, time + dt);
    dome.uniforms.time.value += dt;
    own.pod.position.y = track(time, [[0.8, 0], [4, 7], [9, 45], [15, 190], [20, 700]]);
    own.pod.visible = time < 19;
    own.flame.scale.y = 1 + Math.sin(time * 33) * 0.1;

    arrival.pod.visible = time > 18.5;
    arrival.pod.position.y = track(time, [[18.5, 150], [LANDING_TIME, 0]]);
    arrival.flame.visible = time < LANDING_TIME;

    const height = track(time, [[0, 3.6], [3, 14], [9, 130], [13, 174], [18, 180], [21, 168], [LANDING_TIME, 3.6]]);
    const back = track(time, [[0, 6], [3, 11], [9, 62], [13, 71], [18, 65], [21, 52], [LANDING_TIME, 6]]);
    const turn = track(time, [[0, 0], [13, 0.7], [LANDING_TIME, 0.2]]);
    camera.position.set(Math.sin(turn) * back, height, Math.cos(turn) * back);
    look.set(0, track(time, [[0, 1.4], [2, 3], [6, 8], [10, 0], [21, 0], [LANDING_TIME, 1.4]]), 0);
    camera.lookAt(look);
    camera.aspect = renderer.domElement.width / renderer.domElement.height;
    camera.updateProjectionMatrix();
    if (time >= LANDING_TIME) {
      restore();
      return true;
    }
    renderer.render(world, camera);
    return false;
  };
}
