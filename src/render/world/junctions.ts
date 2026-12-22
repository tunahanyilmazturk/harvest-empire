/**
 * Road junctions (v0.23, pure – no Three.js).
 *
 * A junction is where an open road end meets another road. Ends closer than
 * `CLUSTER` merge into one junction. A road that runs through the junction is
 * a *through* road; a road that ends there is a *stem*. Vehicles coming from
 * a stem yield to vehicles on a through road; at a junction where every road
 * ends (a hub) nobody has priority and the first to arrive goes first.
 */
import { resolveRoads, type P } from './roads';

/** A road end this close to another road meets it. */
const JOIN = 1.4;
/** Junction points closer than this are one junction. */
const CLUSTER = 3;

export interface Junction {
  x: number;
  z: number;
  /** Radius of the junction box (vehicles inside it are crossing). */
  r: number;
  /** Indices (into resolveRoads()) of roads that pass through. */
  through: number[];
  /** Indices of roads that end at the junction. */
  stems: number[];
  /** Ways into the junction (a through road has two, a stem one), through roads first. */
  arms: Arm[];
  /** Number of signal phases: arms on the same axis share a phase. */
  phases: number;
}

/** A way into a junction: a point on the road just outside the box and the heading towards the centre. */
export interface Arm { road: number; x: number; z: number; dx: number; dz: number; phase: number }

/**
 * Points on a road `want` away from the junction centre, walking out from
 * where the road comes closest to it, with the heading back towards it.
 */
export function walkOut(pts: P[], cx: number, cz: number, want: number): { x: number; z: number; dx: number; dz: number }[] {
  const d: P[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) d.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  let i0 = 0, best = Infinity;
  d.forEach((q, i) => { const e = Math.hypot(q[0] - cx, q[1] - cz); if (e < best) { best = e; i0 = i; } });
  const out: { x: number; z: number; dx: number; dz: number }[] = [];
  for (const step of [1, -1]) {
    for (let i = i0 + step; i >= 0 && i < d.length; i += step) {
      if (Math.hypot(d[i][0] - cx, d[i][1] - cz) < want) continue;
      const back = d[Math.max(0, Math.min(d.length - 1, i - step * 5))];
      const l = Math.hypot(back[0] - d[i][0], back[1] - d[i][1]) || 1;
      out.push({ x: d[i][0], z: d[i][1], dx: (back[0] - d[i][0]) / l, dz: (back[1] - d[i][1]) / l });
      break;
    }
  }
  return out;
}

export function segDist(px: number, pz: number, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t);
}

/** Distance from (x, z) to a polyline. */
export function polyDist(pts: P[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, z, pts[i - 1], pts[i]));
  return d;
}

/** Garage drive and station forecourt (indices in ROADS). */
const DRIVEWAYS = [11, 13];

let cache: Junction[] | null = null;

/** All junctions of the drawn road network. */
export function junctions(): Junction[] {
  if (cache) return cache;
  const roads = resolveRoads();
  const groups: { pts: P[]; roads: Set<number> }[] = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    for (const e of [0, 1] as const) {
      if (r.into[e]) continue; // runs into a building yard
      const p = e === 0 ? r.pts[0] : r.pts[r.pts.length - 1];
      const met = new Set<number>([i]);
      for (let j = 0; j < roads.length; j++) if (j !== i && polyDist(roads[j].pts, p[0], p[1]) <= JOIN) met.add(j);
      if (met.size < 2) continue; // an open end in the fields
      const g = groups.find((g) => g.pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < CLUSTER));
      if (g) { g.pts.push(p); for (const k of met) g.roads.add(k); } else groups.push({ pts: [p], roads: met });
    }
  }
  cache = groups.map((g) => {
    const x = g.pts.reduce((a, p) => a + p[0], 0) / g.pts.length;
    const z = g.pts.reduce((a, p) => a + p[1], 0) / g.pts.length;
    let w = 0;
    for (const k of g.roads) w = Math.max(w, roads[k].w);
    const r = Math.max(2, w / 2 + 1);
    const through: number[] = [], stems: number[] = [];
    for (const k of g.roads) {
      const pts = roads[k].pts;
      const a = pts[0], b = pts[pts.length - 1];
      const end = Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z));
      (end <= r ? stems : through).push(k);
    }
    through.sort((a, b) => a - b); stems.sort((a, b) => a - b);
    const arms: Arm[] = [];
    for (const k of [...through, ...stems]) for (const w of walkOut(roads[k].pts, x, z, r + 0.6)) arms.push({ road: k, ...w, phase: -1 });
    // arms on the same axis (straight on, or facing each other) share a phase
    let phases = 0;
    for (const a of arms) {
      if (a.phase >= 0) continue;
      a.phase = phases++;
      for (const b of arms) if (b.phase < 0 && ((b.road === a.road && through.includes(a.road)) || Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.7)) b.phase = a.phase;
    }
    // a yard's own drive (v0.52): no lights or signs there, their posts would stand among the parked trucks
    if (stems.length && stems.every((k) => DRIVEWAYS.includes(k))) { phases = 1; for (const a of arms) a.phase = 0; }
    return { x, z, r, through, stems, arms, phases };
  });
  return cache;
}

/** Index of the arm a vehicle at (x, z) comes in on (nearest arm point). */
export function armAt(j: Junction, x: number, z: number): number {
  let best = -1, bd = Infinity;
  j.arms.forEach((a, i) => { const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; best = i; } });
  return best;
}

/** The junction road a vehicle at (x, z) is on (nearest of the junction's roads). */
export function roadAt(j: Junction, x: number, z: number): number {
  const roads = resolveRoads();
  let best = -1, bd = Infinity;
  for (const k of [...j.through, ...j.stems]) {
    const d = polyDist(roads[k].pts, x, z);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

/** Right of way at a junction: 1 on a through road, 0 on a stem (or at a hub). */
export function priority(j: Junction, road: number): number {
  return j.through.includes(road) ? 1 : 0;
}

/** Does a vehicle coming along `road` have to give way at junction `j`? */
export function yields(j: Junction, road: number): boolean {
  return j.through.length > 0 && j.stems.includes(road);
}

export interface YieldSign { x: number; z: number; /** Facing the vehicles that have to give way. */ yaw: number; road: number }

/**
 * "Give way" signs: one on every stem of a junction that has a through road,
 * a little before the junction box on the right-hand side of the incoming lane.
 */
export function yieldSigns(): YieldSign[] {
  const roads = resolveRoads();
  const out: YieldSign[] = [];
  for (const j of junctions()) {
    if (!j.through.length) continue;
    for (const k of j.stems) {
      if (DRIVEWAYS.includes(k)) continue;
      const w = walkOut(roads[k].pts, j.x, j.z, j.r + 1.2)[0];
      if (!w) continue; // stem shorter than the junction box
      const p: P = [w.x, w.z], dir: P = [w.dx, w.dz];
      const side = roads[k].w / 2 + 0.45;
      // right of a vehicle heading along dir: (-dir.z, dir.x)
      out.push({ x: p[0] - dir[1] * side, z: p[1] + dir[0] * side, yaw: Math.atan2(-dir[0], -dir[1]), road: k });
    }
  }
  return out;
}
