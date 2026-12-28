import * as THREE from 'three';
import { type RoomState, ROOM_FOCUS, game, saveGame } from '../Core/World';
import { beacon, createRoomKit, createTheme, createMotes, createUse, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomKit';
import { createItemModel } from '../Player/Inventory';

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
  const brass = theme.flat('#e3b341', 0.15, 0.55);
  const green = theme.flat('#35d07f', 0.05);

  const tiles = theme.floor(['#212d39', '#2b3742', '#202a34'], 0.56, 1);
  const heat = theme.flat('#842c22', 0.35);
  const hotEdge = theme.flat('#f7602a', 0.72);
  const pistons = theme.corners.map((angle, i) => {
    if (i % 2) {
      const side = theme.tank(angle, radius * 0.8, steam);
      const window = kit.mat('#b5efff', 0.08, 0.12);
      Object.assign(window, { transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
      kit.add(new THREE.CylinderGeometry(0.68, 0.68, 2.16, 32, 1, true), window, 0, 1.41, 0, side.group).castShadow = false;
      for (const y of [0.36, 2.44]) ring(0.69, theme.steel, 0, y, 0, side.group, 0.045);
      return side.fill;
    }
    theme.pillar(angle, radius * 0.82, amber);
    return null;
  });

  const panel = theme.at(PANEL_ANGLE, kit.face);
  theme.hive(PANEL_ANGLE, amber, 0, 3.5);
  for (const x of [-2.1, 2.1]) {
    hex(0.24, 3, theme.steel, x, 1.5, 0.15, panel);
    for (const y of [0.4, 1.5, 2.6]) ring(0.27, amber, x, y, 0.15, panel);
  }
  kit.add(new THREE.BoxGeometry(3.8, 2.3, 0.16), theme.dark, 0, 1.4, 0.06, panel);
  kit.add(new THREE.BoxGeometry(4.4, 0.16, 0.4), theme.steel, 0, 2.66, 0.12, panel);

  const socketFace = theme.flat('#596772', 0.18, 0.45);
  hex(0.48, 0.12, socketFace, -1, 1.2, 0.18, panel).rotation.x = Math.PI / 2;
  const alertRed = new THREE.Color('#ff271c');
  const socketGlow = theme.flat('#ff4a3d', 0.8);
  ring(0.42, socketGlow, -1, 1.2, 0.26, panel).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(0.07, 0.16, 0.2), brass, -1 + s * 0.17, 1.2, 0.33, panel);
  const fuse = createItemModel('fuse');
  fuse.rotation.y = Math.PI / 2;
  fuse.scale.setScalar(1.5);
  panel.add(fuse);

  const pivot = new THREE.Group();
  pivot.position.set(1, 1.18, 0.26);
  panel.add(pivot);
  for (const x of [0.72, 1.28]) kit.add(new THREE.BoxGeometry(0.1, 0.36, 0.24), brass, x, 1.18, 0.22, panel);
  for (const x of [-0.17, 0.17]) kit.add(new THREE.BoxGeometry(0.07, 0.44, 0.07), theme.pale, x, 0.22, 0, pivot);
  hex(0.06, 0.5, red, 0, 0.45, 0, pivot).rotation.z = Math.PI / 2;
  for (const y of [0.6, 1.75]) kit.add(new THREE.BoxGeometry(0.6, 0.08, 0.1), theme.steel, 1, y, 0.18, panel);

  const lamp = (x: number) => {
    const material = theme.flat('#35d07f', 0);
    kit.add(new THREE.SphereGeometry(0.126, 20, 12), material, x, 2.155, 0.2, panel);
    return material;
  };
  const lamps = [lamp(-1), lamp(1)];
  const gauge = Array.from({ length: 9 }, (_, i) => {
    const material = theme.flat('#35d07f', 0.05);
    hex(0.14, 0.06, material, -1.2 + i * 0.3, 2.42, 0.18, panel).rotation.x = Math.PI / 2;
    return material;
  });
  kit.obstacles.push({
    x:room.center.x+cos*(kit.face-0.14),z:room.center.z+sin*(kit.face-0.14),
    w:4.56,d:0.52,y0:0,y1:2.74,rot:Math.PI/2-PANEL_ANGLE,
  });

  const press = new THREE.Group();
  kit.group.add(press);
  kit.solid(0, 0, 1.88, 1.88, 2.3);
  hex(1.7, 0.5, theme.steel, 0, 0, 0, press);
  ring(1.72, red, 0, -0.2, 0, press, 0.07);
  const glass = kit.mat('#95e9ff',0.15,0.15);
  glass.transparent=true;
  glass.opacity=0.24;
  glass.depthWrite=false;
  const tank = new THREE.Group();
  kit.group.add(tank);
  glass.side = THREE.DoubleSide;
  const shell = kit.add(new THREE.CylinderGeometry(0.89,0.89,1.96,32,1,true),glass,0,1.12,0,tank);
  shell.renderOrder=2;
  shell.castShadow = false;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const rib = kit.add(new THREE.BoxGeometry(0.085, 1.98, 0.1), theme.steel, Math.sin(a) * 0.94, 1.1, Math.cos(a) * 0.94, tank);
    rib.rotation.y = a;
  }
  for (const y of [0.32, 1.87]) kit.add(new THREE.TorusGeometry(0.92, 0.035, 6, 32), theme.steel, 0, y, 0, tank).rotation.x = Math.PI / 2;
  const fluid=kit.add(new THREE.CylinderGeometry(0.82,0.82,1,32),steam,0,0.3,0,tank);
  hex(1,0.14,theme.steel,0,0.09,0);
  hex(1,0.14,theme.steel,0,2.1,0,tank);
  hex(0.61,1.24,theme.dark,0,4.45,0);
  hex(0.42,2.52,theme.steel,0,1.35,0,press);
  for (const y of [3.86,4,4.84]) ring(0.62,brass,0,y,0,undefined,0.045);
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

  const fuseSignal = beacon(panel, -1, 1.755, 0.49, '#42dfff', 0.65);
  const leverSignal = beacon(panel, 1, 1.43, 0.65, '#ffcf32', 0.85);
  const use = createUse(room, cos * (kit.face - 1), sin * (kit.face - 1), (player) => {
    if (game.openLocks.includes('guc') || player.usingStation() || inserting >= 0 || throwing >= 0) return null;
    if (!game.fuseIn) {
      const slot = game.slots.indexOf('fuse');
      return {
        title: 'Sigorta yuvası',
        needs: [{ label: 'Gerekli: Sigorta', have: slot >= 0 ? 1 : 0, need: 1, met: slot >= 0 }],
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

  return {
    group: kit.group,
    obstacles: kit.obstacles,
    surface: 'metal',
    focus: ROOM_FOCUS[room.id],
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
      fluid.scale.y = 0.12 + (hit ? 1 : pressure) * 1.72;
      fluid.position.y = 0.16 + fluid.scale.y/2;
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
      for (const fill of pistons) if (fill) {
        fill.scale.y = 0.035 + level * 1.33;
        fill.position.y = 0.35 + 0.75 * fill.scale.y;
      }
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
