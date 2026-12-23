import { payTax } from './city';
import { CONFIG, PRODUCT_MAP, TRUCK_TRIP } from '../../data';
import type { DockId } from '../../data';
import type { DeliveryState, GameState, VehicleState } from '../state';
import { dockCount, dockOf, legTime, loadSeconds, sellableAmount, stopsFor, vehicleCapacity, vehiclePrice } from '../economy';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

/**
 * The truck fleet (v0.20 trip): garage → loading dock(s) → market or city →
 * garage. Goods leave storage only while a truck is loading at a ramp; a ramp
 * serves one truck at a time, so extra trucks queue. Money arrives once the
 * load is unloaded at the destination.
 */

const total = (c: Record<string, number>) => { let n = 0; for (const p in c) n += c[p]; return n; };

/** Units other trucks still mean to pick up (planned, not yet loaded). */
function committed(state: GameState, productId: string, except?: VehicleState): number {
  let n = 0;
  for (const v of state.fleet) {
    if (v === except || (v.phase !== 'toDock' && v.phase !== 'queue' && v.phase !== 'loading')) continue;
    n += v.plan[productId] ?? 0;
  }
  return n;
}

/** v0.51: goods an open customer request asks for stay in the store until a truck takes that job. */
const promised = (s: GameState, p: string) => s.deliveries.list.reduce((n, d) => n + (d.product === p ? d.amount : 0), 0);

/** Units a truck may plan for now: sellable stock no other truck is on its way to fetch. */
export function freeToShip(state: GameState, productId: string): number {
  return Math.max(0, sellableAmount(state, productId) - committed(state, productId) - promised(state, productId));
}

function begin(ctx: SimContext, v: VehicleState, plan: Record<string, number>, value: number): void {
  v.plan = plan;
  v.stops = stopsFor(v, plan);
  v.stop = 0;
  v.sub = 0;
  v.cargo = {};
  v.cargoValue = value;
  v.phase = 'toDock';
  v.t = 0;
  v.waited = 0;
  ctx.bus?.emit('truckDepart', { id: v.id, cargo: plan, value });
}

/** Sends an idle truck to fetch the best-paying load it can carry. */
export function dispatchVehicle(ctx: SimContext, v: VehicleState): boolean {
  const s = ctx.state;
  if (v.phase !== 'idle') return false;
  let cap = vehicleCapacity(s, v);
  const candidates = Object.keys(s.inventory)
    .filter((p) => freeToShip(s, p) >= 1)
    .sort((a, b) => vehiclePrice(s, v, b, ctx.now) - vehiclePrice(s, v, a, ctx.now));
  if (candidates.length === 0) return false;
  const plan: Record<string, number> = {};
  let value = 0;
  for (const p of candidates) {
    if (cap <= 0) break;
    const take = Math.min(freeToShip(s, p), cap);
    if (take <= 0) continue;
    plan[p] = take;
    cap -= take;
    value += take * vehiclePrice(s, v, p, ctx.now);
  }
  v.job = null;
  begin(ctx, v, plan, value);
  return true;
}

/** Sends the first idle truck out (the classic "send truck" button). */
export function dispatchTruck(ctx: SimContext): boolean {
  const v = ctx.state.fleet.find((x) => x.phase === 'idle');
  return v ? dispatchVehicle(ctx, v) : false;
}

/** True when this idle truck can take this delivery right now. */
export function canServeDelivery(state: GameState, v: VehicleState, d: DeliveryState): boolean {
  return v.phase === 'idle' && vehicleCapacity(state, v) >= d.amount
    && Math.floor(state.inventory[d.product] ?? 0) - committed(state, d.product) >= d.amount;
}

/** Takes a customer's delivery: the request leaves the board, the truck fetches the goods and is paid on arrival. */
export function startDelivery(ctx: SimContext, v: VehicleState, reqId: string): boolean {
  const s = ctx.state;
  const d = s.deliveries.list.find((x) => x.id === reqId);
  if (!d || !canServeDelivery(s, v, d)) return false;
  s.deliveries.list = s.deliveries.list.filter((x) => x.id !== reqId);
  v.job = { customer: d.customer, product: d.product, amount: d.amount, gold: d.gold, gems: d.gems };
  begin(ctx, v, { [d.product]: d.amount }, d.gold);
  return true;
}

