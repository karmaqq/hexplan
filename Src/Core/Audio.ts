import { CONFIG } from './World';
import type { DeviceSound } from '../Rooms/RoomCore';

type SoundPoint = Readonly<{ x: number; y: number; z: number; cut?: number }>;
export type SoundOrigin = SoundPoint | (() => SoundPoint);

type Voice = {
  origin: SoundOrigin;
  clean: boolean;
  level: GainNode;
  filter: BiquadFilterNode;
  target: AudioNode;
  panner?: PannerNode;
  speakers?: GainNode[];
  lfe?: BiquadFilterNode;
};

const SPEAKERS = [
  { angle: -150, channel: 4 }, { angle: -90, channel: 6 }, { angle: -30, channel: 0 },
  { angle: 0, channel: 2 }, { angle: 30, channel: 1 }, { angle: 90, channel: 7 },
  { angle: 150, channel: 5 }, { angle: 210, channel: 4 },
];

class SpatialAudio {
  private readonly voices = new Set<Voice>();
  private readonly channels: DynamicsCompressorNode[] = [];
  private merger?: ChannelMergerNode;
  private front?: ChannelSplitterNode;
  private surround = false;
  private listener: SoundPoint = { x: 0, y: 0, z: 0 };
  private sin = 0;
  private cos = 1;
  private muffle = 20000;
  private volume = 1;
  private effects = 1;

  constructor(private readonly context: AudioContext, private readonly stereo: AudioNode) {
    this.stereo.connect(context.destination);
  }

  setOutput(surround: boolean): void {
    const destination = this.context.destination;
    const enabled = surround && destination.maxChannelCount >= 8;
    if (enabled === this.surround) return;
    if (enabled) {
      try { destination.channelCount = 8; }
      catch { return; }
      destination.channelInterpretation = 'discrete';
      if (!this.merger) this.buildChannels();
      this.stereo.disconnect(destination);
      this.stereo.connect(this.front!);
      this.merger!.connect(destination);
    } else {
      this.stereo.disconnect(this.front!);
      this.merger!.disconnect(destination);
      destination.channelCount = Math.min(2, destination.maxChannelCount);
      destination.channelInterpretation = 'speakers';
      this.stereo.connect(destination);
    }
    this.surround = enabled;
    for (const voice of this.voices) {
      this.disconnect(voice);
      this.route(voice);
      this.place(voice, true);
    }
  }

  private buildChannels(): void {
    const ctx = this.context;
    this.merger = ctx.createChannelMerger(8);
    this.front = ctx.createChannelSplitter(2);
    for (let channel = 0; channel < 8; channel++) {
      const compressor = ctx.createDynamicsCompressor();
      compressor.channelCount = 1;
      compressor.threshold.value = -6;
      compressor.knee.value = 4;
      compressor.ratio.value = 12;
      compressor.connect(this.merger, 0, channel);
      this.channels.push(compressor);
    }
    for (const front of [0, 1]) this.front.connect(this.channels[front], front);
  }

  update(position: SoundPoint, yaw: number, volume: number, effects: number, muffle: number): void {
    this.listener = position;
    this.sin = Math.sin(yaw);
    this.cos = Math.cos(yaw);
    this.volume = volume;
    this.effects = effects;
    this.muffle = muffle;
    for (const voice of this.voices) this.place(voice);
  }

  connect(source: AudioBufferSourceNode, input: GainNode, origin: SoundOrigin, clean: boolean, target: AudioNode): void {
    const ctx = this.context;
    const level = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const { cut = 20000 } = typeof origin === 'function' ? origin() : origin;
    filter.frequency.value = Math.min(clean ? 20000 : this.muffle, cut);
    input.connect(filter).connect(level);
    const voice: Voice = { origin, clean, level, filter, target };
    this.route(voice);
    this.voices.add(voice);
    this.place(voice, true);
    source.addEventListener('ended', () => {
      this.voices.delete(voice);
      this.disconnect(voice);
      filter.disconnect();
      input.disconnect();
    }, { once: true });
  }

  private route(voice: Voice): void {
    const ctx = this.context;
    if (this.surround) {
      voice.speakers = this.channels.map((channel, index) => {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        if (index === 3) {
          const low = ctx.createBiquadFilter();
          low.type = 'lowpass';
          low.frequency.value = 85;
          voice.lfe = low;
          voice.level.connect(low).connect(gain);
        } else voice.level.connect(gain);
        gain.connect(channel);
        return gain;
      });
    } else {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.rolloffFactor = 0;
      voice.level.connect(panner).connect(voice.target);
      voice.panner = panner;
    }
  }

  private disconnect(voice: Voice): void {
    voice.level.disconnect();
    for (const node of voice.speakers ?? []) node.disconnect();
    voice.panner?.disconnect();
    voice.lfe?.disconnect();
    voice.speakers = undefined;
    voice.panner = undefined;
    voice.lfe = undefined;
  }

  private place(voice: Voice, immediate = false): void {
    const point = typeof voice.origin === 'function' ? voice.origin() : voice.origin;
    const dx = point.x - this.listener.x;
    const dy = point.y - this.listener.y;
    const dz = point.z - this.listener.z;
    const right = -this.cos * dx + this.sin * dz;
    const forward = this.sin * dx + this.cos * dz;
    const distance = Math.hypot(dx, dy, dz);
    const now = this.context.currentTime;
    const set = (param: AudioParam, value: number) => {
      if (immediate) param.setValueAtTime(value, now);
      else param.setTargetAtTime(value, now, 0.025);
    };
    const rolloff = voice.clean ? 1 : 1 / (1 + Math.max(0, distance - 3) * 0.065);
    const stem = voice.speakers ? this.volume * (voice.clean ? 1 : this.effects) : 1;
    set(voice.level.gain, rolloff * stem);
    set(voice.filter.frequency, Math.min(voice.clean ? 20000 : this.muffle, point.cut ?? 20000));
    if (voice.panner) {
      set(voice.panner.positionX, right);
      set(voice.panner.positionY, dy);
      set(voice.panner.positionZ, -forward);
      return;
    }
    const heading = Math.atan2(right, forward) * 180 / Math.PI;
    const angle = heading < -150 ? heading + 360 : heading;
    const upper = SPEAKERS.findIndex(speaker => speaker.angle >= angle && speaker.angle > -150);
    const left = SPEAKERS[upper - 1];
    const rightSpeaker = SPEAKERS[upper];
    const blend = (angle - left.angle) / (rightSpeaker.angle - left.angle) * Math.PI / 2;
    voice.speakers!.forEach((speaker, channel) => {
      set(speaker.gain, channel === left.channel ? Math.cos(blend)
        : channel === rightSpeaker.channel ? Math.sin(blend) : channel === 3 && !voice.clean ? 0.12 : 0);
    });
  }
}

const TAU = Math.PI * 2;

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

type Filter = 'lowpass' | 'highpass' | 'bandpass';

class Layer {
  readonly data: Float32Array;

  constructor(private readonly rate: number, seconds: number) {
    this.data = new Float32Array(Math.ceil(rate * seconds));
  }

  noise(at: number, attack: number, decay: number, type: Filter, freq: number, gain: number, q = 0.7): this {
    const w = (TAU * Math.min(freq, this.rate * 0.45)) / this.rate;
    const alpha = Math.sin(w) / (2 * q);
    const cos = Math.cos(w);
    const [b0, b1, b2] =
      type === 'lowpass' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]
      : type === 'highpass' ? [(1 + cos) / 2, -1 - cos, (1 + cos) / 2]
      : [alpha, 0, -alpha];
    const a0 = 1 + alpha;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const start = Math.floor(at * this.rate);
    for (let i = start; i < this.data.length; i++) {
      const t = (i - start) / this.rate;
      const x = Math.random() * 2 - 1;
      const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * cos * y1 - (1 - alpha) * y2) / a0;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const env = t < attack ? t / attack : Math.exp(-(t - attack) / decay);
      this.data[i] += y * env * gain;
    }
    return this;
  }

  mode(at: number, freq: number, decay: number, gain: number, drop = 0): this {
    const start = Math.floor(at * this.rate);
    let phase = 0;
    for (let i = start; i < this.data.length; i++) {
      const t = (i - start) / this.rate;
      phase += (TAU * freq * (1 + drop * Math.exp(-t / 0.018))) / this.rate;
      const env = Math.min(1, t / 0.004) * Math.exp(-t / decay);
      this.data[i] += Math.sin(phase) * env * gain;
    }
    return this;
  }

  throat(at: number, duration: number, attack: number, from: number, to: number, gain: number): this {
    const bands = [[230, 5, 0.85], [490, 6, 0.58], [930, 8, 0.27]].map(([freq, q, weight]) => {
      const angle = TAU * freq / this.rate;
      const alpha = Math.sin(angle) / (2 * q);
      return {
        input: alpha / (1 + alpha),
        previous: (2 * Math.cos(angle)) / (1 + alpha),
        older: (1 - alpha) / (1 + alpha),
        weight,
        y1: 0,
        y2: 0,
      };
    });
    const start = Math.floor(at * this.rate);
    const end = Math.min(this.data.length, start + Math.floor(duration * this.rate));
    let phase = 0, last = 0, older = 0;
    const flutter = rand(0, TAU);
    for (let i = start; i < end; i++) {
      const t = (i - start) / this.rate;
      const pitch = from + (to - from) * t / duration;
      const wobble = 1 + 0.08 * Math.sin(62 * t + flutter) + 0.045 * Math.sin(158 * t);
      phase += TAU * (pitch * wobble + rand(-4, 4)) / this.rate;
      const pulse = Math.max(0, Math.sin(phase)) ** 3;
      const x = pulse + rand(-1, 1) * (0.14 + 0.12 * pulse);
      let sum = Math.sin(phase) * 0.23;
      for (const band of bands) {
        const y = band.input * (x - older) + band.previous * band.y1 - band.older * band.y2;
        band.y2 = band.y1;
        band.y1 = y;
        sum += y * band.weight;
      }
      older = last;
      last = x;
      const envelope = Math.min(1, t / attack) * (1 - t / duration) ** 1.35;
      this.data[i] += sum * gain * envelope;
    }
    return this;
  }

  finish(peak: number): Float32Array {
    let max = 0;
    for (const v of this.data) max = Math.max(max, Math.abs(v));
    const scale = max > 0 ? peak / max : 0;
    const fade = Math.min(this.data.length, Math.floor(this.rate * 0.012));
    const fadeIn = Math.max(1, Math.floor(this.rate * 0.003));
    for (let i = 0; i < this.data.length; i++) {
      this.data[i] *= scale * Math.min(1, i / fadeIn, (this.data.length - 1 - i) / fade);
    }
    return this.data;
  }
}

