import { BUILDINGS, BUILDING_MAP, CONFIG, PRODUCT_MAP, STAGES } from '../data';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from './events';
import type { GameState } from './state';
import {
  batchesPerCycle, contractPayout, cycleTime, exportCountry, exportPrice, exportableAmount, freeSpaceFor, sellableAmount, sellPrice, shipCapacity, shipTripTime, truckCapacity,
  truckTripTime, xpForLevel,
} from './economy';

/**
 * Deterministic production simulation. Advances every building, the truck and
 * derived progression (stage, XP) by `dt` seconds. Used for live play, offline
 * catch-up and time warps alike, so all three stay consistent.
 */
export interface SimContext {
  state: GameState;
  /** Wall-clock ms of the simulated moment (boost expiry etc.). */
  now: number;
  bus?: EventBus<GameEvents>;
  /** Accumulates revenue for income tracking / offline reports. */
  revenue: number;
}

export function addStat(state: GameState, key: string, v: number): void {
  state.stats[key] = (state.stats[key] ?? 0) + v;
}

/** Moves pending output into storage. Returns true when everything fitted. */
export function collectPending(ctx: SimContext, id: string, manual: boolean): boolean {
  const b = ctx.state.buildings[id];
  let all = true;
  let any = false;
  for (const p in b.pending) {
    const amt = b.pending[p];
    if (amt <= 0) continue;
    const take = Math.min(amt, freeSpaceFor(ctx.state, p));
    if (take > 0) {
      ctx.state.inventory[p] += take;
      b.pending[p] = amt - take;
      any = true;
      ctx.bus?.emit('collected', { building: id, product: p, amount: take, manual });
    }
    if (b.pending[p] > 0) all = false;
    else delete b.pending[p];
  }
  if (any && manual) addStat(ctx.state, 'taps', 1);
  if (!all) ctx.bus?.emit('storageFull', { category: PRODUCT_MAP[Object.keys(b.pending)[0]]?.category ?? 'raw' });
  return all;
}

export function hasPending(state: GameState, id: string): boolean {
  const p = state.buildings[id].pending;
  for (const k in p) if (p[k] > 0) return true;
  return false;
}

function tryStartCycle(ctx: SimContext, id: string): boolean {
  const def = BUILDING_MAP[id];
  const b = ctx.state.buildings[id];
  const recipe = def.recipe!;
  let batches = batchesPerCycle(ctx.state, id);
  for (const inp of recipe.inputs) batches = Math.min(batches, Math.floor(ctx.state.inventory[inp.product] / inp.amount));
  if (batches < 1) return false;
  for (const inp of recipe.inputs) ctx.state.inventory[inp.product] -= inp.amount * batches;
  b.batches = batches;
  b.running = true;
  b.progress = 0;
  return true;
}

function advanceProducer(ctx: SimContext, id: string, dt: number): void {
  const def = BUILDING_MAP[id];
  const b = ctx.state.buildings[id];
  const ct = cycleTime(ctx.state, id);
  let time = dt;
  // Bounded loop so very large dt (offline) still produces many cycles.
  for (let guard = 0; guard < 10_000; guard++) {
    if (hasPending(ctx.state, id)) {
      if (!b.worker) return; // waiting for a manual tap
      if (!collectPending(ctx, id, false)) return; // storage full
    }
    if (!b.running && !tryStartCycle(ctx, id)) return; // no inputs
    const need = ct - b.progress;
    if (time < need) {
      b.progress += time;
      return;
    }
    time -= need;
    b.running = false;
    b.progress = 0;
    for (const out of def.recipe!.outputs) {
      const amount = out.amount * b.batches;
      b.pending[out.product] = (b.pending[out.product] ?? 0) + amount;
      addStat(ctx.state, `produced_${out.product}`, amount);
      ctx.bus?.emit('produced', { building: id, product: out.product, amount });
    }
    b.batches = 0;
    if (time <= 0 && !b.worker) return;
  }
}

/** Loads the truck with the most valuable sellable goods. Returns false if nothing to ship. */
export function dispatchTruck(ctx: SimContext): boolean {
  const s = ctx.state;
  const t = s.truck;
  if (t.phase !== 'idle') return false;
  let cap = truckCapacity(s);
  const candidates = Object.keys(s.inventory)
    .filter((p) => sellableAmount(s, p) >= 1)
    .sort((a, b) => PRODUCT_MAP[b].basePrice - PRODUCT_MAP[a].basePrice);
  if (candidates.length === 0) return false;
  const cargo: Record<string, number> = {};
  let value = 0;
  for (const p of candidates) {
    if (cap <= 0) break;
    const take = Math.min(sellableAmount(s, p), cap);
    if (take <= 0) continue;
    s.inventory[p] -= take;
    cargo[p] = take;
    cap -= take;
    value += take * sellPrice(s, p, ctx.now);
  }
  t.cargo = cargo;
  t.cargoValue = value;
  t.phase = 'out';
  t.t = 0;
  t.waited = 0;
  ctx.bus?.emit('truckDepart', { cargo, value });
  return true;
}

