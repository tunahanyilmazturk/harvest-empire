import { BUILDINGS, BUILDING_MAP, CART } from '../../data';
import type { GameState } from '../state';
import { batchesPerCycle, cycleTime, dockOf } from '../economy';
import { routeBetween } from '../../render/world/roadGraph';
import type { SimContext } from './context';
import { addStat } from './context';

/**
 * Building carts (v0.21). A processing building's cart drives the road graph
 * to the building that makes an input, loads it there and brings it home to
 * the building's input heap; production only consumes that heap.
 *
 * The source is the nearest built building that produces the input (its
 * share of the stock is fetched there: the wheat field hands over wheat from
 * its yard and the Ambar alike); without one the cart goes to the storage the
 * input lives in. A load is sized from how fast the building uses the input
 * and how long the cart's full round of sources takes, so a well supplied
 * building never waits for long, but far sources and many inputs show.
 *
 * `routeBetween` is pure data (road graph from the drawn road network), so
 * the simulation and the renderer share the same distances.
 */

const producersOf = new Map<string, string[]>();
for (const b of BUILDINGS) for (const o of b.recipe?.outputs ?? []) {
  const list = producersOf.get(o.product) ?? [];
  list.push(b.id);
  producersOf.set(o.product, list);
}

export function hasCart(id: string): boolean {
  return (BUILDING_MAP[id].recipe?.inputs.length ?? 0) > 0;
}

/** Where the cart of `id` fetches `product`. */
export function cartSource(state: GameState, id: string, product: string): string {
  let best: string | null = null, bl = Infinity;
  for (const p of producersOf.get(product) ?? []) {
    if (p === id || !state.buildings[p]?.built) continue;
    const l = routeBetween(id, p).len;
    if (l < bl) { bl = l; best = p; }
  }
  return best ?? dockOf(product);
}

/** One-way driving time from `id` to `src`. */
export function cartLeg(id: string, src: string): number {
  return routeBetween(id, src).len / CART.speed;
}

/** Distinct sources of the building's inputs, each with the inputs fetched there. */
export function cartSources(state: GameState, id: string): { src: string; products: string[] }[] {
  const out: { src: string; products: string[] }[] = [];
  for (const inp of BUILDING_MAP[id].recipe?.inputs ?? []) {
    const src = cartSource(state, id, inp.product);
    const e = out.find((x) => x.src === src);
    if (e) e.products.push(inp.product);
    else out.push({ src, products: [inp.product] });
  }
  return out;
}

/** Seconds for one cart round to every source. */
export function cartRound(state: GameState, id: string): number {
  let t = 0;
  for (const s of cartSources(state, id)) t += 2 * cartLeg(id, s.src) + CART.loadSeconds + CART.unloadSeconds;
  return t;
}

/** Units of `product` one cart load carries. */
export function cartCapacity(state: GameState, id: string, product: string): number {
  const inp = BUILDING_MAP[id].recipe!.inputs.find((i) => i.product === product)!;
  const perCycle = inp.amount * batchesPerCycle(state, id);
  const demand = perCycle / cycleTime(state, id);
  return Math.ceil(Math.max(perCycle * CART.minCycles, demand * cartRound(state, id) * CART.capacityFactor));
}

/** Most of `product` the building's input heap holds. */
export function inputLimit(state: GameState, id: string, product: string): number {
  return cartCapacity(state, id, product) * CART.bufferLoads;
}

/** Units of `product` the cart can pick up at `src`. */
function available(state: GameState, src: string, product: string): number {
  const sb = state.buildings[src];
  // a building with a worker hands over its finished output too (without one it waits for a tap)
  const pend = sb?.worker ? (sb.pending[product] ?? 0) : 0;
  return Math.floor((state.inventory[product] ?? 0) + pend);
}

function take(state: GameState, src: string, product: string, amount: number): void {
  const sb = state.buildings[src];
  if (sb?.worker && sb.pending[product] > 0) {
    const p = Math.min(amount, sb.pending[product]);
    sb.pending[product] -= p;
    if (sb.pending[product] <= 0) delete sb.pending[product];
    amount -= p;
  }
  state.inventory[product] -= amount;
}

/** The input to fetch next: the emptiest heap that has room for a load and stock to fetch. */
function nextProduct(state: GameState, id: string): string | null {
  const b = state.buildings[id];
  let best: string | null = null, br = Infinity;
  for (const inp of BUILDING_MAP[id].recipe!.inputs) {
    const p = inp.product;
    const have = b.input[p] ?? 0;
    const lim = inputLimit(state, id, p);
    if (have > lim - cartCapacity(state, id, p) * 0.5) continue; // still well stocked
    if (available(state, cartSource(state, id, p), p) < 1) continue;
    const r = have / lim;
    if (r < br) { br = r; best = p; }
  }
  return best;
}

export function advanceCart(ctx: SimContext, id: string, dt: number): void {
  const s = ctx.state;
  const b = s.buildings[id];
  const c = b.cart;
  let time = dt;
  for (let guard = 0; guard < 64 && time > 0; guard++) {
    if (c.phase === 'idle') {
      if (c.t > 0) {
        const w = Math.min(c.t, time);
        c.t -= w; time -= w;
        if (c.t > 0) return;
      }
      const p = nextProduct(s, id);
      if (!p) return;
      c.src = cartSource(s, id, p);
      c.phase = 'out'; c.t = 0;
      ctx.bus?.emit('cartDepart', { building: id, src: c.src });
      continue;
    }
    const need = c.phase === 'out' || c.phase === 'back' ? cartLeg(id, c.src!) : c.phase === 'load' ? CART.loadSeconds : CART.unloadSeconds;
    if (c.t + time < need) { c.t += time; return; }
    time -= need - c.t;
    c.t = 0;
    if (c.phase === 'out') {
      // load everything this source supplies, as far as the heap has room
      for (const sp of cartSources(s, id)) {
        if (sp.src !== c.src) continue;
        for (const p of sp.products) {
          const room = inputLimit(s, id, p) - (b.input[p] ?? 0);
          const amt = Math.max(0, Math.min(cartCapacity(s, id, p), room, available(s, c.src, p)));
          if (amt <= 0) continue;
          take(s, c.src, p, amt);
          c.cargo[p] = (c.cargo[p] ?? 0) + amt;
        }
      }
      c.phase = 'load';
    } else if (c.phase === 'load') {
      c.phase = 'back';
    } else if (c.phase === 'back') {
      c.phase = 'unload';
    } else {
      let any = false;
      for (const p in c.cargo) {
        if (c.cargo[p] > 0) any = true;
        b.input[p] = (b.input[p] ?? 0) + c.cargo[p];
        addStat(s, 'cartUnits', c.cargo[p]);
      }
      if (any) addStat(s, 'cartTrips', 1);
      c.cargo = {};
      c.phase = 'idle';
      c.src = null;
      c.t = any ? 0 : CART.retrySeconds;
    }
  }
}
