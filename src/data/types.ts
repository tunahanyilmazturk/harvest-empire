/**
 * Data-layer type definitions. Every piece of game content (products, buildings,
 * quests, stages...) is described by plain data objects that conform to these
 * types. Game logic reads them; it never hardcodes content.
 */

export type ProductId = string;
export type BuildingId = string;
export type ChainId = string;
export type IconId = string;

/** Storage categories – decide which storage building holds a product. */
export type ProductCategory = 'raw' | 'goods';

/**
 * all     – truck ships every unit
 * surplus – truck keeps a reserve for buildings that consume the product
 * none    – never shipped (kept for processing or orders)
 * export  – only the port's cargo ship takes it (keeps the same reserve as surplus)
 * rail    – only the freight train takes it to the city (same reserve as surplus)
 */
export type SellMode = 'all' | 'surplus' | 'none' | 'export' | 'rail';

export interface ProductDef {
  id: ProductId;
  name: string;
  category: ProductCategory;
  /** Base sell price in gold per unit, before multipliers. */
  basePrice: number;
  /** XP the player earns per unit sold. */
  xp: number;
  /** Hex colour used for UI accents and in-world crates. */
  color: string;
  icon: IconId;
  /** Default truck behaviour for this product. */
  defaultSell: SellMode;
  /** Chilled goods: a refrigerated truck sells them for more (v0.14). */
  cold?: boolean;
}

export interface ProductAmount {
  product: ProductId;
  amount: number;
}

export interface Recipe {
  /** Consumed per batch. Empty for primary producers (fields, orchards). */
  inputs: ProductAmount[];
  /** Produced per batch. */
  outputs: ProductAmount[];
  /** Seconds per cycle at speed multiplier 1. */
  cycleTime: number;
}

export type BuildingKind = 'producer' | 'storage' | 'logistics' | 'market' | 'hq' | 'port' | 'station';

export interface Milestone {
  level: number;
  speedMult?: number;
  outputMult?: number;
  /** Visual tier the building switches to at this level (0-3). */
  tier?: number;
}

export type ManagerEffect =
  | { type: 'speed'; mult: number }
  | { type: 'capacity'; mult: number }
  | { type: 'price'; mult: number };

export interface StaffDef {
  name: string;
  title: string;
  cost: number;
  description: string;
}

export interface ManagerDef extends StaffDef {
  /** Building level required before the manager can be hired. */
  levelRequired: number;
  effect: ManagerEffect;
}

export interface BuildingDef {
  id: BuildingId;
  name: string;
  description: string;
  chain: ChainId;
  kind: BuildingKind;
  /** Farm stage required before the building can be constructed. */
  stageRequired: number;
  /** Map region the building stands in (v0.15). Omitted = the home valley; other regions must be bought first. */
  region?: string;
  /** Other buildings that must already be built. */
  requires: BuildingId[];
  /** 0 means the building exists from the start. */
  buildCost: number;
  upgrade: { baseCost: number; growth: number; maxLevel: number };
  recipe?: Recipe;
  storage?: { categories: ProductCategory[]; baseCapacity: number; perLevel: number };
  logistics?: { baseCapacity: number; perLevel: number; tripTime: number };
  market?: { priceBonusPerLevel: number };
  /** Export port: ship capacity/trip like logistics, plus an export price bonus per level. */
  port?: { baseCapacity: number; perLevel: number; tripTime: number; priceBonusPerLevel: number };
  /** Rail station (v0.14): freight train capacity/trip, city price multiplier and a price bonus per level. */
  rail?: { baseCapacity: number; perLevel: number; tripTime: number; priceMult: number; priceBonusPerLevel: number };
  /** Worker = automation. Omitted for buildings that need no hands. */
  worker?: StaffDef;
  manager?: ManagerDef;
  milestones: Milestone[];
  /** Key of the procedural model factory in render/models. */
  model: string;
  /** World position [x, z] and Y-rotation in radians. */
  position: [number, number];
  rotation: number;
  /** Radius used for picking and camera framing. */
  radius: number;
  /**
   * Ground footprint at the largest visual tier, in the building's local frame
   * (before rotation): [minX, minZ, maxX, maxZ]. Roads stop at it, terrain is
   * flattened under it, and tests keep it off roads and out of the river.
   * The browser smoke test checks that the models really fit inside it.
   */
  footprint: [number, number, number, number];
  /** Built on the water's edge (pier, port): its footprint may reach into the river. */
  waterside?: boolean;
}

