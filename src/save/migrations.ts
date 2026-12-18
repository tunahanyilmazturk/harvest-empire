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
};
