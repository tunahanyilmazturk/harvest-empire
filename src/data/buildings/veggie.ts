import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Vegetable chain (stage 4): greenhouse and cannery. */
export const VEGGIE: BuildingDef[] = [
  {
    id: 'greenhouse', name: 'Sera', chain: 'veggie', kind: 'producer',
    description: 'Cam altında, mevsim dinlemeden olgunlaşan domatesler.',
    stageRequired: 4, requires: [], buildCost: 25_000_000_000,
    upgrade: { baseCost: 2_000_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'tomato', amount: 2 }], cycleTime: 10 },
    worker: { name: 'Sevgi', title: 'Sera Bahçıvanı', cost: 40_000_000_000, description: 'Fideleri bakar, domatesleri otomatik toplar.' },
    manager: { name: 'Orhan', title: 'İklim Uzmanı', cost: 1_500_000_000_000, levelRequired: 25, description: 'Isı ve nem kontrolüyle hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'greenhouse', position: [-41.5, -21.6], rotation: 0, radius: 6, footprint: [-6.9, -5, 8.2, 5.7],
  },
  {
    id: 'cannery', name: 'Konserve Fabrikası', chain: 'veggie', kind: 'producer',
    description: 'Domatesleri pişirir, kavanozlar ve uzun ömürlü, pahalı konserveye çevirir.',
    stageRequired: 4, requires: ['greenhouse'], buildCost: 80_000_000_000,
    upgrade: { baseCost: 5_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'tomato', amount: 3 }], outputs: [{ product: 'canned', amount: 1 }], cycleTime: 12 },
    worker: { name: 'Yusuf', title: 'Hat Şefi', cost: 150_000_000_000, description: 'Kazanları ve kapak makinesini otomatik çalıştırır.' },
    manager: { name: 'Derya', title: 'Üretim Direktörü', cost: 6_000_000_000_000, levelRequired: 25, description: 'Yeni dolum hattıyla üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'cannery', position: [-25, -23.1], rotation: 0, radius: 5.5, footprint: [-7.7, -3.8, 7.9, 7.2],
  },
];
