import { storyScenes } from './StoryScenes.local';
import { DISPOSE_EVENT, STATUS_EVENT, type PlaybackStatus } from './PlaybackEvents.local';
import './viewer.css';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const formatter = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const duration = (seconds: number): string => `${formatter.format(seconds)} sn`;
const CACHE_BYTES = 48 * 1024 * 1024;
type Clip = { url: string; bytes: number };

class StoryViewer {
  private readonly root = element('main', 'story-viewer');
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

  constructor() {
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
    listHead.append(name);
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
    this.root.append(stage, list);
    document.body.append(this.root);
    window.addEventListener('pagehide', () => {
      this.stop();
      for (const id of this.clips.keys()) this.dropClip(id);
    }, { once: true });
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
    frame.src = './playback.html';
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

new StoryViewer();
