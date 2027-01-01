import { tools } from '../Tools';
import * as THREE from 'three';
import { BENCH, CONFIG, edgeAllowsPass, game, quarantine, saveGame, type RoomState, type WorldState } from '../Core/World';
import { matchesAction } from '../Player/Controller';
import { cursorMode, hideNote, noteIsOpen, showNote } from '../UI/UI';
import { createRoomKit, createTheme, createUse, type Kit, type RoomModule, type RoomPlayerState, type RoomRuntime, type RoomUvState } from './RoomCore';

export const CORES = [
  { item: 'coreWater', flag: 'core0', name: 'Su', color: '#37c8ff' },
  { item: 'coreSound', flag: 'core1', name: 'Ses', color: '#c07bff' },
  { item: 'coreLight', flag: 'core2', name: 'Işık', color: '#ffc83d' },
] as const;

export const has = (flag: string) => game.openLocks.includes(flag);

export function set(flag: string): void {
  if (has(flag)) return;
  game.openLocks.push(flag);
  saveGame();
}

type Tick = (dt: number, player: RoomPlayerState, inside: boolean, x: number, z: number, uv: RoomUvState) => void;
type RoomUse = Omit<ReturnType<typeof createUse>, 'follow'> & { follow(player: RoomPlayerState, dt: number): void };
export type Parts = {
  kit: Kit;
  theme: ReturnType<typeof createTheme>;
  room: RoomState;
  ladders: NonNullable<RoomRuntime['ladders']>;
  watch: (use: RoomUse) => void;
  disc: (x: number, z: number, r: number, color: string, h?: number) => THREE.Mesh;
  tick: (fn: Tick) => void;
  prompt: (fn: NonNullable<RoomRuntime['prompt']>) => void;
  press: (fn: () => void) => void;
  overlay: (className: string) => HTMLDivElement;
};

export function make(id: number, color: string, setup: (p: Parts) => void, bare = false): RoomModule {
  return {
    id,
    build(room, radius): RoomRuntime {
      const kit = createRoomKit(room, radius, `room-${id}`);
      const theme = createTheme(kit, room, radius);
      const uses: RoomUse[] = [];
      const ticks: Tick[] = [];
      const prompts: Array<NonNullable<RoomRuntime['prompt']>> = [];
      const cleanup: Array<() => void> = [];
      const ladders: NonNullable<RoomRuntime['ladders']> = [];
      if (!bare) {
        decorate(id, color, kit, theme, radius);
      }
      setup({
        kit, theme, room, ladders,
        watch: (use) => uses.push(use),
        disc: (x, z, r, c, h = 0.05) => theme.hex(r, h, theme.flat(c, 0.5), x, h / 2 + 0.01, z),
        tick: (fn) => ticks.push(fn),
        prompt: (fn) => prompts.push(fn),
        press: (fn) => {
          const onKey = (e: KeyboardEvent) => {
            if (cursorMode() === 'play' && matchesAction(e, 'interact') && !e.repeat && (e.target as HTMLInputElement).type !== 'text') fn();
          };
          window.addEventListener('keydown', onKey);
          cleanup.push(() => window.removeEventListener('keydown', onKey));
        },
        overlay: (className) => {
          const node = document.createElement('div');
          node.className = className;
          document.getElementById('app')?.append(node);
          cleanup.push(() => node.remove());
          return node;
        },
      });
      return {
        group: kit.group,
        obstacles: kit.obstacles,
        ladders,
        prompt: () => [...prompts, ...uses.map((u) => u.prompt)].reduce<ReturnType<NonNullable<RoomRuntime['prompt']>>>((found, next) => found ?? next(), null),
        update: (dt, uv, player) => {
          uses.forEach((u) => u.follow(player, dt));
          const inside = player.roomId === id;
          ticks.forEach((t) => t(dt, player, inside, player.position.x - room.center.x, player.position.z - room.center.z, uv));
        },
        dispose: () => {
          uses.forEach((u) => u.dispose());
          cleanup.forEach((fn) => fn());
          kit.dispose();
        },
      };
    },
  };
}

function decorate(id: number, color: string, kit: Kit, theme: Parts['theme'], radius: number): void {
  const accent = theme.flat(color, 0.7);
  const corners = theme.corners;
  const posts = (step: number) => corners.forEach((a, i) => i % step === 0 && theme.pillar(a, radius * 0.82, accent));
  if ([11, 26, 29, 32].includes(id)) {
    posts(id === 29 ? 1 : 2);
    if (id !== 29) [2.2, 3.1].forEach((r) => theme.ring(r, accent, 0, 0.03, 0));
  } else if ([24, 25, 28, 30, 33, 34].includes(id)) {
    corners.forEach((a, i) => i % 2 && theme.drums(a, radius * 0.78, accent));
  } else if ([16, 35, 36].includes(id)) {
    posts(2);
    [1.4, 2.4, 3.4].forEach((r) => theme.ring(r, accent, 0, 0.03, 0));
  } else if (id === 27) {
    corners.forEach((a) => {
      const g = theme.at(a, radius * 0.6);
      theme.hex(0.6, 0.12, theme.steel, 0, 3.7, 0, g);
      theme.hex(0.1, 0.8, accent, 0, 4.15, 0, g);
    });
  } else {
    corners.forEach((a, i) => (i % 2 ? theme.drums(a, radius * 0.78, accent) : theme.pillar(a, radius * 0.82, accent)));
  }
  if (id === 21) {
    theme.freeWalls.slice(0, 2).forEach((a) => {
      const wall = theme.at(a, kit.face);
      for (let i = 0; i < 20; i++) theme.hex(0.03, 0.45, accent, -2 + i * 0.21, 1.7 + (i % 5 === 4 ? 0.3 : 0), 0.14, wall);
    });
  }
}

type NoteStandOptions = {
  text: string;
  title?: string;
  mark?: string;
  facing?: number | 'player';
  onRead?: () => void;
};

