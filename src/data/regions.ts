import type { CityPerk } from './city';

/**
 * Map regions (relaid in v0.62). Five by five tiles with the main city,
 * Çınarkent, exactly in the middle, and the bay one step further south. The
 * village with the farm is the tile beside the city; every other tile is
 * reached by a road that leads back to the city. The four regions round the
 * village open one per stage; from stage 6 the rest follow, each through its
 * neighbours (`requires`). The twelve far lands have a lasting effect (`perk`).
 * Each region gives a permanent (per run) profit bonus and a one-off gem
 * reward, lifts its fog veil and widens the camera's range.
 *
 *   x \ z    -154         -90         -2         86         150
 *   -220    desert     balloons    quarry    lavender     isles
 *   -156  observatory    wind      forest     castle     sequoia
 *    -92    glacier      peak       CITY       falls      marsh
 *      2    springs    highland   VILLAGE      lake       paddy
 *     96    volcano     canyon     plains    vineyard     ruins
 *    160                            coast
 *
 * Since v0.63 every region is a real place of Türkiye. The ids and scenery keys
 * stayed (saves use them), so `isles` is İstanbul and `volcano` is Ağrı Dağı.
 * The farm world keeps its square of tiles; the map screen draws the country
 * itself, with each place at its `geo`.
 *
 * Coordinates are world metres: x runs screen-down (south), z screen-left.
 * `rect` is [minX, minZ, maxX, maxZ]. Future chains go into a region by
 * setting `region` on their building definitions.
 */
export type RegionScenery =
  | 'home' | 'city' | 'plains' | 'forest' | 'lake' | 'highland'
  // v0.16: the corners between the first four regions, and the outer ring
  | 'vineyard' | 'canyon' | 'falls' | 'peak' | 'coast' | 'quarry' | 'paddy' | 'springs'
  // v0.60: the far lands that fill the map out to a square
  | 'lavender' | 'balloons' | 'ruins' | 'marsh' | 'castle' | 'wind' | 'glacier' | 'volcano' | 'isles' | 'desert' | 'sequoia' | 'observatory';

export interface RegionDef {
  id: string;
  name: string;
  description: string;
  scenery: RegionScenery;
  /** Province and region of Türkiye. */
  where: string;
  /** Longitude and latitude on the map screen (v0.63): the real place, or a step beside it where the west is crowded. */
  geo: [number, number];
  /** Land rectangle [minX, minZ, maxX, maxZ]. */
  rect: [number, number, number, number];
  /** Camera target range while owned [minX, minZ, maxX, maxZ]. */
  view: [number, number, number, number];
  /** "For sale" sign and label anchor, on the side facing the village. */
  sign: [number, number];
  stageRequired: number;
  /** Regions that must be owned first (the neighbours it is reached through). */
  requires?: string[];
  cost: number;
  /** Profit multiplier while owned (multiplies with the others). */
  profitMult: number;
  /** A lasting effect of the far lands (v0.60), added to the town's effect of the same kind. */
  perk?: { type: CityPerk; amount: number; text: string };
  /** One-off gems when bought. */
  gems: number;
  /** Map colour in the region screen. */
  color: string;
}

export const HOME_REGION = 'home';
/** The main city (v0.62): the middle tile of the map. Everybody's, so it is open from the start and never for sale. */
export const CITY_REGION = 'city';
/** Tiles that are always open: the village and the city. */
export const isCore = (id: string): boolean => id === HOME_REGION || id === CITY_REGION;

