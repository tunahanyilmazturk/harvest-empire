/**
 * Map regions (v0.15). The world is a 3×3-ish patchwork around the home
 * valley: four regions can be bought with gold once their stage is reached.
 * Each region gives a permanent (per run) profit bonus and a one-off gem
 * reward, lifts its fog veil and widens the camera's range.
 *
 * Coordinates are world metres: x runs screen-down (south), z screen-left.
 * `rect` is [minX, minZ, maxX, maxZ]. Future chains go into a region by
 * setting `region` on their building definitions.
 */
export type RegionScenery = 'home' | 'plains' | 'forest' | 'lake' | 'highland';

export interface RegionDef {
  id: string;
  name: string;
  description: string;
  scenery: RegionScenery;
  /** Land rectangle [minX, minZ, maxX, maxZ]. */
  rect: [number, number, number, number];
  /** Camera target range while owned [minX, minZ, maxX, maxZ]. */
  view: [number, number, number, number];
  /** "For sale" sign and label anchor, on the side facing the home valley. */
  sign: [number, number];
  stageRequired: number;
  cost: number;
  /** Profit multiplier while owned (multiplies with the others). */
  profitMult: number;
  /** One-off gems when bought. */
  gems: number;
  /** Map colour in the region screen. */
  color: string;
}

export const HOME_REGION = 'home';

export const REGIONS: RegionDef[] = [
  {
    id: 'home', name: 'Ana Vadi', scenery: 'home',
    description: 'Çiftliğin doğduğu vadi: tarlalar, fabrikalar, nehir ve kasaba.',
    rect: [-60, -58, 64, 54], view: [-58, -45, 62, 48], sign: [0, 0],
    stageRequired: 1, cost: 0, profitMult: 1, gems: 0, color: '#8fcf5c',
  },
  {
    id: 'plains', name: 'Nehir Ötesi Ovası', scenery: 'plains',
    description: 'Kasabanın ardındaki verimli ova: buğday denizleri, eski bir yel değirmeni ve saman balyaları.',
    rect: [64, -58, 128, 54], view: [62, -45, 116, 48], sign: [69, 6],
    stageRequired: 2, cost: 750_000, profitMult: 1.05, gems: 5, color: '#e6c75a',
  },
  {
    id: 'forest', name: 'Çam Ormanı', scenery: 'forest',
    description: 'Demiryolunun ötesinde sık çamlar, kütük yığınları ve bir oduncu kulübesi.',
    rect: [-124, -58, -60, 54], view: [-114, -45, -58, 48], sign: [-66, -12],
    stageRequired: 3, cost: 500_000_000, profitMult: 1.08, gems: 10, color: '#3f8f4e',
  },
  {
    id: 'lake', name: 'Göl Kıyısı', scenery: 'lake',
    description: 'Nehrin beslediği berrak göl: sazlıklar, iskele, kayıklar ve kumsal.',
    rect: [-60, 54, 64, 118], view: [-58, 48, 62, 108], sign: [-8, 60],
    stageRequired: 4, cost: 3_000_000_000_000, profitMult: 1.1, gems: 15, color: '#5cb8e0',
  },
  {
    id: 'highland', name: 'Yayla', scenery: 'highland',
    description: 'Serin tepeler, taş çitler, otlayan sürüler ve bulutlara yakın bir gözetleme kulesi.',
    rect: [-60, -122, 64, -58], view: [-58, -112, 62, -45], sign: [-4, -63],
    stageRequired: 5, cost: 10_000_000_000_000_000, profitMult: 1.12, gems: 25, color: '#b59bd6',
  },
];

export const REGION_MAP: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

/** The whole world: terrain extent and centre. */
export const WORLD = {
  centerX: 2,
  centerZ: -2,
  /** Terrain side length in metres (mountains ring the regions). */
  size: 440,
};
