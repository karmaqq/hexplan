import * as THREE from 'three';
import { batchDecor, createUse } from './RoomKit';
import { make } from './RoomShell';
import { cursorMode, setChestOpen } from '../UI/Hud';

const pages = [
  {
    title: 'Gölgenin hafızası',
    line: 'İNSANIN EN İYİ DOSTU KENDİSİDİR. EVET KENDİSİ.',
    ink: 'Ben levhadan ayrıldım. Bir nefes sonra gölgem hâlâ oradaydı.',
    art: '<ellipse cx="159" cy="138" rx="95" ry="12"/><path d="M105 131l15-50 14 50m-13-49V52m-25 23 25-21 28 24"/><circle cx="121" cy="36" r="13"/><g opacity=".5" transform="translate(95 7) skewX(-13)"><path d="M105 131l15-50 14 50m-13-49V52m-25 23 25-21 28 24"/><circle cx="121" cy="36" r="13"/></g>',
  },
  {
    title: 'Üç eksik işaret',
    line: 'S · S · I    /    III · I · II',
    ink: 'Biri sustuğunda, biri çekildiğinde, biri kırıldığında… Üçü de aynı yuvayı hatırlıyor.',
    art: '<path d="M18 80h12l4-26 9 51 8-80 7 103 10-69 7 22h21M159 19Q90 118 159 128Q228 118 159 19ZM139 96q5 15 18 16M218 121l33-76 42 76zM200 76h37l34 9 33-27M267 91l37 9m-42-4 35 35"/><path stroke-dasharray="3 5" d="M28 139Q135 115 284 145M25 30L290 19"/>',
  },
  {
    title: 'Tutulma',
    line: 'DÜNYA   ·   GÜNEŞ   ·   AY',
    ink: 'İki ışın aynı göğe düştüğünde, üçünün arasında sakladığımız şey yeniden parlayacak.',
    art: '<path stroke-dasharray="4 5" d="M53 126L160 24 267 126ZM53 126L160 92 267 126M160 92V24"/><circle cx="53" cy="126" r="22" fill="#59888a"/><path d="M36 116l16 3 8 10-9 15m16-32-6 10 12 5"/><circle cx="160" cy="24" r="17" fill="#dfa22f"/><path d="M245 110a23 23 0 1 0 36 22q-29 3-36-22Z" fill="#dfd5bb"/><circle cx="160" cy="92" r="30" stroke="#bf731b"/><path fill="#ffcf57" d="M139 79h42l-21 34Z"/><path d="M148 85h24l-12 18Z"/>',
  },
];

