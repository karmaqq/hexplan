import { beamContact, mirrorPath, adjustment, SETTINGS, BOUNCES } from './MirrorPath';
import { tools } from '../Tools';
import * as THREE from 'three';
import { BOOTS_SPEED, CROUCH_RATIO, CONFIG, POISON_ROOM, game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { beacon, createUse, garden, setZone, ZONE, type RoomModule } from './RoomKit';
import { has, make, set, type Parts } from './RoomShell';

const BEAM_Y = 1.9;

const CYAN = '#74ebff';
const AMBER = '#ffbd58';

const lit30 = () => has('ray30') || has('ray1');

export function toward(p: Parts, neighbor: number): THREE.Vector2 {
  const a = p.room.edgeAngles[p.room.neighbors.indexOf(neighbor)];
  return new THREE.Vector2(Math.cos(a), Math.sin(a));
}

function wallGap(p: Parts, from: THREE.Vector2, direction: THREE.Vector2): number {
  return Math.min(...p.room.edgeAngles.map((a) => {
    const normal = new THREE.Vector2(Math.cos(a), Math.sin(a));
    const projection = direction.dot(normal);
    return projection > 0.001 ? (p.kit.apothem - from.dot(normal)) / projection : Infinity;
  }));
}

type OpticalRoom=Parts & {segments:THREE.Mesh[]};

function opticalRoom(setup:(room:OpticalRoom)=>void){
  return (p:Parts)=>{
    const segments:THREE.Mesh[]=[];
    const touches=beamContact();
    const feet=new THREE.Vector3();
    setup({...p,segments});
    p.tick((_dt,player,inside,x,z)=>{
      if(!inside || player.mauled || player.previewTime!==undefined || (__LOCAL__ && tools.ghostActive)) return;
      feet.set(x,player.position.y,z);
      const height=CONFIG.player.height*(player.crouched?CROUCH_RATIO:1);
      for(const segment of segments){
        if(!touches(feet,height,Math.min(CONFIG.player.radius,height/2),segment)) continue;
        player.die('isin');
        player.device('spark',0.75);
        player.device('hiss',0.38);
        break;
      }
    });
  };
}

function lightRibbon(p: OpticalRoom, tone: string, width: number) {
  const clock = { value: 0 };
  const offset = { value: 0 };
  const material = p.kit.keep(new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    uniforms: { clock, offset, tint: { value: new THREE.Color(tone === CYAN ? '#00ceff' : tone === AMBER ? '#ff9208' : tone) } },
    vertexShader: `
      uniform float offset;
      varying vec2 path;
      void main() {
        vec3 axis = modelViewMatrix[0].xyz;
        vec3 mid = modelViewMatrix[3].xyz;
        vec3 side = cross(axis,mid);
        side = dot(side,side) < 0.000001 ? vec3(0.,1.,0.) : normalize(side);
        path = vec2(uv.x * length(axis) + offset, uv.y * 2. - 1.);
        gl_Position = projectionMatrix * vec4(mid + axis*position.x + side*position.y, 1.);
      }`,
    fragmentShader: `
      varying vec2 path;
      uniform vec3 tint;
      uniform float clock;
      void main() {
        float travel = path.x - clock*3.8;
        float packet = pow(max(0.,cos(travel*1.62)),14.);
        float band = sin(path.x*5.4-clock*6.) * sin(path.x*1.7-clock*2.);
        float y = abs(path.y);
        float aa = clamp(fwidth(path.y),0.002,0.38);
        float radius = 0.045 + 0.026*packet + 0.006*band;
        float center = 1.-smoothstep(max(0.,radius-aa*.5),radius+aa*.5,y);
        float sheath = exp(-y*10.5)*(0.77+0.37*packet);
        float halo = exp(-y*y*4.9)*(0.21+0.15*packet+0.03*band);
        float strand = exp(-abs(path.y-.14*sin(travel*3.4+clock))*65.);
        float dust = pow(max(0.,cos(travel*7.8+sin(travel*2.))),26.) *
          exp(-abs(path.y-.31*sin(travel*8.2))*49.);
        vec3 color = mix(tint,vec3(1.),0.66*center+0.2*packet*center);
        float intensity = center+sheath+halo+strand*.19+dust*.64;
        gl_FragColor = vec4(color, min(1.,intensity) * (1.-smoothstep(.79,1.,y)));
        #include <colorspace_fragment>
      }`,
  }));
  const mesh = p.kit.add(new THREE.PlaneGeometry(1,width),material,0,BEAM_Y,0);
  mesh.visible = mesh.castShadow = mesh.receiveShadow = false;
  mesh.raycast = () => {};
  mesh.renderOrder = 1;
  p.tick(dt => clock.value += dt);
  p.segments.push(mesh);
  return { mesh, offset };
}

