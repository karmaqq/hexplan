import * as THREE from 'three';
import { BENCH, BRIDGE_COST, type RoomState, game } from '../Core/World';
import { batchDecor, beacon, type Box, type RoomModule, type RoomRuntime } from './RoomKit';

function buildRoom04Workshop(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'workshop';
  group.position.set(room.center.x, 0, room.center.z);

  const signal = beacon(group, BENCH.x, 1.56, BENCH.z);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const obstacles: Box[] = [];

  const mat = (color: string, metalness = 0.05, roughness = 0.85) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    materials.push(m);
    return m;
  };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const solid = (x: number, z: number, w: number, d: number, h: number) =>
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0: 0, y1: h });

  const wood = mat('#8a6240');
  const darkWood = mat('#5c4332');
  const steel = mat('#aab6c4', 0.85, 0.3);

  const BX = BENCH.x;
  const BZ = BENCH.z;
  add(box(2.4, 0.12, 1), wood, BX, 0.84, BZ);
  add(box(2.1, 0.06, 0.8), darkWood, BX, 0.3, BZ);
  for (const sx of [-1.08, 1.08]) for (const sz of [-0.4, 0.4]) add(box(0.12, 0.78, 0.12), darkWood, BX + sx, 0.39, BZ + sz);
  solid(BX, BZ, 2.4, 1, 0.9);
  add(box(0.22, 0.14, 0.18), steel, BX + 1.05, 0.97, BZ + 0.35);

  const chalk = mat('#cfe3f5');
  for (let i = -2; i <= 2; i++) add(box(0.02, 0.008, 0.7), chalk, BX + i * 0.2, 0.905, BZ);
  for (const z of [-0.22, 0.22]) add(box(1, 0.008, 0.02), chalk, BX, 0.906, BZ + z);

  const hammer = new THREE.Group();
  hammer.position.set(BX - 0.85, 0.94, BZ + 0.2);
  group.add(hammer);
  add(box(0.42, 0.05, 0.05), wood, 0.21, 0, 0, hammer);
  add(box(0.09, 0.09, 0.2), steel, 0.42, 0, 0, hammer);

  const logGeo = new THREE.CylinderGeometry(0.17, 0.17, 1.6, 10).rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) add(logGeo, wood, 2.4 + i * 0.35 + row * 0.175, 0.17 + row * 0.3, -2);
  }
  solid(2.92, -2, 1.45, 1.6, 0.95);

  add(box(1.4, 0.1, 0.16), darkWood, 1.8, 0.62, 1.8);
  for (const sx of [-0.55, 0.55]) add(box(0.1, 0.6, 0.6), darkWood, 1.8 + sx, 0.3, 1.8);
  add(logGeo, wood, 1.8, 0.82, 1.8).rotation.y = Math.PI / 2;
  solid(1.8, 1.8, 1.6, 0.6, 1);

  const closed = room.neighbors.indexOf(12);
  const angle = closed >= 0 ? room.edgeAngles[closed] : -Math.PI / 2;
  const depth = (radius * Math.sqrt(3)) / 2 - 0.35;
  const wall = new THREE.Group();
  wall.position.set(Math.cos(angle) * depth, 0, Math.sin(angle) * depth);
  wall.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  group.add(wall);
  add(box(3.2, 1.6, 0.08), darkWood, 0, 1.9, 0, wall);
  add(box(0.9, 0.22, 0.03), steel, -0.9, 2.2, 0.07, wall).rotation.z = -0.25;
  add(new THREE.TorusGeometry(0.28, 0.05, 8, 24), mat('#c9b37e'), 0.2, 1.85, 0.09, wall);
  for (const x of [0.85, 1.05, 1.25]) {
    add(box(0.05, 0.6, 0.04), steel, x, 1.9, 0.07, wall);
    add(box(0.1, 0.18, 0.06), wood, x, 1.55, 0.08, wall);
  }

  const copper=mat('#bd7544',0.62,0.35);
  const flax=mat('#d2a568');
  const enamel=mat('#1c484d',0.48,0.33);
  const bulb=mat('#ffdc93');
  bulb.emissive.set('#ffbf64');
  bulb.emissiveIntensity=2;
  const task=new THREE.PointLight('#ffbd74',18,7,1.7);
  task.position.set(BX,2.88,BZ);
  group.add(task);
  add(new THREE.CylinderGeometry(0.02,0.02,1.7,8),steel,BX,4.18,BZ);
  add(new THREE.CylinderGeometry(0.14,0.53,0.31,16),enamel,BX,3.2,BZ);
  add(new THREE.CylinderGeometry(0.49,0.49,0.05,16),bulb,BX,3.04,BZ);
  for(const side of [-1,1]){
    add(box(2.42,0.14,0.04),copper,BX,0.81,BZ+side*0.5);
    add(box(1.08,0.25,0.78),enamel,BX+side*0.55,0.6,BZ);
    add(box(0.31,0.05,0.12),copper,BX+side*0.55,0.6,BZ+0.42);
    for(const z of [-0.4,0.4]) add(box(0.17,0.11,0.17),steel,BX+side*1.08,0.06,BZ+z);
  }
  const chips=new THREE.Group();
  const chipGeo=box(1,1,1);
  geometries.push(chipGeo);
  for(let i=0;i<28;i++){
    const t=i*2.4;
    const cut=new THREE.Mesh(chipGeo,i%2?flax:darkWood);
    cut.position.set(BX+Math.sin(t),0.902,BZ+Math.cos(i*4)*0.44);
    cut.scale.set(0.05+0.022*(i%5),0.005,0.012);
    cut.rotation.y=t;
    const chip=new THREE.Mesh(chipGeo,wood);
    chip.position.set(BX+Math.sin(t)*1.3,0.012,BZ+0.7+0.36*Math.cos(t*2));
    chip.rotation.y=t;
    chip.scale.set(0.09,0.009,0.025);
    chips.add(cut,chip);
  }
  const scraps=batchDecor(group,chips,new Set());
  const jig=new THREE.Group();
  group.add(jig);
  jig.position.set(BX,0.36,BZ);
  const spars=Array.from({length:5},(_,i)=>add(new THREE.CylinderGeometry(0.065,0.065,1.76,10).rotateZ(Math.PI/2),wood,0,0,(i-2)*0.145,jig));
  const ties=[-0.58,0.58].map(x=>add(box(0.046,0.14,0.76),flax,x,0,0,jig));
  const nails=[-0.58,0.58].flatMap(x=>[-0.26,0.26].map(z=>add(new THREE.CylinderGeometry(0.03,0.018,0.04,8),steel,x,0.08,z,jig)));
  for(const x of [-1.88,1.88]) add(box(0.13,3.12,0.72),enamel,x,1.56,0.24,wall);
  for(const y of [0.18,0.92,2.87]) add(box(3.8,0.1,0.74),wood,0,y,0.24,wall);
  for(let i=0;i<7;i++){
    add(box(0.4,0.34,0.59),i%2?darkWood:wood,-1.41+i*0.47,0.43,0.28,wall);
    add(box(0.18,0.074,0.02),copper,-1.41+i*0.47,0.46,0.58,wall);
  }
  for(let i=0;i<6;i++) add(new THREE.TorusGeometry(0.31,0.031,7,22),flax,0.19,1.84,0.16+i*0.058,wall);
  for(let i=0;i<4;i++){
    const x=-1.43+i*0.27;
    add(box(0.075,0.66,0.09),wood,x,1.6,0.15,wall);
    add(box(0.17,0.22,0.068),steel,x,1.98,0.15,wall);
  }
  const rack=wall.localToWorld(new THREE.Vector3(0,0,0.24));
  obstacles.push({x:rack.x,z:rack.z,w:3.9,d:0.75,y0:0,y1:3.12,rot:wall.rotation.y});
  let work = 0;
  let wasBuilt = game.crafted;

  const paint = (m: THREE.MeshStandardMaterial, color: string, glow: number) => {
    m.color.set(color);
    m.emissive.set(color);
    m.emissiveIntensity = glow;
  };

  return {
    group,
    obstacles,
    surface: 'wood',
    focus: {
      roomId: room.id,
      focalLabel: 'Tezgâh',
      focalOffset: [BX, 0.9, BZ],
      focalYaw: 0,
      interactRadius: 2.4,
      decisionKey: 'bridge_craft',
    },
    update: (dt, _uv, player) => {
      const built = game.crafted;
      jig.visible=!built;
      const { wood: logs, rope: ropes, nails: fasteners } = game.counts;
      spars.forEach((m,i) => m.visible = i < Math.floor(spars.length * logs / BRIDGE_COST.wood));
      ties.forEach((m,i) => m.visible = i < ropes && logs > 0);
      for (const m of nails) m.visible = fasteners > 0 && logs > 0;
      const ready = logs >= BRIDGE_COST.wood && ropes >= BRIDGE_COST.rope && fasteners >= BRIDGE_COST.nails;
      const carrying = game.slots.some(item => item && item in BRIDGE_COST);
      signal(dt, !built && (!game.benchSeen || carrying || ready));
      if (built && !wasBuilt) work = 2.4;
      wasBuilt = built;

      const before = work;
      work = Math.max(0, work - dt);
      if (Math.ceil(before / 0.4) !== Math.ceil(work / 0.4)) player.cue('step', 0.7);
      hammer.rotation.z = work > 0 ? Math.abs(Math.sin(work * Math.PI * 2.5)) * 1.1 : 0;

      paint(chalk, built ? '#4dff9a' : '#7ce3ff', built ? 1 : 0.6);
    },
    dispose: () => {
      scraps.dispose();
      task.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

export const room04: RoomModule = { id: 4, build: buildRoom04Workshop };
