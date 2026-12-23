/**
 * Kasaba Pazarı (v0.61): stalls the player opens on the square, goods in
 * favour for a few minutes, and the fair. All of it lifts the price at the
 * town market only; the city, the train and the port keep their own prices.
 */
export type StallId = 'bakery' | 'dairy' | 'greens' | 'fish' | 'dry' | 'craft';

export interface StallDef {
  id: StallId;
  name: string;
  keeper: string;
  icon: string;
  /** Awning colour, in the window and on the square. */
  color: number;
  /** Gold for the first level; every further level costs `MARKET.stallGrowth` times more. */
  cost: number;
  stageRequired: number;
  products: string[];
}

/** In the order they stand on the square: four along the front, two by the hall. */
export const STALLS: StallDef[] = [
  { id: 'bakery', name: 'Fırıncı', keeper: 'Hacer', icon: 'bread', color: 0xe0902f, cost: 400, stageRequired: 1, products: ['wheat', 'flour', 'bread', 'noodles', 'rice', 'sugar', 'cake'] },
  { id: 'dairy', name: 'Sütçü', keeper: 'Nuri', icon: 'cheese', color: 0x4a93cf, cost: 40_000, stageRequired: 2, products: ['milk', 'cheese', 'duck_egg', 'ice_cream', 'breakfast'] },
  { id: 'greens', name: 'Manav', keeper: 'Songül', icon: 'tomato', color: 0x4f9f45, cost: 3e6, stageRequired: 3, products: ['apple', 'juice', 'tomato', 'canned', 'beet', 'olive', 'olive_oil'] },
  { id: 'fish', name: 'Balıkçı', keeper: 'Temel', icon: 'fish', color: 0x1f9a9a, cost: 80_000, stageRequired: 2, products: ['fish', 'smoked_fish', 'trout', 'sea_salt'] },
  { id: 'dry', name: 'Kuruyemişçi', keeper: 'Rıza', icon: 'seeds', color: 0xc8452f, cost: 150_000, stageRequired: 2, products: ['sunflower', 'seeds', 'honey', 'chestnut', 'candied_chestnut', 'tea_leaf', 'tea', 'pekmez', 'mineral_water'] },
  { id: 'craft', name: 'El İşi', keeper: 'Gülizar', icon: 'yarn', color: 0x8a62b8, cost: 2e7, stageRequired: 3, products: ['wool', 'yarn', 'sweater', 'pottery', 'marble'] },
];

export const STALL_MAP = Object.fromEntries(STALLS.map((s) => [s.id, s])) as Record<StallId, StallDef>;
/** Which stall sells a product. */
export const STALL_OF: Record<string, StallId> = Object.fromEntries(STALLS.flatMap((s) => s.products.map((p) => [p, s.id])));

export const MARKET = {
  maxStall: 8,
  /** Price of a stall's goods per level. */
  stallBonus: 0.06,
  stallGrowth: 30,
  /** Stall level n needs the market at n × this. */
  levelsPerStall: 5,
  /** Goods in favour: from this market level on, new ones every few minutes. */
  hotLevel: 5,
  hotSeconds: 300,
  hotBonus: 0.5,
  /** The fair the player calls. */
  fairLevel: 10,
  fairMult: 2,
  fairSeconds: 90,
  fairRestSeconds: 600,
};
