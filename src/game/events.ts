import type { ProductId } from '../data';

export interface GameEvents extends Record<string, unknown> {
  collected: { building: string; product: ProductId; amount: number; manual: boolean };
  produced: { building: string; product: ProductId; amount: number };
  truckDepart: { cargo: Record<ProductId, number>; value: number };
  sold: { revenue: number; cargo: Record<ProductId, number> };
  truckReturn: Record<string, never>;
  shipDepart: { cargo: Record<ProductId, number>; value: number; country: string };
  shipSold: { revenue: number; cargo: Record<ProductId, number>; country: string };
  shipReturn: Record<string, never>;
  contractOffer: { id: string; country: string; product: ProductId };
  contractAccepted: { id: string; country: string; product: ProductId };
  contractDone: { country: string; product: ProductId; gold: number; gems: number; streak: number };
  contractFailed: { country: string; product: ProductId; reason: 'expired' | 'abandoned' };
  built: { building: string };
  upgraded: { building: string; from: number; to: number; tierChanged: boolean };
  hired: { building: string; role: 'worker' | 'manager' };
  stageUp: { stage: number };
  levelUp: { level: number; gems: number };
  questReady: { id: string; title: string };
  rewardClaimed: { title: string; gold: number; gems: number };
  achievement: { id: string; title: string; tier: number; gems: number };
  orderDelivered: { id: string; gold: number; gems: number };
  crateSpawned: { id: number };
  crateClaimed: { gold: number; gems: number };
  crateMissed: Record<string, never>;
  toast: { text: string; kind: 'info' | 'good' | 'warn' };
  /** Whole state replaced (load, prestige, reset). Views must rebuild. */
  reset: Record<string, never>;
  storageFull: { category: string };
  legacy: { perk: string; level: number };
}
