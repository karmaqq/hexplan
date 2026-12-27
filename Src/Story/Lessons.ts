import { game, echoLesson } from '../Core/World';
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
  done?: (c: StoryContext, seen: { turned: number; time: number }) => boolean;
  urgent?: boolean;
};

const key = (label: string, ...codes: string[]): LessonKey => ({ label, codes });
const W = key('W', 'KeyW');
const A = key('A', 'KeyA');
const S = key('S', 'KeyS');
const D = key('D', 'KeyD');
const E = key('E', 'KeyE');
const SPACE = key('BOŞLUK', 'Space');
const SHIFT = key('SHIFT', 'ShiftLeft', 'ShiftRight');
const CROUCH = key('C', 'KeyC');

const near = (c: StoryContext, x: number, z: number, reach: number) => Math.hypot(c.local.x - x, c.local.z - z) < reach;
const pickupNear = (c: StoryContext) =>
  game.pickups.some((p) => p.room === c.room && p.item !== 'uvLamp' && p.item !== 'boots' && near(c, p.x, p.z, 2.4));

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
    id: 'look', title: 'Etrafına bak', text: 'Fareyi yavaşça gezdir. İmleci kilitlemek için bir kez tıkla.',
    keys: [key('FARE')], when: (c) => c.room === 0, done: (_c, seen) => seen.turned > 3,
  },
  { id: 'move', title: 'İlk adımlar', text: 'Dört yönü de dene.', keys: [W, A, S, D], practice: 0.45, when: (c) => c.room === 0 },
  {
    id: 'uvTake', title: 'Bir şeyi al', text: 'Kaidenin yanında E tuşuna bas.', keys: [E],
    when: (c) => !game.hasUv && game.pickups.some((p) => p.item === 'uvLamp' && p.room === c.room && near(c, p.x, p.z, 4.5)),
    done: () => game.hasUv,
  },
  {
    id: 'uvLight', title: 'UV feneri', text: 'Feneri yak. Bazı yazılar yalnız mor ışıkta görünür.', keys: [key('F', 'KeyF')],
    when: (c) => c.room === 1 && game.hasUv && !game.codeSolved, done: (_c, seen) => game.lampOut && seen.time > 2,
  },
  {
    id: 'echoStart', title: 'Kaide', text: 'Ortadaki kaidede E ile parkuru uyandır.', keys: [E],
    when: (c) => c.room === 2 && !game.soundSolved && echoLesson.step < 0 && near(c, 0, 0, 3.5),
    done: () => game.soundSolved || echoLesson.step >= 0,
  },
  echo(0, 'Eğilmek', 'C basılıyken eğilirsin. Eğilerek işaretli yolu izle.', [CROUCH, W]),
  echo(1, 'Yürümek', 'Bu kez ayakta, sakin adımlarla ilerle.', [W]),
  echo(2, 'Koşmak', 'SHIFT ile W tuşlarını birlikte basılı tut.', [SHIFT, W]),
  echo(3, 'Zıplamak', 'Halkanın içine gel ve zıpla.', [SPACE]),
  echo(4, 'Tırmanmak', 'Merdiveni BOŞLUK ile tut, W ile çık, yukarıdan halkaya atla.', [SPACE, W]),
  echo(5, 'Beklemek', 'Halkada ayakta dur ve hiçbir tuşa basma.', []),
  {
    id: 'ladder', title: 'Merdiven', text: 'BOŞLUK ile tut, W ile çık, S ile in.', keys: [SPACE, W, S],
    when: (c) => c.ladders.some((l) => l.active && Math.hypot(l.x - c.position.x, l.z - c.position.z) < 1.8),
    done: (c) => c.position.y > 1.4,
  },
  {
    id: 'headset', title: 'Kulaklık', text: 'Q ile tak. Kulaklıkla başka sesler duyulur.', keys: [key('Q', 'KeyQ')],
    when: (c) => c.room === 5 && game.headsetTaken && !game.listenSolved, done: (_c, seen) => game.headsetOn && seen.time > 2,
  },
  {
    id: 'moving', title: 'Durma', text: 'Bu oda hareketsiz kalanı affetmiyor. Yürümeye devam et.', keys: [W, A, S, D], urgent: true,
    when: (c) => (c.room === 10 && !game.openLocks.includes('guc')) || (c.room === 9 && !game.openLocks.includes('kasa')),
    done: (_c, seen) => seen.time > 5,
  },
  {
    id: 'sneak', title: 'Sessiz ol', text: 'Burada bir şey dinliyor. C ile eğilerek ilerle.', keys: [CROUCH], practice: 1.5, urgent: true,
    when: (c) => c.room === 20,
  },
  {
    id: 'pickup', title: 'Toplamak', text: 'Yanındaki eşyayı E ile al.', keys: [E],
    when: (c) => pickupNear(c) && game.slots.includes(null), done: (c) => !pickupNear(c),
  },
  {
    id: 'drop', title: 'Ellerin dolu', text: '1 veya 2 ile eşyayı seç, G ile bırak.', keys: [key('1', 'Digit1'), key('2', 'Digit2'), key('G', 'KeyG')],
    when: (c) => pickupNear(c) && !game.slots.includes(null), done: () => game.slots.includes(null),
  },
  {
    id: 'chest', title: 'Ortak sandık', text: 'Eşyaları sürükleyip bırak. E veya ESC ile kapat.', keys: [E, key('ESC', 'Escape')], urgent: true,
    when: () => cursorMode() === 'chest', done: () => false,
  },
  {
    id: 'boots', title: 'Yeni botlar', text: 'SHIFT ile koşarken farkı hisset.', keys: [SHIFT, W],
    when: () => game.hasBoots, done: (c, seen) => c.boosting && seen.time > 1.5,
  },
  {
    id: 'camera', title: 'Manzara', text: 'V ile kendi gözünden bakabilirsin.', keys: [key('V', 'KeyV')],
    when: (c) => c.room === 19, done: (c) => c.mode === 'first',
  },
  {
    id: 'menu', title: 'Soluklan', text: 'ESC oyunu duraklatır, ayarlar orada.', keys: [key('ESC', 'Escape')],
    when: (c) => c.room === 0 && game.headsetTaken, done: () => cursorMode() === 'menu',
  },
];
