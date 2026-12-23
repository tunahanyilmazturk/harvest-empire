/**
 * Where people walk (v0.52, pure – no Three.js). Villagers used to follow the
 * cart routes shifted sideways, which led them down the middle of the road at
 * bends and through fences. They now have a map of their own: a fine grid over
 * the home valley on which buildings, the river, trees, lamp posts and parked
 * trucks are closed, the verge beside a road is the easiest going and the
 * carriageway is so dear that it is only ever crossed, straight over.
 */
import { BUILDINGS, BUILDING_MAP, CITY, DISTRICTS } from '../../data';
import { junctions, segDist } from './junctions';
import { PADS } from './bays';
import { gateOf } from './roadGraph';
import { arriveLeg, destLeg, dockInLeg, dockOutLeg, homeLeg, type Leg } from './truckPaths';
import { FOOTPRINTS, RAIL_X, RIVER_HALF, footprintDistance, resolveRoads, riverX, type P } from './roads';

const CELL = 0.5;
// cell centres fall on the middle of the bridge's footways
const X0 = -50, Z0 = -56.25, NX = 220, NZ = 224;
/** Half a body: how far feet stay from walls. */
const BODY = 0.35;
const WALL = Infinity;
const COST = { verge: 1, edge: 2.4, grass: 1.7, road: 20, junction: 36 };
/** The bridge has a footway along each parapet, beside the lanes. */
const BRIDGE = { x: riverX(20.5), z: 20.55, half: 5, in: 1.25, out: 1.75 };

/** Round things standing about: [x, z, radius]. */
export type Prop = [number, number, number];
let props: Prop[] = [];
let grid: { cost: Float64Array; road: Uint8Array } | null = null;
let walks = new Map<string, Walk | null>();
let spots = new Map<string, P[]>();

/** The scenery reports what it planted; replaces the previous list. */
export function setProps(list: Prop[]): void {
  props = list;
  grid = null; walks = new Map(); spots = new Map();
}

const onBridge = (x: number, z: number) => Math.abs(x - BRIDGE.x) < BRIDGE.half && Math.abs(z - BRIDGE.z) < 2.4;
const cx = (i: number) => X0 + (i + 0.5) * CELL, cz = (k: number) => Z0 + (k + 0.5) * CELL;
const cellOf = (x: number, z: number) => {
  const i = Math.floor((x - X0) / CELL), k = Math.floor((z - Z0) / CELL);
  return i < 0 || k < 0 || i >= NX || k >= NZ ? -1 : k * NX + i;
};

/** Every way a truck takes through the home valley. */
function truckWays(): Leg[] {
  const out: Leg[] = [], len = 4.4;
  for (let slot = 0; slot < 5; slot++) out.push(arriveLeg('depot', 'warehouse', 0, len, slot), destLeg('depot', 'market', 0, len, slot), homeLeg('market', slot, len), homeLeg('city', slot, len));
  for (const dock of ['warehouse', 'silo'] as const) for (let bay = 0; bay < 3; bay++)
    out.push(dockOutLeg(dock, bay, len), dockInLeg(dock, bay, len, dock === 'silo' ? [1, 0] : [-1, 0]), destLeg(dock, 'market', bay, len, 0), destLeg(dock, 'city', bay, len, 0), arriveLeg('depot', dock, bay, len, 0));
  return out;
}

