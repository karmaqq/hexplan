import { toward } from './RoomModels';
import * as THREE from 'three';
import { capsuleExitOffset } from '../Story/Director';
import { Quaternion, Ray, Vector3 } from 'three';
import { BOOTS_SPEED, CONFIG, CROUCH_RATIO, POISON_ROOM, RETURN_RIFT_USED, game } from '../Core/World';
import { tools } from '../Tools';
import { batchDecor, beacon, createLadder, createUse, garden, setZone, ZONE, type RoomModule, type RoomPlayerState } from './RoomCore';
import { CORES, has, make, note, set, type Parts } from './RoomGeometry';

const SETTINGS=6;
const BOUNCES=16;
const front=new Vector3(0,0,1);
const up=new Vector3(0,1,0);
const directions=Array.from({length:6},(_,i)=>new Vector3(Math.cos(i*Math.PI/3),0,Math.sin(i*Math.PI/3)));
const adjustment=[2,0,4,0,1,0,3,5];

function mirrorPath(apothem:number,height:number,exit:Vector3) {
  const source=new Vector3(-6,1.9,4);
  const door=exit.clone().multiplyScalar(apothem).setY(1.9);
  const wall=(i:number,y:number)=>directions[i].clone().multiplyScalar(apothem-0.92).setY(y);
  const centers=[
    new Vector3(-5,1.9,-2),wall(5,3.65),new Vector3(5,2,1.2),wall(4,3.32),
    new Vector3(0.9,1.9,5.9),wall(1,3.72),new Vector3(7.25,2,-3.4),exit.clone().multiplyScalar(2.6).setY(1.9)
  ];
  const mirrors=centers.map((center,i)=>{
    const fixed=[1,3,5].includes(i);
    const incoming=center.clone().sub(centers[i-1]??source).normalize();
    const outgoing=(centers[i+1]??door).clone().sub(center).normalize();
    const ideal=outgoing.sub(incoming).normalize();
    const axis=new Vector3().crossVectors(up,ideal).normalize();
    const angles=Array.from({length:fixed?1:SETTINGS},(_,j)=>{
      const delta=j-adjustment[i];
      const normal=ideal.clone().applyAxisAngle(axis,delta*0.084).applyAxisAngle(up,delta*0.224);
      if(!fixed && (delta+SETTINGS)%SETTINGS===2){
        const alternate=[4,0,6,0,2,0,0,2][i];
        normal.subVectors(centers[alternate],center).normalize().sub(incoming).normalize();
      }
      const orientation=new Quaternion().setFromUnitVectors(front,normal);
      const inverse=orientation.clone().invert();
      return {normal,orientation,inverse};
    });
    return {center,fixed,angles};
  });

  function trace(indices:number[]){
    const points=[source];
    const hits:number[]=[];
    const ray=centers[0].clone().sub(source).normalize();
    const local=new Vector3();
    for(let bounce=0;bounce<BOUNCES;bounce++){
      const origin=points[points.length-1];
      let length=Math.abs(ray.y)<1e-8?Infinity:((ray.y>0?height:0)-origin.y)/ray.y;
      for(const n of directions){
        const dot=ray.dot(n);
        if(dot>1e-8) length=Math.min(length,(apothem-origin.dot(n))/dot);
      }
      let hit=-1;
      for(let i=0;i<mirrors.length;i++){
        const mirror=mirrors[i];
        const {normal,inverse}=mirror.angles[indices[i]];
        const dot=normal.dot(ray);
        if(Math.abs(dot)<1e-8) continue;
        const d=local.subVectors(mirror.center,origin).dot(normal)/dot;
        if(d<0.0001 || d>=length) continue;
        local.copy(origin).addScaledVector(ray,d).sub(mirror.center).applyQuaternion(inverse);
        if(Math.abs(local.x)>0.72 || Math.abs(local.y)>0.52) continue;
        hit=i;
        length=d;
      }
      const end=origin.clone().addScaledVector(ray,length);
      points.push(end);
      if(hit<0){
        const reaches=end.distanceToSquared(door)<0.12**2 && ray.dot(exit)>0.999;
        return {points,hits,reaches,solved:reaches && hits.length===8 && hits.every((id,i)=>id===i)};
      }
      hits.push(hit);
      ray.reflect(mirrors[hit].angles[indices[hit]].normal);
    }
    return {points,hits,reaches:false,solved:false};
  }
  return {source,mirrors,trace};
}

function beamContact(){
  const axis=new Ray(new Vector3(),new Vector3(0,1,0));
  const nearest=new Vector3(), top=new Vector3(), a=new Vector3(), b=new Vector3();
  return (feet:Vector3,height:number,radius:number,segment:{position:Vector3;quaternion:Quaternion;scale:Vector3;visible:boolean})=>{
    if(!segment.visible || segment.scale.x<=0) return false;
    axis.origin.copy(feet).y+=radius;
    top.copy(feet).y+=height-radius;
    a.set(-segment.scale.x/2,0,0).applyQuaternion(segment.quaternion).add(segment.position);
    b.copy(segment.position).multiplyScalar(2).sub(a);
    let gap=axis.distanceSqToSegment(a,b,nearest);
    if(nearest.y>top.y){
      b.sub(a);
      const k=Math.min(1,Math.max(0,nearest.subVectors(top,a).dot(b)/b.lengthSq()));
      gap=a.addScaledVector(b,k).distanceToSquared(top);
    }
    return gap<=(radius+0.02)**2;
  };
}

const BEAM_Y = 1.9;

const CYAN = '#74ebff';
const AMBER = '#ffbd58';

const lit30 = () => has('ray30') || has('ray1');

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

export function ribbonMaterial(tone: string, clock: { value: number }, offset: { value: number }) {
  return new THREE.ShaderMaterial({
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
  });
}

