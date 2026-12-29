import { tools } from '../Tools';
import * as THREE from 'three';
import { CONFIG, game, visit, reachable } from './World';
import type { PlayerController } from '../Player/PlayerController';
import type { Mechanic, MechanicContext } from './Doors';
import { LASER_HEIGHTS, type Box, type Maul } from '../Rooms/RoomKit';

const DEATHS = {
  imha: '{oyuncu}, gaz hattını zamanında kapatamadın. 23’te şalteri indir, 22’de mührü yuvaya bastır.',
  zehir: 'Karantinada dikilip zehirli havayı içine çeke çeke çektin. Nefes egzersizi için yanlış oda.',
  asit: 'Asit banyosu yaptın. Cildin artık pürüzsüz, çünkü ortada cilt kalmadı. Orası spa değildi.',
  basinc: 'İki saniye durdun, {oyuncu}. Buhar seni duvara kadar götürdü. Bu sefer yürüyelim mi?',
  elektrik: 'Açık kabloların içine indin. Saçların hiç bu kadar dik durmamıştı. Yüksek gerilim şaka kaldırmıyor.',
  vana: 'Vana kolunu buldun. Hatta önce o seni buldu. Bu kez yerde bekliyor.',
  bekci: 'Kör Bekçi seni görmedi ama gayet iyi duydu. Kolunu bacağını ayrı ayrı sevdi. Eğilmek (C) bedavaydı.',
  isin: '{oyuncu}, ışığa doğru yürü dedim. İçine atla demedim. Faraş nerede?',
  lazer: '{oyuncu}, seni tek parça bekliyordum. Dört parça geldin. Bir dahaki sefere yeşili bekle.',
  pirana: 'Balıklı havuza yüzmeye girdin. Balıklar açık büfeye dört yıldız verdi. Köprü diye bir şey var.',
  sera: 'Zehirli serada manzara seyrine daldın. Bitkiler seni gübre listesine aldı. Bu zehri ancak botlarla koşarak geçersin.',
  seraBot: 'Oradaki 3. kişi mi olmaya çalışıyorsun?',
  golge: 'Dört saniye önceki senle tanıştın. Pek iyi anlaşamadınız.',
  gurultu: 'Seni üst kattan bile duydum, {oyuncu}. Biraz daha sessiz olalım. C ile eğil.',
  pres: 'Boyunu ölçmek için presin altına girmen gerekmiyordu. Önce ritmi dinle.',
  genel: 'Öldün. Nasıl başardığını tesis de merak ediyor.',
};
export type DeathCause = keyof typeof DEATHS;
const NOTICE_TIME = 10;

const ARCS = 14;
const STEPS = 6;

export type ElectricShock = Mechanic & { start: (time: number, origin?: THREE.Vector3) => void };

