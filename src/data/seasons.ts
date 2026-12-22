/**
 * Seasons (v0.47). A year is four seasons of `CONFIG.seasons.seconds` of play,
 * read from the saved play time, so nothing extra is stored and the farm wakes
 * up in the season it fell asleep in. Purely visual: no effect on the economy.
 */
import { CONFIG } from './config';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export interface SeasonDef { id: SeasonId; name: string; /** Toast when it arrives. */ hello: string }

export const SEASONS: SeasonDef[] = [
  { id: 'spring', name: 'İlkbahar', hello: 'İlkbahar geldi! Ağaçlar çiçek açıyor.' },
  { id: 'summer', name: 'Yaz', hello: 'Yaz geldi! Vadi yemyeşil.' },
  { id: 'autumn', name: 'Sonbahar', hello: 'Sonbahar geldi! Yapraklar kızarıyor.' },
  { id: 'winter', name: 'Kış', hello: 'Kış geldi! İlk kar düşüyor.' },
];

/** How the land looks; every value 0..1. */
export interface SeasonLook {
  /** Blossom and fresh grass. */
  spring: number;
  /** Turned leaves and yellow grass; stays under the snow until it melts. */
  autumn: number;
  /** Snow lying on the land. */
  snow: number;
  /** 1 = what falls from the sky is snow. */
  cold: number;
  /** Meltwater in the first weeks of spring. */
  melt: number;
}

export const SUMMER_LOOK: SeasonLook = { spring: 0, autumn: 0, snow: 0, cold: 0, melt: 0 };

const ramp = (v: number, a: number, b: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function seasonAt(playSeconds: number): { season: SeasonDef; next: SeasonDef; year: number; elapsed: number; left: number } {
  const L = CONFIG.seasons.seconds, t = Math.max(0, playSeconds || 0), n = Math.floor(t / L), elapsed = t - n * L;
  return { season: SEASONS[n % 4], next: SEASONS[(n + 1) % 4], year: Math.floor(n / 4), elapsed, left: L - elapsed };
}

export function seasonLook(playSeconds: number): SeasonLook {
  const { season, year, elapsed: u, left } = seasonAt(playSeconds);
  switch (season.id) {
    case 'spring': {
      // the very first spring has no winter behind it
      const bloom = 1 - ramp(120 - left, 0, 120);
      if (year === 0) return { ...SUMMER_LOOK, spring: bloom };
      return { spring: ramp(u, 40, 170) * bloom, autumn: 1 - ramp(u, 30, 160), snow: 1 - ramp(u, 0, 130), cold: 1 - ramp(u, 0, 15), melt: ramp(u, 10, 50) * (1 - ramp(u, 110, 220)) };
    }
    case 'summer': return SUMMER_LOOK;
    case 'autumn': return { ...SUMMER_LOOK, autumn: ramp(u, 0, 240) };
    case 'winter': return { ...SUMMER_LOOK, autumn: 1, snow: ramp(u, 10, 170), cold: ramp(u, 0, 15) };
  }
}
