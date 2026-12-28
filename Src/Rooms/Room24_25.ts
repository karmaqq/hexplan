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
  const idle=new THREE.Color('#6ee9ce'),warn=new THREE.Color('#ffbb64'),danger=new THREE.Color('#ff5954');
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
    ribs.add(tower);
    add(tower,felt,0,2,0,1.36,4,1.06);
    for(let i=0;i<9;i++) add(tower,metal,0,0.27+i*0.43,0.55,1.28,0.07,0.09);
    for(const s of [-1,1]) add(tower,glow,s*0.646,2,0.55,0.028,3.92,0.055);
    kit.obstacles.push({x:p.room.center.x+x,z:p.room.center.z+z,w:1.36,d:1.17,y0:0,y1:4,rot:tower.rotation.y});
  }
  kit.keep(batchDecor(kit.group,ribs,new Set([felt])));
  const bands=Array.from({length:9},(_,i)=>{
    const mat=theme.flat('#284252',0.12);
    const r=1.15+i*0.81;
    theme.ring(r,mat,0,0.012,0,undefined,0.027);
    const overhead=theme.ring(r,mat,0,4.67,0,undefined,0.05);
    return {mat,overhead};
  });
  const wave=theme.ring(1,glow,0,0.056,0,undefined,0.014);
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
  p.tick((dt,player,inside,x,z)=>{
    const here=inside && !player.mauled && player.previewTime===undefined;
    const rate=player.noise<2?-0.35:player.noise===2?0.25:0.5;
    level=here?THREE.MathUtils.clamp(level+rate*dt,0,1):0;
    const last=phase;
    phase=(phase+dt*(0.43+level*1.6))%1;
    glow.color.copy(idle).lerp(warn,THREE.MathUtils.smoothstep(level,0.15,0.6)).lerp(danger,THREE.MathUtils.smoothstep(level,0.58,0.91));
    glow.emissive.copy(glow.color);
    glow.emissiveIntensity=0.4+level*1.2;
    wave.visible=here && level>0;
    wave.position.set(x,0.057,z);
    wave.scale.setScalar(0.18+phase*(1.6+level*1.5));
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
    hint.textContent=player.noise===1?'SESSİZ':'C · EĞİL';
    ticks.forEach((tick,i)=>tick.style.opacity=level*15>i?'1':'0.18');
    if(level>0 && phase<last) player.device('hiss',0.25+level*0.55);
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
  const layout = [[0, 2.5], [60, 2.5], [120, 2.5], [180, 2.5], [240, 2.5], [300, 2.5], [90, 4.7], [270, 4.7], [330, 4.7]] as const;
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
  const dangerRadius = 0.98 * SIZE / Math.cos(Math.PI / 6);
  const footprint = p.kit.keep(new THREE.RingGeometry(dangerRadius - 0.072, dangerRadius, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2));
  const warnings = p.kit.keep(new THREE.InstancedMesh(footprint, p.kit.light('#ffffff'), presses.length));
  const matrix = new THREE.Matrix4();
  const warning = new THREE.Color();
  presses.forEach((s, i) => {
    warnings.setMatrixAt(i, matrix.makeTranslation(s.x, 0.024, s.z));
    warnings.setColorAt(i, warning.set('#385049'));
  });
  p.kit.group.add(warnings);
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
      warnings.setColorAt(i, warning.set(threat === '#00ff3c' ? '#385049' : threat));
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
    if (warnings.instanceColor) warnings.instanceColor.needsUpdate = true;
  });

  theme.hex(0.55, 0.1, theme.dark, LX, 0.05, LZ);
  theme.hex(0.34, 1.1, theme.steel, LX, 0.6, LZ, undefined, 0.28);
  p.kit.solid(LX, LZ, 0.6, 0.6, 1.2);
  const lever = new THREE.Group();
  lever.position.set(LX, 1.18, LZ + 0.26);
  p.kit.group.add(lever);
  const knob = theme.flat('#ff9f1a', 0.6);
  for (const x of [-0.17, 0.17]) p.kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, lever);
  theme.hex(0.06, 0.5, knob, 0, 0.45, 0, lever).rotation.z = Math.PI / 2;
  p.kit.add(new THREE.BoxGeometry(0.62, 0.5, 0.3), theme.dark, LX, 1.15, LZ + 0.12);
  for (const x of [-0.11, 0.11]) p.kit.add(new THREE.BoxGeometry(0.035, 0.36, 0.02), theme.pale, LX + x, 1.15, LZ + 0.28);
  const lamp = theme.flat('#ff2d2d', 1.6);
  p.kit.add(new THREE.SphereGeometry(0.055, 12, 8), lamp, LX + 0.24, 1.33, LZ + 0.28);
  p.kit.add(new THREE.SphereGeometry(0.09, 16, 12), theme.flat('#e8261c', 0.5), 0, 0.5, 0, lever);
  let throwing = -1;
  p.watch(createUse(room, LX, LZ, (player) => (has('pres') || throwing >= 0 ? null : {
    title: 'Pres şalteri',
    run: () => {
      const x = room.center.x + LX;
      const z = room.center.z + LZ;
      player.station(x, z + 0.95, x, z, LEVER_TIME, () => {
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
