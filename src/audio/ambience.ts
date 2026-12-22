/**
 * Ambience mix: pure function from where the camera looks (and the weather)
 * to the level of each ambient layer. The AudioManager only applies the result,
 * so the rules are tested in Node.
 */
import { riverX, RIVER_HALF } from '../render/world/roads';

export type Critter = 'cow' | 'sheep' | 'bee' | 'gull';

export interface AmbienceSource { kind: Critter; x: number; z: number }

export interface Listener {
  /** Ground point the camera looks at. */
  x: number;
  z: number;
  /** Camera distance (14 close .. 115 far). */
  distance: number;
  night: number;
  rain: number;
  /** 0 summer … 0.5 late autumn … 1 deep winter: birds and insects fall silent, the wind picks up. */
  cold?: number;
}

export interface AmbienceMix {
  wind: number;
  river: number;
  birds: number;
  crickets: number;
  /** Per animal kind: loudness of the nearest such source. */
  critters: Record<Critter, number>;
  /** Nearest source of each kind, for panning. */
  nearest: Partial<Record<Critter, AmbienceSource>>;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 1 when close, 0 beyond `far`, smooth in between. */
function falloff(d: number, near: number, far: number): number {
  const t = clamp01((d - near) / (far - near));
  return 1 - t * t * (3 - 2 * t);
}

/** How close the view is: 1 fully zoomed in, 0 fully zoomed out. */
function closeness(distance: number): number {
  return clamp01((115 - distance) / (115 - 14));
}

export function ambienceMix(l: Listener, sources: AmbienceSource[]): AmbienceMix {
  const near = closeness(l.distance);
  const day = 1 - clamp01(l.night);
  const dry = 1 - clamp01(l.rain);
  // a wider area is heard when zoomed out, but each thing is quieter
  const reach = 14 + (1 - near) * 30;

  const riverD = Math.max(0, Math.abs(l.x - riverX(l.z)) - RIVER_HALF);
  const river = falloff(riverD, 2, reach + 8) * (0.45 + 0.55 * near);
  const cold = clamp01(l.cold ?? 0);
  const wind = 0.25 + 0.55 * (1 - near) + 0.2 * clamp01(l.rain) + 0.2 * cold;
  const birds = day * dry * (0.5 + 0.5 * near) * (1 - 0.75 * cold);
  const crickets = clamp01((l.night - 0.35) / 0.4) * (0.6 + 0.4 * dry) * (0.55 + 0.45 * near) * (1 - cold);

  const critters: Record<Critter, number> = { cow: 0, sheep: 0, bee: 0, gull: 0 };
  const nearest: Partial<Record<Critter, AmbienceSource>> = {};
  for (const s of sources) {
    const d = Math.hypot(s.x - l.x, s.z - l.z);
    // animals are mostly quiet at night; bees and gulls sleep
    const awake = s.kind === 'bee' || s.kind === 'gull' ? day * (s.kind === 'bee' ? dry * (1 - cold) : 1) : 0.25 + 0.75 * day;
    const g = falloff(d, 4, reach) * (0.35 + 0.65 * near) * awake;
    if (g > critters[s.kind]) { critters[s.kind] = g; nearest[s.kind] = s; }
  }
  return { wind: clamp01(wind), river: clamp01(river), birds: clamp01(birds), crickets: clamp01(crickets), critters, nearest };
}
