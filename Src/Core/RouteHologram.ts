import * as THREE from 'three';

const COUNT = 3;
const SPACING = 0.5;
const HOVER = 0.14;
const APPEAR = 0.75;
const VANISH = 0.32;

const vertexShader = `
  uniform float time, ghost;
  varying vec2 point;
  void main() {
    point = (uv - 0.5) * vec2(1.5, 0.95);
    vec3 moved = position;
    moved.x += sin(time * 3.1 + position.z * 9.0) * 0.018 * ghost;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(moved, 1.0);
  }`;

const fragmentShader = `
  uniform float time, opacity, reveal, glow, haze, soft, strength;
  varying vec2 point;
  float hex(vec2 p) {
    vec2 s = vec2(1.0, 1.7320508);
    vec2 a = mod(p, s) - s * 0.5;
    vec2 b = mod(p - s * 0.5, s) - s * 0.5;
    vec2 c = abs(dot(a, a) < dot(b, b) ? a : b);
    return max(c.x, dot(c, s * 0.5));
  }
  void main() {
    float line = point.y + 0.4;
    float edge = reveal * 0.85;
    if (line > edge) discard;
    float tip = 1.0 - smoothstep(0.3, 0.55, abs(point.x));
    float d = abs(point.y - 0.17 + abs(point.x) * 0.62);
    float body = 1.0 - smoothstep(0.03, 0.09 + soft * 0.12, d);
    float aura = exp(-d * (11.0 - soft * 5.0)) * 0.45;
    float trail = smoothstep(0.34, 0.0, 0.17 - abs(point.x) * 0.62 - point.y) * step(point.y, 0.17 - abs(point.x) * 0.62) * 0.22;
    float cells = smoothstep(0.34, 0.5, hex(point * 17.0 - vec2(0.0, time * 1.6)));
    float scan = 0.78 + 0.22 * sin(point.y * 95.0 - time * 7.0);
    float front = smoothstep(0.09, 0.0, edge - line) * (1.0 - step(0.999, reveal));
    float flicker = 0.92 + 0.08 * sin(time * 17.0) * sin(time * 7.3);
    float grain = fract(sin(dot(floor(gl_FragCoord.xy / 3.0) + floor(time * 14.0), vec2(12.9898, 78.233))) * 43758.5453);
    float light = (body * (0.34 + 0.5 * cells) + aura + trail * cells) * tip * mix(scan, 1.0, soft);
    light *= (1.0 + glow + front * 2.0) * flicker * (1.0 - haze * 0.6 * step(0.55, grain));
    vec3 color = mix(vec3(0.03, 0.8, 0.36), vec3(0.62, 1.0, 0.76), clamp(body * glow + front, 0.0, 1.0));
    color = mix(color, vec3(0.55, 0.45, 0.25), haze * 0.65);
    gl_FragColor = vec4(color, light * opacity * strength);
    #include <colorspace_fragment>
  }`;

const LAYERS = [
  { lift: -0.12, strength: 0.28, soft: 1, ghost: 0 },
  { lift: 0, strength: 0.85, soft: 0, ghost: 0 },
  { lift: 0.11, strength: 0.22, soft: 0.35, ghost: 1 },
];

export interface RouteTarget {
  key: string;
  position: THREE.Vector3;
  heading: number;
}

export function createHologram(scene: THREE.Scene) {
  const plane = new THREE.PlaneGeometry(1.5, 0.95).rotateX(-Math.PI / 2);
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const chevrons = Array.from({ length: COUNT }, (_, i) => {
    const uniforms = {
      time: { value: 0 }, opacity: { value: 0 }, reveal: { value: 0 }, glow: { value: 0 }, haze: { value: 0 },
    };
    const group = new THREE.Group();
    for (const layer of LAYERS) {
      const sheet = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        uniforms: { ...uniforms, soft: { value: layer.soft }, strength: { value: layer.strength }, ghost: { value: layer.ghost } },
        vertexShader, fragmentShader, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      sheet.position.y = layer.lift;
      sheet.raycast = () => {};
      group.add(sheet);
    }
    group.position.z = (1 - i) * SPACING;
    root.add(group);
    return { group, uniforms };
  });

  let shown = '';
  let life = 0;
  let time = 0;
  const near = new THREE.Vector3();

  return {
    update(dt: number, target: RouteTarget | null, player: THREE.Vector3, cover: number): void {
      time += dt;
      const same = !!target && target.key === shown;
      life = THREE.MathUtils.clamp(life + (same ? dt / APPEAR : -dt / VANISH), 0, 1);
      if (!same && life === 0 && target) {
        shown = target.key;
        root.position.copy(target.position);
        root.rotation.y = target.heading;
      }
      root.visible = life > 0 && cover < 0.99;
      if (!root.visible) return;
      root.updateMatrixWorld();
      chevrons.forEach(({ group, uniforms }, i) => {
        const reveal = THREE.MathUtils.smoothstep(life * 1.8 - i * 0.4, 0, 1);
        const wave = Math.pow(0.5 + 0.5 * Math.cos((time / 1.4 - i / COUNT) * Math.PI * 2), 3);
        near.setFromMatrixPosition(group.matrixWorld);
        const distance = Math.hypot(near.x - player.x, near.z - player.z);
        const approach = 1 - THREE.MathUtils.smoothstep(distance, 0.6, 2.2);
        const underfoot = 1 - THREE.MathUtils.smoothstep(distance, 0.25, 0.8);
        const opacity = reveal * (1 - cover) * (1 - 0.65 * underfoot);
        group.position.y = HOVER * reveal + Math.sin(time * 2.2 - i * 0.9) * 0.018 + approach * 0.05;
        group.scale.setScalar(0.85 + 0.15 * reveal + wave * 0.05);
        uniforms.time.value = time;
        uniforms.reveal.value = reveal;
        uniforms.opacity.value = opacity;
        uniforms.glow.value = wave * 0.55 + approach * 0.35;
        uniforms.haze.value = cover;
      });
    },
  };
}
