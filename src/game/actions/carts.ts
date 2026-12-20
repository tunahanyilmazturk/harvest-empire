import { BUILDING_MAP, CART_UPGRADES } from '../../data';
import type { CartUpgradeId } from '../../data';
import { addStat, hasCart, nextCartUpgrade } from '../simulation';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** Building cart upgrades (v0.22): a faster engine or a bigger wagon for one building's cart. */
export function buyCartUpgrade(g: GameHost, id: string, kind: CartUpgradeId): ActionResult {
  const s = g.state;
  const def = BUILDING_MAP[id];
  if (!def || !hasCart(id)) return fail('Bu binanın arabası yok');
  if (!CART_UPGRADES[kind]) return fail('Bilinmeyen geliştirme');
  if (!s.buildings[id].built) return fail('Önce binayı inşa et');
  const next = nextCartUpgrade(s, id, kind);
  if (!next) return fail('En üst kademe');
  if (s.gold < next.cost) return fail('Yeterli altın yok');
  s.gold -= next.cost;
  s.buildings[id].cartUp[kind] = next.tier;
  addStat(s, 'cartUpgrades', 1);
  g.bus.emit('cartUpgraded', { building: id, kind, tier: next.tier, name: CART_UPGRADES[kind].tiers[next.tier] });
  return OK;
}
