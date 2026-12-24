import * as THREE from 'three';
import { CITY_REGION, REGION_MAP } from '../../data';
import { NOISE_GLSL, patchClouds, surfaceQuality, patchSeason } from '../surface';
import { driveDistance, drives, type Drive } from './drives';
import { junctions } from './junctions';
import { LOT_Y, lotDistance, lots, type Lot } from './lots';
import { footprintDistance, resolveRoads, nearestFootprint, riverX, RIVER_HALF, TUCK, toWorld, type P, type ResolvedRoad } from './roads';

/**
 * Road rendering (v0.35). The whole network is one mesh and one draw call.
 *
 * A grid of small cells covers the ground near the roads. Every vertex stores
 * the signed distance to the edge of the *merged* road area (negative = on
 * the road). Where roads meet, their distances are blended smoothly, so kerbs
 * and shoulders run round every corner in one curve and no road is ever drawn
 * on top of another. The shader turns the distance into surface, kerb and
 * worn verge, and tilts the normal at kerbs and wheel ruts so they catch the
 * sun like real relief.
 *
 * Along-road markings (ruts, centre lines, crossings) need a position on one
 * particular road: each cell picks the road that owns it, and markings fade
 * out where another road joins.
 */
const STYLES = { dirt: 0, stone: 1, asphalt: 2 } as const;
type Style = keyof typeof STYLES;

/** Shoulder share of a road's full width on each side (used for clearance queries). */
const SHOULDER = 0.18;
const CELL = 0.5;
/** How far past the road edge the verge reaches. */
const VERGE = 1.1;
/** Corner rounding where a side road joins a through road, and where road ends meet. */
const TEE_BLEND = 1.7, NODE_BLEND = 1.0;

export interface RoadNetwork {
  group: THREE.Group;
  setStage(stage: number): void;
  /** Which buildings stand (id → model tier): their drives are drawn. */
  setBuilt(tiers: ReadonlyMap<string, number>): void;
  /** Distance from (x, z) to the nearest road edge including shoulders (negative = on a road). */
  clearance(x: number, z: number): number;
}

interface Sampled { road: ResolvedRoad; pts: THREE.Vector3[]; /** centre line used for the surface: side roads start at the edge of the road they join */ line: THREE.Vector3[]; s0: number; /** a building's drive instead of a road, and its length */ drive?: Drive; len?: number }
/** One road seen from a grid vertex: distance to its edge, position along it, offset across it. */
interface Hit { d: number; s: number; x: number }