export interface StageDef {
  id: number;
  name: string;
  description: string;
  /** Gold earned in the current run required to reach this stage. */
  earningsRequired: number;
  /** Permanent profit multiplier granted while in this stage or above. */
  profitMult: number;
}

export type GoalType =
  | 'collect' // collect a product manually or automatically (target product)
  | 'produce' // produce product total
  | 'sell' // sell units of product (or any if product omitted)
  | 'earn' // earn gold in this run
  | 'build' // construct building
  | 'level' // reach building level
  | 'hire' // hire worker at building (or any count)
  | 'hireManager'
  | 'trips' // truck trips completed
  | 'voyages' // export voyages completed
  | 'contracts' // export contracts fulfilled
  | 'stage' // reach stage
  | 'upgrades' // number of upgrade purchases
  | 'orders' // complete delivery orders
  | 'vehicles' // trucks in the fleet
  | 'deliveries' // truck deliveries to town customers
  | 'trainTrips' // freight train trips
  | 'regions' // land regions owned in this run
  | 'signatures' // signature buildings built in stage 6 regions (v0.17)
  | 'taps' // manual collections
  | 'cityLevel' // level of a town building (v0.59)
  | 'cityPeople' | 'emergencies'
  | 'stalls' // market stalls opened (v0.61)
  | 'fairs' // market fairs held
  | 'sellModes' // sell mode changed by the player (v0.19)
  | 'crates' // river crates claimed
  | 'dailies' // daily quest rewards claimed
  | 'achievements' // achievement tiers claimed
  | 'perks' // Legacy shop perks bought
  | 'vehicleUpgrades' // truck class upgrades
  | 'cartUpgrades' // building cart engine / wagon upgrades (v0.22)
  | 'prestige';

export interface Goal {
  type: GoalType;
  /** Story quests: what the player did before the quest came up counts too. For one-off firsts that may already be used up. */
  total?: boolean;
  target?: string;
  amount: number;
}

export interface Reward {
  gold?: number;
  gems?: number;
}

export interface QuestDef {
  id: string;
  title: string;
  goal: Goal;
  reward: Reward;
  /** Building the camera focuses on when the player taps the quest tracker. */
  focus?: BuildingId;
  /** Bekir Amca's line: why this quest matters (v0.19). */
  story?: string;
  /** How to do it; overrides the hint generated from the goal type. */
  hint?: string;
}

export interface ChapterDef {
  id: number;
  title: string;
  /** First quest of the chapter. */
  from: string;
  story: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  /** Measured against a lifetime statistic key. */
  stat: string;
  thresholds: number[];
  gems: number[];
}

export interface DailyTemplate {
  id: string;
  title: string; // supports {n} and {product}
  type: GoalType;
  /** Scale: amount = base * scaleFactor(progress). */
  base: number;
  usesProduct?: boolean;
  /** Only offered once this building stands (v0.19). */
  requires?: BuildingId;
  reward: Reward;
}

/** Export destination. Colours are flag stripes (used in UI and on the ship's flag). */
export interface CountryDef {
  id: string;
  name: string;
  colors: string[];
}

/** Permanent upgrade bought with Golden Sheaves in the Legacy shop. */
export type LegacyEffect =
  | { type: 'startGold'; values: number[] }
  | { type: 'autoWorkers' }
  | { type: 'storageMult'; perLevel: number }
  | { type: 'truckCapacity'; perLevel: number }
  | { type: 'orderReward'; perLevel: number }
  | { type: 'offlineCap'; secondsPerLevel: number }
  | { type: 'productionSpeed'; perLevel: number }
  | { type: 'exportPrice'; perLevel: number }
  /** Buildings that stand from the first day, one more per level. */
  | { type: 'startBuildings'; ids: string[] }
  | { type: 'beads'; perLevel: number };

export interface LegacyPerkDef {
  id: string;
  name: string;
  description: string;
  icon: IconId;
  /** Cost in Golden Sheaves for each level (length = max level). */
  costs: number[];
  effect: LegacyEffect;
}

export interface ShopItemDef {
  id: string;
  name: string;
  description: string;
  icon: IconId;
  costGems: number;
  effect:
    | { type: 'timewarp'; seconds: number }
    | { type: 'boost'; mult: number; seconds: number }
    | { type: 'offlineCap'; addSeconds: number; maxPurchases: number; costGrowth: number };
}