function lightRibbon(p: OpticalRoom, tone: string, width: number) {
  const clock = { value: 0 };
  const offset = { value: 0 };
  const material = p.kit.keep(ribbonMaterial(tone, clock, offset));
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

function markMirrorSeen(p: Parts, at: THREE.Vector2, height: number): void {
  const point = new THREE.Vector3(p.room.center.x + at.x, height, p.room.center.z + at.y);
  p.tick((_dt, player, inside) => {
    if (!inside || player.mauled || player.previewTime !== undefined || has('lightCoreSeen')) return;
    const aim = player.aim();
    if (aim.origin.distanceToSquared(point) < 36 && aim.distanceSqToPoint(point) < .72) set('lightCoreSeen');
  });
}

function mirror(p: Parts, at: THREE.Vector2, tone: string, count: number, start: number, title: string, locked: () => boolean, fed: () => boolean) {
  markMirrorSeen(p, at, BEAM_Y);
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
    title: `${title} · ${(state.index * 180) / count}°`,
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
  const turner = mirror(p, center, CYAN, 6, (answer + 5) % 6, 'Sera aynası 1', locked, lit30);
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
    const limit = game.hasBoots ? 2 * p.kit.apothem / (sprint * BOOTS_SPEED) + 0.95 : 1.2;
    if (player.mauled) {
      timer.classList.remove('on');
      veil.style.opacity = '0';
      dose = 0;
      return;
    }
    dose = inside ? dose + dt : 0;
    if (lit && !locked()) set('ray1');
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
    markMirrorSeen(p, at, center.y);
    p.theme.hex(0.055,center.y-1.22,brass,at.x,(center.y+1.22)/2,at.y);
    p.watch(createUse(p.room,at.x,at.y,player => {
      if (locked() || nearest(player.position.x-p.room.center.x,player.position.z-p.room.center.z)!==i) return null;
      const normal = mirrors[i].angles[settings[i]].normal;
      const angle = Math.round(THREE.MathUtils.euclideanModulo(THREE.MathUtils.radToDeg(Math.atan2(normal.x, normal.z)), 180));
      return { title: `Ayna ${i + 1} · ${angle % 180}°`, run: () => {
        settings[i]=(settings[i]+1)%SETTINGS;
        dirty=true;
        player.device('key',0.45);
      } };
    }));
    const mark=beacon(p.kit.group,at.x,center.y+0.95,at.y);
    p.tick((dt,_player,inside)=>mark(dt,inside && !locked()));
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
    return runtime;
  },
};

export const lightRooms: RoomModule[] = [
  make(30, '#5d4aa0', opticalRoom(firstLine)),
  room31,
  make(32, '#4a86a8', opticalRoom(lightPocket)),
  make(33, '#66556e', opticalRoom(secondLine)),
];

const RIFT_Z = -1;
const RIFT_HALF = 0.85;
export const riftEntry = () => capsuleExitOffset(2.45);

export const riftPreview = {
  target: null as THREE.WebGLRenderTarget | null,
  open: false,
};

