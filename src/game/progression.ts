import { ACHIEVEMENTS, BUILDINGS, BUILDING_MAP, CONFIG, COUNTRIES, DAILY_TEMPLATES, MAIN_QUESTS, PRODUCT_MAP } from '../data';
import type { Goal } from '../data';
import { localDayKey } from '../core/format';
import type { ContractState, DailyQuestState, GameState, OrderState } from './state';
import { legacyOrderMult, outputRate, portPriceMult, sellPrice, shipCapacity, shipTripTime } from './economy';

/** Quest, daily task, achievement and order bookkeeping. */

/** Stat key that counter-style goals measure. Undefined for state-based goals. */
export function counterStat(goal: Pick<Goal, 'type' | 'target'>): string | undefined {
  switch (goal.type) {
    case 'taps': return 'taps';
    case 'trips': return 'trips';
    case 'voyages': return 'voyages';
    case 'contracts': return 'contracts';
    case 'upgrades': return 'upgrades';
    case 'orders': return 'orders';
    case 'earn': return 'totalEarned';
    case 'produce': return `produced_${goal.target}`;
    case 'collect': return `produced_${goal.target}`;
    case 'sell': return goal.target ? `sold_${goal.target}` : 'sold_total';
    case 'hireManager': return 'managers';
    case 'prestige': return 'prestiges';
    default: return undefined;
  }
}

export function goalProgress(state: GameState, goal: Goal, baseline: number): number {
  const stat = counterStat(goal);
  if (stat) return (state.stats[stat] ?? 0) - baseline;
  const b = goal.target ? state.buildings[goal.target] : undefined;
  switch (goal.type) {
    case 'build': return b?.built ? 1 : 0;
    case 'level': return b?.built ? b.level : 0;
    case 'hire': return goal.target ? (b?.worker ? 1 : 0) : Object.values(state.buildings).filter((x) => x.worker).length;
    case 'stage': return state.stage;
    default: return 0;
  }
}

export function baselineFor(state: GameState, goal: Goal): number {
  const stat = counterStat(goal);
  return stat ? state.stats[stat] ?? 0 : 0;
}

export function currentMainQuest(state: GameState) {
  return MAIN_QUESTS[state.quests.mainIndex];
}

export function mainQuestProgress(state: GameState): { value: number; target: number; done: boolean } | undefined {
  const q = currentMainQuest(state);
  if (!q) return undefined;
  const value = goalProgress(state, q.goal, state.quests.mainBaseline);
  return { value: Math.min(value, q.goal.amount), target: q.goal.amount, done: value >= q.goal.amount };
}

/** Rough "economy size" in gold per second from automated buildings, used to scale tasks. */
export function economyScale(state: GameState, now: number): number {
  let best = 0;
  for (const def of BUILDINGS) {
    const b = state.buildings[def.id];
    if (def.kind !== 'producer' || !b.built || !def.recipe) continue;
    const out = def.recipe.outputs[0];
    best = Math.max(best, outputRate(state, def.id) * sellPrice(state, out.product, now));
  }
  return Math.max(1, best);
}

function niceRound(n: number): number {
  if (n < 10) return Math.max(1, Math.round(n));
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

function builtProducts(state: GameState): string[] {
  const out: string[] = [];
  for (const def of BUILDINGS) {
    if (def.kind === 'producer' && state.buildings[def.id].built && def.recipe) out.push(def.recipe.outputs[0].product);
  }
  return out;
}

function producerOf(productId: string): string | undefined {
  return BUILDINGS.find((d) => d.recipe?.outputs.some((o) => o.product === productId))?.id;
}

export function refreshDailies(state: GameState, now: number, rand: () => number = Math.random): boolean {
  const day = localDayKey(now);
  if (state.quests.daily.day === day) return false;
  const scale = economyScale(state, now);
  const pool = [...DAILY_TEMPLATES];
  const list: DailyQuestState[] = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const t = pool.splice(Math.floor(rand() * pool.length), 1)[0];
    let amount = t.base;
    let target: string | undefined;
    let title = t.title;
    if (t.type === 'earn') amount = niceRound(Math.max(500, scale * 900));
    if (t.usesProduct) {
      const prods = builtProducts(state);
      target = prods[Math.floor(rand() * prods.length)] ?? 'wheat';
      const pid = producerOf(target);
      amount = niceRound(Math.max(20, (pid ? outputRate(state, pid) : 1) * 600));
      title = title.replace('{product}', PRODUCT_MAP[target].name.toLocaleLowerCase('tr'));
    }
    title = title.replace('{n}', amount.toLocaleString('tr-TR'));
    const goal: Goal = { type: t.type, target, amount };
    list.push({
      id: `${day}-${t.id}`, template: t.id, title, type: t.type, target, amount,
      baseline: baselineFor(state, goal),
      gold: niceRound(scale * 240), gems: t.reward.gems ?? 0, claimed: false,
    });
  }
  state.quests.daily = { day, list };
  return true;
}

