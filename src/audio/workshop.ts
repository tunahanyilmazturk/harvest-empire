/**
 * Building voices (v0.45): what each building sounds like while it works and
 * when it is tapped. `workshopMix` is a pure function (tested in Node) that
 * picks the few voices heard from where the camera looks; `playVoice` is the
 * recipe of one short phrase of a voice.
 */
import type { Listener } from './ambience';
import type { Synth } from './synth';

export type Voice =
  | 'millstone' | 'oven' | 'kitchen' | 'loom' | 'wheel' | 'press' | 'boiler' | 'bubbles' | 'bottles' | 'chisel' | 'harvest' | 'leaves' | 'splash' | 'duck'
  | 'cow' | 'sheep' | 'bee' | 'gull' | 'crates' | 'door' | 'till' | 'engine' | 'rails';

export const VOICE_OF: Record<string, Voice> = {
  wheat_field: 'harvest', beet_field: 'harvest', sunflower_field: 'harvest', salt_works: 'harvest',
  orchard: 'leaves', olive_grove: 'leaves', chestnut_grove: 'leaves', tea_garden: 'leaves', greenhouse: 'leaves',
  mill: 'millstone', rice_mill: 'millstone',
  bakery: 'oven', smokehouse: 'oven', seed_roastery: 'oven',
  patisserie: 'kitchen', chestnut_confectioner: 'kitchen', noodle_house: 'kitchen', breakfast_house: 'kitchen', ice_cream_parlor: 'kitchen',
  textile: 'loom', spinning_mill: 'wheel', pottery_workshop: 'wheel',
  juicer: 'press', oil_press: 'press', cannery: 'press',
  sugar_mill: 'boiler', tea_factory: 'boiler',
  creamery: 'bubbles', pekmez_house: 'bubbles', mineral_water_plant: 'bottles', marble_workshop: 'chisel',
  fishing_pier: 'splash', trout_farm: 'splash', duck_farm: 'duck',
  cow_barn: 'cow', sheep_farm: 'sheep', apiary: 'bee', port: 'gull',
  silo: 'crates', warehouse: 'crates', farmhouse: 'door', market: 'till', truck_depot: 'engine', rail_station: 'rails',
};

/** Heard only on a tap: `ambience.ts` already plays the animals, and the rest have no work of their own to hear. */
const TAP_ONLY = new Set<Voice>(['cow', 'sheep', 'bee', 'gull', 'crates', 'door', 'till', 'engine', 'rails']);

/** Seconds from one phrase to the next while the building works. */
export const REPEAT: Partial<Record<Voice, [number, number]>> = {
  millstone: [2, 2.3], oven: [2.5, 5], kitchen: [2.5, 5.5], loom: [2, 3], wheel: [2, 2.6], press: [2.8, 4], boiler: [2.4, 3.6],
  bubbles: [1.8, 3.4], bottles: [2.4, 4.5], chisel: [2, 4], harvest: [2, 3.6], leaves: [3, 6], splash: [3.5, 8], duck: [4, 9],
};

export interface WorkSource { id: string; x: number; z: number }
export interface WorkLevel { source: WorkSource; voice: Voice; level: number }

