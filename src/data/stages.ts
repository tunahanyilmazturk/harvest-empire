import type { StageDef } from './types';

/** Farm growth stages. The world visibly changes when a stage is reached. */
export const STAGES: StageDef[] = [
  { id: 1, name: 'Aile Çiftliği', description: 'Küçük bir tarla, eski bir değirmen ve büyük hayaller.', earningsRequired: 0, profitMult: 1 },
  { id: 2, name: 'Modern İşletme', description: 'Ahır ve mandıra açılıyor, nehir kıyısında balıkçılar ağ atıyor; yollar genişliyor.', earningsRequired: 60_000, profitMult: 1.25 },
  { id: 3, name: 'Üretim Tesisleri', description: 'Meyve bahçesi ve sıkma tesisi devreye giriyor.', earningsRequired: 40_000_000, profitMult: 1.5 },
  { id: 4, name: 'Endüstriyel Kompleks', description: 'Rüzgâr türbinleri ve asfalt yollar. Kârlar artıyor.', earningsRequired: 300_000_000_000, profitMult: 2 },
  { id: 5, name: 'Tarım İmparatorluğu', description: 'Kuzeydeki Kahvaltı Vadisi açılıyor: arılık, zeytinlik ve dünyaya kahvaltı sepeti gönderen konak.', earningsRequired: 1_500_000_000_000_000, profitMult: 3 },
  { id: 6, name: 'Tarım Hanedanı', description: 'Dağların ardındaki topraklar satışa çıkıyor: bağlar, peri bacaları, şelale, karlı zirve ve uzak körfez. Gökyüzünde şirketin zeplini süzülüyor.', earningsRequired: 1e21, profitMult: 4 },
];
