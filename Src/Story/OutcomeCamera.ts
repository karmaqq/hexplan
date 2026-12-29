import { cacheSpot } from '../Rooms/Room13_23';
import * as THREE from 'three';
import { BENCH, DOORS, game, quarantine } from '../Core/World';
import type { App } from '../Core/App';

const flags = () => new Set([
  ...game.openLocks, ...(quarantine.armed ? ['armed'] : []),
  ...(game.crafted ? ['crafted'] : []),
]);
const LOCKER_ARRIVE = 4.6;
const LOCKER_TIME = 6.8;
const cores = ['core0','core1','core2'];
const doorFlags = ['guc','pres','kol28'];
const events: Array<[string, number]> = [['drain',13],['kol34',0],['crafted',4],['isik',32],['exposed',17]];

export class OutcomeCamera {
  private seen = flags();
  private camera = new THREE.PerspectiveCamera(66,1,0.05,300);
  private queue: string[] = [];
  private target = -1;
  private door?: { eye: THREE.Vector3; look: THREE.Vector3 };
  private elapsed = 0;
  private source = -1;
  private lastRoom = -1;
  private turn?: {x:number;z:number;time:number;from:number;pitch:number;id:number};

  get active(){return this.target>=0;}

  constructor() {
    window.addEventListener('mousemove', e=>{
      if(e.movementX || e.movementY) this.turn=undefined;
    },true);
    const guard = (e:Event)=>{
      if(this.target<0 || (e instanceof KeyboardEvent && e.code==='Escape')) return;
      e.stopImmediatePropagation();
    };
    for(const name of ['keydown','mousedown','wheel','mousemove']) window.addEventListener(name,guard,true);
  }

  reset(app: App): void {
    this.cancel(app);
    this.queue.length = 0;
    this.lastRoom = -1;
    this.seen = flags();
  }

  cancel(app:App) {
    if(this.target>=0){
      if(this.target===19) app.previewRoom(19,0,-1);
      app.roomBuilder.endPreview(app.player.currentRoomId);
      app.player.releaseKeys();
    }
    this.target=-1;
    document.body.classList.remove('shot');
    this.turn=undefined;
    this.door=undefined;
  }

  observe(app:App, blocked:boolean) {
    const next=flags();
    const previous=this.seen;
    this.seen=next;
    const fresh=(key:string)=>next.has(key)&&!previous.has(key);
    const p=app.player;
    const id=p.currentRoomId;
    const arrivedAtStands = this.lastRoom === 13 && id === 29 && next.has('bridge') && !next.has('kaideGoruldu');
    this.lastRoom = id;
    if(blocked || p.stunned || p.mauled || p.cine){
      this.cancel(app);
      return;
    }
    if(next.has('armed') && !previous.has('armed') && id===23){
      const hub=app.world.rooms[23].center;
      this.turn={x:hub.x,z:hub.z,time:0,from:p.yaw,pitch:p.pitch,id};
    }
    for(const key of [...doorFlags, ...events.map(([name])=>name), ...cores]) if(fresh(key)) this.queue.push(key);
    if(arrivedAtStands) this.queue.unshift('kaideGoruldu');
    if(this.active || !this.queue.length || quarantine.left>0 || p.usingStation || document.querySelector('.journal-sheet.on')) return;
    const key=this.queue.shift()!;
    this.door=undefined;
    let target=events.find(([name])=>name===key)?.[1] ?? -1;
    if (key === 'kaideGoruldu') {
      if (id !== 29) return;
      target = 29;
      game.openLocks.push(key);
    }
    if(cores.includes(key)) {
      if(cores.every(k=>next.has(k))) return;
      target=19;
    }
    const found=DOORS.find(d=>d.flag===key);
    if(found && doorFlags.includes(key)){
      target=found.b===id?found.b:found.a;
      const other=target===found.a?found.b:found.a;
      const near=app.world.rooms[target].center, far=app.world.rooms[other].center;
      const look=new THREE.Vector3((near.x+far.x)/2,1.2,(near.z+far.z)/2);
      const eye=new THREE.Vector3(near.x-look.x,0,near.z-look.z).setLength(5.5).add(look);
      eye.y=2.9;
      eye.x+=(near.z-far.z)*0.09;
      eye.z-=(near.x-far.x)*0.09;
      this.door={eye,look};
    }
    if(target<0) return;
    this.turn=undefined;
    this.source=id;
    this.target=target;
    this.elapsed=0;
    document.body.classList.add('shot');
    p.releaseKeys();
    app.save();
  }

  private walkToLocker(app:App,cam:THREE.PerspectiveCamera):number {
    const hall=app.world.rooms[6].center, home=app.world.rooms[17].center;
    const gate=new THREE.Vector3((hall.x+home.x)/2,0,(hall.z+home.z)/2);
    const ahead=new THREE.Vector3(home.x-hall.x,0,home.z-hall.z).normalize();
    const point=(along:number,y:number)=>gate.clone().addScaledVector(ahead,along).setY(y);
    const points=[point(-6,2.3),point(-2,1.75),point(1.5,1.65)];
    if(gate.z-home.z<2) points.push(new THREE.Vector3(home.x+(gate.x<home.x?-3.6:3.6),1.7,home.z+1.6));
    points.push(new THREE.Vector3(home.x,1.75,home.z+4.2));
    const u=THREE.MathUtils.smoothstep(this.elapsed,0,LOCKER_ARRIVE);
    cam.position.copy(new THREE.CatmullRomCurve3(points,false,'centripetal').getPointAt(u));
    const sign=point(0,2.55);
    const locker=new THREE.Vector3(home.x,1.35,home.z);
    cam.lookAt(sign.lerp(locker,THREE.MathUtils.smoothstep(u,0.14,0.38)));
    return cam.position.clone().sub(gate).dot(ahead)<0?6:17;
  }

