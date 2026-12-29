import * as THREE from 'three';
import { make } from './RoomShell';
import { toward } from './Room30_31_32_33';
import { onWall } from './Room05';
import { CONFIG } from '../Core/World';
import { batchDecor, PLATE_H, PLATE_LIFT, PLATE_W, setZone, ZONE } from './RoomKit';

const HALF = 1.14;

export const room21 = make(21, '#4a3128', (p) => {
  const { kit } = p;
  setZone(ZONE.cell, p.room.center.x, p.room.center.z, kit.apothem, 0.4, '#0d0806', 0.04);
  const iron = kit.mat('#6b4030', 0.8, 0.65);
  const stone = [kit.mat('#4b4845', 0.95), kit.mat('#3b3937', 0.95)];
  const bone = kit.mat('#c7b99c', 0.9, 0.02, 0.19);
  const chalk = kit.mat('#a9a498', 1);
  const dirs = [toward(p, 22), toward(p, 8)];
  const source = new THREE.Group();
  const roof = new THREE.Group();
  const vault = new THREE.Group();
  vault.userData.ceiling = true;
  if (CONFIG.world.showCeiling) kit.group.add(vault);
  const height = CONFIG.world.wallHeight;
  const labelTop = CONFIG.world.doorHeight + PLATE_LIFT + PLATE_H/2;
  const spring = Math.max(3.38,labelTop+0.15);
  const rise = Math.min(1.08,height-spring-0.19);
  const bays = [1.91,4.68,7.45,kit.face-0.45];
  const arch = new THREE.TorusGeometry(1,0.11,8,28,Math.PI);
  const torches: THREE.Vector2[] = [];
  let time = 0;
  p.tick(dt => time += dt);
  const block = new THREE.BoxGeometry(1,1,1);
  const rod = new THREE.CylinderGeometry(0.038,0.046,3,8);
  const skull = new THREE.SphereGeometry(1,12,9);
  const rib = new THREE.TorusGeometry(0.17,0.014,5,14,Math.PI);
  const bowl = new THREE.LatheGeometry([[0,0],[0.11,0],[0.185,0.12],[0.16,0.12],[0.09,0.026],[0,0.026]].map(([x,y])=>new THREE.Vector2(x,y)),16);
  const rust = kit.mat('#8a4c2b',0.89,0.3);
  const soot = kit.mat('#201a19',0.93);
  for (const d of dirs) {
    const row = new THREE.Group();
    row.rotation.y = Math.atan2(d.x,d.y);
    source.add(row);
    const roofRow = new THREE.Group();
    roofRow.rotation.copy(row.rotation);
    roof.add(roofRow);
    if (rise > 0.2) {
      for (const z of bays) {
        const rib = kit.add(arch,stone[0],0,spring,z,roofRow);
        rib.scale.set(1.04,rise,1.45);
        for (const sign of [-1,1]) {
          kit.add(block,stone[0],sign*1.033,(spring+3)/2,z,roofRow).scale.set(0.16,spring-3,0.3);
          kit.add(block,rust,sign*1.016,spring-0.05,z,roofRow).scale.set(0.2,0.1,0.35);
        }
      }
    }
    const box = (x:number,y:number,z:number,w:number,h:number,depth:number,material:THREE.Material,parent=row) => {
      const part = kit.add(block,material,x,y,z,parent);
      part.scale.set(w,h,depth);
      return part;
    };
    for (const side of [-1,1]) {
      const x = side*HALF;
      const start = -Math.sign(d.y)*x/Math.sqrt(3);
      const end = kit.face-0.08;
      const span = end-start;
      const mid = (start+end)/2;
      const at = new THREE.Vector3(x,0,mid).applyQuaternion(row.quaternion);
      kit.obstacles.push({x:p.room.center.x+at.x,z:p.room.center.z+at.z,w:0.18,d:span,rot:row.rotation.y,y0:0,y1:height});
      for (const y of [0.17,1.16,2.88]) box(x,y,mid,0.128,0.09,span,iron);
      if (height > 3) box(x,(height+3)/2,mid,0.17,height-3,span,stone[1],roofRow);
      if (rise > 0.2) box(x-0.076*side,spring+0.06,mid,0.14,0.14,span,stone[0],roofRow);
      const count = Math.ceil(span/0.235);
      for (let i=0;i<count;i++) kit.add(rod,i%5 ? iron : rust,x,1.5,start+(i+0.5)*span/count,row);
      for (let i=0;i<3;i++) {
        const z = bays[i];
        box(x,1.5,z,0.17,3,0.16,rust);
        const far = bays[i+1];
        const length = far-z;
        box(side*3.23,1.5,z,4,3,0.14,soot);
        if(i===2) box(side*3.23,1.5,far,4,3,0.14,soot);
        box(side*5.12,1.5,z+length/2,0.16,3,length,soot);
        for(let course=0;course<7;course++){
          const y=0.21+course*0.43;
          for(let j=0;j<5;j++){
            const u=1.59+j*0.76+(course%2)*0.16;
            box(side*u,y,z,0.745,0.41,0.19,stone[(j+course)%2]);
            box(side*5.12,y,z+(j+0.5)*length/5,0.22,0.41,length/5-0.018,stone[(j+course)%2]);
          }
        }
        const total=3+Math.floor(Math.random()*12);
        for(let j=0;j<total;j++){
          const strike=j%5===4;
          const mark=box(side*(2.04+Math.floor(j/5)*0.63+(strike?0.15:(j%5)*0.1)),1.45+0.03*Math.sin(j),z+(strike?0.116:0.104),strike?0.54:0.022,strike?0.024:0.34,0.012,chalk);
          mark.rotation.z=strike?0.56:Math.random()*0.14;
        }
        const body = new THREE.Group();
        body.position.set(side*2.78,0,z+1.32);
        body.rotation.y = side*(0.25+i*0.38);
        row.add(body);
        kit.add(skull,bone,0,0.165,-0.71,body).scale.set(0.132,0.146,0.159);
        box(0,0.136,-0.55,0.16,0.092,0.11,bone,body);
        box(0,0.065,-0.19,0.05,0.05,0.71,bone,body);
        for(let k=0;k<7;k++) kit.add(rib,bone,0,0.065,-0.43+k*0.069,body).scale.setScalar(1.14-k*0.058);
        for(const sign of [-1,1]) {
          kit.add(skull,soot,sign*0.052,0.293,-0.685,body).scale.set(0.036,0.017,0.043);
          kit.add(skull,bone,sign*0.085,0.082,0.115,body).scale.set(0.094,0.054,0.105);
          for(let j=0;j<2;j++) {
            box(sign*(0.244+j*0.032),0.063,-0.29+j*0.31,0.034,0.04,0.31,bone,body).rotation.y=sign*(j ? -0.28 : 0.43);
            box(sign*(0.128+j*0.059),0.061,0.36+j*0.43,0.049,0.052,0.43,bone,body).rotation.y=sign*0.14;
          }
          const ankle = sign*0.218;
          kit.add(skull,bone,ankle,0.057,1.004,body).scale.set(0.064,0.052,0.075);
          kit.add(skull,bone,ankle,0.143,1.064,body).scale.set(0.067,0.038,0.035);
          for (let toe=0;toe<5;toe++) {
            const spread = (toe-2)*0.023;
            const x = ankle+sign*spread;
            const length = 0.102-toe*0.008;
            box(x,0.104,1.048,0.019,0.124,0.021,bone,body).rotation.x=0.46;
            box(x,0.157+length*0.49,1.079,0.018,length,0.022,bone,body).rotation.x=-0.15;
          }
          for(let k=0;k<4;k++) box(sign*(0.21+k*0.026),0.049,0.217,0.013,0.019,0.104,bone,body);
        }
        kit.add(bowl,rust,side*1.62,0.014,z+0.43,row);
      }
    }
  }
  const brick = new THREE.BoxGeometry(1.18,0.56,0.08);
  for (let w = 0; w < 6; w++) {
    const deg = w * 60;
    const a = THREE.MathUtils.degToRad(deg);
    const door = dirs.some((d) => d.x * Math.cos(a) + d.y * Math.sin(a) > 0.99);
    for (let row = 0; row*0.6+0.59 < height; row++) {
      for (let i = -4; i <= 4; i++) {
        const u = i * 1.24 + (row % 2) * 0.62;
        if (Math.abs(u) > kit.apothem / Math.sqrt(3) - 0.65 || (door && row*0.6+0.03 <= labelTop+0.12 &&
          Math.abs(u)-0.59 < Math.max(PLATE_W,CONFIG.world.doorWidth)/2+0.12)) continue;
        const at = onWall(kit.face, deg, u, 0.055 + ((i + row) & 1) * 0.02);
        kit.add(brick, stone[(row + i + 8) % 2], at.x, 0.31 + row * 0.6, at.z, source).rotation.y = at.rot;
      }
    }
    if (door) {
      const side = w === 2 ? 1 : -1;
      const point = onWall(kit.face,deg,side*0.91,kit.face-4.68);
      const holder = kit.add(block,iron,point.x,2.13,point.z,source);
      holder.rotation.y = point.rot;
      holder.scale.set(0.46,0.085,0.12);
      const inner = onWall(kit.face,deg,side*0.77,kit.face-4.68);
      kit.add(new THREE.CylinderGeometry(0.083,0.046,0.42,8),rust,inner.x,2.27,inner.z);
      kit.add(new THREE.CylinderGeometry(0.14,0.08,0.14,8),iron,inner.x,2.51,inner.z);
      const flame = kit.add(new THREE.ConeGeometry(0.085,0.26,8),kit.light('#ffad52'),inner.x,2.7,inner.z);
      flame.castShadow = false;
      p.tick(() => flame.scale.y = 1+0.045*Math.sin(time*4+w));
      const light = new THREE.PointLight('#ffad64',5.5,6,2);
      light.position.set(inner.x,2.76,inner.z);
      kit.group.add(light);
      torches.push(new THREE.Vector2(inner.x,inner.z));
      continue;
    }
    const t = onWall(kit.face, deg, 1.9, 0.28);
    kit.add(new THREE.CylinderGeometry(0.06, 0.04, 0.55, 6), iron, t.x, 2.25, t.z);
    const flame = kit.add(new THREE.ConeGeometry(0.13, 0.36, 7), kit.mat('#ff8a2a', 0.5, 0, 2.2), t.x, 2.7, t.z);
    torches.push(new THREE.Vector2(t.x,t.z));
    p.tick(() => flame.scale.y = 1 + 0.05*Math.sin(time*4+w) + 0.025*Math.sin(time*7.4+w));
    const light = new THREE.PointLight('#ff8636', 9, 9, 2);
    light.position.set(t.x * 0.93, 2.8, t.z * 0.93);
    kit.group.add(light);
  }

  kit.keep(batchDecor(kit.group,source,new Set([iron])));
  kit.keep(batchDecor(vault,roof,new Set()));
  let nearTorch = false;
  let cooldown = 0;
  p.tick((dt,player,inside,x,z) => {
    cooldown = Math.max(0,cooldown-dt);
    const near = inside && !player.mauled && player.previewTime === undefined
      && torches.some(t => Math.hypot(t.x-x,t.y-z) < (nearTorch ? 4.2 : 3.4));
    if (near && !nearTorch && !cooldown) {
      player.device('embers',0.075);
      cooldown = 16;
    }
    nearTorch = near;
  });
}, true);
room21.unlitCeiling = true;
