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

function toward(p: Parts, neighbor: number): THREE.Vector2 {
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

function beam(p: Parts, tone: string) {
  const shaft = p.kit.add(new THREE.CylinderGeometry(0.034, 0.034, 1, 8).rotateZ(Math.PI / 2), p.theme.flat(tone, 1.5), 0, BEAM_Y, 0);
  p.kit.add(new THREE.CylinderGeometry(0.1, 0.1, 1, 8).rotateZ(Math.PI / 2), p.kit.light(tone, 0.18), 0, 0, 0, shaft);
  shaft.castShadow = false;
  shaft.visible = false;
  return (from: THREE.Vector2 | null, direction?: THREE.Vector2, length = 0) => {
    shaft.visible = !!from;
    if (!from || !direction) return;
    shaft.position.set(from.x + (direction.x * length) / 2, BEAM_Y, from.y + (direction.y * length) / 2);
    shaft.scale.x = length;
    shaft.rotation.y = -Math.atan2(direction.y, direction.x);
  };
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
  const answers = [solution(down, east, 12), solution(east, out, 12)];
  const mirrors = [first, corner].map((at, i) => mirror(p, at, CYAN, 12, 6, `Ayna ${i + 1}`, lit30, () => true));
  const rays = [beam(p, CYAN), beam(p, CYAN), beam(p, CYAN)];
  p.tick((_dt, player, inside) => {
    let start = origin;
    let direction = down;
    let connected = true;
    mirrors.forEach((m, i) => {
      const index = lit30() ? answers[i] : m.state.index;
      const reached = connected && direction.dot(m.at.clone().sub(start).normalize()) > 0.999;
      if (connected) rays[i](start, direction, reached ? start.distanceTo(m.at) : wallGap(p, start, direction));
      else rays[i](null);
      m.pose(index, reached);
      connected = reached;
      if (!reached) return;
      start = m.at;
      direction = reflect(direction, index, m.count);
    });
    if (!connected) {
      rays[2](null);
      return;
    }
    const through = direction.dot(out) > 0.999;
    rays[2](start, direction, through ? p.kit.apothem - start.dot(out) : wallGap(p, start, direction));
    if (inside && through && !lit30()) {
      set('ray30');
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
    outgoing(lit ? center : null, direction, through ? p.kit.apothem : wallGap(p, center, direction));
    turner.pose(index, lit);
    if (inside && !game.hasBoots && !has('exposed')) {
      set('exposed');
      showNotice('Zehirlendin! 17. odadaki koruyucu botları al.');
    }
    const sprint = CONFIG.player.speed * CONFIG.player.sprintMultiplier;
    const limit = game.hasBoots ? 2 * p.kit.apothem / (sprint * BOOTS_SPEED) + 0.95 : 0.85;
    dose = inside ? dose + dt : 0;
    if (inside && through && !locked()) {
      set('ray1');
      player.cue('solve');
      showNotice('Ayna kilitlendi. Seradan çık.');
    }
    if (dose >= limit && !CONFIG.debug.god) {
      dose = 0;
      player.die('sera');
    }
    dose = Math.min(limit, dose);
    const left = limit - dose;
    timer.classList.toggle('on', inside && dose > 0);
    label.textContent = game.hasBoots ? `Zehir · ${left.toFixed(1).replace('.', ',')} sn` : `Koruyucu bot gerekli · ${Math.ceil(left)}`;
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
  const bend = source.clone().multiplyScalar(4);
  const incoming = source.clone().negate();
  const target = new THREE.Vector2(-2, 2);
  const diagonal = target.clone().sub(bend).normalize();
  const home = target.clone().negate().normalize();
  const aligned = () => has('relay32') || has('isik');
  const answer = solution(incoming, diagonal, 12);
  const relay = mirror(p, bend, CYAN, 12, (answer + 8) % 12, 'Mavi ayna', aligned, () => has('ray1'));
  const fixed = mirror(p, target, CYAN, 12, 0, 'Yansıtıcı', () => true, aligned);
  const fixedAngle = solution(diagonal, home, 12);
  const blue = beam(p, CYAN), reflected = beam(p, CYAN), focused = beam(p, CYAN);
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
  const heart = p.kit.add(new THREE.IcosahedronGeometry(0.2, 2), p.theme.flat('#fff6d0', 3), 0, 0, 0, core);
  const cage = p.kit.add(new THREE.IcosahedronGeometry(0.34, 1), new THREE.MeshBasicMaterial({ color: '#7fe8ff', wireframe: true, transparent: true, opacity: 0.6 }), 0, 0, 0, core);
  const orbits = ['#ff7ad9', '#7fe8ff', '#ffd45e'].map((color) => p.kit.add(new THREE.TorusGeometry(0.46, 0.012, 6, 48), p.theme.flat(color, 2), 0, 0, 0, core));
  const wall: Box = { x: p.room.center.x, z: p.room.center.z, w: 1.15, d: 1.15, y0: 0, y1: 2.35 };
  p.kit.obstacles.push(wall);
  let time = 0;
  let lift = has('isik') ? GLASS_LIFT : 0;
  p.tick((dt, player, inside) => {
    time += dt;
    const lit = has('ray1');
    const index = aligned() ? answer : relay.state.index;
    const direction = reflect(incoming,index,relay.count);
    const connected = lit && direction.dot(diagonal) > 0.999;
    relay.pose(index,lit);
    fixed.pose(fixedAngle,connected);
    blue(lit ? start : null, incoming, start.distanceTo(bend));
    reflected(lit ? bend : null, direction, connected ? bend.distanceTo(target) : wallGap(p,bend,direction));
    focused(connected ? target : null,home,target.length());
    amber(has('ray2') ? amberStart : null, amberDir, p.kit.apothem);
    if (inside && connected && !aligned()) {
      set('relay32');
      player.device('correct',0.7);
      if (!has('ray2')) showNotice('Mavi ışın merkezde. Sarı ışın için 33. odaya geç.');
    }
    if (!has('isik') && aligned() && has('ray2')) {
      set('isik');
      player.cue('solve');
      player.device('powerUp', 0.8);
    }
    lift = THREE.MathUtils.damp(lift, has('isik') ? GLASS_LIFT : 0, 2.5, dt);
    glass.position.y = lift;
    wall.y0 = has('isik') ? -2 : 0;
    wall.y1 = has('isik') ? -1 : 2.35;
    plasma.points.visible = aligned() || has('ray2');
    core.visible = plasma.points.visible;
    core.position.y = lift + 1.5;
    heart.scale.setScalar(1 + Math.sin(time * 7) * 0.12);
    cage.rotation.set(time * 0.7, time, 0);
    orbits.forEach((o, i) => o.rotation.set(time * (1.1 + i * 0.4) + i * 2, time * 0.8 + i, 0));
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
    outgoing(center, direction, through ? p.kit.apothem : wallGap(p, center, direction));
    turner.pose(index, true);
    if (inside && through && !locked()) {
      set('ray2');
      if (has('ray1') && has('relay32')) { set('isik'); player.device('powerUp', 0.8); }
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