export function noteStand(kit: Kit, room: RoomState, x: number, z: number, options: NoteStandOptions): RoomUse {
  const stand = new THREE.Group();
  stand.name = 'Not kaidesi';
  stand.position.set(x, 0, z);
  stand.rotation.y = typeof options.facing === 'number' ? options.facing : Math.hypot(x, z) > 0.001 ? Math.atan2(-x, -z) : 0;
  kit.group.add(stand);

  const brass = kit.mat('#b88442', 0.38, 0.62);
  const steel = kit.mat('#263141', 0.42, 0.55);
  kit.add(new THREE.CylinderGeometry(0.29, 0.42, 0.14, 6), steel, 0, 0.07, 0, stand);
  kit.add(new THREE.CylinderGeometry(0.095, 0.16, 1.04, 6), brass, 0, 0.64, 0, stand);
  const tray = kit.add(new THREE.BoxGeometry(0.84, 0.08, 0.82), steel, 0, 1.16, 0, stand);
  tray.rotation.x = 0.49;
  kit.add(new THREE.BoxGeometry(0.78, 0.028, 0.76), brass, 0, 0.05, 0, tray);
  const paper = kit.add(new THREE.BoxGeometry(0.53, 0.022, 0.65), kit.mat('#ffdda1', 0.9, 0, 0.36), 0, 0.08, 0, tray);
  paper.rotation.y = -0.08;
  const ink = kit.decal(0.49, 0.61, (ctx, w, h) => {
    ctx.fillStyle = '#723725';
    ctx.font = 'bold ' + Math.floor(h * 0.12) + 'px serif';
    if (options.mark) ctx.fillText(options.mark, w * 0.11, h * 0.19);
    for (let i = 0; i < 7; i++) ctx.fillRect(w * 0.12, h * (0.27 + i * 0.077), w * (i === 6 ? 0.4 : 0.74 - i % 3 * 0.055), h * 0.014);
  });
  ink.rotation.x = -Math.PI / 2;
  ink.position.y = 0.013;
  paper.add(ink);
  kit.add(new THREE.CylinderGeometry(0.06, 0.068, 0.03, 8), kit.mat('#ac292d', 0.44, 0, 0.28), 0.18, 0.025, 0.24, paper);
  kit.solid(x, z, 0.82, 0.82, 1.39);

  const owner = Symbol();
  const worldX = room.center.x + x;
  const worldZ = room.center.z + z;
  const reach = 2.25;
  const available = (player: RoomPlayerState) => player.roomId === room.id && !player.mauled && player.previewTime === undefined
    && Math.hypot(player.position.x - worldX, player.position.z - worldZ) < reach;
  const use = createUse(room, x, z, player => available(player) && cursorMode() === 'play' ? {
    title: noteIsOpen(owner) ? 'Notu kapat' : 'Notu oku',
    run: () => {
      if (noteIsOpen(owner)) {
        hideNote(owner);
        return;
      }
      player.act('reach');
      showNote(owner, options.text, options.title);
      options.onRead?.();
    },
  } : null, x, z, 1.62);
  return {
    ...use,
    follow(player, dt) {
      use.follow(player);
      if (!available(player)) {
        hideNote(owner);
        return;
      }
      if (options.facing !== 'player') return;
      const target = Math.atan2(player.position.x - worldX, player.position.z - worldZ);
      const offset = target - stand.rotation.y;
      stand.rotation.y += Math.atan2(Math.sin(offset), Math.cos(offset)) * (1 - Math.exp(-dt * 7));
    },
    dispose() {
      hideNote(owner);
      use.dispose();
    },
  };
}

export function note(p: Parts, x: number, z: number, text: string, facing?: NoteStandOptions['facing']) {
  p.watch(noteStand(p.kit, p.room, x, z, { text, facing }));
}

const motifs = {
  launch: 0, scan: 1, sediment: 2, workshop: 3, frequency: 4, drift: 5,
  scratches: 6, cargo: 7, containment: 8, piston: 9, shadow: 10,
  garden: 11, echo: 12, locker: 13, orbit: 14, tally: 15, seal: 16,
  grating: 17, silence: 18, press: 19, inverted: 20, threshold: 21,
  conduit: 22, prism: 23, terminal: 24, rift: 25, void: 26,
};

type Finish = [keyof typeof motifs, string, string];
const cargo: Finish = ['cargo', '#353e45', '#e5ac65'];
const finishes: Record<number, Finish> = {
  0: ['launch', '#23364b', '#78d9ff'],
  1: ['scan', '#211d36', '#a07ae5'],
  3: ['sediment', '#554435', '#e5bd7a'],
  4: ['workshop', '#553622', '#ffb65d'],
  5: ['frequency', '#392727', '#ef915b'],
  6: ['drift', '#2f244d', '#ba87ff'],
  7: ['scratches', '#31272c', '#c08a6a'],
  8: cargo, 12: cargo, 14: cargo, 18: cargo,
  9: ['containment', '#243646', '#fe6649'],
  10: ['piston', '#263342', '#ff9755'],
  11: ['shadow', '#432e37', '#e79776'],
  15: ['garden', '#26453f', '#89e9bb'],
  16: ['echo', '#1c3247', '#69dbfa'],
  17: ['locker', '#3c372e', '#ffca74'],
  19: ['orbit', '#222443', '#a99bfa'],
  20: ['scratches', '#231b21', '#993b40'],
  21: ['tally', '#32333e', '#cbb99b'],
  22: ['seal', '#302841', '#f3c578'],
  23: ['grating', '#344139', '#bcdf5e'],
  25: ['press', '#43302c', '#ff8744'],
  26: ['shadow', '#272039', '#b397ff'],
  27: ['inverted', '#172f3a', '#71bfdd'],
  28: ['threshold', '#213e3a', '#a5e7ad'],
  29: ['conduit', '#262430', '#f3c775'],
  30: ['prism', '#192e3f', '#50dcff'],
  31: ['garden', '#354422', '#c5e751'],
  32: ['orbit', '#1c3545', '#93dfff'],
  33: ['prism', '#423033', '#ffb352'],
  34: ['terminal', '#1e3640', '#79f0c3'],
  35: ['rift', '#30234b', '#c38aff'],
  36: ['void', '#222635', '#7795be'],
};

export function roomAccent(id: number) {
  return finishes[id]?.[2];
}

const header = `
varying vec2 hpLocal;
uniform vec3 hpInk;
uniform vec4 hpStyle;
uniform vec4 hpPulse;
uniform vec3 hpPower;
uniform float hpTime;
uniform float hpSignal;

float hpMark(float v, float w) {
  float aa = max(0.006, fwidth(v) * 0.65);
  return (1.0 - smoothstep(w-aa, w+aa, abs(v))) * min(1.0, w / aa);
}
float hpRepeat(float v, float spacing) {
  return (fract(v / spacing + 0.5) - 0.5) * spacing;
}
float hpNoise(vec2 id) {
  vec3 a = fract(id.xyx * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
float hpHex(vec2 p) {
  p = abs(p);
  return max(p.x, dot(p, vec2(0.5, 0.8660254)));
}
float hpBox(vec2 p, vec2 extent) {
  vec2 d = abs(p) - extent;
  return max(d.x, d.y);
}
`;

