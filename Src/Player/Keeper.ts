import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { frame, hose, ring, shell } from '../Rooms/RoomModels';

type Keep = <T extends { dispose(): void }>(resource: T) => T;
type Ring = readonly [z: number, height: number, halfWidth: number, halfHeight: number];
type Shape = (t: number, angle: number) => THREE.Vector3;
type Paint = (t: number, angle: number, variation: number) => THREE.Color;
type Batch = ReturnType<typeof sculpt>;

const PI = Math.PI;
const TAU = PI * 2;
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const brown = new THREE.Color('#49332d');
const soot = new THREE.Color('#211a1b');
const ash = new THREE.Color('#66504a');
const blood = new THREE.Color('#421b1d');
const scar = new THREE.Color('#614b45');
const burntSkin = new THREE.Color('#221315');
const healedSkin = new THREE.Color('#87564e');
const abyss = new THREE.Color('#110e22');

function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function sculpt(parent: THREE.Object3D, keep: Keep) {
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const transform = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const offset = new THREE.Vector3();
  const size = new THREE.Vector3();
  return {
    add(material: THREE.Material, geometry: THREE.BufferGeometry, at = [0, 0, 0], scale = [1, 1, 1],
      angles = [0, 0, 0], color?: THREE.Color) {
      transform.compose(offset.fromArray(at), rotation.setFromEuler(new THREE.Euler(angles[0], angles[1], angles[2])),
        size.fromArray(scale));
      geometry.applyMatrix4(transform);
      if (color) {
        const colors = new Float32Array(geometry.attributes.position.count * 3);
        for (let i = 0; i < colors.length; i += 3) color.toArray(colors, i);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      const batch = batches.get(material);
      if (batch) batch.push(geometry);
      else batches.set(material, [geometry]);
    },
    finish() {
      for (const [material, source] of batches) {
        const geometry = source.length > 1 ? mergeGeometries(source) : source[0];
        if (source.length > 1) source.forEach(part => part.dispose());
        if (!geometry) throw new Error('Bekçi model geometrileri birleştirilemedi');
        const mesh = new THREE.Mesh(keep(geometry), material);
        mesh.castShadow = material instanceof THREE.MeshStandardMaterial;
        mesh.receiveShadow = mesh.castShadow;
        parent.add(mesh);
      }
      batches.clear();
    },
  };
}

function hull(profile: readonly Ring[], grain: number): Shape {
  return (t, angle) => {
    const z = lerp(profile[0][0], profile[profile.length - 1][0], clamp(t, 0, 1));
    let i = 0;
    while (i + 2 < profile.length && z > profile[i + 1][0]) i++;
    const [a, b, c, d] = [profile[Math.max(0, i - 1)], profile[i], profile[i + 1], profile[Math.min(profile.length - 1, i + 2)]];
    const k = (z - b[0]) / (c[0] - b[0]);
    const smooth = (j: 1 | 2 | 3) => {
      const slopeIn = (c[j] - a[j]) / (c[0] - a[0]);
      const slopeOut = (d[j] - b[j]) / (d[0] - b[0]);
      const span = c[0] - b[0];
      return lerp(b[j], c[j], k * k * (3 - 2 * k)) + span * k * (1 - k) * ((1 - k) * slopeIn - k * slopeOut);
    };
    const ripple = 1 + grain * (.54 * Math.sin(z * 23 + angle * 7.0) + .46 * Math.sin(z * 38 - angle * 11.0));
    return new THREE.Vector3(Math.sin(angle) * Math.max(.001, smooth(2)) * ripple,
      smooth(1) + Math.cos(angle) * Math.max(.001, smooth(3)) * ripple, z);
  };
}

function normal(shape: Shape, t: number, angle: number) {
  const around = shape(t, angle + .004).sub(shape(t, angle - .004));
  const ahead = shape(Math.min(.999, t + .004), angle).sub(shape(Math.max(.001, t - .004), angle));
  return ahead.cross(around).normalize();
}

function meshData(positions: number[], colors: number[], uvs: number[], indices: number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function skin(shape: Shape, paint: Paint, longitudinal: number, radial: number) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [], normals: number[] = [];
  const stride = radial + 1;
  for (let i = 0; i <= longitudinal; i++) {
    const t = i / longitudinal;
    for (let j = 0; j <= radial; j++) {
      const angle = j * TAU / radial;
      positions.push(...shape(t, angle).toArray());
      colors.push(...paint(t, angle, 0).toArray());
      normals.push(...normal(shape, clamp(t, .001, .999), angle).toArray());
      uvs.push(j / radial, t);
      if (i === longitudinal || j === radial) continue;
      const a = i * stride + j;
      const b = a + 1;
      indices.push(a, a + stride, b, b, a + stride, b + stride);
    }
  }
  return meshData(positions, colors, uvs, indices).setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
}

function coat(shape: Shape, paint: Paint, count: number, length: number, random: () => number,
  filter: (t: number, angle: number) => boolean) {
  const positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = lerp(.045, .955, random());
    const angle = random() * TAU;
    if (!filter(t, angle)) continue;
    const base = shape(t, angle);
    const outward = normal(shape, t, angle);
    const fall = new THREE.Vector3(Math.sin(angle) * .16, -.57, -.73)
      .addScaledVector(outward, outward.y > .48 ? .66 : .07).normalize();
    const across = new THREE.Vector3().crossVectors(fall, outward).normalize();
    const size = length * lerp(.43, 1.25, random());
    const width = size * lerp(.17, .34, random());
    const lift = size * lerp(.25, .65, random());
    const color = paint(t, angle, random() - .5);
    const tuft = [
      base.clone().addScaledVector(across, width).addScaledVector(outward, -.024),
      base.clone().addScaledVector(across, -width).addScaledVector(outward, -.024),
      base.clone().addScaledVector(outward, lift * .61).addScaledVector(fall, size * .47),
      base.clone().addScaledVector(fall, size).addScaledVector(outward, lift),
    ];
    const from = positions.length / 3;
    tuft.forEach((point, j) => {
      positions.push(...point.toArray());
      colors.push(...color.clone().multiplyScalar([.82, .72, 1.13, .88][j]).toArray());
      uvs.push(j === 1 ? 1 : .5, j / 3);
    });
    indices.push(from, from + 1, from + 2, from, from + 2, from + 3, from + 2, from + 1, from + 3);
  }
  return meshData(positions, colors, uvs, indices);
}

