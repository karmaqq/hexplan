import { CONFIG } from './World';
import { SpatialAudio, type SoundOrigin, type SoundPoint } from './SpatialAudio';
import { RECIPES, LOOPS, type SoundName } from './SoundBank';
import type { DeviceSound } from '../Rooms/RoomKit';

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
const SOURCE_ONLY_ROOMS = [7, 20];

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
