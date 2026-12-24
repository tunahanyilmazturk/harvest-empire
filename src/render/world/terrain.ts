import * as THREE from 'three';
import { BUILDING_MAP, REGIONS, type RegionScenery } from '../../data';
import { RAIL_X, RIVER_HALF, ROAD_TUNNEL_X, CITY_ROAD as CITY, nearestFootprint, resolveRoads, riverX } from './roads';
import { RAIL_BED_HALF, RAIL_END } from './railway';

type P = [number, number];

/** Ground shape and texture shared by the world, vehicles and decor. */

export function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function vnoise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function distToSegment(px: number, pz: number, a: P, b: P) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}
export function distToPolyline(px: number, pz: number, line: P[]) {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, distToSegment(px, pz, line[i], line[i + 1]));
  return d;
}

/** The lake of the Van Gölü region (v0.15): an ellipse fed by the river on its east side. */
export const LAKE = { x: 7, z: 88, rx: 21, rz: 20 };
const LAKE_FLOOR = -1.6;

/** 0 at the lake's shore line, negative inside, positive outside (in ellipse radii). */
export function lakeEdge(x: number, z: number): number {
  const e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  return e - 1 + (vnoise(x * 0.09 + 40, z * 0.09) - 0.5) * 0.16;
}

/** The bay of the Bodrum region (v0.16): open sea between the mountains south of the coast. */
export const BAY = { x: 186, z: -2, rx: 36, rz: 42 };
const BAY_FLOOR = -2.6;
export function bayEdge(x: number, z: number): number {
  const e = Math.hypot((x - BAY.x) / BAY.rx, (z - BAY.z) / BAY.rz);
  return e - 1 + (vnoise(x * 0.07 - 12, z * 0.07) - 0.5) * 0.14;
}

/** The pool under the waterfall of the Düden Şelalesi (v0.16). */
export const FALLS_POOL = { x: -87, z: 81, r: 7 };
/** Distance across the Düden Şelalesi corner, from its inner corner (the cliff stands at 46..50). */
export const fallsU = (x: number, z: number) => ((-60 - x) + (z - 54)) * 0.7071;
/** The marble quarry pit of the Afyon Ocakları (v0.16). */
export const QUARRY_PIT = { x: -224, z: -28, r: 20 };
/** Metres outside the pit's rim (negative inside). Cut square with worn corners, the way marble is quarried. */
export const quarryEdge = (x: number, z: number) => {
  const a = (x - QUARRY_PIT.x) * 0.94 + (z - QUARRY_PIT.z) * 0.34, b = (z - QUARRY_PIT.z) * 0.94 - (x - QUARRY_PIT.x) * 0.34;
  return Math.pow(a * a * a * a + b * b * b * b, 0.25) - QUARRY_PIT.r;
};
/** The snow peak of the Uludağ (v0.16). */
export const PEAK = { x: -106, z: -104 };