function furPaint(t: number, angle: number, variation: number) {
  const mottling = .54 + .19 * Math.sin(12 * t + 3 * angle) + .14 * Math.sin(49 * t - 9 * angle);
  const value = brown.clone().lerp(soot, clamp(mottling, .2, .9));
  const grain = .058 * Math.sin(t * 113.4 + angle * 23.0) * Math.sin(t * 47.2 - angle * 49.0);
  return value.lerp(ash, .11 + .18 * Math.max(0, Math.cos(angle))).multiplyScalar(1 + variation * .65 + grain);
}

function torsoPaint(t: number, angle: number, variation: number) {
  const color = furPaint(t, angle, variation);
  const side = Math.sin(angle);
  const opening = (1 - ((t - .39) / .21) ** 2 - ((Math.cos(angle) - .63) / .37) ** 2) * (side < 0 ? 1 : .85);
  const tear = opening + .07 * Math.sin(54 * t + 11 * angle);
  if (tear > 0) color.lerp(blood, .8 * (1 - smoothstep(tear, 0, .21))).lerp(abyss, smoothstep(tear, .08, .35));
  const clotted = smoothstep(t, .59, .84) * smoothstep(Math.abs(side), .27, .92);
  return color.lerp(blood, clotted * (.35 + .22 * Math.sin(t * 36 - angle * 6)));
}

function eyeRegion(t: number, angle: number) {
  const signed = Math.atan2(Math.sin(angle), Math.cos(angle));
  const side = Math.sign(signed);
  const along = (t - (side > 0 ? .584 : .563)) / .094;
  const across = (Math.abs(signed) - .83 - along * .11) / .245;
  return Math.hypot(along, across) + .075 * Math.sin(t * 107 + signed * 21);
}

function headPaint(t: number, angle: number, variation: number) {
  const color = furPaint(t, angle, variation).lerp(ash, smoothstep(t, .61, .95) * .49);
  const brow = smoothstep(t, .19, .45) * (1 - smoothstep(t, .61, .82)) * smoothstep(Math.cos(angle), -.22, .63);
  const contusion = .71 + .105 * Math.sin(t * 47 - angle * 17) * Math.cos(t * 68 + angle * 12);
  color.lerp(scar, brow * contusion);
  const burn = eyeRegion(t, angle);
  color.lerp(healedSkin, .65 * (1 - smoothstep(burn, .46, 1.13)))
    .lerp(burntSkin, .95 * (1 - smoothstep(burn, .31, .79)));
  return color.lerp(blood, smoothstep(t, .53, .83) * (1 - smoothstep(Math.cos(angle), -.42, .24)) * .52);
}

function bulb(batch: Batch, material: THREE.Material, at: number[], dims: number[], color?: THREE.Color, angles?: number[]) {
  batch.add(material, new THREE.SphereGeometry(1, 14, 10), at, dims, angles, color);
}

