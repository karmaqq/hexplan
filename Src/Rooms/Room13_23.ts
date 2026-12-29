import { sauna } from './Sauna';
import { createItemModel } from '../Player/Inventory';
import * as THREE from 'three';
import { CONFIG, BRIDGE_BAY, basinExtent, type RoomState, ROOM_FOCUS, POOL_DEPTH, POOL_ROOMS, poolRadius, edgeAllowsPass, quarantine, game, saveGame } from '../Core/World';
import { batchDecor, beacon, breakerHandle, createRoomKit, createUse, createTheme, createMotes, createLadder, type Box, type RoomModule, type RoomRuntime } from './RoomKit';

const BREAK_AT = 0.75;
const STONE_H = 0.3;
const HUB_FACE = 1.25;
const HUB_TOP = 0.04;
const STEPS = [[6.5,3.75,2,2],[0,6.75,8.4,2],[-5.15,3.12,2,1.88],[-7,0,2,2],[-6,-3.65,2,2]];
const RAIL_H = 1.6;
const ARM_W = 1.3;
const SWITCH_ANGLE = (Math.PI * 2) / 3;
const VALVE_ANGLE = Math.PI / 3;
const ACID_Y = -0.45;
const MELT_TIME = 3.8;
const LEVER_TIME = 1.4;
const TURN_TIME = 2.6;
const TURN_SOUND = 3.1;
const HINT_TIME = 7;

const DIG_TIME = 3;
const drainedAll = () => game.openLocks.includes('drain');

export function routeHeight(room: RoomState, _x: number, _z: number): number {
  return POOL_ROOMS.includes(room.id) ? 0.07 : 0.04;
}

const polar = (r: number, deg: number) => new THREE.Vector2(Math.cos((deg * Math.PI) / 180) * r, Math.sin((deg * Math.PI) / 180) * r);

function bridgePaths(room: RoomState): Array<{ points: THREE.Vector2[]; width: number }> {
  const reach = poolRadius(CONFIG.world.hexRadius) + 0.4;
  const center = new THREE.Vector2();
  const arms = room.edgeAngles
    .filter((_, k) => room.neighbors[k] !== null && edgeAllowsPass(room.edges[k]))
    .map((a) => ({ points: [center, new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(reach)], width: ARM_W }));
  return [...arms,
    { points: [center, polar(2.1, 120)], width: 1.4 },
    { points: [polar(5.1, 120), polar(reach, 120)], width: 1.4 },
  ];
}

export function poolStones(room: RoomState): THREE.Vector2[] {
  if (room.id === 23) {
    return bridgePaths(room).flatMap(({ points }) =>
      points.slice(1).flatMap((to, i) => [0.25, 0.5, 0.75, 1].map((t) => points[i].clone().lerp(to, t))));
  }
  const stones = [new THREE.Vector2()];
  room.edgeAngles.forEach((a,i)=>{
    if(room.neighbors[i]!==null && edgeAllowsPass(room.edges[i]))
      for(const r of [2,3.8,5.35]) stones.push(new THREE.Vector2(Math.cos(a)*r,Math.sin(a)*r));
  });
  return stones;
}

export function cacheSpot(room: RoomState) {
  const way=room.edgeAngles.find((_,i)=>room.neighbors[i]===null || !edgeAllowsPass(room.edges[i])) ?? 0;
  return {x:Math.cos(way+Math.PI/7)*5.2,z:Math.sin(way+Math.PI/7)*5.2};
}

