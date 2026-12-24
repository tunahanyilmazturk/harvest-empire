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
/** The highway leaves the map through a tunnel in the mountains behind the quarry (v0.15). */
export const ROAD_TUNNEL_X = -262;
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
/** The village street behind the farmhouse. */
export const VILLAGE_Z = -24.7;
/** Çınarkent's grid (v0.62): the boulevard in from the village, the avenue across it, and the street past the wholesale market. */
export const CITY_GRID = { boulevard: 12, avenue: -92, market: 34, bazaar: -11, north: -34, west: -114, east: -70 };
/** Country lanes (v0.55): the plains lane, the forest lane and the lake road pass their buildings on these lines. */
export const PLAINS_X = 93.5, FOREST_X = -151.5, LAKE_X = -41.6;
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
  // 4 the village street: west avenue → cottages and coffee house → down the east avenue → bread street → crossroads
  { main: true, w: 2.4, pts: [[WEST_X, VILLAGE_Z], [-6, VILLAGE_Z], [4, VILLAGE_Z], [12, VILLAGE_Z], [18.2, VILLAGE_Z], [20.4, -24.3], [21.6, -23.1], [EAST_X, -21], [EAST_X, -16], [EAST_X, -10], [EAST_X, -6], [EAST_X, 0], [EAST_X, 7], [EAST_X, 14], [EAST_X, STREET_Z]] },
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
  // over the level crossing, straight through Çınarkent as its boulevard, then past the forest and the quarry to the tunnel
  { main: true, w: 2.6, pts: [[WEST_X, 12], [-20, 12], [-26, 12], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-70, 12], [-81, 12], [-92, 12], [-103, 12], [-114, 12], [-124, 12], [-134, 12.6], [-148, 14.5], [-164, 15], [-178, 14], [-190, 12.8], [-204, 12.2], [-220, 11.2], [-236, 11.8], [-250, 12.6], [ROAD_TUNNEL_X + 0.6, 12.4]] },
  // 13 station forecourt: city road → station
  { w: 2.4, pts: [[-46, 11.9], [-46, 10.3]] },
  // ---- country lanes (v0.55): every region building stands on a road. The ground is levelled under
  // them (terrain.ts), and they reach a yard at its front or side, never through the back wall.
  // 14 Konya Ovası: round the market square, across the plain and on to the salt works on the coast
  { land: true, w: 2.4, pts: [[BANK_X, 20.8], [39.4, 25], [39.5, 29.4], [40.5, 31.9], [43, 32.8], [50, 32.8], [58, 32.8], [66, 31.4], [75, 27.6], [84, 26], [PLAINS_X, 26.2], [101, 28.2], [106, 33], [112, 36.6], [119, 36.4], [128, 35.2], [137, 35], [142.6, 35], [145.2, 34.4], [146, 32.8]] },
  // 15 plains lane: seed roastery and sunflower field, past the windmill into the Kızıl Kanyon
  { land: true, w: 2.2, pts: [[PLAINS_X, 26.2], [PLAINS_X, 14.6], [PLAINS_X, 8], [PLAINS_X, 0], [91.5, -8], [89, -18], [89.5, -35], [92.5, -54], [95.4, -68], [96, -77.4]] },
  // 16 Küre Dağları: off the highway between the chestnut grove and the confectioner, round the clearing, over the wind ridge to the observatory hill
  { land: true, w: 2.2, pts: [[FOREST_X, 14.61], [FOREST_X, 7], [FOREST_X, 2.6], [FOREST_X, -8], [-147.5, -16], [-143.5, -26], [-143.5, -40], [-137.5, -49], [-130.9, -56.2], [-127.2, -63.7], [-128.3, -69.8], [-134, -74], [-141, -82], [-145.1, -89.6], [-148, -101.5], [-154.2, -115.4], [-155, -120.6], [-152, -124.2], [-139.2, -125.6], [-133, -130]] },
  // 17 Van Gölü: off wool street, between the orchard and the sheep farm, down to the duck farm; 18 past the noodle house to the rice mill
  { land: true, w: 2.2, pts: [[-31, 34], [-31, 40], [-31, 48], [-30.4, 53], [-29, 58], [-28, 66]] },
  { land: true, w: 2.2, pts: [[-29, 58], [-37, 62], [-40.6, 74], [LAKE_X, 90], [LAKE_X, 99.9], [-40.2, 106], [-34, 112], [-23, 116.4], [-12, 118], [-3.4, 118.8], [0.8, 120], [2, 122.4]] },
  // 19 Yayla: out of the apiary yard up to the tea factory; 20 past the tea garden to the mineral springs
  { land: true, w: 2.2, pts: [[16, -49.5], [14.5, -55], [10.4, -60.4], [6, -62.4], [3, -63.8], [2.2, -66.2]] },
  { land: true, w: 2.2, pts: [[10.4, -60.4], [11.6, -70], [14.6, -79], [17.6, -88], [18, -98], [16.8, -109], [13.4, -119], [12, -127.4]] },
  // 21 Afyon Ocakları: off the city road, round the side of the marble workshop
  { land: true, w: 2.4, pts: [[-201, 12.3], [-201, 20], [-201, 28], [-201.6, 31.6], [-202.6, 32.8]] },
  // 22 service lane: off the west avenue, along the Ambar's loading ramps and into the Depo yard (v0.54, before it ended in the grass)
  { w: 2.4, pts: [[WEST_X, 12], [-13.8, 12.4], [-12.4, 12.8], [-10.5, YARD_Z], [-7, YARD_Z], [-4.6, YARD_Z]] },
  // 23 Düden Şelalesi: the city's avenue carried on south-east, down to the trout farm
  { land: true, w: 2.4, pts: [[-92, 34], [-92, 42], [-92, 52], [-90, 60], [-83, 67], [-74, 72], [-65.6, 79], [-61.6, 87], [-61.4, 94], [-63, 98.6], [-66, 100], [-68, 99.6], [-68.8, 98.2]] },
  // 24 Güneşli Bağlar: off the plains road down between the vines to the pekmez house
  { land: true, w: 2.2, pts: [[75, 27.6], [72.6, 40], [73.6, 56], [78, 70], [79.6, 84], [78.8, 98], [79.2, 107.4], [80.6, 110.6]] },
];