function beam(p: OpticalRoom, tone: string) {
  const { mesh, offset } = lightRibbon(p,tone,0.68);
  return (from: THREE.Vector2 | null, direction?: THREE.Vector2, length = 0, distance = 0) => {
    mesh.visible = !!from && !!direction && length > 0;
    if (!from || !direction) return;
    mesh.position.set(from.x + direction.x*length/2, BEAM_Y, from.y + direction.y*length/2);
    mesh.scale.x = length;
    mesh.rotation.y = -Math.atan2(direction.y,direction.x);
    offset.value = distance;
  };
}

function glint(p: Parts, at: THREE.Vector2, tone: string, size: number) {
  const clock = { value: 0 };
  const material = p.kit.keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { clock, tint: { value: new THREE.Color(tone === CYAN ? '#00ceff' : tone === AMBER ? '#ff9208' : tone) } },
    vertexShader: `
      varying vec2 v;
      void main() {
        v = uv*2.-1.;
        vec4 center = modelViewMatrix[3];
        center.z += .085;
        center.xy += position.xy;
        gl_Position = projectionMatrix*center;
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform vec3 tint;
      uniform float clock;
      void main() {
        float d = length(v);
        float spark = exp(-abs(v.y)*64.-abs(v.x)*2.8)+.68*exp(-abs(v.x)*82.-abs(v.y)*5.);
        float glow = exp(-d*4.1) * (.84+.09*sin(clock*4.));
        float white = 1.-smoothstep(.035,.18,d);
        gl_FragColor = vec4(mix(tint,vec3(1.),white),min(1.,white+glow+spark)*(1.-smoothstep(.7,1.,d)));
        #include <colorspace_fragment>
      }`,
  }));
  const spot = p.kit.add(new THREE.PlaneGeometry(size,size),material,at.x,BEAM_Y,at.y);
  spot.castShadow = spot.receiveShadow = false;
  spot.raycast = () => {};
  spot.renderOrder = 2;
  p.tick(dt => clock.value += dt);
  return spot;
}

function pedestal(p: Parts, at: THREE.Vector2, tone: string) {
  const lens = p.theme.flat(tone, 0.1);
  p.theme.hex(0.42, 1.2, p.theme.steel, at.x, 0.6, at.y, undefined, 0.34).name='beam-stand';
  p.theme.ring(0.3, lens, at.x, 1.22, at.y, undefined, 0.06);
  p.theme.hex(0.16, 0.06, lens, at.x, 1.23, at.y);
  const gold=p.kit.mat('#ce9653',0.27,0.67);
  for(const [y,r] of [[0.08,0.58],[0.22,0.48],[1.05,0.39],[1.16,0.43]]) p.theme.hex(r,0.07,gold,at.x,y,at.y);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    p.theme.hex(0.036,0.78,lens,at.x+0.36*Math.cos(a),0.64,at.y+0.36*Math.sin(a));
  }
  p.kit.solid(at.x, at.y, 0.7, 0.7, 2.4);
  return (on: boolean) => (lens.emissiveIntensity = on ? 1.8 : 0.1);
}

function solution(into: THREE.Vector2, out: THREE.Vector2, count: number): number {
  const normal = out.clone().sub(into).normalize();
  const angle = THREE.MathUtils.euclideanModulo(Math.atan2(-normal.x, normal.y), Math.PI);
  return Math.round((angle / Math.PI) * count) % count;
}

