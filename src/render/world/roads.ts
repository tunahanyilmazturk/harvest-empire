/**
 * Road network data (pure, no Three.js objects) so it can be validated in
 * tests: no road may cross a building footprint or the river, roads may only
 * touch at junctions, and junctions must not meet at a grazing angle.
 *
 * Road ends that stop near a building are extended automatically into the
 * building's footprint and cut just inside its edge, so every lane runs up to
 * a yard, a gate or a pad instead of ending in the grass.
 */
import { BUILDINGS } from '../../data';

export type P = [number, number];

/** River centreline x for a given z, and its half width. */
export const riverX = (z: number) => 31 + 3 * Math.sin(z * 0.06);
export const RIVER_HALF = 3.6;

/** The railway runs north–south (along z) at this x, west of the farm (v0.14). */
export const RAIL_X = -53;
/** The city road leaves the map through a tunnel in the western mountains (v0.15). */
export const ROAD_TUNNEL_X = -198;
const RAIL_X_ABS = 53;

export interface Road {
  pts: P[];
  /** Ribbon width in world units. */
  w: number;
  /** Main roads get a centre line once they are paved. */
  main?: boolean;
}

/** A road after automatic connection: which building (if any) each end runs into. */
export interface ResolvedRoad extends Road {
  /** Building id at the start / end of the road, or null (junction or open end). */
  into: [string | null, string | null];
}

const BRIDGE_Z = 20.5;
const BX = riverX(BRIDGE_Z);

/**
 * Delivery truck path: out of the depot garage, onto the south street, over
 * the bridge to the market (reversed on the way back). It drives on roads
 * that are drawn anyway, so it is not a road itself.
 */
export const TRUCK_ROUTE: P[] = [[13, 15.2], [12.6, 18.4], [13.4, 20.6], [15.5, 21.35], [18.5, 21.2], [22, 21], [27, 20.6], [BX - 5, BRIDGE_Z], [BX + 5, BRIDGE_Z + 0.1], [40, 22], [43, 24]];
/** Indices of the bridge ends in TRUCK_ROUTE. */
export const TRUCK_BRIDGE: [number, number] = [7, 8];