  look(app:App,dt:number){
    const turn=this.turn;
    if(!turn) return;
    const p=app.player;
    if(p.currentRoomId!==turn.id || p.stunned || p.mauled || p.cine || (turn.id===23&&!quarantine.armed)){
      this.turn=undefined;
      return;
    }
    if(p.usingStation){
      turn.from=p.yaw;
      turn.pitch=p.pitch;
      return;
    }
    const pos=p.group.position;
    const delta=Math.atan2(turn.x-pos.x,turn.z-pos.z)-turn.from;
    turn.time+=dt;
    const t=THREE.MathUtils.smoothstep(turn.time,0,turn.id===23?0.32:0.54);
    p.yaw=turn.from+t*Math.atan2(Math.sin(delta),Math.cos(delta));
    p.pitch=THREE.MathUtils.lerp(turn.pitch,-0.06,t);
    if(t===1) this.turn=undefined;
  }

  render(app:App,dt:number) {
    if(this.target<0) return false;
    const p=app.player;
    const id=this.target;
    const duration=id===17?LOCKER_TIME:id===0?3.6:id===13?5.8:this.door?2.7:2.1;
    this.elapsed+=dt;
    if(this.elapsed>=duration || p.currentRoomId!==this.source || p.cine || p.mauled || p.stunned || quarantine.left>0){
      this.cancel(app);
      return false;
    }
    const t=THREE.MathUtils.smoothstep(this.elapsed,0,duration);
    const {x,z}=app.world.rooms[id].center;
    const cam=this.camera;
    let room=id;
    cam.aspect=app.camera.aspect;
    cam.updateProjectionMatrix();
    if(this.door){
      cam.position.copy(this.door.eye).lerp(this.door.look,t*0.18);
      cam.lookAt(this.door.look);
    }else if(id===4){
      const position=p.group.position;
      const bench=new THREE.Vector3(x+BENCH.x,1.05,z+BENCH.z);
      const across=bench.clone().sub(position).setY(0).normalize();
      cam.position.copy(bench).addScaledVector(across,3.1);
      cam.position.y=2.25;
      cam.lookAt(bench.lerp(position.clone().add(new THREE.Vector3(0,1.25,0)),0.45));
    }else if(id===29){
      cam.position.set(x+2.15-0.65*t,3.3-0.24*t,z+5.35-0.35*t);
      cam.lookAt(x,0.62,z);
    }else if(id===17){
      room=this.walkToLocker(app,cam);
    }else if(id===13){
      cam.position.set(x+3.8-t,4.45,z+5.8-1.5*t);
      const pan=THREE.MathUtils.smootherstep(this.elapsed,2.1,5.1);
      const site=cacheSpot(app.world.rooms[13]);
      cam.position.lerp(new THREE.Vector3(x+site.x*0.52,0.12,z+site.z*0.52),pan);
      cam.lookAt(x-0.6+(site.x+0.6)*pan,-0.25-1.78*pan,z-0.45+(site.z+0.45)*pan);
    }else if(id===0){
      cam.position.set(x+2.4-t,2.1,z+6.2);
      cam.lookAt(x, 1.2+5*(1-THREE.MathUtils.smoothstep(this.elapsed,0,2.6)),z);
    }else if(id===32){
      const angle=app.world.rooms[32].edgeAngles[app.world.rooms[32].neighbors.indexOf(31)]+0.19;
      const back=3.1+t*0.8;
      cam.position.set(x-Math.sin(angle)*back,1.72-t*0.4,z+Math.cos(angle)*back);
      cam.lookAt(x,1.93+3.5*THREE.MathUtils.smoothstep(t,0.35,1),z);
    }else if(id===19){
      cam.position.set(x,2,z+1);
      cam.lookAt(x,10,z-2.6+t*2);
    }else{
      cam.position.set(x+3-t,4.4,z+4.6-t);
      cam.lookAt(x,0.1,z);
    }
    app.previewRoom(room,dt,this.elapsed);
    const roof: THREE.Object3D[] = [];
    if (id === 0) app.scene.getObjectByName('room-0')?.traverse(node => {
      if (node.visible && node.userData.ceiling) { roof.push(node); node.visible = false; }
    });
    const hidden = p.group.children.filter(node => node.visible && !(node instanceof THREE.Light));
    if (id === 32 || id === 0) {
      p.clearTrail();
      for(const node of hidden) node.visible = false;
    }
    try { app.renderer.render(app.scene,cam); }
    finally { for(const node of hidden) node.visible = true; for (const node of roof) node.visible = true; }
    return true;
  }
}