export function buildRoadNetwork(heightAt: (x: number, z: number) => number, drawnAt = heightAt): RoadNetwork {
  const group = new THREE.Group();
  group.name = 'roads';
  const roads = resolveRoads();
  const outer = (r: ResolvedRoad) => r.w / (1 - 2 * SHOULDER);
  const sampled: Sampled[] = roads.map((road) => {
    const curve = new THREE.CatmullRomCurve3(road.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const pts = curve.getSpacedPoints(Math.max(8, Math.ceil(curve.getLength() / 0.5)));
    return { road, pts, line: pts, s0: 0 };
  });

  // how pairs of roads meet: `tee` = road i ends on road j, `node` = two ends meet
  const tee = sampled.map(() => new Set<number>());
  const node = sampled.map(() => new Set<number>());
  sampled.forEach((s, i) => [0, 1].forEach((k) => {
    if (s.road.into[k]) return;
    const end = k === 0 ? s.pts[0] : s.pts[s.pts.length - 1];
    for (let j = 0; j < sampled.length; j++) {
      if (j === i) continue;
      const o = sampled[j].pts;
      let bi = -1, bd = 0.9;
      o.forEach((q, n) => { const d = Math.hypot(q.x - end.x, q.z - end.z); if (d < bd) { bd = d; bi = n; } });
      if (bi < 0) continue;
      if (bi <= 3 || bi >= o.length - 4) { node[i].add(j); node[j].add(i); continue; }
      tee[i].add(j);
      // start the side road at the edge of the through road, or it would bulge out on the far side
      const r = sampled[j].road.w * 0.45;
      const keep = s.line.filter((p) => Math.hypot(p.x - end.x, p.z - end.z) >= r);
      if (keep.length >= 2) { if (k === 0) s.s0 = s.line.indexOf(keep[0]) * 0.5; s.line = keep; }
    }
  }));

  const net: Net = { sampled, tee, node, heightAt, drawnAt, ground: new Map(), heights: new Map(), zebras: crossings(sampled) };
  // The streets are built once. The ground round the buildings is kept in one patch per building, and only
  // the patches a finished or grown building touches are made again (a few ms instead of half a second).
  const patches = lotPatches(), lotCells = new Set<number>(), lotVerts = new Set<number>();
  for (const q of patches) { q.cells.forEach((k) => lotCells.add(k)); q.verts.forEach((k) => lotVerts.add(k)); }
  const streets = hitsOf(sampled);
  for (const q of patches) for (const k of q.verts) { const h = streets.get(k); if (h) q.hits.set(k, h); }
  const open = [...streets.keys()].filter((k) => !lotCells.has(k));
  const geos = [false, true].map((city) => toGeometry([buildSurface(net, [], streets, open.filter((k) => inCity(k) === city), [])]));
  const cityPatch = new Map(patches.map((q) => [q, inCity(q.cells.values().next().value!)]));
  /** Paving round the buildings that stand: the farm's and the lands', then the city's. */
  const yards = (tiers: ReadonlyMap<string, number>) => {
    for (const q of patches) {
      const near = q.near.filter((id) => tiers.has(id)), stamp = near.map((id) => id + tiers.get(id)).join();
      if (q.stamp === stamp) continue;
      q.stamp = stamp;
      const own: Sampled[] = drives().filter((d) => near.includes(d.id)).map((d) => {
        const len = d.len[tiers.get(d.id)!];
        const pts = [0, len].map((k) => new THREE.Vector3(d.from[0] + d.dir[0] * k, 0, d.from[1] + d.dir[1] * k));
        return { road: { pts: [], w: d.w, main: true, into: [null, d.id] }, pts, line: pts, s0: 0, drive: d, len };
      });
      const hits = new Map(q.hits);
      for (const [k, h] of hitsOf(own, q.verts, sampled.length)) hits.set(k, new Map([...(hits.get(k) ?? []), ...h]));
      q.data = buildSurface(net, own, hits, q.cells, lots().filter((l) => near.includes(l.id)));
    }
    return [false, true].map((city) => toGeometry(patches.filter((q) => cityPatch.get(q) === city).map((q) => q.data!)));
  };
  let builtKey: string | null = null;
  // the farm's roads get better with its stages; Çınarkent has had asphalt all along (v0.62)
  let current: Style | null = null;
  const styles: (() => Style)[] = [() => current ?? 'dirt', () => 'asphalt'];
  const materials = styles.map((style) => {
    const m = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
    m.onBeforeCompile = (shader) => patchRoad(shader, style());
    m.customProgramCacheKey = () => `road:${style()}:${surfaceQuality()}`;
    return m;
  });
  const surface = (name: string, geometry: THREE.BufferGeometry, k: number) => {
    const mesh = new THREE.Mesh(geometry, materials[k]);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.renderOrder = -1000; // before other transparent objects (contact shadows, clouds, effects)
    group.add(mesh);
    return mesh;
  };
  geos.forEach((geo, k) => surface(k ? 'city-streets' : 'road-surface', geo, k));
  const yardMeshes = [0, 1].map((k) => surface(k ? 'city-yards' : 'road-yards', new THREE.BufferGeometry(), k)); // filled by the first setBuilt
  return {
    group,
    setStage(stage: number) {
      const style: Style = stage >= 4 ? 'asphalt' : stage >= 2 ? 'stone' : 'dirt';
      if (style === current) return;
      current = style;
      materials[0].needsUpdate = true;
    },
    setBuilt(tiers) {
      const key = [...tiers].map(([id, t]) => id + t).join();
      if (key === builtKey) return;
      builtKey = key;
      yards(tiers).forEach((geo, k) => { yardMeshes[k].geometry.dispose(); yardMeshes[k].geometry = geo; });
    },
    clearance(x: number, z: number) {
      let best = Infinity;
      for (const d of drives()) best = Math.min(best, driveDistance(d, Math.max(...d.len), x, z) - 0.45);
      for (const s of sampled) best = Math.min(best, nearest(s.pts, x, z) - outer(s.road) / 2);
      return best;
    },
  };
}

function nearest(pts: THREE.Vector3[], x: number, z: number): number {
  let d = Infinity;
  for (const p of pts) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2);
  return Math.sqrt(d);
}

/** Smooth minimum: like Math.min, but rounds the crease over a distance `k`. */
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

const REACH = VERGE + TEE_BLEND;
const key = (i: number, j: number) => (i + 2000) * 4096 + (j + 2000);
const CITY_RECT = REGION_MAP[CITY_REGION].rect;
/** Whether a grid cell lies in Çınarkent. */
const inCity = (k: number) => {
  const x = (Math.floor(k / 4096) - 1999.5) * CELL, z = ((k % 4096) - 1999.5) * CELL;
  return x > CITY_RECT[0] && x < CITY_RECT[2] && z > CITY_RECT[1] && z < CITY_RECT[3];
};

/** The ground round one building: its cells, the vertices they need, and every building that shows on them. */
interface Patch { cells: Set<number>; verts: Set<number>; near: string[]; hits: Hits; stamp: string | null; data: Surface | null }

