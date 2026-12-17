/**
 * Procedural audio: every sound is synthesised with WebAudio at runtime, so
 * there are no audio files to license. Unlocked on the first user gesture
 * (browser autoplay policy). Music is a slow generative pentatonic pad.
 */
export type Sfx = 'click' | 'collect' | 'coin' | 'upgrade' | 'build' | 'hire' | 'levelUp' | 'error' | 'open' | 'close' | 'truck' | 'reward' | 'horn';

export class AudioManager {
  private ctx?: AudioContext;
  private master?: GainNode;
  private sfxGain?: GainNode;
  private musicGain?: GainNode;
  private musicTimer?: number;
  private lastPlay = new Map<Sfx, number>();
  private rainGain?: GainNode;
  private rainLevel = 0;
  sfxOn = true;
  musicOn = true;

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);
      this.setMusic(this.musicOn);
    } catch (e) {
      console.warn('[Audio] unavailable', e);
    }
  }

  setSfx(on: boolean) { this.sfxOn = on; }

  setMusic(on: boolean) {
    this.musicOn = on;
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.linearRampToValueAtTime(on ? 0.16 : 0, now + 1.5);
    if (on && !this.musicTimer) this.scheduleMusic();
    if (!on && this.musicTimer) { clearTimeout(this.musicTimer); this.musicTimer = undefined; }
  }

  /**
   * Rain ambience: a looping band-passed noise bed whose volume follows the
   * weather (0..1). Built lazily the first time it rains.
   */
  setRain(level: number) {
    const target = this.sfxOn ? level : 0;
    if (Math.abs(target - this.rainLevel) < 0.01) return;
    this.rainLevel = target;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (!this.rainGain) {
      if (target <= 0) return;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(hp).connect(lp).connect(this.rainGain).connect(this.master!);
      src.start();
    }
    this.rainGain.gain.setTargetAtTime(target * 0.09, ctx.currentTime, 0.4);
  }

  /** Pause audio while the tab is hidden. */
  suspend(hidden: boolean) {
    if (!this.ctx) return;
    if (hidden) this.ctx.suspend(); else this.ctx.resume();
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0, slideTo?: number, dest?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest ?? this.sfxGain!);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noise(dur: number, vol: number, freq = 1200, delay = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfxGain!);
    src.start(t);
  }

  play(name: Sfx) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return;
    // throttle rapid repeats (auto-production can fire many events)
    const now = performance.now();
    const minGap = name === 'coin' || name === 'collect' ? 90 : 40;
    if (now - (this.lastPlay.get(name) ?? 0) < minGap) return;
    this.lastPlay.set(name, now);
    switch (name) {
      case 'click': this.tone(660, 0.06, 'triangle', 0.15); break;
      case 'open': this.tone(520, 0.08, 'sine', 0.12); this.tone(780, 0.1, 'sine', 0.1, 0.05); break;
      case 'close': this.tone(700, 0.07, 'sine', 0.1); this.tone(480, 0.09, 'sine', 0.08, 0.05); break;
      case 'collect': this.noise(0.12, 0.25, 2500); this.tone(880, 0.12, 'triangle', 0.12, 0, 1320); break;
      case 'coin': this.tone(1318, 0.08, 'square', 0.05); this.tone(1760, 0.18, 'square', 0.05, 0.07); break;
      case 'upgrade': [523, 659, 784].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.14, i * 0.06)); break;
      case 'build': this.noise(0.25, 0.4, 300); [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.13, 0.1 + i * 0.08)); break;
      case 'hire': this.tone(587, 0.12, 'sine', 0.15); this.tone(880, 0.25, 'sine', 0.15, 0.1); break;
      case 'levelUp': [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.14, i * 0.09)); break;
      case 'reward': [784, 988, 1175].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.14, i * 0.07)); this.tone(1568, 0.4, 'triangle', 0.08, 0.22); break;
      case 'error': this.tone(220, 0.15, 'square', 0.08, 0, 160); break;
      case 'horn': this.tone(147, 0.9, 'sawtooth', 0.05, 0, 139); this.tone(220, 0.9, 'triangle', 0.05, 0, 208); break;
      case 'truck': this.tone(90, 0.5, 'sawtooth', 0.05, 0, 140); this.tone(660, 0.08, 'square', 0.04, 0.05); this.tone(660, 0.08, 'square', 0.04, 0.2); break;
    }
  }

  private scheduleMusic() {
    if (!this.ctx || !this.musicOn) return;
    // C major pentatonic, gentle plucks over a sustained root
    const scale = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3, 659.3];
    const roots = [130.8, 110.0, 146.8, 98.0];
    const root = roots[Math.floor(Math.random() * roots.length)];
    this.tone(root, 4.2, 'sine', 0.35, 0, undefined, this.musicGain);
    this.tone(root * 1.5, 4.2, 'sine', 0.15, 0, undefined, this.musicGain);
    for (let i = 0; i < 6; i++) {
      if (Math.random() < 0.3) continue;
      const f = scale[Math.floor(Math.random() * scale.length)];
      this.tone(f, 0.9, 'triangle', 0.22, i * 0.66, undefined, this.musicGain);
    }
    this.musicTimer = window.setTimeout(() => this.scheduleMusic(), 4000);
  }
}
