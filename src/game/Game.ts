import type { OrderState } from './state';
import { missingFor, takeGoods, unpack } from './systems/orders';
import { cleanFarmName } from './farmName';
import { ACHIEVEMENTS, BUILDING_MAP, CONFIG, LEGACY_MAP, MAIN_QUESTS, PRODUCT_MAP, SHOP_ITEMS, STAGES } from '../data';
import type { CartUpgradeId, RouteId, SellMode, StorageModuleId } from '../data';
import { EventBus } from '../core/EventBus';
import { fmt, fmtTime } from '../core/format';
import type { GameEvents } from './events';
import { createRunState, type BuyMode, type GameState } from './state';
import {
  legacyAutoWorkers, legacyStartBuildings, legacyStartGold, maxAffordable, milestoneMults, offlineCapSeconds, perkLevel, prestigeTokensClaimable, sheavesAvailable, upgradeCost, exportableAmount,
} from './economy';
import { addStat, collectPending, dispatchShip, earnGold, failContract, fastForward, simulate, type SimContext } from './simulation';
import {
  achievementTier, baselineFor, currentMainQuest, dailyProgress, isUnlockable, mainQuestProgress, makeContract, makeOrder, makeRequest, questReached, refreshDailies,
} from './progression';
import { OK, fail, type ActionResult } from './actions/host';
import * as logistics from './actions/logistics';
import * as regions from './actions/regions';
import * as storage from './actions/storage';
import * as carts from './actions/carts';
import * as city from './actions/city';
import * as market from './actions/market';
import * as heritage from './actions/heritage';

export interface OfflineReport {
  seconds: number;
  cappedSeconds: number;
  revenue: number;
  produced: Record<string, number>;
}

export type { ActionResult } from './actions/host';

/**
 * Game façade: owns the state, runs the simulation and exposes every player
 * action. Rendering/UI only talk to the game through this class and its bus.
 */
export class Game {
  readonly bus = new EventBus<GameEvents>();
  state: GameState;
  private incomeBuckets: number[] = new Array(CONFIG.incomeWindowSeconds).fill(0);
  private bucketTime = 0;
  private lastQuestReady = '';
  private sessionSeconds = 0;

  constructor(state: GameState, private clock: () => number = Date.now) {
    this.state = state;
  }

  now(): number { return this.clock(); }

  ctx(now = this.now()): SimContext {
    return { state: this.state, now, bus: this.bus, revenue: 0 };
  }

  // ---------------------------------------------------------------- loop ----

  tick(dt: number): void {
    const now = this.now();
    const ctx = this.ctx(now);
    simulate(ctx, dt);
    addStat(this.state, 'playSeconds', dt);
    this.sessionSeconds += dt;
    this.trackIncome(ctx.revenue, dt);
    this.housekeeping(now);
  }

  /** Low-frequency checks: orders, dailies, quest readiness. Cheap enough per frame. */
  private housekeeping(now: number): void {
    const s = this.state;
    for (const o of s.orders.list) if (o.expiresAt <= now) unpack(s, o);
    s.orders.list = s.orders.list.filter((o) => o.expiresAt > now);
    if (s.orders.list.length < CONFIG.orders.slots && now >= s.orders.nextRefreshAt) {
      const o = makeOrder(s, now);
      if (o) s.orders.list.push(o);
      s.orders.nextRefreshAt = now + CONFIG.orders.refreshSeconds * 1000;
    }
    if (s.buildings.port?.built) {
      const C = CONFIG.contracts;
      s.contracts.offers = s.contracts.offers.filter((o) => o.expiresAt > now);
      if (s.contracts.offers.length < C.offerSlots && now >= s.contracts.nextOfferAt) {
        const c = makeContract(s, now);
        if (c) { s.contracts.offers.push(c); this.bus.emit('contractOffer', { id: c.id, country: c.country, product: c.product }); }
        s.contracts.nextOfferAt = now + C.offerRefreshSeconds * 1000;
      }
    }
    this.riverCrate(now);
    this.villagerRequest(now);
    city.cityEmergency(this, now, this.incomePerSecond());
    logistics.deliveryBoard(this, now);
    refreshDailies(s, now);
    heritage.checkGoals(this);
    const mp = mainQuestProgress(s);
    const q = currentMainQuest(s);
    if (q && mp?.done && this.lastQuestReady !== q.id) {
      this.lastQuestReady = q.id;
      this.bus.emit('questReady', { id: q.id, title: q.title });
    }
  }

