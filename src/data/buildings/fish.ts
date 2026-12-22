import type { BuildingDef } from '../types';
import { PRODUCER_MILESTONES } from './milestones';

/** Fish chain (stage 2): riverside pier and smokehouse. */
export const FISH: BuildingDef[] = [
  {
    id: 'fishing_pier', name: 'Balıkçı İskelesi', chain: 'fish', kind: 'producer',
    description: 'Nehrin doğu kıyısındaki iskeleden ağ atılır; sepetler taze balıkla dolar.',
    stageRequired: 2, requires: ['creamery'], buildCost: 400_000,
    upgrade: { baseCost: 9_000, growth: 1.18, maxLevel: 300 },
    recipe: { inputs: [], outputs: [{ product: 'fish', amount: 1 }], cycleTime: 5 },
    worker: { name: 'Rıza', title: 'Balıkçı', cost: 600_000, description: 'Ağları atar, balığı otomatik toplar.' },
    manager: { name: 'Deniz', title: 'Reis', cost: 24_000_000, levelRequired: 25, description: 'Balığın bol olduğu yerleri bilir.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'fishingPier', position: [38.2, -36], rotation: -Math.PI / 2, radius: 6, footprint: [-4.6, -3, 4.6, 8.2], waterside: true,
  },
  {
    id: 'smokehouse', name: 'Balık Tütsühanesi', chain: 'fish', kind: 'producer',
    description: 'Balıkları meşe dumanında tütsüler; kasabanın en sevilen lezzeti.',
    stageRequired: 2, requires: ['fishing_pier'], buildCost: 1_500_000,
    upgrade: { baseCost: 30_000, growth: 1.19, maxLevel: 300 },
    recipe: { inputs: [{ product: 'fish', amount: 3 }], outputs: [{ product: 'smoked_fish', amount: 1 }], cycleTime: 9 },
    worker: { name: 'Nuri', title: 'Tütsü Ustası', cost: 2_200_000, description: 'Ateşi besler, balıkları otomatik asar.' },
    manager: { name: 'Sevgi', title: 'Lezzet Şefi', cost: 80_000_000, levelRequired: 25, description: 'Dumanın kıvamını tutturur, süreyi kısaltır.', effect: { type: 'speed', mult: 1.5 } },
    milestones: PRODUCER_MILESTONES, model: 'smokehouse', position: [46.4, -27.5], rotation: -Math.PI / 2, radius: 5, footprint: [-4, -3.6, 4, 3.8],
  },
];
