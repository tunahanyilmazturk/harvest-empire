import { HERITAGE, MAIN_QUESTS } from '../data';

/** Story order up to save version 16: today's story without the quests added since. */
/** Story order up to v0.43 (save versions 17–20). */
export const V20_QUESTS = [
  'q_harvest1', 'q_ship1', 'q_field3', 'q_upgrades10', 'q_hire_field', 'q_mill', 'q_flour', 'q_sellmode',
  'q_driver', 'q_silo5', 'q_warehouse5', 'q_hire_mill', 'q_bakery', 'q_bread', 'q_crate', 'q_field10',
  'q_market5', 'q_hire_bakery', 'q_daily1', 'q_orders3', 'q_truck2', 'q_vup', 'q_delivery1', 'q_stage2',
  'q_barn', 'q_hire_barn', 'q_creamery', 'q_milk', 'q_cheese', 'q_ach1', 'q_pier', 'q_smokehouse',
  'q_smoked', 'q_land_plains', 'q_sunflower', 'q_roastery', 'q_depot10', 'q_manager', 'q_stage3', 'q_station',
  'q_train5', 'q_orchard', 'q_juicer', 'q_juice', 'q_land_forest', 'q_chestnut', 'q_confectioner', 'q_sheep',
  'q_spinning', 'q_textile', 'q_sweaters', 'q_managers3', 'q_stage4', 'q_greenhouse', 'q_cannery', 'q_canned',
  'q_land_lake', 'q_duck', 'q_noodle', 'q_port', 'q_port10', 'q_voyages', 'q_contract', 'q_beet',
  'q_sugar', 'q_patisserie', 'q_cart1', 'q_cakes', 'q_prestige', 'q_perk', 'q_stage5', 'q_apiary',
  'q_honey', 'q_olive', 'q_oilpress', 'q_konak', 'q_land_highland', 'q_tea_garden', 'q_tea', 'q_baskets',
  'q_konak50', 'q_contracts10', 'q_prestige3', 'q_stage6', 'q_land_corner', 'q_signature1', 'q_land_corners', 'q_signature4',
  'q_trains50', 'q_land_all', 'q_signature8',
];
/** Story order of v0.44 to v0.48 (save version 21). */
export const V21_QUESTS = [
  'q_harvest1', 'q_ship1', 'q_field3', 'q_upgrades10', 'q_hire_field', 'q_mill', 'q_flour', 'q_sellmode',
  'q_driver', 'q_silo5', 'q_warehouse5', 'q_hire_mill', 'q_bakery', 'q_bread', 'q_crate', 'q_field10',
  'q_market5', 'q_hire_bakery', 'q_daily1', 'q_orders3', 'q_truck2', 'q_vup', 'q_delivery1', 'q_stage2',
  'q_barn', 'q_hire_barn', 'q_creamery', 'q_milk', 'q_cheese', 'q_ach1', 'q_pier', 'q_smokehouse',
  'q_smoked', 'q_land_plains', 'q_sunflower', 'q_roastery', 'q_depot10', 'q_manager', 'q_stage3', 'q_orchard',
  'q_juicer', 'q_juice', 'q_station', 'q_train5', 'q_sheep', 'q_spinning', 'q_textile', 'q_sweaters',
  'q_land_forest', 'q_chestnut', 'q_confectioner', 'q_managers3', 'q_stage4', 'q_greenhouse', 'q_cannery', 'q_canned',
  'q_port', 'q_port10', 'q_voyages', 'q_contract', 'q_land_lake', 'q_beet', 'q_sugar', 'q_patisserie',
  'q_cart1', 'q_cakes', 'q_duck', 'q_noodle', 'q_prestige', 'q_perk', 'q_stage5', 'q_apiary',
  'q_honey', 'q_olive', 'q_oilpress', 'q_konak', 'q_land_highland', 'q_tea_garden', 'q_tea', 'q_baskets',
  'q_konak50', 'q_contracts10', 'q_prestige3', 'q_stage6', 'q_land_corner', 'q_signature1', 'q_land_corners', 'q_signature4',
  'q_trains50', 'q_land_all', 'q_signature8',
];
/** Story order of v0.49 to v0.58 (save versions 22 and 23). */
export const V23_QUESTS = [
  'q_harvest1', 'q_ship1', 'q_field3', 'q_hire_field', 'q_mill', 'q_flour', 'q_driver', 'q_upgrades10',
  'q_silo5', 'q_hire_mill', 'q_bakery', 'q_bread', 'q_warehouse5', 'q_crate', 'q_field10', 'q_market5',
  'q_hire_bakery', 'q_orders3', 'q_daily1', 'q_truck2', 'q_vup', 'q_delivery1', 'q_stage2', 'q_barn',
  'q_hire_barn', 'q_creamery', 'q_milk', 'q_cheese', 'q_ach1', 'q_pier', 'q_smokehouse', 'q_smoked',
  'q_land_plains', 'q_sunflower', 'q_roastery', 'q_depot10', 'q_manager', 'q_stage3', 'q_orchard', 'q_juicer',
  'q_juice', 'q_station', 'q_sellmode', 'q_train5', 'q_sheep', 'q_spinning', 'q_textile', 'q_sweaters',
  'q_land_forest', 'q_chestnut', 'q_confectioner', 'q_managers3', 'q_stage4', 'q_greenhouse', 'q_cannery', 'q_canned',
  'q_port', 'q_port10', 'q_voyages', 'q_contract', 'q_land_lake', 'q_beet', 'q_sugar', 'q_patisserie',
  'q_cart1', 'q_cakes', 'q_duck', 'q_noodle', 'q_prestige', 'q_perk', 'q_stage5', 'q_apiary',
  'q_honey', 'q_olive', 'q_oilpress', 'q_konak', 'q_land_highland', 'q_tea_garden', 'q_tea', 'q_baskets',
  'q_konak50', 'q_contracts10', 'q_prestige3', 'q_stage6', 'q_land_corner', 'q_signature1', 'q_land_corners', 'q_signature4',
  'q_trains50', 'q_land_all', 'q_signature8',
];
/** Story order of v0.59 and v0.60 (save version 24). */
export const V24_QUESTS = [
  'q_harvest1', 'q_ship1', 'q_field3', 'q_hire_field', 'q_mill', 'q_flour', 'q_driver', 'q_upgrades10',
  'q_silo5', 'q_hire_mill', 'q_bakery', 'q_bread', 'q_warehouse5', 'q_crate', 'q_field10', 'q_market5',
  'q_hire_bakery', 'q_orders3', 'q_city_hall', 'q_daily1', 'q_truck2', 'q_vup', 'q_city_homes', 'q_delivery1',
  'q_stage2', 'q_barn', 'q_hire_barn', 'q_creamery', 'q_milk', 'q_cheese', 'q_ach1', 'q_city_mosque',
  'q_pier', 'q_smokehouse', 'q_smoked', 'q_land_plains', 'q_sunflower', 'q_roastery', 'q_city_people', 'q_depot10',
  'q_manager', 'q_stage3', 'q_orchard', 'q_juicer', 'q_juice', 'q_city_event', 'q_station', 'q_sellmode',
  'q_train5', 'q_sheep', 'q_spinning', 'q_textile', 'q_sweaters', 'q_city_school', 'q_land_forest', 'q_chestnut',
  'q_confectioner', 'q_managers3', 'q_stage4', 'q_greenhouse', 'q_cannery', 'q_canned', 'q_city_hospital', 'q_port',
  'q_port10', 'q_voyages', 'q_contract', 'q_land_lake', 'q_beet', 'q_sugar', 'q_patisserie', 'q_cart1',
  'q_cakes', 'q_duck', 'q_noodle', 'q_prestige', 'q_perk', 'q_stage5', 'q_apiary', 'q_honey',
  'q_olive', 'q_oilpress', 'q_konak', 'q_city_hall10', 'q_land_highland', 'q_tea_garden', 'q_tea', 'q_baskets',
  'q_konak50', 'q_contracts10', 'q_prestige3', 'q_stage6', 'q_land_corner', 'q_signature1', 'q_land_corners', 'q_signature4',
  'q_trains50', 'q_land_all', 'q_signature8', 'q_land_far', 'q_land_farther', 'q_land_world',
];
/** Moves a save from one story order to another with the same quests: the first unclaimed quest is next. */
function reorderStory(d: any, from: string[], to: string[]): any {
  if (d.quests && typeof d.quests.mainIndex === 'number') {
    const i = d.quests.mainIndex, done = new Set([...from.slice(0, i), ...(d.quests.skip ?? [])]);
    const next = to.findIndex((id) => !done.has(id));
    d.quests.mainIndex = next < 0 ? to.length : next;
    d.quests.skip = to.slice(d.quests.mainIndex).filter((id) => done.has(id));
    if (to[d.quests.mainIndex] !== from[i]) d.quests.mainBaseline = 0;
  }
  return d;
}
const V16_QUESTS = V20_QUESTS.filter((id) => id !== 'q_cart1');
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
  /**
   * v0.19 inserted sixteen quests through the story and added the tutorial. Map the
   * saved index through the quest id; players who already started skip the tutorial.
   */
  13: (d) => {
    if (d.quests && typeof d.quests.mainIndex === 'number') {
      const i = d.quests.mainIndex;
      const id = V13_QUESTS[i];
      // positions in the story as it was up to save version 16 (the v16 step maps them on)
      d.quests.mainIndex = id ? V16_QUESTS.indexOf(id) : V16_QUESTS.length;
      if (i > 0 || (d.stats?.taps ?? 0) > 0) d.tutorial = { intro: true, step: 0, done: true };
    }
    return d;
  },
  /**
   * v0.20 trucks fetch their load at the docks. A truck that was on the road keeps its
   * cargo (already loaded) and restarts that leg; storage modules and reserves start empty
   * (filled by normalize()).
   */
  14: (d) => {
    if (Array.isArray(d.fleet)) {
      for (const v of d.fleet) {
        if (v.phase === 'out') { v.phase = 'out'; v.t = 0; v.stops = []; }
        else if (v.phase === 'back') v.t = 0;
        else { v.phase = 'idle'; v.t = 0; }
        v.stop = 0; v.sub = 0; v.plan = {};
        if (!Array.isArray(v.stops)) v.stops = [];
      }
    }
    return d;
  },
  /**
   * v0.21 processing buildings work from the input their cart brings. Each starts with
   * an idle cart and an empty heap (normalize fills them); a cycle already running finishes.
   */
  15: (d) => {
    for (const k in d.buildings ?? {}) {
      const b = d.buildings[k];
      b.input = {};
      b.cart = { phase: 'idle', t: 0, src: null, cargo: {} };
    }
    return d;
  },
  /**
   * v0.22 cart upgrades: every building starts with the base cart. One story quest
   * ("upgrade a cart") was added after the patisserie, so the story position moves by id.
   */
  16: (d) => {
    for (const k in d.buildings ?? {}) d.buildings[k].cartUp = { speed: 0, cap: 0 };
    if (d.quests && typeof d.quests.mainIndex === 'number') {
      const id = V16_QUESTS[d.quests.mainIndex];
      if (id) d.quests.mainIndex = V20_QUESTS.indexOf(id);
      else if (d.quests.mainIndex >= V16_QUESTS.length) d.quests.mainIndex = V20_QUESTS.length;
    }
    return d;
  },
  /**
   * v0.27 rail yard: the train loads from the platform, which yard trucks fill.
   * A train out or coming back carries on; one waiting at the platform starts empty.
   */
  17: (d) => {
    if (d.train && typeof d.train === 'object') {
      d.train.platform = {};
      d.train.feeders = [];
    }
    return d;
  },
  // v0.28: the ship loads from the quay; the port's yard trucks start at the port
  18: (d) => {
    if (d.ship && typeof d.ship === 'object') {
      d.ship.platform = {};
      d.ship.feeders = [];
    }
    return d;
  },
  // v0.32 villager requests: none waiting yet; normalize fills the defaults
  19: (d) => {
    d.requests = { active: null, nextAt: 0, seq: 0 };
    return d;
  },
  /**
   * v0.44 put the story in cost order. The player goes on with the first quest not
   * claimed yet; claimed ones that now come later are listed in `skip`, so no reward
   * is paid twice and none is lost.
   */
  20: (d) => reorderStory(d, V20_QUESTS, V21_QUESTS),
  // v0.49 again a better order: the truck driver and the worker come before the long lists of upgrades
  21: (d) => reorderStory(d, V21_QUESTS, V23_QUESTS),
  // v0.58 heritage: families that already invested get beads for it
  22: (d) => {
    d.heritage = { beads: (d.prestige?.count ?? 0) * HERITAGE.migrated, spent: 0, owned: [], worn: {}, goals: [] };
    return d;
  },
  // v0.59 the town centre (empty plots, filled by normalize) brought quests of its own
  23: (d) => reorderStory(d, V23_QUESTS, V24_QUESTS),
  // v0.61 the town market got stalls (closed, filled by normalize) and quests of its own
  24: (d) => reorderStory(d, V24_QUESTS, MAIN_QUESTS.map((q) => q.id)),
};