/**
 * Çınarkent's streets and the roads from it to the lands (v0.62). They are
 * appended, so the numbers above stay what they were.
 */
const G = CITY_GRID;
ROADS.push(
  // the ring, north and south of the boulevard
  { main: true, w: 2.4, pts: [[G.west, G.boulevard], [G.west, 4], [G.west, G.bazaar], [G.west, -24], [G.west, -31], [-113.1, -33.1], [-111, G.north], [-103, G.north], [G.avenue, G.north], [-81, G.north], [-73, G.north], [-70.9, -33.1], [G.east, -31], [G.east, -24], [G.east, G.bazaar], [G.east, 4], [G.east, G.boulevard]] },
  { main: true, w: 2.4, pts: [[G.west, G.boulevard], [G.west, 20], [G.west, 31], [-113.1, 33.1], [-111, G.market], [-103, G.market], [G.avenue, G.market], [-81, G.market], [-73, G.market], [-70.9, 33.1], [G.east, 31], [G.east, 20], [G.east, G.boulevard]] },
  // school and bazaar street
  { main: true, w: 2.4, pts: [[G.west, G.bazaar], [-103, G.bazaar], [G.avenue, G.bazaar], [-81, G.bazaar], [G.east, G.bazaar]] },
  // the avenue, block by block
  { main: true, w: 2.6, pts: [[G.avenue, G.north], [G.avenue, -22], [G.avenue, G.bazaar]] },
  { main: true, w: 2.6, pts: [[G.avenue, G.bazaar], [G.avenue, 0], [G.avenue, G.boulevard]] },
  { main: true, w: 2.6, pts: [[G.avenue, G.boulevard], [G.avenue, 23], [G.avenue, G.market]] },
  // Uludağ: the avenue carried on north
  { land: true, w: 2.4, pts: [[G.avenue, G.north], [G.avenue, -44], [G.avenue, -53], [-91.4, -58.5], [-94, -65.4]] },
  // the far lands: Çıldır Gölü, Sultan Sazlığı, Mardin and Kaz Dağları
  { land: true, w: 2.2, pts: [[-91.6, -56.6], [-88, -58.6], [-81.9, -64.9], [-76, -74], [-73.9, -86.5], [-69.4, -98.7], [-66.3, -116.7], [-66, -128]] },
  { land: true, w: 2.2, pts: [[-61.4, 94.6], [-58.8, 97.2], [-58.4, 103], [-60.6, 111], [-62.6, 119], [-65, 126]] },
  { land: true, w: 2.2, pts: [[-136, 12.8], [-131, 19], [-127.6, 27], [-129, 38], [-131, 51], [-129, 64.5], [-130.6, 76], [-127.8, 85.5], [-129.2, 96.5], [-129.1, 109.6], [-133, 124]] },
  // Isparta and İstanbul, up to the foot of the bridge; Kapadokya and Harran
  { land: true, w: 2.2, pts: [[-201, 24], [-197, 27], [-193, 35], [-191.3, 44], [-191.4, 51], [-196.5, 62], [-205.4, 72], [-204, 80], [-203.7, 94], [-203.4, 108.4], [-198.4, 118], [-198.8, 124.6], [-204.4, 129], [-211.4, 131.2], [-216.2, 134.9]] },
  { land: true, w: 2.2, pts: [[-196, 12.6], [-193.6, 7.4], [-186, -2.4], [-184.8, -11], [-190, -26.6], [-191.5, -51.9], [-200.6, -66.3], [-202.4, -76], [-203.8, -92], [-203.8, -112.6], [-199.4, -127], [-199, -133]] },
  // Ağrı Dağı and Efes, on from the canyon and the vineyards
  { land: true, w: 2.2, pts: [[95.4, -68], [90.6, -70.6], [84.6, -81], [82.6, -91.5], [84.4, -100], [83, -109.8], [84.7, -113.4], [89.9, -118.5], [96.2, -122.7], [104, -126]] },
  { land: true, w: 2.2, pts: [[79, 102.6], [75, 103.4], [72.4, 106], [72.6, 110.6], [75.6, 116.4], [78.4, 120], [80.6, 122.6]] },
  // Yayla: the west avenue carried on behind the breakfast valley (before, the only way up led through the apiary's yard)
  { land: true, w: 2.2, pts: [[WEST_X, -35], [-16.9, -37], [-17.85, -40], [-17.8, -46], [-15.6, -51], [-9.6, -53.6], [0, -54.2], [14.5, -55]] },
);

