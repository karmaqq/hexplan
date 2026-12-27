import * as THREE from 'three';
import { CONFIG, basinExtent, type RoomState, ROOM_FOCUS, POOL_DEPTH, POOL_ROOMS, poolRadius, edgeAllowsPass, quarantine, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, drawPipe, createUse, createTheme, createMotes, type Box, type RoomModule, type RoomRuntime } from './RoomKit';

const STONE = 1.8;
const STONE_H = 0.3;
const STEPS = [[6.5,3.75,2,2],[0,6.75,8.4,2],[-6.35,3.8,2,2],[-7,0,2,2],[-6,-3.65,2,2]];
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
const PIT_TIME = 1.2;
const DRY_TOP = 0.025;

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
  return [...arms, { points: [center, polar(2.8, 90), polar(4.8, 135), polar(reach, 120)], width: 1 }];
}

export function poolStones(room: RoomState): THREE.Vector2[] {
  if (room.id === 23) {
    return bridgePaths(room).flatMap(({ points }) =>
      points.slice(1).flatMap((to, i) => [0.25, 0.5, 0.75, 1].map((t) => points[i].clone().lerp(to, t))));
  }
  const stones = [new THREE.Vector2()];
  room.edgeAngles.forEach((a,i)=>{
    if(room.neighbors[i]!==null && edgeAllowsPass(room.edges[i]))
      for(const r of [2,4,6,7.2]) stones.push(new THREE.Vector2(Math.cos(a)*r,Math.sin(a)*r));
  });
  return stones;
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
  const stoneMat = new THREE.MeshStandardMaterial({color:'#415960', roughness:0.58,metalness:0.28});
  group.add(water);

  const wallGeo = new THREE.CylinderGeometry(radius, radius, POOL_DEPTH, 6, 1, true).translate(0, -POOL_DEPTH / 2, 0);
  const bottomGeo = new THREE.CircleGeometry(radius, 6, Math.PI/6).rotateX(-Math.PI / 2).translate(0, -POOL_DEPTH, 0);
  const pitMat = new THREE.MeshStandardMaterial({ color: '#0b2a31', roughness: 1, side: THREE.DoubleSide });
  const floorMat = new THREE.MeshBasicMaterial({ color: '#0b2a31' });
  const wet = floorMat.color.clone();
  const black = new THREE.Color('#020303');
  group.add(new THREE.Mesh(wallGeo, pitMat), new THREE.Mesh(bottomGeo, floorMat));

  const shrine = new THREE.Group();
  const crown = new THREE.TorusGeometry(0.65, 0.035, 6, 12).rotateX(Math.PI / 2);
  const shard = new THREE.OctahedronGeometry(0.11).scale(1, 2.8, 1);
  const azure = new THREE.MeshBasicMaterial({ color: '#67eaff' });
  shrine.add(new THREE.Mesh(crown, azure));
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const spire = new THREE.Mesh(shard, azure);
    spire.position.set(Math.sin(a) * 0.65, 0.17, Math.cos(a) * 0.65);
    shrine.add(spire);
  }
  group.add(shrine);
  const drops = Array.from({ length: 80 }, () => new THREE.Vector3());
  const splashGeo = new THREE.BufferGeometry().setFromPoints(drops);
  const splashMat = new THREE.PointsMaterial({ color: '#d8f6ff', size: 0.11, transparent: true, depthWrite: false });
  const splash = new THREE.Points(splashGeo, splashMat);
  splash.visible = false;
  splash.frustumCulled = false;
  group.add(splash);

  const obstacles: Box[] = [];
  const height = STONE_H + POOL_DEPTH;
  const slab = new THREE.BoxGeometry(1, 1, 1);
  const brass = new THREE.MeshStandardMaterial({ color: '#d38549', metalness: 0.56, roughness: 0.38 });
  const amber = new THREE.MeshBasicMaterial({ color: '#ffc369' });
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
    block(mesh,stoneMat,0,-height/2,0,w,height,d);
    for (const side of [-1,1]) {
      block(mesh,brass,0,-0.1,side*d/2,w,0.19,0.025);
      for(const end of [-1,1]) block(mesh,amber,end*(w/2-0.26),0.005,side*(d/2-0.12),0.34,0.01,0.055);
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
  const arms: number[] = [];
  const spans: {mesh:THREE.Mesh;box:Box}[] = [];
  let raft!: Box;
  room.edgeAngles.forEach((a,i)=>{
    const id = room.neighbors[i];
    if(id===null || !edgeAllowsPass(room.edges[i])) return;
    arms.push(a);
    const strip = (start:number,end:number,width:number,top:number,mat: THREE.Material) => {
      const r = (start+end)/2, x = r*Math.cos(a), z = r*Math.sin(a);
      const mesh=block(group,mat,x,top-height/2,z,end-start,height,width);
      mesh.rotation.y=-a;
      const box=bounds(x,z,end-start,width,-a,top);
      return {mesh,box};
    };
    const dock=id===29;
    const end=pool-(dock?2.4:0);
    strip(0,end,1.38,0.014+i*0.001,stoneMat);
    strip(end-1.94,end,dock?3.05:2.55,0.03,brass);
    spans.push(strip(0,end,STONE,-POOL_DEPTH,stoneMat));
    if(dock) {
      raft=bounds(Math.cos(a)*(pool-1.2),Math.sin(a)*(pool-1.2),2.4,1.5,-a,0.04);
      const dockMark=new THREE.Group();
      group.add(dockMark);
      dockMark.rotation.y=-a;
      for(const side of [-1,1]) for(const r of [end-1.23,end-0.66])
        block(dockMark,amber,r,0.036,side*0.29,0.095,0.01,0.72).rotation.y=side*0.54;
    }
  });
  block(group,stoneMat,0,0.04-height/2,0,2.5,height,2.5);
  bounds(0,0,2.5,2.5,0,0.04);
  const covered = (x:number,z:number) => arms.some(a=> Math.cos(a)*x+Math.sin(a)*z>0 && Math.abs(Math.cos(a)*z-Math.sin(a)*x)<1.74);

  const bodyGeo = new THREE.SphereGeometry(0.16, 10, 8).scale(0.55, 0.8, 1.6);
  const tailGeo = new THREE.ConeGeometry(0.12, 0.2, 4).rotateX(Math.PI / 2).translate(0, 0, -0.34);
  const fishMat = new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 });
  const fish = Array.from({ length: 16 }, (_, i) => {
    const f = new THREE.Group();
    f.add(new THREE.Mesh(bodyGeo, fishMat), new THREE.Mesh(tailGeo, fishMat));
    group.add(f);
    const r = 1.9 + Math.random() * (pool - 2.4);
    let lie = i * 2.4;
    for (let n = 0; n < 90 && covered(Math.cos(lie) * r, Math.sin(lie) * r); n++) lie += 0.07;
    const rest = new THREE.Vector3(Math.cos(lie) * r, -POOL_DEPTH + 0.09, Math.sin(lie) * r);
    return { f, r, rest, a: Math.random() * Math.PI * 2, v: (i % 2 ? 1 : -1) * (0.25 + Math.random() * 0.4) };
  });

  const low = -POOL_DEPTH - 0.05;
  const pose = (surface: number) => {
    const drained = THREE.MathUtils.smoothstep(-surface, 0.15, 1.9);
    raft.y1=game.openLocks.includes('sal')?0.04:-POOL_DEPTH;
    pumpBox.y0=pump.position.y=clearance+drained*3;
    for (const { mesh, box } of stones) {
      box.y1 = THREE.MathUtils.lerp(STONE_H, -POOL_DEPTH, drained);
      mesh.position.y = box.y1;
    }
    for (const { mesh, box } of spans) {
      box.y1 = THREE.MathUtils.lerp(-POOL_DEPTH, DRY_TOP - 0.002, drained);
      mesh.position.y = box.y1 - height / 2;
    }
    floorMat.color.copy(wet).lerp(black, drained);
    water.visible = surface > -POOL_DEPTH + 0.04;
    return drained;
  };
  let time = 0;
  let surface = drainedAll() ? low : -0.12;
  let flop = drainedAll()?1:0;
  let struggle = 0;
  let stuck = 0;
  pose(surface);
  if (drainedAll()) fish.forEach((s, i) => {
    s.f.position.copy(s.rest);
    s.f.rotation.set(0, i * 1.7, Math.PI / 2);
  });
  water.position.y = surface;
  const calm = new THREE.Color('#14606e');
  const bloody = new THREE.Color('#6e1f22');
  const goal = new THREE.Vector3();
  return {
    group,
    obstacles,
    surface: drainedAll() ? 'floor' : 'water',
    focus: { roomId: room.id, focalLabel: 'Pirana Havuzu', focalOffset: [0, 0.35, 0], focalYaw: 0, interactRadius: 3.6, decisionKey: 'piranha_crossing' },
    update: (dt, _uv, player) => {
      time += dt;
      const inside = player.roomId === room.id;
      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      surface = THREE.MathUtils.damp(surface, drainedAll() ? low : -0.12, 1.15, dt);
      const drained = pose(surface);
      shrine.position.y = 0.065;
      shrine.rotation.y = time * 0.35;
      shrine.scale.setScalar(drained);
      const dry = drainedAll();
      const inPit = inside && py < -0.3 && basinExtent(px, pz) < pool;
      const inWater = inPit && !dry;
      if (inWater && struggle === 0) player.cue('fail', 1.4);
      struggle = inWater ? struggle + dt : 0;
      stuck = inPit && dry && py < 0.2 - POOL_DEPTH ? stuck + dt : 0;
      if (stuck > PIT_TIME) {
        stuck = 0;
        player.die?.('cukur');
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
        } else {
          const jump = inside && !dry ? Math.max(0, Math.sin(time * 1.7 + s.r * 9) - 0.93) * 6 : 0;
          goal.set(Math.cos(s.a) * s.r, Math.max(s.rest.y, surface - 0.24 + jump), Math.sin(s.a) * s.r).lerp(s.rest, sunk);
          s.f.position.lerp(goal, 1 - Math.exp(-5 * dt));
          s.f.rotation.set(0, s.v > 0 ? -s.a : Math.PI - s.a, sunk * Math.PI / 2);
        }
      });

      splash.visible = inWater;
      if (inWater) {
        const position = splashGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < position.count; i++) {
          const t = (time * 1.8 + i * 0.137) % 1;
          const a = i * 2.39;
          const r = 0.2 + t * (0.5 + (i % 4) * 0.2);
          position.setXYZ(i, px + Math.cos(a) * r, surface + Math.sin(t * Math.PI) * (0.3 + (i % 5) * 0.14), pz + Math.sin(a) * r);
        }
        position.needsUpdate = true;
      }
      waterMat.color.copy(calm).lerp(bloody, Math.min(1, Math.max(0, struggle - 0.8) / 1.5));
      water.position.y = surface + Math.sin(time * (inWater ? 14 : 1.5)) * (inWater ? 0.04 : 0.012);

      if (struggle > 2.8) {
        struggle = 0;
        player.die?.('pirana');
      }
    },
    dispose: () => {
      [slab, crown, shard, waterGeo, bodyGeo, tailGeo, wallGeo, bottomGeo, splashGeo].forEach((g) => g.dispose());
      [azure, amber, brass, waterMat, stoneMat, fishMat, pitMat, splashMat, floorMat].forEach((m) => m.dispose());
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
  const deck = theme.flat('#4a5570', 0, 0.35);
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
      for (let x = -span / 2 + 0.7; x < span / 2; x += 1.4) kit.add(new THREE.BoxGeometry(0.08, 0.012, width - 0.3), theme.dark, x, 0.004, 0, slab);
      hex(0.3, POOL_DEPTH, theme.dark, 0, -POOL_DEPTH / 2 - 0.14, 0, slab);
      ring(0.34, amber, 0, ACID_Y + 0.14, 0, slab);
      box(mid.x, mid.y, length, width, -0.3, 0, rot);
    });
  });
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
  const lever = new THREE.Group();
  lever.position.set(0, 1.18, 0.26);
  switchPost.add(lever);
  const knob = kit.mat('#ff9f1a', 0.5, 0.2);
  for (const x of [-0.17, 0.17]) kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, lever);
  hex(0.06, 0.5, knob, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  const valve = post(VALVE_ANGLE, pool + 2);
  const signal = beacon(valve, 0, 1.85, 0.4);
  const wheel = kit.add(new THREE.TorusGeometry(0.26, 0.05, 6, 6), theme.flat('#c94b3c', 0.2), 0, 0.95, 0.36, valve);
  kit.add(new THREE.BoxGeometry(0.44, 0.05, 0.05), theme.pale, 0, 0, 0, wheel);

  const fitted = () => game.openLocks.includes('vana') || drainedAll();
  wheel.visible = fitted();
  const badge = kit.decal(0.42, 0.42, drawPipe);
  badge.position.set(0, 0.5, 0.37);
  valve.add(badge);
  kit.add(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 6).rotateX(Math.PI / 2), amber, 0, 0.95, 0.31, valve);
  kit.add(new THREE.BoxGeometry(0.16, 0.16, 0.04), theme.dark, 0, 0.95, 0.37, valve);
  const hint = document.createElement('div');
  hint.className = 'hud-card lesson';
  hint.textContent = 'Balıklar artık susuz. Havuzun ortasına giden yol açıldı.';
  document.getElementById('app')?.append(hint);
  let turning = -1;
  let fade = 0;
  const slot = createUse(room, Math.cos(VALVE_ANGLE) * (pool + 1), Math.sin(VALVE_ANGLE) * (pool + 1), (player) => {
    if (drainedAll() || turning >= 0) return null;
    if (!fitted()) return {
      title: 'Vana yuvası',
      run: game.slots[game.selected] === 'valve' ? () => {
        game.slots[game.selected] = null;
        game.openLocks.push('vana');
        player.act('insert');
        player.device('fuseIn', 0.8);
        saveGame();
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
    if (quarantine.armed || quarantine.left <= 0 || throwing >= 0) return null;
    return {
      title: 'Karantina şalteri',
      run: () => {
        const cos = Math.cos(SWITCH_ANGLE);
        const sin = Math.sin(SWITCH_ANGLE);
        const x = room.center.x + cos * (pool + 1.1);
        const z = room.center.z + sin * (pool + 1.1);
        player.station(x, z, x + cos, z + sin, LEVER_TIME, () => {
          throwing = 0;
          player.act('lever');
          player.device('breaker', 1);
        });
      },
    };
  }, Math.cos(SWITCH_ANGLE) * (pool + 1.8), Math.sin(SWITCH_ANGLE) * (pool + 1.8));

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
      signal(dt, !drainedAll());
      if (turning >= 0) {
        turning += dt;
        wheel.rotation.z = -THREE.MathUtils.smoothstep(turning / TURN_TIME, 0.08, 0.92) * Math.PI * 4;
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

      let up = quarantine.armed ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
        if (throwing > LEVER_TIME * 0.6 && quarantine.left > 0) quarantine.armed = true;
        if (throwing > LEVER_TIME) throwing = -1;
      }
      lever.rotation.x = THREE.MathUtils.lerp(2.4, 0.5, up);
      knob.emissiveIntensity = quarantine.left > 0 && !quarantine.armed ? 1.4 : 0;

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
