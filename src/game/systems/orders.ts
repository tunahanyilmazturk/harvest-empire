import type { GameState } from '../state';
import { freeSpaceFor, sellReserve } from '../economy';
import type { SimContext } from './context';

/** Something a customer waits for: goods are put aside for it before trucks may load them. */
interface Packed { product: string; amount: number; packed: number }

/** Units a truck is already on its way to fetch for a customer; nobody else may take those. */
const onJob = (s: GameState, p: string) => s.fleet.reduce((n, v) => n + (v.job && (v.phase === 'toDock' || v.phase === 'queue' || v.phase === 'loading') ? v.plan[p] ?? 0 : 0), 0);

/** Moves goods from the store into the box; `keep` units stay for the farm's own buildings. */
function pack(state: GameState, o: Packed, keep: number): void {
  const spare = Math.floor((state.inventory[o.product] ?? 0) - keep - onJob(state, o.product));
  const n = Math.min(o.amount - o.packed, spare);
  if (n <= 0) return;
  state.inventory[o.product] -= n;
  o.packed += n;
}

/** Units still missing: neither in the box nor in the store. */
export function missingFor(state: GameState, o: Packed): number {
  return Math.max(0, o.amount - o.packed - Math.floor(state.inventory[o.product] ?? 0));
}

/** Hands the goods over: the box first, the rest from the store. False when something is missing. */
export function takeGoods(state: GameState, o: Packed): boolean {
  if (missingFor(state, o) > 0) return false;
  state.inventory[o.product] -= o.amount - o.packed;
  return true;
}

/** An order that ran out of time gives its goods back, as far as the store has room. */
export function unpack(state: GameState, o: Packed): void {
  if (o.packed > 0) state.inventory[o.product] += Math.min(o.packed, Math.max(0, freeSpaceFor(state, o.product)));
  o.packed = 0;
}

/**
 * v0.51: before this, trucks sold everything on every trip, so big orders could never be
 * filled. The order being prepared and the villager's request now come before the trucks.
 * The player picked that order, so it also comes before the farm's own buildings: a bakery
 * eats all the flour a mill makes, and a flour order would otherwise never move.
 */
export function advanceOrders(ctx: SimContext): void {
  const s = ctx.state;
  const r = s.requests.active;
  if (r) pack(s, r, Math.ceil(sellReserve(s, r.product)));
  const o = s.orders.list.find((x) => x.packing);
  if (!o || ctx.now > o.expiresAt) return;
  pack(s, o, 0);
  if (o.packed >= o.amount) {
    o.packing = false;
    ctx.bus?.emit('orderReady', { id: o.id, product: o.product, amount: o.amount });
  }
}
