/**
 * Road network data (pure, no Three.js objects) so it can be validated in
 * tests: no road may cross a building footprint or the river, roads may only
 * touch at junctions, and junctions must not meet at a grazing angle.
 *
 * Road ends that stop near a building are extended automatically into the
 * building's footprint and cut just inside its edge, so every lane runs up to
 * a yard, a gate or a pad instead of ending in the grass.
 */
import { BUILDINGS, CITY } from '../../data';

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
  /** Country lane: the ground is levelled along it (v0.55). */
  land?: boolean;
}

/** A road after automatic connection: which building (if any) each end runs into. */
export interface ResolvedRoad extends Road {
  /** Building id at the start / end of the road, or null (junction or open end). */
  into: [string | null, string | null];
}

const BRIDGE_Z = 20.5;
const BX = riverX(BRIDGE_Z);

/**
 * The valley's street grid (v0.44). Two avenues run north–south, straight
 * streets cross between them, and every street belongs to one production
 * chain (see data/districts.ts). Trucks drive on the same lines
 * (truckPaths.ts), so change these numbers, not the paths.
 */
export const WEST_X = -15.5;
export const EAST_X = 22;
/** East bank avenue, along the river. */
export const BANK_X = 39.5;
/** Market street: past the Depo and the garage to the bridge. */
export const STREET_Z = 21;
/** The town centre's main street (v0.59). */
export const CITY_Z = -24.7;
/** Country lanes (v0.55): the plains lane, the forest lane and the lake road pass their buildings on these lines. */
export const PLAINS_X = 93.5, FOREST_X = -87.5, LAKE_X = -41.6;
/** Service lane between the Ambar and the Depo. */
export const YARD_Z = 12.9;
/** Depot drive, garage apron → market street. */
export const DRIVE_X = 13;

/**
 * Delivery truck path: out of the depot garage, onto market street, over
 * the bridge to the market (reversed on the way back). It drives on roads
 * that are drawn anyway, so it is not a road itself.
 */
export const TRUCK_ROUTE: P[] = [[DRIVE_X, 15.2], [DRIVE_X, 18.4], [13.6, 20.4], [15.6, STREET_Z], [18.5, STREET_Z], [EAST_X, STREET_Z], [27, 20.7], [BX - 5, BRIDGE_Z], [BX + 5, BRIDGE_Z + 0.1], [41, 21.6], [44, 24.2]];
/** Indices of the bridge ends in TRUCK_ROUTE. */
export const TRUCK_BRIDGE: [number, number] = [7, 8];

