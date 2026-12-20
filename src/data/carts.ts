/**
 * Building carts (v0.21): every processing building fetches its own inputs.
 * The cart drives the road graph to the building that makes the input (the
 * mill's cart to the wheat field), loads there and brings it back; the
 * building only works from what its cart delivered.
 *
 * v0.22: a base cart carries `refSeconds` of the building's full demand per
 * load, so it keeps up with sources whose round trip is shorter than that and
 * falls behind on long rounds. Engine (speed) and wagon (load) upgrades,
 * bought per building, close the gap.
 */
export const CART = {
  /** Base driving speed in world units per second (route lengths come from the road graph). */
  speed: 5,
  /** Seconds at the source while the load goes on, and at home while it comes off. */
  loadSeconds: 1.4,
  unloadSeconds: 1,
  /** A base load holds this many seconds of the building's input at full speed. */
  refSeconds: 24,
  /** A load is never smaller than this many full cycles of input. */
  minCycles: 2,
  /** The input heap at the building holds this many loads. */
  bufferLoads: 2,
  /** Wait before trying again after a trip found nothing to load. */
  retrySeconds: 3,
} as const;

export type CartUpgradeId = 'speed' | 'cap';

export interface CartUpgradeDef {
  name: string;
  icon: string;
  /** Multiplier per tier (index 0 = no upgrade). */
  mult: number[];
  /** Price of tier k+1 = the building's next level price × cost[k]. */
  cost: number[];
  /** Tier names shown in the panel. */
  tiers: string[];
}

export const CART_UPGRADES: Record<CartUpgradeId, CartUpgradeDef> = {
  speed: {
    name: 'Motor', icon: 'speed',
    mult: [1, 1.3, 1.65, 2.1, 2.6, 3.2],
    cost: [2, 5, 12, 30, 75],
    tiers: ['Eski traktör', 'Ayarlı motor', 'Turbo', 'Yeni traktör', 'Yol traktörü', 'Yarış motoru'],
  },
  cap: {
    name: 'Römork', icon: 'capacity',
    mult: [1, 1.5, 2.1, 3, 4.2, 6],
    cost: [1.5, 4, 10, 25, 60],
    tiers: ['Küçük römork', 'Yüksek kenar', 'Geniş römork', 'Çift römork', 'Büyük çift römork', 'Tır römorku'],
  },
};