/** Shares out the cells within reach of a lot, or of a drive at its longest, among the buildings. */
function lotPatches(): Patch[] {
  const owners = new Map<number, Set<string>>();
  const take = (i: number, j: number, id: string) => { const k = key(i, j), o = owners.get(k); if (o) o.add(id); else owners.set(k, new Set([id])); };
  for (const l of lots()) eachLotCell(l, (i, j) => { if (lotDistance(l, (i + 0.5) * CELL, (j + 0.5) * CELL) < LOT_EDGE + CELL) take(i, j, l.id); });
  for (const d of drives()) {
    const len = Math.max(...d.len), m = d.w / 2 + REACH + CELL;
    const ex = d.from[0] + d.dir[0] * len, ez = d.from[1] + d.dir[1] * len;
    for (let i = Math.floor((Math.min(d.from[0], ex) - m) / CELL); i <= (Math.max(d.from[0], ex) + m) / CELL; i++)
      for (let j = Math.floor((Math.min(d.from[1], ez) - m) / CELL); j <= (Math.max(d.from[1], ez) + m) / CELL; j++) {
        // a cell's middle is at most 0.71 cells from its corners
        if (driveDistance(d, len, (i + 0.5) * CELL, (j + 0.5) * CELL) <= REACH + CELL * 0.75) take(i, j, d.id);
      }
  }
  const out = new Map<string, Patch & { ids: Set<string> }>();
  for (const [k, ids] of owners) {
    const first = ids.values().next().value!;
    let q = out.get(first);
    if (!q) out.set(first, (q = { cells: new Set(), verts: new Set(), near: [], ids: new Set(), hits: new Map(), stamp: null, data: null }));
    q.cells.add(k);
    ids.forEach((id) => q.ids.add(id));
    for (let a = -1; a <= 2; a++) for (let b = -1; b <= 2; b++) q.verts.add(k + a * 4096 + b);
  }
  return [...out.values()].map((q) => ({ ...q, near: [...q.ids] }));
}

/** How far the worn grass reaches round a lot. */
const LOT_EDGE = 0.6;
/** Every grid cell of a box round the lot. */
function eachLotCell(l: Lot, fn: (i: number, j: number) => void) {
  const c = [[l.x0, l.z0], [l.x1, l.z0], [l.x0, l.z1], [l.x1, l.z1]].map(([x, z]) => toWorld(l.f, x, z));
  const xs = c.map((p) => p[0]), zs = c.map((p) => p[1]), m = LOT_EDGE + CELL;
  for (let i = Math.floor((Math.min(...xs) - m) / CELL); i <= (Math.max(...xs) + m) / CELL; i++)
    for (let j = Math.floor((Math.min(...zs) - m) / CELL); j <= (Math.max(...zs) + m) / CELL; j++) fn(i, j);
}

/** What a grid vertex sees of each road, by index. */
type Hits = Map<number, Map<number, Hit>>;
interface Net {
  sampled: Sampled[]; tee: Set<number>[]; node: Set<number>[]; zebras: number[][];
  heightAt: (x: number, z: number) => number; drawnAt: (x: number, z: number) => number;
  /** Height of every grid vertex worked out so far; neighbours share theirs. */
  heights: Map<number, number>;
  /** Heights by vertex, remembered between calls. */
  ground: Map<number, number[]>;
}

/** Distances from the grid to the roads in `list`, numbered from `first`; `only`: the vertices that matter. */
function hitsOf(list: Sampled[], only?: Set<number>, first = 0): Hits {
  const verts: Hits = new Map();
  list.forEach(({ road, line, s0, drive, len }, n0) => {
    const r = first + n0;
    const hw = road.w / 2, reach = hw + REACH;
    let along = s0;
    for (let n = 1; n < line.length; n++) {
      const a = line[n - 1], b = line[n];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1e-6;
      const i0 = Math.floor((Math.min(a.x, b.x) - reach) / CELL), i1 = Math.ceil((Math.max(a.x, b.x) + reach) / CELL);
      const j0 = Math.floor((Math.min(a.z, b.z) - reach) / CELL), j1 = Math.ceil((Math.max(a.z, b.z) + reach) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (only && !only.has(key(i, j))) continue;
        const px = i * CELL - a.x, pz = j * CELL - a.z;
        const t = (px * dx + pz * dz) / (l * l), tc = Math.max(0, Math.min(1, t));
        const d = drive ? driveDistance(drive, len!, i * CELL, j * CELL) : Math.hypot(px - dx * tc, pz - dz * tc) - hw;
        if (d > REACH) continue;
        const k = key(i, j);
        let hits = verts.get(k);
        if (!hits) verts.set(k, (hits = new Map()));
        const old = hits.get(r);
        if (old && old.d <= d) continue;
        // past the ends the position keeps counting, so markings do not bunch up
        const open = (n === 1 && t < 0) || (n === line.length - 1 && t > 1);
        hits.set(r, { d, s: along + (open ? t : tc) * l, x: (dx * pz - dz * px) / l });
      }
      along += l;
    }
  });
  return verts;
}