/** Story order up to v0.18 (save version 13). */
const V13_QUESTS = ['q_harvest1', 'q_ship1', 'q_field3', 'q_hire_field', 'q_mill', 'q_flour', 'q_driver', 'q_silo5', 'q_hire_mill', 'q_bakery', 'q_bread', 'q_field10', 'q_market5', 'q_hire_bakery', 'q_orders3', 'q_truck2', 'q_delivery1', 'q_stage2', 'q_barn', 'q_creamery', 'q_cheese', 'q_pier', 'q_smokehouse', 'q_smoked', 'q_land_plains', 'q_sunflower', 'q_roastery', 'q_manager', 'q_stage3', 'q_station', 'q_train5', 'q_orchard', 'q_juicer', 'q_land_forest', 'q_chestnut', 'q_confectioner', 'q_sheep', 'q_spinning', 'q_textile', 'q_sweaters', 'q_stage4', 'q_greenhouse', 'q_cannery', 'q_canned', 'q_land_lake', 'q_duck', 'q_noodle', 'q_port', 'q_voyages', 'q_contract', 'q_beet', 'q_sugar', 'q_patisserie', 'q_cakes', 'q_prestige', 'q_stage5', 'q_apiary', 'q_olive', 'q_oilpress', 'q_konak', 'q_land_highland', 'q_tea_garden', 'q_tea', 'q_baskets', 'q_konak50', 'q_contracts10', 'q_prestige3', 'q_stage6', 'q_land_corner', 'q_signature1', 'q_land_corners', 'q_signature4', 'q_land_all', 'q_signature8'];
