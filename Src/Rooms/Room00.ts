import { buildCapsule, CAPSULE_HATCH_YAW, capsuleExitOffset } from '../Story/Capsule';
import { tools } from '../Tools';
import { canLaunch, playFinale } from '../Story/Finale';
import * as THREE from 'three';
import { type RoomState, LAMP_STAND, lampStandOffset, game } from '../Core/World';
import { type RoomModule, type RoomPlayerState, type RoomRuntime, createIsolatedGroup, addRing, createUse, finalizeTheme, type RoomBuildContext } from './RoomKit';
import { cursorMode } from '../UI/Hud';

function buildHubRoom(room: RoomState, radius: number): RoomRuntime {
  const ctx = createIsolatedGroup(room, radius);
  addRing(ctx, radius * 0.16, radius * 0.22, 0.03, {
    color: "#6fdcff",
    emissive: new THREE.Color("#4fa3ff"),
    emissiveIntensity: 1.1,
    roughness: 0.35,
  });

  const circuits = ['#37c8ff','#c07bff','#ffc83d'].map((color,i)=>{
    const ring=addRing(ctx,0.67+i*0.4,0.76+i*0.4,0.046,{color,emissive:new THREE.Color(color),emissiveIntensity:1.9});
    ring.visible=false;
    return ring;
  });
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
  const launch = createUse(room, approach.x, approach.z, player => {
    const x = player.position.x - room.center.x;
    const z = player.position.z - room.center.z;
    if (!canLaunch() || cursorMode() !== 'play' || player.previewTime !== undefined || player.mauled
        || player.usingStation() || x * approach.x + z * approach.z < 1.5) return null;
    return {
      title: 'Kapsüle bin',
      run: () => player.station(
        room.center.x, room.center.z, room.center.x + approach.x, room.center.z + approach.z,
        0.08, () => playFinale(player),
      ),
    };
  }, approach.x * 0.56, approach.z * 0.56, 1.66);

  const extension = __LOCAL__ ? tools.hub(ctx) : undefined;
  const theme = finalizeTheme(ctx);
  theme.prompt = () => launch.prompt();
  theme.update = (dt, _uv, player) => {
    extension?.update(player);
    const ready=canLaunch();
    circuits.forEach((ring,i)=>{
      const k=THREE.MathUtils.smoothstep(player.previewTime??3,i*0.43,i*0.43+0.42);
      ring.visible=ready && k>0;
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

export const room00: RoomModule = { id: 0, build: buildHubRoom };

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
