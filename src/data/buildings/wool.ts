import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Wool chain: sheep farm, spinning mill and textile workshop. */
export const WOOL: BuildingDef[] = [
  {
    id: 'sheep_farm', name: 'Koyun Çiftliği', chain: 'wool', kind: 'producer',
    description: 'Yumuşak yünlü koyunlar çayırda otlar; kırkım zamanı bol yün verir.',
    stageRequired: 3, requires: ['juicer'], buildCost: 400_000_000,
    upgrade: { baseCost: 1_500_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'wool', amount: 2 }], cycleTime: 9 },
    worker: { name: 'Hasan', title: 'Çoban', cost: 400_000_000, description: 'Koyunları kırkar, yünü otomatik toplar.' },
    manager: { name: 'Nermin', title: 'Sürü Uzmanı', cost: 15_000_000_000, levelRequired: 25, description: 'Bakımlı sürü daha sık kırkılır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'sheepFarm', position: [-28, 40], rotation: 0.1, radius: 8, footprint: [-7.1, -5.3, 7.1, 6.3],
  },
  {
    id: 'spinning_mill', name: 'İplik Fabrikası', chain: 'wool', kind: 'producer',
    description: 'Yünü tarar, büker ve renkli iplik bobinlerine sarar.',
    stageRequired: 3, requires: ['sheep_farm'], buildCost: 2_000_000_000,
    upgrade: { baseCost: 6_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'wool', amount: 2 }], outputs: [{ product: 'yarn', amount: 1 }], cycleTime: 8 },
    worker: { name: 'Fadime', title: 'İplikçi', cost: 1_500_000_000, description: 'Eğirme makinelerini otomatik çalıştırır.' },
    manager: { name: 'Cem', title: 'Tekstil Mühendisi', cost: 60_000_000_000, levelRequired: 25, description: 'Yeni iğlerle eğirmeyi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'spinningMill', position: [-10, 39], rotation: 0.2, radius: 5.5, footprint: [-6.7, -3.7, 7.3, 5.5],
  },
  {
    id: 'textile', name: 'Tekstil Atölyesi', chain: 'wool', kind: 'producer',
    description: 'İplikleri örgü makinelerinde sıcacık, pahalı kazaklara dönüştürür.',
    stageRequired: 3, requires: ['spinning_mill'], buildCost: 8_000_000_000,
    upgrade: { baseCost: 20_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [{ product: 'yarn', amount: 3 }], outputs: [{ product: 'sweater', amount: 1 }], cycleTime: 12 },
    worker: { name: 'Gülsüm', title: 'Örgü Ustası', cost: 6_000_000_000, description: 'Örgü makinelerini otomatik çalıştırır.' },
    manager: { name: 'Volkan', title: 'Moda Tasarımcısı', cost: 250_000_000_000, levelRequired: 25, description: 'Yeni desenlerle üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'textile', position: [0, 44], rotation: 0.15, radius: 5.5, footprint: [-5.9, -3.7, 6.9, 5.7],
  },
];
