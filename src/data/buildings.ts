import type { BuildingDef, Milestone } from './types';

/** Shared milestone ladder for production buildings. */
const PRODUCER_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 2, tier: 1 },
  { level: 25, speedMult: 2, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 2 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
  { level: 250, outputMult: 3 },
];

/** Storage: outputMult multiplies capacity. */
const STORAGE_MILESTONES: Milestone[] = [
  { level: 10, outputMult: 2, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

/** Truck: outputMult = capacity, speedMult = trip speed. */
const TRUCK_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 1.5, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, speedMult: 1.5, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

const MARKET_MILESTONES: Milestone[] = [
  { level: 10, outputMult: 1.5, tier: 1 },
  { level: 25, outputMult: 1.5, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 2 },
];

/** Port: outputMult = ship capacity, speedMult = voyage speed, priceMult = export price. */
const PORT_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 1.5, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, speedMult: 1.5, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'farmhouse', name: 'Çiftlik Evi', chain: 'core', kind: 'hq',
    description: 'Şirketinizin kalbi. Çiftliğin gelişim aşamasını ve uzun vadeli hedefleri buradan izleyin.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 0, growth: 1, maxLevel: 1 },
    milestones: [], model: 'farmhouse', position: [-9, -15], rotation: 0.35, radius: 6,
  },
  {
    id: 'wheat_field', name: 'Buğday Tarlası', chain: 'bread', kind: 'producer',
    description: 'Altın başaklar. Her şey burada başlar.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 12, growth: 1.16, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'wheat', amount: 4 }], cycleTime: 5 },
    worker: { name: 'Hasan', title: 'Tarla İşçisi', cost: 60, description: 'Başakları otomatik hasat eder ve yeniden eker.' },
    manager: { name: 'Zeynep', title: 'Tarla Şefi', cost: 3_000, levelRequired: 25, description: 'Ekim planlamasıyla üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'wheatField', position: [-24, -1], rotation: 0, radius: 11,
  },
  {
    id: 'silo', name: 'Ambar', chain: 'core', kind: 'storage',
    description: 'Buğday, süt, elma ve domates gibi ham ürünleri saklar. Dolduğunda üretim durur.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 25, growth: 1.18, maxLevel: 300 },
    storage: { categories: ['raw'], baseCapacity: 60, perLevel: 40 },
    manager: { name: 'Mehmet', title: 'Ambar Sorumlusu', cost: 2_500, levelRequired: 15, description: 'Akıllı istifleme ile kapasiteyi artırır.', effect: { type: 'capacity', mult: 1.5 } },
    milestones: STORAGE_MILESTONES, model: 'silo', position: [-8, 6], rotation: 0, radius: 4.5,
  },
  {
    id: 'mill', name: 'Değirmen', chain: 'bread', kind: 'producer',
    description: 'Buğdayı una öğütür. Un, ham buğdaydan çok daha değerlidir.',
    stageRequired: 1, requires: ['wheat_field'], buildCost: 120,
    upgrade: { baseCost: 60, growth: 1.17, maxLevel: 300 },
    recipe: { inputs: [{ product: 'wheat', amount: 2 }], outputs: [{ product: 'flour', amount: 1 }], cycleTime: 4 },
    worker: { name: 'Ayşe', title: 'Değirmenci', cost: 500, description: 'Taşları döndürür, unu otomatik toplar.' },
    manager: { name: 'Kemal', title: 'Değirmen Ustası', cost: 20_000, levelRequired: 25, description: 'Yeni taşlarla öğütmeyi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'mill', position: [1, -7], rotation: -0.4, radius: 5.5,
  },
  {
    id: 'bakery', name: 'Fırın', chain: 'bread', kind: 'producer',
    description: 'Unu sıcak, çıtır ekmeğe dönüştürür.',
    stageRequired: 1, requires: ['mill'], buildCost: 1_200,
    upgrade: { baseCost: 500, growth: 1.18, maxLevel: 300 },
    recipe: { inputs: [{ product: 'flour', amount: 3 }], outputs: [{ product: 'bread', amount: 1 }], cycleTime: 6 },
    worker: { name: 'Fatma', title: 'Fırıncı', cost: 5_000, description: 'Hamuru yoğurur, ekmekleri otomatik çıkarır.' },
    manager: { name: 'Ahmet', title: 'Baş Fırıncı', cost: 200_000, levelRequired: 25, description: 'Taş fırın tekniğiyle pişirmeyi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'bakery', position: [11, 3], rotation: -0.25, radius: 5,
  },
  {
    id: 'warehouse', name: 'Depo', chain: 'core', kind: 'storage',
    description: 'Un, ekmek, peynir, meyve suyu ve konserve gibi işlenmiş ürünleri saklar.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 60, growth: 1.18, maxLevel: 300 },
    storage: { categories: ['goods'], baseCapacity: 40, perLevel: 30 },
    manager: { name: 'Elif', title: 'Depo Müdürü', cost: 6_000, levelRequired: 15, description: 'Raf düzenini yeniden kurarak kapasiteyi artırır.', effect: { type: 'capacity', mult: 1.5 } },
    milestones: STORAGE_MILESTONES, model: 'warehouse', position: [2, 13], rotation: 0.1, radius: 5,
  },
  {
    id: 'truck_depot', name: 'Nakliye', chain: 'core', kind: 'logistics',
    description: 'Kamyon ürünleri depodan pazara taşır. En değerli ürünler önce yüklenir.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 30, growth: 1.18, maxLevel: 300 },
    logistics: { baseCapacity: 12, perLevel: 8, tripTime: 10 },
    worker: { name: 'Murat', title: 'Kamyon Şoförü', cost: 200, description: 'Mal birikince kamyonu otomatik yola çıkarır.' },
    manager: { name: 'Selin', title: 'Lojistik Müdürü', cost: 8_000, levelRequired: 25, description: 'Rota planlamasıyla seferleri hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: TRUCK_MILESTONES, model: 'truckDepot', position: [13, 15], rotation: -0.2, radius: 4.5,
  },
  {
    id: 'market', name: 'Kasaba Pazarı', chain: 'core', kind: 'market',
    description: 'Ürünleriniz burada satılır. Pazarı geliştirmek tüm satış fiyatlarını artırır.',
    stageRequired: 1, requires: [], buildCost: 0,
    upgrade: { baseCost: 200, growth: 1.22, maxLevel: 200 },
    market: { priceBonusPerLevel: 0.06 },
    manager: { name: 'Deniz', title: 'Pazarlama Müdürü', cost: 15_000, levelRequired: 10, description: 'Marka bilinirliğiyle tüm fiyatları artırır.', effect: { type: 'price', mult: 1.25 } },
    milestones: MARKET_MILESTONES, model: 'market', position: [47, 25], rotation: -0.5, radius: 7,
  },
  {
    id: 'cow_barn', name: 'İnek Ahırı', chain: 'dairy', kind: 'producer',
    description: 'Mutlu inekler buğdayla beslenir ve taze süt verir.',
    stageRequired: 2, requires: ['wheat_field'], buildCost: 40_000,
    upgrade: { baseCost: 900, growth: 1.18, maxLevel: 300 },
    recipe: { inputs: [{ product: 'wheat', amount: 2 }], outputs: [{ product: 'milk', amount: 1 }], cycleTime: 6 },
    worker: { name: 'Ali', title: 'Çoban', cost: 60_000, description: 'İnekleri besler ve sütü otomatik sağar.' },
    manager: { name: 'Gül', title: 'Veteriner', cost: 2_400_000, levelRequired: 25, description: 'Sağlıklı inekler daha hızlı süt verir.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'cowBarn', position: [-26, 23], rotation: 0.3, radius: 9,
  },
  {
    id: 'creamery', name: 'Mandıra', chain: 'dairy', kind: 'producer',
    description: 'Sütü olgun, değerli peynire dönüştürür.',
    stageRequired: 2, requires: ['cow_barn'], buildCost: 150_000,
    upgrade: { baseCost: 5_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [{ product: 'milk', amount: 4 }], outputs: [{ product: 'cheese', amount: 1 }], cycleTime: 8 },
    worker: { name: 'Hatice', title: 'Peynir Ustası', cost: 250_000, description: 'Kazanları karıştırır, peyniri otomatik kalıplar.' },
    manager: { name: 'Burak', title: 'Kalite Şefi', cost: 10_000_000, levelRequired: 25, description: 'Olgunlaştırma sürecini kısaltır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'creamery', position: [-9, 25], rotation: -0.15, radius: 5,
  },
  {
    id: 'orchard', name: 'Elma Bahçesi', chain: 'fruit', kind: 'producer',
    description: 'Kırmızı, sulu elmalar. Hem satılır hem meyve suyu olur.',
    stageRequired: 3, requires: [], buildCost: 3_000_000,
    upgrade: { baseCost: 50_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'apple', amount: 2 }], cycleTime: 8 },
    worker: { name: 'Emre', title: 'Bahçıvan', cost: 5_000_000, description: 'Elmaları otomatik toplar ve ağaçları budar.' },
    manager: { name: 'Leyla', title: 'Ziraat Mühendisi', cost: 200_000_000, levelRequired: 25, description: 'Damla sulama ile hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'orchard', position: [13, -25], rotation: 0, radius: 10,
  },
  {
    id: 'juicer', name: 'Meyve Suyu Tesisi', chain: 'fruit', kind: 'producer',
    description: 'Elmaları sıkar, şişeler ve yüksek fiyatla satılacak hale getirir.',
    stageRequired: 3, requires: ['orchard'], buildCost: 10_000_000,
    upgrade: { baseCost: 120_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'apple', amount: 3 }], outputs: [{ product: 'juice', amount: 1 }], cycleTime: 10 },
    worker: { name: 'Can', title: 'Hat Operatörü', cost: 20_000_000, description: 'Sıkma hattını otomatik çalıştırır.' },
    manager: { name: 'Ece', title: 'Fabrika Müdürü', cost: 800_000_000, levelRequired: 25, description: 'Yeni şişeleme hattıyla üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'juicer', position: [19, -7], rotation: 0, radius: 5.5,
  },
  {
    id: 'greenhouse', name: 'Sera', chain: 'veggie', kind: 'producer',
    description: 'Cam altında, mevsim dinlemeden olgunlaşan domatesler.',
    stageRequired: 4, requires: [], buildCost: 25_000_000_000,
    upgrade: { baseCost: 2_000_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'tomato', amount: 2 }], cycleTime: 10 },
    worker: { name: 'Sevgi', title: 'Sera Bahçıvanı', cost: 40_000_000_000, description: 'Fideleri bakar, domatesleri otomatik toplar.' },
    manager: { name: 'Orhan', title: 'İklim Uzmanı', cost: 1_500_000_000_000, levelRequired: 25, description: 'Isı ve nem kontrolüyle hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'greenhouse', position: [-25, -19], rotation: 0.3, radius: 6,
  },
  {
    id: 'cannery', name: 'Konserve Fabrikası', chain: 'veggie', kind: 'producer',
    description: 'Domatesleri pişirir, kavanozlar ve uzun ömürlü, pahalı konserveye çevirir.',
    stageRequired: 4, requires: ['greenhouse'], buildCost: 80_000_000_000,
    upgrade: { baseCost: 5_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'tomato', amount: 3 }], outputs: [{ product: 'canned', amount: 1 }], cycleTime: 12 },
    worker: { name: 'Yusuf', title: 'Hat Şefi', cost: 150_000_000_000, description: 'Kazanları ve kapak makinesini otomatik çalıştırır.' },
    manager: { name: 'Derya', title: 'Üretim Direktörü', cost: 6_000_000_000_000, levelRequired: 25, description: 'Yeni dolum hattıyla üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'cannery', position: [6, 28], rotation: -0.1, radius: 5.5,
  },
  {
    id: 'port', name: 'Liman', chain: 'export', kind: 'port',
    description: 'Kargo gemisi ürünleri yurt dışına taşır. İhracat fiyatları ülkelerin talebine göre dalgalanır, genelde pazardan çok daha yüksektir.',
    stageRequired: 4, requires: ['truck_depot'], buildCost: 120_000_000_000,
    upgrade: { baseCost: 3_000_000, growth: 1.18, maxLevel: 300 },
    port: { baseCapacity: 150, perLevel: 60, tripTime: 40, priceBonusPerLevel: 0.01 },
    worker: { name: 'Rıza', title: 'Kaptan', cost: 200_000_000_000, description: 'Ambar yeterince dolunca gemiyi kendiliğinden yola çıkarır.' },
    manager: { name: 'Nil', title: 'İhracat Müdürü', cost: 8_000_000_000_000, levelRequired: 25, description: 'Uzun vadeli sözleşmelerle ihracat fiyatlarını artırır.', effect: { type: 'price', mult: 1.25 } },
    milestones: PORT_MILESTONES, model: 'port', position: [24, 37], rotation: 0, radius: 6,
  },
];

export const BUILDING_MAP: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
