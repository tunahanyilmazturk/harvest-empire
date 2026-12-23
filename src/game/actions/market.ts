import { MARKET, STALL_MAP, type StallId } from '../../data';
import { fairReady, fairRemaining, fairRest, stallBlocker, stallCost, stallLevel, stallLook } from '../market';
import { addStat } from '../systems/context';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** What the player does at the town market (v0.61). */

export function buyStall(g: GameHost, id: string): ActionResult {
  const s = g.state, def = STALL_MAP[id as StallId];
  if (!def) return fail('Bilinmeyen tezgâh');
  const why = stallBlocker(s, def.id);
  if (why) return fail(why);
  const from = stallLevel(s, def.id), cost = stallCost(def.id, from);
  if (s.gold < cost) return fail('Yeterli altın yok');
  s.gold -= cost;
  s.market.stalls[def.id] = from + 1;
  addStat(s, 'stallLevels', 1);
  g.bus.emit('stallBought', { stall: def.id, level: from + 1, lookChanged: stallLook(from) !== stallLook(from + 1) });
  return OK;
}

export function startFair(g: GameHost): ActionResult {
  const s = g.state, now = g.now();
  if (s.buildings.market.level < MARKET.fairLevel) return fail(`Pazar ${MARKET.fairLevel}. seviye gerekli`);
  if (fairRemaining(s, now)) return fail('Şenlik sürüyor');
  if (!fairReady(s, now)) return fail(`Şenlik hazırlığı ${Math.ceil(fairRest(s, now) / 60)} dakika sonra biter`);
  s.market.fairUntil = now + MARKET.fairSeconds * 1000;
  s.market.fairReadyAt = s.market.fairUntil + MARKET.fairRestSeconds * 1000;
  addStat(s, 'fairs', 1);
  g.bus.emit('fair', { seconds: MARKET.fairSeconds });
  return OK;
}
