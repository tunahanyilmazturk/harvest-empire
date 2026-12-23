/**
 * Drivable road graph (v0.21, pure – no Three.js) for the building carts.
 *
 * Every drawn road (after auto-connection) plus the scenery tracks that roads
 * branch off is sampled into nodes at most `STEP` apart. Shared points merge,
 * a road end that meets another road mid-way is linked to its nearest node,
 * and road ends that run into the same building yard are linked through it.
 * Each building gets a gate: the node nearest to its footprint. Routes are
 * shortest paths between gates (Dijkstra), cached per pair; the simulation
 * uses their length, the renderer their points, so both always agree.
 */
import { BUILDING_MAP } from '../../data';
import { FOOTPRINTS, BANK_X, YARD_Z, edgePoint, footprintDistance, resolveRoads, type Footprint, type P } from './roads';

/** Tracks drawn by region scenery that lanes branch off (plains farm track). */
export const TRACKS: P[][] = [[[64, 22], [76, 23.5], [88, 25], [100, 26.5]]];

/** Where a building is entered when that is not simply the nearest bit of road (v0.54): the gate of its fence. */
const GATE_AT: Record<string, P> = { wheat_field: [-26.2, 12], cow_barn: [-25.5, 12], beet_field: [BANK_X, -15.5], silo: [-6.5, YARD_Z], breakfast_house: [-1.5, -35] };

const STEP = 1.5;
/** A road end this close to another road joins it. */
const JOIN = 1.4;
/** Off-road routes (no path) count this much longer than the straight line. */
export const OFFROAD = 1.35;
/** A building further than this from the nearest road has no road route. */
const MAX_SPUR = 8;

interface Graph { pts: P[]; adj: { to: number; len: number }[][] }

let graph: Graph | null = null;

function build(): Graph {
  const pts: P[] = [];
  const adj: { to: number; len: number }[][] = [];
  const key = new Map<string, number>();
  const node = (p: P) => {
    const k = `${Math.round(p[0] * 20)},${Math.round(p[1] * 20)}`;
    let i = key.get(k);
    if (i === undefined) { i = pts.length; pts.push(p); adj.push([]); key.set(k, i); }
    return i;
  };
  const link = (a: number, b: number) => {
    if (a === b || adj[a].some((e) => e.to === b)) return;
    const len = Math.hypot(pts[a][0] - pts[b][0], pts[a][1] - pts[b][1]);
    adj[a].push({ to: b, len }); adj[b].push({ to: a, len });
  };
  const lines: { ids: number[]; into: [string | null, string | null] }[] = [];
  const polys: { pts: P[]; into: [string | null, string | null] }[] = [
    ...resolveRoads().map((r) => ({ pts: r.pts, into: r.into })),
    ...TRACKS.map((t) => ({ pts: t, into: [null, null] as [null, null] })),
  ];
  // a node exactly at every fixed gate, so the drive leaves the road squarely
  for (const g of Object.values(GATE_AT)) for (const poly of polys) for (let i = 1; i < poly.pts.length; i++) {
    const a = poly.pts[i - 1], b = poly.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    const t = ((g[0] - a[0]) * dx + (g[1] - a[1]) * dz) / l;
    if (t < 0.2 || t > l - 0.2 || Math.abs((g[0] - a[0]) * dz - (g[1] - a[1]) * dx) / l > 0.15) continue;
    poly.pts = [...poly.pts.slice(0, i), g, ...poly.pts.slice(i)];
    break;
  }
  for (const poly of polys) {
    const ids: number[] = [];
    for (let i = 0; i < poly.pts.length; i++) {
      const a = poly.pts[i];
      if (i > 0) {
        const b = poly.pts[i - 1];
        const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / STEP);
        for (let k = 1; k < n; k++) ids.push(node([b[0] + ((a[0] - b[0]) * k) / n, b[1] + ((a[1] - b[1]) * k) / n]));
      }
      ids.push(node(a));
    }
    for (let i = 1; i < ids.length; i++) link(ids[i - 1], ids[i]);
    lines.push({ ids, into: poly.into });
  }
  // junctions: each road end joins the nearest node of every other road it touches
  // (two roads may start at the very same point: that shared node links nothing by itself)
  lines.forEach((l, li) => {
    for (const end of [l.ids[0], l.ids[l.ids.length - 1]]) {
      lines.forEach((o, oi) => {
        if (oi === li || o.ids.includes(end)) return;
        let best = -1, bd = JOIN;
        for (const j of o.ids) {
          const d = Math.hypot(pts[j][0] - pts[end][0], pts[j][1] - pts[end][1]);
          if (d < bd) { bd = d; best = j; }
        }
        if (best >= 0) link(end, best);
      });
    }
  });
  // road ends running into the same building yard connect through it
  const yards = new Map<string, number[]>();
  for (const l of lines) l.into.forEach((b, k) => { if (b) (yards.get(b) ?? yards.set(b, []).get(b)!).push(k ? l.ids[l.ids.length - 1] : l.ids[0]); });
  for (const ends of yards.values()) for (let i = 1; i < ends.length; i++) link(ends[0], ends[i]);
  return { pts, adj };
}

