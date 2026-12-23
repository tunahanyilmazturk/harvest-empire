import type { CityId } from '../data';
import { cityLevel, cityPeople, cityPerk } from './city';
import { ACHIEVEMENTS, BUILDINGS, BUILDING_MAP, CHAPTERS, CONFIG, COUNTRIES, CUSTOMERS, DAILY_TEMPLATES, HOME_REGION, MAIN_QUESTS, PRODUCT_MAP, REGION_MAP, STALLS } from '../data';
import type { ChapterDef, Goal } from '../data';
import { localDayKey } from '../core/format';
import type { ContractState, DailyQuestState, DeliveryState, GameState, OrderState, VillagerRequest } from './state';
import { stallLevel } from './market';
import { legacyOrderMult, inputRate, outputRate, portPriceMult, sellPrice, shipCapacity, shipTripTime, vehicleCapacity } from './economy';

/** Buildings of the stage 6 regions (one signature product each). */
const SIGNATURE_IDS = BUILDINGS.filter((b) => b.chain === 'signature').map((b) => b.id);

/** Quest, daily task, achievement and order bookkeeping. */

/** Stat key that counter-style goals measure. Undefined for state-based goals. */
function counterStat(goal: Pick<Goal, 'type' | 'target'>): string | undefined {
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
    case 'deliveries': return 'deliveries';
    case 'trainTrips': return 'trainTrips';
    case 'sellModes': return 'sellModes';
    case 'emergencies': return 'emergencies';
    case 'fairs': return 'fairs';
    case 'crates': return 'crates';
    case 'dailies': return 'dailiesClaimed';
    case 'achievements': return 'achievementsClaimed';
    case 'perks': return 'legacyPerks';
    case 'vehicleUpgrades': return 'vehicleUpgrades';
    case 'cartUpgrades': return 'cartUpgrades';
    default: return undefined;
  }
}