function sellCargo(ctx: SimContext): void {
  const s = ctx.state;
  let revenue = 0;
  let xp = 0;
  for (const p in s.truck.cargo) {
    const n = s.truck.cargo[p];
    revenue += n * sellPrice(s, p, ctx.now);
    xp += n * PRODUCT_MAP[p].xp;
    addStat(s, `sold_${p}`, n);
    addStat(s, 'sold_total', n);
  }
  earnGold(ctx, revenue);
  addXp(ctx, xp);
  ctx.bus?.emit('sold', { revenue, cargo: s.truck.cargo });
  s.truck.cargo = {};
  s.truck.cargoValue = 0;
}

export function earnGold(ctx: SimContext, amount: number): void {
  const s = ctx.state;
  s.gold += amount;
  s.run.earned += amount;
  ctx.revenue += amount;
  addStat(s, 'totalEarned', amount);
  checkStage(ctx);
}

export function addXp(ctx: SimContext, amount: number): void {
  const s = ctx.state;
  s.xp += amount;
  for (let guard = 0; guard < 100 && s.xp >= xpForLevel(s.level); guard++) {
    s.xp -= xpForLevel(s.level);
    s.level += 1;
    const gems = CONFIG.xp.levelUpGems;
    s.gems += gems;
    ctx.bus?.emit('levelUp', { level: s.level, gems });
  }
}

export function checkStage(ctx: SimContext): void {
  const s = ctx.state;
  for (;;) {
    const next = STAGES.find((st) => st.id === s.stage + 1);
    if (!next || s.run.earned < next.earningsRequired) return;
    s.stage = next.id;
    ctx.bus?.emit('stageUp', { stage: next.id });
  }
}

function advanceTruck(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  const t = s.truck;
  const depot = s.buildings.truck_depot;
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (t.phase === 'idle') {
      if (!depot.worker) return;
      const sellable = Object.keys(s.inventory).reduce((a, p) => a + sellableAmount(s, p), 0);
      if (sellable <= 0) { t.waited = 0; return; }
      if (sellable < truckCapacity(s) && t.waited < CONFIG.truckAutoWaitSeconds) {
        const step = Math.min(time, CONFIG.truckAutoWaitSeconds - t.waited);
        t.waited += step;
        time -= step;
        continue;
      }
      if (!dispatchTruck(ctx)) return;
    }
    const trip = truckTripTime(s);
    const half = trip / 2;
    if (t.phase === 'out') {
      const need = half - t.t;
      if (time < need) { t.t += time; return; }
      time -= need;
      t.t = half;
      sellCargo(ctx);
      t.phase = 'back';
    }
    if (t.phase === 'back') {
      const need = trip - t.t;
      if (time < need) { t.t += time; return; }
      time -= need;
      t.phase = 'idle';
      t.t = 0;
      addStat(s, 'trips', 1);
      ctx.bus?.emit('truckReturn', {});
    }
  }
}

/** Loads the ship with export-mode goods, best export price first. Value is locked now. */
export function dispatchShip(ctx: SimContext): boolean {
  const s = ctx.state;
  const sh = s.ship;
  if (sh.phase !== 'idle' || !s.buildings.port?.built) return false;
  let cap = shipCapacity(s);
  const candidates = Object.keys(s.inventory)
    .filter((p) => exportableAmount(s, p) >= 1)
    .sort((a, b) => exportPrice(s, b, ctx.now) - exportPrice(s, a, ctx.now));
  if (candidates.length === 0) return false;
  // Goods for the active contract are loaded first.
  const con = s.contracts.active && !s.contracts.active.shipped ? s.contracts.active : null;
  if (con) {
    const i = candidates.indexOf(con.product);
    if (i > 0) candidates.unshift(candidates.splice(i, 1)[0]);
  }
  const cargo: Record<string, number> = {};
  let value = 0;
  sh.contract = false;
  for (const p of candidates) {
    if (cap <= 0) break;
    const take = Math.min(exportableAmount(s, p), cap);
    if (con && p === con.product) {
      // Contract goods: load what the contract still needs; any surplus sells normally below.
      const need = Math.max(0, con.amount - con.progress);
      const forContract = Math.min(take, need);
      if (forContract > 0) {
        con.progress += forContract;
        if (con.progress >= con.amount) con.shipped = true;
        sh.contract = true;
      }
    }
    if (take <= 0) continue;
    s.inventory[p] -= take;
    cargo[p] = take;
    cap -= take;
    value += take * exportPrice(s, p, ctx.now);
  }
  sh.cargo = cargo;
  sh.cargoValue = value;
  sh.country = sh.contract && con ? con.country : exportCountry(candidates[0], ctx.now).id;
  sh.phase = 'out';
  sh.t = 0;
  sh.waited = 0;
  ctx.bus?.emit('shipDepart', { cargo, value, country: sh.country });
  return true;
}

