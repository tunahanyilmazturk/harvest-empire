import { BUILDINGS, CITY, CITY_RULES, CONFIG, PRODUCTS, STALLS, type StallId } from '../data';
import type { CityEventKind, CityId, BuildingId, DockId, ProductId, RouteId, SellMode, StorageModuleId } from '../data';

export interface BuildingState {
  built: boolean;
  level: number;
  worker: boolean;
  manager: boolean;
  /** Seconds into the current cycle. */
  progress: number;
  running: boolean;
  /** Batches started in the current cycle (inputs already consumed). */
  batches: number;
  /** Finished output waiting to be collected. */
  pending: Record<ProductId, number>;
  /** v0.21: inputs the building's cart has brought (processing buildings work only from this). */
  input: Record<ProductId, number>;
  cart: CartState;
  /** v0.22: cart engine and wagon upgrade tiers (reset with the building each run). */
  cartUp: { speed: number; cap: number };
}

export type CartPhase = 'idle' | 'out' | 'load' | 'back' | 'unload';

/** A processing building's own cart: home → source building → home. */
export interface CartState {
  phase: CartPhase;
  /** Seconds into the phase (idle: retry wait left). */
  t: number;
  /** Building the cart is driving to / loading at. */
  src: string | null;
  cargo: Record<ProductId, number>;
}

export type TruckPhase = 'idle' | 'out' | 'back';

/** Freight train (v0.27 adds loading at the platform). */
export type TrainPhase = 'idle' | 'loading' | 'out' | 'back';

/** A rail-yard truck carrying goods from a storage to the platform (v0.27). */
export interface FeederState {
  phase: 'idle' | 'out' | 'load' | 'back' | 'unload';
  t: number;
  src: DockId | null;
  cargo: Record<ProductId, number>;
}

/** Goods waiting at a terminal (platform or quay) and the trucks that bring them (v0.27, port v0.28). */
export interface YardState {
  platform: Record<ProductId, number>;
  feeders: FeederState[];
}

export interface TrainState {
  phase: TrainPhase;
  t: number;
  waited: number;
  cargo: Record<ProductId, number>;
  cargoValue: number;
  /** Goods waiting on the platform for the next train. */
  platform: Record<ProductId, number>;
  feeders: FeederState[];
}

export function createTrain(): TrainState {
  return { phase: 'idle', t: 0, waited: 0, cargo: {}, cargoValue: 0, platform: {}, feeders: [] };
}

export interface TruckState {
  phase: TruckPhase;
  t: number;
  waited: number;
  cargo: Record<ProductId, number>;
  /** Gold value of the current cargo, locked in at departure for display. */
  cargoValue: number;
}

/** A delivery a truck is carrying to a town customer (paid on arrival). */
export interface DeliveryJob {
  customer: string;
  product: ProductId;
  amount: number;
  gold: number;
  gems: number;
}

/**
 * Where a truck is on its trip (v0.20): driving to a dock, waiting for a free
 * ramp, at the dock (reversing in, loading, pulling out), driving to market,
 * unloading, or driving home. `idle` is parked at the depot.
 */
export type VehiclePhase = 'idle' | 'toDock' | 'queue' | 'loading' | 'out' | 'unloading' | 'back';

/**
 * One truck of the fleet (v0.14). `cls` indexes VEHICLE_CLASSES, `route` is where
 * it sells; with a `job` it runs a customer delivery instead.
 *
 * v0.20: `t` is the time spent in the current phase. `stops` are the docks of this
 * trip in order and `stop` the one it is heading to or loading at; `plan` is the
 * load chosen at departure (taken from storage while loading); `sub` is the dock
 * step (0 reversing in, 1 loading, 2 pulling out).
 */
export interface VehicleState {
  id: number;
  cls: number;
  route: RouteId;
  job: DeliveryJob | null;
  phase: VehiclePhase;
  t: number;
  waited: number;
  cargo: Record<ProductId, number>;
  /** Gold value of the cargo (estimated at departure, exact once loaded). */
  cargoValue: number;
  stops: DockId[];
  stop: number;
  sub: number;
  plan: Record<ProductId, number>;
}