// ---- v0.60: landmarks of the far lands (terrain and scenery share them)
/** The theatre of the Efes: its stage; the seats climb the slope behind it, facing the camera. */
export const THEATRE = { x: 90, z: 144, r0: 6, r1: 20 };
/** Metres of theatre seating above the stage at a point, 0 outside the seats. */
export function theatreRise(x: number, z: number): number {
  const dx = x - THEATRE.x, dz = z - THEATRE.z, d = Math.hypot(dx, dz);
  const back = smooth(-(dx + dz) / (d || 1), -0.35, -0.1); // open towards +x +z
  return terrace(Math.max(0, Math.min(d, THEATRE.r1) - THEATRE.r0) * 0.52, 1.04, 0.2) * back * (1 - smooth(d, THEATRE.r1 + 2, THEATRE.r1 + 13));
}
export const MARSH = { x: -90, z: 148, rx: 28, rz: 27 };
/** 0 at the marsh shore, negative on the water side. Islets break it up. */
export function marshEdge(x: number, z: number): number {
  const e = Math.hypot((x - MARSH.x) / MARSH.rx, (z - MARSH.z) / MARSH.rz) - 1 + (vnoise(x * 0.08 + 5, z * 0.08) - 0.5) * 0.3;
  return Math.max(e, (vnoise(x * 0.11 - 3, z * 0.11 + 20) - 0.68) * 2);
}
export const CASTLE = { x: -156, z: 86, top: 15, r: 15 };
export const ICE = { x: -88, z: -150, r: 19, y: 1.9 };
/** Ağrı Dağı: the summit. */
export const VOLCANO = { x: 90, z: -160, top: 36 };
/** İstanbul (v0.63): the middle of its tile; the Boğaz runs through it, away from the camera. */
export const ISLES = { x: -220, z: 150, rx: 30, rz: 30 };
/** Along the strait (south, towards the camera, is +) and across it (Asia, screen right, is +). */
export const straitAt = (s: number, t: number): [number, number] => [ISLES.x + (s + t) * Math.SQRT1_2, ISLES.z + (s - t) * Math.SQRT1_2];
export const straitOf = (x: number, z: number): [number, number] => [(x - ISLES.x + z - ISLES.z) * Math.SQRT1_2, (x - ISLES.x - z + ISLES.z) * Math.SQRT1_2];
/** The bridge crosses at `s`; its deck rests on headlands of height `land`, `half` metres from the middle of the strait. */
export const BOSPHORUS = { s: -8, half: 13, land: 5.2 };
/** The road on from the bridge into Europe, as [along, across]. */
export const EUROPE_ROAD: readonly [number, number][] = [[-8, -12.8], [-8, -17], [-6, -21.4], [-2.4, -24.4], [2.6, -25.2]];
/** Metres to the shore of the strait and the Haliç (negative on the water). */
export function straitEdge(x: number, z: number): number {
  const [s, t] = straitOf(x, z), wide = 10.5 + (t > 0 ? 5 : 0) * smooth(s, 10, 26) + 4 * smooth(-s, 20, 32);
  const sea = Math.max(Math.abs(t - Math.sin(s * 0.09 + 0.75) * 1.6) - wide, Math.abs(s) - 36);
  // the Haliç: an arm of the sea into the European side, narrowing inland
  const horn = t < 0 ? Math.max(Math.abs(s - 10 + (t + 12) * 0.12) - (3.6 + smooth(t, -30, -12) * 1.2), -30 - t) : 99;
  return Math.min(sea, horn) + (vnoise(x * 0.16, z * 0.16 + 8) - 0.5) * 1.1;
}
/** İstanbul on its hills: quays by the water, seven hills behind, headlands under the bridge. */
function straitHeight(x: number, z: number): number {
  const e = straitEdge(x, z), [s, t] = straitOf(x, z);
  const hills = 0.9 + smooth(e, 2.5, 15) * (3.6 + vnoise(x * 0.07 + 3, z * 0.07) * 3.4);
  const head = (1 - smooth(Math.abs(s - BOSPHORUS.s), 3.4, 8)) * smooth(Math.abs(t), BOSPHORUS.half - 2.4, BOSPHORUS.half - 0.8);
  // the road beyond the bridge runs level, and so does the ground the great mosque stands on
  const road = t < -12 && s > -14 && s < 9 ? 1 - smooth(distToPolyline(s, t, EUROPE_ROAD as P[]), 3, 6.5) : 0;
  const court = 1 - smooth(Math.hypot(s - 20.5, t + 16.8), 6.4, 9);
  const land = THREE.MathUtils.lerp(THREE.MathUtils.lerp(hills, BOSPHORUS.land, road), 2.6, court);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(-2.4, land, smooth(e, -1.6, 0.9)), BOSPHORUS.land, head);
}
export const OASIS = { x: -226, z: -148, rx: 9, rz: 7.5 };
export const oasisEdge = (x: number, z: number) => Math.hypot((x - OASIS.x) / OASIS.rx, (z - OASIS.z) / OASIS.rz) - 1;
export const DOME = { x: -158, z: -156, top: 19 };
/**
 * Ground kept for the real places of Türkiye (v0.63): nothing is scattered on it. With a `top` the
 * land is levelled there too, and eases back into the hills beside it.
 */
