import { CONFIG } from '../Core/World';

import * as THREE from 'three';
import { createDome } from '../Rooms/Room19';
import { suspendRoomAir, type RoomPlayerState } from '../Rooms/RoomKit';
import { CORES, has } from '../Rooms/RoomShell';

export function glassDoor(parent: THREE.Group, radius: number, height: number, glass: THREE.Material, trim: THREE.Material, keep: (geo: THREE.BufferGeometry) => void) {
  const door = new THREE.Group();
  parent.add(door);
  for (const front of [false, true]) {
    const geo = new THREE.CylinderGeometry(radius, radius, height, 40, 1, true, front ? -Math.PI / 2 : Math.PI / 2, Math.PI);
    keep(geo);
    const pane = new THREE.Mesh(geo, glass);
    pane.position.y = height / 2;
    (front ? door : parent).add(pane);
  }
  const rail = new THREE.BoxGeometry(0.028, height, 0.035);
  keep(rail);
  for (const side of [-1, 1]) {
    const edge = new THREE.Mesh(rail, trim);
    edge.position.set(side * radius, height / 2, 0);
    door.add(edge);
  }
  const seal = new THREE.TorusGeometry(radius, 0.024, 6, 48).rotateX(Math.PI / 2);
  keep(seal);
  const pulse = new THREE.Mesh(seal, trim);
  parent.add(pulse);
  return (open: number) => {
    door.rotation.y = open * Math.PI;
    door.scale.setScalar(1 + 0.04 * Math.min(1, open * 8));
    pulse.visible = open > 0 && open < 1;
    pulse.position.y = height * open;
    pulse.scale.setScalar(1 + 0.15 * Math.sin(open * Math.PI));
  };
}

const LANDING_TIME = 23.6;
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
  glass.side = THREE.DoubleSide;
  const cap = keep(new THREE.CylinderGeometry(1.08, 0.9, 0.36, 12));
  const rim = keep(new THREE.TorusGeometry(1.05, 0.044, 6, 12).rotateX(Math.PI / 2));
  const jet = keep(new THREE.ConeGeometry(0.48, 2.4, 8).rotateZ(Math.PI));

  const capsule = () => {
    const pod = new THREE.Group();
    const door = glassDoor(pod, 1, 2.3, glass, neon, keep);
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
    return { pod, flame, door };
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
    stage.restart(camera);
  };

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
    own.door(1 - ease(time, 0, 0.75));
    arrival.door(ease(time, LANDING_TIME - 0.8, LANDING_TIME));
    if ((time >= 0.52 && time - dt < 0.52) || (time >= LANDING_TIME - 0.8 && time - dt < LANDING_TIME - 0.8)) player.device('hiss', 0.9);
    own.flame.visible = time > 0.78;
    own.pod.position.y = track(time, [[0.8, 0], [4, 7], [9, 45], [15, 190], [20, 700]]);
    own.pod.visible = time < 19;
    own.flame.scale.y = 1 + Math.sin(time * 33) * 0.1;

    arrival.pod.visible = time > 18.5;
    arrival.pod.position.y = track(time, [[18.5, 150], [LANDING_TIME, 0]]);
    arrival.flame.visible = time < LANDING_TIME;

    const height = track(time, [[0, 3.6], [3, 14], [9, 225], [13, 364], [18, 390], [21, 215], [LANDING_TIME, 3.6]]);
    const back = track(time, [[0, 6], [3, 11], [9, 62], [13, 71], [18, 65], [21, 52], [LANDING_TIME, 6]]);
    const turn = track(time, [[0, 0], [13, 0.7], [17, 0.95], [LANDING_TIME, 0.2]]);
    camera.position.set(Math.sin(turn) * back, height, Math.cos(turn) * back);
    look.set(0, track(time, [[0, 1.4], [2, 3], [6, 8], [10, 0], [21, 0], [LANDING_TIME, 1.4]]), 0);
    const horizon = ease(time, 13, 16.7) * (1 - ease(time, 18.5, 21));
    look.y = THREE.MathUtils.lerp(look.y, height + 9, horizon);
    camera.lookAt(look);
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