function reflect(into: THREE.Vector2, index: number, count: number): THREE.Vector2 {
  const angle = (index * Math.PI) / count;
  const normal = new THREE.Vector2(-Math.sin(angle), Math.cos(angle));
  return into.clone().addScaledVector(normal, -2 * into.dot(normal));
}

function mirrorGlass(p:Parts,tone:string){
  const strength={value:0};
  const strike={value:new THREE.Vector2()};
  const material=p.kit.keep(new THREE.ShaderMaterial({
    uniforms:{strength,strike,tint:{value:new THREE.Color(tone)}},
    vertexShader:`
      varying vec2 surface;
      void main(){
        surface=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 surface;
      uniform float strength;
      uniform vec2 strike;
      uniform vec3 tint;
      void main(){
        float d=length(surface-strike);
        vec3 glass=mix(vec3(.19,.39,.48),vec3(.66,.86,.91),smoothstep(-.54,.54,surface.y));
        vec3 halo=tint*exp(-10.*d)+vec3(1.)*(1.-smoothstep(.026,.071,d));
        gl_FragColor=vec4(glass+halo*strength,1.);
        #include <colorspace_fragment>
      }`,
  }));
  return {material,strength,strike};
}

function mirror(p: Parts, at: THREE.Vector2, tone: string, count: number, start: number, title: string, locked: () => boolean, fed: () => boolean) {
  const glow = pedestal(p, at, tone);
  const glass=mirrorGlass(p,tone);
  const stem = new THREE.Group();
  stem.position.set(at.x, BEAM_Y, at.y);
  p.kit.group.add(stem);
  p.theme.hex(0.05, 0.4, p.theme.steel, 0, -0.5, 0, stem);
  p.kit.add(new THREE.BoxGeometry(1.1, 0.72, 0.07), p.theme.steel, 0, 0, 0, stem);
  p.kit.add(new THREE.BoxGeometry(0.98, 0.6, 0.084), glass.material, 0, 0, 0, stem).receiveShadow=false;
  p.kit.add(new THREE.BoxGeometry(1.1, 0.04, 0.1), p.theme.flat(tone, 1.2), 0, 0.38, 0, stem);
  const brass=p.kit.mat('#dcad67',0.24,0.71);
  for(const side of [-1,1]){
    p.kit.add(new THREE.BoxGeometry(0.055,0.84,0.125),brass,side*0.55,0,0,stem);
    p.kit.add(new THREE.CylinderGeometry(0.093,0.093,0.16,12).rotateZ(Math.PI/2),brass,side*0.59,0,0,stem);
    p.kit.add(new THREE.BoxGeometry(1.13,0.045,0.11),brass,0,side*0.34,0,stem);
    p.kit.add(new THREE.TorusGeometry(0.21,0.012,6,6),brass,0,0,side*0.05,stem);
  }
  const signal = beacon(p.kit.group, at.x, BEAM_Y + 0.74, at.y, tone);
  p.tick((dt, _player, inside) => signal(dt, inside && !locked() && fed()));
  const state = { index: locked() ? -1 : start };
  p.watch(createUse(p.room, at.x, at.y, (player) => locked() ? null : ({
    title: fed() ? `${title} · ${(state.index * 180) / count}° · Döndür` : `${title} · ışık gelmiyor`,
    run: fed() ? () => {
      state.index = (state.index + 1) % count;
      player.device('key', 0.45);
    } : undefined,
  })));
  return {
    at,
    count,
    state,
    pose(index: number, on: boolean) {
      stem.rotation.y = (-index * Math.PI) / count;
      glass.strength.value=on?1:0;
      glow(on);
    },
  };
}

