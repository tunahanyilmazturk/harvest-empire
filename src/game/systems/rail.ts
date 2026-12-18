import { CONFIG, PRODUCT_MAP } from '../../data';
import { railableAmount, trainCapacity, trainPrice, trainTripTime } from '../economy';
import type { SimContext } from './context';
import { addStat, earnGold, addXp } from './context';

export function dispatchTrain(ctx: SimContext): boolean {
  const s = ctx.state;
  const tr = s.train;
  if (tr.phase !== 'idle' || !s.buildings.rail_station?.built) return false;
  let cap = trainCapacity(s);
  const candidates = Object.keys(s.inventory)
    .filter((p) => railableAmount(s, p) >= 1)
    .sort((a, b) => trainPrice(s, b, ctx.now) - trainPrice(s, a, ctx.now));
  if (candidates.length === 0) return false;
  const cargo: Record<string, number> = {};
  let value = 0;
  for (const p of candidates) {
    if (cap <= 0) break;
    const take = Math.min(railableAmount(s, p), cap);
    if (take <= 0) continue;
    s.inventory[p] -= take;
    cargo[p] = take;
    cap -= take;
    value += take * trainPrice(s, p, ctx.now);
  }
  tr.cargo = cargo;
  tr.cargoValue = value;
  tr.phase = 'out';
  tr.t = 0;
  tr.waited = 0;
  ctx.bus?.emit('trainDepart', { cargo, value });
  return true;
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
  let time = dt;
  for (let guard = 0; guard < 10_000 && time > 0; guard++) {
    if (tr.phase === 'idle') {
      if (!st.worker) return;
      const ready = Object.keys(s.inventory).reduce((a, p) => a + railableAmount(s, p), 0);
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