function shadowRoom(p: Parts): void {
  const { kit, theme, room } = p;
  const solid = (x: number, z: number, w: number, d: number, y0: number, y1: number) => {
    const box = { x: room.center.x + x, z: room.center.z + z, w, d, y0, y1 };
    kit.obstacles.push(box);
    return box;
  };
  const clearance = CONFIG.player.height * 0.84;
  const decor = new THREE.Group();
  const unit = kit.keep(new THREE.BoxGeometry(1, 1, 1));
  const shard = kit.keep(new THREE.OctahedronGeometry(1));
  const piece = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, parent: THREE.Object3D = decor) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = parent === decor;
    parent.add(mesh);
    return mesh;
  };
  const glyph = theme.flat('#b98cff', 0.9);
  const jade = theme.flat('#a3ffe2', 0.9);
  const rail = theme.flat('#8872b3', 0.32);
  const crimson = theme.flat('#ff493e', 1.18);

  const plates = [-2.4, 2.4].map(z => ({
    x: 6.3, z, mesh: p.disc(6.3, z, 0.8, '#c07bff'),
    mark: beacon(kit.group, 6.3, 1.12, z, '#deb3ff'),
    lit: piece(shard, jade, 6.3, 0.2, z, 0.12, 0.16, 0.12, kit.group),
  }));

  const hazards: Array<[number, number, number, number]> = [];
  const spikes = (x: number, z: number, w: number, d: number, step: number) => {
    hazards.push([x, z, w, d]);
    piece(unit, theme.dark, x, .022, z, w, .044, d);
    const cols = Math.max(1, Math.round(w / step)), rows = Math.max(1, Math.round(d / step));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const tall = .09 + .09 * Math.abs(Math.sin(i * 2.3 + j * 4.1 + x));
      const spike = piece(shard, crimson, x + (i + .5 - cols / 2) * w / cols, .05 + tall * .6, z + (j + .5 - rows / 2) * d / rows, .05, tall, .05);
      spike.rotation.set(Math.sin(i * 5 + j) * .25, i + j * 2, Math.cos(i * 3 - j) * .25);
    }
  };

  const X0 = -4.2, Z0 = -7.8, CELL = 1.3, COLS = 6, ROWS = 4, WALL = .18;
  const cellX = (c: number) => X0 + (c + .5) * CELL;
  const cellZ = (r: number) => Z0 + (r + .5) * CELL;
  const open = new Set('51-41 41-40 40-30 30-20 20-21 21-31 31-32 32-33 33-23 23-13 13-12 12-02 41-42 42-43 43-53 53-52 51-50 21-11 11-10 10-00 00-01 23-22 13-03'
    .split(' ').flatMap(pair => [pair, pair.split('-').reverse().join('-')]));
  const walled = (c: number, r: number, nc: number, nr: number) => {
    if (nc < 0) return r !== 2;
    if (c >= COLS) return r !== 1;
    if (c < 0) return r !== 2;
    if (nc >= COLS) return r !== 1;
    if (r < 0 || nr >= ROWS) return true;
    return !open.has(`${c}${r}-${nc}${nr}`);
  };
  const posts = new Set<string>();
  const wall = (i0: number, j0: number, i1: number, j1: number) => {
    const long = j0 === j1;
    const length = (long ? i1 - i0 : j1 - j0) * CELL;
    const x = X0 + (i0 + i1) / 2 * CELL, z = Z0 + (j0 + j1) / 2 * CELL;
    solid(x, z, long ? length + WALL : WALL, long ? WALL : length + WALL, 0, clearance);
    piece(unit, theme.steel, x, clearance / 2, z, long ? length : WALL, clearance - .012, long ? WALL : length);
    piece(unit, rail, x, clearance * .48, z, long ? length - .3 : WALL + .02, .028, long ? WALL + .02 : length - .3);
    posts.add(`${i0},${j0}`).add(`${i1},${j1}`);
  };
  for (let i = 0; i <= COLS; i++) {
    let start = -1;
    for (let r = 0; r <= ROWS; r++) {
      const here = r < ROWS && walled(i - 1, r, i, r);
      if (here && start < 0) start = r;
      if (!here && start >= 0) { wall(i, start, i, r); start = -1; }
    }
  }
  for (let j = 0; j <= ROWS; j++) {
    let start = -1;
    for (let c = 0; c <= COLS; c++) {
      const here = c < COLS && (j === 0 || j === ROWS || !open.has(`${c}${j - 1}-${c}${j}`));
      if (here && start < 0) start = c;
      if (!here && start >= 0) { wall(start, j, c, j); start = -1; }
    }
  }
  [...posts].forEach((key, n) => {
    const [i, j] = key.split(',').map(Number);
    const x = X0 + i * CELL, z = Z0 + j * CELL;
    piece(unit, theme.dark, x, clearance / 2 - .004, z, WALL + .07, clearance - .008, WALL + .07);
    if (n % 2 === 0) piece(shard, glyph, x, clearance * .72, z, .15, .09, .15);
  });
  solid(X0 + COLS * CELL / 2, Z0 + ROWS * CELL / 2, COLS * CELL + WALL, ROWS * CELL + WALL, clearance, clearance + .18);
  piece(unit, theme.dark, X0 + COLS * CELL / 2, clearance + .09, Z0 + ROWS * CELL / 2, COLS * CELL + WALL + .06, .18, ROWS * CELL + WALL + .06);
  for (let c = 1; c < COLS; c++) piece(unit, theme.steel, X0 + c * CELL, clearance + .22, Z0 + ROWS * CELL / 2, .1, .08, ROWS * CELL);
  for (const [c, r] of [[0, 1], [5, 2], [0, 3]]) spikes(cellX(c), cellZ(r), .72, .72, .2);
  spikes(cellX(3) + .4, cellZ(2), .22, .7, .15);
  const waypoints = [[2, 0], [3, 2], [1, 2]].map(([c, r]) => [cellX(c), cellZ(r)]);

  const ledges = [{ x: -7.2, z: -3.6 }, { x: -6.9, z: 4.7 }];
  const HIGH = 1.64;
  for (const { x, z } of ledges) {
    solid(x, z, 1.6, 1.6, 0, HIGH);
    piece(unit, theme.dark, x, (HIGH - .1) / 2, z, 1.6, HIGH - .1, 1.6);
    piece(unit, theme.steel, x, HIGH - .06, z, 1.66, .12, 1.66);
    for (const side of [-1, 1]) for (const end of [-1, 1]) piece(unit, theme.steel, x + side * .78, (HIGH - .12) / 2, z + end * .78, .12, HIGH - .12, .12);
  }
  const ladderX = ledges[0].x + .8;
  const { mesh, ladder } = createLadder({ x: room.center.x + ladderX, z: room.center.z + ledges[0].z, rot: 0, height: HIGH }, theme.steel, rail);
  mesh.position.set(ladderX, 0, ledges[0].z);
  kit.group.add(mesh);
  p.ladders.push(ladder);
  const stones = [[-7.4, -1.4], [-6.6, .6], [-7.5, 2.5]].map(([x, z], i) => {
    const group = new THREE.Group();
    group.position.set(x, HIGH, z);
    kit.group.add(group);
    piece(unit, theme.steel, 0, -.09, 0, 1.15, .18, 1.15, group);
    piece(shard, glyph, 0, -.3, 0, .3, .24, .3, group);
    for (const side of [-1, 1]) {
      piece(unit, jade, side * .54, .004, 0, .045, .02, 1.04, group);
      piece(unit, jade, 0, .004, side * .54, 1.04, .02, .045, group);
    }
    const ghost = piece(unit, kit.keep(new THREE.MeshBasicMaterial({ color: '#bea0ff', wireframe: true, transparent: true, opacity: .35 })), x, HIGH - .09, z, 1.15, .18, 1.15, kit.group);
    return { group, ghost, box: solid(x, z, 1.15, 1.15, HIGH - .18, HIGH), offset: i * 1.5, x, z };
  });
  spikes(-7.5, .55, 3.6, 6.1, .34);

  const eye = { x: -1, z: 11 };
  const covers = [[-3.9, 7.9], [-1.3, 6.3], [1.5, 7.7]].map(([x, z]) => {
    const w = 1.5, d = .36;
    solid(x, z, w, d, 0, 2.4);
    piece(unit, theme.dark, x, 1.2, z, w, 2.4, d);
    for (const side of [-1, 1]) piece(unit, theme.steel, x + side * (w / 2 - .06), 1.22, z, .16, 2.44, d + .08);
    piece(shard, glyph, x, 2.58, z, .12, .2, .12);
    return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
  });
  const hidden = (x: number, z: number) => covers.some(c => {
    let from = 0, to = 1;
    for (const [at, delta, low, high] of [[eye.x, x - eye.x, c.x0, c.x1], [eye.z, z - eye.z, c.z0, c.z1]]) {
      if (Math.abs(delta) < 1e-6) {
        if (at < low || at > high) return false;
        continue;
      }
      const a = (low - at) / delta, b = (high - at) / delta;
      from = Math.max(from, Math.min(a, b));
      to = Math.min(to, Math.max(a, b));
    }
    return from <= to;
  });
  const zone = { x0: -5.6, x1: 3.6, z0: 3.9, z1: 10.2 };
  const watched = (x: number, z: number) => x > zone.x0 && x < zone.x1 && z > zone.z0 && z < zone.z1 - Math.max(0, Math.abs(x - eye.x) - 3) * .6;
  const lit: number[] = [];
  const TILE = .16;
  for (let x = zone.x0; x < zone.x1; x += TILE) for (let z = zone.z0; z < zone.z1; z += TILE) {
    const mx = x + TILE / 2, mz = z + TILE / 2;
    if (!watched(mx, mz) || hidden(mx, mz)) continue;
    lit.push(x, 0, z, x, 0, z + TILE, x + TILE, 0, z + TILE, x, 0, z, x + TILE, 0, z + TILE, x + TILE, 0, z);
  }
  const glareGeo = kit.keep(new THREE.BufferGeometry());
  glareGeo.setAttribute('position', new THREE.Float32BufferAttribute(lit, 3));
  const glare = kit.keep(new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const sheet = kit.add(glareGeo, glare, 0, .035, 0);
  sheet.castShadow = sheet.receiveShadow = false;
  piece(unit, theme.dark, eye.x, 1.65, eye.z, .3, 3.3, .3);
  solid(eye.x, eye.z, .4, .4, 0, 3.3);
  const head = new THREE.Group();
  head.position.set(eye.x, 3.6, eye.z);
  kit.group.add(head);
  const iris = theme.flat('#ffb347', 1.4);
  kit.add(new THREE.SphereGeometry(.52, 20, 14), theme.steel, 0, 0, 0, head);
  const pupil = kit.add(new THREE.SphereGeometry(.24, 16, 12), iris, 0, -.14, -.42, head);
  const lid = kit.add(new THREE.SphereGeometry(.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), theme.dark, 0, 0, 0, head);
  const relics = [[-4.7, 5.2], [.5, 9.1], [3, 4.7]].map(([x, z]) => {
    const gem = piece(shard, jade, x, .9, z, .17, .27, .17, kit.group);
    return { x, z, gem, mark: beacon(kit.group, x, 1.35, z, '#a3ffe2'), taken: false };
  });

  const HUB = { x: 0, z: .6 }, REACH = 2.9;
  solid(HUB.x, HUB.z, .66, .66, 0, .34);
  theme.hex(.42, .34, theme.dark, HUB.x, .17, HUB.z);
  theme.hex(.13, 1.62, theme.steel, HUB.x, .81, HUB.z);
  const core = piece(shard, glyph, HUB.x, 2.02, HUB.z, .2, .32, .2, kit.group);
  const coreMark = beacon(kit.group, HUB.x, 2.6, HUB.z, '#c58cff');
  const sweeper = new THREE.Group();
  sweeper.position.set(HUB.x, 0, HUB.z);
  kit.group.add(sweeper);
  const arms = [{ y: .52, turn: 0 }, { y: 1.52, turn: Math.PI }].map(({ y, turn }) => {
    const arm = new THREE.Group();
    arm.position.y = y;
    sweeper.add(arm);
    piece(unit, theme.dark, REACH / 2, 0, 0, REACH, .16, .16, arm);
    piece(unit, crimson, REACH / 2 + .2, 0, 0, REACH - .4, .06, .19, arm);
    piece(shard, crimson, REACH + .06, 0, 0, .18, .18, .18, arm);
    return { arm, y, turn };
  });

  const exit = room.edgeAngles[room.neighbors.indexOf(25)];
  const lanterns = Array.from({ length: 4 }, (_, i) => {
    const mat = theme.flat('#3b3157', .3);
    const side = (i - 1.5) * .42;
    const gem = piece(shard, mat, Math.cos(exit) * (kit.apothem - .3) - Math.sin(exit) * side, 2.95,
      Math.sin(exit) * (kit.apothem - .3) + Math.cos(exit) * side, .11, .18, .11, kit.group);
    return { mat, gem };
  });

  const goalMarks = [
    beacon(kit.group, cellX(0) - .9, 1.9, cellZ(2), '#86f1ff'),
    beacon(kit.group, ledges[1].x, HIGH + 1.2, ledges[1].z, '#ffc985'),
  ];
  kit.keep(batchDecor(kit.group, decor, new Set([theme.steel, theme.dark])));

  const delay = 4;
  const warning = theme.ring(0.62, theme.flat('#f78b87', 0.85), 0, 0.073, 0);
  warning.visible = false;
  const ghost = new THREE.Group();
  kit.group.add(ghost);
  ghost.visible = false;
  const tint = kit.keep(new THREE.MeshBasicMaterial({ color: '#bea0ff', transparent: true, opacity: 0.21, depthWrite: false }));
  let source: THREE.Object3D | undefined;
  const parts: THREE.Object3D[] = [], copies: THREE.Object3D[] = [];
  const trail: Array<{ t: number; x: number; y: number; z: number; yaw: number; pose: Float32Array }> = [];
  let stage = 0, mazeStep = 0, crossed = false, contact = 0, time = 0, clock = 0, watch = 0, spin = 0;
  const advance = (player: RoomPlayerState) => {
    stage++;
    if (stage < 5) player.cue('step', 0.95 + stage * 0.1);
  };

  p.tick((dt, player, inside, px, pz) => {
    clock += dt;
    crimson.emissiveIntensity = 1 + Math.sin(clock * 4) * .35;
    const complete = has('golge');
    const playing = inside && !complete && !player.mauled && player.previewTime === undefined;
    const passage = inside && !player.mauled && px > X0 - .05 && px < X0 + COLS * CELL + .05
      && pz > Z0 && pz < Z0 + ROWS * CELL && player.position.y < 1;
    if (player.previewTime === undefined) player.passageView?.(passage);
    ladder.active = inside;
    if (!playing) {
      stage = mazeStep = 0;
      crossed = false;
      contact = watch = 0;
      trail.length = time = 0;
      relics.forEach(relic => (relic.taken = false));
    }

    stones.forEach(stone => {
      const t = playing && stage === 2 ? (clock + stone.offset) % 4.6 : 0;
      const gone = t > 3.4;
      const warn = t > 2.6 && !gone;
      stone.group.visible = !gone;
      stone.ghost.visible = gone;
      stone.group.position.y = HIGH + (warn ? Math.sin(t * 60) * .022 : 0);
      stone.box.y0 = gone ? -10 : HIGH - .18;
      stone.box.y1 = gone ? -10 : HIGH;
    });

    watch = playing && stage === 3 ? watch + dt : 0;
    const beat = watch % 3.8;
    const warnEye = watch > 0 && beat > 1.8 && beat < 2.9;
    const flash = watch > 0 && beat >= 2.9;
    glare.opacity = flash ? .5 : warnEye ? .05 + .1 * (beat - 1.8) + Math.sin(beat * 30) * .025 : 0;
    lid.rotation.x = THREE.MathUtils.damp(lid.rotation.x, warnEye || flash ? 1.45 : .12, 12, dt);
    iris.emissiveIntensity = flash ? 3.2 : warnEye ? 2 : .6;
    pupil.scale.setScalar(flash ? 1.35 : 1);
    if (watch && beat >= 1.8 && beat - dt < 1.8) player.device('alarm', .35);
    if (watch && beat >= 2.9 && beat - dt < 2.9) player.device('spark', .8);
    relics.forEach((relic, i) => {
      relic.gem.visible = !relic.taken && !complete;
      relic.gem.rotation.y = clock * 1.6 + i;
      relic.gem.position.y = .9 + Math.sin(clock * 2 + i) * .08;
      relic.mark(dt, playing && stage === 3 && !relic.taken);
    });

    const sweeping = playing && stage === 4;
    if (sweeping) spin += dt * 1.3;
    else spin = 0;
    arms.forEach(({ arm, y, turn }) => {
      arm.visible = sweeping;
      arm.rotation.y = -(spin + turn - Math.PI / 2);
      arm.position.y = y;
    });
    core.rotation.y = clock * 1.4;
    core.visible = !complete;
    coreMark(dt, sweeping);
    lanterns.forEach(({ mat, gem }, i) => {
      const on = complete || stage > i + 1;
      mat.color.set(on ? '#a3ffe2' : '#3b3157');
      mat.emissive.copy(mat.color);
      mat.emissiveIntensity = on ? 1.4 : .3;
      gem.rotation.y = on ? clock * 2 : 0;
    });
    plates.forEach(plate => {
      plate.mark(dt, playing && stage === 0);
      plate.lit.visible = false;
      plate.mesh.position.y = 0.035;
    });
    goalMarks[0](dt, playing && stage === 1);
    goalMarks[1](dt, playing && stage === 2);
    warning.visible = false;
    ghost.visible = false;
    if (!playing) return;

    if (player.position.y < .26 && hazards.some(([x, z, w, d]) => Math.abs(px - x) < w / 2 + .11 && Math.abs(pz - z) < d / 2 + .11)) {
      player.device('crunch', .8);
      player.die('golge');
      return;
    }

    if (stage === 1) {
      const next = waypoints[mazeStep];
      if (next && passage && Math.hypot(px - next[0], pz - next[1]) < .65) mazeStep++;
      if (mazeStep === waypoints.length && px < X0 - .25 && pz > Z0 && pz < Z0 + ROWS * CELL) advance(player);
    } else if (stage === 2) {
      if (player.position.y > 1.4 && stones.some(s => Math.abs(px - s.x) < .6 && Math.abs(pz - s.z) < .6)) crossed = true;
      if (crossed && player.position.y > 1.4 && Math.hypot(px - ledges[1].x, pz - ledges[1].z) < .9) advance(player);
    } else if (stage === 3) {
      if (flash && watched(px, pz) && !hidden(px, pz)) {
        player.device('roar', .7);
        player.die('golge');
        return;
      }
      for (const relic of relics) {
        if (relic.taken || Math.hypot(px - relic.x, pz - relic.z) > .6 || player.position.y > .8) continue;
        relic.taken = true;
        player.device('hiss', .5);
        player.cue('step', 1.3);
      }
      if (relics.every(relic => relic.taken)) advance(player);
    } else if (stage === 4) {
      const dx = px - HUB.x, dz = pz - HUB.z;
      const top = player.position.y + CONFIG.player.height * (player.crouched ? .73 : 1);
      const hit = arms.some(({ y, turn }) => {
        const a = spin + turn - Math.PI / 2;
        const along = dx * Math.cos(a) + dz * Math.sin(a);
        const off = Math.abs(dz * Math.cos(a) - dx * Math.sin(a));
        return spin > .25 && along > .2 && along < REACH + .25 && off < .3 && player.position.y < y + .08 && top > y - .08;
      });
      if (hit) {
        player.device('slam', .8);
        player.die('golge');
        return;
      }
      if (Math.hypot(dx, dz) < .85 && player.position.y < .8) {
        set('golge');
        player.cue('solve', 1.25);
        return;
      }
    }

    if (stage > 1) {
      trail.length = time = 0;
      return;
    }
    const body = player.body();
    if (source !== body) {
      source = body;
      ghost.clear();
      parts.length = copies.length = trail.length = time = 0;
      const clone = (node: THREE.Object3D, parent: THREE.Object3D) => {
        const copy = node instanceof THREE.Mesh ? new THREE.Mesh(node.geometry, tint) : new THREE.Group();
        parent.add(copy);
        parts.push(node);
        copies.push(copy);
        node.children.forEach(child => clone(child, copy));
      };
      clone(body, ghost);
    }
    time += dt;
    const sample = trail.length && trail[0].t <= time - delay ? trail.shift() : undefined;
    const pose = sample?.pose ?? new Float32Array(parts.length * 11);
    parts.forEach((node, i) => {
      const k = i * 11;
      node.position.toArray(pose, k);
      node.quaternion.toArray(pose, k + 3);
      node.scale.toArray(pose, k + 7);
      pose[k + 10] = node.visible || !i ? 1 : 0;
    });
    trail.push({ t: time, x: px, y: player.position.y, z: pz, yaw: body.parent!.rotation.y, pose });
    while (trail.length > 1 && trail[1].t <= time - delay) trail.shift();
    const past = trail[0];
    ghost.visible = time >= delay;
    const here = (i: number) => player.position.y < 0.18 && Math.hypot(px - plates[i].x, pz - plates[i].z) < .8;
    const there = (i: number) => ghost.visible && past.y < 0.18 && Math.hypot(past.x - plates[i].x, past.z - plates[i].z) < .8;
    if (stage === 0) plates.forEach((plate, i) => {
      const pressed = here(i) || there(i);
      plate.lit.visible = pressed;
      plate.mesh.position.y = pressed ? 0.006 : 0.035;
    });
    if (!ghost.visible) return;
    ghost.position.set(past.x, past.y, past.z);
    ghost.rotation.y = past.yaw;
    copies.forEach((node, i) => {
      const k = i * 11;
      node.position.fromArray(past.pose, k);
      node.quaternion.fromArray(past.pose, k + 3);
      node.scale.fromArray(past.pose, k + 7);
      node.visible = !!past.pose[k + 10];
    });
    if (stage === 0 && ((here(0) && there(1)) || (here(1) && there(0)))) {
      player.cue('solve', 0.9);
      stage = 1;
    }
    const gap = Math.hypot(px - past.x, pz - past.z);
    const close = stage === 1 && passage && gap < 1.06 && Math.abs(player.position.y - past.y) < 0.65
      && trail.some(s => Math.hypot(s.x - px, s.z - pz) > 1);
    warning.visible = close;
    if (close) warning.position.set(past.x, 0.073, past.z);
    contact = close && gap < 0.62 ? contact + dt : 0;
    if (contact >= 0.26) {
      trail.length = time = 0;
      contact = 0;
      player.die('golge');
    }
  });
}