/** Zebra crossings: one across every way into a junction of three or more ways. */
function crossings(sampled: Sampled[]): number[][] {
  const zebras = sampled.map(() => [] as number[]);
  for (const j of junctions()) if (j.arms.length >= 3) for (const arm of j.arms) {
    const s = sampled[arm.road];
    let best = Infinity, at = 0;
    s.pts.forEach((p, n) => { const e = Math.hypot(p.x - arm.x - arm.dx * 0.95, p.z - arm.z - arm.dz * 0.95); if (e < best) { best = e; at = n; } });
    const len = s.pts[0].distanceTo(s.pts[1]);
    if (best < 1 && at * len > 1 && (s.pts.length - 1 - at) * len > 1) zebras[arm.road].push(at * len);
  }
  return zebras;
}

/** Vertex data of a piece of the surface, one entry per attribute. */
type Surface = Float32Array[];
const ATTRIBUTES: [string, number][] = [['position', 3], ['normal', 3], ['aField', 4], ['aInfo', 4], ['aZebra', 1], ['aLot', 3]];

function toGeometry(parts: Surface[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  ATTRIBUTES.forEach(([name, size], a) => {
    const all = new Float32Array(parts.reduce((n, p) => n + p[a].length, 0));
    let at = 0;
    for (const p of parts) { all.set(p[a], at); at += p[a].length; }
    g.setAttribute(name, new THREE.BufferAttribute(all, size));
  });
  return g;
}

/** The surface of `cells`: the streets, the drives in `own` (numbered after them) and the lots in `plots`. */
function buildSurface(net: Net, own_: Sampled[], verts: Hits, cells: Iterable<number>, plots: Lot[]): Surface {
  const { heightAt, drawnAt, ground, heights } = net, sampled = [...net.sampled, ...own_], zebras = [...net.zebras, ...own_.map(() => [] as number[])];
  const tee = net.tee.slice(), node = net.node.slice();
  own_.forEach(({ drive: d }) => {
    const i = tee.length;
    tee.push(new Set(d!.end ? [] : [d!.road])); node.push(new Set(d!.end ? [d!.road] : []));
    if (d!.end) node[d!.road] = new Set([...node[d!.road], i]);
  });
  // the lot under each cell, and the vertices only a lot needs
  const plot = new Map<number, Lot>(), plotD = new Map<number, number>();
  for (const l of plots) eachLotCell(l, (i, j) => {
    const d = lotDistance(l, (i + 0.5) * CELL, (j + 0.5) * CELL), k = key(i, j);
    if (d > LOT_EDGE + CELL || d >= (plotD.get(k) ?? Infinity)) return;
    plot.set(k, l); plotD.set(k, d);
    for (const q of [k, key(i, j + 1), key(i + 1, j), key(i + 1, j + 1)]) if (!verts.has(q)) verts.set(q, new Map());
  });
  const pavedAt = (x: number, z: number) => plots.some((l) => l.kind === 'paved' && lotDistance(l, x, z) < 0.6);

  // merged distance at every vertex
  const field = new Map<number, number>();
  for (const [k, hits] of verts) {
    const list = [...hits];
    let d = Math.min(REACH, ...list.map(([, h]) => h.d));
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const [ra, ha] = list[a], [rb, hb] = list[b];
      const blend = tee[ra].has(rb) || tee[rb].has(ra) ? TEE_BLEND : node[ra].has(rb) ? NODE_BLEND : 0;
      if (blend) d = Math.min(d, smin(ha.d, hb.d, blend));
    }
    field.set(k, d);
  }

  const pos: number[] = [], nor: number[] = [], fieldA: number[] = [], info: number[] = [], zeb: number[] = [], lotA: number[] = [];
  const cache = new Map<number, number[]>();
  /** x, y, z, normal, merged distance, its gradient, cut mask */
  const vertex = (i: number, j: number): number[] => {
    const k = key(i, j), hit = cache.get(k);
    if (hit) return hit;
    const x = i * CELL, z = j * CELL, e = CELL;
    const f = (a: number, b: number) => field.get(key(a, b)) ?? REACH;
    const gx = f(i + 1, j) - f(i - 1, j), gz = f(i, j + 1) - f(i, j - 1), gl = Math.hypot(gx, gz) || 1;
    let g = ground.get(k);
    if (!g) {
      const fp = nearestFootprint(x, z).d;
      // neighbours are grid vertices too, so every height is worked out once
      const h = (a: number, b: number) => { const q = key(a, b); let v = heights.get(q); if (v === undefined) heights.set(q, (v = Math.max(0, heightAt(a * CELL, b * CELL)))); return v; };
      const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), nl = Math.hypot(nx, 2 * e, nz), y = h(i, j);
      // the ground mesh is coarser: in a hollow it cuts the corner and would cover the road
      const sag = fp < 0.2 ? 0 : Math.max(0, drawnAt(x, z) - y);
      // yards are thin slabs: the road dips under their edge instead of lying on top of them
      ground.set(k, (g = [y + 0.05 + 0.15 * THREE.MathUtils.smoothstep(fp, 0.2, 1.4) + sag, nx / nl, (2 * e) / nl, nz / nl, fp, y]));
    }
    const fp = g[4], paved = fp < 1.4 && pavedAt(x, z);
    // drives run on into the lot, up to the gate or under the slab
    let yard = fp + TUCK;
    for (const [r, hit] of verts.get(k)!) if (sampled[r].drive && hit.d < VERGE) yard = Math.max(yard, 0.5);
    // on a paved lot the road and the yard are one level surface; elsewhere it stops at the edge
    if (paved) yard = 9;
    const cut = Math.min(yard, Math.abs(x - riverX(z)) - RIVER_HALF - 1.2);
    const v = [x, paved ? Math.max(g[0], g[5] + LOT_Y) : g[0], z, g[1], g[2], g[3], f(i, j), gx / gl, gz / gl, cut];
    cache.set(k, v);
    return v;
  };
  for (const k of cells) {
    const i = Math.floor(k / 4096) - 2000, j = (k % 4096) - 2000;
    const cs: [number, number][] = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
    if (cs.some(([a, b]) => !field.has(key(a, b)))) continue;
    const vs = cs.map(([a, b]) => vertex(a, b));
    const lot = plot.get(k);
    if (!lot && (vs.every((v) => v[6] > VERGE) || vs.every((v) => v[9] < 0))) continue;
    const hits = cs.map(([a, b]) => verts.get(key(a, b))!);
    // the road that owns this cell: a through road wins inside its own edges, otherwise the nearest one
    const common = [...hits[0].keys()].filter((r) => hits.every((h) => h.has(r)));
    const mid = (r: number) => (hits[0].get(r)!.d + hits[1].get(r)!.d + hits[2].get(r)!.d + hits[3].get(r)!.d) / 4;
    let own = -1;
    for (const r of common) {
      if (own < 0) { own = r; continue; }
      const a = mid(r), b = mid(own);
      if (tee[own].has(r) ? a < 0 : tee[r].has(own) ? b >= 0 && a < b : a < b) own = r;
    }
    if (own < 0 && !lot) continue;
    const land = vs.map((v) => (lot ? [lotDistance(lot, v[0], v[2]), footprintDistance(lot.f, v[0], v[2]), lot.kind === 'paved' ? 1 : 0] : [9, 9, 0]));
    const main = own >= 0 && sampled[own].road.main ? 1 : 0;
    // one crossing per cell: switching between its corners would draw a phantom line half way
    const midS = own < 0 ? 0 : hits.reduce((a, h) => a + h.get(own)!.s, 0) / 4;
    const zebra = own < 0 ? -99 : zebras[own].reduce((a, q) => (Math.abs(midS - q) < Math.abs(midS - a) ? q : a), -99);
    const corner = vs.map((v, c) => {
      if (own < 0) return { v, s: 0, x: 9, fade: 0, z: 99 };
      const o = hits[c].get(own)!;
      let fade = sampled[own].drive ? 0 : 1;
      for (const [r, h] of hits[c]) if (r !== own && !tee[r].has(own) && (tee[own].has(r) || node[own].has(r))) fade = Math.min(fade, THREE.MathUtils.smoothstep(h.d, 0.35, 1.5));
      return { v, s: o.s, x: o.x, fade, z: o.s - zebra };
    });
    for (const c of [0, 1, 2, 0, 2, 3]) {
      const { v, s, x, fade, z } = corner[c];
      pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); fieldA.push(v[6], v[7], v[8], v[9]);
      info.push(s, x, fade, main); zeb.push(z); lotA.push(...land[c]);
    }
  }
  return [pos, nor, fieldA, info, zeb, lotA].map((a) => new Float32Array(a));
}

