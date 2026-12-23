import { BUILDINGS, MARKET, STALLS, STALL_MAP, STALL_OF, type StallId } from '../data';
import type { GameState } from './state';

/** Pure readings of the town market (v0.61): stalls, goods in favour, the fair and what they do to a price. */

export const stallLevel = (s: GameState, id: StallId): number => s.market?.stalls[id] ?? 0;
export const stallCost = (id: StallId, level: number): number => (level >= MARKET.maxStall ? Infinity : STALL_MAP[id].cost * MARKET.stallGrowth ** level);

/** Why the next level cannot be bought now, money aside (null: nothing in the way). */
export function stallBlocker(s: GameState, id: StallId): string | null {
  const lv = stallLevel(s, id), def = STALL_MAP[id], need = (lv + 1) * MARKET.levelsPerStall;
  if (lv >= MARKET.maxStall) return 'En yüksek seviye';
  if (s.stage < def.stageRequired) return `Aşama ${def.stageRequired} gerekli`;
  if (s.buildings.market.level < need) return `Pazar ${need}. seviye gerekli`;
  return null;
}

/** How a stall looks on the square: 0 empty pitch, 1 a table, 2 a stall, 3 a kiosk. */
export const stallLook = (level: number): number => (level >= 6 ? 3 : level >= 3 ? 2 : level > 0 ? 1 : 0);

/** Products some standing building makes. */
export function madeProducts(s: GameState): string[] {
  const out = new Set<string>();
  for (const b of BUILDINGS) if (b.recipe && s.buildings[b.id]?.built) for (const o of b.recipe.outputs) out.add(o.product);
  return [...out];
}

const hotWindow = (now: number): number => Math.floor(now / 1000 / MARKET.hotSeconds);
/** Seconds until the goods in favour change. */
export const hotRemaining = (now: number): number => MARKET.hotSeconds - ((now / 1000) % MARKET.hotSeconds);

function rank(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

/**
 * Goods in favour at the market: a pure function of the time and of what the
 * farm makes, so live play, offline time and tests agree. `ahead` looks into
 * later windows.
 */
export function hotProducts(s: GameState, now: number, ahead = 0): string[] {
  if (s.buildings.market.level < MARKET.hotLevel) return [];
  const made = madeProducts(s), w = hotWindow(now) + ahead;
  if (made.length < 3) return [];
  const score = new Map(made.map((p) => [p, rank(`${p}@${w}`)]));
  return made.sort((a, b) => score.get(b)! - score.get(a)!).slice(0, made.length >= 6 ? 2 : 1);
}

/** Seconds the fair still lasts (0: none). A clock set back cannot stretch it. */
export function fairRemaining(s: GameState, now: number): number {
  const left = (s.market.fairUntil - now) / 1000;
  return left > 0 && left <= MARKET.fairSeconds ? left : 0;
}
/** Seconds until the next fair may be called. */
export function fairRest(s: GameState, now: number): number {
  const left = (s.market.fairReadyAt - now) / 1000;
  return left > 0 && left <= MARKET.fairRestSeconds + MARKET.fairSeconds ? left : 0;
}
export const fairReady = (s: GameState, now: number): boolean => s.buildings.market.level >= MARKET.fairLevel && !fairRemaining(s, now) && !fairRest(s, now);

export interface MarketPrice { stall: number; hot: number; fair: number; total: number }
/** What the town market pays on top for a product now, as multipliers. */
export function marketPrice(s: GameState, product: string, now: number): MarketPrice {
  const id = STALL_OF[product];
  const stall = 1 + (id ? stallLevel(s, id) * MARKET.stallBonus : 0);
  const hot = hotProducts(s, now).includes(product) ? 1 + MARKET.hotBonus : 1;
  const fair = fairRemaining(s, now) ? MARKET.fairMult : 1;
  return { stall, hot, fair, total: stall * hot * fair };
}

/** Stalls whose next level can be paid now. */
export const stallsReady = (s: GameState): number => STALLS.filter((d) => !stallBlocker(s, d.id) && stallCost(d.id, stallLevel(s, d.id)) <= s.gold).length;
