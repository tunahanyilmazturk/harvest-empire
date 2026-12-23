import { REGIONS, HOME_REGION } from './regions';

/**
 * Districts (v0.44): the home valley is laid out street by street and every
 * street belongs to one production chain. The same list orders the farm
 * menu, the panel's previous/next buttons and the wooden signs in the world.
 * Each region beyond the valley is a district of its own.
 */
export interface DistrictDef {
  id: string;
  name: string;
  color: string;
  buildings: string[];
  /** Where its sign stands in the valley [x, z]. */
  sign?: [number, number];
  /** Region it belongs to (undefined: home valley). */
  region?: string;
}

const HOME: DistrictDef[] = [
  { id: 'center', name: 'Çiftlik Merkezi', color: '#6fbf4b', buildings: ['farmhouse', 'silo', 'warehouse'], sign: [-9.8, 18.2] },
  { id: 'city', name: 'Şehir Merkezi', color: '#1f8f8a', buildings: [], sign: [-12.9, -16] },
  { id: 'bread', name: 'Ekmek Sokağı', color: '#f5b82e', buildings: ['wheat_field', 'mill', 'bakery'], sign: [-0.4, 2.3] },
  { id: 'town', name: 'Kasaba ve Nakliye', color: '#4a8cc0', buildings: ['truck_depot', 'market', 'rail_station', 'port'], sign: [58.4, 22.6] },
  { id: 'dairy', name: 'Süt Mahallesi', color: '#5fb6e0', buildings: ['cow_barn', 'creamery'], sign: [-18.4, 15.2] },
  { id: 'fish', name: 'Balıkçı Kıyısı', color: '#3a9bb0', buildings: ['fishing_pier', 'smokehouse'], sign: [37.2, -23] },
  { id: 'fruit', name: 'Meyve Bahçesi', color: '#c8452f', buildings: ['orchard', 'juicer'], sign: [-28.4, 28.2] },
  { id: 'wool', name: 'Yün Sokağı', color: '#8a7bc8', buildings: ['sheep_farm', 'spinning_mill', 'textile'], sign: [-9.8, 31.2] },
  { id: 'veggie', name: 'Sera Sokağı', color: '#e0703f', buildings: ['greenhouse', 'cannery'], sign: [-21.2, -10.8] },
  { id: 'sugar', name: 'Şeker Kıyısı', color: '#d9719a', buildings: ['beet_field', 'sugar_mill', 'patisserie'], sign: [37.4, 3] },
  { id: 'breakfast', name: 'Kahvaltı Caddesi', color: '#c98a2e', buildings: ['apiary', 'olive_grove', 'oil_press', 'breakfast_house'], sign: [-21.4, -32.3] },
];

const FAR: Record<string, string[]> = {
  plains: ['sunflower_field', 'seed_roastery'], forest: ['chestnut_grove', 'chestnut_confectioner'], lake: ['duck_farm', 'noodle_house'],
  highland: ['tea_garden', 'tea_factory'], vineyard: ['pekmez_house'], canyon: ['pottery_workshop'], falls: ['trout_farm'], peak: ['ice_cream_parlor'],
  coast: ['salt_works'], paddy: ['rice_mill'], quarry: ['marble_workshop'], springs: ['mineral_water_plant'],
};

export const DISTRICTS: DistrictDef[] = [
  ...HOME,
  ...REGIONS.filter((r) => r.id !== HOME_REGION).map((r) => ({ id: r.id, name: r.name, color: r.color, buildings: FAR[r.id] ?? [], region: r.id })),
];

export const DISTRICT_OF: Record<string, DistrictDef> = Object.fromEntries(DISTRICTS.flatMap((d) => d.buildings.map((b) => [b, d])));
