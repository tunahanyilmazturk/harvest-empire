/**
 * Sidewalks (v0.25, pure – no Three.js): where villagers walk beside the
 * roads and where they would be on the carriageway (crossing).
 */
import { polyDist } from './junctions';
import { resolveRoads } from './roads';

/** Villagers walk this far beyond the road edge. */
export const KERB = 0.5;

/** The nearest road to (x, z): its distance from the centre line and its width. */
export function nearestRoad(x: number, z: number): { d: number; w: number } {
  let d = Infinity, w = 2.4;
  for (const r of resolveRoads()) {
    const e = polyDist(r.pts, x, z);
    if (e < d) { d = e; w = r.w; }
  }
  return { d, w };
}

/** Is (x, z) on the driving surface of any road? */
export function onCarriageway(x: number, z: number): boolean {
  for (const r of resolveRoads()) if (polyDist(r.pts, x, z) < r.w / 2 - 0.05) return true;
  return false;
}

/** Sideways offset from a route's centre line to the right-hand sidewalk at (x, z). */
export function sidewalkOffset(x: number, z: number): number {
  const r = nearestRoad(x, z);
  return r.d < r.w ? r.w / 2 + KERB : 0;
}
