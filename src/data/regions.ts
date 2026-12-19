/**
 * Map regions. The world is a patchwork around the home valley: the four
 * regions beside it (v0.15) open one per stage; from stage 6 (v0.16) the
 * four corners between them and an outer ring of four more follow, each
 * reached through its neighbours (`requires`).
 * Each region gives a permanent (per run) profit bonus and a one-off gem
 * reward, lifts its fog veil and widens the camera's range.
 *
 * Coordinates are world metres: x runs screen-down (south), z screen-left.
 * `rect` is [minX, minZ, maxX, maxZ]. Future chains go into a region by
 * setting `region` on their building definitions.
 */
export type RegionScenery =
  | 'home' | 'plains' | 'forest' | 'lake' | 'highland'
  // v0.16: the corners between the first four regions, and the outer ring
  | 'vineyard' | 'canyon' | 'falls' | 'peak' | 'coast' | 'quarry' | 'paddy' | 'springs';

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
  /** Regions that must be owned first (the neighbours it is reached through). */
  requires?: string[];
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
  // ---- v0.16 corners (between two of the first four regions) ----
  {
    id: 'vineyard', name: 'Bağ Tepeleri', scenery: 'vineyard',
    description: 'Güneşe bakan yamaçlarda sıra sıra asmalar, selviler ve fıçıları dolu taş bir bağ evi.',
    rect: [64, 54, 128, 118], view: [62, 48, 116, 108], sign: [69, 60],
    stageRequired: 6, requires: ['plains', 'lake'], cost: 6e19, profitMult: 1.06, gems: 30, color: '#9b4f8a',
  },
  {
    id: 'canyon', name: 'Peri Bacaları', scenery: 'canyon',
    description: 'Rüzgârın yonttuğu kızıl kayalar, külahlı peri bacaları ve kayaya oyulmuş kapılar.',
    rect: [64, -122, 128, -58], view: [62, -112, 116, -45], sign: [69, -63],
    stageRequired: 6, requires: ['plains', 'highland'], cost: 2e20, profitMult: 1.08, gems: 35, color: '#d9814f',
  },
  {
    id: 'falls', name: 'Şelale Vadisi', scenery: 'falls',
    description: 'Yosunlu kayalıklardan dökülen bir şelale, serin bir gölet ve üstünden geçen asma köprü.',
    rect: [-124, 54, -60, 118], view: [-114, 48, -58, 108], sign: [-66, 60],
    stageRequired: 6, requires: ['forest', 'lake'], cost: 6e20, profitMult: 1.1, gems: 40, color: '#3fa79a',
  },
  {
    id: 'peak', name: 'Karlı Zirve', scenery: 'peak',
    description: 'Karla örtülü bir doruk, buz tutmuş gölet, karlı çamlar ve bacası tüten bir dağ evi.',
    rect: [-124, -122, -60, -58], view: [-114, -112, -58, -45], sign: [-66, -63],
    stageRequired: 6, requires: ['forest', 'highland'], cost: 1.5e21, profitMult: 1.12, gems: 45, color: '#a9c6e8',
  },
  // ---- v0.16 outer ring (beyond the first four regions) ----
  {
    id: 'coast', name: 'Mavi Körfez', scenery: 'coast',
    description: 'Ovanın ötesinde dağların arasına sokulan bir körfez: kumsal, deniz feneri, iskele ve balıkçı tekneleri.',
    rect: [128, -58, 192, 54], view: [114, -45, 176, 48], sign: [133, 6],
    stageRequired: 6, requires: ['plains'], cost: 4e21, profitMult: 1.15, gems: 50, color: '#2f86c9',
  },
  {
    id: 'paddy', name: 'Çeltik Basamakları', scenery: 'paddy',
    description: 'Nehrin suladığı basamak basamak çeltik tarlaları, sudan yansıyan gökyüzü ve sazdan kulübeler.',
    rect: [-60, 118, 64, 182], view: [-58, 106, 62, 170], sign: [-8, 123],
    stageRequired: 6, requires: ['lake'], cost: 1e22, profitMult: 1.18, gems: 60, color: '#8ccf6a',
  },
  {
    id: 'quarry', name: 'Mermer Ocağı', scenery: 'quarry',
    description: 'Basamaklı beyaz mermer ocağı, vinçler, kesilmiş bloklar ve şehre giden yolun geçtiği vadi.',
    rect: [-188, -58, -124, 54], view: [-176, -45, -112, 48], sign: [-129, -12],
    stageRequired: 6, requires: ['forest'], cost: 3e22, profitMult: 1.2, gems: 70, color: '#c8c3b8',
  },
  {
    id: 'springs', name: 'Beyaz Travertenler', scenery: 'springs',
    description: 'Bembeyaz kireç basamaklarında turkuaz sıcak su havuzları ve yükselen buhar.',
    rect: [-60, -186, 64, -122], view: [-58, -176, 62, -110], sign: [-4, -127],
    stageRequired: 6, requires: ['highland'], cost: 8e22, profitMult: 1.25, gems: 80, color: '#7fd3e0',
  },
];

export const REGION_MAP: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

/** The whole world: terrain extent and centre. */
export const WORLD = {
  centerX: 2,
  centerZ: -2,
  /** Terrain side length in metres (mountains ring the regions). */
  size: 520,
};
