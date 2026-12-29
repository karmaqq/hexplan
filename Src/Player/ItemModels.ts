import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { ItemId } from '../Core/World';
import { prismHeart } from './Prism';

type V = [number, number, number];

function createKit() {
  const g = new THREE.Group();
  const mat = (color: string, metalness = 0.1, roughness = 0.6, glow = 0.06) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive: color, emissiveIntensity: glow });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, p: V = [0, 0, 0], r: V = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(...p);
    mesh.rotation.set(...r);
    mesh.castShadow = true;
    g.add(mesh);
  };
  const box = (w: number, h: number, d: number) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.25);
  const rod = (r1: number, r2: number, l: number, seg = 16) =>
    new THREE.CylinderGeometry(r1, r2, l, seg).rotateX(Math.PI / 2);
  const ring = (r: number, t: number, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 8, 28, arc);
  return {
    g, mat, add, box, rod, ring,
    steel: mat('#aab6c4', 0.85, 0.3),
    dark: mat('#252c38', 0.6, 0.45),
    wood: mat('#8a6240', 0, 0.9),
    rope: mat('#c9b37e', 0, 1),
    brass: mat('#c69738', 0.8, 0.35),
  };
}

function buildUvLamp(): THREE.Group {
  const { g, mat, add, box, rod, ring, steel, dark } = createKit();
  add(rod(0.035, 0.035, 0.19), dark);
  for (const z of [-0.06, -0.035, -0.01]) add(ring(0.037, 0.005), steel, [0, 0, z]);
  add(rod(0.058, 0.037, 0.06), steel, [0, 0, 0.12]);
  add(rod(0.047, 0.047, 0.008), mat('#8f4dff', 0, 0.2, 2), [0, 0, 0.153]);
  add(box(0.02, 0.012, 0.035), mat('#ff5d5d'), [0, 0.04, 0.03]);
  return g;
}

function buildHeadset(): THREE.Group {
  const { g, mat, add, rod, ring, dark } = createKit();
  add(ring(0.12, 0.016, Math.PI), dark);
  add(ring(0.105, 0.012, Math.PI * 0.6), mat('#39424f'), [0, 0, 0], [0, 0, Math.PI * 0.2]);
  for (const s of [-1, 1]) {
    add(rod(0.058, 0.058, 0.04), dark, [s * 0.125, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.044, 0.016), mat('#4a3b35', 0, 1), [s * 0.1, -0.025, 0], [0, Math.PI / 2, 0]);
    add(ring(0.032, 0.005), mat('#7dffea', 0, 0.3, 1.2), [s * 0.147, -0.025, 0], [0, Math.PI / 2, 0]);
  }
  return g;
}

const cache = new Map<ItemId, THREE.Group>();

const coreTime = { value: 0 };

export function createItemModel(id: ItemId): THREE.Group {
  let base = cache.get(id);
  if (!base) cache.set(id, (base = build(id)));
  return base.clone();
}