// --------------------------------------------------------------- shader --

/** sRGB hex → linear GLSL colour. */
const col = (hex: number) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };

const KERB_W = 0.24;
/** Kerb relief shared by the paved styles: raised stones with bevelled edges and joints. */
const KERB = (stone: number, dark: number) => /* glsl */ `
  float kb = step(0.0, d) * step(d, ${KERB_W});
  float kj = sLine(S / 0.62, 0.035);
  vec3 kc = ${col(stone)} * (0.90 + 0.16 * sHash(vec2(floor(S / 0.62), 4.0)));
  c = mix(c, mix(${col(dark)}, kc, kj), kb);
  slope += 0.85 * (smoothstep(0.07, 0.0, abs(d - 0.02))) - 0.85 * smoothstep(0.07, 0.0, abs(d - ${(KERB_W - 0.02).toFixed(2)}));
  /* the gutter: grime gathers against the stones */
  c *= mix(1.0, 0.72, (1.0 - kb) * smoothstep(-0.34, 0.0, d) * step(d, 0.0));`;

const VERGE_GLSL = (soil: number) => /* glsl */ `
  {
    float tuft = sNoise(p * 5.0) * 0.6 + sNoise(p * 11.0) * 0.4;
    vec3 v = ${col(soil)} * (0.86 + 0.28 * n1);
    v = mix(v, ${col(0x6f9c3e)}, smoothstep(0.45, 0.62, tuft + (d - 0.45) * 0.55));
    c = mix(c, v, over);
    alpha = 1.0 - smoothstep(0.55, 0.95, d + (tuft - 0.5) * 0.7);
  }`;

