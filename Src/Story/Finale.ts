import { ribbonMaterial } from '../Rooms/Room30_31_32_33';
import { buildWorldState, CONFIG } from '../Core/World';

import * as THREE from 'three';
import { createDome } from '../Rooms/Room19';
import { suspendRoomAir, type RoomPlayerState } from '../Rooms/RoomKit';
import { CORES, has } from '../Rooms/RoomShell';

import { buildCapsule, CAPSULE_HATCH_YAW } from './Capsule';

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
    const caption = time >= IMPACT + 0.35 && time < 20.5 ? ''
      : time > 12.2 && time < IMPACT ? 'YÖRÜNGE AYNASI · HEDEF DÜNYA' : '';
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
