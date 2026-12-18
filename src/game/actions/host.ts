import type { EventBus } from '../../core/EventBus';
import type { GameEvents } from '../events';
import type { SimContext } from '../simulation';
import type { GameState } from '../state';

export type ActionResult = { ok: true } | { ok: false; reason: string };
export const fail = (reason: string): ActionResult => ({ ok: false, reason });
export const OK: ActionResult = { ok: true };

/**
 * What an action module needs from the game façade. Feature actions live in
 * `actions/<feature>.ts` as plain functions of a host; `Game` delegates to
 * them so the UI keeps a single entry point.
 */
export interface GameHost {
  state: GameState;
  readonly bus: EventBus<GameEvents>;
  now(): number;
  ctx(now?: number): SimContext;
}
