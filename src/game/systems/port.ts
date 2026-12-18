import { CONFIG, PRODUCT_MAP } from '../../data';
import type { GameState } from '../state';
import { contractPayout, exportCountry, exportPrice, exportableAmount, shipCapacity, shipTripTime } from '../economy';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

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

export function advanceShip(ctx: SimContext, dt: number): void {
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
