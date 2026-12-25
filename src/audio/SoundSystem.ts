import { CONFIG } from '../core/world';
import { RECIPES, LOOPS, type SoundName } from './SoundBank';

/* ═══════════════════════════════════════════════════════════════════════════ */
/*                             SES SİSTEMİ                                    */
/* ═══════════════════════════════════════════════════════════════════════════ */
/*  Çalma ve karışım. Seslerin tarifi SoundBank.ts içindedir.                 */
/*  Kanallar: efekt (yankılı), ortam, arayüz -> ana ses -> güvenlik limiti    */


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
  /** Yatay hız (birim/sn) */
  speed: number;
  /** Düşüş hızı (birim/sn), yerdeyken 0 */
  fallSpeed: number;
  /** UV fener açık mı */
  uv: boolean;
}

interface PlayOptions {
  gain: number;
  rate?: number;
  pan?: number;
  /** Arayüz sesleri yankısız ve perdesi sabit çalar */
  ui?: boolean;
  /** Kulaklık boğukluğundan etkilenmez */
  clean?: boolean;
  /** Perde rastgeleliği uygulanmaz (notalı sesler) */
  steady?: boolean;
}

/** Rol başına yankı miktarı, oda uğultusunun parlaklığı ve şiddeti */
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

/** hex.md'deki özel odalar: 16 yankı odası, 19 açık tavan */
const ROOM_ECHO: Record<number, number> = { 16: 0.85, 19: 0.02 };

const clamp = (v: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, v));
const jitter = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

export class SoundSystem {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private ui!: GainNode;
  private reverb!: ConvolverNode;
  /** Kulaklık boğukluğu: ana sesin geçtiği süzgeçler */
  private muffle!: BiquadFilterNode;
  private bass!: BiquadFilterNode;
  /** Kulaklığın kendi sinyali: boğulmadan çalar */
  private clean!: GainNode;
  private reverbSend!: GainNode;
  private reverbLength = 0;
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private tone!: { gain: GainNode; filter: BiquadFilterNode };
  private hum!: { gain: GainNode; filter: BiquadFilterNode };
  private rift: { gain: GainNode; filter: BiquadFilterNode }[] = [];
  private blaze!: { gain: GainNode; filter: BiquadFilterNode };
  private readonly bank = new Map<SoundName, AudioBuffer[]>();
  private readonly last = new Map<SoundName, number>();
  private room: RoomAcoustics | null = null;
  private paused = false;
  /** Tüm gürültü efektlerinin ortak tamponu (2 sn beyaz gürültü) */
  private noiseBuffer: AudioBuffer | null = null;