function tooth(batch: Batch, material: THREE.Material, base: THREE.Vector3, bend: THREE.Vector3, tip: THREE.Vector3, radius: number) {
  const curve = new THREE.QuadraticBezierCurve3(base, bend, tip);
  const geo = new THREE.TubeGeometry(curve, 8, radius, 6);
  const p = geo.attributes.position;
  for (let i = 0; i <= 8; i++) {
    const at = curve.getPointAt(i / 8);
    const shrink = Math.max(.025, (1 - i / 8) ** .72);
    for (let j = 0; j <= 6; j++) {
      const index = i * 7 + j;
      const v = new THREE.Vector3().fromBufferAttribute(p, index).sub(at).multiplyScalar(shrink).add(at);
      p.setXYZ(index, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  batch.add(material, geo);
}

function belt(shape: Shape, t: number, length: number, lowest: number) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i <= 32; i++) {
    const angle = lerp(-PI + lowest, PI - lowest, i / 32);
    const span = t + .024 * Math.sin(angle);
    for (const edge of [-1, 1]) {
      const u = span + length * edge;
      positions.push(...shape(u, angle).addScaledVector(normal(shape, u, angle), .065).toArray());
      uvs.push((edge + 1) / 2, i / 32);
    }
    if (i === 32) continue;
    const j = i * 2;
    indices.push(j, j + 2, j + 1, j + 1, j + 2, j + 3);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const BODY = [
  [-1.56, -.05, .005, .006], [-1.43, -.06, .29, .34], [-1.22, -.04, .54, .47],
  [-.87, .015, .66, .55], [-.40, .005, .68, .57], [.02, .035, .72, .65],
  [.43, .12, .76, .76], [.64, .145, .70, .72], [.89, .125, .58, .53],
  [1.09, .17, .44, .38], [1.18, .185, .005, .005],
] as const;

const HEAD = [
  [-.20, .025, .008, .008], [-.04, .047, .28, .27], [.14, .055, .404, .345], [.32, .02, .38, .29],
  [.47, -.034, .282, .207], [.60, -.065, .23, .148], [.73, -.052, .174, .108], [.80, -.048, .008, .008],
] as const;

function dressBody(batch: Batch, shape: Shape, materials: ReturnType<typeof palette>, random: () => number) {
  const { fur, tufts, leather, copper, darkMetal, ridge, stars } = materials;
  batch.add(fur, skin(shape, torsoPaint, 75, 52));
  batch.add(tufts, coat(shape, torsoPaint, 1040, .142, random, (t, a) => {
    const buckle = t - .024 * Math.sin(a);
    return Math.abs(buckle - .21) > .037 && Math.abs(buckle - .77) > .041 &&
      !(Math.sin(a) < -.34 && t > .24 && t < .51 && Math.cos(a) > .44);
  }));
  for (const [t, width, above] of [[.21, .027, 1.19], [.77, .033, .94]]) {
    batch.add(leather, belt(shape, t, width, above));
    for (const side of [-1, 1]) {
      const a = side * .87;
      const u = t + .024 * Math.sin(a);
      const p = shape(u, a).addScaledVector(normal(shape, u, a), .086);
      const geo = frame(.166, .121, .022, .019, .028);
      geo.rotateY(PI / 2);
      geo.rotateX(-a + PI / 2);
      batch.add(copper, geo, p.toArray());
      for (let i = -2; i <= 2; i++) {
        const holeT = u + i * width * .33;
        const q = shape(holeT, a + side * .19).addScaledVector(normal(shape, holeT, a + side * .19), .077);
        bulb(batch, darkMetal, q.toArray(), [.013, .012, .013]);
      }
    }
  }
  for (let i = 0; i < 10; i++) {
    const t = .33 + i * .049 + random() * .019;
    const angle = (i % 2 ? -.17 : .13) * (1 + random() * .53);
    const patch = shape(t, angle);
    const reach = (.07 + random() * .08) * (1 + smoothstep(t, .28, .81) * .33);
    tooth(batch, ridge, patch.clone().add(new THREE.Vector3(0, -.027, 0)),
      patch.clone().add(new THREE.Vector3(Math.sin(angle) * .10, reach, -.038)),
      patch.clone().add(new THREE.Vector3(Math.sin(angle) * .17, reach * .91, -.11)), .029 + random() * .028);
  }
  for (let i = 0; i < 31; i++) {
    const t = lerp(.29, .48, random());
    const a = (i % 2 ? -1 : 1) * lerp(.59, 1.12, random());
    const normalAt = normal(shape, t, a);
    const p = shape(t, a).addScaledVector(normalAt, .014 + random() * .012);
    const radius = lerp(.002, .008, random());
    batch.add(stars, new THREE.IcosahedronGeometry(1), p.toArray(), [radius, radius, radius]);
  }
}

function shapeHead(head: THREE.Group, jaw: THREE.Group, keep: Keep, materials: ReturnType<typeof palette>, random: () => number) {
  const { fur, tufts, darkMetal, bone, flesh, scarTissue } = materials;
  const skull = sculpt(head, keep);
  const mandible = sculpt(jaw, keep);
  const shape = hull(HEAD, .010);
  skull.add(fur, skin(shape, headPaint, 72, 56));
  skull.add(tufts, coat(shape, headPaint, 510, .092, random, (t, a) => eyeRegion(t, a) > 1.12 && t < .68 &&
    (t < .33 || Math.cos(a) < .36 || (Math.cos(a) > .75 && t < .43))));
  for (const side of [-1, 1]) {
    for (const lip of [-1, 1]) {
      const points: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) {
        const u = i / 8;
        const t = (side > 0 ? .504 : .485) + u * .154;
        const a = side * (.72 + .22 * u + lip * (.062 + .035 * Math.sin(u * Math.PI)) + .029 * Math.sin(i * 1.85));
        points.push(shape(t, a).addScaledVector(normal(shape, t, a), .006).toArray());
      }
      skull.add(scarTissue, hose(points, lip > 0 ? .014 : .009, 16));
    }
    for (let i = 0; i < 4; i++) {
      const t = .44 + (random() - .5) * .14;
      const angle = side * (.60 + random() * .58);
      const pts: [number, number, number][] = [];
      for (let j = 0; j < 5; j++) {
        const u = t + j * .026;
        const a = angle + side * j * .081 + (random() - .5) * .15;
        pts.push(shape(u, a).addScaledVector(normal(shape, u, a), .004).toArray());
      }
      skull.add(scarTissue, hose(pts, .005 + random() * .006, 12));
    }
  }
  bulb(skull, darkMetal, [0, -.045, .759], [.13, .068, .064]);
  for (const side of [-1, 1]) {
    bulb(skull, darkMetal, [side * .056, -.052, .805], [.036, .02, .018], undefined, [0, 0, side * -.44]);
    bulb(skull, fur, [side * .353, .337, -.063], [.103, .073, .064], brown, [-.47, side * .38, side * -.47]);
    for (let i = 0; i < 5; i++) {
      const z = .515 + i * .044;
      const x = side * (.168 - i * .018);
      tooth(skull, bone, new THREE.Vector3(x, -.188, z), new THREE.Vector3(x, -.227, z + .006),
        new THREE.Vector3(x * .96, -.229 - random() * .05, z + .018), i === 1 ? .032 : .02);
      const jx = side * (.135 - i * .015);
      tooth(mandible, bone, new THREE.Vector3(jx, -.037, z - .246),
        new THREE.Vector3(jx, .014, z - .244), new THREE.Vector3(jx * .98, .036 + random() * .053, z - .257),
        i === 1 ? .029 : .018);
    }
  }
  const jawShape = hull([[.013, -.055, .01, .012], [.13, -.141, .192, .113], [.30, -.13, .196, .094],
    [.44, -.085, .14, .063], [.552, -.057, .008, .009]], .036);
  const jawPaint: Paint = (t, a, k) => furPaint(t, a, k).lerp(blood, .46 + .19 * Math.sin(15 * t - a));
  mandible.add(fur, skin(jawShape, jawPaint, 24, 28));
  mandible.add(tufts, coat(jawShape, jawPaint, 112, .105, random, (t, a) => t < .78 && Math.cos(a) < .27));
  bulb(mandible, flesh, [0, -.041, .28], [.126, .024, .235]);
  skull.finish();
  mandible.finish();
}

function furTexture(keep: Keep) {
  const size = 256;
  const random = randomGenerator(114);
  const columns = Array.from({ length: size }, () => random() * .46);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const spine = columns[(x + Math.floor(4 * Math.sin(y * TAU / size))) & (size - 1)];
      const grain = .13 * Math.sin(x * .19 + y * .37) * Math.sin(y * .09 - x * .71);
      const value = Math.round(255 * clamp(.22 + spine + grain + random() * .15, 0, 1));
      data.set([value, value, value, 255], i);
    }
  }
  const texture = keep(new THREE.DataTexture(data, size, size));
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function palette(keep: Keep) {
  return {
    fur: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: .045,
      bumpMap: furTexture(keep), bumpScale: .039 })),
    tufts: keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .91, side: THREE.DoubleSide })),
    bone: keep(new THREE.MeshStandardMaterial({ color: '#8d7865', roughness: .81, metalness: .03 })),
    ridge: keep(new THREE.MeshStandardMaterial({ color: '#4f3d35', roughness: .94 })),
    scarTissue: keep(new THREE.MeshStandardMaterial({ color: '#4e2828', roughness: .78 })),
    flesh: keep(new THREE.MeshStandardMaterial({ color: '#361a1d', roughness: .43, metalness: .065 })),
    copper: keep(new THREE.MeshStandardMaterial({ color: '#74432b', roughness: .61, metalness: .52 })),
    leather: keep(new THREE.MeshStandardMaterial({ color: '#37251f', roughness: .91, side: THREE.DoubleSide })),
    darkMetal: keep(new THREE.MeshStandardMaterial({ color: '#221918', roughness: .53, metalness: .14 })),
    stars: keep(new THREE.MeshBasicMaterial({ color: '#69577b' })),
  };
}