export const ROADS: Road[] = [
  // 0 farm spine: farmhouse junction → between silo and mill → hub → juice factory front → crossroads by the bridge
  { main: true, w: 2.4, pts: [[-7.2, -4.5], [-3.5, -0.4], [3.5, 0.2], [8.5, -2.25], [16.5, -2.3], [21, 0.2], [22.6, 7], [22.8, 14], [22, 21]] },
  // 1 west lane: along the wheat field and the silo, between the cow barn and the dairy, down to the pasture road
  { w: 2.2, pts: [[-7.2, -4.5], [-11, -1.2], [-13.6, 3], [-13.6, 10], [-13.9, 15], [-15.8, 20.5], [-15.8, 28], [-16.4, 32.4]] },
  // 2 south street: west lane → behind the dairy → warehouse and depot fronts → crossroads
  { w: 2.4, pts: [[-13.9, 15], [-9.5, 19.4], [-2, 20.8], [6, 21.3], [14, 21.4], [18.5, 21.2], [22, 21]] },
  // 3 pasture road: sheep farm → past the end of the west lane → behind the spinning mill
  { w: 2.2, pts: [[-33, 34.8], [-29, 33.2], [-24, 32.6], [-17, 32.4], [-11, 32.4], [-4, 32.4]] },
  // 4 orchard road, straight off the spine
  { w: 2.2, pts: [[8.6, -2.3], [8.6, -5.5], [8.7, -10], [8.8, -15.3]] },
  // 5 north road: off the west lane, between the farmhouse and the wheat field → greenhouse → Kahvaltı Vadisi (oil press, konak) → apiary
  { w: 2.4, pts: [[-10.6, -1.55], [-11.9, -5.2], [-13.2, -8.6], [-14, -11.6], [-15.2, -14.2], [-16.6, -16.8], [-17.2, -20], [-17.6, -24], [-16.8, -29], [-13, -33], [-4, -34.6], [4, -34.8], [10.2, -35.4], [12.6, -38.4], [12.9, -40.6]] },
  // 6 olive grove branch
  { w: 2.2, pts: [[-16.8, -29], [-19, -31.5], [-21, -33]] },
  // 7 port road and 8 the back lane to the textile workshop
  { w: 2.6, pts: [[22, 21], [23.5, 26.5], [24, 30]] },
  { w: 2.2, pts: [[23.2, 25.5], [19, 27.4], [15.6, 30.2], [14.6, 36.6], [11.5, 38.4], [7, 38.6]] },
  // 9 east bank: off the bridge road → along the river past the sugar mill → beet field gate; 10 branch to the patisserie
  { w: 2.4, pts: [[39.4, 20.85], [40, 17.5], [39.4, 14], [37.6, 5], [37.9, -2], [40, -5.8], [44.5, -6.6]] },
  { w: 2.2, pts: [[39.24, 13.2], [44, 13.2], [48.4, 13.5]] },
  // 11 bridge road: crossroads → over the river → market square
  { main: true, w: 3.4, pts: [[22, 21], [27, 20.6], [BX - 5, BRIDGE_Z], [BX + 5, BRIDGE_Z + 0.1], [40, 22], [43, 24]] },
  // 12 depot drive: garage apron → south street
  { w: 2.6, pts: [[12.5, 17.4], [12.8, 19.8], [13.4, 21.35]] },
  // 13 farmhouse drive
  { main: true, w: 2.4, pts: [[-7.2, -4.5], [-6.6, -10.8]] },
  // 14 river lane (v0.13 fish chain): east road → along the east bank → smokehouse and fishing pier
  { w: 2.2, pts: [[38.95, -3.9], [37.5, -9], [37, -15], [37.4, -22], [38.4, -28.6]] },
  // 15 city road (v0.14): off the west lane, between the wheat field and the cow barn, past the station,
  // over the level crossing and into the hills towards the city
  { w: 2.6, pts: [[-13.7, 11.6], [-18, 11.8], [-26, 11.9], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-70, 12.6], [-84, 14.5], [-100, 15], [-114, 14], [-126, 12.8], [-140, 12.2], [-156, 11.2], [-172, 11.8], [-186, 12.6], [ROAD_TUNNEL_X + 0.6, 12.6]] },
  // 16 station forecourt: city road → station
  { w: 2.4, pts: [[-46, 11.9], [-46, 10.3]] },
  // ---- v0.17 regional chains (lanes in the bought regions)
  // 17, 18 Nehir Ötesi Ovası: off the farm track to the seed roastery and the sunflower field
  { w: 2.2, pts: [[88, 25.2], [87, 19]] },
  { w: 2.2, pts: [[100, 26.6], [103, 17.5]] },
  // 19 Çam Ormanı: off the city road, between the chestnut grove and the confectioner
  { w: 2.2, pts: [[-87.5, 14.61], [-87.5, 6], [-88, 2]] },
  // 20 Göl Kıyısı: out of the sheep farm yard down to the duck farm; 21 round it to the noodle house
  { w: 2.2, pts: [[-30, 49.5], [-29, 58], [-28, 66]] },
  { w: 2.2, pts: [[-29, 58], [-38, 62], [-40.5, 76], [-37, 91]] },
  // 22 Yayla: out of the apiary yard up to the tea factory; 23 on to the tea garden
  { w: 2.2, pts: [[16, -55.5], [10, -60.75], [4, -66]] },
  { w: 2.2, pts: [[10, -60.75], [11, -70], [10.5, -78], [8, -84.5]] },
  // 24 Mermer Ocağı: off the city road to the marble workshop
  { w: 2.4, pts: [[-145, 11.89], [-145, 22]] },
  // 25 Ambar yard (v0.20): off the west lane, along the loading ramps in front of the granary
  { w: 2.4, pts: [[-13.7, 11.6], [-11.4, 12.9], [-6.2, 13.3]] },
];

/** Where the city road crosses the railway (level crossing). */
export const CROSSING: P = [RAIL_X, 11.9];
/**
 * City truck path: depot → south street → west lane → city road → over the level crossing,
 * through the Çam Ormanı and the Mermer Ocağı valley into the road tunnel (reversed on the way back).
 */
export const CITY_ROUTE: P[] = [
  [13, 15.2], [12.6, 18.4], [13.2, 20.9], [10, 21.35], [6, 21.3], [-2, 20.8], [-9.5, 19.4], [-13.9, 15], [-13.7, 11.6],
  [-18, 11.8], [-26, 11.9], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-70, 12.6], [-84, 14.5], [-100, 15], [-114, 14], [-126, 12.8], [-140, 12.2], [-156, 11.2], [-172, 11.8], [-186, 12.6], [ROAD_TUNNEL_X + 0.6, 12.6], [ROAD_TUNNEL_X - 7, 12.6],
];

/** The road the delivery truck crosses the river on (for the bridge and its power line). */
export const BRIDGE_ROAD = ROADS[11];

// ------------------------------------------------------------ footprints --

export interface Footprint { id: string; x: number; z: number; cos: number; sin: number; cx: number; cz: number; hx: number; hz: number }

