import { BUILDING_MAP, CONFIG, COUNTRIES, FLEET_SLOTS, LEGACY_PERKS, PRODUCT_MAP, REGION_MAP, ROUTES, STAGES, STORAGE_MODULES, TRUCK_TRIP, VEHICLE_CLASSES } from '../data';
import type { BuildingDef, CountryDef, DockId, LegacyEffect, Milestone, ProductCategory, StorageModuleId } from '../data';
import { cityPerk } from './city';
import { marketPrice } from './market';
import { cartCapacity } from './systems/carts';
import type { GameState, VehicleState } from './state';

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

function legacyStorageMult(state: GameState): number {
  const p = perkOf(state, 'storageMult');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

function legacyTruckMult(state: GameState): number {
  const p = perkOf(state, 'truckCapacity');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

function legacySpeedMult(state: GameState): number {
  const p = perkOf(state, 'productionSpeed');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

function legacyExportMult(state: GameState): number {
  const p = perkOf(state, 'exportPrice');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

/** Multiplier on the evil-eye beads of an investment. */
export function legacyBeadMult(state: GameState): number {
  const p = perkOf(state, 'beads');
  return 1 + (p ? p.level * p.effect.perLevel : 0);
}

/** Buildings that stand when a generation begins. */
export function legacyStartBuildings(state: GameState): string[] {
  const p = perkOf(state, 'startBuildings');
  return p ? p.effect.ids.slice(0, p.level) : [];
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
  return (stage?.profitMult ?? 1) * tokens * boost * regionProfitMult(state) * (1 + cityPerk(state, 'price'));
}

/** Combined profit bonus of the map regions bought this run (v0.15). */
export function regionProfitMult(state: GameState): number {
  let m = 1;
  for (const id of state.regions ?? []) m *= REGION_MAP[id]?.profitMult ?? 1;
  return m;
}

// ---- Producers --------------------------------------------------------------

export function cycleTime(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (!def.recipe) return Infinity;
  const m = milestoneMults(def, b.level);
  return def.recipe.cycleTime / (m.speed * managerMult(def, b.manager, 'speed') * legacySpeedMult(state) * (1 + cityPerk(state, 'speed')));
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

export function inputRate(state: GameState, id: string, productId?: string): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe || def.recipe.inputs.length === 0) return 0;
  const inp = productId ? def.recipe.inputs.find((i) => i.product === productId) : def.recipe.inputs[0];
  if (!inp) return 0;
  return (batchesPerCycle(state, id) * inp.amount) / cycleTime(state, id);
}

// ---- Storage ----------------------------------------------------------------

export function storageCapacityOf(state: GameState, id: string, level?: number): number {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (!def.storage) return 0;
  const lv = level ?? b.level;
  return Math.floor((def.storage.baseCapacity + def.storage.perLevel * (lv - 1)) * milestoneMults(def, lv).output * managerMult(def, b.manager, 'capacity') * legacyStorageMult(state) * racksMult(state, id) * (1 + cityPerk(state, 'storage')));
}

// ---- Storage modules (v0.20) --------------------------------------------------

export function isDock(id: string): id is DockId {
  return id === 'silo' || id === 'warehouse';
}

export function moduleTier(state: GameState, dock: DockId, mod: StorageModuleId): number {
  return state.storage?.[dock]?.[mod] ?? 0;
}

function racksMult(state: GameState, id: string): number {
  return isDock(id) ? 1 + 0.25 * moduleTier(state, id, 'racks') : 1;
}

/** The storage a product is kept in (and loaded from). */
export function dockOf(productId: string): DockId {
  return PRODUCT_MAP[productId].category === 'raw' ? 'silo' : 'warehouse';
}

/** Loading ramps at a storage: trucks that can load at the same time. */
export function dockCount(state: GameState, dock: DockId): number {
  return 1 + moduleTier(state, dock, 'dock');
}

/** Seconds to fill a whole truck at this storage (forklifts speed it up). */
export function loadSeconds(state: GameState, dock: DockId): number {
  return TRUCK_TRIP.loadSeconds / (1 + 0.5 * moduleTier(state, dock, 'forklift'));
}

/** Price multiplier from the cold room (chilled goods) and the dryer (other raw goods). */
export function storagePriceMult(state: GameState, productId: string): number {
  const p = PRODUCT_MAP[productId];
  if (p.cold) return 1 + 0.1 * moduleTier(state, 'warehouse', 'special');
  if (p.category === 'raw') return 1 + 0.08 * moduleTier(state, 'silo', 'special');
  return 1;
}

/** The next tier of a module: building level it needs and its price, or undefined at the top. */
export function nextModule(state: GameState, dock: DockId, mod: StorageModuleId): { tier: number; level: number; cost: number } | undefined {
  const def = STORAGE_MODULES[dock].find((m) => m.id === mod)!;
  const tier = moduleTier(state, dock, mod);
  const level = def.levels[tier];
  if (level === undefined) return undefined;
  return { tier: tier + 1, level, cost: upgradeCost(BUILDING_MAP[dock], level) * def.costMult };
}

/** Units of a product the player keeps back from every sale (manual reserve). */
export function keepAmount(state: GameState, productId: string): number {
  const f = state.keep?.[productId] ?? 0;
  if (f <= 0) return 0;
  return Math.ceil(f * storageCapacityOf(state, dockOf(productId)));
}

function storageFor(category: ProductCategory): BuildingDef | undefined {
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

function truckTripTime(state: GameState, level?: number): number {
  const def = BUILDING_MAP.truck_depot;
  const lv = level ?? state.buildings.truck_depot.level;
  return def.logistics!.tripTime / (milestoneMults(def, lv).speed * managerMult(def, state.buildings.truck_depot.manager, 'speed') * (1 + cityPerk(state, 'trips')));
}

// ---- Truck fleet (v0.14) ------------------------------------------------------

type VehicleLike = Pick<VehicleState, 'cls' | 'route' | 'job'>;

/** Load one truck of this class can carry (the depot's capacity × class). */
export function vehicleCapacity(state: GameState, v: Pick<VehicleState, 'cls'>, level?: number): number {
  return Math.floor(truckCapacity(state, level) * VEHICLE_CLASSES[v.cls].capMult);
}

/** Full round trip in seconds: class speed, and the route (or a delivery) sets the distance. */
export function vehicleTripTime(state: GameState, v: VehicleLike, level?: number): number {
  const dist = v.job ? CONFIG.logistics.deliveryTripMult : ROUTES[v.route].tripMult;
  return (truckTripTime(state, level) / VEHICLE_CLASSES[v.cls].speedMult) * dist;
}

/** Half the market round trip: the yardstick the dock legs are measured in. */
function marketHalf(state: GameState, v: Pick<VehicleState, 'cls'>): number {
  return vehicleTripTime(state, { cls: v.cls, route: 'market', job: null }) / 2;
}

/** Seconds to drive one leg of a truck's trip (v0.20). */
export function legTime(state: GameState, v: VehicleLike, from: 'depot' | DockId, to: DockId | 'dest' | 'home'): number {
  const L = TRUCK_TRIP.legs, k = TRUCK_TRIP.travel;
  const route = v.job ? 'market' : v.route;
  if (to === 'home') return (vehicleTripTime(state, v) / 2) * k;
  if (to === 'dest') return (vehicleTripTime(state, v) / 2) * k * (from === 'depot' ? 1 : L.out[route][from]);
  if (from === 'depot') return marketHalf(state, v) * k * L.toDock[to];
  return marketHalf(state, v) * k * L.between;
}

/** Docks a truck visits for this load, in driving order (silo first towards the market, warehouse first towards the city). */
export function stopsFor(v: Pick<VehicleState, 'route' | 'job'>, plan: Record<string, number>): DockId[] {
  const need = new Set(Object.keys(plan).filter((p) => plan[p] > 0).map(dockOf));
  const order: DockId[] = !v.job && v.route === 'city' ? ['warehouse', 'silo'] : ['silo', 'warehouse'];
  return order.filter((d) => need.has(d));
}

/**
 * Expected length of a whole trip in seconds (driving, a full load at each dock,
 * unloading), without queues. For the UI and tests.
 */
export function vehicleRoundTrip(state: GameState, v: VehicleLike, stops: DockId[] = ['warehouse']): number {
  const T = TRUCK_TRIP;
  let t = 0, at: 'depot' | DockId = 'depot';
  for (const d of stops) {
    t += legTime(state, v, at, d) + T.dockIn + T.dockOut + loadSeconds(state, d) / stops.length;
    at = d;
  }
  return t + legTime(state, v, at, 'dest') + T.unloadSeconds + legTime(state, v, at, 'home');
}

/** What one unit sells for with this truck: route price × cold-chain bonus × the town market's stalls, favourites and fair. */
export function vehiclePrice(state: GameState, v: Pick<VehicleState, 'cls' | 'route'>, productId: string, now: number): number {
  const cold = PRODUCT_MAP[productId].cold ? VEHICLE_CLASSES[v.cls].coldMult : 1;
  return sellPrice(state, productId, now) * ROUTES[v.route].priceMult * cold * (v.route === 'market' ? marketPrice(state, productId, now).total : 1);
}

/** The next fleet slot (undefined when all five trucks are bought). */
export function nextFleetSlot(state: GameState): { depotLevel: number; cost: number } | undefined {
  return FLEET_SLOTS[state.fleet.length];
}

// ---- Freight train (v0.14) ---------------------------------------------------

export function trainCapacity(state: GameState, level?: number): number {
  const def = BUILDING_MAP.rail_station;
  const b = state.buildings.rail_station;
  if (!def?.rail || !b) return 0;
  const lv = level ?? Math.max(1, b.level);
  const R = def.rail;
  return Math.floor((R.baseCapacity + R.perLevel * (lv - 1)) * milestoneMults(def, lv).output * legacyTruckMult(state));
}

export function trainTripTime(state: GameState, level?: number): number {
  const def = BUILDING_MAP.rail_station;
  const b = state.buildings.rail_station;
  if (!def?.rail || !b) return Infinity;
  const lv = level ?? Math.max(1, b.level);
  return def.rail.tripTime / (milestoneMults(def, lv).speed * managerMult(def, b.manager, 'speed'));
}

/** Train price multiplier on the market price (city wholesale + level bonus). */
export function railPriceMult(state: GameState, level?: number): number {
  const def = BUILDING_MAP.rail_station;
  const b = state.buildings.rail_station;
  if (!def?.rail || !b) return 1;
  const lv = level ?? Math.max(1, b.level);
  return def.rail.priceMult * (1 + def.rail.priceBonusPerLevel * (lv - 1));
}

export function trainPrice(state: GameState, productId: string, now: number): number {
  return sellPrice(state, productId, now) * railPriceMult(state);
}

/** Units of a product the train may take right now (rail mode, keeps the reserve). */
export function railableAmount(state: GameState, productId: string): number {
  if (state.sell[productId] !== 'rail' || !state.buildings.rail_station?.built) return 0;
  const have = Math.floor(state.inventory[productId] ?? 0);
  return Math.max(0, have - Math.max(keepAmount(state, productId), Math.ceil(sellReserve(state, productId))));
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
    // v0.21: enough for the consumer's next cart load, so trucks don't sell it between trips
    for (const inp of def.recipe.inputs) if (inp.product === productId) reserve += Math.max(inp.amount * batchesPerCycle(state, id) * 2, cartCapacity(state, id, productId));
  }
  return reserve;
}

/** Units of a product the truck may ship right now. */
export function sellableAmount(state: GameState, productId: string): number {
  const mode = state.sell[productId];
  const have = Math.floor(state.inventory[productId] ?? 0);
  const keep = keepAmount(state, productId);
  if (mode === 'all') return Math.max(0, have - keep);
  if (mode === 'surplus') return Math.max(0, have - Math.max(keep, Math.ceil(sellReserve(state, productId))));
  return 0;
}

export function sellPrice(state: GameState, productId: string, now: number): number {
  return PRODUCT_MAP[productId].basePrice * marketMult(state) * globalProfitMult(state, now) * storagePriceMult(state, productId);
}

// ---- Export port --------------------------------------------------------------

/** Deterministic 0..1 hash of a string (FNV-1a + avalanche). */
function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function demandWindow(now: number): { w: number; f: number } {
  const x = now / 1000 / CONFIG.export.demandWindowSeconds;
  const w = Math.floor(x);
  return { w, f: x - w };
}

function windowDemand(productId: string, w: number): number {
  const { demandMin, demandMax } = CONFIG.export;
  return demandMin + (demandMax - demandMin) * hash01(`${productId}:${w}`);
}

/**
 * Export demand multiplier for a product at a wall-clock moment. Constant for
 * most of each window, then blends smoothly into the next window's value.
 * Pure function of time → identical live, offline and in tests.
 */
export function exportDemand(productId: string, now: number): number {
  const { w, f } = demandWindow(now);
  const b = CONFIG.export.blendFraction;
  const a = windowDemand(productId, w);
  if (f < 1 - b) return a;
  const k = (f - (1 - b)) / b;
  return a + (windowDemand(productId, w + 1) - a) * k * k * (3 - 2 * k);
}

/** Country currently paying the most for this product (flavour + ship flag). */
export function exportCountry(productId: string, now: number): CountryDef {
  const { w, f } = demandWindow(now);
  const ww = f >= 1 - CONFIG.export.blendFraction / 2 ? w + 1 : w;
  return COUNTRIES[Math.floor(hash01(`${productId}#${ww}`) * COUNTRIES.length)];
}

/** Seconds until the current demand window starts blending into the next. */
export function exportWindowRemaining(now: number): number {
  const { f } = demandWindow(now);
  return Math.max(0, (1 - CONFIG.export.blendFraction - f) * CONFIG.export.demandWindowSeconds);
}

/** Port export price multiplier (level bonus × milestones × manager). */
export function portPriceMult(state: GameState, level?: number): number {
  const def = BUILDING_MAP.port;
  const b = state.buildings.port;
  if (!def?.port || !b) return 1;
  const lv = level ?? Math.max(1, b.level);
  return (1 + def.port.priceBonusPerLevel * (lv - 1)) * managerMult(def, b.manager, 'price');
}

export function exportPrice(state: GameState, productId: string, now: number): number {
  return sellPrice(state, productId, now) * exportDemand(productId, now) * portPriceMult(state) * legacyExportMult(state);
}

export function shipCapacity(state: GameState, level?: number): number {
  const def = BUILDING_MAP.port;
  const lv = level ?? Math.max(1, state.buildings.port.level);
  const P = def.port!;
  return Math.floor((P.baseCapacity + P.perLevel * (lv - 1)) * milestoneMults(def, lv).output * legacyTruckMult(state));
}

export function shipTripTime(state: GameState, level?: number): number {
  const def = BUILDING_MAP.port;
  const lv = level ?? Math.max(1, state.buildings.port.level);
  return def.port!.tripTime / milestoneMults(def, lv).speed;
}

/** Units of a product the ship may take right now (export mode, keeps the reserve). */
export function exportableAmount(state: GameState, productId: string): number {
  if (state.sell[productId] !== 'export' || !state.buildings.port?.built) return 0;
  const have = Math.floor(state.inventory[productId] ?? 0);
  return Math.max(0, have - Math.max(keepAmount(state, productId), Math.ceil(sellReserve(state, productId))));
}

/** Reward multiplier for fulfilling contracts in a row (+10% per streak, capped). */
export function contractStreakMult(state: GameState): number {
  const c = CONFIG.contracts;
  return 1 + c.streakBonus * Math.min(state.contracts?.streak ?? 0, c.streakMax);
}

/** Gold actually paid for a contract right now (base reward × streak bonus). */
export function contractPayout(state: GameState, gold: number): number {
  return gold * contractStreakMult(state);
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
  return CONFIG.offline.baseCapSeconds + extra + (p ? p.level * p.effect.secondsPerLevel : 0) + cityPerk(state, 'offline');
}

/** Cycle time at an arbitrary level (for "next level" previews). */
function cycleTimeAt(state: GameState, id: string, level: number): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe) return Infinity;
  const m = milestoneMults(def, level);
  return def.recipe.cycleTime / (m.speed * managerMult(def, state.buildings[id].manager, 'speed') * legacySpeedMult(state) * (1 + cityPerk(state, 'speed')));
}

/** Output units per second at an arbitrary level, full input supply. */
export function outputRateAt(state: GameState, id: string, level: number): number {
  const def = BUILDING_MAP[id];
  if (!def.recipe) return 0;
  return (batchesPerCycle(state, id, level) * def.recipe.outputs[0].amount) / cycleTimeAt(state, id, level);
}
