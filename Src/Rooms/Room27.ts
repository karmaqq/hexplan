import * as THREE from 'three';
import { ropeTension } from '../Player/Character';
import { createItemModel } from '../Player/ItemModels';
import { CONFIG, carrier, game } from '../Core/World';
import { beacon, createUse } from './RoomKit';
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
  const anchor = new THREE.Vector3(DROP_X, top - 0.59, DROP_Z);
  const ropeEnd = new THREE.Vector3();
  const ropeAxis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const fibre = theme.flat('#c9a46a', 0.15);
  const rope = kit.add(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), fibre, 0, 0, 0);
  const knot = kit.add(new THREE.SphereGeometry(0.07, 10, 8), fibre, 0, 0, 0);
  kit.group.traverse(node => {
    if (node instanceof THREE.Mesh) node.castShadow = false;
  });
  const prop = createItemModel('valve');
  prop.scale.setScalar(1.6);
  kit.group.add(prop);

  const beam = {
    origin: { value: new THREE.Vector3() },
    direction: { value: new THREE.Vector3() },
    edge: { value: 1 },
    reach: { value: CONFIG.player.uvRange },
  };
  const span = kit.apothem;
  const seals = ([[0.46, 0.26], [-0.5, 0.34], [0.17, -0.58]] as const).map(([sx, sz], i) => {
    const x = sx * span;
    const z = sz * span;
    const color = new THREE.Color('#b36bff');
    const mat = kit.keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { ...beam, color: { value: color } },
      vertexShader: `
        varying vec3 floorWorld;
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.);
          floorWorld = world.xyz;
          gl_Position = projectionMatrix * viewMatrix * world;
        }
      `,
      fragmentShader: `
        uniform vec3 origin, direction, color;
        uniform float edge, reach;
        varying vec3 floorWorld;
        void main() {
          vec3 ray = floorWorld - origin;
          float distanceToLight = length(ray);
          float cone = smoothstep(edge, mix(edge, 1., 0.3), dot(normalize(ray), direction));
          float alpha = cone * (1. - smoothstep(reach * .82, reach, distanceToLight));
          if (alpha <= .02) discard;
          gl_FragColor = vec4(color, alpha);
          #include <colorspace_fragment>
        }
      `,
    }));
    const group = new THREE.Group();
    group.position.set(x, 0.045, z);
    kit.group.add(group);
    kit.add(new THREE.TorusGeometry(0.69, 0.05, 4, 6).rotateX(Math.PI / 2), mat, 0, 0, 0, group).castShadow = false;
    for (let n = 0; n <= i; n++) {
      kit.add(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 6), mat, (n - i / 2) * 0.26, 0, 0, group).castShadow = false;
    }
    group.visible = false;
    return { x, z, group, color, world: new THREE.Vector3(p.room.center.x + x, 0.045, p.room.center.z + z) };
  });
  const scanned = new Set<number>();
  const scanRay = new THREE.Vector3();
  let found = has('bolme') ? seals.length : 0;
  let standing = -1;
  const pointer = new THREE.Group();
  knot.add(pointer);
  pointer.rotation.z = Math.PI;
  const signal = beacon(pointer, 0, 0.23, 0);
  p.tick((dt, _player, inside) => signal(dt, inside && !has('bolme') && found === seals.length && opening < 0));

  p.watch(createUse(p.room,DROP_X,DROP_Z, player => (has('bolme') || found < seals.length || opening>=0 || player.usingStation() ? null : {
    title: 'İpi çek',
    run: () => { pull = true; },
  })));

  let pull = false;
  const start = (player: Parameters<Parameters<typeof p.tick>[0]>[1]) => {
      const x = p.room.center.x + DROP_X;
      const z = p.room.center.z + DROP_Z;
      player.station(x, z + 0.6, x, z, OPEN_TIME + DROP_TIME, () => {
        opening = 0;
        sound = true;
        player.act('hang');
      });
  };

  let opening = has('bolme') ? OPEN_TIME + DROP_TIME : -1;
  let sound = false;
  carrier.y = opening < 0 ? TOP : REST;
  p.tick((dt, player, inside, px, pz, uv) => {
    if (pull) {
      pull = false;
      start(player);
    }
    if (sound) {
      sound = false;
      player.device('creak', 1);
    }
    const before = opening;
    if (opening >= 0) opening = Math.min(OPEN_TIME + DROP_TIME, opening + dt);
    if (player.roomId===p.room.id && before < OPEN_TIME + DROP_TIME && opening >= OPEN_TIME + DROP_TIME) player.device('slam', 0.8);
    const live = inside && !player.mauled;
    const release = THREE.MathUtils.smoothstep(opening, 1.94, 2.17);
    for (const { pivot, side } of flaps) pivot.rotation.z = side * release * 1.87;
    const progress = opening / (OPEN_TIME + DROP_TIME);
    const tension = ropeTension(progress);
    const grip = THREE.MathUtils.smoothstep(progress, 0.09, 0.17) * (1 - THREE.MathUtils.smoothstep(progress, 0.74, 0.86));
    if (live && opening >= 0 && opening < 2.6) {
      player.body().position.y = grip * (0.24 + tension * 0.38);
      for (const [at, gain] of [[0.65, 0.35], [1.24, 0.53], [1.87, 0.95]] as const) {
        if (before < at && opening >= at) player.device('chain', gain);
      }
      if (before < 1.94 && opening >= 1.94) player.device('unlatch', 0.9);
    }
    const raised = (seals.length - found) * 0.7;
    ropeEnd.set(DROP_X, Math.min(anchor.y - 0.06, 2.06 + raised), DROP_Z);
    if (live && grip > 0 && player.grip) {
      const hand = player.grip();
      hand.x -= p.room.center.x;
      hand.z -= p.room.center.z;
      ropeEnd.lerp(hand, grip);
    }
    knot.position.copy(ropeEnd);
    rope.position.copy(anchor).lerp(ropeEnd, 0.5);
    ropeAxis.subVectors(anchor, ropeEnd);
    rope.scale.y = Math.max(0.04, ropeAxis.length());
    rope.quaternion.setFromUnitVectors(up, ropeAxis.normalize());

    const lit = inside && uv.active && !has('bolme');
    beam.origin.value.copy(uv.origin);
    beam.direction.value.copy(uv.direction);
    beam.edge.value = Math.cos(CONFIG.player.uvAngle);
    beam.reach.value = CONFIG.player.uvRange;
    seals.forEach((seal, i) => {
      seal.group.visible = lit;
      seal.color.set(i < found ? '#5dffb0' : '#b36bff');
      if (!lit) return;
      scanRay.subVectors(seal.world, uv.origin);
      if (scanRay.length() < beam.reach.value && scanRay.normalize().dot(uv.direction) >= beam.edge.value) scanned.add(i);
    });
    const on = inside ? seals.findIndex((seal, i) => scanned.has(i) && Math.hypot(px - seal.x, pz - seal.z) < 0.66) : -1;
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
    const impact=2.57;
    const fall=THREE.MathUtils.clamp((opening-2.13)/(impact-2.13),0,1);
    const bounce=THREE.MathUtils.clamp((opening-impact)/(OPEN_TIME+DROP_TIME-impact),0,1);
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
    prop.position.set(DROP_X,carrier.y,DROP_Z+0.6*fall*(1-bounce));
    prop.rotation.set(1.3*fall+bounce*4,opening*2,0.38*bounce);
  });
}

export const room27 = make(27, '#3d5f73', invertedRoom);