const SURFACE: Record<Style, string> = {
  // packed earth: two pairs of ruts, stones thrown to the sides, grass down the middle of lanes
  dirt: /* glsl */ `
    d += (sNoise(p * 0.9) - 0.5) * 0.34 + (sNoise(p * 3.7) - 0.5) * 0.14;
    c = mix(${col(0xb58d55)}, ${col(0xd7b57c)}, 0.25 + 0.6 * n1);
    c *= 0.90 + 0.20 * n2;
    float r1 = rutAt(ax, 0.36, 0.13), r2 = rutAt(ax, 0.90, 0.14);
    float wob = 0.75 + 0.5 * sNoise(vec2(S * 0.5, sign(vInfo.y) * 3.0));
    float ruts = max(r1, r2) * fade * wob;
    c = mix(c, ${col(0x9a7343)}, ruts * 0.55);
    /* tyre tread */
    c *= 1.0 - 0.12 * ruts * sFade(S * 4.0) * step(0.5, fract(S * 4.0));
    slope += fade * wob * 1.1 * (r1 * (ax - 0.36) / 0.13 + r2 * (ax - 0.90) / 0.14);
    float peb = sNoise(p * 8.0);
    c = mix(c, ${col(0xe9d5a8)}, smoothstep(0.76, 0.95, peb) * 0.7 * sFade(p.x * 8.0) * (1.0 - ruts));
    float mid = (1.0 - vInfo.w) * fade * smoothstep(0.24, 0.10, ax + (sNoise(p * 4.0) - 0.5) * 0.22);
    c = mix(c, mix(${col(0x6f9c3e)}, ${col(0x9cc25c)}, sNoise(p * 7.0)), mid * smoothstep(0.32, 0.5, sNoise(p * 2.2) + 0.12));
    float over = smoothstep(-0.12, 0.16, d);
    slope += 0.55 * smoothstep(-0.25, 0.0, d) * smoothstep(0.35, 0.05, d);
    ${VERGE_GLSL(0xa88a55)}`,
  // irregular cobbles, a line of pale setts between the two directions, stone kerb
  stone: /* glsl */ `
    vec2 q = p / 0.36; vec2 qi = floor(q), qf = fract(q);
    float f1 = 9.0, f2 = 9.0, id = 0.0; vec2 to = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 o = vec2(float(x), float(y)), h = qi + o;
      vec2 e = o + 0.5 + (vec2(sHash(h), sHash(h + 19.7)) - 0.5) * 0.62 - qf;
      float l = dot(e, e);
      if (l < f1) { f2 = f1; f1 = l; id = sHash(h + 3.1); to = e; } else if (l < f2) f2 = l;
    }
    float gap = sqrt(f2) - sqrt(f1), near = 1.0 - smoothstep(0.35, 0.9, fwidth(q.x) + fwidth(q.y));
    vec3 st = mix(${col(0xb9a57c)}, ${col(0xe6d6ae)}, id);
    st = mix(st, ${col(0xb7ada0)}, step(0.78, id) * 0.7);
    float joint = smoothstep(0.03, 0.17, gap);
    c = mix(mix(${col(0xcdb98d)}, st * mix(0.55, 1.0, joint), near), ${col(0xcdb98d)}, 0.12) * (0.88 + 0.24 * n1);
    bump = -to * (1.0 - joint) * 0.9 * near;
    float sett = smoothstep(0.17, 0.13, ax) * fade;
    c = mix(c, ${col(0xefe4c6)} * mix(0.68, 1.0, min(sLine(S / 0.34, 0.06), 1.0)), sett);
    ${KERB(0xd6cdb8, 0x8f866f)}
    float over = step(${KERB_W}, d);
    ${VERGE_GLSL(0x96895a)}`,
  // worn asphalt: tyre tracks, patches, painted lines and crossings, concrete kerb
  asphalt: /* glsl */ `
    c = ${col(0x5f6469)} * (0.86 + 0.26 * n1);
    c *= 1.0 + 0.30 * (sNoise(p * 16.0) - 0.5) * sFade(p.x * 16.0);
    float track = rutAt(ax, 0.36, 0.17) + rutAt(ax, 0.90, 0.17);
    c *= 1.0 - 0.13 * track * fade;
    c *= mix(0.80, 1.0, smoothstep(0.60, 0.57, sNoise(p * 0.55 + 9.0)));
    /* paint wears off in spots */
    float wear = 0.62 + 0.38 * smoothstep(0.30, 0.55, sNoise(p * 4.5));
    float aa = max(fwidth(d), 0.008);
    float zb = abs(vZebra);
    float edge = smoothstep(aa, -aa, abs(d + 0.24) - 0.045) * step(0.75, zb);
    c = mix(c, ${col(0xf1eee4)}, edge * wear);
    float dash = smoothstep(aa, -aa, ax - 0.055) * step(fract(S / 2.6), 0.52) * fade * step(1.0, zb);
    c = mix(c, mix(${col(0xf1eee4)}, ${col(0xf3c94c)}, vInfo.w), dash * wear);
    float zebra = smoothstep(aa, -aa, zb - 0.42) * smoothstep(aa, -aa, abs(fract(vInfo.y / 0.46) - 0.5) * 0.46 - 0.125) * step(d, -0.18);
    c = mix(c, ${col(0xf6f3ea)}, zebra * wear);
    ${KERB(0xd9d5ca, 0x918c80)}
    float over = step(${KERB_W}, d);
    ${VERGE_GLSL(0x8a8557)}`,
};

