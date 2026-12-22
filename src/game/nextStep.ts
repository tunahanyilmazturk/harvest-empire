import { BUILDING_MAP, PRODUCTS } from '../data';
import type { QuestDef } from '../data';
import { sellableAmount, upgradeCost } from './economy';
import type { GameState } from './state';

/** Gold the next step of a quest costs, or 0 when gold is not what it waits for. */
export function questCost(q: QuestDef, s: GameState): number {
  const id = q.goal.target ?? q.focus, def = id ? BUILDING_MAP[id] : undefined, b = id ? s.buildings[id] : undefined;
  if (!def || !b) return 0;
  switch (q.goal.type) {
    case 'build': return b.built ? 0 : def.buildCost;
    case 'level': case 'upgrades': return b.built ? upgradeCost(def, b.level) : 0;
    case 'hire': return b.worker ? 0 : def.worker?.cost ?? 0;
    default: return 0;
  }
}

/**
 * How a new player earns the next coins by hand: send the truck once it has a load,
 * otherwise harvest. Nothing to tap while the wheat grows and the truck is away.
 */
export function earnStep(s: GameState): 'ship' | 'harvest' | null {
  const field = s.buildings.wheat_field, ripe = !field.worker && Object.values(field.pending).some((n) => n > 0);
  const idle = !s.buildings.truck_depot.worker && s.fleet.some((v) => v.phase === 'idle');
  const load = PRODUCTS.reduce((a, p) => a + sellableAmount(s, p.id), 0);
  if (idle && load >= (ripe ? 12 : 1)) return 'ship';
  return ripe ? 'harvest' : null;
}
