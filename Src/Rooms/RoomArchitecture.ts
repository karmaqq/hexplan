import * as THREE from 'three';
import { CONFIG, game, quarantine, type RoomState } from '../Core/World';
import { roomAccent } from './RoomFloor';
import type { RoomPlayerState, RoomUvState } from './RoomKit';

const TAU = Math.PI * 2;
const sides = [-1, 1];
type Pen = (x: number, y: number, u: number, v: number, width: number, depth: number, color: number) => void;
type Panel = { matrix: THREE.Matrix4; paint: number };

function canopy(id: number, draw: Pen) {
  const ray = (angle: number, a: number, b: number, w: number, depth: number, paint: number, twist = 0) =>
    draw(a*Math.cos(angle),a*Math.sin(angle),b*Math.cos(angle+twist),b*Math.sin(angle+twist),w,depth,paint);
  const rim = (radius: number, n: number, width: number, depth: number, paint: number, start = 0, skip = 0) => {
    for (let i=0;i<n;i++) {
      if (skip && i%skip===0) continue;
      const a=start+i*TAU/n, b=a+TAU/n;
      draw(radius*Math.cos(a),radius*Math.sin(a),radius*Math.cos(b),radius*Math.sin(b),width,depth,paint);
    }
  };
  const rack = (count: number, spacing: number, w: number, d: number, paint: number, cross = false) => {
    for(let i=0;i<count;i++){
      const offset=(i-(count-1)/2)*spacing;
      const span=Math.sqrt(Math.max(1,91-offset*offset));
      if (cross) draw(-span,offset,span,offset,w,d,paint);
      else draw(offset,-span,offset,span,w,d,paint);
    }
  };
  switch (id) {
    case 0:
      rim(2.93,12,0.42,0.19,2);
      rim(3.39,12,0.066,0.11,3);
      for(let i=0;i<12;i++) ray(i*TAU/12,3.1,9.92,i%2?0.12:0.49,0.14,i%2?2:1);
      break;
    case 1: case 34:
      rack(8,1.98,0.31,0.11,1);
      rack(6,2.55,0.09,0.16,2,true);
      for(let i=-3;i<=3;i++) {
        const y = (i%2)*2.55;
        draw(i*1.98,y-2.21,i*1.98,y+2.21,id===1?0.044:0.17,0.19,3);
      }
      break;
    case 2: case 5: case 16: case 24:
      for(let i=0;i<6;i++){
        const r=1.63+i*1.46;
        if (id===24) rim(r,12,0.62,0.12+(i%2)*0.13,i%2?1:2,i*0.19,4);
        else if (id===5) rim(r,6,0.13,0.19,i%2?2:3,Math.PI/6,3);
        else rim(r,id===2?12:24,i%2?0.22:0.058,0.08+i*0.024,i%2?1:3,i*0.06,id===16?6:0);
      }
      if (id===24) rack(4,3.25,0.05,0.29,3,true);
      break;
    case 3: case 4: case 8: case 12: case 14: case 18: case 17:
      rack(id===4?9:7,2.08,id===3?0.58:0.34,0.17,1);
      rack(4,4.4,0.23,0.28,2,true);
      for(const s of sides) {
        if(id===4){
          for(let i=-1;i<=1;i++){
            draw(-2.16,i*4.4+s*0.32,2.16,i*4.4+s*0.32,0.16,0.34,3);
          }
        } else if(id===17) {
          draw(s*2.5,-8,s*2.5,8,0.21,0.33,3);
        } else if(id===3) {
          for(let i=-3;i<=3;i++) draw(s*4.77,i*1.78,s*5.61,i*1.78,0.14,0.12,2);
        } else {
          const n = [8,12,14,18].indexOf(id)+1;
          for(let i=0;i<n;i++) draw(s*1.35,-1.5+i,s*4.72,-1.5+i,0.11,0.23,3);
          draw(s*6.3,-6.8,-s*6.3,6.8,0.26,s<0?0.36:0.31,1);
        }
      }
      break;
    case 6: case 35: case 36:
      for(let i=0;i<6;i++) rim(1.52+i*1.49,6,id===36?0.045:0.21,0.09+0.022*i,i%2?3:1,id===36?0:i*(id===6?0.51:0.21),id===6?3:0);
      break;
    case 7: case 20: case 21:
      if (id===20) {
        for (let i=0;i<15;i++) {
          const a=i*TAU/15;
          ray(a,3.1+Math.cos(i*2.86),9.73,0.24,0.29,1,0.34);
          ray(a+0.12,1.9+Math.sin(i*2.28),6.7,0.09,0.18,2,0.51);
        }
        break;
      }
      for(let i=-4;i<=4;i++) {
        const len=8.7-Math.abs(i)*0.78;
        draw(i*2,-len,i*2,len,0.21,0.18,1);
        for(const s of sides) draw(i*2,s*len,i*2-s*0.89,s*(len-2.24),0.13,0.21,2);
      }
      if(id===21) rack(4,3.9,0.052,0.23,3,true);
      break;
    case 9: case 10: case 23: case 25:
      if(id===25) {
        rack(8,2.48,0.52,0.2,1);
        rack(7,2.54,0.22,0.32,2,true);
        for(const s of sides) draw(s*3.38,-8.08,s*3.38,8.08,0.073,0.39,3);
      } else if(id===23) {
        for(let i=0;i<6;i++) for(let j=-1;j<=1;j++) ray(i*TAU/6+j*0.05,2.92,9.89,0.19,0.26,j===0?2:1);
        rim(2.64,12,0.18,0.19,3);
      } else {
        const n=id===9?6:12;
        rim(2.6,n,0.48,0.24,2);
        rim(3.12,n,0.095,0.15,3);
        for(let i=0;i<n;i++) {
          ray(i*TAU/n,3.4,9.92,0.53,0.23,1);
          ray(i*TAU/n,4.3,8.6,0.063,0.26,3);
        }
      }
      break;
    case 11:
      for (const s of sides) {
        for (let i=0;i<5;i++) {
          const span=2.55+i*1.38;
          draw(s*span,-3.8,s*span,3.8,0.31,0.12,1);
          draw(s*span,3.8,0,5.3+i*0.91,0.15,0.18,2);
          draw(s*span,-3.8,0,-5.3-i*0.91,0.15,0.18,2);
        }
      }
      draw(0,-8.61,0,8.61,0.07,0.215,3);
      break;
    case 26:
      for (const s of sides) {
        for(let i=0;i<8;i++) {
          const y=(i-3.5)*2.06;
          draw(s*0.82,y,s*(8.55-Math.abs(y)*0.4),y+s*0.8,0.49,0.12+(i%2)*0.16,1);
        }
        draw(s*0.72,-8.6,s*0.72,8.6,0.07,0.18,id===26?3:2);
      }
      break;
    case 13:
      for(let i=0;i<6;i++){
        ray(i*TAU/6,2.21,9.94,0.32,0.21,2);
        ray(i*TAU/6,3.6,8.45,0.048,0.235,3);
      }
      rim(2,12,0.32,0.16,1);
      rim(8.25,12,0.17,0.09,1);
      break;
    case 15: case 31:
      for(let i=0;i<12;i++){
        const a=i*TAU/12;
        ray(a,1.33,9.88,0.14,0.23,2);
        for(const s of sides) {
          ray(a,3.68,6.65,0.097,0.136,1,s*0.25);
          ray(a,9.25,6.65,0.082,0.17,i%2?1:3,s*0.25);
        }
      }
      rim(1.28,12,0.14,0.17,3);
      break;
    case 22: case 29: case 32:
      for(let i=0;i<12;i++) {
        const a=i*TAU/12;
        const start=id===32?5.65:2.22;
        ray(a,start,9.89,0.23,0.12,2);
        ray(a,start+0.32,8.27,0.052,0.151,id===29?4+i%3:3);
      }
      rim(id===32?7.72:2.23,12,0.21,0.24,1);
      if(id===22) rim(5.44,6,0.13,0.26,3);
      break;
    case 27: case 28:
      for (let i=0;i<4;i++) {
        const r=4.5+i*1.51;
        rim(r,6,0.3,0.12,1,i*0.08);
        rim(r-0.27,6,0.05,0.08,3,i*0.08,id===27?2:3);
      }
      break;
    case 30: case 33:
      for (let i=0;i<6;i++){
        const a=i*TAU/6;
        ray(a,1.75,9.7,0.17,0.19,2);
        ray(a,1.75,9.7,0.085,0.14,3,id===30?0.51:-0.51);
      }
      rim(1.65,6,0.1,0.09,3);
      break;
  }
}

