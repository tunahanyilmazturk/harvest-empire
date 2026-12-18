import { BUILDING_MAP, PRODUCT_MAP } from '../data';
import type { GameState } from './state';
import { categoryCapacity, categoryUsed, cycleTime, milestoneMults, shipTripTime, storageCapacityOf, trainTripTime, vehicleTripTime } from './economy';
import { hasPending } from './simulation';
import { isUnlockable } from './progression';

export type BuildingStatus = 'working' | 'ready' | 'full' | 'noInput' | 'idle' | 'locked' | 'buildable';

/** Single source of truth for a building's displayed state (world + UI). */
export function buildingStatus(state: GameState, id: string): BuildingStatus {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (!b.built) return isUnlockable(state, id).ok ? 'buildable' : 'locked';
  if (def.kind === 'producer') {
    if (hasPending(state, id)) {
      if (!b.worker) return 'ready';
      return 'full';
    }
    if (b.running) return 'working';
    return 'noInput';
  }
  if (def.kind === 'logistics') return state.fleet.every((v) => v.phase === 'idle') ? 'idle' : 'working';
  if (def.kind === 'station') return state.train.phase === 'idle' ? 'idle' : 'working';
  if (def.kind === 'port') return state.ship.phase === 'idle' ? 'idle' : 'working';
  return 'idle';
}

export function buildingProgress(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  const b = state.buildings[id];
  if (def.kind === 'producer') return b.running ? Math.min(1, b.progress / cycleTime(state, id)) : hasPending(state, id) ? 1 : 0;
  if (def.kind === 'logistics') {
    const v = state.fleet.find((x) => x.phase !== 'idle');
    return v ? Math.min(1, v.t / vehicleTripTime(state, v)) : 0;
  }
  if (def.kind === 'station') return state.train.phase === 'idle' ? 0 : Math.min(1, state.train.t / trainTripTime(state));
  if (def.kind === 'port') return state.ship.phase === 'idle' ? 0 : Math.min(1, state.ship.t / shipTripTime(state));
  return 0;
}

export function buildingTier(state: GameState, id: string): number {
  const b = state.buildings[id];
  return milestoneMults(BUILDING_MAP[id], Math.max(1, b.level)).tier;
}

export function storageFill(state: GameState, id: string): number {
  const def = BUILDING_MAP[id];
  if (!def.storage) return 0;
  const cat = def.storage.categories[0];
  const cap = storageCapacityOf(state, id);
  return cap > 0 ? Math.min(1, categoryUsed(state, cat) / cap) : 0;
}

/** True when the storage for this building's output is full (bottleneck hint). */
export function outputBlocked(state: GameState, id: string): boolean {
  const def = BUILDING_MAP[id];
  const out = def.recipe?.outputs[0];
  if (!out) return false;
  const cat = PRODUCT_MAP[out.product].category;
  return categoryUsed(state, cat) >= categoryCapacity(state, cat);
}
