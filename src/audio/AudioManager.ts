/**
 * Procedural audio: every sound is synthesised with WebAudio at runtime, so
 * there are no audio files to license. Unlocked on the first user gesture
 * (browser autoplay policy).
 *
 * - Music: `music.ts` composes bars (chords, motif melody, layers by stage,
 *   day/night/rain moods); a look-ahead scheduler plays them sample-accurately.
 * - Ambience: wind, river, rain beds and bird/cricket/animal one-shots, mixed
 *   by `ambience.ts` from where the camera looks.
 * - Buildings: `workshop.ts` picks the nearest few working buildings and plays
 *   short phrases of their voices; a tap plays the building's voice as an effect.
 * - Effects: panned, with a reverb send; repeated coins and held upgrades rise
 *   in pitch along the scale; big moments duck the music.
 */
import { BEATS_PER_BAR, PHRASE_BARS, TONIC, composeBar, degree, midiToHz, moodFor, tempo, type Mood } from './music';
import { ambienceMix, type AmbienceSource, type Listener } from './ambience';
import { MAX_VOICES, REPEAT, VOICE_OF, playVoice, workshopMix, type Voice, type WorkSource } from './workshop';
import { Synth, buildGraph, type Graph } from './synth';

export type Sfx = 'click' | 'collect' | 'coin' | 'upgrade' | 'build' | 'hire' | 'levelUp' | 'fanfare' | 'error' | 'open' | 'close' | 'truck' | 'reward' | 'horn' | 'whistle';

export interface Volumes { music: number; sfx: number; ambience: number }

export interface AudioFrame {
  night: number;
  rain: number;
  /** Lightning so far; a new one is answered by thunder. */
  strikes: number;
  listener: Listener;
  sources: AmbienceSource[];
  /** Buildings with their machines running. */
  working: WorkSource[];
  /** Stereo position (-1..1) of a world point on screen. */
  panOf: (x: number, z: number) => number;
  /** 1..5: more musical layers as the farm grows. */
  stage: number;
}