function firstLine(p: OpticalRoom) {
  const out = toward(p, POISON_ROOM);
  const corner = out.clone().multiplyScalar(3.4);
  const first = new THREE.Vector2(-3.3, corner.y);
  const origin = new THREE.Vector2(-3.3, 3);
  const down = new THREE.Vector2(0, -1);
  const east = new THREE.Vector2(1, 0);
  const emitter = pedestal(p, origin, CYAN);
  p.theme.hex(0.14, 0.62, p.theme.flat(CYAN, 1.5), origin.x, BEAM_Y - 0.3, origin.y);
  emitter(true);
  glint(p,origin,CYAN,0.94);
  const answers = [solution(down, east, 12), solution(east, out, 12)];
  const mirrors = [first, corner].map((at, i) => mirror(p, at, CYAN, 12, 6, `Ayna ${i + 1}`, lit30, () => true));
  const rays = [beam(p, CYAN), beam(p, CYAN), beam(p, CYAN)];
  p.tick((_dt, player, inside) => {
    let start = origin;
    let direction = down;
    let connected = true;
    let distance = 0;
    mirrors.forEach((m, i) => {
      const index = lit30() ? answers[i] : m.state.index;
      const reached = connected && direction.dot(m.at.clone().sub(start).normalize()) > 0.999;
      if (connected) rays[i](start, direction, reached ? start.distanceTo(m.at) : wallGap(p, start, direction), distance);
      else rays[i](null);
      m.pose(index, reached);
      connected = reached;
      if (!reached) return;
      distance += start.distanceTo(m.at);
      start = m.at;
      direction = reflect(direction, index, m.count);
    });
    if (!connected) {
      rays[2](null);
      return;
    }
    const through = direction.dot(out) > 0.999;
    rays[2](start, direction, through ? p.kit.apothem - start.dot(out) : wallGap(p, start, direction), distance);
    if (inside && through && !lit30()) {
      set('ray30');
      set('exposed');
      player.cue('solve');
    }
  });
}

