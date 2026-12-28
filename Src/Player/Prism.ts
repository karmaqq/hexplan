import * as THREE from 'three';

const origin = new Float32Array(4);
const phase = new Float32Array(2);
const point = new THREE.Vector3();

for (const shader of [THREE.ShaderLib.standard, THREE.ShaderLib.physical]) {
  Object.assign(shader.uniforms, { prismOrigin: { value: origin }, prismPhase: { value: phase } });
  shader.fragmentShader = 'uniform vec4 prismOrigin;\nuniform vec2 prismPhase;\n' +
    shader.fragmentShader.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      if (prismOrigin.w > 0.0) {
        vec3 toPrism = (viewMatrix * vec4(prismOrigin.xyz, 1.)).xyz + vViewPosition;
        float dist2 = dot(toPrism, toPrism);
        if (dist2 < prismOrigin.w * prismOrigin.w) {
          float dist = sqrt(max(0.0001, dist2));
          vec3 beam = toPrism / dist;
          vec3 delta = -toPrism * mat3(viewMatrix);
          float angle = atan(delta.z, delta.x + 0.0001);
          float hue = angle + prismPhase.x + 1.08 * sin(delta.y * 1.25 + dist * 1.32 + prismPhase.y)
            + 0.5 * sin(delta.x * 1.5 - delta.z * 0.86 + prismPhase.y);
          vec3 tint = 0.5 + 0.5 * cos(hue + vec3(0., -2.0944, 2.0944));
          tint = mix(vec3(1.), tint*tint, smoothstep(0.08,0.69,length(delta.xz)));
          float face = max(0.,dot(normal,beam));
          float fade = 1. - smoothstep(0.04, 1., dist / prismOrigin.w);
          float power = fade * fade * (0.11 + face * 0.89) / (1. + 0.26*dist2);
          totalEmissiveRadiance += tint * (0.34 + diffuseColor.rgb) * power * 1.9;
        }
      }
    `);
}

export function lightSurfaces(source: THREE.Object3D | undefined, time: number, yaw: number, radius: number) {
  origin[3] = 0;
  if (!source) return;
  for (let node: THREE.Object3D | null = source; node; node = node.parent) {
    if (!node.visible) return;
  }
  source.getWorldPosition(point).toArray(origin);
  origin[3] = radius;
  phase[0] = time * 0.38 + yaw;
  phase[1] = time * 0.57;
}

export function prismHeart(group: THREE.Group) {
  group.name = 'light-core';
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, transparent:true, depthWrite:false }));
  heart.renderOrder = 1;
  group.add(heart);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const aura = ctx.createRadialGradient(96,96,0,96,96,96);
  aura.addColorStop(0,'#ffffff');
  aura.addColorStop(0.14,'#fffef5ff');
  aura.addColorStop(0.21,'#ffeab4a0');
  aura.addColorStop(0.34,'#a9edff44');
  aura.addColorStop(0.63,'#bf94ff20');
  aura.addColorStop(1,'#977aff00');
  ctx.fillStyle = aura;
  ctx.fillRect(0,0,192,192);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, fog:false, toneMapped:false,
  }));
  halo.scale.setScalar(0.58);
  halo.renderOrder = 2;
  group.add(halo);
}