function goalProgress(state: GameState, goal: Goal, baseline: number): number {
  const stat = counterStat(goal);
  if (stat) return (state.stats[stat] ?? 0) - baseline;
  const b = goal.target ? state.buildings[goal.target] : undefined;
  switch (goal.type) {
    case 'build': return b?.built ? 1 : 0;
    case 'level': return b?.built ? b.level : 0;
    case 'hire': return goal.target ? (b?.worker ? 1 : 0) : Object.values(state.buildings).filter((x) => x.worker).length;
    case 'stage': return state.stage;
    case 'cityLevel': return cityLevel(state, goal.target as CityId);
    case 'cityPeople': return cityPeople(state);
    case 'stalls': return STALLS.filter((d) => stallLevel(state, d.id) > 0).length;
    case 'vehicles': return state.fleet.length;
    case 'regions': return state.regions.length;
    case 'signatures': return SIGNATURE_IDS.filter((id) => state.buildings[id]?.built).length;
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

const QUEST_INDEX = new Map(MAIN_QUESTS.map((q, i) => [q.id, i]));

/** True once the story has moved past the quest before `id` (that quest is current or done). */
export function questReached(state: GameState, id: string): boolean {
  return state.quests.mainIndex >= (QUEST_INDEX.get(id) ?? Infinity);
}

/** Whether the story quest at `index` has been claimed. */
export function questDone(state: GameState, index: number): boolean {
  return index < state.quests.mainIndex || state.quests.skip.includes(MAIN_QUESTS[index]?.id);
}

export type DockId = 'farm' | 'quests' | 'orders' | 'inventory' | 'logistics' | 'regions' | 'city';
/** The menu bar grows with the farm (v0.44): orders come with the first bread, the map with stage 2. */
export function dockOpen(state: GameState, id: DockId): boolean {
  if (state.prestige.count > 0 || state.stage >= 2) return true;
  if (id === 'orders') return questReached(state, 'q_bread') || (state.stats.orders ?? 0) > 0;
  if (id === 'city') return questReached(state, 'q_city_hall') || cityLevel(state, 'city_hall') > 0;
  return id !== 'regions';
}

/** Chapter of the quest at `index` (the last chapter once the story is finished). */
export function chapterOf(index: number): ChapterDef {
  let ch = CHAPTERS[0];
  for (const c of CHAPTERS) if ((QUEST_INDEX.get(c.from) ?? Infinity) <= index) ch = c;
  return ch;
}

/** Quest index range [first, end) of a chapter. */
export function chapterRange(ch: ChapterDef): [number, number] {
  const i = CHAPTERS.indexOf(ch);
  const next = CHAPTERS[i + 1];
  return [QUEST_INDEX.get(ch.from)!, next ? QUEST_INDEX.get(next.from)! : MAIN_QUESTS.length];
}

export function mainQuestProgress(state: GameState): { value: number; target: number; done: boolean } | undefined {
  const q = currentMainQuest(state);
  if (!q) return undefined;
  const value = goalProgress(state, q.goal, q.goal.total ? 0 : state.quests.mainBaseline);
  return { value: Math.min(value, q.goal.amount), target: q.goal.amount, done: value >= q.goal.amount };
}

/** Rough "economy size" in gold per second from automated buildings, used to scale tasks. */
function economyScale(state: GameState, now: number): number {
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
  const pool = DAILY_TEMPLATES.filter((t) => (t.type !== 'deliveries' || questReached(state, CONFIG.logistics.deliveryFromQuest))
    && (t.type !== 'crates' || questReached(state, CONFIG.riverCrate.fromQuest))
    && (!t.requires || state.buildings[t.requires]?.built));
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
      // selling competes with the buildings that consume the product, so ask for less
      amount = niceRound(Math.max(20, (pid ? outputRate(state, pid) : 1) * (t.type === 'sell' ? 200 : 600)));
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
  // what is left after the farm's own buildings take their share (at least a third, so raw goods are asked for too)
  const made = outputRate(state, producer), used = BUILDINGS.reduce((a, d) => a + (state.buildings[d.id].built && d.recipe?.inputs.some((i) => i.product === product) ? inputRate(state, d.id, product) : 0), 0);
  const rate = Math.max(0.05, made / 3, made - used), [lo, hi] = CONFIG.orders.amountSeconds;
  const amount = Math.max(5, niceRound(rate * (lo + rand() * (hi - lo))));
  const gold = niceRound(amount * sellPrice(state, product, now) * CONFIG.orders.rewardMult * legacyOrderMult(state) * (1 + cityPerk(state, 'orders')));
  const gems = rand() < CONFIG.orders.gemChance ? 2 + Math.floor(rand() * 3) : 0;
  state.orders.seq += 1;
  return { id: `o${state.orders.seq}`, packed: 0, packing: false, product, amount, gold, gems, expiresAt: now + CONFIG.orders.expireSeconds * 1000 };
}

// ---- Villager requests (v0.32) -----------------------------------------------------

/** Who asks, by the look of the villager who carries the request. */
export const REQUEST_NAMES: Record<VillagerRequest['style'], string[]> = {
  farmer: ['Rıza Amca', 'Osman Abi', 'Kemal Usta'],
  scarf: ['Ayşe Teyze', 'Fatma Abla', 'Zehra Hanım'],
  elder: ['Hüsnü Dede', 'Nuri Dede', 'Şükrü Dede'],
  kid: ['Küçük Emre', 'Elif', 'Minik Can'],
};
const REQUEST_STYLES = Object.keys(REQUEST_NAMES) as VillagerRequest['style'][];

/**
 * A villager asks for a little of something the farm makes: half a minute or so
 * of its producer's output. The tip is a few times the sale price, so it is worth
 * a detour but never beats a big order.
 */
export function makeRequest(state: GameState, now: number, rand: () => number = Math.random): VillagerRequest | undefined {
  const C = CONFIG.requests;
  const products = builtProducts(state);
  if (products.length === 0) return undefined;
  const product = products[Math.floor(rand() * products.length)];
  const rate = Math.max(0.05, outputRate(state, producerOf(product)!));
  const amount = Math.max(C.minAmount, niceRound(rate * (C.amountSeconds[0] + rand() * (C.amountSeconds[1] - C.amountSeconds[0]))));
  const gold = Math.max(C.minGold, niceRound(amount * sellPrice(state, product, now) * C.tipMult));
  const gems = rand() < C.gemChance ? C.gems[0] + Math.floor(rand() * (C.gems[1] - C.gems[0] + 1)) : 0;
  const style = REQUEST_STYLES[Math.floor(rand() * REQUEST_STYLES.length)];
  const names = REQUEST_NAMES[style];
  state.requests.seq += 1;
  return { id: state.requests.seq, name: names[Math.floor(rand() * names.length)], style, product, amount, gold, gems, packed: 0, expiresAt: now + C.expireSeconds * 1000 };
}

// ---- Truck deliveries (v0.14) ---------------------------------------------------

/**
 * A town customer asks for a product the player makes. The amount is a couple of
 * minutes of that producer's output, capped so the fleet's biggest truck carries it;
 * the reward beats selling the same goods at the market.
 */
export function makeDelivery(state: GameState, now: number, rand: () => number = Math.random): DeliveryState | undefined {
  const L = CONFIG.logistics;
  const made = new Set(builtProducts(state));
  const busy = new Set(state.deliveries.list.map((d) => d.customer));
  for (const v of state.fleet) if (v.job) busy.add(v.job.customer);
  const options: { customer: string; product: string }[] = [];
  for (const c of CUSTOMERS) {
    if (busy.has(c.id)) continue;
    for (const p of c.wants) if (made.has(p)) options.push({ customer: c.id, product: p });
  }
  if (options.length === 0) return undefined;
  const { customer, product } = options[Math.floor(rand() * options.length)];
  const rate = Math.max(0.05, outputRate(state, producerOf(product)!));
  const maxCap = Math.max(...state.fleet.map((v) => vehicleCapacity(state, v)));
  const capFrac = L.deliveryCapFraction[0] + rand() * (L.deliveryCapFraction[1] - L.deliveryCapFraction[0]);
  const want = rate * (L.deliveryRate[0] + rand() * (L.deliveryRate[1] - L.deliveryRate[0]));
  const amount = Math.max(3, Math.min(Math.floor(maxCap * capFrac), niceRound(want)));
  const mult = L.deliveryReward[0] + rand() * (L.deliveryReward[1] - L.deliveryReward[0]);
  const gold = niceRound(amount * sellPrice(state, product, now) * mult);
  const gems = rand() < L.deliveryGemChance ? L.deliveryGems[0] + Math.floor(rand() * (L.deliveryGems[1] - L.deliveryGems[0] + 1)) : 0;
  state.deliveries.seq += 1;
  return { id: `d${state.deliveries.seq}`, customer, product, amount, gold, gems, expiresAt: now + L.deliveryLifetimeSeconds * 1000 };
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
  if (def.region && def.region !== HOME_REGION && !state.regions.includes(def.region)) return { ok: false, reason: `Önce ${REGION_MAP[def.region]?.name ?? 'bölge'} satın alınmalı` };
  for (const r of def.requires) if (!state.buildings[r].built) return { ok: false, reason: `Önce ${BUILDING_MAP[r].name} inşa edilmeli` };
  return { ok: true };
}
