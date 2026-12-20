import type { DockId } from './logistics';

/**
 * Storage modules (v0.20): upgrades bought inside the Ambar and the Depo.
 * Tier n needs the building at `levels[n]` and costs that level's upgrade
 * price × `costMult`. Effects are read by economy.ts.
 */
export type StorageModuleId = 'dock' | 'forklift' | 'racks' | 'special';

export interface StorageModuleDef {
  id: StorageModuleId;
  name: string;
  icon: string;
  description: string;
  /** Building level needed for each tier (length = max tier). */
  levels: number[];
  costMult: number;
}

const COMMON: StorageModuleDef[] = [
  { id: 'dock', name: 'Yükleme Rampası', icon: 'truck', description: 'Her kademe bir rampa daha açar: aynı anda daha çok kamyon yüklenir, sıra beklenmez.', levels: [10, 40], costMult: 12 },
  { id: 'forklift', name: 'Forklift', icon: 'up', description: 'Her kademe yüklemeyi %50 hızlandırır.', levels: [5, 20, 50, 100], costMult: 8 },
  { id: 'racks', name: 'Raf Sistemi', icon: 'crate', description: 'Yüksek raflar: her kademe kapasiteyi %25 artırır.', levels: [15, 35, 75, 150], costMult: 10 },
];

export const STORAGE_MODULES: Record<DockId, StorageModuleDef[]> = {
  silo: [
    ...COMMON,
    { id: 'special', name: 'Kurutma Ünitesi', icon: 'wheat', description: 'Ham ürünleri kurutup temizler: soğuk zincir dışındaki ham ürünler her kademede %8 daha pahalıya satılır.', levels: [25, 60, 120], costMult: 15 },
  ],
  warehouse: [
    ...COMMON,
    { id: 'special', name: 'Soğuk Oda', icon: 'milk', description: 'Süt, peynir, balık ve pasta gibi soğuk ürünler tazeliğini korur: her kademede %10 daha pahalıya satılır.', levels: [25, 60, 120], costMult: 15 },
  ],
};

/** Manual reserve steps (share of the storage kept back from every sale). */
export const KEEP_STEPS = [0, 0.1, 0.25, 0.5];