function buildPiranhaPool(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = `piranha-pool-${room.id}`;
  group.position.set(room.center.x, 0, room.center.z);
  const pool = radius * Math.cos(Math.PI/6);

  const waterGeo = new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#14606e', roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = 0.09;
  const stoneMat = new THREE.MeshStandardMaterial({color:'#8d5f37', roughness:0.95});
  group.add(water);

  const wallGeo = new THREE.CylinderGeometry(radius - 0.065, radius - 0.065, POOL_DEPTH, 6, 1, true).translate(0, -POOL_DEPTH / 2, 0);
  const bottomGeo = new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2).translate(0, -POOL_DEPTH, 0);
  const pitMat = new THREE.MeshStandardMaterial({ color:'#584942',emissive:'#422e20',emissiveIntensity:0.42,roughness:1, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshStandardMaterial({ color: '#8fa58a', roughness: 1, side: THREE.DoubleSide });
  const wet = floorMat.color.clone();
  floorMat.emissive.set('#9a7643');
  const sand = new THREE.Color('#e3c48a');
  group.add(new THREE.Mesh(wallGeo, pitMat), new THREE.Mesh(bottomGeo, floorMat));

  const drops = Array.from({ length: 80 }, () => new THREE.Vector3());
  const splashGeo = new THREE.BufferGeometry().setFromPoints(drops);
  const splashMat = new THREE.PointsMaterial({ color: '#d8f6ff', size: 0.11, transparent: true, depthWrite: false });
  const splash = new THREE.Points(splashGeo, splashMat);
  splash.visible = false;
  splash.frustumCulled = false;
  group.add(splash);

  const bath=sauna(room,radius);
  group.add(bath.group);
  const obstacles: Box[] = [...bath.obstacles];
  const height = STONE_H + POOL_DEPTH;
  const slab = new THREE.BoxGeometry(1, 1, 1);
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a15c', roughness: 0.9 });
  const amber = new THREE.MeshBasicMaterial({ color: '#e6d2a2' });
  function block(parent: THREE.Object3D, m: THREE.Material, x: number,y: number,z: number,w: number,h: number,d: number) {
    const mesh = new THREE.Mesh(slab, m);
    mesh.scale.set(w,h,d);
    mesh.position.set(x,y,z);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function bounds(x: number,z: number,w: number,d: number,rot: number,y1: number) {
    const box = { x: room.center.x+x, z: room.center.z+z,w,d,rot,y0:-POOL_DEPTH,y1 };
    obstacles.push(box);
    return box;
  }
  const stones = STEPS.map(([x,z,w,d]) => {
    const mesh = new THREE.Group();
    mesh.position.set(x,0,z);
    group.add(mesh);
    for (let px = -w/2+0.12; px < w/2-0.1; px += 0.42) block(mesh,stoneMat,px+0.08,-0.07,0,0.37,0.14,d);
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
      block(mesh,brass,sx*(w/2-0.14),-height/2-0.16,sz*(d/2-0.14),0.16,height,0.16);
      block(mesh,amber,sx*(w/2-0.14),-0.26,sz*(d/2-0.14),0.2,0.09,0.2);
    }
    for (const sz of [-1,1]) block(mesh,brass,0,-1,sz*(d/2-0.14),w,0.09,0.09).rotation.z = sz*0.55*Math.min(1,2/w);
    for (const side of [-1,1]) {
      block(mesh,brass,0,-0.1,side*(d/2+0.017),w,0.19,0.025);
    }
    return {mesh,box:bounds(x,z,w,d,0,STONE_H)};
  });
  const pump = new THREE.Group();
  group.add(pump);
  const clearance = STONE_H + 1.52;
  pump.position.set(0,clearance,6.75);
  const pumpBox = bounds(0,6.75,1.36,3,0,CONFIG.world.wallHeight);
  block(pump,stoneMat,0,2,0,1.36,4,3);
  block(pump,brass,0,0.12,0,1.4,0.24,3.02);
  for(const side of [-1,1]) {
    for(let i=-4;i<=4;i++) block(pump,amber,side*0.704,0.12,i*0.32,0.015,0.24,0.12).rotation.x=0.5;
    for(const sign of [-1,1]) block(pump,amber,side*0.69,0.56,sign*0.18,0.02,0.09,0.46).rotation.x=-sign*0.6;
  }
  const arms:number[]=[];
  const deckSource=new THREE.Group();
  const weathered = new THREE.MeshStandardMaterial({color:'#705039', roughness:0.86});
  const iron = new THREE.MeshStandardMaterial({color:'#385052', roughness:0.53, metalness:0.58});
  let bridge!:Box;
  room.edgeAngles.forEach((a,i)=>{
    const id=room.neighbors[i];
    if(id===null || !edgeAllowsPass(room.edges[i])) return;
    arms.push(a);
    const c=Math.cos(a),s=Math.sin(a);
    const axis=new THREE.Group();
    axis.rotation.y=-a;
    deckSource.add(axis);
    const solid=(r:number,side:number,w:number,d:number,base:number,top:number)=>{
      const b=bounds(c*r-s*side,s*r+c*side,w,d,-a,top);
      b.y0=base;
      return b;
    };
    const strip=(start:number,end:number,width:number,mat:THREE.Material,top:number)=>{
      const len=end-start;
      const boards=Math.ceil(len/0.42), step=len/boards;
      for (let n = 0; n < boards; n++) {
        const at = start + (n + 0.5) * step;
        const wood = mat === stoneMat && (n + i) % 4 === 1 ? weathered : mat;
        block(axis, wood, at, top - 0.07, 0, step - 0.012, 0.14, width);
        for (const sign of [-1, 1]) {
          const side = sign * (width / 2 - 0.14);
          block(axis, iron, at, top + 0.002, side, 0.052, 0.006, 0.052);
        }
      }
      solid((start+end)/2,0,len,width,top-0.14,top);
      const pairs=Math.max(1,Math.ceil(len/2));
      for(let n=0;n<pairs;n++) for(const sign of [-1,1]){
        const at=start+(n+0.5)*len/pairs;
        const side=sign*(width/2-0.1);
        const h=POOL_DEPTH+top-0.165;
        block(axis,brass,at,h/2-POOL_DEPTH,side,0.14,h,0.14);
        block(axis,amber,at,top-0.26,side,0.16,0.07,0.16);
        solid(at,side,0.14,0.14,-POOL_DEPTH,top-0.14);
      }
    };
    const dock=id===29, lip=pool-BRIDGE_BAY.landing;
    const end=dock?lip-BRIDGE_BAY.length:lip;
    strip(HUB_FACE,end,1.52,stoneMat,HUB_TOP);
    strip(lip,pool,2.55,brass,0.036);
    if(!dock) return;
    const mid=(lip+end)/2;
    bridge=solid(mid,0,BRIDGE_BAY.length,1.5,-POOL_DEPTH,-POOL_DEPTH);
    const clearance=1.56;
    const beamHeight=CONFIG.world.wallHeight-clearance;
    block(axis,stoneMat,mid,clearance+beamHeight/2,0,1.46,beamHeight,3.04);
    solid(mid,0,1.46,3.04,clearance,CONFIG.world.wallHeight);
    for(const side of [-1,1]){
      block(axis,brass,mid+side*0.74,clearance+0.13,0,0.035,0.26,3.05);
      for(let k=-4;k<=4;k++)
        block(axis,amber,mid+side*0.765,clearance+0.13,k*0.32,0.024,0.19,0.095).rotation.x=0.48;
    }
  });
  const deckBatch=batchDecor(group,deckSource,new Set([stoneMat,brass,weathered]));
  const free = room.edgeAngles.filter((_, i) => room.neighbors[i] === null || !edgeAllowsPass(room.edges[i]));
  const way = free[0] ?? 0;
  const { ladder } = createLadder({ x: Math.cos(way) * 1.3, z: Math.sin(way) * 1.3, rot: -way, height: 0.04 }, brass, stoneMat);
  const hub = new THREE.Group();
  hub.rotation.y = -way;
  group.add(hub);
  const hubRadius = HUB_FACE / Math.cos(Math.PI / 6);
  const hubGeo = new THREE.CylinderGeometry(hubRadius, hubRadius, 0.14, 6);
  const hubDeck = new THREE.Mesh(hubGeo, stoneMat);
  hubDeck.position.y = HUB_TOP - 0.07;
  hubDeck.receiveShadow = true;
  hub.add(hubDeck);
  for (let x = -0.95; x <= 0.96; x += 0.38) {
    const limit = Math.min(hubRadius - Math.abs(x) / Math.sqrt(3), hubRadius);
    block(hub, weathered, x, HUB_TOP, 0, 0.02, 0.006, 2 * limit - 0.06);
  }
  for (const x of [-0.98, 0.98]) for (const z of [-0.65, 0.65]) {
    block(hub, brass, x, HUB_TOP - 0.16 - height / 2, z, 0.18, height, 0.18);
  }
  for (let i = 0; i < 3; i++) bounds(0, 0, 2 * HUB_FACE, hubRadius, -way - i * Math.PI / 3, HUB_TOP).y0 = -0.1;
  const steps = new THREE.Group();
  steps.position.set(Math.cos(way) * 1.34, 0, Math.sin(way) * 1.34);
  steps.rotation.y = -way;
  group.add(steps);
  for (let y = -POOL_DEPTH + 0.3; y < 0; y += 0.3) block(steps, stoneMat, 0, y, 0, 0.14, 0.08, 0.8);
  for (const z of [-0.45, 0.45]) block(steps, brass, 0, (0.7 - POOL_DEPTH) / 2, z, 0.1, POOL_DEPTH + 0.7, 0.1);
  Object.assign(ladder, { base: -POOL_DEPTH, active: true });
  const pillar = (lx: number, lz: number, w: number, d: number) => {
    const x = lx * Math.cos(way) - lz * Math.sin(way);
    const z = lx * Math.sin(way) + lz * Math.cos(way);
    bounds(x, z, w, d, -way, -0.1).y0 = -POOL_DEPTH;
  };
  for (const x of [-0.98, 0.98]) for (const z of [-0.65, 0.65]) pillar(x, z, 0.18, 0.18);
  pillar(1.34, 0, 0.14, 1);
  ladder.x += room.center.x; ladder.exitX += room.center.x;
  ladder.z += room.center.z; ladder.exitZ += room.center.z;

  const shellGeo = new THREE.IcosahedronGeometry(1, 0);
  const shells = new THREE.InstancedMesh(shellGeo, amber, 90);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < shells.count; i++) {
    const r = Math.sqrt((i + 0.5) / shells.count) * (pool - 0.5), t = i * 2.399;
    dummy.position.set(Math.cos(t) * r, -POOL_DEPTH + 0.03, Math.sin(t) * r);
    dummy.scale.set(0.05 + (i % 5) * 0.022, 0.035, 0.07);
    dummy.rotation.y = t;
    dummy.updateMatrix();
    shells.setMatrixAt(i, dummy.matrix);
  }
  group.add(shells);

  const art = document.createElement('canvas');
  art.width = art.height = 256;
  const pen = art.getContext('2d');
  if (pen) {
    pen.fillStyle = '#f6f1df';
    pen.fillRect(0, 0, 256, 256);
    pen.strokeStyle = pen.fillStyle = '#15202b';
    pen.lineWidth = 13;
    pen.lineCap = pen.lineJoin = 'round';
    pen.beginPath(); pen.arc(160, 100, 17, 0, Math.PI * 2); pen.fill();
    pen.beginPath(); pen.moveTo(68, 142); pen.lineTo(138, 120); pen.stroke();
    pen.beginPath(); pen.moveTo(108, 128); pen.lineTo(96, 74); pen.lineTo(146, 62); pen.stroke();
    for (const y of [163, 188]) {
      pen.beginPath(); pen.moveTo(56, y);
      for (let x = 56; x < 200; x += 36) pen.quadraticCurveTo(x + 9, y - 15, x + 18, y), pen.quadraticCurveTo(x + 27, y + 15, x + 36, y);
      pen.stroke();
    }
    pen.strokeStyle = '#d7261e';
    pen.lineWidth = 14;
    pen.beginPath(); pen.arc(128, 128, 112, 0, Math.PI * 2); pen.stroke();
    pen.beginPath(); pen.moveTo(16, 128); pen.lineTo(240, 128); pen.stroke();
  }
  const artMap = new THREE.CanvasTexture(art);
  artMap.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshBasicMaterial({ map: artMap });
  const signGeo = new THREE.PlaneGeometry(1.5, 1.5);
  const sign = new THREE.Mesh(signGeo, signMat);
  const wallAt = free[1] ?? way;
  sign.position.set(Math.cos(wallAt) * (pool - 0.22), 1.9, Math.sin(wallAt) * (pool - 0.22));
  sign.rotation.y = Math.atan2(-Math.cos(wallAt), -Math.sin(wallAt));
  group.add(sign);

  const covered = (x:number,z:number) => arms.some(a=> Math.cos(a)*x+Math.sin(a)*z>0 && Math.abs(Math.cos(a)*z-Math.sin(a)*x)<1.74);

  const bodyGeo = new THREE.SphereGeometry(0.17, 14, 10).scale(0.5, 1, 1.5);
  const bellyGeo = new THREE.SphereGeometry(0.15, 12, 8).scale(0.52, 0.7, 1.4).translate(0, -0.055, 0.03);
  const jawGeo = new THREE.ConeGeometry(0.075, 0.15, 6).rotateX(Math.PI / 2).scale(1, 0.5, 1);
  const toothGeo = new THREE.ConeGeometry(0.011, 0.04, 4);
  const tailGeo = new THREE.ConeGeometry(0.13, 0.19, 4).rotateX(Math.PI / 2).scale(0.14, 1, 1).translate(0, 0, -0.08);
  const finGeo = new THREE.ConeGeometry(0.07, 0.14, 3).scale(0.2, 1, 1);
  const eyeGeo = new THREE.SphereGeometry(0.027, 8, 6);
  const fishMat = new THREE.MeshStandardMaterial({ color: '#566a62', roughness: 0.35, metalness: 0.55 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: '#d63b22', roughness: 0.4, metalness: 0.2 });
  const toothMat = new THREE.MeshBasicMaterial({ color: '#fff6d8' });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffd21f' });
  const school = new THREE.Group();
  school.name = 'Pirana sürüsü';
  group.add(school);
  const tails: THREE.Object3D[] = [];
  const fish = Array.from({ length: 16 }, (_, i) => {
    const f = new THREE.Group();
    f.name = 'Pirana';
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      f.add(mesh);
      return mesh;
    };
    part(bodyGeo, fishMat, 0, 0, 0);
    part(bellyGeo, bellyMat, 0, 0, 0);
    part(jawGeo, bellyMat, 0, -0.085, 0.24).rotation.x = 0.3;
    for (const x of [-0.033, 0, 0.033]) {
      part(toothGeo, toothMat, x, -0.052, 0.28);
      part(toothGeo, toothMat, x * 0.8, -0.022, 0.265).rotation.x = Math.PI;
    }
    for (const x of [-0.072, 0.072]) part(eyeGeo, eyeMat, x, 0.045, 0.17);
    part(finGeo, fishMat, 0, 0.19, -0.04).rotation.x = -0.5;
    part(finGeo, bellyMat, 0, -0.17, -0.09).rotation.x = Math.PI + 0.5;
    tails.push(part(tailGeo, fishMat, 0, 0, -0.23));
    f.scale.setScalar(0.9 + (i % 4) * 0.12);
    school.add(f);
    const r = 1.9 + Math.random() * (pool - 2.4);
    let lie = i * 2.4;
    for (let n = 0; n < 90 && covered(Math.cos(lie) * r, Math.sin(lie) * r); n++) lie += 0.07;
    const rest = new THREE.Vector3(Math.cos(lie) * r, -POOL_DEPTH + 0.09, Math.sin(lie) * r);
    return { f, r, rest, scatter: new THREE.Vector2(), a: Math.random() * Math.PI * 2, v: (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.4) };
  });

  const low = -POOL_DEPTH - 0.05;
  const pose = (surface: number) => {
    const drained = THREE.MathUtils.smoothstep(-surface, 0.15, 1.9);
    const bridged=game.openLocks.includes('bridge');
    bridge.y1=bridged?0.035:-POOL_DEPTH;
    bridge.y0=bridge.y1-0.1;
    const raised = CONFIG.world.wallHeight + 0.65;
    pumpBox.y0 = pump.position.y = THREE.MathUtils.lerp(clearance, raised, drained);
    pumpBox.y1 = Math.max(pumpBox.y0, CONFIG.world.wallHeight);
    pump.visible = pump.position.y < CONFIG.world.wallHeight + 0.04;
    for (const { mesh, box } of stones) {
      box.y1 = THREE.MathUtils.lerp(STONE_H, -POOL_DEPTH-0.12, drained);
      box.y0 = box.y1 - 0.25;
      mesh.position.y = box.y1;
      mesh.visible=box.y1>-POOL_DEPTH+0.006;
    }
    floorMat.color.copy(wet).lerp(sand, drained);
    floorMat.emissiveIntensity=0.34*drained;
    water.visible = surface > -POOL_DEPTH + 0.04;
    return drained;
  };
  let time = 0;
  let surface = drainedAll() ? low : -0.12;
  let flop = drainedAll()?1:0;
  let struggle = 0;
  let wet0 = false;
  let dispersal = 0;
  let bite = 0;
  let burst = 0;
  const at = new THREE.Vector2();
  const crumble = STEPS.map(() => -1);
  let occupied=false;
  pose(surface);
  if (drainedAll()) fish.forEach((s, i) => {
    s.f.position.copy(s.rest);
    s.f.rotation.set(0, i * 1.7, Math.PI / 2);
  });
  water.position.y = surface;
  const spot = cacheSpot(room);
  const cache = new THREE.Group();
  cache.position.set(spot.x, -POOL_DEPTH, spot.z);
  cache.rotation.y = Math.atan2(-spot.x,-spot.z);
  group.add(cache);
  const timber = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.85 });
  const gilt = new THREE.MeshStandardMaterial({ color: '#e0b341', roughness: 0.3, metalness: 0.8, emissive: '#5a3d00' });
  const grain = new THREE.MeshStandardMaterial({ color: '#c9a869', roughness: 1 });
  const piece = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };
  const mound = piece(new THREE.SphereGeometry(0.55, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), grain, 0, 0, 0, cache);
  const coin = piece(new THREE.BoxGeometry(0.14, 0.09, 0.14), gilt, 0.1, 0.5, 0, mound);
  coin.rotation.set(0.5, 0.6, 0.3);
  const chest = new THREE.Group();
  cache.add(chest);
  piece(new THREE.BoxGeometry(0.62, 0.055, 0.42), timber, 0, 0.03, 0, chest);
  for (const x of [-0.283, 0.283]) piece(new THREE.BoxGeometry(0.054, 0.23, 0.42), timber, x, 0.165, 0, chest);
  for (const z of [-0.185, 0.185]) {
    piece(new THREE.BoxGeometry(0.57, 0.23, 0.05), timber, 0, 0.165, z, chest);
    for (const x of [-0.23, 0.23]) {
      piece(new THREE.BoxGeometry(0.055, 0.24, 0.013), gilt, x, 0.165, z + Math.sign(z) * 0.028, chest);
    }
  }
  for (const z of [-0.19, 0.19]) piece(new THREE.BoxGeometry(0.63, 0.028, 0.042), gilt, 0, 0.272, z, chest);
  timber.side=THREE.DoubleSide;
  const lid = new THREE.Group();
  lid.position.set(0, 0.28, -0.21);
  chest.add(lid);
  piece(new THREE.BoxGeometry(0.62,0.038,0.42),timber,0,0,0.21,lid);
  piece(new THREE.CylinderGeometry(0.21, 0.21, 0.62, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), timber, 0, 0, 0.21, lid);
  piece(new THREE.BoxGeometry(0.1, 0.12, 0.04), gilt, 0, 0, 0.43, lid);
  const gem = createItemModel('coreWater');
  gem.position.set(0, 0.27, 0);
  chest.add(gem);
  const flag = beacon(cache, 0, 0.56, 0, '#37c8ff');
  const buried = () => game.pickups.find((p) => p.item === 'coreWater' && p.room === room.id && p.y === 1);
  let dug = 0;
  let digging = false;
  let openingCache = false;
  let lidOpen = 0;
  let beat = 0;
  const dig = createUse(room, spot.x, spot.z, (player) => {
    const find = buried();
    if (!find || !drainedAll() || digging || player.usingStation() || player.position.y>-POOL_DEPTH+0.32) return null;
    if (dug === 0) return {
      title: 'Kaz',
      run: () => {
        const x = room.center.x + spot.x;
        const z = room.center.z + spot.z;
        player.station(x + Math.sin(cache.rotation.y)*0.92, z + Math.cos(cache.rotation.y)*0.92, x, z, DIG_TIME, () => {
          digging = true;
          player.act('dig');
          beat = 0;
        });
      },
    };
    if (openingCache) return null;
    if (lidOpen < 0.75) return { title: 'Sandığı aç', run: () => {
      openingCache = true;
      player.device('creak', 0.55);
    } };
    return {
      title: 'Su Çekirdeğini al',
      run: () => {
        const free = game.slots.indexOf(null);
        if (free < 0) {
          player.device('wrong', 0.7);
          return;
        }
        game.slots[free] = 'coreWater';
        game.pickups.splice(game.pickups.indexOf(find), 1);
        player.act('reach');
        player.device('correct', 0.9);
        saveGame();
      },
    };
  });
  dig.at.y = -POOL_DEPTH + 0.9;
  const calm = new THREE.Color('#14606e');
  const bloody = new THREE.Color('#6e1f22');
  const goal = new THREE.Vector3();
  return {
    group,
    obstacles,
    ladders: [ladder,bath.ladder],
    surface: drainedAll() ? 'floor' : 'water',
    focus: { roomId: room.id, focalLabel: 'Pirana Havuzu', focalOffset: [0, 0.35, 0], focalYaw: 0, interactRadius: 3.6, decisionKey: 'piranha_crossing' },
    prompt: () => {
      const prompt = dig.prompt();
      if (!prompt) return bath.prompt();
      if (prompt) prompt.at = (lidOpen > 0.75 ? gem : chest).getWorldPosition(new THREE.Vector3()).add(
        new THREE.Vector3(0, lidOpen > 0.75 ? 0.81 : dug > 0 ? 0.56 : 0.85, 0),
      );
      return prompt;
    },
    update: (dt, _uv, player) => {
      dig.follow(player);
      const find = buried();
      if (!find) dug = 1;
      flag(dt, player.previewTime === undefined && drainedAll() && !!find && !digging);
      if (digging) {
        dug = Math.min(1, dug + dt / DIG_TIME);
        if ((beat -= dt) <= 0) {
          beat = 0.55;
          player.device('dig', 0.34);
        }
        if (dug >= 1) {
          digging = false;
          player.device('creak', 0.8);
          player.device('reveal', 0.9);
        }
      }
      mound.scale.set(1 - dug * 0.3, Math.max(0.05, 0.6 * (1 - dug)), 1 - dug * 0.3);
      mound.visible = dug < 1;
      chest.visible = dug > 0 || !find;
      chest.position.y = -0.3 + 0.3 * dug;
      if (!find) chest.position.y = 0;
      if (openingCache || !find) lidOpen = Math.min(1, lidOpen + dt * 2.8);
      if (lidOpen >= 1) openingCache = false;
      lid.rotation.x = -1.9 * THREE.MathUtils.smoothstep(lidOpen, 0, 1);
      gem.visible = lidOpen > 0.2 && !!find;
      gem.rotation.y += dt;
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      surface = THREE.MathUtils.damp(surface, drainedAll() ? low : -0.12, 1.15, dt);
      pose(surface);
      const dry = drainedAll();
      bath.update(dt,time,player,dry);
      if (dry || occupied !== inside || player.mauled) crumble.fill(-1);
      occupied=inside;
      const inPit = inside && py < -0.3 && basinExtent(px, pz) < pool;
      const inWater = inPit && !dry;
      if (inWater && struggle === 0) {
        at.set(px, pz);
        player.cue('fail', 1.4);
      }
      struggle = inWater ? struggle + dt : 0;
      if (inWater && !wet0) {
        player.device('splash', 1);
        burst = 0.7;
      }
      if (wet0 && !inWater && !dry) {
        dispersal = 1.25;
        fish.forEach((s, i) => {
          const bearing = i * 2.39996;
          const reach = 2.1 + (i % 5) * 0.55;
          s.scatter.set(s.f.position.x + Math.cos(bearing) * reach, s.f.position.z + Math.sin(bearing) * reach);
          s.scatter.clampLength(1.15, radius * 0.76);
        });
      }
      if (inWater || dry) dispersal = 0;
      else dispersal = Math.max(0, dispersal - dt);
      wet0 = inWater;
      bite -= dt;
      if (inWater && struggle > 0.4 && bite <= 0) {
        bite = 0.32 - Math.min(0.2, struggle * 0.06);
        player.device('chomp', 0.8);
      }
      burst = Math.max(0, burst - dt);
      tails.forEach((tail, i) => (tail.rotation.y = dry ? 0 : Math.sin(time * (inWater ? 26 : 9) + i) * 0.55));

      for (let i = 0; i < stones.length; i++) {
        const { mesh, box } = stones[i];
        const [x, z, w, d] = STEPS[i];
        const on = inside && !dry && Math.abs(px - x) < w / 2 && Math.abs(pz - z) < d / 2 && Math.abs(py - box.y1) < 0.12;
        if (on && !player.mauled && i!==1 && crumble[i] < 0) {
          crumble[i] = 0;
          player.device('creak', 0.9);
        }
        if (crumble[i] < 0) {
          mesh.rotation.set(0,0,0);
          continue;
        }
        const before = crumble[i];
        crumble[i] += dt;
        const age=crumble[i];
        const recover=THREE.MathUtils.smootherstep(age,3.5,4.95);
        const sink=THREE.MathUtils.clamp((age-BREAK_AT)/0.7,0,1);
        const fall=(POOL_DEPTH+STONE_H+0.08)*sink*sink*(1-recover);
        if(inside && before<3.6 && age>=3.6) player.device('bubble',0.38);
        if(inside && before<4.9 && age>=4.9) player.device('creak',0.36);
        if (before < BREAK_AT && crumble[i] >= BREAK_AT) {
          player.device('splash', 0.7);
          burst = 0.7;
          at.set(x, z);
        }
        if(fall>=POOL_DEPTH+STONE_H-0.01) mesh.visible=false;
        box.y1 -= fall;
        box.y0 -= fall;
        mesh.position.y -= fall;
        const shake=Math.sin(age*38)*0.042*Math.min(1,age/BREAK_AT);
        mesh.rotation.z = age<BREAK_AT ? shake : (i%2?1:-1)*0.46*sink*(1-recover);
        mesh.rotation.x = Math.sin(age*4)*0.18*sink*(1-recover);
        if (crumble[i] > 5) crumble[i] = -1;
      }

      const sunk = dry ? THREE.MathUtils.smoothstep(-surface, 0.5, POOL_DEPTH - 0.15) : 0;
      if(dry && surface < -POOL_DEPTH+0.12) flop=Math.min(1,flop+dt*1.45);
      fish.forEach((s, i) => {
        if (dry && surface < -POOL_DEPTH + 0.12) {
          s.f.position.copy(s.rest);
          const kick = Math.sin(flop*17+i)*(1-flop);
          s.f.position.y+=Math.abs(kick)*0.16;
          s.f.rotation.set(kick*0.35, i * 1.7, Math.PI / 2+kick*0.65);
          return;
        }
        s.a += s.v * dt * (inside ? 2.4 : 1) * (1 - sunk);
        if (inWater) {
          const a = i * 2.4 + time * (6 + (i % 5));
          const r = 0.25 + Math.abs(Math.sin(time * 9 + i)) * Math.max(0.15, 1.3 - struggle * 0.6);
          goal.set(px + Math.cos(a) * r, surface - 0.4 + (i % 7) * 0.06 + Math.sin(time * 11 + i) * 0.15, pz + Math.sin(a) * r);
          s.f.position.lerp(goal, 1 - Math.exp(-(2 + struggle * 4) * dt));
          s.f.lookAt(room.center.x + px, py + 0.9, room.center.z + pz);
        } else if (dispersal > 0) {
          goal.set(s.scatter.x, surface - 0.32 - (i % 4) * 0.07, s.scatter.y);
          s.f.lookAt(room.center.x + goal.x, goal.y, room.center.z + goal.z);
          s.f.position.lerp(goal, 1 - Math.exp(-2.7 * dt));
          s.a = Math.atan2(s.f.position.z, s.f.position.x);
          s.r = Math.hypot(s.f.position.x, s.f.position.z);
        } else {
          const jump = inside && !dry ? Math.max(0, Math.sin(time * 1.7 + s.r * 9) - 0.93) * 6 : 0;
          goal.set(Math.cos(s.a) * s.r, Math.max(s.rest.y, surface - 0.24 + jump), Math.sin(s.a) * s.r).lerp(s.rest, sunk);
          s.f.position.lerp(goal, 1 - Math.exp(-5 * dt));
          s.f.rotation.set(0, s.v > 0 ? -s.a : Math.PI - s.a, sunk * Math.PI / 2);
        }
      });

      splash.visible = inWater || (burst > 0 && !dry);
      if (splash.visible) {
        const cx = inWater ? px : at.x, cz = inWater ? pz : at.y;
        const position = splashGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
          const t = (time * 1.8 + i * 0.137) % 1;
          const a = i * 2.39;
          const r = 0.2 + t * (0.5 + (i % 4) * 0.2);
          position.setXYZ(i, cx + Math.cos(a) * r, surface + Math.sin(t * Math.PI) * (0.3 + (i % 5) * 0.14), cz + Math.sin(a) * r);
        }
        position.needsUpdate = true;
      }
      waterMat.color.copy(calm).lerp(bloody, Math.min(1, Math.max(0, struggle - 0.8) / 1.5));
      water.position.y = surface + Math.sin(time * (inWater ? 14 : 1.5)) * (inWater ? 0.04 : 0.012);

      if (struggle >= 2.5) {
        struggle = 0;
        player.die?.('pirana');
      }
    },
    dispose: () => {
      bath.dispose();
      dig.dispose();
      cache.traverse(node=>{if(node instanceof THREE.Mesh && [grain,gilt,timber].includes(node.material)) node.geometry.dispose();});
      for(const mat of [grain,gilt,timber]) mat.dispose();
      artMap.dispose();
      shells.dispose();
      deckBatch.dispose();
      [slab, hubGeo, shellGeo, signGeo, bellyGeo, jawGeo, toothGeo, finGeo, eyeGeo, waterGeo, bodyGeo, tailGeo, wallGeo, bottomGeo, splashGeo].forEach((g) => g.dispose());
      [signMat, bellyMat, toothMat, eyeMat, amber, brass, weathered, iron, waterMat, stoneMat, fishMat, pitMat, splashMat, floorMat].forEach((m) => m.dispose());
    },
  };
}

