import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Fruit chain (stage 3): orchard and juicer. */
export const FRUIT: BuildingDef[] = [
  {
    id: 'orchard', name: 'Elma Bahçesi', chain: 'fruit', kind: 'producer',
    description: 'Kırmızı, sulu elmalar. Hem satılır hem meyve suyu olur.',
    stageRequired: 3, requires: [], buildCost: 3_000_000,
    upgrade: { baseCost: 50_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'apple', amount: 2 }], cycleTime: 8 },
    worker: { name: 'Emre', title: 'Bahçıvan', cost: 5_000_000, description: 'Elmaları otomatik toplar ve ağaçları budar.' },
    manager: { name: 'Leyla', title: 'Ziraat Mühendisi', cost: 200_000_000, levelRequired: 25, description: 'Damla sulama ile hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'orchard', position: [-41, 44.2], rotation: Math.PI, radius: 10, footprint: [-8.4, -8.4, 10.4, 8.4],
  },
  {
    id: 'juicer', name: 'Meyve Suyu Tesisi', chain: 'fruit', kind: 'producer',
    description: 'Elmaları sıkar, şişeler ve yüksek fiyatla satılacak hale getirir.',
    stageRequired: 3, requires: ['orchard'], buildCost: 10_000_000,
    upgrade: { baseCost: 120_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'apple', amount: 3 }], outputs: [{ product: 'juice', amount: 1 }], cycleTime: 10 },
    worker: { name: 'Can', title: 'Hat Operatörü', cost: 20_000_000, description: 'Sıkma hattını otomatik çalıştırır.' },
    manager: { name: 'Ece', title: 'Fabrika Müdürü', cost: 800_000_000, levelRequired: 25, description: 'Yeni şişeleme hattıyla üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'juicer', position: [14.6, -6.4], rotation: 0, radius: 5.5, footprint: [-5.9, -5.2, 5.9, 4.7],
  },
];