/**
 * The ground of a building's lot (v0.56): `q` is the distance to the lot's edge,
 * `y` to the building's plot. Beyond the plot, towards the street, it is
 * pavement. Same stones, same kerb for every building; they follow the roads.
 */
const PAVING: Record<Style, { yard: string; walk: string; kerb: [number, number] }> = {
  dirt: {
    yard: /* glsl */ `lc = mix(${col(0xc3a873)}, ${col(0xdcc697)}, 0.2 + 0.7 * n1) * (0.92 + 0.16 * n2);
      lc = mix(lc, ${col(0xefe2c0)}, smoothstep(0.70, 0.92, sNoise(p * 7.0)) * 0.6 * sFade(p.x * 7.0));`,
    walk: 'lc *= 0.94;',
    kerb: [0xb9ab8c, 0x85775a],
  },
  stone: {
    yard: slabs('1.10, 0.74', 0xd9ccab, 0xeadfc4, 0xa89a78),
    walk: slabs('0.62, 0.62', 0xcfc3a6, 0xe0d5ba, 0xa39675),
    kerb: [0xd6cdb8, 0x8f866f],
  },
  asphalt: {
    yard: slabs('1.50, 1.50', 0xcfcabd, 0xdcd8cd, 0xa9a497),
    walk: slabs('0.60, 0.60', 0xc3beb2, 0xd3cfc4, 0x9d988c),
    kerb: [0xd9d5ca, 0x918c80],
  },
};
function slabs(size: string, a: number, b: number, joint: number) {
  return /* glsl */ `{ vec2 sz = vec2(${size}); vec2 u = p / sz; u.x += 0.5 * mod(floor(u.y), 2.0);
      float j = min(sLine(u.x, 0.022), sLine(u.y, 0.022));
      lc = mix(${col(a)}, ${col(b)}, sHash(floor(u) + 7.0)) * (0.93 + 0.14 * n1);
      lc = mix(${col(joint)}, lc, j); }`;
}
const LOT_GLSL = (style: Style) => /* glsl */ `
  float lq = vLot.x, ly = vLot.y, lk = step(0.5, vLot.z), laa = max(fwidth(lq), 0.01);
  float onLot = 0.0;
  if (lq < ${LOT_EDGE.toFixed(2)}) {
    // the road and its kerb lie on top; inside the yard the kerb drops flush
    float flush = lk * step(ly, -0.15);
    float free = smoothstep(-0.02, 0.02, d - mix(${style === 'dirt' ? '0.10' : KERB_W.toFixed(2)}, 0.10, flush));
    vec3 lc;
    if (lk > 0.5) {
      if (ly > 0.0) { ${PAVING[style].walk.startsWith('{') ? '' : PAVING[style].yard} ${PAVING[style].walk} } else { ${PAVING[style].yard} }
      lc *= mix(0.86, 1.0, smoothstep(0.03, 0.09, abs(ly)));
    } else {
      // mown grass in stripes
      float st = smoothstep(-0.12, 0.12, sin(p.x * 2.6));
      lc = mix(${col(0x79b046)}, ${col(0x8abf55)}, st) * (0.90 + 0.20 * sNoise(p * 6.0));
    }
    // kerb stones round the lot
    float stone = smoothstep(-0.26 - laa, -0.26 + laa, lq);
    vec2 kq = p / 0.62; float kj2 = min(sLine(kq.x + 0.5, 0.03), 1.0) * min(sLine(kq.y + 0.5, 0.03), 1.0);
    lc = mix(lc, mix(${col(PAVING[style].kerb[1])}, ${col(PAVING[style].kerb[0])}, kj2), stone);
    lc *= 1.0 - 0.22 * smoothstep(-0.42, -0.27, lq) * (1.0 - stone);
    onLot = free * (1.0 - smoothstep(-laa, laa, lq));
    // worn soil just outside
    float rag = lq + (sNoise(p * 5.0) - 0.5) * 0.35, soil = (1.0 - smoothstep(0.08, 0.42, rag)) * (1.0 - onLot) * step(${KERB_W}, d);
    c = mix(c, ${col(0x96895a)} * (0.86 + 0.28 * n1), soil * (1.0 - alpha)); alpha = max(alpha, soil * 0.9);
    c = mix(c, lc, onLot); alpha = mix(alpha, 1.0, onLot);
    slope *= 1.0 - onLot; bump *= 1.0 - onLot;
    if (flush > 0.5) slope *= smoothstep(0.0, -0.4, d);
  }`;

