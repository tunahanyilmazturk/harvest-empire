import * as THREE from 'three';
import { NOISE_GLSL, patchClouds, surfaceQuality, patchSeason } from '../surface';
import { driveDistance, drives, type Drive } from './drives';
import { junctions } from './junctions';
import { resolveRoads, nearestFootprint, riverX, RIVER_HALF, TUCK, type P, type ResolvedRoad } from './roads';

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

  // The streets are built once. Only the cells a drive can touch are kept in a mesh of their own,
  // rebuilt when a building is finished or grows (a few ms instead of most of a second).
  const near = cellsNearDrives(), ground = new Map<number, number[]>();
  const yards = (tiers: ReadonlyMap<string, number>) => {
    const all = sampled.slice(), t = tee.map((s) => new Set(s)), n = node.map((s) => new Set(s));
    for (const d of drives()) {
      const tier = tiers.get(d.id);
      if (tier === undefined) continue;
      const len = d.len[tier], i = all.length;
      const pts = [0, len].map((k) => new THREE.Vector3(d.from[0] + d.dir[0] * k, 0, d.from[1] + d.dir[1] * k));
      all.push({ road: { pts: [], w: d.w, main: true, into: [null, d.id] }, pts, line: pts, s0: 0, drive: d, len });
      t.push(new Set(d.end ? [] : [d.road])); n.push(new Set(d.end ? [d.road] : []));
      if (d.end) n[d.road].add(i);
    }
    return buildSurface(all, t, n, heightAt, ground, (k) => near.cells.has(k), drawnAt, near.verts);
  };
  const geo = buildSurface(sampled, tee, node, heightAt, ground, (k) => !near.cells.has(k), drawnAt);
  let builtKey = '';
  const material = new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'road-surface';
  mesh.receiveShadow = true;
  mesh.renderOrder = -1000; // before other transparent objects (contact shadows, clouds, effects)
  const yardMesh = mesh.clone();
  yardMesh.name = 'road-yards';
  yardMesh.geometry = yards(new Map());
  group.add(mesh, yardMesh);

  let current: Style | null = null;
  material.onBeforeCompile = (shader) => patchRoad(shader, current ?? 'dirt');
  material.customProgramCacheKey = () => `road:${current}:${surfaceQuality()}`;
  return {
    group,
    setStage(stage: number) {
      const style: Style = stage >= 4 ? 'asphalt' : stage >= 2 ? 'stone' : 'dirt';
      if (style === current) return;
      current = style;
      material.needsUpdate = true;
    },
    setBuilt(tiers) {
      const key = [...tiers].map(([id, t]) => id + t).join();
      if (key === builtKey) return;
      builtKey = key;
      yardMesh.geometry.dispose();
      yardMesh.geometry = yards(tiers);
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

/** Cells within reach of a drive at its longest, and the grid vertices needed to build them. */
function cellsNearDrives(): { cells: Set<number>; verts: Set<number> } {
  const cells = new Set<number>(), verts = new Set<number>();
  for (const d of drives()) {
    const len = Math.max(...d.len), m = d.w / 2 + REACH + CELL;
    const ex = d.from[0] + d.dir[0] * len, ez = d.from[1] + d.dir[1] * len;
    for (let i = Math.floor((Math.min(d.from[0], ex) - m) / CELL); i <= (Math.max(d.from[0], ex) + m) / CELL; i++)
      for (let j = Math.floor((Math.min(d.from[1], ez) - m) / CELL); j <= (Math.max(d.from[1], ez) + m) / CELL; j++) {
        // a cell's middle is at most 0.71 cells from its corners
        if (driveDistance(d, len, (i + 0.5) * CELL, (j + 0.5) * CELL) > REACH + CELL * 0.75) continue;
        cells.add(key(i, j));
        for (let a = -1; a <= 2; a++) for (let b = -1; b <= 2; b++) verts.add(key(i + a, j + b));
      }
  }
  return { cells, verts };
}

/**
 * The road surface of the cells `cell` accepts. `only` limits the work to the
 * vertices those cells need; `ground` remembers heights between calls.
 */
function buildSurface(sampled: Sampled[], tee: Set<number>[], node: Set<number>[], heightAt: (x: number, z: number) => number, ground: Map<number, number[]>, cell: (k: number) => boolean, drawnAt: (x: number, z: number) => number, only?: Set<number>): THREE.BufferGeometry {
  const heights = new Map<number, number>();
  const verts = new Map<number, Map<number, Hit>>();
  sampled.forEach(({ road, line, s0, drive, len }, r) => {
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

  // merged distance at every vertex
  const field = new Map<number, number>();
  for (const [k, hits] of verts) {
    const list = [...hits];
    let d = Math.min(...list.map(([, h]) => h.d));
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const [ra, ha] = list[a], [rb, hb] = list[b];
      const blend = tee[ra].has(rb) || tee[rb].has(ra) ? TEE_BLEND : node[ra].has(rb) ? NODE_BLEND : 0;
      if (blend) d = Math.min(d, smin(ha.d, hb.d, blend));
    }
    field.set(k, d);
  }

  // zebra crossings: one across every way into a junction of three or more ways
  const zebras = sampled.map(() => [] as number[]);
  for (const j of junctions()) if (j.arms.length >= 3) for (const arm of j.arms) {
    const s = sampled[arm.road];
    let best = Infinity, at = 0;
    s.pts.forEach((p, n) => { const e = Math.hypot(p.x - arm.x - arm.dx * 0.95, p.z - arm.z - arm.dz * 0.95); if (e < best) { best = e; at = n; } });
    const len = s.pts[0].distanceTo(s.pts[1]);
    if (best < 1 && at * len > 1 && (s.pts.length - 1 - at) * len > 1) zebras[arm.road].push(at * len);
  }

  const pos: number[] = [], nor: number[] = [], fieldA: number[] = [], info: number[] = [], zeb: number[] = [];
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
      ground.set(k, (g = [y + 0.05 + 0.15 * THREE.MathUtils.smoothstep(fp, 0.2, 1.4) + sag, nx / nl, (2 * e) / nl, nz / nl, fp]));
    }
    const fp = g[4];
    // drives run on into the lot, up to the gate or under the slab
    let yard = fp + TUCK;
    for (const [r, hit] of verts.get(k)!) if (sampled[r].drive && hit.d < VERGE) yard = Math.max(yard, 0.5);
    const cut = Math.min(yard, Math.abs(x - riverX(z)) - RIVER_HALF - 1.2);
    const v = [x, g[0], z, g[1], g[2], g[3], f(i, j), gx / gl, gz / gl, cut];
    cache.set(k, v);
    return v;
  };
  for (const k of verts.keys()) {
    if (!cell(k)) continue;
    const i = Math.floor(k / 4096) - 2000, j = (k % 4096) - 2000;
    const cs: [number, number][] = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]];
    if (cs.some(([a, b]) => !field.has(key(a, b)))) continue;
    const vs = cs.map(([a, b]) => vertex(a, b));
    if (vs.every((v) => v[6] > VERGE) || vs.every((v) => v[9] < 0)) continue;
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
    if (own < 0) continue;
    const main = sampled[own].road.main ? 1 : 0;
    // one crossing per cell: switching between its corners would draw a phantom line half way
    const midS = hits.reduce((a, h) => a + h.get(own)!.s, 0) / 4;
    const zebra = zebras[own].reduce((a, q) => (Math.abs(midS - q) < Math.abs(midS - a) ? q : a), -99);
    const corner = vs.map((v, c) => {
      const o = hits[c].get(own)!;
      let fade = sampled[own].drive ? 0 : 1;
      for (const [r, h] of hits[c]) if (r !== own && !tee[r].has(own) && (tee[own].has(r) || node[own].has(r))) fade = Math.min(fade, THREE.MathUtils.smoothstep(h.d, 0.35, 1.5));
      return { v, s: o.s, x: o.x, fade, z: o.s - zebra };
    });
    for (const c of [0, 1, 2, 0, 2, 3]) {
      const { v, s, x, fade, z } = corner[c];
      pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); fieldA.push(v[6], v[7], v[8], v[9]);
      info.push(s, x, fade, main); zeb.push(z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aField', new THREE.Float32BufferAttribute(fieldA, 4));
  g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4));
  g.setAttribute('aZebra', new THREE.Float32BufferAttribute(zeb, 1));
  return g;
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

