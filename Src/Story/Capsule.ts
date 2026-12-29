import * as THREE from 'three';
import { LAMP_STAND } from '../Core/World';

export const CAPSULE_HATCH_YAW = Math.PI - LAMP_STAND.angle;
export const CAPSULE_STEP_OUT = 1.72;

export function capsuleExitOffset(distance = CAPSULE_STEP_OUT) {
  return { x: Math.sin(CAPSULE_HATCH_YAW) * distance, z: Math.cos(CAPSULE_HATCH_YAW) * distance };
}

export function buildCapsule(root: THREE.Group) {
  const pad = new THREE.Group(), hatch = new THREE.Group();
  root.add(pad, hatch);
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
  const radius=0.927, eye=1.56, port=0.425;
  const skin=new THREE.BufferGeometry();
  const xyz:number[]=[], indices:number[]=[];
  const edge=Math.asin(port/radius);
  for(let i=0;i<=64;i++){
    const angle=i<16 ? -Math.PI/2+(Math.PI/2-edge)*i/16
      : i>48 ? edge+(Math.PI/2-edge)*(i-48)/16
      : Math.asin(port*Math.sin((i-32)*Math.PI/32)/radius);
    const x=radius*Math.sin(angle), z=radius*Math.cos(angle);
    const aperture=Math.sqrt(Math.max(0,port*port-x*x));
    for(const y of [0,eye-aperture,eye+aperture,h]) xyz.push(x,y,z);
    if(i) for(const j of [4*i-4,4*i-2]) indices.push(j,j+4,j+1,j+1,j+4,j+5);
  }
  skin.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  skin.setIndex(indices);
  skin.computeVertexNormals();
  add(hatch,skin,shell,0,0,0);
  add(hatch,new THREE.CylinderGeometry(0.945,0.945,1.02,32,1,true,-Math.PI/2,Math.PI),frame,0,0.51,0);
  for(const y of [0.14,0.99]) add(hatch,new THREE.CylinderGeometry(0.95,0.95,0.04,32,1,true,-Math.PI/2,Math.PI),gold,0,y,0);
  add(hatch,new THREE.CylinderGeometry(0.456,0.456,0.15,48,1,true).rotateX(Math.PI/2),frame,0,eye,0.89);
  add(hatch,new THREE.CircleGeometry(0.425,48),glass,0,eye,0.966);
  for(const [size,width,mat] of [[0.457,0.055,frame],[0.413,0.012,blue],[0.49,0.01,gold]] as const)
    add(hatch,new THREE.TorusGeometry(size,width,8,48),mat,0,eye,0.97);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    add(hatch,new THREE.CylinderGeometry(0.018,0.018,0.025,6).rotateX(Math.PI/2),shell,0.46*Math.cos(a),eye+0.46*Math.sin(a),1.02);
    add(root,new THREE.BoxGeometry(0.096,0.09,0.1),i%3?frame:gold,0.86*Math.sin(a),h+0.14,0.86*Math.cos(a)).rotation.y=a;
    if(i<6) add(hatch,new THREE.BoxGeometry(0.39,0.029,0.028),i===0?blue:gold,0,0.36+i*0.068,0.953);
  }
  const open=(amount:number) => { hatch.rotation.y=amount*Math.PI; };
  return {pad,open};
}