function build() {
  const cost = new Float64Array(NX * NZ).fill(COST.grass), road = new Uint8Array(NX * NZ);
  const near = (x: number, z: number, r: number, f: (c: number, d: number) => void) => {
    for (let k = Math.max(0, Math.floor((z - r - Z0) / CELL)); k <= Math.min(NZ - 1, Math.ceil((z + r - Z0) / CELL)); k++)
      for (let i = Math.max(0, Math.floor((x - r - X0) / CELL)); i <= Math.min(NX - 1, Math.ceil((x + r - X0) / CELL)); i++) {
        const d = Math.hypot(cx(i) - x, cz(k) - z);
        if (d <= r) f(k * NX + i, d);
      }
  };
  // distance to the nearest carriageway: the roads, the drives to the doors and the trucks' ways through the yards
  const edge = new Float64Array(NX * NZ).fill(9);
  const lane = (pts: P[], half: number) => {
    for (let n = 1; n < pts.length; n++) {
      const a = pts[n - 1], b = pts[n], m = half + 1.5;
      const i1 = Math.min(NX - 1, Math.ceil((Math.max(a[0], b[0]) + m - X0) / CELL)), k1 = Math.min(NZ - 1, Math.ceil((Math.max(a[1], b[1]) + m - Z0) / CELL));
      for (let k = Math.max(0, Math.floor((Math.min(a[1], b[1]) - m - Z0) / CELL)); k <= k1; k++)
        for (let i = Math.max(0, Math.floor((Math.min(a[0], b[0]) - m - X0) / CELL)); i <= i1; i++) {
          const e = segDist(cx(i), cz(k), a, b) - half;
          if (e < edge[k * NX + i]) edge[k * NX + i] = e;
        }
    }
  };
  for (const r of resolveRoads()) lane(r.pts, r.w / 2);
  for (const b of BUILDINGS) if (!b.region) { const g = gateOf(b.id); if (g.spur > 0.1) lane([g.at, g.door], 1); }
  for (const c of CITY) { const g = gateOf(c.id); if (g.spur > 0.1) lane([g.at, g.door], 1); }
  for (const leg of truckWays()) for (const seg of leg) lane(seg.pts, 1);
  const js = junctions();
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const c = k * NX + i, x = cx(i), z = cz(k), e = edge[c];
    if (e < 0.15) { cost[c] = COST.road; road[c] = 1; } else if (e < 0.4) cost[c] = COST.edge; else if (e < 1.4) cost[c] = COST.verge;
    if (Math.abs(x - riverX(z)) < RIVER_HALF + 0.5 || x < RAIL_X + 3) cost[c] = WALL;
    if (onBridge(x, z)) {
      const d = Math.abs(z - BRIDGE.z), way = d >= BRIDGE.in && d <= BRIDGE.out;
      cost[c] = way ? COST.verge : WALL;
      road[c] = way ? 0 : 1;
    }
  }
  for (const j of js) near(j.x, j.z, j.r, (c) => { if (road[c] && cost[c] < WALL) cost[c] = COST.junction; });
  for (const [x, z, r] of props) near(x, z, r + BODY, (c) => { cost[c] = WALL; });
  // a building's own cart stands at its door
  for (const b of BUILDINGS) if (b.recipe?.inputs.length && !b.region) {
    const { door, at, spur } = gateOf(b.id), u = spur > 0.1 ? [(at[0] - door[0]) / spur, (at[1] - door[1]) / spur] : [0, 0];
    for (const k of [-1.2, -0.4, 0.4, 1.2]) near(door[0] + u[0] * k, door[1] + u[1] * k, 1.1, (c) => { cost[c] = WALL; });
  }
  for (const f of FOOTPRINTS) near(f.x, f.z, Math.hypot(f.hx + Math.abs(f.cx), f.hz + Math.abs(f.cz)) + 1, (c) => {
    if (footprintDistance(f, cx(c % NX), cz(Math.floor(c / NX))) < BODY) cost[c] = WALL;
  });
  const [dx, dz] = BUILDING_MAP.truck_depot.position;
  for (const r of [...Object.values(PADS), { x0: dx - 5.3, z0: dz, x1: dx + 5.3, z1: dz + 4.9 }])
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const x = cx(i), z = cz(k);
      if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) cost[k * NX + i] = WALL;
    }
  return { cost, road };
}
const map = () => (grid ??= build());

/** Can someone stand at (x, z) without being inside something? */
export function walkable(x: number, z: number): boolean {
  const c = cellOf(x, z);
  return c >= 0 && map().cost[c] < WALL;
}
/** Is (x, z) where vehicles drive? The footway on the bridge is not. */
export function onRoad(x: number, z: number): boolean {
  const c = cellOf(x, z);
  return c >= 0 && map().road[c] === 1;
}

/** Up to six places to stand near a building's gate, beside its cart and off the road. */
export function doorSpots(id: string): P[] {
  let out = spots.get(id);
  if (out) return out;
  const { cost, road } = map(), g = gateOf(id), f = FOOTPRINTS.find((x) => x.id === id)!;
  const all: { p: P; d: number }[] = [];
  for (let c = 0; c < cost.length; c++) {
    if (cost[c] > COST.edge || road[c]) continue;
    const p: P = [cx(c % NX), cz(Math.floor(c / NX))];
    const wall = footprintDistance(f, p[0], p[1]);
    if (wall > 2.2) continue;
    const d = Math.hypot(p[0] - g.door[0], p[1] - g.door[1]);
    if (d > 1.7 && d < 12) all.push({ p, d: d + wall });
  }
  all.sort((a, b) => a.d - b.d);
  out = [];
  for (const { p } of all) if (out.length < 6 && out.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= 1)) out.push(p);
  spots.set(id, out);
  return out;
}

/** A walk as straight stretches: points and the distance walked at each. */
export class Walk {
  readonly at: number[] = [0];
  readonly L: number;
  constructor(readonly pts: P[]) {
    for (let i = 1; i < pts.length; i++) this.at.push(this.at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.L = this.at[this.at.length - 1];
  }
  /** Position and heading after `s` units. */
  point(s: number): { x: number; z: number; dx: number; dz: number } {
    let i = 1;
    while (i < this.pts.length - 1 && this.at[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i], l = this.at[i] - this.at[i - 1] || 1;
    const u = Math.max(0, Math.min(1, (s - this.at[i - 1]) / l));
    return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l };
  }
}

/** Effort of a straight stretch; Infinity when something is in the way. */
function effort(a: P, b: P): number {
  const { cost } = map(), l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 0.1));
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const c = cellOf(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (c < 0 || cost[c] === WALL) return WALL;
    sum += cost[c];
  }
  return (sum / (n + 1)) * l;
}

