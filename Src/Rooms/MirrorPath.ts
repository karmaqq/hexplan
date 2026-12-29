import { Vector3, Quaternion, Ray } from 'three';

export const SETTINGS=6;
export const BOUNCES=16;
const front=new Vector3(0,0,1);
const up=new Vector3(0,1,0);
const directions=Array.from({length:6},(_,i)=>new Vector3(Math.cos(i*Math.PI/3),0,Math.sin(i*Math.PI/3)));
export const adjustment=[2,0,4,0,1,0,3,5];

export function mirrorPath(apothem:number,height:number,exit:Vector3) {
  const source=new Vector3(-6,1.9,4);
  const door=exit.clone().multiplyScalar(apothem).setY(1.9);
  const wall=(i:number,y:number)=>directions[i].clone().multiplyScalar(apothem-0.92).setY(y);
  const centers=[
    new Vector3(-5,1.9,-2),wall(5,3.65),new Vector3(5,2,1.2),wall(4,3.32),
    new Vector3(0.9,1.9,5.9),wall(1,3.72),new Vector3(7.25,2,-3.4),exit.clone().multiplyScalar(2.6).setY(1.9)
  ];
  const mirrors=centers.map((center,i)=>{
    const fixed=[1,3,5].includes(i);
    const incoming=center.clone().sub(centers[i-1]??source).normalize();
    const outgoing=(centers[i+1]??door).clone().sub(center).normalize();
    const ideal=outgoing.sub(incoming).normalize();
    const axis=new Vector3().crossVectors(up,ideal).normalize();
    const angles=Array.from({length:fixed?1:SETTINGS},(_,j)=>{
      const delta=j-adjustment[i];
      const normal=ideal.clone().applyAxisAngle(axis,delta*0.084).applyAxisAngle(up,delta*0.224);
      if(!fixed && (delta+SETTINGS)%SETTINGS===2){
        const alternate=[4,0,6,0,2,0,0,2][i];
        normal.subVectors(centers[alternate],center).normalize().sub(incoming).normalize();
      }
      const orientation=new Quaternion().setFromUnitVectors(front,normal);
      const inverse=orientation.clone().invert();
      return {normal,orientation,inverse};
    });
    return {center,fixed,angles};
  });

  function trace(indices:number[]){
    const points=[source];
    const hits:number[]=[];
    const ray=centers[0].clone().sub(source).normalize();
    const local=new Vector3();
    for(let bounce=0;bounce<BOUNCES;bounce++){
      const origin=points[points.length-1];
      let length=Math.abs(ray.y)<1e-8?Infinity:((ray.y>0?height:0)-origin.y)/ray.y;
      for(const n of directions){
        const dot=ray.dot(n);
        if(dot>1e-8) length=Math.min(length,(apothem-origin.dot(n))/dot);
      }
      let hit=-1;
      for(let i=0;i<mirrors.length;i++){
        const mirror=mirrors[i];
        const {normal,inverse}=mirror.angles[indices[i]];
        const dot=normal.dot(ray);
        if(Math.abs(dot)<1e-8) continue;
        const d=local.subVectors(mirror.center,origin).dot(normal)/dot;
        if(d<0.0001 || d>=length) continue;
        local.copy(origin).addScaledVector(ray,d).sub(mirror.center).applyQuaternion(inverse);
        if(Math.abs(local.x)>0.72 || Math.abs(local.y)>0.52) continue;
        hit=i;
        length=d;
      }
      const end=origin.clone().addScaledVector(ray,length);
      points.push(end);
      if(hit<0){
        const reaches=end.distanceToSquared(door)<0.12**2 && ray.dot(exit)>0.999;
        return {points,hits,reaches,solved:reaches && hits.length===8 && hits.every((id,i)=>id===i)};
      }
      hits.push(hit);
      ray.reflect(mirrors[hit].angles[indices[hit]].normal);
    }
    return {points,hits,reaches:false,solved:false};
  }
  return {source,mirrors,trace};
}

export function beamContact(){
  const axis=new Ray(new Vector3(),new Vector3(0,1,0));
  const nearest=new Vector3(), top=new Vector3(), a=new Vector3(), b=new Vector3();
  return (feet:Vector3,height:number,radius:number,segment:{position:Vector3;quaternion:Quaternion;scale:Vector3;visible:boolean})=>{
    if(!segment.visible || segment.scale.x<=0) return false;
    axis.origin.copy(feet).y+=radius;
    top.copy(feet).y+=height-radius;
    a.set(-segment.scale.x/2,0,0).applyQuaternion(segment.quaternion).add(segment.position);
    b.copy(segment.position).multiplyScalar(2).sub(a);
    let gap=axis.distanceSqToSegment(a,b,nearest);
    if(nearest.y>top.y){
      b.sub(a);
      const k=Math.min(1,Math.max(0,nearest.subVectors(top,a).dot(b)/b.lengthSq()));
      gap=a.addScaledVector(b,k).distanceToSquared(top);
    }
    return gap<=(radius+0.02)**2;
  };
}
