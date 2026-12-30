export type SoundPoint = Readonly<{ x: number; y: number; z: number; cut?: number }>;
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

export class SpatialAudio {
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
