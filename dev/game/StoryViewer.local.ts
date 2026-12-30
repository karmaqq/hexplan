import type { App } from '../../Src/Core/App';
import { storyScenes } from './StoryScenes.local';

const frameElement = window.frameElement;
const previewId = frameElement?.getAttribute('data-story-scene');
export const isStoryPlayback = previewId !== null && previewId !== undefined;

const STATUS_EVENT = 'story-viewer-status';
const DISPOSE_EVENT = 'story-viewer-dispose';
type PlaybackStatus = { seconds: number; finished?: boolean; clip?: Blob } | { error: string };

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

if (isStoryPlayback) {
  void bootPlayback().catch(error => {
    report({ error: error instanceof Error ? error.message : 'Sahne yüklenemedi.' });
  });
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const styles = `
.story-viewer{width:min(1440px,96vw);height:min(920px,94vh);max-width:96vw;max-height:94vh;padding:0;overflow:hidden;background:#101923;color:#eaf4ff;border:1px solid #3a5064;border-radius:12px;font:14px system-ui}
.story-viewer[open]{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,290px)}
.story-viewer::backdrop{background:#040910db}
.sv-list{display:grid;grid-template-rows:auto minmax(0,1fr);min-height:0;border-left:1px solid #2e4053}
.sv-list-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px}
.sv-list h2{margin:0;font-size:18px}
.sv-scenes{overflow:auto;display:flex;flex-direction:column;gap:4px;padding:0 10px 12px;scrollbar-width:thin;scrollbar-color:#4d6b82 #101923;scrollbar-gutter:stable}
.sv-button{border:1px solid #3a5064;border-radius:6px;background:#1b2c3c;color:inherit;cursor:pointer;padding:8px 10px;text-align:left;font:inherit}
.sv-scene{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px}
.sv-time{white-space:nowrap;color:#acbfd0;font-variant-numeric:tabular-nums;font-size:12px}
.sv-button:hover,.sv-button:focus-visible{border-color:#71b5d7}
.sv-button[aria-current=true]{background:#25465a;border-color:#71b5d7}
.sv-main{display:grid;grid-template-rows:auto minmax(0,1fr) auto;min-width:0;min-height:0}
.sv-toolbar{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #2e4053}
.sv-title{margin:0 auto 0 0;font-size:15px}
.sv-screen{position:relative;min-height:0;overflow:hidden;background:#070c13;cursor:pointer}
.sv-screen :is(iframe,video){position:absolute;inset:0;width:100%;height:100%;border:0;object-fit:contain;pointer-events:none}
.sv-loading{position:absolute;inset:0;z-index:1;display:grid;place-items:center;background:#091322;color:#d8faff;font-weight:600;letter-spacing:2px;pointer-events:none}
.sv-loading[hidden]{display:none}
.sv-status{margin:0;padding:9px 12px;color:#acbfd0}
@media(max-width:700px){.story-viewer[open]{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) minmax(0,32%)}.sv-list{border-left:0;border-top:1px solid #2e4053}.sv-scenes{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

const formatter = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const duration = (seconds: number): string => `${formatter.format(seconds)} sn`;
const CACHE_BYTES = 48 * 1024 * 1024;
type Clip = { url: string; bytes: number };

export class StoryViewer {
  private readonly root = element('dialog', 'story-viewer');
  private readonly screen = element('div', 'sv-screen');
  private readonly loading = element('div', 'sv-loading', 'HEXPLAN · Hazırlanıyor…');
  private readonly status = element('p', 'sv-status');
  private readonly title = element('h3', 'sv-title', 'Sahne seç');
  private readonly rows = new Map<string, { button: HTMLButtonElement; time: HTMLSpanElement; total: number }>();
  private readonly clips = new Map<string, Clip>();
  private cachedBytes = 0;
  private selected?: string;
  private frame?: HTMLIFrameElement;
  private video?: HTMLVideoElement;
  private startupTimer = 0;

  constructor(private readonly app: App) {
    const css = element('style', '', styles);
    const list = element('aside', 'sv-list');
    const name = element('h2', '', 'Story Viewer');
    name.id = 'story-viewer-title';
    const scenes = element('div', 'sv-scenes');
    for (const scene of storyScenes) {
      const button = element('button', 'sv-button sv-scene');
      const time = element('span', 'sv-time', duration(scene.seconds));
      button.type = 'button';
      button.append(element('span', '', scene.title), time);
      button.addEventListener('click', () => {
        if (this.selected === scene.id && (this.frame || this.video)) this.togglePlayback();
        else this.play(scene.id);
      });
      this.rows.set(scene.id, { button, time, total: scene.seconds });
      scenes.append(button);
    }
    const listHead = element('header', 'sv-list-head');
    const close = element('button', 'sv-button', 'Kapat');
    close.type = 'button';
    close.addEventListener('click', () => this.root.close());
    listHead.append(name, close);
    list.append(listHead, scenes);

    const stage = element('div', 'sv-main');
    const toolbar = element('header', 'sv-toolbar');
    toolbar.append(this.title);
    this.status.setAttribute('role', 'status');
    this.status.textContent = 'Oynatmak için listeden bir sahne seç.';
    this.loading.hidden = true;
    this.screen.append(this.loading);
    this.screen.tabIndex = 0;
    this.screen.setAttribute('role', 'button');
    this.screen.setAttribute('aria-label', 'Sahneyi durdur veya başlat');
    this.screen.addEventListener('click', () => this.togglePlayback());
    this.screen.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
        event.preventDefault();
        this.togglePlayback();
      }
    });
    stage.append(toolbar, this.screen, this.status);
    this.root.setAttribute('aria-labelledby', name.id);
    this.root.append(css, stage, list);
    this.root.addEventListener('close', () => {
      this.stop();
      this.app.start();
      this.status.textContent = 'Oynatmak için listeden bir sahne seç.';
    });
    window.addEventListener('pagehide', () => {
      this.stop();
      for (const id of this.clips.keys()) this.dropClip(id);
    }, { once: true });
  }

  show(): void {
    if (this.root.open) return;
    if (!this.root.isConnected) document.body.append(this.root);
    this.root.showModal();
    this.app.stop();
    (this.selected ? this.rows.get(this.selected) : this.rows.values().next().value)?.button.focus();
  }

  private togglePlayback(): void {
    if (this.frame || this.video) {
      this.stop();
      this.status.textContent = 'Sahne durduruldu.';
    } else if (this.selected) this.play(this.selected);
  }

  private play(id: string, allowCache = true): void {
    const scene = storyScenes.find(shot => shot.id === id);
    const row = this.rows.get(id);
    if (!scene || !row) return;
    const cached = allowCache ? this.clips.get(id) : undefined;
    const previous = cached ? this.frame : undefined;
    this.stop(!!previous);
    this.selected = id;
    this.title.textContent = scene.title;
    this.status.textContent = 'Sahne hazırlanıyor…';
    this.loading.hidden = false;
    this.rows.forEach(({ button }, key) => button.setAttribute('aria-current', String(key === id)));

    if (cached) {
      this.clips.delete(id);
      this.clips.set(id, cached);
      if (previous) {
        previous.contentWindow?.dispatchEvent(new Event(DISPOSE_EVENT));
        this.loading.hidden = true;
      }
      this.playClip(id, cached, previous);
      return;
    }

    const source = new URL(import.meta.url);
    source.hash = '';
    const css = new URL('./UI/Game.css', source);
    const frame = element('iframe', '');
    frame.title = scene.title;
    frame.tabIndex = -1;
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    frame.setAttribute('allow', 'autoplay');
    frame.dataset.storyScene = id;
    if (allowCache) frame.dataset.storyRecord = '';
    frame.addEventListener(STATUS_EVENT, event => {
      if (this.frame !== frame || this.selected !== id) return;
      const detail = (event as CustomEvent<PlaybackStatus>).detail;
      if ('error' in detail) {
        this.stop();
        this.status.textContent = detail.error;
        return;
      }
      if (this.loading.hidden === false) {
        window.clearTimeout(this.startupTimer);
        this.loading.hidden = true;
        this.status.textContent = 'Sahne oynatılıyor';
      }
      row.time.textContent = duration(detail.seconds);
      if (detail.finished) {
        row.total = detail.seconds;
        const stored = detail.clip && this.cacheClip(id, detail.clip);
        if (stored) this.playClip(id, stored, frame);
        else this.play(id, false);
      }
    });
    frame.srcdoc = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>.quest,.materials,.lesson,.prompt,.hotbar,#crosshair,.fps-counter{display:none!important}</style></head><body><div id="app"><div id="crosshair"></div></div><script type="module" src="${source}"></script></body></html>`;
    this.frame = frame;
    this.screen.append(frame);
    this.startupTimer = window.setTimeout(() => {
      if (this.frame !== frame) return;
      this.stop();
      this.status.textContent = 'Sahne yüklenemedi. Listeden tekrar seçebilirsin.';
    }, 20_000);
  }

  private cacheClip(id: string, blob: Blob): Clip | undefined {
    if (blob.size === 0 || blob.size > CACHE_BYTES) return;
    this.dropClip(id);
    for (const oldest of this.clips.keys()) {
      if (this.cachedBytes + blob.size <= CACHE_BYTES) break;
      this.dropClip(oldest);
    }
    const clip = { url: URL.createObjectURL(blob), bytes: blob.size };
    this.clips.set(id, clip);
    this.cachedBytes += clip.bytes;
    return clip;
  }

  private dropClip(id: string): void {
    const clip = this.clips.get(id);
    if (!clip) return;
    URL.revokeObjectURL(clip.url);
    this.cachedBytes -= clip.bytes;
    this.clips.delete(id);
  }

  private playClip(id: string, clip: Clip, previous?: HTMLIFrameElement): void {
    const video = element('video', '');
    const row = this.rows.get(id)!;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.hidden = true;
    const fallback = () => {
      if (this.video !== video) return;
      this.dropClip(id);
      this.play(id, false);
    };
    video.addEventListener('error', fallback, { once: true });
    video.addEventListener('playing', () => {
      if (this.video !== video) return;
      window.clearTimeout(this.startupTimer);
      video.hidden = false;
      this.loading.hidden = true;
      if (previous && this.frame === previous) this.releaseFrame();
      this.status.textContent = 'Sahne döngüde oynatılıyor';
    }, { once: true });
    video.addEventListener('timeupdate', () => { row.time.textContent = duration(video.currentTime); });
    video.src = clip.url;
    this.video = video;
    this.screen.append(video);
    this.startupTimer = window.setTimeout(fallback, 5000);
    void video.play().catch(fallback);
  }

  private stop(keepFrame = false): void {
    window.clearTimeout(this.startupTimer);
    this.loading.hidden = true;
    const video = this.video;
    this.video = undefined;
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    }
    const row = this.selected ? this.rows.get(this.selected) : undefined;
    if (row) row.time.textContent = duration(row.total);
    if (!keepFrame) this.releaseFrame();
  }

  private releaseFrame(): void {
    const frame = this.frame;
    this.frame = undefined;
    if (!frame) return;
    frame.contentWindow?.dispatchEvent(new Event(DISPOSE_EVENT));
    frame.remove();
  }
}
