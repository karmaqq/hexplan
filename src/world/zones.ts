/* Odaya özel hava: karartma ve sis yalnız o odanın altıgeni içinde etkilidir, oyuncunun
   nerede durduğuna bakmaz. Three.js'in sis shader parçası genişletilir; bu yüzden ilk malzeme
   derlenmeden önce içe aktarılmalıdır. fog: false malzemeler etkilenmez. */

import * as THREE from 'three';

export const ZONE = { dust: 0, boiler: 1, drift: 2 } as const;
const COUNT = 3;

/* Diziler bütün malzemelerce referansla paylaşılır; değiştirmek yeterlidir */
const area = new Float32Array(COUNT * 4); // x, z, iç yarıçap, ışık çarpanı
const haze = new Float32Array(COUNT * 4); // sis rengi (sRGB), yoğunluk

export function setZone(
  slot: number, x: number, z: number, apothem: number, light: number, color: string, density: number,
): void {
  const n = parseInt(color.slice(1), 16);
  area.set([x, z, apothem, light], slot * 4);
  haze.set([(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, density], slot * 4);
}

for (const shader of Object.values(THREE.ShaderLib)) {
  Object.assign(shader.uniforms, { zoneArea: { value: area }, zoneHaze: { value: haze } });
}

const chunk = THREE.ShaderChunk;
chunk.fog_pars_vertex += `
#ifdef USE_FOG
  varying vec3 vZonePos;
  varying vec3 vZoneEye;
#endif`;
chunk.fog_vertex += `
#ifdef USE_FOG
  mat4 zoneWorld = inverse(viewMatrix);
  vZonePos = (zoneWorld * mvPosition).xyz;
  vZoneEye = zoneWorld[3].xyz;
#endif`;
chunk.fog_pars_fragment += `
#ifdef USE_FOG
  varying vec3 vZonePos;
  varying vec3 vZoneEye;
  uniform vec4 zoneArea[${COUNT}];
  uniform vec4 zoneHaze[${COUNT}];
#endif`;
/* Sis miktarı, göz ile nokta arasındaki çizginin odanın içinde kalan uzunluğundan bulunur */
chunk.fog_fragment += `
#ifdef USE_FOG
  for (int i = 0; i < ${COUNT}; i++) {
    vec4 a = zoneArea[i];
    if (a.z <= 0.0) continue;
    vec2 from = vZoneEye.xz - a.xy;
    vec2 to = vZonePos.xz - a.xy;
    vec2 ray = to - from;
    float t0 = 0.0;
    float t1 = 1.0;
    float edge = -a.z;
    for (int k = 0; k < 3; k++) {
      float angle = float(k) * 1.0471976;
      vec2 n = vec2(cos(angle), sin(angle));
      float o = dot(from, n);
      float d = dot(ray, n);
      if (abs(d) < 0.0001) d = 0.0001;
      float p = (-a.z - o) / d;
      float q = (a.z - o) / d;
      t0 = max(t0, min(p, q));
      t1 = min(t1, max(p, q));
      edge = max(edge, abs(dot(to, n)) - a.z);
    }
    if (edge < -0.02) gl_FragColor.rgb *= a.w;
    float len = max(t1 - t0, 0.0) * distance(vZoneEye, vZonePos) * zoneHaze[i].w;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, zoneHaze[i].rgb, 1.0 - exp(-len * len));
  }
#endif`;