const pattern = `
{
  int motif = int(hpStyle.x);
  vec2 p = hpLocal - hpStyle.yz;
  float r = length(p);
  float h = hpHex(p);
  float t = hpTime;
  vec3 ink = hpInk;
  float lightLine = 0.0;
  float etch = 0.0;
  float grain = 0.0;
  float intensity = 0.16 + 0.32 * hpSignal;
  vec2 tileSize = vec2(1.6, 1.6);
  vec2 grid = p;
  float foot = length(p - hpPulse.xy);
  float response = hpMark(foot - hpPulse.z * 2.25, 0.12) * hpPulse.w;
  if (motif == 0) {
    tileSize = vec2(2.2);
    float spoke = min(abs(p.y), abs(abs(p.x)*0.866 - abs(p.y)*0.5));
    lightLine = hpMark(h - 3.3, 0.034) + hpMark(spoke, 0.035) * smoothstep(3.3,3.5,h);
    etch = hpMark(hpRepeat(h, 1.1), 0.026);
  } else if (motif == 1 || motif == 24) {
    tileSize = vec2(1.2, 2.4);
    vec2 chip = mod(p, tileSize) - tileSize * 0.5;
    float wire = hpMark(abs(chip.x) - 0.36, 0.014);
    lightLine = wire * step(0.25, abs(chip.y)) + hpMark(length(chip * vec2(1.0,0.6)) - 0.16, 0.025);
    etch = hpMark(hpRepeat(chip.y,0.16),0.015) * step(abs(chip.x),0.25);
    intensity *= 0.55 + 0.45 * hpMark(hpRepeat(p.y + t * 1.1, 6.0), 0.42);
  } else if (motif == 2) {
    float drift = p.y + sin(p.x*0.72 + p.y*0.42)*0.35 + sin(p.x*1.8)*0.065;
    etch = hpMark(hpRepeat(drift,0.27),0.027);
    grain = 0.13*sin(drift*5.0) + 0.08*sin(drift*11.0);
    lightLine = response * 0.35;
    tileSize = vec2(3.8,2.7);
  } else if (motif == 3) {
    tileSize = vec2(2.1,0.52);
    grid.x += mod(floor(p.y/0.52),2.0)*1.05;
    float wear = 1.0 - smoothstep(1.3,4.5,r);
    float fibre = p.y*47.0 + sin(p.x*3.0 + p.y*4.0) + 0.4*sin(p.x*9.0);
    grain = 0.1*sin(fibre) + wear*(0.15 + 0.1*sin(fibre*1.7));
    float edge = hpBox(p,vec2(2.8,1.65));
    etch = hpMark(edge,0.095) + wear*hpMark(hpRepeat(p.y+p.x*0.32,0.13),0.01);
    lightLine = hpMark(edge,0.038) * step(0.1,fract((p.x+p.y)*2.0));
  } else if (motif == 4 || motif == 12) {
    float band = hpRepeat(r, motif == 4 ? 0.74 : 1.4);
    etch = hpMark(band,0.055);
    lightLine = hpMark(band,0.015) * (0.6 + 0.4*cos(3.0*r-t));
    if (motif == 4) lightLine += hpMark(hpBox(p,vec2(1.8,1.6)),0.04);
    else {
      float age = hpPulse.z;
      lightLine += hpPulse.w * (hpMark(foot - age*4.2,0.085) + 0.6*hpMark(foot-age*4.2+0.63,0.045) + 0.28*hpMark(foot-age*4.2+1.19,0.03));
      intensity = 0.44;
    }
  } else if (motif == 5 || motif == 25) {
    float a = atan(p.y, p.x+0.00001);
    float phase = r + (motif == 5 ? floor(a*1.91)*0.19 : a*0.63662);
    etch = hpMark(hpRepeat(phase,1.0),0.09);
    lightLine = hpMark(hpRepeat(phase,1.0),0.027) * (0.55+0.45*sin(phase*1.8-t));
    grid = vec2(p.x+p.y, p.x-p.y)*0.7071;
  } else if (motif == 6 || motif == 15) {
    tileSize = vec2(1.65,2.8);
    vec2 q = mod(p,tileSize)-tileSize*0.5;
    float seed = hpNoise(floor(p/tileSize));
    float claw = q.x + (motif == 6 ? q.y*q.y*0.27 : 0.0) + q.y*(seed-0.5);
    float marks = hpMark(hpRepeat(claw,0.11),0.014) * step(abs(claw),0.185) * step(abs(q.y),0.25+seed*0.52);
    etch = marks * step(0.48,seed);
    if (motif == 15) etch += hpMark(claw+q.y*0.6,0.018)*step(abs(q.y),0.38)*step(0.48,seed);
    lightLine = etch*0.29;
  } else if (motif == 7 || motif == 13) {
    float yaw = hpStyle.w;
    p = mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p;
    grid = p;
    tileSize = vec2(1.4,0.7);
    float margin = abs(p.x) - 1.4;
    etch = hpMark(margin,0.16) + hpMark(hpRepeat(p.y,0.14),0.025)*step(abs(p.x),1.15);
    lightLine = hpMark(margin,0.038) * step(abs(p.y),5.4) + hpMark(hpBox(p+vec2(0.0,2.0),vec2(1.68,1.15)),0.034);
  } else if (motif == 19) {
    tileSize = vec2(2.5);
  } else if (motif == 8 || motif == 9 || motif == 17) {
    tileSize = vec2(1.25,2.5);
    float border = motif == 17 ? 7.64 : 7.24;
    if (motif == 17) h = r;
    float rail = (motif == 9 ? r : h)-border;
    float stripe = step(0.48,fract((p.x+p.y)*1.9));
    etch = hpMark(rail,0.32) + hpMark(hpRepeat(p.x,0.25),0.026)*step(0.6,abs(hpRepeat(p.y,2.5)));
    lightLine = hpMark(rail,0.24)*stripe + hpMark(abs(rail)-0.32,0.021);
    if (motif == 9) { intensity = 0.085; lightLine = 0.0; }
  } else if (motif == 10 || motif == 20) {
    grid = vec2(p.x+p.y,p.x-p.y)*0.7071;
    float axis = motif == 10 ? abs(p.x)-2.6 : abs(abs(p.x)-abs(p.y))*0.7071;
    etch = hpMark(axis,0.18);
    lightLine = hpMark(axis,0.018) * (0.55+0.35*sin(abs(p.y)*3.0-t));
    if (motif == 10) lightLine += response*0.44;
  } else if (motif == 11) {
    vec2 q = vec2(p.x + sin(p.y*0.68)*0.49, p.y);
    float stem = hpRepeat(q.x,3.6);
    float vein = hpRepeat(q.y-abs(stem)*0.78,0.9);
    tileSize = vec2(1.8,0.9);
    grid = q;
    grain = 0.11*cos(q.y*3.0)*sin(q.x*2.4);
    etch = hpMark(vein,0.075) * (1.0-smoothstep(0.8,1.7,abs(stem)));
    lightLine = hpMark(stem,0.026) + etch*0.33;
    intensity *= 0.65 + 0.18*sin(q.y*1.4-t);
  } else if (motif == 14 || motif == 16) {
    float orbit = motif == 14 ? r : h;
    float a = atan(p.y,p.x+0.00001);
    etch = hpMark(hpRepeat(orbit,2.6),0.046);
    lightLine = etch*(0.32+0.45*step(0.94,cos(a*48.0))) + hpMark(hpRepeat(orbit+0.14,2.6),0.012);
    if (motif == 14) lightLine += hpMark(length(fract(p*2.0)-0.5),0.034)*step(0.93,hpNoise(floor(p*2.0)));
  } else if (motif == 18) {
    grid = vec2(p.x+p.y,p.x-p.y)*0.7071;
    tileSize = vec2(0.52);
    float foam = length(fract(grid/0.52)-0.5);
    grain = 0.33*(0.5-foam);
    lightLine = hpMark(foam-0.31,0.018) * hpSignal;
  } else if (motif == 21) {
    etch = hpMark(hpRepeat(h,1.35),0.046);
    lightLine = etch*step(0.7,fract(r*1.45)) + hpMark(h-1.2,0.038);
  } else if (motif == 22) {
    float lane = clamp(floor(p.x/2.2+1.5),0.0,2.0);
    float wire = abs(p.x-(lane-1.0)*2.2)-0.3;
    float onLine = lane<0.5 ? hpPower.x : lane<1.5 ? hpPower.z : hpPower.y;
    ink = lane<0.5 ? vec3(0.05,0.66,1.0) : lane<1.5 ? vec3(1.0,0.64,0.13) : vec3(0.6,0.17,1.0);
    etch = hpMark(wire,0.09)*step(abs(p.x),3.25);
    lightLine = etch*(1.0-smoothstep(4.0,7.0,abs(p.y))) * (0.06 + onLine*(0.63+0.2*sin(abs(p.y)*4.0-t*2.0)));
    intensity = 0.54;
  } else {
    float prism = abs(abs(p.x)*0.866 - abs(p.y)*0.5);
    if (motif == 23) {
      float bevel = hpRepeat(p.x + abs(p.y)*0.577,1.4);
      etch = hpMark(bevel,0.028);
      lightLine = hpMark(prism-0.48,0.02)*step(1.2,r) + 0.26*etch;
    } else {
      tileSize = vec2(3.6);
      lightLine = hpMark(hpRepeat(h,3.6),0.015)*0.3;
    }
  }
  vec2 cell = grid/tileSize;
  vec2 edge = (0.5 - abs(fract(cell)-0.5))*tileSize;
  float joint = min(edge.x,edge.y);
  float rivet = hpMark(length(edge-vec2(0.075)),0.024);
  float plate = 0.91 + hpNoise(floor(cell))*0.17;
  if (motif == 0 || motif == 8 || motif == 16 || motif == 21 || motif == 26) {
    vec2 pitch = vec2(1.0,1.7320508) * (motif == 26 ? 2.8 : 1.24);
    vec2 a = mod(p+pitch*0.5,pitch)-pitch*0.5;
    vec2 b = mod(p,pitch)-pitch*0.5;
    vec2 localCell = dot(a,a) < dot(b,b) ? a : b;
    joint = 0.5*pitch.x - hpHex(localCell);
    plate = 0.9 + 0.16 * hpNoise(floor((p-localCell)/pitch*2.0+0.5));
    rivet = 0.0;
  } else if (motif == 4 || motif == 5 || motif == 9 || motif == 12 || motif == 14 || motif == 25) {
    float belt = floor(r/1.4);
    float theta = atan(p.y,p.x+0.00001) + mod(belt,2.0)*0.261799;
    float wedge = abs(hpRepeat(theta,0.52359878))*r;
    joint = min(abs(hpRepeat(r,1.4)),wedge);
    plate = 0.93 + 0.06*cos(12.0*theta)*sin(belt+1.0);
    rivet = 0.0;
  } else if (motif == 2 || motif == 11) {
    joint = 0.5;
    plate = 1.0;
    rivet = 0.0;
  } else if (motif == 23) {
    float seamA = abs(hpRepeat(p.x*0.866+p.y*0.5,1.65));
    float seamB = abs(hpRepeat(p.x*0.866-p.y*0.5,1.65));
    joint = min(min(seamA,seamB),abs(hpRepeat(p.y,1.65)));
    plate = 0.94 + 0.12*step(seamA,seamB);
    rivet = 0.0;
  }
  float seam = hpMark(joint,0.014);
  float bevelLight = hpMark(joint-0.026,0.01);
  float finish = plate + grain - 0.48*seam + 0.23*bevelLight - 0.38*etch;
  diffuseColor.rgb *= max(0.17, finish);
  totalEmissiveRadiance += diffuseColor.rgb*0.19 + ink*(intensity*lightLine + rivet*0.041);
}
`;