/** Where the city road crosses the railway (level crossing). */
export const CROSSING: P = [RAIL_X, 11.9];
/**
 * City truck path: depot → market street → west avenue → city road → over the level crossing into
 * Çınarkent, round to the wholesale market. The last stretch and the way back depend on the bay (truckPaths.ts).
 */
export const CITY_ROUTE: P[] = [
  [DRIVE_X, 15.2], [DRIVE_X, 18.4], [12.4, 20.4], [10, STREET_Z], [6, STREET_Z], [-2, STREET_Z], [-9, STREET_Z], [WEST_X, 15], [WEST_X, 12],
  [-20, 12], [-26, 12], [-34, 11.9], [-42, 11.9], [-RAIL_X_ABS + 6, 11.9], [RAIL_X, 11.9], [-RAIL_X_ABS - 7, 11.9], [-67.6, 12], [-69.4, 12.6], [G.east, 14.4], [G.east, 22], [G.east, 31], [-70.9, 33.1], [-73, G.market],
];
/** From the wholesale market round the block: up the avenue and back onto the boulevard. */
export const CITY_BACK: P[] = [[-89.4, G.market], [-91.3, 33.3], [G.avenue, 31.4], [G.avenue, 23], [G.avenue, 14.6], [-91.3, 12.7], [-89.4, 12], [-81, 12], [-70, 12]];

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
  // the terrain asks this several times in a row for the same point
  if (x === last.x && z === last.z) return last.hit;
  let best = FOOTPRINTS[0], bd = Infinity;
  FOOTPRINTS.forEach((f, i) => {
    // too far off for even its round outline to be nearer than the best so far
    const [mx, mz, r] = ROUND[i], reach = bd + r;
    if ((x - mx) * (x - mx) + (z - mz) * (z - mz) >= reach * reach && reach > 0) return;
    const d = footprintDistance(f, x, z);
    if (d < bd) { bd = d; best = f; }
  });
  last = { x, z, hit: { f: best, d: bd } };
  return last.hit;
}
/** Middle and radius of the circle round each footprint. */
const ROUND = FOOTPRINTS.map((f) => [...toWorld(f, f.cx, f.cz), Math.hypot(f.hx, f.hz)] as const);
let last: { x: number; z: number; hit: { f: Footprint; d: number } } = { x: NaN, z: NaN, hit: { f: FOOTPRINTS[0], d: Infinity } };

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
