/**
 * Rail yard (v0.27): yard trucks drive from the station to the Ambar or the
 * Depo, load the goods marked "Tren" (best city price first), drive back and
 * unload them onto the platform. The platform holds one train load; the train
 * only takes what waits there.
 */
import { BUILDING_MAP, RAIL_FEED } from '../../data';
import type { DockId } from '../../data';
import { dockOf, railableAmount, trainCapacity, trainPrice, trainTripTime } from '../economy';
import { buildingTier } from '../status';
import type { FeederState, GameState } from '../state';
import { routeBetween } from '../../render/world/roadGraph';
import type { SimContext } from './context';

const total = (c: Record<string, number>) => { let n = 0; for (const k in c) n += c[k]; return n; };

export function createFeeder(): FeederState {
  return { phase: 'idle', t: 0, src: null, cargo: {} };
}

/** Yard trucks the station has: 2, one more at tier 2 (level 25) and at tier 3 (level 50). */
export function feederCount(s: GameState): number {
  if (!s.buildings.rail_station?.built) return 0;
  const tier = buildingTier(s, 'rail_station');
  return RAIL_FEED.baseTrucks + (tier >= 2 ? 1 : 0) + (tier >= 3 ? 1 : 0);
}

/** Units one yard truck carries: a quarter of a train. */
export function feederCapacity(s: GameState): number {
  return Math.max(1, Math.ceil(trainCapacity(s) * RAIL_FEED.share));
}

/** Seconds for one way between a storage and the station (faster with the station's speed). */
export function feederLeg(s: GameState, dock: DockId): number {
  const def = BUILDING_MAP.rail_station;
  const speedUp = def?.rail ? def.rail.tripTime / Math.max(1e-6, trainTripTime(s)) : 1;
  return routeBetween(dock, 'rail_station').len / (RAIL_FEED.speed * speedUp);
}

export function platformTotal(s: GameState): number {
  return total(s.train.platform);
}

/** Goods on the way or promised: loaded trucks count their cargo, trucks driving out a full load. */
function inbound(s: GameState): number {
  let n = 0;
  const cap = feederCapacity(s);
  for (const f of s.train.feeders) n += f.phase === 'out' ? cap : f.phase === 'idle' ? 0 : total(f.cargo);
  return n;
}

/** Products a yard truck could fetch, best city price first. */
function wanted(s: GameState, now: number): string[] {
  return Object.keys(s.inventory).filter((p) => railableAmount(s, p) >= 1).sort((a, b) => trainPrice(s, b, now) - trainPrice(s, a, now));
}

/** Would a yard truck set off now? (room on the platform and something to fetch) */
export function feederWork(s: GameState, now: number): DockId | null {
  const room = trainCapacity(s) - platformTotal(s) - inbound(s);
  if (room < Math.min(feederCapacity(s), trainCapacity(s)) * 0.25) return null;
  const w = wanted(s, now);
  return w.length ? dockOf(w[0]) : null;
}

function load(ctx: SimContext, f: FeederState): void {
  const s = ctx.state;
  const room = Math.max(0, trainCapacity(s) - platformTotal(s) - inbound(s)); // this truck's own cargo is still empty
  let cap = Math.min(feederCapacity(s), room);
  for (const p of wanted(s, ctx.now)) {
    if (cap <= 0) break;
    if (dockOf(p) !== f.src) continue;
    const take = Math.min(Math.floor(railableAmount(s, p)), cap);
    if (take <= 0) continue;
    s.inventory[p] -= take;
    f.cargo[p] = (f.cargo[p] ?? 0) + take;
    cap -= take;
  }
}

/** Advance every yard truck by dt seconds. */
export function advanceFeeders(ctx: SimContext, dt: number): void {
  const s = ctx.state;
  const n = feederCount(s);
  if (!n) return;
  const tr = s.train;
  while (tr.feeders.length < n) tr.feeders.push(createFeeder());
  for (const f of tr.feeders) {
    let time = dt;
    for (let guard = 0; guard < 1000 && time > 0; guard++) {
      if (f.phase === 'idle') {
        const dock = feederWork(s, ctx.now);
        if (!dock) break;
        f.phase = 'out'; f.src = dock; f.t = 0; f.cargo = {};
      }
      const leg = feederLeg(s, f.src!);
      const dur = f.phase === 'out' || f.phase === 'back' ? leg : f.phase === 'load' ? RAIL_FEED.loadSeconds : RAIL_FEED.unloadSeconds;
      const need = dur - f.t;
      if (time < need) { f.t += time; break; }
      time -= need;
      f.t = 0;
      if (f.phase === 'out') { f.phase = 'load'; load(ctx, f); }
      else if (f.phase === 'load') f.phase = 'back';
      else if (f.phase === 'back') f.phase = 'unload';
      else {
        for (const p in f.cargo) tr.platform[p] = (tr.platform[p] ?? 0) + f.cargo[p];
        f.cargo = {}; f.phase = 'idle'; f.src = null;
      }
    }
  }
}

/** Seconds the train spends loading at the platform for a given fill (0..1). */
export function trainLoadTime(fill: number): number {
  return RAIL_FEED.trainLoadSeconds + RAIL_FEED.trainLoadPerFill * Math.max(0, Math.min(1, fill));
}

const DOCK_TO: Record<string, string> = { silo: "Ambar'a", warehouse: "Depo'ya" };
const DOCK_AT: Record<string, string> = { silo: "Ambar'da", warehouse: "Depo'da" };

/** Short status of a yard truck for the station panel. */
export function feederLabel(f: FeederState): string {
  const n = total(f.cargo);
  switch (f.phase) {
    case 'out': return `${DOCK_TO[f.src ?? ''] ?? ''} gidiyor`;
    case 'load': return `${DOCK_AT[f.src ?? ''] ?? ''} yükleniyor`;
    case 'back': return `Perona dönüyor · ${n} ürün`;
    case 'unload': return `Perona boşaltıyor · ${n} ürün`;
    default: return 'İstasyonda bekliyor';
  }
}
