import { matchesAction } from '../Core/Bindings';
import * as THREE from 'three';
import { type RoomState, CONFIG, reachable, ROOM_DEFS, driftPlate, game, saveGame } from '../Core/World';
import { beacon, doorOpening, ZONE, setZone, PLATE_W, PLATE_H, PLATE_LIFT, drawDoorPlate, type RoomPlayerState, type RoomModule, type RoomRuntime } from './RoomKit';

const SHIFTS = [[1, -1, 0, 2], [2, 1, -1, 0], [-1, 2, 1, 0]];
export const PURPLE = '#a36bff';
export const GREEN = '#7dffb0';

export function panel(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = Math.round((384 * height) / width);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(width, height);
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.raycast = () => {};
  const rear = new THREE.Mesh(geo, mat);
  rear.rotation.y = Math.PI;
  rear.raycast = () => {};
  mesh.add(rear);
  let last = '';
  const draw = (text: string, color: string, name?: string) => {
    const g = canvas.getContext('2d');
    if (!g || last === text + color + name) return;
    last = text + color + name;
    const { width: w, height: h } = canvas;
    const fill = color === GREEN ? '#0d2a1e' : '#22103a';
    if (name !== undefined) drawDoorPlate(g, text, name, color, fill);
    else {
      g.fillStyle = fill;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = color;
      g.lineWidth = 8;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.font = `bold ${Math.round(h * 0.56)}px Segoe UI`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = color;
      g.fillText(text, w / 2, h / 2 + 2);
    }
    map.needsUpdate = true;
  };
  return { mesh, draw, dispose: () => { geo.dispose(); mat.dispose(); map.dispose(); } };
}

export function createAnchors(room: RoomState, solved: boolean[]) {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.6, metalness: 0.4, flatShading: true });
  const post = new THREE.CylinderGeometry(0.22, 0.4, 1.1, 6);
  const gem = new THREE.OctahedronGeometry(0.17);
  const panels: ReturnType<typeof panel>[] = [];

  const dials = [0, 1, 2].map((i) => {
    const a = room.edgeAngles[0] + Math.PI / 2 + (i * 2 * Math.PI) / 3;
    const x = Math.cos(a) * 6.2;
    const z = Math.sin(a) * 6.2;
    const doors = [0, 1, 2, 3, 4, 5].filter((e) => Math.abs(Math.cos(room.edgeAngles[e] - a)) < 0.1);
    const body = new THREE.Mesh(post, stone);
    body.position.set(x, 0.55, z);
    const core = new THREE.Mesh(gem, new THREE.MeshBasicMaterial({ color: PURPLE }));
    core.position.set(x, 1.98, z);
    const screen = panel(1.4, 0.55);
    screen.mesh.position.set(x, 1.48, z);
    screen.mesh.rotation.y = -Math.PI / 2 - a;
    group.add(body, core, screen.mesh);
    panels.push(screen);
    const dial = {
      x, z, doors, core,
      solved: solved[i],
      choice: 0,
      number: (edge: number) => {
        const shift = dial.solved ? 0 : SHIFTS[i][dial.choice];
        return ((room.neighbors[edge] ?? 0) + shift + 37) % 37;
      },
      next: () => {
        dial.choice = (dial.choice + 1) % 4;
        dial.solved = SHIFTS[i][dial.choice] === 0;
      },
      show: () => {
        const color = dial.solved ? GREEN : PURPLE;
        screen.draw(doors.map((e) => dial.number(e)).join('  ·  '), color);
        core.material.color.set(color);
      },
    };
    dial.show();
    return dial;
  });

  return {
    group,
    dials,
    update: (time: number) => dials.forEach(({ core }, i) => {
      core.rotation.y = time * 1.4 + i;
      core.position.y = 1.98 + Math.sin(time * 2 + i * 2) * 0.05;
    }),
    dispose: () => {
      panels.forEach((p) => p.dispose());
      dials.forEach((d) => d.core.material.dispose());
      stone.dispose(); post.dispose(); gem.dispose();
    },
  };
}

type Dial = ReturnType<typeof createAnchors>['dials'][number];

