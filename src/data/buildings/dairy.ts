import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Dairy chain (stage 2): cow barn and creamery. */
export const DAIRY: BuildingDef[] = [
  {
    id: 'cow_barn', name: 'İnek Ahırı', chain: 'dairy', kind: 'producer',
    description: 'Mutlu inekler buğdayla beslenir ve taze süt verir.',
    stageRequired: 2, requires: ['wheat_field'], buildCost: 40_000,
    upgrade: { baseCost: 900, growth: 1.18, maxLevel: 300 },
    recipe: { inputs: [{ product: 'wheat', amount: 2 }], outputs: [{ product: 'milk', amount: 1 }], cycleTime: 6 },
    worker: { name: 'Ali', title: 'Çoban', cost: 60_000, description: 'İnekleri besler ve sütü otomatik sağar.' },
    manager: { name: 'Gül', title: 'Veteriner', cost: 2_400_000, levelRequired: 25, description: 'Sağlıklı inekler daha hızlı süt verir.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'cowBarn', position: [-29.5, 18.5], rotation: 0, radius: 9, footprint: [-11.3, -4.7, 8.7, 4.8],
  },
  {
    id: 'creamery', name: 'Mandıra', chain: 'dairy', kind: 'producer',
    description: 'Sütü olgun, değerli peynire dönüştürür.',
    stageRequired: 2, requires: ['cow_barn'], buildCost: 150_000,
    upgrade: { baseCost: 5_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [{ product: 'milk', amount: 4 }], outputs: [{ product: 'cheese', amount: 1 }], cycleTime: 8 },
    worker: { name: 'Hatice', title: 'Peynir Ustası', cost: 250_000, description: 'Kazanları karıştırır, peyniri otomatik kalıplar.' },
    manager: { name: 'Burak', title: 'Kalite Şefi', cost: 10_000_000, levelRequired: 25, description: 'Olgunlaştırma sürecini kısaltır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'creamery', position: [-7.4, 25.6], rotation: 0, radius: 5, footprint: [-4.8, -2.9, 8.2, 3.1],
  },
];