/** A town customer's delivery request on the logistics board. */
export interface DeliveryState {
  id: string;
  customer: string;
  product: ProductId;
  amount: number;
  gold: number;
  gems: number;
  expiresAt: number;
}

/** Export cargo ship. `country` is the destination of the current voyage. */
export interface ShipState extends YardState {
  /** v0.28: 'loading' while the crane loads the quay goods aboard. */
  phase: TrainPhase;
  t: number;
  waited: number;
  cargo: Record<ProductId, number>;
  /** Export value locked in when the ship leaves (paid on arrival). */
  cargoValue: number;
  country: string;
  /** True while the cargo includes goods for the active export contract. */
  contract: boolean;
}

/** An export contract offer, or the active contract (expiresAt is then its deadline). */
export interface ContractState {
  id: string;
  country: string;
  product: ProductId;
  amount: number;
  /** Units loaded onto the ship so far (active contract only). */
  progress: number;
  /** Base gold reward; the streak bonus is applied at payout. */
  gold: number;
  gems: number;
  /** Time allowed once accepted, seconds. */
  duration: number;
  /** Offer: when it disappears from the board. Active: the deadline. */
  expiresAt: number;
  /** All units loaded; paid when that ship arrives. */
  shipped?: boolean;
  /** Sell mode the product had before acceptance; restored afterwards. */
  prevMode?: SellMode;
}

/** A villager asks for a small amount of one product (v0.32). */
export interface VillagerRequest {
  id: number;
  name: string;
  style: 'farmer' | 'scarf' | 'elder' | 'kid';
  product: string;
  amount: number;
  gold: number;
  gems: number;
  expiresAt: number;
  /** v0.51: units already put aside for them. */
  packed: number;
}

export interface OrderState {
  id: string;
  product: ProductId;
  amount: number;
  gold: number;
  gems: number;
  expiresAt: number;
  /** v0.51: units put aside, and whether goods are being put aside now (one order at a time). */
  packed: number;
  packing: boolean;
}

export interface DailyQuestState {
  id: string;
  template: string;
  title: string;
  type: string;
  target?: string;
  amount: number;
  baseline: number;
  gold: number;
  gems: number;
  claimed: boolean;
}

export type Quality = 'auto' | 'low' | 'medium' | 'high';
export type BuyMode = number | 'max';

export interface Settings {
  quality: Quality;
  sfx: boolean;
  music: boolean;
  /** Volumes 0..1 (music, effects, ambience). */
  musicVol: number;
  sfxVol: number;
  ambVol: number;
  buyMode: BuyMode;
  /** Day/night cycle and weather (visual only). */
  dayNight: boolean;
  /** v0.47: seasons pass (visual only); off = always summer. */
  seasons: boolean;
}

export interface CityEventState {
  kind: CityEventKind;
  /** Building it happens at (the farm's or the town's own). */
  at: string;
  phase: 'wait' | 'drive' | 'work';
  /** Seconds into the phase once the crew is on its way. */
  t: number;
  /** A report nobody answers is gone at this time (ms). */
  until: number;
  gold: number; gems: number;
}