function signal(room: number, player: RoomPlayerState, uv: RoomUvState) {
  const active = player.roomId === room;
  const has = (key: string) => game.openLocks.includes(key);
  switch (room) {
    case 0: return Number(has('core0') && has('core1') && has('core2'));
    case 1: case 27: return Number(active && uv.active);
    case 4: return (game.counts.wood + game.counts.rope + game.counts.nails) / 7;
    case 5: return Number(game.pickups.some(p => p.item === 'fuse' && p.room === 5 && p.needs === 'headset'));
    case 6: return game.driftSolved ? 0 : 0.65;
    case 9: return Number(quarantine.left > 0);
    case 17: return Number(has('exposed'));
    case 23: return Number(has('vana'));
    case 24: return active ? Math.min(1, player.noise / 3) : 0;
    case 25: return 0.18;
    case 28: return Number(has('kol28'));
    case 30: return Number(has('ray30') || has('ray1'));
    case 32: return (Number(has('ray1') || has('isik')) + Number(has('ray2'))) / 2;
    case 33: return Number(has('ray2'));
    case 34: return Number(has('kol34'));
    default: return 0.15;
  }
}

export function createRoomFloor(room: RoomState, base: THREE.MeshStandardMaterial) {
  const finish = finishes[room.id];
  if (!finish) return null;
  const [style, color, tint] = finish;
  const material = base.clone();
  material.name = 'deck-' + style;
  material.color.set(color).lerp(base.color, 0.12);
  material.roughness = style === 'workshop' || style === 'sediment' ? 0.89 : 0.66;
  material.metalness = style === 'garden' || style === 'workshop' ? 0.08 : 0.29;
  const x = style === 'workshop' ? BENCH.x : 0;
  const z = style === 'workshop' ? BENCH.z : style === 'seal' ? 1 : 0;
  const yaw = style === 'cargo' ? Math.atan2(-room.center.x, -room.center.z) : 0;
  const uniforms = {
    hpStyle: { value: new THREE.Vector4(motifs[style], x, z, yaw) },
    hpInk: { value: new THREE.Color(tint) },
    hpPulse: { value: new THREE.Vector4(0, 0, 10, 0) },
    hpPower: { value: new THREE.Vector3() },
    hpTime: { value: 0 },
    hpSignal: { value: 0 },
  };
  material.customProgramCacheKey = () => 'hexplan-deck-v1';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 hpLocal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nhpLocal = position.xz;'
    );
    shader.fragmentShader = header + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + pattern
    );
  };
  let peak = 0;
  const update = (dt: number, uv: RoomUvState, player: RoomPlayerState) => {
    uniforms.hpTime.value += dt;
    uniforms.hpSignal.value = THREE.MathUtils.damp(uniforms.hpSignal.value, signal(room.id, player, uv), 5, dt);
    if (style === 'conduit') {
      const power = uniforms.hpPower.value;
      power.set(Number(game.openLocks.includes('core0')), Number(game.openLocks.includes('core1')), Number(game.openLocks.includes('core2')));
    }
    if (style !== 'echo' && style !== 'shadow' && style !== 'sediment') return;
    const pulse = uniforms.hpPulse.value;
    pulse.z += dt;
    if (player.roomId !== room.id || player.mauled) {
      peak = pulse.w = 0;
      return;
    }
    if (room.id === 11 || room.id === 26) return;
    if (player.impact || (player.noise > 0 && pulse.z > (player.noise >= 3 ? 0.52 : 0.86))) {
      peak = player.impact ? 1 : player.noise / 4;
      pulse.set(player.position.x - room.center.x - x, player.position.z - room.center.z - z, 0, peak);
    }
    pulse.w = peak * Math.exp(-pulse.z * 1.3);
  };
  return { material, update };
}