export interface Site { land: RegionScenery; x: number; z: number; r: number; top?: number }
const site = (land: RegionScenery, x: number, z: number, r: number, top?: number): Site => ({ land, x, z, r, top });
export const SITES = {
  mevlana: site('plains', 88.5, 37, 7.5), konak: site('forest', -152, 40, 7.5), akdamar: site('lake', 5, 88, 7), yayla: site('highland', -10, -111, 6.5, 9.8),
  nemrut: site('canyon', 111, -103, 19, 9), selimiye: site('paddy', -27, 138, 9.5, 3.4), bodrum: site('coast', 141, -34, 9), cable: site('peak', -70, -79, 3), celsus: site('ruins', 101, 153.5, 7.5),
  suleymaniye: site('isles', -217.4, 176.4, 7, 2.6), ishak: site('volcano', 111, -138, 9, 6.5), ark: site('volcano', 85, -138, 6), harran: site('desert', -239, -171, 9.5, 4.4), gobekli: site('desert', -211, -163, 8.5, 4.6), truva: site('sequoia', -141, 128, 6.5, 3.4),
} satisfies Record<string, Site>;
const SITE_LIST: Site[] = Object.values(SITES);
/** Metres to the nearest site (negative on it). */
export function nearestSite(x: number, z: number): number {
  let d = Infinity;
  for (const s of SITE_LIST) d = Math.min(d, Math.hypot(s.x - x, s.z - z) - s.r);
  return d;
}
/** Level ground of radius `r` at height `top`, easing out to `r2`: 0..1. */
const mound = (x: number, z: number, c: { x: number; z: number }, r: number, r2: number) => 1 - smooth(Math.hypot(x - c.x, z - c.z), r, r2);

const SCENERIES: RegionScenery[] = ['home', 'city', 'plains', 'forest', 'lake', 'highland', 'vineyard', 'canyon', 'falls', 'peak', 'coast', 'quarry', 'paddy', 'springs',
  'lavender', 'balloons', 'ruins', 'marsh', 'castle', 'wind', 'glacier', 'volcano', 'isles', 'desert', 'sequoia', 'observatory'];
type Land = RegionScenery | 'wild';
const LANDS: Land[] = [...SCENERIES, 'wild'];
const NO_LAND = Object.fromEntries(LANDS.map((k) => [k, 0])) as Record<Land, number>;
const BLEND = 11;
const smooth = THREE.MathUtils.smoothstep;

/**
 * Soft membership of every region at a point (they sum to 1 with `wild`,
 * the mountains round the map), so terrain shape and colour blend across
 * borders instead of stepping.
 */
export function landWeights(x: number, z: number): Record<RegionScenery | 'wild', number> {
  const w = { ...NO_LAND };
  let sum = 0;
  for (const r of REGIONS) {
    const [x0, z0, x1, z1] = r.rect;
    const d = Math.min(x - x0, x1 - x, z - z0, z1 - z); // signed distance to the rect edge, + inside
    if (d <= -BLEND) continue;
    const k = smooth(d, -BLEND, BLEND);
    w[r.scenery] += k;
    sum += k;
  }
  w.wild = Math.max(0, 1 - sum);
  const t = sum + w.wild;
  for (const k of LANDS) if (w[k]) w[k] /= t;
  return w;
}

/** Stepped terrain: flat treads of `step` metres with a short riser (`sharp` 0..1 of the step). */
function terrace(h: number, step: number, sharp: number): number {
  const k = h / step, f = k - Math.floor(k);
  return (Math.floor(k) + smooth(f, 1 - sharp, 1)) * step;
}

