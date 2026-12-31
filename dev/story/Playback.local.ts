import type { App } from '../../Src/Core/App';
import { storyScenes } from './StoryScenes.local';
import { DISPOSE_EVENT, STATUS_EVENT, type PlaybackStatus } from './PlaybackEvents.local';

const frameElement = window.frameElement;
const previewId = frameElement?.getAttribute('data-story-scene');

function report(detail: PlaybackStatus): void {
  frameElement?.dispatchEvent(new CustomEvent(STATUS_EVENT, { detail }));
}

function recordPreview(canvas: HTMLCanvasElement) {
  if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) return;
  let stream: MediaStream | undefined;
  const release = () => stream?.getTracks().forEach(track => track.stop());
  try {
    stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { videoBitsPerSecond: 3_000_000 });
    const chunks: Blob[] = [];
    const result = new Promise<Blob | undefined>(resolve => {
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => { release(); resolve(undefined); };
      recorder.onstop = () => {
        release();
        resolve(chunks.length ? new Blob(chunks, { type: recorder.mimeType }) : undefined);
      };
    });
    recorder.start();
    return {
      stop() {
        if (recorder.state !== 'inactive') recorder.stop();
        return result;
      },
      discard: release,
    };
  } catch {
    release();
  }
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() { return data.size; },
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    key: index => Array.from(data.keys())[index] ?? null,
    removeItem: key => { data.delete(key); },
    setItem: (key, value) => { data.set(key, value); },
  };
}

async function bootPlayback(): Promise<void> {
  const scene = storyScenes.find(shot => shot.id === previewId);
  if (!scene) throw new Error('Sahne bulunamadı.');

  Object.defineProperties(window, {
    localStorage: { value: memoryStorage() },
    sessionStorage: { value: memoryStorage() },
  });

  let disposed = false;
  let app: App | undefined;
  let recording: ReturnType<typeof recordPreview>;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    recording?.discard();
    if (!app) return;
    app.stop();
    app.sound.setPaused(true);
    app = undefined;
  }
  window.addEventListener(DISPOSE_EVENT, dispose, { once: true });
  window.addEventListener('pagehide', dispose, { once: true });

  const world = await import('../../Src/Core/World');
  await world.loadGame();
  if (disposed) return;
  world.CONFIG.player.spawnRoom = scene.room;
  world.game.introDone = scene.id !== 'intro';
  scene.prepare?.(world);

  const { App } = await import('../../Src/Core/App');
  if (disposed) return;
  const instance = app = new App(true);
  if (scene.entry) instance.player.teleportToRoom(scene.room, scene.entry);
  const { renderer } = instance;
  const render = renderer.render.bind(renderer);
  let active: (() => boolean) | undefined;
  let startedAt: number | undefined;
  let lastReport = 0;
  let deadline = 0;
  renderer.render = (stage, camera) => {
    if (renderer.getRenderTarget()) return render(stage, camera);
    try {
      if (!active) {
        active = scene.play(instance, world);
        deadline = performance.now() + 10_000;
        return;
      }
      const now = performance.now();
      if (!active()) {
        if (startedAt === undefined) {
          if (now > deadline) throw new Error('Sahne başlayamadı.');
          return;
        }
        instance.stop();
        instance.sound.setPaused(true);
        const seconds = (now - startedAt) / 1000;
        if (recording) {
          void recording.stop().then(clip => {
            if (!disposed) report({ seconds, finished: true, clip });
          });
        } else report({ seconds, finished: true });
        return;
      }
      if (startedAt === undefined) {
        startedAt = now;
        if (frameElement?.hasAttribute('data-story-record')) recording = recordPreview(renderer.domElement);
      }
      render(stage, camera);
      if (now === startedAt || now - lastReport >= 100) {
        lastReport = now;
        report({ seconds: (now - startedAt) / 1000 });
      }
    } catch (error) {
      dispose();
      report({ error: error instanceof Error ? error.message : 'Sahne başlatılamadı.' });
    }
  };
  instance.start();
}

if (previewId) {
  void bootPlayback().catch(error => {
    report({ error: error instanceof Error ? error.message : 'Sahne yüklenemedi.' });
  });
}
