import * as THREE from 'three';
import { CONFIG, edgeAllowsPass, game, quarantine, type RoomState } from '../Core/World';
import { roomAccent } from './RoomFloor';
import type { RoomPlayerState, RoomUvState } from './RoomKit';

const TAU = Math.PI * 2;
const sides = [-1, 1];
type Pen = (x: number, y: number, u: number, v: number, width: number, depth: number, color: number) => void;
type Panel = { matrix: THREE.Matrix4; paint: number };

function wall(id: number, index: number, draw: Pen) {
  const strip = (x: number, y: number, w: number, h: number, paint: number, d = 0.048) =>
    draw(x - w / 2, y, x + w / 2, y, h, d, paint);
  const slats = (n: number, width: number, center: number, bottom: number, top: number, angle: number) => {
    for (let i = 0; i < n; i++) {
      const x = center + (i - (n-1)/2)*width;
      draw(x,bottom,x+angle,top,width*0.58,0.074,i%3 ? 1 : 2);
    }
  };
  if (id === 19) {
    for (const s of sides) {
      strip(s*3.55,0.68,3.76,0.067,2,0.061);
      for(let i=0;i<5;i++) strip(s*(1.84+i*0.84),0.56,0.065,i%2 ? 0.12 : 0.23,3,0.071);
    }
    return;
  }
  if (id === 15 || id === 31) {
    for (const s of sides) {
      draw(s*5.22,0.36,s*5.22,3.14,0.18,0.075,2);
      draw(s*5.22,3.14,s*3.8,4.54,0.17,0.09,2);
      draw(s*3.8,4.54,0,4.82,0.11,0.085,2);
      for (let i=0;i<5;i++) {
        const x = s*(1.66+i*0.53);
        draw(x,4.58-i*0.043,x+s*0.4,4.06-i*0.11,0.08,0.058,3);
        draw(x+s*0.4,4.06-i*0.11,x+s*0.53,4.49-i*0.043,0.13,0.069,1);
      }
    }
    return;
  }
  for (const s of sides) {
    const x = s*3.62;
    if ([0,2,6,8,9,10,12,14,16,17,18,22,23,24,25,28,29,30,32,33,34,35,36].includes(id)) {
      const bay = id===6 || id===35 || id===36;
      const angled = id===30 || id===32 || id===33;
      const narrow = id===22 || id===29;
      const w = narrow ? 1.88 : 3.28;
      strip(x,1.75,w,2.61,0,0.016);
      if (bay) {
        for (let i=0;i<4;i++) {
          const offset = Math.sin(i+index)*0.44;
          strip(x+offset,0.84+i*0.63,2.15,0.56,1,0.038);
          strip(x+offset,0.57+i*0.63,1.94,0.032,i===1?3:2,0.051);
        }
      } else if (angled || narrow) {
        for(const k of sides){
          draw(x,0.58,x+k*w*0.43,1.75,0.093,0.064,2);
          draw(x,2.92,x+k*w*0.43,1.75,0.093,0.064,2);
        }
        strip(x,1.75,0.071,1.26,3,0.051);
      } else if (id===2 || id===16 || id===24) {
        for(let i=-4;i<=4;i++) {
          const y=1.76+0.19*Math.cos(index+i);
          strip(x+i*0.35,y,0.27,2.05,1,0.053+0.018*Math.cos(i));
        }
      } else {
        strip(x,1.83,w-0.23,2.17,1,0.029);
        for (const k of sides) strip(x+k*(w/2-0.23),1.83,0.082,2.19,2,0.054);
        const lines = id===17 || id===23 ? 9 : 3;
        for(let i=0;i<lines;i++) strip(x,0.92+i*1.76/(lines-1),w-0.74,0.065,0,0.043);
        if (id===0 || id===10 || id===28) strip(x,1.8,0.14,1.44,3,0.058);
      }
    }
    switch (id) {
      case 0:
        draw(s*5.07,0.36,s*5.07,3.18,0.3,0.095,1);
        draw(s*5.07,3.18,s*3.66,4.61,0.3,0.095,1);
        draw(s*4.78,3.09,s*3.53,4.34,0.065,0.072,3);
        strip(s*2.64,4.62,2.04,0.29,2);
        break;
      case 1: case 34:
        strip(x,3.82,3.22,1.18,0);
        for (let i=0;i<4;i++) {
          const w=0.8+((i*3+index+id)%5)*0.4;
          strip(s*(5.02-w/2),3.45+i*0.245,w,0.058,i===index%4?3:2,0.062);
        }
        strip(s*5.35,2.59,0.098,4.25,2);
        if (id===34) slats(5,0.18,s*2.56,3.46,4.22,0);
        break;
      case 2: case 16: case 24:
        strip(x,3.98,3.53,1.19,0);
        for (let i=0;i<11;i++) {
          const h=0.22+0.75*Math.pow(Math.cos(i*0.62+index+id),2);
          const cx=s*(2.12+i*0.301);
          if (id===24) draw(cx-0.11,3.52,cx+0.11,4.43,0.19,0.089,i%2?1:2);
          else strip(cx,3.98,id===2?0.17:0.064,h,i%4===0?3:2,0.084);
        }
        if (id===16) for(let i=0;i<3;i++) strip(s*(4.58+i*0.27),1.95,0.07,2.5-i*0.4,i===0?3:1);
        break;
      case 3: case 7: case 20: case 21:
        for (let i=0;i<5;i++) {
          const y=3.4+i*0.29;
          const off=Math.sin(index*31+i*3)*0.32;
          if (id===3) draw(s*1.88,y,s*5.35,y+off,0.14,0.046+i*0.012,i%2?1:2);
          else if (id===21) draw(x+i*0.25,3.33,x+i*0.25+(i===4?-1.1:0),4.46,0.069,0.055+i*0.008,2);
          else draw(s*(3.8+i*0.23),1.77+off,s*(3+i*0.28),4.32-off,0.06+i*0.022,0.04+i*0.01,i%2?0:1);
        }
        break;
      case 4: case 8: case 12: case 14: case 18: case 17:
        strip(x,3.98,3.48,1.32,0);
        if (id===4) {
          for (let i=0;i<4;i++) strip(x,3.5+i*0.3,3.35,0.25,i%2?1:2,0.064);
          strip(s*4.72,2.55,0.21,4.36,2,0.095);
          draw(s*4.72,3.04,s*3.42,4.53,0.17,0.11,2);
        } else if (id===17) {
          for (let i=0;i<4;i++) strip(x,3.54+i*0.28,3.17,0.11,2,0.096);
          strip(x,3.21,3.37,0.034,3,0.063);
        } else {
          for (const k of sides) draw(x-1.56,4+k*0.53,x+1.56,4-k*0.53,0.13,0.081+k*0.012,2);
          const n = [8,12,14,18].indexOf(id)+1;
          for (let i=0;i<n;i++) strip(x+(i-(n-1)/2)*0.24,4,0.11,0.49,3,0.12);
        }
        break;
      case 5: case 9: case 10: case 23: case 25:
        strip(x,3.82,3.6,1.46,0);
        if (id===5) {
          for(let i=0;i<3;i++) strip(x,3.44+i*0.37,3.25-i*0.59,0.13,2,0.087);
          strip(s*5.02,3.82,0.08,1.16,3,0.11);
        } else if (id===23) {
          for(let i=0;i<3;i++) strip(x,3.38+i*0.44,3.43,0.26,i===1?2:1,0.096);
          for(const k of sides) strip(x+k,3.82,0.16,1.45,2,0.12);
        } else {
          slats(id===10?6:9,id===10?0.47:0.32,x,3.26,4.35,id===10?0:s*0.41);
          strip(x,4.61,3.54,0.09,3);
          if (id===25) strip(s*5.28,1.65,0.23,2.75,2,0.095);
        }
        break;
      case 6: case 35: case 36:
        for (let i=0;i<4;i++) {
          const y=3.42+i*0.36;
          const offset=id===36?0:0.49*Math.sin(i*2.5+index);
          draw(s*(2.08+offset),y,s*(4.9+offset),y+(id===35?s*0.28:0),id===36?0.028:0.12,0.059,i===index%4?3:1);
        }
        break;
      case 11: case 26:
        for(let i=0;i<3;i++) {
          const skew=id===26?0.27*s:0;
          draw(s*(4.19+i*0.48),0.36,s*(4.19+i*0.48)+skew,4.47,0.28,0.063+i*0.013,i===1?0:2);
        }
        draw(s*4.68,4.49,s*1.85,3.53,0.085,0.067,3);
        break;
      case 13:
        for(let i=0;i<7;i++) strip(s*4.93,0.6+i*0.49,i%2?0.36:0.72,0.049,i%2?2:3);
        strip(s*5.36,2.44,0.11,4.39,2);
        for(let i=0;i<4;i++) strip(x,3.98+i*0.17,3.25,0.099,i%2?1:2,0.079);
        break;
      case 22: case 29: case 32:
        for (let i=0;i<3;i++) {
          const cx = s*(2.43+i*1.12);
          const h = i===1?1.58:0.97;
          draw(cx-0.47,4,cx,4+h/2,0.082,0.068,2);
          draw(cx+0.47,4,cx,4+h/2,0.082,0.068,2);
          draw(cx,4+h/2,cx,4-h/2,0.09,0.063,id===29?4+i:3);
        }
        break;
      case 27: case 28:
        for (let i=0;i<5;i++) {
          const cx=s*(2.31+i*0.65);
          const h=id===27?0.44+(index+i)%3*0.42:0.57+i*0.13;
          strip(cx,4.72-h/2,0.42,h,1,0.08);
          strip(cx,4.72-h,0.43,0.07,3,0.091);
        }
        break;
      case 30: case 33:
        for(let i=0;i<3;i++){
          const cx=s*(2.35+i*1.17);
          draw(cx-0.51,3.38,cx,4.53,0.13,0.085,2);
          draw(cx+0.51,3.38,cx,4.53,0.07,0.064,3);
          strip(cx,3.38,1.02,0.06,1);
        }
        break;
    }
  }
}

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
  const face = radius*Math.sqrt(3)/2-CONFIG.world.wallThickness/2;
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
  let entry = false;
  let overhead = false;
  const clearance = (CONFIG.world.doorWidth / 2 + 0.18) * 12 / radius;
  const draw: Pen = (x,y,u,v,width,depth,paint) => {
    if (entry && Math.min(x,u)-width/2 < clearance && Math.max(x,u)+width/2 > -clearance
      && (Math.min(y,v)-width/2)*height/5 < CONFIG.world.doorHeight + 0.32) return;
    if (overhead) depth = Math.min(depth, Math.max(0.01, height - CONFIG.player.height - 0.55));
    tool.position.set((x+u)/2,(y+v)/2,depth/2-0.002);
    tool.rotation.z = Math.atan2(v-y,u-x);
    tool.scale.set(Math.hypot(u-x,v-y),width,depth);
    tool.updateMatrix();
    panels.push({matrix:new THREE.Matrix4().multiplyMatrices(plane.matrix,tool.matrix),paint});
  };
  const flush = (roof: boolean) => {
    if (!panels.length) return;
    const mesh = new THREE.InstancedMesh(kit.block,kit.material,panels.length);
    mesh.name = (roof?'canopy-':'linings-')+id;
    if (roof) {
      mesh.position.y = height;
      mesh.userData.ceiling = true;
    }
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
  room.edgeAngles.forEach((angle,index)=>{
    entry = room.neighbors[index] !== null && edgeAllowsPass(room.edges[index]);
    if (id === 24 && !entry) return;
    plane.position.set(Math.cos(angle)*face,0,Math.sin(angle)*face);
    plane.rotation.y = Math.atan2(-Math.cos(angle),-Math.sin(angle));
    plane.scale.set(radius/12,height/5,1);
    plane.updateMatrix();
    wall(id,index,draw);
  });
  flush(false);
  if (!openSky && CONFIG.world.showCeiling) {
    entry = false;
    overhead = true;
    plane.position.set(0,0,0);
    plane.rotation.set(Math.PI/2,0,0);
    const scale = radius/12;
    plane.scale.set(scale,scale,1);
    plane.updateMatrix();
    if ((id !== 32 || radius >= 12) && (id !== 0 || radius >= 6)) canopy(id,draw);
    flush(true);
  }
  const value = new THREE.Color();
  let last = -1;
  const has = (flag: string) => game.openLocks.includes(flag);
  function update(_dt?: number, _uv?: RoomUvState, player?: RoomPlayerState) {
    const state = id===2 || id===16 ? (player?.roomId === id && !player.mauled ? (player.impact ? 4 : player.noise) : 0)
      : id===29 || id===0 ? Number(has('core0'))+2*Number(has('core1'))+4*Number(has('core2'))
      : id===32 ? Number(has('ray1'))+2*Number(has('ray2'))
      : id===9 ? Number(quarantine.left>0)
      : id===10 ? Number(has('guc'))
      : id===17 ? Number(has('disli'))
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