/** Runs along the travertine steps: a whole number at every wall between two basins. */
export const springsBasin = (x: number, z: number) => x * 0.15 + vnoise(x * 0.05, z * 0.05) * 1.8;
/** Terrace number of the travertine hillside: whole numbers are the lips of the steps (v0.40). */
export function springsStep(x: number, z: number): number {
  const lean = smooth(20 - x, 0, 18);
  // each basin bulges out over the step below
  const zz = z - Math.sqrt(Math.abs(Math.sin(springsBasin(x, z) * Math.PI))) * 2.2;
  return ((smooth(-122 - zz, 0, 64) * 13 + vnoise(x * 0.04, zz * 0.04 + 3) * 3) * lean + 0.5) / 1.3;
}
/** Terrace number of the rice paddies, climbing away from the river. */
export function paddyStep(x: number, z: number): number {
  return (0.4 + vnoise(x * 0.03 + 11, z * 0.03) * 5 + smooth(Math.abs(x - 31), 10, 70) * 4) / 1.1;
}
/** Room for water: clear of buildings, river and railway. */
function wetRoom(x: number, z: number): number {
  return smooth(nearestFootprint(x, z).d, 2, 4.5) * smooth(Math.abs(x - riverX(z)), RIVER_HALF + 8, RIVER_HALF + 13) * smooth(Math.abs(x - RAIL_X), RAIL_BED_HALF + 12, RAIL_BED_HALF + 18);
}
/** 0..1: may a travertine pool / a flooded paddy lie here (shader and scenery agree above 0.5). */
export function springsWet(x: number, z: number): number {
  if (z > -118) return 0;
  return smooth(landWeights(x, z).springs, 0.88, 1) * smooth(12 - x, 0, 5) * wetRoom(x, z);
}
export function paddyWet(x: number, z: number): number {
  if (z < 110) return 0;
  return smooth(landWeights(x, z).paddy, 0.88, 1) * wetRoom(x, z) * smooth(Math.hypot(x - SITES.selimiye.x, z - SITES.selimiye.z), 9, 13);
}
/** Which paddy a point lies in, or null on the banks. Mirrors the shader in ground.ts. */
export function paddyPlot(x: number, z: number): { level: number; plot: number } | null {
  if (paddyWet(x, z) < 0.62) return null;
  const k = paddyStep(x, z), level = Math.floor(k), f = k - level;
  const u = (x + z * 0.35) / 12 + level * 0.37, plot = Math.floor(u), fu = u - plot;
  return f > 0.14 && f < 0.76 && fu > 0.045 && fu < 0.955 ? { level, plot } : null;
}

