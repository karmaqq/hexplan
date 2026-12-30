import * as THREE from 'three';
import { CONFIG, type RoomState, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, createTheme, createMotes, createUse, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { createItemModel } from '../Player/ItemModels';
import { createKitTracker } from './IndustrialModels';
import { buildCompressionTank, buildPressurePanel, buildPressureSupport, buildPressureWall, buildReservoir, PRESSURE_FLUID } from './Room10Models';

const PANEL_ANGLE = Math.PI / 3;
const LIMIT = 2;
const STILL_SPEED = 0.08;
const INSERT_TIME = 1.5;
const LEVER_TIME = 1.4;
const STAND = 0.95;
const LEVER_DOWN = 2.4;
const LEVER_UP = 0.5;

function buildPressureRoom(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'pressure-panel');
  const theme = createTheme(kit, room, radius);
  const { hex, ring } = theme;
  const cos = Math.cos(PANEL_ANGLE);
  const sin = Math.sin(PANEL_ANGLE);
  const amber = theme.flat('#ffb020', 0.55);
  const red = theme.flat('#ff4a3d', 0.4);
  const steam = theme.flat('#ff8a3d', 0.4);
  const models = kit.keep(createKitTracker());
  for (const angle of room.edgeAngles) {
    buildPressureWall(models, theme.at(angle, kit.face), kit.face, CONFIG.world.wallHeight);
  }
  const green = theme.flat('#35d07f', 0.05);

  const tiles = theme.floor(['#212d39', '#2b3742', '#202a34'], 0.56, 1);
  const heat = theme.flat('#842c22', 0.35);
  const hotEdge = theme.flat('#f7602a', 0.72);
  const window = kit.mat('#b5efff', 0.08, 0.12);
  Object.assign(window, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
  const reservoirs = theme.corners.flatMap((angle, i) => {
    const reach = radius * (i % 2 ? 0.8 : 0.82);
    const bank = theme.at(angle, reach);
    if (i % 2) {
      kit.solid(bank.position.x, bank.position.z, 1.3, 1.3, 2.7);
      return [buildReservoir(models, bank, steam, window, reach)];
    }
    kit.solid(bank.position.x, bank.position.z, 1.1, 1.1, 3.5);
    buildPressureSupport(models, bank);
    return [];
  });
  const reservoirDrop = PRESSURE_FLUID.rise * (PRESSURE_FLUID.chamberRadius / PRESSURE_FLUID.reservoirRadius) ** 2
    / reservoirs.length;

  const panel = theme.at(PANEL_ANGLE, kit.face);
  const { socketFace, socketGlow, pivot, lamps, gauge } = buildPressurePanel(models, panel);
  const alertRed = new THREE.Color('#ff271c');
  const fuse = createItemModel('fuse');
  fuse.rotation.y = Math.PI / 2;
  fuse.scale.setScalar(1.5);
  panel.add(fuse);
  kit.obstacles.push({
    x:room.center.x+cos*(kit.face-0.14),z:room.center.z+sin*(kit.face-0.14),
    w:4.56,d:0.52,y0:0,y1:2.74,rot:Math.PI/2-PANEL_ANGLE,
  });

  const press = new THREE.Group();
  const tank = new THREE.Group();
  kit.group.add(press, tank);
  kit.solid(0, 0, 1.88, 1.88, 2.3);
  const glass = kit.mat('#95e9ff', 0.15, 0.15);
  Object.assign(glass, { transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide });
  const fluid = buildCompressionTank(models, kit.group, tank, press, glass, steam, red, CONFIG.world.wallHeight);
  const fracture = kit.light('#ecffff');
  const cracks = new THREE.Group();
  tank.add(cracks);
  const shards = Array.from({length: 48}, (_, i) => {
    const a = i * 2.4;
    const y = 0.25 + (i % 8) * 0.24;
    const line = kit.add(new THREE.BoxGeometry(0.014,0.32,0.014),fracture,0.9*Math.cos(a),y,0.9*Math.sin(a),cracks);
    line.rotation.set(0, Math.PI/2-a, i%2 ? 0.56 : -0.56,'YXZ');
    const shard = kit.add(new THREE.TetrahedronGeometry(0.145), glass, 0,0,0);
    shard.scale.set(0.72,1.2,0.12);
    return {shard,a,y};
  });
  const shock = kit.add(new THREE.RingGeometry(0.95,1,64).rotateX(-Math.PI/2),fracture,0,0.16,0);
  let hit = 0;
  ring(1.9, amber, 0, 0.04, 0, undefined, 0.06);
  const stripe = kit.keep(new THREE.ShaderMaterial({
    uniforms: { lightColor: { value: new THREE.Color('#e8963f') }, darkColor: { value: new THREE.Color('#1c1517') } },
    vertexShader: `
      varying vec2 floorPoint;
      void main() {
        floorPoint = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      varying vec2 floorPoint;
      uniform vec3 lightColor;
      uniform vec3 darkColor;
      void main() {
        float stripes = step(.48, fract((floorPoint.x + floorPoint.y) * 1.9));
        gl_FragColor = vec4(mix(darkColor, lightColor, stripes), 1.);
        #include <colorspace_fragment>
      }
    `,
  }));
  const floorStripe = kit.add(new THREE.RingGeometry(6.99, 7.49, 96).rotateX(-Math.PI / 2), stripe, 0, 0.062, 0);
  floorStripe.castShadow = false;
  const plate = theme.flat('#3b3240', 0);
  hex(1.75, 0.03, plate, 0, 0.015, 0);
  const vapor = createMotes(kit, 260, '#d6dbe6', 0.22, 0);
  const mist = document.createElement('canvas');
  mist.width = mist.height = 64;
  const paint = mist.getContext('2d');
  if (paint) {
    const gradient = paint.createRadialGradient(32,32,0,32,32,32);
    gradient.addColorStop(0,'#ffffffbd');
    gradient.addColorStop(1,'#ffffff00');
    paint.fillStyle = gradient;
    paint.fillRect(0,0,64,64);
    vapor.material.map = kit.keep(new THREE.CanvasTexture(mist));
  }

  const spot = (x: number) => {
    const tx = Math.cos(PANEL_ANGLE);
    const tz = Math.sin(PANEL_ANGLE);
    const depth = kit.face - STAND;
    const stand = [room.center.x + tx * depth - tz * x, room.center.z + tz * depth + tx * x] as const;
    return { x: stand[0], z: stand[1], faceX: stand[0] + tx, faceZ: stand[1] + tz };
  };

  const above = (x: number) => {
    const depth = kit.face - 0.5;
    return new THREE.Vector3(room.center.x + cos * depth - sin * x, 1.22, room.center.z + sin * depth + cos * x);
  };
  const socketSign = above(-1);
  const leverSign = above(1);

  let inserting = -1;
  let throwing = -1;
  let held = false;
  let busy: RoomPlayerState | null = null;

  const fuseSignal = beacon(panel, -1, 1.755, 0.49, 'use', 0.65);
  const leverSignal = beacon(panel, 1, 1.43, 0.65, 'use', 0.85);
  const use = createUse(room, cos * (kit.face - 1), sin * (kit.face - 1), (player) => {
    if (game.openLocks.includes('guc') || player.usingStation() || inserting >= 0 || throwing >= 0) return null;
    if (!game.fuseIn) {
      const slot = game.slots.indexOf('fuse');
      return {
        title: 'Sigorta yuvası',
        needs: [{ label: 'Sigorta', have: slot >= 0 ? 1 : 0, need: 1, met: slot >= 0 }],
        run: slot < 0 ? undefined : () => {
          const s = spot(-1);
          player.station(s.x, s.z, s.faceX, s.faceZ, INSERT_TIME, () => {
            const index = game.slots.indexOf('fuse');
            if (index < 0) return;
            game.slots[index] = null;
            game.fuseIn = true;
            inserting = 0;
            held = true;
            busy = player;
            const prop = createItemModel('fuse');
            prop.scale.setScalar(1.5);
            player.hold(prop);
            player.act('insert');
            saveGame();
          });
        },
      };
    }
    return {
      title: 'Şalteri kaldır',
      run: () => {
        const s = spot(1);
        player.station(s.x, s.z, s.faceX, s.faceZ, LEVER_TIME, () => {
          throwing = 0;
          busy = player;
          player.act('lever');
          player.device('breaker', 1);
        });
      },
    };
  }, cos * (kit.face - 0.3), sin * (kit.face - 0.3));

  const timer = document.createElement('div');
  timer.className = 'hud-card';
  timer.style.cssText = 'position:absolute;left:50%;top:12%;transform:translateX(-50%);display:none;padding:10px 18px;background:#180e17ee;text-align:center;min-width:95px;pointer-events:none;border:1px solid currentColor';
  const digits = document.createElement('b');
  digits.style.cssText = 'display:block;font:700 29px monospace';
  const bar = document.createElement('div');
  bar.style.cssText = 'height:5px;background:currentColor;transform-origin:left;margin-top:7px';
  timer.append(digits, bar);
  const veil = document.createElement('div');
  veil.className = 'danger-veil';
  veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;transition:none';
  document.getElementById('app')?.append(veil);
  document.getElementById('app')?.append(timer);
  const last = new THREE.Vector3();
  let stillTime = 0;
  let pressure = 0;
  let inside = false;
  let time = 0;
  let beat = 0;
  let transfer = 0;

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    prompt: () => {
      const shown = use.prompt();
      return shown && { ...shown, at: game.fuseIn ? leverSign : socketSign };
    },
    update: (dt, _uv, player) => {
      use.follow(player);
      time += dt;
      let powered = game.openLocks.includes('guc');
      const here = player.roomId === room.id;
      const free = here && !player.mauled && !hit && !powered && !player.usingStation() && inserting < 0 && throwing < 0;
      const moving = inside && player.position.distanceToSquared(last) > (STILL_SPEED * dt) ** 2;
      last.copy(player.position);
      inside = here;
      stillTime = free && !moving ? stillTime + dt : 0;
      pressure = Math.min(1, stillTime / LIMIT);
      hit = here && !powered ? Math.max(0,hit-dt) : 0;
      if (stillTime >= LIMIT - 1e-8) {
        hit = 2.55;
        player.device('glassCrack', 1);
        player.device('clank', 1);
        player.device('slam', 1);
        player.die('basinc');
        inside = false;
        stillTime = pressure = 0;
      }
      timer.style.display = pressure > 0 ? 'block' : 'none';
      veil.style.opacity = String(pressure);
      if (pressure > 0) {
        veil.style.background = 'radial-gradient(ellipse at center, transparent '+(88-70*pressure)+'%, #cb0515e6 100%)';
        digits.textContent = (Math.ceil((LIMIT - stillTime) * 10) / 10).toFixed(1).replace('.', ',') + ' sn';
        timer.style.color = pressure > 2/3 ? '#ff5648' : pressure > 1/3 ? '#ff9a35' : '#4aff9c';
        bar.style.transform = 'scaleX(' + (1-pressure) + ')';
      }
      const stage = pressure > 0 ? 1 + Math.floor(pressure * 4) : 0;
      if (stage > beat) {
        player.device(stage === 1 ? 'hiss' : 'creak', 0.28 + pressure * 0.68);
        if (stage >= 3) player.device('heartbeat', pressure);
      }
      beat = stage;

      let slide = 0;
      if (inserting >= 0) {
        inserting += dt;
        if (held && inserting > 0.55) {
          held = false;
          busy?.hold(null);
          player.device('fuseIn', 1);
        }
        slide = 1 - THREE.MathUtils.smoothstep(inserting, 0.55, 0.9);
        if (inserting > INSERT_TIME) inserting = -1;
      }
      fuse.visible = game.fuseIn && !held;
      fuse.position.set(-1, 1.2, 0.36 + slide * 0.22);
      const pulse = 0.5 + 0.5 * Math.sin(time * 7);
      socketFace.color.set(powered ? '#68ff95' : '#596772');
      socketFace.emissive.copy(socketFace.color);
      if (powered) socketGlow.color.set('#68ff95');
      else socketGlow.color.copy(theme.dark.color).lerp(alertRed, pulse);
      socketGlow.emissive.copy(socketGlow.color);

      let lift = powered ? 1 : 0;
      if (throwing >= 0) {
        throwing += dt;
        lift = THREE.MathUtils.smoothstep(throwing / LEVER_TIME, 0.3, 0.7);
        if (!powered && throwing > LEVER_TIME * 0.7) {
          game.openLocks.push('guc');
          powered = true;
          player.device('powerUp', 1);
          player.device('spark', 0.8);
          player.cue('solve');
          saveGame();
        }
        if (throwing > LEVER_TIME) throwing = -1;
      }
      pivot.rotation.x = THREE.MathUtils.lerp(LEVER_DOWN, LEVER_UP, lift);

      const guide = here && !powered && !player.mauled && !player.usingStation() && throwing < 0;
      fuseSignal(dt, guide && !game.fuseIn);
      leverSignal(dt, guide && game.fuseIn && inserting < 0);
      lamps.forEach((lamp, i) => {
        const armed = game.fuseIn && !held;
        lamp.color.set(powered || (armed && i === 0) ? '#68ff95' : armed ? '#ffcf32' : '#ff241a');
        if (!armed && !powered) lamp.color.multiplyScalar(0.05 + 0.95 * pulse);
        lamp.emissive.copy(lamp.color);
        lamp.emissiveIntensity = armed || powered ? 1.35 : pulse;
      });
      const level = pressure;
      gauge.forEach((material, i) => {
        const lit = powered || i < Math.ceil(level * gauge.length);
        material.color.set(powered || i < 3 ? '#68ff95' : i < 6 ? '#ffb020' : '#ff4a3d');
        material.emissive.copy(material.color);
        material.emissiveIntensity = lit ? 1.5 : 0.05;
        if (!lit) material.color.set('#222a38');
      });
      green.emissiveIntensity = powered ? 1 : 0.05;

      const shake = here && pressure > 0.5 ? (Math.random() - 0.5) * pressure * 0.06 : 0;
      const age = hit ? 2.55 - hit : -1;
      const broken = age >= 0.16;
      if (broken && age - dt < 0.16) {
        player.device('shatter', 1);
        player.device('hiss', 1);
      }
      tank.visible = !broken;
      cracks.visible = age >= 0;
      cracks.scale.y = THREE.MathUtils.smoothstep(age,0,0.14);
      const target = hit ? 1 : pressure;
      transfer = Math.max(target, THREE.MathUtils.damp(transfer, target, 7, dt));
      fluid.scale.y = 0.12 + transfer * PRESSURE_FLUID.rise;
      fluid.position.y = 0.16 + fluid.scale.y/2;
      for (const fill of reservoirs) {
        fill.scale.y = PRESSURE_FLUID.reserve + (1 - transfer) * reservoirDrop;
        fill.position.y = 0.35 + fill.scale.y / 2;
      }
      press.position.set(shake, hit ? 2.42 - 2.05*THREE.MathUtils.smoothstep(age,0.1,0.25) : 3.85 - pressure*1.43,-shake);
      const blast = Math.max(0,age-0.16);
      shock.visible = broken && blast < 0.46;
      shock.scale.setScalar(1+blast*23);
      for (const {shard,a,y} of shards) {
        shard.visible = broken;
        if (!broken) continue;
        const t = Math.min(blast, 0.86);
        const r = 0.89 + t * (2+y);
        shard.position.set(r*Math.cos(a),Math.max(0.07,y + 2*t - 8*t*t),r*Math.sin(a));
        shard.rotation.set(t*12+a,t*7,a);
      }
      const front = radius * 0.56 * (1 - pressure);
      for (const tile of tiles) {
        const hot = pressure > 0 && tile.dist > front;
        tile.mesh.material = hot ? (tile.dist < front + 0.78 ? hotEdge : heat) : tile.base;
        tile.mesh.position.y = 0.006 + (here && pressure > 0.4 ? Math.max(0, Math.sin(time * 18 + tile.dist * 3)) * pressure * 0.03 : 0);
      }
      steam.color.set(powered ? '#35d07f' : pressure > 0.65 ? '#ff3b30' : '#ff9d35');
      steam.emissive.copy(steam.color);
      steam.emissiveIntensity = 0.32 + pressure;
      plate.emissive.set(powered ? '#35d07f' : '#ff3b30');
      plate.emissiveIntensity = powered ? 0.4 : pressure * (0.6 + Math.sin(time * (4 + pressure * 14)) * 0.4);
      vapor.material.opacity = powered ? 0 : broken ? Math.min(0.86,hit) : pressure * 0.7;
      vapor.material.size = broken ? 1.6 : 0.22;
      vapor.place((i) => {
        const a = theme.corners[i % theme.corners.length];
        const t = (time * 0.7 + i * 0.0191) % 1;
        if (broken) {
          const angle = i * 2.4;
          const r = Math.min(radius * 0.86,blast * 25) * Math.sqrt((i+1)/260);
          return [Math.cos(angle)*r, 0.24+t*4.1, Math.sin(angle)*r];
        }
        const r = radius * 0.72 - t * 2.4;
        return [Math.cos(a) * r + Math.sin(i * 7.1) * t, 0.3 + t * 2.2 + (i % 5) * 0.1, Math.sin(a) * r + Math.cos(i * 5.3) * t];
      });
    },
    dispose: () => {
      veil.remove();
      timer.remove();
      use.dispose();
      kit.dispose();
    },
  };
}

export const room10: RoomModule = { id: 10, always: true, build: buildPressureRoom };