function patchRoad(shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }, style: Style) {
  patchClouds(shader);
  const wet = surfaceQuality() >= 1;
  if (!shader.vertexShader.includes('varying vec3 vWp;')) { // low quality: no cloud shadows to provide these
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${NOISE_GLSL}`);
  }
  patchSeason(shader);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aField; attribute vec4 aInfo; attribute float aZebra; attribute vec3 aLot; varying vec3 vLot; varying vec4 vField; varying vec4 vInfo; varying float vZebra;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvField = aField; vInfo = aInfo; vZebra = aZebra; vLot = aLot;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLot; varying vec4 vField; varying vec4 vInfo; varying float vZebra;\nfloat rutAt(float x, float at, float w) { float k = (x - at) / w; return exp(-k * k); }')
    // colour, opacity and relief together, before the lights use the normal
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float rPud = 0.0, rFilm = 0.0;
      {
        if (vField.w < 0.0 && vLot.x > 0.0) discard;
        float d = vField.w < 0.0 ? 9.0 : vField.x, S = vInfo.x, ax = abs(vInfo.y), fade = vInfo.z, alpha = 1.0, slope = 0.0;
        vec2 p = vWp.xz, bump = vec2(0.0);
        float n1 = sNoise(p * 0.7), n2 = sNoise(p * 2.9);
        vec3 c;
        // every way in ends in one straight line just inside the yard
        if (vLot.x < 0.0 && vLot.z > 0.5) d = max(d, -vLot.y - 1.2);
        ${SURFACE[style]}
        ${LOT_GLSL(style)}
        if (alpha < 0.01) discard;
        ${wet ? `if (uWet > 0.0) {
          // water gathers along the gutters and stays off the crown of the road
          rFilm = uWet * max(step(d, 0.24), onLot * lk * 0.8) * alpha;
          c *= 1.0 - uWet * ${style === 'dirt' ? '0.30' : '0.36'};
          rPud = puddle(p, 0.10 * smoothstep(-1.0, -0.2, d) - 0.07) * step(d, 0.0) * alpha;
          slope *= 1.0 - rPud; bump *= 1.0 - rPud;
        }` : ''}
        if (uSeason.z > 0.0) {
          // ploughed: thin on the lanes, gone in the wheel tracks, banked up along the edge
          float trk = min(1.0, rutAt(ax, 0.36, 0.22) + rutAt(ax, 0.90, 0.22)) * fade;
          float bank = smoothstep(-0.30, 0.10, d + (n2 - 0.5) * 0.3);
          float sn = max(snowCover(p, -0.42) * 0.55 * (1.0 - trk), snowCover(p, 0.25) * bank);
          sn = mix(sn, snowCover(p, lk > 0.5 ? -0.25 : 0.2), onLot);
          c = mix(c, snowTone(p), sn * 0.95); rPud *= 1.0 - sn; rFilm *= 1.0 - sn; slope *= 1.0 - sn; bump *= 1.0 - sn;
        }
        diffuseColor = vec4(c, alpha);
        vec2 tilt = -vField.yz * slope + bump;
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz * 0.55);
      }`);
  if (wet) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (rFilm > 0.0) {
        float fr = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += uRainSky * rFilm * (0.04 + 0.5 * fr) + nightLight(vWp) * rFilm * 0.16;
        outgoingLight = puddleLight(outgoingLight, rPud);
      }
      #include <opaque_fragment>`);
}

export type { P };
