/**
 * Headless test suite for game logic (no browser needed): `npm test`.
 * Covers formulas, the production chain, offline catch-up, saves/migrations,
 * quests and a greedy-bot pacing check of the economy.
 */
import { CITY, CITY_RULES, isCity } from '../src/data';
import { cityPerk, cityBlocker, cityCost, cityLevel, cityMood, cityTax } from '../src/game/city';
import { crewSeconds, payTax } from '../src/game/systems/city';
import { cityEmergency } from '../src/game/actions/city';
import { V23_QUESTS, V24_QUESTS } from '../src/save/migrations';
import { fairRemaining, hotProducts, marketPrice, stallBlocker, stallCost, stallLevel } from '../src/game/market';
import { readFileSync } from 'node:fs';
import { BUILDINGS, BUILDING_MAP, CHAPTERS, CONFIG, COSMETICS, COSMETIC_MAP, COUNTRIES, DISTRICTS, HERITAGE_GOALS, HERITAGE_RANKS, HOME_REGION, CITY_REGION, LANDS, LEGACY_PERKS, MAIN_QUESTS, MARKET, STALLS, PRODUCT_MAP, REGIONS, REGION_MAP, STAGES, TRUCK_TRIP, WORLD } from '../src/data';
import { Game } from '../src/game/Game';
import { createNewState, createRunState, type GameState } from '../src/game/state';
import {
  contractPayout, cycleTime, batchesPerCycle, exportDemand, exportPrice, sellReserve, sellableAmount, globalProfitMult, maxAffordable, offlineCapSeconds, sellPrice, shipCapacity, truckCapacity, upgradeCost, storageCapacityOf,
  nextFleetSlot, vehicleCapacity, vehiclePrice, vehicleTripTime, trainPrice, regionProfitMult, vehicleRoundTrip, dockOf, dockCount, loadSeconds, nextModule, keepAmount, legTime, trainCapacity,
} from '../src/game/economy';
import { simulate, fastForward, cartSource, cartCapacity, cartRound, cartLeg, cartSupply, hasCart, inputLimit, nextCartUpgrade } from '../src/game/simulation';
import { advanceCart } from '../src/game/systems/carts';
import { shipLoading } from '../src/game/systems/port';
import { trainLoading } from '../src/game/systems/rail';
import { feederCapacity, feederCount, feederLeg, nextYardUpgrade, platformTotal, wanted, yardSupply } from '../src/game/systems/yard';
import { buildingTier } from '../src/game/status';
import { drives } from '../src/render/world/drives';
import { nearestLot } from '../src/render/world/lots';
import { decorSpots } from '../src/render/world/lotDecor';
import { LOT_IDS, lotDistance, lotOf, lots } from '../src/render/world/lots';
import { routeBetween, gateOf } from '../src/render/world/roadGraph';
import { junctions as roadJunctions, polyDist, walkOut, yields, yieldSigns } from '../src/render/world/junctions';
import { JunctionControl, MAX_WAIT, SIGNAL, STOP } from '../src/render/scene/junctionControl';
import { doorSpots, fixedProps, onRoad, setProps, walkable, walkBetween } from '../src/render/world/footpaths';
import { bayIn, bayOut, bayPose } from '../src/render/world/bays';
import { LegQueue } from '../src/render/scene/legQueue';
import { LegPath } from '../src/render/scene/truckMotion';
import { TRUCK_LENGTHS } from '../src/render/models/vehicles';
import { V20_QUESTS, V21_QUESTS } from '../src/save/migrations';
import { SaveManager, migrate, normalize } from '../src/save/SaveManager';
import { MemoryStorageAdapter } from '../src/platform/StorageAdapter';
import { fmt } from '../src/core/format';
import { buildingProducing, chapterOf, chapterRange, dockOpen, questDone, isUnlockable, mainQuestProgress, makeContract, makeOrder } from '../src/game/progression';
import { questHint } from '../src/game/questHint';
import { earnStep, questCost } from '../src/game/nextStep';
import { FARM_NAMES, cleanFarmName, suggestFarmName } from '../src/game/farmName';
import * as THREE from 'three';
import { BEATS_PER_BAR, chordOf, composeBar, inKey, moodFor, tempo, triad, TONIC, type Mood } from '../src/audio/music';
import { MAX_VOICES, REPEAT, VOICE_OF, workshopMix, type WorkSource } from '../src/audio/workshop';
import { ambienceMix, type AmbienceSource } from '../src/audio/ambience';
import { birchTrunkGeometry, crownGeometry, cypressGeometry, fernGeometry, pineGeometry, trunkGeometry, willowGeometry } from '../src/render/foliage';
import { PAL } from '../src/render/materials';
import { makeCart, makeShip, makeTrain, makeTruck } from '../src/render/models';
import { meshGlows } from '../src/render/lightField';
import { seasonAt, seasonLook } from '../src/data/seasons';
import { villagerLine } from '../src/game/chatter';
import { wetStep } from '../src/render/rain';
import { stillWaterGeometry } from '../src/render/water';
import { groundAt } from '../src/render/world/ground';
import { inShare, landSvg, liveSvg, onLand, pinAt, project, sceneryOf } from '../src/ui/mapArt';
import { landState, nextLand } from '../src/ui/regions';
import { DOOR_HOLD, DOOR_REST, DoorTimer, Machinery, meshAngle, turnTo } from '../src/render/models/machines';
import { figureData, HIP, patrol, poseIdle, poseWalk, poseWork, setGait, THIGH, UPPER_ARM, walkPhase, type FigureData, type Job } from '../src/render/models/motion';
import { steerAngle, trail } from '../src/render/scene/truckMotion';
import { CITY_BLOCKS, CITY_HAL, WALKER_BLOCKS } from '../src/render/world/cityPlan';
import { arriveLeg, destLeg, homeLeg, legLength, slotPoint, storyLeg } from '../src/render/world/truckPaths';
import { RAIL_X, toWorld, nearestFootprint, ROADS, BRIDGE_ROAD, FOOTPRINTS, footprintDistance, resolveRoads, riverX, RIVER_HALF } from '../src/render/world/roads';
import { BOSPHORUS, SITES, distToPolyline, straitAt, straitEdge, BAY, bayEdge, lakeEdge, PEAK, QUARRY_PIT, paddyPlot, paddyWet, springsStep, springsWet, terrainHeight, LAKE, FALLS_POOL } from '../src/render/world/terrain';

let passed = 0, failed = 0;
/** `TEST_FILTER=pacing npm test` runs only the tests whose name contains the text. */
const FILTER = process.env.TEST_FILTER;
/** `npm run test:quick` (--quick or QUICK=1) skips the long economy simulations. */
const QUICK = !!process.env.QUICK || process.argv.includes('--quick');
/** The story as it was before the town centre (v0.59) added its own quests, and where a migrated save stands in it. */
const OLD = MAIN_QUESTS.filter((q) => V23_QUESTS.includes(q.id));
const nextOld = (s: GameState) => OLD.find((q) => !questDone(s, MAIN_QUESTS.indexOf(q)))?.id;
const SLOW = ['bot reaches'];
function test(name: string, fn: () => void | Promise<void>) {
  if (FILTER && !name.includes(FILTER)) return Promise.resolve();
  if (QUICK && SLOW.some((k) => name.includes(k))) { console.log(`  - ${name} (atlandı: hızlı mod)`); return Promise.resolve(); }
  const t0 = Date.now();
  const took = () => { const ms = Date.now() - t0; return ms >= 500 ? ` (${(ms / 1000).toFixed(1)} sn)` : ''; };
  return Promise.resolve().then(fn).then(
    () => { passed++; console.log(`  ✓ ${name}${took()}`); },
    (e) => { failed++; console.log(`  ✗ ${name}\n    ${e?.stack ?? e}`); },
  );
}
function assert(c: unknown, msg = 'assertion failed'): asserts c { if (!c) throw new Error(msg); }

function makeGame(startMs = 1_700_000_000_000) {
  let t = startMs;
  const g = new Game(createNewState(t), () => t);
  return { g, advance: (sec: number, step = 0.1) => { for (let i = 0; i < sec / step; i++) { t += step * 1000; g.tick(step); } }, setTime: (ms: number) => (t = ms), time: () => t };
}

