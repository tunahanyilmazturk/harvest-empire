import type { CityEventKind, ProductId } from '../data';

export interface GameEvents extends Record<string, unknown> {
  collected: { building: string; product: ProductId; amount: number; manual: boolean };
  produced: { building: string; product: ProductId; amount: number };
  truckDepart: { id: number; cargo: Record<ProductId, number>; value: number };
  sold: { id: number; revenue: number; cargo: Record<ProductId, number>; route: 'market' | 'city' | 'delivery' };
  truckReturn: { id: number };
  /** v0.20: a truck backed onto a loading ramp / finished loading there. */
  truckDocked: { id: number; dock: string };
  truckLoaded: { id: number; dock: string };
  /** v0.20: every ramp of that storage was taken, so the truck waits its turn. */
  truckQueued: { id: number; dock: string };
  moduleBought: { dock: string; mod: string; tier: number; name: string };
  cartDepart: { building: string; src: string };
  cartUpgraded: { building: string; kind: string; tier: number; name: string };
  yardUpgraded: { building: string; kind: string; tier: number; name: string };
  deliveryDone: { id: number; customer: string; product: ProductId; gold: number; gems: number };
  deliveryRequest: { id: string; customer: string; product: ProductId };
  deliveryMissed: { customer: string };
  vehicleBought: { id: number };
  regionBought: { id: string };
  vehicleUpgraded: { id: number; cls: number };
  trainDepart: { cargo: Record<ProductId, number>; value: number };
  trainSold: { revenue: number; cargo: Record<ProductId, number> };
  trainReturn: Record<string, never>;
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
  /** v0.51: the order being prepared is complete. */
  orderReady: { id: string; product: ProductId; amount: number };
  orderDelivered: { id: string; gold: number; gems: number };
  crateSpawned: { id: number };
  crateClaimed: { gold: number; gems: number };
  crateMissed: Record<string, never>;
  requestNew: { id: number; name: string; product: string; amount: number };
  requestDelivered: { id: number; name: string; gold: number; gems: number };
  requestMissed: { id: number; name: string };
  /** v0.59 town centre. */
  cityBuilt: { building: string; level: number; tierChanged: boolean };
  cityTax: { gold: number; auto: boolean };
  cityEvent: { kind: CityEventKind; at: string };
  cityCrew: { kind: CityEventKind; at: string };
  cityEventDone: { kind: CityEventKind; at: string; gold: number; gems: number };
  cityEventMissed: { kind: CityEventKind; at: string };
  /** v0.61 town market. */
  stallBought: { stall: string; level: number; lookChanged: boolean };
  fair: { seconds: number };
  toast: { text: string; kind: 'info' | 'good' | 'warn' };
  /** Whole state replaced (load, prestige, reset). Views must rebuild. */
  reset: Record<string, never>;
  storageFull: { category: string };
  legacy: { perk: string; level: number };
  /** v0.58 heritage: looks bought or switched, a goal paid, a new family rank, a new generation. */
  cosmetics: { id: string; bought: boolean };
  heritageGoal: { title: string; beads: number };
  heritageRank: { rank: number; gems: number };
  generation: { count: number; sheaves: number; beads: number };
}