function sceneryHeight(s: RegionScenery | 'wild', x: number, z: number): number {
  switch (s) {
    case 'home': {
      // the original valley: flat, with the old hill ring rising at its corners
      const r = Math.hypot(x - 6, z - 4);
      return smooth(r, 62, 95) * (6 + vnoise(x * 0.06, z * 0.06) * 10);
    }
    // Çınarkent stands on level ground
    case 'city': return 0;
    case 'plains': return 0.3 + (vnoise(x * 0.03, z * 0.03) - 0.5) * 2.2 + vnoise(x * 0.09, z * 0.09) * 0.5;
    case 'forest': return 1.2 + vnoise(x * 0.045 + 9, z * 0.045) * 4.5 + vnoise(x * 0.12, z * 0.12) * 0.8;
    case 'lake': return 0.4 + vnoise(x * 0.05, z * 0.05 + 3) * 1.6;
    case 'highland': {
      const ridge = 1 - Math.abs(vnoise(x * 0.025 + 5, z * 0.025) * 2 - 1);
      return 4.5 + vnoise(x * 0.04, z * 0.04 - 7) * 5 + ridge * 4;
    }
    case 'wild': {
      // folded ridges with crags on their upper half
      const base = vnoise(x * 0.028 + 21, z * 0.028);
      const ridge = 1 - Math.abs(vnoise(x * 0.045 + 3, z * 0.045 + 40) * 2 - 1);
      const crag = vnoise(x * 0.24, z * 0.24 + 9);
      return 10 + base * 15 + ridge * ridge * 11 + crag * (1 + base * 3.2);
    }
    // sun-facing hills of vines
    case 'vineyard': return 1.4 + vnoise(x * 0.032 + 4, z * 0.032 - 2) * 6.5 + vnoise(x * 0.1, z * 0.1) * 0.5;
    case 'canyon': {
      // a dusty valley floor with stepped mesas rising towards the mountains
      const n = vnoise(x * 0.028 - 3, z * 0.028 + 8);
      const rise = smooth(Math.hypot(x - 64, z + 58), 26, 70);
      return 1.6 + terrace(Math.max(0, n * 1.4 - 0.45) * 22 * rise + rise * 3, 3.2, 0.25);
    }
    case 'falls': {
      // a cliff across the corner: the plateau behind it feeds the waterfall
      const u = fallsU(x, z);
      return 1.2 + vnoise(x * 0.06, z * 0.06 + 5) * 2.2 + smooth(u, 46, 50) * (12 + vnoise(x * 0.05 + 2, z * 0.05) * 3);
    }
    case 'peak': {
      const d = Math.hypot(x - PEAK.x, z - PEAK.z);
      const k = 1 - smooth(d, 0, 46);
      // ribs run down from the summit, with crags between them
      const rib = Math.abs(Math.sin(Math.atan2(z - PEAK.z, x - PEAK.x) * 3.5 + vnoise(x * 0.06, z * 0.06) * 2.6));
      return 3 + k * k * 31 + vnoise(x * 0.07, z * 0.07) * 3 * (0.4 + k) + (rib * 4 - 2) * smooth(d, 4, 18) * k + vnoise(x * 0.26, z * 0.26) * 2.4 * k;
    }
    case 'coast': return 0.6 + vnoise(x * 0.04 + 6, z * 0.04) * 2.4 - smooth(x, 150, 175) * 0.6;
    case 'quarry': return 2.5 + vnoise(x * 0.035 - 9, z * 0.035 + 1) * 6;
    // paddy terraces climbing away from the river
    case 'paddy': return terrace(paddyStep(x, z) * 1.1, 1.1, 0.18);
    case 'springs': {
      // white travertine steps on the hillside west of the river
      const slope = smooth(-122 - z, 0, 64) * 13 + vnoise(x * 0.04, z * 0.04 + 3) * 3;
      return 1.2 + terrace(springsStep(x, z) * 1.3, 1.3, 0.14) + (1 - smooth(20 - x, 0, 18)) * slope * 0.35;
    }
    // ---- v0.60: the far lands
    case 'lavender': return 1.6 + vnoise(x * 0.028 + 13, z * 0.028) * 6 + vnoise(x * 0.09, z * 0.09) * 0.4;
    case 'balloons': {
      // soft folds of tuff, like cloth laid over the valley floor
      const fold = Math.abs(Math.sin(x * 0.11 - z * 0.05 + vnoise(x * 0.05, z * 0.05) * 5));
      // level ground where the balloons take off
      return THREE.MathUtils.lerp(3.2, 2 + vnoise(x * 0.03 + 2, z * 0.03) * 4 + (1 - fold) * (1 - fold) * 3.4, smooth(Math.hypot(x + 214, z + 76), 9, 15));
    }
    case 'ruins': {
      const flat = 1 - smooth(Math.hypot(x - THEATRE.x, z - THEATRE.z), 24, 36);
      return THREE.MathUtils.lerp(1.6 + vnoise(x * 0.04, z * 0.04 + 17) * 3, 1.8, flat) + theatreRise(x, z);
    }
    case 'marsh': return THREE.MathUtils.lerp(-1.3, 0.75 + vnoise(x * 0.07, z * 0.07) * 0.8, smooth(marshEdge(x, z), -0.12, 0.12));
    case 'castle': {
      const crag = vnoise(x * 0.17, z * 0.17) * 2.4;
      const k = mound(x, z, CASTLE, CASTLE.r, 31);
      return THREE.MathUtils.lerp(2 + vnoise(x * 0.05 + 8, z * 0.05) * 3, CASTLE.top, k) + crag * k * (1 - k) * 4;
    }
    case 'wind': {
      const d = (x + 156) * 0.7071 - (z + 90) * 0.7071; // the ridge runs across the view
      return 3 + vnoise(x * 0.04, z * 0.04 + 2) * 3.5 + (1 - smooth(Math.abs(d + Math.sin((x + z) * 0.05) * 5), 2, 26)) * 9;
    }
    case 'glacier': {
      const d = Math.hypot(x - ICE.x, z - ICE.z);
      return THREE.MathUtils.lerp(0.9, 3 + vnoise(x * 0.06, z * 0.06 + 30) * 5, smooth(d, ICE.r - 1.5, ICE.r + 7));
    }
    case 'volcano': {
      const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z), a = Math.atan2(z - VOLCANO.z, x - VOLCANO.x);
      const k = 1 - smooth(d, 0, 36), rib = Math.abs(Math.sin(a * 4 + vnoise(x * 0.07, z * 0.07) * 2)) * 2.6;
      const cone = 2.4 + vnoise(x * 0.06, z * 0.06) * 2.6 + Math.pow(k, 1.5) * (VOLCANO.top - 2.4) - rib * k * (1 - k) * 3;
      // Küçük Ağrı stands at its shoulder
      const little = 1 - smooth(Math.hypot(x - 70, z + 172), 0, 17);
      return Math.max(cone, 3 + Math.pow(little, 1.3) * 13) + vnoise(x * 0.24, z * 0.24) * 1.6 * k;
    }
    case 'isles': return straitHeight(x, z);
    case 'desert': {
      // long dunes with a gentle windward side and a steep lee
      const u = (x * 0.62 + z * 0.78) * 0.052 + vnoise(x * 0.025, z * 0.025 + 6) * 2.2, f = u - Math.floor(u);
      const dune = f < 0.72 ? smooth(f, 0, 0.72) : 1 - smooth(f, 0.72, 1);
      const h = 1.6 + dune * (3.4 + vnoise(x * 0.04 + 9, z * 0.04) * 4);
      const o = Math.hypot(x - OASIS.x, z - OASIS.z);
      return THREE.MathUtils.lerp(THREE.MathUtils.lerp(-1.4, 1.3, smooth(oasisEdge(x, z), -0.3, 0.3)), h, smooth(o, 15, 25));
    }
    case 'sequoia': return 2 + vnoise(x * 0.045 + 3, z * 0.045 + 50) * 4.5 + vnoise(x * 0.13, z * 0.13) * 0.7;
    case 'observatory': {
      const k = mound(x, z, DOME, 13, 34);
      return THREE.MathUtils.lerp(7 + vnoise(x * 0.05 + 1, z * 0.05) * 5, DOME.top, k) + vnoise(x * 0.2, z * 0.2) * 5 * k * (1 - k);
    }
  }
}

