/**
 * Save migrations, keyed by the version they upgrade FROM.
 * Each step must be pure and only reshape data; defaults for brand-new fields
 * are filled afterwards by normalize().
 *
 * Example: version 1 (early prototype) stored a single `money` field and had no
 * truck cargo value. Never delete old steps – players may return after months.
 */
export const MIGRATIONS: Record<number, (data: any) => any> = {
  1: (d) => {
    if (typeof d.money === 'number' && d.gold === undefined) d.gold = d.money;
    delete d.money;
    if (d.truck && d.truck.cargoValue === undefined) d.truck.cargoValue = 0;
    return d;
  },
  /**
   * v0.2 inserted three story quests (greenhouse, cannery, canned goods) before
   * "reach stage 5" (old index 25). Keep players on the quest they were on.
   */
  2: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 25) d.quests.mainIndex += 3;
    return d;
  },
  /** v0.3 inserted "build the port" and "10 voyages" before "reach stage 5" (index 28). */
  3: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 28) d.quests.mainIndex += 2;
    return d;
  },
  /** v0.4 inserted "fulfil an export contract" before "reach stage 5" (index 30). */
  4: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 30) d.quests.mainIndex += 1;
    if (d.ship && d.ship.contract === undefined) d.ship.contract = false;
    return d;
  },
  /** v0.5 inserted four sugar-chain quests before "reach stage 5" (index 31). */
  5: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 31) d.quests.mainIndex += 4;
    return d;
  },
  /** v0.6 inserted four wool-chain quests after "build the juicer" (before "first Legacy", index 23). */
  6: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 23) d.quests.mainIndex += 4;
    return d;
  },
  /**
   * v0.7 appended the Stage 5 quests after "reach stage 5", so no index moves.
   * Products, buildings and Legacy perks are filled by normalize(). Players who had
   * finished the story (index 40) continue straight into the new quests.
   *
   * It also rebalanced Golden Sheaves: tokens = 8·√(E/1e12) instead of 50·√(E/1e9).
   * The early "first Legacy investment" quest moves just before "reach stage 5".
   * Both formulas are linear in √E, so scaling by the ratio gives exactly what every past run
   * would have paid under the new formula. Perks already bought are kept.
   */
  7: (d) => {
    // "First Legacy investment" moved from index 27 to just before "reach stage 5" (38):
    // under the new formula an early investment would pay ~1 sheaf for a full reset.
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 28 && d.quests.mainIndex <= 38) d.quests.mainIndex -= 1;
    const r = (8 / Math.sqrt(1e12)) / (50 / Math.sqrt(1e9));
    if (d.prestige && typeof d.prestige.tokens === 'number') {
      d.prestige.tokens = Math.floor(d.prestige.tokens * r);
      if (typeof d.prestige.spent === 'number') d.prestige.spent = Math.min(d.prestige.tokens, Math.floor(d.prestige.spent * r));
    }
    return d;
  },
  /** v0.13 inserted three fish-chain quests after "sell 100 cheese" (before "first manager", index 19). */
  8: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number' && d.quests.mainIndex >= 19) d.quests.mainIndex += 3;
    return d;
  },
  /**
   * v0.14 replaced the single truck with a fleet. The old truck becomes truck 1, keeps its
   * trip in progress, and gets the class its depot tier earned (up to a lorry).
   */
  9: (d) => {
    if (!Array.isArray(d.fleet)) {
      const t = d.truck ?? {};
      const lv = d.buildings?.truck_depot?.level ?? 1;
      const cls = lv >= 50 ? 2 : lv >= 10 ? 1 : 0;
      d.fleet = [{ id: 1, cls, route: 'market', job: null, phase: t.phase ?? 'idle', t: t.t ?? 0, waited: t.waited ?? 0, cargo: t.cargo ?? {}, cargoValue: t.cargoValue ?? 0 }];
    }
    delete d.truck;
    // two fleet quests went in before "reach stage 2" (index 15), two railway quests after "reach stage 3" (old 23)
    if (d.quests && typeof d.quests.mainIndex === 'number') {
      const i = d.quests.mainIndex;
      d.quests.mainIndex = i + (i >= 24 ? 4 : i >= 15 ? 2 : 0);
    }
    return d;
  },
  /**
   * v0.15 added map regions (none owned) and four land quests: after "sell 100 smoked fish"
   * (old index 24), "build the juicer" (30), "sell 500 canned" (38) and "open the konak" (51).
   */
  10: (d) => {
    if (!Array.isArray(d.regions)) d.regions = [];
    if (d.quests && typeof d.quests.mainIndex === 'number') {
      const i = d.quests.mainIndex;
      d.quests.mainIndex = i + (i >= 24 ? 1 : 0) + (i >= 30 ? 1 : 0) + (i >= 38 ? 1 : 0) + (i >= 51 ? 1 : 0);
    }
    return d;
  },
  /** v0.16 added stage 6, eight more regions and four quests at the end of the story: nothing to reshape. */
  11: (d) => d,
  /**
   * v0.17 added regional chains and their quests: two after each of the first four land
   * quests (old indices 24, 31, 40, 54) and one signature quest after each stage 6 land
   * quest (60, 61, 62). Products and buildings are filled by normalize().
   */
  12: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number') {
      const i = d.quests.mainIndex;
      d.quests.mainIndex = i + (i >= 25 ? 2 : 0) + (i >= 32 ? 2 : 0) + (i >= 41 ? 2 : 0) + (i >= 55 ? 2 : 0) + (i >= 61 ? 1 : 0) + (i >= 62 ? 1 : 0);
    }
    return d;
  },
};
