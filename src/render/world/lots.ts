/**
 * Building lots (v0.56, pure): every building stands on the same kind of
 * parcel. Models used to bring their own slab, each with its own size, colour
 * and thickness, floating in the grass at some distance from the street. Now
 * the ground under a building belongs to the road surface (roadMesh.ts): one
 * height, one paving, one kerb, and it always runs up to the street in front.
 *
 * A lot is the building's footprint, grown on every side that faces a road
 * until it meets that road. The strip in between is the pavement.
 */
import { BUILDINGS } from '../../data';
import { FOOTPRINTS, RIVER_HALF, footprintDistance, resolveRoads, riverX, toLocal, toWorld, type Footprint, type P } from './roads';

export type LotKind = 'paved' | 'green';
export interface Lot {
  id: string;
  kind: LotKind;
  f: Footprint;
  /** Extent in the building's own frame. */
  x0: number; z0: number; x1: number; z1: number;
  /** Outward directions (own frame) of the sides that run along a road. */
  street: P[];
}

/** Fields, pens and groves keep their grass; the lot gives them the same kerb and pavement edge. */
const GREEN = new Set(['wheat_field', 'beet_field', 'orchard', 'cow_barn', 'sheep_farm', 'duck_farm', 'apiary', 'olive_grove', 'sunflower_field', 'chestnut_grove', 'tea_garden']);
/** Boardwalks over the bank have no ground of their own. */
const NONE = new Set(['fishing_pier']);

/** Widest gap between a building and a road that still counts as standing on it. */
const REACH = 5;
/** Paving height above the terrain: level with the road surface. */
export const LOT_Y = 0.2;
const CORNER = 0.6;
/** Gaps between neighbouring lots up to this width are closed. */
const SLIVER = 1.8;

let cache: Lot[] | null = null;

export function lots(): Lot[] {
  if (cache) return cache;
  const segs = resolveRoads().flatMap((r) => r.pts.slice(1).map((b, n) => ({ a: r.pts[n], b, w: r.w })));
  cache = FOOTPRINTS.filter((f) => !NONE.has(f.id)).map((f) => {
    const near = segs.filter((s) => segDist(f.x, f.z, s.a, s.b) < 24), rest = FOOTPRINTS.filter((o) => o !== f && Math.hypot(o.x - f.x, o.z - f.z) < 40);
    const lot: Lot = { id: f.id, kind: GREEN.has(f.id) ? 'green' : 'paved', f, x0: f.cx - f.hx, z0: f.cz - f.hz, x1: f.cx + f.hx, z1: f.cz + f.hz, street: [] };
    /** How far one side can grow: up to the middle of the road that runs along most of it. */
    const grow = (at: (t: number, out: number) => P): number => {
      const hits: number[] = [];
      const N = 12;
      for (let k = 0; k <= N; k++) for (let out = 0; out <= REACH; out += 0.2) {
        const [x, z] = toWorld(f, ...at(k / N, out));
        if (rest.some((o) => footprintDistance(o, x, z) < 0.1)) break;
        if (!near.some((s) => segDist(x, z, s.a, s.b) < s.w / 2)) continue;
        hits.push(out + 0.5);
        break;
      }
      return hits.length >= (N + 1) * 0.6 ? Math.max(...hits) : 0;
    };
    const { x0, z0, x1, z1 } = lot, w = x1 - x0, d = z1 - z0;
    const W = grow((t, o) => [x0 - o, z0 + d * t]), E = grow((t, o) => [x1 + o, z0 + d * t]);
    const N = grow((t, o) => [x0 + w * t, z0 - o]), S = grow((t, o) => [x0 + w * t, z1 + o]);
    lot.x0 -= W; lot.x1 += E; lot.z0 -= N; lot.z1 += S;
    lot.street = ([[W, [-1, 0]], [E, [1, 0]], [N, [0, -1]], [S, [0, 1]]] as [number, P][]).filter(([g]) => g > 0).map(([, n]) => n);
    return lot;
  });
  // neighbours of one kind share their edge instead of leaving a sliver of grass between two kerbs
  for (const a of cache) for (const b of cache) {
    if (a.kind !== b.kind || a.f.sin || b.f.sin) continue;
    const gap = b.f.x + b.x0 - a.f.x - a.x1;
    const side = Math.min(a.f.z + a.z1, b.f.z + b.z1) - Math.max(a.f.z + a.z0, b.f.z + b.z0);
    if (gap <= 0 || gap > SLIVER || side < 3) continue;
    a.x1 += gap / 2 + 0.4; b.x0 -= gap / 2 + 0.4;
  }
  return cache;
}

function segDist(x: number, z: number, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

/** Signed distance from (x, z) to the edge of a lot (negative = on it). Lots stop at the river bank. */
export function lotDistance(l: Lot, x: number, z: number): number {
  const [lx, lz] = toLocal(l.f, x, z);
  const qx = Math.abs(lx - (l.x0 + l.x1) / 2) - (l.x1 - l.x0) / 2 + CORNER, qz = Math.abs(lz - (l.z0 + l.z1) / 2) - (l.z1 - l.z0) / 2 + CORNER;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - CORNER;
  return Math.max(d, RIVER_HALF + 1.2 - Math.abs(x - riverX(z)));
}

/** Distance to the nearest lot, standing or not: nothing is planted on them. */
export function nearestLot(x: number, z: number): number {
  let d = Infinity;
  for (const l of lots()) d = Math.min(d, lotDistance(l, x, z));
  return d;
}

export const lotOf = (id: string): Lot | undefined => lots().find((l) => l.id === id);
/** Buildings the player can build (tests). */
export const LOT_IDS = BUILDINGS.map((b) => b.id).filter((id) => !NONE.has(id));
