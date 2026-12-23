import { CITY, CITY_RULES } from '../../data';
import { routeBetween } from '../../render/world/roadGraph';
import { cityCollector, cityLevel, cityTax } from '../city';
import { addStat, earnGold, type SimContext } from './context';

/** The town centre in the simulation (v0.59): tax, its collector and emergencies. */

/** Every sale of the farm's goods leaves a tax in the town hall's safe. */
export function payTax(ctx: SimContext, revenue: number): void {
  ctx.state.city.purse += revenue * cityTax(ctx.state);
}

/** Empties the safe into the farm's own purse. */
export function collectTax(ctx: SimContext): number {
  const c = ctx.state.city, n = Math.floor(c.purse);
  if (n < 1) return 0;
  c.purse -= n;
  c.collectT = 0;
  addStat(ctx.state, 'taxes', n);
  earnGold(ctx, n);
  return n;
}

/** Seconds the crew of an emergency needs to get there. */
export function crewSeconds(station: string, place: string): number {
  return Math.max(2, routeBetween(station, place).len / CITY_RULES.event.speed);
}

export const stationOf = (kind: string) => CITY.find((c) => c.answers === kind)!.id;

export function advanceCity(ctx: SimContext, dt: number): void {
  const s = ctx.state, c = s.city;
  if (cityLevel(s, 'city_hall') === 0) return;
  if (cityCollector(s)) {
    c.collectT += dt;
    if (c.collectT >= CITY_RULES.collectorSeconds) {
      c.collectT = 0;
      const gold = collectTax(ctx);
      if (gold) ctx.bus?.emit('cityTax', { gold, auto: true });
    }
  }
  const e = c.event;
  if (!e || e.phase === 'wait') return;
  e.t += dt;
  const drive = crewSeconds(stationOf(e.kind), e.at);
  if (e.phase === 'drive' && e.t >= drive) { e.phase = 'work'; e.t -= drive; }
  if (e.phase === 'work' && e.t >= CITY_RULES.event.workSeconds) {
    c.event = null;
    addStat(s, 'emergencies', 1);
    earnGold(ctx, e.gold);
    s.gems += e.gems;
    ctx.bus?.emit('cityEventDone', { kind: e.kind, at: e.at, gold: e.gold, gems: e.gems });
  }
}
