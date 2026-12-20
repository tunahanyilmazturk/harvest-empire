/**
 * Terminal yards (rail v0.27, port v0.28): each terminal has a few small yard
 * trucks. They drive from the terminal to the Ambar or the Depo, load the goods
 * marked for it ("Tren" for the station, "İhraç" for the port; best price
 * first, the active export contract's product before anything), drive back and
 * unload them onto the platform / quay. The platform holds one load of the
 * train or ship, which only takes what waits there.
 */
import { BUILDING_MAP, RAIL_FEED, YARD_UPGRADES } from '../../data';
import type { DockId } from '../../data';
import {
  dockOf, exportPrice, exportableAmount, railableAmount, shipCapacity, shipTripTime, trainCapacity, trainPrice, trainTripTime, upgradeCost,
} from '../economy';
import { buildingTier } from '../status';
import type { FeederState, GameState, YardState } from '../state';
import { routeBetween } from '../../render/world/roadGraph';
import type { SimContext } from './context';

export type TerminalId = 'rail_station' | 'port';

interface Terminal {
  yard(s: GameState): YardState;
  /** One load of the train / ship. */
  capacity(s: GameState): number;
  /** How much faster than at level 1 the terminal's vehicle runs (yard trucks keep pace). */
  speedUp(s: GameState): number;
  /** Units of a product the yard trucks may take from storage. */
  amount(s: GameState, p: string): number;
  price(s: GameState, p: string, now: number): number;
  /** A product to fetch before all others (the port: the active contract's product). */
  first?(s: GameState): string | null;
}

const TERMINALS: Record<TerminalId, Terminal> = {
  rail_station: {
    yard: (s) => s.train,
    capacity: (s) => trainCapacity(s),
    speedUp: (s) => (BUILDING_MAP.rail_station?.rail?.tripTime ?? 40) / Math.max(1e-6, trainTripTime(s)),
    amount: (s, p) => railableAmount(s, p),
    price: (s, p, now) => trainPrice(s, p, now),
  },
  port: {
    yard: (s) => s.ship,
    capacity: (s) => shipCapacity(s),
    speedUp: (s) => (BUILDING_MAP.port?.port?.tripTime ?? 40) / Math.max(1e-6, shipTripTime(s)),
    amount: (s, p) => exportableAmount(s, p),
    price: (s, p, now) => exportPrice(s, p, now),
    first: (s) => (s.contracts.active && !s.contracts.active.shipped ? s.contracts.active.product : null),
  },
};

const total = (c: Record<string, number>) => { let n = 0; for (const k in c) n += c[k]; return n; };

export function createFeeder(): FeederState {
  return { phase: 'idle', t: 0, src: null, cargo: {} };
}

/** Yard trucks a terminal has: 2, one more at tier 2 (level 25) and at tier 3 (level 50). */
export function feederCount(s: GameState, id: TerminalId): number {
  if (!s.buildings[id]?.built) return 0;
  const tier = buildingTier(s, id);
  return RAIL_FEED.baseTrucks + (tier >= 2 ? 1 : 0) + (tier >= 3 ? 1 : 0);
}

export type YardUpgradeId = 'speed' | 'cap';

/** Tier of a terminal's yard truck upgrade (v0.29; kept in the building's `cartUp`, which terminals have no other use for). */
export function yardTier(s: GameState, id: TerminalId, kind: YardUpgradeId): number {
  return s.buildings[id]?.cartUp?.[kind] ?? 0;
}

/** Units one yard truck carries: a share of a train / ship load, times its bed upgrade. */
export function feederCapacity(s: GameState, id: TerminalId): number {
  return Math.max(1, Math.ceil(TERMINALS[id].capacity(s) * RAIL_FEED.share * YARD_UPGRADES.cap.mult[yardTier(s, id, 'cap')]));
}