export function architectureKit() {
  const block = new THREE.BoxGeometry(1,1,1);
  const normals = block.getAttribute('normal');
  const tones: number[] = [];
  for (let i=0;i<normals.count;i++) {
    const shade = normals.getZ(i) > 0
      ? 0.72 + 0.28 * block.getAttribute('uv').getY(i)
      : normals.getY(i) > 0 ? 0.56 : 0.32;
    tones.push(shade,shade,shade);
  }
  block.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  return { block, material, dispose() { block.dispose(); material.dispose(); } };
}

export function dressRoom(
  kit: ReturnType<typeof architectureKit>, room: RoomState, group: THREE.Group,
  radius: number, openSky: boolean, dark: boolean,
) {
  const { id } = room;
  const height = CONFIG.world.wallHeight;
  const accent = new THREE.Color(roomAccent(id) ?? (id===13?'#82cbcd':'#62daff'));
  const timber = id===4 || id===13 || id===19;
  const garden = id===15 || id===31;
  const steel = new THREE.Color(timber?'#683f28':garden?'#29514c':'#303846').lerp(accent,0.036);
  const trim = new THREE.Color(timber?'#ae7745':garden?'#a28148':'#566375').lerp(accent,0.12);
  const paints = [new THREE.Color('#111924'),steel,trim,accent,
    new THREE.Color('#37c8ff'),new THREE.Color('#c07bff'),new THREE.Color('#ffc83d')];
  if (id === 31) {
    steel.set('#303e24');
    trim.set('#777332');
  }
  if (dark) paints.forEach(c=>c.multiplyScalar(0.35));
  const sheets: Array<{ mesh: THREE.InstancedMesh; luminous: Array<[number,number]> }> = [];
  let panels: Panel[] = [];
  const tool = new THREE.Object3D();
  const plane = new THREE.Object3D();
  const draw: Pen = (x,y,u,v,width,depth,paint) => {
    depth = Math.min(depth, Math.max(0.01, height - CONFIG.player.height - 0.55));
    tool.position.set((x+u)/2,(y+v)/2,depth/2-0.002);
    tool.rotation.z = Math.atan2(v-y,u-x);
    tool.scale.set(Math.hypot(u-x,v-y),width,depth);
    tool.updateMatrix();
    panels.push({matrix:new THREE.Matrix4().multiplyMatrices(plane.matrix,tool.matrix),paint});
  };
  const flush = () => {
    if (!panels.length) return;
    const mesh = new THREE.InstancedMesh(kit.block,kit.material,panels.length);
    mesh.name = 'canopy-'+id;
    mesh.position.y = height;
    mesh.userData.ceiling = true;
    const luminous: Array<[number,number]> = [];
    panels.forEach(({matrix,paint},i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,paints[paint]);
      if (paint>=3) luminous.push([i,paint]);
    });
    mesh.computeBoundingSphere();
    mesh.raycast = () => {};
    group.add(mesh);
    sheets.push({mesh,luminous});
    panels = [];
  };
  if (!openSky && CONFIG.world.showCeiling) {
    plane.position.set(0,0,0);
    plane.rotation.set(Math.PI/2,0,0);
    const scale = radius/12;
    plane.scale.set(scale,scale,1);
    plane.updateMatrix();
    if ((id !== 32 || radius >= 12) && (id !== 0 || radius >= 6)) canopy(id,draw);
    flush();
  }
  const value = new THREE.Color();
  let last = -1;
  const has = (flag: string) => game.openLocks.includes(flag);
  function update(_dt?: number, _uv?: RoomUvState, player?: RoomPlayerState) {
    const state = id===2 || id===16 ? (player?.roomId === id && !player.mauled ? (player.impact ? 4 : player.noise) : 0)
      : id===29 || id===0 ? Number(has('core0'))+2*Number(has('core1'))+4*Number(has('core2'))
      : id===32 ? Number(has('relay32') || has('isik'))+2*Number(has('ray2'))
      : id===9 ? Number(quarantine.left>0)
      : id===10 ? Number(has('guc'))
      : id===17 ? Number(has('exposed'))
      : id===13 ? Number(has('drain'))
      : id===30 ? Number(has('ray30') || has('ray1'))
      : id===33 ? Number(has('ray2'))
      : id===34 ? Number(has('kol34'))
      : id===28 ? Number(has('kol28'))
      : id===4 ? game.counts.wood+game.counts.rope+game.counts.nails : 0;
    if (last===state) return;
    last=state;
    for(const {mesh,luminous} of sheets) {
      for(const [i,paint] of luminous){
        value.copy(paints[paint]);
        let gain=0.48;
        if (id===29) gain=(state & (1 << (paint-4)))?0.94:0.065;
        if (id===0) gain=state===7?0.95:0.43;
        if (id===2 || id===16) gain=0.22+0.11*state;
        if (id===4) gain=0.31+state*0.15;
        if (id===9) gain=state?0.95:0.1;
        if (id===10 && state) value.set('#54d295');
        if (id===13 && state) value.set('#ebba75');
        if (id===32) value.set(['#475e76','#50dcff','#ffb352','#fff2be'][state]);
        if (id===17 || id===28 || id===30 || id===33 || id===34) gain=state?0.88:0.16;
        mesh.setColorAt(i,value.multiplyScalar(gain));
      }
      if (luminous.length && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  update();
  const live = [0,2,4,9,10,13,16,17,28,29,30,32,33,34].includes(id);
  return { update: live ? update : undefined, dispose: () => sheets.forEach(s=>s.mesh.dispose()) };
}