/** Products a truck may take at this dock right now, best price first, with how many of each. */
function loadable(ctx: SimContext, v: VehicleState, dock: DockId): [string, number][] {
  const s = ctx.state;
  const last = v.stop === v.stops.length - 1;
  const out: [string, number][] = [];
  for (const p in s.inventory) {
    if (dockOf(p) !== dock) continue;
    const planned = v.plan[p] ?? 0;
    if (v.job) {
      if (planned > 0) out.push([p, Math.min(planned, Math.floor(s.inventory[p]))]);
      continue;
    }
    // On the last stop a truck tops up with whatever else is for sale here.
    const avail = Math.max(0, sellableAmount(s, p) - committed(s, p, v) - promised(s, p));
    const n = last ? avail : Math.min(planned, avail);
    if (n > 0) out.push([p, n]);
  }
  return out.sort((a, b) => vehiclePrice(ctx.state, v, b[0], ctx.now) - vehiclePrice(ctx.state, v, a[0], ctx.now));
}

/** Moves up to `n` units from storage onto the truck. Returns units moved. */
function load(ctx: SimContext, v: VehicleState, list: [string, number][], n: number): number {
  const s = ctx.state;
  let moved = 0;
  for (const [p, max] of list) {
    if (moved >= n) break;
    const k = Math.min(max, n - moved);
    if (k <= 0) continue;
    s.inventory[p] -= k;
    v.cargo[p] = (v.cargo[p] ?? 0) + k;
    if (v.plan[p]) v.plan[p] = Math.max(0, v.plan[p] - k);
    moved += k;
  }
  return moved;
}

/** At the dock: reverse in, load (forklift speed), pull out. Returns the time left over. */
function advanceLoading(ctx: SimContext, v: VehicleState, time: number): number {
  const s = ctx.state, T = TRUCK_TRIP;
  const dock = v.stops[v.stop];
  if (v.sub === 0) {
    const need = T.dockIn - v.t;
    if (time < need) { v.t += time; return 0; }
    time -= need;
    v.sub = 1; v.t = 0; v.waited = 0;
    ctx.bus?.emit('truckDocked', { id: v.id, dock });
  }
  if (v.sub === 1) {
    const cap = vehicleCapacity(s, v);
    const ls = loadSeconds(s, dock);
    const rate = cap / ls;
    for (let guard = 0; guard < 100; guard++) {
      const list = loadable(ctx, v, dock);
      const can = Math.min(cap - total(v.cargo), list.reduce((a, x) => a + x[1], 0));
      if (can <= 0) {
        // a delivery waits a while for goods that went into production meanwhile
        const short = v.job && total(v.cargo) < v.job.amount;
        if (short && v.t < ls + T.jobWaitSeconds) {
          const step = Math.min(time, ls + T.jobWaitSeconds - v.t);
          v.t += step; time -= step;
          if (time <= 0) return 0;
          continue;
        }
        v.sub = 2; v.t = 0;
        ctx.bus?.emit('truckLoaded', { id: v.id, dock });
        break;
      }
      // units the forklift has had time for, minus what is already aboard from this dock
      const due = Math.floor(rate * (v.t + time) + 1e-9) - v.waited;
      if (due >= can) {
        const need = Math.max(0, (v.waited + can) / rate - v.t);
        time -= need; v.t += need;
        v.waited += load(ctx, v, list, can);
        continue;
      }
      if (due > 0) v.waited += load(ctx, v, list, due);
      v.t += time;
      return 0;
    }
    if (v.sub === 1) return 0;
  }
  const need = T.dockOut - v.t;
  if (time < need) { v.t += time; return 0; }
  time -= need;
  v.t = 0; v.sub = 0; v.waited = 0;
  v.stop += 1;
  if (v.stop < v.stops.length) { v.phase = 'toDock'; return time; }
  v.plan = {};
  v.cargoValue = v.job ? v.job.gold : Object.keys(v.cargo).reduce((a, p) => a + v.cargo[p] * vehiclePrice(s, v, p, ctx.now), 0);
  v.phase = 'out';
  return time;
}