export const REGIONS: RegionDef[] = [
  {
    id: 'home', name: 'Bereket Köyü', scenery: 'home',
    description: 'Dedenin köyü: tarlalar, fabrikalar, nehir ve nehrin kıyısındaki pazar.',
    where: 'İç Anadolu', geo: [35.2, 40.1],
    rect: [-60, -58, 64, 54], view: [-58, -45, 62, 48], sign: [0, 0],
    stageRequired: 1, cost: 0, profitMult: 1, gems: 0, color: '#8fcf5c',
  },
  {
    id: 'city', name: 'Çınarkent', scenery: 'city',
    description: 'Ana şehir, haritanın tam ortası. Bütün yollar buradan geçer. Belediyesi, çarşısı ve hastanesi senin desteğinle büyür.',
    where: 'İç Anadolu', geo: [32.7, 39.75],
    rect: [-124, -58, -60, 54], view: [-118, -50, -58, 48], sign: [-66, -12],
    stageRequired: 1, cost: 0, profitMult: 1, gems: 0, color: '#1f8f8a',
  },
  {
    id: 'plains', name: 'Konya Ovası', scenery: 'plains',
    description: 'Ülkenin tahıl ambarı: buğday denizleri, eski bir yel değirmeni ve Mevlana\'nın turkuaz kubbesi.',
    where: 'Konya, İç Anadolu', geo: [32.9, 37.55],
    rect: [64, -58, 128, 54], view: [62, -45, 116, 48], sign: [69, 6],
    stageRequired: 2, cost: 750_000, profitMult: 1.05, gems: 5, color: '#e6c75a',
  },
  {
    id: 'forest', name: 'Küre Dağları', scenery: 'forest',
    description: 'Sık çam ormanları, geyikler, kütük yığınları ve ahşap cumbalı Karadeniz konakları.',
    where: 'Kastamonu, Karadeniz', geo: [33.5, 41.35],
    rect: [-188, -58, -124, 54], view: [-176, -45, -112, 48], sign: [-130, -12],
    stageRequired: 3, cost: 500_000_000, profitMult: 1.08, gems: 10, color: '#3f8f4e',
  },
  {
    id: 'lake', name: 'Van Gölü', scenery: 'lake',
    description: 'Ülkenin en büyük gölü: ortasında Akdamar Adası ve kilisesi, kıyısında iskele, sazlık ve kumsal.',
    where: 'Van, Doğu Anadolu', geo: [43.1, 38.45],
    rect: [-60, 54, 64, 118], view: [-58, 48, 62, 108], sign: [-8, 60],
    stageRequired: 4, cost: 3_000_000_000_000, profitMult: 1.1, gems: 15, color: '#5cb8e0',
  },
  {
    id: 'highland', name: 'Ayder Yaylası', scenery: 'highland',
    description: 'Sis inen yeşil yamaçlar, bacası tüten ahşap yayla evleri, otlayan sürüler ve çay bahçeleri.',
    where: 'Rize, Karadeniz', geo: [40.7, 40.85],
    rect: [-60, -122, 64, -58], view: [-58, -112, 62, -45], sign: [-4, -63],
    stageRequired: 5, cost: 10_000_000_000_000_000, profitMult: 1.12, gems: 25, color: '#b59bd6',
  },
  // ---- v0.16 corners (between two of the first four regions) ----
  {
    id: 'vineyard', name: 'Manisa Bağları', scenery: 'vineyard',
    description: 'Güneşe bakan yamaçlarda sultaniye asmaları, selviler ve taş bir bağ evi.',
    where: 'Manisa, Ege', geo: [28.4, 38.95],
    rect: [64, 54, 128, 118], view: [62, 48, 116, 108], sign: [69, 60],
    stageRequired: 6, requires: ['plains', 'lake'], cost: 6e19, profitMult: 1.06, gems: 30, color: '#9b4f8a',
  },
  {
    id: 'canyon', name: 'Nemrut Dağı', scenery: 'canyon',
    description: 'İki bin yıldır gün doğumunu bekleyen dev taş başlar ve ardında çakıl taşından bir kral mezarı.',
    where: 'Adıyaman, Güneydoğu Anadolu', geo: [38.6, 38.05],
    rect: [64, -122, 128, -58], view: [62, -112, 116, -45], sign: [69, -63],
    stageRequired: 6, requires: ['plains', 'highland'], cost: 2e20, profitMult: 1.08, gems: 35, color: '#d9814f',
  },
  {
    id: 'falls', name: 'Düden Şelalesi', scenery: 'falls',
    description: 'Yosunlu kayalıklardan dökülen bir şelale, serin bir gölet ve üstünden geçen asma köprü.',
    where: 'Antalya, Akdeniz', geo: [31.1, 36.98],
    rect: [-124, 54, -60, 118], view: [-114, 48, -58, 108], sign: [-66, 60],
    stageRequired: 6, requires: ['lake'], cost: 6e20, profitMult: 1.1, gems: 40, color: '#3fa79a',
  },
  {
    id: 'peak', name: 'Uludağ', scenery: 'peak',
    description: 'Karlı doruğa tırmanan teleferik, buz tutmuş gölet, karlı çamlar ve bacası tüten bir dağ evi.',
    where: 'Bursa, Marmara', geo: [29.6, 40.0],
    rect: [-124, -122, -60, -58], view: [-114, -112, -58, -45], sign: [-66, -63],
    stageRequired: 6, requires: ['highland'], cost: 1.5e21, profitMult: 1.12, gems: 45, color: '#a9c6e8',
  },
  // ---- v0.16 outer ring (beyond the first four regions) ----
  {
    id: 'coast', name: 'Bodrum', scenery: 'coast',
    description: 'Begonvilli bembeyaz evler, yel değirmeni, kumsal, deniz feneri ve masmavi bir koy.',
    where: 'Muğla, Ege', geo: [28.5, 37.05],
    rect: [128, -58, 192, 54], view: [114, -45, 176, 48], sign: [133, 6],
    stageRequired: 6, requires: ['plains'], cost: 4e21, profitMult: 1.15, gems: 50, color: '#2f86c9',
  },
  {
    id: 'paddy', name: 'Edirne Çeltikleri', scenery: 'paddy',
    description: 'Meriç boyunda göğü yansıtan çeltik tarlaları ve üstlerinde dört minareli Selimiye.',
    where: 'Edirne, Marmara', geo: [26.9, 41.3],
    rect: [-60, 118, 64, 182], view: [-58, 106, 62, 170], sign: [-8, 123],
    stageRequired: 6, requires: ['lake'], cost: 1e22, profitMult: 1.18, gems: 60, color: '#8ccf6a',
  },
  {
    id: 'quarry', name: 'Afyon Ocakları', scenery: 'quarry',
    description: 'Basamaklı beyaz mermer ocağı, vinçler ve kesilmiş bloklar.',
    where: 'Afyonkarahisar, Ege', geo: [30.7, 38.95],
    rect: [-252, -58, -188, 54], view: [-240, -45, -176, 48], sign: [-193, -12],
    stageRequired: 6, requires: ['forest'], cost: 3e22, profitMult: 1.2, gems: 70, color: '#c8c3b8',
  },
  {
    id: 'springs', name: 'Pamukkale', scenery: 'springs',
    description: 'Bembeyaz traverten basamaklarında turkuaz sıcak su havuzları ve yükselen buhar.',
    where: 'Denizli, Ege', geo: [29.65, 37.95],
    rect: [-60, -186, 64, -122], view: [-58, -176, 62, -110], sign: [-4, -127],
    stageRequired: 6, requires: ['highland'], cost: 8e22, profitMult: 1.25, gems: 80, color: '#7fd3e0',
  },
  // ---- v0.60 far lands: the gaps of the outer ring first, then the four far corners ----
  {
    id: 'lavender', name: 'Isparta Lavantaları', scenery: 'lavender',
    description: 'Kuyucak\'ın mor lavanta sıraları, arı kovanları ve mavi panjurlu taş bir çiftlik evi.',
    where: 'Isparta, Akdeniz', geo: [31.35, 38.08],
    rect: [-252, 54, -188, 118], view: [-240, 48, -176, 108], sign: [-194, 60],
    stageRequired: 6, requires: ['quarry'], cost: 2e23, profitMult: 1.25, gems: 90, color: '#9a78d0',
    perk: { type: 'orders', amount: 0.15, text: 'sipariş ödülü' },
  },
  {
    id: 'balloons', name: 'Kapadokya', scenery: 'balloons',
    description: 'Peri bacalarının üstünde süzülen rengârenk balonlar ve kayaya oyulmuş evler.',
    where: 'Nevşehir, İç Anadolu', geo: [34.85, 38.65],
    rect: [-252, -122, -188, -58], view: [-240, -112, -176, -45], sign: [-194, -63],
    stageRequired: 6, requires: ['quarry'], cost: 5e23, profitMult: 1.25, gems: 100, color: '#e88a5a',
    perk: { type: 'trips', amount: 0.1, text: 'kamyon hızı' },
  },
  {
    id: 'ruins', name: 'Efes', scenery: 'ruins',
    description: 'Celsus Kütüphanesi, taş basamaklı büyük tiyatro ve zeytinlerin arasında sütunlu yollar.',
    where: 'İzmir, Ege', geo: [27.55, 38.0],
    rect: [64, 118, 128, 182], view: [62, 106, 116, 170], sign: [69, 124],
    stageRequired: 6, requires: ['vineyard', 'paddy'], cost: 1.2e24, profitMult: 1.25, gems: 110, color: '#d8c08a',
    perk: { type: 'offline', amount: 7200, text: 'çevrimdışı süre' },
  },
  {
    id: 'marsh', name: 'Sultan Sazlığı', scenery: 'marsh',
    description: 'Sığ sularda pembe flamingolar, sazlıklar ve kazıklar üstünde ahşap evler.',
    where: 'Kayseri, İç Anadolu', geo: [36.55, 37.75],
    rect: [-124, 118, -60, 182], view: [-114, 106, -58, 170], sign: [-66, 124],
    stageRequired: 6, requires: ['falls', 'paddy'], cost: 3e24, profitMult: 1.25, gems: 120, color: '#f09ab0',
    perk: { type: 'storage', amount: 0.15, text: 'depo alanı' },
  },
  {
    id: 'castle', name: 'Mardin', scenery: 'castle',
    description: 'Bal rengi taş evler kat kat kaleye tırmanır; surlarda sancaklar dalgalanır.',
    where: 'Mardin, Güneydoğu Anadolu', geo: [41.2, 37.55],
    rect: [-188, 54, -124, 118], view: [-176, 48, -112, 108], sign: [-130, 60],
    stageRequired: 6, requires: ['falls', 'forest'], cost: 7e24, profitMult: 1.3, gems: 130, color: '#a8998a',
    perk: { type: 'price', amount: 0.1, text: 'satış fiyatı' },
  },
  {
    id: 'wind', name: 'Kangal Sırtı', scenery: 'wind',
    description: 'Dev rüzgâr türbinlerinin altında otlayan koyunlar ve başlarında bekleyen Kangal köpekleri.',
    where: 'Sivas, İç Anadolu', geo: [37.6, 39.6],
    rect: [-188, -122, -124, -58], view: [-176, -112, -112, -45], sign: [-130, -63],
    stageRequired: 6, requires: ['peak', 'forest'], cost: 1.6e25, profitMult: 1.3, gems: 140, color: '#8fc4c0',
    perk: { type: 'speed', amount: 0.1, text: 'üretim hızı' },
  },
  {
    id: 'glacier', name: 'Çıldır Gölü', scenery: 'glacier',
    description: 'Kışın donan göl: buzun üstünde atlı kızaklar, buzda balık avı ve karlı taş evler.',
    where: 'Ardahan, Doğu Anadolu', geo: [42.8, 40.95],
    rect: [-124, -186, -60, -122], view: [-114, -176, -58, -110], sign: [-66, -127],
    stageRequired: 6, requires: ['peak', 'springs'], cost: 4e25, profitMult: 1.3, gems: 150, color: '#8fd0ee',
    perk: { type: 'storage', amount: 0.2, text: 'depo alanı' },
  },
  {
    id: 'volcano', name: 'Ağrı Dağı', scenery: 'volcano',
    description: 'Ülkenin çatısı: hiç erimeyen karı, eteğinde İshak Paşa Sarayı ve efsanedeki gemi.',
    where: 'Ağrı, Doğu Anadolu', geo: [43.9, 39.6],
    rect: [64, -186, 128, -122], view: [62, -176, 116, -110], sign: [69, -127],
    stageRequired: 6, requires: ['canyon', 'springs'], cost: 1e26, profitMult: 1.3, gems: 170, color: '#c8452f',
    perk: { type: 'speed', amount: 0.15, text: 'üretim hızı' },
  },
  {
    id: 'isles', name: 'İstanbul', scenery: 'isles',
    description: 'İki kıtayı bağlayan köprü, Kız Kulesi, Galata, camiler, yalılar ve Boğaz\'dan geçen vapurlar.',
    where: 'İstanbul, Marmara', geo: [29.15, 41.15],
    rect: [-252, 118, -188, 182], view: [-240, 106, -176, 170], sign: [-194, 124],
    stageRequired: 6, requires: ['lavender'], cost: 2.5e26, profitMult: 1.35, gems: 200, color: '#38c0c0',
    perk: { type: 'orders', amount: 0.25, text: 'sipariş ödülü' },
  },
  {
    id: 'desert', name: 'Harran', scenery: 'desert',
    description: 'Arı kovanı biçiminde kerpiç evler, palmiyeli bir su başı, deve kervanı ve Göbeklitepe\'nin on iki bin yıllık taşları.',
    where: 'Şanlıurfa, Güneydoğu Anadolu', geo: [38.9, 37.05],
    rect: [-252, -186, -188, -122], view: [-240, -176, -176, -110], sign: [-194, -127],
    stageRequired: 6, requires: ['balloons'], cost: 6e26, profitMult: 1.35, gems: 220, color: '#e8bd62',
    perk: { type: 'trips', amount: 0.15, text: 'kamyon hızı' },
  },
  {
    id: 'sequoia', name: 'Kaz Dağları', scenery: 'sequoia',
    description: 'Ulu ağaçların dallarında evler, asma köprüler ve düzlükte bekleyen Truva Atı.',
    where: 'Çanakkale, Marmara', geo: [27.1, 39.75],
    rect: [-188, 118, -124, 182], view: [-176, 106, -112, 170], sign: [-130, 124],
    stageRequired: 6, requires: ['marsh', 'castle'], cost: 1.5e27, profitMult: 1.35, gems: 240, color: '#4f8a48',
    perk: { type: 'offline', amount: 14400, text: 'çevrimdışı süre' },
  },
  {
    id: 'observatory', name: 'Karakaya Gözlemevi', scenery: 'observatory',
    description: 'Karakaya tepesinde bulutların üstünde bir gözlemevi, dönen kubbesi ve gökyüzünü dinleyen çanaklar.',
    where: 'Erzurum, Doğu Anadolu', geo: [41.2, 39.65],
    rect: [-188, -186, -124, -122], view: [-176, -176, -112, -110], sign: [-130, -127],
    stageRequired: 6, requires: ['wind', 'glacier'], cost: 4e27, profitMult: 1.4, gems: 300, color: '#6a6ac8',
    perk: { type: 'price', amount: 0.2, text: 'satış fiyatı' },
  },
];

export const REGION_MAP: Record<string, RegionDef> = Object.fromEntries(REGIONS.map((r) => [r.id, r]));

/** Every tile the player can buy. */
export const LANDS: RegionDef[] = REGIONS.filter((r) => !isCore(r.id));

/** The whole world: terrain extent and centre. */
export const WORLD = {
  centerX: -30,
  centerZ: -2,
  /** Terrain side length in metres (mountains ring the regions). */
  size: 584,
};