export interface GameState {
  version: number;
  createdAt: number;
  lastSaved: number;
  gold: number;
  /** Premium currency. Earned in play only (no real-money purchases yet). */
  gems: number;
  xp: number;
  level: number;
  stage: number;
  inventory: Record<ProductId, number>;
  sell: Record<ProductId, SellMode>;
  buildings: Record<BuildingId, BuildingState>;
  /** Truck fleet (v0.14; replaces the single `truck`). Always at least one truck. */
  fleet: VehicleState[];
  ship: ShipState;
  /** Freight train of the rail station (v0.14). */
  train: TrainState;
  /** Delivery requests from town customers (v0.14). */
  deliveries: { list: DeliveryState[]; nextAt: number; seq: number };
  /** Map regions bought this run (v0.15), beyond the home valley. Reset by prestige. */
  regions: string[];
  run: { earned: number; startedAt: number };
  /**
   * tokens: every Golden Sheaf ever earned (drives the profit bonus).
   * spent: sheaves spent in the Legacy shop. perks: perk id → level.
   */
  prestige: { tokens: number; count: number; spent: number; perks: Record<string, number> };
  /**
   * v0.58 heritage, survives prestige. beads: all evil-eye beads ever earned (family rank);
   * spent: used in the bazaar. worn: slot → item on show. goals: paid in this generation.
   */
  heritage: { beads: number; spent: number; owned: string[]; worn: Record<string, string>; goals: string[] };
  /**
   * v0.59 town centre. levels: 0 = empty plot; a new generation finds the first levels standing.
   * purse: tax waiting in the town hall; event: the emergency reported now.
   */
  city: { levels: Record<CityId, number>; purse: number; collectT: number; event: CityEventState | null; nextEventAt: number };
  /**
   * v0.61 town market. Stall levels, when the fair ends and when the next one may start (ms),
   * and what each product has earned there; all of it starts afresh with a new generation.
   */
  market: { stalls: Record<StallId, number>; fairUntil: number; fairReadyAt: number; book: Record<ProductId, number> };
  quests: {
    mainIndex: number;
    /** Quests further down the story that were claimed before v0.44 reordered it. */
    skip: string[];
    mainBaseline: number;
    daily: { day: string; list: DailyQuestState[] };
    achievements: Record<string, number>;
  };
  /** Lifetime statistics. Survive prestige. */
  stats: Record<string, number>;
  orders: { list: OrderState[]; nextRefreshAt: number; seq: number };
  /** streak: contracts fulfilled in a row (bonus reward), kept across prestige. */
  contracts: { offers: ContractState[]; active: ContractState | null; nextOfferAt: number; seq: number; streak: number };
  boosts: { profitMult: number; profitUntil: number };
  /**
   * River crate: drifts down the river now and then while the game is open.
   * crate.gems is decided when it appears; gold is worth `goldSeconds` of income when claimed.
   */
  river: { nextCrateAt: number; crate: { id: number; spawnedAt: number; gems: number } | null; seq: number };
  /** v0.32 villager requests: one villager at a time asks for a little of a product and tips on delivery. */
  requests: { active: VillagerRequest | null; nextAt: number; seq: number };
  shop: { purchases: Record<string, number> };
  settings: Settings;
  flags: Record<string, boolean>;
  /**
   * First-run guidance (v0.19): `intro` once the opening story was seen, `step` the
   * current tutorial step, `done` once it finished or was skipped. Survives prestige.
   */
  tutorial: { intro: boolean; step: number; done: boolean };
  /** The player's name for the farm (v0.50); empty until they choose one. Survives prestige. */
  farmName: string;
  /** Storage modules bought this run (v0.20): storage → module → tier. Reset by prestige. */
  storage: Record<DockId, Record<StorageModuleId, number>>;
  /** Manual reserve per product (v0.20): share of its storage never sold. Survives prestige. */
  keep: Record<ProductId, number>;
}

export function createStorageMods(): Record<DockId, Record<StorageModuleId, number>> {
  const m = (): Record<StorageModuleId, number> => ({ dock: 0, forklift: 0, racks: 0, special: 0 });
  return { silo: m(), warehouse: m() };
}

export function createBuildingState(built: boolean): BuildingState {
  return { built, level: built ? 1 : 0, worker: false, manager: false, progress: 0, running: false, batches: 0, pending: {}, input: {}, cart: createCart(), cartUp: { speed: 0, cap: 0 } };
}

export function createCart(): CartState {
  return { phase: 'idle', t: 0, src: null, cargo: {} };
}

