import * as THREE from 'three';

const VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = `
uniform float time;
uniform float reveal;
uniform float known;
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

  vec3 sky = mix(vec3(0.23, 0.17, 0.34), vec3(0.075, 0.11, 0.25), smoothstep(0.02, 0.38, h));
  sky = mix(sky, vec3(0.018, 0.028, 0.085), smoothstep(0.35, 0.95, h));
  float west = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z) + 0.0001), vec3(1.0, 0.0, 0.0))), 3.0);
  sky += vec3(0.62, 0.27, 0.13) * west * exp(-abs(h) * 9.0);

  float milky = exp(-pow(dot(d, normalize(vec3(0.6, 0.25, 0.75))) * 3.2, 2.0));
  sky += vec3(0.13, 0.11, 0.2) * milky * fbm(d * 7.0) * smoothstep(0.1, 0.5, h);
  float s = stars(d, 70.0, 0.94) + stars(d, 140.0, 0.93) * 0.55 + stars(d, 36.0, 0.985) * 1.3 + stars(d, 190.0, 0.9) * milky * 0.6;
  sky += vec3(0.85, 0.9, 1.0) * s * smoothstep(0.02, 0.2, h);

  vec3 moonDir = normalize(vec3(0.72, 0.52, -0.46));
  float m = dot(d, moonDir);
  float disc = smoothstep(0.99925, 0.99945, m);
  float shade = smoothstep(0.99920, 0.99945, dot(d, normalize(moonDir + vec3(-0.022, 0.012, 0.0))));
  sky += vec3(0.95, 0.92, 0.8) * disc * (1.0 - shade * 0.9) * (0.85 + 0.15 * noise(d * 180.0));
  sky += vec3(0.25, 0.27, 0.4) * pow(max(0.0, m), 180.0) * 0.6;

  // kayan yıldız: ~11 sn'de bir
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

  // Gökteki petek: her hücre bir tesis. Bizimki tam tepedeki.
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
    float home = 1.0 - step(0.3, ring);
    sky += vec3(1.0, 0.72, 0.32) * home * (line * 0.9 + 0.13) * max(wave, known * 0.55) * fade;
  }

  if (h < 0.03) {
    vec3 c = vec3(d.x, 0.0, d.z) / max(0.06, -h + 0.06);
    float cloud = fbm(c * 0.55 + vec3(time * 0.012, 0.0, time * 0.008));
    vec3 sea = mix(vec3(0.045, 0.055, 0.12), vec3(0.3, 0.29, 0.44), smoothstep(0.35, 0.75, cloud));
    sea += vec3(0.35, 0.15, 0.08) * west * smoothstep(0.5, 0.8, cloud);
    sky = mix(sky, sea, smoothstep(0.03, -0.09, h));
  }

  gl_FragColor = vec4(sky, 1.0);
}`;

export function createDome(size: number) {
  const uniforms = { time: { value: 0 }, reveal: { value: 0 }, known: { value: 0 } };
  const geo = new THREE.SphereGeometry(size, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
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
