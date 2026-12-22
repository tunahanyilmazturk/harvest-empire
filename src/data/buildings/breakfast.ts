import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Breakfast valley (stage 5): apiary, olive grove, oil press and the breakfast house. */
export const BREAKFAST: BuildingDef[] = [
  {
    id: 'apiary', name: 'Arılık', chain: 'breakfast', kind: 'producer',
    description: 'Meyve bahçesinin yanındaki kovanlar. Arılar çiçekleri dolaşır, petekler altın sarısı balla dolar.',
    stageRequired: 5, requires: ['patisserie'], buildCost: 150_000_000_000_000,
    upgrade: { baseCost: 20_000_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'honey', amount: 2 }], cycleTime: 10 },
    worker: { name: 'Bayram', title: 'Arıcı', cost: 250_000_000_000_000, description: 'Körükle arıları sakinleştirir, petekleri otomatik toplar.' },
    manager: { name: 'Gülşen', title: 'Ana Arı Uzmanı', cost: 1_500_000_000_000_000, levelRequired: 25, description: 'Güçlü kolonilerle bal üretimini hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'apiary', position: [17, -42.3], rotation: 0, radius: 7, footprint: [-6.6, -5.1, 6.6, 5.1],
  },
  {
    id: 'olive_grove', name: 'Zeytinlik', chain: 'breakfast', kind: 'producer',
    description: 'Taş duvarlarla çevrili, gümüş yapraklı yaşlı zeytin ağaçları.',
    stageRequired: 5, requires: ['apiary'], buildCost: 400_000_000_000_000,
    upgrade: { baseCost: 50_000_000_000, growth: 1.2, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'olive', amount: 3 }], cycleTime: 12 },
    worker: { name: 'Mustafa', title: 'Zeytin Toplayıcı', cost: 600_000_000_000_000, description: 'Ağaçların altına file serer, dalları silkeleyip zeytinleri toplar.' },
    manager: { name: 'Elif', title: 'Ziraat Mühendisi', cost: 3_000_000_000_000_000, levelRequired: 25, description: 'Budama planıyla hasadı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'oliveGrove', position: [-28, -42.6], rotation: 0, radius: 10, footprint: [-7.4, -5.5, 7.4, 6.1],
  },
  {
    id: 'oil_press', name: 'Zeytinyağı Fabrikası', chain: 'breakfast', kind: 'producer',
    description: 'Taş değirmende ezilen zeytinlerden soğuk sıkım, yeşil altın.',
    stageRequired: 5, requires: ['olive_grove'], buildCost: 1_200_000_000_000_000,
    upgrade: { baseCost: 150_000_000_000, growth: 1.21, maxLevel: 300 },
    recipe: { inputs: [{ product: 'olive', amount: 3 }], outputs: [{ product: 'olive_oil', amount: 1 }], cycleTime: 12 },
    worker: { name: 'Rıfat', title: 'Değirmen Ustası', cost: 2_000_000_000_000_000, description: 'Taş değirmeni ve presi otomatik çalıştırır.' },
    manager: { name: 'Sena', title: 'Kalite Müdürü', cost: 10_000_000_000_000_000, levelRequired: 25, description: 'Yeni seperatörlerle sıkımı hızlandırır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'oilPress', position: [-10, -42], rotation: 0, radius: 6, footprint: [-5.1, -3.9, 6.8, 5.5],
  },
  {
    id: 'breakfast_house', name: 'Kahvaltı Konağı', chain: 'breakfast', kind: 'producer',
    description: 'İmparatorluğun vitrini. Bal, zeytinyağı, peynir ve ekmekten dünyaya serpme kahvaltı sepetleri hazırlar.',
    stageRequired: 5, requires: ['oil_press', 'creamery', 'bakery'], buildCost: 4_000_000_000_000_000,
    upgrade: { baseCost: 500_000_000_000, growth: 1.21, maxLevel: 300 },
    recipe: {
      inputs: [{ product: 'honey', amount: 2 }, { product: 'olive_oil', amount: 1 }, { product: 'cheese', amount: 4 }, { product: 'bread', amount: 6 }],
      outputs: [{ product: 'breakfast', amount: 1 }], cycleTime: 16,
    },
    worker: { name: 'Hatice', title: 'Konak Aşçıbaşı', cost: 6_000_000_000_000_000, description: 'Sepetleri otomatik hazırlar ve paketler.' },
    manager: { name: 'Selim', title: 'Marka Direktörü', cost: 30_000_000_000_000_000, levelRequired: 25, description: 'Dünya çapındaki itibarıyla sepetleri daha hızlı hazırlatır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'breakfastHouse', position: [3.6, -43], rotation: 0, radius: 6.5, footprint: [-7.2, -4.2, 6.1, 6.6],
  },
];