export function createVehicle(id: number, cls = 0): VehicleState {
  return { id, cls, route: 'market', job: null, phase: 'idle', t: 0, waited: 0, cargo: {}, cargoValue: 0, stops: [], stop: 0, sub: 0, plan: {} };
}

export function createRunState(state: Pick<GameState, 'buildings' | 'inventory' | 'sell' | 'fleet' | 'ship' | 'train' | 'deliveries' | 'regions' | 'run' | 'stage' | 'gold' | 'orders' | 'contracts' | 'storage' | 'city' | 'market'>, now: number): void {
  state.gold = CONFIG.startGold;
  state.stage = 1;
  state.run = { earned: 0, startedAt: now };
  state.inventory = Object.fromEntries(PRODUCTS.map((p) => [p.id, 0]));
  // The player's sell choices carry over to the next run; a contract's temporary "export" mode does not.
  const prevSell = state.sell ?? {};
  const con = state.contracts?.active;
  state.sell = Object.fromEntries(PRODUCTS.map((p) => {
    let m = prevSell[p.id] ?? p.defaultSell;
    if (con && con.product === p.id && m === 'export') m = con.prevMode ?? p.defaultSell;
    if (m === 'rail') m = p.defaultSell; // the station is rebuilt each run
    return [p.id, m];
  }));
  state.buildings = Object.fromEntries(BUILDINGS.map((b) => [b.id, createBuildingState(b.buildCost === 0 && b.stageRequired <= 1)]));
  state.fleet = [createVehicle(1)];
  state.storage = createStorageMods();
  state.train = createTrain();
  state.deliveries = { list: [], nextAt: 0, seq: state.deliveries?.seq ?? 0 };
  state.regions = [];
  state.ship = { phase: 'idle', t: 0, waited: 0, cargo: {}, cargoValue: 0, country: '', contract: false, platform: {}, feeders: [] };
  const town = (state.city?.levels ?? {}) as Partial<Record<CityId, number>>;
  state.city = {
    levels: Object.fromEntries(CITY.map((c) => [c.id, Math.min(CITY_RULES.keptLevel, town[c.id] ?? 0)])) as Record<CityId, number>,
    purse: 0, collectT: 0, event: null, nextEventAt: 0,
  };
  state.market = { stalls: Object.fromEntries(STALLS.map((d) => [d.id, 0])) as Record<StallId, number>, fairUntil: 0, fairReadyAt: 0, book: {} };
  state.orders = { list: [], nextRefreshAt: now + 20_000, seq: state.orders?.seq ?? 0 };
  state.contracts = {
    offers: [], active: null, nextOfferAt: now + CONFIG.contracts.firstOfferDelaySeconds * 1000,
    seq: state.contracts?.seq ?? 0, streak: state.contracts?.streak ?? 0,
  };
}

export function createNewState(now: number = Date.now()): GameState {
  const s = {
    version: CONFIG.saveVersion,
    createdAt: now,
    lastSaved: now,
    gems: CONFIG.startGems,
    xp: 0,
    level: 1,
    prestige: { tokens: 0, count: 0, spent: 0, perks: {} },
    heritage: { beads: 0, spent: 0, owned: [], worn: {}, goals: [] },
    quests: { mainIndex: 0, skip: [], mainBaseline: 0, daily: { day: '', list: [] }, achievements: {} },
    stats: {},
    boosts: { profitMult: 1, profitUntil: 0 },
    river: { nextCrateAt: 0, crate: null, seq: 0 },
    requests: { active: null, nextAt: 0, seq: 0 },
    shop: { purchases: {} },
    settings: { quality: 'auto', sfx: true, music: true, musicVol: 0.7, sfxVol: 0.8, ambVol: 0.6, buyMode: 1, dayNight: true, seasons: true },
    flags: {},
    tutorial: { intro: false, step: 0, done: false },
    farmName: '',
    keep: {},
  } as unknown as GameState;
  createRunState(s, now);
  return s;
}
