import { BUILDINGS, CITY, CITY_MAP, CITY_RULES, type CityId } from '../../data';
import { cityBlocker, cityCost, cityLevel, cityTier } from '../city';
import { collectTax, stationOf } from '../systems/city';
import { addStat } from '../systems/context';
import type { GameState } from '../state';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** What the player does in the town centre (v0.59). */

export function buildCity(g: GameHost, id: string): ActionResult {
  const def = CITY_MAP[id as CityId], s = g.state;
  if (!def) return fail('Bilinmeyen bina');
  const why = cityBlocker(s, def.id);
  if (why) return fail(why);
  const from = cityLevel(s, def.id), cost = cityCost(def.id, from);
  if (s.gold < cost) return fail('Yeterli altın yok');
  s.gold -= cost;
  s.city.levels[def.id] = from + 1;
  addStat(s, 'cityLevels', 1);
  g.bus.emit('cityBuilt', { building: def.id, level: from + 1, tierChanged: cityTier(from) !== cityTier(from + 1) });
  return OK;
}

export function takeTax(g: GameHost): ActionResult {
  const gold = collectTax(g.ctx());
  if (!gold) return fail('Kasada vergi yok');
  g.bus.emit('cityTax', { gold, auto: false });
  return OK;
}

export function sendCrew(g: GameHost): ActionResult {
  const e = g.state.city.event;
  if (!e) return fail('Bekleyen ihbar yok');
  if (e.phase !== 'wait') return fail('Ekip zaten yolda');
  e.phase = 'drive'; e.t = 0;
  g.bus.emit('cityCrew', { kind: e.kind, at: e.at });
  return OK;
}

/** Emergencies come up only while playing, and only where a crew exists. `rand` is for tests. */
export function cityEmergency(g: GameHost, now: number, income: number, rand: () => number = Math.random): void {
  const s: GameState = g.state, c = s.city, E = CITY_RULES.event;
  const later = () => now + (E.everySeconds[0] + rand() * (E.everySeconds[1] - E.everySeconds[0])) * 1000;
  if (c.event) {
    c.nextEventAt = 0;
    if (c.event.phase === 'wait' && now > c.event.until) {
      const { kind, at } = c.event;
      c.event = null;
      g.bus.emit('cityEventMissed', { kind, at });
    }
    return;
  }
  const kinds = CITY.filter((x) => x.answers && cityLevel(s, x.id) > 0).map((x) => x.answers!);
  if (!kinds.length) return;
  if (!c.nextEventAt || c.nextEventAt > now + E.everySeconds[1] * 1000) { c.nextEventAt = later(); return; }
  if (now < c.nextEventAt) return;
  const kind = kinds[Math.floor(rand() * kinds.length)], home = stationOf(kind);
  const places = [...BUILDINGS.filter((b) => !b.region && s.buildings[b.id].built).map((b) => b.id), ...CITY.filter((x) => x.id !== home && cityLevel(s, x.id) > 0).map((x) => x.id)];
  const at = places[Math.floor(rand() * places.length)];
  c.event = { kind, at, phase: 'wait', t: 0, until: now + E.waitSeconds * 1000, gold: Math.max(E.minGold, Math.round(income * E.goldSeconds)), gems: rand() < E.gemChance ? 1 : 0 };
  g.bus.emit('cityEvent', { kind, at });
}
