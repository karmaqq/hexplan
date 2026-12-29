import * as THREE from 'three';
import { CONFIG, game } from '../Core/World';
import { showNotice } from '../UI/Hud';
import { batchDecor, beacon, createUse, garden, type RoomModule } from './RoomKit';
import { CORES, has, make, note, set, type Parts } from './RoomShell';

const RIFT_Z = -1;
const RIFT_HALF = 0.85;
export const RIFT_ENTRY = { x: 0, z: 4.15 };

export const riftPreview = {
  target: null as THREE.WebGLRenderTarget | null,
  open: false,
};
const BEND_TIME = 650;

function shadowRoom(p: Parts): void {
  const plates = [-2.6, 2.6].map(x => ({
    x, mesh: p.disc(x, 1.5, 0.8, '#c07bff'),
    mark: beacon(p.kit.group, x, 1.12, 1.5, '#deb3ff'),
    border: p.theme.ring(0.83, p.theme.flat('#8bffdc', 1), x, 0.064, 1.5),
  }));
  const direction = Math.random() < 0.5 ? 1 : -1;
  const stages = [
    { x: 0, z: -2.9, title: 'Gölgen mor plakadayken mavi halkanın içine geç', color: '#86f1ff' },
    { x: -3.75 * direction, z: -4.8, title: 'Gölgen mavi halkadayken yeşil halkaya eğilerek gir', color: '#a6f5c1' },
    { x: 3.3 * direction, z: -3.4, title: 'Gölgen yeşil halkadayken turuncu halkanın içinde zıpla', color: '#ffc985' },
  ].map((point, i) => ({
    ...point,
    ring: p.theme.ring(0.98, p.theme.flat(point.color, 1.1), point.x, 0.072, point.z, undefined, 0.065),
    jumpRing: i === 2 ? p.theme.ring(0.72, p.theme.flat(point.color, 0.85), point.x, 0.74, point.z) : null,
    shadowMark: beacon(p.kit.group, point.x, 1.55, point.z, '#c58cff'),
    mark: beacon(p.kit.group, point.x, 1.82, point.z, point.color),
  }));
  const beam = p.kit.add(new THREE.BoxGeometry(2.05, 0.22, 0.72), p.theme.steel, stages[1].x, 1.56, stages[1].z);
  p.kit.solid(stages[1].x, stages[1].z, 2.05, 0.72, 1.48);
  const barrier = p.kit.obstacles[p.kit.obstacles.length - 1];
  barrier.y0 = 1.45;
  const rail = p.theme.flat('#8872b3', 0.32);
  for (const point of stages) {
    for (const side of [-1, 1]) {
      const x = point.x + 1.12 * side;
      const height = point === stages[1] ? 1.67 : 0.65;
      p.kit.add(new THREE.BoxGeometry(0.19, height, 0.69), p.theme.steel, x, height / 2, point.z);
      p.kit.solid(x, point.z, 0.19, 0.69, height);
      p.kit.add(new THREE.BoxGeometry(0.2, 0.045, 0.7), rail, x, height + 0.023, point.z);
    }
  }
  for (const x of [-1.8, 0, 1.8]) {
    p.kit.add(new THREE.BoxGeometry(1.72, 0.32, 0.46), p.theme.dark, x, 0.16, -0.8);
    p.kit.add(new THREE.BoxGeometry(1.68, 0.016, 0.08), rail, x, 0.329, -0.8);
    p.kit.solid(x, -0.8, 1.72, 0.46, 0.336);
  }
  const hint = p.overlay('hud-card lesson');
  let stage = 0;
  let paired = false;
  let echoReady = 0;
  const near = (x: number, z: number, point: typeof stages[number]) => Math.hypot(x - point.x, z - point.z) < 1;
  const delay = 4;
  const ghost = new THREE.Group();
  p.kit.group.add(ghost);
  ghost.visible = false;
  const tint = p.kit.keep(new THREE.MeshBasicMaterial({ color: '#bea0ff', transparent: true, opacity: 0.21, depthWrite: false }));
  let source: THREE.Object3D | undefined;
  const parts: THREE.Object3D[] = [], copies: THREE.Object3D[] = [];
  const trail: Array<{ t: number; x: number; y: number; z: number; yaw: number; pose: Float32Array; crouched: boolean }> = [];
  const on = (x: number, z: number, plate: number) => Math.hypot(x - plate, z - 1.5) < 0.8;
  let time = 0;
  p.tick((dt, player, inside, px, pz) => {
    ghost.visible = false;
    const complete = has('golge');
    const playing = inside && !complete && !player.mauled && player.previewTime === undefined;
    if (!playing) {
      paired = false;
      stage = echoReady = 0;
    }
    const active = playing && paired;
    plates.forEach(plate => {
      plate.mark(dt, playing && (!paired || stage === 0));
      plate.border.visible = false;
    });
    stages.forEach((point, i) => {
      const current = active && i === stage;
      const source = active && i === stage - 1;
      point.ring.visible = current || source;
      if (point.jumpRing) point.jumpRing.visible = current;
      point.mark(dt, current);
      point.shadowMark(dt, source);
    });
    beam.visible = !complete;
    barrier.y0 = complete ? -3 : 1.45;
    barrier.y1 = complete ? -2 : 1.67;
    const order = stages[stage];
    hint.classList.toggle('on', playing);
    const title = paired ? order?.title ?? '' : 'Bir mor plakada bekle, sonra diğerine geç';
    if (playing && hint.textContent !== title) hint.textContent = title;
    if (!playing) {
      trail.length = time = 0;
      return;
    }
    const body = player.body();
    if (source !== body) {
      source = body;
      ghost.clear();
      parts.length = copies.length = trail.length = time = 0;
      const clone = (node: THREE.Object3D, parent: THREE.Object3D) => {
        const copy = node instanceof THREE.Mesh ? new THREE.Mesh(node.geometry, tint) : new THREE.Group();
        parent.add(copy);
        parts.push(node);
        copies.push(copy);
        node.children.forEach(child => clone(child, copy));
      };
      clone(body, ghost);
    }
    time += dt;
    const sample = trail.length && trail[0].t <= time - delay ? trail.shift() : undefined;
    const pose = sample?.pose ?? new Float32Array(parts.length * 11);
    parts.forEach((node, i) => {
      const k = i * 11;
      node.position.toArray(pose, k);
      node.quaternion.toArray(pose, k + 3);
      node.scale.toArray(pose, k + 7);
      pose[k + 10] = node.visible || !i ? 1 : 0;
    });
    trail.push({ t: time, x: px, y: player.position.y, z: pz, yaw: body.parent!.rotation.y, pose, crouched: !!player.crouched });
    while (trail.length > 1 && trail[1].t <= time - delay) trail.shift();
    const past = trail[0];
    ghost.visible = time >= delay;
    const here = (plate: number) => player.position.y < 0.18 && on(px, pz, plate);
    const there = (plate: number) => ghost.visible && past.y < 0.18 && on(past.x, past.z, plate);
    plates.forEach(plate => {
      plate.border.visible = here(plate.x) || there(plate.x);
      plate.mesh.position.y = plate.border.visible ? 0.006 : 0.06;
    });
    if (!ghost.visible) return;
    ghost.position.set(past.x, past.y, past.z);
    ghost.rotation.y = past.yaw;
    copies.forEach((node, i) => {
      const k = i * 11;
      node.position.fromArray(past.pose, k);
      node.quaternion.fromArray(past.pose, k + 3);
      node.scale.fromArray(past.pose, k + 7);
      node.visible = !!past.pose[k + 10];
    });
    const [a, b] = plates;
    if (!paired && ((here(a.x) && there(b.x)) || (here(b.x) && there(a.x)))) {
      paired = true;
      player.cue('solve', 0.9);
    } else if (active && order) {
      const shadowInPlace = stage === 0 ? there(a.x) || there(b.x)
        : stage === 1 ? near(past.x, past.z, stages[0]) && past.y < 0.2
        : near(past.x, past.z, stages[1]) && past.crouched;
      echoReady = shadowInPlace ? 0.4 : Math.max(0, echoReady - dt);
      const rightMove = stage === 0 ? player.position.y < 0.2
        : stage === 1 ? player.crouched : player.position.y > 0.28;
      if (echoReady > 0 && rightMove && near(px, pz, order)) {
        stage++;
        echoReady = 0;
        if (stage === stages.length) set('golge');
        player.cue(stage === stages.length ? 'solve' : 'step', 0.95 + stage * 0.12);
      }
    }
    if (Math.hypot(px - past.x, pz - past.z) < 0.55 && Math.abs(player.position.y - past.y) < 0.65
      && trail.some(s => Math.hypot(s.x - px, s.z - pz) > 1)) {
      trail.length = time = 0;
      stage = echoReady = 0;
      paired = false;
      player.die('golge');
    }
  });
}

