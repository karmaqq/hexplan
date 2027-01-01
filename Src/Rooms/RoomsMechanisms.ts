import * as THREE from 'three';
import type { DeathCause, DeathImpact } from '../Core/Rules';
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
  let level = 0, phase = 0, feedback = 0;
  let warned = false;
  p.tick((dt,player,inside,px,pz)=>{
    uniforms.time.value += dt;
    feedback = inside ? Math.max(0, feedback - dt) : 0;
    const here=inside && !player.mauled && player.previewTime===undefined;
    const headset = here && game.headsetOn;
    const mine = here && mines.some(point => Math.hypot(px - point.x, pz - point.y) < 0.62);
    const noise = here ? player.running && player.noise > 0 ? 3 : player.noise : 0;
    const fatal = (mine && noise > 0) || (here && player.impact && !player.airborne);
    if (!here || feedback > 0) level = feedback > 0 ? Math.min(1, feedback * 5) : 0;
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
    for (const [i, tower] of speakers.entries()) {
      tower.scale.z = 1 + (feedback > 0 ? 0.22 + Math.sin(uniforms.time.value * 90 + i) * 0.11 : Math.exp(-pulseAge*9)*0.19);
    }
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
    if(level>=1 && feedback===0){
      feedback=1.69;
      for (const tower of speakers) player.device('deathFeedback', 0.58, tower.getWorldPosition(new THREE.Vector3()).setY(2.3));
      player.die('gurultu');
    }
  });
}

type Spot = { x: number; z: number; hx: number; hz: number };

