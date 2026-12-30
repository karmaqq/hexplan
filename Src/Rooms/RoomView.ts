import { tools } from '../Tools';
import * as THREE from 'three';
import {CONFIG,edgeAllowsPass,type WorldState} from '../Core/World';

type Lamp = {id:number; light:THREE.PointLight};
type Groups = Map<number,THREE.Group>;

export class RoomView {
  private readonly pool:THREE.PointLight[]=[];
  private readonly lamps:Lamp[]=[];
  private selected:Lamp[]=[];
  readonly live=new Set<number>();

  constructor(private scene:THREE.Scene, private world:WorldState, private shells:Groups, private rooms:Groups){
    for(const [id,group] of rooms){
      group.traverse(node=>{
        if(!(node instanceof THREE.PointLight)) return;
        node.layers.set(2);
        this.lamps.push({id,light:node});
      });
    }
    for(let i=0;i<Math.min(this.lamps.length,9);i++){
      const light=new THREE.PointLight(0xffffff,0);
      this.pool.push(light);
      scene.add(light);
    }
    this.select(0,true);
  }

  private compact = false;

  updateVisibility(id:number, changed:boolean, position:THREE.Vector3) {
    const center = this.world.rooms[id].center;
    const radius = this.world.radius;
    const compact = !(__LOCAL__ && tools.ghostActive) && id !== 19 && CONFIG.world.showCeiling &&
      Math.hypot(position.x-center.x,position.z-center.z) < radius*(this.compact ? 0.48 : 0.42);
    if (changed || compact !== this.compact) this.select(id,false,compact);
  }

  select(id:number,all=false,compact=false){
    this.compact = compact;
    const rooms=this.world.rooms;
    const start=rooms[id];
    if(!start) return;
    this.live.clear();
    this.live.add(id);
    const enclosed = !all && CONFIG.world.showCeiling && !(__LOCAL__ && tools.ghostActive) && id !== 19;
    for(const [side,mid] of start.neighbors.entries()){
      if(mid===null || (enclosed && !edgeAllowsPass(start.edges[side]))) continue;
      this.live.add(mid);
      const room=rooms[mid];
      room.neighbors.forEach((n,i)=>{
        if(n===null || !edgeAllowsPass(room.edges[i])) return;
        if (compact) {
          const a = start.center, b = room.center, c = rooms[n].center;
          if (Math.hypot(c.x+a.x-2*b.x,c.z+a.z-2*b.z) > 0.01) return;
        }
        this.live.add(n);
        let previous:number=mid, current:number=n;
        for(let k=0;k<rooms.length;k++){
          const a=rooms[previous].center,b=rooms[current].center;
          const next:number|null|undefined=rooms[current].neighbors.find((candidate,j)=>{
            if(candidate===null || !edgeAllowsPass(rooms[current].edges[j])) return false;
            const c=rooms[candidate].center;
            return Math.hypot(c.x+a.x-2*b.x,c.z+a.z-2*b.z)<0.01;
          });
          if(next==null) break;
          this.live.add(next);
          previous=current;
          current=next;
        }
      });
    }
    if (this.live.has(15) || this.live.has(31)) {
      this.live.add(15);
      this.live.add(31);
    }
    for (const [key, group] of this.rooms) group.visible = !enclosed || this.live.has(key);
    for (const [key, group] of this.shells) {
      group.visible = !enclosed || this.live.has(key) || start.neighbors.includes(key)
        || (!compact && rooms[key].neighbors.some(next => next !== null && this.live.has(next)));
    }
    const distance=({id:key}:Lamp)=>{
      const c=rooms[key].center;
      return Math.hypot(c.x-start.center.x,c.z-start.center.z);
    };
    this.selected=this.lamps.filter(l=>this.live.has(l.id)||!start.neighbors.includes(l.id)).sort((a,b)=>Number(!this.live.has(a.id))-Number(!this.live.has(b.id))||distance(a)-distance(b)).slice(0,this.pool.length);
    this.refresh();
  }

  refresh(){
    this.pool.forEach((out,i)=>{
      const source=this.selected[i]?.light;
      if(!source){
        out.intensity=0;
        return;
      }
      source.getWorldPosition(out.position);
      out.color.copy(source.color);
      out.intensity=source.intensity;
      out.distance=source.distance;
      out.decay=source.decay;
    });
  }

  dispose(){
    for(const light of this.pool){
      this.scene.remove(light);
      light.dispose();
    }
  }
}