/** The highway behind the city: a gentle cutting, so nobody has to climb every hill. */
const CITY_ROAD = CITY.pts;

/** The land's own shape before anything is levelled or dug into it. */
function naturalHeight(x: number, z: number): number {
  const w = landWeights(x, z);
  let h = 0;
  for (const k of LANDS) if (w[k] > 0.001) {
    let y = sceneryHeight(k, x, z);
    if (k !== 'isles') for (const s of SITE_LIST) if (s.land === k && s.top !== undefined) { const d = Math.hypot(s.x - x, s.z - z) - s.r; if (d < 7) y = THREE.MathUtils.lerp(s.top, y, smooth(d, 0, 7)); }
    h += w[k] * y;
  }
  return h + (vnoise(x * 0.15, z * 0.15) - 0.5) * 0.25;
}

const pads = new Map<string, number>();
/**
 * Ground level a building stands on. Home valley buildings sit at 0 as they
 * always have; buildings out in the regions (v0.17) sit on a terrace cut at
 * the natural height of their plot, so hillsides are not dug down to sea level.
 */
export function padHeight(id: string): number {
  let y = pads.get(id);
  if (y === undefined) {
    const b = BUILDING_MAP[id];
    y = b?.region ? Math.max(0.2, naturalHeight(b.position[0], b.position[1])) : 0;
    pads.set(id, y);
  }
  return y;
}

// ---- country lanes (v0.55): an even bed along every lane, with the slopes beside it eased in

