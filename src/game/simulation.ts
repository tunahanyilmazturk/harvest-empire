import { BUILDINGS, CONFIG } from '../data';
import type { GameState } from './state';
import { type SimContext } from './systems/context';
import { advanceProducer } from './systems/production';
import { advanceCart, hasCart } from './systems/carts';
import { advanceVehicle } from './systems/fleet';
import { advanceShip, failContract } from './systems/port';
import { advanceTrain } from './systems/rail';
import { advanceCity } from './systems/city';
import { advanceOrders } from './systems/orders';

/**
 * Deterministic simulation orchestrator. Each feature lives in its own system
 * module under `systems/` (production, fleet, port, rail); this file runs them
 * in a fixed order for live play, offline catch-up and time warps alike.
 *
 * Adding a system: write `advanceX(ctx, dt)` in `systems/x.ts`, call it from
 * `simulate` below and re-export its public actions here.
 */
export * from './systems/context';
export * from './systems/production';
export { cartSource, cartSources, cartCapacity, cartRound, cartLeg, cartSpeed, cartSupply, inputLimit, hasCart, nextCartUpgrade } from './systems/carts';
export { dispatchVehicle, dispatchTruck, canServeDelivery, startDelivery, freeToShip } from './systems/fleet';
export { dispatchShip, failContract } from './systems/port';
export { dispatchTrain } from './systems/rail';

export function simulate(ctx: SimContext, dt: number): void {
  for (const def of BUILDINGS) {
    if (def.kind !== 'producer') continue;
    if (!ctx.state.buildings[def.id].built) continue;
    if (hasCart(def.id)) advanceCart(ctx, def.id, dt);
    advanceProducer(ctx, def.id, dt);
  }
  advanceOrders(ctx); // before the trucks, which sell whatever is left
  for (const v of ctx.state.fleet) advanceVehicle(ctx, v, dt);
  advanceShip(ctx, dt);
  advanceTrain(ctx, dt);
  advanceCity(ctx, dt);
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
