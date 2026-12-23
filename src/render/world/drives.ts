/**
 * Building drives (v0.54, pure): the paved way from a road into a building's
 * yard. A street that passes a building used to leave a strip of grass between
 * its kerb and the yard, and roads stopped short of the fence of a field that
 * had not grown to full size yet. Drives are drawn as part of the road surface
 * (roadMesh.ts), so their kerbs run round into the street in one curve. They
 * are not roads: traffic uses the gates (roadGraph.ts) they follow.
 */
import { BUILDINGS, CITY } from '../../data';
import { gateOf } from './roadGraph';
import { MARKET_STREET, STREET_Z, resolveRoads, type P } from './roads';

export interface Drive {
  /** The building it belongs to: drawn only while that stands. */
  id: string;
  /** Index (into resolveRoads()) of the road it leaves. */
  road: number;
  /** Continues the end of its road instead of branching off its side. */
  end: boolean;
  from: P; dir: P; w: number;
  /** Length at each model tier: smaller buildings lie further back in their lot. */
  len: number[];
}

/** Room for one cart. */
const WIDTH = 2.3;
/** How far a drive runs into the lot past the footprint's edge, per model tier (default for yards with a slab). */
const YARD = [1.2, 1.2, 1.2, 1.2];
/** Fields and pens grow towards their road: the way in reaches their gate at every size. */
const DEPTH: Record<string, number[]> = {
  wheat_field: [12.2, 6.4, 0.6, 0.6],
  beet_field: [4.2, 0.8, 0.8, 0.8],
  sunflower_field: [5, 1.2, 1.2, 1.2],
  chestnut_grove: [3, 2.4, 1.6, 1.2],
  tea_garden: [3, 2.4, 1.6, 1.2],
  cow_barn: [0.7, 0.7, 0.7, 0.7],
};
/** The same for roads that end at a building (`N`/`S`: the side they come from). */
const END_DEPTH: Record<string, number[]> = {
  'orchard N': [4.2, 2.4, 2.4, 0.7],
  'duck_farm N': [1.4, 1.4, 1.4, 1.4],
  'sheep_farm N': [1.8, 1.6, 1.1, 0.8],
  'sheep_farm S': [2.8, 2.6, 2.1, 1.8],
};
/** Loading fronts: as wide as their row of ramps. */
const FRONTS: { id: string; from: P; dir: P; w: number; len: number }[] = [
  { id: 'warehouse', from: [2, STREET_Z], dir: [0, -1], w: 9, len: 4.6 },
  { id: 'silo', from: [-9, 12.9], dir: [0, -1], w: 6.6, len: 2.6 },
];

let cache: Drive[] | null = null;

export function drives(): Drive[] {
  if (cache) return cache;
  const roads = resolveRoads(), out: Drive[] = [];
  const roadAt = (p: P) => {
    let best = 0, bd = Infinity;
    roads.forEach((r, i) => { for (let n = 1; n < r.pts.length; n++) { const d = segDist(p, r.pts[n - 1], r.pts[n]); if (d < bd) { bd = d; best = i; } } });
    return best;
  };
  for (const f of FRONTS) out.push({ id: f.id, road: f.id === 'warehouse' ? roads.findIndex((r) => r.pts[0] === MARKET_STREET.pts[0]) : roadAt(f.from), end: false, from: f.from, dir: f.dir, w: f.w, len: [f.len, f.len, f.len, f.len] });
  for (const b of [...BUILDINGS, ...CITY]) {
    if (FRONTS.some((f) => f.id === b.id)) continue;
    const { at, door, spur } = gateOf(b.id);
    // a road that runs into the yard needs no drive
    if (spur < 0.3) continue;
    const depth = DEPTH[b.id] ?? YARD;
    out.push({ id: b.id, road: roadAt(at), end: false, from: at, dir: [(door[0] - at[0]) / spur, (door[1] - at[1]) / spur], w: WIDTH, len: depth.map((d) => spur - 0.4 + d) });
  }
  roads.forEach((r, i) => r.into.forEach((id, k) => {
    if (!id) return;
    const p = k ? r.pts[r.pts.length - 1] : r.pts[0], q = k ? r.pts[r.pts.length - 2] : r.pts[1];
    const depth = END_DEPTH[`${id} ${q[1] > p[1] ? 'S' : 'N'}`];
    if (!depth) return;
    out.push({ id, road: i, end: true, from: p, dir: [0, Math.sign(p[1] - q[1])], w: r.w, len: depth });
  }));
  return (cache = out);
}

function segDist(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}

/** Signed distance from (x, z) to the edge of a drive `len` long (negative = on it). */
export function driveDistance(d: Drive, len: number, x: number, z: number): number {
  const px = x - d.from[0], pz = z - d.from[1];
  const s = px * d.dir[0] + pz * d.dir[1], o = Math.abs(px * d.dir[1] - pz * d.dir[0]);
  const qx = o - d.w / 2, qz = Math.max(-s, s - len);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
}