function drawScreen(ctx: CanvasRenderingContext2D, width: number, height: number, lines: readonly string[], tone: string): void {
  ctx.fillStyle = '#08130f';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = tone;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(height / 6)}px monospace`;
  lines.forEach((text, i) => ctx.fillText(text, width / 2, (height * (i + 1)) / (lines.length + 1), width - 8));
}

function terminal(p: Parts): void {
  const ready = () => CORES.every(core => has(core.flag));
  const { kit, theme } = p;
  kit.add(new THREE.BoxGeometry(1.8, 0.1, 0.8), theme.steel, 0, 0.86, -0.3);
  for (const x of [-0.8, 0.8]) kit.add(new THREE.BoxGeometry(0.1, 0.82, 0.7), theme.dark, x, 0.41, -0.3);
  kit.add(new THREE.BoxGeometry(0.8, 0.05, 0.28), theme.dark, 0, 0.94, -0.08);
  kit.add(new THREE.BoxGeometry(0.14, 0.34, 0.1), theme.dark, 0, 1.08, -0.5);
  kit.add(new THREE.BoxGeometry(1.34, 0.86, 0.1), theme.dark, 0, 1.6, -0.5);
  kit.solid(0,-0.3,1.8,0.8,0.91);
  kit.solid(0,-0.5,0.14,0.1,1.25);
  kit.obstacles.push({x:p.room.center.x,z:p.room.center.z-0.5,w:1.34,d:0.1,y0:1.17,y1:2.03});
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 228;
  const ctx = canvas.getContext('2d');
  const map = kit.keep(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  kit.add(new THREE.PlaneGeometry(1.22, 0.74), kit.keep(new THREE.MeshBasicMaterial({ map })), 0, 1.6, -0.444);
  const signal = beacon(kit.group, 0, 2.4, -0.5);
  let shown = '';
  p.tick((dt, _player, inside) => {
    signal(dt, inside && ready() && !has('kol34'));
    const placed = CORES.filter(core => has(core.flag)).length;
    const state = has('kol34') ? 'open' : ready() ? 'ready' : `wait${placed}`;
    if (!ctx || shown === state) return;
    shown = state;
    if (state === 'open') drawScreen(ctx, canvas.width, canvas.height, ['KAPSÜL İNDİ', 'MERKEZ • 00'], '#5dff9a');
    else if (state === 'ready') drawScreen(ctx, canvas.width, canvas.height, ['YEDEK TERMİNAL', 'HAZIR'], '#7ce3ff');
    else drawScreen(ctx, canvas.width, canvas.height, ['ÇEKİRDEK EKSİK', `${placed} / ${CORES.length} TAKILI`], '#ff7a70');
    map.needsUpdate = true;
  });
  p.watch(createUse(p.room, 0, 0.6, (player) => (has('kol34') ? null : {
    title: ready() ? 'Kapsülü merkeze çağır' : 'Çekirdekleri 29. odada tak',
    needs: ready() ? undefined : CORES.map(core => ({ label: `${core.name} çekirdeği`, met: has(core.flag) })),
    run: ready() ? () => {
      set('kol34');
      player.act('press');
      player.device('correct', 0.9);
    } : undefined,
  }), 0, -0.5, 2.3));
}

function bend(): void {
  const veil = document.createElement('div');
  veil.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,#b36bff22,#3b0d6ecc);backdrop-filter:blur(7px) hue-rotate(70deg)';
  document.getElementById('app')?.append(veil);
  veil.animate([
    { opacity: 1, transform: 'scale(1.35) rotate(5deg)' },
    { opacity: 0.7, transform: 'scale(1.12) rotate(-3deg)', offset: 0.45 },
    { opacity: 0, transform: 'scale(1) rotate(0deg)' },
  ], { duration: BEND_TIME, easing: 'ease-out' }).onfinish = () => veil.remove();
}

function riftRoom(p: Parts): void {
  const { kit, theme } = p;
  const edge = theme.flat('#c07bff', 1.6);
  const target = kit.keep(new THREE.WebGLRenderTarget(192, 192));
  riftPreview.target = target;
  riftPreview.open = false;
  const fill = kit.keep(new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { destination: { value: target.texture }, time: { value: 0 } },
    vertexShader: `
      varying vec2 surface;
      void main() {
        surface = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D destination;
      uniform float time;
      varying vec2 surface;
      void main() {
        vec2 uv = surface;
        float radius = length(uv * 2. - 1.);
        uv.x += sin(uv.y * 27. - time * 3.) * (0.008 + radius * 0.012);
        uv.y += cos(uv.x * 20. + time * 2.) * 0.007;
        vec3 view = texture2D(destination, clamp(uv, 0.01, 0.99)).rgb;
        float edge = smoothstep(0.77, 1., radius);
        gl_FragColor = vec4(mix(view, vec3(0.48, 0.12, 0.89), edge), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  const rift = new THREE.Group();
  rift.position.set(0, 1.35, RIFT_Z);
  kit.group.add(rift);
  const ring = kit.add(new THREE.TorusGeometry(1, 0.035, 6, 40), edge, 0, 0, 0, rift);
  ring.scale.set(RIFT_HALF, 1.3, 1);
  const core = kit.add(new THREE.CircleGeometry(1, 40), fill, 0, 0, 0, rift);
  core.castShadow = ring.castShadow = false;
  const swirls = [0.35, 0.6, 0.82].map((r) => kit.add(new THREE.TorusGeometry(r, 0.008, 4, 24, Math.PI * 1.4), edge, 0, 0, 0, rift));

  const aligned=()=>has('ray1') && has('ray2');
  const enabled=()=>aligned() && has('kol34');
  rift.visible=false;
  let open = -1;
  let time = 0;
  let last: number | null = null;
  const signal = beacon(kit.group, 0, 1.35, 1.6);
  p.tick((dt, _player, inside) => signal(dt, inside && open < 0 && enabled()));
  p.watch(createUse(p.room, 0, 1.6, (player) => (open >= 0 || !enabled() ? null : {
    title: 'Yarığı aç',
    run: () => {
      open = 0;
      player.act('press');
      player.device('reveal', 1);
    },
  })));
  const stand=new THREE.Group();
  kit.group.add(stand);
  let rise=aligned()?1:0;
  stand.visible=rise>0;
  const bronze=kit.mat('#ac7444',0.31,0.6);
  for(const [y,r,h] of [[0.09,0.57,0.18],[0.22,0.43,0.08],[0.81,0.36,0.11],[0.92,0.45,0.08]])
    theme.hex(r,h,bronze,0,y,1.6,stand);
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3;
    theme.hex(0.047,0.62,edge,0.24*Math.cos(a),0.5,1.6+0.24*Math.sin(a),stand);
  }
  const gyre=kit.add(new THREE.TorusGeometry(0.28,0.022,6,32),bronze,0,1.29,1.6,stand);
  const shard=kit.add(new THREE.OctahedronGeometry(0.138),edge,0,1.29,1.6,stand);
  p.tick(dt=>{gyre.rotation.y+=dt;shard.rotation.y-=dt*1.7;shard.position.y=1.29+Math.sin(time*3)*0.05;});
  theme.hex(0.22, 0.9, theme.steel, 0, 0.45, 1.6, stand);
  theme.hex(0.3, 0.12, edge, 0, 0.96, 1.6, stand);
  const base={x:p.room.center.x,z:p.room.center.z+1.6,w:0.8,d:0.8,y0:-2,y1:rise?1:-1};
  kit.obstacles.push(base);
  p.tick(dt=>{
    rise=aligned()?Math.min(1,rise+dt*0.9):0;
    stand.visible=rise>0;
    stand.position.y=-1.7*(1-THREE.MathUtils.smootherstep(rise,0,1));
    base.y1=1+stand.position.y;
  });
  p.tick((dt, player, inside, x, z) => {
    time += dt;
    if (!inside) open = -1;
    if (open >= 0) open = Math.min(1, open + dt * 1.4);
    rift.visible = open >= 0;
    riftPreview.open = rift.visible && inside && player.previewTime === undefined;
    fill.uniforms.time.value = time;
    rift.scale.set(Math.max(0.02, open), Math.min(1, Math.max(0, open) * 2), 1);
    core.scale.set(RIFT_HALF * 0.95, 1.25 + Math.sin(time * 5) * 0.04, 1);
    swirls.forEach((s, i) => (s.rotation.z = time * (i % 2 ? -2.4 : 1.8) + i));
    const side = inside ? z - RIFT_Z : null;
    const crossed = open >= 1 && side !== null && last !== null && side * last <= 0 && side !== last && Math.abs(x) < RIFT_HALF;
    last = side;
    if (!crossed) return;
    last = null;
    open = -1;
    bend();
    player.device('powerUp', 0.6);
    player.teleport(0, RIFT_ENTRY);
  });
}

export const storyRooms: RoomModule[] = [
  make(15, '#4f8a55', (p) => {
    garden(p.kit, false);
    const timber = p.kit.mat('#ad6940', 0.68);
    const enamel = p.kit.mat('#234f48', 0.42, 0.35);
    const slat = new THREE.BoxGeometry(2.42, 0.072, 0.154);
    const frame = new THREE.Group();
    for (let i = 0; i < 4; i++) p.kit.add(slat, timber, 0, 0.52, -3.56 + i * 0.17, frame);
    for (let i = 0; i < 3; i++) {
      p.kit.add(slat, timber, 0, 0.72 + i * 0.18, -3.65 - i * 0.032, frame).rotation.x = 1.39;
    }
    const leg = new THREE.BoxGeometry(0.1, 0.5, 0.1);
    const rail = new THREE.BoxGeometry(0.105, 0.09, 0.72);
    for (const x of [-0.97, 0.97]) {
      for (const z of [-3.55, -3.05]) p.kit.add(leg, enamel, x, 0.25, z, frame);
      p.kit.add(rail, enamel, x, 0.445, -3.3, frame);
      p.kit.add(leg, enamel, x, 0.78, -3.71, frame).scale.y = 1.54;
    }
    p.kit.keep(batchDecor(p.kit.group, frame, new Set([timber])));
    p.kit.solid(0, -3.3, 2.42, 0.68, 0.556);
    p.kit.solid(0, -3.7, 2.42, 0.17, 1.15);
    note(p, 0, 0, 'DOĞAYI ÖZLEDİM, TEMİZ HAVAYI.. Bİ DAKİKA BENİM BURNUM YOK Kİ.');
  }, true),
  make(16, '#5f7896', p => {
    const {kit,room}=p;
    const source=new THREE.Group();
    const wedge=new THREE.CylinderGeometry(0.34,0.34,0.56,3).rotateY(Math.PI/2);
    const foam=['#293645','#47586a','#374459'].map(c=>kit.mat(c,0.98));
    const slit=kit.light('#88c4ce');
    room.edgeAngles.forEach((a,i)=>{
      const wall=new THREE.Group();
      wall.position.set(Math.cos(a)*kit.face,0,Math.sin(a)*kit.face);
      wall.rotation.y=-Math.PI/2-a;
      source.add(wall);
      const door=room.edges[i]!=='closed';
      for(let col=-8;col<=8;col++) for(let row=0;row<7;row++){
        const x=col*0.62, y=0.56+row*0.61;
        if(door && Math.abs(x)<Math.max(1.75,CONFIG.world.doorWidth/2+0.4) && y<CONFIG.world.doorHeight+1.38) continue;
        if(y>CONFIG.world.wallHeight-0.32 || Math.abs(x)>kit.face/Math.sqrt(3)-0.55) continue;
        const tile=kit.add(wedge,foam[(row+col+9)%3],x,y,0.082,wall);
        tile.rotation.z=(row+col)%2*Math.PI/2;
        if(row===3 && col%3===0) kit.add(new THREE.BoxGeometry(0.035,0.41,0.025),slit,x,y,0.417,wall);
      }
    });
    kit.keep(batchDecor(kit.group,source,new Set()));
  }),
  make(17, '#9a7b45', p => {
    const trim = p.theme.flat('#ffc264', 0.6);
    const board = (w: number, h: number, d: number, x: number, y: number, z: number, mat = p.theme.steel) =>
      p.kit.add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    board(2.3, 2.55, 0.12, 0, 1.28, -0.65, p.theme.dark);
    for (const x of [-1.1, 1.1]) {
      board(0.12, 2.55, 1.1, x, 1.28, -0.15);
      board(0.05, 2.36, 0.04, x, 1.28, 0.42, trim);
    }
    for (const y of [0.22, 1.34, 2.5]) board(2.2, 0.12, 1.1, 0, y, -0.15);
    for (let i = -3; i <= 3; i++) board(0.18, 0.048, 0.05, i * 0.27, 1.34, 0.41, trim);
    p.kit.solid(0, -0.15, 2.3, 1.1, 2.55);
    board(1.94, 0.045, 0.065, 0, 2.31, -0.12, trim);
    const hook = p.kit.add(new THREE.TorusGeometry(0.085, 0.016, 6, 18, 4.6), trim, 0, 2.25, -0.075);
    hook.rotation.z = -1.58;
    for (const side of [-1, 1]) {
      board(0.51, 0.048, 0.054, side * 0.23, 2.05, -0.075, trim).rotation.z = -side * 0.46;
    }
    board(0.91, 0.03, 0.04, 0, 1.94, -0.075, trim);
    board(0.84, 0.026, 0.42, 0, 0.293, -0.045, p.theme.dark);
    board(0.76, 0.016, 0.02, 0, 0.31, 0.158, trim);
    const glass=p.kit.mat('#74c7df',0.19,0.25);
    glass.transparent=true;
    glass.opacity=0.33;
    glass.depthWrite=false;
    const panels=[-1,1].map(side=>{
      const hinge=new THREE.Group();
      p.kit.group.add(hinge);
      hinge.position.set(side*1.1,0,0.47);
      p.kit.add(new THREE.BoxGeometry(1.08,2.24,0.048),glass,-side*0.55,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.06,2.28,0.08),p.theme.steel,-side*1.065,1.36,0,hinge);
      p.kit.add(new THREE.BoxGeometry(0.05,0.36,0.1),trim,-side*0.94,1.22,0.06,hinge);
      return {hinge,side};
    });
    const lockerMark = beacon(p.kit.group, 0, 2.91, -0.08, '#20ff68');
    p.tick((dt, _player, inside) => lockerMark(dt, inside && has('exposed') && !game.hasBoots));
    const padlock=new THREE.Group();
    padlock.name = 'locker-padlock';
    p.kit.group.add(padlock);
    p.kit.add(new THREE.BoxGeometry(0.22,0.19,0.08),trim,0,0,0,padlock);
    p.kit.add(new THREE.TorusGeometry(0.075,0.022,8,18,Math.PI),p.theme.steel,0,0.1,0,padlock);
    p.kit.add(new THREE.CylinderGeometry(0.022,0.022,0.008,12),p.theme.dark,0,0.017,0.041,padlock).rotation.x=Math.PI/2;
    p.kit.add(new THREE.BoxGeometry(0.018,0.043,0.008),p.theme.dark,0,-0.018,0.041,padlock);
    const floor = 0.041;
    const fall = Math.sqrt(2*(1.22-floor)/9.81);
    const release = 4.7;
    const settle = fall+0.28;
    const poseLock = (age: number) => {
      const t = THREE.MathUtils.clamp(age,0,settle);
      const bounce = Math.max(0,t-fall);
      const arc = (length:number, elapsed:number) => 4.905*elapsed*(length-elapsed);
      const y = t < fall ? 1.22-4.905*t*t
        : floor + (bounce<0.19 ? arc(0.19,bounce) : arc(0.09,bounce-0.19));
      const slide = Math.min(t,fall) + 0.14*(1-(1-bounce/0.28)**2);
      padlock.position.set(0.62*slide,y,0.57+0.88*slide);
      padlock.rotation.set(-Math.PI/2*THREE.MathUtils.smoothstep(t,0.08,fall),0.84*slide,0,'YXZ');
    };
    let opened=has('exposed')?1:0;
    poseLock(opened*settle);
    p.tick((dt,player)=>{
      if(player.previewTime!==undefined){
        const t=player.previewTime;
        opened=THREE.MathUtils.smoothstep(t,5.15,6.4);
        if(t>=release && t-dt<release) player.device('breaker',0.6);
        if(t>=5.15 && t-dt<5.15) player.device('creak',0.8);
      }else opened=THREE.MathUtils.damp(opened,has('exposed')?1:0,5,dt);
      const age = player.previewTime === undefined ? (has('exposed') ? settle : 0) : player.previewTime-release;
      poseLock(age);
      if (player.previewTime !== undefined && age>=fall && age-dt<fall) player.device('clank',0.43);
      for(const {hinge,side} of panels) hinge.rotation.y=side*opened*1.62;
    });
  }),
  make(26, '#5c4a7d', shadowRoom),
  make(28, '#5a6e62', p => {
    const plate = p.disc(0, 0, 0.95, '#8b95a5', 0.12);
    const mark = beacon(p.kit.group, 0, 1, 0);
    p.tick((dt, player, inside, x, z) => {
      if (inside && !has('kol28') && Math.hypot(x, z) < 0.95 && player.position.y < 0.16) {
        set('kol28');
        player.cue('solve');
        showNotice('Eşik açıldı · 27');
      }
      plate.position.y = has('kol28') ? -0.03 : 0.07;
      mark(dt, !has('kol28'));
    });
  }),
  make(34, '#3f6b5e', terminal),
  make(35, '#4d6fa8', riftRoom),
  make(36, '#55607a', (p) => {
    note(p,0,0,'UMARIM BUNLARI GERÇEKTEN UNUTURUZ',true);
    CORES.forEach((core, i) => {
    const line = p.disc(0, (i - 1) * 0.9, 0.3, core.color);
    p.tick(() => (line.visible = has(core.flag)));
    });
  }),
];
