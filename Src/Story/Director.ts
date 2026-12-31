import * as THREE from 'three';
import type { Ladder } from '../Rooms/RoomCore';
import { type Lesson, LESSONS } from './Scenes';
import { CONFIG, game, quarantine, saveGame, BENCH, BRIDGE_BAY } from '../Core/World';
import { characterLine, cursorMode } from '../UI/UI';

export type StoryContext = {
  room: number;
  position: THREE.Vector3;
  local: { x: number; z: number };
  yaw: number;
  pitch: number;
  intro: 'fly' | 'sit' | null;
  mode: string;
  boosting: boolean;
  ladders: readonly Ladder[];
  bridgeLanding?: { x: number; z: number };
};

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
};

class LessonView {
  private readonly root = make('div', 'hud-card lesson');
  private readonly title = make('b');
  private readonly text = make('span');
  private readonly row = make('div', 'lesson-keys');
  private readonly bar = make('i', 'lesson-bar');
  private caps: HTMLElement[] = [];

  constructor() {
    this.root.append(this.title, this.text, this.row, this.bar);
    document.getElementById('app')?.append(this.root);
  }

  show(lesson: Lesson): void {
    this.title.textContent = lesson.title;
    this.text.textContent = lesson.text;
    this.text.hidden = !lesson.text;
    this.caps = lesson.keys.map((k) => make('kbd', '', k.label));
    this.row.classList.toggle('movement-keys', lesson.id === 'move');
    this.row.replaceChildren(...this.caps);
    this.root.className = `hud-card lesson on${lesson.danger ? ' danger' : ''}`;
  }

  light(live: boolean[], learned: boolean[], progress: number, keys: Lesson['keys']): void {
    this.caps.forEach((cap, i) => { if (cap.textContent !== keys[i]?.label) cap.textContent = keys[i]?.label ?? ''; });
    this.caps.forEach((cap, i) => {
      cap.classList.toggle('live', live[i]);
      cap.classList.toggle('ok', learned[i]);
    });
    this.bar.style.transform = `scaleX(${Math.min(1, progress)})`;
  }

  complete(): void {
    this.caps.forEach((cap) => cap.classList.add('ok'));
    this.bar.style.transform = 'scaleX(1)';
    this.root.classList.add('done');
  }

  hide(): void {
    this.root.classList.remove('on');
  }
}

export const CAPSULE_HATCH_YAW = -2 * Math.PI / 3;
export const CAPSULE_WINDOW = { height: 1.56, depth: 0.966 };
const CAPSULE_STEP_OUT = 1.72;

export function capsuleExitOffset(distance = CAPSULE_STEP_OUT) {
  return { x: Math.sin(CAPSULE_HATCH_YAW) * distance, z: Math.cos(CAPSULE_HATCH_YAW) * distance };
}

