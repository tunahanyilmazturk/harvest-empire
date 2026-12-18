import type { AchievementDef, DailyTemplate, QuestDef } from './types';

/** Main storyline – doubles as the tutorial. Completed strictly in order. */
export const MAIN_QUESTS: QuestDef[] = [
  { id: 'q_harvest1', title: 'Tarladaki olgun başakları 3 kez hasat et', goal: { type: 'taps', amount: 3 }, reward: { gold: 15 }, focus: 'wheat_field' },
  { id: 'q_ship1', title: 'Kamyonu pazara gönder', goal: { type: 'trips', amount: 1 }, reward: { gold: 20 }, focus: 'truck_depot' },
  { id: 'q_field3', title: 'Buğday tarlasını 3. seviyeye yükselt', goal: { type: 'level', target: 'wheat_field', amount: 3 }, reward: { gold: 30 }, focus: 'wheat_field' },
  { id: 'q_hire_field', title: 'Tarlaya bir işçi al', goal: { type: 'hire', target: 'wheat_field', amount: 1 }, reward: { gold: 50, gems: 5 }, focus: 'wheat_field' },
  { id: 'q_mill', title: 'Değirmeni inşa et', goal: { type: 'build', target: 'mill', amount: 1 }, reward: { gold: 80 }, focus: 'mill' },
  { id: 'q_flour', title: '20 un üret', goal: { type: 'produce', target: 'flour', amount: 20 }, reward: { gold: 120 }, focus: 'mill' },
  { id: 'q_driver', title: 'Kamyon şoförü işe al', goal: { type: 'hire', target: 'truck_depot', amount: 1 }, reward: { gold: 150, gems: 5 }, focus: 'truck_depot' },
  { id: 'q_silo5', title: 'Ambarı 5. seviyeye yükselt', goal: { type: 'level', target: 'silo', amount: 5 }, reward: { gold: 200 }, focus: 'silo' },
  { id: 'q_hire_mill', title: 'Değirmene değirmenci al', goal: { type: 'hire', target: 'mill', amount: 1 }, reward: { gold: 300, gems: 5 }, focus: 'mill' },
  { id: 'q_bakery', title: 'Fırını inşa et', goal: { type: 'build', target: 'bakery', amount: 1 }, reward: { gold: 500 }, focus: 'bakery' },
  { id: 'q_bread', title: '30 ekmek sat', goal: { type: 'sell', target: 'bread', amount: 30 }, reward: { gold: 800, gems: 5 }, focus: 'bakery' },
  { id: 'q_field10', title: 'Tarlayı 10. seviyeye çıkar (hız ×2)', goal: { type: 'level', target: 'wheat_field', amount: 10 }, reward: { gold: 1_000 }, focus: 'wheat_field' },
  { id: 'q_market5', title: 'Pazarı 5. seviyeye yükselt', goal: { type: 'level', target: 'market', amount: 5 }, reward: { gold: 1_500 }, focus: 'market' },
  { id: 'q_hire_bakery', title: 'Fırına fırıncı al', goal: { type: 'hire', target: 'bakery', amount: 1 }, reward: { gold: 3_000, gems: 10 }, focus: 'bakery' },
  { id: 'q_orders3', title: '3 sipariş teslim et', goal: { type: 'orders', amount: 3 }, reward: { gold: 4_000, gems: 5 } },
  { id: 'q_stage2', title: 'Modern İşletme aşamasına ulaş', goal: { type: 'stage', amount: 2 }, reward: { gems: 20 }, focus: 'farmhouse' },
  { id: 'q_barn', title: 'İnek ahırını inşa et', goal: { type: 'build', target: 'cow_barn', amount: 1 }, reward: { gold: 10_000 }, focus: 'cow_barn' },
  { id: 'q_creamery', title: 'Mandırayı inşa et', goal: { type: 'build', target: 'creamery', amount: 1 }, reward: { gold: 40_000, gems: 10 }, focus: 'creamery' },
  { id: 'q_cheese', title: '100 peynir sat', goal: { type: 'sell', target: 'cheese', amount: 100 }, reward: { gold: 100_000, gems: 10 }, focus: 'creamery' },
  { id: 'q_manager', title: 'İlk yöneticini işe al', goal: { type: 'hireManager', amount: 1 }, reward: { gems: 15 } },
  { id: 'q_stage3', title: 'Üretim Tesisleri aşamasına ulaş', goal: { type: 'stage', amount: 3 }, reward: { gems: 30 }, focus: 'farmhouse' },
  { id: 'q_orchard', title: 'Elma bahçesini kur', goal: { type: 'build', target: 'orchard', amount: 1 }, reward: { gold: 1_000_000 }, focus: 'orchard' },
  { id: 'q_juicer', title: 'Meyve suyu tesisini kur', goal: { type: 'build', target: 'juicer', amount: 1 }, reward: { gold: 3_000_000, gems: 15 }, focus: 'juicer' },
  { id: 'q_prestige', title: 'İlk Miras yatırımını yap', goal: { type: 'prestige', amount: 1 }, reward: { gems: 50 }, focus: 'farmhouse' },
  { id: 'q_stage4', title: 'Endüstriyel Kompleks aşamasına ulaş', goal: { type: 'stage', amount: 4 }, reward: { gems: 50 }, focus: 'farmhouse' },
  { id: 'q_greenhouse', title: 'Serayı kur', goal: { type: 'build', target: 'greenhouse', amount: 1 }, reward: { gems: 20 }, focus: 'greenhouse' },
  { id: 'q_cannery', title: 'Konserve fabrikasını kur', goal: { type: 'build', target: 'cannery', amount: 1 }, reward: { gems: 25 }, focus: 'cannery' },
  { id: 'q_canned', title: '500 konserve sat', goal: { type: 'sell', target: 'canned', amount: 500 }, reward: { gems: 30 }, focus: 'cannery' },
  { id: 'q_port', title: 'Limanı inşa et', goal: { type: 'build', target: 'port', amount: 1 }, reward: { gems: 25 }, focus: 'port' },
  { id: 'q_voyages', title: '10 ihracat seferi tamamla', goal: { type: 'voyages', amount: 10 }, reward: { gems: 40 }, focus: 'port' },
  { id: 'q_contract', title: 'Bir ihracat sözleşmesini tamamla', goal: { type: 'contracts', amount: 1 }, reward: { gems: 30 }, focus: 'port' },
  { id: 'q_stage5', title: 'Tarım İmparatorluğu aşamasına ulaş', goal: { type: 'stage', amount: 5 }, reward: { gems: 100 }, focus: 'farmhouse' },
];

