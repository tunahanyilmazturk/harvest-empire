import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/**
 * Regional chains (v0.17). Every bought region has its own product:
 * the first four regions get a two-building chain each, the stage 6 regions
 * one signature building. They stand in their region (`region`), so the land
 * must be bought before they can be built.
 */

const up = (baseCost: number, growth = 1.2) => ({ baseCost, growth, maxLevel: 300 });
const speed = (mult = 1.5) => ({ type: 'speed' as const, mult });

/** The first four regions: a farm and the workshop that processes its harvest. */
export const REGIONAL: BuildingDef[] = [
  // ---- Konya Ovası (stage 2): sunflowers → roasted seeds
  {
    id: 'sunflower_field', name: 'Ayçiçeği Tarlası', chain: 'plains', kind: 'producer', region: 'plains',
    description: 'Ovanın güneye bakan yamacında başını güneşe çeviren, kocaman ayçiçekleri.',
    stageRequired: 2, requires: [], buildCost: 2_500_000, upgrade: up(30_000, 1.2),
    recipe: { inputs: [], outputs: [{ product: 'sunflower', amount: 2 }], cycleTime: 8 },
    worker: { name: 'Sabri', title: 'Tarla Bekçisi', cost: 3_500_000, description: 'Tablaları keser, ayçiçeklerini otomatik toplar.' },
    manager: { name: 'Nalan', title: 'Tohum Uzmanı', cost: 60_000_000, levelRequired: 25, description: 'Melez tohumlarla hasadı hızlandırır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'sunflowerField', position: [104, 8], rotation: 0, radius: 9, footprint: [-8, -7, 8, 7],
  },
  {
    id: 'seed_roastery', name: 'Çekirdek Kavurmacısı', chain: 'plains', kind: 'producer', region: 'plains',
    description: 'Ayçiçeği tohumlarını tuzlu suya yatırır, döner kazanlarda çıtır çıtır kavurur.',
    stageRequired: 2, requires: ['sunflower_field'], buildCost: 8_000_000, upgrade: up(90_000, 1.21),
    recipe: { inputs: [{ product: 'sunflower', amount: 3 }], outputs: [{ product: 'seeds', amount: 1 }], cycleTime: 9 },
    worker: { name: 'Kadir', title: 'Kavurma Ustası', cost: 12_000_000, description: 'Kazanları çevirir, çekirdekleri otomatik paketler.' },
    manager: { name: 'Pınar', title: 'Lezzet Uzmanı', cost: 200_000_000, levelRequired: 25, description: 'Isıyı tutturur, kavurmayı hızlandırır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'seedRoastery', position: [86, 12], rotation: 0, radius: 6, footprint: [-5, -4, 5, 4],
  },
  // ---- Küre Dağları (stage 3): chestnuts → candied chestnuts
  {
    id: 'chestnut_grove', name: 'Kestane Korusu', chain: 'forest', kind: 'producer', region: 'forest',
    description: 'Çamların arasında yaşlı kestane ağaçları; dikenli kabuklar açılınca parlak kestaneler dökülür.',
    stageRequired: 3, requires: [], buildCost: 5_000_000_000, upgrade: up(5_000_000, 1.21),
    recipe: { inputs: [], outputs: [{ product: 'chestnut', amount: 2 }], cycleTime: 9 },
    worker: { name: 'Remzi', title: 'Koru Bekçisi', cost: 7_500_000_000, description: 'Kabukları ayıklar, kestaneleri otomatik toplar.' },
    manager: { name: 'Feride', title: 'Orman Mühendisi', cost: 60_000_000_000, levelRequired: 25, description: 'Bakımlı ağaçlar daha bol ürün verir.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'chestnutGrove', position: [-162, -2], rotation: 0, radius: 9, footprint: [-8, -7, 8, 7],
  },
  {
    id: 'chestnut_confectioner', name: 'Kestane Şekercisi', chain: 'forest', kind: 'producer', region: 'forest',
    description: 'Kestaneleri günlerce şurupta pişirir, tek tek varak kâğıtlara sarar.',
    stageRequired: 3, requires: ['chestnut_grove'], buildCost: 16_000_000_000, upgrade: up(16_000_000, 1.21),
    recipe: { inputs: [{ product: 'chestnut', amount: 3 }], outputs: [{ product: 'candied_chestnut', amount: 1 }], cycleTime: 10 },
    worker: { name: 'Necla', title: 'Şekerci', cost: 24_000_000_000, description: 'Şurup kazanlarını otomatik karıştırır.' },
    manager: { name: 'Yavuz', title: 'Şekerleme Ustası', cost: 200_000_000_000, levelRequired: 25, description: 'Eski bir tarifle pişirmeyi kısaltır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'chestnutConfectioner', position: [-144, 0], rotation: 0, radius: 6, footprint: [-5, -4, 5, 4],
  },
  // ---- Van Gölü (stage 4): duck eggs (+ flour) → egg noodles
  {
    id: 'duck_farm', name: 'Ördek Çiftliği', chain: 'lake', kind: 'producer', region: 'lake',
    description: 'Göl kenarındaki çitli kümeste ördekler yüzer, sazlıklara iri yumurtalar bırakır.',
    stageRequired: 4, requires: [], buildCost: 40_000_000_000_000, upgrade: up(1_500_000_000, 1.21),
    recipe: { inputs: [], outputs: [{ product: 'duck_egg', amount: 2 }], cycleTime: 10 },
    worker: { name: 'Osman', title: 'Kümesçi', cost: 60_000_000_000_000, description: 'Yumurtaları otomatik toplar, ördekleri besler.' },
    manager: { name: 'Dilek', title: 'Veteriner', cost: 300_000_000_000_000, levelRequired: 25, description: 'Sağlıklı sürü daha çok yumurtlar.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'duckFarm', position: [-28, 74], rotation: 0, radius: 8, footprint: [-7, -6, 7, 6],
  },
  {
    id: 'noodle_house', name: 'Erişte Evi', chain: 'lake', kind: 'producer', region: 'lake',
    description: 'Ördek yumurtası ve değirmenin ununu yoğurur, ince ince keser, sırıklarda kurutur.',
    stageRequired: 4, requires: ['duck_farm', 'mill'], buildCost: 120_000_000_000_000, upgrade: up(4_000_000_000, 1.22),
    recipe: { inputs: [{ product: 'duck_egg', amount: 2 }, { product: 'flour', amount: 4 }], outputs: [{ product: 'noodles', amount: 1 }], cycleTime: 11 },
    worker: { name: 'Zübeyde', title: 'Erişteci', cost: 180_000_000_000_000, description: 'Hamuru açar, eriştelerin kurumasını otomatik izler.' },
    manager: { name: 'Erol', title: 'Gıda Mühendisi', cost: 1_000_000_000_000_000, levelRequired: 25, description: 'Kurutma odasıyla üretimi hızlandırır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'noodleHouse', position: [-34, 98], rotation: 0, radius: 6, footprint: [-5, -4, 5, 4],
  },
  // ---- Ayder Yaylası (stage 5): tea leaves → black tea
  {
    id: 'tea_garden', name: 'Çay Bahçesi', chain: 'highland', kind: 'producer', region: 'highland',
    description: 'Serin yayla yamacında basamak basamak çay sıraları; taze filizler sepetlere toplanır.',
    stageRequired: 5, requires: [], buildCost: 25_000_000_000_000_000, upgrade: up(1_000_000_000_000),
    recipe: { inputs: [], outputs: [{ product: 'tea_leaf', amount: 3 }], cycleTime: 11 },
    worker: { name: 'Fatma', title: 'Çay Toplayıcı', cost: 37_000_000_000_000_000, description: 'Makasla filizleri otomatik toplar.' },
    manager: { name: 'Temel', title: 'Çay Eksperi', cost: 900_000_000_000_000_000, levelRequired: 25, description: 'En taze filizleri seçer, hasadı hızlandırır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'teaGarden', position: [6, -94], rotation: 0, radius: 9, footprint: [-8, -7, 8, 7],
  },
  {
    id: 'tea_factory', name: 'Çay Fabrikası', chain: 'highland', kind: 'producer', region: 'highland',
    description: 'Yaprakları soldurur, kıvırır, mayalandırır ve tavşan kanı demli kara çaya çevirir.',
    stageRequired: 5, requires: ['tea_garden'], buildCost: 80_000_000_000_000_000, upgrade: up(3_000_000_000_000, 1.21),
    recipe: { inputs: [{ product: 'tea_leaf', amount: 3 }], outputs: [{ product: 'tea', amount: 1 }], cycleTime: 12 },
    worker: { name: 'İsmail', title: 'Harman Ustası', cost: 120_000_000_000_000_000, description: 'Kıvırma ve kurutma hattını otomatik çalıştırır.' },
    manager: { name: 'Hülya', title: 'Fabrika Müdürü', cost: 3_000_000_000_000_000_000, levelRequired: 25, description: 'Yeni fırınlarla üretimi hızlandırır.', effect: speed() },
    milestones: PRODUCER_MILESTONES, model: 'teaFactory', position: [0, -72], rotation: 0, radius: 6, footprint: [-5, -4, 5, 4],
  },
];

/** One signature building per stage 6 region. */
const sig = (o: {
  id: string; name: string; region: string; description: string; buildCost: number;
  recipe: BuildingDef['recipe']; worker: [string, string, string]; manager: [string, string, string];
  model: string; position: [number, number]; rotation?: number; footprint: [number, number, number, number]; requires?: string[];
}): BuildingDef => ({
  id: o.id, name: o.name, chain: 'signature', kind: 'producer', region: o.region, description: o.description,
  stageRequired: 6, requires: o.requires ?? [], buildCost: o.buildCost, upgrade: up(o.buildCost / 5000, 1.21),
  recipe: o.recipe,
  worker: { name: o.worker[0], title: o.worker[1], cost: o.buildCost * 1.5, description: o.worker[2] },
  manager: { name: o.manager[0], title: o.manager[1], cost: o.buildCost * 6, levelRequired: 25, description: o.manager[2], effect: speed() },
  milestones: PRODUCER_MILESTONES, model: o.model, position: o.position, rotation: o.rotation ?? 0, radius: 7, footprint: o.footprint,
});

export const SIGNATURE: BuildingDef[] = [
  sig({
    id: 'pekmez_house', name: 'Pekmezhane', region: 'vineyard', buildCost: 1e20,
    description: 'Bağdan gelen üzümler taş havuzlarda ezilir, bakır kazanlarda koyu, ışıl ışıl pekmeze kaynatılır.',
    recipe: { inputs: [], outputs: [{ product: 'pekmez', amount: 1 }], cycleTime: 10 },
    worker: ['Hayri', 'Bağcı', 'Üzümleri toplar, kazanları otomatik kaynatır.'],
    manager: ['Saadet', 'Bağ Ustası', 'Eski asmaların sırrıyla kaynatmayı hızlandırır.'],
    model: 'pekmezHouse', position: [88, 108], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'pottery_workshop', name: 'Çömlekçi Atölyesi', region: 'canyon', buildCost: 3e20,
    description: 'Kızılırmak kilinden çarkta çömlekler çekilir, kayaya oyulmuş fırınlarda pişirilir.',
    recipe: { inputs: [], outputs: [{ product: 'pottery', amount: 1 }], cycleTime: 11 },
    worker: ['Galip', 'Çömlekçi', 'Çarkı çevirir, fırını otomatik yakar.'],
    manager: ['Meryem', 'Seramik Sanatçısı', 'Yeni sırlarla üretimi hızlandırır.'],
    model: 'potteryWorkshop', position: [96, -84], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'trout_farm', name: 'Alabalık Çiftliği', region: 'falls', buildCost: 1e21,
    description: 'Şelalenin buz gibi suyuyla beslenen beton havuzlarda benekli alabalıklar büyür.',
    recipe: { inputs: [], outputs: [{ product: 'trout', amount: 1 }], cycleTime: 11 },
    worker: ['Ümit', 'Balık Bakıcısı', 'Yemleri atar, balıkları otomatik kepçeler.'],
    manager: ['Nihal', 'Su Ürünleri Mühendisi', 'Oksijenli suyla büyümeyi hızlandırır.'],
    model: 'troutFarm', position: [-70, 92], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'ice_cream_parlor', name: 'Dondurmacı', region: 'peak', buildCost: 2e21, requires: ['cow_barn', 'sugar_mill'],
    description: 'Zirvenin karıyla soğutulan kazanlarda süt, şeker ve salep dövülerek uzayan Maraş dondurması yapılır.',
    recipe: { inputs: [{ product: 'milk', amount: 6 }, { product: 'sugar', amount: 2 }], outputs: [{ product: 'ice_cream', amount: 1 }], cycleTime: 12 },
    worker: ['Kemal', 'Dondurma Ustası', 'Kazanları otomatik döver, külahları doldurur.'],
    manager: ['Ayten', 'Lezzet Şefi', 'Kıvamı tutturur, dövmeyi hızlandırır.'],
    model: 'iceCreamParlor', position: [-94, -72], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'salt_works', name: 'Tuzla', region: 'coast', buildCost: 6e21,
    description: 'Körfezin sığ kıyısındaki havuzlarda deniz suyu güneşte buharlaşır, bembeyaz tuz tepeleri yükselir.',
    recipe: { inputs: [], outputs: [{ product: 'sea_salt', amount: 1 }], cycleTime: 12 },
    worker: ['Rasim', 'Tuzcu', 'Havuzları açar, tuzu otomatik tırmıklar.'],
    manager: ['Sevda', 'Kıyı Mühendisi', 'Yeni havuzlarla buharlaşmayı hızlandırır.'],
    model: 'saltWorks', position: [146, 26], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'rice_mill', name: 'Pirinç Değirmeni', region: 'paddy', buildCost: 1.5e22,
    description: 'Basamaklardan gelen çeltik su çarkıyla dönen değirmende kabuğundan ayrılır, parlatılır.',
    recipe: { inputs: [], outputs: [{ product: 'rice', amount: 1 }], cycleTime: 12 },
    worker: ['Halim', 'Çeltikçi', 'Çeltiği otomatik biçer ve değirmene taşır.'],
    manager: ['Gönül', 'Ziraat Mühendisi', 'Su düzeniyle hasadı hızlandırır.'],
    model: 'riceMill', position: [0, 130], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'marble_workshop', name: 'Mermer Atölyesi', region: 'quarry', buildCost: 4.5e22,
    description: 'Ocaktan kesilen bloklar elmas tellerle dilimlenir, cilalanıp saraylara gönderilir.',
    recipe: { inputs: [], outputs: [{ product: 'marble', amount: 1 }], cycleTime: 13 },
    worker: ['Taner', 'Taş Ustası', 'Kesme tezgâhını otomatik çalıştırır.'],
    manager: ['Selma', 'Maden Mühendisi', 'Yeni tellerle kesimi hızlandırır.'],
    model: 'marbleWorkshop', position: [-210, 30], footprint: [-6, -5, 6, 5],
  }),
  sig({
    id: 'mineral_water_plant', name: 'Maden Suyu Tesisi', region: 'springs', buildCost: 1.2e23,
    description: 'Kireç basamaklarının altından fışkıran mineralli su, cam şişelere doldurulup dünyaya yollanır.',
    recipe: { inputs: [], outputs: [{ product: 'mineral_water', amount: 1 }], cycleTime: 13 },
    worker: ['Cengiz', 'Dolum Ustası', 'Dolum hattını otomatik çalıştırır.'],
    manager: ['Lale', 'Hidrojeolog', 'Yeni kaynaklarla dolumu hızlandırır.'],
    model: 'mineralWaterPlant', position: [12, -134], footprint: [-6, -5, 6, 5],
  }),
];