  /** Spawns and expires the drifting river crate (only while playing, never offline). */
  private riverCrate(now: number): void {
    const s = this.state, C = CONFIG.riverCrate, r = s.river;
    const later = () => now + (C.everySeconds[0] + Math.random() * (C.everySeconds[1] - C.everySeconds[0])) * 1000;
    if (r.crate && now > r.crate.spawnedAt + C.driftSeconds * 1000) {
      r.crate = null;
      r.nextCrateAt = later();
      this.bus.emit('crateMissed', {});
    }
    if (r.crate || !questReached(s, C.fromQuest)) return;
    // first time (or a save from before crates): schedule instead of spawning at once
    if (!r.nextCrateAt || r.nextCrateAt > now + C.everySeconds[1] * 1000) { r.nextCrateAt = later(); return; }
    // the story waits for a crate: send one at once instead of leaving the player to luck
    if (currentMainQuest(s)?.goal.type === 'crates') r.nextCrateAt = Math.min(r.nextCrateAt, now + 5000);
    if (now < r.nextCrateAt) return;
    const gems = Math.random() < C.gemChance ? C.gems[0] + Math.floor(Math.random() * (C.gems[1] - C.gems[0] + 1)) : 0;
    r.crate = { id: ++r.seq, spawnedAt: now, gems };
    this.bus.emit('crateSpawned', { id: r.crate.id });
  }

  /** Spawns and expires villager requests (only while playing, never offline). */
  private villagerRequest(now: number): void {
    const s = this.state, C = CONFIG.requests, r = s.requests;
    const later = () => now + (C.everySeconds[0] + Math.random() * (C.everySeconds[1] - C.everySeconds[0])) * 1000;
    if (r.active && now > r.active.expiresAt) {
      const gone = r.active;
      unpack(s, gone);
      r.active = null;
      r.nextAt = later();
      this.bus.emit('requestMissed', { id: gone.id, name: gone.name });
    }
    if (r.active || !questReached(s, C.fromQuest)) return;
    if (!r.nextAt || r.nextAt > now + C.everySeconds[1] * 1000) { r.nextAt = later(); return; }
    if (now < r.nextAt) return;
    const q = makeRequest(s, now);
    if (!q) { r.nextAt = later(); return; }
    r.active = q;
    this.bus.emit('requestNew', { id: q.id, name: q.name, product: q.product, amount: q.amount });
  }

  /** Hands the villager what they asked for. */
  deliverRequest(): ActionResult {
    const s = this.state, q = s.requests.active, C = CONFIG.requests;
    if (!q) return fail('Bekleyen köylü isteği yok');
    if (!takeGoods(s, q)) return fail(`Yeterli ${PRODUCT_MAP[q.product].name.toLocaleLowerCase('tr')} yok`);
    earnGold(this.ctx(), q.gold);
    s.gems += q.gems;
    s.requests.active = null;
    s.requests.nextAt = this.now() + (C.everySeconds[0] + Math.random() * (C.everySeconds[1] - C.everySeconds[0])) * 1000;
    addStat(s, 'requests', 1);
    this.bus.emit('requestDelivered', { id: q.id, name: q.name, gold: q.gold, gems: q.gems });
    return OK;
  }

  /** Whether the waiting request can be handed over now. */
  canDeliverRequest(): boolean {
    const q = this.state.requests.active;
    return !!q && missingFor(this.state, q) === 0;
  }

  /** Where the crate is on its way downstream: 0 just appeared, 1 about to leave. Null when there is none. */
  crateProgress(now = this.now()): number | null {
    const c = this.state.river.crate;
    return c ? Math.min(1, Math.max(0, (now - c.spawnedAt) / (CONFIG.riverCrate.driftSeconds * 1000))) : null;
  }

