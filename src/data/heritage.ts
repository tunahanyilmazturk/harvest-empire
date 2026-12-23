import type { IconId } from './types';

/**
 * Heritage (v0.58): what a family keeps from one generation to the next. Goals
 * of each generation and every Legacy investment pay evil-eye beads; beads buy
 * looks for the valley. All beads ever earned raise the family's rank, which
 * opens more of the bazaar and adds to the beads of later investments.
 * Nothing here touches prices or production.
 */
export interface HeritageRank { name: string; beads: number }
export const HERITAGE_RANKS: HeritageRank[] = [
  { name: 'Yeni Hane', beads: 0 },
  { name: 'Köklü Hane', beads: 60 },
  { name: 'Bereketli Hane', beads: 180 },
  { name: 'Saygın Hane', beads: 400 },
  { name: 'Ulu Hane', beads: 800 },
  { name: 'Vadinin Direği', beads: 1400 },
  { name: 'Efsane Hane', beads: 2200 },
];
/** Extra beads from an investment per rank above the first, and gems for reaching a rank (× its number). */
export const HERITAGE = { rankBonus: 0.05, rankGems: 10, perStage: 4, perTenfold: 5, migrated: 60 };

/** Goals start over with every generation and pay on their own. */
export interface HeritageGoal {
  id: string; title: string; icon: IconId; beads: number; amount: number;
  metric: 'stage' | 'built' | 'level' | 'workers' | 'managers' | 'lands' | 'fleet';
}
export const HERITAGE_GOALS: HeritageGoal[] = [
  { id: 'built12', title: '12 bina kur', icon: 'hammer', beads: 10, metric: 'built', amount: 12 },
  { id: 'stage2', title: 'Aşama 2\'ye ulaş', icon: 'trophy', beads: 10, metric: 'stage', amount: 2 },
  { id: 'level50', title: 'Bir binayı 50. seviyeye çıkar', icon: 'up', beads: 15, metric: 'level', amount: 50 },
  { id: 'workers12', title: '12 binada işçi çalıştır', icon: 'worker', beads: 15, metric: 'workers', amount: 12 },
  { id: 'stage3', title: 'Aşama 3\'e ulaş', icon: 'trophy', beads: 20, metric: 'stage', amount: 3 },
  { id: 'fleet3', title: 'Filonu 3 kamyona çıkar', icon: 'truck', beads: 15, metric: 'fleet', amount: 3 },
  { id: 'lands2', title: '2 bölge al', icon: 'map', beads: 20, metric: 'lands', amount: 2 },
  { id: 'managers8', title: '8 yönetici işe al', icon: 'manager', beads: 25, metric: 'managers', amount: 8 },
  { id: 'built25', title: '25 bina kur', icon: 'hammer', beads: 25, metric: 'built', amount: 25 },
  { id: 'stage4', title: 'Aşama 4\'e ulaş', icon: 'trophy', beads: 30, metric: 'stage', amount: 4 },
  { id: 'level200', title: 'Bir binayı 200. seviyeye çıkar', icon: 'up', beads: 35, metric: 'level', amount: 200 },
  { id: 'stage5', title: 'Aşama 5\'e ulaş', icon: 'trophy', beads: 50, metric: 'stage', amount: 5 },
  { id: 'lands6', title: '6 bölge al', icon: 'map', beads: 60, metric: 'lands', amount: 6 },
  { id: 'stage6', title: 'Aşama 6\'ya ulaş', icon: 'trophy', beads: 100, metric: 'stage', amount: 6 },
];

/** Things in one slot take turns; a slot of its own means it stands beside everything else. */
export interface CosmeticDef {
  id: string; name: string; description: string; cost: number;
  /** Family rank (1-based) needed to buy it. */
  rank: number;
  kind: 'decor' | 'skin';
  slot: string;
  /** Where it stands in the valley and how much room it needs (trees keep away). */
  at?: [x: number, z: number, radius: number];
}
const decor = (id: string, name: string, cost: number, rank: number, description: string, at?: [number, number, number], slot = id): CosmeticDef => ({ id, name, description, cost, rank, kind: 'decor', slot, at });
const skin = (slot: string, id: string, name: string, cost: number, rank: number, description: string): CosmeticDef => ({ id, name, description, cost, rank, kind: 'skin', slot });

