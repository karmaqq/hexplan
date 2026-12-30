import { matchesAction } from '../Core/Bindings';
import { cursorMode, isCursorLocked } from '../UI/Hud';
import * as THREE from 'three';
import { beacon, orientedTouches, type Box, ZONE, setZone, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { game, saveGame, CONFIG, type RoomState } from '../Core/World';
import { UV_CODE } from './Room01';
import { buildDecor, coil, createBreaker, createConsole, createHatch, createNiche, createValve, onWall, PIT } from './Room05Models';
import { createKitTracker } from './IndustrialModels';

export { onWall } from './Room05Models';

const LAYOUT = {
  izler: [
    { tur: 'salter', aci: 60, kayma: -3.5 },
    { tur: 'vana', aci: 240, kayma: 3.5 },
    { tur: 'panel', aci: 160, uzak: 0.45 },
  ],
  kapak: { x: 0, z: -3 },
};

const PANEL_Y = 1.35;
const STAND_OFF = 0.9;
const USE_REACH = 1.5;
const HEAR = 14;
const LOCK_RADIUS = 1.1;
const DWELL = 1.2;
const FLEE_TIME = 0.9;
const SHOCK_TIME = 3;

const coilPowered = () => game.pickups.some(s => s.item === 'fuse' && s.room === 5 && s.needs === 'headset');

function buildRoom05(room: RoomState, radius: number, wallHeight: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-5-frequency';
  group.position.set(room.center.x, 0, room.center.z);

  const kit = createKitTracker();
  const face = (radius * Math.sqrt(3)) / 2 - CONFIG.world.wallThickness / 2;
  const hatchAt = LAYOUT.kapak;
  setZone(ZONE.boiler, room.center.x, room.center.z, (radius * Math.sqrt(3)) / 2, 0.62, '#1b100c', 0.03);

  const hidden = LAYOUT.izler.flatMap((iz) => (iz.kayma === undefined ? [] : [[iz.aci, iz.kayma] as const]));
  const decor = buildDecor(group, kit, room.center.x, room.center.z, face, wallHeight, hidden, CONFIG.world.showCeiling);
  const electricity = coil(group, kit, wallHeight, coilPowered);
  const coilLight = new THREE.PointLight('#75bbff', 0, 5, 1.9);
  coilLight.position.y = 1.69;
  group.add(coilLight);
  const coilBody: Box = { x: room.center.x, z: room.center.z, w: 1.04, d: 1.04, y0: 0, y1: 1.76 };
  const coilOrigin = new THREE.Vector3(coilBody.x, 0, coilBody.z);
  const obstacles = [...decor.obstacles, coilBody];

  const hatchSignal = beacon(group, hatchAt.x, 0.97, hatchAt.z);
  const hx = room.center.x + hatchAt.x;
  const hz = room.center.z + hatchAt.z;
  const hatch = createHatch(kit, hx, hz);
  hatch.group.position.set(hatchAt.x, 0, hatchAt.z);
  group.add(hatch.group);
  const pitBox = { x: hx, z: hz, w: PIT.w, d: PIT.d, y0: -PIT.depth - 1, y1: -PIT.depth, pit: PIT.depth, pitInset: 0 };
  obstacles.push(pitBox, ...hatch.obstacles);
  const pitWalls = [
    { x: hx - PIT.w / 2 - 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx + PIT.w / 2 + 0.3, z: hz, w: 0.6, d: PIT.d + 1.2 },
    { x: hx, z: hz - PIT.d / 2 - 0.3, w: PIT.w, d: 0.6 },
    { x: hx, z: hz + PIT.d / 2 + 0.3, w: PIT.w, d: 0.6 },
  ].map((b) => ({ ...b, y0: -PIT.depth, y1: -0.05 }));
  obstacles.push(...pitWalls);
  const breaker = createBreaker(kit);
  const valve = createValve(kit);
  const panel = createConsole(kit);
  const niches: ReturnType<typeof createNiche>[] = [];
  const post = new THREE.Group();
  const postBox = { x: 0, z: 0, w: 0.8, d: 0.6, y0: 0, y1: 0 };

  const sources = LAYOUT.izler.map((iz) => {
    const anchor = new THREE.Object3D();
    if (iz.kayma !== undefined) {
      const wall = onWall(face, iz.aci, iz.kayma);
      const trace = onWall(face, iz.aci, iz.kayma, 0.14);
      const stand = onWall(face, iz.aci, iz.kayma, STAND_OFF);
      anchor.position.set(trace.x, PANEL_Y, trace.z);
      anchor.rotation.y = wall.rot;
      const niche = createNiche(kit, iz.tur === 'salter' ? breaker.group : valve.group, iz.tur === 'vana');
      niche.group.position.set(wall.x, PANEL_Y, wall.z);
      niche.group.rotation.y = wall.rot;
      group.add(niche.group);
      niches.push(niche);
      return { floor: false, anchor, stand: new THREE.Vector2(stand.x, stand.z), at: new THREE.Vector2(wall.x, wall.z) };
    }
    const a = THREE.MathUtils.degToRad(iz.aci);
    const stand = new THREE.Vector2(Math.cos(a), Math.sin(a)).multiplyScalar(radius * (iz.uzak ?? 0.5));
    const at = stand.clone().setLength(stand.length() + 1.1);
    anchor.position.set(stand.x, 0.04, stand.y);
    anchor.rotation.x = -Math.PI / 2;
    post.position.set(at.x, -2, at.y);
    post.rotation.y = Math.atan2(stand.x - at.x, stand.y - at.y);
    post.add(panel.group);
    group.add(post);
    postBox.x = room.center.x + at.x;
    postBox.z = room.center.z + at.y;
    obstacles.push(postBox);
    return { floor: true, anchor, stand, at };
  });

  const entry = document.createElement('div');
  entry.className = 'hud-card';
  entry.style.cssText = 'position:absolute;left:50%;top:18%;transform:translateX(-50%);display:none;text-align:center;padding:10px 18px;';
  const title = document.createElement('div');
  title.textContent = 'Güvenlik kodu';
  const field = document.createElement('input');
  field.readOnly = true;
  field.tabIndex = -1;
  field.placeholder = '_ _ _ _';
  field.style.cssText = 'width:220px;padding:2px 0 2px 8px;margin-top:6px;text-align:center;font:bold 26px monospace;letter-spacing:8px;background:#07181a;color:#7dffea;border:2px solid #2c5560;border-radius:6px;';
  entry.append(title, field);
  document.getElementById('app')?.append(entry);

  const COUNT = sources.length;
  let elapsed = 0;
  const found = new Set<number>();
  let dwell = 0;
  let fleeT = 1;
  let nextPing = 0;
  let instant = true;
  let inside = false;
  let player: RoomPlayerState | null = null;
  let code = '';
  let verdict: 'entry' | 'ok' | 'bad' = 'entry';
  let wait = 0;
  let opening = -1;
  const here = new THREE.Vector2();

  const solved = (i: number) => game.listenSolved || game.listenDone[i];
  const done = () => sources.filter((_, i) => solved(i)).length;
  const open = (i: number) => found.has(i) && !solved(i);
  const near = (p: THREE.Vector2, reach: number) => here.distanceTo(p) < reach;
  const typing = () => inside && open(2) && near(sources[2].stand, USE_REACH);
  const handle = () => [0, 1].find((i) => open(i) && near(sources[i].stand, USE_REACH));
  const hatchNear = () => inside && !game.hatchOpen && Math.hypot(here.x - hatchAt.x, here.y - hatchAt.z) < 2;

  const finish = (i: number) => {
    game.listenDone[i] = true;
    game.listenStep = done();
    found.delete(i);
    if (game.listenStep >= COUNT) {
      game.listenSolved = true;
      player?.cue('solve');
      player?.device('breaker', 1);
    } else {
      fleeT = 0;
      nextPing = 1;
      player?.locate('flee', 0.8, 0);
    }
    saveGame();
  };

  const press = (key: string) => {
    if (!player || !typing() || verdict !== 'entry') return;
    player.device('key', 0.8);
    player.act('press');
    if (key === '⌫') code = code.slice(0, -1);
    else if (code.length < 4) code += key;
    if (code.length < 4) return;
    verdict = code === UV_CODE ? 'ok' : 'bad';
    wait = 1.2;
    player.device(verdict === 'ok' ? 'correct' : 'wrong', 0.9);
  };

  let working = -1;
  const use = (i: number) => {
    if (!player) return;
    const src = sources[i];
    const time = i === 0 ? 1 : 2.6;
    player.station(room.center.x + src.stand.x, room.center.z + src.stand.y, room.center.x + src.at.x, room.center.z + src.at.y, time);
    player.act(i === 0 ? 'lever' : 'valve');
    player.device(i === 0 ? 'lever' : 'valve', 0.9);
    working = i;
    wait = time;
  };

  const onKey = (e: KeyboardEvent) => {
    if (cursorMode() !== 'play') return;
    if ((e.target as HTMLInputElement).type === 'text' && e.target !== field) return;
    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
    if (typing() && (digit !== undefined || e.code === 'Backspace')) {
      e.stopImmediatePropagation();
      e.preventDefault();
      if (!e.repeat) press(digit ?? '⌫');
      return;
    }
    if (!matchesAction(e, 'interact') || e.repeat || !player || !inside) return;
    const i = handle();
    if (working < 0 && i !== undefined) use(i);
    else if (game.listenSolved && hatchNear() && opening < 0) {
      player.station(player.position.x, player.position.z, hx, hz, 1);
      player.act('pull');
      opening = 0.45;
    }
  };
  const caster = new THREE.Raycaster();
  const onClick = (e: MouseEvent) => {
    if (e.button !== 0 || !isCursorLocked() || !player || player.mauled || player.usingStation() || !typing()) return;
    caster.ray.copy(player.aim());
    const hit = caster.intersectObjects(panel.buttons, false)[0];
    if (hit) press(hit.object.userData.key as string);
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('mousedown', onClick);

  return {
    group,
    obstacles,
    prompt: () => {
      if (!inside) return null;
      const i = handle();
      if (working < 0 && i !== undefined) {
        const at = sources[i].at;
        return {
          title: i === 0 ? 'Şalteri kaldır' : 'Vanayı çevir',
          at: new THREE.Vector3(room.center.x + at.x, 2.1, room.center.z + at.y),
          ready: true,
        };
      }
      if (!hatchNear() || opening >= 0) return null;
      const free = game.listenSolved;
      return { title: free ? 'Aç' : 'Kilitli', at: new THREE.Vector3(hx, 0.7, hz), ready: free, go: free };
    },
    update: (dt, _uv, state) => {
      player = state;
      elapsed += dt;
      inside = state.roomId === room.id;
      const px = state.position.x - room.center.x;
      const pz = state.position.z - room.center.z;
      here.set(px, pz);
      if (wait > 0) {
        wait -= dt;
        if (wait <= 0) {
          if (working >= 0) {
            const i = working;
            working = -1;
            finish(i);
          } else {
            if (verdict === 'ok') finish(2);
            code = '';
            verdict = 'entry';
          }
        }
      }
      if (opening > 0) {
        opening = Math.max(0, opening - dt);
        if (opening === 0) state.device('hatch', 1, { x: room.center.x + hatchAt.x, y: 0.1, z: room.center.z + hatchAt.z });
      }

      hatchSignal(dt, inside && game.listenSolved && !game.hatchOpen && opening < 0);
      const step = done();
      const worn = game.headsetOn && step < COUNT && game.openLocks.includes('bridge') && game.visited.includes(29);
      if (!inside) {
        dwell = 0;
        code = '';
      }

      if (fleeT < 1) fleeT = Math.min(1, fleeT + dt / FLEE_TIME);
      let aim = -1;
      let dist = Number.POSITIVE_INFINITY;
      sources.forEach((source, i) => {
        const gap = Math.hypot(source.stand.x - px, source.stand.y - pz);
        if (solved(i) || found.has(i) || gap >= dist) return;
        aim = i;
        dist = gap;
      });
      const target = sources[Math.max(0, aim)];
      const dx = target.stand.x - px;
      const dz = target.stand.y - pz;
      if (aim < 0) dist = Math.hypot(dx, dz);
      const live = inside && worn && aim >= 0 && fleeT >= 1;

      if (live && dist < LOCK_RADIUS) dwell = Math.min(DWELL, dwell + dt);
      else dwell = 0;
      const dwellK = dwell / DWELL;

      const soundAt = { x: room.center.x + target.stand.x, y: 0.85, z: room.center.z + target.stand.y };

      if (live && dwell >= DWELL) {
        found.add(aim);
        dwell = 0;
        state.cue('step', 1 + step * 0.25);
        state.device('reveal', 0.9, soundAt);
      }

      const close = THREE.MathUtils.clamp(1 - dist / HEAR, 0, 1);
      if (live) {
        nextPing -= dt;
        if (nextPing <= 0) {
          const drive = Math.max(close, dwellK);
          nextPing = THREE.MathUtils.lerp(1.45, 0.095, Math.pow(drive, 0.85));
          const gain = 0.3 + 0.7 * close * close;
          state.locate('pulse', Math.min(1, gain), soundAt, 0.9 + 0.35 * close + 0.45 * dwellK);
        }
      }
      niches.forEach((niche, i) => niche.update(dt, solved(i) || found.has(i), instant));
      breaker.update(dt, solved(0) || working === 0, instant);
      valve.update(dt, solved(1) || working === 1, instant);

      const up = solved(2) || found.has(2);
      post.position.y = instant ? (up ? 0 : -2) : THREE.MathUtils.damp(post.position.y, up ? 0 : -2, 3, dt);
      post.visible = post.position.y > -1.9;
      postBox.y1 = post.visible ? 1.8 : 0;
      panel.show(solved(2) ? UV_CODE : code, solved(2) ? 'ok' : verdict);
      entry.style.display = typing() ? 'block' : 'none';
      field.value = verdict === 'ok' ? 'DOĞRU' : verdict === 'bad' ? 'YANLIŞ' : code;
      field.style.color = verdict === 'ok' ? '#46ff9a' : verdict === 'bad' ? '#ff5a47' : '#7dffea';

      if (hatch.update(dt, step, game.hatchOpen || opening === 0, instant) && inside) {
        state.device('spark', Math.max(0, 0.8 - Math.hypot(px - hatchAt.x, pz - hatchAt.z) * 0.08),
          { x: room.center.x + hatchAt.x, y: 0.2, z: room.center.z + hatchAt.z });
      }
      if (opening === 0 && hatch.accessible) game.hatchOpen = true;
      pitBox.pit = game.hatchOpen ? PIT.depth : 0;

      if (inside && game.hatchOpen && !state.mauled && state.position.y <= -PIT.depth + 0.001 &&
          Math.abs(px - hatchAt.x) < PIT.w / 2 && Math.abs(pz - hatchAt.z) < PIT.d / 2) {
        state.electrocute(SHOCK_TIME);
      }
      const boiler = decor.obstacles[0];
      const far = Math.hypot(state.position.x - boiler.x, state.position.z - boiler.z);
      state.fire(inside ? THREE.MathUtils.clamp(1 - far / (radius * 1.8), 0.15, 1) : 0);
      const powered = coilPowered();
      const feet = state.position.y;
      if (powered && inside && !state.mauled && feet <= coilBody.y1 + 0.05 && feet + CONFIG.player.height > coilBody.y0
          && orientedTouches(coilBody, state.position.x, state.position.z, CONFIG.player.radius + 0.04)) {
        state.electrocute(SHOCK_TIME, coilOrigin);
      }
      coilLight.intensity = powered ? 9 + 4 * Math.sin(elapsed * 28) ** 2 : 0;
      electricity(elapsed);
      decor.update(elapsed, dt);
      instant = false;
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onClick);
      entry.remove();
      kit.dispose();
    },
  };
}

export const room05: RoomModule = {
  id: 5,
  build: buildRoom05,
  floor: { color: '#2a211e', hole: { ...LAYOUT.kapak, w: PIT.w, d: PIT.d } },
};