const LOOKAHEAD = 0.7;
/** Peak loudness of building voices: at work, and on a tap. */
const WORK_VOL = 0.03, TAP_VOL = 0.045;
const PENTA_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export class AudioManager {
  private ctx?: AudioContext;
  private g?: Graph;
  private s?: Synth;
  private lastPlay = new Map<Sfx, number>();
  private bar = 0;
  private nextBarAt = 0;
  private seed = Math.floor(Math.random() * 1e6);
  private mood: Mood = 'day';
  private wantMood: Mood = 'day';
  private intensity = 1;
  private combo = { coin: 0, coinAt: 0, up: 0, upAt: 0 };
  private beds?: { wind: ReturnType<Synth['bed']>; river: ReturnType<Synth['bed']>; babble: ReturnType<Synth['bed']>; rain: ReturnType<Synth['bed']> };
  private ambT = { bird: 1.5, cricket: 0, cow: 4, sheep: 3, bee: 2, gull: 3, wind: 0, babble: 0, drip: 0 };
  private strikes = -1;
  /** When each working building may play its next phrase (audio clock). */
  private workAt = new Map<string, number>();
  sfxOn = true;
  musicOn = true;
  volumes: Volumes = { music: 0.7, sfx: 0.8, ambience: 0.6 };

  get context() { return this.ctx; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctx();
      this.g = buildGraph(this.ctx);
      this.s = new Synth(this.g);
      this.beds = makeBeds(this.s, this.g);
      this.applyLevels(0.01);
      // the score fades in instead of starting abruptly on the first tap
      this.g.musicBus.gain.cancelScheduledValues(this.ctx.currentTime);
      this.g.musicBus.gain.setTargetAtTime(this.musicOn ? 0.9 * this.volumes.music ** 2 : 0, this.ctx.currentTime + 0.3, 1.2);
      window.setInterval(() => this.schedule(), 120);
    } catch (e) {
      console.warn('[Audio] unavailable', e);
    }
  }

  setSfx(on: boolean) { this.sfxOn = on; this.applyLevels(); }
  setMusic(on: boolean) {
    if (on && !this.musicOn && this.ctx) this.nextBarAt = 0; // restart cleanly on the next tick
    this.musicOn = on;
    this.applyLevels();
  }
  setVolumes(v: Partial<Volumes>) { Object.assign(this.volumes, v); this.applyLevels(); }

  /** Perceptual curve: a slider at 50% sounds about half as loud. */
  private applyLevels(tc = 0.25) {
    const g = this.g, ctx = this.ctx;
    if (!g || !ctx) return;
    const now = ctx.currentTime;
    const curve = (v: number) => v * v;
    g.musicBus.gain.setTargetAtTime(this.musicOn ? 0.9 * curve(this.volumes.music) : 0, now, tc * 3);
    g.sfxBus.gain.setTargetAtTime(this.sfxOn ? 1.1 * curve(this.volumes.sfx) : 0, now, tc);
    g.ambBus.gain.setTargetAtTime(1.2 * curve(this.volumes.ambience), now, tc * 2);
  }

  /** Pause audio while the tab is hidden. */
  suspend(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend(); else this.ctx.resume();
  }

  /** Lowers the music for a moment so a big effect stands out. */
  private duck(amount: number, hold: number) {
    const g = this.g!, t = this.ctx!.currentTime;
    g.musicDuck.gain.cancelScheduledValues(t);
    g.musicDuck.gain.setTargetAtTime(1 - amount, t, 0.05);
    g.musicDuck.gain.setTargetAtTime(1, t + hold, 0.6);
  }

  // ---------------------------------------------------------------- music scheduler

  private schedule() {
    const ctx = this.ctx, s = this.s, g = this.g;
    if (!ctx || !s || !g || ctx.state !== 'running') return;
    if (!this.musicOn) return;
    if (this.nextBarAt < ctx.currentTime) this.nextBarAt = ctx.currentTime + 0.15;
    while (this.nextBarAt < ctx.currentTime + LOOKAHEAD) {
      // the mood (and tempo) may only change at a phrase boundary
      if (this.bar % PHRASE_BARS === 0) this.mood = this.wantMood;
      const spb = 60 / tempo(this.mood);
      for (const e of composeBar(this.bar, this.mood, this.intensity, this.seed)) s.note(e, this.nextBarAt + e.beat * spb, spb, g.musicBus);
      this.nextBarAt += BEATS_PER_BAR * spb;
      this.bar++;
    }
  }

  // ---------------------------------------------------------------- per frame

  update(dt: number, f: AudioFrame) {
    const ctx = this.ctx, g = this.g, s = this.s, beds = this.beds;
    this.wantMood = moodFor(f.night, f.rain);
    this.intensity = f.stage;
    if (!ctx || !g || !s || !beds || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // rain muffles the music a little
    g.musicFilter.frequency.setTargetAtTime(16000 - 13000 * Math.min(1, f.rain), now, 1);

    const m = ambienceMix(f.listener, f.sources);
    const amb = this.volumes.ambience > 0.001;
    const T = this.ambT;
    // slow random drift so the beds never sound like a loop
    if ((T.wind -= dt) < 0) {
      T.wind = 1.5 + Math.random() * 2.5;
      beds.wind.filters[0].frequency.setTargetAtTime(260 + Math.random() * 520, now, 1.2);
      beds.wind.gain.gain.setTargetAtTime(m.wind * (0.05 + Math.random() * 0.035), now, 1.2);
    }
    if ((T.babble -= dt) < 0) {
      T.babble = 0.08 + Math.random() * 0.14;
      beds.babble.filters[0].frequency.setTargetAtTime(1400 + Math.random() * 1800, now, 0.05);
      beds.babble.gain.gain.setTargetAtTime(m.river * (0.006 + Math.random() * 0.016), now, 0.04);
    }
    beds.river.gain.gain.setTargetAtTime(m.river * 0.05, now, 0.5);
    beds.rain.gain.gain.setTargetAtTime(Math.min(1, f.rain) * 0.1, now, 0.6);
    if (!amb) { this.strikes = f.strikes; return; }

    const t = now + 0.05;
    const dest = (pan: number) => s.panned(pan, g.ambBus);
    if (this.strikes >= 0 && f.strikes > this.strikes) s.thunder(t + 1.2 + Math.random() * 1.8, 0.2, dest(Math.random() - 0.5));
    this.strikes = f.strikes;
    const near = 1 - Math.min(1, f.listener.distance / 115);
    if (f.rain > 0.1 && (T.drip -= dt) < 0) {
      T.drip = (0.04 + Math.random() * 0.12) / f.rain;
      s.drip(t + Math.random() * 0.04, (0.012 + 0.03 * near) * f.rain, dest(Math.random() * 1.6 - 0.8));
    }
    if (m.birds > 0.02 && (T.bird -= dt) < 0) {
      T.bird = (1.2 + Math.random() * 4) / (0.4 + m.birds);
      s.birdChirp(t, 0.03 * m.birds, dest(Math.random() * 1.4 - 0.7));
    }
    if (m.crickets > 0.02 && (T.cricket -= dt) < 0) {
      T.cricket = 0.12 + Math.random() * 0.5;
      s.cricket(t, 0.012 * m.crickets, dest(Math.random() * 1.6 - 0.8));
    }
    const critter = (k: 'cow' | 'sheep' | 'bee' | 'gull', every: [number, number], play: (t: number, v: number, d: AudioNode) => void, vol: number) => {
      const lv = m.critters[k], src = m.nearest[k];
      if (lv < 0.03 || !src) return;
      if ((T[k] -= dt) > 0) return;
      T[k] = every[0] + Math.random() * (every[1] - every[0]);
      play(t, vol * lv, dest(f.panOf(src.x, src.z)));
    };
    critter('cow', [7, 16], (a, b, c) => s.moo(a, b, c), 0.07);
    critter('sheep', [5, 12], (a, b, c) => s.baa(a, b, c), 0.05);
    critter('bee', [2.5, 5], (a, b, c) => s.buzz(a, b, c), 0.035);
    critter('gull', [6, 14], (a, b, c) => s.gull(a, b, c), 0.03);

    const mix = workshopMix(f.listener, f.working);
    for (const [i, w] of mix.entries()) {
      const at = this.workAt.get(w.source.id);
      // the first phrase waits a moment, so buildings coming into view do not start in chorus
      if (at === undefined) { this.workAt.set(w.source.id, now + 0.2 + i * 0.5 + Math.random() * 0.6); continue; }
      if (now < at) continue;
      const [a, b] = REPEAT[w.voice]!;
      this.workAt.set(w.source.id, now + a + Math.random() * (b - a));
      playVoice(s, w.voice, t, WORK_VOL * w.level, dest(f.panOf(w.source.x, w.source.z)));
    }
    if (this.workAt.size > MAX_VOICES * 4) for (const [id, at] of this.workAt) if (now > at + 6) this.workAt.delete(id);
  }

  // ---------------------------------------------------------------- effects

  play(name: Sfx, pan = 0) {
    if (!this.ctx || !this.s || !this.sfxOn || this.ctx.state !== 'running') return;
    // throttle rapid repeats (auto-production can fire many events)
    const nowMs = performance.now();
    const minGap = name === 'coin' || name === 'collect' ? 90 : 40;
    if (nowMs - (this.lastPlay.get(name) ?? 0) < minGap) return;
    this.lastPlay.set(name, nowMs);
    playSfx(this.s, name, this.ctx.currentTime + 0.01, this.s.panned(pan, this.g!.sfxBus), this.step(name, nowMs));
    if (name === 'levelUp' || name === 'reward') this.duck(0.45, 0.9);
    if (name === 'fanfare') this.duck(0.75, 1.8);
    if (name === 'horn') this.duck(0.3, 1.2);
    if (name === 'whistle') this.duck(0.25, 1.4);
  }

  /** The voice of a tapped building. */
  playBuilding(id: string, pan = 0) {
    const voice = VOICE_OF[id];
    if (!voice || !this.ctx || !this.s || !this.sfxOn || this.ctx.state !== 'running') return;
    playVoice(this.s, voice, this.ctx.currentTime + 0.06, TAP_VOL, this.s.panned(pan, this.g!.sfxBus));
  }

  /** Renders one phrase of a building voice offline and measures it (level check). */
  async measureVoice(voice: Voice): Promise<{ peak: number; rms: number }> {
    const ctx = new OfflineAudioContext(1, 22050 * 2.5, 22050);
    const g = buildGraph(ctx);
    playVoice(new Synth(g), voice, 0.05, WORK_VOL, g.ambBus);
    const d = (await ctx.startRendering()).getChannelData(0);
    let peak = 0, sum = 0;
    for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
    return { peak, rms: Math.sqrt(sum / d.length) };
  }

  /** Pitch step for repeated effects: coins and held upgrades climb the scale, then reset after a pause. */
  private step(name: Sfx, ms: number): number {
    const c = this.combo;
    if (name === 'coin') { c.coin = ms - c.coinAt < 1400 ? Math.min(c.coin + 1, PENTA_STEPS.length - 1) : 0; c.coinAt = ms; return PENTA_STEPS[c.coin]; }
    if (name === 'upgrade') { c.up = ms - c.upAt < 900 ? Math.min(c.up + 1, PENTA_STEPS.length - 1) : 0; c.upAt = ms; return PENTA_STEPS[c.up]; }
    return 0;
  }

  /** Renders the score alone offline (for listening tests and the level check). */
  async renderMusic(mood: Mood, seconds: number, stage = 5, rate = 22050): Promise<AudioBuffer> {
    const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
    const g = buildGraph(ctx);
    const s = new Synth(g);
    g.musicBus.gain.value = 0.9 * 0.7 * 0.7;
    let t = 0.05, bar = 0;
    while (t < seconds) {
      const spb = 60 / tempo(mood);
      for (const e of composeBar(bar++, mood, stage, 7)) s.note(e, t + e.beat * spb, spb, g.musicBus);
      t += BEATS_PER_BAR * spb;
    }
    return ctx.startRendering();
  }

  /**
   * Renders a few seconds of music, effects and ambience offline and reports
   * the levels. Used by the browser test to catch silence and clipping.
   */
  async selfTest(seconds = 8): Promise<{ peak: number; rms: number; clipped: number }> {
    const rate = 22050;
    const ctx = new OfflineAudioContext(2, Math.floor(rate * seconds), rate);
    const g = buildGraph(ctx);
    const s = new Synth(g);
    g.musicBus.gain.value = 0.9 * 0.7 * 0.7;
    g.sfxBus.gain.value = 1.1 * 0.8 * 0.8;
    g.ambBus.gain.value = 1.2 * 0.6 * 0.6;
    const beds = makeBeds(s, g);
    beds.wind.gain.gain.value = 0.06; beds.river.gain.gain.value = 0.05; beds.rain.gain.gain.value = 0.1;
    let t = 0.05, bar = 0;
    while (t < seconds) {
      const spb = 60 / tempo('day');
      for (const e of composeBar(bar++, 'day', 5, 7)) s.note(e, t + e.beat * spb, spb, g.musicBus);
      t += BEATS_PER_BAR * spb;
    }
    const all: Sfx[] = ['click', 'collect', 'coin', 'coin', 'coin', 'upgrade', 'build', 'hire', 'levelUp', 'fanfare', 'error', 'open', 'close', 'truck', 'reward', 'horn', 'whistle'];
    all.forEach((n, i) => playSfx(s, n, 0.3 + i * (seconds - 1.5) / all.length, g.sfxBus, n === 'coin' ? i * 2 : 0));
    s.moo(1, 0.07, g.ambBus); s.baa(2, 0.05, g.ambBus); s.birdChirp(3, 0.03, g.ambBus); s.buzz(4, 0.035, g.ambBus); s.gull(5, 0.03, g.ambBus); s.cricket(6, 0.012, g.ambBus); s.thunder(1.5, 0.2, g.ambBus); for (let i = 0; i < 40; i++) s.drip(0.5 + i * 0.1, 0.03, g.ambBus);
    (Object.keys(REPEAT) as Voice[]).forEach((v, i) => playVoice(s, v, 0.4 + i * 0.4, WORK_VOL, g.ambBus));
    const buf = await ctx.startRendering();
    let peak = 0, sum = 0, clipped = 0, n = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; if (a >= 0.999) clipped++; sum += d[i] * d[i]; n++; }
    }
    return { peak, rms: Math.sqrt(sum / n), clipped };
  }
}