const TAU = Math.PI * 2;
const sides = [-1, 1];
type Pen = (x: number, y: number, u: number, v: number, width: number, depth: number, color: number) => void;
type Panel = { matrix: THREE.Matrix4; paint: number };

function canopy(id: number, draw: Pen) {
  const ray = (angle: number, a: number, b: number, w: number, depth: number, paint: number, twist = 0) =>
    draw(a*Math.cos(angle),a*Math.sin(angle),b*Math.cos(angle+twist),b*Math.sin(angle+twist),w,depth,paint);
  const rim = (radius: number, n: number, width: number, depth: number, paint: number, start = 0, skip = 0) => {
    for (let i=0;i<n;i++) {
      if (skip && i%skip===0) continue;
      const a=start+i*TAU/n, b=a+TAU/n;
      draw(radius*Math.cos(a),radius*Math.sin(a),radius*Math.cos(b),radius*Math.sin(b),width,depth,paint);
    }
  };
  const rack = (count: number, spacing: number, w: number, d: number, paint: number, cross = false) => {
    for(let i=0;i<count;i++){
      const offset=(i-(count-1)/2)*spacing;
      const span=Math.sqrt(Math.max(1,91-offset*offset));
      if (cross) draw(-span,offset,span,offset,w,d,paint);
      else draw(offset,-span,offset,span,w,d,paint);
    }
  };
  switch (id) {
    case 0:
      rim(2.93,12,0.42,0.19,2);
      rim(3.39,12,0.066,0.11,3);
      for(let i=0;i<12;i++) ray(i*TAU/12,3.1,9.92,i%2?0.12:0.49,0.14,i%2?2:1);
      break;
    case 1: case 34:
      rack(8,1.98,0.31,0.11,1);
      rack(6,2.55,0.09,0.16,2,true);
      for(let i=-3;i<=3;i++) {
        const y = (i%2)*2.55;
        draw(i*1.98,y-2.21,i*1.98,y+2.21,id===1?0.044:0.17,0.19,3);
      }
      break;
    case 5:
      break;
    case 2: case 16:
      for(let i=0;i<6;i++){
        const r=1.63+i*1.46;
        rim(r,id===2?12:24,i%2?0.22:0.058,0.08+i*0.024,i%2?1:3,i*0.06,id===16?6:0);
      }
      break;
    case 3: case 4: case 8: case 12: case 14: case 18: case 17:
      rack(id===4?9:7,2.08,id===3?0.58:0.34,0.17,1);
      rack(4,4.4,0.23,0.28,2,true);
      for(const s of sides) {
        if(id===4){
          for(let i=-1;i<=1;i++){
            draw(-2.16,i*4.4+s*0.32,2.16,i*4.4+s*0.32,0.16,0.34,3);
          }
        } else if(id===17) {
          continue;
        } else if(id===3) {
          for(let i=-3;i<=3;i++) draw(s*4.77,i*1.78,s*5.61,i*1.78,0.14,0.12,2);
        } else {
          const n = [8,12,14,18].indexOf(id)+1;
          for(let i=0;i<n;i++) draw(s*1.35,-1.5+i,s*4.72,-1.5+i,0.11,0.23,3);
          draw(s*6.3,-6.8,-s*6.3,6.8,0.26,s<0?0.36:0.31,1);
        }
      }
      break;
    case 6: case 35: case 36:
      for(let i=0;i<6;i++) rim(1.52+i*1.49,6,id===36?0.045:0.21,0.09+0.022*i,i%2?3:1,id===36?0:i*(id===6?0.51:0.21),id===6?3:0);
      break;
    case 7:
      for (let i=-3;i<=3;i++) {
        const x=i*2.7;
        const length=(10.30-Math.abs(x)*0.5)/Math.sqrt(0.75);
        draw(x,-length,x,length,0.24,0.30,1);
      }
      for (const s of sides) draw(-10.29,s*3.6,10.29,s*3.6,0.18,0.16,2);
      break;
    case 21:
      break;
    case 20:
      break;
    case 9: case 10: case 23: case 25:
      if(id===25) {
        rack(8,2.48,0.52,0.2,1);
        rack(7,2.54,0.22,0.32,2,true);
        for(const s of sides) draw(s*3.38,-8.08,s*3.38,8.08,0.073,0.39,3);
      } else if(id===23) {
        for(let i=0;i<6;i++) for(let j=-1;j<=1;j++) ray(i*TAU/6+j*0.05,2.92,9.89,0.19,j===0?0.28:0.26,j===0?2:1);
        rim(2.64,12,0.18,0.19,3);
      } else {
        const n=id===9?6:12;
        rim(2.6,n,0.48,0.24,2);
        rim(3.12,n,0.095,0.15,3);
        for(let i=0;i<n;i++) {
          ray(i*TAU/n,3.4,9.92,0.53,0.23,1);
          ray(i*TAU/n,4.3,8.6,0.063,0.26,3);
        }
      }
      break;
    case 11:
      for (const s of sides) {
        for (let i=0;i<5;i++) {
          const span=2.55+i*1.38;
          draw(s*span,-3.8,s*span,3.8,0.31,0.12,1);
          draw(s*span,3.8,0,5.3+i*0.91,0.15,0.18,2);
          draw(s*span,-3.8,0,-5.3-i*0.91,0.15,0.18,2);
        }
      }
      draw(0,-8.61,0,8.61,0.07,0.215,3);
      break;
    case 26:
      for (const s of sides) {
        for(let i=0;i<8;i++) {
          const y=(i-3.5)*2.06;
          draw(s*0.82,y,s*(8.55-Math.abs(y)*0.4),y+s*0.8,0.49,0.12+(i%2)*0.16,1);
        }
        draw(s*0.72,-8.6,s*0.72,8.6,0.07,0.18,id===26?3:2);
      }
      break;
    case 13:
      for(let i=0;i<6;i++){
        ray(i*TAU/6,2.21,9.94,0.32,0.21,2);
        ray(i*TAU/6,3.6,8.45,0.048,0.235,3);
      }
      rim(2,12,0.32,0.16,1);
      rim(8.25,12,0.17,0.09,1);
      break;
    case 15: case 31:
      for(let i=0;i<12;i++){
        const a=i*TAU/12;
        ray(a,1.33,9.88,0.14,0.23,2);
        for(const s of sides) {
          ray(a,3.68,6.65,0.097,0.136,1,s*0.25);
          ray(a,9.25,6.65,0.082,0.17,i%2?1:3,s*0.25);
        }
      }
      rim(1.28,12,0.14,0.17,3);
      break;
    case 22: case 29: case 32:
      for(let i=0;i<12;i++) {
        const a=i*TAU/12;
        const start=id===32?5.65:2.22;
        ray(a,start,9.89,0.23,0.12,2);
        ray(a,start+0.32,8.27,0.052,0.151,id===29?4+i%3:3);
      }
      rim(id===32?7.72:2.23,12,0.21,0.24,1);
      if(id===22) rim(5.44,6,0.13,0.26,3);
      break;
    case 27: case 28:
      for (let i=0;i<4;i++) {
        const r=4.5+i*1.51;
        rim(r,6,0.3,0.12,1,i*0.08);
        rim(r-0.27,6,0.05,0.08,3,i*0.08,id===27?2:3);
      }
      break;
    case 30: case 33:
      for (let i=0;i<6;i++){
        const a=i*TAU/6;
        ray(a,1.75,9.7,0.17,0.19,2);
        ray(a,1.75,9.7,0.085,0.14,3,id===30?0.51:-0.51);
      }
      rim(1.65,6,0.1,0.09,3);
      break;
  }
}