/** Seconds for one way between a storage and the terminal (faster with the terminal's speed and the engine upgrade). */
export function feederLeg(s: GameState, id: TerminalId, dock: DockId): number {
  return routeBetween(dock, id).len / (RAIL_FEED.speed * TERMINALS[id].speedUp(s) * YARD_UPGRADES.speed.mult[yardTier(s, id, 'speed')]);
}

/**
 * Share of the train's / ship's capacity the yard trucks can keep up with
 * (1 = the platform is full by the time it is back), from one average round
 * between the two storages against one full trip with loading.
 */
export function yardSupply(s: GameState, id: TerminalId): number {
  const n = feederCount(s, id);
  if (!n) return 0;
  const leg = (feederLeg(s, id, 'silo') + feederLeg(s, id, 'warehouse')) / 2;
  const round = 2 * leg + RAIL_FEED.loadSeconds + RAIL_FEED.unloadSeconds;
  const cycle = (id === 'port' ? shipTripTime(s) : trainTripTime(s)) + trainLoadTime(1);
  return (n * feederCapacity(s, id) / round) / (TERMINALS[id].capacity(s) / cycle);
}

/** The next engine or bed tier of a terminal's yard trucks and its price, or undefined at the top. */
export function nextYardUpgrade(s: GameState, id: TerminalId, kind: YardUpgradeId): { tier: number; cost: number; mult: number } | undefined {
  const def = YARD_UPGRADES[kind];
  const tier = yardTier(s, id, kind);
  if (tier + 1 >= def.mult.length) return undefined;
  const lv = Math.max(1, s.buildings[id].level);
  return { tier: tier + 1, cost: upgradeCost(BUILDING_MAP[id], lv) * def.cost[tier], mult: def.mult[tier + 1] };
}

/** Goods waiting on the platform / quay. */
export function platformTotal(s: GameState, id: TerminalId): number {
  return total(TERMINALS[id].yard(s).platform);
}

/** One load of the terminal's train / ship. */
export function terminalCapacity(s: GameState, id: TerminalId): number {
  return TERMINALS[id].capacity(s);
}

/** Goods on the way or promised: loaded trucks count their cargo, trucks driving out a full load. */
function inbound(s: GameState, id: TerminalId): number {
  let n = 0;
  const cap = feederCapacity(s, id);
  for (const f of TERMINALS[id].yard(s).feeders) n += f.phase === 'out' ? cap : f.phase === 'idle' ? 0 : total(f.cargo);
  return n;
}

/** Products a yard truck could fetch: the contract's first, then best price first. */
export function wanted(s: GameState, id: TerminalId, now: number): string[] {
  const t = TERMINALS[id];
  const list = Object.keys(s.inventory).filter((p) => t.amount(s, p) >= 1).sort((a, b) => t.price(s, b, now) - t.price(s, a, now));
  const first = t.first?.(s);
  const i = first ? list.indexOf(first) : -1;
  if (i > 0) list.unshift(list.splice(i, 1)[0]);
  return list;
}

/** Would a yard truck set off now? (room on the platform and something to fetch) */
export function feederWork(s: GameState, id: TerminalId, now: number): DockId | null {
  const cap = TERMINALS[id].capacity(s);
  const room = cap - platformTotal(s, id) - inbound(s, id);
  if (room < Math.min(feederCapacity(s, id), cap) * 0.25) return null;
  const w = wanted(s, id, now);
  return w.length ? dockOf(w[0]) : null;
}

function load(ctx: SimContext, id: TerminalId, f: FeederState): void {
  const s = ctx.state;
  const t = TERMINALS[id];
  const room = Math.max(0, t.capacity(s) - platformTotal(s, id) - inbound(s, id)); // this truck's own cargo is still empty
  let cap = Math.min(feederCapacity(s, id), room);
  for (const p of wanted(s, id, ctx.now)) {
    if (cap <= 0) break;
    if (dockOf(p) !== f.src) continue;
    const take = Math.min(Math.floor(t.amount(s, p)), cap);
    if (take <= 0) continue;
    s.inventory[p] -= take;
    f.cargo[p] = (f.cargo[p] ?? 0) + take;
    cap -= take;
  }
}