function loop(rate: number, seconds: number, cutoff: number): Float32Array {
  const length = Math.floor(rate * seconds);
  const overlap = Math.floor(rate * 0.5);
  const raw = new Float32Array(length + overlap);
  const k = 1 - Math.exp((-TAU * cutoff) / rate);
  let a = 0, b = 0;
  for (let i = 0; i < raw.length; i++) {
    a += k * (Math.random() * 2 - 1 - a);
    b += k * (a - b);
    raw[i] = b;
  }
  const out = raw.slice(0, length);
  for (let i = 0; i < overlap; i++) {
    const t = i / overlap;
    out[i] = out[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t);
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  return out.map((v) => (v / max) * 0.8);
}

type Recipe = { count: number; make: (rate: number) => Float32Array };

const recipe = (count: number, seconds: number, peak: number, build: (l: Layer) => void): Recipe => ({
  count,
  make: (rate) => {
    const layer = new Layer(rate, seconds);
    build(layer);
    return layer.finish(peak);
  },
});

const RECIPES = {
  stepWeight: recipe(6, 0.16, 0.5, (l) => {
    l.mode(0, rand(68, 82), 0.028, 1, 0.5).noise(0, 0.004, 0.018, 'lowpass', rand(240, 340), 1.6);
  }),
  stepWeightWood: recipe(6, 0.2, 0.5, (l) => {
    l.mode(0, rand(150, 175), 0.035, 1, 0.3).mode(0, rand(290, 340), 0.022, 0.45).noise(0, 0.003, 0.012, 'lowpass', 900, 0.8);
  }),
  stepGrit: recipe(8, 0.16, 0.13, (l) => {
    l.noise(0, 0.006, rand(0.012, 0.02), 'bandpass', rand(520, 780), 1)
      .noise(rand(0.04, 0.065), 0.01, rand(0.015, 0.024), 'bandpass', rand(700, 1000), 0.35);
  }),
  cloth: recipe(4, 0.3, 0.2, (l) => {
    l.noise(0, rand(0.08, 0.12), 0.05, 'bandpass', rand(420, 640), 1, 0.6);
  }),
  jump: recipe(3, 0.3, 0.55, (l) => {
    l.mode(0, rand(70, 80), 0.035, 0.8, 0.4)
      .noise(0, 0.005, 0.02, 'bandpass', 1100, 1.2)
      .noise(0.02, 0.07, 0.05, 'bandpass', rand(800, 1000), 0.9);
  }),
  land: recipe(4, 0.4, 0.8, (l) => {
    const gap = rand(0.012, 0.03);
    l.mode(0, rand(58, 68), 0.075, 1, 0.8)
      .noise(0, 0.003, 0.035, 'lowpass', 500, 2)
      .noise(0, 0.003, 0.012, 'bandpass', 1200, 0.8)
      .noise(gap, 0.003, 0.016, 'bandpass', 900, 0.7)
      .noise(0.05, 0.05, 0.06, 'bandpass', 800, 0.3);
  }),
  landHard: recipe(2, 0.6, 0.9, (l) => {
    l.mode(0, 52, 0.13, 1, 1.1)
      .noise(0, 0.002, 0.07, 'lowpass', 700, 2.4)
      .noise(0, 0.001, 0.015, 'highpass', 1800, 0.35);
    for (let i = 0; i < 6; i++) l.mode(rand(0.02, 0.16), rand(900, 2200), 0.012, rand(0.02, 0.07));
  }),
  bodyFall: recipe(2, 0.65, 0.75, (l) => {
    [0, 0.1, 0.19].forEach((at, i) => {
      l.mode(at, rand(55, 75), 0.05, 1 - i * 0.2, 0.5).noise(at, 0.004, 0.03, 'lowpass', 500, 1.8 - i * 0.4);
    });
    l.noise(0.02, 0.05, 0.1, 'bandpass', 850, 0.6);
  }),
  getUp: recipe(2, 0.95, 0.35, (l) => {
    l.noise(0, 0.14, 0.07, 'bandpass', 800, 1)
      .noise(0.3, 0.16, 0.08, 'bandpass', 1050, 0.8)
      .noise(0.55, 0.004, 0.014, 'bandpass', 1100, 0.9)
      .mode(0.55, 75, 0.03, 0.5)
      .noise(0.74, 0.004, 0.014, 'bandpass', 950, 0.7)
      .mode(0.74, 70, 0.03, 0.4);
  }),
  head: recipe(3, 0.35, 0.6, (l) => {
    l.mode(0, rand(220, 260), 0.05, 1, 0.2)
      .mode(0, rand(590, 660), 0.028, 0.4)
      .mode(0, rand(1100, 1250), 0.014, 0.15)
      .noise(0, 0.002, 0.012, 'lowpass', 1500, 1);
  }),
  wall: recipe(3, 0.28, 0.55, (l) => {
    l.mode(0, rand(75, 90), 0.045, 1, 0.3).noise(0, 0.004, 0.025, 'lowpass', 600, 1.6).noise(0.01, 0.03, 0.04, 'bandpass', 900, 0.35);
  }),
  skid: recipe(3, 0.3, 0.2, (l) => {
    for (let i = 0; i < 9; i++) {
      l.noise(i * 0.022, 0.014, 0.02, 'bandpass', 1100 - i * 60 + rand(-100, 100), (1 - i / 11) * rand(0.5, 0.8), 1.2);
    }
  }),
  roomShift: recipe(2, 0.9, 0.3, (l) => {
    l.noise(0, 0.3, 0.16, 'lowpass', rand(420, 520), 1);
  }),
  chime: recipe(1, 0.9, 0.35, (l) => {
    l.mode(0, 523.25, 0.22, 1).mode(0, 1046.5, 0.1, 0.3).mode(0, 1569.75, 0.05, 0.12);
  }),
  solve: recipe(1, 1.6, 0.4, (l) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => l.mode(i * 0.14, freq, 0.35, 1));
  }),
  fail: recipe(1, 0.5, 0.35, (l) => {
    l.mode(0, 110, 0.14, 1).mode(0, 117, 0.14, 0.8).noise(0, 0.004, 0.05, 'lowpass', 500, 0.5);
  }),
  beacon: recipe(1, 0.8, 0.55, (l) => {
    l.mode(0, 96, 0.2, 1, 0.15).mode(0, 192, 0.12, 0.3).mode(0, 288, 0.07, 0.1)
      .noise(0, 0.03, 0.2, 'lowpass', 260, 0.3);
  }),
  beaconFlee: recipe(1, 0.9, 0.5, (l) => {
    l.noise(0, 0.04, 0.12, 'bandpass', 1800, 0.6, 2.5)
      .noise(0.07, 0.05, 0.16, 'bandpass', 950, 0.6, 2.5)
      .noise(0.16, 0.06, 0.2, 'bandpass', 480, 0.6, 2.5)
      .mode(0.16, 110, 0.1, 0.5, 0.4);
  }),
  headsetOn: recipe(1, 0.8, 0.5, (l) => {
    l.noise(0, 0.12, 0.1, 'bandpass', 900, 0.35, 1.2)
      .noise(0.5, 0.004, 0.03, 'lowpass', 500, 1).mode(0.5, 130, 0.08, 0.8, 0.3)
      .mode(0.58, 880, 0.08, 0.12).mode(0.66, 1320, 0.1, 0.1);
  }),
  headsetOff: recipe(1, 0.6, 0.45, (l) => {
    l.mode(0, 1100, 0.05, 0.12).mode(0.07, 740, 0.07, 0.1)
      .noise(0.12, 0.004, 0.025, 'lowpass', 700, 0.9).noise(0.18, 0.1, 0.12, 'bandpass', 1400, 0.35, 1);
  }),
  lever: recipe(2, 0.7, 0.6, (l) => {
    l.noise(0, 0.02, 0.06, 'bandpass', 1500, 0.4, 3).noise(0.2, 0.001, 0.02, 'bandpass', 900, 1, 1.5)
      .mode(0.2, 90, 0.16, 1, 0.5).mode(0.22, 610, 0.1, 0.2).mode(0.3, 55, 0.2, 0.4);
  }),
  panel: recipe(1, 0.6, 0.4, (l) => {
    l.noise(0, 0.001, 0.01, 'bandpass', 2200, 1, 2).noise(0.04, 0.15, 0.12, 'bandpass', 700, 0.5, 4)
      .mode(0.36, 240, 0.09, 0.4, 0.3);
  }),
  hatch: recipe(1, 2.2, 0.65, (l) => {
    l.mode(0, 120, 0.1, 1, 0.6).mode(0.18, 105, 0.1, 1, 0.6)
      .noise(0.5, 0.3, 0.4, 'bandpass', 420, 0.5, 6).noise(1.55, 0.002, 0.08, 'lowpass', 400, 1)
      .mode(1.55, 62, 0.25, 1, 0.3);
  }),
  valve: recipe(1, 3.1, 0.55, (l) => {
    for (let i = 0; i < 16; i++) l.noise(0.15 + i * 0.145, 0.001, 0.012, 'bandpass', 1900, 0.8, 4).mode(0.15 + i * 0.145, 190, 0.03, 0.25);
    for (const at of [0.2, 0.8, 1.45, 2.05]) l.noise(at, 0.15, 0.12, 'bandpass', rand(750, 1100), 0.7, 14);
    l.noise(2.45, 0.05, 0.22, 'highpass', 2400, 0.35).mode(2.45, 70, 0.15, 0.8, 0.4);
  }),
  glassCrack: recipe(2, 0.35, 0.65, l => {
    for (let i = 0; i < 6; i++) l.mode(i * 0.026, rand(2400, 5100), 0.028, 0.45);
  }),
  shatter: recipe(2, 1.3, 0.75, l => {
    l.noise(0, 0.002, 0.15, 'highpass', 1700, 0.9);
    for (let i = 0; i < 38; i++) l.mode(rand(0, 0.72), rand(1600, 7400), rand(0.03, 0.16), 0.22);
  }),
  key: recipe(3, 0.14, 0.4, (l) => {
    l.noise(0, 0.001, 0.004, 'bandpass', 2400, 0.6, 2).mode(0, rand(960, 1000), 0.035, 0.6);
  }),
  alarm: recipe(1, 0.45, 0.7, (l) => {
    l.mode(0, 880, 0.08, 0.8).mode(0, 1320, 0.05, 0.3).mode(0.16, 660, 0.1, 0.8);
  }),
  heartbeat: recipe(1, 0.55, 0.8, (l) => {
    l.mode(0, 58, 0.07, 1, 0.5).mode(0.2, 50, 0.09, 0.8, 0.4);
  }),
  hiss: recipe(2, 1.4, 0.4, (l) => {
    l.noise(0, 0.15, 0.4, 'highpass', 2600, 0.8).noise(0, 0.3, 0.3, 'bandpass', 900, 0.3, 2);
  }),
  creak: recipe(3, 1.1, 0.55, (l) => {
    for (let i = 0; i < 9; i++) l.mode(i * 0.07 + rand(0, 0.03), rand(110, 170), 0.05, 0.6).noise(i * 0.08, 0.01, 0.03, 'bandpass', rand(500, 800), 0.4, 9);
  }),
  fuseIn: recipe(1, 0.9, 0.6, (l) => {
    l.noise(0, 0.05, 0.05, 'bandpass', 1800, 0.4, 3).mode(0.2, 1250, 0.03, 0.7).mode(0.2, 140, 0.07, 1, 0.3)
      .noise(0.24, 0.001, 0.05, 'highpass', 3200, 0.5).mode(0.3, 100, 0.25, 0.35);
  }),
  breaker: recipe(1, 1.2, 0.75, (l) => {
    l.noise(0, 0.08, 0.1, 'bandpass', 700, 0.4, 6).mode(0.55, 72, 0.18, 1, 0.8).mode(0.55, 430, 0.12, 0.35)
      .noise(0.55, 0.001, 0.06, 'lowpass', 1400, 1).noise(0.6, 0.001, 0.02, 'highpass', 3500, 0.6);
  }),
  powerUp: recipe(1, 2.4, 0.55, (l) => {
    for (let i = 0; i < 12; i++) l.mode(i * 0.1, 55 + i * 22, 0.22, 0.5);
    l.noise(0, 0.9, 0.5, 'lowpass', 500, 0.4).mode(1.3, 330, 0.5, 0.3).mode(1.3, 495, 0.5, 0.2);
  }),
  bubble: recipe(4, 0.3, 0.35, (l) => {
    for (const at of [0, rand(0.05, 0.11), rand(0.13, 0.2)]) l.mode(at, rand(170, 420), 0.03, rand(0.4, 1), -0.45);
  }),
  sizzle: recipe(2, 0.8, 0.5, (l) => {
    l.noise(0, 0.02, 0.3, 'highpass', 3800, 1);
    for (let i = 0; i < 14; i++) l.noise(rand(0, 0.6), 0.001, 0.008, 'bandpass', rand(2200, 5200), 1, 3);
  }),
  sealHum: recipe(1, 2.8, 0.35, (l) => {
    l.mode(0, 196, 1.1, 0.8).mode(0.05, 294, 1, 0.45).mode(0.1, 392, 0.8, 0.25).mode(0.6, 784, 0.4, 0.12);
  }),
  correct: recipe(1, 0.9, 0.45, (l) => {
    l.mode(0, 660, 0.09, 0.6).mode(0.12, 880, 0.1, 0.6).mode(0.24, 1320, 0.22, 0.6);
  }),
  wrong: recipe(1, 0.7, 0.45, (l) => {
    for (const at of [0, 0.22]) l.mode(at, 150, 0.09, 0.8).mode(at, 157, 0.09, 0.8).mode(at, 455, 0.05, 0.2);
  }),
  reveal: recipe(1, 1.6, 0.55, (l) => {
    l.noise(0, 0.001, 0.02, 'lowpass', 900, 1).mode(0, 140, 0.08, 0.8, 0.4)
      .noise(0.1, 0.25, 0.25, 'bandpass', 520, 0.6, 5).noise(0.7, 0.2, 0.2, 'highpass', 2600, 0.15)
      .mode(1.15, 85, 0.16, 1, 0.4);
  }),
  spark: recipe(4, 0.25, 0.35, (l) => {
    l.noise(0, 0.001, 0.008, 'highpass', 3000, 1).noise(rand(0.03, 0.07), 0.001, 0.012, 'highpass', 2500, 0.7)
      .noise(rand(0.09, 0.15), 0.001, 0.02, 'bandpass', 4200, 0.5, 2);
  }),
  lampOn: recipe(2, 0.16, 0.45, (l) => {
    l.noise(0, 0.001, 0.004, 'bandpass', rand(2600, 3200), 1, 2).mode(0, 1400, 0.006, 0.25)
      .noise(0.035, 0.001, 0.006, 'bandpass', rand(1700, 2100), 0.8, 2).mode(0.04, 2100, 0.03, 0.08);
  }),
  lampOff: recipe(2, 0.12, 0.4, (l) => {
    l.noise(0, 0.001, 0.005, 'bandpass', rand(1500, 1900), 1, 2).mode(0, 800, 0.008, 0.3)
      .noise(0.03, 0.001, 0.003, 'bandpass', 2600, 0.45, 2);
  }),
  lampTake: recipe(2, 0.7, 0.45, (l) => {
    l.noise(0, 0.001, 0.008, 'bandpass', rand(2000, 2500), 1, 2)
      .mode(0.004, rand(170, 190), 0.04, 0.6, 0.4)
      .mode(0.05, rand(1250, 1350), 0.12, 0.14)
      .mode(0.05, rand(1870, 1980), 0.09, 0.08)
      .noise(0.08, 0.1, 0.08, 'bandpass', rand(900, 1200), 0.25, 1.2);
  }),
  standDown: recipe(1, 1.7, 0.55, (l) => {
    l.noise(0, 0.001, 0.008, 'bandpass', 2400, 1.2, 2)
      .mode(0.02, 140, 0.05, 0.7, 0.4)
      .noise(0.08, 0.45, 0.45, 'bandpass', 420, 0.5, 3)
      .noise(0.08, 0.35, 0.4, 'bandpass', 950, 0.16, 5)
      .mode(0.12, 96, 0.8, 0.16, 0.6)
      .mode(0.12, 192, 0.6, 0.07, 0.6)
      .mode(1.38, 62, 0.08, 0.9, 0.5)
      .noise(1.38, 0.003, 0.05, 'lowpass', 420, 1.4);
  }),
  embers: recipe(4, 1.8, 0.33, l => {
    l.noise(0, 0.36, 0.48, 'lowpass', 680, 0.5);
    for(let i=0;i<16;i++) l.noise(rand(0,1.5),0.002,rand(0.006,0.026),'bandpass',rand(800,3200),rand(0.12,0.42));
  }),
  keeperSleep: recipe(4, 2.8, 0.33, l => {
    const exhale = rand(1.04, 1.29);
    l.noise(0, rand(0.46, 0.64), 0.18, 'bandpass', rand(285, 395), 0.7, 1.3)
      .noise(0.17, 0.31, 0.21, 'lowpass', 755, 0.3)
      .throat(exhale, 1.37, 0.24, rand(44, 49), rand(33, 39), 0.53)
      .noise(exhale, 0.28, 0.4, 'bandpass', rand(180, 270), 0.64, 1.55)
      .noise(exhale + 0.16, 0.15, 0.34, 'bandpass', 680, 0.25, 2);
  }),
  keeperListen: recipe(3, 0.46, 0.27, l => {
    l.noise(0, 0.026, 0.032, 'bandpass', rand(700, 920), 0.85, 1.6)
      .noise(0.034, 0.018, 0.041, 'bandpass', rand(330, 460), 0.62, 2)
      .mode(0.087, rand(130, 171), 0.042, 0.13, 0.21)
      .noise(0.092, 0.005, 0.035, 'bandpass', 385, 0.21);
  }),
  keeperPaw: recipe(5, 0.32, 0.61, l => {
    l.mode(0, rand(46, 66), 0.073, 0.77, 0.5)
      .noise(0, 0.004, 0.04, 'lowpass', rand(290, 395), 1.65)
      .noise(0.008, 0.003, 0.023, 'bandpass', rand(635, 990), 0.46, 1.2);
    for (const at of [rand(0.02, 0.037), rand(0.042, 0.072)]) {
      l.noise(at, 0.003, 0.012, 'bandpass', rand(1550, 2480), 0.46, 2.4);
    }
  }),
  keeperClaw: recipe(4, 0.73, 0.46, l => {
    const base = rand(660, 970);
    l.noise(0, 0.004, 0.075, 'lowpass', rand(330, 530), 0.9);
    for (let t = 0.011; t < 0.46; t += rand(0.025, 0.048)) {
      const weight = Math.sin(Math.PI * (t + 0.08) / 0.62);
      l.noise(t, 0.004, 0.025, 'bandpass', base + t * 1180, weight * 0.83, 2.5)
        .mode(t, base * 1.7 - t * 690, 0.032, weight * 0.11, 0.12);
    }
  }),
  keeperCharge: recipe(3, 0.91, 0.78, l => {
    l.noise(0, 0.041, 0.046, 'bandpass', rand(820, 1080), 0.58, 2)
      .throat(0.061, 0.82, 0.063, rand(52, 63), rand(37, 46), 1.35)
      .noise(0.067, 0.074, 0.22, 'bandpass', rand(260, 390), 0.93, 2.4)
      .noise(0.11, 0.053, 0.12, 'bandpass', rand(970, 1400), 0.66, 3.3)
      .noise(0.27, 0.065, 0.18, 'lowpass', 530, 0.56);
  }),
  keeperImpact: recipe(3, 0.67, 0.83, l => {
    l.mode(0, rand(39, 51), 0.126, 0.92, 0.7)
      .noise(0, 0.002, 0.092, 'lowpass', 420, 2)
      .noise(0.012, 0.005, 0.04, 'bandpass', rand(350, 510), 0.9, 1.45)
      .mode(0.043, rand(88, 109), 0.105, 0.5, -0.2)
      .noise(0.048, 0.002, 0.024, 'bandpass', rand(1400, 1950), 0.74, 2.25)
      .noise(0.115, 0.013, 0.15, 'bandpass', 610, 0.5, 1.4);
  }),
  keeperRecover: recipe(3, 1.38, 0.39, l => {
    const next = rand(0.5, 0.61);
    l.noise(0, 0.09, 0.12, 'bandpass', rand(290, 410), 0.62, 1.35)
      .throat(0.1, 0.55, 0.1, rand(41, 46), rand(30, 36), 0.52)
      .noise(next, 0.07, 0.12, 'bandpass', rand(600, 820), 0.63, 1.65)
      .noise(next + 0.22, 0.066, 0.13, 'bandpass', rand(290, 420), 0.55, 1.25);
  }),
  roar: recipe(3, 2.25, 0.85, l => {
    l.mode(0,48,0.75,0.82).mode(0.1,91,0.55,0.48);
    for(let t=0;t<1.64;t+=rand(0.016,0.028)) {
      const k = Math.sin(Math.PI*Math.pow(t/1.65,0.62));
      l.noise(t,0.014,0.045,'bandpass',180+430*k,k*1.5,2)
        .noise(t,0.006,0.028,'bandpass',570+960*k,0.52*k,3)
        .mode(t,72+55*k+rand(-6,6),0.052,k*0.72);
    }
  }),
  scratch: recipe(4, 2.05, 0.42, l => {
    for (const at of [0,0.94]) {
      const base = rand(680,900);
      for (let t=0;t<0.64;t+=rand(0.014,0.028)) {
        const k = Math.sin(Math.PI*t/0.64);
        l.noise(at+t,0.004,0.018,'bandpass',base*(1+0.4*k),k,4)
          .mode(at+t,base*1.85-t*250,0.036,k*0.16);
      }
      l.mode(at+0.59,208,0.21,0.32);
    }
  }),
  keeperWallClaw: recipe(5, 0.75, 0.51, l => {
    const steel = rand(1480, 1990);
    l.noise(0, 0.004, 0.066, 'lowpass', rand(330, 510), 1.2)
      .mode(0.012, rand(98, 137), 0.18, 0.52)
      .noise(0.045, 0.024, 0.12, 'bandpass', rand(460, 690), 0.75, 1.8);
    for (let t = 0.075; t < 0.56; t += rand(0.017, 0.037)) {
      const grip = Math.sin(Math.PI * (t - 0.04) / 0.55);
      l.noise(t, 0.005, 0.033, 'bandpass', steel - 720 * t, 1.15 * grip, 3.8)
        .mode(t, steel * 1.43 - t * 965, 0.041, grip * 0.165)
        .noise(t + 0.008, 0.004, 0.015, 'bandpass', 420 + 310 * t, grip * 0.57, 2);
    }
    l.mode(0.55, rand(112, 183), 0.115, 0.34).noise(0.55, 0.004, 0.046, 'bandpass', 1090, 0.6, 2);
  }),
  growl: recipe(2, 1.7, 0.7, (l) => {
    l.mode(0, rand(52, 60), 0.7, 0.7, 0.3).mode(0.05, rand(108, 122), 0.5, 0.3);
    for (let t = 0; t < 1.2; t += rand(0.028, 0.042)) {
      l.noise(t, 0.008, 0.016, 'bandpass', rand(160, 320) + t * 120, Math.sin(Math.PI * Math.min(1, (t + 0.1) / 1.3)) * 1.8, 2.5);
    }
  }),
  breath: recipe(3, 2.1, 0.3, (l) => {
    l.noise(0, 0.55, 0.14, 'bandpass', rand(380, 480), 1, 1.6).noise(1.05, 0.18, 0.28, 'lowpass', rand(260, 340), 0.9)
      .mode(1.1, 58, 0.3, 0.12);
  }),
  sniff: recipe(3, 0.7, 0.4, (l) => {
    for (const at of [0, 0.19, 0.36]) l.noise(at, 0.07, 0.025, 'bandpass', rand(1000, 1500), 1, 2);
  }),
  chain: recipe(3, 1.25, 0.55, (l) => {
    for (let i = 0; i < 22; i++) {
      const at = i * 0.045 + rand(0, 0.03);
      l.mode(at, rand(1100, 3200), rand(0.012, 0.045), rand(0.15, 0.5))
        .noise(at, 0.001, 0.008, 'bandpass', rand(2200, 4200), rand(0.3, 0.9), 2);
    }
    l.mode(0.05, 130, 0.2, 0.5, 0.2).noise(0.1, 0.2, 0.3, 'bandpass', 420, 0.4, 3);
  }),
  stone: recipe(4, 0.7, 0.7, (l) => {
    [0, rand(0.13, 0.18), rand(0.25, 0.31)].forEach((at, i) => {
      const g = 1 / (1 + i * 1.4);
      l.noise(at, 0.001, 0.006, 'highpass', 2000, g).mode(at, rand(650, 800), 0.02, g * 0.7)
        .mode(at, rand(1100, 1400), 0.012, g * 0.4).mode(at, rand(110, 140), 0.05, g, 0.4);
    });
  }),
  chomp: recipe(5, 0.22, 0.5, (l) => {
    for (const at of [0, rand(0.05, 0.08)]) l.noise(at, 0.001, 0.008, 'highpass', 2600, 0.8).mode(at, rand(1500, 2100), 0.012, 0.5).mode(at, rand(170, 240), 0.03, 0.8, 0.5);
    l.noise(0.02, 0.01, 0.05, 'bandpass', rand(600, 900), 0.5, 3);
  }),
  splash: recipe(3, 0.9, 0.6, (l) => {
    l.noise(0, 0.004, 0.16, 'lowpass', 1400, 1).noise(0.02, 0.01, 0.09, 'highpass', 2200, 0.4);
    for (let i = 0; i < 7; i++) l.mode(rand(0.12, 0.6), rand(500, 1300), 0.025, 0.12);
  }),
  crunch: recipe(5, 0.25, 0.35, (l) => {
    for (let i = 0; i < 6; i++) l.noise(rand(0, 0.09), 0.001, rand(0.003, 0.01), 'bandpass', rand(1400, 3600), rand(0.3, 1), 3);
  }),
  crush: recipe(1, 1.2, 0.9, (l) => {
    l.mode(0, 55, 0.25, 1, 0.7).noise(0, 0.002, 0.12, 'lowpass', 900, 1.5)
      .noise(0.03, 0.002, 0.05, 'bandpass', 2200, 0.8, 3).noise(0.09, 0.002, 0.08, 'bandpass', 1400, 0.7, 2)
      .noise(0.14, 0.02, 0.4, 'lowpass', 500, 0.8);
  }),
  deathMace: recipe(3, 2.1, 0.72, l => {
    l.mode(0, 61, 0.18, 1, 0.62).noise(0, 0.002, 0.08, 'lowpass', 680, 2)
      .mode(0.015, 1240, 0.18, 0.5).noise(0.027, 0.004, 0.065, 'bandpass', 440, 1.4, 2.5);
    for (const at of [0.42, 0.54, 0.68, 1.04, 1.19, 1.34]) {
      l.mode(at, rand(720, 1350), 0.065, 0.38).noise(at, 0.002, 0.018, 'bandpass', 2150, 0.64, 4);
    }
  }),
  deathBlade: recipe(3, 1.1, 0.72, l => {
    l.noise(0, 0.006, 0.13, 'highpass', 3150, 1.04).mode(0.02, 1770, 0.22, 0.54)
      .noise(0.041, 0.002, 0.045, 'bandpass', 540, 1.35, 1.7).mode(0.07, 92, 0.13, 0.9, 0.4);
  }),
  deathBurn: recipe(2, 3.4, 0.65, l => {
    l.noise(0, 0.14, 0.7, 'lowpass', 650, 1.65).noise(0.3, 0.32, 1.1, 'bandpass', 1500, 0.8);
    for (let i = 0; i < 22; i++) l.noise(i * 0.115 + rand(0, 0.06), 0.002, 0.024, 'bandpass', rand(850, 3300), 0.78, 2.7);
  }),
  deathPressure: recipe(3, 1.6, 0.78, l => {
    l.mode(0, 73, 0.2, 1, 0.86).noise(0, 0.008, 0.31, 'lowpass', 760, 1.8)
      .noise(0.06, 0.024, 0.46, 'highpass', 1600, 1.1).noise(0.2, 0.072, 0.55, 'bandpass', 900, 0.8, 2);
  }),
  deathAcid: recipe(3, 2.9, 0.54, l => {
    l.noise(0, 0.22, 0.8, 'highpass', 2000, 0.72);
    for (let i = 0; i < 18; i++) {
      const at = i * 0.13 + rand(0, 0.05);
      l.mode(at, rand(110, 310), 0.076, 0.48, 0.7).noise(at, 0.004, 0.055, 'bandpass', rand(700, 2300), 0.94, 1.9);
    }
  }),
  deathGasp: recipe(3, 1.4, 0.55, l => {
    l.throat(0, 0.29, 0.085, 137, 85, 0.73).throat(0.38, 0.24, 0.04, 112, 67, 0.84)
      .noise(0.73, 0.12, 0.28, 'bandpass', 430, 0.66, 1.6);
  }),
  deathFeedback: recipe(1, 1.4, 0.34, l => {
    for (const [at, pitch, gain] of [[0, 1690, 0.26], [0.21, 1920, 0.4], [0.5, 2220, 0.47], [0.78, 2520, 0.64], [1.03, 2740, 0.7]]) {
      l.mode(at, pitch, 0.24, gain).mode(at, pitch + 38, 0.18, gain * 0.42);
    }
    l.noise(0.82, 0.12, 0.13, 'bandpass', 2350, 0.49, 9);
  }),
  deathBurst: recipe(3, 0.8, 0.74, l => {
    l.mode(0, 91, 0.12, 1, 0.75).noise(0, 0.001, 0.07, 'lowpass', 650, 1.64)
      .noise(0.018, 0.002, 0.08, 'bandpass', 1580, 0.92, 2.8);
  }),
  deathRend: recipe(3, 0.83, 0.75, l => {
    l.throat(0, 0.43, 0.052, 84, 41, 1).noise(0.026, 0.003, 0.057, 'bandpass', 1650, 1.25, 2.6)
      .mode(0.12, 114, 0.06, 0.82, 0.75).noise(0.14, 0.02, 0.14, 'lowpass', 580, 0.9);
  }),
  tinnitus: recipe(1, 3, 0.6, (l) => {
    l.mode(0, 4100, 2.6, 0.5).mode(0.05, 4180, 2.4, 0.35).noise(0, 0.005, 0.15, 'lowpass', 300, 1.5);
  }),
  dig: recipe(3, 0.6, 0.7, (l) => {
    l.noise(0, 0.03, 0.16, 'bandpass', 1100, 0.7, 2).noise(0.18, 0.04, 0.2, 'lowpass', 700, 0.9);
  }),
  slam: recipe(1, 1.6, 0.8, (l) => {
    l.mode(0, 48, 0.3, 1, 0.8).noise(0, 0.002, 0.09, 'lowpass', 600, 2)
      .mode(0.01, 420, 0.25, 0.14).mode(0.01, 977, 0.35, 0.08).mode(0.02, 1540, 0.2, 0.05)
      .noise(0.15, 0.01, 0.05, 'bandpass', 2600, 0.15, 4);
  }),
  clank: recipe(1, 1.4, 0.85, (l) => {
    l.noise(0, 0.001, 0.015, 'highpass', 2600, 1.4).mode(0, 1870, 0.22, 0.7).mode(0, 2930, 0.16, 0.45)
      .mode(0, 4410, 0.09, 0.3).mode(0.005, 410, 0.12, 0.5);
  }),
  unlatch: recipe(1, 1.3, 0.7, (l) => {
    for (let i = 0; i < 4; i++) l.noise(i * 0.09, 0.001, 0.02, 'bandpass', 1500, 0.8, 4).mode(i * 0.09, 240, 0.03, 0.3);
    l.mode(0.45, 92, 0.16, 1, 0.5).mode(0.45, 620, 0.12, 0.35).noise(0.45, 0.002, 0.08, 'lowpass', 900, 1.2);
  }),
  shutter: recipe(1, 2.6, 0.65, (l) => {
    for (let i = 0; i < 26; i++) l.noise(i * 0.075, 0.002, 0.03, 'bandpass', rand(600, 900), 0.7, 4).mode(i * 0.075, 170, 0.04, 0.3);
    l.noise(0, 0.6, 0.9, 'lowpass', 320, 1.2).mode(2.05, 55, 0.22, 1, 0.5).noise(2.05, 0.003, 0.08, 'lowpass', 450, 1.5);
  }),
  cricket: recipe(3, 0.75, 0.12, (l) => {
    const f = rand(4100, 4600);
    for (let c = 0; c < 3; c++) for (let p = 0; p < 4; p++) l.mode(c * 0.22 + p * 0.022, f, 0.006, 1);
  }),
  windChime: recipe(3, 3.2, 0.22, (l) => {
    const notes = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];
    let at = 0;
    for (let i = 0; i < 5; i++) {
      const f = notes[Math.floor(Math.random() * notes.length)];
      l.mode(at, f, rand(0.5, 0.8), rand(0.3, 0.8)).mode(at, f * 2.76, 0.12, 0.08);
      at += rand(0.14, 0.42);
    }
  }),
  chestOpen: recipe(2, 0.9, 0.5, (l) => {
    for (let i = 0; i < 9; i++) l.noise(i * 0.045, 0.004, 0.03, 'bandpass', 500 + i * 70, 0.6, 9);
    l.mode(0, 130, 0.12, 0.7).mode(0.42, 240, 0.1, 0.5).mode(0.44, 1180, 0.2, 0.12);
  }),
  chestClose: recipe(2, 0.6, 0.6, (l) => {
    l.noise(0, 0.01, 0.12, 'bandpass', 700, 0.3, 3).mode(0.2, 85, 0.14, 1, 0.8).noise(0.2, 0.002, 0.07, 'lowpass', 700, 1.4).mode(0.23, 1500, 0.08, 0.15);
  }),
  itemPut: recipe(3, 0.4, 0.45, (l) => {
    l.mode(0.12, 190, 0.06, 1).mode(0.12, 410, 0.04, 0.5).noise(0.12, 0.002, 0.04, 'lowpass', 1200, 0.8);
  }),
  itemTake: recipe(3, 0.4, 0.4, (l) => {
    l.noise(0, 0.02, 0.1, 'bandpass', 1700, 0.5, 2).mode(0.07, 620, 0.07, 0.4).mode(0.11, 930, 0.09, 0.3);
  }),
  ui: recipe(1, 0.08, 0.25, (l) => {
    l.mode(0, 900, 0.008, 1).noise(0, 0.001, 0.004, 'bandpass', 2000, 0.4);
  }),
  ladder: recipe(3, 0.3, 0.3, (l) => {
    [0].forEach((at, i) => l.mode(at, rand(190, 210) + i * 35, 0.05, 0.6, 0.2).mode(at, 90, 0.05, 0.5, 0.2));
  }),
  ladderEnd: recipe(3, 0.35, 0.6, (l) => {
    l.mode(0, rand(95, 115), 0.04, 0.9, 0.3)
      .noise(0, 0.003, 0.03, 'lowpass', 700, 1.2)
      .noise(0.02, 0.02, 0.05, 'bandpass', rand(600, 800), 0.4);
  }),
  push: recipe(3, 0.5, 0.45, (l) => {
    l.noise(0, 0.12, 0.25, 'bandpass', rand(260, 340), 0.9, 1.4)
      .noise(0.05, 0.1, 0.2, 'bandpass', rand(1400, 1800), 0.12, 2)
      .mode(0.2, rand(70, 85), 0.05, 0.22);
  }),
  doorOpen: recipe(2, 1.0, 0.5, (l) => {
    l.noise(0, 0.001, 0.004, 'bandpass', rand(2200, 2800), 1, 2)
      .mode(0, 1600, 0.006, 0.2)
      .noise(0.12, 0.25, 0.5, 'bandpass', rand(480, 560), 0.5, 3)
      .noise(0.12, 0.2, 0.55, 'bandpass', rand(900, 1100), 0.12, 4)
      .noise(0.9, 0.002, 0.03, 'lowpass', 500, 1.2)
      .mode(0.9, rand(85, 100), 0.05, 0.4, 0.2);
  }),
  doorClose: recipe(2, 0.9, 0.55, (l) => {
    l.noise(0, 0.1, 0.35, 'bandpass', rand(480, 560), 0.45, 3)
      .noise(0, 0.1, 0.3, 'bandpass', rand(900, 1100), 0.1, 4)
      .mode(0.7, rand(70, 85), 0.09, 0.8, 0.3)
      .noise(0.7, 0.003, 0.05, 'lowpass', 450, 1.6)
      .noise(0.72, 0.002, 0.02, 'bandpass', rand(1300, 1700), 0.5, 1.5);
  }),
};