export const ROADS: Road[] = [
  // 0 bread street: west avenue → mill, bakery, juice factory → east avenue
  { main: true, w: 2.4, pts: [[WEST_X, 0], [-8, 0], [0, 0], [8, 0], [15, 0], [EAST_X, 0]] },
  // 1 west avenue: breakfast street in the north → every district west of the river → wool street
  { main: true, w: 2.4, pts: [[WEST_X, -35], [WEST_X, -24], [WEST_X, -13.4], [WEST_X, 0], [WEST_X, 12], [WEST_X, STREET_Z], [WEST_X, 34]] },
  // 2 market street: west avenue → Depo and garage fronts → crossroads by the bridge
  { main: true, w: 2.4, pts: [[WEST_X, STREET_Z], [-9, STREET_Z], [-2, STREET_Z], [6, STREET_Z], [DRIVE_X, STREET_Z], [18.5, STREET_Z], [EAST_X, STREET_Z]] },
  // 3 wool street: orchard → sheep farm → spinning mill → textile workshop → port avenue
  { w: 2.2, pts: [[-41, 34.8], [-40.6, 34.3], [-39.6, 34], [-36, 34], [-31, 34], [-25, 34], [-20, 34], [WEST_X, 34], [-6, 34], [4, 34], [10, 34], [13, 33.4], [14.9, 31.6], [15.4, 29], [16.3, 27], [18.4, 26.2], [EAST_X, 26.2]] },
  // 4 the town's main street: west avenue → town hall and bazaar → down the east avenue → bread street → crossroads
  { main: true, w: 2.4, pts: [[WEST_X, CITY_Z], [-6, CITY_Z], [4, CITY_Z], [12, CITY_Z], [18.2, CITY_Z], [20.4, -24.3], [21.6, -23.1], [EAST_X, -21], [EAST_X, -16], [EAST_X, -10], [EAST_X, -6], [EAST_X, 0], [EAST_X, 7], [EAST_X, 14], [EAST_X, STREET_Z]] },
  // 5 breakfast street: olive grove → oil press → konak → apiary, straight along the northern edge
  { w: 2.4, pts: [[-28, -36.3], [-27.8, -35.7], [-26.8, -35.1], [-25, -35], [-20, -35], [WEST_X, -35], [-6, -35], [4, -35], [11, -35], [14.5, -35.2], [16.4, -36], [17, -37]] },
  // 6 greenhouse street: west avenue → cannery → greenhouse
  { w: 2.2, pts: [[WEST_X, -13.4], [-22, -13.4], [-32, -13.4], [-38.6, -13.4], [-40.6, -13.7], [-41.4, -14.5], [-41.5, -15.6]] },
  // 7 port avenue: the east avenue carried on to the quay
  { w: 2.6, pts: [[EAST_X, STREET_Z], [EAST_X, 26.2], [EAST_X, 29.4]] },
  // 8 farmhouse drive, straight across from greenhouse street
  { w: 2.2, pts: [[WEST_X, -13.4], [-12.6, -13.4]] },
  // 9 bank avenue: bridge road → patisserie, sugar mill, beet field → smokehouse and fishing pier
  { main: true, w: 2.4, pts: [[BANK_X, 20.8], [BANK_X, 14], [BANK_X, 5], [BANK_X, -5], [BANK_X, -15], [BANK_X, -24], [BANK_X, -29]] },
  // 10 bridge road: crossroads → over the river → market square
  { main: true, w: 3.4, pts: [[EAST_X, STREET_Z], [27, 20.7], [BX - 5, BRIDGE_Z], [BX + 5, BRIDGE_Z + 0.1], [41, 21.6], [44, 24.2]] },
  // 11 depot drive: garage apron → market street
  { w: 2.6, pts: [[DRIVE_X, 18.4], [DRIVE_X, STREET_Z]] },
  // 12 city road (v0.14): off the west avenue, between the wheat field and the cow barn, past the station,
  // over the level crossing and into the hills towards the city
  { w: 2.6, pts: [[WEST_X, 12], [-20, 12], [-26, 12], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-70, 12.6], [-84, 14.5], [-100, 15], [-114, 14], [-126, 12.8], [-140, 12.2], [-156, 11.2], [-172, 11.8], [-186, 12.6], [ROAD_TUNNEL_X + 0.6, 12.6]] },
  // 13 station forecourt: city road → station
  { w: 2.4, pts: [[-46, 11.9], [-46, 10.3]] },
  // ---- country lanes (v0.55): every region building stands on a road. The ground is levelled under
  // them (terrain.ts), and they reach a yard at its front or side, never through the back wall.
  // 14 Nehir Ötesi Ovası: round the market square, across the plain and on to the salt works on the coast
  { land: true, w: 2.4, pts: [[BANK_X, 20.8], [39.4, 25], [39.5, 29.4], [40.5, 31.9], [43, 32.8], [50, 32.8], [58, 32.8], [66, 31.4], [75, 27.6], [84, 26], [PLAINS_X, 26.2], [101, 28.2], [106, 33], [112, 36.6], [119, 36.4], [128, 35.2], [137, 35], [142.6, 35], [145.2, 34.4], [146, 32.8]] },
  // 15 plains lane: seed roastery and sunflower field, past the windmill into the Kızıl Kanyon
  { land: true, w: 2.2, pts: [[PLAINS_X, 26.2], [PLAINS_X, 14.6], [PLAINS_X, 8], [PLAINS_X, 0], [91.5, -8], [89, -18], [89.5, -35], [92.5, -54], [95.4, -68], [96, -77.4]] },
  // 16 Çam Ormanı: between the chestnut grove and the confectioner, round the clearing, up to the snow peak
  { land: true, w: 2.2, pts: [[FOREST_X, 14.61], [FOREST_X, 7], [FOREST_X, 2.6], [FOREST_X, -8], [-83.5, -16], [-79.5, -26], [-79.5, -40], [-85, -52], [-92, -59], [-94, -65.4]] },
  // 17 Göl Kıyısı: off wool street, between the orchard and the sheep farm, down to the duck farm; 18 past the noodle house to the rice mill
  { land: true, w: 2.2, pts: [[-31, 34], [-31, 40], [-31, 48], [-30.4, 53], [-29, 58], [-28, 66]] },
  { land: true, w: 2.2, pts: [[-29, 58], [-37, 62], [-40.6, 74], [LAKE_X, 90], [LAKE_X, 99.9], [-40.2, 106], [-34, 112], [-23, 116.4], [-12, 118], [-3.4, 118.8], [0.8, 120], [2, 122.4]] },
  // 19 Yayla: out of the apiary yard up to the tea factory; 20 past the tea garden to the mineral springs
  { land: true, w: 2.2, pts: [[16, -49.5], [14.5, -55], [10.4, -60.4], [6, -62.4], [3, -63.8], [2.2, -66.2]] },
  { land: true, w: 2.2, pts: [[10.4, -60.4], [11.6, -70], [14.6, -79], [17.6, -88], [18, -98], [16.8, -109], [13.4, -119], [12, -127.4]] },
  // 21 Mermer Ocağı: off the city road, round the side of the marble workshop
  { land: true, w: 2.4, pts: [[-137, 12.3], [-137, 20], [-137, 28], [-137.6, 31.6], [-138.6, 32.8]] },
  // 22 service lane: off the west avenue, along the Ambar's loading ramps and into the Depo yard (v0.54, before it ended in the grass)
  { w: 2.4, pts: [[WEST_X, 12], [-13.8, 12.4], [-12.4, 12.8], [-10.5, YARD_Z], [-7, YARD_Z], [-4.6, YARD_Z]] },
  // 23 Şelale Vadisi: off the city road through the forest glade to the trout farm
  { land: true, w: 2.2, pts: [[-70, 12.6], [-69.6, 22], [-70, 40], [-70.5, 56], [-68, 70], [-62.8, 80], [-61.2, 90], [-61.8, 96], [-63.6, 99], [-66, 100], [-68, 99.6], [-68.8, 98.2]] },
  // 24 Güneşli Bağlar: off the plains road down between the vines to the pekmez house
  { land: true, w: 2.2, pts: [[75, 27.6], [72.6, 40], [73.6, 56], [78, 70], [79.6, 84], [78.8, 98], [79.2, 107.4], [80.6, 110.6]] },
];