interface Bed { x: number; z: number; h: number }
/** Half width of the level bed, and how far beside it the ground is reshaped at most. */
const BED = 3.2, BED_REACH = 13, BED_CELL = 8;
let beds: Map<number, Bed[]> | null = null;
const bedKey = (i: number, j: number) => (i + 500) * 1000 + j + 500;

function laneBeds(): Map<number, Bed[]> {
  if (beds) return beds;
  beds = new Map();
  for (const r of resolveRoads()) if (r.land) {
    const curve = new THREE.CatmullRomCurve3(r.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const pts = curve.getSpacedPoints(Math.ceil(curve.getLength() / 0.6));
    // measured on the ground as shaped so far: a lane branching off another starts level with it
    let h = pts.map((p, i) => Math.max(0, i < 4 || i > pts.length - 5 ? bedded(p.x, p.z, beds!) : landHeight(p.x, p.z)));
    const fixed = pts.map((p, i) => i < 3 || i > pts.length - 4 || nearestFootprint(p.x, p.z).d < 0.8);
    // ease the hills and dips out of the lane; its ends keep the level of the road or yard they meet
    for (let k = h.length < 80 ? 1600 : 240; k > 0; k--) h = h.map((v, i) => (fixed[i] ? v : (h[i - 2] + h[i - 1] + v + h[i + 1] + h[i + 2]) / 5));
    pts.forEach((p, i) => {
      const b: Bed = { x: p.x, z: p.z, h: h[i] };
      for (let a = Math.floor((p.x - BED_REACH) / BED_CELL); a <= (p.x + BED_REACH) / BED_CELL; a++)
        for (let c = Math.floor((p.z - BED_REACH) / BED_CELL); c <= (p.z + BED_REACH) / BED_CELL; c++) {
          const k = bedKey(a, c), list = beds!.get(k);
          if (list) list.push(b); else beds!.set(k, [b]);
        }
    });
  }
  return beds;
}

/** Ground height: the land with the beds of the country lanes cut into it. */
export function terrainHeight(x: number, z: number): number { return bedded(x, z, laneBeds()); }

function bedded(x: number, z: number, lanes: Map<number, Bed[]>): number {
  const h = landHeight(x, z);
  const list = lanes.get(bedKey(Math.floor(x / BED_CELL), Math.floor(z / BED_CELL)));
  if (!list) return h;
  // height of the nearest stretch, blended over its neighbours so side slopes have no steps
  let d = Infinity, sum = 0, w = 0;
  for (const b of list) { const q = (b.x - x) * (b.x - x) + (b.z - z) * (b.z - z); if (q < d) d = q; }
  if (d >= BED_REACH * BED_REACH) return h;
  d = Math.sqrt(d);
  for (const b of list) { const e = Math.sqrt((b.x - x) * (b.x - x) + (b.z - z) * (b.z - z)) - d; if (e < 3) { const k = (1 - e / 3) ** 2; sum += b.h * k; w += k; } }
  const bed = sum / w;
  // the higher the bank, the wider its slope; building plots, the river and the railway keep their own level
  const ease = Math.min(BED_REACH, BED + 2.5 + Math.abs(h - bed) * 1.3);
  return THREE.MathUtils.lerp(bed, h, Math.max(smooth(d, BED, ease), 1 - smooth(nearestFootprint(x, z).d, 0, 1.2), 1 - smooth(Math.abs(x - riverX(z)), RIVER_HALF, RIVER_HALF + 1.8), 1 - smooth(Math.abs(x - RAIL_X), RAIL_BED_HALF + 1, RAIL_BED_HALF + 4.5)));
}

function landHeight(x: number, z: number): number {
  let h = naturalHeight(x, z);
  // the mountains round the world step back from the great mosque of İstanbul
  const dm = Math.max(0, Math.hypot(SITES.suleymaniye.x - x, SITES.suleymaniye.z - z) - SITES.suleymaniye.r);
  if (dm < 45) h = Math.min(h, SITES.suleymaniye.top! + dm * 0.35 + (dm / 14) ** 3);
  // level ground under buildings, blending back over a few metres, so pads,
  // yards and road ends sit flush instead of grass poking through them
  const near = nearestFootprint(x, z);
  if (near.d < 3.5) h = THREE.MathUtils.lerp(padHeight(near.f.id), h, smooth(near.d, 0.2, 3.5));
  const dc = distToPolyline(x, z, CITY_ROAD);
  if (x > ROAD_TUNNEL_X) {
    if (dc < 16 + h * 0.5 && h > 0.2) h = THREE.MathUtils.lerp(0.2 + h * 0.12, h, smooth(dc, 3.2, 16 + h * 0.5));
  } else if (dc < 14) {
    h = Math.max(h, 8.5 * smooth(ROAD_TUNNEL_X - x, 0, 2.5) * (1 - smooth(dc, 8, 14)));
  }
  // the lake basin, with a sandy shelf
  const le = lakeEdge(x, z);
  if (le < 0.35) h = THREE.MathUtils.lerp(h, LAKE_FLOOR, 1 - smooth(le, -0.12, 0.35));
  // the bay: a beach shelf, then open water between the mountains
  const be = bayEdge(x, z);
  if (be < 0.3) h = THREE.MathUtils.lerp(h, BAY_FLOOR, 1 - smooth(be, -0.1, 0.3));
  // the pool under the waterfall
  const fp = Math.hypot(x - FALLS_POOL.x, z - FALLS_POOL.z) / FALLS_POOL.r;
  if (fp < 1.5) h = THREE.MathUtils.lerp(h, LAKE_FLOOR, 1 - smooth(fp, 0.85, 1.5));
  // the stepped quarry pit
  const qp = quarryEdge(x, z);
  if (qp < 4) {
    const depth = terrace(Math.max(0, -qp) * 0.6, 2.6, 0.24);
    h = Math.min(h, THREE.MathUtils.lerp(h, 2.5 - depth, 1 - smooth(qp, 0, 4)));
  }
  // river valley: wider where it cuts through high ground
  const dr = Math.abs(x - riverX(z));
  const bank = RIVER_HALF + 2.5 + Math.max(0, h) * 1.4;
  if (dr < bank) h = THREE.MathUtils.lerp(h, -1.4, 1 - smooth(dr, RIVER_HALF - 1.2, bank));
  // flat rail bed: a cutting where the line runs through the hills, a tunnel at each end
  const dx = Math.abs(x - RAIL_X);
  const az = Math.abs(z);
  if (az < RAIL_END) {
    const cut = RAIL_BED_HALF + 9 + Math.max(0, h) * 0.6;
    if (dx < cut) h = THREE.MathUtils.lerp(h, 0.02, 1 - smooth(dx, RAIL_BED_HALF, cut));
  } else if (dx < 16) {
    // a solid headwall above the tunnel mouth
    h = Math.max(h, 8.5 * smooth(az - RAIL_END, 0, 2.5) * (1 - smooth(dx, 9, 16)));
  }
  return h;
}

/**
 * Tileable grass detail: short blades and speckles on a light neutral base.
 * It is multiplied with the terrain's vertex colours, so it adds texture
 * without changing the meadow palette.
 */
export function grassTexture(): THREE.CanvasTexture {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(236,238,232)';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // soft blotches for low-frequency variation inside one tile
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 26, dark = rnd() < 0.5;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, dark ? 'rgba(200,208,186,0.22)' : 'rgba(255,255,240,0.3)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  // blades
  g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * S, y = rnd() * S, len = 2.5 + rnd() * 5, a = -Math.PI / 2 + (rnd() - 0.5) * 1.1;
    const t = rnd();
    g.strokeStyle = t < 0.55 ? `rgba(160,178,140,${0.25 + rnd() * 0.25})` : t < 0.9 ? `rgba(255,255,235,${0.25 + rnd() * 0.3})` : `rgba(255,240,170,${0.3 + rnd() * 0.3})`;
    g.lineWidth = 1 + rnd() * 1.2;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