export type SoundName = keyof typeof RECIPES;

const LOOPS = {
  anomaly: (rate: number, stage: number) => {
    const [low, wobble, shimmer, hiss] = [[41, 7, 0.22, 0.9], [55, 3, 0.14, 0.5], [65, 1, 0.09, 0.25], [98, 0.25, 0.05, 0]][stage];
    const data = loop(rate, 8, 300).map((v) => v * hiss);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      const w = TAU * t;
      const swell = 0.65 + 0.35 * Math.sin(w * wobble) * Math.sin(w * 0.375);
      const drone = Math.sin(w * low + 2 * Math.sin(w * wobble * 0.5) * (stage < 2 ? 1 : 0))
        + 0.6 * Math.sin(w * (low * 1.5 + 0.5)) + 0.3 * Math.sin(w * low * 3);
      const glass = Math.sin(w * 622 + 5 * Math.sin(w * 0.25)) * Math.max(0, Math.sin(w * 0.625)) ** 3
        + Math.sin(w * 933) * Math.max(0, Math.sin(w * 0.875 + 2)) ** 6;
      data[i] += drone * swell * 0.28 + glass * shimmer;
    }
    return data;
  },
  uvHum: (rate: number) => {
    const data = new Float32Array(rate * 2);
    for (let i = 0; i < data.length; i++) {
      const w = (TAU * i) / rate;
      const tone = Math.sin(120 * w) * 0.5 + Math.sin(240 * w) * 0.25 + Math.sin(480 * w) * 0.1;
      data[i] = (tone + Math.sin(2400 * w) * 0.03) * (0.9 + 0.1 * Math.sin(3 * w));
    }
    return data;
  },
  wind: (rate: number) => loop(rate, 4, 900),
  fire: (rate: number) => {
    const data = loop(rate, 8, 220).map((v) => v * 0.45);
    for (let n = 0; n < 90; n++) {
      const length = Math.floor(rate * (0.004 + Math.random() * 0.018));
      const at = Math.floor(Math.random() * (data.length - length));
      const amp = 0.08 + Math.pow(Math.random(), 3) * 0.55;
      let low = 0;
      for (let i = 0; i < length; i++) {
        low += 0.45 * (Math.random() * 2 - 1 - low);
        data[at + i] += low * amp * Math.exp((-5 * i) / length);
      }
    }
    return data;
  },
  roomTone: (rate: number) => loop(rate, 6, 160),
};