export function createElectricShock(player: PlayerController, die: () => void, zap: () => void): ElectricShock {
  const pos = new Float32Array(ARCS * STEPS * 2 * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: '#9fe8ff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  const light = new THREE.PointLight('#48d8ff', 0, 4, 2);
  player.group.add(lines, light);
  let left = 0;
  let redraw = 0;
  let crackle = 0;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();
  const jolt = new THREE.Vector3();

  let joints: THREE.Group[] = [];
  let elapsed = 0;
  const points: THREE.Vector3[] = [];
  const sample = () => {
    for (let i = 0; i < joints.length; i++) {
      const point = points[i] ??= new THREE.Vector3();
      player.group.worldToLocal(joints[i].getWorldPosition(point));
    }
    light.position.copy(points[1]);
  };

  const draw = () => {
    let n = 0;
    for (let i = 0; i < ARCS; i++) {
      const a = i % joints.length;
      const b = (a + 1 + Math.floor(Math.random() * (joints.length - 1))) % joints.length;
      from.randomDirection().multiplyScalar(0.13).add(points[a]);
      to.randomDirection().multiplyScalar(0.13).add(points[b]);
      prev.copy(from);
      for (let s = 1; s <= STEPS; s++) {
        next.lerpVectors(from, to, s / STEPS);
        if (s < STEPS) next.add(jolt.randomDirection().multiplyScalar(0.11));
        prev.toArray(pos, n);
        next.toArray(pos, n + 3);
        n += 6;
        prev.copy(next);
      }
    }
    geo.attributes.position.needsUpdate = true;
  };

  const stop = () => {
    player.endShock();
    joints = [];
    left = 0;
    light.intensity = 0;
    pos.fill(0);
    geo.attributes.position.needsUpdate = true;
  };

  return {
    start(time: number, origin?: THREE.Vector3): void {
      if ((__LOCAL__ && tools.ghostActive) || left > 0) return;
      joints = player.beginShock(origin);
      if (!joints.length) return;
      left = time;
      elapsed = redraw = 0;
      crackle = 0.13;
      zap();
    },
    update(dt: number) {
      if (left <= 0) return [];
      left -= dt;
      if (left <= 0) {
        stop();
        die();
        return [];
      }
      elapsed += dt;
      player.shockFrame?.(dt, elapsed);
      sample();
      light.intensity = 3 + Math.random() * 9;
      if ((redraw -= dt) <= 0) {
        redraw = 0.05;
        draw();
      }
      if ((crackle -= dt) <= 0) {
        crackle = 0.08 + Math.random() * 0.14;
        zap();
      }
      return [];
    },
    dispose(): void {
      if (left > 0) stop();
      player.group.remove(lines, light);
      geo.dispose();
      mat.dispose();
    },
  };
}

const EXCLUDED = [0, 9, 10, 13, 20, 23, 24, 25, 26, 31];

export type DeathSystem = Mechanic & {
  die: (cause?: DeathCause) => void;
  maul: (attack: Maul) => void;
  danger: (amount: number) => void;
};

function sliceSuit(ctx: MechanicContext) {
  const root = ctx.player.body;
  const origin = ctx.player.group.position.clone();
  root.updateWorldMatrix(true, true);
  const cuts = LASER_HEIGHTS.map(h => h - origin.y);
  const edges = [-2, ...cuts, 4];
  const black = new THREE.MeshBasicMaterial({ color: '#050304', side: THREE.DoubleSide });
  const hot = new THREE.MeshBasicMaterial({ color: '#ff5815', toneMapped: false, side: THREE.DoubleSide });
  const buffers: THREE.BufferGeometry[] = [];
  const sources: { vertices: THREE.Vector3[]; index: THREE.BufferAttribute | null; material: THREE.Material; min: number; max: number }[] = [];
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
    const g = node.geometry as THREE.BufferGeometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    let min = Infinity, max = -Infinity;
    const vertices = Array.from({ length: pos.count }, (_, j) => {
      const v = new THREE.Vector3().fromBufferAttribute(pos, j).applyMatrix4(node.matrixWorld).sub(origin);
      min = Math.min(min, v.y);
      max = Math.max(max, v.y);
      return v;
    });
    sources.push({ vertices, index: g.index, material: node.material, min, max });
  });
  const parts = edges.slice(1).map((top, i) => {
    const low = edges[i];
    const group = new THREE.Group();
    ctx.scene.add(group);
    const base = Math.max(-origin.y, low);
    const tilt = (i % 2 ? 1 : -1) * 1.37;
    let rest = 0;
    const pivot = (base + Math.min(1.95, top)) / 2;
    const batches = new Map<THREE.Material, number[]>();
    const collect = (vertices: number[], material: THREE.Material) => {
      if (!vertices.length) return;
      const batch = batches.get(material);
      if (!batch) batches.set(material,vertices);
      else for (const value of vertices) batch.push(value);
    };
    const add = (vertices: number[], material: THREE.Material) => {
      if (!vertices.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
      geo.translate(0, -pivot, 0);
      const sin = Math.sin(tilt), cos = Math.cos(tilt);
      for (let j = 0; j < vertices.length; j += 3) {
        rest = Math.max(rest, -vertices[j]*sin - (vertices[j+1]-pivot)*cos);
      }
      geo.computeVertexNormals();
      buffers.push(geo);
      group.add(new THREE.Mesh(geo, material));
    };
    for (const { vertices, index, material, min, max } of sources) {
      if (max < low || min > top) continue;
      const verts: number[] = [];
      const caps = new Map<number, THREE.Vector3[]>();
      const cut = (points: THREE.Vector3[], h: number, sign: number) => {
        const result: THREE.Vector3[] = [];
        for (let j = 0; j < points.length; j++) {
          const a = points[j], b = points[(j + 1) % points.length];
          const inside = (a.y - h) * sign >= 0;
          if (inside) result.push(a);
          if (inside === ((b.y - h) * sign >= 0)) continue;
          const v = a.clone().lerp(b, (h - a.y) / (b.y - a.y));
          result.push(v);
          if (!caps.has(h)) caps.set(h, []);
          caps.get(h)!.push(v);
        }
        return result;
      };
      const count = index?.count ?? vertices.length;
      const vertex = (j: number) => vertices[index?.getX(j) ?? j];
      for (let j = 0; j + 2 < count; j += 3) {
        const a = vertex(j), b = vertex(j + 1), c = vertex(j + 2);
        const bottom = Math.min(a.y, b.y, c.y), peak = Math.max(a.y, b.y, c.y);
        if (peak < low || bottom > top) continue;
        if (bottom >= low && peak <= top) {
          verts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
          continue;
        }
        const poly = cut(cut([a, b, c], low, 1), top, -1);
        for (let k = 2; k < poly.length; k++) {
          const p = poly[0], q = poly[k - 1], r = poly[k];
          verts.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
        }
      }
      collect(verts, material);
      for (const [h, points] of caps) {
        if (!cuts.includes(h)) continue;
        const center = points.reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(points.length);
        const face: number[] = [], rim: number[] = [];
        for (let j = 1; j < points.length; j += 2) {
          const a = points[j-1], b = points[j];
          const c = a.clone().lerp(center, 0.14), d = b.clone().lerp(center, 0.14);
          face.push(...center.toArray(), ...c.toArray(), ...d.toArray());
          rim.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray());
        }
        collect(face, black);
        collect(rim, hot);
      }
    }
    batches.forEach((vertices, material) => add(vertices, material));
    return { group, pivot, base, rest, tilt };
  });
  return {
    update(t: number) {
      parts.forEach(({ group, pivot, base, rest, tilt }, i) => {
        const fall = Math.max(0, t - 0.18 - 0.045 * i) * 0.73;
        const k = THREE.MathUtils.smoothstep(fall, 0, 0.84);
        const dir = i % 2 ? 1 : -1;
        group.position.copy(origin);
        group.position.x += dir * k * (0.24 + 0.19 * i);
        group.position.z += (i - 1.5) * k * 0.32;
        group.position.y = Math.max(THREE.MathUtils.lerp(pivot - base, rest, k) + 0.008, origin.y + pivot + i * fall * 0.95 - 4.9 * fall * fall);
        group.rotation.z = tilt * k;
      });
      hot.color.setRGB(1, 0.05 + 0.26 * Math.exp(-t * 2), 0.005);
    },
    dispose() {
      parts.forEach(p => p.group.removeFromParent());
      buffers.forEach(g => g.dispose());
      black.dispose();
      hot.dispose();
    },
  };
}