export function architectureKit() {
  const block = new THREE.BoxGeometry(1,1,1);
  const normals = block.getAttribute('normal');
  const tones: number[] = [];
  for (let i=0;i<normals.count;i++) {
    const shade = normals.getZ(i) > 0
      ? 0.72 + 0.28 * block.getAttribute('uv').getY(i)
      : normals.getY(i) > 0 ? 0.56 : 0.32;
    tones.push(shade,shade,shade);
  }
  block.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  return { block, material, dispose() { block.dispose(); material.dispose(); } };
}

export function dressRoom(
  kit: ReturnType<typeof architectureKit>, room: RoomState, group: THREE.Group,
  radius: number, openSky: boolean, dark: boolean,
) {
  const { id } = room;
  const height = CONFIG.world.wallHeight;
  const accent = new THREE.Color(roomAccent(id) ?? (id===13?'#82cbcd':'#62daff'));
  const timber = id===4 || id===13 || id===19;
  const garden = id===15 || id===31;
  const steel = new THREE.Color(timber?'#683f28':garden?'#29514c':'#303846').lerp(accent,0.036);
  const trim = new THREE.Color(timber?'#ae7745':garden?'#a28148':'#566375').lerp(accent,0.12);
  const paints = [new THREE.Color('#111924'),steel,trim,accent,
    new THREE.Color('#37c8ff'),new THREE.Color('#c07bff'),new THREE.Color('#ffc83d')];
  if (id === 31) {
    steel.set('#303e24');
    trim.set('#777332');
  }
  if (dark) paints.forEach(c=>c.multiplyScalar(0.35));
  const sheets: Array<{ mesh: THREE.InstancedMesh; luminous: Array<[number,number]> }> = [];
  let panels: Panel[] = [];
  const tool = new THREE.Object3D();
  const plane = new THREE.Object3D();
  const draw: Pen = (x,y,u,v,width,depth,paint) => {
    depth = Math.min(depth, Math.max(0.01, height - CONFIG.player.height - 0.55));
    tool.position.set((x+u)/2,(y+v)/2,depth/2-0.002);
    tool.rotation.z = Math.atan2(v-y,u-x);
    tool.scale.set(Math.hypot(u-x,v-y),width,depth);
    tool.updateMatrix();
    panels.push({matrix:new THREE.Matrix4().multiplyMatrices(plane.matrix,tool.matrix),paint});
  };
  const flush = () => {
    if (!panels.length) return;
    const mesh = new THREE.InstancedMesh(kit.block,kit.material,panels.length);
    mesh.name = 'canopy-'+id;
    mesh.position.y = height;
    mesh.userData.ceiling = true;
    const luminous: Array<[number,number]> = [];
    panels.forEach(({matrix,paint},i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,paints[paint]);
      if (paint>=3) luminous.push([i,paint]);
    });
    mesh.computeBoundingSphere();
    mesh.raycast = () => {};
    group.add(mesh);
    sheets.push({mesh,luminous});
    panels = [];
  };
  if (!openSky && CONFIG.world.showCeiling) {
    plane.position.set(0,0,0);
    plane.rotation.set(Math.PI/2,0,0);
    const scale = radius/12;
    plane.scale.set(scale,scale,1);
    plane.updateMatrix();
    if ((id !== 32 || radius >= 12) && (id !== 0 || radius >= 6)) canopy(id,draw);
    flush();
  }
  const value = new THREE.Color();
  let last = -1;
  const has = (flag: string) => game.openLocks.includes(flag);
  function update(_dt?: number, _uv?: RoomUvState, player?: RoomPlayerState) {
    const state = id===2 || id===16 ? (player?.roomId === id && !player.mauled ? (player.impact ? 4 : player.noise) : 0)
      : id===29 || id===0 ? Number(has('core0'))+2*Number(has('core1'))+4*Number(has('core2'))
      : id===32 ? Number(has('ray1') || has('isik'))+2*Number(has('ray2'))
      : id===9 ? Number(quarantine.left>0)
      : id===10 ? Number(has('guc'))
      : id===17 ? Number(has('exposed'))
      : id===13 ? Number(has('drain'))
      : id===30 ? Number(has('ray30') || has('ray1'))
      : id===33 ? Number(has('ray2'))
      : id===34 ? Number(has('kol34'))
      : id===28 ? Number(has('kol28'))
      : id===4 ? game.counts.wood+game.counts.rope+game.counts.nails : 0;
    if (last===state) return;
    last=state;
    for(const {mesh,luminous} of sheets) {
      for(const [i,paint] of luminous){
        value.copy(paints[paint]);
        let gain=0.48;
        if (id===29) gain=(state & (1 << (paint-4)))?0.94:0.065;
        if (id===0) gain=state===7?0.95:0.43;
        if (id===2 || id===16) gain=0.22+0.11*state;
        if (id===4) gain=0.31+state*0.15;
        if (id===9) gain=state?0.95:0.1;
        if (id===10 && state) value.set('#54d295');
        if (id===13 && state) value.set('#ebba75');
        if (id===32) value.set(['#475e76','#50dcff','#ffb352','#fff2be'][state]);
        if (id===17 || id===28 || id===30 || id===33 || id===34) gain=state?0.88:0.16;
        mesh.setColorAt(i,value.multiplyScalar(gain));
      }
      if (luminous.length && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  update();
  const live = [0,2,4,9,10,13,16,17,28,29,30,32,33,34].includes(id);
  return { update: live ? update : undefined, dispose: () => sheets.forEach(s=>s.mesh.dispose()) };
}

type Lamp = {id:number; light:THREE.PointLight};
type Groups = Map<number,THREE.Group>;

export class RoomView {
  private readonly pool:THREE.PointLight[]=[];
  private readonly lamps:Lamp[]=[];
  private selected:Lamp[]=[];
  readonly live=new Set<number>();

  constructor(private scene:THREE.Scene, private world:WorldState, private shells:Groups, private rooms:Groups){
    for(const [id,group] of rooms){
      group.traverse(node=>{
        if(!(node instanceof THREE.PointLight)) return;
        node.layers.set(2);
        this.lamps.push({id,light:node});
      });
    }
    for(let i=0;i<Math.min(this.lamps.length,9);i++){
      const light=new THREE.PointLight(0xffffff,0);
      this.pool.push(light);
      scene.add(light);
    }
    this.select(0,true);
  }

  private compact = false;
  private overview = false;

  updateVisibility(id:number, changed:boolean, position:THREE.Vector3, overview = false) {
    const center = this.world.rooms[id].center;
    const radius = this.world.radius;
    const compact = !(__LOCAL__ && tools.ghostActive) && id !== 19 && CONFIG.world.showCeiling &&
      Math.hypot(position.x-center.x,position.z-center.z) < radius*(this.compact ? 0.48 : 0.42);
    if (changed || overview !== this.overview || compact !== this.compact) this.select(id,overview,compact);
  }

  select(id:number,all=false,compact=false){
    this.compact = compact;
    this.overview = all;
    const rooms=this.world.rooms;
    const start=rooms[id];
    if(!start) return;
    this.live.clear();
    this.live.add(id);
    const enclosed = !all && CONFIG.world.showCeiling && !(__LOCAL__ && tools.ghostActive) && id !== 19;
    for(const [side,mid] of start.neighbors.entries()){
      if(mid===null || (enclosed && !edgeAllowsPass(start.edges[side]))) continue;
      this.live.add(mid);
      const room=rooms[mid];
      room.neighbors.forEach((n,i)=>{
        if(n===null || !edgeAllowsPass(room.edges[i])) return;
        if (compact) {
          const a = start.center, b = room.center, c = rooms[n].center;
          if (Math.hypot(c.x+a.x-2*b.x,c.z+a.z-2*b.z) > 0.01) return;
        }
        this.live.add(n);
        let previous:number=mid, current:number=n;
        for(let k=0;k<rooms.length;k++){
          const a=rooms[previous].center,b=rooms[current].center;
          const next:number|null|undefined=rooms[current].neighbors.find((candidate,j)=>{
            if(candidate===null || !edgeAllowsPass(rooms[current].edges[j])) return false;
            const c=rooms[candidate].center;
            return Math.hypot(c.x+a.x-2*b.x,c.z+a.z-2*b.z)<0.01;
          });
          if(next==null) break;
          this.live.add(next);
          previous=current;
          current=next;
        }
      });
    }
    if (this.live.has(15) || this.live.has(31)) {
      this.live.add(15);
      this.live.add(31);
    }
    for (const [key, group] of this.rooms) group.visible = !enclosed || this.live.has(key);
    for (const [key, group] of this.shells) {
      group.visible = !enclosed || this.live.has(key) || start.neighbors.includes(key)
        || (!compact && rooms[key].neighbors.some(next => next !== null && this.live.has(next)));
    }
    const distance=({id:key}:Lamp)=>{
      const c=rooms[key].center;
      return Math.hypot(c.x-start.center.x,c.z-start.center.z);
    };
    this.selected=this.lamps.filter(l=>this.live.has(l.id)||!start.neighbors.includes(l.id)).sort((a,b)=>Number(!this.live.has(a.id))-Number(!this.live.has(b.id))||distance(a)-distance(b)).slice(0,this.pool.length);
    this.refresh();
  }

  refresh(){
    this.pool.forEach((out,i)=>{
      const source=this.selected[i]?.light;
      if(!source){
        out.intensity=0;
        return;
      }
      source.getWorldPosition(out.position);
      out.color.copy(source.color);
      out.intensity=source.intensity;
      out.distance=source.distance;
      out.decay=source.decay;
    });
  }

  dispose(){
    for(const light of this.pool){
      this.scene.remove(light);
      light.dispose();
    }
  }
}

function turn(a: THREE.Vector2, b: THREE.Vector2, x: number, z: number) {
  return (b.x - a.x) * (z - a.y) - (b.y - a.y) * (x - a.x);
}

export class ConvexCollider {
  readonly bounds = new THREE.Box3();
  private readonly source: THREE.Vector3[] = [];
  private readonly vertices: THREE.Vector3[] = [];
  private readonly triangles: number[] = [];
  private readonly edges: Array<[number, number]> = [];

  constructor(geometry: THREE.BufferGeometry) {
    const positions = geometry.getAttribute('position');
    const index = geometry.index;
    const unique = new Map<string, number>();
    const edgeKeys = new Set<string>();
    for (let i = 0; i < (index?.count ?? positions.count); i++) {
      const vertex = new THREE.Vector3().fromBufferAttribute(positions, index ? index.getX(i) : i);
      const key = vertex.toArray().join(',');
      let id = unique.get(key);
      if (id === undefined) {
        id = this.source.length;
        unique.set(key, id);
        this.source.push(vertex);
        this.vertices.push(vertex.clone());
      }
      this.triangles.push(id);
    }
    for (let i = 0; i < this.triangles.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = this.triangles[i + j];
        const b = this.triangles[i + (j + 1) % 3];
        const key = a < b ? `${a}/${b}` : `${b}/${a}`;
        if (a === b || edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        this.edges.push([a, b]);
      }
    }
  }

  move(matrix: THREE.Matrix4) {
    this.bounds.makeEmpty();
    this.vertices.forEach((v, i) => this.bounds.expandByPoint(v.copy(this.source[i]).applyMatrix4(matrix)));
  }

  push(x: number, z: number, low: number, high: number, radius: number) {
    const { min, max } = this.bounds;
    if (low >= max.y || high <= min.y || x + radius <= min.x || x - radius >= max.x ||
        z + radius <= min.z || z - radius >= max.z) return null;

    const points: THREE.Vector2[] = [];
    for (const p of this.vertices) {
      if (p.y >= low && p.y <= high) points.push(new THREE.Vector2(p.x, p.z));
    }
    for (const [a, b] of this.edges) {
      const p = this.vertices[a];
      const q = this.vertices[b];
      for (const height of [low, high]) {
        if (height <= Math.min(p.y, q.y) || height >= Math.max(p.y, q.y)) continue;
        const t = (height - p.y) / (q.y - p.y);
        points.push(new THREE.Vector2(THREE.MathUtils.lerp(p.x, q.x, t), THREE.MathUtils.lerp(p.z, q.z, t)));
      }
    }
    points.sort((a, b) => a.x - b.x || a.y - b.y);
    const chain = (ordered: THREE.Vector2[]) => {
      const result: THREE.Vector2[] = [];
      for (const p of ordered) {
        while (result.length > 1 && turn(result[result.length - 2], result[result.length - 1], p.x, p.y) <= 1e-10) result.pop();
        result.push(p);
      }
      return result.slice(0, -1);
    };
    const hull = chain(points).concat(chain(points.reverse()));
    if (hull.length < 3) return null;

    let inside = true;
    let nearest = Infinity;
    let dx = 0, dz = 0, nx = 0, nz = 0;
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i];
      const b = hull[(i + 1) % hull.length];
      const ex = b.x - a.x, ez = b.y - a.y;
      const lengthSquared = ex * ex + ez * ez;
      if (lengthSquared < 1e-12) continue;
      if (turn(a, b, x, z) < 0) inside = false;
      const t = THREE.MathUtils.clamp(((x - a.x) * ex + (z - a.y) * ez) / lengthSquared, 0, 1);
      const px = x - (a.x + t * ex), pz = z - (a.y + t * ez);
      const distance = Math.hypot(px, pz);
      if (distance >= nearest) continue;
      nearest = distance;
      dx = px;
      dz = pz;
      const length = Math.sqrt(lengthSquared);
      nx = ez / length;
      nz = -ex / length;
    }
    if (inside) return { x: nx * (nearest + radius), z: nz * (nearest + radius) };
    if (nearest >= radius) return null;
    if (nearest < 1e-7) return { x: nx * radius, z: nz * radius };
    const scale = (radius - nearest) / nearest;
    return { x: dx * scale, z: dz * scale };
  }

  heights(x: number, z: number) {
    const { min, max } = this.bounds;
    if (x < min.x || x > max.x || z < min.z || z > max.z) return null;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < this.triangles.length; i += 3) {
      const a = this.vertices[this.triangles[i]];
      const b = this.vertices[this.triangles[i + 1]];
      const c = this.vertices[this.triangles[i + 2]];
      const denom = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(denom) < 1e-10) continue;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / denom;
      const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / denom;
      const w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const y = u * a.y + v * b.y + w * c.y;
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    return Number.isFinite(high) ? { low, high } : null;
  }
}