export function dailyProgress(state: GameState, d: DailyQuestState): number {
  return Math.min(d.amount, goalProgress(state, { type: d.type as Goal['type'], target: d.target, amount: d.amount }, d.baseline));
}

export function achievementTier(state: GameState, id: string): { claimed: number; reached: number } {
  const a = ACHIEVEMENTS.find((x) => x.id === id)!;
  const v = state.stats[a.stat] ?? 0;
  const reached = a.thresholds.filter((t) => v >= t).length;
  return { claimed: state.quests.achievements[id] ?? 0, reached };
}

// ---- Orders -----------------------------------------------------------------

export function makeOrder(state: GameState, now: number, rand: () => number = Math.random): OrderState | undefined {
  const products = new Set<string>();
  for (const def of BUILDINGS) {
    const b = state.buildings[def.id];
    if (def.kind === 'producer' && b.built && def.recipe) for (const o of def.recipe.outputs) products.add(o.product);
  }
  const taken = new Set(state.orders.list.map((o) => o.product));
  const choices = [...products].filter((p) => !taken.has(p));
  const pick = (choices.length ? choices : [...products]);
  if (pick.length === 0) return undefined;
  const product = pick[Math.floor(rand() * pick.length)];
  const producer = producerOf(product)!;
  const rate = Math.max(0.05, outputRate(state, producer));
  const amount = Math.max(5, niceRound(rate * (45 + rand() * 90)));
  const gold = niceRound(amount * sellPrice(state, product, now) * CONFIG.orders.rewardMult * legacyOrderMult(state));
  const gems = rand() < CONFIG.orders.gemChance ? 2 + Math.floor(rand() * 3) : 0;
  state.orders.seq += 1;
  return { id: `o${state.orders.seq}`, product, amount, gold, gems, expiresAt: now + CONFIG.orders.expireSeconds * 1000 };
}

// ---- Export contracts -------------------------------------------------------

/**
 * Builds a contract offer for a finished good the player makes: products that no
 * built building consumes, so a contract never starves a production chain.
 * Amount fits both the producer's output and the ship's capacity over the deadline.
 */
export function makeContract(state: GameState, now: number, rand: () => number = Math.random): ContractState | undefined {
  const C = CONFIG.contracts;
  const made = new Set<string>();
  const consumed = new Set<string>();
  for (const def of BUILDINGS) {
    const b = state.buildings[def.id];
    if (def.kind !== 'producer' || !b.built || !def.recipe) continue;
    for (const o of def.recipe.outputs) made.add(o.product);
    for (const i of def.recipe.inputs) consumed.add(i.product);
  }
  const taken = new Set(state.contracts.offers.map((o) => o.product));
  if (state.contracts.active) taken.add(state.contracts.active.product);
  let choices = [...made].filter((p) => !consumed.has(p) && !taken.has(p));
  if (choices.length === 0) choices = [...made].filter((p) => !taken.has(p));
  if (choices.length === 0) return undefined;
  const product = choices[Math.floor(rand() * choices.length)];
  const country = COUNTRIES[Math.floor(rand() * COUNTRIES.length)].id;
  const duration = Math.round((C.durationMinSeconds + rand() * (C.durationMaxSeconds - C.durationMinSeconds)) / 60) * 60;
  const rate = Math.max(0.02, outputRate(state, producerOf(product)!));
  const byProduction = rate * duration * (C.productionFractionMin + rand() * (C.productionFractionMax - C.productionFractionMin));
  const byShip = shipCapacity(state) * (duration / shipTripTime(state)) * C.shipLoadsFraction;
  const amount = Math.max(C.minAmount, niceRound(Math.min(byProduction, byShip)));
  const avgDemand = (CONFIG.export.demandMin + CONFIG.export.demandMax) / 2;
  const gold = niceRound(amount * sellPrice(state, product, now) * avgDemand * portPriceMult(state) * C.rewardMult * legacyOrderMult(state));
  const gems = C.gemsMin + Math.floor(rand() * (C.gemsMax - C.gemsMin + 1));
  state.contracts.seq += 1;
  return { id: `c${state.contracts.seq}`, country, product, amount, progress: 0, gold, gems, duration, expiresAt: now + C.offerLifetimeSeconds * 1000 };
}

export function buildingProducing(productId: string): string | undefined {
  return producerOf(productId);
}

export function isUnlockable(state: GameState, id: string): { ok: boolean; reason?: string } {
  const def = BUILDING_MAP[id];
  if (state.stage < def.stageRequired) return { ok: false, reason: `Aşama ${def.stageRequired} gerekli` };
  for (const r of def.requires) if (!state.buildings[r].built) return { ok: false, reason: `Önce ${BUILDING_MAP[r].name} inşa edilmeli` };
  return { ok: true };
}
