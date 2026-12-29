import { matchesAction } from '../Core/Bindings';
import * as THREE from 'three';
import { type RoomState, game } from '../Core/World';
import { ZONE, setZone, createRoomKit, type RestSpot, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { onWall } from './Room05';

const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}`;

const FRAG = `
uniform float time;
uniform float reveal;
uniform float known;
uniform float rupture;
uniform vec3 traces;
varying vec3 vDir;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.1; a *= 0.5; }
  return v;
}
float stars(vec3 d, float scale, float rare) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = hash(cell);
  if (h < rare) return 0.0;
  vec3 offset = vec3(hash(cell + 7.1), hash(cell + 3.3), hash(cell + 9.7)) * 0.5 + 0.25;
  float twinkle = 0.7 + 0.3 * sin(time * (1.0 + h * 3.0) + h * 40.0);
  return smoothstep(0.2, 0.0, length(fract(p) - offset)) * twinkle;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;

  vec3 sky = vec3(0.003, 0.006, 0.024);
  float milky = exp(-pow(dot(d, normalize(vec3(0.6, 0.25, 0.75))) * 3.2, 2.0));
  sky += vec3(0.13, 0.11, 0.2) * milky * fbm(d * 7.0) * smoothstep(0.1, 0.5, h);
  float s = stars(d, 70.0, 0.94) + stars(d, 140.0, 0.93) * 0.55 + stars(d, 36.0, 0.985) * 1.3 + stars(d, 190.0, 0.9) * milky * 0.6;
  sky += vec3(0.85, 0.9, 1.0) * s;

  vec3 moonDir = normalize(vec3(0.72, 0.52, -0.46));
  float m = dot(d, moonDir);
  float disc = smoothstep(0.99925, 0.99945, m);
  float shade = smoothstep(0.99920, 0.99945, dot(d, normalize(moonDir + vec3(-0.022, 0.012, 0.0))));
  sky += vec3(0.95, 0.92, 0.8) * disc * (1.0 - shade * 0.9) * (0.85 + 0.15 * noise(d * 180.0));
  sky += vec3(0.25, 0.27, 0.4) * pow(max(0.0, m), 180.0) * 0.6;

  float slot = floor(time / 11.0);
  float t = fract(time / 11.0) * 11.0;
  if (t < 1.1 && h > 0.2) {
    vec3 a = normalize(vec3(hash(vec3(slot, 1.0, 2.0)) * 2.0 - 1.0, 0.75, hash(vec3(slot, 5.0, 3.0)) * 2.0 - 1.0));
    vec3 dir = normalize(cross(a, vec3(0.2, 1.0, 0.1)));
    vec3 head = a + dir * t * 0.45;
    float along = clamp(dot(d - head, -dir), 0.0, 0.14);
    float gap = length(d - normalize(head - dir * along));
    sky += vec3(0.9, 0.95, 1.0) * smoothstep(0.0035, 0.0, gap) * (1.0 - along / 0.14) * sin(t / 1.1 * 3.14159);
  }

  if (h > 0.12) {
    vec2 p = d.xz / (h + 0.3) * 5.2;
    const vec2 size = vec2(1.0, 1.7320508);
    vec2 a = mod(p, size) - size * 0.5;
    vec2 b = mod(p - size * 0.5, size) - size * 0.5;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    vec2 cell = p - g;
    vec2 q = abs(g);
    float edge = 0.5 - max(q.x, dot(q, vec2(0.5, 0.8660254)));
    float line = smoothstep(0.035, 0.0, edge) + smoothstep(0.16, 0.0, edge) * 0.25;
    float ring = length(cell);
    float wave = smoothstep(0.0, 1.0, reveal * 7.0 - ring);
    float breathe = 0.75 + 0.25 * sin(time * 0.5 - ring * 0.9);
    float glow = (0.042 + 0.38 * wave) * breathe;
    float fade = smoothstep(0.12, 0.45, h);
    sky += vec3(0.35, 0.8, 0.85) * line * glow * fade;
    for(int i=0;i<3;i++){
      float angle=float(i)*2.094395;
      vec2 axis=vec2(cos(angle),sin(angle));
      float along=dot(cell,axis);
      float stripe=abs(dot(cell,vec2(-axis.y,axis.x)));
      vec3 tone=i==0?vec3(0.12,0.72,1.0):i==1?vec3(0.76,0.31,1.0):vec3(1.0,0.68,0.14);
      float path=step(0.6,along)*(1.0-smoothstep(0.42,0.9,stripe));
      sky+=tone*traces[i]*path*(line+0.14)*(0.72+0.28*sin(time*3.0-along))*fade;
    }
    float home = 1.0 - step(0.3, ring);
    sky += vec3(1.0, 0.72, 0.32) * home * (line * 0.9 + 0.13) * max(wave, known * 0.55) * fade;
  }

  vec3 earth = normalize(vec3(-0.94, 0.31, -0.72));
  float axis = dot(d, earth);
  vec3 offset = (d - axis * earth) / 0.38;
  float r = length(offset);
  if (axis > 0.0) {
    sky += vec3(0.09, 0.38, 0.92) * exp(-abs(r - 1.0) * 38.0);
    if (r < 1.0) {
      vec3 normal = offset - earth * sqrt(1.0 - r * r);
      float sun = max(0.0, dot(normal, normalize(vec3(0.9, 0.5, 0.34))));
      float coast = fbm(normal * 4.5);
      vec3 surface = mix(vec3(0.015,0.15,0.48),vec3(0.2,0.38,0.21),smoothstep(0.49,0.54,coast));
      float cloud = fbm(normal * 13.0 + vec3(time * 0.009,0.0,0.0));
      surface = mix(surface,vec3(0.92),smoothstep(0.48,0.64,cloud));
      sky = mix(sky, surface * (0.055 + sun) + vec3(0.1,0.46,0.95) * pow(r, 9.0) * (0.25 + sun), 1.0 - smoothstep(0.12, 0.66, rupture));
      float cracks = smoothstep(0.55, 0.63, abs(sin(coast * 39.0 + r * 8.0)));
      sky += vec3(1.0, 0.21, 0.035) * cracks * smoothstep(0.0, 0.44, rupture) * (1.0 - smoothstep(0.46, 0.9, rupture));
    }
  }
  if (axis > 0.0 && rupture > 0.0) {
    float ring = exp(-abs(r - (0.1 + rupture * 2.1)) * 18.0);
    float flash = exp(-r * r * 3.0) * sin(rupture * 3.14159);
    float debris = stars(normalize(d - earth * rupture * 0.08), 100.0, 0.82);
    sky += vec3(1.0, 0.48, 0.16) * (ring * 1.5 + debris * exp(-abs(r - rupture * 2.6) * 2.9)) * (1.0 - rupture);
    sky += vec3(1.0, 0.95, 0.74) * flash * 2.5;
  }
  gl_FragColor = vec4(sky, 1.0);
}`;

export function createDome(size: number) {
  const uniforms = { time: { value: 0 }, reveal: { value: 0 }, known: { value: 0 }, rupture: { value: 0 }, traces: { value: new THREE.Vector3() } };
  const geo = new THREE.SphereGeometry(size, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.userData.skyDome = true;
  mesh.visible = false;
  return {
    mesh,
    uniforms,
    dispose(): void {
      geo.dispose();
      mat.dispose();
    },
  };
}

const DOOR_20 = 120;
const FIRE = { x: 2.6, z: 3.5 };
const BED = { x: 6.6, z: 0 };
const SCOPE = { x: 3.7, z: -6.1 };
const REACH = 1.8;
const LOUNGE = { x: -0.4, z: -4.6 };
const SEATS = [{ x: 2.6, z: 6.4 }, { x: -0.2, z: 3.5 }, { x: 5.6, z: 3.5 }];

function buildRoom19(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-19-sky');
  const { group, add, mat, light, decal, solid, keep, face, apothem } = kit;
  setZone(ZONE.sky, room.center.x, room.center.z, apothem, 0.66, '#1b2244', 0.006);

  const dome = createDome(55);
  group.add(dome.mesh);

  const wood = mat('#7a5236', 0.9);
  const darkWood = mat('#4a3226', 0.95);
  const stone = mat('#6d6a70', 0.95);
  const cloth = mat('#e8dcc4', 1, 0, 0.06);
  const plum = mat('#8c4a66', 1, 0, 0.07);
  const teal = mat('#3d7d7a', 1, 0, 0.07);
  const mustard = mat('#c4933f', 1, 0, 0.08);
  const brass = mat('#c9a35c', 0.35, 0.8, 0.05);
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (top: number, bottom: number, h: number, seg = 16) => new THREE.CylinderGeometry(top, bottom, h, seg);

  add(cyl(0.68, 0.68, 0.09, 24), wood, 0, 0.45, 0);
  add(cyl(0.3, 0.3, 0.34), darkWood, 0, 0.24, 0);
  add(cyl(0.6, 0.6, 0.07, 24), wood, 0, 0.035, 0);
  solid(0, 0, 1.0, 1.0, 0.5);

  const rug = decal(3.8, 3.2, (ctx, w, h) => {
    ctx.fillStyle = '#7d2f33';
    ctx.fillRect(14, 0, w - 28, h);
    for (const [pad, color] of [[30, '#e4cfa4'], [44, '#27505a'], [74, '#b9782f'], [86, '#7d2f33']] as const) {
      ctx.fillStyle = color;
      ctx.fillRect(pad, pad - 16, w - pad * 2, h - (pad - 16) * 2);
    }
    const diamond = (x: number, y: number, r: number, color: string): void => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 1.3, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 1.3, y);
      ctx.fill();
    };
    for (let i = -1; i <= 1; i++) {
      const x = w / 2 + i * w * 0.25;
      diamond(x, h / 2, 78, '#e4cfa4');
      diamond(x, h / 2, 56, '#27505a');
      diamond(x, h / 2, 30, '#b9782f');
    }
    ctx.strokeStyle = '#e4cfa4';
    ctx.lineWidth = 4;
    for (let y = 8; y < h; y += 14) {
      for (const [a, b] of [[0, 14], [w, w - 14]]) {
        ctx.beginPath();
        ctx.moveTo(a, y);
        ctx.lineTo(b, y);
        ctx.stroke();
      }
    }
  });
  rug.position.set(LOUNGE.x, 0.012, LOUNGE.z);
  rug.rotation.x = -Math.PI / 2;
  rug.material.fog = true;

  const rock = keep(new THREE.DodecahedronGeometry(0.16));
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    add(rock, stone, FIRE.x + Math.cos(a) * 0.56, 0.1, FIRE.z + Math.sin(a) * 0.56).rotation.set(a, a * 2, 0);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    const log = add(cyl(0.07, 0.08, 0.78, 8), darkWood, FIRE.x, 0.12 + i * 0.035, FIRE.z);
    log.rotation.set(Math.PI / 2, 0, a, 'YXZ');
  }
  solid(FIRE.x, FIRE.z, 1.1, 1.1, 0.45);
  const flames = [
    ['#ff5a1e', 0.3, 0.75], ['#ff9a2e', 0.21, 0.6], ['#ffd86a', 0.12, 0.4],
    ['#ff7a24', 0.14, 0.45], ['#ff7a24', 0.13, 0.4],
  ].map(([color, r, h], i) => {
    const m = light(color as string, 0.72);
    m.blending = THREE.AdditiveBlending;
    const geo = new THREE.ConeGeometry(r as number, h as number, 7, 1, true);
    geo.translate(0, (h as number) / 2, 0);
    const side = i > 2 ? (i === 3 ? 1 : -1) : 0;
    return add(geo, m, FIRE.x + side * 0.2, 0.16, FIRE.z + side * 0.1);
  });
  const fireLight = new THREE.PointLight('#ff9442', 26, 12, 1.6);
  fireLight.position.set(FIRE.x, 1.0, FIRE.z);
  group.add(fireLight);

  for (const s of SEATS) {
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.rotation.y = Math.atan2(FIRE.x - s.x, FIRE.z - s.z);
    group.add(g);
    for (const z of [-0.14, 0.14]) add(box(1.7, 0.08, 0.26), wood, 0, 0.44, z, g);
    for (const y of [0.7, 0.92]) add(box(1.7, 0.14, 0.06), wood, 0, y, -0.3, g);
    for (const x of [-0.75, 0.75]) {
      add(box(0.09, 0.44, 0.5), darkWood, x, 0.22, 0, g);
      add(box(0.09, 0.6, 0.07), darkWood, x, 0.72, -0.31, g);
    }
    add(box(0.45, 0.09, 0.4), s.z > 5 ? mustard : teal, 0.4, 0.52, 0.02, g);
    const side = Math.abs(s.x - FIRE.x) > 1;
    solid(s.x, s.z, side ? 0.55 : 1.7, side ? 1.7 : 0.55, 0.5);
  }

  add(cyl(0.45, 0.45, 0.06, 20), wood, LOUNGE.x, 0.3, LOUNGE.z);
  add(cyl(0.12, 0.2, 0.28), darkWood, LOUNGE.x, 0.14, LOUNGE.z);
  solid(LOUNGE.x, LOUNGE.z, 0.8, 0.8, 0.33);
  [plum, teal, mustard].forEach((m, i) => {
    const a = i * 2.1 + 0.6;
    add(cyl(0.36, 0.4, 0.16, 14), m, LOUNGE.x + Math.cos(a) * 1.05, 0.09, LOUNGE.z + Math.sin(a) * 1.05);
    add(box(0.28, 0.05, 0.2), m, LOUNGE.x, 0.355 + i * 0.05, LOUNGE.z).rotation.y = i * 0.5;
  });
  for (let i = 0; i < 9; i++) {
    const row = i < 4 ? 0 : i < 7 ? 1 : 2;
    const col = i - [0, 4, 7][row];
    add(cyl(0.11, 0.11, 0.7, 8), i % 2 ? wood : darkWood, -0.9 + col * 0.23 + row * 0.115, 0.11 + row * 0.19, 6.4).rotation.x = Math.PI / 2;
  }
  solid(-0.55, 6.4, 1, 0.75, 0.5);

  const TEA = { x: FIRE.x + 1.6, z: FIRE.z + 1.35 };
  add(cyl(0.3, 0.34, 0.22, 10), stone, TEA.x, 0.11, TEA.z);
  add(cyl(0.13, 0.17, 0.2), brass, TEA.x, 0.32, TEA.z);
  add(cyl(0.09, 0.11, 0.13), brass, TEA.x, 0.485, TEA.z);
  add(new THREE.SphereGeometry(0.035, 8, 6), darkWood, TEA.x, 0.57, TEA.z);
  add(cyl(0.02, 0.035, 0.2, 8), brass, TEA.x + 0.19, 0.36, TEA.z).rotation.z = -0.9;
  add(new THREE.TorusGeometry(0.09, 0.015, 6, 14), darkWood, TEA.x - 0.16, 0.34, TEA.z);
  for (const [dx, dz] of [[0.36, 0.34], [-0.05, 0.48]]) add(cyl(0.055, 0.035, 0.11, 8), light('#c2551e', 0.85), TEA.x + dx, 0.07, TEA.z + dz);

  add(box(2.7, 0.24, 1.6), darkWood, BED.x, 0.18, BED.z);
  add(box(2.55, 0.18, 1.45), cloth, BED.x, 0.39, BED.z);
  add(box(1.25, 0.06, 1.5), teal, BED.x + 0.55, 0.5, BED.z);
  add(box(0.16, 0.075, 1.52), mustard, BED.x + 0.2, 0.503, BED.z);
  for (const [z, m] of [[-0.42, plum], [0.4, mustard]] as const) {
    const pillow = add(new THREE.SphereGeometry(0.3, 14, 10), m, BED.x - 1.0, 0.56, BED.z + z);
    pillow.scale.set(0.8, 0.45, 1.2);
  }
  for (const [sx, sz] of [[-1.25, -0.7], [-1.25, 0.7], [1.25, -0.7], [1.25, 0.7]]) {
    add(box(0.14, 0.14, 0.14), brass, BED.x + sx, 0.08, BED.z + sz);
  }
  solid(BED.x, BED.z, 2.7, 1.6, 0.48);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = add(cyl(0.025, 0.03, 1.25, 8), darkWood, SCOPE.x + Math.cos(a) * 0.24, 0.58, SCOPE.z + Math.sin(a) * 0.24);
    leg.rotation.set(Math.sin(a) * -0.4, 0, Math.cos(a) * 0.4);
  }
  const tube = new THREE.Group();
  tube.position.set(SCOPE.x, 1.25, SCOPE.z);
  tube.rotation.set(0, -0.6, 0.8);
  group.add(tube);
  add(cyl(0.11, 0.09, 1.05), brass, 0, 0, 0, tube).rotation.z = -Math.PI / 2;
  add(cyl(0.13, 0.13, 0.12), darkWood, 0.52, 0, 0, tube).rotation.z = -Math.PI / 2;
  add(cyl(0.05, 0.05, 0.16), darkWood, -0.58, 0, 0, tube).rotation.z = -Math.PI / 2;
  solid(SCOPE.x, SCOPE.z, 0.6, 0.6, 1.3);

  const leafGeo = keep(new THREE.IcosahedronGeometry(0.2, 0));
  const bloomGeo = keep(new THREE.SphereGeometry(0.04, 6, 5));
  const greens = ['#4f7a4a', '#6a9454', '#3f6b52'].map((c) => mat(c, 1, 0, 0.1));
  const blooms = ['#ffd3e0', '#ffe27a', '#b9c8ff'].map((c) => light(c));
  for (const [deg, u] of [[0, -4.2], [0, 4.2], [60, -2.6], [60, 2.4], [300, -2.2], [300, 3.0]]) {
    const p = onWall(face, deg, u, 0.62);
    const pot = add(box(1.5, 0.45, 0.55), wood, p.x, 0.22, p.z);
    pot.rotation.y = p.rot;
    solid(p.x, p.z, 0.9, 0.9, 0.5);
    for (let i = 0; i < 11; i++) {
      const q = onWall(face, deg, u + (i / 10 - 0.5) * 1.3, 0.62 + (Math.random() - 0.5) * 0.25);
      const y = 0.52 + Math.random() * 0.2;
      add(leafGeo, greens[i % 3], q.x, y, q.z).rotation.set(i, i * 2, 0);
      if (i % 2 === 0) add(bloomGeo, blooms[i % 3], q.x, y + 0.2, q.z);
    }
  }

  const corner = (deg: number) => {
    const a = THREE.MathUtils.degToRad(deg);
    return new THREE.Vector3(Math.cos(a) * radius, wallHeight - 0.25, Math.sin(a) * radius);
  };
  const bulbGeo = keep(new THREE.SphereGeometry(0.055, 8, 6));
  const bulbMat = light('#ffd58a');
  const wireMat = keep(new THREE.LineBasicMaterial({ color: '#2a2430' }));
  const strands: THREE.Vector3[] = [];
  const sockets: THREE.Vector3[] = [];
  for (const [from, to, sag] of [[330, 30, 0.9], [30, 90, 0.9], [270, 330, 0.9], [270, 30, 1.5], [330, 90, 1.5], [150, 270, 1.1]]) {
    const a = corner(from);
    const b = corner(to);
    const points = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(Math.PI * t) * sag;
      return p;
    });
    for (let i = 1; i < points.length; i++) strands.push(points[i - 1], points[i]);
    for (let i = 1; i < points.length; i += 2) sockets.push(points[i]);
  }
  group.add(new THREE.LineSegments(keep(new THREE.BufferGeometry().setFromPoints(strands)), wireMat));
  const bulbs = keep(new THREE.InstancedMesh(bulbGeo, bulbMat, sockets.length));
  const lampPose = new THREE.Matrix4();
  sockets.forEach((point, i) => bulbs.setMatrixAt(i, lampPose.makeTranslation(point.x, point.y - 0.07, point.z)));
  bulbs.computeBoundingSphere();
  group.add(bulbs);

  const lanternMat = light('#ffbf6b', 0.92);
  for (const [x, z] of [[8.6, -2.3], [8.6, 2.3], [5.3, -4.6], [-1.6, 6.6], [6.0, 5.2]]) {
    add(box(0.26, 0.06, 0.26), darkWood, x, 0.03, z);
    add(box(0.18, 0.26, 0.18), lanternMat, x, 0.19, z);
    add(new THREE.ConeGeometry(0.19, 0.13, 4), darkWood, x, 0.39, z).rotation.y = Math.PI / 4;
  }

  const dotCanvas = document.createElement('canvas');
  dotCanvas.width = dotCanvas.height = 32;
  const dctx = dotCanvas.getContext('2d');
  if (dctx) {
    const g = dctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = g;
    dctx.fillRect(0, 0, 32, 32);
  }
  const dot = keep(new THREE.CanvasTexture(dotCanvas));
  const cloud = (count: number, color: string, size: number) => {
    const pos = new Float32Array(count * 3);
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = keep(new THREE.PointsMaterial({ color, size: size * 1.7, map: dot, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    const points = new THREE.Points(geo, m);
    points.frustumCulled = false;
    group.add(points);
    return { pos, geo };
  };
  const flies = cloud(45, '#d8ff8a', 0.07);
  const flyHome = Array.from({ length: 45 }, () => {
    const a = (Math.random() * 130 - 65) * (Math.PI / 180);
    const d = 4.5 + Math.random() * 5;
    return [Math.cos(a) * d, 0.5 + Math.random() * 2.2, Math.sin(a) * d, Math.random() * 100];
  });
  const embers = cloud(24, '#ffb45a', 0.045);
  const steam = cloud(10, '#3a4250', 0.09);

  const bedSpot: RestSpot = {
    x: room.center.x + BED.x + 0.9,
    y: 0.48,
    z: room.center.z + BED.z,
    yaw: Math.PI / 2,
    exitX: room.center.x + BED.x,
    exitZ: room.center.z + BED.z + 1.3,
  };
  const seats = SEATS.map((s) => {
    const yaw = Math.atan2(FIRE.x - s.x, FIRE.z - s.z);
    const spot: RestSpot = {
      sit: true,
      x: room.center.x + s.x,
      y: 0,
      z: room.center.z + s.z,
      yaw,
      exitX: room.center.x + s.x + Math.sin(yaw) * 0.85,
      exitZ: room.center.z + s.z + Math.cos(yaw) * 0.85,
    };
    return { ...s, spot };
  });
  const seat = () => seats.find((s) => near(s.x, s.z));

  let state: RoomPlayerState | null = null;
  let looking = 0;

  const near = (x: number, z: number): boolean =>
    !!state && state.roomId === room.id &&
    Math.hypot(state.position.x - room.center.x - x, state.position.z - room.center.z - z) < REACH;

  const onKey = (e: KeyboardEvent): void => {
    if (!matchesAction(e, 'interact') || e.repeat || !state || state.roomId !== room.id) return;
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if (state.resting()) state.rest(null);
    else if (near(BED.x, BED.z)) state.rest(bedSpot);
    else if (seat()) state.rest(seat()!.spot);
    else if (near(SCOPE.x, SCOPE.z) && looking <= 0) {
      looking = 12;
      state.face?.(room.center.x + SCOPE.x, room.center.z + SCOPE.z);
      state.act('reach');
      state.device('windChime', 0.5);
    }
  };
  window.addEventListener('keydown', onKey);

  let time = 0;
  let cricket = 2;
  let breath = 3;

  return {
    group,
    obstacles: kit.obstacles,
    prompt: () => {
      if (!state || state.resting()) return null;
      const at = (x: number, y: number, z: number) => new THREE.Vector3(room.center.x + x, y, room.center.z + z);
      if (near(BED.x, BED.z)) return { title: 'Uzan', at: at(BED.x, 1.1, BED.z), ready: true };
      const bank = seat();
      if (bank) return { title: 'Otur', at: at(bank.x, 1.1, bank.z), ready: true };
      if (near(SCOPE.x, SCOPE.z) && looking <= 0) return { title: 'Teleskoptan bak', at: at(SCOPE.x, 1.75, SCOPE.z), ready: true };
      return null;
    },
    update: (dt, _uv, player) => {
      state = player;
      time += dt;
      const dx = player.position.x - room.center.x;
      const dz = player.position.z - room.center.z;
      const far = Math.hypot(dx, dz);
      const inside = player.roomId === room.id;
      const resting = inside && player.resting();

      dome.mesh.visible = player.previewTime===undefined ? far < radius * 2.2 : player.previewTime>=0;
      looking = Math.max(0, looking - dt);
      const u = dome.uniforms;
      u.time.value = time;
      u.known.value = game.journalRead ? 1 : 0;
      for(let i=0;i<3;i++) u.traces.value.setComponent(i,game.openLocks.includes('core'+i)?1:0);
      if(player.previewTime!==undefined){
        u.reveal.value=THREE.MathUtils.smoothstep(player.previewTime,0,1.55);
        return;
      }
      u.reveal.value = THREE.MathUtils.damp(u.reveal.value, looking > 0 ? 1 : resting ? 0.55 : game.journalRead ? 0.7 : 0, looking > 0 || resting ? 0.5 : 1.5, dt);

      player.breeze(inside ? 1 : THREE.MathUtils.clamp(1 - (far - apothem) / 6, 0, 1) * 0.4);

      if (!dome.mesh.visible) return;

      const flick = 0.82 + Math.sin(time * 11) * 0.1 + Math.sin(time * 23.7) * 0.08;
      fireLight.intensity = 26 * flick;
      flames.forEach((f, i) => {
        f.scale.set(1 + Math.sin(time * 9 + i) * 0.12, flick + Math.sin(time * (7 + i * 2.3) + i * 2) * 0.22, 1 + Math.cos(time * 8 + i) * 0.12);
        f.rotation.y = time * (i % 2 ? 1.4 : -1.1);
      });
      for (let i = 0; i < 24; i++) {
        const t = (time * 0.35 + i / 24) % 1;
        embers.pos.set([FIRE.x + Math.sin(i * 7 + time) * 0.25 * t, 0.3 + t * 1.9, FIRE.z + Math.cos(i * 5 + time * 0.8) * 0.25 * t], i * 3);
      }
      for (let i = 0; i < 10; i++) {
        const t = (time * 0.3 + i / 10) % 1;
        steam.pos.set([TEA.x + 0.28 + Math.sin(i * 3 + time) * 0.05, 0.45 + t * 0.55, TEA.z], i * 3);
      }
      flyHome.forEach(([x, y, z, s], i) => {
        flies.pos.set([
          x + Math.sin(time * 0.3 + s) * 0.8,
          y + Math.sin(time * 0.7 + s * 2) * 0.3,
          z + Math.cos(time * 0.23 + s) * 0.8,
        ], i * 3);
      });
      embers.geo.attributes.position.needsUpdate = true;
      steam.geo.attributes.position.needsUpdate = true;
      flies.geo.attributes.position.needsUpdate = true;

      bulbMat.color.set('#ffd58a').multiplyScalar(0.92 + Math.sin(time * 1.3) * 0.08);
      const heat = Math.hypot(dx - FIRE.x, dz - FIRE.z);
      if (inside || far < radius * 1.4) player.fire(inside ? THREE.MathUtils.clamp(1.1 - heat / 10, 0.2, 1) : 0.08);
      if (!inside) return;

      cricket -= dt;
      if (cricket <= 0) {
        cricket = 0.8 + Math.random() * 2.6;
        const angle = Math.random() * Math.PI * 2;
        player.device('cricket', 0.25 + Math.random() * 0.4, {
          x: room.center.x + Math.sin(angle) * apothem * 0.85,
          y: 0.15,
          z: room.center.z + Math.cos(angle) * apothem * 0.85,
        });
      }
      if (game.openLocks.includes('kacis20')) return;
      breath -= dt;
      if (breath <= 0) {
        breath = 4 + Math.random() * 3;
        const p = onWall(apothem, DOOR_20, 0);
        const bx = room.center.x + p.x - player.position.x;
        const bz = room.center.z + p.z - player.position.z;
        const gain = THREE.MathUtils.clamp(1 - Math.hypot(bx, bz) / 8, 0, 1);
        if (gain > 0.05) player.device('breath', gain * 0.8, { x: room.center.x + p.x, y: 1.4, z: room.center.z + p.z });
      }
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      setZone(ZONE.sky, 0, 0, 0, 1, '#000000', 0);
      fireLight.dispose();
      dome.dispose();
      kit.dispose();
    },
  };
}

export const room19: RoomModule = { id: 19, openSky: true, build: buildRoom19 };
