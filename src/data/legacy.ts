import type { LegacyPerkDef } from './types';

/**
 * Legacy shop: permanent upgrades bought with Golden Sheaves. Spending sheaves
 * never lowers the profit bonus – that bonus counts every sheaf ever earned,
 * perks spend from a separate budget (earned − spent).
 */
export const LEGACY_PERKS: LegacyPerkDef[] = [
  {
    id: 'lg_start_gold', name: 'Başlangıç Sermayesi', icon: 'coin',
    description: 'Her yeni tura cebinde altınla başla.',
    costs: [3, 8, 25, 80, 250], effect: { type: 'startGold', values: [500, 20_000, 1_000_000, 50_000_000, 2_000_000_000] },
  },
  {
    id: 'lg_auto_workers', name: 'Sadık Çalışanlar', icon: 'worker',
    description: 'Bir bina inşa edildiğinde işçisi ücretsiz ve kendiliğinden işe başlar.',
    costs: [12], effect: { type: 'autoWorkers' },
  },
  {
    id: 'lg_storage', name: 'Geniş Ambarlar', icon: 'crate',
    description: 'Ambar ve depo kapasitesi her seviyede +%50.',
    costs: [4, 9, 20, 45, 100], effect: { type: 'storageMult', perLevel: 0.5 },
  },
  {
    id: 'lg_truck', name: 'Büyük Kasalar', icon: 'truck',
    description: 'Kamyon kapasitesi her seviyede +%50.',
    costs: [4, 9, 20, 45, 100], effect: { type: 'truckCapacity', perLevel: 0.5 },
  },
  {
    id: 'lg_orders', name: 'Sadık Müşteriler', icon: 'orders',
    description: 'Sipariş ödülleri her seviyede +%30.',
    costs: [5, 12, 30, 70], effect: { type: 'orderReward', perLevel: 0.3 },
  },
  {
    id: 'lg_offline', name: 'Gece Bekçisi', icon: 'moon',
    description: 'Çevrimdışı kazanç süre sınırı her seviyede +2 saat.',
    costs: [6, 15, 40], effect: { type: 'offlineCap', secondsPerLevel: 7200 },
  },
  {
    id: 'lg_speed', name: 'Usta Eller', icon: 'hammer',
    description: 'Tüm üretim binaları her seviyede %10 daha hızlı çalışır.',
    costs: [25, 60, 150, 400, 1_000, 2_500], effect: { type: 'productionSpeed', perLevel: 0.1 },
  },
  {
    id: 'lg_export', name: 'Dünya Markası', icon: 'ship',
    description: 'İhracat fiyatları her seviyede +%15.',
    costs: [20, 50, 120, 300, 750], effect: { type: 'exportPrice', perLevel: 0.15 },
  },
  {
    id: 'lg_roots', name: 'Köklü Çiftlik', icon: 'home',
    description: 'Yeni tura değirmen, sonra da fırın kurulu olarak başla.',
    costs: [10, 30], effect: { type: 'startBuildings', ids: ['mill', 'bakery'] },
  },
  {
    id: 'lg_beads', name: 'Boncuk Ustası', icon: 'bead',
    description: 'Miras yatırımından gelen Nazar Boncuğu her seviyede +%10.',
    costs: [15, 40, 100, 250], effect: { type: 'beads', perLevel: 0.1 },
  },
];

export const LEGACY_MAP: Record<string, LegacyPerkDef> = Object.fromEntries(LEGACY_PERKS.map((p) => [p.id, p]));