function drawScreen(ctx: CanvasRenderingContext2D, width: number, height: number, lines: readonly string[], tone: string): void {
  ctx.fillStyle = '#08130f';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = tone;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(height / 6)}px monospace`;
  lines.forEach((text, i) => ctx.fillText(text, width / 2, (height * (i + 1)) / (lines.length + 1), width - 8));
}

function terminal(p: Parts): void {
  const ready = () => CORES.every(core => has(core.flag));
  const { kit, theme } = p;
  kit.add(new THREE.BoxGeometry(1.8, 0.1, 0.8), theme.steel, 0, 0.86, -0.3);
  for (const x of [-0.8, 0.8]) kit.add(new THREE.BoxGeometry(0.1, 0.82, 0.7), theme.dark, x, 0.41, -0.3);
  kit.add(new THREE.BoxGeometry(0.8, 0.05, 0.28), theme.dark, 0, 0.94, -0.08);
  kit.add(new THREE.BoxGeometry(0.14, 0.34, 0.1), theme.dark, 0, 1.08, -0.5);
  kit.add(new THREE.BoxGeometry(1.34, 0.86, 0.1), theme.dark, 0, 1.6, -0.5);
  kit.solid(0,-0.3,1.8,0.8,0.91);
  kit.solid(0,-0.5,0.14,0.1,1.25);
  kit.obstacles.push({x:p.room.center.x,z:p.room.center.z-0.5,w:1.34,d:0.1,y0:1.17,y1:2.03});
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 228;
  const ctx = canvas.getContext('2d');
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  kit.add(new THREE.PlaneGeometry(1.22, 0.74), kit.keep(new THREE.MeshBasicMaterial({ map })), 0, 1.6, -0.444);
  const signal = beacon(kit.group, 0, 2.4, -0.5);
  let shown = '';
  p.tick((dt, _player, inside) => {
    signal(dt, inside && ready() && !has('kol34'));
    const placed = CORES.filter(core => has(core.flag)).length;
    const state = has('kol34') ? 'open' : ready() ? 'ready' : `wait${placed}`;
    if (!ctx || shown === state) return;
    shown = state;
    if (state === 'open') drawScreen(ctx, canvas.width, canvas.height, ['KAPSÜL İNDİ', 'MERKEZ • 00'], '#5dff9a');
    else if (state === 'ready') drawScreen(ctx, canvas.width, canvas.height, ['KAPSÜL HATTI HAZIR', 'KAPSÜLÜ ÇAĞIR'], '#7ce3ff');
    else drawScreen(ctx, canvas.width, canvas.height, ['ÇEKİRDEK EKSİK', `${placed} / ${CORES.length} TAKILI`], '#ff7a70');
    map.needsUpdate = true;
  });
  p.watch(createUse(p.room, 0, 0.6, (player) => (has('kol34') ? null : {
    title: 'Terminal',
    needs: ready() ? undefined : CORES.map(core => ({ label: `${core.name} çekirdeği`, met: has(core.flag) })),
    run: ready() ? () => {
      set('kol34');
      player.act('press');
      player.device('correct', 0.9);
    } : undefined,
  }), 0, -0.5, 2.3));
}

export function riftSurface(destination: THREE.Texture | null, rectangular = false) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { destination: { value: destination }, time: { value: 0 }, rectangle: { value: rectangular }, windowView: { value: !!destination } },
    vertexShader: `
      varying vec2 surface;
      void main() {
        surface = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D destination;
      uniform float time;
      uniform bool rectangle;
      uniform bool windowView;
      varying vec2 surface;
      void main() {
        vec2 uv = surface;
        vec2 p = uv * 2. - 1.;
        float radius = rectangle ? max(abs(p.x),abs(p.y)) : length(p);
        float boundary = radius + sin(p.y * 27. + time*7.) * 0.025 + cos(p.x * 21. - time*5.) * 0.025;
        uv.x += sin(uv.y * 27. - time * 3.) * (0.008 + radius * 0.012);
        uv.y += cos(uv.x * 20. + time * 2.) * 0.007;
        float stream = pow(.5 + .5 * sin(5. * atan(p.y, p.x) + 12. * length(p) - time * 4.), 5.);
        vec2 cell = fract(uv * 14. + vec2(time * .17,-time * .24)) - .5;
        float sparks = smoothstep(.12,.026,length(cell)) * stream;
        vec3 view = windowView ? texture2D(destination, clamp(uv, 0.01, 0.99)).rgb : vec3(.035,.007,.096);
        view += stream * vec3(.16,.035,.38) + sparks * vec3(.55,.34,.95);
        float edge = exp(-abs(boundary-.94) * 24.);
        gl_FragColor = vec4(view + vec3(.64,.23,1.) * edge, 1. - smoothstep(.94,1.015,boundary));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function riftRoom(p: Parts): void {
  const { kit, theme } = p;
  const edge = theme.flat('#c07bff', 1.6);
  const target = kit.keep(new THREE.WebGLRenderTarget(192, 192));
  riftPreview.target = target;
  riftPreview.open = false;
  const fill = kit.keep(riftSurface(target.texture));
  const rift = new THREE.Group();
  rift.position.set(0, 1.35, RIFT_Z);
  kit.group.add(rift);
  const ring = kit.add(new THREE.TorusGeometry(1, 0.035, 6, 40), edge, 0, 0, 0, rift);
  ring.scale.set(RIFT_HALF, 1.3, 1);
  const core = kit.add(new THREE.CircleGeometry(1, 40), fill, 0, 0, 0, rift);
  core.castShadow = ring.castShadow = false;
  const swirls = [0.35, 0.6, 0.82].map((r) => kit.add(new THREE.TorusGeometry(r, 0.008, 4, 24, Math.PI * 1.4), edge, 0, 0, 0, rift));
  const tear = kit.keep(new THREE.OctahedronGeometry(1));
  const voidStone = kit.mat('#21113a', 0.35, 0.5);
  const flare = theme.flat('#e5c4ff', 1.8);
  const debris = Array.from({ length: 34 }, (_, i) => {
    const a = i / 34 * Math.PI * 2;
    const jut = Math.abs(Math.sin(i * 7.13));
    const reach = 1.02 + jut * 0.09;
    const mesh = kit.add(tear, i % 3 ? voidStone : edge,
      Math.cos(a) * RIFT_HALF * reach, Math.sin(a) * 1.3 * reach, Math.sin(i * 3.7) * 0.05, rift);
    mesh.scale.set(0.035 + jut * 0.025, 0.09 + jut * 0.17, 0.035);
    mesh.rotation.z = Math.atan2(Math.sin(a) / 1.3, Math.cos(a) / RIFT_HALF) - Math.PI / 2 + Math.sin(i * 5) * 0.3;
    mesh.castShadow = false;
    return { mesh, x: mesh.position.x, y: mesh.position.y };
  });
  const bolt = kit.keep(new THREE.BoxGeometry(1, 1, 1));
  const cracks = [-0.15, 0.4, 1.05, 2.1, 2.75, 3.3].map((a) => {
    const crack = new THREE.Group();
    rift.add(crack);
    let x = Math.cos(a) * RIFT_HALF * 1.1, y = Math.sin(a) * 1.43;
    for (let n = 0; n < 4; n++) {
      const turn = a + (n % 2 ? 0.55 : -0.45);
      const length = 0.22 - n * 0.035;
      const nx = x + Math.cos(turn) * length, ny = y + Math.sin(turn) * length;
      const part = kit.add(bolt, n ? edge : flare, (x + nx) / 2, (y + ny) / 2, 0, crack);
      part.scale.set(length, 0.024 - n * 0.0045, 0.012);
      part.rotation.z = turn;
      part.castShadow = false;
      x = nx;
      y = ny;
    }
    return crack;
  });
  p.tick(() => {
    if (!rift.visible) return;
    debris.forEach(({ mesh, x, y }, i) => {
      const drift = 1 + Math.sin(time * 3.2 + i * 1.9) * 0.035;
      mesh.position.set(x * drift, y * drift, mesh.position.z);
    });
    cracks.forEach((crack, i) => (crack.visible = Math.sin(time * 9 + i * 2.6) > -0.55));
  });

  const aligned=()=>has('ray1') && has('ray2');
  const enabled=()=>aligned() && has('kol34');
  rift.visible=false;
  let open = -1;
  let time = 0;
  let last: number | null = null;
  const signal = beacon(kit.group, 0, 2.24, 1.6);
  p.tick((dt, _player, inside) => signal(dt, inside && open < 0 && enabled()));
  p.watch(createUse(p.room, 0, 1.6, (player) => (player.previewTime !== undefined || open >= 0 || !enabled() ? null : {
    title: 'Portal',
    run: () => {
      open = 0;
      player.act('press');
      player.device('reveal', 1);
    },
  }), 0, 1.6, 1.65));
  const stand=new THREE.Group();
  kit.group.add(stand);
  let rise=aligned()?1:0;
  stand.visible=rise>0;
  const bronze=kit.mat('#ac7444',0.31,0.6);
  for(const [y,r,h] of [[0.09,0.57,0.18],[0.22,0.43,0.08],[0.81,0.36,0.11],[0.92,0.45,0.08]])
    theme.hex(r,h,bronze,0,y,1.6,stand);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    theme.hex(0.047,0.62,edge,0.24*Math.cos(a),0.5,1.6+0.24*Math.sin(a),stand);
  }
  const gyre=kit.add(new THREE.TorusGeometry(0.28,0.022,6,32),bronze,0,1.43,1.6,stand);
  const shard=kit.add(new THREE.OctahedronGeometry(0.138),edge,0,1.43,1.6,stand);
  p.tick(dt=>{gyre.rotation.y+=dt;shard.rotation.y-=dt*1.7;shard.position.y=1.43+Math.sin(time*3)*0.05;});
  theme.hex(0.22, 0.9, theme.steel, 0, 0.45, 1.6, stand);
  theme.hex(0.3, 0.12, edge, 0, 0.96, 1.6, stand);
  const base={x:p.room.center.x,z:p.room.center.z+1.6,w:0.8,d:0.8,y0:-2,y1:rise?1:-1};
  kit.obstacles.push(base);
  p.tick(dt=>{
    rise=aligned()?Math.min(1,rise+dt*0.9):0;
    stand.visible=rise>0;
    stand.position.y=-1.7*(1-THREE.MathUtils.smootherstep(rise,0,1));
    base.y1=1+stand.position.y;
  });
  p.tick((dt, player, inside, x, z) => {
    time += dt;
    const live = player.previewTime === undefined;
    if (live && !inside) open = -1;
    if (live && open >= 0) open = Math.min(1, open + dt * 1.4);
    rift.visible = open >= 0;
    riftPreview.open = rift.visible && inside && live;
    fill.uniforms.time.value = time;
    rift.scale.set(Math.max(0.02, open), Math.min(1, Math.max(0, open) * 2), 1);
    core.scale.set(RIFT_HALF * 0.95, 1.25 + Math.sin(time * 5) * 0.04, 1);
    swirls.forEach((s, i) => (s.rotation.z = time * (i % 2 ? -2.4 : 1.8) + i));
    if (!live) return;
    const side = inside ? z - RIFT_Z : null;
    const crossed = open >= 1 && side !== null && last !== null && side * last <= 0 && side !== last && Math.abs(x) < RIFT_HALF;
    last = side;
    if (!crossed || !player.rift?.(0, false)) return;
    last = null;
    open = -1;
    set(RETURN_RIFT_USED);
  });
}

export const storyRooms: RoomModule[] = [
  make(15, '#4f8a55', (p) => {
    garden(p.kit, false);
    const timber = p.kit.mat('#ad6940', 0.68);
    const enamel = p.kit.mat('#234f48', 0.42, 0.35);
    const towardDoor = toward(p, 16);
    const yaw = Math.atan2(towardDoor.x, towardDoor.y);
    const benchAt = towardDoor.clone().multiplyScalar(-4.4);
    const bench = new THREE.Group();
    p.kit.group.add(bench);
    bench.position.set(benchAt.x, 0, benchAt.y);
    bench.rotation.y = yaw;
    const slat = new THREE.BoxGeometry(2.42, 0.072, 0.154);
    const frame = new THREE.Group();
    for (let i = 0; i < 4; i++) p.kit.add(slat, timber, 0, 0.52, -3.56 + i * 0.17, frame);
    for (let i = 0; i < 3; i++) {
      p.kit.add(slat, timber, 0, 0.72 + i * 0.18, -3.65 - i * 0.032, frame).rotation.x = 1.39;
    }
    const leg = new THREE.BoxGeometry(0.1, 0.5, 0.1);
    const rail = new THREE.BoxGeometry(0.105, 0.09, 0.72);
    for (const x of [-0.97, 0.97]) {
      for (const z of [-3.55, -3.05]) p.kit.add(leg, enamel, x, 0.25, z, frame);
      p.kit.add(rail, enamel, x, 0.445, -3.3, frame);
      p.kit.add(leg, enamel, x, 0.78, -3.71, frame).scale.y = 1.54;
    }
    frame.position.z = 3.3;
    bench.add(frame);
    const { x: cx, z: cz } = p.room.center;
    for (const [depth, width, height] of [[0, 0.68, 0.556], [-0.4, 0.17, 1.15]]) {
      p.kit.obstacles.push({ x: cx + benchAt.x + towardDoor.x * depth, z: cz + benchAt.y + towardDoor.y * depth,
        w: 2.42, d: width, y0: 0, y1: height, rot: yaw });
    }
    p.watch(createUse(p.room, benchAt.x, benchAt.y, player => {
      if (Math.hypot(player.position.x - cx - benchAt.x, player.position.z - cz - benchAt.y) > 1.75) return null;
      return {
        title: player.resting() ? 'Kalk' : 'Otur',
        run: () => player.rest(player.resting() ? null : {
          sit: true, x: cx + benchAt.x, y: 0, z: cz + benchAt.y, yaw,
          exitX: cx + benchAt.x + towardDoor.x * 0.8, exitZ: cz + benchAt.y + towardDoor.y * 0.8,
        }),
      };
    }, benchAt.x, benchAt.y, 1.25));
    const edges = [16, 5].map(id => p.room.edgeAngles[p.room.neighbors.indexOf(id)]);
    const corner = Math.atan2(edges.reduce((z, a) => z + Math.sin(a), 0), edges.reduce((x, a) => x + Math.cos(a), 0));
    note(p, 0, 0, 'Doğayı özledim, temiz havayı… Bir dakika, benim burnum yok ki.', Math.PI / 2 - corner);
  }, true),
  make(16, '#5f7896', p => {
    const {kit,room}=p;
    const source=new THREE.Group();
    const wedge=new THREE.CylinderGeometry(0.34,0.34,0.56,3).rotateY(Math.PI/2);
    const foam=['#293645','#47586a','#374459'].map(c=>kit.mat(c,0.98));
    const slit=kit.light('#88c4ce');
    room.edgeAngles.forEach((a,i)=>{
      const wall=new THREE.Group();
      wall.position.set(Math.cos(a)*kit.face,0,Math.sin(a)*kit.face);
      wall.rotation.y=-Math.PI/2-a;
      source.add(wall);
      const door=room.edges[i]!=='closed';
      for(let col=-8;col<=8;col++) for(let row=0;row<7;row++){
        const x=col*0.62, y=0.56+row*0.61;
        if(door && Math.abs(x)<Math.max(1.75,CONFIG.world.doorWidth/2+0.4) && y<CONFIG.world.doorHeight+1.38) continue;
        if(y>CONFIG.world.wallHeight-0.32 || Math.abs(x)>kit.face/Math.sqrt(3)-0.55) continue;
        const tile=kit.add(wedge,foam[(row+col+9)%3],x,y,0.082,wall);
        tile.rotation.z=(row+col)%2*Math.PI/2;
        if(row===3 && col%3===0) kit.add(new THREE.BoxGeometry(0.035,0.41,0.025),slit,x,y,0.417,wall);
      }
    });
    kit.keep(batchDecor(kit.group,source,new Set()));
  }),
  make(17, '#9a7b45', p => {
    const trim = p.theme.flat('#ffc264', 0.6);
    const board = (w: number, h: number, d: number, x: number, y: number, z: number, mat = p.theme.steel) =>
      p.kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    board(2.3, 2.55, 0.12, 0, 1.28, -0.65, p.theme.dark);
    for (const x of [-1.1, 1.1]) {
      board(0.12, 2.55, 1.1, x, 1.28, -0.15);
      board(0.05, 2.36, 0.04, x, 1.28, 0.42, trim);
    }
    for (const y of [0.22, 1.34, 2.5]) board(2.2, 0.12, 1.1, 0, y, -0.15);
    for (let i = -3; i <= 3; i++) board(0.18, 0.048, 0.05, i * 0.27, 1.34, 0.41, trim);
    p.kit.solid(0, -0.15, 2.3, 1.1, 2.55);
    board(1.94, 0.045, 0.065, 0, 2.31, -0.12, trim);
    const hook = p.kit.add(new THREE.TorusGeometry(0.085, 0.016, 6, 18, 4.6), trim, 0, 2.25, -0.075);
    hook.rotation.z = -1.58;
    for (const side of [-1, 1]) {
      board(0.51, 0.048, 0.054, side * 0.23, 2.05, -0.075, trim).rotation.z = -side * 0.46;
    }
    board(0.91, 0.03, 0.04, 0, 1.94, -0.075, trim);
    board(0.84, 0.026, 0.42, 0, 0.293, -0.045, p.theme.dark);
    board(0.76, 0.016, 0.02, 0, 0.31, 0.158, trim);
    const glass=p.kit.mat('#74c7df',0.19,0.25);
    glass.transparent=true;
    glass.opacity=0.33;
    glass.depthWrite=false;
    const panels=[-1,1].map(side=>{
      const hinge=new THREE.Group();
      p.kit.group.add(hinge);
      hinge.position.set(side*1.1,0,0.47);
      p.kit.add(new THREE.BoxGeometry(1.08,2.24,0.048),glass,-side*0.55,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.06,2.28,0.08),p.theme.steel,-side*1.065,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.05,0.36,0.1),trim,-side*0.94,1.22,0.06,hinge);
      return {hinge,side};
    });
    const lockerMark = beacon(p.kit.group, 0, 2.91, -0.08, 'take');
    p.tick((dt, _player, inside) => lockerMark(dt, inside && has('exposed') && !game.hasBoots));
    const padlock=new THREE.Group();
    padlock.name = 'locker-padlock';
    p.kit.group.add(padlock);
    p.kit.add(new THREE.BoxGeometry(0.22,0.19,0.08),trim,0,0,0,padlock);
    p.kit.add(new THREE.TorusGeometry(0.075,0.022,8,18,Math.PI),p.theme.steel,0,0.1,0,padlock);
    p.kit.add(new THREE.CylinderGeometry(0.022,0.022,0.008,12),p.theme.dark,0,0.017,0.041,padlock).rotation.x=Math.PI/2;
    p.kit.add(new THREE.BoxGeometry(0.018,0.043,0.008),p.theme.dark,0,-0.018,0.041,padlock);
    const floor = 0.041;
    const fall = Math.sqrt(2*(1.22-floor)/9.81);
    const release = 4.7;
    const settle = fall+0.28;
    const poseLock = (age: number) => {
      const t = THREE.MathUtils.clamp(age,0,settle);
      const bounce = Math.max(0,t-fall);
      const arc = (length:number, elapsed:number) => 4.905*elapsed*(length-elapsed);
      const y = t < fall ? 1.22-4.905*t*t
        : floor + (bounce<0.19 ? arc(0.19,bounce) : arc(0.09,bounce-0.19));
      const slide = Math.min(t,fall) + 0.14*(1-(1-bounce/0.28)**2);
      padlock.position.set(0.62*slide,y,0.57+0.88*slide);
      padlock.rotation.set(-Math.PI/2*THREE.MathUtils.smoothstep(t,0.08,fall),0.84*slide,0,'YXZ');
    };
    let opened=has('exposed')?1:0;
    poseLock(opened*settle);
    p.tick((dt,player)=>{
      if(player.previewTime!==undefined){
        const t=player.previewTime;
        opened=THREE.MathUtils.smoothstep(t,5.15,6.4);
        if(t>=release && t-dt<release) player.device('breaker',0.6);
        if(t>=5.15 && t-dt<5.15) player.device('creak',0.8);
      }else opened=THREE.MathUtils.damp(opened,has('exposed')?1:0,5,dt);
      const age = player.previewTime === undefined ? (has('exposed') ? settle : 0) : player.previewTime-release;
      poseLock(age);
      if (player.previewTime !== undefined && age>=fall && age-dt<fall) player.device('clank',0.43);
      for(const {hinge,side} of panels) hinge.rotation.y=side*opened*1.62;
    });
  }),
  make(26, '#5c4a7d', shadowRoom),
  make(28, '#5a6e62', p => {
    const plate = p.disc(0, 0, 0.95, '#8b95a5', 0.12);
    const mark = beacon(p.kit.group, 0, 1, 0);
    p.tick((dt, player, inside, x, z) => {
      if (inside && !has('kol28') && Math.hypot(x, z) < 0.95 && player.position.y < 0.16) {
        set('kol28');
        player.cue('solve');
      }
      plate.position.y = has('kol28') ? -0.03 : 0.07;
      mark(dt, !has('kol28'));
    });
  }),
  make(34, '#3f6b5e', terminal),
  make(35, '#4d6fa8', riftRoom),
  make(36, '#55607a', (p) => {
    note(p,0,0,'UMARIM BUNLARI GERÇEKTEN UNUTURUZ','player');
    CORES.forEach((core, i) => {
    const line = p.disc(0, (i - 1) * 0.9, 0.3, core.color);
    p.tick(() => (line.visible = has(core.flag)));
    });
  }),
];