function greenhouse(p: OpticalRoom) {
  garden(p.kit, true);
  const bone = p.kit.mat('#cfbe98', 0.9);
  for(const [i,[x,z,yaw,roll]] of [[0,-7.65,0.41,0.08],[-6.3,-2.4,2.2,-0.44],[6.4,2.9,-1.2,0.28]].entries()){
    const skeleton=new THREE.Group();
    skeleton.position.set(x,0.18,z);
    skeleton.rotation.set(Math.PI/2,yaw,0,'YXZ');
    p.kit.group.add(skeleton);
    const limb=(a:number[],b:number[],r=0.033)=>{
      const v=new THREE.Vector3(...a),w=new THREE.Vector3(...b);
      const m=p.kit.add(new THREE.CapsuleGeometry(r,v.distanceTo(w),3,7),bone,0,0,0,skeleton);
      m.position.lerpVectors(v,w,0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),w.sub(v).normalize());
    };
    limb([0,0,0],[0,0.68,0]);
    limb([-0.19,0.56,0],[0.19,0.56,0]);
    limb([-0.13,0,0],[0.13,0,0],0.065);
    const skull=p.kit.add(new THREE.SphereGeometry(0.15,14,10),bone,0,0.8,0,skeleton);
    skull.name='greenhouse-skull';
    skull.rotation.set(-0.24,i?roll*3:1.3,roll);
    p.kit.add(new THREE.BoxGeometry(0.18,0.09,0.12),bone,0,-0.12,0.04,skull);
    for(let j=0;j<6;j++){
      const rib=p.kit.add(new THREE.TorusGeometry(0.13+j*0.009,0.016,5,18),bone,0,0.21+j*0.061,0.02,skeleton);
      rib.rotation.x=Math.PI/2;
      rib.scale.y=0.64;
    }
    for(const side of [-1,1]){
      p.kit.add(new THREE.SphereGeometry(0.045,8,6),p.theme.dark,side*0.065,-0.025,0.13,skull);
      const reach=i===2 || side===(i?-1:1);
      const elbow=[side*(reach?0.43:0.32),reach?0.76:0.25,0.1];
      limb([side*0.19,0.56,0],elbow);
      limb(elbow,[side*(reach?0.32:0.55),reach?1.06:0.05,0.12]);
      const knee=[side*(0.18+side*roll*0.26),-0.4,0.11];
      limb([side*0.12,0,0],knee,0.044);
      limb(knee,[knee[0]+roll*0.68,-0.79+Math.abs(roll)*0.24,0.12]);
    }
  }
  const from = toward(p, 30);
  const out = toward(p, 32);
  const into = from.clone().negate();
  const door = from.clone().multiplyScalar(p.kit.apothem);
  const center = new THREE.Vector2();
  const answer = solution(into, out, 6);
  const locked = () => has('ray1');
  const turner = mirror(p, center, CYAN, 6, (answer + 5) % 6, 'Sera aynası', locked, lit30);
  const incoming = beam(p, CYAN);
  const outgoing = beam(p, CYAN);

  const tread = p.kit.keep(new THREE.MeshBasicMaterial({ color: '#423b29', transparent: true, opacity: 0.68, depthWrite: false }));
  const side = new THREE.Vector2(-from.y, from.x);
  const sole = new THREE.Shape();
  sole.moveTo(-0.064, 0.17);
  sole.quadraticCurveTo(-0.105, 0.13, -0.104, 0.045);
  sole.quadraticCurveTo(-0.094, -0.02, -0.062, -0.07);
  sole.lineTo(-0.068, -0.15);
  sole.quadraticCurveTo(0, -0.195, 0.068, -0.15);
  sole.lineTo(0.071, -0.081);
  sole.quadraticCurveTo(0.052, -0.02, 0.096, 0.061);
  sole.quadraticCurveTo(0.116, 0.16, 0.055, 0.18);
  sole.closePath();
  const footprint = p.kit.keep(new THREE.ShapeGeometry(sole).rotateX(-Math.PI / 2));
  const lug = p.kit.keep(new THREE.PlaneGeometry(0.065, 0.022).rotateX(-Math.PI / 2));
  const wear = p.kit.keep(new THREE.MeshBasicMaterial({ color: '#88734b', transparent: true, opacity: 0.6, depthWrite: false }));
  for (let i = 0; i < 9; i++) {
    const foot = i % 2 ? 1 : -1;
    const depth = p.kit.apothem - 0.7 - i * 0.55;
    const at = from.clone().multiplyScalar(depth).addScaledVector(side, foot * 0.17);
    const print = new THREE.Group();
    print.position.set(at.x, 0.036, at.y);
    print.rotation.y = Math.atan2(into.x, into.y) + foot * 0.13 + Math.sin(i * 2) * 0.06;
    print.scale.x = foot;
    p.kit.group.add(print);
    p.kit.add(footprint, tread, 0, 0, 0, print).castShadow = false;
    for (const x of [-0.04, 0.04]) {
      for (const z of [-0.12, -0.075, 0.09, 0.13]) {
        p.kit.add(lug, wear, x, 0.001, z, print).castShadow = false;
      }
    }
  }

  const timer = p.overlay('q-timer');
  const label = document.createElement('b');
  const line = document.createElement('i');
  timer.append(label, line);
  const veil = p.overlay('danger-veil');
  veil.style.boxShadow = 'inset 0 0 220px 90px #5c9e1f';
  let dose = 0;
  p.tick((dt, player, inside) => {
    const lit = lit30();
    const index = locked() ? answer : turner.state.index;
    const direction = reflect(into, index, turner.count);
    const through = lit && direction.dot(out) > 0.999;
    incoming(lit ? door : null, into, p.kit.apothem);
    outgoing(lit ? center : null, direction, through ? p.kit.apothem : wallGap(p, center, direction), p.kit.apothem);
    turner.pose(index, lit);
    const sprint = CONFIG.player.speed * CONFIG.player.sprintMultiplier;
    const limit = 2 * p.kit.apothem / (sprint * BOOTS_SPEED) + 0.95;
    if (player.mauled) {
      timer.classList.remove('on');
      veil.style.opacity = '0';
      dose = 0;
      return;
    }
    dose = inside ? dose + dt : 0;
    if (inside && through && !locked() && game.hasBoots) {
      set('ray1');
      player.cue('solve');
      showNotice('Ayna kilitlendi');
    }
    if (dose >= limit && !(__LOCAL__ && tools.ghostActive)) {
      dose = 0;
      if (!game.hasBoots) set('gassed');
      player.die(game.hasBoots ? 'seraBot' : 'sera');
    }
    dose = Math.min(limit, dose);
    const left = limit - dose;
    timer.classList.toggle('on', inside && dose > 0);
    label.textContent = `☣ ZEHİRLİ SERA · ${left.toFixed(1).replace('.', ',')}`;
    line.style.width = `${(1-dose / limit) * 100}%`;
    line.style.background = left > limit * 0.65 ? '#8fd14f' : left > limit * 0.32 ? '#ffc53d' : '#ff4a3d';
    veil.style.opacity = String(inside ? Math.min(1, dose / limit) : 0);
  });
}

