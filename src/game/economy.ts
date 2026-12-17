import { BUILDING_MAP, CONFIG, LEGACY_PERKS, PRODUCT_MAP, STAGES } from '../data';
import type { BuildingDef, LegacyEffect, Milestone, ProductCategory } from '../data';
import type { GameState } from './state';

/** Pure balancing formulas. No side effects – safe to call from UI and tests. */

export function milestoneMults(def: BuildingDef, level: number): { speed: number; output: number; tier: number } {
  let speed = 1, output = 1, tier = 0;
  for (const m of def.milestones) {
    if (level < m.level) break;
    if (m.speedMult) speed *= m.speedMult;
    if (m.outputMult) output *= m.outputMult;
    if (m.tier !== undefined) tier = m.tier;
  }
  return { speed, output, tier };
}

export function nextMilestone(def: BuildingDef, level: number): Milestone | undefined {
  return def.milestones.find((m) => m.level > level);
}

export function prevMilestoneLevel(def: BuildingDef, level: number): number {
  let prev = 0;
  for (const m of def.milestones) if (m.level <= level) prev = m.level;
  return prev;
}

// ---- Legacy perks -----------------------------------------------------------

export function perkLevel(state: GameState, id: string): number {
  return state.prestige.perks?.[id] ?? 0;
}

/** Level of the (first) perk with the given effect type. */
function perkOf<T extends LegacyEffect['type']>(state: GameState, type: T): { level: number; effect: Extract<LegacyEffect, { type: T }> } | undefined {
  const def = LEGACY_PERKS.find((p) => p.effect.type === type);
  if (!def) return undefined;
  return { level: perkLevel(state, def.id), effect: def.effect as Extract<LegacyEffect, { type: T }> };
}

/** Golden Sheaves available to spend in the Legacy shop. */
export function sheavesAvailable(state: GameState): number {
  return Math.max(0, state.prestige.tokens - (state.prestige.spent ?? 0));
}

export function legacyStartGold(state: GameState): number {
  const p = perkOf(state, 'startGold');
  return p && p.level > 0 ? p.effect.values[Math.min(p.level, p.effect.values.length) - 1] : 0;
}

export function legacyAutoWorkers(state: GameState): boolean {
  return (perkOf(state, 'autoWorkers')?.level ?? 0) > 0;
}

