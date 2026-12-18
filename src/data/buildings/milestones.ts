import type { Milestone } from '../types';

/** Shared milestone ladder for production buildings. */
export const PRODUCER_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 2, tier: 1 },
  { level: 25, speedMult: 2, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 2 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
  { level: 250, outputMult: 3 },
];

/** Storage: outputMult multiplies capacity. */
export const STORAGE_MILESTONES: Milestone[] = [
  { level: 10, outputMult: 2, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

/** Truck: outputMult = capacity, speedMult = trip speed. */
export const TRUCK_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 1.5, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, speedMult: 1.5, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

export const MARKET_MILESTONES: Milestone[] = [
  { level: 10, outputMult: 1.5, tier: 1 },
  { level: 25, outputMult: 1.5, tier: 2 },
  { level: 50, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 2 },
];

/** Port: outputMult = ship capacity, speedMult = voyage speed, priceMult = export price. */
export const PORT_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 1.5, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, speedMult: 1.5, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

/** Rail station: outputMult = train capacity, speedMult = journey speed. */
export const STATION_MILESTONES: Milestone[] = [
  { level: 10, speedMult: 1.5, tier: 1 },
  { level: 25, outputMult: 2, tier: 2 },
  { level: 50, speedMult: 1.5, outputMult: 2, tier: 3 },
  { level: 100, outputMult: 3 },
  { level: 150, outputMult: 2 },
  { level: 200, outputMult: 2 },
];