export type Surface = "floor" | "platform";

export interface RoomAcoustics {
  id: number;
  role:
    | "hub"
    | "chest"
    | "danger"
    | "sanctuary"
    | "drift"
    | "mechanic"
    | "empty";
}

export interface AudioMotion {
  speed: number;
  fallSpeed: number;
  uv: boolean;
}

interface PlayOptions {
  gain: number;
  rate?: number;
  pan?: number;
  origin?: SoundOrigin;
  ui?: boolean;
  clean?: boolean;
  steady?: boolean;
}

const ROOMS: Record<
  RoomAcoustics["role"],
  { echo: number; tone: number; level: number }
> = {
  hub: { echo: 0.22, tone: 260, level: 0.7 },
  chest: { echo: 0.25, tone: 300, level: 0.6 },
  danger: { echo: 0.3, tone: 150, level: 1 },
  sanctuary: { echo: 0.12, tone: 420, level: 0.5 },
  drift: { echo: 0.45, tone: 200, level: 0.9 },
  mechanic: { echo: 0.22, tone: 340, level: 0.8 },
  empty: { echo: 0.5, tone: 180, level: 0.45 },
};

const ROOM_ECHO: Record<number, number> = { 16: 0.85, 19: 0.02 };
const OPEN_SKY = [19];
const SOURCE_ONLY_ROOMS = [20];