  /** The gold a crate would pay right now. */
  crateGold(): number {
    const C = CONFIG.riverCrate;
    return Math.max(C.minGold, Math.round(this.incomePerSecond() * C.goldSeconds));
  }

  /** Fishes the drifting crate out of the river. */
  claimCrate(): ActionResult {
    const s = this.state, c = s.river.crate;
    if (!c) return fail('Nehirde sandık yok');
    const gold = this.crateGold();
    earnGold(this.ctx(), gold);
    s.gems += c.gems;
    s.river.crate = null;
    s.river.nextCrateAt = this.now() + (CONFIG.riverCrate.everySeconds[0] + Math.random() * (CONFIG.riverCrate.everySeconds[1] - CONFIG.riverCrate.everySeconds[0])) * 1000;
    addStat(s, 'crates', 1);
    this.bus.emit('crateClaimed', { gold, gems: c.gems });
    return OK;
  }

  private trackIncome(revenue: number, dt: number): void {
    this.incomeBuckets[this.incomeBuckets.length - 1] += revenue;
    this.bucketTime += dt;
    while (this.bucketTime >= 1) {
      this.bucketTime -= 1;
      this.incomeBuckets.shift();
      this.incomeBuckets.push(0);
    }
  }

  /** Average gold per second over the tracking window. */
  incomePerSecond(): number {
    const span = Math.min(this.incomeBuckets.length, Math.max(1, this.sessionSeconds));
    return this.incomeBuckets.reduce((a, b) => a + b, 0) / span;
  }

  /** Applies real time that passed while the game was closed or hidden. */
  applyOffline(elapsedSeconds: number): OfflineReport | undefined {
    if (elapsedSeconds <= 1) return undefined;
    const cap = offlineCapSeconds(this.state);
    const secs = Math.min(elapsedSeconds, cap);
    const startNow = this.now() - elapsedSeconds * 1000;
    const stageBefore = this.state.stage;
    const levelBefore = this.state.level;
    const res = fastForward(this.state, startNow, secs);
    if (this.state.stage !== stageBefore) this.bus.emit('stageUp', { stage: this.state.stage });
    if (this.state.level !== levelBefore) this.bus.emit('levelUp', { level: this.state.level, gems: (this.state.level - levelBefore) * CONFIG.xp.levelUpGems });
    return { seconds: elapsedSeconds, cappedSeconds: secs, revenue: res.revenue, produced: res.produced };
  }

  // ------------------------------------------------------------- actions ----

  collect(id: string): ActionResult {
    const b = this.state.buildings[id];
    if (!b?.built) return fail('Bina inşa edilmemiş');
    const had = Object.values(b.pending).some((v) => v > 0);
    if (!had) return fail('Toplanacak ürün yok');
    const all = collectPending(this.ctx(), id, true);
    if (!all) {
      const p = Object.keys(b.pending)[0];
      const cat = PRODUCT_MAP[p]?.category === 'raw' ? 'Ambar' : 'Depo';
      this.toast(`${cat} dolu! Geliştir veya ürün sat.`, 'warn');
    }
    return OK;
  }

  // map regions (actions/regions.ts)
  buyRegion(id: string) { return regions.buyRegion(this, id); }
  regionBlocker(id: string) { return regions.regionBlocker(this.state, id); }
  regionOwned(id: string) { return regions.regionOwned(this.state, id); }
  cameraBounds() { return regions.cameraBounds(this.state); }

  // town centre (actions/city.ts)
  buildCity(id: string) { return city.buildCity(this, id); }
  takeTax() { return city.takeTax(this); }
  sendCrew() { return city.sendCrew(this); }

  // town market (actions/market.ts)
  buyStall(id: string) { return market.buyStall(this, id); }
  startFair() { return market.startFair(this); }

