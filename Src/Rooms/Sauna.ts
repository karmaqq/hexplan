import * as THREE from 'three';
import { POOL_DEPTH, type RoomState } from '../Core/World';
import { createRoomKit, createUse, batchDecor, type RoomPlayerState } from './RoomKit';

export function sauna(room: RoomState, radius: number) {
  const kit=createRoomKit(room,radius,'cedar-bath');
  kit.group.position.set(0,0,0);
  const theta=-Math.PI/3;
  const at=(x:number,z:number)=>({x:x*0.5+z*Math.sin(theta),z:z*0.5-x*Math.sin(theta)});
  const pivot=radius-3.06;
  const origin=at(0,pivot);
  const source=new THREE.Group(), cabin=new THREE.Group();
  cabin.rotation.y=theta;
  cabin.position.set(origin.x,0,origin.z);
  source.add(cabin);
  const cedar=kit.mat('#9d5330',0.91,0,0.19);
  const honey=kit.mat('#d9924a',0.82,0,0.25);
  const dark=kit.mat('#392823');
  const iron=kit.mat('#353743',0.52,0.62);
  const glow=kit.light('#ffb650');
  const unit=new THREE.BoxGeometry(1,1,1);
  const board=(x:number,y:number,z:number,w:number,h:number,d:number,mat:THREE.Material)=>{
    const piece=kit.add(unit,mat,x,y,z,cabin);
    piece.scale.set(w,h,d);
  };
  const solid=(x:number,z:number,w:number,d:number,y0:number,y1:number)=>{
    const pos=at(x,z+pivot);
    kit.obstacles.push({x:room.center.x+pos.x,z:room.center.z+pos.z,rot:theta,w,d,y0,y1});
  };
  for(let i=0;i<16;i++){
    const x=(i-7.5)*0.214;
    board(x,-0.076,0,0.208,0.152,2.84,i%3?cedar:honey);
    board(x,2.65,0,0.208,0.13,2.84,dark);
  }
  solid(0,0,3.42,2.84,-0.16,0);
  solid(0,0,3.42,2.84,2.585,2.72);
  for(const sign of [-1,1]){
    for(const z of [-1.3,1.3]) board(sign*1.59,1.32,z,0.19,2.64,0.19,dark);
    for(let j=0;j<14;j++){
      const y=0.1+j*0.184;
      board(sign*1.62,y,0,0.11,0.175,2.62,j%3?cedar:honey);
      board(sign*1.15,y,-1.32,0.78,0.175,0.095,cedar);
      if(sign===1) board(0,y,1.32,3.2,0.175,0.11,j%3?honey:cedar);
    }
    board(sign*1.47,2.38,0,0.044,0.06,2.58,glow);
    solid(sign*1.62,0,0.14,2.7,0,2.6);
    solid(sign*1.16,-1.32,0.8,0.12,0,2.6);
  }
  solid(0,1.32,3.24,0.12,0,2.6);
  for(let i=0;i<4;i++) board(0,0.47,0.56+i*0.17,2.86,0.1,0.157,honey);
  for(const x of [-1.23,0,1.23]) board(x,0.21,0.82,0.14,0.42,0.51,dark);
  solid(0,0.84,2.86,0.67,0,0.52);
  board(1.13,0.36,-0.46,0.55,0.72,0.58,iron);
  solid(1.13,-0.46,0.58,0.6,0,0.87);
  for(let j=0;j<5;j++) board(1.13,0.14+j*0.1,-0.755,0.38,0.025,0.02,glow);
  const ember=kit.mat('#f44510',0.95,0,1.4);
  const hot=kit.light('#ffd24a');
  board(1.13,0.726,-0.46,0.5,0.022,0.53,ember);
  const stone=new THREE.IcosahedronGeometry(0.105,1);
  for(let i=0;i<11;i++) kit.add(stone,i%4===0?ember:i%3?iron:dark,1.13+0.18*Math.cos(i*2.4),0.74+0.014*i,-0.46+0.19*Math.sin(i*2.4),cabin);
  for(let i=0;i<16;i++){
    const a=i*2.4;
    const c=kit.add(stone,i%4?ember:hot,1.13+0.136*Math.cos(a),0.83+0.055*Math.sin(a*3),-0.46+0.13*Math.sin(a),cabin);
    c.scale.set(0.55,0.4,0.53);
  }
  const marker=kit.decal(1.16,0.24,(g,w,h)=>{
    g.fillStyle='#33241b';g.fillRect(0,0,w,h);
    g.fillStyle='#ffdb94';g.textAlign='center';g.font='bold 24px Georgia';g.fillText('S A U N A',w/2,h*0.74);
  });
  const front=at(0,pivot-1.42);
  marker.position.set(front.x,2.36,front.z);
  marker.rotation.y=theta+Math.PI;
  board(0,2.39,-1.32,1.56,0.37,0.12,dark);
  kit.keep(batchDecor(kit.group,source,new Set([cedar])));
  const stove=at(1.13,pivot-0.46);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d')!;
  const gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#fff');
  gradient.addColorStop(0.55,'#ffffff55');
  gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const vapor=kit.keep(new THREE.CanvasTexture(canvas));
  const clouds=Array.from({length:28},()=>{
    const sprite=new THREE.Sprite(kit.keep(new THREE.SpriteMaterial({map:vapor,color:'#ffedd6',transparent:true,depthWrite:false})));
    kit.group.add(sprite);
    return sprite;
  });
  const heat=new THREE.Sprite(kit.keep(new THREE.SpriteMaterial({map:vapor,color:'#ff5811',blending:THREE.AdditiveBlending,depthWrite:false})));
  heat.position.set(stove.x,0.94,stove.z);
  heat.scale.setScalar(1.15);
  kit.group.add(heat);
  const seat=at(-0.28,pivot+0.68), exit=at(-0.28,pivot-0.13);
  const sit=createUse(room,seat.x,seat.z,player=>{
    const dx=player.position.x-room.center.x-origin.x,dz=player.position.z-room.center.z-origin.z;
    if(Math.abs(dx*0.5-dz*Math.sin(theta))>1.43 || dx*Math.sin(theta)+dz*0.5>1.2) return null;
    if(player.position.y < -0.18 || player.usingStation()) return null;
    return {title:player.resting()?'Kalk':'Saunada dinlen',run:()=>{
      player.device('creak',0.36);
      player.rest(player.resting()?null:{sit:true,sauna:true,x:room.center.x+seat.x,y:0,z:room.center.z+seat.z,yaw:theta+Math.PI,exitX:room.center.x+exit.x,exitZ:room.center.z+exit.z});
    }};
  },seat.x,seat.z,1.2);
  const lip=at(0,pivot-1.43);
  for(const x of [-0.43,0.43]) boardRail(x,-POOL_DEPTH/2,0.07,POOL_DEPTH+0.48);
  for(let i=1;i<8;i++) boardRail(0,-POOL_DEPTH+i*0.28,0.9,0.056);
  function boardRail(x:number,y:number,w:number,h:number){
    const point=at(x,pivot-1.44);
    kit.add(new THREE.BoxGeometry(w,h,0.066),iron,point.x,y,point.z).rotation.y=theta;
  }
  const foot=at(0,pivot-1.91);
  const ladder={x:room.center.x+foot.x,z:room.center.z+foot.z,base:-POOL_DEPTH,top:0,yaw:theta,active:false,
    exitX:room.center.x+2*lip.x-foot.x,exitZ:room.center.z+2*lip.z-foot.z};
  let hiss=0;
  return {group:kit.group,obstacles:kit.obstacles,ladder,prompt:sit.prompt,
    update(dt:number,t:number,player:RoomPlayerState,dry:boolean){
      sit.follow(player);
      ladder.active=dry;
      const distance=Math.hypot(player.position.x-room.center.x-stove.x,player.position.z-room.center.z-stove.z);
      if(player.roomId===13 && distance<4 && (hiss-=dt)<=0){
        hiss=3.6;
        player.device('sizzle',0.21*(1-distance/5));
        if(player.resting()) player.device('breath',0.23);
      }
      const flicker=0.07*Math.sin(t*16)+0.12*Math.sin(t*5.3);
      heat.material.opacity=0.5+flicker;
      ember.emissiveIntensity=1.5+flicker;
      clouds.forEach((sprite,i)=>{
        const k=(t*(0.115+0.016*(i%6))+i*0.618)%1;
        const x=1.13-k*(1.2+1.2*Math.sin(i*4.1))+0.1*Math.sin(t+i);
        const z=-0.46+k*(0.5+0.63*Math.cos(i*2+t*0.28));
        const point=at(x,pivot+z);
        sprite.position.set(point.x,0.86+1.57*k,point.z);
        sprite.scale.setScalar(0.28+1.45*k);
        sprite.material.opacity=0.19*Math.sin(k*Math.PI);
      });
    },
    dispose(){sit.dispose();kit.dispose();},
  };
}