/** Advance every yard truck of a terminal by dt seconds. */
export function advanceFeeders(ctx: SimContext, id: TerminalId, dt: number): void {
  const s = ctx.state;
  const n = feederCount(s, id);
  if (!n) return;
  const yard = TERMINALS[id].yard(s);
  while (yard.feeders.length < n) yard.feeders.push(createFeeder());
  for (const f of yard.feeders) {
    let time = dt;
    for (let guard = 0; guard < 1000 && time > 0; guard++) {
      if (f.phase === 'idle') {
        const dock = feederWork(s, id, ctx.now);
        if (!dock) break;
        f.phase = 'out'; f.src = dock; f.t = 0; f.cargo = {};
      }
      const leg = feederLeg(s, id, f.src!);
      const dur = f.phase === 'out' || f.phase === 'back' ? leg : f.phase === 'load' ? RAIL_FEED.loadSeconds : RAIL_FEED.unloadSeconds;
      const need = dur - f.t;
      if (time < need) { f.t += time; break; }
      time -= need;
      f.t = 0;
      if (f.phase === 'out') { f.phase = 'load'; load(ctx, id, f); }
      else if (f.phase === 'load') f.phase = 'back';
      else if (f.phase === 'back') f.phase = 'unload';
      else {
        for (const p in f.cargo) yard.platform[p] = (yard.platform[p] ?? 0) + f.cargo[p];
        f.cargo = {}; f.phase = 'idle'; f.src = null;
      }
    }
  }
}

/**
 * Moves platform goods aboard while the train / ship loads (contract product
 * first, then best price), up to capacity. Returns what boarded.
 */
export function boardPlatform(ctx: SimContext, id: TerminalId, cargo: Record<string, number>): Record<string, number> {
  const s = ctx.state;
  const t = TERMINALS[id];
  const yard = t.yard(s);
  const boarded: Record<string, number> = {};
  let cap = t.capacity(s) - total(cargo);
  if (cap <= 0) return boarded;
  const list = Object.keys(yard.platform).filter((p) => yard.platform[p] >= 1).sort((a, b) => t.price(s, b, ctx.now) - t.price(s, a, ctx.now));
  const first = t.first?.(s);
  const i = first ? list.indexOf(first) : -1;
  if (i > 0) list.unshift(list.splice(i, 1)[0]);
  for (const p of list) {
    if (cap <= 0) break;
    const take = Math.min(Math.floor(yard.platform[p]), cap);
    if (take <= 0) continue;
    yard.platform[p] -= take;
    if (yard.platform[p] <= 0) delete yard.platform[p];
    cargo[p] = (cargo[p] ?? 0) + take;
    boarded[p] = take;
    cap -= take;
  }
  return boarded;
}

/** Seconds the train / ship spends loading for a given fill (0..1). */
export function trainLoadTime(fill: number): number {
  return RAIL_FEED.trainLoadSeconds + RAIL_FEED.trainLoadPerFill * Math.max(0, Math.min(1, fill));
}

const DOCK_TO: Record<string, string> = { silo: "Ambar'a", warehouse: "Depo'ya" };
const DOCK_AT: Record<string, string> = { silo: "Ambar'da", warehouse: "Depo'da" };

/** Short status of a yard truck for the terminal panel. */
export function feederLabel(f: FeederState, id: TerminalId = 'rail_station'): string {
  const n = total(f.cargo);
  const to = id === 'port' ? 'Rıhtıma' : 'Perona';
  switch (f.phase) {
    case 'out': return `${DOCK_TO[f.src ?? ''] ?? ''} gidiyor`;
    case 'load': return `${DOCK_AT[f.src ?? ''] ?? ''} yükleniyor`;
    case 'back': return `${to} dönüyor · ${n} ürün`;
    case 'unload': return `${to} boşaltıyor · ${n} ürün`;
    default: return id === 'port' ? 'Limanda bekliyor' : 'İstasyonda bekliyor';
  }
}