  // logistics (actions/logistics.ts)
  dispatchTruck() { return logistics.dispatchTruck(this); }
  vehicle(id: number) { return logistics.vehicle(this, id); }
  dispatchVehicle(id: number) { return logistics.dispatchVehicle(this, id); }
  buyVehicle() { return logistics.buyVehicle(this); }
  vehicleUpgradeCost(id: number) { return logistics.vehicleUpgradeCost(this, id); }
  upgradeVehicle(id: number) { return logistics.upgradeVehicle(this, id); }
  setRoute(id: number, route: RouteId) { return logistics.setRoute(this, id, route); }
  deliveryVehicle(reqId: string) { return logistics.deliveryVehicle(this, reqId); }
  sendDelivery(reqId: string) { return logistics.sendDelivery(this, reqId); }
  declineDelivery(reqId: string) { return logistics.declineDelivery(this, reqId); }
  customerName(id: string) { return logistics.customerName(this, id); }
  dispatchTrain() { return logistics.dispatchTrain(this); }

  // storage modules and reserve (actions/storage.ts)
  buyModule(dock: string, mod: StorageModuleId) { return storage.buyModule(this, dock, mod); }
  buyCartUpgrade(id: string, kind: CartUpgradeId) { return carts.buyCartUpgrade(this, id, kind); }
  buyYardUpgrade(id: string, kind: string) { return logistics.buyYardUpgrade(this, id, kind); }
  setKeep(product: string, share: number) { return storage.setKeep(this, product, share); }

  dispatchShip(): ActionResult {
    const s = this.state;
    if (!s.buildings.port?.built) return fail('Liman inşa edilmemiş');
    if (s.ship.phase === 'loading') return fail('Vinç gemiyi yüklüyor');
    if (s.ship.phase !== 'idle') return fail('Gemi seferde');
    if (!dispatchShip(this.ctx())) {
      const coming = s.ship.feeders.some((f) => f.phase !== 'idle') || Object.keys(s.inventory).some((p) => exportableAmount(s, p) >= 1);
      return fail(coming ? "Rıhtım boş: kamyonetler malı Ambar ve Depo'dan rıhtıma taşıyor." : 'İhraç edilecek ürün yok. Depo menüsünden ürünleri "İhraç" olarak işaretle.');
    }
    return OK;
  }

  build(id: string): ActionResult {
    const def = BUILDING_MAP[id];
    const b = this.state.buildings[id];
    if (b.built) return fail('Zaten inşa edildi');
    const u = isUnlockable(this.state, id);
    if (!u.ok) return fail(u.reason!);
    if (this.state.gold < def.buildCost) return fail('Yeterli altın yok');
    this.state.gold -= def.buildCost;
    b.built = true;
    b.level = 1;
    if (def.worker && legacyAutoWorkers(this.state)) b.worker = true;
    this.bus.emit('built', { building: id });
    // A new consumer must not starve: products it uses switch from "sell all" to "sell surplus".
    for (const inp of def.recipe?.inputs ?? []) {
      const con = this.state.contracts.active;
      if (this.state.sell[inp.product] === 'all') {
        this.state.sell[inp.product] = 'surplus';
        this.toast(`${PRODUCT_MAP[inp.product].name} artık "Fazlası" modunda: kamyon ${def.name} için yedek bırakır`, 'info');
      } else if (con?.product === inp.product && con.prevMode === 'all') con.prevMode = 'surplus';
    }
    return OK;
  }

  /** Number of levels the current buy mode would purchase (≥1 when not maxed). */
  buyCount(id: string, mode: BuyMode = this.state.settings.buyMode): number {
    const def = BUILDING_MAP[id];
    const b = this.state.buildings[id];
    const remaining = def.upgrade.maxLevel - b.level;
    if (remaining <= 0) return 0;
    if (mode === 'max') return Math.max(1, maxAffordable(def, b.level, this.state.gold));
    return Math.min(mode, remaining);
  }

  upgrade(id: string, mode: BuyMode = this.state.settings.buyMode): ActionResult {
    const def = BUILDING_MAP[id];
    const b = this.state.buildings[id];
    if (!b.built) return fail('Bina inşa edilmemiş');
    const n = this.buyCount(id, mode);
    if (n <= 0) return fail('Maksimum seviye');
    const cost = upgradeCost(def, b.level, n);
    if (this.state.gold < cost) return fail('Yeterli altın yok');
    this.state.gold -= cost;
    const from = b.level;
    b.level += n;
    addStat(this.state, 'upgrades', n);
    const tierChanged = milestoneMults(def, from).tier !== milestoneMults(def, b.level).tier;
    this.bus.emit('upgraded', { building: id, from, to: b.level, tierChanged });
    return OK;
  }

