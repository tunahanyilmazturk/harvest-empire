import { HOME_REGION, REGIONS, REGION_MAP, type RegionDef } from '../../data';
import { addStat } from '../simulation';
import type { GameState } from '../state';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** Map regions (v0.15): buying land around the home valley. */

export function regionOwned(state: GameState, id: string): boolean {
  return id === HOME_REGION || state.regions.includes(id);
}

/** Regions that can be bought (not home), in map order. */
export function purchasableRegions(): RegionDef[] {
  return REGIONS.filter((r) => r.id !== HOME_REGION);
}

/** Why a region cannot be bought right now, or null when it can. */
export function regionBlocker(state: GameState, id: string): string | null {
  const r = REGION_MAP[id];
  if (!r || id === HOME_REGION) return 'Bilinmeyen bölge';
  if (state.regions.includes(id)) return 'Zaten senin';
  if (state.stage < r.stageRequired) return `Aşama ${r.stageRequired} gerekli`;
  const need = r.requires?.find((n) => !regionOwned(state, n));
  if (need) return `Önce ${REGION_MAP[need].name} alınmalı`;
  if (state.gold < r.cost) return 'Yeterli altın yok';
  return null;
}

export function buyRegion(g: GameHost, id: string): ActionResult {
  const s = g.state;
  const why = regionBlocker(s, id);
  if (why) return fail(why);
  const r = REGION_MAP[id];
  s.gold -= r.cost;
  s.gems += r.gems;
  s.regions.push(id);
  addStat(s, 'regionsBought', 1);
  g.bus.emit('regionBought', { id });
  return OK;
}

/**
 * Camera target range for the owned land: the bounding box of every owned
 * region's view rectangle.
 */
export function cameraBounds(state: GameState): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const r of REGIONS) {
    if (!regionOwned(state, r.id)) continue;
    const [x0, z0, x1, z1] = r.view;
    minX = Math.min(minX, x0); minZ = Math.min(minZ, z0); maxX = Math.max(maxX, x1); maxZ = Math.max(maxZ, z1);
  }
  return { minX, maxX, minZ, maxZ };
}
