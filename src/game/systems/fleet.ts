import { CONFIG, PRODUCT_MAP } from '../../data';
import type { DeliveryState, GameState, VehicleState } from '../state';
import { sellableAmount, vehicleCapacity, vehiclePrice, vehicleTripTime } from '../economy';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

export function dispatchVehicle(ctx: SimContext, v: VehicleState): boolean {
  const s = ctx.state;
  if (v.phase !== 'idle') return false;
  let cap = vehicleCapacity(s, v);
  const candidates = Object.keys(s.inventory)
    .filter((p) => sellableAmount(s, p) >= 1)
    .sort((a, b) => vehiclePrice(s, v, b, ctx.now) - vehiclePrice(s, v, a, ctx.now));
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
    value += take * vehiclePrice(s, v, p, ctx.now);
  }
  v.job = null;
  v.cargo = cargo;
  v.cargoValue = value;
  v.phase = 'out';
  v.t = 0;
  v.waited = 0;
  ctx.bus?.emit('truckDepart', { id: v.id, cargo, value });
  return true;
}

/** Sends the first idle truck to market (the classic "send truck" button). */
export function dispatchTruck(ctx: SimContext): boolean {
  const v = ctx.state.fleet.find((x) => x.phase === 'idle');
  return v ? dispatchVehicle(ctx, v) : false;
}

/** True when this idle truck can take this delivery right now. */
export function canServeDelivery(state: GameState, v: VehicleState, d: DeliveryState): boolean {
  return v.phase === 'idle' && vehicleCapacity(state, v) >= d.amount && (state.inventory[d.product] ?? 0) >= d.amount;
}

/** Loads a customer's delivery onto a truck. The request leaves the board; it pays on arrival. */
export function startDelivery(ctx: SimContext, v: VehicleState, reqId: string): boolean {
  const s = ctx.state;
  const d = s.deliveries.list.find((x) => x.id === reqId);
  if (!d || !canServeDelivery(s, v, d)) return false;
  s.inventory[d.product] -= d.amount;
  s.deliveries.list = s.deliveries.list.filter((x) => x.id !== reqId);
  v.job = { customer: d.customer, product: d.product, amount: d.amount, gold: d.gold, gems: d.gems };
  v.cargo = { [d.product]: d.amount };
  v.cargoValue = d.gold;
  v.phase = 'out';
  v.t = 0;
  v.waited = 0;
  ctx.bus?.emit('truckDepart', { id: v.id, cargo: v.cargo, value: d.gold });
  return true;
}

function sellCargo(ctx: SimContext, v: VehicleState): void {
  const s = ctx.state;
  let revenue = 0;
  let xp = 0;
  for (const p in v.cargo) {
    const n = v.cargo[p];
    revenue += v.job ? 0 : n * vehiclePrice(s, v, p, ctx.now);
    xp += n * PRODUCT_MAP[p].xp;
    addStat(s, `sold_${p}`, n);
    addStat(s, 'sold_total', n);
  }
  if (v.job) {
    const job = v.job;
    revenue = job.gold;
    s.gems += job.gems;
    addStat(s, 'deliveries', 1);
    ctx.bus?.emit('deliveryDone', { id: v.id, customer: job.customer, product: job.product, gold: job.gold, gems: job.gems });
  } else if (v.route === 'city') addStat(s, 'cityTrips', 1);
  earnGold(ctx, revenue);
  addXp(ctx, xp);
  ctx.bus?.emit('sold', { id: v.id, revenue, cargo: v.cargo, route: v.job ? 'delivery' : v.route });
  v.cargo = {};
  v.cargoValue = 0;
}

export function advanceVehicle(ctx: SimContext, v: VehicleState, dt: number): void {
  const s = ctx.state;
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
      const sellable = Object.keys(s.inventory).reduce((a, p) => a + sellableAmount(s, p), 0);
      if (sellable <= 0) { v.waited = 0; return; }
      if (sellable < vehicleCapacity(s, v) && v.waited < CONFIG.truckAutoWaitSeconds) {
        const step = Math.min(time, CONFIG.truckAutoWaitSeconds - v.waited);
        v.waited += step;
        time -= step;
        continue;
      }
      if (!dispatchVehicle(ctx, v)) return;
    }
    const trip = vehicleTripTime(s, v);
    const half = trip / 2;
    if (v.phase === 'out') {
      const need = half - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      v.t = half;
      sellCargo(ctx, v);
      v.phase = 'back';
    }
    if (v.phase === 'back') {
      const need = trip - v.t;
      if (time < need) { v.t += time; return; }
      time -= need;
      v.phase = 'idle';
      v.t = 0;
      v.job = null;
      addStat(s, 'trips', 1);
      ctx.bus?.emit('truckReturn', { id: v.id });
    }
  }
}

// ---- Freight train ------------------------------------------------------------

/** Loads the freight train with rail-mode goods, best price first. */
