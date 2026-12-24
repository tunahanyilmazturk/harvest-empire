/**
 * Logistics content (v0.14): truck classes, fleet slots, routes, delivery
 * customers and the freight train. Balancing numbers live here and in CONFIG.
 */

export interface VehicleClassDef {
  id: string;
  name: string;
  /** Capacity multiplier on the depot's per-truck capacity. */
  capMult: number;
  /** Trip speed multiplier. */
  speedMult: number;
  /** Price multiplier for chilled goods (products with `cold`). */
  coldMult: number;
  /** Gold to upgrade a truck to this class (from the class below). */
  cost: number;
  stageRequired: number;
  description: string;
}

export const VEHICLE_CLASSES: VehicleClassDef[] = [
  { id: 'pickup', name: 'Pikap', capMult: 1, speedMult: 1, coldMult: 1, cost: 0, stageRequired: 1, description: 'Küçük ama çevik. Her şey onunla başladı.' },
  { id: 'van', name: 'Kamyonet', capMult: 1.6, speedMult: 1.1, coldMult: 1, cost: 2_500, stageRequired: 1, description: 'Kapalı kasa: %60 daha fazla yük, biraz daha hızlı.' },
  { id: 'lorry', name: 'Tır', capMult: 2.5, speedMult: 1.2, coldMult: 1, cost: 400_000, stageRequired: 2, description: 'Römorklu tır: 2,5 kat yük, %20 daha hızlı.' },
  { id: 'reefer', name: 'Soğutmalı Tır', capMult: 2.5, speedMult: 1.2, coldMult: 1.3, cost: 60_000_000, stageRequired: 3, description: 'Soğuk zincir: süt, peynir, balık ve pastayı %30 daha pahalıya satar.' },
];

/** Fleet slots: the n-th truck needs this depot level and costs this much gold. */
export const FLEET_SLOTS: { depotLevel: number; cost: number }[] = [
  { depotLevel: 1, cost: 0 },
  { depotLevel: 10, cost: 1_500 },
  { depotLevel: 25, cost: 40_000 },
  { depotLevel: 50, cost: 8_000_000 },
  { depotLevel: 100, cost: 3_000_000_000 },
];

export type RouteId = 'market' | 'city';

export interface RouteDef {
  id: RouteId;
  name: string;
  /** Trip time multiplier (the city is past the hills). */
  tripMult: number;
  /** Price multiplier on the market price. */
  priceMult: number;
  stageRequired: number;
  description: string;
}

export const ROUTES: Record<RouteId, RouteDef> = {
  market: { id: 'market', name: 'Kasaba Pazarı', tripMult: 1, priceMult: 1, stageRequired: 1, description: 'Köprünün karşısındaki pazar. Kısa sefer.' },
  city: { id: 'city', name: 'Şehir Hali', tripMult: 1.8, priceMult: 1.35, stageRequired: 3, description: 'Çınarkent\'in toptancı hali: %35 daha iyi fiyat, sefer 1,8 kat uzun.' },
};

/** Drivers' names for trucks 1..5 (truck 1 keeps the depot's driver, Murat). */
export const DRIVERS = ['Murat', 'Ayşe', 'Kemal', 'Zeynep', 'Hakan'];

export interface CustomerDef {
  id: string;
  name: string;
  icon: string;
  /** Products this customer may ask for (only those the player makes are chosen). */
  wants: string[];
}

/** Town customers who ask for truck deliveries (v0.14). */
export const CUSTOMERS: CustomerDef[] = [
  { id: 'lokanta', name: 'Köşe Lokantası', icon: 'fork', wants: ['bread', 'cheese', 'fish', 'smoked_fish', 'juice', 'canned', 'tomato'] },
  { id: 'otel', name: 'Vadi Oteli', icon: 'hotel', wants: ['cheese', 'juice', 'cake', 'smoked_fish', 'breakfast', 'honey', 'olive_oil', 'sweater'] },
  { id: 'okul', name: 'Köy Okulu', icon: 'school', wants: ['bread', 'milk', 'apple', 'juice', 'cheese'] },
  { id: 'firinci', name: 'Fırıncı Hasan', icon: 'bread', wants: ['flour', 'milk', 'sugar', 'wheat', 'honey'] },
  { id: 'terzi', name: 'Terzi Nermin', icon: 'yarn', wants: ['wool', 'yarn', 'sweater'] },
  { id: 'bakkal', name: 'Bakkal Cemil', icon: 'store', wants: ['canned', 'tomato', 'bread', 'milk', 'apple', 'olive', 'olive_oil', 'fish'] },
];

