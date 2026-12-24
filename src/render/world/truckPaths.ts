/**
 * Truck paths of the v0.20 trip (pure data, no Three.js objects, so tests can
 * measure them): garage → loading dock(s) → market or city → garage.
 *
 * A leg is a list of segments; a segment is driven forwards or in reverse
 * (`rev`), with a stop between segments. Trucks park nose-in in the garage,
 * reverse out, reverse onto a loading ramp, pull out forwards, and turn round
 * with a three-point turn at the market.
 */
import { BUILDING_MAP } from '../../data';
import type { DockId, RouteId } from '../../data';
import { CITY_BACK, CITY_GRID, CITY_ROUTE, DRIVE_X, EAST_X, STREET_Z, TRUCK_ROUTE, WEST_X, YARD_Z, type P } from './roads';

export interface Seg { pts: P[]; rev: boolean }
export type Leg = Seg[];

/** Loading ramps: bay offsets along the building front (local x) and the ramp edge (local z). */
export const DOCK_GEOM: Record<DockId, { bays: number[]; edge: number }> = {
  warehouse: { bays: [0, -2.05, 2.05], edge: 3.3 },
  silo: { bays: [0, -1.85, -3.65], edge: 2.6 },
};

/** Into the Ambar yard: up the west avenue, right at the city-road junction, along the ramps. */
const YARD_IN: P[] = [[WEST_X, 13.2], [-14.2, 12.3], [-12.4, 12.8], [-10.5, YARD_Z]];
/** Out of the Ambar yard back to the junction (then south, or straight on to the city). */
const yardOut = (e: P): P[] => [e, [e[0] - 1.7, YARD_Z], [-12.4, 12.8], [-14.4, 12.1]];

const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k];
const norm = (a: P): P => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };

/** World pose of a truck standing on a ramp: centre, outward normal of the building front. */
export function dockPose(dock: DockId, bay: number, len: number): { d: P; n: P } {
  const b = BUILDING_MAP[dock];
  const g = DOCK_GEOM[dock];
  const lx = g.bays[bay % g.bays.length], lz = g.edge + len / 2 + 0.05;
  const c = Math.cos(b.rotation), s = Math.sin(b.rotation);
  return { d: [b.position[0] + lx * c + lz * s, b.position[1] - lx * s + lz * c], n: [s, c] };
}

/** Where a truck stops before reversing onto a ramp, arriving in direction `dir`. */
export function dockStop(dock: DockId, bay: number, len: number, dir: P): P {
  const { d, n } = dockPose(dock, bay, len);
  return add(add(d, n, 2.7), norm(dir), 2.9);
}

/** Front of the garage wall: noses stop just short of it (v0.52, before they stood inside). */
const GARAGE_FRONT = BUILDING_MAP.truck_depot.position[1] + 0.25;

/** Parking spot of a truck on the apron in front of the garage (slots side by side). */
export function slotPoint(slot: number, len = TRUCK_LEN): P {
  return [DRIVE_X + ([0, -2, 2, -4, 4][slot] ?? 0), GARAGE_FRONT + len / 2];
}
const TRUCK_LEN = 3;

/** Reversing off the apron onto market street: the nose ends up pointing west, or east (`dir`). */
function leaveGarage(slot: number, len: number, dir: -1 | 1 = -1): { seg: Seg; from: P } {
  const p = slotPoint(slot, len);
  const r: P = [p[0] - dir * 2.3, STREET_Z];
  return { seg: { pts: [p, [p[0], 19.3], [p[0] - dir * 0.6, 20.5], r], rev: true }, from: r };
}