export const DOME_RADIUS = 5.4;

function observatory(p: Parts) {
  if (!CONFIG.world.showCeiling) return;
  const roof = new THREE.Group();
  roof.userData.ceiling = true;
  roof.position.y = CONFIG.world.wallHeight;
  p.kit.group.add(roof);
  const r = DOME_RADIUS;
  const glass = p.kit.mat('#65b3cf', 0.09, 0.38, 0.24);
  glass.transparent = true;
  glass.opacity = 0.29;
  glass.side = THREE.DoubleSide;
  glass.depthWrite = false;
  const aperture = 0.83;
  const arc = Math.acos(aperture / r);
  const top = r * 0.61 * Math.sin(arc);
  const shell = p.kit.add(new THREE.SphereGeometry(r, 64, 16, 0, Math.PI * 2, Math.PI / 2 - arc, arc), glass, 0, 0, 0, roof);
  shell.scale.y = 0.61;
  shell.castShadow = false;
  const gold = p.kit.mat('#bd8d56', 0.32, 0.68, 0.16);
  const sky = p.kit.light('#8deaff');
  const ring = (radius: number, y: number, width: number, material: THREE.Material) => {
    const arc = p.kit.add(new THREE.TorusGeometry(radius, width, 6, 64), material, 0, y, 0, roof);
    arc.rotation.x = Math.PI / 2;
    arc.castShadow = false;
  };
  ring(r, 0, 0.14, p.theme.steel);
  ring(r - 0.13, -0.045, 0.022, sky);
  for (const t of [0.48, 0.82]) ring(r * Math.sqrt(1 - t * t), r * 0.61 * t, 0.048, gold);
  const rib = new THREE.TorusGeometry(r, 0.066, 6, 16, arc);
  for (let i = 0; i < 12; i++) {
    const arch = p.kit.add(rib, p.theme.steel, 0, 0, 0, roof);
    arch.rotation.y = i * Math.PI / 6;
    arch.scale.y = 0.61;
    arch.castShadow = false;
  }
  ring(aperture, top, 0.087, gold);
  ring(aperture + 0.14, top - 0.015, 0.041, p.theme.steel);
  ring(aperture - 0.08, top, 0.018, sky);
  p.tick(() => sky.color.set(has('isik') ? '#fff2c1' : has('ray2') ? AMBER : CYAN));
}

