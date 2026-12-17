/**
 * Headless test suite for game logic (no browser needed): `npm test`.
 * Covers formulas, the production chain, offline catch-up, saves/migrations,
 * quests and a greedy-bot pacing check of the economy.
 */
import { BUILDINGS, BUILDING_MAP, MAIN_QUESTS, STAGES } from '../src/data';
import { Game } from '../src/game/Game';
import { createNewState } from '../src/game/state';
import { maxAffordable, upgradeCost, storageCapacityOf } from '../src/game/economy';
import { SaveManager, migrate, normalize } from '../src/save/SaveManager';
import { MemoryStorageAdapter } from '../src/platform/StorageAdapter';
import { fmt } from '../src/core/format';
import { mainQuestProgress } from '../src/game/progression';

let passed = 0, failed = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(
    () => { passed++; console.log(`  ✓ ${name}`); },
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
    advance(11);
    assert(g.state.gold > 9.9, `gold ${g.state.gold}`);
    assert(g.state.stats.trips === 1);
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
    assert(s.gold === 99 && s.buildings.wheat_field.level === 7 && s.buildings.mill && s.inventory.cheese === 0 && s.truck.cargoValue === 0);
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
  await test('prestige resets run and grants tokens', () => {
    const { g } = makeGame();
    g.state.run.earned = 4e9; g.state.gold = 5e8; g.state.stage = 4;
    const tokens = g.prestigeAvailable();
    assert(tokens === 100, `tokens ${tokens}`);
    assert(g.prestige().ok);
    assert(g.state.gold === 0 && g.state.stage === 1 && g.state.prestige.tokens === 100 && !g.state.buildings.mill.built);
  });

  console.log('Economy pacing (greedy bot)');
  await test('bot reaches stages at reasonable times', () => {
    const { g, advance } = makeGame();
    const s = g.state;
    const stageTimes: Record<number, number> = {};
    let t = 0;
    const tapEvery = 1; // an active player taps a lot early on
    for (; t < 8 * 3600 && s.stage < 5; t += tapEvery) {
      advance(tapEvery, 0.5);
      for (const id of Object.keys(s.buildings)) if (!s.buildings[id].worker) g.collect(id);
      if (s.truck.phase === 'idle' && !s.buildings.truck_depot.worker) g.dispatchTruck();
      if (t % 5 === 0) botSpend(g);
      if (!stageTimes[s.stage]) stageTimes[s.stage] = t;
    }
    const line = STAGES.map((st) => `S${st.id}:${stageTimes[st.id] !== undefined ? (stageTimes[st.id] / 60).toFixed(1) + 'dk' : '-'}`).join('  ');
    console.log(`    ${line}  | gold ${fmt(s.gold)} earned ${fmt(s.run.earned)}`);
    console.log('    levels: ' + BUILDINGS.filter((b) => s.buildings[b.id].built).map((b) => `${b.id}:${s.buildings[b.id].level}${s.buildings[b.id].worker ? 'W' : ''}`).join(' '));
    assert(stageTimes[2] !== undefined && stageTimes[2] > 5 * 60 && stageTimes[2] < 60 * 60, 'stage 2 between 5 and 60 min');
    assert(stageTimes[3] !== undefined && stageTimes[3] < 4 * 3600, 'stage 3 within 4h of active play');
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
    if (!best || bestCost > s.gold) return;
    g.upgrade(best, 1);
  }
}

main();
