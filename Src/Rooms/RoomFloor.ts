import * as THREE from 'three';
import { BENCH, game, quarantine, type RoomState } from '../Core/World';
import type { RoomPlayerState, RoomUvState } from './RoomKit';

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
  } else if (motif == 8 || motif == 9 || motif == 17 || motif == 19) {
    tileSize = vec2(1.25,2.5);
    float border = motif == 17 ? 7.64 : 7.24;
    if (motif == 17) h = r;
    float rail = motif == 19 ? abs(p.x)-3.1 : (motif == 9 ? r : h)-border;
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