function buildValveBridge(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'valve-bridge');
  const theme = createTheme(kit, room, radius);
  const { hex, ring } = theme;
  const pool = poolRadius(radius);
  const acid = theme.flat('#22c81e', 0.4);
  const acidDeep = theme.flat('#146b1c', 0.5);
  const froth = theme.flat('#86f03c', 0.6);
  const amber = theme.flat('#ffb020', 0.6);
  const deck = theme.flat('#344541', 0, 0.52);
  const treads = new THREE.Group();
  const grip = kit.keep(new THREE.BoxGeometry(1, 1, 1));
  acid.transparent = true;
  acid.opacity = 0.9;
  acid.depthWrite = false;
  acidDeep.side = THREE.DoubleSide;

  kit.add(new THREE.CylinderGeometry(pool, pool, POOL_DEPTH, 48, 1, true), acidDeep, 0, -POOL_DEPTH / 2, 0);
  kit.add(new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2), acidDeep, 0, -POOL_DEPTH, 0);
  const surfaceGeo = new THREE.RingGeometry(0.01, pool - 0.02, 48, 14).rotateX(-Math.PI / 2);
  const surface = kit.add(surfaceGeo, acid, 0, ACID_Y, 0);
  surface.castShadow = false;
  const rest = Float32Array.from(surfaceGeo.attributes.position.array);
  kit.add(new THREE.TorusGeometry(pool + 0.04, 0.12, 6, 48).rotateX(Math.PI / 2), theme.steel, 0, 0.02, 0);
  kit.add(new THREE.TorusGeometry(pool - 0.04, 0.035, 6, 48).rotateX(Math.PI / 2), acid, 0, ACID_Y + 0.04, 0);

  const bubbleGeo = kit.keep(new THREE.IcosahedronGeometry(1, 1));
  const bubbles = Array.from({ length: 70 }, () => {
    const mesh = new THREE.Mesh(bubbleGeo, froth);
    kit.group.add(mesh);
    return { mesh, x: 0, z: 0, age: Math.random(), life: 0.6 + Math.random() * 1.4, size: 0.05 + Math.random() * 0.17 };
  });
  const scatter = (b: (typeof bubbles)[number]) => {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (pool - 0.35);
    b.x = Math.cos(a) * r;
    b.z = Math.sin(a) * r;
  };
  bubbles.forEach(scatter);
  const fumes = createMotes(kit, 220, '#9dff5c', 0.16, 0.35);
  const melt = createMotes(kit, 130, '#d9ff8a', 0.13, 0.95);
  melt.points.visible = false;

  const box = (x: number, z: number, w: number, d: number, y0: number, y1: number, rot: number) =>
    kit.obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0, y1, rot });

  let lift = 0.012;
  bridgePaths(room).forEach(({ points, width }) => {
    points.slice(1).forEach((to, i) => {
      const from = points[i];
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const span = from.distanceTo(to);
      const length = span + width * 0.6;
      const rot = -Math.atan2(to.y - from.y, to.x - from.x);
      const slab = new THREE.Group();
      slab.position.set(mid.x, (lift += 0.004), mid.y);
      slab.rotation.y = rot;
      kit.group.add(slab);
      kit.add(new THREE.BoxGeometry(length, 0.14, width), deck, 0, -0.07, 0, slab);
      for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(span, 0.03, 0.08), amber, 0, 0.002, s * (width / 2 - 0.08), slab);
      const treadBank = new THREE.Group();
      treadBank.position.copy(slab.position);
      treadBank.rotation.y = rot;
      treads.add(treadBank);
      for (let x = -span / 2 + 0.22; x < span / 2 - 0.12; x += 0.32) {
        const bar = kit.add(grip, theme.dark, x, 0.004, 0, treadBank);
        bar.scale.set(0.072, 0.012, width - 0.32);
      }
      hex(0.3, POOL_DEPTH, theme.dark, 0, -POOL_DEPTH / 2 - 0.14, 0, slab);
      ring(0.34, amber, 0, ACID_Y + 0.14, 0, slab);
      box(mid.x, mid.y, length, width, -0.3, 0, rot);
    });
  });
  kit.keep(batchDecor(kit.group, treads, new Set()));
  hex(1.2, 0.16, deck, 0, -0.05, 0);
  ring(1.05, amber, 0, 0.04, 0);

  const from = pool - 0.1;
  const length = radius - from;
  for (const edgeAngle of room.edgeAngles) {
    const a = edgeAngle + Math.PI / 6;
    const x = Math.cos(a) * (from + length / 2);
    const z = Math.sin(a) * (from + length / 2);
    for (const y of [RAIL_H * 0.5, RAIL_H - 0.04]) kit.add(new THREE.BoxGeometry(length, 0.08, 0.08), theme.steel, x, y, z).rotation.y = -a;
    for (let r = from; r <= radius; r += 1.2) {
      hex(0.08, RAIL_H, theme.dark, Math.cos(a) * r, RAIL_H / 2, Math.sin(a) * r);
      hex(0.11, 0.1, acid, Math.cos(a) * r, RAIL_H + 0.05, Math.sin(a) * r);
    }
    box(x, z, length, 0.25, -POOL_DEPTH, RAIL_H, -a);
  }

  theme.freeWalls.forEach((angle) => {
    theme.pipes(angle, acid, 3.6);
    theme.hive(angle, acid, 0, 2.3);
    const spout = theme.at(angle, kit.face - 0.5);
    for (const x of [-3, 3]) {
      hex(0.45, 1.6, theme.steel, x, 0.8, 0, spout);
      hex(0.36, 0.5, acid, x, 1.85, 0, spout);
      hex(0.5, 0.18, theme.dark, x, 2.2, 0, spout);
      kit.solid(spout.position.x + Math.cos(spout.rotation.y) * x, spout.position.z - Math.sin(spout.rotation.y) * x, 0.8, 0.8, 2.3);
    }
  });

  const post = (angle: number, r: number) => {
    const group = theme.at(angle, r);
    hex(0.55, 0.1, theme.dark, 0, 0.05, 0, group);
    hex(0.34, 1.1, theme.steel, 0, 0.6, 0, group, 0.28);
    ring(0.42, amber, 0, 0.12, 0, group);
    kit.solid(group.position.x, group.position.z, 0.6, 0.6, 1.1);
    return group;
  };
  const switchPost = post(SWITCH_ANGLE, pool + 2);
  const moveBreaker = breakerHandle(kit, theme, switchPost);
  const switchMark = beacon(switchPost, 0, 2.1, 0.12);
  for (const r of [2.45, 4.75]) {
    const at = polar(r, 120);
    kit.add(new THREE.BoxGeometry(0.12, 0.045, 1.4), amber, at.x, 0.044, at.y).rotation.y = -SWITCH_ANGLE;
  }
  const landing = polar(3.6, 120);
  const bypass = new THREE.Group();
  bypass.position.set(landing.x, -0.66, landing.y);
  bypass.rotation.y = -SWITCH_ANGLE;
  kit.group.add(bypass);
  kit.add(new THREE.BoxGeometry(2.2, 0.14, 1.4), theme.steel, 0, -0.07, 0, bypass);
  const safeEdge = theme.flat('#6cff9a', 0.85);
  for (const side of [-1, 1]) kit.add(new THREE.BoxGeometry(2.2, 0.025, 0.06), safeEdge, 0, 0.012, side * 0.63, bypass);
  const returnDeck = { x: room.center.x + landing.x, z: room.center.z + landing.y, w: 2.2, d: 1.4, rot: -SWITCH_ANGLE, y0: -3, y1: -3 };
  kit.obstacles.push(returnDeck);
  const valve = post(VALVE_ANGLE, pool + 2);
  const signal = beacon(valve, 0, 1.65, 0);
  const wheel = new THREE.Group();
  valve.add(wheel);
  wheel.position.y = 1.31;
  const handle = createItemModel('valve');
  handle.scale.setScalar(2.1);
  handle.rotation.x = -Math.PI / 2;
  wheel.add(handle);

  const fitted = () => game.openLocks.includes('vana') || drainedAll();
  wheel.visible = fitted();
  kit.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 6), amber, 0, 1.17, 0, valve);
  kit.add(new THREE.BoxGeometry(0.16, 0.04, 0.16), theme.dark, 0, 1.235, 0, valve);
  const hint = document.createElement('div');
  hint.className = 'hud-card lesson';
  hint.textContent = 'Balıklar artık susuz. Havuzun ortasına giden yol açıldı.';
  document.getElementById('app')?.append(hint);
  let turning = -1;
  let fitting = -1;
  let fittingSlot = -1;
  let fade = 0;
  const slot = createUse(room, Math.cos(VALVE_ANGLE) * (pool + 1.6), Math.sin(VALVE_ANGLE) * (pool + 1.6), (player) => {
    if (drainedAll() || turning >= 0 || fitting >= 0 || player.usingStation()) return null;
    if (!fitted()) return {
      title: 'Vana yuvası',
      run: game.slots[game.selected] === 'valve' ? () => {
        const slotIndex = game.selected;
        const cos = Math.cos(VALVE_ANGLE);
        const sin = Math.sin(VALVE_ANGLE);
        const x = room.center.x + cos * (pool + 1.3);
        const z = room.center.z + sin * (pool + 1.3);
        player.station(x, z, x + cos, z + sin, 1.5, () => {
          if (game.slots[slotIndex] !== 'valve') return;
          fitting = 0;
          fittingSlot = slotIndex;
          player.act('placeTop');
        });
      } : undefined,
    };
    return {
      title: 'Vanayı çevir',
      run: () => {
        const cos = Math.cos(VALVE_ANGLE);
        const sin = Math.sin(VALVE_ANGLE);
        const x = room.center.x + cos * (pool + 1.1);
        const z = room.center.z + sin * (pool + 1.1);
        player.station(x, z, x + cos, z + sin, TURN_TIME, () => {
          turning = 0;
          player.act('valve');
          player.device('valve', 1);
        });
      },
    };
  });

  let throwing = -1;
  const use = createUse(room, Math.cos(SWITCH_ANGLE) * (pool + 1), Math.sin(SWITCH_ANGLE) * (pool + 1), (player) => {
    if (quarantine.armed || quarantine.left <= 0 || throwing >= 0 || player.usingStation() ||
        Math.abs(player.position.y) > 0.12 || Math.hypot(player.position.x - room.center.x, player.position.z - room.center.z) < pool) return null;
    return {
      title: 'Karantina şalteri',
      run: () => {
        const cos = Math.cos(SWITCH_ANGLE);
        const sin = Math.sin(SWITCH_ANGLE);
        const x = room.center.x + cos * (pool + 1.1);
        const z = room.center.z + sin * (pool + 1.1);
        player.station(x, z, x + cos, z + sin, LEVER_TIME, () => {
          throwing = 0;
          player.act('lower');
        });
      },
    };
  }, Math.cos(SWITCH_ANGLE) * (pool + 1.8), Math.sin(SWITCH_ANGLE) * (pool + 1.8), 1.86);

  let time = 0;
  let burn = 0;
  let pop = 0;
  let sizzle = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
    prompt: () => use.prompt() ?? slot.prompt(),
    update: (dt, _uv, player) => {
      use.follow(player);
      slot.follow(player);
      wheel.visible = fitted();
      signal(dt, !drainedAll() && quarantine.left <= 0);
      switchMark(dt, quarantine.left > 0 && !quarantine.armed && throwing < 0);
      if (turning >= 0) {
        turning += dt;
        wheel.rotation.y = -THREE.MathUtils.smoothstep(turning / TURN_TIME, 0.08, 0.92) * Math.PI * 4;
        if (turning >= TURN_SOUND) {
          turning = -1;
          if (!drainedAll()) game.openLocks.push('drain');
          hint.classList.add('on');
          fade = window.setTimeout(() => hint.classList.remove('on'), HINT_TIME * 1000);
          saveGame();
        }
      }
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      const touching = inside && py < ACID_Y && Math.hypot(px, pz) < pool;

      if (fitting >= 0) {
        fitting += dt;
        if (fitting >= 0.84) {
          fitting = -1;
          if (game.slots[fittingSlot] === 'valve') {
            game.slots[fittingSlot] = null;
            game.openLocks.push('vana');
            player.device('fuseIn', 0.55);
            saveGame();
          }
          fittingSlot = -1;
        }
      }
      const secured = game.openLocks.includes('kasa');
      if (quarantine.left <= 0) throwing = -1;
      let up = quarantine.armed || secured ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
        if (!quarantine.armed && throwing >= LEVER_TIME * 0.7) {
          quarantine.armed = true;
          player.device('breaker', 0.52);
        }
        if (throwing > LEVER_TIME) throwing = -1;
      }
      moveBreaker(up, quarantine.left > 0);
      const safe = quarantine.armed || secured;
      bypass.position.y = THREE.MathUtils.damp(bypass.position.y, safe ? 0.025 : -0.66, 13, dt);
      bypass.visible = bypass.position.y > -0.5;
      returnDeck.y1 = safe && bypass.position.y > -0.03 ? 0 : -3;
      returnDeck.y0 = returnDeck.y1 - 0.14;

      const position = surfaceGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < position.count; i++) {
        const x = rest[i * 3];
        const z = rest[i * 3 + 2];
        const thrash = touching ? Math.max(0, 1 - Math.hypot(x - px, z - pz) / 2) * Math.sin(time * 16 + x * 5) * 0.14 : 0;
        position.setY(i, Math.sin(x * 1.7 + time * 2.1) * 0.045 + Math.cos(z * 2.3 - time * 1.6) * 0.04 + thrash);
      }
      position.needsUpdate = true;
      surfaceGeo.computeVertexNormals();
      acid.emissiveIntensity = 0.4 + Math.sin(time * 2.4) * 0.1;

      bubbles.forEach((b, i) => {
        b.age += dt / b.life * (touching ? 1.8 : 1);
        if (b.age >= 1) {
          b.age = 0;
          scatter(b);
          if (touching && i % 2) {
            b.x = px + (Math.random() - 0.5) * 1.4;
            b.z = pz + (Math.random() - 0.5) * 1.4;
          }
        }
        b.mesh.position.set(b.x, ACID_Y + b.age * 0.1, b.z);
        b.mesh.scale.setScalar(b.size * Math.sin(Math.min(1, b.age * 1.15) * Math.PI * 0.85) + 0.001);
      });
      fumes.place((i) => {
        const a = i * 2.39;
        const r = ((i * 0.618) % 1) * (pool - 0.3);
        const t = (time * 0.22 + i * 0.0731) % 1;
        return [Math.cos(a) * r + Math.sin(time + i) * 0.1, ACID_Y + t * 1.7, Math.sin(a) * r];
      });
      if (inside && (pop -= dt) <= 0) {
        pop = 0.18 + Math.random() * 0.5;
        player.device('bubble', 0.5);
      }

      if (touching && burn === 0) player.device('sizzle', 1);
      burn = inside && (touching || (burn > 0 && py < -0.3)) ? burn + dt : 0;
      melt.points.visible = burn > 0;
      if (burn > 0) {
        const k = Math.min(1, burn / MELT_TIME);
        player.melt(k);
        if ((sizzle -= dt) <= 0) {
          sizzle = 0.5 - k * 0.3;
          player.device('sizzle', 0.7);
        }
        melt.place((i) => {
          const t = (time * 1.6 + i * 0.083) % 1;
          const a = i * 2.4;
          const r = 0.15 + t * (0.3 + (i % 4) * 0.16);
          return [px + Math.cos(a) * r, ACID_Y + Math.sin(t * Math.PI) * (0.25 + (i % 6) * 0.14), pz + Math.sin(a) * r];
        });
        if (burn >= MELT_TIME) {
          burn = 0;
          melt.points.visible = false;
          player.melt(0);
          player.die('asit');
        }
      }
    },
    dispose: () => {
      use.dispose();
      slot.dispose();
      window.clearTimeout(fade);
      hint.remove();
      kit.dispose();
    },
  };
}

export const room13: RoomModule = { id: 13, build: buildPiranhaPool };
export const room23: RoomModule = { id: 23, build: buildValveBridge };
