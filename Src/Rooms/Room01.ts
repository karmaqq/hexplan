import * as THREE from 'three';
import { CONFIG, game, saveGame, type RoomState } from '../Core/World';
import { beacon, type Box, type RoomModule, type RoomRuntime } from './RoomKit';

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
    ctx.fillText('Panel 5 Şifre Kaydı', canvas.width / 2, 130);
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
    surface: 'floor',
    focus: {
      roomId: room.id,
      focalLabel: 'UV Panel',
      focalOffset: [0, boardY, boardZ],
      focalYaw: 0,
      interactRadius: 3.0,
      decisionKey: 'uv_decode',
    },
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

export const room01: RoomModule = { id: 1, build: buildRoom01Uv };
