import * as THREE from 'three';
import { BENCH, BRIDGE_COST, CHEST_ROOMS, CONFIG, LAMP_STAND, ROOM_DEFS, driftPlate, echoLesson, frequencyLinkReady, game, lampStandOffset, saveGame, sessionVisited, type RoomState } from '../Core/World';
import { matchesAction } from '../Player/Controller';
import { createItemModel } from '../Player/Inventory';
import { buildCapsule, CAPSULE_HATCH_YAW, capsuleExitOffset } from '../Story/Director';
import { canLaunch, playFinale } from '../Story/Scenes';
import { tools } from '../Tools';
import { cursorMode, isCursorLocked } from '../UI/UI';
import { addRing, batchDecor, beacon, createIsolatedGroup, createLadder, createRoomKit, createUse, doorOpening, drawClaws, drawDoorPlate, finalizeTheme, orientedTouches, PLATE_H, PLATE_LIFT, PLATE_W, setZone, ZONE, type Box, type RoomBuildContext, type RoomModule, type RoomPlayerState, type RoomRuntime } from './RoomCore';
import { buildDecor, coil, createBreaker, createConsole, createHatch, createKitTracker, createNiche, createValve, ECHO_COLORS, ECHO_RIPPLES, echoFloor, onWall, PIT } from './RoomModels';
import { CORES, noteStand } from './RoomGeometry';
import { riftSurface } from './RoomsFinale';

function buildHubRoom(room: RoomState, radius: number): RoomRuntime {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.16, radius * 0.22, 0.03, {
    color: "#6fdcff",
    emissive: new THREE.Color("#4fa3ff"),
    emissiveIntensity: 1.1,
    roughness: 0.35,
  });

  const circuits = CORES.map(({ color },i)=>{
    const ring=addRing(ctx,0.67+i*0.4,0.76+i*0.4,0.046,{color,emissive:new THREE.Color(color),emissiveIntensity:1.9});
    ring.visible=false;
    return ring;
  });
  const previous = { alignment: '#80dbb9', service: '#e3bb7b', rift: '#b889e0', walk: '#97bed6' } as const;
  const trace = game.previousWatch
    ? addRing(ctx, 0.43, 0.46, 0.032, { color: previous[game.previousWatch], emissive: new THREE.Color(previous[game.previousWatch]), emissiveIntensity: 0.45 })
    : undefined;
  if (trace) trace.name = 'previous-watch-trace';
  const stand = createLampStand(ctx);
  const capsule = new THREE.Group();
  capsule.name = 'final-capsule';
  capsule.rotation.y = CAPSULE_HATCH_YAW;
  capsule.visible = false;
  ctx.group.add(capsule);
  const { open } = buildCapsule(capsule);
  capsule.rotation.y = CAPSULE_HATCH_YAW;
  capsule.traverse(node => {
    if (node instanceof THREE.Mesh) {
      ctx.geometries.push(node.geometry);
      ctx.materials.push(node.material);
    }
  });
  const approach = capsuleExitOffset();
  const launch = createUse(room, approach.x * 0.5, approach.z * 0.5, player => {
    if (!canLaunch() || cursorMode() !== 'play' || player.previewTime !== undefined || player.mauled) return null;
    return {
      title: 'Kapsül',
      run: () => {
        if (player.usingStation()) return;
        player.station(room.center.x, room.center.z, room.center.x + approach.x, room.center.z + approach.z,
          0.22, () => playFinale(player), true);
      },
    };
  }, approach.x * 0.56, approach.z * 0.56, 2.2);

  const extension = __LOCAL__ ? tools.hub(ctx) : undefined;
  const theme = finalizeTheme(ctx);
  theme.prompt = () => launch.prompt();
  theme.update = (dt, _uv, player) => {
    extension?.update(player);
    const ready=canLaunch();
    circuits.forEach((ring,i)=>{
      const k=THREE.MathUtils.smoothstep(player.previewTime??3,i*0.43,i*0.43+0.42);
      ring.visible=game.openLocks.includes(CORES[i].flag) && k>0;
      ring.scale.setScalar(0.4+0.6*k);
    });
    stand.update(dt, player);
    capsule.visible = ready;
    const descent = player.previewTime ?? 4;
    open(THREE.MathUtils.smoothstep(descent, 2.6, 3.45));
    capsule.position.y = 13 * (1 - THREE.MathUtils.smoothstep(descent, 0, 2.6));
    if (capsule.visible && player.previewTime !== undefined && descent >= 2.6 && descent - dt < 2.6) {
      player.device('unlatch', 1);
      player.device('hiss', 0.75);
    }
    launch.follow(player);
  };
  const dispose = theme.dispose;
  theme.dispose = () => {
    launch.dispose();
    dispose();
    extension?.dispose();
  };
  return theme;
}

const room00: RoomModule = { id: 0, build: buildHubRoom };

const SINK_DELAY = 0.85;
const SINK_TIME = 1.4;