function lightPocket(p: OpticalRoom) {
  observatory(p);
  const source = toward(p, 31);
  const start = source.clone().multiplyScalar(p.kit.apothem);
  const incoming = source.clone().negate();
  const blue = beam(p, CYAN);
  const amber = beam(p, AMBER);
  const opposite = toward(p, 33);
  const amberStart = opposite.clone().multiplyScalar(p.kit.apothem);
  const amberDir = opposite.clone().negate();
  const lens = new THREE.Group();
  lens.position.y = BEAM_Y;
  lens.rotation.y = -Math.atan2(source.y, source.x);
  p.kit.group.add(lens);
  const gold = p.kit.mat('#ffc551', 0.29, 0.52, 0);
  const glass = p.kit.mat('#b3d4e5', 0.14, 0.18, 0);
  glass.transparent = true;
  glass.opacity = 0.21;
  glass.depthWrite = false;
  const radius = 0.5;
  const yaw = lens.rotation.y;
  p.kit.obstacles.push({
    x: p.room.center.x, z: p.room.center.z,
    w: radius * Math.sqrt(3), d: 0.12, y0: BEAM_Y - radius, y1: BEAM_Y + radius / 2, rot: yaw,
  });
  const pane = new THREE.CylinderGeometry(radius, radius, 0.085, 3).rotateX(-Math.PI / 2);
  p.kit.add(pane, glass, 0, 0, 0, lens).castShadow = false;
  const rail = new THREE.BoxGeometry(radius * Math.sqrt(3) + 0.025, 0.048, 0.12);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    p.kit.add(rail, gold, 0.25 * Math.sin(a), -0.25 * Math.cos(a), 0, lens).rotation.z = a;
  }
  const reach = p.kit.apothem - radius / Math.sqrt(3);
  const column = lightRibbon(p,'#9aeaff',1.28).mesh;
  column.rotation.z = Math.PI/2;
  column.position.y = BEAM_Y+radius+60;
  column.scale.x = 120;
  const focus = glint(p,new THREE.Vector2(),'#fff0b5',0.48);
  focus.position.y = BEAM_Y + radius;
  p.tick((_dt, player) => {
    const lit = has('ray1');
    blue(lit ? start : null, incoming, reach);
    amber(has('ray2') ? amberStart : null, amberDir, reach);
    if (!has('isik') && lit && has('ray2')) {
      set('isik');
      player.cue('solve');
      player.device('powerUp', 0.8);
    }
    focus.visible = column.visible = lit && has('ray2');
  });
}

