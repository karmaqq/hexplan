import * as THREE from 'three';
import { type RoomState, axialToWorld, buildClockwiseHexCoords } from '../core/world';
import { type RoomThemeResult } from './registry';

/* ODA 34: yedek terminal. Yalnızca gezdiğin odaları gösteren kısmi harita. */

/** Dünya yeniden kurulsa da korunur */
const visited = new Set<number>([0]);

export function buildMapTerminal(room: RoomState, radius: number): RoomThemeResult {
  const group = new THREE.Group();
  group.name = 'map-terminal';
  group.position.set(room.center.x, 0, room.center.z);
  const z = -radius * 0.35;

  const deskGeo = new THREE.BoxGeometry(1.3, 1.1, 0.7);
  const deskMat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.4, roughness: 0.4 });
  const desk = new THREE.Mesh(deskGeo, deskMat);
  desk.position.set(0, 0.55, z);
  desk.castShadow = desk.receiveShadow = true;

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const screenGeo = new THREE.PlaneGeometry(3, 3);
  const screenMat = new THREE.MeshBasicMaterial({ map: texture });
  const screen = new THREE.Mesh(screenGeo, screenMat);
  screen.position.set(0, 2.75, z);
  group.add(desk, screen);

  const cells = buildClockwiseHexCoords().map((c) => axialToWorld(c.q, c.r, 38));
  let shown = 0;
  const draw = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#06131a';
    ctx.fillRect(0, 0, 512, 512);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 24px "Segoe UI", sans-serif';
    cells.forEach((c, id) => {
      const known = visited.has(id);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        ctx.lineTo(256 + c.x + Math.cos(a) * 36, 256 + c.z + Math.sin(a) * 36);
      }
      ctx.closePath();
      ctx.fillStyle = id === room.id ? '#f59f00' : known ? '#146c80' : '#0d2029';
      ctx.fill();
      ctx.fillStyle = '#e6f7ff';
      if (known) ctx.fillText(String(id), 256 + c.x, 256 + c.z);
    });
    texture.needsUpdate = true;
  };

  return {
    group,
    obstacles: [{ x: room.center.x, z: room.center.z + z, w: 1.3, d: 0.7, y0: 0, y1: 1.1 }],
    surface: 'metal',
    focus: { roomId: room.id, focalLabel: 'Yedek Terminal', focalOffset: [0, 0.9, z], focalYaw: 0, interactRadius: 2.5, decisionKey: 'terminal_scan' },
    update: (_dt, _uv, player) => {
      visited.add(player.roomId);
      if (visited.size !== shown) {
        shown = visited.size;
        draw();
      }
    },
    dispose: () => {
      deskGeo.dispose();
      screenGeo.dispose();
      deskMat.dispose();
      screenMat.dispose();
      texture.dispose();
    },
  };
}
