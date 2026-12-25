import * as THREE from 'three';
import { CONFIG, type RoomState } from '../core/world';
import { reachable } from '../core/level';
import { GREEN, PURPLE, panel, type createAnchors } from './room06Anchors';

/* Oda içi 6 tabela, bozuk kapılardaki mor portallar ve kaideden kapıya uzanan damarlar */

type Dial = ReturnType<typeof createAnchors>['dials'][number];

export function createDoorLinks(room: RoomState, apothem: number, dials: Dial[]) {
  const group = new THREE.Group();
  const width = CONFIG.world.doorWidth;
  const height = Math.min(CONFIG.world.doorHeight, CONFIG.world.wallHeight - 0.4);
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
    const door = new THREE.Group(); // yerel +x kapıya bakar
    door.rotation.y = -angle;
    group.add(door);

    const sign = panel(1.15, 0.43);
    sign.mesh.position.set(apothem - CONFIG.world.wallThickness * 0.65 - 0.05, height + 0.34, 0);
    sign.mesh.rotation.y = -Math.PI / 2;
    const portal = new THREE.Mesh(portalGeo, portalMat);
    portal.position.set(apothem - 0.28, height / 2, 0);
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

  // Yanlış hedefler: kilitsiz ulaşılan, komşu olmayan ve havuzsuz odalar
  const wrong = [...reachable(room.id, [])].filter(
    (id) => ![room.id, 0, 13, 23, ...room.neighbors].includes(id),
  );

  return {
    group,
    update: (time: number) => {
      portalMat.uniforms.time.value = time;
      links.forEach(({ dial, edge, sign, portal, mat, seed }) => {
        const n = dial.number(edge);
        const blur = !dial.solved && Math.sin(time * 9 + seed) * Math.sin(time * 2.3 + seed) > 0.35;
        sign.draw(dial.solved ? `${n}` : blur ? '??' : `${n}?`, dial.solved ? GREEN : PURPLE);
        portal.visible = !dial.solved;
        mat.color.set(dial.solved ? GREEN : PURPLE);
        mat.opacity = dial.solved ? 0.8 : 0.15 + 0.15 * Math.sin(time * 5 + seed);
      });
    },
    /** Oyuncu bozuk bir portaldan içeriden dışarı geçtiyse gideceği oda (x,z oda merkezine göre) */
    crossed: (x: number, z: number, inside: boolean): number | null => {
      let target: number | null = null;
      for (const link of links) {
        const along = x * Math.cos(link.angle) + z * Math.sin(link.angle);
        const side = Math.abs(z * Math.cos(link.angle) - x * Math.sin(link.angle));
        const edge = apothem - 0.4;
        if (!link.dial.solved && side < width / 2 && link.before < edge && along >= edge) {
          target = wrong[Math.floor(Math.random() * wrong.length)] ?? null;
        }
        link.before = inside ? along : Infinity; // dışarıdan giriş tetiklemez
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
