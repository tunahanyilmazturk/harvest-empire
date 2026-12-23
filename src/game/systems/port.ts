import { payTax } from './city';
import { CONFIG, PRODUCT_MAP } from '../../data';
import type { GameState } from '../state';
import { contractPayout, exportCountry, exportPrice, shipCapacity, shipTripTime } from '../economy';
import { advanceFeeders, boardPlatform, platformTotal, trainLoadTime } from './yard';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

/**
 * Starts loading the ship with what waits on the quay (v0.28: the port's yard
 * trucks bring it from the storages), contract goods first, then best export
 * price. Goods unloaded during loading still board; value is locked as they board.
 */
export function dispatchShip(ctx: SimContext): boolean {
  const s = ctx.state;
  const sh = s.ship;
  if (sh.phase !== 'idle' || !s.buildings.port?.built) return false;
  if (!Object.values(sh.platform).some((n) => n >= 1)) return false;
  sh.cargo = {};
  sh.cargoValue = 0;
  sh.contract = false;
  sh.country = '';
  sh.phase = 'loading';
  sh.t = 0;
  sh.waited = 0;
  boardShip(ctx);
  return true;
}

/** Moves quay goods aboard; contract goods count towards the contract as they board. */
function boardShip(ctx: SimContext): void {
  const s = ctx.state;
  const sh = s.ship;
  const boarded = boardPlatform(ctx, 'port', sh.cargo);
  const con = s.contracts.active && !s.contracts.active.shipped ? s.contracts.active : null;
  for (const p in boarded) {
    const take = boarded[p];
    if (con && p === con.product) {
      // Contract goods: what the contract still needs counts for it; any surplus sells normally.
      const forContract = Math.min(take, Math.max(0, con.amount - con.progress));
      if (forContract > 0) {
        con.progress += forContract;
        if (con.progress >= con.amount) con.shipped = true;
        sh.contract = true;
      }
    }
    sh.cargoValue += take * exportPrice(s, p, ctx.now);
  }
  // the first goods aboard decide where the ship sails (a contract's country wins)
  if (sh.contract && con) sh.country = con.country;
  else if (!sh.country) {
    const firstP = Object.keys(sh.cargo).sort((a, b) => exportPrice(s, b, ctx.now) - exportPrice(s, a, ctx.now))[0];
    if (firstP) sh.country = exportCountry(firstP, ctx.now).id;
  }
}

/** Seconds the crane needs to load the ship's current cargo. */
export function shipLoading(state: GameState): number {
  const n = Object.values(state.ship.cargo).reduce((a, b) => a + b, 0);
  return trainLoadTime(n / Math.max(1, shipCapacity(state)));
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
  payTax(ctx, revenue);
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
  advanceFeeders(ctx, 'port', dt);
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (sh.phase === 'idle') {
      if (!port.worker) return;
      const ready = platformTotal(s, 'port');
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
    if (sh.phase === 'loading') {
      boardShip(ctx); // yard trucks that arrive while the crane works still make it aboard
      const need = shipLoading(s) - sh.t;
      if (time < need) { sh.t += time; return; }
      time -= need;
      sh.phase = 'out';
      sh.t = 0;
      ctx.bus?.emit('shipDepart', { cargo: sh.cargo, value: sh.cargoValue, country: sh.country });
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