const clamp = (v: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, v));
const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

export class SoundSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private spatial!: SpatialAudio;
  private send16!: GainNode;
  private return16!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
  private reverb!: ConvolverNode;
  private muffle!: BiquadFilterNode;
  private bass!: BiquadFilterNode;
  private clean!: GainNode;
  private reverbSend!: GainNode;
  private reverbLength = 0;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private tone!: { gain: GainNode; filter: BiquadFilterNode };
  private hum!: { gain: GainNode; filter: BiquadFilterNode };
  private rift: { gain: GainNode; filter: BiquadFilterNode }[] = [];
  private cellNote = 0;
  private cellDue = 0;
  private cellBus?: GainNode;
  private blaze!: { gain: GainNode; filter: BiquadFilterNode };
  private readonly bank = new Map<SoundName, Array<AudioBuffer | undefined>>();
  private readonly last = new Map<SoundName, number>();
  private room: RoomAcoustics | null = null;
  private listener: SoundPoint = { x: 0, y: 0, z: 0 };
  private paused = false;
  private breezeLevel = 0;
  private noiseBuffer: AudioBuffer | null = null;
  private keeperBreath?: { source: AudioBufferSourceNode; level: GainNode };

  constructor() {
    const unlock = (): void => this.unlock();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (!this.paused) void this.ctx.resume();
    });
  }

  unlock(): void {
    if (this.paused || document.hidden) return;
    if (!this.ctx) this.createGraph();
    if (this.ctx && this.ctx.state === "suspended" && !this.paused)
      void this.ctx.resume();
  }

  setPaused(on: boolean): void {
    this.paused = on;
    if (!this.ctx) return;
    if (on) void this.ctx.suspend();
    else if (!document.hidden) void this.ctx.resume();
  }

  private createGraph(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;

    const limiter = ctx.createDynamicsCompressor();
    limiter.channelCount = 2;
    limiter.channelCountMode = "explicit";
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    this.spatial = new SpatialAudio(ctx, limiter);

    const gain = (value: number, to: AudioNode): GainNode => {
      const node = ctx.createGain();
      node.gain.value = value;
      node.connect(to);
      return node;
    };
    this.master = gain(
      CONFIG.audio.enabled ? CONFIG.audio.masterVolume : 0,
      limiter,
    );
    this.bass = ctx.createBiquadFilter();
    this.bass.type = "lowshelf";
    this.bass.frequency.value = 220;
    this.bass.gain.value = 0;
    this.bass.connect(limiter);
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = "lowpass";
    this.muffle.frequency.value = 20000;
    this.muffle.Q.value = 0.6;
    this.muffle.connect(this.bass);
    this.master.disconnect();
    this.master.connect(this.muffle);
    this.clean = gain(this.master.gain.value, limiter);
    const tame = ctx.createBiquadFilter();
    tame.type = "lowpass";
    tame.frequency.value = 6000;
    tame.Q.value = 0.5;
    tame.connect(this.master);
    this.sfx = gain(CONFIG.audio.sfxVolume, tame);
    this.ui = gain(CONFIG.audio.uiVolume, this.master);

    this.reverb = ctx.createConvolver();
    this.reverb.connect(this.master);
    this.reverbSend = gain(0, this.reverb);
    this.sfx.connect(this.reverbSend);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.36;
    this.send16 = gain(0, delay);
    this.sfx.connect(this.send16);
    this.return16 = gain(0, tame);
    delay.connect(this.return16);
    this.return16.connect(delay);
    this.buildImpulse();

    const shared = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noiseData = shared.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
    this.noiseBuffer = shared;

    const buffer = (data: Float32Array): AudioBuffer => {
      const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.getChannelData(0).set(data);
      return b;
    };

    const bed = (
      data: Float32Array,
      type: BiquadFilterType,
    ): { gain: GainNode; filter: BiquadFilterNode } => {
      const source = ctx.createBufferSource();
      source.buffer = buffer(data);
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.Q.value = 0.5;
      const level = gain(0, this.master);
      source.connect(filter).connect(level);
      source.start();
      return { gain: level, filter };
    };
    this.wind = bed(LOOPS.wind(ctx.sampleRate), "bandpass");
    this.tone = bed(LOOPS.roomTone(ctx.sampleRate), "lowpass");
    this.hum = bed(LOOPS.uvHum(ctx.sampleRate), "lowpass");
    this.hum.filter.frequency.value = 3000;
    this.blaze = bed(LOOPS.fire(ctx.sampleRate), "lowpass");
    this.blaze.filter.frequency.value = 4500;
    this.rift = [0, 1, 2, 3].map((stage) => bed(LOOPS.anomaly(ctx.sampleRate, stage), "lowpass"));
    this.rift.forEach((r) => (r.filter.frequency.value = 5000));
  }

  private buildImpulse(): void {
    const ctx = this.ctx!;
    this.reverbLength = CONFIG.audio.reverbLength;
    const length = Math.floor(ctx.sampleRate * this.reverbLength);
    const delay = Math.floor(ctx.sampleRate * 0.012);
    const impulse = ctx.createBuffer(2, delay + length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      let low = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        low += (0.35 - 0.3 * t) * (Math.random() * 2 - 1 - low);
        data[delay + i] = low * Math.exp(-6 * t);
      }
    }
    this.reverb.buffer = impulse;
  }

  update(motion: AudioMotion, room: RoomAcoustics, listener: SoundPoint, yaw: number): void {
    const changed = this.room !== null && this.room.id !== room.id;
    if (changed && this.room?.id === 20) this.stopKeeperBreath();
    this.room = room;
    this.listener = listener;
    this.calm(room.id);
    if (!this.ready()) return;

    const a = CONFIG.audio;
    const sourceOnly = SOURCE_ONLY_ROOMS.includes(room.id);
    this.spatial.setOutput(sourceOnly || a.output === 'surround');
    this.spatial.update(listener, yaw, a.enabled ? a.masterVolume : 0, a.sfxVolume, this.muffle.frequency.value);
    const now = this.ctx!.currentTime;
    const set = (param: AudioParam, value: number, ease: number): void => {
      param.setTargetAtTime(value, now, ease);
    };

    if (Math.abs(a.reverbLength - this.reverbLength) > 0.01)
      this.buildImpulse();
    set(this.master.gain, a.enabled ? a.masterVolume : 0, 0.02);
    set(this.clean.gain, a.enabled ? a.masterVolume : 0, 0.02);
    set(this.sfx.gain, a.sfxVolume, 0.05);
    set(this.ui.gain, a.uiVolume, 0.05);

    if (room.id === 21 && !this.cellBus) {
      this.cellBus = this.ctx!.createGain();
      this.cellBus.gain.value = 0;
      this.cellBus.connect(this.master);
    }
    if (this.cellBus) {
      set(this.cellBus.gain, room.id === 21 ? a.ambienceVolume * 0.22 : 0, 0.36);
      if (room.id === 21 && now >= this.cellDue) {
        this.cellDue = now + 2.4;
        const freq = [220,261.6,246.9,196,220,174.6,196,164.8][this.cellNote++ % 8];
        for (const f of [freq,freq*1.004]) {
          const osc = this.ctx!.createOscillator();
          const env = this.ctx!.createGain();
          osc.frequency.value = f;
          env.gain.setValueAtTime(0,now);
          env.gain.linearRampToValueAtTime(0.5,now+0.8);
          env.gain.linearRampToValueAtTime(0,now+3.4);
          osc.connect(env).connect(this.cellBus);
          osc.start(now);
          osc.stop(now+3.5);
        }
      }
    }
    set(this.send16.gain, room.id === 16 ? 1 : 0, 0.01);
    set(this.return16.gain, room.id === 16 ? 0.58 : 0, 0.015);
    const space = ROOMS[room.role];
    let echo = a.roomAcoustics ? (ROOM_ECHO[room.id] ?? space.echo) : 0.2;
    if (CONFIG.world.showCeiling && !OPEN_SKY.includes(room.id)) echo += 0.1;
    set(this.reverbSend.gain, sourceOnly ? 0 : echo * a.reverbAmount, sourceOnly ? 0.06 : 0.3);

    set(this.tone.filter.frequency, a.roomAcoustics ? space.tone : 260, 1);
    set(
      this.tone.gain.gain,
      sourceOnly ? 0 : a.ambienceVolume * 0.1 * (a.roomAcoustics ? space.level : 0.7),
      sourceOnly ? 0.075 : 0.8,
    );

    const fall = clamp(
      (motion.fallSpeed - a.fallWindStart) /
        Math.max(0.1, a.fallWindFull - a.fallWindStart),
    );
    const walk = CONFIG.player.speed;
    const run = clamp(
      (motion.speed - walk * 1.1) /
        Math.max(0.1, walk * (CONFIG.player.sprintMultiplier - 1.1)),
    );
    const gust = 0.75 + 0.25 * Math.sin(now * 0.37) * Math.sin(now * 0.83);
    set(
      this.wind.gain.gain,
      sourceOnly ? 0 : a.windVolume * Math.max(fall * 0.35, run * a.runWindVolume * 0.2, this.breezeLevel * 0.09 * gust),
      0.15,
    );
    set(
      this.wind.filter.frequency,
      300 + 700 * Math.max(fall, run * 0.3, this.breezeLevel * 0.2 * gust),
      0.15,
    );

    set(this.hum.gain.gain, motion.uv && !sourceOnly ? a.uvHumVolume * 0.1 : 0, 0.08);

    if (changed && room.id !== 22) this.roomEnter();
  }

  footstep(
    foot: 0 | 1,
    gait: "walk" | "run" | "crouch",
    surface: Surface,
    origin?: SoundPoint,
  ): void {
    const a = CONFIG.audio;
    const level = { walk: a.walkLevel, run: a.runLevel, crouch: a.crouchLevel }[
      gait
    ];
    const v = a.stepVolume * level * jitter(0.15);
    const pan = (foot === 0 ? -1 : 1) * a.stereoWidth;
    const rate = gait === "run" ? 1.06 : gait === "crouch" ? 0.9 : 1;
    this.play(surface === "platform" ? "stepWeightWood" : "stepWeight", {
      gain: v * a.stepWeight,
      pan,
      rate,
      origin,
    });
    this.play("stepGrit", { gain: v * a.stepTexture, pan, rate, origin });
    if (gait === "run") this.play("cloth", { gain: 0.25 * a.clothVolume, origin });
  }

  jump(): void {
    this.play("jump", { gain: CONFIG.audio.jumpVolume, origin: this.bodyOrigin(0.05) });
  }

  land(impact: number, surface: Surface, hard: boolean): void {
    const a = CONFIG.audio;
    if (impact < a.landMinSpeed) return;
    const force = clamp((impact - a.landMinSpeed) / 8);
    const gain = a.landVolume * (0.3 + 0.7 * force);
    const rate = (1.1 - 0.2 * force) * (surface === "platform" ? 1.3 : 1);
    this.play(hard ? "landHard" : "land", { gain, rate, origin: this.bodyOrigin(0.05) });
  }

  bodyFall(): void {
    this.play("bodyFall", { gain: CONFIG.audio.collapseVolume, origin: this.bodyOrigin(0.22) });
  }

  getUp(duration: number): void {
    this.play("getUp", {
      gain: CONFIG.audio.collapseVolume,
      rate: 0.95 / duration,
      origin: this.bodyOrigin(0.46),
    });
  }

  crouch(down: boolean): void {
    this.play("cloth", {
      gain: CONFIG.audio.clothVolume,
      rate: down ? 0.85 : 1.1,
      origin: this.bodyOrigin(0.71),
    });
  }

  headBump(): void {
    this.play("head", { gain: CONFIG.audio.bumpVolume, origin: this.bodyOrigin(CONFIG.player.height) });
  }

  wallBump(speed: number): void {
    this.play("wall", {
      gain: CONFIG.audio.bumpVolume * clamp(speed / 6, 0.35, 1),
      origin: this.bodyOrigin(0.78),
    });
  }

  skid(surface: Surface): void {
    this.play("skid", {
      gain: CONFIG.audio.skidVolume,
      rate: surface === "platform" ? 0.8 : 1,
      origin: this.bodyOrigin(0.05),
    });
  }

  roomEnter(): void {
    if (this.room && SOURCE_ONLY_ROOMS.includes(this.room.id)) return;
    this.play("roomShift", {
      gain: CONFIG.audio.roomShiftVolume,
      rate: this.room?.role === "drift" ? 0.6 : 1,
    });
  }

  private bodyOrigin(height: number): SoundPoint | undefined {
    if (!this.room || !SOURCE_ONLY_ROOMS.includes(this.room.id)) return;
    const { x, y, z } = this.listener;
    return { x, y: y - CONFIG.player.cameraHeight + height, z };
  }

  cue(name: "step" | "fail" | "solve", rate = 1): void {
    this.play(name === "step" ? "chime" : name, {
      gain: 0.7,
      rate,
      steady: true,
    });
  }

  fire(level: number): void {
    if (!this.ready()) return;
    this.blaze.gain.gain.setTargetAtTime(CONFIG.audio.ambienceVolume * 0.6 * level, this.ctx!.currentTime, 0.4);
  }

  anomaly(stage: number, level: number): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.rift.forEach((r, i) =>
      r.gain.gain.setTargetAtTime(i === stage ? CONFIG.audio.ambienceVolume * level * [0.7, 0.5, 0.35, 0.25][i] : 0, now, 0.6),
    );
  }

  beacon(gain: number, at: number | SoundOrigin, rate = 1): void {
    this.play("beacon", { gain, ...this.location(at), rate, steady: true, clean: true });
  }

  beaconFlee(gain: number, at: number | SoundOrigin): void {
    this.play("beaconFlee", { gain, ...this.location(at), steady: true, clean: true });
  }

  private calm(roomId: number): void {
    if (roomId === 6 || !this.ready()) return;
    this.rift.forEach((r) => r.gain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.25));
  }

  vacuum(time: number): void {
    if (!CONFIG.audio.enabled || !this.ready()) return;
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * (time + 0.4)), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + time);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.001, now);
    level.gain.exponentialRampToValueAtTime(0.6, now + time);
    level.gain.exponentialRampToValueAtTime(0.001, now + time + 0.35);
    source.connect(filter).connect(level).connect(this.clean);
    source.start();
  }

  headset(on: boolean): void {
    this.play(on ? "headsetOn" : "headsetOff", { gain: 0.8, steady: true, clean: true });
  }

  setMuffled(on: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.muffle.frequency.setTargetAtTime(on ? 900 : 20000, now, on ? 0.14 : 0.09);
    this.bass.gain.setTargetAtTime(on ? 8 : 0, now, 0.14);
  }

  breeze(level: number): void {
    this.breezeLevel = clamp(level);
  }

  private location(at: number | SoundOrigin): Pick<PlayOptions, "pan" | "origin"> {
    return typeof at === "number" ? { pan: at } : { origin: at };
  }

  device(name: DeviceSound, gain: number, at: number | SoundOrigin = 0): void {
    if (name === "keeperListen" || name === "keeperCharge" || name === "keeperSleep") this.stopKeeperBreath();
    this.play(name, { gain, ...this.location(at) });
  }

  private stopKeeperBreath(): void {
    const breath = this.keeperBreath;
    if (!breath || !this.ctx) return;
    this.keeperBreath = undefined;
    const now = this.ctx.currentTime;
    breath.level.gain.setTargetAtTime(0, now, 0.012);
    breath.source.stop(now + 0.06);
  }

  lamp(on: boolean): void {
    this.play(on ? "lampOn" : "lampOff", {
      gain: CONFIG.audio.uvClickVolume,
      steady: true,
    });
  }

  cameraToggle(first: boolean): void {
    this.play("ui", { gain: 1, rate: first ? 1.15 : 0.9, ui: true });
  }

  action(name: "reach" | "give" | "throw" | "press" | "deny" | "cheer" | "stretch" | "splash" | "push" | "take" | "don" | "doff" | "lever" | "valve" | "pull" | "insert"): void {
    if (!CONFIG.audio.enabled || !this.ready() || !this.noiseBuffer) return;
    if (name === "push") {
      this.play("push", { gain: 0.6 });
      return;
    }
    const ctx = this.ctx!;
    const now = ctx.currentTime;
    const shared = this.noiseBuffer;
    const route = (from: AudioNode, gain: number, start: number, time: number): void => {
      const level = ctx.createGain();
      level.gain.setValueAtTime(0.0001, start);
      level.gain.exponentialRampToValueAtTime(gain, start + 0.01);
      level.gain.exponentialRampToValueAtTime(0.0001, start + time);
      from.connect(level).connect(this.sfx);
    };
    const tone = (a: number, b: number, time: number, gain: number, delay = 0, type: OscillatorType = "sine") => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(a, now + delay);
      osc.frequency.exponentialRampToValueAtTime(b, now + delay + time);
      route(osc, gain, now + delay, time);
      osc.start(now + delay);
      osc.stop(now + delay + time);
    };
    const noise = (a: number, b: number, time: number, gain: number) => {
      const source = ctx.createBufferSource();
      source.buffer = shared;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(a, now);
      filter.frequency.exponentialRampToValueAtTime(b, now + time);
      source.connect(filter);
      route(filter, gain, now, time);
      source.start(now, Math.random() * (shared.duration - time), time);
    };
    switch (name) {
      case "reach": noise(600, 1400, 0.18, 0.15); tone(500, 760, 0.09, 0.12, 0.2); break;
      case "give": tone(190, 80, 0.16, 0.35, 0.25); noise(700, 400, 0.2, 0.15); break;
      case "throw": noise(300, 1300, 0.3, 0.25); break;
      case "press": tone(1400, 900, 0.05, 0.18, 0.1, "square"); break;
      case "deny": tone(170, 120, 0.14, 0.12, 0, "square"); tone(150, 100, 0.18, 0.12, 0.17, "square"); break;
      case "cheer": tone(523, 523, 0.15, 0.18); tone(659, 659, 0.15, 0.18, 0.12); tone(784, 784, 0.3, 0.18, 0.24); break;
      case "stretch": noise(500, 900, 0.7, 0.07); break;
      case "insert": noise(700, 1600, 0.22, 0.12); break;
      case "splash": noise(1000, 300, 0.45, 0.35); tone(300, 90, 0.2, 0.2); break;
    }
  }

  ladder(): void {
    this.play("ladder", { gain: 0.6 });
  }

  ladderEnd(): void {
    this.play("ladderEnd", { gain: CONFIG.audio.landVolume * 0.6 });
  }

  mechanical(name: "doorOpen" | "doorClose" | "standDown"): void {
    const gain = name === "standDown" ? CONFIG.audio.standVolume : CONFIG.audio.bumpVolume * 0.9;
    this.play(name, { gain, steady: true });
  }

  lampTake(): void {
    this.play("lampTake", { gain: CONFIG.audio.takeVolume, steady: true });
  }

  private ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  private clip(name: SoundName, index: number): AudioBuffer {
    const recipe = RECIPES[name];
    let variants = this.bank.get(name);
    if (!variants) {
      variants = new Array<AudioBuffer | undefined>(recipe.count);
      this.bank.set(name, variants);
    }
    const cached = variants[index];
    if (cached) return cached;
    const ctx = this.ctx!;
    const data = recipe.make(ctx.sampleRate);
    const clip = ctx.createBuffer(1, data.length, ctx.sampleRate);
    clip.getChannelData(0).set(data);
    variants[index] = clip;
    return clip;
  }

  async preload(report: (done: number) => Promise<void>): Promise<void> {
    if (!this.ctx) this.createGraph();
    const names = Object.keys(RECIPES) as SoundName[];
    for (const [i, name] of names.entries()) {
      for (let index = 0; index < RECIPES[name].count; index++) this.clip(name, index);
      const count = i + 1;
      if (count % 4 === 0 || count === names.length) await report(count / names.length);
    }
  }

  private play(
    name: SoundName,
    { gain, rate = 1, pan = 0, origin, ui = false, steady = false, clean = false }: PlayOptions,
  ): void {
    if (!CONFIG.audio.enabled || !this.ready() || gain <= 0.001) return;
    const ctx = this.ctx!;
    const count = RECIPES[name].count;
    let index = Math.floor(Math.random() * count);
    if (count > 1 && index === this.last.get(name)) index = (index + 1) % count;
    this.last.set(name, index);
    const clip = this.clip(name, index);
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value =
      ui || steady ? rate : rate * jitter(CONFIG.audio.variation);
    const level = ctx.createGain();
    level.gain.value = gain;
    if (name === "keeperSleep") {
      this.keeperBreath = { source, level };
      source.addEventListener("ended", () => {
        if (this.keeperBreath?.source === source) this.keeperBreath = undefined;
      }, { once: true });
    }
    const target = clean ? this.clean : ui ? this.ui : this.sfx;
    if (origin) {
      source.connect(level);
      this.spatial.connect(source, level, origin, clean, target);
      source.start();
      return;
    }
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    source
      .connect(level)
      .connect(panner)
      .connect(target);
    source.onended = () => panner.disconnect();
    source.start();
  }
}
