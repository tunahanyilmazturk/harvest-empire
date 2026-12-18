import { CONFIG, STAGES } from '../../data';
import type { EventBus } from '../../core/EventBus';
import type { GameEvents } from '../events';
import type { GameState } from '../state';
import { xpForLevel } from '../economy';

/**
 * Shared simulation context and helpers used by every system: stats, gold,
 * XP and stage progression.
 */
export interface SimContext {
  state: GameState;
  /** Wall-clock ms of the simulated moment (boost expiry etc.). */
  now: number;
  bus?: EventBus<GameEvents>;
  /** Accumulates revenue for income tracking / offline reports. */
  revenue: number;
}

export function addStat(state: GameState, key: string, v: number): void {
  state.stats[key] = (state.stats[key] ?? 0) + v;
}

export function earnGold(ctx: SimContext, amount: number): void {
  const s = ctx.state;
  s.gold += amount;
  s.run.earned += amount;
  ctx.revenue += amount;
  addStat(s, 'totalEarned', amount);
  checkStage(ctx);
}

export function addXp(ctx: SimContext, amount: number): void {
  const s = ctx.state;
  s.xp += amount;
  for (let guard = 0; guard < 100 && s.xp >= xpForLevel(s.level); guard++) {
    s.xp -= xpForLevel(s.level);
    s.level += 1;
    const gems = CONFIG.xp.levelUpGems;
    s.gems += gems;
    ctx.bus?.emit('levelUp', { level: s.level, gems });
  }
}

export function checkStage(ctx: SimContext): void {
  const s = ctx.state;
  for (;;) {
    const next = STAGES.find((st) => st.id === s.stage + 1);
    if (!next || s.run.earned < next.earningsRequired) return;
    s.stage = next.id;
    ctx.bus?.emit('stageUp', { stage: next.id });
  }
}