export const room11 = make(11, '#97634c', p => {
  const {kit,theme}=p;
  const gold=kit.mat('#cb975b',0.3,0.56,0.16);
  const leather=kit.mat('#6f2824');
  const paper=kit.mat('#ffe3a7',0.8,0,0.36);
  const source=new THREE.Group();
  const cube=new THREE.BoxGeometry(1,1,1);
  const box=(mat: THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number,parent=source)=>{
    const m=kit.add(cube,mat,x,y,z,parent);
    m.scale.set(w,h,d);
    return m;
  };
  theme.hex(0.73,0.17,theme.dark,0,0.085,0);
  theme.hex(0.42,0.95,theme.steel,0,0.53,0,undefined,0.31);
  for(const y of [0.18,0.87,0.98]) theme.ring(0.43,gold,0,y,0);
  kit.solid(0,0,1.3,0.86,1.18);
  const book=new THREE.Group();
  const floating=new THREE.Group();
  floating.rotation.y=Math.PI;
  kit.group.add(floating);
  book.rotation.x=0.26;
  book.scale.setScalar(0.84);
  let phase=0;
  floating.position.y=1.55;
  p.tick(dt=>{
    phase+=dt*1.65;
    floating.position.y=1.55+0.105*Math.sin(phase);
  });
  box(gold,0,0,0,1.42,0.07,0.92,book);
  for(const side of [-1,1]){
    const leaf=new THREE.Group();
    book.add(leaf);
    leaf.rotation.z=side*0.13;
    box(leather,side*0.32,0.06,0,0.65,0.06,0.84,leaf);
    box(paper,side*0.32,0.135,0,0.58,0.095,0.76,leaf);
    for(let j=0;j<9;j++) box(j?theme.dark:leather,side*0.32,0.187,-0.28+j*0.067,j%3?0.44:0.3,0.007,0.014,leaf);
    for(const z of [-0.39,0.39]) box(gold,side*0.61,0.096,z,0.09,0.018,0.07,leaf);
  }
  box(leather,0,0.21,0.11,0.047,0.014,0.96,book);
  for(const a of theme.freeWalls){
    const rack=new THREE.Group();
    rack.rotation.y=-Math.PI/2-a;
    rack.position.set(Math.cos(a)*(kit.face-0.5),0,Math.sin(a)*(kit.face-0.5));
    source.add(rack);
    kit.obstacles.push({x:p.room.center.x+rack.position.x,z:p.room.center.z+rack.position.z,w:5,d:0.7,y0:0,y1:3.2,rot:rack.rotation.y});
    for(const x of [-2.45,0,2.45]) box(theme.dark,x,1.56,0,0.08,3.12,0.63,rack);
    for(let i=0;i<5;i++){
      box(gold,0,0.12+i*0.72,0,5,0.07,0.61,rack);
      for(let j=-13;j<=13 && i<4;j++){
        if(!j || (i+j)%7===0) continue;
        const h=0.37+0.21*Math.abs(Math.sin(j*17+i));
        box((j+i)%3?leather:theme.steel,j*0.176,0.16+i*0.72+h/2,0,0.157,h,0.47,rack);
      }
    }
  }
  kit.keep(batchDecor(floating,book,new Set([leather])));
  kit.keep(batchDecor(kit.group,source,new Set()));
  const dialog=document.createElement('dialog');
  p.overlay('archive-reader').append(dialog);
  dialog.setAttribute('aria-label','Kadim kitap');
  dialog.innerHTML=`<style>
    .archive-reader dialog{background:radial-gradient(ellipse,#fff0ca,#dfc28c 76%,#9e6d39);color:#412712;border:7px solid #533328;box-shadow:inset 0 0 0 2px #b28449,0 14px 90px #000;width:min(640px,94vw);padding:0;text-align:center;font:18px Georgia,serif;max-height:92vh}
    .archive-reader dialog::backdrop{background:#080809c9}
    .archive-reader article{margin:14px;border:1px solid #82502d;padding:18px 48px}
    .archive-reader h2{font:italic 600 clamp(22px,4vw,34px) Georgia;color:#692818;margin:10px 0}
    .archive-reader svg{width:100%;height:min(30vh,205px)}
    .archive-reader p{font:italic 18px/1.38 Georgia;margin:12px auto}
    .archive-reader button{position:absolute;top:43%;font:42px Georgia;background:none;color:#612f16;border:none;cursor:pointer;width:56px;height:68px}
    .archive-reader button:hover{color:#be5325}
    .archive-reader button:disabled{opacity:.18;cursor:default}
    .archive-reader button:last-child{top:6px;right:6px;font-size:26px;height:50px}
  </style><article></article><button style="left:6px" aria-label="Önceki sayfa">&lt;</button><button style="right:6px" aria-label="Sonraki sayfa">&gt;</button><button aria-label="Kapat">×</button>`;
  const [prev,next,close]=Array.from(dialog.querySelectorAll('button'));
  let page=0;
  const render=(n:number)=>{
    page=THREE.MathUtils.clamp(n,0,2);
    const data=pages[page];
    prev.disabled=page===0;
    next.disabled=page===2;
    dialog.querySelector('article')!.innerHTML=`<small>✧　${['I','II','III'][page]}　✧</small><h2>${data.title}</h2><svg viewBox="0 0 320 160" stroke="#5f3c29" stroke-width="2.4" stroke-linecap="round" fill="none">${data.art}</svg><div>${data.line}</div><p>${data.ink}</p>`;
  };
  prev.onclick=()=>render(page-1);
  next.onclick=()=>render(page+1);
  close.onclick=()=>dialog.close();
  dialog.onclose=()=>setChestOpen(false);
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='ArrowRight') next.click();
    if(e.key==='ArrowLeft') prev.click();
    if(e.code==='KeyE' && !e.repeat) dialog.close();
  };
  kit.keep({dispose:()=>{if(dialog.open){dialog.close();setChestOpen(false);}}});
  p.watch(createUse(p.room,0,0,player=>cursorMode()!=='play'?null:{
    title:'Kadim kitabı oku',
    run:()=>{player.device('creak',0.36);setChestOpen(true);render(0);dialog.showModal();close.focus();},
  }));
});
