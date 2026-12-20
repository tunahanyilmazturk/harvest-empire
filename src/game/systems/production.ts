import { BUILDING_MAP, PRODUCT_MAP } from '../../data';
import type { GameState } from '../state';
import { batchesPerCycle, cycleTime, freeSpaceFor } from '../economy';
import type { SimContext } from './context';
import { addStat } from './context';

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
  // v0.21: inputs come only from the heap the building's own cart has brought
  for (const inp of recipe.inputs) batches = Math.min(batches, Math.floor((b.input[inp.product] ?? 0) / inp.amount));
  if (batches < 1) return false;
  for (const inp of recipe.inputs) b.input[inp.product] -= inp.amount * batches;
  b.batches = batches;
  b.running = true;
  b.progress = 0;
  return true;
}

export function advanceProducer(ctx: SimContext, id: string, dt: number): void {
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
      if (def.chain === 'signature') addStat(ctx.state, 'produced_signature', amount);
      ctx.bus?.emit('produced', { building: id, product: out.product, amount });
    }
    b.batches = 0;
    if (time <= 0 && !b.worker) return;
  }
}

/** Loads a truck with the goods it sells best (route + cold chain). Returns false if nothing to ship. */
