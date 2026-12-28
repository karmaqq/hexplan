import { createItemModel } from '../Player/Inventory';
import * as THREE from 'three';
import { BOOTS_SPEED, CONFIG, POISON_ROOM, game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { beacon, createMotes, createUse, garden, setZone, ZONE, type Box, type RoomModule } from './RoomKit';
import { archivePage, has, make, set, type Parts } from './RoomShell';

const BEAM_Y = 1.9;

const CYAN = '#74ebff';
const AMBER = '#ffbd58';
const GLASS_LIFT = 1.6;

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

function lightRibbon(p: Parts, tone: string, width: number) {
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
  return { mesh, offset };
}

function beam(p: Parts, tone: string) {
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
  p.theme.hex(0.42, 1.2, p.theme.steel, at.x, 0.6, at.y, undefined, 0.34);
  p.theme.ring(0.3, lens, at.x, 1.22, at.y, undefined, 0.06);
  p.theme.hex(0.16, 0.06, lens, at.x, 1.23, at.y);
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

function mirror(p: Parts, at: THREE.Vector2, tone: string, count: number, start: number, title: string, locked: () => boolean, fed: () => boolean) {
  const glow = pedestal(p, at, tone);
  const reflection = glint(p,at,tone,1.56);
  const stem = new THREE.Group();
  stem.position.set(at.x, BEAM_Y, at.y);
  p.kit.group.add(stem);
  p.theme.hex(0.05, 0.4, p.theme.steel, 0, -0.5, 0, stem);
  p.kit.add(new THREE.BoxGeometry(1.1, 0.72, 0.07), p.theme.steel, 0, 0, 0, stem);
  p.kit.add(new THREE.BoxGeometry(0.98, 0.6, 0.084), p.kit.mat('#a4e7ff', 0.08, 0.36, 0.37), 0, 0, 0, stem);
  p.kit.add(new THREE.BoxGeometry(1.1, 0.04, 0.1), p.theme.flat(tone, 1.2), 0, 0.38, 0, stem);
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
      reflection.visible = on;
      glow(on);
    },
  };
}

function firstLine(p: Parts) {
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
      showNotice('Işın sera kapısından geçti.');
    }
  });
}