async function main() {
  console.log('Formulas');
  await test('geometric bulk cost equals sum of singles', () => {
    const d = BUILDING_MAP.wheat_field;
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += upgradeCost(d, 5 + i, 1);
    assert(Math.abs(sum - upgradeCost(d, 5, 10)) < 1e-6 * sum);
  });
  await test('maxAffordable never exceeds gold', () => {
    const d = BUILDING_MAP.mill;
    for (const gold of [0, 59, 60, 1000, 1e6, 1e12]) {
      const n = maxAffordable(d, 3, gold);
      assert(n === 0 || upgradeCost(d, 3, n) <= gold * (1 + 1e-9), `gold ${gold} n ${n}`);
      if (n < d.upgrade.maxLevel - 3) assert(upgradeCost(d, 3, n + 1) > gold, 'not maximal');
    }
  });
  await test('number formatting', () => {
    assert(fmt(999) === '999' && fmt(1500) === '1.5B' && fmt(2_000_000) === '2Mn' && fmt(3.2e9) === '3.2Mr', `${fmt(1500)} ${fmt(2e6)}`);
  });

  console.log('Production chain');
  await test('field requires manual tap without worker', () => {
    const { g, advance } = makeGame();
    advance(6);
    assert((g.state.inventory.wheat as number) === 0, 'wheat should wait for tap');
    assert((g.state.buildings.wheat_field.pending.wheat ?? 0) === 4, 'pending 4');
    assert(g.collect('wheat_field').ok);
    assert(g.state.inventory.wheat === 4);
  });
  await test('truck sells and earns gold', () => {
    const { g, advance } = makeGame();
    g.state.inventory.wheat = 10;
    assert(g.dispatchTruck().ok);
    advance(vehicleRoundTrip(g.state, g.state.fleet[0], ['silo']) + 1);
    assert(g.state.gold > 9.9, `gold ${g.state.gold}`);
    assert(g.state.stats.trips === 1);
  });
  console.log('Logistics (v0.14)');
  await test('fleet: buy trucks by depot level, each with its own trip', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    assert(s.fleet.length === 1 && s.fleet[0].cls === 0, 'starts with one pickup');
    s.gold = 1e6;
    assert(!g.buyVehicle().ok, 'second truck needs depot level 10');
    s.buildings.truck_depot.level = 10;
    assert(g.buyVehicle().ok && (s.fleet.length as number) === 2 && s.fleet[1].id === 2);
    s.inventory.wheat = 500;
    assert(g.dispatchVehicle(1).ok && g.dispatchVehicle(2).ok, 'both trucks leave');
    assert(!g.dispatchTruck().ok, 'no idle truck left');
    advance(vehicleRoundTrip(s, s.fleet[0], ['silo']) * 2);
    assert(s.stats.trips === 2 && s.fleet.every((v) => v.phase === 'idle'), 'both come back');
  });
  await test('vehicle classes: bigger, faster, and the reefer pays more for chilled goods', () => {
    const { g } = makeGame();
    const s = g.state;
    s.gold = 1e12;
    const v = s.fleet[0];
    const cap0 = vehicleCapacity(s, v), trip0 = vehicleTripTime(s, v);
    assert(g.upgradeVehicle(1).ok && v.cls === 1, 'pickup → van');
    assert(vehicleCapacity(s, v) > cap0 && vehicleTripTime(s, v) < trip0, 'van carries more and is faster');
    assert(!g.upgradeVehicle(1).ok, 'lorry needs stage 2');
    s.stage = 3;
    assert(g.upgradeVehicle(1).ok && g.upgradeVehicle(1).ok && (v.cls as number) === 3, 'lorry → reefer');
    assert(!g.upgradeVehicle(1).ok, 'top class');
    const now = g.now();
    assert(Math.abs(vehiclePrice(s, v, 'cheese', now) / sellPrice(s, 'cheese', now) - 1.3) < 1e-9, 'cheese +30% with the reefer');
    assert(Math.abs(vehiclePrice(s, v, 'bread', now) / sellPrice(s, 'bread', now) - 1) < 1e-9, 'bread is not chilled');
  });
  await test('routes: the city pays 35% more but takes longer; it unlocks at stage 3', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    const v = s.fleet[0];
    assert(!g.setRoute(1, 'city').ok, 'city needs stage 3');
    s.stage = 3;
    const tripMarket = vehicleTripTime(s, v);
    assert(g.setRoute(1, 'city').ok && v.route === 'city');
    assert(Math.abs(vehicleTripTime(s, v) / tripMarket - 1.8) < 1e-9, 'trip ×1.8');
    s.inventory.bread = 10;
    const expect = 10 * vehiclePrice(s, v, 'bread', g.now());
    const gold0 = s.gold;
    assert(g.dispatchVehicle(1).ok);
    advance(vehicleRoundTrip(s, v) + 1);
    assert(Math.abs(s.gold - gold0 - expect) / expect < 0.01, `city price paid (${s.gold - gold0} vs ${expect})`);
    assert(s.stats.cityTrips === 1);
  });
  await test('deliveries: requests appear, a truck carries them and pays more than the market', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === CONFIG.logistics.deliveryFromQuest);
    s.buildings.mill.built = true;
    advance(CONFIG.logistics.deliveryEverySeconds[1] * 2 + 2, 1);
    assert(s.deliveries.list.length >= 1, 'a customer asked for something');
    const d = s.deliveries.list[0];
    assert(d.amount <= vehicleCapacity(s, s.fleet[0]), 'fits the truck');
    assert(d.gold > d.amount * sellPrice(s, d.product, g.now()), 'pays better than the market');
    assert(!g.sendDelivery(d.id).ok, 'needs the goods in storage');
    s.inventory[d.product] = d.amount;
    const gold0 = s.gold, gems0 = s.gems;
    assert(g.sendDelivery(d.id).ok, 'truck leaves with the order');
    assert(s.fleet[0].job?.customer === d.customer && !s.deliveries.list.some((x) => x.id === d.id));
    advance(vehicleRoundTrip(s, s.fleet[0], [dockOf(d.product)]) + 1);
    assert(s.stats.deliveries === 1 && s.gold - gold0 >= d.gold && s.gems - gems0 >= d.gems, 'paid on arrival');
    assert(s.fleet[0].job === null && s.fleet[0].phase === 'idle');
  });
  await test('deliveries expire, and the logistics manager serves them automatically', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    const now = g.now();
    s.deliveries.list.push({ id: 'dx', customer: 'okul', product: 'bread', amount: 5, gold: 999, gems: 0, expiresAt: now + 5000 });
    advance(6, 1);
    assert(!s.deliveries.list.some((x) => x.id === 'dx'), 'expired request is gone');
    s.buildings.truck_depot.manager = true;
    s.inventory.bread = 5;
    s.deliveries.list.push({ id: 'dy', customer: 'okul', product: 'bread', amount: 5, gold: 999, gems: 0, expiresAt: g.now() + 60_000 });
    advance(1, 0.5);
    assert(s.fleet[0].job?.customer === 'okul', 'manager sent it');
  });
  await test('train: rail goods ride to the city at a better price; the driver automates it', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    s.stage = 3;
    s.gold = 1e9;
    assert(g.build('rail_station').ok, 'station builds at stage 3');
    s.inventory.cheese = 100;
    s.sell.cheese = 'rail';
    assert(!g.dispatchTruck().ok, 'trucks do not take rail goods');
    const r0 = g.dispatchTrain();
    assert(!r0.ok && /kamyonet/.test((r0 as { reason: string }).reason), `v0.27: nothing on the platform yet (${(r0 as { reason?: string }).reason})`);
    // the yard trucks bring the cheese from the Depo to the platform (bed tier 2: 19% of a train per truck)
    s.buildings.rail_station.cartUp = { speed: 0, cap: 2 };
    advance(25, 0.5);
    assert(s.train.platform.cheese === 100 && s.inventory.cheese === 0, `on the platform (${s.train.platform.cheese})`);
    const expect = 100 * trainPrice(s, 'cheese', g.now());
    assert(expect > 100 * sellPrice(s, 'cheese', g.now()) * 1.39, 'train pays at least 40% more');
    const gold0 = s.gold;
    assert(g.dispatchTrain().ok && s.train.phase === 'loading' && !s.train.platform.cheese, 'the train loads at the platform');
    advance(trainLoading(s) + 0.5, 0.5);
    assert((s.train.phase as string) === 'out', 'then leaves');
    advance(41, 0.5);
    assert(s.stats.trainTrips === 1 && Math.abs(s.gold - gold0 - expect) / expect < 0.01, 'sold in the city and back');
    g.hire('rail_station', 'worker');
    s.inventory.cheese = 400;
    advance(45, 0.5);
    assert((s.train.phase as string) !== 'idle', 'the driver leaves on his own');
  });
  console.log('Rail yard (v0.27)');
  const railGame = () => { const r = makeGame(); r.g.state.stage = 3; r.g.state.gold = 1e9; assert(r.g.build('rail_station').ok); return r; };
  await test('yard trucks: count grows with station tier, a truck carries a share of a train', () => {
    const { g } = railGame();
    const s = g.state;
    assert(feederCount(s, 'rail_station') === 2, `two at first (${feederCount(s, 'rail_station')})`);
    const st = s.buildings.rail_station;
    let l2 = 0, l4 = 0;
    for (let l = 1; l < 400 && !l4; l++) { st.level = l; const t = buildingTier(s, 'rail_station'); if (t >= 2 && !l2) l2 = l; if (t >= 3) l4 = l; }
    st.level = l2; assert(feederCount(s, 'rail_station') === 3, `three at tier 2 (level ${l2})`);
    st.level = l4; assert(feederCount(s, 'rail_station') === 4, `four at tier 3 (level ${l4})`);
    st.level = 1;
    assert(feederCapacity(s, 'rail_station') === Math.ceil(trainCapacity(s) * 0.1), 'a base truck carries 10% of a train');
    assert(feederLeg(s, 'rail_station', 'warehouse') > feederLeg(s, 'rail_station', 'silo') && feederLeg(s, 'rail_station', 'silo') > 1, 'the Depo is farther than the Ambar');
  });
  await test('yard trucks: fetch from both storages, never overfill the platform, keep going while the train is away', () => {
    const { g, advance } = railGame();
    const s = g.state;
    s.buildings.rail_station.cartUp = { speed: 2, cap: 5 }; // a well-equipped yard
    const cap = trainCapacity(s);
    s.inventory.wheat = cap; s.sell.wheat = 'rail';
    s.inventory.cheese = cap; s.sell.cheese = 'rail';
    assert(dockOf('wheat') === 'silo' && dockOf('cheese') === 'warehouse');
    let max = 0;
    for (let i = 0; i < 160; i++) {
      advance(0.5, 0.5);
      max = Math.max(max, platformTotal(s, 'rail_station'));
    }
    assert(max <= cap, `platform holds at most one train (${max} / ${cap})`);
    assert(platformTotal(s, 'rail_station') === cap, `the platform fills up (${platformTotal(s, 'rail_station')})`);
    assert(s.train.platform.cheese === cap, 'the better-paid cheese comes first');
    assert(g.dispatchTrain().ok, 'train loads');
    advance(trainLoading(s) + 0.5, 0.5);
    assert(s.train.phase === 'out' && Object.values(s.train.cargo).reduce((a, b) => a + b, 0) === cap, 'full train leaves');
    advance(20, 0.5);
    assert((s.train.phase as string) !== 'idle' && s.train.platform.wheat === cap && s.inventory.wheat === 0, 'the trucks bring the wheat from the Ambar while the train is away');
  });
  await test('yard trucks: goods unloaded during loading still board; offline fast-forward runs the whole yard', () => {
    const { g, advance } = railGame();
    const s = g.state;
    s.inventory.cheese = 30; s.sell.cheese = 'rail';
    advance(25, 0.5);
    assert(s.train.platform.cheese === 30);
    s.inventory.cheese = 30;
    assert(g.dispatchTrain().ok);
    advance(trainLoading(s) + 0.2, 0.1);
    for (let i = 0; i < 200 && s.train.phase === 'loading'; i++) advance(0.1, 0.1);
    const aboard = s.train.cargo.cheese ?? 0;
    assert(aboard >= 30, `cargo ${aboard}`);
    const g2 = railGame().g;
    const s2 = g2.state;
    g2.hire('rail_station', 'worker');
    s2.inventory.cheese = 2000; s2.sell.cheese = 'rail';
    fastForward(s2, g2.now(), 600);
    assert((s2.stats.trainTrips ?? 0) >= 5 && s2.inventory.cheese < 2000, `offline trips ${s2.stats.trainTrips}`);
  });
  await test('v0.29 yard upgrades: engine and bed raise supply; bought per terminal with gold', () => {
    const { g } = railGame();
    const s = g.state;
    const base = yardSupply(s, 'rail_station');
    assert(base > 0.5 && base < 0.8, `two base trucks keep up with ~64% (${base.toFixed(2)})`);
    const cap0 = feederCapacity(s, 'rail_station'), leg0 = feederLeg(s, 'rail_station', 'silo');
    s.gold = 0;
    assert(!g.buyYardUpgrade('rail_station', 'cap').ok, 'needs gold');
    assert(!g.buyYardUpgrade('mill', 'cap').ok && !g.buyYardUpgrade('rail_station', 'nope').ok, 'only terminals, only known upgrades');
    s.gold = 1e15;
    assert(g.buyYardUpgrade('rail_station', 'cap').ok && g.buyYardUpgrade('rail_station', 'speed').ok);
    assert(feederCapacity(s, 'rail_station') > cap0 * 1.35 && feederLeg(s, 'rail_station', 'silo') < leg0 / 1.25, 'bigger bed, faster engine');
    assert(yardSupply(s, 'rail_station') > 1, `two upgrades are enough (${yardSupply(s, 'rail_station').toFixed(2)})`);
    assert(yardSupply(s, 'port') === 0, 'the port is separate (not built here)');
    for (let i = 0; i < 10; i++) g.buyYardUpgrade('rail_station', 'cap');
    assert(s.buildings.rail_station.cartUp.cap === 5 && !nextYardUpgrade(s, 'rail_station', 'cap'), 'five tiers');
    assert(!g.buyYardUpgrade('rail_station', 'cap').ok, 'top tier');
    // a slow yard still works: the platform fills more slowly, the driver waits for 60% or 10 s
    const { g: g2, advance } = railGame();
    g2.hire('rail_station', 'worker');
    g2.state.inventory.cheese = 5000; g2.state.sell.cheese = 'rail';
    advance(240, 0.5);
    assert((g2.state.stats.trainTrips ?? 0) >= 3, `trips with base trucks ${g2.state.stats.trainTrips}`);
  });
  await test('migration v17 -> v18: empty platform and no yard trucks yet', () => {
    const old: any = createNewState(1_700_000_000_000);
    old.version = 17;
    delete old.train.platform; delete old.train.feeders;
    old.train.phase = 'bogus';
    const s = normalize(migrate(old, 17));
    assert(s.train.platform && Object.keys(s.train.platform).length === 0 && Array.isArray(s.train.feeders) && s.train.feeders.length === 0);
    assert(s.train.phase === 'idle', 'unknown phase falls back to idle');
  });
  console.log('Truck trip and storage (v0.20)');
  await test('trip: the truck drives to the dock, loads there, sells after unloading, then drives home', () => {
    const { g, advance } = makeGame();
    const s = g.state, v = s.fleet[0];
    s.inventory.flour = 10;
    const gold0 = s.gold;
    assert(g.dispatchTruck().ok && v.phase === 'toDock' && v.stops.join() === 'warehouse', 'heads for the Depo');
    assert(s.inventory.flour === 10, 'goods stay in storage until loading');
    const seen = new Set<string>();
    let loadedBeforeSale = false;
    const phase = () => v.phase as string;
    for (let i = 0; i < 400 && !(seen.has('back') && phase() === 'idle'); i++) {
      advance(0.1);
      seen.add(phase());
      if (phase() === 'out' && (s.inventory.flour as number) === 0 && s.gold === gold0) loadedBeforeSale = true;
    }
    for (const p of ['toDock', 'loading', 'out', 'unloading', 'back', 'idle']) assert(seen.has(p), `went through ${p}`);
    assert(loadedBeforeSale, 'loaded at the dock, paid only after unloading');
    assert(s.gold > gold0 && s.stats.trips === 1 && v.stops.length === 0);
  });
  await test('trip: raw and processed goods mean two docks, in driving order for the route', () => {
    const { g } = makeGame();
    const s = g.state, v = s.fleet[0];
    s.inventory.wheat = 3; s.inventory.flour = 3;
    assert(g.dispatchTruck().ok && v.stops.join() === 'silo,warehouse', 'market: Ambar first');
    const { g: g2 } = makeGame();
    g2.state.stage = 3; g2.setRoute(1, 'city');
    g2.state.inventory.wheat = 3; g2.state.inventory.flour = 3;
    assert(g2.dispatchTruck().ok && g2.state.fleet[0].stops.join() === 'warehouse,silo', 'city: Depo first');
    assert(legTime(s, v, 'depot', 'silo') > legTime(s, v, 'depot', 'warehouse'), 'the Ambar is further from the garage');
  });
  await test('docks: a second truck queues for the only ramp; a second ramp lets both load', () => {
    const run = (ramps: number) => {
      const { g, advance } = makeGame();
      const s = g.state;
      s.buildings.truck_depot.level = 10; s.gold = 1e9;
      g.buyVehicle();
      s.storage.warehouse.dock = ramps - 1;
      s.inventory.flour = 1000;
      assert(g.dispatchVehicle(1).ok && g.dispatchVehicle(2).ok, 'both leave');
      let queued = false, both = false;
      for (let i = 0; i < 200; i++) {
        advance(0.05);
        if (s.fleet.some((x) => x.phase === 'queue')) queued = true;
        if (s.fleet.every((x) => x.phase === 'loading')) both = true;
      }
      return { queued, both };
    };
    const one = run(1), two = run(2);
    assert(one.queued && !one.both, 'one ramp: the second truck waits its turn');
    assert(!two.queued && two.both, 'two ramps: loaded side by side');
  });
  await test('trips go on offline, through the docks', () => {
    const { g } = makeGame();
    const s = g.state;
    s.buildings.truck_depot.worker = true;
    s.inventory.flour = 30; s.inventory.wheat = 50;
    const r = fastForward(s, g.now(), 120);
    assert(r.revenue > 0 && s.stats.trips >= 3, `trips ${s.stats.trips}`);
  });
  await test('delivery: the truck leaves with what it has if the goods ran out at the dock', () => {
    const { g, advance } = makeGame();
    const s = g.state, v = s.fleet[0];
    const now = g.now();
    s.inventory.bread = 5;
    s.deliveries.list.push({ id: 'dx', customer: 'okul', product: 'bread', amount: 5, gold: 1000, gems: 3, expiresAt: now + 600_000 });
    assert(g.sendDelivery('dx').ok);
    s.inventory.bread = 2; // eaten before the truck got there
    const gold0 = s.gold, gems0 = s.gems;
    advance(vehicleRoundTrip(s, v, ['warehouse']) + 30, 0.2);
    assert(v.phase === 'idle' && s.stats.deliveries === 1, 'came back');
    assert(Math.abs(s.gold - gold0 - 400) < 1 && s.gems === gems0, `paid for 2 of 5, no gems (${s.gold - gold0})`);
  });
  await test('storage modules: ramps, forklifts, racks, cold room and dryer', () => {
    const { g } = makeGame();
    const s = g.state, now = g.now();
    const cap0 = storageCapacityOf(s, 'warehouse'), ls0 = loadSeconds(s, 'warehouse');
    const cheese0 = sellPrice(s, 'cheese', now), wheat0 = sellPrice(s, 'wheat', now), milk0 = sellPrice(s, 'milk', now);
    s.gold = 1e15;
    assert(!g.buyModule('warehouse', 'forklift').ok, 'needs building level');
    s.buildings.warehouse.level = 200; s.buildings.silo.level = 200;
    const n = nextModule(s, 'warehouse', 'forklift')!;
    assert(n.tier === 1 && n.cost > 0 && n.level === 5);
    const gold0 = s.gold;
    for (const m of ['dock', 'forklift', 'racks', 'special'] as const) while (g.buyModule('warehouse', m).ok);
    while (g.buyModule('silo', 'special').ok);
    assert(s.gold < gold0 && !nextModule(s, 'warehouse', 'racks'), 'paid, top tiers reached');
    assert(dockCount(s, 'warehouse') === 3 && dockCount(s, 'silo') === 1, '3 ramps at the Depo');
    assert(Math.abs(loadSeconds(s, 'warehouse') - ls0 / 3) < 1e-9, 'forklift ×3');
    assert(storageCapacityOf(s, 'warehouse') >= Math.floor(cap0 * 2 * 0.99), 'racks ×2');
    assert(Math.abs(sellPrice(s, 'cheese', now) / cheese0 - 1.3) < 1e-9, 'cold room +30% cheese');
    assert(Math.abs(sellPrice(s, 'milk', now) / milk0 - 1.3) < 1e-9, 'milk is chilled too, not dried');
    assert(Math.abs(sellPrice(s, 'wheat', now) / wheat0 - 1.24) < 1e-9, 'dryer +24% wheat');
    s.run.earned = 1e13;
    assert(g.prestige().ok && s.storage.warehouse.racks === 0, 'modules reset with the farm');
  });
  await test('reserve: kept stock is never sold and survives prestige', () => {
    const { g } = makeGame();
    const s = g.state;
    s.inventory.flour = 30;
    assert(sellableAmount(s, 'flour') === 30);
    assert(g.setKeep('flour', 0.25).ok && !g.setKeep('flour', 0.3).ok);
    const keep = keepAmount(s, 'flour');
    assert(keep === Math.ceil(storageCapacityOf(s, 'warehouse') * 0.25) && sellableAmount(s, 'flour') === Math.max(0, 30 - keep));
    s.run.earned = 1e13;
    assert(g.prestige().ok && s.keep.flour === 0.25, 'setting kept');
    assert(g.setKeep('flour', 0).ok && s.keep.flour === undefined);
  });
  await test('trip leg times match the drawn truck paths', () => {
    const L = TRUCK_TRIP.legs, len = 3;
    // the garage opens straight onto the street since v0.52; the timetable keeps its old yardstick
    const M = legLength(destLeg('depot', 'market', 0, len, 0)) * 1.08, C = legLength(destLeg('depot', 'city', 0, len, 0));
    const near = (a: number, b: number, what: string) => assert(Math.abs(a / b - 1) < 0.12, `${what}: data ${b} vs path ${a.toFixed(2)}`);
    for (const d of ['silo', 'warehouse'] as const) {
      near(legLength(arriveLeg('depot', d, 0, len, 0)) / M, L.toDock[d], `garage → ${d}`);
      near(legLength(destLeg(d, 'market', 0, len, 0)) / M, L.out.market[d], `${d} → market`);
      near(legLength(destLeg(d, 'city', 0, len, 0)) / C, L.out.city[d], `${d} → city`);
    }
    near(legLength(arriveLeg('warehouse', 'silo', 0, len, 0)) / M, L.between, 'Depo → Ambar');
    near(legLength(arriveLeg('silo', 'warehouse', 0, len, 0)) / M, L.between, 'Ambar → Depo');
    near(legLength(homeLeg('market', 0)) / M, 1, 'market → garage');
  });
  await test('migration v14 -> v15: trucks on the road keep their load', () => {
    const old: any = createNewState(1_700_000_000_000);
    old.version = 14;
    old.fleet = [{ id: 1, cls: 0, route: 'market', job: null, phase: 'out', t: 4, waited: 0, cargo: { bread: 3 }, cargoValue: 99 }];
    delete old.storage; delete old.keep;
    const s = normalize(migrate(old, 14));
    const v = s.fleet[0];
    assert(v.phase === 'out' && v.t === 0 && v.cargo.bread === 3 && Array.isArray(v.stops) && v.sub === 0, 'restarts the drive to market');
    assert(s.storage.silo.dock === 0 && typeof s.keep === 'object');
  });
  await test('prestige resets the fleet to one pickup and rail modes', () => {
    const { g } = makeGame();
    const s = g.state;
    s.buildings.truck_depot.level = 30; s.gold = 1e6;
    g.buyVehicle(); g.buyVehicle(); g.upgradeVehicle(1);
    s.sell.cheese = 'rail';
    s.run.earned = 1e13;
    assert(g.prestige().ok);
    assert(s.fleet.length === 1 && s.fleet[0].cls === 0 && s.sell.cheese !== 'rail' && s.train.phase === 'idle');
  });
  await test('migration v9 -> v10: the single truck becomes truck 1 of the fleet', () => {
    const v9: any = createNewState(1);
    delete v9.fleet; delete v9.train; delete v9.deliveries;
    v9.truck = { phase: 'out', t: 3, waited: 0, cargo: { wheat: 5 }, cargoValue: 10 };
    v9.buildings.truck_depot.level = 60;
    v9.version = 9;
    v9.quests.mainIndex = 23; // old "reach stage 3"
    const s = normalize(migrate(v9, 9));
    assert(nextOld(s) === 'q_stage3', `story position kept (${s.quests.mainIndex})`);
    assert(s.fleet.length === 1 && s.fleet[0].phase === 'out' && s.fleet[0].cargo.wheat === 5 && s.fleet[0].cls === 2 && s.fleet[0].route === 'market');
    assert((s as any).truck === undefined && s.train.phase === 'idle' && Array.isArray(s.deliveries.list));
  });
  console.log('Junctions (v0.23)');
  const depotJ = () => roadJunctions().find((j) => j.through.includes(2) && j.stems.includes(11))!;
  await test('junctions: side roads end on through roads, hubs have no priority', () => {
    const js = roadJunctions();
    assert(js.length >= 10, `junctions found (${js.length})`);
    const j = depotJ();
    assert(!!j && Math.hypot(j.x - 13, j.z - 21) < 1, 'depot drive meets market street');
    assert(yields(j, 11) && !yields(j, 2), 'the depot drive gives way to the street');
    const hub = js.find((h) => Math.hypot(h.x - 22, h.z - 21) < 1)!;
    assert(!!hub && hub.through.length === 0 && [2, 4, 7, 10].every((k) => hub.stems.includes(k)) && !yields(hub, 2), 'hub by the bridge: first come, first served');
    for (const a of js) for (const b of js) if (a !== b) assert(Math.hypot(a.x - b.x, a.z - b.z) > 2.5, 'junctions are distinct');
  });
  await test('give-way signs stand beside each side road, facing the traffic', () => {
    const roads = resolveRoads();
    const signs = yieldSigns();
    const stems = roadJunctions().filter((j) => j.through.length).reduce((n, j) => n + j.stems.filter((k) => k !== 11 && k !== 13 && walkOut(roads[k].pts, j.x, j.z, j.r + 1.2).length).length, 0); // farm gates are too short for one, yards have none
    assert(signs.length === stems && signs.length > 5, `one sign per side road (${signs.length}/${stems})`);
    for (const sg of signs) {
      const j = roadJunctions().find((j) => j.stems.includes(sg.road) && j.through.length && Math.hypot(sg.x - j.x, sg.z - j.z) < j.r + 4)!;
      assert(!!j, 'sign near its junction');
      const d = Math.hypot(sg.x - j.x, sg.z - j.z);
      assert(d > j.r, `sign outside the junction box (${d.toFixed(2)})`);
      const off = polyDist(roads[sg.road].pts, sg.x, sg.z);
      assert(off > roads[sg.road].w / 2 && off < roads[sg.road].w / 2 + 1, `sign at the roadside (${off.toFixed(2)})`);
      assert(Math.sin(sg.yaw) * (j.x - sg.x) + Math.cos(sg.yaw) * (j.z - sg.z) < 0, 'sign faces the incoming traffic');
    }
  });
  await test('a cart on the side road waits for a truck on the street, then crosses', () => {
    const j = depotJ();
    const jc = new JunctionControl();
    const dt = 1 / 30;
    const a = { x: 6, z: 21.4, yaw: Math.PI / 2 }; // truck heading east along the street
    const dl = Math.hypot(13.4 - 12.4, 21.35 - 16.6);
    const dir = [(13.4 - 12.4) / dl, (21.35 - 16.6) / dl];
    const b = { x: 12.4, z: 16.6, yaw: Math.atan2(dir[0], dir[1]) }; // cart coming down the depot drive
    let heldB = 0, both = 0, bIn = -1, aOut = -1;
    for (let f = 0; f < 300; f++) {
      jc.begin(dt);
      if (jc.allow('A', a.x, a.z, a.x + 0.2, a.z, a.yaw)) a.x += 0.2;
      const nx = b.x + dir[0] * 0.1, nz = b.z + dir[1] * 0.1;
      if (jc.allow('B', b.x, b.z, nx, nz, b.yaw)) { b.x = nx; b.z = nz; } else heldB++;
      jc.report('A', a.x, a.z, a.yaw, true);
      jc.report('B', b.x, b.z, b.yaw, true);
      const ai = Math.hypot(a.x - j.x, a.z - j.z) <= j.r, bi = Math.hypot(b.x - j.x, b.z - j.z) <= j.r;
      if (ai && bi) both++;
      if (bi && bIn < 0) bIn = f;
      if (a.x > j.x + j.r && aOut < 0) aOut = f;
    }
    assert(heldB > 5, `the cart was held (${heldB} frames)`);
    assert(both === 0, 'never both in the junction');
    assert(bIn > aOut && aOut > 0, `cart entered after the truck left (${bIn} > ${aOut})`);
    assert(heldB * dt < MAX_WAIT, 'no timeout needed');
  });
  await test('junction yielding never locks up', () => {
    const j = depotJ();
    const dt = 1 / 30;
    const dir = [0.2, 0.98];
    const start = { x: j.x - dir[0] * (j.r + STOP + 0.05), z: j.z - dir[1] * (j.r + STOP + 0.05) };
    // a truck creeping towards the junction for ever: the cart goes after MAX_WAIT
    let jc = new JunctionControl();
    jc.begin(dt); jc.report('A', j.x - 5, j.z, Math.PI / 2, true); // the truck is already there
    let held = 0, b = { ...start };
    for (let f = 0; f < 200 && Math.hypot(b.x - j.x, b.z - j.z) > j.r; f++) {
      jc.begin(dt);
      const nx = b.x + dir[0] * 0.1, nz = b.z + dir[1] * 0.1;
      if (jc.allow('B', b.x, b.z, nx, nz, Math.atan2(dir[0], dir[1]))) { b.x = nx; b.z = nz; } else held++;
      jc.report('A', j.x - 5, j.z, Math.PI / 2, true);
      jc.report('B', b.x, b.z, Math.atan2(dir[0], dir[1]), true);
    }
    assert(held > 0 && Math.abs(held * dt - MAX_WAIT) < 0.2, `held until the timeout (${(held * dt).toFixed(2)} s)`);
    // a truck standing in the junction does not hold anyone
    jc = new JunctionControl();
    held = 0; b = { ...start };
    for (let f = 0; f < 60; f++) {
      jc.begin(dt);
      const nx = b.x + dir[0] * 0.1, nz = b.z + dir[1] * 0.1;
      if (jc.allow('B', b.x, b.z, nx, nz, Math.atan2(dir[0], dir[1]))) { b.x = nx; b.z = nz; } else held++;
      jc.report('A', j.x + 0.5, j.z, Math.PI / 2, false);
      jc.report('B', b.x, b.z, Math.atan2(dir[0], dir[1]), true);
    }
    assert(held === 0, 'a standing truck is ignored');
    // vehicles on the same road going opposite ways pass each other
    jc = new JunctionControl();
    held = 0;
    const e = { x: j.x - 5, z: j.z }, w = { x: j.x + 5, z: j.z - 0.3 };
    for (let f = 0; f < 80; f++) {
      jc.begin(dt);
      if (jc.allow('E', e.x, e.z, e.x + 0.15, e.z, Math.PI / 2)) e.x += 0.15; else held++;
      if (jc.allow('W', w.x, w.z, w.x - 0.15, w.z, -Math.PI / 2)) w.x -= 0.15; else held++;
      jc.report('E', e.x, e.z, Math.PI / 2, true);
      jc.report('W', w.x, w.z, -Math.PI / 2, true);
    }
    assert(held === 0, 'opposite lanes never block each other');
  });
  /** The south-western T: a straight street with a side road from the north. */
  const lightJ = () => roadJunctions().find((j) => j.through.includes(3) && j.stems.includes(1))!;
  await test('traffic lights: arms and phases', () => {
    const j = lightJ();
    assert(j.arms.length === 3 && j.phases === 2, `three arms, two phases (${j.arms.length}/${j.phases})`);
    const street = j.arms.filter((a) => a.road === 3), drive = j.arms.find((a) => a.road === 1)!;
    assert(street.length === 2 && street.every((a) => a.phase === 0) && drive.phase === 1, 'street both ways together, the side road on its own');
    for (const a of j.arms) {
      const d = Math.hypot(a.x - j.x, a.z - j.z);
      assert(Math.abs(d - j.r - 0.6) < 0.25, `arm just outside the box (${d.toFixed(2)})`);
      assert(a.dx * (j.x - a.x) + a.dz * (j.z - a.z) > 0, 'arm heads into the junction');
    }
    assert(depotJ().phases === 1, 'no lights at the garage drive: trucks park there');
    for (const jn of roadJunctions()) assert((jn.phases >= 2 || jn.stems.every((k) => k === 11 || k === 13)) && jn.arms.length >= 3, `every junction can be signalled (${jn.arms.length} arms)`);
  });
  await test('traffic lights: green stays until someone waits, then the side road gets its turn', () => {
    const js = roadJunctions(), j = lightJ(), ji = js.indexOf(j);
    const jc = new JunctionControl();
    jc.signals = true;
    const dt = 1 / 30;
    const streetArm = j.arms.findIndex((a) => a.road === 3), driveArm = j.arms.findIndex((a) => a.road === 1);
    // nobody on the side road: the street keeps green
    for (let f = 0; f < 600; f++) jc.begin(dt);
    assert(jc.light(ji, streetArm) === 'green' && jc.light(ji, driveArm) === 'red', 'street green, drive red while idle');
    // a cart arrives on the drive: held on red, goes after yellow and all-red
    const dir = [0.2, 0.98];
    const b = { x: j.x - dir[0] * (j.r + STOP + 0.5), z: j.z - dir[1] * (j.r + STOP + 0.5) };
    let held = 0, sawYellow = false, enteredOn = '';
    for (let f = 0; f < 600; f++) {
      jc.begin(dt);
      if (jc.light(ji, streetArm) === 'yellow') sawYellow = true;
      const nx = b.x + dir[0] * 0.1, nz = b.z + dir[1] * 0.1;
      const wasOut = Math.hypot(b.x - j.x, b.z - j.z) > j.r + STOP;
      if (jc.allow('B', b.x, b.z, nx, nz, Math.atan2(dir[0], dir[1]))) {
        if (wasOut && Math.hypot(nx - j.x, nz - j.z) <= j.r + STOP) enteredOn = jc.light(ji, driveArm);
        b.x = nx; b.z = nz;
      } else held++;
      jc.report('B', b.x, b.z, Math.atan2(dir[0], dir[1]), true);
      if (Math.hypot(b.x - j.x, b.z - j.z) < 0.5) break;
    }
    const wait = held * dt;
    assert(sawYellow && enteredOn === 'green', `street went yellow, cart entered on green (${enteredOn})`);
    assert(wait > SIGNAL.yellow + SIGNAL.allRed - 0.1 && wait < SIGNAL.yellow + SIGNAL.allRed + 0.5, `waited for the change only (${wait.toFixed(2)} s; green had run long enough)`);
    // with steady street traffic the side road still gets green within the maximum
    const jc2 = new JunctionControl();
    jc2.signals = true;
    const c = { x: b.x, z: b.z };
    c.x = j.x - dir[0] * (j.r + STOP + 0.05); c.z = j.z - dir[1] * (j.r + STOP + 0.05);
    let t = 0, cars = 0, gotGreen = -1;
    const street: { k: string; x: number }[] = [];
    for (let f = 0; f < 900 && gotGreen < 0; f++) {
      jc2.begin(dt); t += dt;
      if (f % 25 === 0) street.push({ k: `S${cars++}`, x: j.x - 9 });
      for (const v of street) {
        if (jc2.allow(v.k, v.x, j.z, v.x + 0.25, j.z, Math.PI / 2)) v.x += 0.25;
        jc2.report(v.k, v.x, j.z, Math.PI / 2, true);
      }
      if (jc2.allow('C', c.x, c.z, c.x + dir[0] * 0.1, c.z + dir[1] * 0.1, Math.atan2(dir[0], dir[1]))) gotGreen = t;
      jc2.report('C', c.x, c.z, Math.atan2(dir[0], dir[1]), true);
    }
    assert(gotGreen > SIGNAL.minGreen && gotGreen <= SIGNAL.maxGreen + SIGNAL.yellow + SIGNAL.allRed + 0.2, `side road green after ${gotGreen.toFixed(1)} s of steady traffic`);
  });
  console.log('Villagers (v0.25)');
  await test('villagers: the crowd grows with the farm and thins out at night', async () => {
    const { villagerCount, MAX_VILLAGERS } = await import('../src/render/scene/PeopleView');
    assert(villagerCount(1, 4, 0) < villagerCount(3, 10, 0) && villagerCount(3, 10, 0) < villagerCount(5, 20, 0), 'more villagers as the farm grows');
    assert(villagerCount(6, 60, 0) === MAX_VILLAGERS, 'capped');
    assert(villagerCount(5, 20, 0.9) <= Math.ceil(villagerCount(5, 20, 0) / 4), 'few at night');
  });
  await test('villagers have a way between all buildings: through nothing, and across roads only to cross', () => {
    setProps(fixedProps({ x: 9.6, z: 5.2, hx: 7.4, hz: 3 }));
    const ids = BUILDINGS.filter((b) => !b.region).map((b) => b.id);
    let on = 0, n = 0;
    for (const a of ids) {
      assert(doorSpots(a).length >= 3, `${a}: places to stand`);
      for (const b of ids) {
        if (a === b) continue;
        const w = walkBetween(a, 0, b, 0);
        assert(w && w.pts.length > 1, `${a} → ${b}`);
        let run = 0;
        for (let s = 0; s <= w.L; s += 0.25) {
          const p = w.point(s);
          assert([0, 0.1, -0.1].some((k) => walkable(p.x + k, p.z) || walkable(p.x, p.z + k)), `${a} → ${b} walks through something at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
          for (const f of FOOTPRINTS) assert(footprintDistance(f, p.x, p.z) > 0, `${a} → ${b} walks through ${f.id}`);
          n++;
          run = onRoad(p.x, p.z) ? run + 0.25 : 0;
          if (run) on++;
          assert(run < 7.5, `${a} → ${b} stays on the road at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
        }
      }
    }
    assert(on / n < 0.13, `on the road only to cross (${((on / n) * 100).toFixed(0)}%)`);
  });
  await test('carts stay on the carriageway: the smoothed way swings out nowhere', () => {
    const roads = resolveRoads(), ids = BUILDINGS.filter((b) => !b.region).map((b) => b.id);
    for (const a of ids) for (const b of ids) {
      const r = routeBetween(a, b);
      if (a === b || !r.road || r.len < 6) continue;
      const p = new LegPath([{ pts: r.pts, rev: false }]);
      for (let s = 0; s < p.L; s += 0.5) {
        const q = p.pointAt(s);
        const off = Math.min(polyDist(r.pts, q.x, q.z), ...roads.map((x) => polyDist(x.pts, q.x, q.z)));
        assert(off < 0.5, `${a} → ${b} is ${off.toFixed(2)} off the road at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
      }
    }
  });
  await test('a vehicle held up catches up by driving, never by jumping', () => {
    const leg = (pts: [number, number][]) => new LegPath([{ pts, rev: false }]);
    const out = leg([[0, 0], [20, 0], [40, 0]]), back = leg([[40, 0], [20, 0], [0, 0]]);
    const q = new LegQueue(), dt = 1 / 30, dur = 8;
    let x = 0, worst = 0, late = 0;
    for (let f = 0; f < 60 / dt; f++) {
      const t = f * dt, lap = Math.floor(t / dur), u = (t % dur) / dur;
      const path = lap % 2 ? back : out;
      q.follow(t > 47.9 ? null : { key: lap % 2 ? 'b' : 'o', path, s: path.sAt(u), u, dur }, false);
      if (!q.path) { late = t - 48; break; }
      const held = t > 5 && t < 32; // somebody stands in the road for three whole legs
      const p = q.path, s = held ? q.s : q.next(dt);
      const nx = p.pointAt(s).x;
      if (f) worst = Math.max(worst, Math.abs(nx - x));
      x = nx;
      q.advance(s, dt);
    }
    assert(worst < 1.5, `largest step in a frame ${worst.toFixed(2)}`);
    assert(late > -0.2 && late < 20 && x < 0.1, `home again ${late.toFixed(1)} s after the simulation, at ${x.toFixed(2)}`);
  });
  await test('parked trucks stand clear of the garage, the station and the port', () => {
    const { position: [, dz] } = BUILDING_MAP.truck_depot;
    TRUCK_LENGTHS.forEach((len) => {
      for (let i = 0; i < 5; i++) {
        const p = slotPoint(i, len);
        assert(p[1] - len / 2 > dz - 0.2 + 0.3, `slot ${i}: nose out of the wall`);
        assert(p[1] + len / 2 < 21 - 1.2, `slot ${i}: tail off the street`);
        const home = homeLeg('market', i, len), end = home[home.length - 1].pts.at(-1)!;
        assert(Math.hypot(end[0] - p[0], end[1] - p[1]) < 1e-9, 'drives right into its slot');
      }
    });
    for (const id of ['rail_station', 'port'] as const) for (let i = 0; i < 4; i++) {
      const b = bayPose(id, i);
      const out = bayOut(id, i, 'silo'), back = bayIn(id, i, 'silo');
      assert(Math.hypot(out[0].pts[0][0] - b.x, out[0].pts[0][1] - b.z) < 1e-9 && Math.hypot(back[0].pts.at(-1)![0] - b.x, back[0].pts.at(-1)![1] - b.z) < 1e-9, 'bay to bay');
      const a = out.at(-1)!.pts.at(-1)!, c = back[0].pts[0];
      assert(Math.hypot(a[0] - c[0], a[1] - c[1]) < 1e-9, 'loads where it turns back');
      if (id === 'rail_station') assert(b.x - 0.85 > -44.75 && b.z - 1.8 > 6.5, 'beside the station, not in it');
    }
  });
  await test('vehicles stop for villagers crossing, villagers wait for vehicles', () => {
    const jc = new JunctionControl();
    jc.begin(1 / 30);
    jc.walker(10, 21.4);
    jc.report('T', 6, 21.4, Math.PI / 2, true); // truck heading east towards the villager
    jc.begin(1 / 30);
    assert(jc.walkerAhead(8, 21.4, Math.PI / 2), 'truck 2 units short stops');
    assert(!jc.walkerAhead(12, 21.4, Math.PI / 2), 'once past, no stop');
    assert(!jc.walkerAhead(8, 21.4, -Math.PI / 2), 'driving away, no stop');
    assert(jc.vehicleComing(11, 21.4, 9), 'villager sees the truck coming');
    assert(!jc.vehicleComing(2, 21.4, 9), 'a truck driving away is no reason to wait');
  });
  await test('villager chatter: tapped villagers give tips, others small talk', async () => {
    const { villagerLine, farmTips } = await import('../src/game/chatter');
    const { wrapLines } = await import('../src/ui/dom');
    let seed = 20261218;
    const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const { g } = makeGame();
    const st = g.state;
    st.gold = 1e9; st.stage = 2;
    g.build('mill');
    st.inventory.wheat = 0;
    st.buildings.wheat_field.pending = {} as any;
    const tips = farmTips(st);
    assert(tips.length > 0 && tips.every((t) => !!t.focus && !/undefined|NaN/.test(t.text)), `tips with a building (${tips.length})`);
    const line = villagerLine(st, { style: 'farmer', at: null, rain: 0, night: 0, tap: true, rand });
    assert(!!line.focus && tips.slice(0, 2).some((t) => t.text === line.text), `a tapped villager gives a top tip: ${line.text}`);
    const all = new Set<string>();
    for (let i = 0; i < 200; i++) {
      for (const style of ['farmer', 'scarf', 'elder', 'kid'] as const) {
        const l = villagerLine(st, { style, at: 'market', rain: i % 3 === 0 ? 0.8 : 0, night: i % 5 === 0 ? 0.9 : 0, tap: false, rand, recent: i % 7 === 0 ? 'mill' : null });
        assert(l.text.length > 5 && !/undefined|NaN|\{|\}/.test(l.text), `clean line: ${l.text}`);
        all.add(l.text);
      }
    }
    assert(all.size >= 20, `plenty of variety (${all.size} lines)`);
    assert([...all].some((t) => /yağmur|şemsiye|Islandım/i.test(t)), 'rain lines');
    assert([...all].some((t) => /Değirmen açılmış|Değirmen hayırlı/.test(t)), 'congratulations on a new building');
    {
      const w = wrapLines('Pastane arabası yetişemiyor, işin yarısı yolda geçiyor. Motor ya da römork alsan açılır.', 26);
      assert(w.length >= 3 && w.every((l: string) => l.length <= 26 || !l.includes(' ')), `bubble text wrapped (${w.length} lines)`);
    }
  });
  console.log('Building carts (v0.21)');
  await test('road graph links every processing building to its input producers', () => {
    const prodOf: Record<string, string[]> = {};
    for (const b of BUILDINGS) for (const o of b.recipe?.outputs ?? []) (prodOf[o.product] ??= []).push(b.id);
    for (const b of BUILDINGS) for (const i of b.recipe?.inputs ?? []) for (const src of [...(prodOf[i.product] ?? []), 'silo', 'warehouse']) {
      const r = routeBetween(b.id, src);
      assert(r.len > 0 && r.pts.length >= 2, `${b.id}→${src} has a route`);
      assert(r.road, `${b.id} reaches ${src} by road`);
      assert(gateOf(b.id).spur < 5 && gateOf(src).spur < 5, `${b.id}/${src} gate next to the building`);
    }
  });
  await test('mill grinds only the wheat its cart brought from the field', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    s.gold = 1e6; g.build('mill'); g.hire('mill', 'worker');
    s.inventory.wheat = 200;
    advance(0.5, 0.1);
    const m = s.buildings.mill;
    assert(m.cart.phase === 'out' && m.cart.src === 'wheat_field', `cart heads to the wheat field (${m.cart.phase} ${m.cart.src})`);
    assert((s.stats.produced_flour ?? 0) === 0 && !m.running, 'nothing to grind yet');
    advance(cartRound(s, 'mill') + cycleTime(s, 'mill') + 1, 0.1);
    assert((s.stats.produced_flour ?? 0) > 0, 'flour once the wheat arrived');
    assert(s.inventory.wheat < 200 && (s.stats.cartTrips ?? 0) >= 1, 'wheat left the store');
    const load = cartCapacity(s, 'mill', 'wheat');
    assert(load >= 2 * 2 * batchesPerCycle(s, 'mill') && inputLimit(s, 'mill', 'wheat') === load * 2, 'load and heap size');
    s.buildings.mill.level = 20;
    assert(cartCapacity(s, 'mill', 'wheat') > load, 'a bigger mill gets a bigger load');
  });
  await test('cart fetches from the storage when no producer is built, and takes field output only with a worker', () => {
    const { g } = makeGame();
    const s = g.state;
    s.buildings.wheat_field.built = false;
    assert(cartSource(s, 'mill', 'wheat') === 'silo', 'no field: from the Ambar');
    s.buildings.wheat_field.built = true;
    assert(cartSource(s, 'mill', 'wheat') === 'wheat_field');
    assert(cartSource(s, 'bakery', 'flour') === 'warehouse' && (s.buildings.mill.built === false), 'mill not built: flour from the Depo');
    // a field without a worker keeps its harvest for the player's tap
    s.gold = 1e6; g.build('mill');
    s.buildings.wheat_field.pending = { wheat: 50 };
    s.inventory.wheat = 0;
    const ctx = { state: s, now: 0, revenue: 0 };
    advanceCart(ctx, 'mill', 0.01);
    assert(s.buildings.mill.cart.phase === 'idle', 'nothing to fetch while the harvest waits for a tap');
    s.buildings.wheat_field.worker = true;
    advanceCart(ctx, 'mill', cartLeg(s, 'mill', 'wheat_field') + 0.05);
    assert((s.buildings.mill.cart.cargo.wheat ?? 0) > 0 && (s.buildings.wheat_field.pending.wheat ?? 0) < 50, 'with a worker the cart loads the harvest');
  });
  await test('carts keep production running offline', () => {
    const mk = () => {
      const m = makeGame();
      const s = m.g.state;
      s.gold = 1e9; m.g.build('mill'); m.g.build('bakery');
      for (const id of ['wheat_field', 'mill', 'bakery']) { m.g.hire(id, 'worker'); s.buildings[id].level = 10; }
      s.buildings.silo.level = 40; s.buildings.warehouse.level = 40;
      return m;
    };
    const live = mk(); live.advance(600, 0.25);
    const off = mk(); fastForward(off.g.state, off.time(), 600);
    const a = live.g.state.stats.produced_bread ?? 0, b = off.g.state.stats.produced_bread ?? 0;
    assert(a > 0 && b > 0, `bread both ways (${a} / ${b})`);
    assert(Math.abs(a - b) / a < 0.2, `offline matches live within 20% (${a} vs ${b})`);
  });
  await test('migration v16 -> v17: base carts, story keeps its place around the new quest', () => {
    const old: any = createNewState(1_700_000_000_000);
    old.version = 16;
    for (const k in old.buildings) delete old.buildings[k].cartUp;
    const v16 = V20_QUESTS.filter((id) => id !== 'q_cart1');
    old.quests.mainIndex = v16.indexOf('q_cakes');
    const s = normalize(migrate(old, 16));
    assert(s.buildings.mill.cartUp.speed === 0 && s.buildings.mill.cartUp.cap === 0);
    assert(nextOld(s) === 'q_cakes', `still on q_cakes (${MAIN_QUESTS[s.quests.mainIndex].id})`);
    const early: any = createNewState(1); early.version = 16; early.quests.mainIndex = v16.indexOf('q_patisserie');
    assert(nextOld(normalize(migrate(early, 16))) === 'q_patisserie');
  });
  await test('migration v20 -> v21: reordered story pays every quest exactly once', () => {
    assert([...V20_QUESTS].sort().join() === OLD.map((q) => q.id).sort().join(), 'same quests, new order');
    for (let i = 0; i <= V20_QUESTS.length; i++) {
      const old: any = createNewState(1); old.version = 20; delete old.quests.skip; old.quests.mainIndex = i;
      const s = normalize(migrate(old, 20));
      const left: string[] = [];
      for (let k = s.quests.mainIndex; k < MAIN_QUESTS.length; k++) if (!questDone(s, k) && OLD.includes(MAIN_QUESTS[k])) left.push(MAIN_QUESTS[k].id);
      assert(left.slice().sort().join() === V20_QUESTS.slice(i).sort().join(), `old index ${i}: ${left.length} quests left`);
      assert(i === V20_QUESTS.length || !questDone(s, s.quests.mainIndex), `old index ${i} stands on an open quest`);
    }
  });
  await test('migration v21 -> v22: the new story order keeps claimed quests claimed and open ones open', () => {
    assert([...V21_QUESTS].sort().join() === OLD.map((q) => q.id).sort().join(), 'same quests, new order');
    for (let i = 0; i <= V21_QUESTS.length; i++) {
      const old: any = createNewState(1); old.version = 21; old.quests.mainIndex = i;
      // one later quest was already claimed under an even older order
      const extra = V21_QUESTS[i + 5]; old.quests.skip = extra ? [extra] : [];
      const s = normalize(migrate(old, 21));
      const left = MAIN_QUESTS.filter((q, k) => !questDone(s, k) && OLD.includes(q)).map((q) => q.id).sort().join();
      assert(left === V21_QUESTS.slice(i).filter((id) => id !== extra).sort().join(), `old index ${i}`);
    }
  });
  await test('every story quest has a line from Bekir and never waits for luck', () => {
    for (const q of MAIN_QUESTS) assert(!!q.story && q.story.length < 130, `story of ${q.id}`);
    assert(new Set(MAIN_QUESTS.map((q) => q.story)).size === MAIN_QUESTS.length, 'no line twice');
    const { g, advance } = makeGame(), s = g.state;
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === 'q_crate');
    advance(8, 0.5);
    assert(!!s.river.crate, 'the crate quest sends a crate at once');
  });
  await test('first steps: a poor player is told how to earn, never sent to a dead button', () => {
    const { g, advance } = makeGame(), s = g.state, quest = (id: string) => MAIN_QUESTS.find((q) => q.id === id)!;
    assert(questCost(quest('q_mill'), s) === BUILDING_MAP.mill.buildCost && questCost(quest('q_hire_field'), s) === BUILDING_MAP.wheat_field.worker!.cost, 'costs');
    assert(questCost(quest('q_harvest1'), s) === 0, 'harvesting is free');
    // follow the advice alone from zero gold: it must reach the mill
    let t = 0;
    for (; t < 600 && s.gold < BUILDING_MAP.mill.buildCost; t++) {
      const e = earnStep(s);
      if (e === 'harvest') assert(g.collect('wheat_field').ok, 'harvest works');
      if (e === 'ship') assert(g.dispatchTruck().ok, 'truck leaves');
      advance(1, 0.5);
    }
    assert(t < 600, 'the advice pays for the mill');
    console.log(`    mill money after ${t}s of following the advice`);
  });
  await test('story order: nothing asks for a building before its inputs or its stage', () => {
    const built = new Set(BUILDINGS.filter((b) => createNewState(1).buildings[b.id].built).map((b) => b.id));
    let stage = 1, cost = 0;
    for (const q of MAIN_QUESTS) {
      if (q.goal.type === 'stage') { stage = q.goal.amount; cost = 0; }
      if (q.goal.type !== 'build') continue;
      const d = BUILDING_MAP[q.goal.target!];
      assert(d.stageRequired <= stage, `${q.id} needs stage ${d.stageRequired}`);
      for (const inp of d.recipe?.inputs ?? []) assert(built.has(buildingProducing(inp.product)!), `${q.id} before its ${inp.product}`);
      if (d.recipe && !d.recipe.inputs.length) { assert(d.buildCost >= cost / 10, `${q.id} is far cheaper than what came before`); }
      cost = Math.max(cost, d.buildCost); built.add(d.id);
    }
  });
  await test('districts: every building belongs to exactly one', () => {
    const all = DISTRICTS.flatMap((d) => d.buildings);
    assert(all.length === BUILDINGS.length && new Set(all).size === all.length && all.every((b) => BUILDING_MAP[b]), `${all.length}/${BUILDINGS.length}`);
    for (const d of DISTRICTS) for (const b of d.buildings) assert((BUILDING_MAP[b].region ?? undefined) === d.region, `${b} in ${d.id}`);
  });
  await test('menu bar grows with the farm', () => {
    const s = createNewState(1);
    assert(dockOpen(s, 'farm') && dockOpen(s, 'logistics') && !dockOpen(s, 'orders') && !dockOpen(s, 'regions'), 'start');
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === 'q_bread');
    assert(dockOpen(s, 'orders') && !dockOpen(s, 'regions'), 'orders with bread');
    s.stage = 2; assert(dockOpen(s, 'regions'), 'map at stage 2');
    s.stage = 1; s.quests.mainIndex = 0; s.prestige.count = 1; assert(dockOpen(s, 'regions'), 'stays after a legacy reset');
  });
  await test('migration v15 -> v16: buildings get an idle cart and an empty heap', () => {
    const old: any = createNewState(1_700_000_000_000);
    old.version = 15;
    for (const k in old.buildings) { delete old.buildings[k].input; delete old.buildings[k].cart; }
    old.buildings.mill.built = true; old.buildings.mill.running = true; old.buildings.mill.batches = 1;
    const s = normalize(migrate(old, 15));
    assert(s.buildings.mill.cart.phase === 'idle' && Object.keys(s.buildings.mill.input).length === 0 && s.buildings.mill.running, 'running cycle kept');
    const bad: any = createNewState(1);
    bad.buildings.mill.cart = { phase: 'zoom', t: -1 };
    bad.buildings.mill.input = { wheat: -5, nope: 3 };
    const n = normalize(bad);
    assert(n.buildings.mill.cart.phase === 'idle' && Object.keys(n.buildings.mill.input).length === 0, 'bad cart state reset');
  });
  console.log('Map regions (v0.15)');
  await test('regions tile the map without overlap, and every building stands in its region', () => {
    const inRect = (r: number[], x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];
    for (let i = 0; i < REGIONS.length; i++) for (let j = i + 1; j < REGIONS.length; j++) {
      const a = REGIONS[i].rect, b = REGIONS[j].rect;
      const overlap = Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.01 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.01;
      assert(!overlap, `${REGIONS[i].id} overlaps ${REGIONS[j].id}`);
    }
    for (const r of REGIONS) {
      assert(inRect(r.rect, r.sign[0], r.sign[1]) || r.id === HOME_REGION, `${r.id} sign inside its land`);
      const [x0, z0, x1, z1] = r.view;
      assert(x0 < x1 && z0 < z1, `${r.id} view rect`);
    }
    for (const b of BUILDINGS) {
      const reg = REGION_MAP[b.region ?? HOME_REGION];
      assert(reg, `${b.id} region exists`);
      for (const [lx, lz] of [[b.footprint[0], b.footprint[1]], [b.footprint[2], b.footprint[3]]]) {
        const c = Math.cos(b.rotation), sn = Math.sin(b.rotation);
        const x = b.position[0] + lx * c + lz * sn, z = b.position[1] - lx * sn + lz * c;
        assert(inRect(reg.rect, x, z), `${b.id} footprint corner (${x.toFixed(1)}, ${z.toFixed(1)}) inside ${reg.id}`);
      }
    }
    const inner = LANDS.filter((r) => !r.requires).map((r) => r.stageRequired);
    assert(inner.length === 4 && inner.every((v, i) => i === 0 || v > inner[i - 1]), 'the four inner regions open one per stage, in order');
    // v0.16: every later region is reached through neighbours it shares an edge with, and costs more than the last
    const shares = (a: number[], b: number[]) => {
      const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      return (Math.abs(ox) < 0.01 && oz > 1) || (Math.abs(oz) < 0.01 && ox > 1);
    };
    const later = REGIONS.filter((r) => r.requires);
    assert(later.length === 20, 'eight regions beyond the first ring and twelve far lands');
    for (const r of later) {
      assert(r.stageRequired === 6, `${r.id} opens at stage 6`);
      for (const n of r.requires!) assert(REGION_MAP[n] && shares(r.rect, REGION_MAP[n].rect), `${r.id} borders ${n}`);
    }
    assert(later.every((r, i) => i === 0 || r.cost > later[i - 1].cost), 'later regions get dearer in map order');
    assert(STAGES.length === 6 && STAGES[5].earningsRequired > STAGES[4].earningsRequired * 1e4, 'stage 6 is far beyond stage 5');
    for (const r of REGIONS) {
      const [x0, z0, x1, z1] = r.rect;
      assert(Math.max(Math.abs(x0 - WORLD.centerX), Math.abs(x1 - WORLD.centerX), Math.abs(z0 - WORLD.centerZ), Math.abs(z1 - WORLD.centerZ)) < WORLD.size / 2 - 50, `${r.id} has mountains around it`);
    }
  });
  await test('corner and outer regions need stage 6 and their neighbours', () => {
    const { g } = makeGame();
    const s = g.state;
    s.stage = 5; s.gold = 1e26;
    for (const id of ['plains', 'forest', 'lake']) assert(g.buyRegion(id).ok, id);
    assert(g.regionBlocker('vineyard') === 'Aşama 6 gerekli', 'stage 6 first');
    s.stage = 6;
    assert(g.buyRegion('vineyard').ok, 'vineyard via plains and lake');
    assert(g.regionBlocker('canyon') === 'Önce Ayder Yaylası alınmalı', `canyon needs the highland (${g.regionBlocker('canyon')})`);
    assert(g.regionBlocker('springs') === 'Önce Ayder Yaylası alınmalı', 'outer ring needs its inner neighbour');
    assert(g.buyRegion('coast').ok && g.buyRegion('paddy').ok && g.buyRegion('quarry').ok, 'outer ring beyond owned regions');
    assert(g.buyRegion('highland').ok && g.buyRegion('canyon').ok && g.buyRegion('falls').ok && g.buyRegion('peak').ok && g.buyRegion('springs').ok, 'the rest');
    assert(s.regions.length === 12, 'both rings owned');
    const b = g.cameraBounds();
    assert(b.maxX > 170 && b.minX < -170 && b.maxZ > 165 && b.minZ < -170, 'camera reaches the outer ring');
  });
  await test('v0.60: far lands fill the map to a square, open through two neighbours and give lasting effects', () => {
    const square = REGIONS.filter((r) => r.id !== 'coast'); // the bay is one step further out
    const [x0, z0, x1, z1] = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...square.map((r) => r.rect[k])));
    const area = square.reduce((a, r) => a + (r.rect[2] - r.rect[0]) * (r.rect[3] - r.rect[1]), 0);
    assert(REGIONS.length === 26 && Math.abs(area - (x1 - x0) * (z1 - z0)) < 1, 'no holes in the map');
    // the main city is the middle tile both ways (v0.62)
    const cols = [...new Set(square.map((r) => r.rect[0]))].sort((a, b) => a - b), rows = [...new Set(square.map((r) => r.rect[1]))].sort((a, b) => a - b);
    const mid = REGION_MAP[CITY_REGION].rect;
    assert(cols.length === 5 && rows.length === 5 && cols[2] === mid[0] && rows[2] === mid[1], 'the city is the middle of the map');
    const { g } = makeGame();
    const s = g.state;
    s.stage = 6; s.gold = 1e30;
    const far = REGIONS.filter((r) => r.perk);
    assert(far.length === 12 && !g.buyRegion('isles').ok && !g.buyRegion('lavender').ok, 'neighbours first');
    const price0 = globalProfitMult(s, 0) / regionProfitMult(s);
    for (const r of LANDS) assert(g.buyRegion(r.id).ok, `${r.id} opens in map order`);
    assert(s.regions.length === 24, 'the whole world owned');
    for (const type of new Set(far.map((r) => r.perk!.type))) {
      const sum = far.filter((r) => r.perk!.type === type).reduce((a, r) => a + r.perk!.amount, 0);
      assert(Math.abs(cityPerk(s, type) - sum) < 1e-9, `${type} adds up`);
    }
    assert(globalProfitMult(s, 0) / regionProfitMult(s) > price0 * 1.29, 'castle and observatory raise prices');
  });
  await test('buying a region: stage and gold gates, gems, profit bonus and wider camera', () => {
    const { g } = makeGame();
    const s = g.state;
    const home = g.cameraBounds();
    s.gold = 1e7;
    assert(!g.buyRegion('plains').ok, 'plains needs stage 2');
    assert(!g.buyRegion('home').ok && !g.buyRegion('nowhere').ok, 'home and unknown cannot be bought');
    s.stage = 2;
    const gems0 = s.gems, m0 = globalProfitMult(s, g.now());
    assert(g.buyRegion('plains').ok, 'plains bought');
    assert(s.gold === 1e7 - REGION_MAP.plains.cost && s.gems === gems0 + REGION_MAP.plains.gems, 'paid and rewarded');
    assert(Math.abs(globalProfitMult(s, g.now()) / m0 - 1.05) < 1e-9, 'profit +5%');
    assert(!g.buyRegion('plains').ok, 'only once');
    assert(g.cameraBounds().maxX > home.maxX && g.cameraBounds().minX === home.minX, 'camera reaches the plains');
    s.stage = 5; s.gold = 1e18;
    for (const id of ['forest', 'lake', 'highland']) assert(g.buyRegion(id).ok, id);
    assert(Math.abs(regionProfitMult(s) - 1.05 * 1.08 * 1.1 * 1.12) < 1e-9, 'bonuses multiply');
    assert(s.stats.regionsBought === 4, 'stat counted');
  });
  await test('buildings placed in a region need it bought first', () => {
    const { g } = makeGame();
    const def = BUILDING_MAP.mill as typeof BUILDING_MAP.mill & { region?: string };
    const prev = def.region;
    def.region = 'plains';
    try {
      assert(!isUnlockable(g.state, 'mill').ok, 'locked by region');
      g.state.regions.push('plains');
      assert(isUnlockable(g.state, 'mill').ok, 'unlocked once owned');
    } finally { def.region = prev; }
  });
  await test('prestige resets the regions; migration v10 -> v11 adds them and keeps the story', () => {
    const { g } = makeGame();
    const s = g.state;
    s.regions = ['plains', 'forest'];
    s.run.earned = 1e18; s.stage = 5;
    assert(g.prestige().ok && s.regions.length === 0, 'regions reset');
    const v10: any = createNewState(1);
    delete v10.regions;
    v10.version = 10;
    v10.quests.mainIndex = 25; // v10 "reach stage 3"
    const m = normalize(migrate(v10, 10));
    assert(Array.isArray(m.regions) && m.regions.length === 0, 'regions added');
    assert(nextOld(m) === 'q_stage3', `story position kept (${m.quests.mainIndex})`);
    const bad: any = createNewState(1);
    bad.regions = ['plains', 'plains', 'home', 'atlantis', 7];
    assert(JSON.stringify(normalize(bad).regions) === '["plains"]', 'normalize cleans the list');
  });
  await test('automated chain produces bread and money', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    s.gold = 1e6;
    g.build('mill'); g.build('bakery');
    for (const id of ['wheat_field', 'mill', 'bakery', 'truck_depot']) g.hire(id, 'worker');
    s.sell.flour = 'none'; s.sell.wheat = 'none';
    g.upgrade('wheat_field', 10);
    g.upgrade('mill', 10);
    const gold0 = s.gold;
    advance(120, 0.25);
    assert((s.stats.produced_bread ?? 0) > 0, 'bread produced');
    assert(s.gold > gold0, 'earned');
  });
  await test('storage full halts production', () => {
    const { g, advance } = makeGame();
    g.state.gold = 1e4;
    g.hire('wheat_field', 'worker');
    advance(200, 0.5);
    const cap = storageCapacityOf(g.state, 'silo');
    assert(g.state.inventory.wheat === cap, `wheat ${g.state.inventory.wheat} cap ${cap}`);
  });

  console.log('Offline & saves');
  await test('offline earnings match live simulation closely', () => {
    const setup = () => {
      const m = makeGame();
      const s = m.g.state;
      s.gold = 1e7;
      m.g.build('mill'); m.g.build('bakery');
      for (const id of ['wheat_field', 'mill', 'bakery', 'truck_depot']) m.g.hire(id, 'worker');
      m.g.upgrade('wheat_field', 30); m.g.upgrade('mill', 15); m.g.upgrade('bakery', 5); m.g.upgrade('truck_depot', 20); m.g.upgrade('warehouse', 20); m.g.upgrade('silo', 20);
      s.gold = 0;
      return m;
    };
    const live = setup();
    live.advance(1800, 0.1);
    const off = setup();
    const rep = off.g.applyOffline(1800)!;
    const diff = Math.abs(off.g.state.gold - live.g.state.gold) / Math.max(1, live.g.state.gold);
    assert(rep.revenue > 0, 'offline revenue');
    assert(diff < 0.05, `offline ${fmt(off.g.state.gold)} vs live ${fmt(live.g.state.gold)}`);
  });
  await test('offline is capped', () => {
    const { g } = makeGame();
    const r = g.applyOffline(48 * 3600)!;
    assert(r.cappedSeconds === 4 * 3600);
  });
  await test('save round-trip, backup fallback and corruption detection', async () => {
    const store = new MemoryStorageAdapter();
    const sm = new SaveManager(store);
    const s = createNewState();
    s.gold = 1234;
    await sm.save(s);
    s.gold = 5678;
    await sm.save(s);
    const loaded = await sm.load();
    assert(loaded.source === 'primary' && loaded.state.gold === 5678);
    await store.set('harvest-empire.save', '{"v":2,"checksum":"x","data":{"gold":1}}');
    const fb = await sm.load();
    assert(fb.source === 'backup' && fb.state.gold === 1234, `fallback ${fb.source} ${fb.state.gold}`);
    const exp = sm.exportString(loaded.state);
    assert(sm.importString(exp)!.gold === 5678);
    assert(sm.importString('garbage') === undefined);
  });
  await test('migration v1 -> current and normalize fills new content', () => {
    const old: any = { money: 99, buildings: { wheat_field: { built: true, level: 7, worker: true, manager: false, progress: 0, running: false, batches: 0, pending: {} } }, inventory: { wheat: 3 }, sell: {}, truck: { phase: 'idle', t: 0, waited: 0, cargo: {} } };
    const s = normalize(migrate(old, 1));
    assert(s.gold === 99 && s.buildings.wheat_field.level === 7 && s.buildings.mill && s.inventory.cheese === 0 && s.fleet.length === 1 && s.fleet[0].cargoValue === 0);
  });
  await test('migration v2 -> v3 keeps players on their story quest and adds v0.2 fields', () => {
    const v2: any = createNewState(1);
    delete v2.buildings.greenhouse; delete v2.inventory.tomato; delete v2.prestige.spent; delete v2.prestige.perks; delete v2.settings.dayNight;
    v2.quests.mainIndex = 25; // old index of "reach stage 5"
    const s = normalize(migrate(v2, 2));
    assert(nextOld(s) === 'q_stage5', `index ${s.quests.mainIndex}`);
    assert(s.buildings.greenhouse && !s.buildings.greenhouse.built && s.inventory.tomato === 0 && s.sell.canned === 'all');
    assert(s.prestige.spent === 0 && typeof s.prestige.perks === 'object' && s.settings.dayNight === true);
    const early: any = createNewState(1); early.quests.mainIndex = 10;
    assert(nextOld(normalize(migrate(early, 2))) === 'q_bread', 'earlier quests untouched');
  });

  console.log('Quests & prestige');
  await test('main quest progression and claim', () => {
    const { g, advance } = makeGame();
    for (let i = 0; i < 3; i++) { advance(5.2); g.collect('wheat_field'); }
    assert(mainQuestProgress(g.state)!.done, 'first quest done');
    const gold = g.state.gold;
    assert(g.claimMainQuest().ok);
    assert(g.state.gold === gold + (MAIN_QUESTS[0].reward.gold ?? 0));
    assert(g.state.quests.mainIndex === 1);
  });
  await test('story quests: valid targets, a hint each, chapters in order', () => {
    const ids = new Set<string>();
    const s = createNewState(1);
    for (const q of MAIN_QUESTS) {
      assert(!ids.has(q.id), `duplicate ${q.id}`); ids.add(q.id);
      const t = q.goal.target;
      if (['build', 'level', 'hire'].includes(q.goal.type)) assert(t && BUILDING_MAP[t], `${q.id} building ${t}`);
      if (q.goal.type === 'hire') assert(BUILDING_MAP[t!].worker, `${q.id}: ${t} has no worker`);
      if (['produce', 'sell', 'collect'].includes(q.goal.type) && t) assert(PRODUCT_MAP[t], `${q.id} product ${t}`);
      if (q.focus) assert(BUILDING_MAP[q.focus] || isCity(q.focus), `${q.id} focus ${q.focus}`);
      assert(questHint(q).length > 10 && questHint(q, s).length > 10, `${q.id} hint`);
    }
    let prev = -1;
    for (const ch of CHAPTERS) {
      const [a, b] = chapterRange(ch);
      assert(a === prev + 1 || (prev === -1 && a === 0), `chapter ${ch.id} starts right after the last (${a})`);
      assert(b > a && chapterOf(a) === ch && chapterOf(b - 1) === ch, `chapter ${ch.id} range`);
      prev = b - 1;
    }
    assert(prev === MAIN_QUESTS.length - 1, 'chapters cover the story');
    assert(MAIN_QUESTS[chapterRange(CHAPTERS[1])[0] - 1].goal.type === 'stage', 'chapter 1 ends on a stage quest');
  });
  await test('v0.19 quest goals count player actions', () => {
    const { g } = makeGame();
    const s = g.state;
    g.setSell('wheat', 'none'); g.setSell('wheat', 'none');
    assert(s.stats.sellModes === 1, 'one real change');
    s.quests.daily.list = [{ id: 'x', template: 'd_taps', title: 't', type: 'taps', amount: 1, baseline: 0, gold: 1, gems: 1, claimed: false }];
    s.stats.taps = 3;
    assert(g.claimDaily('x').ok && s.stats.dailiesClaimed === 1, 'daily counted');
    s.stats.trips = 10;
    assert(g.claimAchievement('a_trips').ok && s.stats.achievementsClaimed === 1, 'achievement counted');
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === 'q_sellmode');
    s.quests.mainBaseline = s.stats.sellModes;
    g.setSell('flour', 'none');
    assert(mainQuestProgress(s)!.done, 'sell mode quest done');
  });
  await test('migration v13 -> v14 maps the story by quest id and skips the tutorial for started games', () => {
    const v13: any = createNewState(1);
    delete v13.tutorial;
    v13.quests.mainIndex = 17; // v13 "reach Modern İşletme"
    const s = normalize(migrate(v13, 13));
    assert(nextOld(s) === 'q_stage2', `index ${s.quests.mainIndex}`);
    assert(s.tutorial.done && s.tutorial.intro, 'started game skips the tutorial');
    const end: any = createNewState(1); end.quests.mainIndex = 74;
    assert(nextOld(normalize(migrate(end, 13))) === undefined, 'finished story stays finished');
    const fresh: any = createNewState(1); delete fresh.tutorial;
    assert(!normalize(migrate(fresh, 13)).tutorial.done, 'untouched save still gets the tutorial');
    assert(!createNewState(1).tutorial.done, 'new game starts with the tutorial');
  });
  await test('prestige resets run and grants tokens', () => {
    const { g } = makeGame();
    g.state.run.earned = 6.25e14; g.state.gold = 5e8; g.state.stage = 4;
    const tokens = g.prestigeAvailable();
    assert(tokens === 200, `tokens ${tokens}`);
    assert(g.prestige().ok);
    assert(g.state.gold === 0 && g.state.stage === 1 && g.state.prestige.tokens === 200 && !g.state.buildings.mill.built);
  });

  console.log('Legacy shop');
  await test('buying perks spends sheaves but keeps the profit bonus', () => {
    const { g } = makeGame();
    g.state.prestige.tokens = 30;
    const before = globalProfitMult(g.state, 0);
    assert(g.buyLegacy('lg_storage').ok && g.buyLegacy('lg_storage').ok);
    assert(g.state.prestige.spent === 13 && g.sheavesAvailable() === 17, `spent ${g.state.prestige.spent}`);
    assert(globalProfitMult(g.state, 0) === before, 'bonus unchanged');
    g.state.prestige.tokens = g.state.prestige.spent; // nothing left
    assert(!g.buyLegacy('lg_truck').ok, 'cannot overspend');
    g.state.prestige.tokens = 1000;
    assert(g.buyLegacy('lg_auto_workers').ok && !g.buyLegacy('lg_auto_workers').ok, 'single-level perk maxes out');
    assert(g.legacyCost('lg_auto_workers') === undefined);
    for (const p of LEGACY_PERKS) assert(p.costs.length > 0 && p.costs.every((c, i) => i === 0 || c > p.costs[i - 1]), `${p.id} costs rise`);
  });
  await test('perk effects: storage, truck, offline cap, start gold, auto workers', () => {
    const { g } = makeGame();
    const s = g.state;
    const silo0 = storageCapacityOf(s, 'silo'), truck0 = truckCapacity(s), off0 = offlineCapSeconds(s);
    s.prestige.perks = { lg_storage: 2, lg_truck: 1, lg_offline: 1, lg_start_gold: 2, lg_auto_workers: 1 };
    assert(storageCapacityOf(s, 'silo') === Math.floor(silo0 * 2), 'storage ×2');
    assert(truckCapacity(s) === Math.floor(truck0 * 1.5), 'truck ×1.5');
    assert(offlineCapSeconds(s) === off0 + 7200, 'offline +2h');
    s.run.earned = 1e14;
    assert(g.prestige().ok);
    assert(s.gold === 20_000, `start gold ${s.gold}`);
    assert(s.buildings.wheat_field.worker && s.buildings.truck_depot.worker, 'starting buildings staffed');
    s.gold = 1e6;
    assert(g.build('mill').ok && s.buildings.mill.worker, 'new building staffed for free');
  });
  await test('order rewards scale with the Sadık Müşteriler perk', () => {
    const { g } = makeGame();
    const seq = () => { let r = 0; return () => (r = (r + 0.37) % 1); };
    const base = makeOrder(g.state, 0, seq())!;
    g.state.prestige.perks.lg_orders = 1;
    g.state.orders.seq = 0;
    const boosted = makeOrder(g.state, 0, seq())!;
    assert(base.product === boosted.product && base.amount === boosted.amount, 'same order');
    const ratio = boosted.gold / base.gold;
    assert(Math.abs(ratio - 1.3) < 0.06, `reward ratio ${ratio}`);
  });

  console.log('Heritage & bazaar');
  await test('generation goals pay beads once and start over with the next generation', () => {
    const { g, advance } = makeGame();
    const s = g.state, first = HERITAGE_GOALS.filter((x) => x.metric === 'stage' && x.amount <= 2);
    s.stage = 2;
    advance(3);
    const got = s.heritage.beads;
    assert(first.length > 0 && got >= first.reduce((n, x) => n + x.beads, 0), `paid ${got}`);
    advance(5);
    assert(s.heritage.beads === got, 'not paid twice');
    s.run.earned = 1e14;
    assert(g.prestige().ok && s.heritage.goals.length === 0, 'goals start over');
    assert(new Set(HERITAGE_GOALS.map((x) => x.id)).size === HERITAGE_GOALS.length);
  });
  await test('investment pays beads: more in a later stage, a higher rank and with the perk', () => {
    const { g } = makeGame(), s = g.state;
    assert(g.prestigeBeads() === 0, 'nothing before it opens');
    s.run.earned = 1e14; s.stage = 3;
    const a = g.prestigeBeads(); s.stage = 5;
    const b = g.prestigeBeads(); s.heritage.beads = HERITAGE_RANKS[3].beads;
    const c = g.prestigeBeads(); s.prestige.perks.lg_beads = 2;
    const d = g.prestigeBeads();
    assert(a > 0 && b > a && c > b && d > c, `${a} ${b} ${c} ${d}`);
    const before = s.heritage.beads;
    assert(g.prestige().ok && s.heritage.beads === before + d, 'paid in full');
  });
  await test('bazaar: rank and purse gate, one item per slot, kept through generations', () => {
    const { g } = makeGame(), s = g.state, gems = s.gems;
    const dear = COSMETICS.find((c) => c.rank > 1)!;
    assert(!g.buyCosmetic('fl_rose').ok, 'no beads yet');
    s.heritage.beads = 59; s.heritage.spent = 0;
    assert(!g.buyCosmetic(dear.id).ok, 'rank too low');
    assert(g.buyCosmetic('fl_rose').ok && s.heritage.worn.flowers === 'fl_rose' && !g.buyCosmetic('fl_rose').ok);
    assert(g.buyCosmetic('fl_lavender').ok && (s.heritage.worn.flowers as string) === 'fl_lavender' && s.heritage.owned.length === 2, 'replaces the look, keeps both');
    assert(g.toggleCosmetic('fl_rose').ok && s.heritage.worn.flowers === 'fl_rose');
    assert(g.toggleCosmetic('fl_rose').ok && !s.heritage.worn.flowers, 'can be put away');
    assert(!g.toggleCosmetic('ferris').ok, 'only what is owned');
    assert(g.beadsAvailable() === 59 - COSMETIC_MAP.fl_rose.cost - COSMETIC_MAP.fl_lavender.cost && s.gems === gems);
    s.run.earned = 1e14;
    assert(g.prestige().ok && s.heritage.owned.length === 2 && s.gems > gems, 'kept; the new rank brought gems');
  });
  await test('Köklü Çiftlik: the new generation starts with a mill and a bakery', () => {
    const { g, advance } = makeGame(), s = g.state;
    s.prestige.perks.lg_roots = 2; s.run.earned = 1e14;
    assert(g.prestige().ok && s.buildings.mill.built && s.buildings.bakery.built && !s.buildings.cow_barn.built);
    advance(60);
  });
  await test('migration v22 -> v23: beads for past generations; broken bazaar data is repaired', () => {
    const old: any = createNewState(1); delete old.heritage; old.prestige.count = 3;
    const s = normalize(migrate(old, 22));
    assert(s.heritage.beads === 180 && s.heritage.spent === 0 && s.heritage.owned.length === 0, `beads ${s.heritage.beads}`);
    const bad: any = createNewState(1);
    bad.heritage = { beads: 'x', owned: ['fl_rose', 'nope'], worn: { flowers: 'fl_rose', trees: 'st_maple' } };
    const r = normalize(bad).heritage;
    assert(r.beads === 0 && r.owned.join() === 'fl_rose' && r.worn.flowers === 'fl_rose' && !r.worn.trees && Array.isArray(r.goals));
  });
  await test('bazaar plots stand clear of roads, lots, buildings, the river and each other', () => {
    const plots = COSMETICS.filter((c) => c.at);
    const segs = resolveRoads().flatMap((r) => r.pts.slice(1).map((b, i) => [r.pts[i], b] as const));
    for (const c of plots) {
      const [x, z, r] = c.at!, body = r * 0.9;
      for (const [a, b] of segs) {
        const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
        assert(Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) > body + 2, `${c.id} on a road`);
      }
      assert(nearestLot(x, z) > body - 0.3, `${c.id} on a lot (${nearestLot(x, z).toFixed(1)})`);
      for (const f of FOOTPRINTS) assert(footprintDistance(f, x, z) > body - 0.3, `${c.id} in ${f.id}`);
      assert(Math.abs(x - riverX(z)) > RIVER_HALF + body, `${c.id} in the river`);
      for (const o of plots) if (o !== c && o.slot !== c.slot) assert(Math.hypot(x - o.at![0], z - o.at![1]) > r + o.at![2] - 0.8, `${c.id} and ${o.id}`);
    }
  });

  console.log('Town centre (v0.59)');
  await test('town: levels wait for the town hall and the farm stage', () => {
    const { g } = makeGame(); const s = g.state;
    s.gold = 1e30;
    assert(!g.buildCity('city_homes').ok, 'homes wait for the town hall');
    assert(g.buildCity('city_hall').ok && g.buildCity('city_homes').ok && !g.buildCity('city_homes').ok, 'nothing outgrows the hall');
    assert(g.buildCity('city_hall').ok && !g.buildCity('city_hall').ok, 'stage 1 allows two levels');
    assert(!g.buildCity('city_police').ok, 'police wait for hall 3');
    s.stage = 6;
    for (const c of CITY) while (g.buildCity(c.id).ok);
    assert(CITY.every((c) => cityLevel(s, c.id) === CITY_RULES.maxLevel) && cityBlocker(s, 'city_hall') !== null, 'all reach the top');
    s.gold = 0; s.city.levels.city_hall = 0;
    assert(!g.buildCity('city_hall').ok, 'gold is needed');
  });
  await test('town: services make people happy, happy people pay tax, tax waits in the safe', () => {
    const { g } = makeGame(); const s = g.state, L = s.city.levels;
    assert(cityTax(s) === 0, 'nobody lives there yet');
    s.stage = 6; L.city_hall = 4; L.city_homes = 4;
    const poor = cityMood(s), t0 = cityTax(s);
    L.city_bazaar = 4; L.city_mosque = 4; L.city_police = 4; L.city_fire = 4;
    assert(cityMood(s) > poor && cityMood(s) === 1 && cityTax(s) > t0, 'covered needs lift the mood');
    assert(Math.abs(cityTax(s) - 4 * CITY_RULES.taxPerLevel) < 1e-9, 'full mood, full tax');
    const ctx = g.ctx();
    payTax(ctx, 1000);
    assert(Math.abs(s.city.purse - 40) < 1e-6, `tax in the safe (${s.city.purse})`);
    const gold = s.gold;
    assert(g.takeTax().ok && s.gold === gold + 40 && !g.takeTax().ok, 'collected once');
    L.city_hall = CITY_RULES.collectorLevel; payTax(ctx, 1e6);
    simulate(ctx, CITY_RULES.collectorSeconds + 1);
    assert(s.city.purse < 1 && s.stats.taxes > 40, 'the collector comes by');
  });
  await test('town: every building helps the farm', () => {
    const { g } = makeGame(); const s = g.state, now = g.now();
    s.stage = 3;
    const read = () => [sellPrice(s, 'bread', now), offlineCapSeconds(s), -vehicleRoundTrip(s, s.fleet[0]), storageCapacityOf(s, 'silo'), -cycleTime(s, 'wheat_field')];
    const a = read();
    for (const c of CITY) s.city.levels[c.id] = 5;
    read().forEach((v, i) => assert(v > a[i], `perk ${i}: ${a[i]} → ${v}`));
  });
  await test('town: an emergency is answered, or passes', () => {
    const { g, advance } = makeGame(); const s = g.state;
    s.city.levels.city_hall = 4;
    const t = g.now();
    cityEmergency(g, t, 10, () => 0.2);
    assert(!s.city.nextEventAt, 'no crew, no reports');
    s.city.levels.city_fire = 1;
    cityEmergency(g, t, 10, () => 0.2);
    cityEmergency(g, s.city.nextEventAt, 10, () => 0.2);
    const e = s.city.event!;
    assert(e && e.kind === 'fire' && e.phase === 'wait' && e.gems === 1, 'fire reported');
    assert(g.sendCrew().ok && !g.sendCrew().ok, 'one crew');
    const gold = s.gold;
    e.gold = 5000;
    advance(crewSeconds('city_fire', e.at) + CITY_RULES.event.workSeconds + 1, 0.2);
    assert(!s.city.event && s.gold >= gold + 5000 && s.stats.emergencies === 1, 'put out and paid');
    cityEmergency(g, 1e12, 10, () => 0.2);
    cityEmergency(g, s.city.nextEventAt, 10, () => 0.2);
    cityEmergency(g, s.city.event!.until + 1, 10, () => 0.2);
    assert(!s.city.event, 'nobody came');
  });
  await test('town: broken saves are repaired, old saves get empty plots, a new run keeps the first levels', () => {
    const { g } = makeGame(); const s = g.state;
    s.city.levels.city_hall = 9; s.city.levels.city_homes = 1; s.city.purse = 50;
    createRunState(s, g.now());
    assert(s.city.levels.city_hall === CITY_RULES.keptLevel && s.city.levels.city_homes === 1 && s.city.purse === 0, 'founding levels stay');
    const d = JSON.parse(JSON.stringify(s));
    d.city = { levels: { city_hall: 99, city_homes: -3, nonsense: 4 }, purse: null, event: { kind: 'flood', at: 'x', phase: 'wait' } };
    const n = normalize(d);
    assert(n.city.levels.city_hall === 12 && n.city.levels.city_homes === 0 && !('nonsense' in n.city.levels) && n.city.purse === 0 && n.city.event === null, 'repaired');
    const old = JSON.parse(JSON.stringify(createNewState())); delete old.city;
    old.quests.mainIndex = V23_QUESTS.indexOf('q_barn');
    const m = normalize(migrate(old, 23));
    assert(m.city.levels.city_hall === 0 && MAIN_QUESTS[m.quests.mainIndex].id === 'q_stall1' && !m.quests.skip.includes('q_city_hall'), 'the quests added since come next');
    assert(m.quests.skip.includes('q_vup') && !m.quests.skip.includes('q_barn'), 'claimed ones stay claimed');
  });

  console.log('Town market (v0.61)');
  await test('market: every product belongs to one stall', () => {
    const all = STALLS.flatMap((d) => d.products);
    assert(new Set(all).size === all.length, 'no product twice');
    for (const p of Object.keys(PRODUCT_MAP)) assert(all.includes(p), `${p} has a stall`);
    assert(all.every((p) => PRODUCT_MAP[p]), 'known products only');
  });
  await test('market: a stall costs gold, waits for the market and pays only on the town road', () => {
    const { g } = makeGame(); const s = g.state, now = g.now(), v = s.fleet[0];
    s.gold = 1e15;
    assert(!g.buyStall('bakery').ok, 'market level 5 first');
    s.buildings.market.level = 5;
    const town = vehiclePrice(s, v, 'bread', now), wool = vehiclePrice(s, v, 'wool', now);
    v.route = 'city'; const city = vehiclePrice(s, v, 'bread', now); v.route = 'market';
    assert(g.buyStall('bakery').ok && s.gold === 1e15 - STALLS[0].cost && s.stats.stallLevels === 1, 'paid');
    assert(!g.buyStall('bakery').ok && !g.buyStall('craft').ok && !g.buyStall('nope').ok, 'level, stage and id are checked');
    assert(Math.abs(vehiclePrice(s, v, 'bread', now) / town - 1.06) < 1e-9 && vehiclePrice(s, v, 'wool', now) === wool, 'its own goods only');
    v.route = 'city'; assert(vehiclePrice(s, v, 'bread', now) === city, 'the city keeps its price');
    s.buildings.market.level = 200; s.stage = 6;
    for (const d of STALLS) while (g.buyStall(d.id).ok);
    s.gold = 1e99; for (const d of STALLS) while (g.buyStall(d.id).ok);
    assert(STALLS.every((d) => s.market.stalls[d.id] === MARKET.maxStall), 'all grown');
  });
  await test('market: favourites change every few minutes and only name goods the farm makes', () => {
    const { g } = makeGame(); const s = g.state, W = MARKET.hotSeconds * 1000, t = Math.ceil(g.now() / W) * W;
    for (const id of ['mill', 'bakery']) s.buildings[id].built = true;
    assert(hotProducts(s, t).length === 0, 'market level 5 first');
    s.buildings.market.level = 5;
    const seen = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const hot = hotProducts(s, t + k * W);
      assert(hot.length === 1 && hot[0] === hotProducts(s, t + k * W + W - 1)[0] && hot[0] === hotProducts(s, t + (k - 1) * W, 1)[0], 'steady in its window, known ahead');
      seen.add(hot[0]);
    }
    assert(seen.size === 3, `each gets a turn (${[...seen]})`);
    const p = hotProducts(s, t)[0];
    assert(Math.abs(vehiclePrice(s, s.fleet[0], p, t) / sellPrice(s, p, t) - 1.5) < 1e-9, '+50%');
    for (const b of BUILDINGS) s.buildings[b.id].built = true;
    assert(hotProducts(s, t).length === 2, 'two once the farm makes more');
  });
  await test('market: the fair doubles prices for a while, then rests', () => {
    const { g, setTime } = makeGame(); const s = g.state, v = s.fleet[0], t = g.now();
    assert(!g.startFair().ok, 'market level 10 first');
    s.buildings.market.level = 10;
    const { total } = marketPrice(s, 'wheat', t);
    assert(g.startFair().ok && !g.startFair().ok && s.stats.fairs === 1);
    assert(marketPrice(s, 'wheat', t).total === total * MARKET.fairMult && vehiclePrice(s, v, 'wheat', t) > sellPrice(s, 'wheat', t));
    setTime(t + MARKET.fairSeconds * 1000 + 1);
    assert(fairRemaining(s, g.now()) === 0 && !g.startFair().ok, 'over, the drummers rest');
    setTime(t + (MARKET.fairSeconds + MARKET.fairRestSeconds) * 1000 + 1);
    assert(g.startFair().ok, 'again');
    setTime(t - 86_400_000);
    assert(fairRemaining(s, g.now()) === 0 && g.startFair().ok, 'a clock set back neither stretches nor blocks it');
  });
  await test('market: the ledger adds up to what the trucks earned, saves are repaired, a new run starts empty', () => {
    const { g, advance } = makeGame(); const s = g.state;
    s.inventory.wheat = 10;
    assert(g.dispatchTruck().ok); advance(vehicleRoundTrip(s, s.fleet[0], ['silo']) + 1);
    assert(s.market.book.wheat > 9.9 && Math.abs(s.market.book.wheat - s.gold) < 1e-6, `book ${s.market.book.wheat} gold ${s.gold}`);
    const d = JSON.parse(JSON.stringify(s));
    d.market = { stalls: { bakery: 99, dairy: -2, x: 3 }, fairUntil: null, fairReadyAt: 'a', book: { wheat: 5, nope: 7, bread: null } };
    const n = normalize(d);
    assert(n.market.stalls.bakery === MARKET.maxStall && n.market.stalls.dairy === 0 && !('x' in n.market.stalls) && n.market.fairUntil === 0 && n.market.fairReadyAt === 0, 'repaired');
    assert(Object.keys(n.market.book).join() === 'wheat', 'book cleaned');
    s.market.stalls.bakery = 3;
    createRunState(s, g.now());
    assert(s.market.stalls.bakery === 0 && Object.keys(s.market.book).length === 0, 'a new generation opens its own');
    const old = JSON.parse(JSON.stringify(createNewState())); delete old.market;
    old.quests.mainIndex = V24_QUESTS.indexOf('q_barn');
    const m = normalize(migrate(old, 24));
    assert(m.market.stalls.bakery === 0 && MAIN_QUESTS[m.quests.mainIndex].id === 'q_stall1' && m.quests.skip.includes('q_city_hall'), 'old saves get the new quest');
  });

  console.log('Port & export');
  await test('export demand is deterministic, bounded and blends between windows', () => {
    const W = CONFIG.export.demandWindowSeconds * 1000;
    const t0 = 1_700_000_000_000 - (1_700_000_000_000 % W); // window start
    for (const p of ['bread', 'cheese', 'juice', 'canned']) {
      for (let k = 0; k < 40; k++) {
        const d = exportDemand(p, t0 + k * W * 0.37);
        assert(d >= CONFIG.export.demandMin - 1e-9 && d <= CONFIG.export.demandMax + 1e-9, `${p} ${d}`);
      }
      assert(exportDemand(p, t0 + 1000) === exportDemand(p, t0 + W * 0.7), 'flat inside the window');
      assert(Math.abs(exportDemand(p, t0 + W - 1) - exportDemand(p, t0 + W)) < 1e-3, 'continuous at window edge');
    }
  });
  const portGame = () => {
    const m = makeGame();
    const s = m.g.state;
    s.stage = 4; s.gold = 1e15;
    for (const id of ['mill', 'bakery', 'port']) m.g.build(id);
    s.inventory.bread = 300; s.inventory.flour = 40;
    s.sell.bread = 'export';
    return m;
  };
  await test('truck ignores export goods; ship loads them and pays the locked price', () => {
    const { g, advance, time } = portGame();
    const s = g.state;
    s.sell.flour = 'none'; // keep the truck out of the gold comparison
    s.gold = 0; // avoid float rounding at 1e15
    assert(!g.dispatchTruck().ok, 'truck must not take export goods');
    const r0 = g.dispatchShip();
    assert(!r0.ok && /kamyonet/.test((r0 as { reason: string }).reason), 'v0.28: the quay is empty at first');
    s.buildings.port.cartUp = { speed: 2, cap: 5 };
    advance(30, 0.5); // the port's yard trucks bring the bread to the quay
    assert(platformTotal(s, 'port') === Math.min(300, shipCapacity(s)), `quay ${platformTotal(s, 'port')}`);
    const now = time();
    const expected = Math.min(300, shipCapacity(s)) * exportPrice(s, 'bread', now);
    assert(exportPrice(s, 'bread', now) > sellPrice(s, 'bread', now), 'export beats the market');
    assert(g.dispatchShip().ok && s.ship.phase === 'loading', 'the crane loads the ship');
    advance(shipLoading(s) + 0.2, 0.1);
    assert((s.ship.phase as string) === 'out' && Math.abs(s.ship.cargoValue - expected) < expected * 1e-9, 'value locked as it boards');
    const gold = s.gold;
    advance(BUILDING_MAP.port.port!.tripTime + 1, 0.5);
    assert((s.ship.phase as string) === 'idle' && s.stats.voyages === 1, 'voyage finished');
    assert(Math.abs(s.gold - gold - expected) < expected * 1e-6, `paid ${s.gold - gold} vs ${expected}`);
    assert(s.stats.sold_bread === Math.min(300, shipCapacity(s)), 'counts toward sell quests');
  });
  await test('v0.28 quay: yard trucks bring the contract product first and never overfill the quay', () => {
    const { g, advance } = portGame();
    const s = g.state;
    assert(feederCount(s, 'port') === 2 && s.ship.feeders.length === 0, 'two yard trucks once the port runs');
    s.buildings.port.cartUp = { speed: 2, cap: 5 };
    const cap = shipCapacity(s);
    s.inventory.cheese = 5 * cap; s.sell.cheese = 'export';
    s.inventory.bread = 5 * cap;
    // a contract for bread: bread comes first although cheese pays more abroad
    s.contracts.active = { id: 'cq', country: COUNTRIES[0].id, product: 'bread', amount: cap * 2, progress: 0, gold: 1, gems: 0, duration: 999, expiresAt: g.now() + 999_000 };
    assert(wanted(s, 'port', g.now())[0] === 'bread', 'contract product first');
    let max = 0;
    for (let i = 0; i < 80; i++) { advance(0.5, 0.5); max = Math.max(max, platformTotal(s, 'port')); }
    assert(max <= cap && platformTotal(s, 'port') === cap, `quay holds one ship (${max} / ${cap})`);
    assert(s.ship.platform.bread === cap, 'all bread for the contract');
    assert(g.dispatchShip().ok && s.ship.contract && s.contracts.active!.progress === cap, 'boarding counts for the contract');
    assert(s.ship.country === COUNTRIES[0].id, 'sails to the contract country');
    advance(shipLoading(s) + 0.2, 0.1);
    assert((s.ship.phase as string) === 'out');
  });
  await test('migration v18 -> v19: empty quay, no port yard trucks', () => {
    const old: any = createNewState(1_700_000_000_000);
    old.version = 18;
    delete old.ship.platform; delete old.ship.feeders;
    old.ship.phase = 'loading'; old.ship.t = -1;
    const s = normalize(migrate(old, 18));
    assert(s.ship.platform && Object.keys(s.ship.platform).length === 0 && Array.isArray(s.ship.feeders) && s.ship.feeders.length === 0);
    assert(s.ship.phase === 'idle', 'a bad loading state falls back to idle');
  });
  await test('export keeps the processing reserve and needs a built port', () => {
    const { g, advance } = portGame();
    const s = g.state;
    s.inventory.flour = 500; s.sell.flour = 'export'; s.sell.bread = 'none';
    advance(30, 0.5);
    assert(g.dispatchShip().ok);
    assert(s.inventory.flour > 0, 'bakery reserve left behind');
    const fresh = makeGame().g;
    assert(!fresh.dispatchShip().ok, 'no port, no ship');
  });
  await test('captain automates voyages offline (same simulation)', () => {
    const { g, time } = portGame();
    const s = g.state;
    g.hire('port', 'worker');
    s.inventory.bread = 5000;
    const r = fastForward(s, time(), 600);
    assert((s.stats.voyages ?? 0) >= 10, `voyages ${s.stats.voyages}`);
    assert(r.revenue > 0 && s.inventory.bread < 5000);
  });
  await test('migration v3 -> v4 keeps the story position and adds the ship', () => {
    const v3: any = createNewState(1);
    delete v3.ship; delete v3.buildings.port;
    v3.quests.mainIndex = 28; // old index of "reach stage 5"
    const s = normalize(migrate(v3, 3));
    assert(nextOld(s) === 'q_stage5', `index ${s.quests.mainIndex}`);
    assert(s.ship && s.ship.phase === 'idle' && s.buildings.port && !s.buildings.port.built);
  });

  console.log('Fish chain');
  await test('fish chain unlocks in Stage 2 after the creamery, in order', () => {
    const m = makeGame();
    const s = m.g.state;
    s.gold = 1e12; s.stage = 1;
    assert(!isUnlockable(s, 'fishing_pier').ok, 'needs stage 2');
    s.stage = 2;
    assert(!isUnlockable(s, 'fishing_pier').ok, 'needs the creamery');
    m.g.build('cow_barn'); m.g.build('creamery');
    assert(!isUnlockable(s, 'smokehouse').ok, 'smokehouse needs the pier');
    assert(m.g.build('fishing_pier').ok && m.g.build('smokehouse').ok);
  });
  await test('fish → smoked fish runs automated (and offline) and smoking adds value', () => {
    const { g, time } = makeGame();
    const s = g.state;
    s.gold = 1e12; s.stage = 2;
    for (const id of ['cow_barn', 'creamery', 'fishing_pier', 'smokehouse']) assert(g.build(id).ok, id);
    for (const id of ['fishing_pier', 'smokehouse']) { g.hire(id, 'worker'); g.upgrade(id, 15); }
    fastForward(s, time(), 600);
    assert((s.stats.produced_fish ?? 0) > 0 && (s.stats.produced_smoked_fish ?? 0) > 0, `fish ${s.stats.produced_fish} smoked ${s.stats.produced_smoked_fish}`);
    assert(sellPrice(s, 'smoked_fish', time()) > sellPrice(s, 'fish', time()) * 3, 'smoking adds value over its three fish');
  });
  await test('migration v8 -> v9 keeps the story position', () => {
    const v8: any = createNewState(1);
    for (const id of ['fishing_pier', 'smokehouse']) delete v8.buildings[id];
    delete v8.inventory.fish; delete v8.inventory.smoked_fish;
    v8.quests.mainIndex = 19; // old index of "hire your first manager"
    const s = normalize(migrate(v8, 8));
    assert(nextOld(s) === 'q_manager', `index ${s.quests.mainIndex}`);
    assert(s.buildings.fishing_pier && !s.buildings.fishing_pier.built && s.inventory.smoked_fish === 0);
    const early: any = createNewState(1);
    early.quests.mainIndex = 18; // still on "sell 100 cheese": unchanged
    assert(nextOld(normalize(migrate(early, 8))) === 'q_cheese');
  });

  console.log('River crate');
  await test('river crate: none during the first tutorial steps, then appears, pays out once', () => {
    const real = Math.random; Math.random = () => 0.1; // gems roll succeeds, shortest wait
    try {
      const m = makeGame();
      const s = m.g.state;
      m.advance(400, 1);
      assert(!s.river.crate, 'no crate while the tutorial is running');
      s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === CONFIG.riverCrate.fromQuest);
      m.advance(1, 1); // schedules the first one
      assert(!s.river.crate && s.river.nextCrateAt > m.time(), 'first crate is scheduled, not spawned at once');
      for (let i = 0; i < CONFIG.riverCrate.everySeconds[1] + 2 && !s.river.crate; i++) m.advance(1, 1);
      assert(s.river.crate, 'a crate drifts by');
      assert(m.g.crateProgress()! >= 0 && m.g.crateProgress()! <= 1, 'progress 0..1');
      const g0 = s.gold, gems0 = s.gems;
      assert(m.g.claimCrate().ok, 'claimed');
      assert(s.gold - g0 >= CONFIG.riverCrate.minGold && s.gems - gems0 >= CONFIG.riverCrate.gems[0], `reward gold ${s.gold - g0} gems ${s.gems - gems0}`);
      assert(!s.river.crate && !m.g.claimCrate().ok, 'only once');
      assert((s.stats.crates ?? 0) === 1, 'counted');
    } finally { Math.random = real; }
  });
  await test('river crate drifts away if nobody takes it, and never appears offline', () => {
    const m = makeGame();
    const s = m.g.state;
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === CONFIG.riverCrate.fromQuest);
    m.advance(1, 1);
    for (let i = 0; i < CONFIG.riverCrate.everySeconds[1] + 2 && !s.river.crate; i++) m.advance(1, 1);
    assert(s.river.crate, 'spawned');
    m.advance(CONFIG.riverCrate.driftSeconds + 2, 1);
    assert(!s.river.crate && s.river.nextCrateAt > m.time(), 'gone downstream, next one scheduled');
    const before = s.river.seq;
    fastForward(s, m.time(), 3600);
    assert(s.river.seq === before && !s.river.crate, 'offline catch-up spawns no crate');
    const old: any = createNewState(1); delete old.river;
    assert(normalize(old).river.crate === null, 'old saves get an empty river');
  });

  console.log('Villager requests');
  await test('villager request: waits for the story, asks for a little, pays a tip once', () => {
    const real = Math.random; Math.random = () => 0.1;
    try {
      const m = makeGame();
      const s = m.g.state;
      m.advance(300, 1);
      assert(!s.requests.active, 'no request before the story reaches it');
      s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === CONFIG.requests.fromQuest);
      m.advance(1, 1);
      assert(!s.requests.active && s.requests.nextAt > m.time(), 'first one is scheduled');
      for (let i = 0; i < CONFIG.requests.everySeconds[1] + 2 && !s.requests.active; i++) m.advance(1, 1);
      const q = s.requests.active!;
      assert(q, 'a villager asks');
      assert(q.amount >= CONFIG.requests.minAmount && q.gold >= CONFIG.requests.minGold && q.name.length > 0, JSON.stringify(q));
      s.inventory[q.product] = 0;
      assert(!m.g.canDeliverRequest() && !m.g.deliverRequest().ok, 'needs the goods');
      s.inventory[q.product] = q.amount + 1;
      const g0 = s.gold, gems0 = s.gems;
      assert(m.g.canDeliverRequest() && m.g.deliverRequest().ok, 'delivered');
      assert(s.inventory[q.product] === 1, 'goods taken');
      assert(s.gold - g0 >= q.gold && s.gems - gems0 === q.gems, `tip ${s.gold - g0}`);
      assert(!s.requests.active && !m.g.deliverRequest().ok && (s.stats.requests ?? 0) === 1, 'only once, counted');
      assert(s.requests.nextAt > m.time(), 'next one scheduled');
    } finally { Math.random = real; }
  });
  await test('orders: preparing puts goods aside before the trucks sell them, one at a time', () => {
    const m = makeGame();
    const s = m.g.state;
    s.buildings.wheat_field.worker = true; s.buildings.truck_depot.worker = true;
    s.buildings.wheat_field.level = 10;
    const mk = (id: string, amount: number) => ({ id, product: 'wheat' as const, amount, gold: 100, gems: 0, expiresAt: m.time() + 600_000, packed: 0, packing: false });
    s.orders.list = [mk('a', 60), mk('b', 60)];
    s.orders.nextRefreshAt = m.time() + 1e9;
    assert(!m.g.deliverOrder('a').ok && !m.g.prepareOrder('nope').ok, 'nothing to hand over yet');
    assert(m.g.prepareOrder('a').ok, 'prepare');
    for (let i = 0; i < 400 && s.orders.list[0].packing; i++) m.advance(1, 1);
    const [a, b] = s.orders.list;
    assert(a.packed === 60 && !a.packing && b.packed === 0, `packed ${a.packed} / ${b.packed}`);
    s.inventory.wheat = 7;
    assert(m.g.canDeliverOrder(a) && m.g.deliverOrder('a').ok && s.inventory.wheat === 7, 'handed over from the box alone');
    assert(!m.g.canDeliverOrder(b), 'the other one is not ready');
    b.packed = 20; b.expiresAt = m.time() - 1; s.inventory.wheat = 0;
    s.buildings.wheat_field.worker = false;
    m.advance(0.1, 0.1);
    assert(!s.orders.list.some((o) => o.id === 'b') && s.inventory.wheat >= 19, `expired order gives goods back (${s.inventory.wheat})`);
    const old: any = createNewState(1);
    old.orders.list = [{ id: 'x', product: 'wheat', amount: 5, gold: 1, gems: 0, expiresAt: 5 }];
    assert(normalize(old).orders.list[0].packed === 0, 'orders from older saves load');
  });
  await test('orders from a running farm can be filled before they expire', () => {
    const m = makeGame();
    const s = m.g.state;
    s.gold = 1e9;
    for (const id of ['mill', 'bakery'] as const) { m.g.build(id); s.buildings[id].worker = true; }
    s.buildings.wheat_field.worker = true; s.buildings.truck_depot.worker = true;
    for (const id of ['wheat_field', 'mill', 'bakery', 'silo', 'warehouse', 'truck_depot'] as const) s.buildings[id].level = 25;
    m.advance(300, 0.5);
    for (const r of [0.1, 0.5, 0.9]) {
      const o = makeOrder(s, m.time(), () => r)!;
      s.orders.list = [o];
      m.g.prepareOrder(o.id);
      for (let t = 0; t < CONFIG.orders.expireSeconds - 5 && !m.g.canDeliverOrder(o); t++) m.advance(1, 0.5);
      assert(m.g.deliverOrder(o.id).ok, `${o.product} ${o.packed}/${o.amount}`);
    }
  });
  await test('one-off story firsts count what was done before the quest', () => {
    const { g } = makeGame();
    const s = g.state;
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === 'q_daily1');
    s.stats.dailiesClaimed = 3; s.quests.mainBaseline = 3;
    assert(mainQuestProgress(s)!.done, 'dailies already claimed count');
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === 'q_orders3');
    s.stats.orders = 3; s.quests.mainBaseline = 3;
    assert(!mainQuestProgress(s)!.done, 'counters still start at the quest');
  });
  await test('villager request expires, never appears offline, old saves get none', () => {
    const m = makeGame();
    const s = m.g.state;
    s.quests.mainIndex = MAIN_QUESTS.findIndex((q) => q.id === CONFIG.requests.fromQuest);
    m.advance(1, 1);
    for (let i = 0; i < CONFIG.requests.everySeconds[1] + 2 && !s.requests.active; i++) m.advance(1, 1);
    assert(s.requests.active, 'spawned');
    m.advance(CONFIG.requests.expireSeconds + 2, 1);
    assert(!s.requests.active && s.requests.nextAt > m.time(), 'gave up, next one scheduled');
    const before = s.requests.seq;
    fastForward(s, m.time(), 3600);
    assert(s.requests.seq === before && !s.requests.active, 'offline catch-up spawns none');
    const v19: any = createNewState(1); delete v19.requests;
    const n = normalize(migrate(v19, 19));
    assert(n.requests.active === null && n.requests.seq === 0, 'migrated');
    const bad: any = createNewState(1); bad.requests.active = { id: 1, name: 'x', style: 'farmer', product: 'nope', amount: 3, gold: 9, gems: 0, expiresAt: 5 };
    assert(normalize(bad).requests.active === null, 'unknown product dropped');
    const live: any = createNewState(1);
    live.river.crate = { id: 1, spawnedAt: 1, gems: 0 };
    live.requests.active = { id: 2, name: 'Elif', style: 'kid', product: 'wheat', amount: 3, gold: 40, gems: 0, expiresAt: 5 };
    const ln = normalize(live);
    assert(ln.river.crate?.id === 1 && ln.requests.active?.name === 'Elif', 'a save with a crate or a request in progress still loads');
  });

  console.log('Wool chain');
  await test('wool chain unlocks in Stage 3 after the juicer, in order', () => {
    const m = makeGame();
    const s = m.g.state;
    s.gold = 1e15; s.stage = 2;
    assert(!isUnlockable(s, 'sheep_farm').ok, 'needs stage 3');
    s.stage = 3;
    assert(!isUnlockable(s, 'sheep_farm').ok, 'needs the juicer');
    m.g.build('orchard'); m.g.build('juicer');
    assert(m.g.build('sheep_farm').ok && !isUnlockable(s, 'textile').ok);
    assert(m.g.build('spinning_mill').ok && m.g.build('textile').ok);
  });
  await test('sheep → wool → yarn → sweater runs automated (and offline)', () => {
    const { g, time } = makeGame();
    const s = g.state;
    s.gold = 1e15; s.stage = 3;
    for (const id of ['orchard', 'juicer', 'sheep_farm', 'spinning_mill', 'textile']) assert(g.build(id).ok, id);
    for (const id of ['sheep_farm', 'spinning_mill', 'textile']) { g.hire(id, 'worker'); g.upgrade(id, 20); }
    fastForward(s, time(), 600);
    assert((s.stats.produced_wool ?? 0) > 0 && (s.stats.produced_yarn ?? 0) > 0 && (s.stats.produced_sweater ?? 0) > 0,
      `wool ${s.stats.produced_wool} yarn ${s.stats.produced_yarn} sweater ${s.stats.produced_sweater}`);
    assert(sellPrice(s, 'sweater', time()) > sellPrice(s, 'yarn', time()) * 3, 'knitting adds value');
  });
  await test('migration v6 -> v7 keeps the story position', () => {
    const v6: any = createNewState(1);
    for (const id of ['sheep_farm', 'spinning_mill', 'textile']) delete v6.buildings[id];
    v6.quests.mainIndex = 23; // old index of "first Legacy investment" (moved later in v0.7 → lands on stage 4)
    const s = normalize(migrate(v6, 6));
    assert(nextOld(s) === 'q_stage4', `index ${s.quests.mainIndex}`);
    assert(s.buildings.textile && !s.buildings.textile.built && s.inventory.sweater === 0);
    const early: any = createNewState(1);
    early.quests.mainIndex = 22; // still on "build the juicer": unchanged
    assert(nextOld(normalize(migrate(early, 6))) === 'q_juicer');
  });

  console.log('Sugar chain');
  const sugarGame = () => {
    const m = makeGame();
    const s = m.g.state;
    s.stage = 4; s.gold = 1e17;
    for (const id of ['cow_barn', 'greenhouse', 'cannery', 'beet_field', 'sugar_mill', 'patisserie']) assert(m.g.build(id).ok, `build ${id}`);
    return m;
  };
  await test('sugar chain unlocks in order and needs the dairy barn', () => {
    const m = makeGame();
    const s = m.g.state;
    s.stage = 4; s.gold = 1e17;
    assert(!isUnlockable(s, 'beet_field').ok, 'beet field needs the cannery');
    m.g.build('greenhouse'); m.g.build('cannery');
    assert(isUnlockable(s, 'beet_field').ok && !isUnlockable(s, 'sugar_mill').ok);
    m.g.build('beet_field'); m.g.build('sugar_mill');
    assert(!isUnlockable(s, 'patisserie').ok, 'patisserie needs the cow barn too');
    m.g.build('cow_barn');
    assert(isUnlockable(s, 'patisserie').ok);
  });
  await test('patisserie bakes cake only with both sugar and milk', () => {
    const { g, advance } = sugarGame();
    const s = g.state;
    g.hire('patisserie', 'worker');
    s.inventory.sugar = 10; s.inventory.milk = 0;
    advance(30, 0.5);
    // the cart may already fetch the sugar, but nothing is baked
    assert((s.stats.produced_cake ?? 0) === 0 && s.inventory.sugar + (s.buildings.patisserie.input.sugar ?? 0) + (s.buildings.patisserie.cart.cargo.sugar ?? 0) === 10, 'no milk, no cake');
    s.inventory.milk = 40;
    advance((cartRound(s, 'patisserie') + cycleTime(s, 'patisserie')) * 1.5 + 2, 0.5);
    assert((s.stats.produced_cake ?? 0) >= 2, `cakes ${s.stats.produced_cake}`);
    assert(s.inventory.sugar < 10 && s.inventory.milk < 40, 'both inputs consumed');
  });
  await test('beets become sugar; "surplus" keeps milk for both the creamery and the patisserie', () => {
    const { g, advance } = sugarGame();
    const s = g.state;
    for (const id of ['beet_field', 'sugar_mill']) g.hire(id, 'worker');
    advance(90, 0.5);
    assert((s.stats.produced_beet ?? 0) > 0 && (s.stats.produced_sugar ?? 0) > 0, 'beet → sugar');
    g.build('creamery');
    const r = sellReserve(s, 'milk');
    assert(r >= (4 + 4) * 2, `milk reserve ${r} covers both recipes`);
  });
  await test('contracts offer cake (finished) but never sugar (still consumed)', () => {
    const { g, time } = sugarGame();
    const s = g.state;
    g.build('port');
    const seen = new Set<string>();
    for (let i = 0; i < 40; i++) { s.contracts.offers = []; const c = makeContract(s, time(), () => (i + 0.5) / 40); if (c) seen.add(c.product); }
    assert(seen.has('cake') && !seen.has('sugar') && !seen.has('beet'), [...seen].join(','));
  });
  await test('migration v5 -> v6 keeps the story position', () => {
    const v5: any = createNewState(1);
    for (const id of ['beet_field', 'sugar_mill', 'patisserie']) delete v5.buildings[id];
    delete v5.inventory.cake;
    v5.quests.mainIndex = 31; // old index of "reach stage 5"
    const s = normalize(migrate(v5, 5));
    assert(nextOld(s) === 'q_stage5', `index ${s.quests.mainIndex}`);
    assert(s.buildings.patisserie && !s.buildings.patisserie.built && s.inventory.cake === 0);
  });

  console.log('Export contracts');
  const contractGame = () => {
    const m = portGame();
    const s = m.g.state;
    s.sell.bread = 'all'; s.sell.flour = 'none';
    s.gold = 0;
    const c = makeContract(s, m.time(), () => 0.5)!;
    s.contracts.offers.push(c);
    return { ...m, c };
  };
  await test('offers are finished goods sized to production and ship capacity', () => {
    const { g, c } = contractGame();
    const s = g.state;
    assert(c.product === 'bread', `bakery consumes flour, so only bread qualifies (got ${c.product})`);
    assert(c.amount >= CONFIG.contracts.minAmount && c.gold > 0 && c.gems >= CONFIG.contracts.gemsMin);
    const voyages = c.duration / BUILDING_MAP.port.port!.tripTime;
    assert(c.amount <= shipCapacity(s) * voyages * CONFIG.contracts.shipLoadsFraction + 1e-9, 'fits the ship over the deadline');
    s.contracts.offers.push(c);
    const second = makeContract(s, 0, () => 0.5);
    assert(!second || second.product !== 'bread', 'no second offer for the same product');
  });
  await test('accepting switches to export; the ship loads contract goods first and pays on arrival', () => {
    const { g, c, advance } = contractGame();
    const s = g.state;
    s.inventory.juice = 0;
    assert(g.acceptContract(c.id).ok);
    assert(s.sell.bread === 'export' && s.contracts.active?.id === c.id && s.contracts.offers.length === 0);
    assert(!g.acceptContract('nope').ok, 'one contract at a time');
    s.inventory.bread = c.amount + 50;
    const gems = s.gems;
    const reward = contractPayout(s, c.gold);
    let voyages = 0;
    while (s.contracts.active && voyages < 50) {
      if (s.ship.phase === 'idle') s.inventory.bread = Math.max(s.inventory.bread, c.amount);
      if (s.ship.phase === 'idle' && platformTotal(s, 'port') > 0) { assert(g.dispatchShip().ok); voyages++; assert(s.ship.contract, 'flagged as contract cargo'); }
      advance(5, 0.5);
    }
    assert(!s.contracts.active, 'contract finished');
    assert(s.stats.contracts === 1 && s.contracts.streak === 1, 'stats and streak');
    assert(s.gems >= gems + c.gems, 'gems paid'); // level-ups from export XP may add more
    assert((s.stats.contractEarned ?? 0) >= reward * 0.999, 'reward paid on top of the sale');
    assert((s.sell.bread as string) === 'all', 'sell mode restored');
  });
  await test('missing the deadline (even offline) cancels the contract and resets the streak', () => {
    const { g, c, time } = contractGame();
    const s = g.state;
    s.contracts.streak = 3;
    s.inventory.bread = 0; s.buildings.bakery.worker = false;
    assert(g.acceptContract(c.id).ok);
    fastForward(s, time(), c.duration + 60);
    assert(!s.contracts.active && s.contracts.streak === 0, 'failed and streak reset');
    assert(s.sell.bread === 'all', 'sell mode restored');
  });
  await test('abandoning breaks the streak; the streak raises later rewards', () => {
    const { g, c } = contractGame();
    const s = g.state;
    s.contracts.streak = 2;
    const boosted = contractPayout(s, 1000);
    assert(Math.abs(boosted - 1000 * (1 + 2 * CONFIG.contracts.streakBonus)) < 1e-9);
    s.contracts.streak = 99;
    assert(contractPayout(s, 1000) <= 1000 * (1 + CONFIG.contracts.streakBonus * CONFIG.contracts.streakMax) + 1e-9, 'bonus capped');
    assert(g.acceptContract(c.id).ok && g.abandonContract().ok);
    assert(!s.contracts.active && s.contracts.streak === 0);
  });
  await test('offers appear on the board only once the port is built', () => {
    const m = makeGame();
    m.advance(120, 1);
    assert(m.g.state.contracts.offers.length === 0, 'no port, no offers');
    const { g, advance } = portGame();
    g.state.contracts.offers = [];
    advance(CONFIG.contracts.firstOfferDelaySeconds + CONFIG.contracts.offerRefreshSeconds + 2, 1);
    assert(g.state.contracts.offers.length >= 1, `offers ${g.state.contracts.offers.length}`);
  });
  await test('a captain fulfils a contract while offline', () => {
    const { g, c, time } = contractGame();
    const s = g.state;
    s.gold = 1e15;
    assert(g.hire('port', 'worker').ok, 'captain hired');
    assert(g.acceptContract(c.id).ok);
    s.inventory.bread = c.amount * 3;
    fastForward(s, time(), c.duration * 0.9);
    assert(s.stats.contracts === 1, 'completed offline');
  });
  await test('migration v4 -> v5 keeps the story position and adds contracts', () => {
    const v4: any = createNewState(1);
    delete v4.contracts; delete v4.ship.contract;
    v4.quests.mainIndex = 30; // old index of "reach stage 5"
    const s = normalize(migrate(v4, 4));
    assert(nextOld(s) === 'q_stage5', `index ${s.quests.mainIndex}`);
    assert(s.contracts && Array.isArray(s.contracts.offers) && s.contracts.active === null && s.contracts.streak === 0 && s.ship.contract === false);
  });

  console.log('Map');
  const roads = resolveRoads();
  const sample = (r: { pts: [number, number][] }) => new THREE.CatmullRomCurve3(r.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(400);
  const roadSamples = roads.map((r) => ({ r, pts: sample(r) }));
  const fpOf = (id: string) => FOOTPRINTS.find((f) => f.id === id)!;
  await test('no road runs through a building (only into the one it serves)', () => {
    for (const { r, pts } of roadSamples) for (const f of FOOTPRINTS) {
      if (r.into.includes(f.id)) continue;
      for (const p of pts) {
        const d = footprintDistance(f, p.x, p.z);
        assert(d >= r.w / 2, `road at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) cuts into ${f.id} (${(d - r.w / 2).toFixed(2)})`);
      }
    }
  });
  await test('every building is reached by a road', () => {
    for (const f of FOOTPRINTS) {
      let near = Infinity;
      for (const { r, pts } of roadSamples) {
        if (r.into.includes(f.id)) near = -1;
        for (const p of pts) near = Math.min(near, footprintDistance(f, p.x, p.z) - r.w / 2);
      }
      assert(near <= 4, `${f.id} has no road nearby (${near.toFixed(1)})`);
    }
    for (const id of ['truck_depot', 'market', 'farmhouse', 'orchard', 'apiary']) assert(roads.some((r) => r.into.includes(id)), `a road runs into ${id}`);
  });
  await test('every yard joins its road: a road runs in or a drive bridges the gap (v0.54, regions v0.55)', () => {
    const ds = drives();
    for (const b of BUILDINGS) {
      const gate = gateOf(b.id);
      const own = ds.filter((d) => d.id === b.id && !d.end);
      assert(own.length || roads.some((r) => r.into.includes(b.id)) || gate.spur < 0.3, `${b.id} is cut off from the road`);
      for (const d of own) {
        assert(d.len.every((l) => l > 0 && footprintDistance(fpOf(b.id), d.from[0] + d.dir[0] * l, d.from[1] + d.dir[1] * l) < 0), `${b.id}: the drive reaches the lot`);
        const line = roadSamples[d.road].pts;
        assert(Math.min(...line.map((p) => Math.hypot(p.x - d.from[0], p.z - d.from[1]))) < 0.4, `${b.id}: the drive starts on its road`);
        for (const f of FOOTPRINTS) if (f.id !== b.id) for (let s = 1.3; s <= d.len[3]; s += 0.3) for (const o of [-d.w / 2, 0, d.w / 2]) assert(footprintDistance(f, d.from[0] + d.dir[0] * s - d.dir[1] * o, d.from[1] + d.dir[1] * s + d.dir[0] * o) >= 0, `${b.id}: the drive cuts into ${f.id}`);
      }
    }
  });
  await test('every building stands on a lot that reaches its road and keeps off its neighbours (v0.56)', () => {
    for (const id of LOT_IDS) {
      const l = lotOf(id)!;
      assert(!!l, `${id} has a lot`);
      const { cx, cz, hx, hz } = l.f;
      assert(l.x0 <= cx - hx && l.x1 >= cx + hx && l.z0 <= cz - hz && l.z1 >= cz + hz, `${id}'s lot covers its building`);
      const touches = roadSamples.some(({ r, pts }) => pts.some((p) => lotDistance(l, p.x, p.z) < r.w / 2)) || drives().some((d) => d.id === id);
      assert(touches, `${id}'s lot reaches a road`);
    }
    for (const l of lots()) for (const o of lots()) {
      if (l === o) continue;
      for (const sx of [-0.9, 0, 0.9]) for (const sz of [-0.9, 0, 0.9]) {
        const [x, z] = toWorld(o.f, o.f.cx + o.f.hx * sx, o.f.cz + o.f.hz * sz);
        const both = footprintDistance(l.f, x, z) < 0; // the Ambar and the Depo share a corner
        assert(both || lotDistance(l, x, z) > -0.1, `${l.id}'s lot runs under ${o.id}`);
      }
    }
  });
  await test('street furniture keeps off roads, drives, gates and neighbours (v0.57)', () => {
    const spots = decorSpots([]);
    let n = 0;
    for (const [id, list] of spots) for (const s of list) {
      n++;
      const at = `${s.kind} at ${id} (${s.x.toFixed(1)}, ${s.z.toFixed(1)})`;
      for (const { r, pts } of roadSamples) for (const p of pts) assert(Math.hypot(p.x - s.x, p.z - s.z) > r.w / 2 + 0.35, `${at} stands on a road`);
      const g = gateOf(id);
      assert(Math.hypot(s.x - g.door[0], s.z - g.door[1]) > 1.9, `${at} blocks the gate`);
      for (const f of FOOTPRINTS) assert(f.id === id || footprintDistance(f, s.x, s.z) > -0.1 || footprintDistance(FOOTPRINTS.find((o) => o.id === id)!, s.x, s.z) < 0, `${at} stands in ${f.id}`);
    }
    assert(n > 200, `enough furniture (${n})`);
    for (const id of ['bakery', 'cannery', 'market']) assert(spots.get(id)!.some((s) => s.kind === 'flowers' || s.kind === 'blooms'), `${id} has flowers`);
  });
  await test('Çınarkent: roads lead from the city to every land, and nothing stands in its streets (v0.62)', () => {
  const roads = resolveRoads(), inRect = (id: string, [x, z]: number[]) => { const r = REGION_MAP[id].rect; return x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]; };
  const touch = (a: number, b: number) => [roads[a].pts[0], roads[a].pts.at(-1)!].some((p) => polyDist(roads[b].pts, p[0], p[1]) < 2);
  const seen = new Set([roads.findIndex((r) => r.pts.some((p) => inRect(CITY_REGION, p)))]);
  for (const a of seen) roads.forEach((_, b) => { if (!seen.has(b) && (touch(a, b) || touch(b, a))) seen.add(b); });
  for (const r of [HOME_REGION, ...LANDS.map((l) => l.id)]) assert([...seen].some((k) => roads[k].pts.some((p) => inRect(r, p))), `no road from the city to ${r}`);
  // the trucks' city trip and the story's drive
  const legs = [destLeg('warehouse', 'city', 0, 3, 0), storyLeg(3)].map((l) => l.flatMap((q) => q.pts));
  assert(inRect(CITY_REGION, legs[0].at(-1)!), 'the city trip ends in the city');
  assert(inRect(CITY_REGION, legs[1][0]) && Math.hypot(legs[1].at(-1)![0] - slotPoint(0, 3)[0], legs[1].at(-1)![1] - slotPoint(0, 3)[1]) < 0.01, 'the story drives from the city to the garage');
  const rects = [...CITY_BLOCKS.map((b, i) => ({ id: `block ${i} (${b.x}, ${b.z})`, r: [b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2] })), { id: 'hal', r: CITY_HAL as number[] }];
  const off = (r: number[], x: number, z: number) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
  rects.forEach((a, i) => {
    assert(inRect(CITY_REGION, a.r) && inRect(CITY_REGION, a.r.slice(2)), `${a.id} leaves the city`);
    for (const b of rects.slice(i + 1)) assert(a.r[2] <= b.r[0] || b.r[2] <= a.r[0] || a.r[3] <= b.r[1] || b.r[3] <= a.r[1], `${a.id} runs into ${b.id}`);
    for (let x = a.r[0]; x <= a.r[2] + 0.01; x += 0.5) for (let z = a.r[1]; z <= a.r[3] + 0.01; z += 0.5) {
      assert(nearestFootprint(x, z).d > 0.3, `${a.id} runs into ${nearestFootprint(x, z).f.id}`);
      for (const r of roads) assert(polyDist(r.pts, x, z) > r.w / 2 + 0.2, `${a.id} stands in a street at ${x}, ${z}`);
    }
  });
  WALKER_BLOCKS.forEach((l, i) => l.forEach(([x, z]) => {
    for (const a of rects) assert(off(a.r, x, z) > 0.2, `walkers of loop ${i} go through ${a.id}`);
    assert(nearestFootprint(x, z).d > 0.2, `walkers of loop ${i} go through ${nearestFootprint(x, z).f.id}`);
    for (const r of roads) assert(polyDist(r.pts, x, z) > r.w / 2, `walkers of loop ${i} are in a street at ${x}, ${z}`);
  }));
});
  await test('country lanes climb gently and stay dry (v0.55)', () => {
    for (const { r, pts } of roadSamples) {
      if (!r.land) continue;
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i], q = pts[i - 1], at = `(${p.x.toFixed(1)}, ${p.z.toFixed(1)})`;
        assert(Math.abs(terrainHeight(p.x, p.z) - terrainHeight(q.x, q.z)) / p.distanceTo(q) < 0.6, `lane too steep at ${at}`);
        assert(lakeEdge(p.x, p.z) > 0.1 && bayEdge(p.x, p.z) > 0.1 && paddyWet(p.x, p.z) < 0.6 && springsWet(p.x, p.z) < 0.5, `lane under water at ${at}`);
      }
    }
  });
  await test('buildings stay out of the river (waterside piers excepted)', () => {
    for (const b of BUILDINGS) {
      if (b.waterside) continue;
      const f = fpOf(b.id);
      for (let x = -60; x <= 70; x += 0.5) for (let z = -60; z <= 60; z += 0.5) {
        if (footprintDistance(f, x, z) > 0) continue;
        assert(Math.abs(x - riverX(z)) >= RIVER_HALF + 1, `${b.id} reaches the river at (${x}, ${z})`);
      }
    }
  });
  await test('only the bridge road crosses the river', () => {
    for (const { r, pts } of roadSamples) for (const p of pts) {
      const wet = Math.abs(p.x - riverX(p.z)) < RIVER_HALF + r.w / 2;
      assert(!wet || (r === roads[ROADS.indexOf(BRIDGE_ROAD)] && Math.abs(p.z - 20.55) < 1.2), `road in the river at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    }
  });
  // junctions: an end of one road lying on another road
  const junctions: { x: number; z: number; a: number; b: number }[] = [];
  roadSamples.forEach((A, a) => {
    for (const e of [A.pts[0], A.pts[A.pts.length - 1]]) roadSamples.forEach((B, b) => {
      if (a !== b && B.pts.some((q) => q.distanceTo(e) < 1.2)) junctions.push({ x: e.x, z: e.z, a, b });
    });
  });
  await test('roads only touch at junctions', () => {
    for (let a = 0; a < roadSamples.length; a++) for (let b = a + 1; b < roadSamples.length; b++) {
      const near = junctions.filter((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
      const lim = (roads[a].w + roads[b].w) / 2 + 0.4;
      for (const p of roadSamples[a].pts) {
        if (near.some((j) => Math.hypot(p.x - j.x, p.z - j.z) < 6)) continue;
        let d = Infinity;
        for (const q of roadSamples[b].pts) d = Math.min(d, p.distanceTo(q));
        assert(d >= lim, `roads ${a} and ${b} overlap at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      }
    }
  });
  await test('side roads join at a clear angle', () => {
    for (const j of junctions) {
      const A = roadSamples[j.a].pts, B = roadSamples[j.b].pts;
      const atStart = Math.hypot(A[0].x - j.x, A[0].z - j.z) < 0.01;
      const dirA = (atStart ? A[6].clone().sub(A[0]) : A[A.length - 7].clone().sub(A[A.length - 1])).normalize();
      let bi = 0; B.forEach((q, i) => { if (q.distanceTo(A[atStart ? 0 : A.length - 1]) < B[bi].distanceTo(A[atStart ? 0 : A.length - 1])) bi = i; });
      if (bi < 4 || bi > B.length - 5) continue; // end meets end: a continuation or a corner
      const dirB = B[bi + 3].clone().sub(B[bi - 3]).normalize();
      const angle = Math.acos(Math.min(1, Math.abs(dirA.dot(dirB)))) * 180 / Math.PI;
      assert(angle >= 40, `road ${j.a} meets road ${j.b} at ${angle.toFixed(0)}° near (${j.x.toFixed(1)}, ${j.z.toFixed(1)})`);
    }
  });

  console.log('Kahvaltı Vadisi (Stage 5)');
  const valleyGame = () => {
    const m = makeGame();
    const s = m.g.state;
    s.stage = 5; s.gold = 1e22; s.run.earned = 2e15;
    for (const id of ['mill', 'bakery', 'cow_barn', 'creamery', 'greenhouse', 'cannery', 'beet_field', 'sugar_mill', 'patisserie', 'apiary', 'olive_grove', 'oil_press', 'breakfast_house']) assert(m.g.build(id).ok, `build ${id}`);
    return m;
  };
  await test('valley unlocks at stage 5, in order, and the konak needs dairy and bakery', () => {
    const m = makeGame();
    const s = m.g.state;
    s.gold = 1e22; s.stage = 4;
    for (const id of ['cow_barn', 'greenhouse', 'cannery', 'beet_field', 'sugar_mill', 'patisserie']) assert(m.g.build(id).ok, id);
    assert(!m.g.build('apiary').ok, 'apiary needs stage 5');
    s.stage = 5;
    assert(!m.g.build('olive_grove').ok, 'grove needs the apiary');
    assert(m.g.build('apiary').ok && m.g.build('olive_grove').ok && m.g.build('oil_press').ok);
    assert(!m.g.build('breakfast_house').ok, 'konak needs the creamery and bakery');
    assert(m.g.build('creamery').ok && m.g.build('mill').ok && m.g.build('bakery').ok && m.g.build('breakfast_house').ok);
  });
  await test('konak turns honey, oil, cheese and bread into breakfast baskets', () => {
    const { g, advance } = valleyGame();
    const s = g.state;
    s.inventory.honey = 20; s.inventory.olive_oil = 10; s.inventory.cheese = 40; s.inventory.bread = 60;
    g.hire('breakfast_house', 'worker');
    // the konak's cart fetches the four inputs one source at a time before the first cycle
    advance(cycleTime(s, 'breakfast_house') + cartRound(s, 'breakfast_house') + 2, 0.25);
    assert((s.stats.produced_breakfast ?? 0) >= 1, 'baskets produced');
    assert(s.inventory.honey < 20 && s.inventory.olive_oil < 10 && s.inventory.cheese < 40 && s.inventory.bread < 60, 'all four inputs consumed');
  });
  await test('cart upgrades: engine shortens the round, wagon grows the load, supply rises', () => {
    const { g } = valleyGame();
    const s = g.state;
    s.gold = 1e30;
    const id = 'breakfast_house';
    const sup0 = cartSupply(s, id), round0 = cartRound(s, id), load0 = cartCapacity(s, id, 'bread');
    assert(sup0 < 0.6, `far konak cart falls behind (${sup0})`);
    assert(cartSupply(s, 'mill') === 1, 'mill next to its field keeps up');
    const n = nextCartUpgrade(s, id, 'speed')!;
    const gold = s.gold;
    assert(g.buyCartUpgrade(id, 'speed').ok && s.gold === gold - n.cost && s.buildings[id].cartUp.speed === 1);
    assert(cartRound(s, id) < round0 && cartSupply(s, id) > sup0, 'engine: shorter round, more supply');
    assert(g.buyCartUpgrade(id, 'cap').ok && cartCapacity(s, id, 'bread') > load0, 'wagon: bigger load');
    assert((s.stats.cartUpgrades ?? 0) === 2);
    for (let i = 0; i < 6; i++) { g.buyCartUpgrade(id, 'speed'); g.buyCartUpgrade(id, 'cap'); }
    assert((s.buildings[id].cartUp.speed as number) === 5 && s.buildings[id].cartUp.cap === 5 && !g.buyCartUpgrade(id, 'cap').ok, 'top tier');
    assert(cartSupply(s, id) === 1, 'fully upgraded konak cart keeps up');
    assert(!g.buyCartUpgrade('wheat_field', 'speed').ok, 'producers without inputs have no cart');
    s.gold = 0;
    assert(!g.buyCartUpgrade('mill', 'speed').ok, 'needs gold');
    // prestige resets the upgrades with the buildings
    s.run.earned = 1e14;
    assert(g.prestige().ok && (s.buildings[id].cartUp.speed as number) === 0);
  });
  await test('a slow cart really slows the building down', () => {
    const run = (up: boolean) => {
      const { g, advance } = valleyGame();
      const s = g.state;
      s.gold = 1e30;
      g.hire('breakfast_house', 'worker');
      if (up) for (let i = 0; i < 5; i++) { g.buyCartUpgrade('breakfast_house', 'speed'); g.buyCartUpgrade('breakfast_house', 'cap'); }
      s.buildings.warehouse.level = 60; s.buildings.silo.level = 60;
      const top = () => { s.inventory.honey = 300; s.inventory.olive_oil = 300; s.inventory.cheese = 300; s.inventory.bread = 300; s.inventory.breakfast = 0; };
      for (let i = 0; i < 60; i++) { top(); advance(10, 0.5); }
      return s.stats.produced_breakfast ?? 0;
    };
    const slow = run(false), fast = run(true);
    assert(fast > slow * 1.6, `upgraded cart feeds the konak far better (${slow} vs ${fast})`);
  });
  await test('building a consumer moves its inputs from "sell all" to "surplus"', () => {
    const m = makeGame();
    const s = m.g.state;
    s.gold = 1e22; s.stage = 5;
    for (const id of ['mill', 'bakery', 'cow_barn', 'creamery', 'greenhouse', 'cannery', 'beet_field', 'sugar_mill', 'patisserie', 'apiary', 'olive_grove', 'oil_press']) m.g.build(id);
    assert(s.sell.bread === 'all' && s.sell.cheese === 'all');
    assert(m.g.build('breakfast_house').ok);
    assert((s.sell.bread as string) === "surplus" && (s.sell.cheese as string) === "surplus", `${s.sell.bread} ${s.sell.cheese}`);
    s.inventory.bread = 5;
    assert(sellableAmount(s, 'bread') === 0, 'truck leaves the konak its bread');
  });
  await test('new Legacy perks: production speed and export price', () => {
    const { g } = valleyGame();
    const s = g.state;
    const ct = cycleTime(s, 'apiary');
    s.buildings.port.built = true;
    const now = g.now();
    const ex = exportPrice(s, 'breakfast', now);
    s.prestige.perks.lg_speed = 2; s.prestige.perks.lg_export = 1;
    assert(Math.abs(cycleTime(s, 'apiary') - ct / 1.2) < 1e-9, 'speed +20%');
    assert(Math.abs(exportPrice(s, 'breakfast', now) - ex * 1.15) < ex * 1e-9, 'export +15%');
  });
  await test('a time warp without automation fails without simulating or charging', () => {
    const { g } = makeGame();
    const s = g.state;
    s.gems = 1000;
    const before = JSON.stringify(s.buildings.wheat_field);
    const r = g.buyShopItem('warp_1h');
    assert(!r.ok && s.gems === 1000 && JSON.stringify(s.buildings.wheat_field) === before, 'nothing happened');
    // a hired field and captain but nothing to sell automatically: still refused, gems kept
    s.gold = 1e15; s.stage = 4; g.hire('wheat_field', 'worker'); g.build('port'); g.hire('port', 'worker');
    s.gems = 1000;
    assert(!g.buyShopItem('warp_1h').ok && s.gems === 1000, 'zero-revenue warp refused');
  });
  await test('prestige keeps sell choices but drops a contract\'s temporary export mode', () => {
    const { g } = makeGame();
    const s = g.state;
    s.sell.bread = 'none'; s.sell.cheese = 'export';
    s.contracts.active = { id: 'c', country: 'de', product: 'cheese', amount: 10, progress: 0, gold: 1, gems: 1, duration: 60, expiresAt: Infinity, prevMode: 'all' };
    s.run.earned = 1e14;
    assert(g.prestige().ok);
    assert(s.sell.bread === 'none' && (s.sell.cheese as string) === 'all', `${s.sell.bread} ${s.sell.cheese}`);
  });
  await test('migration v7 -> v8: story continues, sheaves rescale, new content filled', () => {
    const v7: any = createNewState(1);
    for (const id of ['apiary', 'olive_grove', 'oil_press', 'breakfast_house']) delete v7.buildings[id];
    for (const p of ['honey', 'olive', 'olive_oil', 'breakfast']) { delete v7.inventory[p]; delete v7.sell[p]; }
    v7.quests.mainIndex = 40; // finished the old story
    v7.prestige.tokens = 38_950; v7.prestige.spent = 400; // one 607 Tn run under the old formula
    const s = normalize(migrate(v7, 7));
    assert(nextOld(s) === 'q_apiary', `quest ${MAIN_QUESTS[s.quests.mainIndex]?.id}`);
    assert(s.prestige.tokens >= 195 && s.prestige.tokens <= 200, `tokens ${s.prestige.tokens}`);
    assert(s.prestige.spent <= s.prestige.tokens && s.prestige.spent === 2, `spent ${s.prestige.spent}`);
    const mid: any = createNewState(1);
    mid.quests.mainIndex = 32; // old "build the port" (after the old index-27 Legacy quest)
    assert(nextOld(normalize(migrate(mid, 7))) === 'q_port', 'quest after the moved Legacy quest shifts back');
    assert(s.buildings.breakfast_house && !s.buildings.breakfast_house.built && s.inventory.breakfast === 0 && s.sell.breakfast === 'all');
  });

  console.log('Economy pacing (greedy bot)');
  await test('bot reaches stages at reasonable times', () => {
    // Orders and contract offers use Math.random; a fixed seed keeps the pacing reproducible.
    let seed = 20261218;
    const realRandom = Math.random;
    Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try {
    const { g, advance } = makeGame();
    const s = g.state;
    const stageTimes: Record<number, number> = {};
    const builtAt: Record<string, number> = {};
    let t = 0;
    const tapEvery = 1; // an active player taps a lot early on
    for (; t < 8 * 3600 && s.stage < 5; t += tapEvery) {
      advance(tapEvery, 0.5);
      for (const id of Object.keys(s.buildings)) if (!s.buildings[id].worker) g.collect(id);
      if (!s.buildings.truck_depot.worker) for (const v of s.fleet) if (v.phase === 'idle') g.dispatchVehicle(v.id);
      if (s.buildings.rail_station.built && s.train.phase === 'idle' && !s.buildings.rail_station.worker && (platformTotal(s, 'rail_station') >= trainCapacity(s) * 0.6 || s.train.feeders.every((f) => f.phase === 'idle'))) g.dispatchTrain();
      for (const d of s.deliveries.list) g.sendDelivery(d.id);
      if (s.buildings.port.built && s.ship.phase === 'idle' && !s.buildings.port.worker && (platformTotal(s, 'port') >= shipCapacity(s) * 0.6 || s.ship.feeders.every((f) => f.phase === 'idle'))) g.dispatchShip();
      if (!s.contracts.active && s.contracts.offers.length) g.acceptContract(s.contracts.offers[0].id);
      if (t % 5 === 0) botSpend(g);
      if (!stageTimes[s.stage]) stageTimes[s.stage] = t;
      for (const id of ['sheep_farm', 'spinning_mill', 'textile', 'port', 'beet_field', 'sugar_mill', 'patisserie']) if (s.buildings[id].built && builtAt[id] === undefined) builtAt[id] = t;
    }
    const line = STAGES.map((st) => `S${st.id}:${stageTimes[st.id] !== undefined ? (stageTimes[st.id] / 60).toFixed(1) + 'dk' : '-'}`).join('  ');
    console.log(`    ${line}  | gold ${fmt(s.gold)} earned ${fmt(s.run.earned)}`);
    console.log('    levels: ' + BUILDINGS.filter((b) => s.buildings[b.id].built).map((b) => `${b.id}:${s.buildings[b.id].level}${s.buildings[b.id].worker ? 'W' : ''}`).join(' '));
    assert(stageTimes[2] !== undefined && stageTimes[2] > 5 * 60 && stageTimes[2] < 60 * 60, 'stage 2 between 5 and 60 min');
    assert(stageTimes[3] !== undefined && stageTimes[3] < 4 * 3600, 'stage 3 within 4h of active play');
    assert(s.buildings.greenhouse.built && s.buildings.cannery.built, 'stage 4 vegetable chain gets built');
    assert(s.buildings.beet_field.built && s.buildings.sugar_mill.built && s.buildings.patisserie.built, 'sugar chain gets built');
    assert(s.buildings.sheep_farm.built && s.buildings.spinning_mill.built && s.buildings.textile.built, 'wool chain gets built');
    assert(s.buildings.fishing_pier.built && s.buildings.smokehouse.built, 'fish chain gets built');
    assert(stageTimes[4] !== undefined && stageTimes[4] > 2 * 3600 && stageTimes[4] < 4.5 * 3600, 'stage 4 between 2 and 4.5 h');
    assert(stageTimes[5] === undefined, 'stage 5 still needs a prestige run');
    assert(s.buildings.port.built && (s.stats.voyages ?? 0) > 0, 'port gets built and ships sail');
    console.log('    built at: ' + Object.entries(builtAt).map(([k, v]) => `${k} ${(v / 3600).toFixed(1)}sa`).join(', '));
    console.log(`    DBG export ${fmt(s.stats.exportEarned ?? 0)} voyages ${s.stats.voyages ?? 0} rail ${fmt(s.stats.railEarned ?? 0)} trips ${s.stats.trainTrips ?? 0} exported ${fmt(s.stats.exported_total ?? 0)} portLv ${s.buildings.port.level} cap ${fmt(shipCapacity(s))}`);
    console.log(`    contracts fulfilled ${s.stats.contracts ?? 0}, streak ${s.contracts.streak}, contract gold ${fmt(s.stats.contractEarned ?? 0)}`);
    assert((s.stats.contracts ?? 0) > 0, 'bot fulfils export contracts');

    // ---- run 2: invest, buy Legacy perks, then play again until the Kahvaltı Vadisi is running
    const tokens = g.prestigeAvailable();
    assert(g.prestige().ok, 'bot can invest after run 1');
    for (let guard = 0; guard < 200; guard++) {
      const cheapest = LEGACY_PERKS.map((p) => ({ id: p.id, c: g.legacyCost(p.id) })).filter((x) => x.c !== undefined && x.c <= g.sheavesAvailable()).sort((a, b) => a.c! - b.c!)[0];
      if (!cheapest) break;
      g.buyLegacy(cheapest.id);
    }
    const st2: Record<number, number> = {};
    const built2: Record<string, number> = {};
    const VALLEY = ['apiary', 'olive_grove', 'oil_press', 'breakfast_house'];
    const REGIONAL_IDS = ['sunflower_field', 'seed_roastery', 'chestnut_grove', 'chestnut_confectioner', 'duck_farm', 'noodle_house', 'tea_garden', 'tea_factory'];
    let t2 = 0;
    for (; t2 < 8 * 3600 && !(s.buildings.breakfast_house.built && t2 > (built2.breakfast_house ?? 0) + 3600); t2 += tapEvery) {
      advance(tapEvery, 0.5);
      for (const id of Object.keys(s.buildings)) if (!s.buildings[id].worker) g.collect(id);
      if (!s.buildings.truck_depot.worker) for (const v of s.fleet) if (v.phase === 'idle') g.dispatchVehicle(v.id);
      if (s.buildings.rail_station.built && s.train.phase === 'idle' && !s.buildings.rail_station.worker && (platformTotal(s, 'rail_station') >= trainCapacity(s) * 0.6 || s.train.feeders.every((f) => f.phase === 'idle'))) g.dispatchTrain();
      for (const d of s.deliveries.list) g.sendDelivery(d.id);
      if (s.buildings.port.built && s.ship.phase === 'idle' && !s.buildings.port.worker && (platformTotal(s, 'port') >= shipCapacity(s) * 0.6 || s.ship.feeders.every((f) => f.phase === 'idle'))) g.dispatchShip();
      if (!s.contracts.active && s.contracts.offers.length) g.acceptContract(s.contracts.offers[0].id);
      if (t2 % 5 === 0) botSpend(g);
      if (!st2[s.stage]) st2[s.stage] = t2;
      for (const id of [...VALLEY, ...REGIONAL_IDS]) if (s.buildings[id]?.built && built2[id] === undefined) built2[id] = t2;
    }
    const breakfastShare = (s.stats.sold_breakfast ?? 0) * 1.3e9;
    console.log(`    run 2 (+${fmt(tokens)} sheaves): ` + STAGES.map((st) => `S${st.id}:${st2[st.id] !== undefined ? (st2[st.id] / 60).toFixed(1) + 'dk' : '-'}`).join('  ') + `  | earned ${fmt(s.run.earned)} in ${(t2 / 3600).toFixed(1)}sa`);
    console.log('    valley built at: ' + VALLEY.map((id) => `${id} ${built2[id] !== undefined ? (built2[id] / 3600).toFixed(2) + 'sa' : '-'}`).join(', ') + ` | baskets sold ${fmt(s.stats.sold_breakfast ?? 0)}`);
    console.log('    regional built at: ' + REGIONAL_IDS.map((id) => `${id} ${built2[id] !== undefined ? (built2[id] / 60).toFixed(0) + 'dk' : '-'}`).join(', '));
    console.log('    levels: ' + VALLEY.map((id) => `${id}:${s.buildings[id].level}${s.buildings[id].worker ? 'W' : ''}`).join(' '));
    void breakfastShare;
    assert(tokens >= 100 && tokens <= 400, `first 8 h run gives a few hundred sheaves (${tokens})`);
    assert(st2[5] !== undefined && st2[5] > 1.5 * 3600 && st2[5] < 6 * 3600, 'run 2 reaches stage 5 in 1.5-6 h');
    assert(VALLEY.every((id) => built2[id] !== undefined), 'run 2 builds the whole Kahvaltı Vadisi');
    assert((s.stats.sold_breakfast ?? 0) > 0, 'breakfast baskets get sold');
    assert(st2[6] === undefined, 'stage 6 is not reached in run 2');

    // ---- run 3 (v0.16): with the second run's sheaves, stage 6 and the bigger map open up
    const tokens2 = g.prestigeAvailable();
    assert(g.prestige().ok, 'bot can invest after run 2');
    for (let guard = 0; guard < 400; guard++) {
      const cheapest = LEGACY_PERKS.map((p) => ({ id: p.id, c: g.legacyCost(p.id) })).filter((x) => x.c !== undefined && x.c <= g.sheavesAvailable()).sort((a, b) => a.c! - b.c!)[0];
      if (!cheapest) break;
      g.buyLegacy(cheapest.id);
    }
    let t3 = 0, st6: number | undefined, maxGold6 = 0;
    for (; t3 < 6 * 3600 && (st6 === undefined || t3 < st6 + 3600); t3 += tapEvery) {
      advance(tapEvery, 0.5);
      for (const id of Object.keys(s.buildings)) if (!s.buildings[id].worker) g.collect(id);
      if (!s.buildings.truck_depot.worker) for (const v of s.fleet) if (v.phase === 'idle') g.dispatchVehicle(v.id);
      if (s.buildings.port.built && s.ship.phase === 'idle' && !s.buildings.port.worker && (platformTotal(s, 'port') >= shipCapacity(s) * 0.6 || s.ship.feeders.every((f) => f.phase === 'idle'))) g.dispatchShip();
      if (t3 % 5 === 0) botSpend(g);
      if (s.stage >= 6 && st6 === undefined) st6 = t3;
      if (st6 !== undefined) maxGold6 = Math.max(maxGold6, s.gold);
    }
    console.log(`    run 3 (+${fmt(tokens2)} sheaves): S6 ${st6 !== undefined ? (st6 / 3600).toFixed(2) + 'sa' : '-'} | earned ${fmt(s.run.earned)} | regions ${s.regions.length} | max gold at S6 ${fmt(maxGold6)} income ${fmt(g.incomePerSecond())}/s`);
    assert(st6 !== undefined && st6 < 5 * 3600, 'run 3 reaches stage 6 within 5 h');
    assert(s.regions.length > 4, 'run 3 buys land beyond the first ring');
    } finally { Math.random = realRandom; }
  });

  console.log('Audio');
  const MOODS: Mood[] = ['day', 'night', 'rain'];
  await test('composer is deterministic and every pitched note is in key', () => {
    for (const mood of MOODS) for (let bar = 0; bar < 48; bar++) {
      const a = composeBar(bar, mood, 5, 42), b = composeBar(bar, mood, 5, 42);
      assert(JSON.stringify(a) === JSON.stringify(b), 'same seed, same bar');
      for (const e of a) {
        if (e.voice !== 'kick' && e.voice !== 'shaker') assert(inKey(e.midi), `${mood} bar ${bar}: ${e.voice} ${e.midi} out of key`);
        assert(e.beat >= 0 && e.beat < BEATS_PER_BAR && e.dur > 0, `${mood} bar ${bar}: note inside the bar`);
        assert(e.vel > 0 && e.vel <= 1, 'velocity 0..1');
      }
    }
  });
  await test('melody lands on chord tones on strong beats', () => {
    for (const mood of MOODS) for (let bar = 0; bar < 64; bar++) {
      const tones = triad(chordOf(bar, mood, 9)).map((s) => s % 12);
      for (const e of composeBar(bar, mood, 5, 9)) {
        if ((e.voice === 'lead' || e.voice === 'bell') && e.beat % 2 === 0) assert(tones.includes((((e.midi - TONIC) % 12) + 12) % 12), `${mood} bar ${bar} beat ${e.beat}`);
      }
    }
  });
  console.log('Motion');
  // v0.37: a bare skeleton with the proportions of the game's people
  const makeBones = () => {
    const g = new THREE.Group();
    const bone = (parent: THREE.Object3D, x: number, y: number) => { const o = new THREE.Object3D(); o.position.set(x, y, 0); parent.add(o); return o; };
    const hips = bone(g, 0, HIP), torso = bone(hips, 0, 0), head = bone(torso, 0, 0.52);
    const legs = [-0.1, 0.1].map((x) => bone(hips, x, 0)), knees = legs.map((l) => bone(l, 0, -THIGH));
    const arms = [-0.25, 0.25].map((x) => bone(torso, x, 0.41)), elbows = arms.map((l) => bone(l, 0, -UPPER_ARM));
    g.userData = figureData({ hips, torso, head, legs, knees, arms, elbows });
    setGait(g, 1, 0.05, 0);
    return g;
  };
  const feet = (g: THREE.Group) => { g.updateMatrixWorld(true); return (g.userData as FigureData).knees.map((k) => k.localToWorld(new THREE.Vector3(0, THIGH - HIP, 0))); };
  await test('walking and working people keep a foot on the ground', () => {
    const g = makeBones();
    const jobs: Job[] = ['lever', 'stir', 'knead', 'hammer', 'hoe', 'rake', 'pick', 'gather', 'feed', 'check', 'look', 'shop', 'knit', 'fish', 'pole', 'carry'];
    const low = () => Math.min(...feet(g).map((f) => f.y));
    for (let k = 0; k < 60; k++) { poseWalk(g, k * 0.21); assert(Math.abs(low()) < 1e-6, `walk ${k}: ${low()}`); }
    for (const j of jobs) for (let k = 0; k < 40; k++) { poseWork(g, k * 0.23, j); assert(low() > -1e-6 && low() < 0.05, `${j} ${k}: ${low()}`); }
    for (let k = 0; k < 80; k++) { poseIdle(g, k * 0.4); assert(low() > -1e-6 && low() < 0.05, `idle ${k}`); }
  });
  await test('a step is as long as the distance walked in it', () => {
    const g = makeBones();
    const settle = (ph: number) => { for (let i = 0; i < 80; i++) poseWalk(g, ph); return feet(g); };
    // from one widest stride to the next the body travels as far as the feet are apart
    const f = settle(Math.PI / 2), stride = Math.abs(f[0].z - f[1].z), travelled = Math.PI / walkPhase(g, 1);
    assert(Math.abs(stride - travelled) < 0.12, `${stride} vs ${travelled}`);
  });
  await test('patrolling workers reach their stops and turn to their work', () => {
    const g = makeBones(), pts = [new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(3, 0.5, 0)];
    const step = patrol(g, pts, 1, 2, Math.PI);
    let far = false, faced = false;
    for (let i = 0; i < 1200; i++) {
      step(i / 30, 1 / 30, true);
      assert(g.position.x > -0.1 && g.position.x < 3.1 && Math.abs(g.position.z) < 0.35, 'stays on its path');
      if (g.position.distanceTo(pts[1]) < 0.1) { far = true; if (Math.cos(g.rotation.y) < -0.99) faced = true; }
    }
    assert(far && faced);
  });
  await test('doors open when goods leave, then shut and rest', () => {
    const d = new DoorTimer(0);
    let p = 0, opened = 0, was = 0, longest = 0, run = 0;
    // a very fast workshop: a cycle every half second for a minute
    for (let i = 0; i < 1200; i++) {
      p = (p + 0.1) % 1;
      const o = d.update(0.05, 'working', p, false);
      assert(o >= 0 && o <= 1, 'openness stays in range');
      if (o > 0 && was === 0) opened++;
      run = o > 0 ? run + 0.05 : 0; longest = Math.max(longest, run);
      was = o;
    }
    assert(opened >= 5 && opened <= Math.ceil(60 / DOOR_REST) + 1, `doors do not flap (${opened} openings a minute)`);
    assert(longest < DOOR_HOLD + 2, 'the door shuts again');
    for (let i = 0; i < 200; i++) d.update(0.05, 'idle', 0, false);
    assert(d.open < 1e-9, 'an idle building keeps its door shut');
    d.call();
    for (let i = 0; i < 20; i++) d.update(0.05, 'idle', 0, false);
    assert(d.open > 0.99, 'collecting opens the door at once');
  });
  await test('gear teeth meet gaps at the point of contact', () => {
    for (const [m, n, dir, a] of [[16, 9, 0.85, 0], [9, 12, 0.1, 1.3], [13, 9, 1.2, -2.4]]) {
      const b = meshAngle(a, m, n, dir);
      // phase of the tooth pattern where the gears touch: 0 = tooth, 0.5 = gap
      const phase = (ang: number, teeth: number, at: number) => { const x = ((at - ang) * teeth) / (Math.PI * 2); return x - Math.floor(x); };
      const sum = phase(a, m, dir) + phase(b, n, dir + Math.PI);
      assert(Math.abs(((sum % 1) + 1) % 1 - 0.5) < 1e-6, `teeth clash (${sum})`);
      assert((meshAngle(a + 0.1, m, n, dir) - b) < 0, 'neighbours turn opposite ways');
    }
  });
  await test('machines run up and wind down; vehicles turn instead of flipping', () => {
    const fx = new Machinery(new THREE.Group());
    const info = { status: 'working', progress: 0.2, fill: 0 } as Parameters<Machinery['update']>[2];
    fx.update(0, 0.1, info);
    assert(fx.power > 0 && fx.power < 0.5, 'no jump to full speed');
    for (let i = 0; i < 60; i++) fx.update(0, 0.1, info);
    assert(fx.power > 0.98, 'reaches full speed');
    const c = fx.clock;
    fx.update(0, 0.1, { ...info, status: 'idle' });
    assert(fx.clock > c && fx.power > 0.5, 'runs on after the work stops');
    for (let i = 0; i < 200; i++) fx.update(0, 0.1, { ...info, status: 'idle' });
    assert(fx.power === 0, 'comes to rest');
    const o = new THREE.Object3D();
    turnTo(o, Math.PI, 0.1);
    assert(o.rotation.y > 0 && o.rotation.y < 0.5, 'turns gradually');
    for (let i = 0; i < 40; i++) turnTo(o, Math.PI, 0.1);
    assert(Math.abs(o.rotation.y - Math.PI) < 1e-6, 'arrives');
  });
  await test('map of Türkiye: every place is on its own ground, with its landmark and room for its name', () => {
    const at = REGIONS.map((r) => ({ r, p: project(...r.geo) }));
    for (const { r, p: [u, v] } of at) {
      assert(inShare(r, u, v), `${r.id} stands in its own share of the country`);
      assert(r.where.length > 3 && r.description.length > 20, `${r.id} says where it is`);
      const list = sceneryOf(r), svg = landSvg(() => 'owned', () => true);
      assert(list.length >= 2, `${r.id} has a landmark`);
      for (const p of list) assert(svg.includes(`<g id="mg-${p.id}">`), `${r.id}: no picture called ${p.id}`);
      const pin = pinAt(r);
      assert(pin.left > 4 && pin.left < 96 && pin.top > 5 && pin.top < 96, `${r.id}: pin on the picture`);
      for (const o of at) if (o.r !== r) assert(Math.abs(o.p[0] - u) > 30 || Math.abs(o.p[1] - v) > 34, `${r.id} and ${o.r.id} are too close for their names`);
    }
    // the outline is the real one: cities on land, seas and neighbours outside
    for (const [name, lon, lat] of [['Ankara', 32.85, 39.93], ['İzmir', 27.3, 38.4], ['Edirne', 26.6, 41.67], ['Hatay', 36.2, 36.3], ['Kars', 43.1, 40.6], ['Sinop', 35.1, 41.9]] as const) assert(onLand(...project(lon, lat)), `${name} is on land`);
    for (const [name, lon, lat] of [['Marmara', 28.1, 40.7], ['Karadeniz', 36, 42.3], ['Akdeniz', 31, 36], ['Atina', 23.7, 38], ['Halep', 37.2, 36.2]] as const) assert(!onLand(...project(lon, lat)), `${name} is not`);
  });
  await test('İstanbul: the bridge crosses open water and meets both shores', () => {
    const at = straitAt, mid = at(BOSPHORUS.s, 0);
    assert(straitEdge(...mid) < -6 && terrainHeight(...mid) < -1, 'water under the middle of the bridge');
    for (const t of [-1, 1]) { const p = at(BOSPHORUS.s, t * (BOSPHORUS.half + 0.5)); assert(Math.abs(terrainHeight(...p) - BOSPHORUS.land) < 0.7, `shore ${t} is level with the deck (${terrainHeight(...p).toFixed(2)})`); }
    const lane = ROADS.map((r) => Math.min(...r.pts.map(([x, z]) => Math.hypot(x - at(BOSPHORUS.s, BOSPHORUS.half)[0], z - at(BOSPHORUS.s, BOSPHORUS.half)[1]))));
    assert(Math.min(...lane) < 3.5, `the road ends at the bridge (${Math.min(...lane).toFixed(1)} m)`);
  });
  await test('landmarks of Türkiye: on their own land, clear of roads and buildings', () => {
    for (const [name, s] of Object.entries(SITES)) {
      const r = REGIONS.find((q) => q.scenery === s.land)!;
      assert(s.x > r.rect[0] && s.x < r.rect[2] && s.z > r.rect[1] && s.z < r.rect[3], `${name} is in ${r.name}`);
      const road = Math.min(...ROADS.map((d) => distToPolyline(s.x, s.z, d.pts)));
      assert(road > Math.min(s.r, 9) * 0.8, `${name} is ${road.toFixed(1)} m from a road`);
      assert(Math.abs(s.x - RAIL_X) > s.r + 2, `${name} stands on the railway`);
      const b = BUILDINGS.find((d) => Math.hypot(d.position[0] - s.x, d.position[1] - s.z) < s.r);
      assert(!b, `${name} stands on ${b?.id}`);
    }
  });
  await test('painted map: land states, first pick and pictures agree', () => {
    const { g } = makeGame();
    assert(landState(g, REGIONS.find((r) => r.id === 'plains')!) === 'locked', 'plains wait for stage 2');
    assert(nextLand(g) === 'plains', 'opens on the first land to come');
    g.state.stage = 6; g.state.regions = ['plains'];
    assert(landState(g, REGIONS.find((r) => r.id === 'canyon')!) === 'locked', 'canyon needs both neighbours');
    assert(landState(g, REGIONS.find((r) => r.id === 'coast')!) === 'open', 'coast is for sale');
    assert(nextLand(g) === 'forest', 'cheapest land for sale');
    const st = (id: string) => landState(g, REGIONS.find((r) => r.id === id)!);
    for (const svg of [landSvg(st, () => true), liveSvg(st, () => true)]) {
      assert(!/NaN|undefined/.test(svg), 'clean markup');
      assert((svg.match(/<g[ >]/g) ?? []).length === (svg.match(/<\/g>/g) ?? []).length, 'groups are closed');
    }
    g.state.regions = LANDS.map((r) => r.id);
    assert(nextLand(g) === 'home', 'nothing left to buy');
  });
  await test('trees: every species is sound, light enough and stays inside its size', () => {
    const kinds: [string, THREE.BufferGeometry, number, number, number, number][] = [ // name, geometry, radius, lowest, highest, most triangles
      ['crown', crownGeometry(1.75, 1, 3), 2.3, -2.3, 2.3, 1300], ['bush', crownGeometry(0.85, 0.85, 5), 1.3, -1.2, 1.2, 420],
      ['pine', pineGeometry(1.7, 4.4, 1.1), 2, 0.7, 5.51, 260], ['snowy pine', pineGeometry(1.45, 4.1, 0.7, false, true), 1.8, 0.3, 4.81, 260],
      ['cypress', cypressGeometry(0.85, 6.4, 0.3), 1.2, 0, 7.6, 320], ['willow', willowGeometry(1.9, 3.3), 2.6, 0.2, 5.8, 1600],
      ['fern', fernGeometry(0.75, 0.5), 1, 0, 0.7, 40], ['trunk', trunkGeometry(0.17, 0.27, 1.9, 3, 0.75), 1.1, 0, 2.6, 130], ['birch trunk', birchTrunkGeometry(0.15, 4.4), 0.4, 0, 4.41, 170],
    ];
    for (const [name, g, r, lo, hi, most] of kinds) {
      const p = g.getAttribute('position'), n = g.getAttribute('normal');
      const tris = (g.index ? g.index.count : p.count) / 3;
      assert(tris <= most, `${name}: ${tris} triangles`);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        assert(Number.isFinite(x + y + z), `${name}: broken vertex`);
        assert(Math.hypot(x, z) <= r && y >= lo && y <= hi, `${name}: reaches ${Math.hypot(x, z).toFixed(2)} wide at ${y.toFixed(2)}`);
        assert(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 0.15, `${name}: normal length`);
      }
    }
  });
  await test('lamplight: windows shine outwards, bulbs all round, and vehicles carry headlights', () => {
    const pane = new THREE.BoxGeometry(1.2, 1, 0.06); pane.translate(3, 1.5, 2);
    const w = meshGlows(pane, false);
    assert(w.length === 2 && w.some((l) => l.z > 2.5) && w.some((l) => l.z < 1.5), `a pane shines from both faces, not its edges: ${JSON.stringify(w)}`);
    assert(w.every((l) => Math.abs(l.x - 3) < 0.05 && Math.abs(l.y - 1.5) < 0.05 && l.c.r > l.c.b * 3), 'window light is warm and at the window');
    const bulb = new THREE.SphereGeometry(0.18, 8, 6); bulb.translate(0.1, 2.75, 0.1);
    const b = meshGlows(bulb, true);
    assert(b.length === 1 && Math.abs(b[0].y - 2.75) < 0.05 && b[0].r > 3, `one bulb, one light: ${b.length}`);
    // the makers replace userData at the end, which once lost the headlights
    for (const [name, o] of [['truck', makeTruck(0)], ['cart', makeCart(PAL.red)], ['train', makeTrain(3).group], ['ship', makeShip(0).group]] as const) {
      const beam = (o.userData as { beam?: { reach: number } }).beam;
      assert(!!beam && beam.reach > 4, `${name} has no headlights`);
    }
  });
  await test('water: every spoke of a lake or bay ends at the real shore', () => {
    for (const [name, e, y] of [['lake', LAKE, -0.44], ['bay', BAY, -0.45], ['falls pool', { x: FALLS_POOL.x, z: FALLS_POOL.z, rx: FALLS_POOL.r, rz: FALLS_POOL.r }, -0.45]] as const) {
      const g = stillWaterGeometry(e, y, { heightAt: terrainHeight });
      const p = g.getAttribute('position'), s = g.getAttribute('aShore'), n = g.getAttribute('normal');
      let onLand = 0, dry = 0, edge = 0;
      for (let i = 0; i < p.count; i++) {
        assert(Number.isFinite(p.getX(i) + p.getZ(i) + s.getX(i)), `${name}: broken vertex`);
        assert(n.getY(i) > 0.99, `${name}: surface faces down`);
        const h = terrainHeight(p.getX(i), p.getZ(i));
        if (s.getX(i) > 0.3 && s.getX(i) < 0.5) { edge++; if (h > y) dry++; }
        if (s.getX(i) > 1 && h > y) onLand++;
      }
      assert(edge >= 90 && dry <= edge * 0.03, `${name}: ${dry} of ${edge} points just inside the shore are dry`);
      assert(onLand === 0, `${name}: ${onLand} water points on land`);
      assert(g.index!.count / 3 < 4000, `${name}: ${g.index!.count / 3} triangles`);
    }
  });
  await test('ground: every kind of land is made of the right stuff', () => {
    const at = (x: number, z: number) => { const h = terrainHeight(x, z), e = 1; return groundAt(x, z, h, Math.hypot(terrainHeight(x + e, z) - terrainHeight(x - e, z), terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e)); };
    const farm = at(-6, 24);
    assert(farm.amount < 0.2, `the farm is meadow (${farm.amount.toFixed(2)} bare)`);
    const pit = at(QUARRY_PIT.x + 6, QUARRY_PIT.z);
    assert(pit.amount > 0.8 && pit.rock > 0.8, 'the quarry is stone');
    const beach = at(BAY.x - BAY.rx * 1.1, BAY.z);
    assert(beach.amount > 0.7 && beach.sand > 0.7, 'the bay has a beach');
    const top = at(PEAK.x + 1, PEAK.z + 1);
    assert(top.amount > 0.5 && top.snow > 0.4, `snow on the summit (${top.snow.toFixed(2)})`);
    for (let x = -240; x < 240; x += 13) for (let z = -240; z < 240; z += 13) {
      const g = at(x, z), sum = g.rock + g.sand + g.snow;
      assert(g.amount >= 0 && g.amount <= 1.0001 && sum >= 0 && sum <= 1.0001, `sane mix at ${x},${z}`);
      assert([g.grass.r, g.grass.g, g.grass.b, g.bare.r, g.bare.g, g.bare.b].every((v) => v >= 0 && v <= 1), `sane colours at ${x},${z}`);
    }
  });
  await test('ground: pools and paddies lie on flat steps, clear of buildings and water', () => {
    let pools = 0, fields = 0;
    const flat = (x: number, z: number) => Math.max(...[[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].map(([a, b]) => Math.abs(terrainHeight(x + a, z + b) - terrainHeight(x, z)))) < 0.15;
    for (let x = -50; x < 70; x += 1.7) {
      for (let z = -184; z < -122; z += 1.7) {
        const f = springsStep(x, z) % 1;
        if (springsWet(x, z) < 0.95 || f < 0.2 || f > 0.7) continue;
        pools++; assert(flat(x, z), `pool on a slope at ${x.toFixed(1)},${z.toFixed(1)}`);
        assert(nearestFootprint(x, z).d > 1, 'pool under a building');
      }
      for (let z = 124; z < 180; z += 1.7) if (paddyPlot(x, z)) {
        fields++; assert(nearestFootprint(x, z).d > 1 && Math.abs(x - riverX(z)) > 6, 'paddy in the way');
        if (paddyWet(x, z) > 0.98) assert(flat(x, z), `paddy on a slope at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
    }
    assert(pools > 100 && fields > 300, `enough water (${pools}, ${fields})`);
  });
  await test('front wheels steer into the bend and wagons follow the tractor', () => {
    assert(steerAngle(0, 0.1, 1.2) === 0);
    assert(steerAngle(0.3, 0, 1.2) === 0);
    assert(steerAngle(0.02, 0.1, 1.2) > 0 && steerAngle(-0.02, 0.1, 1.2) < 0);
    let tow = 0;
    for (let i = 0; i < 100; i++) { const was = tow; tow = trail(tow, 0.8, 0.05, 1.3); assert(tow >= was && tow <= 0.8); }
    assert(tow > 0.75);
    assert(trail(0.4, 0.8, 0, 1.3) === 0.4);
    assert(Math.abs(trail(0, 3, 0, 1.3) - 3) <= 0.9 + 1e-9, 'never folds past the drawbar');
  });
  console.log('Music');
  await test('each phrase plays its progression twice', () => {
    for (let p = 0; p < 8; p++) for (let i = 0; i < 4; i++) assert(chordOf(p * 8 + i, 'day', 3) === chordOf(p * 8 + i + 4, 'day', 3), 'second half repeats the progression');
  });
  await test('layers grow with the stage; night is calm', () => {
    const count = (mood: Mood, lvl: number, voice: string) => { let n = 0; for (let b = 0; b < 24; b++) n += composeBar(b, mood, lvl, 5).filter((e) => e.voice === voice).length; return n; };
    assert(count('day', 1, 'arp') === 0 && count('day', 2, 'arp') > 0, 'arpeggio joins at stage 2');
    assert(count('day', 2, 'kick') === 0 && count('day', 3, 'kick') > 0, 'drums join at stage 3');
    assert(count('day', 4, 'lead') > count('day', 3, 'lead'), 'fuller melody at stage 4');
    assert(count('night', 5, 'kick') + count('night', 5, 'shaker') + count('night', 5, 'arp') === 0, 'no drums or arpeggio at night');
    assert(count('rain', 5, 'kick') === 0, 'no drums in the rain');
    assert(count('night', 5, 'bell') > 0 && count('night', 5, 'lead') === 0, 'night melody is played on bells');
    assert(tempo('night') < tempo('rain') && tempo('rain') < tempo('day'), 'night is slowest');
    // the melody rests every third phrase
    const leads = (p: number) => { let n = 0; for (let b = p * 8; b < p * 8 + 8; b++) n += composeBar(b, 'day', 5, 5).filter((e) => e.voice === 'lead').length; return n; };
    assert(leads(2) === 0 && leads(0) > 0 && leads(1) > 0, 'melody rests on phrase 3');
  });
  await test('mood follows night and rain', () => {
    assert(moodFor(0, 0) === 'day' && moodFor(0.9, 0) === 'night' && moodFor(0.1, 0.8) === 'rain' && moodFor(0.9, 0.9) === 'night', 'mood mapping');
  });
  await test('ambience follows the camera, time of day and weather', () => {
    const cows: AmbienceSource[] = [{ kind: 'cow', x: -27, z: 23 }, { kind: 'bee', x: 18, z: -47.5 }];
    const L = (o: Partial<Parameters<typeof ambienceMix>[0]>) => ({ x: 0, z: 0, distance: 40, night: 0, rain: 0, ...o });
    const day = ambienceMix(L({}), cows), night = ambienceMix(L({ night: 1 }), cows), wet = ambienceMix(L({ rain: 1 }), cows);
    assert(day.birds > 0.3 && night.birds === 0 && wet.birds === 0, 'birds sing on dry days only');
    assert(day.crickets === 0 && night.crickets > 0.3, 'crickets at night');
    const byRiver = ambienceMix(L({ x: 31, z: 0 }), []), far = ambienceMix(L({ x: -30, z: 0 }), []);
    assert(byRiver.river > 0.5 && far.river === 0, `river near the water (${byRiver.river.toFixed(2)} vs ${far.river.toFixed(2)})`);
    const nearCow = ambienceMix(L({ x: -26, z: 22, distance: 20 }), cows), farCow = ambienceMix(L({ x: 40, z: -10, distance: 20 }), cows);
    assert(nearCow.critters.cow > 0.5 && farCow.critters.cow === 0 && nearCow.nearest.cow === cows[0], 'cows are heard next to the barn only');
    const winter = ambienceMix(L({ cold: 1 }), cows);
    assert(winter.birds < day.birds && winter.wind > day.wind && ambienceMix(L({ night: 1, cold: 1 }), cows).crickets === 0, 'winter is quiet and windy');
    assert(ambienceMix(L({ x: 18, z: -47, night: 1 }), cows).critters.bee === 0, 'bees sleep at night');
    assert(ambienceMix(L({ distance: 110 }), []).wind > ambienceMix(L({ distance: 15 }), []).wind, 'more wind when zoomed out');
    for (const m of [day, night, wet, byRiver, nearCow]) for (const v of [m.wind, m.river, m.birds, m.crickets, ...Object.values(m.critters)]) assert(v >= 0 && v <= 1, 'levels 0..1');
  });
  await test('the loading screen greets a returning player with the real stage and season', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const src = html.slice(html.indexOf('/*guess*/'), html.indexOf('/*/guess*/'));
    const guess = new Function(src + '; return farmGuess;')() as (raw: string | null, now: number) => { known: boolean; stage: number; season: string; hello: string; sub: string };
    assert(html.includes(`localStorage.getItem('${CONFIG.saveKey}')`), 'save key');
    const saves = new SaveManager(new MemoryStorageAdapter()), now = 1e12;
    for (const st of STAGES) for (let k = 0; k < 5; k++) {
      const state = createNewState();
      state.stage = st.id; state.level = 9; state.stats.playSeconds = CONFIG.seasons.seconds * k + 5;
      const g = guess(saves.serialize(state, now), now + 3 * 3600_000 + 5000), real = seasonAt(state.stats.playSeconds).season;
      assert(g.known && g.stage === st.id && g.hello === st.name && g.season === real.id, `stage ${st.id}, season ${k}: ${JSON.stringify(g)}`);
      assert(g.sub === `Seviye 9, mevsim ${real.name.toLocaleLowerCase('tr')}. 3 saat önce buradaydın`, g.sub);
    }
    const off = createNewState(); off.settings.seasons = false;
    assert(guess(saves.serialize(off, now), now).season === 'summer', 'seasons switched off');
    for (const bad of [null, '', '{', '{}', '{"data":null}']) assert(!guess(bad, now).known, 'unreadable save: ' + bad);
  });
  await test('farm name: cleaned, saved, kept through prestige, shown while loading', async () => {
    assert(cleanFarmName('  Ayşe\'nin\n  Çiftliği ') === "Ayşe'nin Çiftliği", 'one line');
    assert(cleanFarmName('<img src=x onerror="a()">').search(/[<>"&]/) < 0 && cleanFarmName(7) === '' && cleanFarmName(' \u200b ') === '', 'no markup, no blanks');
    assert([...cleanFarmName('ğ'.repeat(60))].length === CONFIG.farmNameMax, 'length limit');
    assert(FARM_NAMES.every((n) => cleanFarmName(n) === n) && suggestFarmName(FARM_NAMES[0], () => 0) !== FARM_NAMES[0], 'suggestions fit');
    const { g } = makeGame(), s = g.state;
    assert(s.farmName === '' && !g.renameFarm('   ').ok && g.renameFarm('Turna Çiftliği').ok, 'rename');
    s.run.earned = 1e15;
    assert(g.prestige().ok && g.state.farmName === 'Turna Çiftliği', 'survives prestige');
    const saves = new SaveManager(new MemoryStorageAdapter()), raw = saves.serialize(g.state, 1e12);
    assert(saves.parse(raw)!.farmName === 'Turna Çiftliği', 'saved');
    const old: any = JSON.parse(JSON.stringify(createNewState(1))); delete old.farmName;
    assert(normalize(old).farmName === '', 'older saves have no name yet');
    old.farmName = '<b>x</b>'; assert(!normalize(old).farmName.includes('<'), 'imported saves are cleaned');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const guess = new Function(html.slice(html.indexOf('/*guess*/'), html.indexOf('/*/guess*/')) + '; return farmGuess;')() as (raw: string, now: number) => { hello: string; sub: string };
    const hi = guess(raw, 1e12); assert(hi.hello === 'Turna Çiftliği' && hi.sub.startsWith(`${STAGES[g.state.stage - 1].name}, seviye`), JSON.stringify(hi));
  });
  await test('seasons follow play time and flow into each other without a jump', () => {
    const L = CONFIG.seasons.seconds;
    assert([0, L, 2 * L, 3 * L, 4 * L].map((t) => seasonAt(t).season.id).join() === 'spring,summer,autumn,winter,spring', 'order');
    assert(seasonAt(L * 1.25).left === L * 0.75 && seasonAt(L * 1.25).next.id === 'autumn' && seasonAt(NaN).season.id === 'spring', 'time left');
    let prev = seasonLook(0);
    assert(prev.spring === 1 && prev.snow === 0 && prev.autumn === 0, 'a new farm starts in bloom, not in snow');
    for (let t = 1; t < L * 9; t++) {
      const l = seasonLook(t);
      for (const k of ['spring', 'autumn', 'snow', 'cold', 'melt'] as const) assert(l[k] >= 0 && l[k] <= 1 && Math.abs(l[k] - prev[k]) < 0.12, `${k} jumps at ${t}`);
      prev = l;
    }
    assert(seasonLook(L * 3.5).snow === 1 && seasonLook(L * 1.5).autumn === 0 && seasonLook(L * 2.5).autumn === 1 && seasonLook(L * 4.5).snow === 0, 'mid-season looks');
    const s = createNewState(); s.stats.playSeconds = L * 3.5;
    const said = new Set(Array.from({ length: 60 }, (_, i) => villagerLine(s, { style: 'kid', at: null, rain: 1, night: 0, tap: false, rand: () => i / 60 }).text));
    assert([...said].some((x) => x.includes('kar yağıyor')) && ![...said].some((x) => x.includes('şemsiyesiz')), 'villagers talk about snow in winter');
  });
  await test('ground soaks in a shower and dries slowly after it', () => {
    const run = (wet: number, rain: number, night: number, seconds: number) => { for (let i = 0; i < seconds * 10; i++) wet = wetStep(wet, rain, night, 0.1); return wet; };
    assert(run(0, 1, 0, 5) > 0.2 && run(0, 1, 0, 5) < 0.6 && run(0, 1, 0, 20) === 1, 'soaks in some seconds');
    assert(run(0, 0.6, 0, 60) <= 0.6, 'a drizzle does not flood');
    assert(run(1, 0, 0, 30) > 0.4 && run(1, 0, 0, 80) === 0, 'puddles outlast the rain, then dry');
    assert(run(1, 0, 1, 80) > 0.2, 'slower at night');
  });
  await test('building voices: near working machines, a few at a time, softer at night', () => {
    for (const b of BUILDINGS) assert(VOICE_OF[b.id], `${b.id} has a voice`);
    const at = (id: string): WorkSource => ({ id, x: BUILDING_MAP[id].position[0], z: BUILDING_MAP[id].position[1] });
    const L = (id: string, o = {}) => ({ x: at(id).x, z: at(id).z, distance: 25, night: 0, rain: 0, ...o });
    const all = BUILDINGS.map((b) => at(b.id));
    for (const b of BUILDINGS) {
      const mix = workshopMix(L(b.id), all);
      assert(mix.length <= MAX_VOICES && new Set(mix.map((m) => m.voice)).size === mix.length, 'few and distinct');
      assert(mix.every((m) => REPEAT[m.voice] && m.level > 0 && m.level <= 1), 'only voices with a rhythm');
      if (REPEAT[VOICE_OF[b.id]]) assert(mix[0]?.source.id === b.id, `${b.id} is the loudest in front of it`);
    }
    const mill = [at('mill')], lv = (o = {}) => workshopMix(L('mill', o), mill)[0]?.level ?? 0;
    assert(lv() > 0.7 && lv({ distance: 110 }) < 0.25 && lv({ x: 60 }) === 0, 'fades with distance and zoom');
    assert(lv({ night: 1 }) < lv() && lv({ rain: 1 }) < lv(), 'softer at night and in the rain');
    assert(workshopMix(L('mill'), []).length === 0, 'silent when nothing runs');
  });

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

/** Simple greedy strategy: build/hire when affordable, then cheapest useful upgrade. */
function botSpend(g: Game) {
  const s = g.state;
  for (let guard = 0; guard < 50; guard++) {
    for (const d of BUILDINGS) if (!s.buildings[d.id].built && d.buildCost > 0 && d.buildCost <= s.gold) g.build(d.id);
    for (const d of BUILDINGS) if (s.buildings[d.id].built && d.worker && !s.buildings[d.id].worker && d.worker.cost <= s.gold) g.hire(d.id, 'worker');
    for (const d of BUILDINGS) if (s.buildings[d.id].built && d.manager && !s.buildings[d.id].manager && d.manager.cost <= s.gold * 0.5) g.hire(d.id, 'manager');
    // Prefer the cheapest upgrade among buildings (simple but representative).
    let best: string | undefined; let bestCost = Infinity;
    for (const d of BUILDINGS) {
      const b = s.buildings[d.id];
      if (!b.built || d.kind === 'hq' || b.level >= d.upgrade.maxLevel) continue;
      let c = upgradeCost(d, b.level, 1);
      // keep storage/truck/market a bit behind production
      if (d.kind === 'market') c *= 1.5;
      if (c < bestCost) { bestCost = c; best = d.id; }
    }
    // Like a real player, save up for an unlocked building once it is within reach.
    let reserve = 0;
    for (const d of BUILDINGS) if (!s.buildings[d.id].built && d.buildCost > 0 && isUnlockable(s, d.id).ok && d.buildCost <= s.run.earned * 0.5) reserve = Math.max(reserve, d.buildCost);
    // late-game land (v0.16): save up for the next region once it costs less than ten minutes of income
    for (const r of REGIONS) {
      if (!r.requires || g.regionBlocker(r.id) === null || g.regionBlocker(r.id) !== 'Yeterli altın yok') continue;
      if (r.cost <= g.incomePerSecond() * 600) reserve = Math.max(reserve, r.cost);
    }
    // route the most valuable goods to export once the port exists
    if (s.buildings.port?.built) for (const p of ['canned', 'juice', 'cheese', 'breakfast']) if (s.sell[p] === 'all') s.sell[p] = 'export';
    // goods the port does not take ride the freight train once the station exists
    if (s.buildings.rail_station?.built) for (const p of ['sweater', 'smoked_fish', 'cake']) if (s.sell[p] === 'all') s.sell[p] = 'rail';
    // v0.29: the same for the station's and the port's yard trucks
    for (const id of ['rail_station', 'port'] as const) {
      if (!s.buildings[id].built || yardSupply(s, id) >= 1) continue;
      const opts = (['speed', 'cap'] as const).map((k) => ({ k, n: nextYardUpgrade(s, id, k) })).filter((o) => o.n).sort((a, b) => a.n!.cost - b.n!.cost);
      if (opts[0] && opts[0].n!.cost <= s.gold * 0.3) g.buyYardUpgrade(id, opts[0].k);
    }
    // v0.22: give carts that cannot keep up a faster engine or a bigger wagon, cheapest first
    for (const d of BUILDINGS) {
      if (!s.buildings[d.id].built || !hasCart(d.id) || cartSupply(s, d.id) >= 1) continue;
      const opts = (['speed', 'cap'] as const).map((k) => ({ k, n: nextCartUpgrade(s, d.id, k) })).filter((o) => o.n).sort((a, b) => a.n!.cost - b.n!.cost);
      if (opts[0] && opts[0].n!.cost <= s.gold * 0.3) g.buyCartUpgrade(d.id, opts[0].k);
    }
    // v0.59: the town grows on the side
    if (s.city.purse >= 1) g.takeTax();
    for (const d of STALLS) if (!stallBlocker(s, d.id) && stallCost(d.id, stallLevel(s, d.id)) <= s.gold * 0.4) g.buyStall(d.id);
    if (g.now() % 60_000 < 5_000) g.startFair();
    for (const c of CITY) if (!cityBlocker(s, c.id) && cityCost(c.id, cityLevel(s, c.id)) <= s.gold * 0.5) g.buildCity(c.id);
    // grow and upgrade the truck fleet like a player would: when it is cheap next to the bank
    const slot = nextFleetSlot(s);
    if (slot && s.buildings.truck_depot.level >= slot.depotLevel && slot.cost <= s.gold * 0.3) g.buyVehicle();
    for (const v of s.fleet) {
      const c = g.vehicleUpgradeCost(v.id);
      if (c !== undefined && c <= s.gold * 0.3) g.upgradeVehicle(v.id);
      if (s.stage >= 3 && v.id % 2 === 0 && v.route === 'market') g.setRoute(v.id, 'city');
    }
    // buy the next region once it costs less than a fifth of the bank
    for (const r of LANDS) if (!s.regions.includes(r.id) && s.stage >= r.stageRequired && r.cost <= s.gold * (r.requires ? 1 : 0.2)) g.buyRegion(r.id);
    if (!best || bestCost > s.gold - reserve) return;
    g.upgrade(best, 1);
  }
}

main();
