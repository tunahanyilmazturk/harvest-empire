import { CITY, CITY_RULES, isCity, MARKET, STALLS, STALL_MAP, type StallId } from '../data';
import { cleanFarmName } from '../game/farmName';
import { BUILDINGS, BUILDING_MAP, CART_UPGRADES, CONFIG, COSMETIC_MAP, HOME_REGION, PRODUCTS, PRODUCT_MAP, REGION_MAP, ROUTES, VEHICLE_CLASSES } from '../data';
import type { RouteId } from '../data';
import { hashString } from '../core/format';
import { createBuildingState, createCart, createNewState, createVehicle, type GameState } from '../game/state';
import type { StorageAdapter } from '../platform/StorageAdapter';
import { MIGRATIONS } from './migrations';

interface Envelope {
  v: number;
  savedAt: number;
  checksum: string;
  data: GameState;
}

/**
 * Versioned, checksummed saves with a rolling backup slot.
 *  - Every save writes the previous primary into the backup slot first.
 *  - On load, a corrupt primary falls back to the backup.
 *  - Older versions are upgraded step by step via MIGRATIONS.
 *  - Missing fields (new content added in an update) are filled from defaults.
 */
export class SaveManager {
  private readonly key = CONFIG.saveKey;
  private readonly backupKey = CONFIG.saveKey + '.backup';

  constructor(private storage: StorageAdapter) {}

  serialize(state: GameState, now = Date.now()): string {
    state.lastSaved = now;
    state.version = CONFIG.saveVersion;
    const json = JSON.stringify(state);
    const env: Envelope = { v: CONFIG.saveVersion, savedAt: now, checksum: hashString(json), data: state };
    return JSON.stringify(env);
  }

  async save(state: GameState): Promise<boolean> {
    try {
      const prev = await this.storage.get(this.key);
      if (prev) await this.storage.set(this.backupKey, prev);
      await this.storage.set(this.key, this.serialize(state));
      return true;
    } catch (err) {
      console.error('[Save] failed', err);
      return false;
    }
  }

  saveSync(state: GameState): void {
    try {
      this.storage.setSync?.(this.key, this.serialize(state));
    } catch (err) {
      console.error('[Save] sync save failed', err);
    }
  }

  async load(): Promise<{ state: GameState; source: 'primary' | 'backup' | 'new' }> {
    for (const [slot, source] of [[this.key, 'primary'], [this.backupKey, 'backup']] as const) {
      const raw = await this.storage.get(slot).catch(() => null);
      if (!raw) continue;
      const state = this.parse(raw);
      if (state) return { state, source };
      console.warn(`[Save] ${source} slot unreadable, trying next`);
    }
    return { state: createNewState(), source: 'new' };
  }

  /** Parses an envelope (or exported string). Returns undefined if invalid. */
  parse(raw: string): GameState | undefined {
    try {
      const env = JSON.parse(raw) as Envelope;
      if (!env || typeof env !== 'object' || !env.data) return undefined;
      if (env.checksum && hashString(JSON.stringify(env.data)) !== env.checksum) {
        console.warn('[Save] checksum mismatch');
        return undefined;
      }
      return normalize(migrate(env.data, env.v ?? 1));
    } catch {
      return undefined;
    }
  }

  exportString(state: GameState): string {
    return btoa(unescape(encodeURIComponent(this.serialize(state))));
  }

  importString(text: string): GameState | undefined {
    try {
      return this.parse(decodeURIComponent(escape(atob(text.trim()))));
    } catch {
      return undefined;
    }
  }

  async wipe(): Promise<void> {
    await this.storage.remove(this.key);
    await this.storage.remove(this.backupKey);
  }
}

export function migrate(data: any, fromVersion: number): any {
  let v = fromVersion;
  while (v < CONFIG.saveVersion) {
    const step = MIGRATIONS[v];
    if (!step) throw new Error(`No migration from save version ${v}`);
    data = step(data);
    v += 1;
  }
  data.version = CONFIG.saveVersion;
  return data;
}