export function buildCapsule(root: THREE.Group) {
  const pad = new THREE.Group();
  root.add(pad);
  const alloy = (color: string, metalness = 0.55) => new THREE.MeshStandardMaterial({
    color, metalness, roughness: 0.36, side: THREE.DoubleSide, fog: false,
    emissive: color, emissiveIntensity: 0.15,
  });
  const shell = alloy('#b5c7ce'), frame = alloy('#253547'), gold = alloy('#cb803b');
  const blue = new THREE.MeshBasicMaterial({color:'#79faff',fog:false,toneMapped:false});
  const glass = new THREE.MeshBasicMaterial({color:'#72d9f5',transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false});
  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo,mat);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  };
  const hoop = (parent: THREE.Group, r: number, y: number, thickness: number, mat: THREE.Material) =>
    add(parent,new THREE.TorusGeometry(r,thickness,6,48).rotateX(Math.PI/2),mat,0,y,0);
  const h=2.34, r=0.88;
  add(pad,new THREE.CylinderGeometry(0.97,0.76,0.23,32),frame,0,-0.103,0);
  add(root,new THREE.CylinderGeometry(0.68,0.98,0.23,32),shell,0,h+0.105,0);
  add(root,new THREE.CylinderGeometry(0.48,0.63,0.1,16),frame,0,h+0.26,0);
  hoop(root,0.88,h+0.09,0.03,blue);
  hoop(pad,0.78,0.018,0.013,blue);
  hoop(pad,0.93,-0.045,0.03,gold);
  add(root,new THREE.CylinderGeometry(r,r,h,32,1,true,Math.PI/2,Math.PI),frame,0,h/2,0);
  for (const sign of [-1,1]) {
    add(root,new THREE.BoxGeometry(0.105,h,0.1),shell,sign*0.81,h/2,-0.32);
    add(root,new THREE.BoxGeometry(0.026,h-0.28,0.03),blue,sign*0.81,h/2,-0.26);
  }
  const radius = 0.927, eye = CAPSULE_WINDOW.height, port = 0.425;
  const leaves = [-1, 1].map(sign => {
  const hatch = new THREE.Group();
  root.add(hatch);
  const skin=new THREE.BufferGeometry();
  const xyz:number[]=[], indices:number[]=[];
  const edge=Math.asin(port/radius);
  for(let i=0;i<=32;i++){
    const angle=sign*(i>16 ? edge+(Math.PI/2-edge)*(i-16)/16
      : Math.asin(port*Math.sin(i*Math.PI/32)/radius));
    const x=radius*Math.sin(angle), z=radius*Math.cos(angle);
    const aperture=Math.sqrt(Math.max(0,port*port-x*x));
    for(const y of [0,eye-aperture,eye+aperture,h]) xyz.push(x,y,z);
    if(i) for(const j of [4*i-4,4*i-2]) indices.push(j,j+4,j+1,j+1,j+4,j+5);
  }
  skin.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  skin.setIndex(indices);
  skin.computeVertexNormals();
  add(hatch,skin,shell,0,0,0);
  const side = sign < 0 ? -Math.PI/2 : 0;
  add(hatch,new THREE.CylinderGeometry(0.945,0.945,1.02,16,1,true,side,Math.PI/2),frame,0,0.51,0);
  for(const y of [0.14,0.99]) add(hatch,new THREE.CylinderGeometry(0.95,0.95,0.04,16,1,true,side,Math.PI/2),gold,0,y,0);
  const arc = sign < 0 ? Math.PI/2 : -Math.PI/2;
  add(hatch,new THREE.CircleGeometry(port,24,arc,Math.PI),glass,0,eye,CAPSULE_WINDOW.depth);
  for(const [size,width,mat] of [[0.457,0.055,frame],[0.413,0.012,blue],[0.49,0.01,gold]] as const)
    add(hatch,new THREE.TorusGeometry(size,width,8,24,Math.PI),mat,0,eye,0.97).rotation.z=arc;
  for(let i=0;i<6;i++) {
    const a=arc+(i+0.5)*Math.PI/6;
    add(hatch,new THREE.CylinderGeometry(0.018,0.018,0.025,6).rotateX(Math.PI/2),shell,0.46*Math.cos(a),eye+0.46*Math.sin(a),1.02);
    add(hatch,new THREE.BoxGeometry(0.18,0.029,0.028),i===0?blue:gold,sign*0.103,0.36+i*0.068,0.953);
  }
  return { hatch, sign };
  });
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    add(root,new THREE.BoxGeometry(0.096,0.09,0.1),i%3?frame:gold,0.86*Math.sin(a),h+0.14,0.86*Math.cos(a)).rotation.y=a;
  }
  const vacuum = new THREE.Group();
  vacuum.position.set(0, eye - 0.12, 1.06);
  root.add(vacuum);
  const suction = new THREE.MeshBasicMaterial({color:'#aaf6ff',transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});
  [0.17,0.31,0.46].forEach((size,i)=>add(vacuum,new THREE.TorusGeometry(size,0.009-i*0.0015,4,40),suction,0,0,i*0.025));
  const streak = new THREE.BoxGeometry(0.19,0.012,0.012);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    const reach=0.5+(i%3)*0.045;
    add(vacuum,streak,suction,Math.cos(a)*reach,Math.sin(a)*reach,0.03).rotation.z=a;
  }
  const open = (amount: number) => {
    const pull = THREE.MathUtils.clamp(amount / 0.45, 0, 1);
    vacuum.visible = pull > 0.01 && pull < 1;
    vacuum.scale.setScalar(0.3 + pull * 1.05);
    vacuum.rotation.z = amount * 8;
    suction.opacity = Math.sin(pull * Math.PI) * 0.85;
    const lift = THREE.MathUtils.smoothstep(amount, 0, 0.29);
    const split = THREE.MathUtils.smootherstep(amount, 0.29, 1);
    for (const { hatch, sign } of leaves) {
      hatch.position.set(sign * split * 0.15, lift * 0.13, lift * 0.065);
      hatch.rotation.y = sign * split * Math.PI / 2;
    }
  };
  return {pad,open};
}

const SETTLE = 0.3;
const URGENT_SETTLE = 0.1;
const PRAISE = 0.35;
const BREATHE = 0.2;
const BENCH_REACH = 2.4;
const LEAVE_GRACE = 1.2;

type Active = { lesson: Lesson; held: number[]; away: number; x: number; z: number; distance: number };

export class Director {
  private readonly card = new LessonView();
  private readonly drift = document.createElement('div');
  private readonly down = new Set<string>();
  private readonly tapped = new Set<string>();
  private quiet = 2;
  private praise = 0;
  private waiting: { id: string; time: number } = { id: '', time: 0 };
  private active: Active | null = null;

