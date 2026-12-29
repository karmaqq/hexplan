import { actionCode, actionLabel, type Action } from '../Core/Bindings';
import { game, echoLesson, bagFull } from '../Core/World';
import { cursorMode } from '../UI/Hud';
import type { StoryContext } from './Context';

export type LessonKey = { label: string; codes: string[] };

export type Lesson = {
  id: string;
  title: string;
  text: string;
  keys: LessonKey[];
  when: (c: StoryContext) => boolean;
  practice?: number;
  done?: (c: StoryContext, seen: { distance: number }) => boolean;
  urgent?: boolean;
  repeat?: boolean;
  danger?: boolean;
};

const key = (label: string, ...codes: string[]): LessonKey => ({ label, codes });
const W = key('W', 'KeyW');
const A = key('A', 'KeyA');
const S = key('S', 'KeyS');
const D = key('D', 'KeyD');
const actionKey = (action: Action): LessonKey => ({
  get label() { return actionLabel(action); },
  get codes() { return [actionCode(action)]; },
});
const E = actionKey('interact');
const SPACE = key('BOŞLUK', 'Space');
const SHIFT = key('SHIFT', 'ShiftLeft', 'ShiftRight');
const CROUCH = key('C', 'KeyC');

const near = (c: StoryContext, x: number, z: number, reach: number) => Math.hypot(c.local.x - x, c.local.z - z) < reach;
const echo = (step: number, title: string, text: string, keys: LessonKey[]): Lesson => ({
  id: `echo${step}`,
  title,
  text,
  keys,
  urgent: true,
  when: (c) => c.room === 2 && echoLesson.step === step,
  done: () => game.soundSolved || echoLesson.step > step,
});

export const LESSONS: Lesson[] = [
  {
    id: 'move', title: 'İlk adımlar', text: 'Biraz hareket et.', keys: [W, A, S, D],
    when: (c) => c.room === 0, done: (_c, seen) => seen.distance >= 0.75,
  },
  {
    id: 'pickup', title: 'Feneri al', text: '', keys: [E],
    when: (c) => !game.hasUv && game.pickups.some((p) => p.item === 'uvLamp' && p.room === c.room && near(c, p.x, p.z, 4.5)),
    done: () => game.hasUv,
  },
  {
    id: 'uvLight', title: 'UV feneri', text: 'Bazı yazılar yalnız mor ışıkta görünür.', keys: [actionKey('lamp')],
    when: (c) => c.room === 1 && game.hasUv && !game.codeSolved, done: () => game.lampOut,
  },
  {
    id: 'echoStart', title: 'Kaide', text: 'Ortadaki kaideden parkuru başlat.', keys: [E],
    when: (c) => c.room === 2 && !game.soundSolved && echoLesson.step < 0 && near(c, 0, 0, 3.5),
    done: () => game.soundSolved || echoLesson.step >= 0,
  },
  echo(0, 'Eğilmek', 'Eğilerek halkaya ilerle', [CROUCH]),
  echo(1, 'Yürümek', 'Sakin adımlarla ilerle', [W]),
  echo(2, 'Koşmak', 'Koşarak ilerle', [SHIFT]),
  echo(3, 'Zıplamak', 'Engelleri zıplayarak geç', [SPACE]),
  echo(4, 'Tırman', '', [SPACE, W]),
  echo(5, 'Yere atla', '', [SPACE]),
  {
    id: 'ladder', title: 'Merdiven', text: 'Merdivene tırman', keys: [SPACE],
    when: (c) => c.room !== 2 && c.room !== 13 && c.ladders.some((l) => l.active && Math.hypot(l.x - c.position.x, l.z - c.position.z) < 1.8),
    done: (c) => c.position.y > 1.4,
  },
  {
    id: 'headset', title: 'Kulaklık', text: 'Kulaklığı tak ve sesleri takip et.', keys: [actionKey('headset')],
    when: (c) => c.room === 5 && game.headsetTaken && !game.listenSolved && game.openLocks.includes('bridge') && game.visited.includes(29), done: () => game.headsetOn,
  },
  {
    id:'uvRope', title:'Saklı Şeyler', text:'Yerde gizli bir şey var', keys:[], urgent:true,
    when:c=>c.room===27 && !game.openLocks.includes('bolme'), done:()=>game.lampOut,
  },
  {
    id: 'sneak', title: 'Sessiz ol', text: 'Burada bir şey dinliyor. Eğilerek ilerle.', keys: [CROUCH], urgent: true,
    when: (c) => c.room === 20,
  },
  {
    id: 'drop', title: 'Ellerin dolu', text: 'Eşyalarını sandıklara koy veya yere at.',
    keys: [actionKey('drop')], urgent: true, repeat: true,
    when: () => performance.now() - bagFull.at < 5000, done: () => game.slots.includes(null),
  },
  {
    id: 'chest', title: 'Ortak sandık', text: 'Tıkla ya da sürükleyip bırak.', keys: [], urgent: true,
    when: () => cursorMode() === 'chest', done: () => false,
  },
  {
    id: 'boots', title: 'Yeni botlar', text: 'Koşarken farkı hisset.', keys: [SHIFT, W],
    when: () => game.hasBoots, done: (c) => c.boosting,
  },
  {
    id: 'camera', title: 'Manzara', text: 'Manzaraya kendi gözünden bak.', keys: [key('V', 'KeyV')],
    when: (c) => c.room === 19, done: (c) => c.mode === 'first',
  },
];