function secondLine(p: OpticalRoom) {
  const out=toward(p,32);
  const {source,mirrors,trace}=mirrorPath(p.kit.apothem,CONFIG.world.wallHeight,new THREE.Vector3(out.x,0,out.y));
  const locked=()=>has('ray2');
  const settings=locked()?adjustment.slice():mirrors.map(()=>0);
  const brass=p.kit.mat('#cb9753',0.25,0.61);
  const cyan=p.kit.light(CYAN),amber=p.kit.light(AMBER);
  const emitter=new THREE.Vector2(source.x,source.z);
  pedestal(p,emitter,AMBER)(true);
  p.theme.hex(0.14,0.62,amber,source.x,source.y-0.3,source.z);
  glint(p,emitter,AMBER,0.94);
  const axis=new THREE.Vector3(1,0,0);
  const segments=Array.from({length:BOUNCES},()=>lightRibbon(p,AMBER,0.68));
  let dirty=true;
  const nearest=(x:number,z:number)=>{
    let best=-1,distance=Infinity;
    mirrors.forEach(({center,fixed},i)=>{
      if(fixed) return;
      const gap=Math.hypot(center.x-x,center.z-z);
      if(gap<distance){best=i;distance=gap;}
    });
    return best;
  };
  const panels=mirrors.map(({center,fixed},i)=>{
    const at=new THREE.Vector2(center.x,center.z);
    const panel=new THREE.Group();
    panel.position.copy(center);
    p.kit.group.add(panel);
    const box=(w:number,h:number,d:number,x:number,y:number,mat:THREE.Material)=>
      p.kit.add(new THREE.BoxGeometry(w,h,d),mat,x,y,0,panel);
    const glass=mirrorGlass(p,AMBER);
    box(1.36,0.96,0.046,0,0,glass.material).receiveShadow=false;
    for(const side of [-1,1]){
      box(1.44,0.05,0.084,0,side*0.495,brass);
      box(0.045,0.96,0.084,side*0.697,0,brass);
      const target=p.kit.add(new THREE.TorusGeometry(0.115,0.012,5,6),fixed?cyan:amber,0,0,side*0.03,panel);
      target.rotation.z=Math.PI/6;
    }
    if(fixed){
      const bracket=new THREE.Group();
      bracket.position.copy(center);
      bracket.rotation.y=Math.atan2(center.x,center.z);
      p.kit.group.add(bracket);
      p.kit.add(new THREE.BoxGeometry(1.94,1.42,0.11),p.theme.steel,0,0,0.71,bracket);
      for(const sign of [-1,1]){
        p.kit.add(new THREE.BoxGeometry(0.09,1.42,0.06),cyan,sign*0.89,0,0.64,bracket);
        p.kit.add(new THREE.BoxGeometry(0.12,0.12,0.79),brass,sign*0.66,-0.47,0.34,bracket);
      }
      return {panel,glass,glow:null};
    }
    const glow=pedestal(p,at,AMBER);
    p.theme.hex(0.055,center.y-1.22,brass,at.x,(center.y+1.22)/2,at.y);
    p.watch(createUse(p.room,at.x,at.y,player=>
      locked() || nearest(player.position.x-p.room.center.x,player.position.z-p.room.center.z)!==i ? null:{
      title:'Ayna '+(i+1)+' · '+(settings[i]+1)+' / '+SETTINGS+' · Döndür',
      run:()=>{
        settings[i]=(settings[i]+1)%SETTINGS;
        dirty=true;
        player.device('key',0.45);
      },
    }));
    return {panel,glass,glow};
  });
  let through=false;
  let progress=0;
  p.tick((_dt,player,inside)=>{
    if(dirty){
      dirty=false;
      const {points,hits,solved}=trace(settings);
      through=solved;
      panels.forEach(({panel,glass,glow},i)=>{
        panel.quaternion.copy(mirrors[i].angles[settings[i]].orientation);
        const hit=hits.indexOf(i);
        glass.strength.value=hit>=0?1:0;
        if(hit>=0){
          const local=points[hit+1].clone().sub(panel.position).applyQuaternion(mirrors[i].angles[settings[i]].inverse);
          glass.strike.value.set(local.x,local.y);
        }
        glow?.(hit>=0);
      });
      let distance=0;
      segments.forEach(({mesh,offset},i)=>{
        const next=points[i+1];
        mesh.visible=!!next;
        if(!next) return;
        const direction=next.clone().sub(points[i]);
        mesh.scale.x=direction.length();
        mesh.position.lerpVectors(points[i],next,0.5);
        mesh.quaternion.setFromUnitVectors(axis,direction.normalize());
        offset.value=distance;
        distance+=mesh.scale.x;
      });
      const missed=hits.findIndex((id,i)=>id!==i);
      const count=missed<0?hits.length:missed;
      if(inside && count>progress && progress>0 && !through) player.device('correct',0.32);
      progress=count;
    }
    if (inside && through && !locked()) {
      set('ray2');
      if (has('ray1') && !has('isik')) { set('isik'); player.device('powerUp', 0.8); }
      player.cue('solve');
    }
  });
}

const room31: RoomModule = {
  id: POISON_ROOM,
  always: true,
  build(...args) {
    const [room, radius] = args;
    const runtime = make(POISON_ROOM, '#4f6b2a', opticalRoom(greenhouse), true).build(...args);
    setZone(ZONE.poison, room.center.x, room.center.z, (radius * Math.sqrt(3)) / 2, 0.8, '#3f6b1e', 0.06);
    const dispose = runtime.dispose;
    runtime.dispose = () => {
      setZone(ZONE.poison, 0, 0, 0, 1, '#000000', 0);
      dispose?.();
    };
    runtime.surface = 'floor';
    runtime.focus = { roomId: room.id, focalLabel: 'Zehirli Sera', focalOffset: [0, 0.05, 0], focalYaw: 0, interactRadius: 0, decisionKey: 'quiet_pass' };
    return runtime;
  },
};

export const lightRooms: RoomModule[] = [
  make(30, '#5d4aa0', opticalRoom(firstLine)),
  room31,
  make(32, '#4a86a8', opticalRoom(lightPocket)),
  make(33, '#66556e', opticalRoom(secondLine)),
];