export function legacyStorageMult(state: GameState): number {
  const p = perkOf(state, 'storageMult');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

export function legacyTruckMult(state: GameState): number {
  const p = perkOf(state, 'truckCapacity');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

export function legacyOrderMult(state: GameState): number {
  const p = perkOf(state, 'orderReward');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

function managerMult(def: BuildingDef, hasManager: boolean, type: 'speed' | 'capacity' | 'price'): number {
  if (!hasManager || !def.manager || def.manager.effect.type !== type) return 1;
  return def.manager.effect.mult;
}

/** Cost to buy `count` levels starting from `level`. */
export function upgradeCost(def: BuildingDef, level: number, count = 1): number {
  const { baseCost, growth } = def.upgrade;
  const first = baseCost * Math.pow(growth, level - 1);
  if (growth === 1) return first * count;
  return (first * (Math.pow(growth, count) - 1)) / (growth - 1);
}

/** How many levels can be bought with `gold` (at least 0, capped by max level). */
export function maxAffordable(def: BuildingDef, level: number, gold: number): number {
  const { baseCost, growth, maxLevel } = def.upgrade;
  const remaining = maxLevel - level;
  if (remaining <= 0) return 0;
  const first = baseCost * Math.pow(growth, level - 1);
  if (gold < first) return 0;
  const n = Math.floor(Math.log((gold * (growth - 1)) / first + 1) / Math.log(growth));
  return Math.max(0, Math.min(remaining, n));
}

export function globalProfitMult(state: GameState, now: number): number {
  const stage = STAGES.find((s) => s.id === state.stage);
  const tokens = 1 + state.prestige.tokens * CONFIG.prestige.profitPerToken;
  const boost = now < state.boosts.profitUntil ? state.boosts.profitMult : 1;
  return (stage?.profitMult ?? 1) * tokens * boost;
}

// ---- Producers --------------------------------------------------------------

export function cycleTime(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (!def.recipe) return Infinity;
  const m = milestoneMults(def, b.level);
  return def.recipe.cycleTime / (m.speed * managerMult(def, b.manager, 'speed'));
}

/** Batches the building processes per cycle at full input supply. */
export function batchesPerCycle(state: GameState, id: string, level?: number): number {
  const def = BUILDING_MAP[id];
  const lv = level ?? state.buildings[id].level;
  return lv * milestoneMults(def, lv).output;
}

/** Theoretical output per second of the building's first product at full supply. */
export function outputRate(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe) return 0;
  return (batchesPerCycle(state, id) * def.recipe.outputs[0].amount) / cycleTime(state, id);
}

export function inputRate(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe || def.recipe.inputs.length === 0) return 0;
  return (batchesPerCycle(state, id) * def.recipe.inputs[0].amount) / cycleTime(state, id);
}

// ---- Storage ----------------------------------------------------------------

export function storageCapacityOf(state: GameState, id: string, level?: number): number {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (!def.storage) return 0;
  const lv = level ?? b.level;
  return Math.floor((def.storage.baseCapacity + def.storage.perLevel * (lv - 1)) * milestoneMults(def, lv).output * managerMult(def, b.manager, 'capacity') * legacyStorageMult(state));
}

export function storageFor(category: ProductCategory): BuildingDef | undefined {
  for (const id in BUILDING_MAP) {
    const d = BUILDING_MAP[id];
    if (d.storage?.categories.includes(category)) return d;
  }
  return undefined;
}

export function categoryCapacity(state: GameState, category: ProductCategory): number {
  const d = storageFor(category);
  return d ? storageCapacityOf(state, d.id) : Infinity;
}

export function categoryUsed(state: GameState, category: ProductCategory): number {
  let used = 0;
  for (const p in state.inventory) if (PRODUCT_MAP[p]?.category === category) used += state.inventory[p];
  return used;
}

export function freeSpaceFor(state: GameState, productId: string): number {
  const cat = PRODUCT_MAP[productId].category;
  return Math.max(0, categoryCapacity(state, cat) - categoryUsed(state, cat));
}

// ---- Logistics & market -----------------------------------------------------

export function truckCapacity(state: GameState, level?: number): number {
  const def = BUILDING_MAP.truck_depot;
  const lv = level ?? state.buildings.truck_depot.level;
  const L = def.logistics!;
  return Math.floor((L.baseCapacity + L.perLevel * (lv - 1)) * milestoneMults(def, lv).output * legacyTruckMult(state));
}

export function truckTripTime(state: GameState, level?: number): number {
  const def = BUILDING_MAP.truck_depot;
  const lv = level ?? state.buildings.truck_depot.level;
  return def.logistics!.tripTime / (milestoneMults(def, lv).speed * managerMult(def, state.buildings.truck_depot.manager, 'speed'));
}

export function marketMult(state: GameState, level?: number): number {
  const def = BUILDING_MAP.market;
  const b = state.buildings.market;
  const lv = level ?? b.level;
  return (1 + def.market!.priceBonusPerLevel * (lv - 1)) * milestoneMults(def, lv).output * managerMult(def, b.manager, 'price');
}

/** Units the truck leaves behind for buildings that consume this product. */
export function sellReserve(state: GameState, productId: string): number {
  let reserve = 0;
  for (const id in BUILDING_MAP) {
    const def = BUILDING_MAP[id];
    const b = state.buildings[id];
    if (!b?.built || !def.recipe) continue;
    for (const inp of def.recipe.inputs) if (inp.product === productId) reserve += inp.amount * batchesPerCycle(state, id) * 2;
  }
  return reserve;
}

/** Units of a product the truck may ship right now. */
export function sellableAmount(state: GameState, productId: string): number {
  const mode = state.sell[productId];
  const have = Math.floor(state.inventory[productId] ?? 0);
  if (mode === 'all') return have;
  if (mode === 'surplus') return Math.max(0, have - Math.ceil(sellReserve(state, productId)));
  return 0;
}

export function sellPrice(state: GameState, productId: string, now: number): number {
  return PRODUCT_MAP[productId].basePrice * marketMult(state) * globalProfitMult(state, now);
}

// ---- Player progression -----------------------------------------------------

export function xpForLevel(level: number): number {
  return Math.floor(CONFIG.xp.base * Math.pow(level, CONFIG.xp.exponent));
}

export function prestigeTokensClaimable(state: GameState): number {
  const { coeff, divisor, minRunEarnings } = CONFIG.prestige;
  if (state.run.earned < minRunEarnings) return 0;
  return Math.floor(coeff * Math.sqrt(state.run.earned / divisor));
}

export function offlineCapSeconds(state: GameState): number {
  const extra = (state.shop.purchases['offline_cap'] ?? 0) * 7200;
  const p = perkOf(state, 'offlineCap');
  return CONFIG.offline.baseCapSeconds + extra + (p ? p.level * p.effect.secondsPerLevel : 0);
}

/** Cycle time at an arbitrary level (for "next level" previews). */
export function cycleTimeAt(state: GameState, id: string, level: number): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe) return Infinity;
  const m = milestoneMults(def, level);
  return def.recipe.cycleTime / (m.speed * managerMult(def, state.buildings[id].manager, 'speed'));
}

/** Output units per second at an arbitrary level, full input supply. */
export function outputRateAt(state: GameState, id: string, level: number): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe) return 0;
  return (batchesPerCycle(state, id, level) * def.recipe.outputs[0].amount) / cycleTimeAt(state, id, level);
}
