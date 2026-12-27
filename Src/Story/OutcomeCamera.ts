import * as THREE from 'three';
import { game, quarantine } from '../Core/World';
import type { App } from '../Core/App';

const flags = () => new Set([...game.openLocks, ...(quarantine.armed ? ['armed'] : []), ...(game.journalRead ? ['journal'] : [])]);
const doors = [[25,24,'pres'],[23,22,'armed'],[34,35,'kol34'],[10,9,'guc']] as const;
const cores = ['core0','core1','core2'];

export class OutcomeCamera {
  private seen = flags();
  private camera = new THREE.PerspectiveCamera(66,1,0.05,300);
  private pending = false;
  private target = -1;
  private elapsed = 0;
  private source = -1;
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

  cancel(app:App) {
    if(this.target>=0){
      if(this.target===19) app.previewRoom(19,0,-1);
      app.roomBuilder.endPreview(app.player.currentRoomId);
      app.player.releaseKeys();
    }
    this.target=-1;
    this.turn=undefined;
    this.pending=false;
  }

  observe(app:App, blocked:boolean) {
    const next=flags();
    const previous=this.seen;
    this.seen=next;
    const fresh=(key:string)=>next.has(key)&&!previous.has(key);
    const p=app.player;
    const id=p.currentRoomId;
    if(blocked || p.stunned || p.mauled || p.cine){
      this.cancel(app);
      return;
    }
    for(const [src,dst,key] of doors){
      if(src!==id || !fresh(key)) continue;
      const a=app.world.rooms[src].center, b=app.world.rooms[dst].center;
      this.turn={x:(a.x+b.x)/2,z:(a.z+b.z)/2,time:0,from:p.yaw,pitch:p.pitch,id};
    }
    if(id===7 && fresh('journal')) this.pending=true;
    if(id!==7) this.pending=false;
    let target=-1;
    if(id===23 && fresh('drain')) target=13;
    if(id===29 && cores.some(fresh)) target=cores.every(k=>next.has(k))?0:19;
    if(this.pending && !document.querySelector('.journal-sheet.on')){
      target=19;
      this.pending=false;
    }
    if(target<0 || quarantine.left>0) return;
    this.turn=undefined;
    this.source=id;
    this.target=target;
    this.elapsed=0;
    p.releaseKeys();
    app.save();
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
    const duration=id===13?3.85:2.1;
    this.elapsed+=dt;
    if(this.elapsed>=duration || p.currentRoomId!==this.source || p.cine || p.mauled || p.stunned || quarantine.left>0){
      this.cancel(app);
      return false;
    }
    const t=THREE.MathUtils.smoothstep(this.elapsed,0,duration);
    const {x,z}=app.world.rooms[id].center;
    const cam=this.camera;
    cam.aspect=app.camera.aspect;
    cam.updateProjectionMatrix();
    if(id===13){
      cam.position.set(x+3.8-t,4.45,z+5.8-1.5*t);
      cam.lookAt(x-0.6,-0.25+0.66*t,z-0.45);
    }else if(id===19){
      cam.position.set(x,2,z+1);
      cam.lookAt(x,10,z-2.6+t*2);
    }else{
      cam.position.set(x+3-t,4.4,z+4.6-t);
      cam.lookAt(x,0.1,z);
    }
    app.previewRoom(id,dt,this.elapsed);
    app.renderer.render(app.scene,cam);
    return true;
  }
}
