/**
 * Generative composer. Pure data, no WebAudio: it turns (bar index, mood,
 * intensity, seed) into note events, so it runs in Node tests and the
 * synthesiser only has to play what it is given.
 *
 * Structure: 8-bar phrases. Each phrase picks a chord progression (4 chords,
 * one per bar, played twice) and a 2-bar rhythmic motif. The melody repeats the
 * motif, landing on chord tones on strong beats, and rests every third phrase
 * so it never becomes tiring. Layers join with intensity (the farm's stage).
 */

export type Mood = 'day' | 'night' | 'rain';
export type Voice = 'pad' | 'bass' | 'arp' | 'lead' | 'bell' | 'kick' | 'shaker';

export interface NoteEvent {
  voice: Voice;
  /** Start, in beats from the bar start (4 beats per bar). */
  beat: number;
  /** Length in beats. */
  dur: number;
  /** MIDI note number (ignored by kick/shaker). */
  midi: number;
  /** Velocity 0..1. */
  vel: number;
}

export const BEATS_PER_BAR = 4;
export const PHRASE_BARS = 8;
/** Key: F major. Scale degrees as semitones above the tonic. */
export const TONIC = 65; // F4
export const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const PENTA = [0, 2, 4, 7, 9];

/** Progressions as scale degrees (0 = I). Night favours the relative minor. */
const PROGRESSIONS: Record<Mood, number[][]> = {
  day: [[0, 4, 5, 3], [0, 3, 1, 4], [5, 3, 0, 4], [0, 2, 3, 4], [3, 4, 0, 0]],
  rain: [[5, 3, 0, 4], [0, 5, 3, 4], [3, 0, 4, 5]],
  night: [[5, 3, 0, 4], [5, 1, 3, 0], [0, 5, 3, 3]],
};

export function tempo(mood: Mood): number {
  return mood === 'day' ? 92 : mood === 'rain' ? 80 : 68;
}

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Semitone offset of a scale degree (may exceed the octave). */
export function degree(d: number): number {
  const o = Math.floor(d / 7);
  return MAJOR[((d % 7) + 7) % 7] + 12 * o;
}

/** The triad on a scale degree, as semitones above the tonic. */
export function triad(root: number): number[] {
  return [degree(root), degree(root + 2), degree(root + 4)];
}

/** True when a MIDI note belongs to the key. */
export function inKey(midi: number): boolean {
  return MAJOR.includes((((midi - TONIC) % 12) + 12) % 12);
}

export function phraseOf(bar: number) {
  return Math.floor(bar / PHRASE_BARS);
}

/** The chord (scale degree) of a bar. */
export function chordOf(bar: number, mood: Mood, seed: number): number {
  const r = rng(seed * 7919 + phraseOf(bar) * 104729 + mood.length);
  const prog = PROGRESSIONS[mood][Math.floor(r() * PROGRESSIONS[mood].length)];
  return prog[bar % 4];
}

/** A 2-bar rhythm: onsets in beats (0..8) with lengths. */
function motif(r: () => number, mood: Mood): [number, number][] {
  const cells: [number, number][][] = mood === 'night'
    ? [[[0, 2]], [[0, 1.5], [1.5, 0.5]], [[0, 3]], [[1, 1], [2, 2]]]
    : [[[0, 1], [1, 0.5], [1.5, 0.5]], [[0, 1.5], [1.5, 0.5]], [[0, 0.5], [0.5, 0.5], [1, 1]], [[0, 2]], [[0.5, 0.5], [1, 1]]];
  const out: [number, number][] = [];
  for (let half = 0; half < 4; half++) {
    // the last half-bar holds a long note so the motif breathes
    if (half === 3) { out.push([6, 1.5]); break; }
    for (const [b, d] of cells[Math.floor(r() * cells.length)]) out.push([half * 2 + b, d]);
  }
  return out;
}

/**
 * Notes for one bar.
 * @param intensity 1..5, normally the farm's stage: arpeggio from 2, drums from 3, full lead from 4.
 */
export function composeBar(bar: number, mood: Mood, intensity: number, seed: number): NoteEvent[] {
  const ev: NoteEvent[] = [];
  const chord = chordOf(bar, mood, seed);
  const tri = triad(chord);
  const r = rng(seed * 31 + bar * 977 + 13);
  const pr = rng(seed * 17 + phraseOf(bar) * 389 + 5); // per-phrase decisions
  const inPhrase = bar % PHRASE_BARS;
  const night = mood === 'night';

  // pad: the triad, voiced around the tonic, held through the bar
  for (const s of tri) ev.push({ voice: 'pad', beat: 0, dur: 4, midi: TONIC - 12 + s, vel: night ? 0.5 : 0.42 });

  // bass: root (and fifth by day)
  const root = TONIC - 24 + degree(chord);
  if (night) ev.push({ voice: 'bass', beat: 0, dur: 4, midi: root, vel: 0.5 });
  else {
    ev.push({ voice: 'bass', beat: 0, dur: 1.5, midi: root, vel: 0.6 });
    ev.push({ voice: 'bass', beat: 2, dur: 1, midi: root + 7, vel: 0.45 });
    if (inPhrase % 2 === 1) ev.push({ voice: 'bass', beat: 3.5, dur: 0.5, midi: root + 12, vel: 0.35 });
  }

  // arpeggio: eighth notes through the triad, day/rain only
  if (!night && intensity >= 2) {
    const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
    const step = mood === 'rain' ? 2 : 1;
    for (let i = 0; i < 8; i += step) ev.push({ voice: 'arp', beat: i * 0.5, dur: 0.45, midi: TONIC + tri[pattern[i]], vel: i % 2 ? 0.28 : 0.38 });
  }

  // melody: rests every third phrase; at low intensity only the second half of a phrase sings
  const phrase = phraseOf(bar);
  const sings = phrase % 3 !== 2 && (intensity >= 4 || inPhrase >= 4 || night);
  if (sings) {
    const rhythm = motif(pr, mood);
    const half = inPhrase % 2;
    const voice: Voice = night ? 'bell' : 'lead';
    for (const [b, d] of rhythm) {
      if (Math.floor(b / 4) !== half) continue;
      const beat = b - half * 4;
      const strong = beat % 2 === 0;
      let semis: number;
      if (strong) semis = tri[Math.floor(r() * 3)];
      else semis = PENTA[Math.floor(r() * PENTA.length)];
      // keep the line in a singable range above the pad
      let midi = TONIC + semis + (semis < 5 ? 12 : 0);
      if (night) midi += 12;
      ev.push({ voice, beat, dur: d * 0.95, midi, vel: strong ? 0.55 : 0.42 });
    }
  }

  // drums: soft kick and swung shaker by day
  if (mood === 'day' && intensity >= 3) {
    ev.push({ voice: 'kick', beat: 0, dur: 0.25, midi: 0, vel: 0.6 }, { voice: 'kick', beat: 2, dur: 0.25, midi: 0, vel: 0.45 });
    for (let i = 0; i < 8; i++) ev.push({ voice: 'shaker', beat: i * 0.5 + (i % 2 ? 0.08 : 0), dur: 0.1, midi: 0, vel: i % 2 ? 0.35 : 0.22 });
  }
  return ev;
}

export function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** Which mood the atmosphere asks for. */
export function moodFor(night: number, rain: number): Mood {
  if (night > 0.55) return 'night';
  if (rain > 0.4) return 'rain';
  return 'day';
}