function patchRoad(shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }, style: Style) {
  patchClouds(shader);
  const wet = surfaceQuality() >= 1;
  if (!shader.vertexShader.includes('varying vec3 vWp;')) { // low quality: no cloud shadows to provide these
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${NOISE_GLSL}`);
  }
  patchSeason(shader);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aField; attribute vec4 aInfo; attribute float aZebra; varying vec4 vField; varying vec4 vInfo; varying float vZebra;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvField = aField; vInfo = aInfo; vZebra = aZebra;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vField; varying vec4 vInfo; varying float vZebra;\nfloat rutAt(float x, float at, float w) { float k = (x - at) / w; return exp(-k * k); }')
    // colour, opacity and relief together, before the lights use the normal
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float rPud = 0.0, rFilm = 0.0;
      {
        if (vField.w < 0.0) discard;
        float d = vField.x, S = vInfo.x, ax = abs(vInfo.y), fade = vInfo.z, alpha = 1.0, slope = 0.0;
        vec2 p = vWp.xz, bump = vec2(0.0);
        float n1 = sNoise(p * 0.7), n2 = sNoise(p * 2.9);
        vec3 c;
        ${SURFACE[style]}
        if (alpha < 0.01) discard;
        ${wet ? `if (uWet > 0.0) {
          // water gathers along the gutters and stays off the crown of the road
          rFilm = uWet * step(d, 0.24) * alpha;
          c *= 1.0 - uWet * ${style === 'dirt' ? '0.30' : '0.36'};
          rPud = puddle(p, 0.10 * smoothstep(-1.0, -0.2, d) - 0.07) * step(d, 0.0) * alpha;
          slope *= 1.0 - rPud; bump *= 1.0 - rPud;
        }` : ''}
        if (uSeason.z > 0.0) {
          // ploughed: thin on the lanes, gone in the wheel tracks, banked up along the edge
          float trk = min(1.0, rutAt(ax, 0.36, 0.22) + rutAt(ax, 0.90, 0.22)) * fade;
          float bank = smoothstep(-0.30, 0.10, d + (n2 - 0.5) * 0.3);
          float sn = max(snowCover(p, -0.42) * 0.55 * (1.0 - trk), snowCover(p, 0.25) * bank);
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