export function roadGraph(): Graph {
  return (graph ??= build());
}

export interface Gate { node: number; at: P; door: P; spur: number }
const gates = new Map<string, Gate>();

/** The road node nearest to a building, and the drive from it to the building edge. */
export function gateOf(id: string): Gate {
  let g = gates.get(id);
  if (g) return g;
  const f = FOOTPRINTS.find((x) => x.id === id) as Footprint;
  const { pts } = roadGraph();
  let best = 0, bd = Infinity;
  const fixed = GATE_AT[id];
  if (fixed) {
    let nd = Infinity;
    pts.forEach((p, i) => { const d = Math.hypot(p[0] - fixed[0], p[1] - fixed[1]); if (d < nd) { nd = d; best = i; } });
    bd = footprintDistance(f, pts[best][0], pts[best][1]);
  } else for (let i = 0; i < pts.length; i++) {
    const d = footprintDistance(f, pts[i][0], pts[i][1]);
    // inside the yard is as good as on the edge; prefer the point nearest the centre then
    const score = d < 0 ? d * 0.01 : d;
    if (score < bd) { bd = score; best = i; }
  }
  const at = pts[best];
  const door = bd > 0.4 ? edgePoint(f, at[0], at[1], 0.4) : at;
  g = { node: best, at, door, spur: Math.hypot(door[0] - at[0], door[1] - at[1]) };
  gates.set(id, g);
  return g;
}

export interface Route {
  /** Points from building A's door to building B's door. */
  pts: P[];
  /** Length in world units. */
  len: number;
  /** False when no road links the two: the route is a straight off-road line (not drawn). */
  road: boolean;
}
const routes = new Map<string, Route>();

function dijkstra(from: number, to: number): number[] | null {
  const { pts, adj } = roadGraph();
  const dist = new Float64Array(pts.length).fill(Infinity);
  const prev = new Int32Array(pts.length).fill(-1);
  const done = new Uint8Array(pts.length);
  dist[from] = 0;
  // small graph (≈1–2k nodes, few dozen queries): a binary heap keeps it quick
  const heap: [number, number][] = [[0, from]];
  const push = (e: [number, number]) => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [d, u] = pop();
    if (done[u]) continue;
    done[u] = 1;
    if (u === to) break;
    for (const e of adj[u]) {
      const nd = d + e.len;
      if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; push([nd, e.to]); }
    }
  }
  if (!Number.isFinite(dist[to])) return null;
  const path: number[] = [];
  for (let u = to; u >= 0; u = prev[u]) path.push(u);
  return path.reverse();
}

/** Drops nearly collinear points so the renderer gets clean corners. */
function simplify(p: P[]): P[] {
  if (p.length < 3) return p;
  const out: P[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = out[out.length - 1], b = p[i], c = p[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    if (Math.abs(cross / l) > 0.02) out.push(b);
  }
  out.push(p[p.length - 1]);
  return out;
}

/** Route between two buildings (door to door), cached. */
export function routeBetween(a: string, b: string): Route {
  const k = `${a}>${b}`;
  let r = routes.get(k);
  if (r) return r;
  const ga = gateOf(a), gb = gateOf(b);
  // a building far from any road (Karlı Zirve) is reached cross-country
  const path = a === b ? [ga.node] : ga.spur > MAX_SPUR || gb.spur > MAX_SPUR ? null : dijkstra(ga.node, gb.node);
  if (path) {
    const { pts } = roadGraph();
    const p: P[] = path.map((i) => pts[i]);
    const full = simplify([...(ga.spur > 0.05 ? [ga.door] : []), ...p, ...(gb.spur > 0.05 ? [gb.door] : [])]);
    let len = 0;
    for (let i = 1; i < full.length; i++) len += Math.hypot(full[i][0] - full[i - 1][0], full[i][1] - full[i - 1][1]);
    r = { pts: full, len, road: true };
  } else {
    const pa = BUILDING_MAP[a].position, pb = BUILDING_MAP[b].position;
    r = { pts: [ga.door, gb.door], len: Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) * OFFROAD, road: false };
  }
  routes.set(k, r);
  return r;
}