function greenhouse(p: Parts) {
  garden(p.kit, true);
  const bone = p.kit.mat('#cfbe98', 0.9);
  for (const [i,a] of p.theme.freeWalls.slice(0,2).entries()) {
    const skeleton = new THREE.Group();
    skeleton.position.set(Math.cos(a)*(p.kit.face-0.4),0,Math.sin(a)*(p.kit.face-0.4));
    skeleton.rotation.y = Math.atan2(-Math.cos(a),-Math.sin(a));
    p.kit.group.add(skeleton);
    const limb = (x:number,y:number,z:number,length:number,tilt:number,roll:number) => {
      const m = p.kit.add(new THREE.CapsuleGeometry(0.033,length,3,7),bone,x,y,z,skeleton);
      m.rotation.set(tilt,0,roll);
    };
    limb(0,0.49,0,0.58,-0.28,0);
    const skull = p.kit.add(new THREE.SphereGeometry(0.15,14,10),bone,0,0.97,-0.06,skeleton);
    skull.rotation.set(0.41,i ? -0.4 : 0.33,0.22);
    p.kit.add(new THREE.BoxGeometry(0.18,0.1,0.14),bone,0,-0.12,0.04,skull);
    for (let j=0;j<6;j++) {
      const rib=p.kit.add(new THREE.TorusGeometry(0.15+j*0.008,0.016,5,18),bone,0,0.42+j*0.06,0.09-j*0.016,skeleton);
      rib.rotation.x=Math.PI/2;
      rib.scale.y=0.65;
    }
    for (const side of [-1,1]) {
      p.kit.add(new THREE.SphereGeometry(0.045,8,6),p.theme.dark,side*0.064,-0.025,0.13,skull);
      limb(side*0.22,0.54,0.06,0.33,-0.34,side*0.1);
      limb(side*0.25,0.23,0.24,0.33,-0.73,0);
      limb(side*0.14,0.21,0.33,0.43,1.36,side*0.23);
      limb(side*0.19,0.15,0.77,0.43,1.95,0);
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
    dose = inside ? dose + dt : 0;
    if (inside && through && !locked() && game.hasBoots) {
      set('ray1');
      player.cue('solve');
      showNotice('Ayna kilitlendi. Seradan çık.');
    }
    if (dose >= limit && !CONFIG.debug.god) {
      dose = 0;
      if (!game.hasBoots) set('gassed');
      player.die(game.hasBoots ? 'seraBot' : 'sera');
    }
    dose = Math.min(limit, dose);
    const left = limit - dose;
    timer.classList.toggle('on', inside && dose > 0);
    label.textContent = `Zehir · ${left.toFixed(1).replace('.', ',')} sn`;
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
  const shell = p.kit.add(new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 0, 0, roof);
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
  for (const t of [0.48, 0.82, 0.98]) ring(r * Math.sqrt(1 - t * t), r * 0.61 * t, 0.048, gold);
  const rib = new THREE.TorusGeometry(r, 0.066, 6, 32, Math.PI);
  for (let i = 0; i < 6; i++) {
    const arch = p.kit.add(rib, p.theme.steel, 0, 0, 0, roof);
    arch.rotation.y = i * Math.PI / 6;
    arch.scale.y = 0.61;
    arch.castShadow = false;
  }
  const lens = p.kit.add(new THREE.CylinderGeometry(0.48, 0.65, 0.14, 6), sky, 0, r * 0.61, 0, roof);
  p.tick(() => {
    sky.color.set(has('isik') ? '#fff2c1' : has('ray2') ? AMBER : CYAN);
    lens.visible = has('ray1') || has('ray2');
  });
}

function lightPocket(p: Parts) {
  observatory(p);
  const source = toward(p, 31);
  const start = source.clone().multiplyScalar(p.kit.apothem);
  const incoming = source.clone().negate();
  const blue = beam(p, CYAN);
  const amber = beam(p, AMBER);
  const opposite = toward(p, 33);
  const amberStart = opposite.clone().multiplyScalar(p.kit.apothem);
  const amberDir = opposite.clone().negate();
  const shell = p.kit.mat('#bfe9ff', 0.08, 0.3, 0.2);
  shell.transparent = true;
  shell.opacity = 0.22;
  shell.depthWrite = false;
  const glass = new THREE.Group();
  p.kit.group.add(glass);
  p.kit.add(new THREE.CylinderGeometry(0.62, 0.62, 2.2, 6, 1, true), shell, 0, 1.25, 0, glass).castShadow = false;
  for (const y of [0.15, 2.35]) p.theme.ring(0.63, p.theme.flat('#ffcf78', 1), 0, y, 0, glass);
  p.theme.ring(0.8, p.theme.flat('#ffcf78', 1), 0, 0.08, 0);
  const plasma = createMotes(p.kit, 90, '#ffe08a', 0.09, 0.9);
  const core = new THREE.Group();
  p.kit.group.add(core);
  const prism = createItemModel('coreLight');
  prism.scale.setScalar(2);
  core.add(prism);
  const column = lightRibbon(p,'#9aeaff',1.28).mesh;
  column.rotation.z = Math.PI/2;
  column.position.y = BEAM_Y+60;
  column.scale.x = 120;
  const focus = glint(p,new THREE.Vector2(),'#fff0b5',1.78);
  const wall: Box = { x: p.room.center.x, z: p.room.center.z, w: 1.15, d: 1.15, y0: 0, y1: 2.35 };
  p.kit.obstacles.push(wall);
  let time = 0;
  let lift = has('isik') ? GLASS_LIFT : 0;
  p.tick((dt, player) => {
    time += dt;
    const lit = has('ray1');
    blue(lit ? start : null, incoming, p.kit.apothem);
    amber(has('ray2') ? amberStart : null, amberDir, p.kit.apothem);
    if (!has('isik') && lit && has('ray2')) {
      set('isik');
      player.cue('solve');
      player.device('powerUp', 0.8);
    }
    lift = THREE.MathUtils.damp(lift, has('isik') ? GLASS_LIFT : 0, 2.5, dt);
    glass.position.y = lift;
    wall.y0 = has('isik') ? -2 : 0;
    wall.y1 = has('isik') ? -1 : 2.35;
    plasma.points.visible = (lit || has('ray2')) && !has('isik');
    core.visible = lit || has('ray2');
    core.position.y = BEAM_Y;
    core.rotation.y = time * 0.65;
    column.visible = lit && has('ray2');
    focus.visible = column.visible;
    plasma.place((i) => {
      const t = (time * 0.6 + i * 0.0413) % 1;
      const a = i * 2.4 + time * (i % 2 ? 2.2 : -1.6);
      const r = 0.1 + Math.abs(Math.sin(time * 1.3 + i)) * 0.36;
      return [Math.cos(a) * r, lift + 1.5 + Math.sin(t * Math.PI * 2 + i) * 0.55, Math.sin(a) * r];
    });
  });
}

function secondLine(p: Parts) {
  p.watch(archivePage(p.kit, p.room, -4.9, -2.1, true));
  const out = toward(p, 32);
  const center = new THREE.Vector2();
  const origin = new THREE.Vector2(0, 3.6);
  const into = new THREE.Vector2(0, -1);
  const emitter = pedestal(p, origin, AMBER);
  p.theme.hex(0.14, 0.62, p.theme.flat(AMBER, 1.5), origin.x, BEAM_Y - 0.3, origin.y);
  emitter(true);
  glint(p,origin,AMBER,0.94);
  const answer = solution(into, out, 24);
  const locked = () => has('ray2');
  const turner = mirror(p, center, AMBER, 24, (answer + 17) % 24, 'Ayna', locked, () => true);
  const incoming = beam(p, AMBER);
  const outgoing = beam(p, AMBER);
  p.tick((_dt, player, inside) => {
    const index = locked() ? answer : turner.state.index;
    const direction = reflect(into, index, turner.count);
    const through = direction.dot(out) > 0.999;
    incoming(origin, into, origin.y);
    outgoing(center, direction, through ? p.kit.apothem : wallGap(p, center, direction), origin.y);
    turner.pose(index, true);
    if (inside && through && !locked()) {
      set('ray2');
      if (has('ray1') && !has('isik')) { set('isik'); player.device('powerUp', 0.8); }
      player.cue('solve');
      showNotice('Işın 32. odaya ulaştı.');
    }
  });
}

const room31: RoomModule = {
  id: POISON_ROOM,
  always: true,
  build(...args) {
    const [room, radius] = args;
    const runtime = make(POISON_ROOM, '#4f6b2a', greenhouse, true).build(...args);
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
  make(30, '#5d4aa0', firstLine),
  room31,
  make(32, '#4a86a8', lightPocket),
  make(33, '#66556e', secondLine),
];