function scatterAsh(ctx: MechanicContext) {
  const p=ctx.player, origin=p.group.position.clone();
  const samples:THREE.Vector3[]=[];
  p.body.updateWorldMatrix(true,true);
  p.body.traverseVisible(node=>{
    if(!(node instanceof THREE.Mesh)) return;
    const position=node.geometry.getAttribute('position');
    if(!position) return;
    const count=Math.min(110,position.count);
    for(let j=0;j<count;j++){
      const vertex=new THREE.Vector3().fromBufferAttribute(position,Math.floor(j*position.count/count));
      vertex.applyMatrix4(node.matrixWorld).sub(origin);
      if(vertex.lengthSq()<6) samples.push(vertex);
    }
  });
  const count=3200;
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(new Float32Array(count*3),3);
  const color=new THREE.BufferAttribute(new Float32Array(count*3),3);
  geometry.setAttribute('position',position);
  geometry.setAttribute('color',color);
  const material=new THREE.PointsMaterial({vertexColors:true,size:0.024,toneMapped:false});
  const ash=new THREE.Points(geometry,material);
  ash.frustumCulled=false;
  ash.position.set(origin.x,0,origin.z);
  ctx.scene.add(ash);
  const grains=Array.from({length:count},(_,i)=>{
    const v=samples[Math.floor(Math.random()*samples.length)]??new THREE.Vector3(0,0.9,0);
    const a=Math.random()*Math.PI*2;
    const speed=0.2+Math.random()**2*1.65;
    const ember=i%9===0;
    position.setXYZ(i,v.x+Math.random()*0.03-0.015,origin.y+v.y,v.z+Math.random()*0.03-0.015);
    return {vx:speed*Math.sin(a),vz:speed*Math.cos(a),vy:Math.random()*(ember?2.3:1.15),
      gravity:ember?3.8:5+Math.random()*5,shade:0.034+Math.random()**3*0.32,
      heat:ember?1.5:0.15+Math.random()*0.46,floor:0.025+Math.random()*0.033,settled:false};
  });
  const hidden=[...p.group.children.filter(child=>child instanceof THREE.Sprite),...p.camera.children.filter(child=>!('isLight' in child))].filter(node=>node.visible);
  hidden.forEach(node=>node.visible=false);
  p.clearTrail();
  const center=ctx.world.rooms[p.currentRoomId].center;
  const back=new THREE.Vector3(center.x-origin.x,0,center.z-origin.z);
  if(back.lengthSq()<1) back.copy(p.camera.position).sub(origin).setY(0);
  if(back.lengthSq()<0.1) back.z=1;
  back.normalize();
  const stands:THREE.Vector3[]=[];
  ctx.scene.traverseVisible(obj=>{
    if(obj.name==='beam-stand'){
      const offset=obj.getWorldPosition(new THREE.Vector3()).sub(origin).setY(0);
      if(offset.lengthSq()<25) stands.push(offset);
    }
  });
  const up=new THREE.Vector3(0,1,0);
  const candidate=new THREE.Vector3();
  const room=ctx.world.rooms[p.currentRoomId];
  const inward=back.clone();
  let best=-Infinity;
  for(let i=0;i<16;i++){
    candidate.copy(inward).applyAxisAngle(up,0.43+i*Math.PI/8);
    const x=origin.x-center.x+candidate.x*3.15,z=origin.z-center.z+candidate.z*3.15;
    if(room.edgeAngles.some(a=>x*Math.cos(a)+z*Math.sin(a)>ctx.world.radius*Math.sqrt(3)/2-0.5)) continue;
    let score=0.02*candidate.dot(inward);
    for(const offset of stands){
      const ahead=offset.dot(candidate);
      const d=THREE.MathUtils.clamp(ahead,0,3.15);
      const gap=offset.lengthSq()-2*ahead*d+d*d;
      score-=Math.max(0,1.44-gap);
    }
    if(score>best){best=score;back.copy(candidate);}
  }
  const focus=origin.clone();
  let elapsed=0;
  p.deathView=()=>{
    p.body.visible=false;
    const drop=THREE.MathUtils.smoothstep(elapsed,0.08,1.35);
    focus.y=THREE.MathUtils.lerp(origin.y+0.93,0.16,drop);
    p.camera.position.copy(origin).addScaledVector(back,3.15-drop*0.63);
    p.camera.position.y=THREE.MathUtils.lerp(Math.min(4,origin.y+1.67),1.24,drop);
    p.camera.lookAt(focus);
  };
  function update(dt:number){
    elapsed+=dt;
    const drag=Math.exp(-dt*1.55);
    grains.forEach((g,i)=>{
      if(!g.settled){
        g.vy-=dt*g.gravity;
        const y=position.getY(i)+g.vy*dt;
        position.setXYZ(i,position.getX(i)+g.vx*dt,Math.max(g.floor,y),position.getZ(i)+g.vz*dt);
        g.vx*=drag;
        g.vz*=drag;
        g.settled=y<=g.floor;
      }
      const heat=Math.max(0,1-elapsed/g.heat)**2;
      color.setXYZ(i,g.shade+heat*2,g.shade+heat*heat*0.88,g.shade*1.06+heat**5*0.37);
    });
    position.needsUpdate=color.needsUpdate=true;
  }
  update(0);
  p.deathView();
  return {update,dispose(){
    hidden.forEach(node=>node.visible=true);
    ash.removeFromParent();
    material.dispose();
    geometry.dispose();
  }};
}

