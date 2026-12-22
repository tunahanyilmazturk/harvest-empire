/**
 * WebAudio instruments, sound effects and the mixing graph. Everything takes a
 * BaseAudioContext, so the same code renders live and in an OfflineAudioContext
 * (used by the browser test to check level and clipping).
 *
 * Graph:
 *   music voices → musicBus → musicFilter (rain muffles) → musicDuck ─┐
 *   sfx voices   → [panner] → sfxBus ───────────────────────────────────┼→ comp → master → out
 *   ambience     → [panner] → ambBus ───────────────────────────────────┘
 *   music and sfx also send to a generated reverb that returns into comp.
 */
import { midiToHz, type NoteEvent } from './music';

export interface Graph {
  ctx: BaseAudioContext;
  master: GainNode;
  comp: DynamicsCompressorNode;
  musicBus: GainNode;
  musicFilter: BiquadFilterNode;
  musicDuck: GainNode;
  sfxBus: GainNode;
  ambBus: GainNode;
  reverb: ConvolverNode;
  musicSend: GainNode;
  sfxSend: GainNode;
  noise: AudioBuffer;
}

/** Stereo impulse response: exponentially decaying noise with a soft early part. */
function impulse(ctx: BaseAudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += ((Math.random() * 2 - 1) - lp) * 0.35; // darker tail
      d[i] = lp * Math.pow(1 - t, decay) * (i < 200 ? i / 200 : 1);
    }
  }
  return buf;
}

export function buildGraph(ctx: BaseAudioContext): Graph {
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.25;
  comp.connect(master);

  const reverb = ctx.createConvolver();
  reverb.buffer = impulse(ctx, 2.4, 3);
  const rvOut = ctx.createGain();
  rvOut.gain.value = 0.5;
  reverb.connect(rvOut).connect(comp);

  const musicDuck = ctx.createGain();
  musicDuck.connect(comp);
  const musicFilter = ctx.createBiquadFilter();
  musicFilter.type = 'lowpass';
  musicFilter.frequency.value = 16000;
  musicFilter.Q.value = 0.3;
  musicFilter.connect(musicDuck);
  const musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(musicFilter);
  const musicSend = ctx.createGain();
  musicSend.gain.value = 0.45;
  musicBus.connect(musicSend).connect(reverb);

  const sfxBus = ctx.createGain();
  sfxBus.connect(comp);
  const sfxSend = ctx.createGain();
  sfxSend.gain.value = 0.22;
  sfxBus.connect(sfxSend).connect(reverb);

  const ambBus = ctx.createGain();
  ambBus.connect(comp);

  const len = ctx.sampleRate * 2;
  const noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

  return { ctx, master, comp, musicBus, musicFilter, musicDuck, sfxBus, ambBus, reverb, musicSend, sfxSend, noise };
}

const E = 0.0001;

/** Small helpers bound to a graph. */
export class Synth {
  constructor(readonly g: Graph) {}
  get ctx() { return this.g.ctx; }

