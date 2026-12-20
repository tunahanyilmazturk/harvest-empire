import { KEEP_STEPS, PRODUCT_MAP, STORAGE_MODULES } from '../../data';
import type { DockId, StorageModuleId } from '../../data';
import { isDock, nextModule } from '../economy';
import { addStat } from '../simulation';
import { OK, fail, type ActionResult, type GameHost } from './host';

/** Storage actions (v0.20): modules of the Ambar and the Depo, and the manual reserve. */

export function buyModule(g: GameHost, dock: string, mod: StorageModuleId): ActionResult {
  const s = g.state;
  if (!isDock(dock)) return fail('Bilinmeyen depo');
  const def = STORAGE_MODULES[dock].find((m) => m.id === mod);
  if (!def) return fail('Bilinmeyen modül');
  const next = nextModule(s, dock, mod);
  if (!next) return fail('En üst kademe');
  if (s.buildings[dock].level < next.level) return fail(`Seviye ${next.level} gerekli`);
  if (s.gold < next.cost) return fail('Yeterli altın yok');
  s.gold -= next.cost;
  s.storage[dock as DockId][mod] = next.tier;
  addStat(s, 'storageModules', 1);
  g.bus.emit('moduleBought', { dock, mod, tier: next.tier, name: def.name });
  return OK;
}

/** Sets how much of a product's storage is never sold (0, 10, 25 or 50%). */
export function setKeep(g: GameHost, product: string, share: number): ActionResult {
  if (!PRODUCT_MAP[product]) return fail('Bilinmeyen ürün');
  if (!KEEP_STEPS.includes(share)) return fail('Geçersiz rezerv');
  if (share === 0) delete g.state.keep[product];
  else g.state.keep[product] = share;
  return OK;
}