/** Market street, from the depot drive westwards to the west avenue. */
const STREET_W: P[] = [[10, STREET_Z], [6, STREET_Z], [-2, STREET_Z], [-9, STREET_Z], [WEST_X + 1.6, STREET_Z - 0.6], [WEST_X, 18.5], [WEST_X, 15]];
const STREET_E: P[] = [[WEST_X + 1.6, STREET_Z - 0.6], [-9, STREET_Z], [-2, STREET_Z], [6, STREET_Z], [10, STREET_Z], [14, STREET_Z], [18.5, STREET_Z], [EAST_X, STREET_Z]];
const MARKET_TAIL = TRUCK_ROUTE.slice(6);
const CITY_TAIL = CITY_ROUTE.slice(9);
/** Kerbside bays in front of Çınarkent's wholesale market, one per garage slot (v0.62). */
export const CITY_BAYS = [-86, -81.4, -76.8, -84, -79];
const BAY_Z = CITY_GRID.market - 2.1;
/** From the street corner into the bay, and out of it again. */
const bayIn = (slot: number): P[] => { const x = CITY_BAYS[slot] ?? CITY_BAYS[0]; return [...(x < -78 ? [[x + 5.6, CITY_GRID.market] as P] : []), [x + 2.2, BAY_Z + 0.35], [x, BAY_Z]]; };
const bayOut = (slot: number): P[] => { const x = CITY_BAYS[slot] ?? CITY_BAYS[0]; return [[x, BAY_Z], [x - 1.6, BAY_Z + 0.3], ...CITY_BACK.slice(x < -84 ? 1 : 0)]; };
/** The way home from there, up to the west avenue and market street. */
const CITY_HOME: P[] = CITY_ROUTE.slice(3, 16).reverse();
const WEST: P = [-1, 0];
const EAST: P = [1, 0];

/** Street points strictly between x0 and x1 (in driving order). */
function between(pts: P[], x0: number, x1: number): P[] {
  const lo = Math.min(x0, x1) + 1.2, hi = Math.max(x0, x1) - 1.2;
  return pts.filter((p) => p[0] > lo && p[0] < hi);
}

/** Leg from the garage or a ramp to the stop in front of a ramp (the reversing manoeuvre follows). */
export function arriveLeg(from: 'depot' | DockId, to: DockId, bay: number, len: number, slot: number, fromBay = 0): Leg {
  const segs: Leg = [];
  let pts: P[];
  if (from === 'depot') {
    const g = leaveGarage(slot, len);
    segs.push(g.seg);
    pts = [g.from];
    if (to === 'warehouse') {
      const s = dockStop('warehouse', bay, len, WEST);
      pts.push(...between(STREET_W, g.from[0], s[0]).filter((p) => p[0] > s[0]), s);
    } else {
      pts.push(...STREET_W.filter((p) => p[0] < g.from[0] - 1.5), ...YARD_IN, dockStop('silo', bay, len, EAST));
    }
  } else if (from === 'warehouse') {
    // to the Ambar: out of the ramp, west along the street, up the west lane into the yard
    const e = pullOutEnd('warehouse', fromBay, len);
    pts = [e, [e[0] - 2.4, STREET_Z], ...STREET_W.filter((p) => p[0] < e[0] - 3), ...YARD_IN, dockStop('silo', bay, len, EAST)];
  } else {
    // to the Depo: back along the yard lane, down the west lane, east on the street
    const e = pullOutEnd('silo', fromBay, len);
    const s = dockStop('warehouse', bay, len, EAST);
    pts = [...yardOut(e), [WEST_X, 13.6], [WEST_X, 18.5], ...STREET_E.filter((p) => p[0] < s[0] - 1.2), s];
  }
  segs.push({ pts, rev: false });
  return segs;
}

/** Reversing from the stop onto the ramp. */
export function dockInLeg(dock: DockId, bay: number, len: number, dir: P): Leg {
  const { d, n } = dockPose(dock, bay, len);
  return [{ pts: [dockStop(dock, bay, len, dir), add(d, n, 2.6), add(d, n, 0.9), d], rev: true }];
}

/** Where a truck is after pulling forwards off a ramp. */
export function pullOutEnd(dock: DockId, bay: number, len: number): P {
  const { d, n } = dockPose(dock, bay, len);
  return add(d, n, 2.5);
}

/** Pulling forwards off the ramp. */
export function dockOutLeg(dock: DockId, bay: number, len: number): Leg {
  const { d, n } = dockPose(dock, bay, len);
  return [{ pts: [d, add(d, n, 1.2), pullOutEnd(dock, bay, len)], rev: false }];
}

