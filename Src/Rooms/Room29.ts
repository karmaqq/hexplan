import * as THREE from 'three';
import { createItemModel } from '../Player/Inventory';
import { game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { beacon, type RoomPlayerState } from './RoomKit';
import { CORES, has, make, set, type Parts } from './RoomShell';

const SPREAD = 2.2;
const REACH = 2.4;
const AIM_WIDTH = 0.7;
const SIGHT = 11;

function waterChannel(p: Parts) {
  const channel = new THREE.CatmullRomCurve3([
    [-SPREAD, 0.43], [-SPREAD, 1.14], [-1.38, 1.88], [0, 1.88],
    [1.38, 1.88], [SPREAD, 1.14], [SPREAD, 0], [SPREAD, -1.14],
    [1.38, -1.88], [0, -1.88], [-1.38, -1.88], [-SPREAD, -1.14], [-SPREAD, -0.43],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const segments = 96;
  const ribbon = (width: number, y: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(width, 1, 1, segments);
    const pos = geo.attributes.position;
    for (let i = 0; i <= segments; i++) {
      const pt = channel.getPointAt(i / segments);
      const dir = channel.getTangentAt(i / segments);
      for (const side of [-1, 1]) {
        const offset = width * 0.5 * side;
        pos.setXYZ(i * 2 + (side + 1) / 2, pt.x + dir.z * offset, y, pt.z - dir.x * offset);
      }
    }
    geo.computeVertexNormals();
    const mesh = p.kit.add(geo, mat, 0, 0, 0);
    mesh.castShadow = false;
    return geo;
  };
  ribbon(0.44, 0.042, p.kit.mat('#bd9258', 0.4, 0.65));
  ribbon(0.36, 0.046, p.theme.dark);
  const stream = ribbon(0.3, 0.05, p.kit.mat('#108cbb', 0.18, 0.4, 0.7));
  const glints = p.kit.keep(new THREE.InstancedMesh(p.kit.keep(new THREE.SphereGeometry(1, 6, 4)), p.kit.light('#a7ffff'), 22));
  glints.frustumCulled = false;
  p.kit.group.add(glints);
  const drop = new THREE.Object3D();
  let fill = has('core0') ? 1 : 0;
  let time = 0;
  p.tick((dt) => {
    fill = has('core0') ? Math.min(1, fill + dt * 0.48) : 0;
    stream.setDrawRange(0, Math.floor(fill * segments) * 6);
    glints.visible = fill > 0;
    if (!glints.visible) return;
    time = (time + dt * 0.14) % 1;
    let count = 0;
    for (let i = 0; i < 22; i++) {
      const t = (time + i / 22) % 1;
      if (t > fill) continue;
      const dir = channel.getTangentAt(t);
      channel.getPointAt(t, drop.position);
      drop.position.y = 0.057;
      drop.rotation.y = Math.atan2(dir.x, dir.z);
      drop.translateX(0.088 * Math.sin(i * 5 + time * Math.PI * 2));
      drop.scale.set(0.016, 0.009, 0.055 + (i % 4) * 0.029);
      drop.updateMatrix();
      glints.setMatrixAt(count++, drop.matrix);
    }
    glints.count = count;
    glints.instanceMatrix.needsUpdate = true;
  });
}

function mechanism(p: Parts): void {
  waterChannel(p);
  const stands = CORES.map(core => {
    const x = core.item === 'coreWater' ? -SPREAD : core.item === 'coreSound' ? SPREAD : 0;
    const orb = createItemModel(core.item);
    if (core.item === 'coreLight') orb.name = 'installed-prism';
    orb.scale.setScalar(2.5);
    orb.position.set(x, 1.48, 0);
    p.kit.group.add(orb);
    p.theme.hex(0.64, 0.56, p.theme.steel, x, 0.28, 0);
    p.theme.ring(0.57, p.theme.flat(core.color, 1), x, 0.59, 0);
    const glow = p.kit.keep(new THREE.MeshBasicMaterial({
      color: core.color, transparent: true, depthWrite: false, toneMapped: false,
    }));
    const center = p.theme.hex(0.49, 0.016, glow, x, 0.583, 0);
    center.castShadow = false;
    center.visible = false;
    const signal = beacon(p.kit.group, x, 1.05, 0, core.color);
    let pulse = 0;
    p.kit.solid(x, 0, 1.15, 1.15, 0.59);
    p.tick((dt, _player, inside) => {
      orb.rotation.y += dt;
      orb.visible = has(core.flag);
      const wanted = inside && !orb.visible && game.slots.includes(core.item);
      signal(dt, wanted);
      pulse = wanted ? pulse + dt : 0;
      center.visible = wanted;
      glow.opacity = 0.12 + (0.5 + 0.5 * Math.cos(pulse * Math.PI * 2.6)) * 0.8;
    });
    const low = new THREE.Vector3(p.room.center.x + x, 0.2, p.room.center.z);
    return { core, x, orb, low, high: low.clone().setY(1.8) };
  });

  let viewer: RoomPlayerState | null = null;
  p.tick((_dt, player) => (viewer = player));
  const aimed = () => {
    if (!viewer || viewer.roomId !== p.room.id) return null;
    const ray = viewer.aim();
    const along = new THREE.Vector3();
    let best: (typeof stands)[number] | null = null;
    let nearest = SIGHT;
    for (const stand of stands) {
      if (ray.distanceSqToSegment(stand.low, stand.high, along) > AIM_WIDTH * AIM_WIDTH) continue;
      const gap = ray.origin.distanceTo(along);
      if (gap >= nearest) continue;
      nearest = gap;
      best = stand;
    }
    return best;
  };
  const close = (x: number) => !!viewer && Math.hypot(viewer.position.x - p.room.center.x - x, viewer.position.z - p.room.center.z) < REACH;

  p.prompt(() => {
    const stand = aimed();
    if (!stand) return null;
    const full = has(stand.core.flag);
    return {
      title: `${stand.core.name} Çekirdeği${full ? '' : ' · Boş'}`,
      labelOnly: full,
      at: stand.high.clone().setY(2.1),
      ready: !full && close(stand.x) && game.slots[game.selected] === stand.core.item,
    };
  });
  p.press(() => {
    const stand = aimed();
    if (!viewer || !stand || !close(stand.x) || has(stand.core.flag)) return;
    const held = game.slots[game.selected];
    if (!held) return;
    viewer.face?.(p.room.center.x + stand.x, p.room.center.z);
    if (held !== stand.core.item) {
      viewer.act('deny');
      return;
    }
    game.slots[game.selected] = null;
    set(stand.core.flag);
    viewer.act('give');
    viewer.device('itemPut', 1);
    if (!CORES.every((c) => has(c.flag))) {
      showNotice(`${stand.core.name} Çekirdeği yerine oturdu.`);
    } else if (has('kol34')) {
      showNotice('Mekanizma uyandı. Merkez platformuna dön.');
    } else {
      showNotice('Üç çekirdek de aktif. 34. odadan kapsülü çağır.');
    }
  });
}

export const room29 = make(29, '#8a7440', mechanism);