/** Where the city road crosses the railway (level crossing). */
export const CROSSING: P = [RAIL_X, 11.9];
/**
 * City truck path: depot → market street → west avenue → city road → over the level crossing,
 * through the Çam Ormanı and the Mermer Ocağı valley into the road tunnel (reversed on the way back).
 */
export const CITY_ROUTE: P[] = [
  [DRIVE_X, 15.2], [DRIVE_X, 18.4], [12.4, 20.4], [10, STREET_Z], [6, STREET_Z], [-2, STREET_Z], [-9, STREET_Z], [WEST_X, 15], [WEST_X, 12],
  [-20, 12], [-26, 12], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-70, 12.6], [-84, 14.5], [-100, 15], [-114, 14], [-126, 12.8], [-140, 12.2], [-156, 11.2], [-172, 11.8], [-186, 12.6], [ROAD_TUNNEL_X + 0.6, 12.6], [ROAD_TUNNEL_X - 7, 12.6],
];

/** The road the delivery truck crosses the river on (for the bridge and its power line). */
export const BRIDGE_ROAD = ROADS[10];
export const BREAD_STREET = ROADS[0], WEST_AVENUE = ROADS[1], MARKET_STREET = ROADS[2], EAST_AVENUE = ROADS[4], BANK_AVENUE = ROADS[9], DEPOT_DRIVE = ROADS[11], CITY_ROAD = ROADS[12];

// ------------------------------------------------------------ footprints --

export interface Footprint { id: string; x: number; z: number; cos: number; sin: number; cx: number; cz: number; hx: number; hz: number }

/** World-space building footprints (oriented rectangles) from the building data, the town centre's included. */
export const FOOTPRINTS: Footprint[] = [...BUILDINGS, ...CITY.map((c) => ({ ...c, rotation: 0 }))].map((b) => {
  const [x0, z0, x1, z1] = b.footprint;
  return { id: b.id, x: b.position[0], z: b.position[1], cos: Math.cos(b.rotation), sin: Math.sin(b.rotation), cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
});

export function toLocal(f: Footprint, x: number, z: number): P {
  const dx = x - f.x, dz = z - f.z;
  return [dx * f.cos - dz * f.sin, dx * f.sin + dz * f.cos];
}
export function toWorld(f: Footprint, lx: number, lz: number): P {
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
