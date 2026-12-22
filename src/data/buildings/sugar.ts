import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Sugar chain: beet field, sugar mill and patisserie. */
export const SUGAR: BuildingDef[] = [
  {
    id: 'beet_field', name: 'Şeker Pancarı Tarlası', chain: 'sugar', kind: 'producer',
    description: 'Nehrin karşı yakasındaki verimli toprakta iri, şekerli pancarlar yetişir.',
    stageRequired: 4, requires: ['cannery'], buildCost: 5_000_000_000_000,
    upgrade: { baseCost: 400_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'beet', amount: 2 }], cycleTime: 10 },
    worker: { name: 'Kemal', title: 'Pancar Çiftçisi', cost: 8_000_000_000_000, description: 'Pancarları söker ve otomatik toplar.' },
    manager: { name: 'Aylin', title: 'Toprak Uzmanı', cost: 40_000_000_000_000, levelRequired: 25, description: 'Gübreleme planıyla hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'beetField', position: [48.8, -15.5], rotation: 0, radius: 9, footprint: [-7.3, -6.7, 10.8, 7.3],
  },
  {
    id: 'sugar_mill', name: 'Şeker Fabrikası', chain: 'sugar', kind: 'producer',
    description: 'Pancarları yıkar, dilimler, kaynatır ve bembeyaz kristal şekere çevirir.',
    stageRequired: 4, requires: ['beet_field'], buildCost: 15_000_000_000_000,
    upgrade: { baseCost: 1_200_000_000, growth: 1.21, maxLevel: 300 },
    recipe: { inputs: [{ product: 'beet', amount: 3 }], outputs: [{ product: 'sugar', amount: 1 }], cycleTime: 12 },
    worker: { name: 'Halil', title: 'Kazan Ustası', cost: 25_000_000_000_000, description: 'Difüzör ve kazanları otomatik çalıştırır.' },
    manager: { name: 'Zehra', title: 'Rafineri Müdürü', cost: 150_000_000_000_000, levelRequired: 25, description: 'Buharlaştırıcıları yenileyerek üretimi hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'sugarMill', position: [48.2, -0.6], rotation: 0, radius: 6, footprint: [-6.5, -4.7, 7.2, 5.7],
  },
  {
    id: 'patisserie', name: 'Pastane', chain: 'sugar', kind: 'producer',
    description: 'Şeker ve taze sütle kasabanın en sevilen pastalarını yapar.',
    stageRequired: 4, requires: ['sugar_mill', 'cow_barn'], buildCost: 40_000_000_000_000,
    upgrade: { baseCost: 4_000_000_000, growth: 1.21, maxLevel: 300 },
    recipe: { inputs: [{ product: 'sugar', amount: 2 }, { product: 'milk', amount: 4 }], outputs: [{ product: 'cake', amount: 1 }], cycleTime: 14 },
    worker: { name: 'Melek', title: 'Pasta Şefi', cost: 60_000_000_000_000, description: 'Fırını ve kremayı otomatik hazırlar.' },
    manager: { name: 'Tarık', title: 'Pastane Müdürü', cost: 500_000_000_000_000, levelRequired: 25, description: 'Yeni fırınlarla pastaları daha hızlı pişirir.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'patisserie', position: [46.2, 10.6], rotation: 0, radius: 5.5, footprint: [-4.3, -3.6, 5.5, 5.6],
  },
];