function build(id: ItemId): THREE.Group {
  if (id === 'uvLamp') return buildUvLamp();
  if (id === 'headset') return buildHeadset();
  const { g, mat, add, box, rod, ring, steel, dark, wood, rope, brass } = createKit();
  switch (id) {
    case 'wood':
      for (const [x, y] of [[-0.055, 0], [0.055, 0], [0, 0.085]]) {
        add(rod(0.05, 0.05, 0.44, 10), wood, [x, y, 0]);
        for (const z of [-0.222, 0.222]) add(rod(0.038, 0.038, 0.006, 10), rope, [x, y, z]);
      }
      for (const z of [-0.12, 0.12]) add(ring(0.11, 0.008), rope, [0, 0.03, z]);
      break;
    case 'nails':
      add(box(0.18, 0.06, 0.13), wood);
      for (let i = 0; i < 9; i++) {
        const x = (i % 3 - 1) * 0.05;
        const z = (Math.floor(i / 3) - 1) * 0.033;
        add(new THREE.CylinderGeometry(0.006, 0.002, 0.09, 6), steel, [x, 0.065, z], [z * 4, 0, -x * 4]);
        add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 8), steel, [x * 1.2, 0.11, z * 1.2]);
      }
      break;
    case 'rope':
      for (const y of [-0.03, 0, 0.03]) add(ring(0.1, 0.018), rope, [0, y, 0], [Math.PI / 2, 0, 0]);
      add(rod(0.016, 0.016, 0.14, 8), rope, [0.1, 0.03, 0.05]);
      break;
    case 'bridge':
      for (let i = -2; i <= 2; i++) add(rod(0.036, 0.036, 0.46 - Math.abs(i) * 0.025, 10), wood, [i * 0.074, 0, 0]);
      for (const z of [-0.13, 0.13]) {
        add(box(0.4, 0.022, 0.045), rope, [0, 0.042, z]);
        for (let i = -2; i <= 2; i++) add(rod(0.008, 0.008, 0.012, 6), steel, [i * 0.074, 0.056, z], [Math.PI / 2, 0, 0]);
      }
      break;
    case 'fuse': {
      const glass = mat('#bfe9ff', 0.1, 0.05, 0.15);
      Object.assign(glass, { transparent: true, opacity: 0.28, depthWrite: false });
      add(rod(0.042, 0.042, 0.14, 24), glass);
      const turns = Array.from({ length: 97 }, (_, i) => {
        const a = (i / 96) * Math.PI * 16;
        return new THREE.Vector3(Math.cos(a) * 0.022, Math.sin(a) * 0.022, (i / 96 - 0.5) * 0.11);
      });
      const wire = mat('#ff9d2e', 0.6, 0.3, 1.6);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(turns), 192, 0.0035, 6), wire);
      for (const s of [-1, 1]) {
        add(rod(0.006, 0.006, 0.03, 6), wire, [0.011, 0, s * 0.062]);
        add(rod(0.05, 0.05, 0.04, 24), brass, [0, 0, s * 0.088]);
        add(ring(0.047, 0.006), steel, [0, 0, s * 0.07]);
        add(rod(0.018, 0.018, 0.022), steel, [0, 0, s * 0.117]);
      }
      break;
    }
    case 'seal':
      add(rod(0.085, 0.085, 0.025, 6), brass);
      add(ring(0.058, 0.008), dark, [0, 0, 0.016]);
      add(new THREE.OctahedronGeometry(0.035), mat('#ff6f6f', 0.2, 0.2, 1.2), [0, 0, 0.025]);
      for (const s of [-1, 1]) add(ring(0.078, 0.005), mat('#ffba62', 0.3, 0.2, 1.4), [0, 0, s * 0.014]);
      break;
    case 'gear': {
      add(ring(0.085, 0.028), brass);
      add(rod(0.03, 0.03, 0.05), steel);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(box(0.04, 0.035, 0.035), brass, [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0], [0, 0, a]);
        if (i % 3 === 0) add(box(0.075, 0.016, 0.02), brass, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [0, 0, a]);
      }
      const pieces = g.children.filter((m): m is THREE.Mesh => m instanceof THREE.Mesh && m.material === brass);
      const merged = mergeGeometries(pieces.map(m => {
        m.updateMatrix();
        const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
        return geo.applyMatrix4(m.matrix);
      }));
      g.remove(...pieces);
      add(merged,brass);
      break;
    }
    case 'valve': {
      const red = mat('#ba382c', 0.48, 0.35);
      add(ring(0.125, 0.019), red);
      for (let i = 0; i < 3; i++) add(box(0.24, 0.019, 0.021), red, [0, 0, 0], [0, 0, i * Math.PI / 3]);
      add(rod(0.038, 0.038, 0.056, 6), steel);
      add(rod(0.019, 0.019, 0.059, 6), dark);
      break;
    }
    case 'coreWater': {
      const fluid = new THREE.ShaderMaterial({
        uniforms: { clock: coreTime },
        vertexShader: `
          uniform float clock;
          varying vec3 p, n, v;
          void main() {
            p = normal;
            n = normalMatrix * normal;
            float wave = sin(9.*p.y+clock*2.)*cos(7.*p.x-clock)*sin(p.z*8.+clock);
            vec4 pos = modelViewMatrix * vec4(position*(1.+0.038*wave),1.);
            v = -pos.xyz;
            gl_Position = projectionMatrix * pos;
          }`,
        fragmentShader: `
          uniform float clock;
          varying vec3 p, n, v;
          void main() {
            vec3 q = p*5.;
            for(int i=1;i<5;i++) q += sin(q.yzx*float(i)+clock*0.72)/float(i);
            float foam = pow(1.-abs(sin(q.x+q.y+q.z)),5.);
            float rim = pow(1.-max(0.,dot(normalize(n),normalize(v))),2.);
            gl_FragColor = vec4(mix(vec3(.006,.12,.42),vec3(.19,1.,1.),.2+.18*sin(q.y)+foam*.65+rim),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      });
      add(new THREE.SphereGeometry(0.158, 48, 32), fluid);
      const film = mat('#92edff', 0.15, 0.09, 0.4);
      Object.assign(film, { transparent: true, opacity: 0.19, depthWrite: false });
      add(new THREE.SphereGeometry(0.166, 36, 24), film);
      break;
    }
    case 'coreSound': {
      const metal = mat('#101522', 0.72, 0.22, 0.05);
      metal.onBeforeCompile = shader => {
        shader.uniforms.clock = coreTime;
        shader.vertexShader = 'uniform float clock;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
          vec3 axis = normalize(vec3(cos(clock*.76),sin(clock*.92),sin(clock*.76)));
          float r = acos(clamp(abs(dot(normal,axis)),0.,1.));
          float wave = sin(39.*r-clock*4.);
          float pit = (1.-smoothstep(.18,1.14,r))*(.16+.085*tanh(4.*wave)+.04*sin(clock*3.));
          vec3 transformed = position*(1.-pit+.018*sin(normal.y*18.+clock*2.));
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
          #include <normal_fragment_begin>
          normal = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
        `);
      };
      add(new THREE.SphereGeometry(0.17, 112, 80), metal);
      break;
    }
    case 'coreLight': {
      const lens = new THREE.ShaderMaterial({
        uniforms: { clock: coreTime },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `
          varying vec3 facet;
          void main() {
            facet = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
          }`,
        fragmentShader: `
          uniform float clock;
          varying vec3 facet;
          void main() {
            float radius = length(facet.xy);
            float a = atan(facet.y,facet.x+0.00001);
            float phase = a + clock*.43 + facet.z*12.;
            vec3 glass = 0.5 + 0.5*cos(phase + vec3(0.,-2.0944,2.0944));
            float bevel = pow(abs(cos(3.*a)),12.);
            vec3 color = .055 + .5*glass*glass + .2*bevel;
            gl_FragColor = vec4(mix(vec3(1.),color,smoothstep(.035,.098,radius)),.62);
            #include <colorspace_fragment>
          }`,
      });
      add(rod(0.182, 0.182, 0.064, 3), lens);
      for (let i = 0; i < 3; i++) {
        const a = i * Math.PI * 2 / 3;
        add(box(0.316, 0.013, 0.072), brass, [-0.091*Math.sin(a), 0.091*Math.cos(a), 0], [0, 0, a]);
      }
      prismHeart(g);
      break;
    }
    case 'stone':
      add(new THREE.DodecahedronGeometry(0.09), mat('#8b858c', 0.95, 0, 0.08));
      break;
    case 'boots':
      for (const x of [-0.08, 0.08]) {
        add(box(0.11, 0.18, 0.12), dark, [x, 0.07, -0.03]);
        add(box(0.12, 0.07, 0.24), dark, [x, -0.04, 0.03]);
        add(box(0.13, 0.025, 0.26), dark, [x, -0.09, 0.03]);
        add(box(0.122, 0.032, 0.138), brass, [x, 0.14, -0.03]);
        add(box(0.124, 0.045, 0.084), steel, [x, -0.035, 0.119]);
        for (const y of [0.015, 0.052, 0.089]) add(box(0.085, 0.012, 0.016), rope, [x, y, 0.032]);
      }
      break;
    case 'bag':
      add(box(0.24, 0.27, 0.13), mat('#4f6d7a', 0, 0.95));
      add(box(0.25, 0.09, 0.14), mat('#39505a', 0, 0.95), [0, 0.11, 0]);
      add(box(0.15, 0.11, 0.04), mat('#39505a', 0, 0.95), [0, -0.06, 0.08]);
      add(ring(0.055, 0.012, Math.PI), dark, [0, 0.155, 0]);
      add(box(0.035, 0.03, 0.012), brass, [0, 0.07, 0.077]);
      break;
  }
  return g;
}

export function setItemModelTime(time: number): void {
  coreTime.value = time;
}