  constructor() {
    // Tarayıcılar sesi ancak kullanıcı etkileşiminden sonra açar
    const unlock = (): void => this.unlock();
    window.addEventListener("pointerdown", unlock, true);
    window.addEventListener("keydown", unlock, true);
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLInputElement).type === "text") return;
      if (e.code === "KeyM" && !e.repeat)
        CONFIG.audio.enabled = !CONFIG.audio.enabled;
    });
    document.addEventListener("visibilitychange", () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (!this.paused) void this.ctx.resume();
    });
  }

  /* ─────────────────── Kurulum ─────────────────── */
  unlock(): void {
    if (!this.ctx) this.createGraph();
    if (this.ctx && this.ctx.state === "suspended" && !this.paused)
      void this.ctx.resume();
  }

  /**
   * Oyun duraklatılınca bağlam askıya alınır: döngü sesleri (rüzgâr, oda tonu, uğultu)
   * ve yarım kalan efektler susar, devam edince kaldığı yerden sürer.
   * Duraklatılmışken unlock() ve sekme dönüşü bağlamı yeniden açmaz.
   */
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
    limiter.threshold.value = -6;
    limiter.knee.value = 4;
    limiter.ratio.value = 12;
    limiter.connect(ctx.destination);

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
    // Yumuşatma: efekt kanalı 6 kHz üstünü süzer; tiz hışırtı ve çatlama azalır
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
    this.buildImpulse();

    // Gürültü efektleri bu tek tampondan dilimlenir; her vuruşta yeni dizi üretilmez
    const shared = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const noiseData = shared.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1;
    this.noiseBuffer = shared;

    const buffer = (data: Float32Array): AudioBuffer => {
      const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.getChannelData(0).set(data);
      return b;
    };
    for (const name of Object.keys(RECIPES) as SoundName[]) {
      const { count, make } = RECIPES[name];
      this.bank.set(
        name,
        Array.from({ length: count }, () => buffer(make(ctx.sampleRate))),
      );
    }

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

  /** Tizleri baslardan önce sönen yankı: cızırtılı kuyruk bırakmaz */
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

  /* ─────────────────── Her Karede ─────────────────── */
  update(motion: AudioMotion, room: RoomAcoustics): void {
    const changed = this.room !== null && this.room.id !== room.id;
    this.room = room;
    if (!this.ready()) return;

    const a = CONFIG.audio;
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

    const space = ROOMS[room.role];
    let echo = a.roomAcoustics ? (ROOM_ECHO[room.id] ?? space.echo) : 0.2;
    if (CONFIG.world.showCeiling) echo += 0.1;
    set(this.reverbSend.gain, echo * a.reverbAmount, 0.3);

    set(this.tone.filter.frequency, a.roomAcoustics ? space.tone : 260, 1);
    set(
      this.tone.gain.gain,
      a.ambienceVolume * 0.1 * (a.roomAcoustics ? space.level : 0.7),
      0.8,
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
    set(
      this.wind.gain.gain,
      a.windVolume * Math.max(fall * 0.35, run * a.runWindVolume * 0.2),
      0.15,
    );
    set(
      this.wind.filter.frequency,
      300 + 700 * Math.max(fall, run * 0.3),
      0.15,
    );

    set(this.hum.gain.gain, motion.uv ? a.uvHumVolume * 0.1 : 0, 0.08);

    if (changed) this.roomEnter();
  }

  /* ─────────────────── Hareket Sesleri ─────────────────── */
  /** foot: 0 sol, 1 sağ */
  footstep(
    foot: 0 | 1,
    gait: "walk" | "run" | "crouch",
    surface: Surface,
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
    });
    this.play("stepGrit", { gain: v * a.stepTexture, pan, rate });
    // Koşarken kıyafet de duyulur
    if (gait === "run") this.play("cloth", { gain: 0.25 * a.clothVolume });
  }

  jump(): void {
    this.play("jump", { gain: CONFIG.audio.jumpVolume });
  }

  /** impact: yere çarpma hızı (birim/sn); hard: yığılmaya yol açtı mı */
  land(impact: number, surface: Surface, hard: boolean): void {
    const a = CONFIG.audio;
    if (impact < a.landMinSpeed) return;
    const force = clamp((impact - a.landMinSpeed) / 8);
    const gain = a.landVolume * (0.3 + 0.7 * force);
    // Sert iniş daha pes, yüksek yüzey daha tiz
    const rate = (1.1 - 0.2 * force) * (surface === "platform" ? 1.3 : 1);
    this.play(hard ? "landHard" : "land", { gain, rate });
  }

  bodyFall(): void {
    this.play("bodyFall", { gain: CONFIG.audio.collapseVolume });
  }

  getUp(duration: number): void {
    this.play("getUp", {
      gain: CONFIG.audio.collapseVolume,
      rate: 0.95 / duration,
    });
  }

  crouch(down: boolean): void {
    this.play("cloth", {
      gain: CONFIG.audio.clothVolume,
      rate: down ? 0.85 : 1.1,
    });
  }

  headBump(): void {
    this.play("head", { gain: CONFIG.audio.bumpVolume });
  }

  /** speed: duvarda kaybedilen hız */
  wallBump(speed: number): void {
    this.play("wall", {
      gain: CONFIG.audio.bumpVolume * clamp(speed / 6, 0.35, 1),
    });
  }

  skid(surface: Surface): void {
    this.play("skid", {
      gain: CONFIG.audio.skidVolume,
      rate: surface === "platform" ? 0.8 : 1,
    });
  }

  /* ─────────────────── Oda ve Arayüz ─────────────────── */
  /** Kapıdan geçerken hafif hava hareketi; sapma odasında ağırlaşır */
  roomEnter(): void {
    this.play("roomShift", {
      gain: CONFIG.audio.roomShiftVolume,
      rate: this.room?.role === "drift" ? 0.6 : 1,
    });
  }

  /** Oda bulmacalarının geri bildirimi (odadan gelir, yankılıdır) */
  cue(name: "step" | "fail" | "solve", rate = 1): void {
    this.play(name === "step" ? "chime" : name, {
      gain: 0.7,
      rate,
      steady: true,
    });
  }

  /** Kazan ateşi döngüsü; level 0..1 (uzaklığa göre) */
  fire(level: number): void {
    if (!this.ready()) return;
    this.blaze.gain.gain.setTargetAtTime(CONFIG.audio.ambienceVolume * 0.6 * level, this.ctx!.currentTime, 0.4);
  }

  /** Oda 6 sapma uğultusu: yalnız o kademenin döngüsü duyulur */
  anomaly(stage: number, level: number): void {
    if (!this.ready()) return;
    const now = this.ctx!.currentTime;
    this.rift.forEach((r, i) =>
      r.gain.gain.setTargetAtTime(i === stage ? CONFIG.audio.ambienceVolume * level * [0.7, 0.5, 0.35, 0.25][i] : 0, now, 0.6),
    );
  }

  /** Kör Frekans (oda 5) nabzı. gain 0..1, pan -1 (sol) .. 1 (sağ), rate perde çarpanı */
  beacon(gain: number, pan: number, rate = 1): void {
    this.play("beacon", { gain, pan, rate, steady: true, clean: true });
  }

  /** Kaynak yeni noktaya sıçrar */
  beaconFlee(pan: number, gain = 0.8): void {
    this.play("beaconFlee", { gain, pan, steady: true, clean: true });
  }

  /** Kulaklığı takma / çıkarma sesi */
  headset(on: boolean): void {
    this.play(on ? "headsetOn" : "headsetOff", { gain: 0.8, steady: true, clean: true });
  }

  /** Normal ses ile kulaklığın boğuk, baslı sesi arasında yumuşak geçiş */
  setMuffled(on: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.muffle.frequency.setTargetAtTime(on ? 900 : 20000, now, on ? 0.14 : 0.09);
    this.bass.gain.setTargetAtTime(on ? 8 : 0, now, 0.14);
  }

  /** Oda düzeneği sesleri (şalter, pano, kapak, kıvılcım) */
  device(name: "lever" | "panel" | "hatch" | "spark" | "valve" | "key" | "correct" | "wrong" | "reveal", gain: number, pan = 0): void {
    this.play(name, { gain, pan });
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

  /* ─────────────────── Etkileşim Sesleri (kodla üretilir) ─────────────────── */
  /** Kısa, tek seferlik efektler. Sinüs ve süzgeçli gürültüden oluşur. */
  action(name: "reach" | "give" | "throw" | "press" | "deny" | "cheer" | "stretch" | "splash" | "push" | "take" | "don" | "doff" | "lever" | "valve" | "pull"): void {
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
      // Tamponun rastgele bir yerinden başlar: her vuruş farklı kulağa gelir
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
      case "splash": noise(1000, 300, 0.45, 0.35); tone(300, 90, 0.2, 0.2); break;
    }
  }

  /* ─────────────────── Tırmanma, Asılma, Mekanik ─────────────────── */
  /** Zıplamadan tırmanmanın başı: eller kenara basar */
  ladder(): void {
    this.play("ladder", { gain: 0.6 });
  }

  /** Tepeye çıkış: ayakların üst yüzeye inişi */
  ladderEnd(): void {
    this.play("ladderEnd", { gain: CONFIG.audio.landVolume * 0.6 });
  }

  /** Kapı kayması ve oturması */
  mechanical(name: "doorOpen" | "doorClose" | "standDown"): void {
    const gain = name === "standDown" ? CONFIG.audio.standVolume : CONFIG.audio.bumpVolume * 0.9;
    this.play(name, { gain, steady: true });
  }

  lampTake(): void {
    this.play("lampTake", { gain: CONFIG.audio.takeVolume, steady: true });
  }

  /* ─────────────────── Çalma ─────────────────── */
  private ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  private play(
    name: SoundName,
    { gain, rate = 1, pan = 0, ui = false, steady = false, clean = false }: PlayOptions,
  ): void {
    if (!CONFIG.audio.enabled || !this.ready() || gain <= 0.001) return;
    const ctx = this.ctx!;
    const variants = this.bank.get(name)!;
    // Aynı örnek art arda çalınmaz
    let index = Math.floor(Math.random() * variants.length);
    if (variants.length > 1 && index === this.last.get(name))
      index = (index + 1) % variants.length;
    this.last.set(name, index);

    const source = ctx.createBufferSource();
    source.buffer = variants[index];
    source.playbackRate.value =
      ui || steady ? rate : rate * jitter(CONFIG.audio.variation);
    const level = ctx.createGain();
    level.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    source
      .connect(level)
      .connect(panner)
      .connect(clean ? this.clean : ui ? this.ui : this.sfx);
    source.onended = () => panner.disconnect();
    source.start();
  }
}