function sellCargo(ctx: SimContext, v: VehicleState): void {
  const s = ctx.state;
  let revenue = 0;
  let xp = 0;
  for (const p in v.cargo) {
    const n = v.cargo[p];
    const gold = v.job ? 0 : n * vehiclePrice(s, v, p, ctx.now);
    revenue += gold;
    if (gold && v.route === 'market') s.market.book[p] = (s.market.book[p] ?? 0) + gold;
    xp += n * PRODUCT_MAP[p].xp;
    addStat(s, `sold_${p}`, n);
    addStat(s, 'sold_total', n);
  }
  if (v.job) {
    const job = v.job;
    const got = Math.min(1, total(v.cargo) / job.amount);
    revenue = job.gold * got;
    const gems = got >= 1 ? job.gems : 0;
    s.gems += gems;
    addStat(s, 'deliveries', 1);
    ctx.bus?.emit('deliveryDone', { id: v.id, customer: job.customer, product: job.product, gold: revenue, gems });
  } else if (v.route === 'city') addStat(s, 'cityTrips', 1);
  earnGold(ctx, revenue);
  payTax(ctx, revenue);
  addXp(ctx, xp);
  if (revenue > 0) ctx.bus?.emit('sold', { id: v.id, revenue, cargo: v.cargo, route: v.job ? 'delivery' : v.route });
  v.cargo = {};
  v.cargoValue = 0;
}

export function advanceVehicle(ctx: SimContext, v: VehicleState, dt: number): void {
  const s = ctx.state, T = TRUCK_TRIP;
  const depot = s.buildings.truck_depot;
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (v.phase === 'idle') {
      // The logistics manager takes customer deliveries first: they pay best.
      if (depot.manager && s.deliveries.list.length) {
        const d = s.deliveries.list.find((x) => x.expiresAt > ctx.now && canServeDelivery(s, v, x));
        if (d && startDelivery(ctx, v, d.id)) continue;
      }
      if (!depot.worker) return;
      const sellable = Object.keys(s.inventory).reduce((a, p) => a + freeToShip(s, p), 0);
      if (sellable <= 0) { v.waited = 0; return; }
      if (sellable < vehicleCapacity(s, v) && v.waited < CONFIG.truckAutoWaitSeconds) {
        const step = Math.min(time, CONFIG.truckAutoWaitSeconds - v.waited);
        v.waited += step;
        time -= step;
        continue;
      }
      if (!dispatchVehicle(ctx, v)) return;
      continue;
    }
    if (v.phase === 'toDock') {
      const from = v.stop === 0 ? 'depot' : v.stops[v.stop - 1];
      const need = legTime(s, v, from, v.stops[v.stop]) - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      v.phase = 'queue'; v.t = 0;
    }
    if (v.phase === 'queue') {
      const dock = v.stops[v.stop];
      const busy = s.fleet.filter((x) => x !== v && x.phase === 'loading' && x.stops[x.stop] === dock).length;
      if (busy >= dockCount(s, dock)) {
        if (v.t === 0) ctx.bus?.emit('truckQueued', { id: v.id, dock });
        v.t += time;
        return;
      }
      v.phase = 'loading'; v.t = 0; v.sub = 0; v.waited = 0;
    }
    if (v.phase === 'loading') {
      time = advanceLoading(ctx, v, time);
      continue;
    }
    if (v.phase === 'out') {
      const need = legTime(s, v, v.stops[v.stops.length - 1] ?? 'depot', 'dest') - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      v.phase = 'unloading'; v.t = 0;
    }
    if (v.phase === 'unloading') {
      const need = T.unloadSeconds - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      sellCargo(ctx, v);
      v.phase = 'back'; v.t = 0;
    }
    if (v.phase === 'back') {
      const need = legTime(s, v, 'depot', 'home') - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      v.phase = 'idle';
      v.t = 0;
      v.job = null;
      v.stops = [];
      v.stop = 0;
      addStat(s, 'trips', 1);
      ctx.bus?.emit('truckReturn', { id: v.id });
    }
  }
}

// ---- Freight train ------------------------------------------------------------

/** Loads the freight train with rail-mode goods, best price first. */