  hire(id: string, role: 'worker' | 'manager'): ActionResult {
    const def = BUILDING_MAP[id];
    const b = this.state.buildings[id];
    if (!b.built) return fail('Bina inşa edilmemiş');
    const staff = role === 'worker' ? def.worker : def.manager;
    if (!staff) return fail('Bu binada bu pozisyon yok');
    if (role === 'worker' ? b.worker : b.manager) return fail('Zaten işe alındı');
    if (role === 'manager' && def.manager && b.level < def.manager.levelRequired) return fail(`Seviye ${def.manager.levelRequired} gerekli`);
    if (this.state.gold < staff.cost) return fail('Yeterli altın yok');
    this.state.gold -= staff.cost;
    if (role === 'worker') b.worker = true;
    else { b.manager = true; addStat(this.state, 'managers', 1); }
    addStat(this.state, 'hires', 1);
    this.bus.emit('hired', { building: id, role });
    return OK;
  }

  setSell(product: string, mode: SellMode): void {
    if (this.state.sell[product] !== mode) addStat(this.state, 'sellModes', 1);
    this.state.sell[product] = mode;
  }

  /** Starts putting goods aside for an order; the one prepared before pauses and keeps its goods. */
  prepareOrder(orderId: string): ActionResult {
    const list = this.state.orders.list;
    if (!list.some((o) => o.id === orderId)) return fail('Sipariş bulunamadı');
    for (const o of list) o.packing = o.id === orderId && o.packed < o.amount;
    return OK;
  }

  canDeliverOrder(o: OrderState): boolean { return missingFor(this.state, o) === 0; }

  deliverOrder(orderId: string): ActionResult {
    const s = this.state;
    const o = s.orders.list.find((x) => x.id === orderId);
    if (!o) return fail('Sipariş bulunamadı');
    if (!takeGoods(s, o)) return fail(`Yeterli ${PRODUCT_MAP[o.product].name.toLocaleLowerCase('tr')} yok`);
    earnGold(this.ctx(), o.gold);
    s.gems += o.gems;
    s.orders.list = s.orders.list.filter((x) => x.id !== orderId);
    s.orders.nextRefreshAt = Math.min(s.orders.nextRefreshAt, this.now() + CONFIG.orders.refreshSeconds * 1000);
    addStat(s, 'orders', 1);
    this.bus.emit('orderDelivered', { id: o.id, gold: o.gold, gems: o.gems });
    return OK;
  }

  /** Takes a contract from the board. Its product switches to "export" until it ends. */
  acceptContract(id: string): ActionResult {
    const s = this.state;
    if (!s.buildings.port?.built) return fail('Liman inşa edilmemiş');
    if (s.contracts.active) return fail('Önce mevcut sözleşmeyi tamamla');
    const c = s.contracts.offers.find((o) => o.id === id);
    if (!c) return fail('Sözleşme artık geçerli değil');
    const now = this.now();
    s.contracts.offers = s.contracts.offers.filter((o) => o.id !== id);
    s.contracts.active = { ...c, progress: 0, shipped: false, expiresAt: now + c.duration * 1000, prevMode: s.sell[c.product] };
    s.sell[c.product] = 'export';
    this.bus.emit('contractAccepted', { id: c.id, country: c.country, product: c.product });
    return OK;
  }

  abandonContract(): ActionResult {
    const con = this.state.contracts.active;
    if (!con) return fail('Aktif sözleşme yok');
    if (con.shipped) return fail('Ürünler yolda, sözleşme tamamlanmak üzere');
    failContract(this.ctx(), 'abandoned');
    return OK;
  }