/** World-space building footprints (oriented rectangles) from the building data. */
export const FOOTPRINTS: Footprint[] = BUILDINGS.map((b) => {
  const [x0, z0, x1, z1] = b.footprint;
  return { id: b.id, x: b.position[0], z: b.position[1], cos: Math.cos(b.rotation), sin: Math.sin(b.rotation), cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
});

function toLocal(f: Footprint, x: number, z: number): P {
  const dx = x - f.x, dz = z - f.z;
  return [dx * f.cos - dz * f.sin, dx * f.sin + dz * f.cos];
}
function toWorld(f: Footprint, lx: number, lz: number): P {
  return [f.x + lx * f.cos + lz * f.sin, f.z - lx * f.sin + lz * f.cos];
}

/** Signed distance from (x, z) to a footprint's edge (negative inside). */
export function footprintDistance(f: Footprint, x: number, z: number): number {
  const [lx, lz] = toLocal(f, x, z);
  const qx = Math.abs(lx - f.cx) - f.hx, qz = Math.abs(lz - f.cz) - f.hz;
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}

/** Nearest footprint to (x, z) and the signed distance to it. */
export function nearestFootprint(x: number, z: number): { f: Footprint; d: number } {
  let best = FOOTPRINTS[0], bd = Infinity;
  for (const f of FOOTPRINTS) { const d = footprintDistance(f, x, z); if (d < bd) { bd = d; best = f; } }
  return { f: best, d: bd };
}

/**
 * Nearest point on a footprint's edge to (x, z), moved `inset` towards the
 * inside: where a short drive from the road meets the building (v0.21 carts).
 */
export function edgePoint(f: Footprint, x: number, z: number, inset = 0): P {
  const [lx, lz] = toLocal(f, x, z);
  let ex = Math.max(f.cx - f.hx, Math.min(f.cx + f.hx, lx));
  let ez = Math.max(f.cz - f.hz, Math.min(f.cz + f.hz, lz));
  if (ex === lx && ez === lz) return [x, z]; // already inside
  const ox = lx - ex, oz = lz - ez, ol = Math.hypot(ox, oz) || 1;
  ex -= (ox / ol) * inset; ez -= (oz / ol) * inset;
  return toWorld(f, ex, ez);
}

// --------------------------------------------------------- auto-connect --

/** How far a road end may be from a building to be connected to it. */
const CONNECT_REACH = 5.5;
/** How deep a road end tucks under a building's edge before it is cut. */
export const TUCK = 0.6;

function distToPolyline(x: number, z: number, pts: P[]) {
  let d = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return d;
}

/** Does this end point lie on another road (a junction)? */
function isJunction(p: P, self: Road, roads: Road[] = ROADS) {
  return roads.some((r) => r !== self && distToPolyline(p[0], p[1], r.pts) < 1.2);
}

/**
 * Extends one open road end into the nearest building within reach: a point
 * on the building's edge facing the road, then one just inside it, so the
 * lane meets the building squarely and tucks under its pad.
 */
function connectEnd(end: P, prev: P): { pts: P[]; into: string | null } {
  const { f, d } = nearestFootprint(end[0], end[1]);
  if (d > CONNECT_REACH) return { pts: [], into: null };
  if (d <= 0.3) {
    // already at the edge: one more step inwards along the road
    const dx = end[0] - prev[0], dz = end[1] - prev[1], l = Math.hypot(dx, dz) || 1;
    return { pts: [[end[0] + (dx / l) * (TUCK + 0.6), end[1] + (dz / l) * (TUCK + 0.6)]], into: f.id };
  }
  // nearest point on the rectangle, and the inward normal of that side
  const [lx, lz] = toLocal(f, end[0], end[1]);
  const ex = Math.max(f.cx - f.hx, Math.min(f.cx + f.hx, lx));
  const ez = Math.max(f.cz - f.hz, Math.min(f.cz + f.hz, lz));
  const ox = lx - ex, oz = lz - ez; // outward from the edge point to the road end
  const ol = Math.hypot(ox, oz) || 1;
  const edge = toWorld(f, ex + (ox / ol) * 0.8, ez + (oz / ol) * 0.8);
  const inside = toWorld(f, ex - (ox / ol) * (TUCK + 0.6), ez - (oz / ol) * (TUCK + 0.6));
  const pts: P[] = [];
  if (d > 1.6) pts.push(edge);
  pts.push(inside);
  return { pts, into: f.id };
}

let resolved: ResolvedRoad[] | null = null;

/** The drawn network: ROADS with open ends connected to nearby buildings. */
export function resolveRoads(): ResolvedRoad[] {
  if (resolved) return resolved;
  resolved = ROADS.map((r) => {
    const pts = r.pts.slice();
    const into: [string | null, string | null] = [null, null];
    if (!isJunction(pts[0], r)) {
      const c = connectEnd(pts[0], pts[1]);
      pts.unshift(...c.pts.reverse());
      into[0] = c.into;
    }
    const n = pts.length;
    if (!isJunction(pts[n - 1], r)) {
      const c = connectEnd(pts[n - 1], pts[n - 2]);
      pts.push(...c.pts);
      into[1] = c.into;
    }
    return { ...r, pts, into };
  });
  return resolved;
}
