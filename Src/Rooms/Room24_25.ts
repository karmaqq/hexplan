import { echoFloor } from './Room02';
import * as THREE from 'three';
import { CONFIG } from '../Core/World';
import { batchDecor, beacon, createUse, panFrom } from './RoomKit';
import { has, make, set, type Parts } from './RoomShell';

const LEVER_TIME = 1.4;
const CYCLE = 3;
const WARN = 1.6;
const DROP = 2.3;
const HIT = 2.48;
const LIFT = 2.75;
const HIGH = 3.6;
const LOW = 0.4;
const HEAD = 0.4;
const CRUSH = 1.7;
const SIZE = 0.65;
const LX = -4.2;
const LZ = -2.4;

function noiseRoom(p:Parts):void {
  const {kit,theme}=p;
  const felt=kit.mat('#162635',0.95);
  const metal=kit.mat('#886d52',0.43,0.52);
  const {uniforms, floorGeo, material} = echoFloor(CONFIG.world.hexRadius);
  kit.add(floorGeo, kit.keep(material), 0, 0.02, 0).castShadow = false;
  const colors = uniforms.pal.value;
  const speakers: THREE.Group[] = [];
  const cone = kit.mat('#172334',0.82);
  const surround = kit.mat('#080c17',0.45);
  const glow=theme.flat('#6ee9ce',0.8);
  const face=kit.face;
  const ribs=new THREE.Group();
  const panel=kit.keep(new THREE.BoxGeometry(1,1,1));
  const add=(parent:THREE.Group,mat:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const mesh=new THREE.Mesh(panel,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  };
  for(const a of theme.freeWalls){
    const wall=new THREE.Group();
    wall.position.set(Math.cos(a)*face,0,Math.sin(a)*face);
    wall.rotation.y=Math.atan2(-Math.cos(a),-Math.sin(a));
    ribs.add(wall);
    add(wall,felt,0,2.46,0.05,10.6,4.84,0.11);
    for(let n=-14;n<=14;n++){
      const x=n*0.35,h=0.25+Math.abs(Math.cos(n*0.83)*Math.cos(n*0.17))*2.4;
      add(wall,metal,x,2.42,0.2,0.084,4.52,0.18);
      add(wall,glow,x+0.12,2.42,0.18,0.036,h,0.064);
    }
    kit.obstacles.push({x:p.room.center.x+Math.cos(a)*(face-0.15),z:p.room.center.z+Math.sin(a)*(face-0.15),w:10.6,d:0.3,y0:0,y1:4.9,rot:wall.rotation.y});
  }
  for(const a of theme.corners){
    const x=8.4*Math.cos(a),z=8.4*Math.sin(a);
    const tower=new THREE.Group();
    tower.position.set(x,0,z);
    tower.rotation.y=Math.atan2(-x,-z);
    kit.group.add(tower);
    speakers.push(tower);
    add(tower,felt,0,2.25,0,2.28,4.5,1.35);
    for (const y of [1.14,3.34]) {
      kit.add(new THREE.TorusGeometry(0.97,0.093,10,40),surround,0,y,0.72,tower);
      kit.add(new THREE.TorusGeometry(1.06,0.018,6,40),glow,0,y,0.74,tower);
      const membrane = kit.add(new THREE.CylinderGeometry(0.93,0.32,0.32,40,1,true),cone,0,y,0.63,tower);
      membrane.rotation.x = Math.PI/2;
      cone.side = THREE.DoubleSide;
      kit.add(new THREE.SphereGeometry(0.34,24,14),metal,0,y,0.61,tower);
    }
    kit.obstacles.push({x:p.room.center.x+x,z:p.room.center.z+z,w:2.28,d:1.9,y0:0,y1:4.5,rot:tower.rotation.y});
  }
  kit.keep(batchDecor(kit.group,ribs,new Set([felt])));
  const bands=Array.from({length:9},(_,i)=>{
    const mat=theme.flat('#284252',0.12);
    const r=1.15+i*0.81;
    const overhead=theme.ring(r,mat,0,4.67,0,undefined,0.05);
    return {mat,overhead};
  });
  let slot = 0, pulseAge = 1, priorNoise = 0;
  const gauge=p.overlay('sound-gauge');
  gauge.style.cssText='display:none;position:absolute;bottom:13%;left:50%;transform:translateX(-50%);padding:8px 16px;background:#071522dc;border:1px solid currentColor;border-radius:18px;align-items:center;gap:4px;pointer-events:none;font:600 13px system-ui;letter-spacing:1px';
  const ticks=Array.from({length:15},(_,i)=>{
    const tick=document.createElement('i');
    tick.style.cssText='width:4px;border-radius:3px;background:currentColor;height:'+(6+i)+'px';
    gauge.append(tick);
    return tick;
  });
  const hint=document.createElement('span');
  hint.style.marginLeft='10px';
  gauge.append(hint);
  const shade=new THREE.Color('#1b3b48');
  let level=0, phase=0;
  p.tick((dt,player,inside)=>{
    uniforms.time.value += dt;
    const here=inside && !player.mauled && player.previewTime===undefined;
    const noise = here ? player.running ? 3 : player.noise : 0;
    level = noise === 3 ? 1 : noise === 2 ? Math.min(1, level + dt / 1.5) : 0;
    phase = (phase + dt * (0.43 + level * 1.6)) % 1;
    pulseAge += dt;
    if (here && (noise !== priorNoise || pulseAge >= (noise ? 0.46 : 1.1))) {
      pulseAge = 0;
      for (const tower of speakers) {
        const {x,z} = tower.position;
        uniforms.rip.value[slot++ % uniforms.rip.value.length].set(x*0.89,z*0.89,uniforms.time.value,noise);
      }
      if (noise && level < 1) player.device('hiss', 0.12 + level * 0.32);
    }
    for (const tower of speakers) tower.scale.z = 1 + Math.exp(-pulseAge*9)*0.19;
    priorNoise = noise;
    glow.color.copy(colors[noise]);
    glow.emissive.copy(glow.color);
    glow.emissiveIntensity=0.4+level*1.2;
    bands.forEach(({mat,overhead},i)=>{
      const lit=THREE.MathUtils.clamp(level*9-i,0,1);
      mat.color.copy(shade).lerp(glow.color,lit);
      mat.emissive.copy(mat.color);
      mat.emissiveIntensity=0.18+lit*(1.15+Math.sin(phase*6.28-i)*0.4);
      overhead.position.y=4.67-lit*0.17;
    });
    gauge.style.display=here?'flex':'none';
    if(!here) return;
    gauge.style.color='#'+glow.color.getHexString();
    hint.textContent=player.crouched?'SESSİZ':'C · EĞİL';
    ticks.forEach((tick,i)=>tick.style.opacity=level*15>i?'1':'0.18');
    if(level>=1){
      level=0;
      gauge.style.display='none';
      player.device('tinnitus',1);
      player.die('gurultu');
    }
  });
}

function covered(x: number, z: number): boolean {
  return [0, 1, 2].every((i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return Math.abs(x * Math.sin(a) + z * Math.cos(a)) < 0.98 * SIZE;
  });
}

function pressRoom(p: Parts): void {
  const { theme, room } = p;
  const layout = [[13, 1.9], [76, 2.7], [139, 3.3], [190, 2.15], [254, 3.35], [304, 2.5],
    [8, 5.1], [53, 6.6], [92, 5.7], [128, 6.9], [171, 5.4], [211, 7.15],
    [247, 5.8], [281, 6.8], [322, 5.25], [349, 7.4]] as const;
  const presses = layout.map(([deg, radius]) => {
    const a = THREE.MathUtils.degToRad(deg);
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const head = theme.hex(SIZE, HEAD * 2, theme.steel, x, HIGH, z);
    const rod = theme.hex(0.18, 1, theme.dark, 0, 0, 0, head);
    const glow = theme.flat('#00ff3c', 1);
    theme.hex(SIZE + 0.04, 0.14, glow, 0, -HEAD + 0.12, 0, head);
    for (let n = 0; n < 7; n++) {
      const spread = n ? 0.38 : 0;
      const tooth = p.kit.add(new THREE.ConeGeometry(0.09, 0.2, 6), theme.pale, Math.cos(n) * spread, -HEAD - 0.09, Math.sin(n) * spread, head);
      tooth.rotation.x = Math.PI;
    }
    return { x, z, head, rod, glow, last: 0 };
  });
  const height = (t: number) => {
    if (t < WARN) return HIGH;
    if (t < DROP) return HIGH - 0.3 * ((t - WARN) / (DROP - WARN)) + Math.sin(t * 70) * 0.04;
    if (t < HIT) return THREE.MathUtils.lerp(HIGH - 0.3, LOW, ((t - DROP) / (HIT - DROP)) ** 2);
    if (t < LIFT) return LOW;
    return THREE.MathUtils.lerp(LOW, HIGH, (t - LIFT) / (CYCLE - LIFT));
  };
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    time += dt;
    presses.forEach((s, i) => {
      const t = (time + (i * CYCLE) / presses.length) % CYCLE;
      const threat = t >= DROP - 0.15 && t < LIFT ? '#ff0000' : t >= WARN - 0.8 && t < LIFT ? '#ffd000' : '#00ff3c';
      s.glow.color.set(threat);
      s.glow.emissive.set(threat);
      s.glow.emissiveIntensity = threat === '#00ff3c' ? 0.8 : 1.6 + Math.sin(t * 24) * 0.7;
      const y = height(t);
      s.head.position.y = y;
      const reach = CONFIG.world.wallHeight - y - HEAD;
      s.rod.scale.y = reach;
      s.rod.position.y = HEAD + reach / 2;
      const crossed = (at: number) => s.last < at && t >= at;
      if (inside) {
        const dx = p.room.center.x + s.x - player.position.x;
        const dz = p.room.center.z + s.z - player.position.z;
        const gain = THREE.MathUtils.clamp(1 - Math.hypot(dx, dz) / 14, 0.12, 0.8);
        const pan = panFrom(player.yaw, dx, dz);
        if (crossed(WARN)) player.device('hiss', gain * 0.6, pan);
        if (crossed(HIT)) player.device('slam', gain, pan);
        if (!player.mauled && t < LIFT && y - HEAD < CRUSH && covered(px - s.x, pz - s.z)) {
          player.device('crush', 1);
          player.die('pres');
        }
      }
      s.last = t;
    });
  });

  theme.hex(0.55, 0.1, theme.dark, LX, 0.05, LZ);
  theme.hex(0.34, 1.1, theme.steel, LX, 0.6, LZ, undefined, 0.28);
  p.kit.solid(LX, LZ, 0.6, 0.6, 1.2);
  const neighbor = room.edgeAngles[room.neighbors.indexOf(26)];
  const face = new THREE.Vector2(Math.cos(neighbor) * p.kit.apothem - LX, Math.sin(neighbor) * p.kit.apothem - LZ).normalize();
  const console = new THREE.Group();
  console.position.set(LX, 0, LZ);
  console.rotation.y = Math.atan2(face.x, face.y);
  p.kit.group.add(console);
  const lever = new THREE.Group();
  lever.position.set(0, 1.18, 0.26);
  console.add(lever);
  const knob = theme.flat('#ff9f1a', 0.6);
  for (const x of [-0.17, 0.17]) p.kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, lever);
  theme.hex(0.06, 0.5, knob, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  p.kit.add(new THREE.BoxGeometry(0.62, 0.5, 0.3), theme.dark, 0, 1.15, 0.12, console);
  for (const x of [-0.11, 0.11]) p.kit.add(new THREE.BoxGeometry(0.035, 0.36, 0.02), theme.pale, x, 1.15, 0.28, console);
  const lamp = theme.flat('#ff2d2d', 1.6);
  p.kit.add(new THREE.SphereGeometry(0.055, 12, 8), lamp, 0.24, 1.33, 0.28, console);
  p.kit.add(new THREE.SphereGeometry(0.09, 16, 12), theme.flat('#e8261c', 0.5), 0, 0.5, 0, lever);
  let throwing = -1;
  p.watch(createUse(room, LX, LZ, (player) => (has('pres') || throwing >= 0 ? null : {
    title: 'Pres şalteri',
    run: () => {
      const x = room.center.x + LX;
      const z = room.center.z + LZ;
      player.station(x + face.x * 0.95, z + face.y * 0.95, x, z, LEVER_TIME, () => {
        throwing = 0;
        player.act('lever');
        player.device('breaker', 1);
      });
    },
  })));
  const mark = beacon(p.kit.group, LX, 2.2, LZ, '#ff9662');
  p.tick((dt) => {
    mark(dt, !has('pres'));
    lamp.color.set(has('pres') ? '#00ff3c' : '#ff2d2d');
    lamp.emissive.set(lamp.color);
    let up = has('pres') ? 1 : 0;
    if (throwing >= 0) {
      throwing += dt;
      up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
      if (throwing >= LEVER_TIME) { throwing = -1; set('pres'); }
    }
    lever.rotation.x = THREE.MathUtils.lerp(2.4, 0.5, up);
  });
}

export const soundRooms = [{ ...make(24, '#283846', noiseRoom,true), always: true }, make(25, '#7d5a3c', pressRoom)];