/** Deep-fills missing keys from a fresh state so new content never breaks old saves. */
export function normalize(data: any): GameState {
  const fresh = createNewState(data.createdAt ?? Date.now()) as any;
  const fill = (target: any, def: any) => {
    for (const k of Object.keys(def)) {
      if (target[k] === undefined || target[k] === null) target[k] = structuredClone(def[k]);
      else if (def[k] !== null && typeof def[k] === 'object' && !Array.isArray(def[k]) && typeof target[k] === 'object') fill(target[k], def[k]);
    }
  };
  fill(data, fresh);
  if (!Array.isArray(data.fleet) || data.fleet.length === 0) data.fleet = structuredClone(fresh.fleet);
  data.fleet.forEach((v: any, i: number) => {
    fill(v, createVehicle(i + 1));
    if (!(v.cls >= 0 && v.cls < VEHICLE_CLASSES.length)) v.cls = 0;
    if (!ROUTES[v.route as RouteId]) v.route = 'market';
    if (!['idle', 'toDock', 'queue', 'loading', 'out', 'unloading', 'back'].includes(v.phase)) { v.phase = 'idle'; v.t = 0; }
    if ((v.phase === 'toDock' || v.phase === 'queue' || v.phase === 'loading') && !(v.stop < v.stops.length)) { v.phase = 'idle'; v.t = 0; }
  });
  for (const k of Object.keys(data.keep ?? {})) if (!PRODUCT_MAP[k] || !(data.keep[k] > 0 && data.keep[k] <= 0.5)) delete data.keep[k];
  if (!Array.isArray(data.deliveries.list)) data.deliveries.list = [];
  // v0.27 rail yard, v0.28 port quay: phase, the goods waiting and the yard trucks
  for (const tr of [data.train, data.ship]) {
    if (!['idle', 'loading', 'out', 'back'].includes(tr.phase) || !(tr.t >= 0)) { tr.phase = 'idle'; tr.t = 0; }
    if (!tr.platform || typeof tr.platform !== 'object' || Array.isArray(tr.platform)) tr.platform = {};
    for (const k of Object.keys(tr.platform)) if (!PRODUCT_MAP[k] || !(tr.platform[k] > 0 && isFinite(tr.platform[k]))) delete tr.platform[k];
    if (!Array.isArray(tr.feeders)) tr.feeders = [];
    tr.feeders = tr.feeders.filter((f: any) => f && ['idle', 'out', 'load', 'back', 'unload'].includes(f.phase) && f.t >= 0 && (f.phase === 'idle' || f.src === 'silo' || f.src === 'warehouse'))
      .map((f: any) => ({ phase: f.phase, t: f.t, src: f.phase === 'idle' ? null : f.src, cargo: f.cargo && typeof f.cargo === 'object' ? Object.fromEntries(Object.entries(f.cargo).filter(([k, v]) => PRODUCT_MAP[k] && (v as number) > 0)) : {} }));
  }
  const her = data.heritage, strings = (a: unknown) => (Array.isArray(a) ? [...new Set(a.filter((x): x is string => typeof x === 'string'))] : []);
  her.beads = her.beads > 0 && isFinite(her.beads) ? her.beads : 0;
  her.spent = her.spent > 0 ? Math.min(her.spent, her.beads) : 0;
  her.owned = strings(her.owned).filter((x) => COSMETIC_MAP[x]);
  her.goals = strings(her.goals);
  if (typeof her.worn !== 'object' || Array.isArray(her.worn)) her.worn = {};
  for (const k of Object.keys(her.worn)) if (!her.owned.includes(her.worn[k]) || COSMETIC_MAP[her.worn[k]].slot !== k) delete her.worn[k];
  const town = data.city;
  for (const c of CITY) { const lv = town.levels[c.id]; town.levels[c.id] = Number.isInteger(lv) && lv > 0 ? Math.min(lv, CITY_RULES.maxLevel) : 0; }
  for (const k of Object.keys(town.levels)) if (!isCity(k)) delete town.levels[k];
  for (const k of ['purse', 'collectT', 'nextEventAt']) if (!(town[k] >= 0 && isFinite(town[k]))) town[k] = 0;
  const ev = town.event;
  if (ev && !(['wait', 'drive', 'work'].includes(ev.phase) && CITY.some((c) => c.answers === ev.kind) && (BUILDING_MAP[ev.at] || isCity(ev.at)) && ev.t >= 0 && ev.gold >= 0 && ev.gems >= 0 && ev.until >= 0)) town.event = null;
  const mk = data.market;
  for (const d of STALLS) { const lv = mk.stalls[d.id]; mk.stalls[d.id] = Number.isInteger(lv) && lv > 0 ? Math.min(lv, MARKET.maxStall) : 0; }
  for (const k of Object.keys(mk.stalls)) if (!STALL_MAP[k as StallId]) delete mk.stalls[k];
  for (const k of ['fairUntil', 'fairReadyAt']) if (!(mk[k] >= 0 && isFinite(mk[k]))) mk[k] = 0;
  for (const k of Object.keys(mk.book)) if (!PRODUCT_MAP[k] || !(mk.book[k] > 0 && isFinite(mk.book[k]))) delete mk.book[k];
  data.regions = Array.isArray(data.regions) ? [...new Set((data.regions as unknown[]).filter((r): r is string => typeof r === 'string' && !!REGION_MAP[r] && r !== HOME_REGION))] : [];
  for (const b of BUILDINGS) if (!data.buildings[b.id]) data.buildings[b.id] = createBuildingState(b.buildCost === 0 && b.stageRequired <= 1);
  for (const b of BUILDINGS) {
    const bs = data.buildings[b.id];
    if (!bs.input || typeof bs.input !== 'object') bs.input = {};
    for (const k of Object.keys(bs.input)) if (!PRODUCT_MAP[k] || !(bs.input[k] >= 0 && isFinite(bs.input[k]))) delete bs.input[k];
    const c = bs.cart;
    if (!c || !['idle', 'out', 'load', 'back', 'unload'].includes(c.phase) || (c.phase !== 'idle' && !BUILDING_MAP[c.src]) || !(c.t >= 0)) bs.cart = createCart();
    else if (!c.cargo || typeof c.cargo !== 'object') c.cargo = {};
    const up = bs.cartUp;
    if (!up || typeof up !== 'object') bs.cartUp = { speed: 0, cap: 0 };
    else for (const k of ['speed', 'cap'] as const) if (!(Number.isInteger(up[k]) && up[k] >= 0 && up[k] < CART_UPGRADES[k].mult.length)) up[k] = 0;
  }
  for (const p of PRODUCTS) {
    if (typeof data.inventory[p.id] !== 'number' || !isFinite(data.inventory[p.id])) data.inventory[p.id] = 0;
    const sm = data.sell[p.id];
    if (sm === true) data.sell[p.id] = 'all';
    else if (sm === false) data.sell[p.id] = 'none';
    else if (sm !== 'all' && sm !== 'surplus' && sm !== 'none' && sm !== 'export' && sm !== 'rail') data.sell[p.id] = p.defaultSell;
  }
  // v0.51: goods put aside for orders and requests
  for (const o of [...data.orders.list, ...(data.requests.active ? [data.requests.active] : [])]) if (!(o.packed >= 0 && o.packed <= o.amount)) o.packed = 0;
  const rq = data.requests.active;
  if (rq && (!PRODUCT_MAP[rq.product] || !(rq.amount > 0) || !(rq.gold >= 0) || !(rq.expiresAt > 0) || !['farmer', 'scarf', 'elder', 'kid'].includes(rq.style))) data.requests.active = null;
  data.farmName = cleanFarmName(data.farmName);
  if (!isFinite(data.gold)) data.gold = 0;
  return data as GameState;
}