  claimMainQuest(): ActionResult {
    const s = this.state;
    const q = currentMainQuest(s);
    const p = mainQuestProgress(s);
    if (!q || !p?.done) return fail('Görev henüz tamamlanmadı');
    this.grant(q.reward.gold ?? 0, q.reward.gems ?? 0, q.title);
    do s.quests.mainIndex += 1; while (s.quests.skip.includes(MAIN_QUESTS[s.quests.mainIndex]?.id));
    const next = MAIN_QUESTS[s.quests.mainIndex];
    s.quests.mainBaseline = next ? baselineFor(s, next.goal) : 0;
    return OK;
  }

  claimDaily(id: string): ActionResult {
    const d = this.state.quests.daily.list.find((x) => x.id === id);
    if (!d || d.claimed) return fail('Ödül alınamaz');
    if (dailyProgress(this.state, d) < d.amount) return fail('Görev henüz tamamlanmadı');
    d.claimed = true;
    addStat(this.state, 'dailiesClaimed', 1);
    this.grant(d.gold, d.gems, d.title);
    return OK;
  }

  claimAchievement(id: string): ActionResult {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (!a) return fail('Başarım yok');
    const t = achievementTier(this.state, id);
    if (t.reached <= t.claimed) return fail('Yeni kademe yok');
    const gems = a.gems[t.claimed];
    this.state.quests.achievements[id] = t.claimed + 1;
    addStat(this.state, 'achievementsClaimed', 1);
    this.state.gems += gems;
    this.bus.emit('achievement', { id, title: a.title, tier: t.claimed + 1, gems });
    return OK;
  }

  private grant(gold: number, gems: number, title: string): void {
    if (gold > 0) earnGold(this.ctx(), gold);
    this.state.gems += gems;
    this.bus.emit('rewardClaimed', { title, gold, gems });
  }

  shopCost(itemId: string): number {
    const item = SHOP_ITEMS.find((i) => i.id === itemId)!;
    if (item.effect.type === 'offlineCap') {
      const n = this.state.shop.purchases[itemId] ?? 0;
      return Math.round(item.costGems * Math.pow(item.effect.costGrowth, n));
    }
    return item.costGems;
  }

  shopAvailable(itemId: string): boolean {
    const item = SHOP_ITEMS.find((i) => i.id === itemId)!;
    if (item.effect.type === 'offlineCap') return (this.state.shop.purchases[itemId] ?? 0) < item.effect.maxPurchases;
    return true;
  }

  buyShopItem(itemId: string): ActionResult {
    const s = this.state;
    const item = SHOP_ITEMS.find((i) => i.id === itemId);
    if (!item) return fail('Ürün yok');
    if (!this.shopAvailable(itemId)) return fail('Maksimuma ulaşıldı');
    const cost = this.shopCost(itemId);
    if (s.gems < cost) return fail('Yeterli elmas yok');
    const now = this.now();
    const e = item.effect;
    if (e.type === 'timewarp') {
      // Simulate on a copy: a warp that would earn nothing is refused and changes nothing.
      const trial = structuredClone(s);
      const res = fastForward(trial, now, e.seconds);
      if (res.revenue <= 0) return fail('Zaman atlaması yalnızca otomatik üretim ve satışla çalışır. Önce işçi ve şoför al.');
      Object.assign(s, trial);
      s.gems -= cost;
      this.toast(`Zaman atlaması: +${fmt(res.revenue)} altın (${fmtTime(e.seconds)})`, 'good');
    } else if (e.type === 'boost') {
      s.gems -= cost;
      const base = Math.max(now, s.boosts.profitUntil);
      s.boosts = { profitMult: e.mult, profitUntil: base + e.seconds * 1000 };
      this.toast(`Kâr ×${e.mult} aktif!`, 'good');
    } else {
      s.gems -= cost;
      this.toast(`Çevrimdışı süre sınırı: ${fmtTime(offlineCapSeconds(s) + e.addSeconds)}`, 'good');
    }
    s.shop.purchases[itemId] = (s.shop.purchases[itemId] ?? 0) + 1;
    return OK;
  }

  prestigeAvailable(): number {
    return prestigeTokensClaimable(this.state);
  }