function sellShipCargo(ctx: SimContext): void {
  const s = ctx.state;
  const sh = s.ship;
  let xp = 0;
  for (const p in sh.cargo) {
    const n = sh.cargo[p];
    xp += n * PRODUCT_MAP[p].xp;
    addStat(s, `sold_${p}`, n);
    addStat(s, 'sold_total', n);
    addStat(s, 'exported_total', n);
  }
  const revenue = sh.cargoValue;
  addStat(s, 'exportEarned', revenue);
  earnGold(ctx, revenue);
  addXp(ctx, xp);
  ctx.bus?.emit('shipSold', { revenue, cargo: sh.cargo, country: sh.country });
  const con = s.contracts.active;
  if (sh.contract && con?.shipped) completeContract(ctx);
  sh.cargo = {};
  sh.cargoValue = 0;
  sh.contract = false;
}

/** Restores the product's sell mode if the player left it on "export" for the contract. */
function releaseContractProduct(state: GameState, product: string, prevMode?: GameState['sell'][string]): void {
  if (prevMode && state.sell[product] === 'export') state.sell[product] = prevMode;
}

function completeContract(ctx: SimContext): void {
  const s = ctx.state;
  const con = s.contracts.active!;
  const gold = contractPayout(s, con.gold);
  s.contracts.streak += 1;
  s.contracts.active = null;
  s.contracts.nextOfferAt = Math.min(s.contracts.nextOfferAt, ctx.now + CONFIG.contracts.offerRefreshSeconds * 1000);
  releaseContractProduct(s, con.product, con.prevMode);
  earnGold(ctx, gold);
  s.gems += con.gems;
  addStat(s, 'contracts', 1);
  addStat(s, 'contractEarned', gold);
  ctx.bus?.emit('contractDone', { country: con.country, product: con.product, gold, gems: con.gems, streak: s.contracts.streak });
}

/** Ends the active contract unfulfilled (deadline or player abandons). Breaks the streak. */
export function failContract(ctx: SimContext, reason: 'expired' | 'abandoned'): void {
  const s = ctx.state;
  const con = s.contracts.active;
  if (!con) return;
  s.contracts.active = null;
  s.contracts.streak = 0;
  s.contracts.nextOfferAt = Math.min(s.contracts.nextOfferAt, ctx.now + CONFIG.contracts.offerRefreshSeconds * 1000);
  releaseContractProduct(s, con.product, con.prevMode);
  ctx.bus?.emit('contractFailed', { country: con.country, product: con.product, reason });
}

function advanceShip(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  const sh = s.ship;
  const port = s.buildings.port;
  if (!port?.built) return;
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (sh.phase === 'idle') {
      if (!port.worker) return;
      const ready = Object.keys(s.inventory).reduce((a, p) => a + exportableAmount(s, p), 0);
      if (ready <= 0) { sh.waited = 0; return; }
      const { autoWaitSeconds, autoMinFill } = CONFIG.export;
      if (ready < shipCapacity(s) * autoMinFill && sh.waited < autoWaitSeconds) {
        const step = Math.min(time, autoWaitSeconds - sh.waited);
        sh.waited += step;
        time -= step;
        continue;
      }
      if (!dispatchShip(ctx)) return;
    }
    const trip = shipTripTime(s);
    const half = trip / 2;
    if (sh.phase === 'out') {
      const need = half - sh.t;
      if (time < need) { sh.t += time; return; }
      time -= need;
      sh.t = half;
      sellShipCargo(ctx);
      sh.phase = 'back';
    }
    if (sh.phase === 'back') {
      const need = trip - sh.t;
      if (time < need) { sh.t += time; return; }
      time -= need;
      sh.phase = 'idle';
      sh.t = 0;
      addStat(s, 'voyages', 1);
      ctx.bus?.emit('shipReturn', {});
    }
  }
}

export function simulate(ctx: SimContext, dt: number): void {
  for (const def of BUILDINGS) {
    if (def.kind !== 'producer') continue;
    if (!ctx.state.buildings[def.id].built) continue;
    advanceProducer(ctx, def.id, dt);
  }
  advanceTruck(ctx, dt);
  advanceShip(ctx, dt);
  const con = ctx.state.contracts.active;
  // Once every unit is aboard the contract is safe; the payout arrives with the ship.
  if (con && !con.shipped && ctx.now > con.expiresAt) failContract(ctx, 'expired');
}

/**
 * Fast-forwards `seconds` of play in coarse steps (offline progress, time warps).
 * Only automated buildings keep working – exactly like the live game.
 */
export function fastForward(state: GameState, startNow: number, seconds: number): { revenue: number; produced: Record<string, number> } {
  const before: Record<string, number> = {};
  for (const k in state.stats) if (k.startsWith('produced_')) before[k] = state.stats[k];
  const ctx: SimContext = { state, now: startNow, revenue: 0 };
  const steps = Math.min(CONFIG.offline.maxSimSteps, Math.max(1, Math.ceil(seconds)));
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    ctx.now = startNow + (i + 1) * dt * 1000;
    simulate(ctx, dt);
  }
  const produced: Record<string, number> = {};
  for (const k in state.stats) {
    if (!k.startsWith('produced_')) continue;
    const d = state.stats[k] - (before[k] ?? 0);
    if (d > 0) produced[k.slice(9)] = d;
  }
  return { revenue: ctx.revenue, produced };
}