/** Daily quest templates; amounts scale with the player's current economy. */
export const DAILY_TEMPLATES: DailyTemplate[] = [
  { id: 'd_taps', title: '{n} kez elle topla', type: 'taps', base: 25, reward: { gems: 5 } },
  { id: 'd_trips', title: '{n} kamyon seferi tamamla', type: 'trips', base: 15, reward: { gems: 5 } },
  { id: 'd_upgrades', title: '{n} geliştirme satın al', type: 'upgrades', base: 20, reward: { gems: 5 } },
  { id: 'd_orders', title: '{n} sipariş teslim et', type: 'orders', base: 3, reward: { gems: 8 } },
  { id: 'd_earn', title: '{n} altın kazan', type: 'earn', base: 1, reward: { gems: 6 } },
  { id: 'd_produce', title: '{n} {product} üret', type: 'produce', base: 1, usesProduct: true, reward: { gems: 6 } },
];

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'a_earn', title: 'Servet', description: 'Toplam altın kazan', stat: 'totalEarned', thresholds: [1e3, 1e5, 1e7, 1e9, 1e12], gems: [5, 10, 20, 40, 80] },
  { id: 'a_wheat', title: 'Başak Ustası', description: 'Buğday üret', stat: 'produced_wheat', thresholds: [100, 5_000, 250_000, 1e7], gems: [5, 10, 20, 40] },
  { id: 'a_bread', title: 'Ekmek Teknesi', description: 'Ekmek üret', stat: 'produced_bread', thresholds: [50, 2_000, 100_000, 5e6], gems: [5, 10, 20, 40] },
  { id: 'a_cheese', title: 'Peynir Ustası', description: 'Peynir üret', stat: 'produced_cheese', thresholds: [50, 5_000, 500_000], gems: [10, 20, 40] },
  { id: 'a_canned', title: 'Kiler Dolu', description: 'Konserve üret', stat: 'produced_canned', thresholds: [100, 10_000, 1e6], gems: [15, 30, 60] },
  { id: 'a_legacy', title: 'Aile Yadigârı', description: 'Miras Mağazası geliştirmesi al', stat: 'legacyPerks', thresholds: [1, 5, 15], gems: [10, 20, 40] },
  { id: 'a_voyages', title: 'Kaptan', description: 'İhracat seferi tamamla', stat: 'voyages', thresholds: [10, 100, 1_000], gems: [15, 30, 60] },
  { id: 'a_contracts', title: 'Güvenilir Tedarikçi', description: 'İhracat sözleşmesi tamamla', stat: 'contracts', thresholds: [3, 25, 150], gems: [15, 30, 60] },
  { id: 'a_trips', title: 'Yol Arkadaşı', description: 'Kamyon seferi tamamla', stat: 'trips', thresholds: [10, 100, 1_000, 10_000], gems: [5, 10, 20, 40] },
  { id: 'a_taps', title: 'Çalışkan Eller', description: 'Elle toplama yap', stat: 'taps', thresholds: [50, 500, 5_000], gems: [5, 10, 20] },
  { id: 'a_upgrades', title: 'Mimar', description: 'Geliştirme satın al', stat: 'upgrades', thresholds: [25, 250, 2_500, 25_000], gems: [5, 10, 20, 40] },
  { id: 'a_orders', title: 'Güvenilir Tedarikçi', description: 'Sipariş teslim et', stat: 'orders', thresholds: [5, 50, 500], gems: [5, 15, 30] },
  { id: 'a_prestige', title: 'Miras', description: 'Miras yatırımı yap', stat: 'prestiges', thresholds: [1, 5, 25], gems: [20, 40, 80] },
];
