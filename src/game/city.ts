import { CITY, CITY_MAP, CITY_RULES, REGION_MAP, type CityId, type CityPerk } from '../data';
import type { GameState } from './state';

/** Pure readings of the town centre (v0.59): what is open, what it costs and what it gives. */

export const cityLevel = (s: GameState, id: CityId): number => s.city?.levels[id] ?? 0;

/** Combined effect of one perk: levels × amount per level in town, plus the far lands (v0.60). */
export function cityPerk(s: GameState, type: CityPerk): number {
  let v = 0;
  for (const c of CITY) if (c.perk?.type === type) v += cityLevel(s, c.id) * c.perk.perLevel;
  for (const id of s.regions ?? []) { const p = REGION_MAP[id]?.perk; if (p?.type === type) v += p.amount; }
  return v;
}

/** Highest level the farm's stage allows. */
export const cityStageCap = (s: GameState): number => Math.min(CITY_RULES.maxLevel, s.stage * CITY_RULES.levelsPerStage);

export function cityCost(id: CityId, level: number): number {
  return level >= CITY_RULES.maxLevel ? Infinity : CITY_RULES.costs[level] * CITY_MAP[id].weight;
}

/** Why the next level cannot be built now, money aside (null: nothing in the way). */
export function cityBlocker(s: GameState, id: CityId): string | null {
  const lv = cityLevel(s, id), hall = cityLevel(s, 'city_hall'), def = CITY_MAP[id];
  if (lv >= CITY_RULES.maxLevel) return 'En yüksek seviye';
  if (id !== 'city_hall') {
    if (hall < def.hall) return `Belediye ${def.hall}. seviye gerekli`;
    if (lv >= hall) return `Önce belediyeyi ${lv + 1}. seviyeye çıkar`;
  }
  if (lv >= cityStageCap(s)) return `Çiftlik Aşama ${Math.floor(lv / CITY_RULES.levelsPerStage) + 1} gerekli`;
  return null;
}

/** Look of a building, 0 (empty plot) to 4. */
export const cityTier = (level: number): number => CITY_RULES.tiers.filter((t) => level >= t).length;

export const cityPeople = (s: GameState): number => CITY_RULES.people[cityLevel(s, 'city_homes')];

export interface ServiceState { id: CityId; name: string; share: number }
/** Services the town may ask for by now, and how much of the town each one reaches. */
export function cityServices(s: GameState): ServiceState[] {
  const people = cityPeople(s), hall = cityLevel(s, 'city_hall');
  return CITY.filter((c) => c.service && hall >= c.hall).map((c) => ({ id: c.id, name: c.service!, share: people ? Math.min(1, CITY_RULES.people[cityLevel(s, c.id)] / people) : 1 }));
}

/** Happiness 0..1: every open service counts the same, an emergency takes a bit away while it lasts. */
export function cityMood(s: GameState): number {
  const list = cityServices(s);
  const cover = list.length ? list.reduce((n, x) => n + x.share, 0) / list.length : 1;
  return Math.max(0, CITY_RULES.baseMood + (1 - CITY_RULES.baseMood) * cover - (s.city.event ? 0.1 : 0));
}

/** Share of every sale the townspeople add as tax. */
export const cityTax = (s: GameState): number => CITY_RULES.taxPerLevel * cityLevel(s, 'city_homes') * cityMood(s);

export const cityCollector = (s: GameState): boolean => cityLevel(s, 'city_hall') >= CITY_RULES.collectorLevel;