function createKeeperModel(keep: Keep) {
  const root = new THREE.Group();
  root.name = 'keeper';
  const body = new THREE.Group();
  body.name = 'keeper-torso';
  body.position.y = 1.35;
  root.add(body);
  const head = new THREE.Group();
  head.name = 'keeper-head';
  head.position.set(0, .25, .94);
  body.add(head);
  const jaw = new THREE.Group();
  jaw.name = 'keeper-jaw';
  jaw.position.set(0, -.18, .23);
  head.add(jaw);
  const mouth = new THREE.Object3D();
  mouth.name = 'keeper-mouth';
  mouth.position.set(0, -.015, .47);
  jaw.add(mouth);
  const materials = palette(keep);
  const random = randomGenerator(0x484558);
  const torso = sculpt(body, keep);
  dressBody(torso, hull(BODY, .024), materials, random);
  torso.finish();
  shapeHead(head, jaw, keep, materials, random);

  const keys = [
    { side: -1, front: true }, { side: 1, front: true },
    { side: -1, front: false }, { side: 1, front: false },
  ] as const;
  const legs = keys.map(({ side, front }) => {
    const upper = new THREE.Group();
    const lower = new THREE.Group();
    const paw = new THREE.Group();
    upper.name = front ? 'keeper-shoulder' : 'keeper-haunch';
    lower.name = front ? 'keeper-foreleg' : 'keeper-hock';
    paw.name = 'keeper-paw';
    upper.position.set(side * (front ? .55 : .48), front ? -.08 : -.16, front ? .66 : -.78);
    lower.position.set(0, front ? -.60 : -.54, front ? -.10 : .10);
    paw.position.set(0, front ? -.54 : -.52, front ? .11 : -.07);
    body.add(upper);
    upper.add(lower);
    lower.add(paw);
    shapeLeg(upper, lower, paw, side, front, keep, materials, random);
    return { upper, lower, paw, shoulder: upper, elbow: lower, side, front };
  });
  return { root, body, head, jaw, mouth, legs };
}

