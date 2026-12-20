import * as THREE from 'three';
import { panel } from '../../geom';
import { PAL } from '../../materials';
import type { RegionDef } from '../../../data';
import { RAIL_X, RIVER_HALF, nearestFootprint, riverX } from '../roads';
import { RAIL_BED_HALF, RAIL_END } from '../railway';
import { lakeEdge, terrainHeight } from '../terrain';

/** What a region scenery builder gets: its region, quality, and the road network's clearance test. */
export interface SceneryContext {
  region: RegionDef;
  quality: number;
  /** Metres from the nearest road shoulder (negative on the road). */
  roadClearance: (x: number, z: number) => number;
}

/** A built scenery: static meshes plus an optional per-frame animation. */
export interface SceneryBuild {
  group: THREE.Group;
  update?(t: number, dt: number): void;
}

/** Small deterministic RNG, so every visit lays the land out the same way. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Quality-scaled count: [low, medium, high]. */
export function byQuality(q: number, counts: [number, number, number]): number {
  return counts[Math.max(0, Math.min(2, q))];
}

/**
 * True where nothing may be planted: water, the river banks, the lake shore,
 * the railway and its tunnels, roads (with `roadMargin`) and building plots.
 */
export function blockedLand(ctx: SceneryContext, x: number, z: number, roadMargin = 2): boolean {
  if (Math.abs(x - riverX(z)) < RIVER_HALF + 2.6) return true;
  if (lakeEdge(x, z) < 0.12) return true;
  if (Math.abs(x - RAIL_X) < RAIL_BED_HALF + 3 && Math.abs(z) < RAIL_END + 4) return true;
  if (ctx.roadClearance(x, z) < roadMargin) return true;
  // building plots of the regional chains (v0.17), with room for their yards
  if (nearestFootprint(x, z).d < roadMargin + 2.5) return true;
  return false;
}

/** Inside the region's land, `margin` metres from its edges. */
export function inRegion(r: RegionDef, x: number, z: number, margin = 0): boolean {
  const [x0, z0, x1, z1] = r.rect;
  return x > x0 + margin && x < x1 - margin && z > z0 + margin && z < z1 - margin;
}

/** Random points in the region that pass `accept`, at least `spacing` apart (grid-hashed). */
export function scatter(ctx: SceneryContext, count: number, seed: number, opts: { margin?: number; spacing?: number; accept?: (x: number, z: number, y: number) => boolean; roadMargin?: number } = {}): [number, number, number][] {
  const r = rng(seed);
  const [x0, z0, x1, z1] = ctx.region.rect;
  const m = opts.margin ?? 2, sp = opts.spacing ?? 0;
  const out: [number, number, number][] = [];
  const cells = new Map<string, [number, number][]>();
  const key = (x: number, z: number) => `${Math.floor(x / Math.max(sp, 1))},${Math.floor(z / Math.max(sp, 1))}`;
  for (let tries = 0; tries < count * 12 && out.length < count; tries++) {
    const x = x0 + m + r() * (x1 - x0 - 2 * m), z = z0 + m + r() * (z1 - z0 - 2 * m);
    if (blockedLand(ctx, x, z, opts.roadMargin ?? 2)) continue;
    const y = terrainHeight(x, z);
    if (opts.accept && !opts.accept(x, z, y)) continue;
    if (sp > 0) {
      let near = false;
      const cx = Math.floor(x / sp), cz = Math.floor(z / sp);
      for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++) {
        for (const [px, pz] of cells.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(px - x, pz - z) < sp) { near = true; break; }
      }
      if (near) continue;
      const k = key(x, z);
      (cells.get(k) ?? cells.set(k, []).get(k)!).push([x, z]);
    }
    out.push([x, z, y]);
  }
  return out;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
/** Matrix for an instance standing on the ground at (x, y, z). */
export function placed(x: number, y: number, z: number, rotY = 0, sx = 1, sy = sx, sz = sx, tiltX = 0, tiltZ = 0): THREE.Matrix4 {
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(tiltX, rotY, tiltZ)), _s.set(sx, sy, sz));
}

/** One InstancedMesh from a list of matrices (nothing when the list is empty). */
export function instanced(geo: THREE.BufferGeometry, material: THREE.Material, list: THREE.Matrix4[], cast = true): THREE.InstancedMesh | null {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(geo, material, list.length);
  list.forEach((m, i) => im.setMatrixAt(i, m));
  im.castShadow = cast;
  im.receiveShadow = true;
  im.instanceMatrix.needsUpdate = true;
  return im;
}

/** Adds the non-null meshes to a group. */
export function addAll(g: THREE.Group, ...items: (THREE.Object3D | null | undefined)[]): void {
  for (const it of items) if (it) g.add(it);
}

/**
 * A strip draped over the terrain along a polyline (farm tracks, field edges).
 * `lift` keeps it just above the ground to avoid z-fighting.
 */
export function drapedStrip(pts: [number, number][], width: number, material: THREE.Material, lift = 0.06, step = 1.5): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = Math.max(2, Math.ceil(curve.getLength() / step));
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPoint(t), tan = curve.getTangent(t);
    const nx = -tan.z, nz = tan.x;
    for (const side of [-1, 1]) {
      const x = p.x + nx * side * width / 2, z = p.z + nz * side * width / 2;
      pos.push(x, Math.max(terrainHeight(x, z), -0.3) + lift, z);
    }
    if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

/** A flat-ish rectangle draped over the ground, rotated by `rot` (fields, yards). */
export function drapedRect(cx: number, cz: number, w: number, d: number, rot: number, material: THREE.Material, lift = 0.05, step = 2): THREE.Mesh {
  const nx = Math.max(1, Math.ceil(w / step)), nz = Math.max(1, Math.ceil(d / step));
  const geo = new THREE.PlaneGeometry(w, d, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i), lz = pos.getZ(i);
    const x = cx + lx * c + lz * s, z = cz - lx * s + lz * c;
    pos.setXYZ(i, x, terrainHeight(x, z) + lift, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

/**
 * Glass windows on the back and side walls of a box-shaped house (w along x,
 * d along z, centred on the origin). The shared glass material glows at night
 * (see `Atmosphere.applyGlow`), so a house lights up whichever way it faces.
 */
export function windowsAround(g: THREE.Group, w: number, d: number, y: number, size = 0.9, ox = 0, oz = 0): void {
  const pw = size, ph = size * 0.9;
  for (const sx of [-1, 1]) g.add(panel(pw, ph, PAL.glass, ox + w * 0.25 * sx, y, oz - d / 2 - 0.02));
  for (const s of [-1, 1]) g.add(panel(pw, ph, PAL.glass, ox + s * (w / 2 + 0.02), y, oz, Math.PI / 2));
}