function pressRoom(p: Parts): void {
  const { kit, theme, room } = p;
  const top = CONFIG.world.wallHeight;
  const toward = (id: number, inset: number) => {
    const a = room.edgeAngles[room.neighbors.indexOf(id)];
    return new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(kit.apothem - inset);
  };
  const entries = [toward(26, 1.2), toward(24, 1.2)];
  const panelAngle = room.edgeAngles[room.neighbors.indexOf(26)] + Math.PI;
  const inward = new THREE.Vector2(-Math.cos(panelAngle), -Math.sin(panelAngle));
  const breaker = inward.clone().multiplyScalar(-(kit.apothem - .75));
  const stand = breaker.clone().addScaledVector(inward, .95);
  const normals = room.edgeAngles.map(a => new THREE.Vector2(Math.cos(a), Math.sin(a)));
  const reserved: Spot[] = [
    ...entries.map(at => ({ x: at.x, z: at.y, hx: 1.5, hz: 1.5 })),
    { x: stand.x, z: stand.y, hx: 2.1, hz: 2.1 },
    { x: 4.2, z: 2.4, hx: .7, hz: .7 },
    ...theme.corners.filter((_, i) => i % 2).map(a => ({ x: Math.cos(a) * CONFIG.world.hexRadius * .78, z: Math.sin(a) * CONFIG.world.hexRadius * .78, hx: .7, hz: .7 })),
  ];
  const taken: Spot[] = [];
  const fits = (s: Spot) => [-1, 1].every(i => [-1, 1].every(j => normals.every(n => n.x * (s.x + i * s.hx) + n.y * (s.z + j * s.hz) < kit.apothem - .12)))
    && [...reserved, ...taken].every(o => Math.abs(o.x - s.x) > o.hx + s.hx + .04 || Math.abs(o.z - s.z) > o.hz + s.hz + .04);
  const place = (hx: number, hz: number, turnable = true): (Spot & { turned: boolean }) | undefined => {
    for (let n = 0; n < 900; n++) {
      const turned = turnable && Math.random() < .5;
      const spot = { x: (Math.random() - .5) * 2 * kit.apothem, z: (Math.random() - .5) * 2.3 * kit.apothem, hx: turned ? hz : hx, hz: turned ? hx : hz, turned };
      if (!fits(spot)) continue;
      taken.push(spot);
      return spot;
    }
    return undefined;
  };
  const found = <T>(list: Array<T | undefined>) => list.filter((item): item is T => item !== undefined);

  const maceSpots = found([0, 1].map(() => place(2.75, .8)));
  const bladeSpots = found([0, 1, 2].map(() => place(1.45, .42)));
  const ventSpots = found([0, 1, 2].map(() => place(.5, .5, false)));

  const unit = kit.keep(new THREE.BoxGeometry(1, 1, 1));
  const tube = kit.keep(new THREE.CylinderGeometry(1, 1, 1, 10));
  const tooth = kit.keep(new THREE.ConeGeometry(1, 1, 4));
  const link = kit.keep(new THREE.TorusGeometry(.1, .028, 6, 12));
  const wedge = kit.keep(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-.5, .5), new THREE.Vector2(.5, .5), new THREE.Vector2(0, -.5)]), { depth: 1, bevelEnabled: false }).translate(0, 0, -.5));
  const iron = theme.flat('#2b3345');
  const chrome = theme.flat('#c4cfdd', 0, .55);
  const ochre = theme.flat('#d99a2b', .18);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, x: number, y: number, z: number, w: number, h: number, d: number) => {
    const mesh = kit.add(geo, mat, x, y, z, parent);
    mesh.scale.set(w, h, d);
    return mesh;
  };
  const group = (x: number, y: number, z: number, parent: THREE.Object3D = kit.group) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  const collider = (x: number, z: number, w: number, d: number, y0 = -10, y1 = -10) => {
    const box = { x: room.center.x + x, z: room.center.z + z, w, d, y0, y1 };
    kit.obstacles.push(box);
    return box;
  };

  const spots: Array<Spot & { wide: boolean; turned: boolean; mate?: number }> = [];
  for (let i = 0; i < 8; i++) {
    const spot = place(1.18, .6);
    if (spot) spots.push({ ...spot, wide: true });
  }
  for (let tries = 0; spots.length < 28 && tries < 80; tries++) {
    const singles = spots.map((s, i) => ({ s, i })).filter(({ s }) => !s.wide);
    if (singles.length > 3 && Math.random() < .5) {
      const { s, i } = singles[Math.floor(Math.random() * singles.length)];
      const a = Math.floor(Math.random() * 4) * Math.PI / 2;
      const spot = { x: s.x + Math.round(Math.cos(a)) * 1.25, z: s.z + Math.round(Math.sin(a)) * 1.25, hx: .6, hz: .6 };
      if (fits(spot)) {
        taken.push(spot);
        spots.push({ ...spot, wide: false, turned: false, mate: i });
      }
      continue;
    }
    const spot = place(.6, .6, false);
    if (spot) spots.push({ ...spot, wide: false });
  }

  const presses: Array<{ x: number; z: number; head: THREE.Group; rod: THREE.Mesh; lamp: THREE.MeshStandardMaterial; box: ReturnType<typeof collider>; offset: number; period: number; last: number }> = [];
  spots.forEach((s, i) => {
    const w = s.hx * 2 - .06, d = s.hz * 2 - .06;
    part(unit, iron, kit.group, s.x, top - .09, s.z, w * .7, .18, d * .7);
    part(tube, iron, kit.group, s.x, top - .42, s.z, .25, .55, .25);
    part(tube, ochre, kit.group, s.x, top - .68, s.z, .29, .07, .29);
    const head = group(s.x, HIGH, s.z);
    const rod = part(tube, chrome, head, 0, HEAD + .5, 0, .15, 1, .15);
    const lamp = theme.flat('#4dff88', .8);
    part(unit, theme.steel, head, 0, .08, 0, w, .5, d);
    part(unit, iron, head, 0, .36, 0, w * .66, .12, d * .66);
    part(unit, iron, head, 0, -.215, 0, w - .06, .09, d - .06);
    part(unit, lamp, head, 0, -.09, 0, w + .012, .07, d + .012);
    for (const side of [-1, 1]) for (const end of [-1, 1]) part(unit, ochre, head, side * (w / 2 - .06), .1, end * (d / 2 - .06), .15, .52, .15);
    if (s.wide) {
      const long = group(0, -.33, 0, head);
      long.rotation.y = s.turned ? Math.PI / 2 : 0;
      part(wedge, chrome, long, 0, 0, 0, .5, .14, 1.04).rotation.y = Math.PI / 2;
      part(wedge, chrome, long, 0, 0, 0, .34, .14, 2.18).rotation.y = Math.PI / 2;
    } else if (i % 2) {
      for (const x of [-.3, 0, .3]) for (const z of [-.3, 0, .3]) part(tooth, chrome, head, x, -.33, z, .09, .14, .09).rotation.x = Math.PI;
    } else {
      part(unit, chrome, head, 0, -.33, 0, w - .18, .14, d - .18);
    }
    const mate = s.mate === undefined ? undefined : presses[s.mate];
    presses.push({
      x: s.x, z: s.z, head, rod, lamp, box: collider(s.x, s.z, w, d),
      offset: mate?.offset ?? Math.random() * 4, period: mate?.period ?? CYCLE + Math.random() * 1.4, last: 0,
    });
  });

  const bladeShape = new THREE.Shape([new THREE.Vector2(-1.14, 0), new THREE.Vector2(1.14, .46), new THREE.Vector2(1.14, .96), new THREE.Vector2(-1.14, .96)]);
  const bladeGeo = kit.keep(new THREE.ExtrudeGeometry(bladeShape, { depth: .08, bevelEnabled: false }).translate(0, 0, -.04));
  const blades = bladeSpots.map((s, i) => {
    const mount = group(s.x, 0, s.z);
    mount.rotation.y = s.turned ? Math.PI / 2 : 0;
    for (const side of [-1, 1]) {
      part(unit, iron, mount, side * 1.3, top / 2, 0, .2, top, .28);
      part(unit, theme.steel, mount, side * 1.3, .07, 0, .28, .14, .76);
      part(unit, ochre, mount, side * 1.3, 1.1, 0, .215, .16, .295);
      collider(s.x + (s.turned ? 0 : side * 1.3), s.z - (s.turned ? side * 1.3 : 0), s.turned ? .28 : .2, s.turned ? .2 : .28, 0, top);
    }
    part(unit, iron, mount, 0, top - .16, 0, 2.8, .32, .36);
    part(tube, chrome, mount, 0, top - .42, 0, .15, .5, .15).rotation.x = Math.PI / 2;
    const blade = group(0, HIGH, 0, mount);
    part(bladeGeo, chrome, blade, 0, 0, 0, 1, 1, 1);
    part(unit, theme.pale, blade, 0, .25, 0, Math.hypot(2.28, .46), .045, .1).rotation.z = Math.atan2(.46, 2.28);
    part(unit, iron, blade, 0, 1.13, 0, 2.34, .38, .26);
    for (const x of [-.8, -.27, .27, .8]) part(tube, ochre, blade, x, 1.13, 0, .065, .3, .065).rotation.x = Math.PI / 2;
    const cables = [-.7, .7].map(x => part(tube, theme.pale, mount, x, 0, 0, .022, 1, .022));
    return { mount, blade, cables, offset: i * 1.25, last: 0 };
  });

  const spikeAxes = [-1, 1].flatMap(a => [-1.618, 1.618].flatMap(b => [[0, a, b], [a, b, 0], [b, 0, a]].map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize())));
  const maceRadius = 0.46;
  const spikeBase = 0.39;
  const spikeTip = 0.73;
  const chainTop = top - .3;
  const chainLength = top - 1.3;
  const maces = maceSpots.map((s, i) => {
    part(unit, iron, kit.group, s.x, top - .1, s.z, s.turned ? .3 : 1.5, .2, s.turned ? 1.5 : .3);
    const socket = group(s.x, chainTop, s.z);
    socket.rotation.y = s.turned ? Math.PI / 2 : 0;
    part(tube, theme.steel, socket, 0, 0, 0, .17, .46, .17).rotation.x = Math.PI / 2;
    const hinge = group(0, 0, 0, socket);
    for (let n = 0; n * .17 < chainLength - .45; n++) {
      const ring = part(link, chrome, hinge, 0, -.14 - n * .17, 0, 1, 1.15, 1);
      ring.rotation.y = n % 2 ? Math.PI / 2 : 0;
    }
    const head = group(0, -chainLength, 0, hinge);
    kit.add(new THREE.IcosahedronGeometry(maceRadius, 1), iron, 0, 0, 0, head);
    part(tube, ochre, head, 0, 0, 0, .468, .08, .468);
    for (const v of spikeAxes) {
      const middle = (spikeBase + spikeTip) / 2;
      const spike = part(tooth, chrome, head, v.x * middle, v.y * middle, v.z * middle, .11, spikeTip - spikeBase, .11);
      spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
    }
    return { hinge, head, phase: i * 1.7 };
  });

  const vents = ventSpots.map((s, i) => {
    const grate = theme.flat('#3a3f4b', 0, .5);
    part(unit, iron, kit.group, s.x, .012, s.z, .98, .024, .98);
    for (const side of [-1, 1]) {
      part(unit, theme.steel, kit.group, s.x + side * .47, .04, s.z, .08, .08, 1.02);
      part(unit, theme.steel, kit.group, s.x, .04, s.z + side * .47, .86, .08, .08);
    }
    for (let j = -3; j <= 3; j++) part(unit, grate, kit.group, s.x + j * .12, .048, s.z, .048, .05, .86);
    const fire = group(s.x, .07, s.z);
    const flames = ['#ff3a0c', '#ff8a1c', '#ffd35a', '#e8f4ff'].map((color, n) => {
      const mat = kit.keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .5 + n * .13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const profile = [[.2, 0], [.42, .16], [.34, .42], [.2, .72], [0, 1]].map(([r, y]) => new THREE.Vector2(r * (1 - n * .2), y));
      const mesh = kit.add(new THREE.LatheGeometry(profile, 14), mat, 0, 0, 0, fire);
      mesh.castShadow = mesh.receiveShadow = false;
      return mesh;
    });
    const spark = theme.flat('#ffb347', 2.2);
    const embers = Array.from({ length: 14 }, () => part(tooth, spark, fire, 0, 0, 0, .028, .1, .028));
    return { x: s.x, z: s.z, grate, fire, flames, embers, offset: i * 1.93 };
  });

  const height = (t: number) => {
    if (t < WARN) return HIGH;
    if (t < DROP) return HIGH - 0.3 * ((t - WARN) / (DROP - WARN)) + Math.sin(t * 70) * 0.04;
    if (t < HIT) return THREE.MathUtils.lerp(HIGH - 0.3, LOW, ((t - DROP) / (HIT - DROP)) ** 2);
    if (t < LIFT) return LOW;
    return THREE.MathUtils.lerp(LOW, HIGH, Math.min(1, (t - LIFT) / (CYCLE - LIFT)));
  };
  const BLADE_CYCLE = 3.8;
  const drop = (t: number) => {
    if (t < 1.5) return HIGH;
    if (t < 2.1) return HIGH + Math.sin(t * 65) * .035;
    if (t < 2.26) return THREE.MathUtils.lerp(HIGH, 0, ((t - 2.1) / .16) ** 2);
    if (t < 2.65) return 0;
    return HIGH * Math.min(1, (t - 2.65) / (BLADE_CYCLE - 2.65));
  };
  const bladeNormal = new THREE.Vector3();
  const bladePosition = new THREE.Vector3();
  const ball = new THREE.Vector3();
  const spine = new THREE.Vector3();
  const spikeDirection = new THREE.Vector3();
  const spikeStart = new THREE.Vector3();
  const spikePoint = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const maceRotation = new THREE.Quaternion();
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    time += dt;
    const moving = !has('pres');
    const live = moving && inside && !player.mauled && player.previewTime === undefined;
    let struck = !live;
    const hit = (cause: DeathCause, impact?: DeathImpact) => {
      if (struck) return;
      struck = true;
      player.die(cause, impact);
    };
    const feet = player.position.y;
    const crown = feet + CONFIG.player.height * (player.crouched ? .73 : 1);
    const bodyRadius = Math.min(CONFIG.player.radius, (crown - feet) * 0.5);
    const lower = feet + bodyRadius;
    const upper = crown - bodyRadius;
    const sound = (x: number, y: number, z: number) => {
      const far = Math.hypot(room.center.x + x - player.position.x, room.center.z + z - player.position.z);
      return { far, gain: THREE.MathUtils.clamp(1 - far / 15, 0.1, 0.8), at: { x: room.center.x + x, y, z: room.center.z + z, cut: inside ? 20000 : far < 11 ? 1800 : 650 } };
    };
    presses.forEach((s, i) => {
      const t = Math.min(CYCLE - .001, (time + s.offset) % s.period);
      const y = moving ? height(t) : THREE.MathUtils.damp(s.head.position.y, HIGH, 5, dt);
      s.head.position.y = y;
      const crushing = moving && t >= DROP && t < LIFT;
      const warn = moving && t >= WARN - .8 && t < LIFT;
      const danger = warn && t >= DROP - .15;
      s.lamp.color.set(!moving ? '#70989d' : danger ? '#ff2a2a' : warn ? '#ffd000' : '#4dff88');
      s.lamp.emissive.copy(s.lamp.color);
      s.lamp.emissiveIntensity = warn ? 1.7 + Math.sin(t * 24) * .7 : .7;
      const reach = Math.max(.05, top - .6 - y - HEAD);
      s.rod.scale.y = reach;
      s.rod.position.y = HEAD + reach / 2;
      const low = !crushing && y - HEAD < 1;
      s.box.y0 = low ? y - HEAD : -10;
      s.box.y1 = low ? y + HEAD : -10;
      const crossed = (at: number) => s.last < at && t >= at;
      const cue = sound(s.x, y, s.z);
      if (moving && (inside ? cue.far < 11 : cue.far < 24 && i % 7 === 0)) {
        const gain = inside ? cue.gain : .3 * (1 - cue.far / 24);
        if (crossed(WARN)) player.device('hiss', gain * 0.5, cue.at);
        if (crossed(HIT)) player.device('slam', gain, cue.at);
      }
      const dx = Math.max(0, Math.abs(px - s.x) - s.box.w * 0.5);
      const dz = Math.max(0, Math.abs(pz - s.z) - s.box.d * 0.5);
      if (live && !struck && crushing && y - HEAD <= crown && y + HEAD >= feet
        && dx * dx + dz * dz <= bodyRadius * bodyRadius) {
        player.device('crush', 1, cue.at);
        hit('pres', { origin: new THREE.Vector3(cue.at.x, y, cue.at.z) });
      }
      s.last = t;
    });
    blades.forEach(blade => {
      const t = (time + blade.offset) % BLADE_CYCLE;
      const y = moving ? drop(t) : THREE.MathUtils.damp(blade.blade.position.y, HIGH, 5, dt);
      const before = blade.blade.position.y;
      blade.blade.position.y = y;
      blade.cables.forEach(cable => {
        const length = Math.max(.05, top - .45 - y - 1.3);
        cable.scale.y = length;
        cable.position.y = y + 1.3 + length / 2;
      });
      const cue = sound(blade.mount.position.x, y, blade.mount.position.z);
      if (moving && inside && cue.far < 13) {
        if (blade.last < 1.5 && t >= 1.5) player.device('hiss', cue.gain * .6, cue.at);
        if (blade.last < 2.26 && t >= 2.26) player.device('slam', cue.gain, cue.at);
      }
      blade.last = t;
      if (moving && inside && player.previewTime === undefined && t >= 2.1 && t <= 2.65 && y < before) {
        player.cutLoose(blade.mount, before, y);
      }
      if (!live || t < 2.1 || t > 2.65) return;
      const at = blade.mount.worldToLocal(player.position.clone());
      const edge = THREE.MathUtils.clamp((at.x + 1.14) / 2.28, 0, 1) * 0.46;
      if (Math.abs(at.x) < 1.14 && Math.abs(at.z) < .22 && y + edge <= crown && Math.max(y + 0.96, before + edge) >= feet) {
        blade.mount.getWorldDirection(bladeNormal);
        blade.mount.getWorldPosition(bladePosition);
        hit('giyotin', { cut: new THREE.Plane().setFromNormalAndCoplanarPoint(bladeNormal, bladePosition) });
      }
    });
    maces.forEach(({ hinge, head, phase }) => {
      const swing = moving ? Math.sin(time * 2 + phase) * .55 : 0;
      hinge.rotation.z = moving ? swing : THREE.MathUtils.damp(hinge.rotation.z, 0, 2, dt);
      head.getWorldPosition(ball);
      const cue = sound(ball.x - room.center.x, ball.y, ball.z - room.center.z);
      if (moving && inside && cue.far < 7 && Math.sin((time - dt) * 2 + phase) * Math.sin(time * 2 + phase) < 0) player.device('hiss', cue.gain * .35, cue.at);
      if (!live || struck) return;
      spine.copy(player.position).setY(THREE.MathUtils.clamp(ball.y, lower, upper));
      const centerGap = spine.distanceToSquared(ball);
      if (centerGap > (spikeTip + bodyRadius) ** 2) return;
      head.getWorldQuaternion(maceRotation);
      let contact: THREE.Vector3 | undefined;
      let direction: THREE.Vector3 | undefined;
      let height = spine.y - feet;
      let closest = Infinity;
      for (const axis of spikeAxes) {
        spikeDirection.copy(axis).applyQuaternion(maceRotation);
        spikeStart.copy(ball).addScaledVector(spikeDirection, spikeBase);
        const x = player.position.x - spikeStart.x;
        const z = player.position.z - spikeStart.z;
        const horizontal = spikeDirection.x ** 2 + spikeDirection.z ** 2;
        const length = spikeTip - spikeBase;
        let reach = horizontal > 1e-6 ? THREE.MathUtils.clamp((x * spikeDirection.x + z * spikeDirection.z) / horizontal, 0, length) : 0;
        const testY = spikeStart.y + spikeDirection.y * reach;
        if (testY < lower || testY > upper) {
          const y = THREE.MathUtils.clamp(testY, lower, upper) - spikeStart.y;
          reach = THREE.MathUtils.clamp(x * spikeDirection.x + y * spikeDirection.y + z * spikeDirection.z, 0, length);
        }
        spikePoint.copy(spikeStart).addScaledVector(spikeDirection, reach);
        spine.copy(player.position).setY(THREE.MathUtils.clamp(spikePoint.y, lower, upper));
        const gap = spikePoint.distanceToSquared(spine);
        if (gap > (bodyRadius + .045) ** 2 || gap >= closest) continue;
        closest = gap;
        direction = axis;
        contact = axis.clone().multiplyScalar(spikeBase + reach);
        height = spine.y - feet;
      }
      if (!contact || !direction) {
        if (centerGap > (maceRadius + bodyRadius) ** 2) return;
        spine.copy(player.position).setY(THREE.MathUtils.clamp(ball.y, lower, upper));
        normal.copy(spine).sub(ball);
        if (normal.lengthSq() < 1e-8) normal.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
        direction = normal.normalize().applyQuaternion(maceRotation.invert()).clone();
        contact = direction.clone().multiplyScalar(maceRadius);
      }
      hit('gurz', { mace: { head, contact, normal: direction, height } });
    });
    vents.forEach(({ x, z, grate, fire, flames, embers, offset }, i) => {
      const t = (time + offset) % 5.8;
      const red = !moving ? 0 : t < 1 ? t : t < 3 ? 1 : Math.max(0, 1 - (t - 3) * 2.5);
      grate.emissive.setRGB(1, .12, .02);
      grate.emissiveIntensity = red * red * 2.2;
      const rise = moving ? THREE.MathUtils.smoothstep(t, 1, 1.1) * (1 - THREE.MathUtils.smoothstep(t, 2.9, 3)) : 0;
      fire.visible = rise > .01;
      const tall = 3.5 * rise;
      flames.forEach((flame, n) => {
        const wobble = 1 + .12 * Math.sin(time * 37 + n * 2.1 + i);
        flame.scale.set(wobble, Math.max(.001, tall * (1 - n * .2) * (1 + .07 * Math.sin(time * 53 + n))), wobble);
        flame.rotation.y = time * (7 + n * 3);
      });
      embers.forEach((ember, n) => {
        const life = (time * 1.9 + n * .173) % 1;
        const a = n * 2.4 + time * 3;
        ember.position.set(Math.cos(a) * (.1 + life * .28), life * tall * 1.12, Math.sin(a) * (.1 + life * .28));
        ember.scale.setScalar(Math.max(.001, .06 * (1 - life)));
      });
      const cue = sound(x, .3, z);
      if (moving && inside && cue.far < 12) {
        if (t - dt < 0 || (t < dt)) player.device('hiss', cue.gain * .8, cue.at);
        if (t - dt < 1 && t >= 1) player.device('roar', cue.gain, cue.at);
      }
      if (live && rise > .2 && feet < tall && Math.hypot(px - x, pz - z) < .62) hit('alev', { origin: new THREE.Vector3(cue.at.x, .07, cue.at.z) });
    });
  });

  const console = group(breaker.x, 0, breaker.y);
  console.rotation.y = Math.atan2(inward.x, inward.y);
  part(unit, iron, console, 0, .05, 0, .9, .1, .7);
  part(unit, theme.steel, console, 0, .6, 0, .34, 1.1, .28);
  for (const x of [-.22, .22]) part(tube, iron, console, x, (top + 1.6) / 2, -.12, .05, top - 1.6, .05);
  collider(breaker.x, breaker.y, .7, .7, 0, 1.6);
  const moveBreaker = breakerHandle(kit, theme, console);
  let throwing = -1;
  p.watch(createUse(room, breaker.x, breaker.y, (player) => (has('pres') || throwing >= 0 || player.usingStation() ? null : {
    title: 'Pres şalterini indir',
    run: () => {
      const x = room.center.x + breaker.x;
      const z = room.center.z + breaker.y;
      player.station(room.center.x + stand.x, room.center.z + stand.y, x, z, LEVER_TIME, () => {
        throwing = 0;
        player.act('lower');
        player.device('breaker', 1);
      });
    },
  })));
  const mark = beacon(kit.group, breaker.x, 2.2, breaker.y, 'alert');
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
      title: full ? `${stand.core.name} Çekirdeği` : `${stand.core.name} Çekirdeği yuvası`,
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
