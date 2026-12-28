import * as THREE from 'three';
import { createItemModel } from '../Player/Inventory';
import { CONFIG, carrier, game } from '../Core/World';
import { createUse } from './RoomKit';
import { has, make, set, type Parts } from './RoomShell';

const DROP_X = 0;
const DROP_Z = -1.5;
const TOP = 4.6;
const REST = 0.7;
const OPEN_TIME = 0.8;
const DROP_TIME = 2.2;

function invertedRoom(p: Parts): void {
  const { kit, theme } = p;
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, parent?: THREE.Object3D) =>
    kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const wood = theme.flat('#8a6240');
  const red = theme.flat('#c94b3c', 0.2);

  const bench = new THREE.Group();
  bench.position.set(-2.8, CONFIG.world.wallHeight, -0.6);
  bench.rotation.z = Math.PI;
  kit.group.add(bench);
  box(2.2, 0.12, 1, 0, 0.9, 0, wood, bench);
  for (const x of [-1, 1]) for (const z of [-0.4, 0.4]) box(0.1, 0.9, 0.1, x, 0.45, z, theme.steel, bench);
  box(0.5, 0.08, 0.08, -0.6, 1, 0.1, theme.pale, bench).rotation.y = 0.5;
  box(0.34, 0.24, 0.26, 0.55, 1.08, -0.1, red, bench);
  theme.hex(0.11, 0.22, theme.pale, 0.1, 1.07, 0.3, bench);
  kit.add(new THREE.TorusGeometry(0.22, 0.04, 6, 6).rotateX(Math.PI / 2), red, -0.1, 1, -0.2, bench);
  box(0.5, 0.08, 0.5, 0, 0.55, 1.1, wood, bench);
  for (const x of [-0.18, 0.18]) for (const z of [0.92, 1.28]) box(0.06, 0.55, 0.06, x, 0.27, z, theme.steel, bench);
  for (const [x, z, length] of [[2.4, 0.4, 1.6], [2.9, -0.8, 1.1], [1.7, -2.6, 0.8]] as const) {
    box(0.03, length, 0.03, x, CONFIG.world.wallHeight - length / 2, z, theme.dark);
    theme.hex(0.24, 0.3, theme.steel, x, CONFIG.world.wallHeight - length - 0.15, z);
  }

  const violet = new THREE.MeshBasicMaterial({ color: '#b36bff', transparent: true, opacity: 0.85 });
  kit.keep(violet);
  const trail = new THREE.Group();
  kit.group.add(trail);
  for (let z = 1.4; z > DROP_Z + 0.2; z -= 0.45) box(0.12, 0.012, 0.24, DROP_X, 0.04, z, violet, trail);
  for (let y = 0.4; y < TOP - 0.3; y += 0.5) box(0.05, 0.2, 0.05, DROP_X + 0.75, y, DROP_Z, violet, trail);
  kit.add(new THREE.TorusGeometry(0.75, 0.03, 4, 6).rotateX(Math.PI / 2), violet, DROP_X, 0.04, DROP_Z, trail);

  const top = CONFIG.world.wallHeight;
  box(1.4, 0.16, 1.4, DROP_X, top - 0.08, DROP_Z, wood);
  for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) box(0.1, 0.6, 0.1, DROP_X + x, top - 0.46, DROP_Z + z, wood);
  const flaps=[-1,1].map(side=>{
    const pivot=new THREE.Group();
    pivot.position.set(DROP_X+side*0.65,top-0.75,DROP_Z);
    kit.group.add(pivot);
    box(0.65,0.08,1.29,-side*0.325,0,0,wood,pivot);
    box(0.12,0.1,1.31,-side*0.12,0,0,theme.steel,pivot);
    box(0.075,0.65,1.28,DROP_X+side*0.65,top-0.43,DROP_Z,wood);
    box(1.29,0.65,0.075,DROP_X,top-0.43,DROP_Z+side*0.65,wood);
    return {pivot,side};
  });
  const rope = new THREE.Group();
  rope.position.set(DROP_X, 0, DROP_Z);
  kit.group.add(rope);
  const fibre = theme.flat('#c9a46a', 0.15);
  kit.add(new THREE.CylinderGeometry(0.03, 0.03, top - 1.6, 8), fibre, 0, (top + 1.9) / 2, 0, rope);
  kit.add(new THREE.SphereGeometry(0.08, 10, 8), fibre, 0, 2.15, 0, rope);
  const prop = createItemModel('valve');
  prop.scale.setScalar(1.6);
  kit.group.add(prop);

  const seals = ([[2, 1.5], [-1.6, 2.2], [0.4, -2.8]] as const).map(([x, z], i) => {
    const mat = new THREE.MeshBasicMaterial({ color: '#b36bff', transparent: true, opacity: 0.9, depthWrite: false });
    kit.keep(mat);
    const group = new THREE.Group();
    group.position.set(x, 0.045, z);
    kit.group.add(group);
    kit.add(new THREE.TorusGeometry(0.45, 0.035, 4, 6).rotateX(Math.PI / 2), mat, 0, 0, 0, group);
    for (let n = 0; n <= i; n++) kit.add(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 6), mat, (n - i / 2) * 0.2, 0, 0, group);
    return { x, z, group, mat };
  });
  let found = has('bolme') ? seals.length : 0;
  let standing = -1;
  let clock = 0;

  p.watch(createUse(p.room,DROP_X,DROP_Z, player => (has('bolme') || found < seals.length || opening>=0 || player.usingStation() ? null : {
    title: 'İpi çek',
    run: () => { pull = true; },
  })));

  let pull = false;
  const start = (player: Parameters<Parameters<typeof p.tick>[0]>[1]) => {
      const x = p.room.center.x + DROP_X;
      const z = p.room.center.z + DROP_Z;
      player.station(x, z + 0.17, x, z, OPEN_TIME + DROP_TIME, () => {
        opening = 0;
        sound = true;
        player.act('hang');
      });
  };

  let opening = has('bolme') ? OPEN_TIME + DROP_TIME : -1;
  let sound = false;
  carrier.y = opening < 0 ? TOP : REST;
  p.tick((dt, player) => {
    if (pull) {
      pull = false;
      start(player);
    }
    if (sound) {
      sound = false;
      player.device('creak', 1);
      player.device('chain', 0.9);
    }
    const before = opening;
    if (opening >= 0) opening = Math.min(OPEN_TIME + DROP_TIME, opening + dt);
    if (player.roomId===p.room.id && before < OPEN_TIME + DROP_TIME && opening >= OPEN_TIME + DROP_TIME) player.device('slam', 0.8);
    const hang=opening<0?0:THREE.MathUtils.smoothstep(opening,0.18,0.8)*(1-THREE.MathUtils.smoothstep(opening,1.58,2.25));
    const live=player.roomId===p.room.id && !player.mauled;
    const release=THREE.MathUtils.smoothstep(opening,1.43,1.94);
    for(const {pivot,side} of flaps) pivot.rotation.z=side*release*1.87;
    if(live && opening>=0 && opening<2.32) player.body().position.y=hang*(0.42+0.045*Math.sin(opening*11));
    if(live && before<1.43 && opening>=1.43) player.device('unlatch',0.95);
    rope.rotation.z=hang*0.04*Math.sin(opening*7);
    clock += dt;
    const lift = (seals.length - found) * 0.7;
    rope.position.y = THREE.MathUtils.damp(rope.position.y, lift - hang * 0.5, 6, dt);
    const px = player.position.x - p.room.center.x;
    const pz = player.position.z - p.room.center.z;
    const on = player.roomId === p.room.id && game.lampOut ? seals.findIndex((o) => Math.hypot(px - o.x, pz - o.z) < 0.45) : -1;
    if (on >= 0 && on !== standing && on >= found && found < seals.length) {
      if (on === found) {
        found++;
        player.device(found === seals.length ? 'reveal' : 'correct', 0.8);
        player.device('chain', 0.6);
      } else {
        found = 0;
        player.device('wrong', 0.8);
      }
    }
    standing = on;
    seals.forEach((o, i) => {
      o.group.visible = game.lampOut && !has('bolme');
      o.mat.color.set(i < found ? '#5dffb0' : '#b36bff');
      o.mat.opacity = i < found ? 0.95 : 0.6 + Math.sin(clock * 3 + i) * 0.25;
    });
    const impact=2.35;
    const fall=THREE.MathUtils.clamp((opening-1.76)/(impact-1.76),0,1);
    const bounce=THREE.MathUtils.clamp((opening-impact)/0.65,0,1);
    carrier.y=opening<impact ? THREE.MathUtils.lerp(TOP,1.83,fall*fall) :
      THREE.MathUtils.lerp(1.83,REST,bounce)+Math.sin(bounce*Math.PI)*0.46;
    if(before>=0 && before<impact && opening>=impact && live && !has('bolme')){
      set('bolme');
      player.body().position.y=0;
      player.device('clank',1);
      player.device('slam',1);
      player.die('vana');
    }
    prop.visible=opening>=0 && carrier.y>0.75 && game.pickups.some(s=>s.item==='valve' && s.room===p.room.id);
    prop.position.set(DROP_X,carrier.y,DROP_Z+0.17*Math.sin(fall*Math.PI/2)*(1-bounce));
    prop.rotation.set(1.3*fall+bounce*4,opening*2,0.38*bounce);
    trail.visible = game.lampOut && !has('bolme');
  });
}

export const room27 = make(27, '#3d5f73', invertedRoom);