  /** Resets the run, keeping gems, tokens, stats, achievements and shop upgrades. */
  prestige(): ActionResult {
    const tokens = prestigeTokensClaimable(this.state);
    if (tokens <= 0) return fail(`En az ${fmt(CONFIG.prestige.minRunEarnings)} altın kazanmalısın`);
    const s = this.state;
    const beads = this.prestigeBeads();
    s.prestige.tokens += tokens;
    s.prestige.count += 1;
    addStat(s, 'prestiges', 1);
    createRunState(s, this.now());
    s.heritage.goals = [];
    this.applyRunPerks();
    // Counter quests keep their baseline; state quests re-evaluate naturally.
    this.bus.emit('reset', {});
    heritage.earnBeads(this, beads);
    this.bus.emit('generation', { count: s.prestige.count, sheaves: tokens, beads });
    return OK;
  }

  /** Evil-eye beads an investment would pay now (v0.58). */
  prestigeBeads(): number {
    return heritage.prestigeBeads(this.state, this.prestigeAvailable(), CONFIG.prestige.minRunEarnings);
  }
  beadsAvailable(): number { return heritage.beadsAvailable(this.state); }
  heritageRank(): number { return heritage.heritageRank(this.state); }
  buyCosmetic(id: string): ActionResult { return heritage.buyCosmetic(this, id); }
  toggleCosmetic(id: string): ActionResult { return heritage.toggleCosmetic(this, id); }

  /** Legacy perks that act at the start of every run. */
  private applyRunPerks(): void {
    const s = this.state;
    s.gold += legacyStartGold(s);
    for (const id of legacyStartBuildings(s)) { 
      s.buildings[id].built = true; s.buildings[id].level = 1;
      for (const inp of BUILDING_MAP[id].recipe?.inputs ?? []) if (s.sell[inp.product] === 'all') s.sell[inp.product] = 'surplus'; // as when building it
    }
    if (legacyAutoWorkers(s)) for (const id in s.buildings) if (s.buildings[id].built && BUILDING_MAP[id].worker) s.buildings[id].worker = true;
  }

  sheavesAvailable(): number {
    return sheavesAvailable(this.state);
  }

  /** Cost of the next level of a Legacy perk, or undefined when maxed. */
  legacyCost(id: string): number | undefined {
    const def = LEGACY_MAP[id];
    return def?.costs[perkLevel(this.state, id)];
  }

  buyLegacy(id: string): ActionResult {
    const def = LEGACY_MAP[id];
    if (!def) return fail('Bilinmeyen geliştirme');
    const cost = this.legacyCost(id);
    if (cost === undefined) return fail('Maksimum seviye');
    if (sheavesAvailable(this.state) < cost) return fail('Yeterli Altın Başak yok');
    const s = this.state;
    s.prestige.spent += cost;
    s.prestige.perks[id] = perkLevel(s, id) + 1;
    addStat(s, 'legacyPerks', 1);
    // perks that matter immediately
    if (def.effect.type === 'autoWorkers') for (const bid in s.buildings) if (s.buildings[bid].built && BUILDING_MAP[bid].worker) s.buildings[bid].worker = true;
    this.bus.emit('legacy', { perk: id, level: s.prestige.perks[id] });
    this.toast(`${def.name} → Seviye ${s.prestige.perks[id]}`, 'good');
    return OK;
  }

  /** Names the farm; the board in the yard, the top plate and the loading screen show it. */
  renameFarm(raw: string): ActionResult {
    const name = cleanFarmName(raw);
    if (!name) return fail('Çiftliğine bir isim yaz');
    if (name === this.state.farmName) return OK;
    this.state.farmName = name;
    this.toast(`Yeni tabela asıldı: ${name}`, 'good');
    return OK;
  }

  replaceState(state: GameState): void {
    this.state = state;
    this.incomeBuckets.fill(0);
    this.sessionSeconds = 0;
    this.lastQuestReady = '';
    this.bus.emit('reset', {});
  }

  toast(text: string, kind: 'info' | 'good' | 'warn' = 'info'): void {
    this.bus.emit('toast', { text, kind });
  }

  stageDef(id = this.state.stage) {
    return STAGES.find((s) => s.id === id);
  }
}
