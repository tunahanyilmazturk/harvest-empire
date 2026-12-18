import type { BuildingDef } from '../types';
import { PORT_MILESTONES, STATION_MILESTONES } from './milestones';

/** Export and rail: the port and the train station. */
export const TRANSPORT: BuildingDef[] = [
  {
    id: 'port', name: 'Liman', chain: 'export', kind: 'port',
    description: 'Kargo gemisi ürünleri yurt dışına taşır. İhracat fiyatları ülkelerin talebine göre dalgalanır, genelde pazardan çok daha yüksektir.',
    stageRequired: 4, requires: ['truck_depot'], buildCost: 120_000_000_000,
    upgrade: { baseCost: 3_000_000, growth: 1.18, maxLevel: 300 },
    port: { baseCapacity: 150, perLevel: 60, tripTime: 40, priceBonusPerLevel: 0.01 },
    worker: { name: 'Rıza', title: 'Kaptan', cost: 200_000_000_000, description: 'Ambar yeterince dolunca gemiyi kendiliğinden yola çıkarır.' },
    manager: { name: 'Nil', title: 'İhracat Müdürü', cost: 8_000_000_000_000, levelRequired: 25, description: 'Uzun vadeli sözleşmelerle ihracat fiyatlarını artırır.', effect: { type: 'price', mult: 1.25 } },
    milestones: PORT_MILESTONES, model: 'port', position: [24, 37], rotation: 0, radius: 6, footprint: [-6.5, -6.5, 9.7, 6.5], waterside: true,
  },
  {
    id: 'rail_station', name: 'Tren İstasyonu', chain: 'core', kind: 'station',
    description: 'Yük treni "Tren" olarak işaretlenen ürünleri şehre taşır ve pazardan %40 daha pahalıya satar. Her seviye fiyatı biraz daha artırır.',
    stageRequired: 3, requires: ['truck_depot'], buildCost: 25_000_000,
    upgrade: { baseCost: 400_000, growth: 1.18, maxLevel: 300 },
    rail: { baseCapacity: 400, perLevel: 120, tripTime: 40, priceMult: 1.4, priceBonusPerLevel: 0.005 },
    worker: { name: 'Orhan', title: 'Makinist', cost: 40_000_000, description: 'Vagonlar yeterince dolunca treni kendiliğinden kaldırır.' },
    manager: { name: 'Leyla', title: 'İstasyon Şefi', cost: 1_500_000_000, levelRequired: 25, description: 'Sefer tarifesini sıklaştırır: tren daha hızlı gidip gelir.', effect: { type: 'speed', mult: 1.5 } },
    milestones: STATION_MILESTONES, model: 'railStation', position: [-46.5, 2], rotation: 0, radius: 7.5, footprint: [-4.6, -9.6, 4.2, 7.5],
  },
];