export function createDeathSystem(ctx: MechanicContext, typeKey: () => void): DeathSystem {
  const veil = document.createElement('div');
  const notice = document.createElement('div');
  let noticeTime = 0;
  let revealTime = 0;

  veil.style.cssText =
    'position:absolute;inset:0;pointer-events:none;opacity:0;box-shadow:inset 0 0 160px 50px #ff2d2d';
  notice.style.cssText = 'position:absolute;top:4%;left:50%;transform:translateX(-50%);width:min(660px,86%);padding:16px 22px;background:#000;color:#fff;font:700 19px/1.5 monospace;border-radius:0;pointer-events:none;z-index:30;display:none';
  const lost = document.createElement('div');
  lost.style.cssText = 'position:absolute;bottom:22%;left:50%;transform:translateX(-50%);padding:10px 18px;background:#000d;color:white;font:600 17px system-ui;pointer-events:none;display:none;z-index:30';
  let message = '';
  let dust: ReturnType<typeof scatterAsh> | undefined;
  let slices: ReturnType<typeof sliceSuit> | undefined;
  const start = new THREE.Vector3(), end = new THREE.Vector3();
  const black = document.createElement('div');
  black.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:#000;opacity:0';
  document.getElementById('app')?.append(veil, black, notice, lost);

  const danger = (amount: number): void => {
    veil.style.opacity = String(Math.min(1, Math.max(0, amount)));
  };

  const finish = (cause: DeathCause): void => {
    cleanAttack();
    const death = ctx.player.currentRoomId;
    const open = reachable(0, game.openLocks);
    const safe = game.visited.filter((id) => id !== death && !EXCLUDED.includes(id) && open.has(id));
    const chests = safe.filter((id) => [8, 12, 14, 18].includes(id));
    const options = chests.length ? chests : safe;
    const target = options[Math.floor(Math.random() * options.length)] ?? 0;
    const moved = ctx.items.scatter(target);
    ctx.player.respawn();
    danger(0);
    message = DEATHS[cause].replace('{oyuncu}', () => CONFIG.player.name.trim() || 'NOVA');
    notice.textContent = '';
    const number = document.createElement('b');
    number.style.color = '#ff912f';
    number.textContent = String(target);
    lost.replaceChildren('Eşyalarını ', number, '. odada bulabilirsin');
    lost.style.display = moved ? 'block' : 'none';
    notice.style.display = 'block';
    noticeTime = NOTICE_TIME;
    ctx.cue('fail', 0.35);
  };

  type Chunk = { mesh: THREE.Mesh; v: THREE.Vector3 };
  let doom: { cause: DeathCause; t: number; chunks: Chunk[] } | null = null;
  const chunkGeo = new THREE.IcosahedronGeometry(0.05, 0);
  const gore = new THREE.MeshBasicMaterial({ color: '#8d1016' });

  function die(cause: DeathCause = 'genel'): void {
    if (doom || (__LOCAL__ && tools.ghostActive)) return;
    if (cause !== 'isin' && cause !== 'sera' && cause !== 'seraBot' && cause !== 'lazer' && cause !== 'basinc' && cause !== 'pres' && cause !== 'gurultu' && cause !== 'vana') return finish(cause);
    cleanAttack();
    doom = { cause, t: 0, chunks: [] };
    ctx.player.mauled = true;
    ctx.player.body.visible = true;
    if(cause==='isin'){
      noticeTime=0;
      notice.style.display=lost.style.display='none';
      dust=scatterAsh(ctx);
      return;
    }
    const at = ctx.player.group.position.clone();
    if (cause === 'sera' || cause === 'seraBot') {
      const p = ctx.player;
      const center = ctx.world.rooms[31].center;
      const skull = ctx.scene.getObjectByName('greenhouse-skull')?.getWorldPosition(new THREE.Vector3())
        ?? new THREE.Vector3(center.x,1,center.z);
      const inward = new THREE.Vector3(center.x-at.x,0,center.z-at.z).normalize();
      if (!inward.lengthSq()) inward.set(0,0,1);
      const eye = at.clone().addScaledVector(inward,at.distanceTo(new THREE.Vector3(center.x,at.y,center.z))>4 ? 2.5 : -0.4);
      eye.x += inward.z*2.1;
      eye.z -= inward.x*2.1;
      const closeup = skull.clone().add(new THREE.Vector3(1.42,0.92,-0.4));
      p.deathView = () => {
        const t = doom?.t ?? 0;
        const fall = THREE.MathUtils.smoothstep(t,0.36,1.62);
        const gaze = THREE.MathUtils.smoothstep(t,1.48,3.22);
        const focus = at.clone().setY(1.34-fall).lerp(skull,gaze);
        p.camera.position.copy(eye).setY(1.75-fall*1.12).lerp(closeup,gaze);
        p.camera.lookAt(focus);
        p.camera.rotateZ(0.15*Math.sin(t*2)*(1-gaze)-fall*0.18);
      };
      return;
    }
    if (cause === 'lazer' || cause === 'basinc') {
      const p = ctx.player;
      p.clearTrail();
      start.copy(at);
      end.copy(at);
      const center = ctx.world.rooms[p.currentRoomId].center;
      const away = new THREE.Vector3(at.x - center.x, 0, at.z - center.z);
      if (away.lengthSq() < 0.01) away.set(1,0,0);
      away.normalize();
      if (cause === 'lazer') slices = sliceSuit(ctx);
      else {
        const dot = Math.max(...Array.from({ length: 6 }, (_, i) => away.x * Math.cos(i*Math.PI/3) + away.z * Math.sin(i*Math.PI/3)));
        end.set(center.x, 0, center.z).addScaledVector(away, (ctx.world.radius * Math.sqrt(3)/2 - 0.75) / dot);
      }
      p.deathView = () => {
        const t = doom?.t ?? 0;
        const k = THREE.MathUtils.smoothstep(t, 0.18, 0.56);
        const focus = start.clone().lerp(end, k);
        p.body.visible = !slices;
        p.group.children.forEach(child => { if (child instanceof THREE.Sprite) child.visible = false; });
        p.camera.position.copy(focus).addScaledVector(away, -3.6);
        p.camera.position.y += 1.65 + (slices ? 0 : Math.sin(t*95)*0.22*(1-k));
        if (slices) {
          const follow = THREE.MathUtils.smoothstep(t, 0.35, 1.65);
          focus.y = THREE.MathUtils.lerp(start.y + 0.91, 0.24, follow);
          p.camera.position.y = THREE.MathUtils.lerp(start.y + 1.75, 2.15, follow);
        } else {
          focus.copy(p.group.position);
          focus.y += p.body.position.y + 0.84 * Math.cos(p.body.rotation.z);
          const follow = THREE.MathUtils.smoothstep(t,0.09,1.13);
          p.camera.position.copy(p.group.position).addScaledVector(away,-3.2);
          p.camera.position.x += away.z * (1.8-follow);
          p.camera.position.z -= away.x * (1.8-follow);
          p.camera.position.y = 1.45 + 0.6 * Math.sin(Math.PI*follow);
        }
        if (!slices) {
          const reveal = 1 - THREE.MathUtils.smoothstep(t, 0.03, 0.31);
          const tank = new THREE.Vector3(center.x, 1.32, center.z);
          p.camera.position.lerp(new THREE.Vector3(center.x + away.z * 4.5, 2.4, center.z - away.x * 4.5), reveal);
          focus.lerp(tank, reveal);
        }
        p.camera.lookAt(focus);
      };
      p.deathView();
      slices?.update(0);
      return;
    }
    at.y += cause === 'pres' ? 0.15 : 1.65;
    if (cause === 'gurultu') ctx.player.detachables()[2].visible = false;
    if(cause==='vana') return;
    for (let i = 0; i < 45; i++) {
      const mesh = new THREE.Mesh(chunkGeo, gore);
      mesh.position.copy(at);
      mesh.scale.setScalar(0.4 + Math.random());
      ctx.scene.add(mesh);
      const v = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(5);
      v.y = cause === 'pres' ? Math.random() : 1 + Math.random() * 3;
      doom.chunks.push({ mesh, v });
    }
  }

  const collapse = (dt: number): void => {
    const d = doom!;
    d.t += dt;
    const body = ctx.player.body;
    const k = Math.min(1, d.t / (d.cause === 'pres' ? 0.12 : 0.9));
    if (dust) dust.update(dt);
    else if (slices) slices.update(d.t);
    else if (d.cause === 'sera' || d.cause === 'seraBot') {
      const fall = THREE.MathUtils.smoothstep(d.t,0.36,1.62);
      body.rotation.z = Math.sin(d.t*6)*0.14*(1-fall);
      body.rotation.x = -1.53*fall;
      body.position.y = 0.22*fall;
      if (d.t >= 1.53 && d.t-dt < 1.53) ctx.slam?.();
    }
    else if (d.cause === 'basinc') {
      const u = THREE.MathUtils.clamp((d.t-0.12)/0.94,0,1);
      const bounce = Math.max(0,d.t-1.06);
      ctx.player.group.position.lerpVectors(start,end,u*(1.32-0.32*u));
      body.position.y = 5.2*u*(1-u)+0.26*u+Math.abs(Math.sin(bounce*12))*0.35*Math.exp(-bounce*5);
      body.rotation.z = 1.52*u + Math.sin(u*Math.PI)*0.7;
      body.rotation.x = -0.44*Math.sin(u*Math.PI);
      if (d.t >= 1.06 && d.t-dt < 1.06) ctx.slam?.();
    } else if(d.cause==='vana'){
      const snap=Math.sin(Math.PI*Math.min(1,d.t/0.24));
      body.scale.y=1-snap*0.21;
      body.rotation.x=-1.46*THREE.MathUtils.smoothstep(d.t,0.13,0.78);
      body.rotation.z=0.18*Math.sin(d.t*16)*(1-k);
      body.position.y=0.17*k;
    }else if (d.cause === 'pres') body.scale.set(1 + k * 0.7, 1 - k * 0.92, 1 + k * 0.7);
    else {
      body.rotation.x = (-Math.PI / 2) * k * k;
      body.position.y = 0.18 * k;
    }
    for (const c of d.chunks) {
      c.v.y -= 9.8 * dt;
      c.mesh.position.addScaledVector(c.v, dt);
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        c.v.set(0, 0, 0);
      }
    }
    if (d.cause === 'sera' || d.cause === 'seraBot') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t,4.1,5.3));
      if (d.t < 5.5) return;
    } else if (d.cause === 'isin') {
      black.style.opacity=String(THREE.MathUtils.smoothstep(d.t,1.97,2.8));
      if(d.t<2.95) return;
    } else if (d.cause === 'lazer') {
      black.style.opacity = String(THREE.MathUtils.smoothstep(d.t, 3.15, 4.35));
      if (d.t < 4.75) return;
    } else {
      black.style.opacity = String(THREE.MathUtils.clamp(d.t - 1.6, 0, 1));
      if (d.t < 2.6) return;
    }
    endDoom();
    finish(d.cause);
    if (d.cause === 'isin' || d.cause === 'lazer' || d.cause === 'sera' || d.cause === 'seraBot') {
      revealTime = 0.42;
      black.style.opacity = '1';
    }
  };

  function endDoom(): void {
    if (!doom) return;
    doom.chunks.forEach((c) => c.mesh.removeFromParent());
    dust?.dispose();
    dust=undefined;
    slices?.dispose();
    slices = undefined;
    ctx.player.deathView = undefined;
    ctx.player.group.visible = true;
    ctx.player.body.visible = true;
    doom = null;
    const body = ctx.player.body;
    body.scale.set(1, 1, 1);
    body.rotation.set(0, 0, 0);
    body.position.y = 0;
    ctx.player.detachables()[2].visible = true;
    ctx.player.mauled = false;
    black.style.opacity = '0';
  }

  const SEVER = [1.9, 2.7, 3.6];
  const GRIP = 0.35;
  const END = 8;
  type Bit = { obj: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3; hold: number; r: number };
  const drop = new THREE.SphereGeometry(0.035, 6, 4);
  const blood = new THREE.MeshBasicMaterial({ color: '#6d0f14' });
  let scene: { attack: Maul; t: number; next: number; bits: Bit[]; hidden: THREE.Object3D[] } | null = null;
  const rand = (s: number): number => (Math.random() - 0.5) * s;

  const spray = (at: THREE.Vector3, count: number): void => {
    for (let i = 0; i < count; i++) {
      const obj = new THREE.Mesh(drop, blood);
      obj.position.copy(at);
      ctx.scene.add(obj);
      scene!.bits.push({ obj, v: new THREE.Vector3(rand(3), 1 + Math.random() * 3, rand(3)), spin: new THREE.Vector3(), hold: 0, r: 0.012 });
    }
  };

  const maul = (attack: Maul): void => {
    if ((__LOCAL__ && tools.ghostActive) || doom) { attack.end(); return; }
    if (scene) return;
    scene = { attack, t: 0, next: 0, bits: [], hidden: [] };
    ctx.player.mauled = true;
    ctx.player.group.rotation.y = attack.yaw;
    ctx.player.body.visible = true;
    ctx.player.detachables().forEach((part) => (part.visible = true));
    ctx.cue('fail', 0.6);
  };

  const fly = (bit: Bit, dt: number, { cx, cz, apothem }: Maul): void => {
    const p = bit.obj.position;
    bit.v.y -= 9.8 * dt;
    p.addScaledVector(bit.v, dt);
    for (let k = 0; k < 6; k++) {
      const nx = Math.cos((k * Math.PI) / 3);
      const nz = Math.sin((k * Math.PI) / 3);
      const over = (p.x - cx) * nx + (p.z - cz) * nz - (apothem - 0.35);
      const out = bit.v.x * nx + bit.v.z * nz;
      if (over <= 0 || out <= 0) continue;
      p.x -= nx * over;
      p.z -= nz * over;
      bit.v.x -= 1.7 * out * nx;
      bit.v.z -= 1.7 * out * nz;
    }
    if (p.y < bit.r) {
      p.y = bit.r;
      bit.v.y = Math.abs(bit.v.y) > 1 ? -bit.v.y * 0.4 : 0;
      bit.v.x *= 0.8;
      bit.v.z *= 0.8;
      bit.spin.multiplyScalar(0.8);
      if (bit.r < 0.05) {
        bit.v.set(0, 0, 0);
        bit.obj.scale.set(2.4, 0.15, 2.4);
      }
    }
    bit.obj.rotation.x += bit.spin.x * dt;
    bit.obj.rotation.z += bit.spin.z * dt;
  };

  function cleanAttack(): void {
    if (!scene) return;
    const { attack, bits, hidden } = scene;
    scene = null;
    bits.forEach((b) => b.obj.removeFromParent());
    hidden.forEach((part) => (part.visible = true));
    ctx.player.body.rotation.set(0, 0, 0);
    ctx.player.body.position.y = 0;
    ctx.player.mauled = false;
    black.style.opacity = '0';
    attack.end();
  }

  const play = (dt: number): void => {
    const s = scene!;
    s.t += dt;
    const { attack, t } = s;
    const yaw = ctx.player.group.rotation.y;
    attack.pose(t, dt);

    const body = ctx.player.body;
    const fall = Math.min(1, t / 0.45);
    body.rotation.x = (-Math.PI / 2) * fall * fall;
    body.position.y = 0.18 * fall;
    const fighting = t > 0.5 && t < SEVER[2];
    body.rotation.z = fighting ? Math.sin(t * 17) * 0.09 : 0;
    const parts = ctx.player.detachables();
    parts.forEach((part, i) => {
      if (fighting && part.visible) part.rotation.set(-2 + Math.sin(t * 14 + i * 2) * 0.7, Math.sin(t * 9 + i) * 0.4, part.rotation.z);
    });

    if (s.next < SEVER.length && t >= SEVER[s.next]) {
      const part = parts[s.next++];
      part.updateWorldMatrix(true, false);
      const clone = part.clone();
      part.matrixWorld.decompose(clone.position, clone.quaternion, clone.scale);
      clone.visible = true;
      ctx.scene.add(clone);
      spray(clone.position, 22);
      part.visible = false;
      s.hidden.push(part);
      s.bits.push({ obj: clone, v: new THREE.Vector3(), spin: new THREE.Vector3(), hold: GRIP, r: 0.13 });
      ctx.cue('fail', 0.45 + s.next * 0.1);
    }

    for (const bit of s.bits) {
      if (bit.hold > 0) {
        bit.hold -= dt;
        bit.obj.position.copy(attack.mouth());
        if (bit.hold <= 0) {
          const a = yaw + (s.next % 2 ? 1 : -1) * (Math.PI / 2) + rand(1.2);
          const power = 5 + Math.random() * 3;
          bit.v.set(Math.sin(a) * power, 2.5 + Math.random() * 2, Math.cos(a) * power);
          bit.spin.set(rand(16), 0, rand(16));
        }
      } else fly(bit, dt, attack);
    }

    danger(t < SEVER[2] ? 0.45 + Math.sin(t * 9) * 0.3 : Math.max(0, 1 - (t - SEVER[2]) / 1.5));
    black.style.opacity = String(THREE.MathUtils.clamp((t - (END - 1.1)) / 0.9, 0, 1));
    if (t >= END) die('bekci');
  };

  return {
    die,
    maul,
    danger,
    update(dt: number): Box[] {
      if (scene && ctx.player.currentRoomId!==20) cleanAttack();
      if (scene) play(dt);
      if (revealTime > 0) {
        revealTime = Math.max(0, revealTime - dt);
        black.style.opacity = String(THREE.MathUtils.smoothstep(revealTime, 0, 0.42));
      }
      if (doom) collapse(dt);
      visit(ctx.player.currentRoomId);
      noticeTime -= dt;
      const elapsed = NOTICE_TIME - noticeTime;
      if (elapsed >= 5) lost.style.display = 'none';
      if (noticeTime > 0 && notice.textContent !== message) {
        const count = Math.ceil(message.length * Math.min(1, elapsed / 2.45));
        if (count > (notice.textContent?.length ?? 0)) {
          if (message[count-1] !== ' ') typeKey();
          notice.textContent = message.slice(0, count);
        }
      }
      if (noticeTime <= 0) notice.style.display = 'none';
      return [];
    },
    dispose(): void {
      endDoom();
      cleanAttack();
      veil.remove();
      black.remove();
      drop.dispose();
      blood.dispose();
      notice.remove();
      lost.remove();
      chunkGeo.dispose();
      gore.dispose();
    },
  };
}