const key = (a: string, i: number, b: string, j: number) => `${a}${i}>${b}${j}`;
/** Has this walk been worked out already? (A new one takes a few milliseconds.) */
export const walkKnown = (a: string, i: number, b: string, j: number) => walks.has(key(a, i, b, j));

/** The walk from spot `i` of building `a` to spot `j` of building `b`, or null when there is no way. */
export function walkBetween(a: string, i: number, b: string, j: number): Walk | null {
  const id = key(a, i, b, j);
  if (!walks.has(id)) {
    const p = doorSpots(a)[i], q = doorSpots(b)[j];
    walks.set(id, p && q ? find(p, q) : null);
  }
  return walks.get(id)!;
}

function find(from: P, to: P): Walk | null {
  const { cost } = map(), s = cellOf(from[0], from[1]), t = cellOf(to[0], to[1]);
  const dist = new Float64Array(cost.length).fill(Infinity), prev = new Int32Array(cost.length).fill(-1), done = new Uint8Array(cost.length);
  const ti = t % NX, tk = Math.floor(t / NX);
  const guess = (c: number) => Math.hypot((c % NX) - ti, Math.floor(c / NX) - tk) * CELL;
  const hc: number[] = [], hf: number[] = [];
  const push = (c: number, f: number) => {
    let i = hc.length; hc.push(c); hf.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= f) break; hc[i] = hc[p]; hf[i] = hf[p]; i = p; }
    hc[i] = c; hf[i] = f;
  };
  const pop = () => {
    const top = hc[0], c = hc.pop()!, f = hf.pop()!, n = hc.length;
    if (n) {
      let i = 0;
      for (;;) { let m = 2 * i + 1; if (m >= n) break; if (m + 1 < n && hf[m + 1] < hf[m]) m++; if (hf[m] >= f) break; hc[i] = hc[m]; hf[i] = hf[m]; i = m; }
      hc[i] = c; hf[i] = f;
    }
    return top;
  };
  dist[s] = 0; push(s, guess(s));
  while (hc.length) {
    const c = pop();
    if (done[c]) continue;
    done[c] = 1;
    if (c === t) break;
    const i = c % NX, k = Math.floor(c / NX);
    for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
      if ((!di && !dk) || i + di < 0 || i + di >= NX || k + dk < 0 || k + dk >= NZ) continue;
      const n = c + dk * NX + di;
      if (done[n] || cost[n] === WALL) continue;
      if (di && dk && (cost[c + di] === WALL || cost[c + dk * NX] === WALL)) continue; // no squeezing past corners
      const d = dist[c] + ((cost[c] + cost[n]) / 2) * (di && dk ? Math.SQRT2 : 1) * CELL;
      if (d < dist[n]) { dist[n] = d; prev[n] = c; push(n, d + guess(n)); }
    }
  }
  if (!done[t]) return null;
  const cells: number[] = [];
  for (let c = t; c >= 0; c = prev[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map((c): P => [cx(c % NX), cz(Math.floor(c / NX))]);
  // pull the staircase straight wherever that costs no more
  const out: P[] = [pts[0]];
  for (let i = 0; i < pts.length - 1;) {
    let j = i + 1;
    for (let k = Math.min(pts.length - 1, i + 60); k > i + 1; k--) if (effort(pts[i], pts[k]) <= (dist[cells[k]] - dist[cells[i]]) * 1.04) { j = k; break; }
    out.push(pts[j]); i = j;
  }
  return new Walk(out);
}

/** Props with a fixed place: the square's fountain, benches and planters, and the street name boards. */
export function fixedProps(square: { x: number; z: number; hx: number; hz: number }): Prop[] {
  const out: Prop[] = [[square.x, square.z, 1.85]];
  for (const sx of [-1, 1]) {
    for (const z of [-0.6, 0.6]) out.push([square.x + sx * 3.5, square.z + z, 0.35]);
    for (const sz of [-1, 1]) {
      out.push([square.x + sx * (square.hx - 1.3), square.z + sz * (square.hz - 0.95), 0.75], [square.x + sx * 2.5, square.z + sz * (square.hz - 0.6), 0.12]);
      for (let k = 0; k < 4; k++) out.push([square.x + sx * (3.3 + k * 0.42), square.z + sz * (square.hz - 0.55), 0.13]);
    }
  }
  for (const d of DISTRICTS) if (d.sign) for (const u of [-2.2, -1.1, 0, 1.1, 2.2]) {
    const k = (d.id === 'center' ? 1.3 : 1) * u * Math.SQRT1_2;
    out.push([d.sign[0] + k, d.sign[1] - k, 0.25]);
  }
  return out;
}