function createLampStand(ctx: RoomBuildContext) {
  const { height } = LAMP_STAND;
  const { x, z } = lampStandOffset(ctx.radius);
  const material = (params: THREE.MeshStandardMaterialParameters) => {
    const mat = new THREE.MeshStandardMaterial(params);
    ctx.materials.push(mat);
    return mat;
  };
  const stone = material({ color: "#2b3342", roughness: 0.6, metalness: 0.35 });
  const glow = material({
    color: "#8f4dff",
    emissive: new THREE.Color("#8f4dff"),
    emissiveIntensity: 1.2,
  });
  const box = (
    parent: THREE.Object3D,
    mat: THREE.Material,
    w: number,
    h: number,
    d: number,
    px: number,
    py: number,
    pz: number,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    ctx.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const root = new THREE.Group();
  root.position.set(x, 0, z);
  root.rotation.y = LAMP_STAND.turn;
  ctx.group.add(root);

  const column = new THREE.Group();
  root.add(column);
  box(column, stone, 0.6, 0.1, 0.6, 0, 0.05, 0);
  box(column, stone, 0.3, height - 0.18, 0.3, 0, 0.1 + (height - 0.18) / 2, 0);
  box(column, stone, 0.5, 0.08, 0.5, 0, height - 0.04, 0);
  box(column, glow, 0.52, 0.02, 0.52, 0, height - 0.09, 0);

  const solid = {
    x: ctx.room.center.x + x,
    z: ctx.room.center.z + z,
    w: 0.6,
    d: 0.6,
    y0: 0,
    y1: height,
    rot: LAMP_STAND.turn,
  };
  ctx.obstacles.push(solid);

  const taken = () => !game.pickups.some((p) => p.item === "uvLamp");
  const end = SINK_DELAY + SINK_TIME;
  let time = taken() ? end : 0;

  const pose = (): void => {
    const sink = THREE.MathUtils.smootherstep(time, SINK_DELAY, end);
    column.position.y = -(height + 0.05) * sink;
    root.visible = sink < 1;
    const top = height * (1 - sink);
    solid.y0 = top > 0.08 ? 0 : -2;
    solid.y1 = top > 0.08 ? top : -1;
  };
  pose();

  return {
    update(dt: number, player: RoomPlayerState): void {
      if (time >= end || !taken()) return;
      const before = time;
      time = Math.min(end, time + dt);
      const crossed = (at: number) => before < at && time >= at;
      if (crossed(SINK_DELAY)) player.mechanical("standDown");
      pose();
    },
  };
}

export const UV_CODE = '4180';

function createInfoCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = 'rgba(126, 231, 255, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, 32, canvas.width - 64, canvas.height - 64);

    ctx.fillStyle = 'rgba(214, 232, 248, 0.92)';
    ctx.font = '600 46px Segoe UI';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('05 · Frekans paneli', canvas.width / 2, 130);
    ctx.font = '32px Segoe UI';
    ctx.fillText('Dört hane · UV arşiv kaydı', canvas.width / 2, 414);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createUvCodeTexture(codeText: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(235, 195, 255, 1)';
    ctx.font = 'bold 162px Segoe UI';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(codeText, canvas.width / 2, canvas.height / 2 - 18);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildRoom01Uv(
  room: RoomState,
  radius: number,
  wallHeight: number
): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'room-override-1-uv';
  group.position.set(room.center.x, 0, room.center.z);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const obstacles: Box[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const boardZ = -radius * 0.56;
  const boardY = Math.min(wallHeight - 1.35, 2.25);

  const darkMetal = trackMat(new THREE.MeshStandardMaterial({ color: '#0d1117', metalness: 0.75, roughness: 0.45 }));
  const brushedSteel = trackMat(new THREE.MeshStandardMaterial({ color: '#2b3340', metalness: 0.8, roughness: 0.38 }));
  const slatePanel = trackMat(new THREE.MeshStandardMaterial({ color: '#07090d', metalness: 0.2, roughness: 0.9 }));
  const cableMat = trackMat(new THREE.MeshStandardMaterial({ color: '#171221', metalness: 0.2, roughness: 0.8 }));
  const ledMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a2ca8',
      emissive: new THREE.Color('#3b147a'),
      emissiveIntensity: 0.45,
      roughness: 0.4,
    })
  );
  const plinthGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.24, 0.9));
  const plinth = new THREE.Mesh(plinthGeo, darkMetal);
  plinth.position.set(0, 0.12, boardZ);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  group.add(plinth);
  obstacles.push({ x: room.center.x, z: room.center.z + boardZ, w: 3.8, d: 0.9, y0: 0, y1: 0.24 });

  const legGeo = trackGeo(new THREE.BoxGeometry(0.22, boardY - 0.12, 0.16));
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(legGeo, brushedSteel);
    leg.position.set(side * 1.56, (boardY - 0.12) / 2 + 0.12, boardZ - 0.16);
    leg.castShadow = true;
    leg.receiveShadow = true;
    group.add(leg);
    obstacles.push({ x: room.center.x + side * 1.56, z: room.center.z + boardZ - 0.16,
      w: 0.22, d: 0.16, y0: 0.12, y1: boardY });
  }

  const frameBackGeo = trackGeo(new THREE.BoxGeometry(3.55, 1.85, 0.42));
  const frameBack = new THREE.Mesh(frameBackGeo, darkMetal);
  frameBack.position.set(0, boardY, boardZ - 0.14);
  frameBack.castShadow = true;
  frameBack.receiveShadow = true;
  group.add(frameBack);
  obstacles.push({ x: room.center.x, z: room.center.z + boardZ - 0.12,
    w: 3.55, d: 0.47, y0: boardY - 0.925, y1: boardY + 0.925 });
  for (const x of [-1.25, 0, 1.25]) {
    const rearRib = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 1.48, 0.13)), brushedSteel);
    rearRib.position.set(x, boardY, boardZ - 0.36);
    group.add(rearRib);
  }

  const innerGeo = trackGeo(new THREE.BoxGeometry(3.16, 1.54, 0.06));
  const inner = new THREE.Mesh(innerGeo, slatePanel);
  inner.position.set(0, boardY, boardZ + 0.06);
  inner.receiveShadow = true;
  group.add(inner);

  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8));
  boltGeo.rotateX(Math.PI / 2);
  for (const sx of [-1.66, 1.66]) {
    for (const sy of [-0.8, 0.8]) {
      const bolt = new THREE.Mesh(boltGeo, brushedSteel);
      bolt.position.set(sx, boardY + sy, boardZ + 0.11);
      group.add(bolt);
    }
  }

  const railGeo = trackGeo(new THREE.BoxGeometry(3.44, 0.08, 0.07));
  for (const sy of [-0.88, 0.88]) {
    const rail = new THREE.Mesh(railGeo, brushedSteel);
    rail.position.set(0, boardY + sy, boardZ + 0.11);
    group.add(rail);
  }

  const cableGeo = trackGeo(new THREE.CylinderGeometry(0.035, 0.035, boardY, 10));
  for (const side of [-1, 1]) {
    const cable = new THREE.Mesh(cableGeo, cableMat);
    cable.position.set(side * 1.15, boardY / 2, boardZ - 0.12);
    group.add(cable);
  }

  const ledBarGeo = trackGeo(new THREE.BoxGeometry(1.4, 0.045, 0.045));
  const ledBar = new THREE.Mesh(ledBarGeo, ledMat);
  ledBar.position.set(0, boardY + 0.96, boardZ + 0.12);
  group.add(ledBar);

  const infoTex = createInfoCanvasTexture();
  const uvCodeTex = createUvCodeTexture(UV_CODE.split('').join(' - '));
  textures.push(infoTex, uvCodeTex);

  const infoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: infoTex,
      transparent: true,
      depthWrite: false,
    })
  );

  const infoPlaneGeo = trackGeo(new THREE.PlaneGeometry(3.04, 1.44));
  const infoPlane = new THREE.Mesh(infoPlaneGeo, infoMat);
  infoPlane.position.set(0, boardY, boardZ + 0.096);
  infoPlane.renderOrder = 1;
  group.add(infoPlane);

  const boardNormal = new THREE.Vector3(0, 0, 1);

  const uvMaterial = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uMap: { value: uvCodeTex },
        uUvActive: { value: 0 },
        uUvOrigin: { value: new THREE.Vector3() },
        uUvDir: { value: new THREE.Vector3(0, 0, -1) },
        uBoardNormal: { value: boardNormal },
        uTime: { value: 0 },
        uEdge: { value: 0.84 },
        uRange: { value: CONFIG.player.uvRange },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uUvActive;
        uniform vec3 uUvOrigin;
        uniform vec3 uUvDir;
        uniform vec3 uBoardNormal;
        uniform float uTime;
        uniform float uEdge;
        uniform float uRange;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          if (uUvActive < 0.02) discard;

          vec4 tex = texture2D(uMap, vUv);
          if (tex.a < 0.08) discard;

          vec3 toPoint = vWorldPos - uUvOrigin;
          float dist = length(toPoint);
          if (dist < 0.0001 || dist > uRange) discard;

          vec3 beamDir = normalize(uUvDir);
          vec3 rayDir = toPoint / dist;

          float facing = dot(-beamDir, normalize(uBoardNormal));
          if (facing < 0.05) discard;

          float spot = dot(rayDir, beamDir);
          float cone = smoothstep(uEdge, mix(uEdge, 1.0, 0.5), spot);
          float nearMask = 1.0 - smoothstep(uRange * 0.8, uRange, dist);
          float pulse = 0.92 + 0.08 * sin(uTime * 5.0);

          float reveal = cone * nearMask * pulse * uUvActive * 1.7;
          if (reveal < 0.03) discard;

          vec3 glowColor = vec3(0.88, 0.58, 1.0) * tex.rgb;
          gl_FragColor = vec4(glowColor * reveal, clamp(tex.a * reveal, 0.0, 1.0));
          #include <colorspace_fragment>
        }
      `,
    })
  );

  const secretPlaneGeo = trackGeo(new THREE.PlaneGeometry(3.04, 1.44));
  const secretPlane = new THREE.Mesh(secretPlaneGeo, uvMaterial);
  secretPlane.position.set(0, boardY, boardZ + 0.105);
  secretPlane.renderOrder = 2;
  group.add(secretPlane);

  const boardCenter = new THREE.Vector3(room.center.x, boardY, room.center.z + boardZ + 0.105);
  const direction = new THREE.Vector3();
  let reading = 0;
  const signal = beacon(group, 0, boardY + 1.12, boardZ + 0.15);
  let elapsed = 0;

  return {
    group,
    obstacles,
    update: (dt, uv, player) => {
      const pending = player.roomId === room.id && !game.codeSolved && !game.listenDone[2];
      if (pending) {
        direction.subVectors(boardCenter, uv.origin);
        const visible = uv.active && direction.length() < CONFIG.player.uvRange * 0.92
          && uv.direction.z < -0.05 && direction.normalize().dot(uv.direction) > Math.cos(CONFIG.player.uvAngle * 0.75);
        reading = visible ? reading + dt : 0;
        if (reading >= 0.35) {
          game.codeSolved = true;
          saveGame();
          player.cue('solve');
        }
      } else reading = 0;
      signal(dt, pending && !game.codeSolved);
      elapsed += dt;
      uvMaterial.uniforms.uTime.value = elapsed;
      const level = uvMaterial.uniforms.uUvActive;
      level.value = THREE.MathUtils.damp(level.value, uv.active ? 1 : 0, 12, dt);
      uvMaterial.uniforms.uEdge.value = Math.cos(CONFIG.player.uvAngle);
      uvMaterial.uniforms.uRange.value = CONFIG.player.uvRange;
      uvMaterial.uniforms.uUvOrigin.value.copy(uv.origin);
      uvMaterial.uniforms.uUvDir.value.copy(uv.direction);
      ledMat.emissiveIntensity = uv.active ? 1.1 + Math.sin(elapsed * 6) * 0.15 : 0.22;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

const room01: RoomModule = { id: 1, build: buildRoom01Uv };

const WANT = [1, 2, 3, 4, 5];
const ECHO_LAYOUT = {
  tunel: { x: 0, z: -4.4, donus: 90 },
  bariyer: { x: 2.1, z: 7.8, donus: 0 },
  kule: { x: -4.2, z: 7.2, donus: 0 },
  kaide: { x: 0, z: 0 },
  tablo: { x: 5.05, z: 8.75, donus: -150 },
  halkalar: [[0, -7.4], [8, -3.2], [5.6, 6.4], [0, 7.8], [-4.4, 4.4]],
  yollar: [[0, -2.4, 0, -6.4], [1.6, -7.7, 7, -4.6], [8.6, -1.6, 6.4, 4.8]],
};
const MARKS = ECHO_LAYOUT.halkalar;
const PATHS = ECHO_LAYOUT.yollar;

function buildRoom02(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.position.set(room.center.x, 0, room.center.z);
  const course = new THREE.Group();
  group.add(course);

  const std = (color: string, glow = 0, metalness = 0.6) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.35, emissive: color, emissiveIntensity: glow });
  const hull = std('#27324a'), trim = std('#8fa4c8'), neon = ECHO_COLORS.map((c) => std('#' + c.getHexString(), 0.9));

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = course) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cube = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

  const obstacles: Box[] = [];
  const parts: { box: Box; y0: number; y1: number }[] = [];
  type Place = { x: number; z: number; donus: number };
  const structure = (at: Place) => {
    const g = new THREE.Group();
    const rot = THREE.MathUtils.degToRad(at.donus);
    g.position.set(at.x, 0, at.z);
    g.rotation.y = rot;
    course.add(g);
    const world = (lx: number, lz: number) => ({
      x: room.center.x + at.x + lx * Math.cos(rot) + lz * Math.sin(rot),
      z: room.center.z + at.z - lx * Math.sin(rot) + lz * Math.cos(rot),
    });
    const solid = (lx: number, lz: number, w: number, d: number, y0: number, y1: number) => {
      const box = { ...world(lx, lz), w, d, rot, y0: -9, y1: -9 };
      obstacles.push(box);
      parts.push({ box, y0, y1 });
    };
    return { g, rot, world, solid };
  };

  const tunnel = structure(ECHO_LAYOUT.tunel);
  for (const x of [-1.5, -0.5, 0.5, 1.5]) {
    for (const z of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.11, 0.15, 1.6, 8), hull, x, 0.8, z, tunnel.g);
      add(new THREE.TorusGeometry(0.15, 0.03, 8, 20), neon[1], x, 0.25, z, tunnel.g).rotation.x = Math.PI / 2;
      tunnel.solid(x, z, 0.25, 0.25, 0, 1.75);
    }
    add(cube(0.4, 0.28, 2.2), hull, x, 1.6, 0, tunnel.g);
    add(cube(0.42, 0.05, 1.8), neon[1], x, 1.47, 0, tunnel.g);
    tunnel.solid(x, 0, 0.4, 2.2, 1.45, 1.75);
  }

  [3, 5].forEach((count, n) => {
    const [x0, z0, x1, z1] = PATHS[n + 1];
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const g = new THREE.Group();
      g.position.set(x0 + (x1 - x0) * t, 0.06, z0 + (z1 - z0) * t);
      g.rotation.y = Math.atan2(x1 - x0, z1 - z0);
      for (const s of [-1, 1]) add(cube(0.14, 0.04, 0.8), neon[n + 2], s * 0.26, 0, 0, g).rotation.y = -s * 0.75;
      course.add(g);
    }
  });

  const barrier = structure(ECHO_LAYOUT.bariyer);
  add(cube(0.22, 0.14, 1.9), neon[4], 0, 0.5, 0, barrier.g);
  for (const z of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.1, 0.18, 1.5, 8), trim, 0, 0.75, z, barrier.g);
    add(new THREE.OctahedronGeometry(0.18), neon[4], 0, 1.7, z, barrier.g);
  }
  barrier.solid(0, 0, 0.25, 2, 0, 0.55);

  const tower = structure(ECHO_LAYOUT.kule);
  add(cube(1.4, 2.3, 1.9), hull, 0, 1.15, 0, tower.g);
  add(cube(1.5, 0.1, 2), trim, 0, 2.35, 0, tower.g);
  tower.solid(0, 0, 1.5, 2, 0, 2.4);
  const { mesh: ladderMesh, ladder } = createLadder(
    { ...tower.world(0.75, 0), rot: tower.rot, height: 2.4 }, trim, neon[5],
  );
  ladderMesh.position.x = 0.75;
  tower.g.add(ladderMesh);

  const { uniforms, floorGeo, material } = echoFloor(radius);
  add(floorGeo, material, 0, 0.02, 0, group);
  const mark = add(new THREE.TorusGeometry(1.1, 0.05, 8, 48), std('#ffffff', 1), 0, 0.09, 0, group);
  mark.rotation.x = Math.PI / 2;

  const PX = ECHO_LAYOUT.kaide.x, PZ = ECHO_LAYOUT.kaide.z;
  const profile = [[0, 0], [0.95, 0], [0.9, 0.08], [0.42, 0.2], [0.2, 0.45], [0.22, 0.75], [0.55, 0.92], [0.5, 0.98], [0, 0.95]];
  add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), std('#cfd8ea', 0.08, 0.85), PX, 0, PZ, group);
  const halos = [[0.56, 0.99], [0.97, 0.05], [0.24, 0.6]].map(([r0, y]) => {
    const h = add(new THREE.TorusGeometry(r0, 0.025, 8, 64), neon[1], PX, y, PZ, group);
    h.rotation.x = Math.PI / 2;
    return h;
  });
  obstacles.push({ x: room.center.x + PX, z: room.center.z + PZ, w: 1.2, d: 1.2, y0: 0, y1: 1 });
  const headset = createItemModel('headset');
  headset.name = 'reward-headset';
  const fly = createItemModel('headset');
  fly.visible = false;
  group.add(headset, fly);

  const wall = new THREE.Group();
  wall.position.set(ECHO_LAYOUT.tablo.x, 0, ECHO_LAYOUT.tablo.z);
  wall.rotation.y = THREE.MathUtils.degToRad(ECHO_LAYOUT.tablo.donus);
  group.add(wall);
  add(cube(6.2, 2.4, 0.08), std('#0b1020'), 0, 2.4, 0, wall);
  const bars = WANT.flatMap((lv, i) =>
    [0, 1, 2, 3, 4].map((b) => {
      const h = lv * 0.34 * (1 - Math.abs(b - 2) * 0.25);
      const m = add(cube(0.12, h, 0.06), neon[lv], -2.4 + i * 1.2 + (b - 2) * 0.18, 2.4, 0.08, wall);
      return { m, i, b };
    }),
  );

  const climbSignal = beacon(group, ECHO_LAYOUT.kule.x, ladder.top + 0.42, ECHO_LAYOUT.kule.z);
  const meter = document.createElement('div');
  meter.className = 'q-timer course-meter';
  meter.setAttribute('role', 'status');
  const tally = document.createElement('b');
  const line = document.createElement('i');
  meter.append(tally, line);
  document.getElementById('app')?.append(meter);
  const startSignal = beacon(group, PX, 1.34, PZ);
  const signal = beacon(headset, 0, new THREE.Box3().setFromObject(headset).max.y + 0.15, 0, 'take', 1/2.2);
  let up = false, rise = 0, step = 0, progress = 0, wrong = 0, clock = 0, next = 0, slot = 0;
  let jumped = false, topped = false;
  let peakY = 0, inside = false, open = game.soundSolved ? 1 : 0, taken = game.headsetTaken, flight = 1;
  const promptAt = new THREE.Vector3(room.center.x + PX, 1.4, room.center.z + PZ);
  const canTake = () => game.soundSolved && !game.headsetTaken && inside && Math.hypot(local.x-PX,local.z-PZ)<2.2;
  let collect=false;
  const canStart = () => inside && !up && rise === 0 && flight >= 1 && (!game.soundSolved || taken) && Math.hypot(local.x - PX, local.z - PZ) < 1.9;
  const last = new THREE.Vector3(), local = new THREE.Vector3();
  let toggle = false, shown = 0, shownFor = 0;
  const onKey = (e: KeyboardEvent) => {
    if(!matchesAction(e, 'interact')||e.repeat) return;
    if(canTake()) collect=true;
    else if(canStart()) toggle=true;
  };
  window.addEventListener('keydown', onKey);

  const ripple = (level: number, x = local.x, z = local.z) =>
    uniforms.rip.value[slot++ % ECHO_RIPPLES].set(x, z, clock, level);

  return {
    group,
    obstacles,
    ladders: [ladder],
    prompt: () =>
      canTake() ? {title:"Kulaklık",at:promptAt,ready:true} : canStart()
        ? { title: 'Parkuru başlat', at: promptAt, ready: true }
        : null,
    update: (dt, _uv, player) => {
      clock += dt;
      uniforms.time.value = clock;
      inside = player.roomId === room.id;
      local.copy(player.position).sub(group.position);
      const dist = Math.hypot(local.x - last.x, local.z - last.z);
      const y = local.y;

      peakY = Math.max(peakY, y);
      const impact = inside && player.impact;
      const level = impact ? (peakY - y > 1.6 ? 5 : 4) : inside ? player.noise : 0;
      if (impact || Math.abs(y - last.y) < 0.001) peakY = y;
      last.copy(local);

      if (impact) {
        ripple(level);
        ripple(level, local.x + 0.01);
      } else if (level > 0 && clock >= next) {
        ripple(level);
        next = clock + [0, 0.55, 0.38, 0.24, 0.3][level];
      }

      if (toggle) {
        toggle = false;
        up = true;
        step = progress = wrong = 0;
        jumped = topped = false;
        ripple(0, PX, PZ);
        player.mechanical('doorOpen');
      }

      if (up && rise === 1 && inside && step < WANT.length) {
        const want = WANT[step];
        let done = false;
        if (step < 3) {
          const inRing = Math.hypot(local.x - MARKS[step][0], local.z - MARKS[step][1]) < 1.2;
          const [x0, z0, x1, z1] = PATHS[step];
          const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
          const t = THREE.MathUtils.clamp(((local.x - x0) * dx + (local.z - z0) * dz) / (len * len), 0, 1);
          const onPath = Math.hypot(local.x - x0 - dx * t, local.z - z0 - dz * t) < 1.2;
          if (onPath || inRing) {
            if (level === want) {
              progress = Math.min(1, progress + dist / (len * 0.65));
              wrong = 0;
            } else if (level > 0) wrong += dt;
            if (wrong > 0.8) {
              progress = wrong = 0;
              for (let k = 0; k < 3; k++) ripple(4);
              player.cue('fail');
            }
          }
          done = inRing && progress >= 0.5 && wrong < 0.2;
        } else if (step === 3) {
          const { x, z } = ECHO_LAYOUT.bariyer;
          if (y >= 0.54 && Math.abs(local.x - x) < 0.5 && Math.abs(local.z - z) < 1) jumped = true;
          done = jumped && local.x < x - 0.3 && y < 0.3;
          if (y < 0.3) jumped = false;
        } else {
          topped ||= y >= ladder.top - 0.01 &&
            Math.hypot(player.position.x - ladder.exitX, player.position.z - ladder.exitZ) < 0.45;
          done = topped && impact && y <= 0.05 && level === 5;
        }
        if (done) {
          ripple(want, MARKS[step][0], MARKS[step][1]);
          step++;
          progress = wrong = 0;
          jumped = false;
          if (step === WANT.length) {
            game.soundSolved = true;
            for (let i = 0; i < 6; i++) ripple(i, 0, 0);
            player.cue('solve');
          } else player.cue('step', 1 + step * 0.14);
        }
      }
      if (collect && canTake()) {
        game.headsetTaken = true;
        saveGame();
        player.act('reach');
        player.device('reveal', 0.8);
      }
      collect=false;
      if (up && step === WANT.length) up = false;

      if (up && !inside) {
        up = false;
        player.mechanical('doorClose');
      }

      rise = THREE.MathUtils.clamp(rise + (up ? dt : -dt) / 1.2, 0, 1);
      const k = THREE.MathUtils.smoothstep(rise, 0, 1);
      course.visible = rise > 0;
      ladder.active = rise === 1;
      course.scale.y = Math.max(0.001, k);
      for (const p of parts) {
        p.box.y0 = rise === 1 ? p.y0 : -9;
        p.box.y1 = rise === 1 ? p.y1 : -9;
      }

      const active = up && step < WANT.length;
      meter.classList.toggle('on', inside && active);
      const label = topped ? '↓ YERE ATLA' : `↗ PARKUR · ${step} / ${WANT.length}`;
      if (tally.textContent !== label) tally.textContent = label;
      line.style.transform = `scaleX(${(step + (topped ? 0.5 : 0)) / WANT.length})`;
      climbSignal(dt, inside && active && step === 4 && !topped);
      echoLesson.step = inside && active && rise === 1 ? (topped ? WANT.length : step) : -1;
      const [mx, mz] = active ? MARKS[step] : [PX, PZ];
      mark.visible = active && step < 3;
      mark.position.set(mx, 0.09, mz);
      mark.material = neon[active ? WANT[step] : game.soundSolved ? 2 : 1];
      mark.scale.setScalar(1 + 0.04 * Math.sin(clock * 4));
      open = THREE.MathUtils.clamp(open + (game.soundSolved ? dt / 1.6 : -dt), 0, 1);
      const lift = THREE.MathUtils.smoothstep(open, 0, 1);
      headset.visible = game.soundSolved && !game.headsetTaken;
      startSignal(dt, inside && !up && !game.soundSolved);
      signal(dt, inside && headset.visible && lift > 0.9);
      headset.position.set(PX, 1 + lift * 0.65 + Math.sin(clock * 2) * 0.05, PZ);
      headset.scale.setScalar(0.5 + lift * 1.7);
      headset.rotation.y += dt * 1.2;
      halos.forEach((h, i) => h.scale.setScalar(1 + 0.02 * Math.sin(clock * 3 + i)));
      if (game.headsetTaken && !taken) {
        taken = true;
        flight = 0;
        ripple(5, PX, PZ);
      }
      flight = Math.min(1, flight + dt / 0.8);
      fly.visible = flight < 1;
      fly.position.lerpVectors(headset.position, local.clone().setY(local.y + 1.7), THREE.MathUtils.smoothstep(flight, 0, 1));
      fly.position.y += Math.sin(flight * Math.PI) * 0.7;
      fly.scale.setScalar(2.2 - flight * 1.2);
      fly.rotation.y += dt * 9;
      shownFor = Math.max(0, shownFor - dt);
      if (level > 0) {
        shown = level;
        shownFor = level >= 4 ? 0.8 : 0.3;
      }
      const sound = shownFor > 0 ? shown : -1;
      for (const { m, i, b } of bars) m.scale.y = WANT[i] === sound ? 1 + 0.5 * Math.sin(clock * 12 - b) : 1;
    },
    dispose: () => {
      meter.remove();
      window.removeEventListener('keydown', onKey);
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.parent !== headset) o.geometry.dispose();
      });
    },
  };
}

const room02: RoomModule = { id: 2, build: buildRoom02 };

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

  let elapsed = 0;
  let haze = 0;
  let storm = 0;
  let calm = 0;
  const last = new THREE.Vector3();
  let hasLast = false;

  return {
    group,
    obstacles: [],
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
      const settling = calm > 0.14;
      if (moving) storm = Math.min(crouch ? Math.max(storm, 0.4) : 1, storm + move * dt * 0.3);
      else if (settling) storm = Math.max(0, storm - dt * 0.5);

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
            act[i] = Math.max(0, act[i] - dt * (0.36 + seed[i] * 0.3));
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

      dust.cover = THREE.MathUtils.smoothstep(haze, 0.04, 0.48);
      dust.blind = inside ? dust.cover : 0;
    },
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      dotTex.dispose();
    },
  };
}

export const dust = { cover: 0, blind: 0 };

const room03: RoomModule = { always: true, id: 3, build: buildRoom03Dust };

function buildRoom04Workshop(room: RoomState, radius: number): RoomRuntime {
  const group = new THREE.Group();
  group.name = 'workshop';
  group.position.set(room.center.x, 0, room.center.z);

  const signal = beacon(group, BENCH.x, 1.56, BENCH.z);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const obstacles: Box[] = [];

  const mat = (color: string, metalness = 0.05, roughness = 0.85) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    materials.push(m);
    return m;
  };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const solid = (x: number, z: number, w: number, d: number, h: number) =>
    obstacles.push({ x: room.center.x + x, z: room.center.z + z, w, d, y0: 0, y1: h });

  const wood = mat('#8a6240');
  const darkWood = mat('#5c4332');
  const steel = mat('#aab6c4', 0.85, 0.3);

  const BX = BENCH.x;
  const BZ = BENCH.z;
  add(box(2.4, 0.12, 1), wood, BX, 0.84, BZ);
  add(box(2.1, 0.06, 0.8), darkWood, BX, 0.3, BZ);
  for (const sx of [-1.08, 1.08]) for (const sz of [-0.4, 0.4]) add(box(0.12, 0.78, 0.12), darkWood, BX + sx, 0.39, BZ + sz);
  solid(BX, BZ, 2.4, 1, 0.9);
  add(box(0.22, 0.14, 0.18), steel, BX + 1.05, 0.97, BZ + 0.35);

  const chalk = mat('#cfe3f5');
  for (let i = -3; i <= 3; i++) add(box(0.016, 0.008, 0.48), chalk, BX + i * 0.18, 0.905, BZ);
  for (const z of [-0.24, 0.24]) add(box(1.16, 0.008, 0.018), chalk, BX, 0.906, BZ + z);
  for (const x of [-0.65, 0.65]) add(box(0.11, 0.008, 0.64), chalk, BX + x, 0.905, BZ);

  const hammer = new THREE.Group();
  hammer.position.set(BX - 0.85, 0.94, BZ + 0.2);
  group.add(hammer);
  add(box(0.42, 0.05, 0.05), wood, 0.21, 0, 0, hammer);
  add(box(0.09, 0.09, 0.2), steel, 0.42, 0, 0, hammer);

  const logGeo = new THREE.CylinderGeometry(0.17, 0.17, 1.6, 10).rotateX(Math.PI / 2);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) add(logGeo, wood, 2.4 + i * 0.35 + row * 0.175, 0.17 + row * 0.3, -2);
  }
  solid(2.92, -2, 1.45, 1.6, 0.95);

  add(box(1.4, 0.1, 0.16), darkWood, 1.8, 0.62, 1.8);
  for (const sx of [-0.55, 0.55]) add(box(0.1, 0.6, 0.6), darkWood, 1.8 + sx, 0.3, 1.8);
  add(logGeo, wood, 1.8, 0.82, 1.8).rotation.y = Math.PI / 2;
  solid(1.8, 1.8, 1.6, 0.6, 1);

  const closed = room.neighbors.indexOf(12);
  const angle = closed >= 0 ? room.edgeAngles[closed] : -Math.PI / 2;
  const depth = (radius * Math.sqrt(3)) / 2 - 0.35;
  const wall = new THREE.Group();
  wall.position.set(Math.cos(angle) * depth, 0, Math.sin(angle) * depth);
  wall.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
  group.add(wall);
  add(box(3.2, 1.6, 0.08), darkWood, 0, 1.9, 0, wall);
  add(box(0.9, 0.22, 0.03), steel, -0.9, 2.2, 0.07, wall).rotation.z = -0.25;
  add(new THREE.TorusGeometry(0.28, 0.05, 8, 24), mat('#c9b37e'), 0.2, 1.85, 0.09, wall);
  for (const x of [0.85, 1.05, 1.25]) {
    add(box(0.05, 0.6, 0.04), steel, x, 1.9, 0.07, wall);
    add(box(0.1, 0.18, 0.06), wood, x, 1.55, 0.08, wall);
  }

  const copper=mat('#bd7544',0.62,0.35);
  const flax=mat('#d2a568');
  const enamel=mat('#1c484d',0.48,0.33);
  const bulb=mat('#ffdc93');
  bulb.emissive.set('#ffbf64');
  bulb.emissiveIntensity=2;
  const task=new THREE.PointLight('#ffbd74',18,7,1.7);
  task.position.set(BX,2.88,BZ);
  group.add(task);
  add(new THREE.CylinderGeometry(0.02,0.02,1.7,8),steel,BX,4.18,BZ);
  add(new THREE.CylinderGeometry(0.14,0.53,0.31,16),enamel,BX,3.2,BZ);
  add(new THREE.CylinderGeometry(0.49,0.49,0.05,16),bulb,BX,3.04,BZ);
  for(const side of [-1,1]){
    add(box(2.42,0.14,0.04),copper,BX,0.81,BZ+side*0.5);
    add(box(1.08,0.25,0.78),enamel,BX+side*0.55,0.6,BZ);
    add(box(0.31,0.05,0.12),copper,BX+side*0.55,0.6,BZ+0.42);
    for(const z of [-0.4,0.4]) add(box(0.17,0.11,0.17),steel,BX+side*1.08,0.06,BZ+z);
  }
  const chips=new THREE.Group();
  const chipGeo=box(1,1,1);
  geometries.push(chipGeo);
  for(let i=0;i<28;i++){
    const t=i*2.4;
    const cut=new THREE.Mesh(chipGeo,i%2?flax:darkWood);
    cut.position.set(BX+Math.sin(t),0.902,BZ+Math.cos(i*4)*0.44);
    cut.scale.set(0.05+0.022*(i%5),0.005,0.012);
    cut.rotation.y=t;
    const chip=new THREE.Mesh(chipGeo,wood);
    chip.position.set(BX+Math.sin(t)*1.3,0.012,BZ+0.7+0.36*Math.cos(t*2));
    chip.rotation.y=t;
    chip.scale.set(0.09,0.009,0.025);
    chips.add(cut,chip);
  }
  const scraps=batchDecor(group,chips,new Set());
  const jig=new THREE.Group();
  group.add(jig);
  jig.position.set(BX,0.36,BZ);
  const spars=Array.from({length:5},(_,i)=>add(new THREE.CylinderGeometry(0.065,0.065,1.76,10).rotateZ(Math.PI/2),wood,0,0,(i-2)*0.145,jig));
  const ties=[-0.58,0.58].map(x=>add(box(0.046,0.14,0.76),flax,x,0,0,jig));
  const nails=[-0.58,0.58].flatMap(x=>[-0.26,0.26].map(z=>add(new THREE.CylinderGeometry(0.03,0.018,0.04,8),steel,x,0.08,z,jig)));
  for(const x of [-1.88,1.88]) add(box(0.13,3.12,0.72),enamel,x,1.56,0.24,wall);
  for(const y of [0.18,0.92,2.87]) add(box(3.8,0.1,0.74),wood,0,y,0.24,wall);
  for(let i=0;i<7;i++){
    add(box(0.4,0.34,0.59),i%2?darkWood:wood,-1.41+i*0.47,0.43,0.28,wall);
    add(box(0.18,0.074,0.02),copper,-1.41+i*0.47,0.46,0.58,wall);
  }
  for(let i=0;i<6;i++) add(new THREE.TorusGeometry(0.31,0.031,7,22),flax,0.19,1.84,0.16+i*0.058,wall);
  for(let i=0;i<4;i++){
    const x=-1.43+i*0.27;
    add(box(0.075,0.66,0.09),wood,x,1.6,0.15,wall);
    add(box(0.17,0.22,0.068),steel,x,1.98,0.15,wall);
  }
  const rack=wall.localToWorld(new THREE.Vector3(0,0,0.24));
  obstacles.push({x:rack.x,z:rack.z,w:3.9,d:0.75,y0:0,y1:3.12,rot:wall.rotation.y});
  let work = 0;
  let wasBuilt = game.crafted;

  const paint = (m: THREE.MeshStandardMaterial, color: string, glow: number) => {
    m.color.set(color);
    m.emissive.set(color);
    m.emissiveIntensity = glow;
  };

  return {
    group,
    obstacles,
    update: (dt, _uv, player) => {
      const built = game.crafted;
      jig.visible=!built;
      const { wood: logs, rope: ropes, nails: fasteners } = game.counts;
      spars.forEach((m,i) => m.visible = i < Math.floor(spars.length * logs / BRIDGE_COST.wood));
      ties.forEach((m,i) => m.visible = i < ropes && logs > 0);
      for (const m of nails) m.visible = fasteners > 0 && logs > 0;
      const ready = logs >= BRIDGE_COST.wood && ropes >= BRIDGE_COST.rope && fasteners >= BRIDGE_COST.nails;
      const carrying = game.slots.some(item => item && item in BRIDGE_COST);
      signal(dt, !built && (game.benchSeen ? carrying || ready : game.lessons.includes('bridgeSeen')));
      if (built && !wasBuilt) work = 2.4;
      wasBuilt = built;

      const before = work;
      work = Math.max(0, work - dt);
      if (Math.ceil(before / 0.4) !== Math.ceil(work / 0.4)) player.cue('step', 0.7);
      hammer.rotation.z = work > 0 ? Math.abs(Math.sin(work * Math.PI * 2.5)) * 1.1 : 0;

      paint(chalk, built ? '#4dff9a' : '#7ce3ff', built ? 1 : 0.6);
    },
    dispose: () => {
      scraps.dispose();
      task.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

const room04: RoomModule = { id: 4, build: buildRoom04Workshop };

const FREQUENCY_LAYOUT = {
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
  const hatchAt = FREQUENCY_LAYOUT.kapak;
  setZone(ZONE.boiler, room.center.x, room.center.z, (radius * Math.sqrt(3)) / 2, 0.62, '#1b100c', 0.03);

  const hidden = FREQUENCY_LAYOUT.izler.flatMap((iz) => (iz.kayma === undefined ? [] : [[iz.aci, iz.kayma] as const]));
  const decor = buildDecor(group, kit, room.center.x, room.center.z, face, wallHeight, hidden, CONFIG.world.showCeiling);
  const receiverLamp = kit.flat('#df9b4e');
  const receiverX = hatchAt.x + PIT.w / 2 + 0.21;
  kit.mesh(group, kit.mats.iron, new THREE.BoxGeometry(0.25, 0.13, 0.26), receiverX, 0.065, hatchAt.z);
  kit.mesh(group, receiverLamp, new THREE.SphereGeometry(0.08, 12, 8), receiverX, 0.135, hatchAt.z);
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

  const sources = FREQUENCY_LAYOUT.izler.map((iz) => {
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
      return {
        title: 'Servis kapağı',
        at: new THREE.Vector3(hx, 0.7, hz),
        ready: free,
        go: free,
        needs: free ? undefined : [{ label: 'Frekans kilidi', met: false }],
      };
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
      const linked = frequencyLinkReady();
      const worn = game.headsetOn && step < COUNT && linked;
      const powered = coilPowered();
      receiverLamp.color.setHex(!powered ? 0x3a4548 : step >= COUNT ? 0x74e9ac : linked ? 0x91dbea : 0xdf9b4e);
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

const room05: RoomModule = {
  id: 5,
  build: buildRoom05,
  get floor() {
    return { color: '#2a211e', hole: { ...FREQUENCY_LAYOUT.kapak, w: PIT.w, d: PIT.d } };
  },
};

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
  const portalMat = riftSurface(null, true);
  const veinMats: THREE.MeshBasicMaterial[] = [];
  const shardGeo = new THREE.OctahedronGeometry(1);
  const shardMat = new THREE.MeshBasicMaterial({ color: '#8f55d9' });
  const tipMat = new THREE.MeshBasicMaterial({ color: '#e5c4ff' });
  const rimShards = (mat: THREE.Material, phase: number) => {
    const across = 7, up = 11;
    const spots: [number, number, number][] = [];
    for (let i = 0; i < across; i++) spots.push([((i + .5) / across - .5) * width, height / 2, Math.PI / 2]);
    for (let i = 0; i < up; i++) for (const side of [-1, 1]) spots.push([side * width / 2, ((i + .5) / up - .5) * height, 0]);
    const chosen = spots.filter((_, i) => (i % 3 === 0) === !!phase);
    const mesh = new THREE.InstancedMesh(shardGeo, mat, chosen.length);
    const dummy = new THREE.Object3D();
    chosen.forEach(([x, y, turn], i) => {
      const jut = Math.abs(Math.sin(i * 5.3 + phase * 2));
      dummy.position.set(x, y, 0);
      dummy.rotation.set(0, 0, turn + Math.sin(i * 7) * .25);
      dummy.scale.set(.035 + jut * .035, .09 + jut * .13, .05);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    return mesh;
  };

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
    portal.add(rimShards(shardMat, 0), rimShards(tipMat, 1));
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
        if (inside && !stable(link.dial, link.edge) && side < width / 2 && link.before < edge && along >= edge) {
          const roll = Math.random();
          const candidates = roll < 0.4 ? [0] : roll < 0.7 ? CHEST_ROOMS.filter(id => game.visited.includes(id))
            : Array.from(sessionVisited).filter(id => id !== 0 && id !== room.id && !CHEST_ROOMS.includes(id));
          target = candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
        }
        link.before = inside ? along : Infinity;
      }
      return target;
    },
    dispose: () => {
      links.forEach((l) => l.sign.dispose());
      veinMats.forEach((m) => m.dispose());
      portalGeo.dispose(); veinGeo.dispose(); portalMat.dispose();
      shardGeo.dispose(); shardMat.dispose(); tipMat.dispose();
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
      if (target !== null && state.previewTime === undefined) state.rift?.(target, true);
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      fx.dispose();
      anchors.dispose();
      doors.dispose();
    },
  };
}

const room06: RoomModule = { id: 6, build };

const DOOR_20 = 60;
const SPOTS = [-3.9, 3.0, 4.8];
const DUST = 70;

function buildRoom07(room: RoomState, radius: number): RoomRuntime {
  const kit = createRoomKit(room, radius, 'room-07-scratch');
  const { group, add, mat, light, decal, keep, face, apothem } = kit;
  setZone(ZONE.scratch, room.center.x, room.center.z, apothem, 0.55, '#0b0d14', 0.022);

  const iron = mat('#3a3d44', 0.55, 0.7);
  const rust = mat('#6b4636', 0.8, 0.4);

  const floorMark = (mesh: THREE.Mesh, deg: number, u: number, inset: number, y = 0.014): void => {
    const p = onWall(face, deg, u, inset);
    mesh.position.set(p.x, y, p.z);
    mesh.rotation.set(-Math.PI / 2, p.rot, 0, 'YXZ');
  };

  const blood = decal(2.2, 1.8, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(92,6,12,0.92)';
    const blob = (x: number, y: number, r: number): void => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let i = 0; i < 26; i++) blob(w / 2 + (Math.random() - 0.5) * w * 0.55, Math.random() * h * 0.3, 10 + Math.random() * 26);
    for (let i = 0; i < 40; i++) blob(w / 2 + (Math.random() - 0.5) * w * 0.8, h * 0.3 + Math.random() * h * 0.65, 2 + Math.random() * 7);
  });
  floorMark(blood, DOOR_20, 0, 0.9, 0.016);

  const noteAt = onWall(face, DOOR_20, -4.5, 0.93);
  const page = noteStand(kit, room, noteAt.x, noteAt.z, {
    title: 'Bekçinin Notu', text: 'GÖZLERİNİ ALDIK. HÂLÂ DUYUYOR.', facing: noteAt.rot, mark: 'I',
    onRead: () => { game.journalRead = true; saveGame(); },
  });

  const bucket = add(new THREE.CylinderGeometry(0.22, 0.17, 0.42, 12, 1, true), rust, -5.2, 0.2, 3.6);
  bucket.rotation.z = 1.45;
  (bucket.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const link = keep(new THREE.TorusGeometry(0.09, 0.022, 6, 12));
  for (let i = 0; i < 14; i++) add(link, iron, -4.2 + i * 0.14, 0.04, 3.1 + Math.sin(i * 0.8) * 0.2).rotation.x = i % 2 ? 1.57 : 0.7;

  const roof = CONFIG.world.wallHeight;
  const lampMat = light('#c8d4ee', 1, true);
  add(new THREE.SphereGeometry(0.14, 12, 8), lampMat, 0, roof - 0.68, 0);
  add(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6), iron, 0, roof - 0.44, 0);
  add(new THREE.CylinderGeometry(0.1, 0.29, 0.14, 16, 1, true), iron, 0, roof - 0.57, 0);
  const lamp = new THREE.PointLight('#8da4d8', 7, 11, 1.7);
  lamp.position.set(0, roof - 0.91, 0);
  group.add(lamp);

  const dustPos = new Float32Array(DUST * 3).fill(-10);
  const dustVel = new Float32Array(DUST);
  const dustGeo = keep(new THREE.BufferGeometry());
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = keep(new THREE.PointsMaterial({ color: '#cbb79a', size: 0.05, transparent: true, opacity: 0.85, depthWrite: false }));
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  group.add(dust);

  const marks = SPOTS.map((u, i) => {
    const mesh = decal(1.5, 1.6, drawClaws(3));
    const p = onWall(face, DOOR_20, u, 0.015 + i * 0.001);
    mesh.position.set(p.x, 1.45, p.z);
    mesh.rotation.y = p.rot;
    mesh.visible = false;
    return mesh;
  });

  const shed = (u: number): void => {
    for (let i = 0; i < DUST; i++) {
      const p = onWall(face, DOOR_20, u + (Math.random() - 0.5) * 1.0, 0.05 + Math.random() * 0.22);
      dustPos.set([p.x, 0.9 + Math.random() * 1.1, p.z], i * 3);
      dustVel[i] = Math.random() * 0.4;
    }
  };

  let wait = 1.6;
  let flash = 0;
  let spot = -1;
  let quiet = 0;
  let returnClaw = -1;

  const clawAt = (offset: number, y: number) => {
    const p = onWall(face, DOOR_20, SPOTS[spot] + offset, -0.48);
    return { x: room.center.x + p.x, y, z: room.center.z + p.z, cut: 2150 };
  };

  return {
    group,
    obstacles: kit.obstacles,
    prompt: page.prompt,
    update: (dt, _uv, player) => {
      page.follow(player, dt);
      const inside = player.roomId === room.id;

      if (inside) {
        wait -= dt;
        if (returnClaw >= 0) {
          returnClaw -= dt;
          if (returnClaw <= 0) {
            returnClaw = -1;
            player.device('keeperWallClaw', 0.59, clawAt(0.39, 1.23));
            flash = 0.72;
            shed(SPOTS[spot] + 0.25);
          }
        }
      } else returnClaw = -1;
      quiet = Math.max(0, quiet - dt);
      if (inside && !quiet && (player.noise >= 3 || player.impact)) wait = Math.min(wait, 0.7);
      if (inside && wait <= 0) {
        quiet = 6;
        wait = 10 + Math.random() * 6;
        spot = (spot + 1) % SPOTS.length;
        returnClaw = 0.66;
        player.device('keeperWallClaw', 0.76, clawAt(-0.27, 1.61));
        flash = 1;
        marks[spot].visible = true;
        shed(SPOTS[spot] - 0.21);
      }

      flash = Math.max(0, flash - dt * 0.9);
      marks.forEach((m, i) => m.material.color.setScalar(i === spot ? 1 + flash * 1.4 : 1));

      for (let i = 0; i < DUST; i++) {
        const k = i * 3 + 1;
        if (dustPos[k] < 0) continue;
        dustVel[i] += 2.2 * dt;
        dustPos[k] -= dustVel[i] * dt;
        if (dustPos[k] < 0.02) dustPos[k] = -10;
      }
      dustGeo.attributes.position.needsUpdate = true;
    },
    dispose: () => {
      page.dispose();
      setZone(ZONE.scratch, 0, 0, 0, 1, '#000000', 0);
      lamp.dispose();
      kit.dispose();
    },
  };
}

const room07: RoomModule = { id: 7, unlitCeiling: true, build: buildRoom07 };

export const foundationRooms: RoomModule[] = [room00, room01, room02, room03, room04, room05, room06, room07];
