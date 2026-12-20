import { CONFIG, PRODUCT_MAP } from '../../data';
import { trainCapacity, trainPrice, trainTripTime } from '../economy';
import { advanceFeeders, platformTotal, trainLoadTime } from './railFeed';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

/**
 * Starts loading the train with what waits on the platform (v0.27: the yard
 * trucks bring it from the storages), best city price first. Goods unloaded
 * during the loading phase still board; the value is locked as they board.
 */
export function dispatchTrain(ctx: SimContext): boolean {
  const s = ctx.state;
  const tr = s.train;
  if (tr.phase !== 'idle' || !s.buildings.rail_station?.built) return false;
  if (!Object.values(tr.platform).some((n) => n >= 1)) return false;
  tr.cargo = {};
  tr.cargoValue = 0;
  tr.phase = 'loading';
  tr.t = 0;
  tr.waited = 0;
  boardPlatform(ctx);
  return true;
}

/** Moves platform goods into the wagons while the train loads (best price first, up to capacity). */
function boardPlatform(ctx: SimContext): void {
  const s = ctx.state;
  const tr = s.train;
  let cap = trainCapacity(s) - Object.values(tr.cargo).reduce((a, b) => a + b, 0);
  if (cap <= 0) return;
  const candidates = Object.keys(tr.platform)
    .filter((p) => tr.platform[p] >= 1)
    .sort((a, b) => trainPrice(s, b, ctx.now) - trainPrice(s, a, ctx.now));
  for (const p of candidates) {
    if (cap <= 0) break;
    const take = Math.min(Math.floor(tr.platform[p]), cap);
    if (take <= 0) continue;
    tr.platform[p] -= take;
    if (tr.platform[p] <= 0) delete tr.platform[p];
    tr.cargo[p] = (tr.cargo[p] ?? 0) + take;
    cap -= take;
    tr.cargoValue += take * trainPrice(s, p, ctx.now);
  }
}

/** Seconds the train needs to load its current cargo. */
export function trainLoading(state: SimContext['state']): number {
  const n = Object.values(state.train.cargo).reduce((a, b) => a + b, 0);
  return trainLoadTime(n / Math.max(1, trainCapacity(state)));
}

function sellTrainCargo(ctx: SimContext): void {
  const s = ctx.state;
  const tr = s.train;
  let revenue = 0;
  let xp = 0;
  for (const p in tr.cargo) {
    const n = tr.cargo[p];
    revenue += n * trainPrice(s, p, ctx.now);
    xp += n * PRODUCT_MAP[p].xp;
    addStat(s, `sold_${p}`, n);
    addStat(s, 'sold_total', n);
  }
  addStat(s, 'railEarned', revenue);
  earnGold(ctx, revenue);
  addXp(ctx, xp);
  ctx.bus?.emit('trainSold', { revenue, cargo: tr.cargo });
  tr.cargo = {};
  tr.cargoValue = 0;
}

export function advanceTrain(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  const tr = s.train;
  const st = s.buildings.rail_station;
  if (!st?.built) return;
  advanceFeeders(ctx, dt);
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (tr.phase === 'idle') {
      if (!st.worker) return;
      const ready = platformTotal(s);
      if (ready <= 0) { tr.waited = 0; return; }
      const { trainAutoWaitSeconds, trainAutoMinFill } = CONFIG.logistics;
      if (ready < trainCapacity(s) * trainAutoMinFill && tr.waited < trainAutoWaitSeconds) {
        const step = Math.min(time, trainAutoWaitSeconds - tr.waited);
        tr.waited += step;
        time -= step;
        continue;
      }
      if (!dispatchTrain(ctx)) return;
    }
    if (tr.phase === 'loading') {
      boardPlatform(ctx); // yard trucks that arrive while the train loads still make it aboard
      const need = trainLoading(s) - tr.t;
      if (time < need) { tr.t += time; return; }
      time -= need;
      tr.phase = 'out';
      tr.t = 0;
      ctx.bus?.emit('trainDepart', { cargo: tr.cargo, value: tr.cargoValue });
    }
    const trip = trainTripTime(s);
    const half = trip / 2;
    if (tr.phase === 'out') {
      const need = half - tr.t;
      if (time < need) { tr.t += time; return; }
      time -= need;
      tr.t = half;
      sellTrainCargo(ctx);
      tr.phase = 'back';
    }
    if (tr.phase === 'back') {
      const need = trip - tr.t;
      if (time < need) { tr.t += time; return; }
      time -= need;
      tr.phase = 'idle';
      tr.t = 0;
      addStat(s, 'trainTrips', 1);
      ctx.bus?.emit('trainReturn', {});
    }
  }
}

/** Loads the ship with export-mode goods, best export price first. Value is locked now. */
