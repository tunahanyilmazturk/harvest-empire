/**
 * Parking bays of the station's and the port's yard trucks (v0.52, pure).
 *
 * Trucks stand nose-in on a paved pad beside the road, clear of the building.
 * They reverse out onto the road, and drive in from it, so a parked truck
 * never jumps between its bay and the terminal's gate.
 */
import { routeBetween } from './roadGraph';
import type { Leg } from './truckPaths';
import { EAST_X, type P } from './roads';

export type BayTerminal = 'rail_station' | 'port';
export interface Rect { x0: number; z0: number; x1: number; z1: number }

const CITY_Z = 11.9;
const BAYS: Record<BayTerminal, P[]> = {
  rail_station: [[-43.75, 8.35], [-41.85, 8.35], [-39.95, 8.35], [-38.05, 8.35]],
  port: [[25.7, 23.9], [25.7, 25.85], [25.7, 27.8], [25.7, 29.7]],
};
/** The paved pads under the bays. */
export const PADS: Record<BayTerminal, Rect> = {
  rail_station: { x0: -44.75, z0: 6.55, x1: -37.15, z1: 10.7 },
  port: { x0: 23.2, z0: 22.9, x1: 27.7, z1: 30.6 },
};

/** Bay `i`: where the truck stands and which way its nose points. */
export function bayPose(id: BayTerminal, i: number): { x: number; z: number; yaw: number } {
  const b = BAYS[id][i % BAYS[id].length];
  return { x: b[0], z: b[1], yaw: id === 'port' ? Math.PI / 2 : Math.PI };
}

/** Route from the terminal to a storage without the stretch the bay's own drive replaces. */
function onward(id: BayTerminal, dock: string, i: number): P[] {
  const [bx, bz] = BAYS[id][i % BAYS[id].length];
  const pts = routeBetween(id, dock).pts;
  // the first part runs along the terminal's own road, away from it
  const past = (p: P) => (id === 'port' ? p[1] < bz - 3 : p[0] > bx + 3);
  const k = pts.findIndex(past);
  return k < 0 ? pts.slice(-1) : pts.slice(k);
}

/** Out of the bay in reverse, then along the road to the storage. */
export function bayOut(id: BayTerminal, i: number, dock: string): Leg {
  const b = BAYS[id][i % BAYS[id].length];
  const r: P = id === 'port' ? [EAST_X, b[1] + 1.7] : [b[0] - 1.7, CITY_Z];
  const back: P[] = id === 'port' ? [b, [b[0] - 1.7, b[1]], [EAST_X + 0.7, b[1] + 0.5], r] : [b, [b[0], b[1] + 1.7], [b[0] - 0.5, CITY_Z - 0.7], r];
  const go: P = id === 'port' ? [EAST_X, b[1]] : [b[0], CITY_Z];
  return [{ pts: back, rev: true }, { pts: [r, go, ...onward(id, dock, i)], rev: false }];
}

/** From the storage along the road and nose-in into the bay. */
export function bayIn(id: BayTerminal, i: number, dock: string): Leg {
  const b = BAYS[id][i % BAYS[id].length];
  const turn: P[] = id === 'port'
    ? [[EAST_X, b[1] - 2.2], [EAST_X + 0.8, b[1] - 0.6], [b[0] - 1.8, b[1]], b]
    : [[b[0] + 2.2, CITY_Z], [b[0] + 0.6, CITY_Z - 0.8], [b[0], b[1] + 1.8], b];
  return [{ pts: [...onward(id, dock, i).reverse(), ...turn], rev: false }];
}