/** Leg from the last ramp (or straight from the garage, for an old save) to the market or the city. */
export function destLeg(from: 'depot' | DockId, route: RouteId, bay: number, len: number, slot: number): Leg {
  if (from === 'depot') {
    const west = route === 'city', g = leaveGarage(slot, len, west ? -1 : 1);
    const on = west ? [...CITY_ROUTE.slice(3).filter((p) => p[0] < g.from[0] - 1.5), ...bayIn(slot)] : TRUCK_ROUTE.slice(4).filter((p) => p[0] > g.from[0] + 1.5);
    return [g.seg, { pts: [g.from, ...on], rev: false }];
  }
  const e = pullOutEnd(from, bay, len);
  let pts: P[];
  if (from === 'warehouse') {
    pts = route === 'city'
      ? [e, [e[0] - 2.4, STREET_Z], ...STREET_W.filter((p) => p[0] < e[0] - 3), [WEST_X - 1, 12.2], ...CITY_TAIL, ...bayIn(slot)]
      : [e, [e[0] + 2.4, STREET_Z], ...STREET_E.filter((p) => p[0] > e[0] + 3), ...MARKET_TAIL];
  } else {
    pts = route === 'city'
      ? [...yardOut(e), [WEST_X - 1.6, 12], ...CITY_TAIL, ...bayIn(slot)]
      : [...yardOut(e), [WEST_X, 13.6], [WEST_X, 18.5], ...STREET_E, ...MARKET_TAIL];
  }
  return [{ pts, rev: false }];
}

/** Leg home: a three-point turn at the market (for the city: round the block of the wholesale market), back along the route, nose-in into the garage. */
export function homeLeg(route: RouteId, slot: number, len = TRUCK_LEN): Leg {
  const p = slotPoint(slot, len);
  // off the street straight into the own slot, coming from the east (market) or the west (city)
  const side = route === 'city' ? -1 : 1;
  const park: P[] = [[p[0] + side * 2.4, STREET_Z], [p[0] + side * 0.6, 20.3], [p[0], 19.2], p];
  const far = (q: P) => (q[0] - p[0]) * side > 3.4;
  if (route === 'city') return [{ pts: [...bayOut(slot), ...CITY_HOME.filter(far), ...park], rev: false }];
  const end = TRUCK_ROUTE[TRUCK_ROUTE.length - 1], prev = TRUCK_ROUTE[TRUCK_ROUTE.length - 2];
  const h = norm([end[0] - prev[0], end[1] - prev[1]]);
  const left: P = [h[1], -h[0]];
  // reverse with the rear swinging left, then pull away forwards round to the right
  const r = add(add(end, h, -1.4), left, 2.4);
  const back = TRUCK_ROUTE.slice(4).reverse().slice(1).filter(far);
  return [
    { pts: [end, add(end, h, -0.9), r], rev: true },
    { pts: [r, add(r, h, 1.0), ...back, ...park], rev: false },
  ];
}

/** The opening story: from the city hall's corner down the avenue, out of the city and into the farm's garage (v0.62). */
export function storyLeg(len = TRUCK_LEN): Leg {
  const p = slotPoint(0, len), a = CITY_GRID.avenue;
  return [{ pts: [[a, -7], [a, 0], [a, 8.4], [a + 0.7, 11.2], [a + 2.6, 12], [-81, 12], [-70, 12], ...CITY_HOME.filter((q) => p[0] - q[0] > 3.4 && q[0] > -69 && Math.abs(q[1] - 12) < 0.3 || q[0] > WEST_X - 0.1 && p[0] - q[0] > 3.4), [p[0] - 2.4, STREET_Z], [p[0] - 0.6, 20.3], [p[0], 19.2], p], rev: false }];
}

/** Length of a leg's drawn path (straight segments between points). */
export function legLength(leg: Leg): number {
  let l = 0;
  for (const s of leg) for (let i = 1; i < s.pts.length; i++) l += Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]);
  return l;
}
