import { COSMETIC_MAP, HERITAGE, HERITAGE_GOALS, HERITAGE_RANKS, type HeritageGoal } from '../../data';
import { legacyBeadMult } from '../economy';
import type { GameState } from '../state';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** Heritage (v0.58): beads, family rank, the goals of a generation and the looks bought with beads. */

/** Family rank, 1-based, from all beads ever earned. */
export function heritageRank(state: GameState): number {
  return HERITAGE_RANKS.filter((r) => state.heritage.beads >= r.beads).length;
}

export function beadsAvailable(state: GameState): number {
  return Math.max(0, state.heritage.beads - state.heritage.spent);
}

export function goalValue(s: GameState, g: HeritageGoal): number {
  const count = (f: (b: GameState['buildings'][string]) => boolean) => Object.values(s.buildings).filter((b) => b.built && f(b)).length;
  switch (g.metric) {
    case 'stage': return s.stage;
    case 'built': return count(() => true);
    case 'level': return Object.values(s.buildings).reduce((m, b) => Math.max(m, b.level), 0);
    case 'workers': return count((b) => b.worker);
    case 'managers': return count((b) => b.manager);
    case 'lands': return s.regions.length;
    case 'fleet': return s.fleet.length;
  }
}

/** Beads the investment pays now (0 while it is not open yet). */
export function prestigeBeads(state: GameState, sheaves: number, minRunEarnings: number): number {
  if (sheaves <= 0) return 0;
  const base = HERITAGE.perStage * state.stage ** 2 + HERITAGE.perTenfold * Math.log10(state.run.earned / minRunEarnings);
  return Math.floor(base * (1 + (heritageRank(state) - 1) * HERITAGE.rankBonus) * legacyBeadMult(state));
}

/** Adds beads; a new family rank brings gems. */
export function earnBeads(g: GameHost, n: number): void {
  const s = g.state, before = heritageRank(s);
  s.heritage.beads += n;
  for (let r = before + 1; r <= heritageRank(s); r++) {
    s.gems += r * HERITAGE.rankGems;
    g.bus.emit('heritageRank', { rank: r, gems: r * HERITAGE.rankGems });
  }
}

/** Pays every goal reached and not paid yet in this generation. */
export function checkGoals(g: GameHost): void {
  const s = g.state;
  const done = HERITAGE_GOALS.filter((x) => !s.heritage.goals.includes(x.id) && goalValue(s, x) >= x.amount);
  if (!done.length) return;
  s.heritage.goals.push(...done.map((x) => x.id));
  const beads = done.reduce((n, x) => n + x.beads, 0);
  g.bus.emit('heritageGoal', { title: done.length > 1 ? `${done.length} kuşak hedefi` : done[0].title, beads });
  earnBeads(g, beads);
}

export function buyCosmetic(g: GameHost, id: string): ActionResult {
  const c = COSMETIC_MAP[id], h = g.state.heritage;
  if (!c) return fail('Bilinmeyen ürün');
  if (h.owned.includes(id)) return fail('Zaten senin');
  if (heritageRank(g.state) < c.rank) return fail(`Hane rütbesi gerekli: ${HERITAGE_RANKS[c.rank - 1].name}`);
  if (beadsAvailable(g.state) < c.cost) return fail('Yeterli Nazar Boncuğu yok');
  h.spent += c.cost;
  h.owned.push(id);
  h.worn[c.slot] = id;
  g.bus.emit('cosmetics', { id, bought: true });
  return OK;
}

/** Puts an owned item on show or away. */
export function toggleCosmetic(g: GameHost, id: string): ActionResult {
  const c = COSMETIC_MAP[id], h = g.state.heritage;
  if (!c || !h.owned.includes(id)) return fail('Önce satın almalısın');
  if (h.worn[c.slot] === id) delete h.worn[c.slot];
  else h.worn[c.slot] = id;
  g.bus.emit('cosmetics', { id, bought: false });
  return OK;
}
