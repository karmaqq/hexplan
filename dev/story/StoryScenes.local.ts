import type { App } from '../../Src/Core/App';
import type { DeathCause } from '../../Src/Core/Rules';
import type * as World from '../../Src/Core/World';
import type { ItemId } from '../../Src/Core/World';

type StoryWorld = typeof World;
type Active = () => boolean;

type Scene = {
  id: string;
  title: string;
  seconds: number;
  room: number;
  entry?: { x: number; z: number };
  prepare?: (world: StoryWorld) => void;
  play: (app: App, world: StoryWorld) => Active;
};

const shotActive = (): boolean => document.body.classList.contains('shot');
const introActive = (): boolean => document.body.classList.contains('cinematic');

function outcome(id: string, title: string, room: number, seconds: number, locks: string[] = []): Scene {
  return {
    id, title, room, seconds,
    entry: id === 'kol28' ? { x: 0, z: 2.4 } : undefined,
    prepare: ({ game }) => game.openLocks.push(...locks),
    play: (app, { game, BENCH }) => {
      if (id === 'crafted') {
        app.player.teleportToRoom(room, { x: BENCH.x + 1.9, z: BENCH.z + 0.8 });
        game.crafted = true;
      } else game.openLocks.push(id);
      return shotActive;
    },
  };
}

function openDoor(id: string, title: string, room: number, item: ItemId): Scene {
  return {
    id, title, room,
    seconds: id === 'disli' ? 4.2 : 1.68,
    prepare: ({ game }) => { game.slots[0] = item; },
    play: (app, { DOORS }) => {
      const edge = DOORS.find(door => door.flag === id);
      if (!edge) throw new Error('Sahnenin kapısı bulunamadı.');
      const here = app.world.rooms[room].center;
      const there = app.world.rooms[edge.a === room ? edge.b : edge.a].center;
      const dx = there.x - here.x, dz = there.z - here.z;
      const inset = 0.5 - 1.25 / Math.hypot(dx, dz);
      app.player.teleportToRoom(room, { x: dx * inset, z: dz * inset });
      app.player.faceTowards(here.x + dx * 0.5, here.z + dz * 0.5);
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE', key: 'e' }));
      return () => app.player.seals.active || app.player.cine;
    },
  };
}

function hazard(id: DeathCause, title: string, room: number, seconds: number, offset?: { x: number; z: number }): Scene {
  return {
    id: `hazard-${id}`, title, room, seconds,
    prepare: id === 'seraBot' ? ({ game }) => { game.hasBoots = true; } : undefined,
    play: app => {
      if (offset) app.player.teleportToRoom(room, offset);
      app['roomState'].die(id);
      return () => app.player.mauled;
    },
  };
}

export const storyScenes: readonly Scene[] = [
  {
    id: 'intro', title: 'Açılış · Kapsül inişi ve ilk bakış', room: 0, seconds: 10.56,
    play: () => {
      document.querySelector<HTMLButtonElement>('.start-screen .start-button')?.click();
      return introActive;
    },
  },
  outcome('guc', '09–10 · Güç kapısı', 10, 2.7),
  outcome('pres', '24–25 · Pres parmaklığı', 25, 2.7),
  outcome('kol28', '27–28 · Eşik kilidi', 28, 2.7),
  outcome('crafted', '04 · Köprü yapımı', 4, 2.1),
  outcome('drain', '13 · Havuzun boşalması', 23, 5.8, ['bridge', 'vana']),
  outcome('exposed', '17 · Sera dolabının açılması', 31, 6.8, ['ray30']),
  outcome('isik', '32 · Işık Çekirdeğinin ortaya çıkışı', 33, 2.1, ['ray30', 'ray1', 'ray2', 'suited']),
  outcome('core0', '19 · Su Çekirdeği manzarası', 29, 2.1),
  outcome('core1', '19 · Ses Çekirdeği manzarası', 29, 2.1),
  outcome('core2', '19 · Işık Çekirdeği manzarası', 29, 2.1),
  outcome('kol34', '00 · Terminalden kapsülü çağırma', 34, 3.6, ['core0', 'core1', 'core2']),
  {
    id: 'kaideGoruldu', title: '29 · Çekirdek kaidelerine ilk bakış', room: 13, seconds: 2.1,
    prepare: ({ game }) => game.openLocks.push('bridge'),
    play: app => { app.player.teleportToRoom(29); return shotActive; },
  },
  {
    id: 'quarantine-look', title: '23 · Karantina düzeneğine kamera dönüşü', room: 23, seconds: 1.4,
    play: (app, { quarantine }) => {
      app.player.teleportToRoom(23, { x: 2.8, z: 2.2 });
      const started = performance.now();
      quarantine.armed = true;
      return () => performance.now() - started < 1400;
    },
  },
  {
    id: 'seal-capture', title: '22 · Mührü yakalama', room: 22, seconds: 2.74,
    play: (app, { quarantine, SEAL_SITE, QUARANTINE_TIME }) => {
      app.player.teleportToRoom(22, { x: SEAL_SITE.x, z: SEAL_SITE.z - 1.65 });
      quarantine.left = QUARANTINE_TIME;
      quarantine.armed = true;
      return () => app.player.seals.active;
    },
  },
  openDoor('muhur3', '03–11 · Mühür okuyucu', 3, 'seal'),
  openDoor('muhur10', '10–11 · Mühür okuyucu', 10, 'seal'),
  openDoor('muhur12', '11–12 · Mühür okuyucu', 11, 'seal'),
  openDoor('disli', '29–30 · Dişli kapı mekanizması', 29, 'gear'),
  {
    id: 'keeper', title: '20 · Bekçi tarafından yakalanma', room: 20, seconds: 8,
    play: app => {
      app.player.teleportToRoom(20, { x: 0.35, z: 4.5 });
      return () => app.player.mauled;
    },
  },
  hazard('basinc', '10 · Basınç patlaması', 10, 2.6, { x: 1.4, z: 1.5 }),
  hazard('pres', '25 · Pres altında kalma', 25, 2.6),
  hazard('gurultu', '24 · Ses Çekirdeği darbesi', 24, 2.6),
  hazard('vana', '23 · Vana kazası', 23, 2.6),
  hazard('lazer', '07 · Lazer geçidi', 7, 4.75, { x: -1.1, z: 1.8 }),
  hazard('seraBot', '31 · Zehirli sera, botlu', 31, 5.5, { x: 2.2, z: 3 }),
  hazard('isin', '33 · Ayna ışını ve kül efekti', 33, 2.95),
  {
    id: 'finale', title: 'Final · Kalkış, uçuş ve dönüş', room: 0, seconds: 33.65,
    prepare: ({ game }) => game.openLocks.push('final', 'kol34', 'core0', 'core1', 'core2'),
    play: app => { app.replayFinale(); return introActive; },
  },
];