  constructor() {
    this.drift.className = 'drift-warning';
    this.drift.setAttribute('role', 'status');
    this.drift.innerHTML = '<b>Sapma Anomalisi</b><span>Anomaliyi çözmediğin sürece kapılar seni farklı yerlere götürür</span>';
    document.getElementById('app')?.append(this.drift);
    window.addEventListener('keydown', (e) => {
      this.down.add(e.code);
      this.tapped.add(e.code);
    }, true);
    window.addEventListener('keyup', (e) => this.down.delete(e.code), true);
    window.addEventListener('blur', () => this.down.clear());
  }

  reset(): void {
    this.drop();
    this.card.hide();
    this.down.clear();
    this.tapped.clear();
    this.praise = 0;
    this.quiet = 2;
    this.drift.classList.remove('on');
    this.waiting = { id: '', time: 0 };
  }

  update(dt: number, c: StoryContext): void {
    const paused = cursorMode() === 'menu';
    const inDriftRoom = c.room === 6 && !game.driftSolved && !c.intro;
    this.drift.classList.toggle('on', inDriftRoom && !paused);
    if (c.intro === 'fly') {
      this.drop();
      this.tapped.clear();
      return;
    }
    const bridge = c.bridgeLanding;
    if (!paused && c.room === 13 && bridge && !game.crafted && !game.lessons.includes('bridgeSeen')
      && c.position.y > -0.2 && Math.hypot(c.position.x - bridge.x, c.position.z - bridge.z) < BRIDGE_BAY.length + 1.4) {
      game.lessons.push('bridgeSeen');
      saveGame();
      characterLine('Sanırım bunu tamir edebilirim.');
    }
    if (!game.benchSeen && game.lessons.includes('bridgeSeen') && c.room === BENCH.room
      && Math.hypot(c.local.x - BENCH.x, c.local.z - BENCH.z) < BENCH_REACH) {
      game.benchSeen = true;
      saveGame();
    }
    this.updateLesson(dt, c, paused);
    this.tapped.clear();
  }

  private updateLesson(dt: number, c: StoryContext, paused: boolean): void {
    if (quarantine.left > 0) {
      this.praise = 0;
      this.drop();
      this.card.hide();
      return;
    }
    if (this.praise > 0) {
      this.praise -= dt;
      if (this.praise <= 0) {
        this.card.hide();
        this.quiet = BREATHE;
      }
      return;
    }
    if (this.active?.lesson.id === 'chest' && cursorMode() !== 'chest') {
      game.lessons.push('chest');
      saveGame();
      this.drop();
      return;
    }
    const open = (l: Lesson) => CONFIG.ui.showHelp && !c.intro && (l.repeat || !game.lessons.includes(l.id));
    const urgent = this.active && !this.active.lesson.urgent
      && LESSONS.some((l) => l.urgent && open(l) && l.when(c));
    if (urgent) this.drop();
    if (this.active) {
      this.practise(dt, c, this.active, paused);
      return;
    }
    if (paused) return;
    this.quiet = Math.max(0, this.quiet - dt);
    const eligible = LESSONS.filter((l) => open(l) && l.when(c));
    const next = eligible.find((l) => l.urgent) ?? eligible[0];
    if (!next) {
      this.waiting = { id: '', time: 0 };
      return;
    }
    if (this.waiting.id !== next.id) this.waiting = { id: next.id, time: 0 };
    this.waiting.time += dt;
    const ready = next.urgent ? this.waiting.time > URGENT_SETTLE : this.waiting.time > SETTLE && this.quiet <= 0;
    if (!ready) return;
    this.active = { lesson: next, held: next.keys.map(() => 0), away: 0, x: c.position.x, z: c.position.z, distance: 0 };
    this.card.show(next);
  }

  private practise(dt: number, c: StoryContext, active: Active, paused: boolean): void {
    const { lesson } = active;
    const live = lesson.keys.map((k) => k.codes.some((code) => this.down.has(code) || this.tapped.has(code)));
    if (!paused) {
      live.forEach((on, i) => on && (active.held[i] = 1));
      if (lesson.id === 'move' && c.room === 0 && live.some(Boolean)) {
        active.distance += Math.hypot(c.position.x - active.x, c.position.z - active.z);
      }
    }
    active.x = c.position.x;
    active.z = c.position.z;
    const learned = active.held.map((t) => t > 0);
    const share = lesson.id === 'move' ? active.distance / 0.75
      : learned.filter(Boolean).length / Math.max(1, learned.length);
    this.card.light(live, learned, share, lesson.keys);

    const finished = lesson.done ? lesson.done(c, active) : learned.every(Boolean);
    if (finished) {
      if (!lesson.repeat) {
        game.lessons.push(lesson.id);
        saveGame();
      }
      this.card.complete();
      this.praise = PRAISE;
      this.active = null;
      return;
    }
    active.away = lesson.when(c) || paused ? 0 : active.away + dt;
    if (active.away > LEAVE_GRACE) {
      this.drop();
    }
  }

  private drop(): void {
    if (!this.active) return;
    this.active = null;
    this.quiet = 1;
    this.card.hide();
  }
}