/** Voices heard at once; more would turn into noise. */
export const MAX_VOICES = 3;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The loudest working buildings near the view, one per voice, at most MAX_VOICES. */
export function workshopMix(l: Listener, working: WorkSource[]): WorkLevel[] {
  const near = clamp01((115 - l.distance) / 101);
  const reach = 13 + (1 - near) * 14;
  const calm = (1 - 0.35 * clamp01(l.night)) * (1 - 0.4 * clamp01(l.rain));
  const best = new Map<Voice, WorkLevel>();
  for (const source of working) {
    const voice = VOICE_OF[source.id];
    if (!voice || TAP_ONLY.has(voice)) continue;
    const t = clamp01((Math.hypot(source.x - l.x, source.z - l.z) - 3) / (reach - 3));
    const level = (1 - t * t * (3 - 2 * t)) * (0.12 + 0.88 * near) * calm;
    if (level > 0.04 && level > (best.get(voice)?.level ?? 0)) best.set(voice, { source, voice, level });
  }
  return [...best.values()].sort((a, b) => b.level - a.level).slice(0, MAX_VOICES);
}

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** One phrase of a voice; `v` is its peak loudness. */
export function playVoice(s: Synth, voice: Voice, t: number, v: number, out: AudioNode): void {
  /** A filtered burst of noise. */
  const hiss = (at: number, type: BiquadFilterType, hz: number, q: number, vol: number, attack: number, dur: number) => s.noise(at, dur, s.filter(type, hz, q, s.env(at, vol, attack, dur, out)));
  /** A short struck tone. */
  const ting = (at: number, hz: number, vol: number, dur: number, type: OscillatorType = 'sine') => s.osc(type, hz, at, at + dur, s.env(at, vol, 0.002, dur, out));
  /** A wooden knock. */
  const knock = (at: number, hz: number, vol: number) => { ting(at, hz, vol, 0.07, 'triangle'); hiss(at, 'bandpass', hz * 4, 1.5, vol * 0.7, 0.001, 0.035); };
  /** A sine sliding from one pitch to another. */
  const slide = (at: number, from: number, to: number, vol: number, dur: number) => ting(at, from, vol, dur).frequency.exponentialRampToValueAtTime(to, at + dur * 0.8);
  switch (voice) {
    case 'millstone': // stones turning, the axle creaking on every round
      for (let i = 0; i < 4; i++) hiss(t + i * 0.5, 'bandpass', 340, 0.9, v * (i % 2 ? 1.7 : 2.4), 0.2, 0.62);
      knock(t + 0.1, 150, v * 0.7); knock(t + 1.1, 135, v * 0.7);
      break;
    case 'oven': // crackling embers and now and then the peel on stone
      for (let i = 0; i < 9; i++) hiss(t + rnd(0, 1.5), 'bandpass', rnd(1600, 4200), 2.5, v * rnd(0.6, 2), 0.001, rnd(0.012, 0.03));
      hiss(t, 'lowpass', 260, 0.5, v * 1.6, 0.5, 1.7);
      if (Math.random() < 0.4) hiss(t + 0.7, 'bandpass', 1100, 1.2, v, 0.12, 0.3);
      break;
    case 'kitchen': { // a whisk in a bowl, then a spoon on the rim
      const n = 5 + Math.floor(rnd(0, 4));
      for (let i = 0; i < n; i++) hiss(t + i * 0.13, 'bandpass', 3400 + (i % 2) * 700, 3, v * 1.1, 0.02, 0.09);
      for (const d of [0.12, 0.3]) { const at = t + n * 0.13 + d; ting(at, 2093, v * 0.5, 0.35); ting(at, 5120, v * 0.16, 0.14); }
      break;
    }
    case 'loom': // treadle, shuttle, beater
      for (let i = 0; i < 4; i++) { const at = t + i * 0.44; knock(at, 210, v); hiss(at + 0.07, 'bandpass', 1900, 1.5, v * 0.7, 0.04, 0.14); knock(at + 0.22, 320, v * 0.7); }
      break;
    case 'wheel': // the hum of a flywheel with a soft tick
      s.osc('triangle', 118, t, t + 2.1, s.env(t, v * 0.55, 0.8, 2.1, out)).frequency.linearRampToValueAtTime(126, t + 1);
      for (let i = 0; i < 6; i++) knock(t + i * 0.34, 520, v * 0.4);
      break;
    case 'press': // piston down, a let-off of air, a clank
      slide(t, 130, 62, v * 1.5, 0.26); hiss(t, 'lowpass', 500, 0.7, v * 1.2, 0.01, 0.16);
      hiss(t + 0.42, 'highpass', 3000, 0.5, v * 0.75, 0.03, 0.5);
      ting(t + 1.05, 740, v * 0.4, 0.2, 'triangle'); slide(t + 1.3, 120, 62, v, 0.22);
      break;
    case 'boiler': // chuffing steam
      for (let i = 0; i < 4; i++) hiss(t + i * 0.42, 'bandpass', i % 2 ? 1500 : 1100, 0.7, v * (i % 2 ? 1 : 1.6), 0.03, 0.26);
      s.osc('sine', 74, t, t + 1.9, s.env(t, v * 0.8, 0.5, 1.9, out));
      break;
    case 'bubbles': // a vat simmering
      for (let i = 0; i < 8; i++) { const f = rnd(260, 620); slide(t + rnd(0, 1.5), f, f * 1.9, v * rnd(0.4, 1), rnd(0.05, 0.1)); }
      hiss(t, 'bandpass', 700, 0.7, v * 0.5, 0.5, 1.7);
      break;
    case 'bottles': // glass on the belt, then a filling glug
      for (let i = 0; i < 4; i++) { const f = rnd(1750, 2600), at = t + i * 0.24 + rnd(0, 0.05); ting(at, f, v * 0.55, 0.22); ting(at, f * 2.7, v * 0.18, 0.09); }
      for (let i = 0; i < 4; i++) slide(t + 1.1 + i * 0.12, 300 + i * 60, 460 + i * 80, v * 0.8, 0.09);
      break;
    case 'chisel': // mallet on chisel on marble
      for (let i = 0; i < 5; i++) { const at = t + i * 0.27 + rnd(0, 0.03); ting(at, 1480, v * 0.6, 0.09, 'triangle'); hiss(at, 'bandpass', 4200, 2, v * 1.1, 0.001, 0.04); }
      break;
    case 'harvest': // a scythe through dry stalks
      for (let i = 0; i < 3; i++) { hiss(t + i * 0.62, 'bandpass', 2500, 0.8, v * 1.2, 0.13, 0.36); hiss(t + i * 0.62 + 0.24, 'highpass', 4800, 0.6, v * 0.6, 0.02, 0.16); }
      break;
    case 'leaves': // rustling, and a fruit into the basket
      for (let i = 0; i < 6; i++) hiss(t + i * 0.15 + rnd(0, 0.06), 'bandpass', rnd(2800, 5200), 0.8, v * rnd(0.4, 1), 0.04, 0.17);
      slide(t + 1.2, 170, 90, v * 0.8, 0.1);
      break;
    case 'splash': // a line drops into the water
      hiss(t, 'bandpass', 1500, 0.7, v * 1.3, 0.015, 0.4);
      for (let i = 0; i < 4; i++) { const f = rnd(420, 900); slide(t + 0.12 + i * 0.11, f, f * 1.7, v * 0.8, 0.07); }
      break;
    case 'duck': {
      const n = 2 + Math.floor(rnd(0, 3)), p = rnd(330, 400);
      for (let i = 0; i < n; i++) {
        const at = t + i * 0.19, f = s.filter('bandpass', 1150, 2.5, s.env(at, v * 1.6, 0.012, 0.15, out));
        s.osc('sawtooth', p, at, at + 0.15, f).frequency.linearRampToValueAtTime(p * 0.8, at + 0.14);
      }
      break;
    }
    case 'cow': s.moo(t, v * 1.6, out); break;
    case 'sheep': s.baa(t, v * 1.4, out); break;
    case 'bee': s.buzz(t, v, out); break;
    case 'gull': s.gull(t, v, out); break;
    case 'crates':
      knock(t, 160, v * 1.6); knock(t + 0.13, 190, v * 1.2); hiss(t + 0.2, 'bandpass', 800, 1, v, 0.05, 0.22);
      break;
    case 'door': { // latch, then a hinge
      knock(t, 420, v);
      const f = s.filter('bandpass', 900, 5, s.env(t + 0.12, v * 0.9, 0.1, 0.42, out));
      s.osc('sawtooth', 95, t + 0.12, t + 0.54, f).frequency.linearRampToValueAtTime(150, t + 0.5);
      break;
    }
    case 'till':
      knock(t, 300, v); s.chime(t + 0.1, 2093, v * 0.9, out); s.chime(t + 0.2, 2637, v * 0.6, out);
      break;
    case 'engine':
      for (let i = 0; i < 9; i++) { const at = t + 0.36 * Math.sqrt(i); slide(at, 105, 58, v * 1.5, 0.08); hiss(at, 'lowpass', 420, 0.7, v, 0.005, 0.07); }
      break;
    case 'rails':
      for (const d of [0, 0.11, 0.55, 0.66]) { knock(t + d, 130, v * 1.5); ting(t + d, 910, v * 0.25, 0.1, 'triangle'); }
      break;
  }
}