export const COSMETICS: CosmeticDef[] = [
  decor('pinwheels', 'Rüzgâr Gülleri', 25, 1, 'Rüzgârda dönen renkli bir bahçe.', [0.8, -30, 2.4]),
  decor('cats', 'Kedi Evi', 30, 1, 'Vadinin kedileri artık sıcacık.', [6, -13.6, 1.7]),
  decor('bunting', 'Bayram Flamaları', 35, 1, 'Meydanın üstünü renkli flamalar süsler.', undefined, 'over'),
  decor('kites', 'Uçurtmalar', 45, 2, 'Tarlaların üstünde süzülen üç uçurtma.'),
  decor('gazebo', 'Çardak', 60, 2, 'Kiremit çatılı, sedirli, serin bir gölge.', [6.4, 27.6, 3]),
  decor('hodja', 'Hoca ve Eşeği', 80, 2, 'Eşeğine ters binen Hoca\'nın heykeli.', [12, 25.4, 1.7]),
  decor('lanterns', 'Işık Dizileri', 70, 3, 'Meydanda gece parlayan ampul dizileri.', undefined, 'over'),
  decor('beadtree', 'Nazar Ağacı', 90, 3, 'Dallarında mavi boncuklar sallanır.', [0.8, -21.6, 2]),
  decor('pond', 'Nilüfer Havuzu', 100, 3, 'Taş kenarlı, nilüferli, ördekli bir havuz.', [-32, 29.2, 4]),
  decor('clock', 'Saat Kulesi', 130, 4, 'Meydanın ortasında, çeşmenin yerine yükselir.', undefined, 'square'),
  decor('fireworks', 'Havai Fişekler', 140, 4, 'Her gece meydanın üstünde patlar.'),
  decor('carousel', 'Atlıkarınca', 180, 4, 'Kasabanın çocukları sıraya girdi bile.', [51.8, -35.4, 4.6]),
  decor('monument', 'Başak Anıtı', 220, 5, 'Hanenin emeğine altın bir anıt, meydanın ortasında.', undefined, 'square'),
  decor('ferris', 'Dönme Dolap', 300, 5, 'Vadiyi tepeden gören ışıklı bir dolap.', [-6.4, -25.6, 4.6]),
  skin('flowers', 'fl_rose', 'Gül Bahçesi', 20, 1, 'Kaldırım kasalarında kırmızı ve pembe güller.'),
  skin('flowers', 'fl_lavender', 'Lavanta', 20, 1, 'Kaldırım kasaları mora boyanır.'),
  skin('truck', 'tr_teal', 'Turkuaz Filo', 30, 1, 'Bütün kamyonların turkuaz olur.'),
  skin('trees', 'st_sakura', 'Kiraz Çiçekleri', 40, 2, 'Kaldırım ağaçları dört mevsim pembe.'),
  skin('trees', 'st_orange', 'Portakal Ağaçları', 40, 2, 'Kaldırım ağaçları meyve verir.'),
  skin('trees', 'st_maple', 'Kızıl Akçaağaç', 40, 3, 'Kaldırımlarda hep sonbahar.'),
  skin('truck', 'tr_night', 'Gece Mavisi Filo', 60, 3, 'Boncuk mavisi kamyonlar.'),
  skin('balloon', 'bl_rainbow', 'Gökkuşağı Balonu', 60, 2, 'Balon hemen havalanır, yedi renkle.'),
  skin('balloon', 'bl_eye', 'Nazar Balonu', 90, 4, 'Vadiyi kötü gözden koruyan dev boncuk.'),
  skin('truck', 'tr_gold', 'Altın Filo', 150, 5, 'Efsane hanelere yakışan altın kamyonlar.'),
];
export const COSMETIC_MAP: Record<string, CosmeticDef> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