  /** A gain envelope: attack to `peak`, then exponential decay to silence at t + dur. */
  env(t: number, peak: number, attack: number, dur: number, dest: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
    g.gain.setValueAtTime(E, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, E * 2), t + attack);
    g.gain.exponentialRampToValueAtTime(E, t + Math.max(dur, attack + 0.01));
    g.connect(dest);
    return g;
  }

  osc(type: OscillatorType, hz: number, t: number, stop: number, dest: AudioNode, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    o.detune.value = detune;
    o.connect(dest);
    o.start(t);
    o.stop(stop + 0.05);
    return o;
  }

  filter(type: BiquadFilterType, hz: number, q: number, dest: AudioNode): BiquadFilterNode {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }

  noise(t: number, dur: number, dest: AudioNode, offset = Math.random() * 1.5): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.g.noise;
    s.connect(dest);
    s.start(t, offset, dur + 0.05);
    return s;
  }

  /** A node that pans to `pan` (-1..1) and feeds `dest`. */
  panned(pan: number, dest: AudioNode): AudioNode {
    if (!pan || !(this.ctx as any).createStereoPanner) return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(dest);
    return p;
  }

  // ---------------------------------------------------------------- music

  /** Plays one composed note at absolute time t; `spb` is seconds per beat. */
  note(e: NoteEvent, t: number, spb: number, dest: AudioNode) {
    const dur = e.dur * spb;
    const hz = midiToHz(e.midi);
    switch (e.voice) {
      case 'pad': {
        const g = this.ctx.createGain();
        g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
        g.gain.setValueAtTime(E, t);
        g.gain.linearRampToValueAtTime(0.035 * e.vel, t + Math.min(0.6, dur * 0.4));
        g.gain.setValueAtTime(0.035 * e.vel, t + dur);
        g.gain.linearRampToValueAtTime(0, t + dur + 0.9);
        g.connect(dest);
        const f = this.filter('lowpass', 1200, 0.4, g);
        this.osc('sawtooth', hz, t, t + dur + 0.9, f, -7);
        this.osc('sawtooth', hz, t, t + dur + 0.9, f, 7);
        break;
      }
      case 'bass': {
        const g = this.env(t, 0.2 * e.vel, 0.012, dur + 0.25, dest);
        const f = this.filter('lowpass', 520, 0.7, g);
        this.osc('triangle', hz, t, t + dur + 0.25, f);
        this.osc('sine', hz / 2, t, t + dur + 0.25, f);
        break;
      }
      case 'arp': {
        const g = this.env(t, 0.075 * e.vel, 0.004, Math.min(0.7, dur * 2.2), dest);
        const f = this.filter('lowpass', 900, 1.2, g);
        f.frequency.setValueAtTime(3400, t);
        f.frequency.exponentialRampToValueAtTime(700, t + 0.25);
        this.osc('triangle', hz, t, t + 0.75, f);
        this.osc('square', hz * 2, t, t + 0.12, this.env(t, 0.012 * e.vel, 0.002, 0.1, f));
        break;
      }
      case 'lead': {
        // round ocarina-like voice with delayed vibrato
        const g = this.env(t, 0.1 * e.vel, 0.03, dur + 0.35, dest);
        const o = this.osc('sine', hz, t, t + dur + 0.35, g);
        this.osc('triangle', hz * 2, t, t + dur + 0.35, this.env(t, 0.025 * e.vel, 0.02, dur * 0.8 + 0.1, dest));
        if (dur > 0.35) {
          const lfo = this.osc('sine', 5.2, t, t + dur + 0.35, this.ctx.createGain());
          const depth = this.ctx.createGain();
          depth.gain.setValueAtTime(0, t);
          depth.gain.linearRampToValueAtTime(hz * 0.006, t + 0.3);
          lfo.disconnect();
          lfo.connect(depth).connect(o.frequency);
        }
        break;
      }
      case 'bell': {
        this.osc('sine', hz, t, t + 2.6, this.env(t, 0.08 * e.vel, 0.004, 2.6, dest));
        this.osc('sine', hz * 2.76, t, t + 0.9, this.env(t, 0.025 * e.vel, 0.002, 0.9, dest));
        this.osc('sine', hz * 5.4, t, t + 0.35, this.env(t, 0.01 * e.vel, 0.002, 0.35, dest));
        break;
      }
      case 'kick': {
        const g = this.env(t, 0.32 * e.vel, 0.003, 0.28, dest);
        const o = this.osc('sine', 130, t, t + 0.3, g);
        o.frequency.exponentialRampToValueAtTime(46, t + 0.16);
        break;
      }
      case 'shaker': {
        const g = this.env(t, 0.05 * e.vel, 0.004, 0.07, dest);
        this.noise(t, 0.08, this.filter('highpass', 6500, 0.7, g));
        break;
      }
    }
  }

  // ---------------------------------------------------------------- sound effects

  /** Soft plucked tone used by many effects. */
  pluck(t: number, hz: number, vol: number, len: number, dest: AudioNode) {
    const g = this.env(t, vol, 0.004, len, dest);
    const f = this.filter('lowpass', 1200, 1, g);
    f.frequency.setValueAtTime(5000, t);
    f.frequency.exponentialRampToValueAtTime(1000, t + len * 0.6);
    this.osc('triangle', hz, t, t + len, f);
    this.osc('sine', hz * 2, t, t + len * 0.5, this.env(t, vol * 0.3, 0.003, len * 0.5, dest));
  }

  chime(t: number, hz: number, vol: number, dest: AudioNode) {
    this.osc('sine', hz, t, t + 0.9, this.env(t, vol, 0.003, 0.9, dest));
    this.osc('sine', hz * 2.01, t, t + 0.4, this.env(t, vol * 0.35, 0.002, 0.4, dest));
    this.osc('sine', hz * 3.98, t, t + 0.18, this.env(t, vol * 0.12, 0.002, 0.18, dest));
  }

  whoosh(t: number, from: number, to: number, dur: number, vol: number, dest: AudioNode) {
    const g = this.ctx.createGain();
    g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
    g.gain.setValueAtTime(E, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.35);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(dest);
    const f = this.filter('bandpass', from, 1.4, g);
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    this.noise(t, dur, f);
  }

  thud(t: number, vol: number, dest: AudioNode) {
    const g = this.env(t, vol, 0.002, 0.16, dest);
    const o = this.osc('sine', 170, t, t + 0.18, g);
    o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
    this.noise(t, 0.06, this.filter('bandpass', 900, 1, this.env(t, vol * 0.6, 0.002, 0.06, dest)));
  }

  brass(t: number, hz: number, dur: number, vol: number, dest: AudioNode) {
    const g = this.ctx.createGain();
    g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
    g.gain.setValueAtTime(E, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.05);
    g.gain.setTargetAtTime(vol * 0.7, t + 0.05, 0.1);
    g.gain.setTargetAtTime(0, t + dur, 0.08);
    g.connect(dest);
    const f = this.filter('lowpass', 600, 2, g);
    f.frequency.setValueAtTime(500, t);
    f.frequency.linearRampToValueAtTime(2600, t + 0.06);
    f.frequency.setTargetAtTime(1300, t + 0.06, 0.15);
    this.osc('sawtooth', hz, t, t + dur + 0.5, f, -5);
    this.osc('sawtooth', hz, t, t + dur + 0.5, f, 5);
  }

  // ---------------------------------------------------------------- ambience one-shots

  birdChirp(t: number, vol: number, dest: AudioNode) {
    const n = 2 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 1800;
    const gap = 0.07 + Math.random() * 0.06;
    for (let i = 0; i < n; i++) {
      const s = t + i * gap * (1 + Math.random() * 0.4);
      const g = this.env(s, vol * (0.7 + Math.random() * 0.3), 0.006, 0.07, dest);
      const o = this.osc('sine', base * (1 + Math.random() * 0.15), s, s + 0.08, g);
      o.frequency.exponentialRampToValueAtTime(base * (Math.random() < 0.5 ? 1.35 : 0.75), s + 0.06);
    }
  }

  cricket(t: number, vol: number, dest: AudioNode) {
    const hz = 4300 + Math.random() * 500;
    const pulses = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pulses; i++) {
      const s = t + i * 0.045;
      this.osc('sine', hz, s, s + 0.03, this.env(s, vol, 0.004, 0.03, dest));
    }
  }

  moo(t: number, vol: number, dest: AudioNode) {
    const dur = 1.1 + Math.random() * 0.4;
    const g = this.ctx.createGain();
    g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
    g.gain.setValueAtTime(E, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.25);
    g.gain.setValueAtTime(vol, t + dur - 0.35);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(dest);
    const f1 = this.filter('bandpass', 650, 3, g), f2 = this.filter('bandpass', 1050, 4, g);
    const p = 105 + Math.random() * 20;
    for (const f of [f1, f2]) {
      const o = this.osc('sawtooth', p, t, t + dur, f);
      o.frequency.linearRampToValueAtTime(p * 1.12, t + 0.3);
      o.frequency.linearRampToValueAtTime(p * 0.85, t + dur);
    }
  }

  baa(t: number, vol: number, dest: AudioNode) {
    const dur = 0.6 + Math.random() * 0.25;
    const g = this.env(t, vol, 0.05, dur, dest);
    const f1 = this.filter('bandpass', 900, 3, g), f2 = this.filter('bandpass', 2300, 5, g);
    const p = 280 + Math.random() * 60;
    const lfo = this.osc('sine', 7, t, t + dur, this.ctx.createGain());
    lfo.disconnect();
    const depth = this.ctx.createGain();
    depth.gain.value = p * 0.05;
    lfo.connect(depth);
    for (const f of [f1, f2]) depth.connect(this.osc('sawtooth', p, t, t + dur, f).frequency);
  }

  buzz(t: number, vol: number, dest: AudioNode) {
    const dur = 1.2 + Math.random();
    const g = this.ctx.createGain();
    g.gain.value = E; // silent until t: a source starting a sample early would click at full gain
    g.gain.setValueAtTime(E, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.3);
    g.gain.linearRampToValueAtTime(vol * 0.4, t + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(dest);
    const f = this.filter('bandpass', 700, 2, g);
    const p = 210 + Math.random() * 40;
    this.osc('sawtooth', p, t, t + dur, f);
    const o = this.osc('sawtooth', p * 1.01, t, t + dur, f);
    o.frequency.linearRampToValueAtTime(p * 1.08, t + dur);
  }

  gull(t: number, vol: number, dest: AudioNode) {
    const calls = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < calls; i++) {
      const s = t + i * 0.28;
      const g = this.env(s, vol, 0.02, 0.22, dest);
      const f = this.filter('bandpass', 1600, 2, g);
      const o = this.osc('triangle', 1500, s, s + 0.24, f);
      o.frequency.linearRampToValueAtTime(1900, s + 0.05);
      o.frequency.exponentialRampToValueAtTime(1100, s + 0.22);
    }
  }

  /** A distant storm: a dull crack, then a long roll that comes and goes. */
  thunder(t: number, vol: number, dest: AudioNode) {
    const dur = 3.4 + Math.random() * 1.6, g = this.ctx.createGain();
    g.gain.value = E;
    g.gain.setValueAtTime(E, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.12);
    for (let s = 0.45; s < dur - 0.5; s += 0.35 + Math.random() * 0.35) g.gain.linearRampToValueAtTime(vol * (1 - s / dur) * (0.35 + Math.random() * 0.65), t + s);
    g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(dest);
    const f = this.filter('lowpass', 420, 0.6, g);
    f.frequency.setValueAtTime(420, t);
    f.frequency.exponentialRampToValueAtTime(90, t + dur * 0.7);
    const src = this.ctx.createBufferSource();
    src.buffer = this.g.noise; src.loop = true;
    src.connect(f); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  /** One raindrop on a leaf or a roof. */
  drip(t: number, vol: number, dest: AudioNode) {
    const hz = 1500 + Math.random() * 3200;
    this.noise(t, 0.02, this.filter('bandpass', hz, 3, this.env(t, vol, 0.001, 0.02, dest)));
  }

  /** A looping noise bed through a chain of filters; returns its gain. */
  bed(chain: [BiquadFilterType, number, number][], dest: AudioNode): { gain: GainNode; filters: BiquadFilterNode[] } {
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(dest);
    let node: AudioNode = gain;
    const filters: BiquadFilterNode[] = [];
    for (let i = chain.length - 1; i >= 0; i--) {
      const f = this.filter(chain[i][0], chain[i][1], chain[i][2], node);
      filters.unshift(f);
      node = f;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = this.g.noise;
    src.loop = true;
    src.connect(node);
    src.start(0, Math.random() * 1.5);
    return { gain, filters };
  }
}