function shapeLeg(upper: THREE.Group, lower: THREE.Group, paw: THREE.Group, side: number, front: boolean,
  keep: Keep, materials: ReturnType<typeof palette>, random: () => number) {
  const { bone, fur, tufts, copper, darkMetal } = materials;
  const high = sculpt(upper, keep);
  const low = sculpt(lower, keep);
  const foot = sculpt(paw, keep);
  const thigh = hull([
    [front ? -.69 : -.65, front ? .10 : -.10, .008, .008], [-.57, front ? .10 : -.08, .16, .149],
    [-.35, front ? .057 : -.055, front ? .255 : .245, front ? .265 : .285],
    [-.06, 0, front ? .306 : .324, front ? .338 : .378],
    [front ? .27 : .20, .025, .008, .008],
  ], .028);
  const forearm = hull([
    [front ? -.542 : -.517, front ? -.11 : .07, .007, .009], [-.458, front ? -.091 : .078, front ? .143 : .099, front ? .13 : .10],
    [-.285, front ? -.055 : .077, front ? .17 : .122, front ? .149 : .132], [-.073, 0, front ? .215 : .164, .175],
    [.104, -.024, .007, .007],
  ], .035);
  const legPaint: Paint = (t, angle, variation) => furPaint(t, angle, variation)
    .lerp(blood, front ? (.20 + .14 * Math.cos(angle * 7 + t * 22)) * (1 - smoothstep(t, .2, .95)) : .09);
  for (const [batch, shape, count, length, cutoff] of [[high, thigh, 188, .099, .09], [low, forearm, 154, .073, .27]] as const) {
    const angles = [-PI / 2, 0, 0];
    batch.add(fur, skin(shape, legPaint, 29, 27), [0, 0, 0], [1, 1, 1], angles);
    batch.add(tufts, coat(shape, legPaint, count, length, random, (t) => t > cutoff), [0, 0, 0], [1, 1, 1], angles);
  }
  if (front && side > 0) {
    low.add(darkMetal, ring(.157, .025, 24).rotateX(PI / 2), [0, -.34, .072], [1.08, 1, 1]);
    low.add(copper, shell(.084, .10, .038, .015), [.173, -.34, .057], [1, 1, 1], [0, PI / 2, 0]);
    low.add(copper, hose([[.174, -.32, .04], [.221, -.27, .067], [.197, -.10, .106]], .018, 11));
  }
  const pad = front ? .184 : .15;
  bulb(foot, fur, [0, -.019, .10], [pad, .106, front ? .247 : .206], brown);
  bulb(foot, darkMetal, [0, -.093, .12], [pad * .71, .034, .133]);
  for (let i = 0; i < 4; i++) {
    const s = (i - 1.5) / 1.5;
    const x = s * pad * .74;
    const z = (front ? .235 : .194) - Math.abs(s) * .046;
    const c = brown.clone().lerp(blood, front ? .49 + random() * .30 : .26);
    bulb(foot, fur, [x, -.052, z], [pad * .29, .062, .105], c, [0, -s * .17, 0]);
    tooth(foot, bone, new THREE.Vector3(x, -.049, z + .071), new THREE.Vector3(x + s * .018, -.045, z + .141),
      new THREE.Vector3(x + s * .03, -.117, z + (front ? .194 : .159)), front ? .033 : .027);
  }
  high.finish();
  low.finish();
  foot.finish();
}