export function createDoorLinks(room: RoomState, apothem: number, dials: Dial[]) {
  const group = new THREE.Group();
  const { inner: width, clear, top } = doorOpening(apothem * 2 / Math.sqrt(3));
  const sill = 0.02;
  const height = clear - sill;
  const portalGeo = new THREE.PlaneGeometry(width, height);
  const veinGeo = new THREE.BoxGeometry(1, 0.012, 0.08);
  const portalMat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float time; varying vec2 vUv;
      void main(){
        vec2 p = (vUv - 0.5) * vec2(2.0, 2.3);
        float r = length(p);
        float arm = 0.5 + 0.5 * sin(atan(p.y, p.x) * 5.0 + r * 11.0 - time * 4.0);
        vec3 c = mix(vec3(0.08, 0.01, 0.2), vec3(0.62, 0.3, 1.0), pow(arm, 3.0));
        c += vec3(0.85, 0.7, 1.0) * exp(-r * r * 9.0) * 0.6;
        float edge = smoothstep(0.0, 0.08, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
        gl_FragColor = vec4(c, 0.93 * edge);
      }`,
  });
  const veinMats: THREE.MeshBasicMaterial[] = [];

  const links = dials.flatMap((dial) => dial.doors.map((edge) => {
    const angle = room.edgeAngles[edge];
    const door = new THREE.Group();
    door.rotation.y = -angle;
    group.add(door);

    const sign = panel(PLATE_W, PLATE_H);
    sign.mesh.position.set(apothem - CONFIG.world.wallThickness * 0.65 - 0.05, top + PLATE_LIFT, 0);
    sign.mesh.rotation.y = -Math.PI / 2;
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(apothem, sill + height / 2, 0);
    portal.rotation.y = -Math.PI / 2;
    door.add(sign.mesh, portal);

    const from = new THREE.Vector3(dial.x, 0.02, dial.z);
    const to = new THREE.Vector3(Math.cos(angle) * (apothem - 0.3), 0.02, Math.sin(angle) * (apothem - 0.3));
    const mat = new THREE.MeshBasicMaterial({ color: PURPLE, transparent: true, opacity: 0.2, depthWrite: false });
    veinMats.push(mat);
    const vein = new THREE.Mesh(veinGeo, mat);
    vein.position.copy(from).add(to).multiplyScalar(0.5);
    vein.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
    vein.scale.x = from.distanceTo(to);
    group.add(vein);

    return { dial, edge, angle, sign, portal, mat, seed: edge * 1.7, before: Infinity };
  }));
  group.traverse((o) => { o.raycast = () => {}; });

  const stable = (dial: Dial, _edge: number) => dial.solved;
  const wrong = [...reachable(room.id, [])].filter(
    (id) => ![room.id, 0, 13, 23, ...room.neighbors].includes(id),
  );

  return {
    group,
    update: (time: number, shot: boolean) => {
      portalMat.uniforms.time.value = time;
      links.forEach(({ dial, edge, sign, portal, mat, seed }) => {
        const tick = Math.floor(time * 6 + seed);
        const locker = shot && room.neighbors[edge] === 17;
        const settled = locker || stable(dial, edge);
        const n = locker ? 17 : settled ? dial.number(edge) : driftPlate(tick, edge * 5);
        portal.visible = !settled;
        sign.draw(String(n), settled ? GREEN : PURPLE, ROOM_DEFS[n]?.label ?? '');
        mat.color.set(settled ? GREEN : PURPLE);
        mat.opacity = settled ? 0.8 : 0.15 + 0.15 * Math.sin(time * 5 + seed);
      });
    },
    crossed: (x: number, z: number, inside: boolean): number | null => {
      let target: number | null = null;
      for (const link of links) {
        const along = x * Math.cos(link.angle) + z * Math.sin(link.angle);
        const side = Math.abs(z * Math.cos(link.angle) - x * Math.sin(link.angle));
        const edge = apothem - 0.4;
        if (!stable(link.dial, link.edge) && side < width / 2 && link.before < edge && along >= edge) {
          target = wrong[Math.floor(Math.random() * wrong.length)] ?? null;
        }
        link.before = inside ? along : Infinity;
      }
      return target;
    },
    dispose: () => {
      links.forEach((l) => l.sign.dispose());
      veinMats.forEach((m) => m.dispose());
      portalGeo.dispose(); veinGeo.dispose(); portalMat.dispose();
    },
  };
}

export const FIELD = 3.4;
const PERIOD = 7;
const TRAVEL = 2.8;

export function createDriftFx(room: RoomState, radius: number, wallHeight: number) {
  const group = new THREE.Group();
  group.name = 'room-6-drift';
  group.position.set(room.center.x, 0, room.center.z);
  const apothem = (radius * Math.sqrt(3)) / 2;
  const corner = room.edgeAngles[0] + Math.PI / 6;
  const trash: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (trash.push(x), x);

  const add = <T extends THREE.Object3D>(o: T) => {
    o.raycast = () => {};
    group.add(o);
    return o;
  };
  const glow = (opacity: number, color = PURPLE) => keep(new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }));

  const veil = (height: number) => {
    const mat = keep(new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform float power; varying vec2 vUv;
        void main(){
          float row = floor(vUv.y * 28.0);
          float tear = step(0.86, fract(sin(row * 91.7 + floor(time * 9.0)) * 437.5));
          float x = vUv.x * 6.2832 * 6.0 + tear * 2.5;
          float flow = pow(0.5 + 0.5 * sin(x + sin(vUv.y * 9.0 - time * 2.4) * 2.0), 8.0);
          float band = pow(0.5 + 0.5 * sin(vUv.y * 38.0 - time * 5.0), 12.0);
          float fade = pow(1.0 - vUv.y, 1.3);
          float a = (0.08 + flow * 0.35 + band * 0.25 + tear * 0.18) * fade * power;
          gl_FragColor = vec4(mix(vec3(0.42, 0.12, 0.9), vec3(0.85, 0.7, 1.0), flow * band), a);
        }`,
    }));
    const geo = keep(new THREE.CylinderGeometry(1, 1, height, 6, 1, true));
    const mesh = add(new THREE.Mesh(geo, mat));
    mesh.position.y = height / 2;
    mesh.rotation.y = Math.PI / 2 - corner;
    return { mesh, mat };
  };
  const field = veil(wallHeight - 0.4);
  field.mesh.scale.set(FIELD, 1, FIELD);
  const wave = veil(2.8);

  const hexLine = (inner: number, outer: number, y: number, opacity: number) => {
    const geo = keep(new THREE.RingGeometry(inner, outer, 6).rotateX(-Math.PI / 2));
    const mat = glow(opacity);
    const mesh = add(new THREE.Mesh(geo, mat));
    mesh.position.y = y;
    mesh.rotation.y = -corner;
    return { mesh, mat };
  };
  const rings = [0.35, 0.65, 1].map((s) => hexLine(FIELD * s - 0.06, FIELD * s, 0.02 + s * 0.002, 0.7));
  const front = hexLine(0.95, 1, 0.035, 0);
  const rim = hexLine((apothem - 0.45) * 1.1547, (apothem - 0.3) * 1.1547, 0.025, 0.15);

  const segments: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const segment = (a: THREE.Vector3, b: THREE.Vector3, width: number) => {
    dummy.position.copy(a).add(b).multiplyScalar(0.5);
    dummy.lookAt(dummy.position.clone().add(b).sub(a));
    dummy.scale.set(width, width * 0.4, a.distanceTo(b));
    dummy.updateMatrix();
    segments.push(dummy.matrix.clone());
  };
  const jitter = (n: number) => (Math.random() - 0.5) * n;
  for (let i = 0; i < 6; i++) {
    const a = corner + (i * Math.PI) / 3;
    let prev = new THREE.Vector3(Math.cos(a) * FIELD, 0.015, Math.sin(a) * FIELD);
    for (let d = FIELD + 1; d < radius - 0.8; d += 1) {
      const bend = a + jitter(0.9) / d;
      const next = new THREE.Vector3(Math.cos(bend) * d, 0.015, Math.sin(bend) * d);
      segment(prev, next, 0.11 * (1 - d / radius) + 0.02);
      if (Math.random() < 0.5) segment(next, next.clone().add(new THREE.Vector3(jitter(2), 0, jitter(2))), 0.025);
      prev = next;
    }
    const wall = radius - 0.45;
    let up = new THREE.Vector3(Math.cos(a) * wall, 0, Math.sin(a) * wall);
    for (let y = 0.6; y < wallHeight - 0.3; y += 0.6) {
      const off = jitter(0.5);
      const next = new THREE.Vector3(Math.cos(a) * wall - Math.sin(a) * off, y, Math.sin(a) * wall + Math.cos(a) * off);
      segment(up, next, 0.07);
      up = next;
    }
  }
  const crackMat = glow(0.7);
  const cracks = add(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1, 1, 1)), crackMat, segments.length));
  segments.forEach((m, i) => cracks.setMatrixAt(i, m));
  trash.push(cracks);

  const stone = keep(new THREE.MeshStandardMaterial({ color: '#2b2438', roughness: 0.85, flatShading: true }));
  const edge = keep(new THREE.LineBasicMaterial({ color: PURPLE }));
  const rock = keep(new THREE.TetrahedronGeometry(0.42));
  const beam = keep(new THREE.BoxGeometry(0.16, 1.5, 0.16));
  const rockEdge = keep(new THREE.EdgesGeometry(rock));
  const beamEdge = keep(new THREE.EdgesGeometry(beam));
  const debris = Array.from({ length: 30 }, (_, i) => {
    const frame = i < 6;
    const piece = add(new THREE.Mesh(frame ? beam : rock, stone));
    piece.add(new THREE.LineSegments(frame ? beamEdge : rockEdge, edge));
    const a = (i / 30) * Math.PI * 2 * 7;
    const r = FIELD + 0.8 + Math.random() * (apothem - FIELD - 2);
    piece.scale.setScalar(frame ? 1 : 0.35 + Math.random() * 0.8);
    return { piece, a, r, y: 3 + Math.random() * (wallHeight - 3.8), seed: Math.random() * 10 };
  });

  const clock = add(new THREE.Group());
  clock.position.y = wallHeight - 1.1;
  const gears = [1.1, 1.6, 2.1].map((r, i) => {
    const ring = new THREE.Mesh(keep(new THREE.TorusGeometry(r, 0.035, 6, 48, Math.PI * (1.85 - i * 0.3))), glow(0.8));
    clock.add(ring);
    return ring;
  });
  const hands = [0.9, 1.5].map((len) => {
    const geo = keep(new THREE.BoxGeometry(len, 0.04, 0.07).translate(len / 2, 0, 0));
    const hand = new THREE.Mesh(geo, glow(0.9, '#e6d6ff'));
    clock.add(hand);
    return hand;
  });

  const COUNT = 1600;
  const seeds = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT * 3; i++) seeds[i] = Math.random();
  const moteGeo = keep(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const moteMat = keep(new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, radius: { value: apothem }, chaos: { value: 1 }, top: { value: wallHeight - 0.5 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float time; uniform float radius; uniform float chaos; uniform float top; varying float vGlow;
      void main(){
        float a = position.x * 6.2832 + time * (0.12 + position.z * 0.25);
        float r = sqrt(position.z) * radius * 0.92 + sin(time * 2.0 + position.y * 40.0) * chaos * 0.25;
        float y = fract(position.y + time * (0.02 + 0.05 * position.x)) * top;
        vec4 mv = modelViewMatrix * vec4(cos(a) * r, y, sin(a) * r, 1.0);
        vGlow = 0.55 + 0.45 * sin(time * 4.0 + position.x * 90.0);
        gl_PointSize = (18.0 + 40.0 * position.y * position.y) / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vGlow;
      void main(){
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-d * d * 5.0) * (1.0 - smoothstep(0.8, 1.0, d));
        gl_FragColor = vec4(mix(vec3(0.5, 0.2, 1.0), vec3(1.0, 0.9, 1.0), a * vGlow), a * vGlow);
      }`,
  }));
  add(new THREE.Points(moteGeo, moteMat)).frustumCulled = false;

  const orb = add(new THREE.Group());
  orb.name = 'drift-pocket';
  const hexGeo = keep(new THREE.CircleGeometry(0.1, 6));
  const shellDots = keep(new THREE.IcosahedronGeometry(1, 3)).attributes.position;
  const spots = new Map<string, THREE.Vector3>();
  for (let i = 0; i < shellDots.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(shellDots, i);
    spots.set(v.toArray().map((n) => n.toFixed(3)).join(), v);
  }
  const shells = [1, 0.62].map((size, k) => {
    const mesh = new THREE.InstancedMesh(hexGeo, glow(k ? 0.45 : 0.75, k ? '#e6d6ff' : PURPLE), spots.size);
    const d = new THREE.Object3D();
    [...spots.values()].forEach((v, i) => {
      d.position.copy(v).multiplyScalar(size);
      d.lookAt(d.position.clone().multiplyScalar(2));
      d.scale.setScalar(size * (1.15 + 0.25 * Math.sin(i * 7.3)));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
    });
    mesh.raycast = () => {};
    orb.add(mesh);
    trash.push(mesh);
    return mesh;
  });
  const heart = new THREE.Mesh(keep(new THREE.IcosahedronGeometry(0.32, 1)), glow(0.55));
  heart.raycast = () => {};
  orb.add(heart);

  setZone(ZONE.drift, room.center.x, room.center.z, apothem, 0.6, '#160a26', 0.057);

  let time = 0;
  let surging = false;
  const RADII = [apothem, 6.2, FIELD, 0.05];
  let reach = -1;

  return {
    group,
    apothem,
    update: (dt: number, player: RoomPlayerState, stage: number): void => {
      time += dt;
      const calm = stage === 3;
      reach = reach < 0 ? RADII[stage] : THREE.MathUtils.damp(reach, RADII[stage], 1.2, dt);
      const chaos = THREE.MathUtils.clamp((reach - 0.05) / (apothem - 0.05), 0, 1);
      const inside = player.roomId === room.id;
      if (inside && !calm) {
        const x = player.position.x - room.center.x;
        const z = player.position.z - room.center.z;
        let dist = 0;
        for (const a of room.edgeAngles) dist = Math.max(dist, x * Math.cos(a) + z * Math.sin(a));
        const edge = THREE.MathUtils.smoothstep(apothem - dist, 0.4, 2.8);
        const fieldLift = THREE.MathUtils.smoothstep(reach - dist, -0.8, 0.8);
        const phase = time % PERIOD - PERIOD + TRAVEL;
        const surge = THREE.MathUtils.smoothstep(phase, -1.2, 0.2);
        const height = Math.max(0, wallHeight - CONFIG.player.height - 0.48);
        const drift = 0.56 + 0.1 * Math.sin(time * 1.24) + 0.05 * Math.sin(time * 0.77);
        player.levitate(height * drift * edge * Math.max(fieldLift, surge));
      }
      field.mesh.scale.set(reach * 1.1547, 1, reach * 1.1547);
      field.mesh.visible = !calm;
      moteMat.uniforms.time.value = time;
      moteMat.uniforms.radius.value = calm ? 1.6 : reach;
      moteMat.uniforms.chaos.value = chaos;
      setZone(ZONE.drift, room.center.x, room.center.z, apothem, 0.6, '#160a26', 0.012 + 0.045 * chaos);
      orb.visible = calm && reach < 1.5;
      orb.position.y = 2.3 + Math.sin(time * 0.9) * 0.18;
      orb.scale.setScalar(THREE.MathUtils.clamp(1.5 - reach, 0.01, 1.1));
      shells[0].rotation.set(time * 0.13, time * 0.3, 0);
      shells[1].rotation.set(-time * 0.4, -time * 0.22, time * 0.17);
      heart.scale.setScalar(1 + 0.15 * Math.sin(time * 2.4));

      const t = time % PERIOD;
      const start = PERIOD - TRAVEL;
      const p = calm ? 0 : Math.max(0, (t - start) / TRAVEL);
      const warn = THREE.MathUtils.clamp(t - (start - 1.2), 0, 1) * (1 - p) * (calm ? 0 : 1);
      const size = Math.max(0.05, apothem * (1 - p * p)) * 1.1547;
      const strength = p > 0 ? Math.sin(Math.min(1, p * 1.15) * Math.PI) : 0;
      wave.mesh.visible = front.mesh.visible = p > 0;
      wave.mesh.scale.set(size, 1, size);
      front.mesh.scale.set(size, 1, size);
      wave.mat.uniforms.power.value = strength * 1.6;
      front.mat.opacity = strength;
      rim.mat.opacity = 0.15 + warn * 0.75 * (0.6 + 0.4 * Math.sin(time * 38));
      if (p > 0 && !surging && inside) player.device('spark', 0.35);
      surging = p > 0;

      const hit = p > 0.75 ? Math.sin(((p - 0.75) / 0.25) * Math.PI) : 0;
      field.mat.uniforms.time.value = wave.mat.uniforms.time.value = time;
      field.mat.uniforms.power.value = 0.55 + chaos * 0.7 + hit;
      crackMat.opacity = 0.12 + chaos * (0.55 + 0.2 * Math.sin(time * 1.7)) + strength * 0.3;
      rings.forEach((ring, i) => {
        ring.mesh.scale.setScalar(Math.max(0.3, reach / FIELD));
        ring.mat.opacity = 0.35 + 0.35 * Math.sin(time * 3 - i * 1.4) + hit * 0.4;
      });

      const stutter = calm ? time : Math.floor(time * 8) / 8 - (time % 5 > 4.4 ? (time % 5 - 4.4) * 3 : 0);
      for (const d of debris) {
        const local = d.seed > 5 ? stutter : time;
        const a = d.a + local * 0.04;
        const shake = (strength * 0.18 + chaos * chaos * 0.09) * Math.sin(time * 47 + d.seed);
        d.piece.position.set(
          Math.cos(a) * d.r + shake,
          d.y + Math.sin(local * 0.8 + d.seed) * 0.25,
          Math.sin(a) * d.r - shake,
        );
        d.piece.rotation.set(d.seed + local * 0.3, local * 0.2, d.seed * 2);
      }
      gears.forEach((ring, i) => {
        ring.rotation.set(Math.PI / 2 + Math.sin(time * 0.5 + i * 2) * 0.35, 0, stutter * (i % 2 ? -0.7 : 0.5));
      });
      hands[0].rotation.y = stutter * 0.6;
      hands[1].rotation.y = Math.floor(stutter * 3) * 0.52;
    },
    dispose: () => trash.forEach((x) => x.dispose()),
  };
}

const REACH = 1.6;

function build(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const fx = createDriftFx(room, radius, wallHeight);
  if (game.driftSolved) game.driftNodes = [true, true, true];
  const anchors = createAnchors(room, game.driftNodes);
  const doors = createDoorLinks(room, fx.apothem, anchors.dials);
  fx.group.add(anchors.group, doors.group);
  const solvedCount = () => anchors.dials.filter((d) => d.solved).length;

  let player: RoomPlayerState | null = null;
  let time = 0;

  const nearest = () => {
    if (!player || player.roomId !== room.id) return null;
    const x = player.position.x - room.center.x;
    const z = player.position.z - room.center.z;
    return anchors.dials.find((d) => !d.solved && Math.hypot(x - d.x, z - d.z) < REACH) ?? null;
  };

  const onKey = (e: KeyboardEvent) => {
    const dial = matchesAction(e, 'interact') && !e.repeat ? nearest() : null;
    if (!dial || !player) return;
    dial.next();
    dial.show();
    player.act('press');
    player.device('lever', 0.7);
    if (!dial.solved) return;
    game.driftNodes = anchors.dials.map((d) => d.solved);
    game.driftSolved = solvedCount() === 3;
    player.cue('solve', 0.85 + solvedCount() * 0.12);
    if (game.driftSolved) player.device('reveal', 1);
    saveGame();
  };
  window.addEventListener('keydown', onKey);

  const marks = anchors.dials.map((d) => beacon(fx.group, d.x, 1.7, d.z));

  return {
    group: fx.group,
    obstacles: anchors.dials.map((d) => ({
      x: room.center.x + d.x, z: room.center.z + d.z, w: 0.6, d: 0.6, y0: 0, y1: 1.1,
    })),
    prompt: () => {
      const dial = nearest();
      return dial && {
        title: 'Sapma kaidesini ayarla',
        at: new THREE.Vector3(room.center.x + dial.x, 2.1, room.center.z + dial.z),
        ready: true,
      };
    },
    update: (dt, _uv, state) => {
      player = state;
      time += dt;
      const stage = solvedCount();
      fx.update(dt, state, stage);
      anchors.update(time);
      anchors.dials.forEach((d, i) => marks[i](dt, state.roomId === room.id && !d.solved && state.previewTime === undefined));
      doors.update(time, state.previewTime !== undefined);
      const x = state.position.x - room.center.x;
      const z = state.position.z - room.center.z;
      const inside = state.roomId === room.id;
      state.anomaly(stage, inside ? 1 : Math.max(0, 0.5 - (Math.hypot(x, z) - fx.apothem) / 8));
      const target = doors.crossed(x, z, inside);
      if (target !== null) {
        state.device('spark', 1);
        state.teleport(target);
        return;
      }
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      fx.dispose();
      anchors.dispose();
      doors.dispose();
    },
  };
}

export const room06: RoomModule = { id: 6, build };