function makeBeds(s: Synth, g: Graph) {
  return {
    wind: s.bed([['bandpass', 420, 0.8], ['lowpass', 1400, 0.5]], g.ambBus),
    river: s.bed([['lowpass', 1300, 0.5], ['highpass', 180, 0.5]], g.ambBus),
    babble: s.bed([['bandpass', 2200, 6]], g.ambBus),
    rain: s.bed([['highpass', 900, 0.5], ['lowpass', 5200, 0.5]], g.ambBus),
  };
}

/** Effect recipes. Notes come from the music's key so effects sit with the score. */
function playSfx(s: Synth, name: Sfx, t: number, out: AudioNode, step: number) {
  const k = (semis: number) => midiToHz(TONIC + semis);
  const jitter = 1 + (Math.random() - 0.5) * 0.03;
  switch (name) {
    case 'click':
      s.pluck(t, k(19) * jitter, 0.07, 0.07, out);
      break;
    case 'open':
      s.whoosh(t, 700, 2400, 0.16, 0.05, out);
      s.pluck(t, k(12), 0.06, 0.12, out); s.pluck(t + 0.05, k(19), 0.05, 0.16, out);
      break;
    case 'close':
      s.whoosh(t, 2200, 700, 0.14, 0.04, out);
      s.pluck(t, k(19), 0.05, 0.1, out); s.pluck(t + 0.05, k(12), 0.045, 0.14, out);
      break;
    case 'collect':
      s.whoosh(t, 900, 3200, 0.18, 0.08, out);
      [0, 4, 7].forEach((d, i) => s.pluck(t + 0.03 + i * 0.045, k(12 + degree(d)) * jitter, 0.08, 0.22, out));
      break;
    case 'coin':
      s.chime(t, k(24 + step), 0.06, out);
      s.chime(t + 0.06, k(31 + step), 0.05, out);
      break;
    case 'upgrade':
      [0, 2, 4].forEach((d, i) => s.pluck(t + i * 0.05, k(degree(d) + step), 0.1, 0.25, out));
      s.chime(t + 0.15, k(24 + step), 0.03, out);
      break;
    case 'build':
      [0, 0.16, 0.32].forEach((d) => s.thud(t + d, 0.22, out));
      [0, 4, 7, 12].forEach((d, i) => s.pluck(t + 0.5 + i * 0.07, k(degree(d)), 0.1, 0.4, out));
      break;
    case 'hire': {
      // a friendly two-note whistle
      const g = s.env(t, 0.06, 0.03, 0.5, out);
      const o = s.osc('sine', k(19), t, t + 0.5, g);
      o.frequency.setValueAtTime(k(19), t + 0.16);
      o.frequency.exponentialRampToValueAtTime(k(24), t + 0.22);
      s.chime(t + 0.22, k(36), 0.02, out);
      break;
    }
    case 'levelUp':
      [0, 2, 4, 7, 9, 11].forEach((d, i) => s.pluck(t + i * 0.07, k(degree(d)), 0.09, 0.4, out));
      s.chime(t + 0.45, k(36), 0.04, out);
      break;
    case 'fanfare':
      // I – IV – V – I on two "brass" voices
      [[0, 4], [3, 5], [4, 6], [0, 7]].forEach(([a, b], i) => {
        const at = t + i * 0.28, len = i === 3 ? 1.1 : 0.24;
        s.brass(at, k(degree(a) - 12), len, 0.05, out);
        s.brass(at, k(degree(b) - 12), len, 0.04, out);
      });
      s.chime(t + 0.84, k(36), 0.05, out);
      break;
    case 'reward':
      [0, 4, 7].forEach((d, i) => s.chime(t + i * 0.08, k(12 + degree(d)), 0.05, out));
      s.whoosh(t + 0.2, 3000, 8000, 0.5, 0.025, out);
      break;
    case 'error': {
      // soft wooden "bonk", not a buzzer
      for (const [d, hz] of [[0, 220], [0.11, 175]] as const) {
        const g = s.env(t + d, 0.09, 0.004, 0.14, out);
        const o = s.osc('triangle', hz, t + d, t + d + 0.15, s.filter('lowpass', 900, 1, g));
        o.frequency.exponentialRampToValueAtTime(hz * 0.8, t + d + 0.12);
      }
      break;
    }
    case 'horn': {
      // distant ship horn: two detuned low saws, slow swell, lots of room
      for (const hz of [98, 123.5]) {
        const g = s.ctx.createGain();
        g.gain.value = 0.0001; // silent until t: a source starting a sample early would click at full gain
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.25);
        g.gain.setValueAtTime(0.045, t + 1);
        g.gain.linearRampToValueAtTime(0, t + 1.5);
        g.connect(out);
        s.osc('sawtooth', hz, t, t + 1.5, s.filter('lowpass', 520, 1.5, g), 6);
      }
      break;
    }
    case 'whistle': {
      // diesel locomotive horn: a three-note chord, a short blast then a long one
      for (const [start, len] of [[0, 0.35], [0.5, 0.9]] as const) {
        for (const hz of [277, 349, 415]) {
          const g = s.ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + start);
          g.gain.linearRampToValueAtTime(0.022, t + start + 0.06);
          g.gain.setValueAtTime(0.022, t + start + len - 0.08);
          g.gain.linearRampToValueAtTime(0, t + start + len);
          g.connect(out);
          s.osc('sawtooth', hz, t + start, t + start + len, s.filter('lowpass', 1500, 1.2, g), 4);
        }
      }
      break;
    }
    case 'truck': {
      // engine turns over, then two short honks
      const g = s.ctx.createGain();
      g.gain.value = 0.0001; // silent until t: a source starting a sample early would click at full gain
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.1);
      g.gain.linearRampToValueAtTime(0, t + 0.75);
      g.connect(out);
      const f = s.filter('lowpass', 380, 2, g);
      const o = s.osc('sawtooth', 55, t, t + 0.75, f);
      o.frequency.linearRampToValueAtTime(92, t + 0.45);
      const trem = s.osc('sine', 16, t, t + 0.75, s.ctx.createGain());
      trem.disconnect();
      const depth = s.ctx.createGain(); depth.gain.value = 0.03;
      trem.connect(depth).connect(g.gain);
      for (const d of [0.35, 0.55]) {
        const hg = s.env(t + d, 0.035, 0.01, 0.13, out);
        const hf = s.filter('lowpass', 1500, 1, hg);
        s.osc('square', 392, t + d, t + d + 0.13, hf); s.osc('square', 494, t + d, t + d + 0.13, hf);
      }
      break;
    }
  }
}
