import * as THREE from 'three';
import { CONFIG, MAINTENANCE, basinExtent, carrier, game, noiseBasinHeight } from '../Core/World';
import { ropeTension } from '../Player/Character';
import { createItemModel } from '../Player/Inventory';
import { ALIGNMENT_BEATS } from '../Story/Records';
import { showNotice } from '../UI/UI';
import { echoFloor } from './RoomModels';
import { batchDecor, beacon, breakerHandle, createUse, type RoomModule, type RoomPlayerState } from './RoomCore';
import { CORES, has, make, set, type Parts } from './RoomGeometry';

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
const PRESS_CONTACT = SIZE * 0.98;
const LX = -4.2;
const LZ = -2.4;

function noiseRoom(p:Parts):void {
  const {kit,theme}=p;
  const felt=kit.mat('#162635',0.95);
  const metal=kit.mat('#886d52',0.43,0.52);
  const {uniforms, floorGeo, material} = echoFloor(CONFIG.world.hexRadius);
  floorGeo.dispose();
  const basin = kit.keep(new THREE.RingGeometry(0, 1, 72, 24).rotateX(-Math.PI / 2));
  const vertices = basin.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    let x = vertices.getX(i), z = vertices.getZ(i);
    const scale = kit.apothem * Math.hypot(x, z) / (basinExtent(x, z) || 1);
    x *= scale;
    z *= scale;
    vertices.setXYZ(i, x, noiseBasinHeight(x, z), z);
  }
  basin.computeVertexNormals();
  kit.add(basin, kit.keep(material), 0, 0.011, 0).castShadow = false;
  const colors = uniforms.pal.value;
  const speakers: THREE.Group[] = [];
  const cone = kit.mat('#172334',0.82);
  const surround = kit.mat('#080c17',0.45);
  const glow=theme.flat('#6ee9ce',0.8);
  const face=kit.face;
  const entry = p.room.edgeAngles[p.room.neighbors.indexOf(25)];
  const entryNormal = new THREE.Vector2(Math.cos(entry), Math.sin(entry));
  const across = new THREE.Vector2(-entryNormal.y, entryNormal.x);
  const mines = [[-3.2, 4.4], [2.1, 6.1], [3.6, 2.6], [-2.4, 0.7], [2.3, -1.5], [-3.5, -2.2], [-1.5, -4.6], [3.3, -4.8]]
    .map(([side, along]) => entryNormal.clone().multiplyScalar(along).addScaledVector(across, side));
  const ribs=new THREE.Group();
  const panel=kit.keep(new THREE.BoxGeometry(1,1,1));
  const add=(parent:THREE.Group,mat:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const mesh=new THREE.Mesh(panel,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  };
  for (const a of p.room.edgeAngles) {
    const wall=new THREE.Group();
    wall.position.set(Math.cos(a)*face,0,Math.sin(a)*face);
    wall.rotation.y=Math.atan2(-Math.cos(a),-Math.sin(a));
    ribs.add(wall);
    const half = kit.face / Math.sqrt(3) - 0.12;
    const throat = theme.freeWalls.includes(a) ? 0 : CONFIG.world.doorWidth / 2 + 0.2;
    const spans = throat ? [[-half, -throat], [throat, half]] : [[-half, half]];
    for (const [left, right] of spans) {
      const center = (left + right) / 2;
      add(wall, felt, center, 2.46, 0.055, right - left, 4.84, .1);
      for (let x = left + .2; x < right - .1; x += .36) {
        const h = 0.25 + Math.abs(Math.cos(x * 2.1) * Math.cos(x * .7)) * 2.4;
        add(wall, metal, x, 2.42, 0.2, 0.084, 4.52, 0.18);
        add(wall, glow, x + .07, 2.42, 0.18, 0.036, h, 0.064);
      }
      for (const y of [.72, 1.12]) {
        add(wall, metal, center, y, .24, .65, .075, .11);
        for (const x of [center - .28, center + .28]) add(wall, metal, x, y, .15, .065, .075, .22);
      }
    }
  }
  for(const a of [0, 1, 3, 4].map(i => theme.corners[i])){
    const x=8.4*Math.cos(a),z=8.4*Math.sin(a);
    const tower=new THREE.Group();
    tower.position.set(x,0,z);
    tower.rotation.y=Math.atan2(-x,-z);
    kit.group.add(tower);
    speakers.push(tower);
    add(tower,felt,0,2.25,0,2.28,4.5,1.35);
    for (const y of [1.14,3.34]) {
      const driver = new THREE.Group();
      driver.position.set(0, y, .73);
      driver.rotation.x = Math.atan2(y + 1.3, Math.hypot(x, z));
      tower.add(driver);
      kit.add(new THREE.TorusGeometry(0.97,0.093,10,40),surround,0,0,0,driver);
      kit.add(new THREE.TorusGeometry(1.06,0.018,6,40),glow,0,0,.02,driver);
      const membrane = kit.add(new THREE.CylinderGeometry(0.93,0.32,0.32,40,1,true),cone,0,0,-.09,driver);
      membrane.rotation.x = Math.PI/2;
      cone.side = THREE.DoubleSide;
      kit.add(new THREE.SphereGeometry(0.34,24,14),metal,0,0,-.12,driver);
    }
    for (const side of [-1, 1]) {
      add(tower,metal,side*1.445,1.725,-.2,.11,3.41,.11).rotation.z=side*Math.atan2(.61,3.35);
      add(tower,surround,side*1.75,.045,-.2,.5,.09,.5);
      add(tower,metal,side*1.75,.11,-.2,.17,.07,.17);
      for (const y of [.55,2.25,3.95]) {
        add(tower,surround,side*1.17,y,.3,.08,.56,.3);
        add(tower,metal,side*1.34,y,.3,.075,.5,.075);
        for (const end of [-1,1]) add(tower,metal,side*1.26,y+end*.22,.3,.22,.07,.07);
      }
      add(tower,metal,side*.8,4.36,-1.02,.12,.12,.74);
      add(tower,surround,side*.8,4.36,-1.4,.34,.34,.08);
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
  const ticks=Array.from({length:15},(_,i)=>{
    const tick=document.createElement('i');
    tick.style.cssText='width:4px;border-radius:3px;background:currentColor;height:'+(6+i)+'px';
    gauge.append(tick);
    return tick;
  });
  gauge.setAttribute('aria-label', 'Ses seviyesi');
  const shade=new THREE.Color('#1b3b48');
  let level = 0, phase = 0;
  let warned = false;
  p.tick((dt,player,inside,px,pz)=>{
    uniforms.time.value += dt;
    const here=inside && !player.mauled && player.previewTime===undefined;
    const headset = here && game.headsetOn;
    const mine = here && mines.some(point => Math.hypot(px - point.x, pz - point.y) < 0.62);
    const noise = here ? player.running && player.noise > 0 ? 3 : player.noise : 0;
    const fatal = (mine && noise > 0) || (here && player.impact && !player.airborne);
    if (!here) level = 0;
    else if (fatal) level = 1;
    else if (noise >= 2) level = Math.min(1, level + dt / 1.5);
    else level = Math.max(0, level - dt * 2.5);
    if (level >= 0.35 && !warned) player.device('alarm', 0.42);
    warned = level >= 0.35;
    phase = (phase + dt * (0.43 + level * 1.6)) % 1;
    pulseAge += dt;
    if (!headset) uniforms.rip.value.forEach(ripple => { ripple.z = -9; });
    if (headset && (noise !== priorNoise || pulseAge >= (noise ? 0.46 : 1.1))) {
      pulseAge = 0;
      for (const point of mines) uniforms.rip.value[slot++ % uniforms.rip.value.length].set(point.x,point.y,uniforms.time.value,1);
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
    gauge.style.color = level >= 0.68 ? '#ff816f' : '#'+glow.color.getHexString();
    ticks.forEach((tick,i)=>tick.style.opacity=level*15>i?'1':'0.18');
    if(level>=1){
      level=0;
      gauge.style.display='none';
      for (const tower of speakers) player.device('tinnitus', .45, { x: p.room.center.x + tower.position.x, y: 2.3, z: p.room.center.z + tower.position.z });
      player.die('gurultu');
    }
  });
}

function covered(x: number, z: number): boolean {
  return [0, 1, 2].every((i) => {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    return Math.abs(x * Math.sin(a) + z * Math.cos(a)) < PRESS_CONTACT;
  });
}

function pressRoom(p: Parts): void {
  const { theme, room } = p;
  const entrances = [new THREE.Vector2(LX,LZ)];
  for (const id of [24,26]) {
    const a=room.edgeAngles[room.neighbors.indexOf(id)];
    entrances.push(new THREE.Vector2(Math.cos(a),Math.sin(a)).multiplyScalar(p.kit.apothem - 1.5));
  }
  const layout: THREE.Vector2[] = [];
  const candidates: THREE.Vector2[] = [];
  const normals=room.edgeAngles.map(a=>new THREE.Vector2(Math.cos(a),Math.sin(a)));
  for(let i=0;i<2600;i++){
    const point=new THREE.Vector2(Math.random()-0.5,Math.random()-0.5).multiplyScalar(2*p.kit.face*1.16);
    if(normals.some(n=>point.dot(n)>p.kit.face-1.05)) continue;
    if(entrances.some(v => point.distanceToSquared(v) < 2.25 ** 2)) continue;
    candidates.push(point);
  }
  const maceLength = CONFIG.world.wallHeight - 1.33;
  const maceSweep = Math.sin(.46) * maceLength + .59;
  const footprints = [1.4, 1.4, 1.4, maceSweep, maceSweep, .62, .62, .62,
    ...Array.from({ length: 27 }, () => .78)];
  for (const halfWidth of footprints) {
    let chosen: THREE.Vector2 | undefined;
    let best = 0;
    for (const point of candidates) {
      if (normals.some(normal => point.dot(normal) > p.kit.face - halfWidth - .12)) continue;
      if (entrances.some(at => point.distanceToSquared(at) < (1.62 + halfWidth) ** 2)) continue;
      const gap = layout.reduce((nearest, at, i) => Math.min(nearest, point.distanceTo(at) - footprints[i] - halfWidth), 4);
      if (gap <= best) continue;
      chosen = point;
      best = gap;
    }
    if (!chosen) break;
    layout.push(chosen);
  }
  const contactRadius = PRESS_CONTACT / Math.cos(Math.PI / 6);
  const footprint=p.kit.keep(new THREE.CircleGeometry(contactRadius,6,Math.PI/6).rotateX(-Math.PI/2));
  const rim = p.kit.keep(new THREE.RingGeometry(contactRadius - 0.053, contactRadius, 6, 1, Math.PI / 6).rotateX(-Math.PI / 2));
  const lamps=['#00ff3c','#ffd000','#ff2323','#70989d'].map((color,i)=>p.kit.light(color,[0.16,0.40,0.65,0.14][i]));
  const caution = p.kit.light('#ffd47a', 0.92);
  const presses = layout.slice(8).map(({x,y:z}, i) => {
    const mark=p.kit.add(footprint,lamps[0],x,0.046,z);
    const edge = p.kit.add(rim, caution, x, 0.05, z);
    mark.castShadow = edge.castShadow = edge.visible = false;
    const head = theme.hex(SIZE, HEAD * 2, theme.steel, x, HIGH, z);
    const rod = theme.hex(0.18, 1, theme.dark, 0, 0, 0, head);
    const glow = theme.flat('#00ff3c', 1);
    theme.hex(SIZE + 0.04, 0.14, glow, 0, -HEAD + 0.12, 0, head);
    theme.hex(.36, .16, theme.dark, x, CONFIG.world.wallHeight - .08, z);
    if (i % 3 === 0) {
      theme.hex(SIZE * .7, .24, theme.dark, 0, HEAD + .12, 0, head);
      theme.hex(SIZE * .46, .2, theme.steel, 0, HEAD + .34, 0, head);
    } else {
      theme.hex(.31, .2, theme.dark, 0, HEAD + .1, 0, head);
      for (let n = 0; n < 6; n++) {
        const a = n * Math.PI / 3;
        const tall = i % 3 === 1;
        p.kit.add(new THREE.BoxGeometry(.11, tall ? .66 : .13, .11), tall ? theme.pale : caution,
          Math.cos(a) * SIZE * .93, tall ? 0 : HEAD + .06, Math.sin(a) * SIZE * .93, head);
      }
    }
    for (let n = 0; n < (i % 3 === 0 ? 4 : 7); n++) {
      const spread = n ? 0.38 : 0;
      const tooth = p.kit.add(new THREE.ConeGeometry(i % 3 === 0 ? .16 : .09, 0.2, 6), theme.pale, Math.cos(n*2.4) * spread, -HEAD - 0.09, Math.sin(n*2.4) * spread, head);
      tooth.rotation.x = Math.PI;
    }
    return { x, z, head, rod, glow, mark, edge, last: 0, offset: Math.random() * CYCLE, period: CYCLE + Math.random() * 1.3 };
  });
  presses.forEach((press, i) => {
    const near = presses.slice(0, i).find(other => Math.hypot(other.x - press.x, other.z - press.z) < 2.6);
    if (near && Math.random() < 0.4) {
      press.offset = near.offset;
      press.period = near.period;
    }
  });
  const blades = layout.slice(0, 3).map(({ x, y: z }, i) => {
    const mount = new THREE.Group();
    mount.position.set(x, 0, z);
    mount.rotation.y = i * Math.PI / 3;
    p.kit.group.add(mount);
    const blade = new THREE.Group();
    mount.add(blade);
    p.kit.add(new THREE.BoxGeometry(2.48, .54, .23), theme.steel, 0, 0, 0, blade);
    p.kit.add(new THREE.BoxGeometry(2.52, .14, .115), theme.pale, 0, -.31, 0, blade).rotation.z = .06;
    p.kit.add(new THREE.BoxGeometry(2.52, .026, .09), caution, 0, .036, 0, mount).castShadow = false;
    for (const side of [-1, 1]) {
      p.kit.add(new THREE.BoxGeometry(.09, CONFIG.world.wallHeight - 1.7, .12), theme.dark, side * 1.32, (CONFIG.world.wallHeight + 1.7) / 2, 0, mount);
    }
    return { mount, blade };
  });
  const maces = layout.slice(3, 5).map(({ x, y: z }, i) => {
    const socket = new THREE.Group();
    socket.position.set(x, CONFIG.world.wallHeight - .33, z);
    socket.rotation.y = i ? Math.PI / 2 : 0;
    p.kit.group.add(socket);
    const hinge = new THREE.Group();
    socket.add(hinge);
    const length = maceLength;
    p.kit.add(new THREE.CylinderGeometry(.055, .07, length, 8), theme.dark, 0, -length / 2, 0, hinge);
    const head = p.kit.add(new THREE.IcosahedronGeometry(.43, 1), theme.steel, 0, -length, 0, hinge);
    for (let n = 0; n < 8; n++) {
      const a = n * Math.PI / 4;
      p.kit.add(new THREE.ConeGeometry(.11, .31, 5), theme.pale, Math.sin(a) * .43, -length, Math.cos(a) * .43, hinge)
        .quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a), 0, Math.cos(a)));
    }
    return { hinge, head };
  });
  const vents = layout.slice(5, 8).map(({ x, y: z }) => {
    const grate = theme.flat('#66332a', .12);
    theme.hex(.57, .1, theme.dark, x, .05, z);
    for (let j = -2; j <= 2; j++) p.kit.add(new THREE.BoxGeometry(.06, .038, .65), grate, x + j * .17, .116, z);
    const fire = new THREE.Group();
    fire.position.set(x, .11, z);
    p.kit.group.add(fire);
    const gases = ['#ff4b12', '#ffa524', '#ffe69b'].map((color, i) => {
      const mesh = p.kit.add(new THREE.ConeGeometry(.44 - .11 * i, 1, 12, 1, true).translate(0, .5, 0),
        theme.flat(color, 1.3), 0, 0, 0, fire);
      mesh.castShadow = false;
      return mesh;
    });
    return { x, z, grate, fire, gases };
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
    const moving = !has('pres');
    const live = moving && inside && !player.mauled && player.previewTime === undefined;
    let struck = !live;
    const hit = (cause: 'pres' | 'alev') => {
      if (struck) return;
      struck = true;
      player.die(cause);
    };
    presses.forEach((s, i) => {
      const t = Math.min(CYCLE - 0.001, (time + s.offset) % s.period);
      const phase = !moving ? 3 : t >= DROP - 0.15 && t < LIFT ? 2 : t >= WARN - 0.8 && t < LIFT ? 1 : 0;
      s.mark.material=lamps[phase];
      s.edge.visible = phase === 1;
      s.glow.color.copy(s.mark.material.color);
      s.glow.emissive.copy(s.glow.color);
      s.glow.emissiveIntensity = phase === 1 || phase === 2 ? 1.6 + Math.sin(t * 24) * 0.7 : 0.8;
      const y = moving ? height(t) : THREE.MathUtils.damp(s.head.position.y, HIGH, 5, dt);
      s.head.position.y = y;
      const reach = CONFIG.world.wallHeight - y - HEAD;
      s.rod.scale.y = reach;
      s.rod.position.y = HEAD + reach / 2;
      const crossed = (at: number) => s.last < at && t >= at;
      const dx = p.room.center.x + s.x - player.position.x;
      const dz = p.room.center.z + s.z - player.position.z;
      const far = Math.hypot(dx, dz);
      if (moving && (inside || (far < 24 && i % 3 === 0))) {
        const gain = inside ? THREE.MathUtils.clamp(1 - far / 14, 0.12, 0.8) : 0.45 * (1 - far / 24);
        const at = { x: p.room.center.x + s.x, y, z: p.room.center.z + s.z, cut: inside ? 20000 : far < 11 ? 1800 : 650 };
        if (crossed(WARN)) player.device('hiss', gain * 0.6, at);
        if (crossed(HIT)) player.device('slam', gain, at);
        if (inside && !struck && !player.mauled && t < LIFT && y - HEAD < CRUSH && covered(px - s.x, pz - s.z)) {
          player.device('crush', 1, at);
          hit('pres');
        }
      }
      s.last = t;
    });
    blades.forEach(({ mount, blade }, i) => {
      const t = (time + i * 1.07) % CYCLE;
      blade.position.y = moving ? height(t) : HIGH;
      if (!live) return;
      const at = mount.worldToLocal(player.position.clone());
      const body = player.crouched ? CONFIG.player.height * .73 : CONFIG.player.height;
      if (Math.abs(at.x) < 1.38 && Math.abs(at.z) < .31
        && at.y <= blade.position.y + .3 && at.y + body >= blade.position.y - .39) hit('pres');
    });
    maces.forEach(({ hinge, head }, i) => {
      hinge.rotation.z = moving ? Math.sin(time * 2.25 + i * 1.65) * .46 : 0;
      if (!live) return;
      const at = head.getWorldPosition(new THREE.Vector3());
      if (Math.hypot(at.x - player.position.x, at.z - player.position.z) < .69
        && at.y < player.position.y + (player.crouched ? 1.55 : 2.12)) hit('pres');
    });
    vents.forEach(({ x, z, grate, fire, gases }, i) => {
      const t = (time + i * 1.77) % 5.8;
      fire.visible = moving && t >= 1 && t < 3;
      const red = moving && t < 3 ? Math.min(1, t) : 0;
      grate.emissive.setRGB(red, .055 * red, .008);
      grate.emissiveIntensity = .15 + red * 1.4;
      const rise = THREE.MathUtils.smoothstep(t, 1, 1.1) * (1 - THREE.MathUtils.smoothstep(t, 2.9, 3));
      gases.forEach((gas, n) => {
        const height = Math.max(.001, Math.min(3.25, CONFIG.world.wallHeight - .55) * rise);
        gas.scale.set(1 + .13 * Math.sin(time * 31 + n), height * (1 - n * .23), 1);
        gas.rotation.y = time * (i + 1) * 2;
      });
      if (live && t - dt < 1 && t >= 1) {
        player.device('roar', .54, { x: room.center.x + x, y: .22, z: room.center.z + z });
      }
      if (live && fire.visible && rise > .2 && Math.hypot(px - x, pz - z) < .7) hit('alev');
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
  const moveBreaker = breakerHandle(p.kit, theme, console);
  let throwing = -1;
  p.watch(createUse(room, LX, LZ, (player) => (has('pres') || throwing >= 0 || player.usingStation() ? null : {
    title: 'Pres şalterini indir',
    run: () => {
      const x = room.center.x + LX;
      const z = room.center.z + LZ;
      player.station(x + face.x * 0.95, z + face.y * 0.95, x, z, LEVER_TIME, () => {
        throwing = 0;
        player.act('lower');
        player.device('breaker', 1);
      });
    },
  })));
  const mark = beacon(p.kit.group, LX, 2.2, LZ, 'alert');
  p.tick((dt) => {
    mark(dt, !has('pres'));
    let up = has('pres') ? 1 : 0;
    if (throwing >= 0) {
      throwing += dt;
      up = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
      if (throwing >= LEVER_TIME) { throwing = -1; set('pres'); }
    }
    moveBreaker(up, !has('pres'));
  });
}

const soundRooms = [{ ...make(24, '#283846', noiseRoom,true), always: true }, make(25, '#7d5a3c', pressRoom)];

const DROP_X = 0;
const DROP_Z = -1.5;
const REST = 0.7;
const PULL_TIME = 2.12;
const FALL_START = PULL_TIME + 0.28;
const DROP_RADIUS = 0.72;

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
  const stowedHeight = top - 0.4;
  const fallDuration = Math.sqrt(2 * (stowedHeight - REST) / 9.81);
  const impactTime = FALL_START + fallDuration;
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
  const hazardRadius = DROP_RADIUS + CONFIG.player.radius;
  const hazard = kit.keep(new THREE.MeshBasicMaterial({ color: '#ecae56', transparent: true, depthWrite: false }));
  const warning = kit.add(new THREE.RingGeometry(hazardRadius - 0.08, hazardRadius, 48).rotateX(-Math.PI / 2),
    hazard, DROP_X, 0.032, DROP_Z);
  warning.castShadow = false;
  warning.visible = false;
  const retreat = p.overlay('quarantine-order');
  retreat.setAttribute('role', 'status');
  retreat.textContent = 'YÜK DÜŞÜYOR · HALKADAN ÇIK';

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
      player.station(x, z + 0.6, x, z, PULL_TIME, () => {
        opening = 0;
        sound = true;
        player.act('hang');
      });
  };

  let opening = has('bolme') ? impactTime : -1;
  let sound = false;
  carrier.y = opening < 0 ? stowedHeight : REST;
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
    if (opening >= 0) opening = Math.min(impactTime, opening + dt);
    const live = inside && !player.mauled;
    const release = THREE.MathUtils.smoothstep(opening, PULL_TIME, PULL_TIME + 0.28);
    for (const { pivot, side } of flaps) pivot.rotation.z = side * release * 1.87;
    const progress = opening / 3;
    const tension = ropeTension(progress);
    const grip = THREE.MathUtils.smoothstep(progress, 0.09, 0.17) * (1 - THREE.MathUtils.smoothstep(progress, 0.74, 0.86));
    const pulling = live && opening >= 0 && opening < PULL_TIME;
    if (pulling) {
      player.body().position.y = grip * (0.24 + tension * 0.38);
      for (const [at, gain] of [[0.65, 0.35], [1.24, 0.53], [1.87, 0.95]] as const) {
        if (before < at && opening >= at) player.device('chain', gain);
      }
    }
    if (inside && before < PULL_TIME && opening >= PULL_TIME) {
      player.body().position.y = 0;
      player.device('unlatch', 0.9);
    }
    const marked = found === seals.length && !has('bolme') && opening < impactTime;
    const falling = opening >= FALL_START && opening < impactTime;
    const inZone = Math.hypot(px - DROP_X, pz - DROP_Z) < hazardRadius;
    warning.visible = marked;
    hazard.color.set(falling ? '#ff5c42' : '#ecae56');
    hazard.opacity = falling ? 0.48 + 0.46 * Math.sin(opening * 16) ** 2 : 0.42;
    retreat.classList.toggle('on', live && falling && inZone);
    const raised = (seals.length - found) * 0.7;
    ropeEnd.set(DROP_X, Math.min(anchor.y - 0.06, 2.06 + raised), DROP_Z);
    if (pulling && grip > 0 && player.grip) {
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
    const fall = THREE.MathUtils.clamp((opening - FALL_START) / fallDuration, 0, 1);
    carrier.y = THREE.MathUtils.lerp(stowedHeight, REST, fall * fall);
    if (before >= 0 && before < impactTime && opening >= impactTime && !has('bolme')) {
      set('bolme');
      if (inside) {
        player.device('clank', 1);
        player.device('slam', 1);
        if (live && inZone) player.die('vana');
      }
    }
    prop.visible = release > 0.02 && opening < impactTime
      && game.pickups.some(s => s.item === 'valve' && s.room === p.room.id);
    prop.position.set(DROP_X,carrier.y,DROP_Z);
  });
}

const room27 = make(27, '#3d5f73', invertedRoom);

const SPREAD = 2.2;
const REACH = 2.4;
const AIM_WIDTH = 0.7;
const SIGHT = 11;

function waterChannel(p: Parts) {
  const channel = new THREE.CatmullRomCurve3([
    [-SPREAD, 0.43], [-SPREAD, 1.14], [-1.38, 1.88], [0, 1.88],
    [1.38, 1.88], [SPREAD, 1.14], [SPREAD, 0], [SPREAD, -1.14],
    [1.38, -1.88], [0, -1.88], [-1.38, -1.88], [-SPREAD, -1.14], [-SPREAD, -0.43],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const segments = 96;
  const ribbon = (width: number, y: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(width, 1, 1, segments);
    const pos = geo.attributes.position;
    for (let i = 0; i <= segments; i++) {
      const pt = channel.getPointAt(i / segments);
      const dir = channel.getTangentAt(i / segments);
      for (const side of [-1, 1]) {
        const offset = width * 0.5 * side;
        pos.setXYZ(i * 2 + (side + 1) / 2, pt.x + dir.z * offset, y, pt.z - dir.x * offset);
      }
    }
    geo.computeVertexNormals();
    const mesh = p.kit.add(geo, mat, 0, 0, 0);
    mesh.castShadow = false;
    return geo;
  };
  ribbon(0.44, 0.042, p.kit.mat('#bd9258', 0.4, 0.65));
  ribbon(0.36, 0.046, p.theme.dark);
  const stream = ribbon(0.3, 0.05, p.kit.mat('#108cbb', 0.18, 0.4, 0.7));
  const glints = p.kit.keep(new THREE.InstancedMesh(p.kit.keep(new THREE.SphereGeometry(1, 6, 4)), p.kit.light('#a7ffff'), 22));
  glints.frustumCulled = false;
  p.kit.group.add(glints);
  const drop = new THREE.Object3D();
  let fill = has('core0') ? 1 : 0;
  let time = 0;
  p.tick((dt) => {
    fill = has('core0') ? Math.min(1, fill + dt * 0.48) : 0;
    stream.setDrawRange(0, Math.floor(fill * segments) * 6);
    glints.visible = fill > 0;
    if (!glints.visible) return;
    time = (time + dt * 0.14) % 1;
    let count = 0;
    for (let i = 0; i < 22; i++) {
      const t = (time + i / 22) % 1;
      if (t > fill) continue;
      const dir = channel.getTangentAt(t);
      channel.getPointAt(t, drop.position);
      drop.position.y = 0.057;
      drop.rotation.y = Math.atan2(dir.x, dir.z);
      drop.translateX(0.088 * Math.sin(i * 5 + time * Math.PI * 2));
      drop.scale.set(0.016, 0.009, 0.055 + (i % 4) * 0.029);
      drop.updateMatrix();
      glints.setMatrixAt(count++, drop.matrix);
    }
    glints.count = count;
    glints.instanceMatrix.needsUpdate = true;
  });
}

function mechanism(p: Parts): void {
  waterChannel(p);
  maintenanceLocker(p);
  const functions = { core0: 'Ayna soğutması', core1: 'Yön referansı', core2: 'Optik hizalama' };
  const carrierModel = new THREE.Group();
  carrierModel.position.set(0, Math.min(3.35, CONFIG.world.wallHeight * 0.7), 0);
  p.kit.group.add(carrierModel);
  p.kit.add(new THREE.TorusGeometry(1.23, 0.045, 8, 64), p.theme.steel, 0, 0, 0, carrierModel).rotation.x = Math.PI / 2;
  const petals = CORES.map((core, i) => {
    const hinge = new THREE.Group();
    hinge.rotation.y = (i * Math.PI * 2) / CORES.length;
    carrierModel.add(hinge);
    const petal = new THREE.Group();
    petal.position.z = 0.76;
    hinge.add(petal);
    const trace = p.theme.flat(core.color, 0);
    p.kit.add(new THREE.BoxGeometry(0.67, 0.31, 0.045), p.theme.dark, 0, 0, 0, petal);
    p.kit.add(new THREE.BoxGeometry(0.57, 0.055, 0.05), trace, 0, 0, 0.031, petal);
    return { core, petal, trace };
  });
  let elapsed = 0;
  let alignment = ALIGNMENT_BEATS[ALIGNMENT_BEATS.length - 1] + 1;
  p.tick((dt, player, inside) => {
    elapsed += dt;
    const before = alignment;
    alignment += dt;
    if (inside) {
      for (const beat of ALIGNMENT_BEATS) {
        if (before < beat && alignment >= beat) player.device('panel', 0.72);
      }
    }
    if (has('core1')) carrierModel.rotation.y += dt * 0.32;
    for (const [i, { core, petal, trace }] of petals.entries()) {
      const installed = has(core.flag);
      petal.rotation.x = THREE.MathUtils.damp(petal.rotation.x, installed ? -0.58 : 0.12, 3, dt);
      const glow = installed ? 1.1 + (i === 1 ? 0.6 * Math.sin(elapsed * 5) ** 2 : 0) : 0.03;
      trace.emissiveIntensity = THREE.MathUtils.damp(trace.emissiveIntensity, glow, 3, dt);
    }
  });
  const stands = CORES.map(core => {
    const x = core.item === 'coreWater' ? -SPREAD : core.item === 'coreSound' ? SPREAD : 0;
    const orb = createItemModel(core.item);
    if (core.item === 'coreLight') orb.name = 'installed-prism';
    orb.scale.setScalar(2.5);
    orb.position.set(x, 1.48, 0);
    p.kit.group.add(orb);
    p.theme.hex(0.64, 0.56, p.theme.steel, x, 0.28, 0);
    p.theme.ring(0.57, p.theme.flat(core.color, 1), x, 0.59, 0);
    const glow = p.kit.keep(new THREE.MeshBasicMaterial({
      color: core.color, transparent: true, depthWrite: false, toneMapped: false,
    }));
    const center = p.theme.hex(0.49, 0.016, glow, x, 0.583, 0);
    center.castShadow = false;
    center.visible = false;
    const signal = beacon(p.kit.group, x, 1.05, 0, core.color);
    let pulse = 0;
    p.kit.solid(x, 0, 1.15, 1.15, 0.59);
    p.tick((dt, _player, inside) => {
      orb.rotation.y += dt;
      orb.visible = has(core.flag);
      const wanted = inside && !orb.visible && game.slots.includes(core.item);
      signal(dt, wanted);
      pulse = wanted ? pulse + dt : 0;
      center.visible = wanted;
      glow.opacity = 0.12 + (0.5 + 0.5 * Math.cos(pulse * Math.PI * 2.6)) * 0.8;
    });
    const low = new THREE.Vector3(p.room.center.x + x, 0.2, p.room.center.z);
    return { core, x, orb, low, high: low.clone().setY(1.8) };
  });

  let viewer: RoomPlayerState | null = null;
  p.tick((_dt, player) => (viewer = player));
  const aimed = () => {
    if (!viewer || viewer.roomId !== p.room.id) return null;
    const ray = viewer.aim();
    const along = new THREE.Vector3();
    let best: (typeof stands)[number] | null = null;
    let nearest = SIGHT;
    for (const stand of stands) {
      if (ray.distanceSqToSegment(stand.low, stand.high, along) > AIM_WIDTH * AIM_WIDTH) continue;
      const gap = ray.origin.distanceTo(along);
      if (gap >= nearest) continue;
      nearest = gap;
      best = stand;
    }
    return best;
  };
  const close = (x: number) => !!viewer && Math.hypot(viewer.position.x - p.room.center.x - x, viewer.position.z - p.room.center.z) < REACH;

  p.prompt(() => {
    const stand = aimed();
    if (!stand) return null;
    const full = has(stand.core.flag);
    return {
      title: full ? `${stand.core.name} Çekirdeği` : `${stand.core.name} Çekirdeği · ${functions[stand.core.flag]}`,
      labelOnly: full,
      at: stand.high.clone().setY(2.1),
      ready: !full && close(stand.x) && game.slots[game.selected] === stand.core.item,
    };
  });
  p.press(() => {
    const stand = aimed();
    if (!viewer || !stand || !close(stand.x) || has(stand.core.flag)) return;
    const held = game.slots[game.selected];
    if (!held) return;
    viewer.face?.(p.room.center.x + stand.x, p.room.center.z);
    if (held !== stand.core.item) {
      viewer.act('deny');
      return;
    }
    game.slots[game.selected] = null;
    set(stand.core.flag);
    if (stand.core.flag === 'core1') alignment = 0;
    viewer.act('give');
    viewer.device('itemPut', 1);
  });
}

function maintenanceLocker(p: Parts): void {
  const { kit, room, theme } = p;
  const side = room.edgeAngles.find((_, index) => room.neighbors[index] === null || room.edges[index] === 'closed');
  if (side === undefined) return;
  const anchor = theme.at(side, Math.min(kit.apothem - 1.2, 7.2));
  anchor.name = 'maintenance-locker';
  const { x, z } = anchor.position;
  const metal = kit.mat('#465b5b', 0.62, 0.45);
  const glow = theme.flat('#dda162', 0.55);
  kit.add(new THREE.BoxGeometry(1.18, 1.42, 0.42), theme.dark, 0, 0.71, 0, anchor);
  kit.add(new THREE.BoxGeometry(1.04, 0.11, 0.37), metal, 0, 0.58, 0.22, anchor);
  const shutter = kit.add(new THREE.BoxGeometry(1.02, 0.72, 0.09), metal, 0, 0.93, 0.24, anchor);
  kit.add(new THREE.BoxGeometry(0.32, 0.051, 0.06), glow, 0, -0.18, 0.05, shutter);
  const sig = new THREE.Group();
  sig.name = 'maintenance-key';
  sig.position.set(0, 0.71, 0.33);
  anchor.add(sig);
  const brass = kit.mat('#c49a59', 0.35, 0.65);
  kit.add(new THREE.TorusGeometry(0.1, 0.034, 8, 6), brass, -0.07, 0, 0, sig);
  kit.add(new THREE.BoxGeometry(0.23, 0.032, 0.056), brass, 0.092, 0, 0, sig);
  kit.add(new THREE.BoxGeometry(0.055, 0.083, 0.056), brass, 0.168, -0.028, 0, sig);
  kit.obstacles.push({ x: room.center.x + x, z: room.center.z + z, w: 1.18, d: 0.52, y0: 0, y1: 1.42, rot: anchor.rotation.y });
  const ready = () => CORES.some(core => has(core.flag));
  const spark = beacon(sig, 0, 0.32, 0, '#efca81');
  let open = ready() ? 1 : 0;
  p.tick((dt, player, inside) => {
    if (player.previewTime === undefined) open = THREE.MathUtils.damp(open, ready() ? 1 : 0, 7, dt);
    const shown = player.previewTime === undefined ? open
      : Math.max(open, THREE.MathUtils.smootherstep(player.previewTime, 1.55, 2.35));
    shutter.position.y = 0.93 + 0.68 * shown;
    sig.visible = shown > 0.75 && !has(MAINTENANCE.key);
    spark(dt, inside && sig.visible);
  });
  p.watch(createUse(room, x, z, player => sig.visible && player.previewTime === undefined && !player.usingStation() ? {
    title: 'Bakım anahtarını al',
    run: () => {
      if (!ready() || has(MAINTENANCE.key)) return;
      set(MAINTENANCE.key);
      player.act('take');
      player.device('itemTake', 0.85);
      showNotice('Bakım anahtarı alet askısına eklendi');
    },
  } : null, x, z, 1.16));
}

const room29 = make(MAINTENANCE.lockerRoom, '#8a7440', mechanism);

export const mechanismRooms: RoomModule[] = [...soundRooms, room27, room29];
