import type { IconId } from './types';

/**
 * The public buildings of Çınarkent (v0.59, in the city itself since v0.62):
 * eight of them, raised level by level with the farm's help. Homes bring people, services keep
 * them happy, and happy people pay a tax on everything the farm sells. Every
 * building also helps the farm in its own way.
 *
 * They are not production buildings: no recipe, staff or cart. Two levels open
 * with every farm stage, and none can outgrow the town hall.
 */
export type CityId = 'city_hall' | 'city_homes' | 'city_bazaar' | 'city_mosque' | 'city_police' | 'city_fire' | 'city_school' | 'city_hospital';
export type CityPerk = 'price' | 'offline' | 'trips' | 'storage' | 'orders' | 'speed';
export type CityEventKind = 'theft' | 'fire' | 'sick';

export interface CityDef {
  id: CityId; name: string; icon: IconId; description: string;
  /** Town hall level that opens it. */
  hall: number;
  /** Price compared with the level's table price. */
  weight: number;
  /** What it gives the townspeople. */
  service?: string;
  perk?: { type: CityPerk; perLevel: number; text: string };
  /** Emergencies its crew answers. */
  answers?: CityEventKind;
  position: [number, number];
  /** Own ground around the position [x0, z0, x1, z1]. */
  footprint: [number, number, number, number];
  radius: number;
}

export const CITY: CityDef[] = [
  { id: 'city_hall', name: 'Belediye', icon: 'city', hall: 0, weight: 1.4, description: 'Şehrin kalbi. Hiçbir bina belediyeden yüksek seviyeye çıkamaz.', position: [-103, 6.8], footprint: [-4, -2.8, 4, 2.9], radius: 5 },
  { id: 'city_homes', name: 'Konutlar', icon: 'home', hall: 1, weight: 1, description: 'Yeni evler, yeni komşular. Nüfus arttıkça vergi de artar.', position: [-103, -38.8], footprint: [-6.8, -2.4, 6.8, 2.4], radius: 7 },
  { id: 'city_bazaar', name: 'Ana Pazar', icon: 'market', hall: 1, weight: 1.2, service: 'Alışveriş', description: 'Kubbeli çarşı ve sokak tezgâhları. Şehrin alışverişi burada döner.', perk: { type: 'price', perLevel: 0.01, text: 'satış fiyatı' }, position: [-81, -15.8], footprint: [-6, -2.4, 6, 2.5], radius: 6.4 },
  { id: 'city_mosque', name: 'Cami', icon: 'mosque', hall: 2, weight: 1.2, service: 'Huzur', description: 'Avlusu, şadırvanı ve minareleriyle şehrin buluşma yeri. Sen yokken de bereket sürer.', perk: { type: 'offline', perLevel: 600, text: 'çevrimdışı süre' }, position: [-81, 4.9], footprint: [-5.8, -4.6, 5.8, 4.8], radius: 7 },
  { id: 'city_police', name: 'Karakol', icon: 'police', hall: 3, weight: 1, service: 'Güvenlik', answers: 'theft', description: 'Yollar güvenli, trafik akıcı. Hırsızlık ihbarlarına ekip yollar.', perk: { type: 'trips', perLevel: 0.02, text: 'kamyon hızı' }, position: [-77, -39.1], footprint: [-3, -2.7, 3, 2.8], radius: 4.2 },
  { id: 'city_fire', name: 'İtfaiye', icon: 'fire', hall: 4, weight: 1, service: 'Yangın güvenliği', answers: 'fire', description: 'Depolar emin ellerde, daha çok mal saklanır. Yangına kırmızı araç koşar.', perk: { type: 'storage', perLevel: 0.04, text: 'depo kapasitesi' }, position: [-86.3, -39.1], footprint: [-3.4, -2.7, 3.4, 2.8], radius: 4.6 },
  { id: 'city_school', name: 'Okul', icon: 'school', hall: 5, weight: 1, service: 'Eğitim', description: 'Çocuklar okulda, dükkânlar hesabını bilir. Siparişler daha iyi öder.', perk: { type: 'orders', perLevel: 0.05, text: 'sipariş ödülü' }, position: [-103, -16.2], footprint: [-3.2, -2.4, 3.2, 2.5], radius: 4.4 },
  { id: 'city_hospital', name: 'Hastane', icon: 'hospital', hall: 6, weight: 1.3, service: 'Sağlık', answers: 'sick', description: 'Sağlıklı işçi hızlı çalışır. Acil çağrılara ambulans yetişir.', perk: { type: 'speed', perLevel: 0.01, text: 'üretim hızı' }, position: [-103, 28.8], footprint: [-4.3, -2.8, 4.3, 2.9], radius: 5.2 },
];
export const CITY_MAP = Object.fromEntries(CITY.map((c) => [c.id, c])) as Record<CityId, CityDef>;
export const isCity = (id: string): id is CityId => id in CITY_MAP;

export const CITY_RULES = {
  maxLevel: 12,
  /** Levels a new generation finds standing. */
  keptLevel: 2,
  /** Levels each farm stage allows. */
  levelsPerStage: 2,
  /** Price of level 1, 2, 3 …: two steps for every stage. */
  costs: [2.5e3, 1e4, 2e5, 1.5e6, 8e8, 7e9, 3e12, 3e13, 2e16, 8e17, 5e21, 1e23],
  /** People at each level of the homes; a service of the same level serves as many. */
  people: [0, 60, 140, 280, 520, 900, 1500, 2400, 3800, 6000, 9500, 15000, 24000],
  /** Happiness without any service, and the level at which a new look is built. */
  baseMood: 0.4,
  tiers: [1, 3, 6, 9],
  /** Share of every sale paid as tax, per level of the homes, at full happiness. */
  taxPerLevel: 0.01,
  /** Town hall level at which the collector starts, and how often they come. */
  collectorLevel: 5, collectorSeconds: 60,
  /** Emergencies: how often, how long they wait, how fast the crew drives, what they pay (seconds of income). */
  event: { everySeconds: [220, 380], waitSeconds: 150, speed: 14, workSeconds: 4, goldSeconds: 50, minGold: 200, gemChance: 0.35 },
} as const;