// ---- Truck trip (v0.20) ---------------------------------------------------------

/** Storage buildings a truck loads at (raw goods in the Ambar, processed goods in the Depo). */
export type DockId = 'silo' | 'warehouse';
/** Where a leg of the trip starts: the depot garage or one of the loading docks. */
export type LegFrom = 'depot' | DockId;

/**
 * A truck's trip (v0.20): garage → loading dock(s) → market or city → garage.
 * Leg times are fractions of half the route's trip time, measured from the
 * drawn paths (`legs`), times `travel`; loading and unloading take real time
 * on top. `dockIn`/`dockOut` are the reversing and pull-out manoeuvres.
 */
export const TRUCK_TRIP = {
  travel: 0.62,
  /** Seconds to fill a whole truck at a dock with no forklift upgrades. */
  loadSeconds: 2.6,
  dockIn: 1.2,
  dockOut: 0.9,
  unloadSeconds: 1.2,
  /** A delivery truck waits this long at the dock for missing goods, then leaves with what it has. */
  jobWaitSeconds: 25,
  /** Leg lengths relative to the garage → destination path (see TRUCK_PATHS in render/world/roads). */
  legs: {
    toDock: { silo: 1.23, warehouse: 0.55 } as Record<DockId, number>,
    /** Between the two docks (either way). */
    between: 0.76,
    /** From each dock to the market or the city. */
    out: { market: { silo: 1.73, warehouse: 1.05 }, city: { silo: 0.75, warehouse: 0.87 } } as Record<RouteId, Record<DockId, number>>,
  },
};

/**
 * Rail yard (v0.27): small trucks carry the goods marked "Tren" from the
 * Ambar and the Depo to the station platform; the train only takes what
 * waits on the platform, loads it with forklifts and leaves.
 */
export const RAIL_FEED = {
  /** Base number of yard trucks; one more at station tier 2 and at tier 3. */
  baseTrucks: 2,
  /** Units per second on the road (scaled like the train by station speed). */
  speed: 8,
  loadSeconds: 1,
  unloadSeconds: 1,
  /** One base yard truck carries this share of a train (v0.29: 0.1, so two base trucks keep up with ~64%; the bed upgrade multiplies it). */
  share: 0.1,
  /** The train's own loading at the platform: a fixed part plus a part for a full train. */
  trainLoadSeconds: 3,
  trainLoadPerFill: 4,
} as const;

/**
 * Yard truck upgrades (v0.29), bought per terminal (station, port) like the
 * building carts' engine and wagon: a faster engine and a bigger bed for all
 * of that terminal's yard trucks. Tier k+1 costs the terminal's next level
 * price × cost[k].
 */
export const YARD_UPGRADES: Record<'speed' | 'cap', { name: string; icon: string; mult: number[]; cost: number[]; tiers: string[] }> = {
  speed: {
    name: 'Motor', icon: 'speed',
    mult: [1, 1.3, 1.65, 2.1, 2.6, 3.2],
    cost: [2, 5, 12, 30, 75],
    tiers: ['Eski kamyonet', 'Ayarlı motor', 'Turbo', 'Yeni kamyonet', 'Dizel motor', 'Yarış motoru'],
  },
  cap: {
    name: 'Kasa', icon: 'capacity',
    mult: [1, 1.4, 1.9, 2.5, 3.2, 4],
    cost: [1.5, 4, 10, 25, 60],
    tiers: ['Açık kasa', 'Yüksek kenar', 'Uzun kasa', 'Kapalı kasa', 'Römorklu', 'Kamyon'],
  },
};