type KeeperMode = 'sleep' | 'listen' | 'search' | 'stalk' | 'coil' | 'lunge' | 'impact' | 'recover';

export const KEEPER_MAUL = { pin: 0.38, tears: [1.05, 1.94, 2.89], grip: 0.35, end: 4.28 } as const;

export type KeeperPose = {
  speed: number;
  alert: number;
  sniff: number;
  maul?: number;
  mode?: KeeperMode;
  phase?: number;
  turn?: number;
};

type KeeperLeg = {
  upper: THREE.Group;
  lower: THREE.Group;
  paw: THREE.Group;
  side: -1 | 1;
  front: boolean;
};

type KeeperRig = {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  legs: readonly KeeperLeg[];
};

function createKeeperAnimation({ root, body, head, jaw, legs }: KeeperRig) {
  const bodyBase = body.position.clone();
  const headBase = head.position.clone();
  const torso = body.children.filter(part => part instanceof THREE.Mesh).map(part => ({
    part,
    scale: part.scale.clone(),
  }));
  const feet = legs.map(leg => {
    const rest = bodyBase.clone().add(leg.upper.position).add(leg.lower.position).add(leg.paw.position);
    return {
      ...leg,
      rest,
      upperLength: leg.lower.position.length(),
      lowerLength: leg.paw.position.length(),
      upperBind: leg.lower.position.clone().normalize(),
      lowerBind: leg.paw.position.clone().normalize(),
      anchor: new THREE.Vector3(),
      toe: rest.clone(),
      planted: false,
    };
  });
  const inverseBody = new THREE.Quaternion();
  const inverseRoot = new THREE.Quaternion();
  const inverseUpper = new THREE.Quaternion();
  const toeRotation = new THREE.Quaternion();
  const desiredPaw = new THREE.Euler();
  const target = new THREE.Vector3();
  const pivot = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const knee = new THREE.Vector3();
  const lower = new THREE.Vector3();
  let time = 0;
  let breathPhase = 0;
  let stride = 0;
  let pace = 0;
  let sleep = 0;
  let coil = 0;
  let pounce = 0;
  let recoil = 0;

  return (dt: number, pose: KeeperPose): void => {
    const step = clamp(dt, 0, 0.08);
    const speed = Math.max(0, pose.speed);
    const alert = clamp(pose.alert, 0, 1);
    const sniff = clamp(pose.sniff, 0, 1);
    const turn = clamp(pose.turn ?? 0, -1, 1);
    const phase = clamp(pose.phase ?? 0, 0, 1);
    const mode = pose.mode ?? (pose.maul ? 'impact' : speed > 0.05 ? 'stalk' : alert > 0.05 ? 'listen' : 'sleep');
    const attack = pose.maul ?? -1;
    const impact = mode === 'impact';
    const strike = KEEPER_MAUL.tears.findIndex(at => attack >= at - 0.42 && attack < at + KEEPER_MAUL.grip);
    const fang = strike < 0 ? 0 : attack - KEEPER_MAUL.tears[strike];
    const swipe = strike < 0 ? 0 : Math.sin(Math.PI * smoothstep(fang, -0.42, 0.035));
    const bite = strike < 0 ? 0 : smoothstep(fang, -0.34, -0.13) * (1 - smoothstep(fang, -0.12, 0.045));
    const grip = strike < 0 ? 0 : smoothstep(fang, 0, 0.09) * (1 - smoothstep(fang, 0.25, KEEPER_MAUL.grip));
    const run = smoothstep(speed, 2.2, 5);
    const moving = (mode === 'stalk' || mode === 'search' || mode === 'lunge' || mode === 'recover') && speed > 0.055;
    time += step;
    pace = damp(pace, moving ? 1 : 0, 11, step);
    sleep = damp(sleep, Number(mode === 'sleep'), 4.4, step);
    coil = damp(coil, mode === 'coil' ? smoothstep(phase, 0, 0.85) : mode === 'lunge' ? (1 - phase) * 0.26 : 0, 15, step);
    pounce = damp(pounce, mode === 'lunge' ? Math.sin(phase * Math.PI) : 0, 22, step);
    recoil = damp(recoil, mode === 'impact' ? 1 - phase * 0.48 : mode === 'recover' ? 0.48 * (1 - phase) : 0, 17, step);

    breathPhase = (breathPhase + step * (mode === 'listen' ? 1.6 : 1.9)) % TAU;
    const breathing = Math.sin(breathPhase);
    const quiet = mode === 'listen' ? 0.24 : 1;
    for (const { part, scale } of torso) {
      const breath = breathing * quiet * (0.009 + sleep * 0.006);
      part.scale.set(scale.x * (1 + breath + coil * 0.014), scale.y * (1 + breath), scale.z);
    }
    const frequency = clamp(0.74 + speed * 0.35, 0.74, 3.1);
    stride = (stride + step * frequency * pace) % 1;
    const sway = Math.sin(stride * TAU);
    const rebound = Math.cos(stride * TAU * 2);
    body.position.set(
      bodyBase.x + sway * 0.036 * pace,
      bodyBase.y + breathing * 0.019 * quiet - sleep * 0.42 - coil * 0.27 + pounce * 0.2 -
        recoil * 0.17 + (rebound - 1) * 0.035 * pace - pace * lerp(0.075, 0.045, run),
      bodyBase.z - coil * 0.22 + pounce * 0.11 + recoil * 0.1,
    );
    body.rotation.set(
      -sleep * 0.055 - coil * 0.125 - pounce * 0.19 + recoil * 0.18 + rebound * 0.022 * pace + bite * 0.28,
      sway * 0.034 * pace,
      sway * 0.038 * pace + sleep * 0.042 - recoil * 0.04 * turn,
    );

    const alerted = mode === 'listen' || mode === 'coil';
    const headTurn = mode === 'impact' ? -turn * 0.13 : turn * (alerted ? 0.63 : 0.38);
    const seek = mode === 'search' ? Math.sin(time * 3.2) * 0.12 : 0;
    const listenTilt = mode === 'listen' ? 0.09 * (1 - smoothstep(phase, 0.05, 0.6)) : 0;
    head.position.copy(headBase);
    head.position.z += sniff * 0.041 + coil * 0.12;
    head.position.z += impact ? bite * 0.27 : 0;
    head.position.y -= sleep * 0.045 + recoil * 0.07 + bite * 0.31;
    head.rotation.x = damp(head.rotation.x, sleep * 0.3 + coil * 0.12 - alert * 0.1 -
      pounce * 0.13 + recoil * 0.22 + breathing * 0.013 * quiet - sniff * 0.11 + bite * 0.63 - grip * 0.32, impact ? 29 : 13, step);
    head.rotation.y = damp(head.rotation.y, headTurn + seek + sway * 0.029 * pace + Math.sin(attack * 35) * grip * 0.6, impact ? 38 : alerted ? 24 : 12, step);
    head.rotation.z = damp(head.rotation.z, -headTurn * 0.21 + listenTilt - sleep * 0.12, 13, step);
    jaw.rotation.x = damp(jaw.rotation.x, 0.025 + (breathing + 1) * 0.012 * quiet + sleep * 0.042 +
      (mode === 'coil' ? coil * 0.055 : 0) + pounce * 0.52 + bite * 0.66 + recoil * 0.05, impact ? 35 : 21, step);

    inverseRoot.copy(root.quaternion).invert();
    inverseBody.copy(body.quaternion).invert();
    for (const foot of feet) {
      const walkOffset = foot.front === (foot.side === -1) ? 0 : 0.5;
      const runOffset = (foot.front ? 0 : 0.47) + (foot.side === -1 ? 0 : 0.12);
      const cycle = (stride + lerp(walkOffset, runOffset, run)) % 1;
      const duty = lerp(0.68, 0.49, run);
      const stance = moving && cycle < duty;
      const swingPhase = clamp((cycle - duty) / (1 - duty), 0, 1);
      const lift = Math.sin(swingPhase * Math.PI);
      const travel = Math.min(speed / frequency * duty, lerp(0.59, 1.09, run));
      const fore = Number(foot.front);
      const stepZ = stance ? 0.35 - cycle / duty : lerp(-0.65, 0.35, smoothstep(swingPhase, 0, 1));

      target.copy(foot.rest);
      target.x += foot.side * (sleep * 0.17 + coil * 0.045 + recoil * 0.12);
      target.z += sleep * (foot.front ? 0.145 : -0.10) + coil * (fore * 0.07 + 0.12) +
        pounce * (foot.front ? 0.46 : -0.25) + recoil * (foot.front ? 0.19 : 0);
      target.y += pounce * (foot.front ? 0.19 : 0.1);
      if (foot.front && swipe > 0 && foot.side === (strike % 2 ? 1 : -1)) {
        target.z += swipe * 0.54;
        target.y += swipe * 0.46;
        target.x -= foot.side * swipe * 0.27;
      }

      if (stance && pounce < 0.46) {
        if (!foot.planted) {
          foot.anchor.copy(foot.toe).applyQuaternion(root.quaternion).add(root.position);
          foot.anchor.y = root.position.y + foot.rest.y;
          foot.planted = true;
        }
        foot.toe.copy(foot.anchor).sub(root.position).applyQuaternion(inverseRoot);
        if (Math.abs(foot.toe.z - foot.rest.z) > travel * 0.58 + 0.095 ||
            Math.abs(foot.toe.x - foot.rest.x) > 0.28) {
          foot.toe.copy(target);
          foot.toe.z += travel * stepZ;
          foot.toe.y = foot.rest.y;
        }
        pivot.copy(foot.upper.position).applyQuaternion(body.quaternion).add(body.position);
        const flatReach = Math.sqrt(Math.max(0, (foot.upperLength + foot.lowerLength - 0.004) ** 2 -
          (pivot.y - foot.toe.y) ** 2));
        const dx = foot.toe.x - pivot.x;
        const dz = foot.toe.z - pivot.z;
        const distance = Math.hypot(dx, dz);
        if (distance > flatReach) {
          foot.toe.x = pivot.x + dx * flatReach / distance;
          foot.toe.z = pivot.z + dz * flatReach / distance;
        }
        foot.anchor.copy(foot.toe).applyQuaternion(root.quaternion).add(root.position);
      } else {
        foot.planted = false;
        target.z += travel * stepZ * pace;
        target.y += lift * pace * lerp(0.14, 0.23, run);
        const settle = 1 - Math.exp(-(moving ? 32 : 17) * step);
        foot.toe.lerp(target, settle);
      }

      target.copy(foot.toe).sub(body.position).applyQuaternion(inverseBody).sub(foot.upper.position);
      const reach = clamp(target.length(), Math.abs(foot.upperLength - foot.lowerLength) + 0.001,
        foot.upperLength + foot.lowerLength - 0.003);
      direction.copy(target).normalize();
      bend.set(0, 0, foot.front ? -1 : 1).addScaledVector(direction, -direction.z * (foot.front ? -1 : 1));
      bend.normalize();
      const projection = (foot.upperLength ** 2 - foot.lowerLength ** 2 + reach ** 2) / (2 * reach);
      const height = Math.sqrt(Math.max(0, foot.upperLength ** 2 - projection ** 2));
      knee.copy(direction).multiplyScalar(projection).addScaledVector(bend, height);
      foot.upper.quaternion.setFromUnitVectors(foot.upperBind, bend.copy(knee).normalize());
      inverseUpper.copy(foot.upper.quaternion).invert();
      lower.copy(direction).multiplyScalar(reach).sub(knee).applyQuaternion(inverseUpper).normalize();
      foot.lower.quaternion.setFromUnitVectors(foot.lowerBind, lower);
      desiredPaw.set((stance ? 0 : lift * pace * 0.22) + pounce * (foot.front ? -0.2 : 0.24),
        foot.side * (sleep * 0.12 + recoil * 0.11), 0);
      toeRotation.setFromEuler(desiredPaw);
      foot.paw.quaternion.copy(body.quaternion).multiply(foot.upper.quaternion).multiply(foot.lower.quaternion)
        .invert().multiply(toeRotation);
    }
  };
}

export function createKeeper(keep: Keep) {
  const model = createKeeperModel(keep);
  return { ...model, update: createKeeperAnimation(model) };
}
