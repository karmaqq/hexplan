import * as THREE from 'three';
import { CONFIG, type RoomState } from '../core/world';
import { ZONE, setZone } from '../world/zones';
import type { RoomModule, RoomRuntime } from './types';

const TRAIL_STEPS = 9;
const REVEAL_START = 3;
const REVEAL_END = 7;

function buildRoom03Dust(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-3-dust';
  group.position.set(room.center.x, 0, room.center.z);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const apothem = (radius * Math.sqrt(3)) / 2;

  const dot = document.createElement('canvas');
  dot.width = dot.height = 64;
  const dctx = dot.getContext('2d');
  if (dctx) {
    const grad = dctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    dctx.fillStyle = grad;
    dctx.fillRect(0, 0, 64, 64);
  }
  const dotTex = new THREE.CanvasTexture(dot);

  const normals = room.edgeAngles.map((a) => [Math.cos(a), Math.sin(a)] as const);
  const limit = apothem - CONFIG.world.wallThickness / 2 - 0.05;
  const keepInside = (p: Float32Array, k: number) => {
    for (const [nx, nz] of normals) {
      const over = p[k] * nx + p[k + 2] * nz - limit;
      if (over > 0) {
        p[k] -= nx * over;
        p[k + 2] -= nz * over;
      }
    }
  };

  const makeCloud = (count: number, size: number, rest: number, air: number, maxH: number) => {
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const color = new Float32Array(count * 4);
    const act = new Float32Array(count);
    const seed = new Float32Array(count);
    const top = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let x = 0;
      let z = 0;
      do {
        x = (Math.random() * 2 - 1) * radius;
        z = (Math.random() * 2 - 1) * radius;
      } while (normals.some(([nx, nz]) => x * nx + z * nz > limit));
      pos.set([x, 0.03, z], i * 3);
      color.set([0.72, 0.6, 0.43, rest], i * 4);
      seed[i] = Math.random();
      top[i] = 0.15 + Math.random() * maxH;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(color, 4));
    const mat = new THREE.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, depthWrite: false });
    geometries.push(geo);
    materials.push(mat);
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    group.add(points);
    return { count, pos, vel, color, act, seed, top, geo, rest, air };
  };
  const clouds = [makeCloud(9000, 0.08, 0.55, 0.9, 3.4), makeCloud(1400, 1.7, 0, 0.3, 3)];
  const plumeMat = new THREE.PointsMaterial({
    color: '#b89a6c', size: 1.5, map: dotTex, transparent: true, opacity: 0, depthWrite: false,
  });
  materials.push(plumeMat);
  const plumes = room.edgeAngles.flatMap((angle, i) => {
    if (room.edges[i] === 'closed' || room.neighbors[i] === 11 || room.neighbors[i] === null) return [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(90 * 3), 3));
    geometries.push(geo);
    const points = new THREE.Points(geo, plumeMat);
    points.frustumCulled = false;
    group.add(points);
    const motes = Array.from({ length: 90 }, () => ({ d: Math.random(), side: Math.random() - 0.5, h: Math.random() }));
    return [{ geo, motes, cos: Math.cos(angle), sin: Math.sin(angle) }];
  });

  const locked = room.neighbors.indexOf(11);
  const trail: THREE.MeshBasicMaterial[] = [];
  if (locked >= 0) {
    const angle = room.edgeAngles[locked];
    const from = 1;
    const span = (apothem - 0.6 - from) / TRAIL_STEPS;
    const dashGeo = new THREE.BoxGeometry(span * 0.55, 0.01, 0.07);
    geometries.push(dashGeo);
    for (let i = 0; i < TRAIL_STEPS; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#ff8a80', transparent: true, opacity: 0, depthWrite: false });
      const dash = new THREE.Mesh(dashGeo, mat);
      const d = from + span * (i + 0.5);
      dash.position.set(Math.cos(angle) * d, 0.022, Math.sin(angle) * d);
      dash.rotation.y = -angle;
      materials.push(mat);
      trail.push(mat);
      group.add(dash);
    }
  }

  let still = 0;
  let elapsed = 0;
  let haze = 0;
  let storm = 0;
  let calm = 0;
  const last = new THREE.Vector3();
  let hasLast = false;

  return {
    group,
    obstacles: [],
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'Toz Odası',
      focalOffset: [0, 0.05, 0],
      focalYaw: 0,
      interactRadius: 0,
      decisionKey: 'quiet_pass',
    },
    update: (dt, _uv, player) => {
      elapsed += dt;
      const inside = player.roomId === room.id;

      const px = player.position.x - room.center.x;
      const py = player.position.y;
      const pz = player.position.z - room.center.z;
      let vx = hasLast ? (px - last.x) / Math.max(dt, 0.001) : 0;
      let vz = hasLast ? (pz - last.z) / Math.max(dt, 0.001) : 0;
      if (Math.hypot(vx, vz) > 20) vx = vz = 0;
      last.set(px, py, pz);
      hasLast = true;
      const speed = Math.hypot(vx, vz);

      const crouch = player.noise === 1;
      let move = inside ? Math.min(1.4, speed / 4.4) * (crouch ? 0.35 : 1) : 0;
      if (inside && player.impact) move = 2.5;
      const moving = move > 0.05;
      calm = moving ? 0 : calm + dt;
      const settling = calm > 0.4;
      if (moving) storm = Math.min(crouch ? Math.max(storm, 0.4) : 1, storm + move * dt * 0.3);
      else if (settling) storm = Math.max(0, storm - dt * (inside ? 0.11 : 0.06));

      const spread = 1.6 + storm * storm * radius * 1.4;
      const drag = Math.exp(-1.6 * dt);
      for (const cloud of clouds) {
        const { pos, vel, color, act, seed, top } = cloud;
        for (let i = 0; i < cloud.count; i++) {
          const k = i * 3;
          const dx = pos[k] - px;
          const dz = pos[k + 2] - pz;
          const d2 = dx * dx + dz * dz;
          if (moving) {
            act[i] = Math.min(1, act[i] + move * Math.exp(-d2 / (spread * spread)) * (0.5 + seed[i]) * dt * 1.8);
            if (d2 < 4) {
              const near = (1 - d2 / 4) * move * dt * 5;
              const d = Math.sqrt(d2) + 0.2;
              vel[k] += ((dx - dz) / d) * near + vx * near * 0.15;
              vel[k + 2] += ((dz + dx) / d) * near + vz * near * 0.15;
            }
          } else if (settling) {
            act[i] = Math.max(0, act[i] - dt * (0.07 + seed[i] * 0.12));
          }
          const a = act[i];
          if (a <= 0 && color[i * 4 + 3] === cloud.rest) continue;

          const wind = a * (0.6 + storm * 3.2);
          const y = pos[k + 1];
          vel[k] = vel[k] * drag + Math.sin(pos[k + 2] * 0.55 + y * 1.3 + elapsed * 0.9 + seed[i]) * wind * dt;
          vel[k + 2] = vel[k + 2] * drag + Math.cos(pos[k] * 0.55 - y * 1.1 - elapsed * 0.7 + seed[i]) * wind * dt;
          const grounded = Math.min(1, y * 3);
          pos[k] += vel[k] * dt * grounded + vel[k] * dt * a * 0.2;
          pos[k + 2] += vel[k + 2] * dt * grounded + vel[k + 2] * dt * a * 0.2;
          keepInside(pos, k);
          const target = 0.03 + a * top[i] * (1 + 0.25 * Math.sin(elapsed * 1.7 + seed[i] * 20));
          pos[k + 1] = THREE.MathUtils.damp(y, target, 2, dt);
          color[i * 4 + 3] = cloud.rest + (cloud.air - cloud.rest) * a;
        }
        cloud.geo.attributes.position.needsUpdate = true;
        cloud.geo.attributes.color.needsUpdate = true;
      }

      haze = THREE.MathUtils.damp(haze, storm, 2.5, dt);
      setZone(ZONE.dust, room.center.x, room.center.z, apothem, 1, '#6e5a3e', haze * 0.28);

      plumeMat.opacity = haze * 0.4;
      for (const plume of plumes) {
        const attr = plume.geo.attributes.position as THREE.BufferAttribute;
        plume.motes.forEach((m, i) => {
          const flow = (m.d + elapsed * 0.08) % 1;
          const out = apothem - 0.5 + flow * 4.5 * haze;
          const side = m.side * (CONFIG.world.doorWidth * 0.8 + flow * 3);
          attr.setXYZ(
            i,
            plume.cos * out - plume.sin * side,
            0.2 + m.h * (1.6 + flow) + Math.sin(elapsed + i) * 0.15,
            plume.sin * out + plume.cos * side,
          );
        });
        attr.needsUpdate = true;
      }

      if (!inside || player.impact) still = 0;
      else if (player.noise === 0 && speed < 0.4) still = Math.min(REVEAL_END, still + dt);
      else still = Math.max(0, still - dt * 4);
      const reveal = THREE.MathUtils.clamp((still - REVEAL_START) / (REVEAL_END - REVEAL_START), 0, 1) * (1 - haze);
      trail.forEach((mat, i) => {
        mat.opacity = THREE.MathUtils.clamp(reveal * TRAIL_STEPS - i, 0, 1) * 0.75;
      });
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      dotTex.dispose();
    },
  };
}

export const room03: RoomModule = { id: 3, build: buildRoom03Dust };
