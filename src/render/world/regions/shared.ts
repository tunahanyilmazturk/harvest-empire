import * as THREE from 'three';
import { box, cyl, gableRoof, group, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import type { RegionDef } from '../../../data';
import { nearestLot } from '../lots';
import { RAIL_X, RIVER_HALF, ROADS, nearestFootprint, riverX } from '../roads';
import { RAIL_BED_HALF, RAIL_END } from '../railway';
import { lakeEdge, nearestSite, terrainHeight } from '../terrain';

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
  if (nearestFootprint(x, z).d < roadMargin + 2.5 || nearestLot(x, z) < roadMargin) return true;
  // the real places of v0.63 keep the trees and crowds off their ground
  return nearestSite(x, z) < 0.5;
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
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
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

/** Lamp posts along the roads inside a region, on alternating sides (v0.43). */
export function roadLamps(ctx: SceneryContext, spacing = 17, skip?: (x: number, z: number) => boolean): THREE.Group {
  const out = new THREE.Group(), [x0, z0, x1, z1] = ctx.region.rect;
  const bulb = mat(PAL.yellow, { emissive: 0x806010 }), post = 0x4a7a5a;
  const put: [number, number][] = [];
  for (const road of ROADS) {
    let next = spacing / 2, side = 1;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], len = Math.hypot(bx - ax, bz - az);
      for (; next < len; next += spacing, side = -side) {
        const tx = (bx - ax) / len, tz = (bz - az) / len, off = road.w / 2 + 1;
        const x = ax + tx * next - tz * side * off, z = az + tz * next + tx * side * off;
        if (x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) continue;
        if (skip?.(x, z)) continue;
        // the road bends between its points, so check the real shoulder too
        const c = ctx.roadClearance(x, z);
        if (c < 0.15 || c > 2 || nearestFootprint(x, z).d < 0.8 || terrainHeight(x, z) < -0.1) continue;
        if (Math.abs(x - RAIL_X) < RAIL_BED_HALF + 2 || put.some(([px, pz]) => Math.hypot(px - x, pz - z) < 8)) continue;
        put.push([x, z]);
        const head = roundSphere(0.18, PAL.yellow, 0.45, 2.75, 0, 8);
        head.material = bulb;
        const lamp = group(cyl(0.08, 0.1, 3, post, 0, 0, 0, 6), box(0.55, 0.12, 0.12, post, 0.22, 2.9, 0), head);
        lamp.position.set(x, terrainHeight(x, z), z);
        lamp.rotation.y = Math.atan2(tx * side, tz * side); // the arm points at the road
        out.add(lamp);
      }
      next -= len;
    }
  }
  return out;
}

/** A lantern on a short post, for jetties and paths (v0.43). */
export function lantern(x: number, y: number, z: number): THREE.Group {
  const glass = roundSphere(0.15, PAL.yellow, 0, 1.02, 0, 8);
  glass.material = mat(PAL.yellow, { emissive: 0x806010 });
  const g = group(cyl(0.05, 0.06, 0.88, PAL.woodDark, 0, 0, 0, 6), glass, cyl(0.04, 0.17, 0.1, 0x2f3a35, 0, 1.14, 0, 6));
  g.position.set(x, y, z);
  return g;
}

// ---- v0.60: helpers of the far lands

/** Puts a model on the ground, turned by `rot`, casting and catching shadows. */
export function stand<T extends THREE.Object3D>(g: THREE.Group, o: T, x: number, z: number, rot = 0, lift = 0): T {
  o.position.set(x, terrainHeight(x, z) + lift, z);
  o.rotation.y = rot;
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  g.add(o);
  return o;
}

export interface TreeKind { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry; crownMat: THREE.Material; trunkMat?: THREE.Material; min?: number; vary?: number }
/** A stand of one kind of tree at the given spots. */
export function plant(g: THREE.Group, r: () => number, spots: [number, number, number][], k: TreeKind): void {
  const list = spots.map(([x, z, y]) => placed(x, y - 0.1, z, r() * 6, (k.min ?? 0.8) + r() * (k.vary ?? 0.5)));
  addAll(g, instanced(k.trunk, k.trunkMat ?? mat(PAL.trunk), list, false), instanced(k.crown, k.crownMat, list));
}

/** Slow puffs of smoke or steam rising from a point; call the result every frame. */
export function smoke(g: THREE.Group, at: THREE.Vector3, o: { color: number; count: number; size: number; rise: number; drift: number; opacity?: number; speed?: number }): (t: number) => void {
  const m = new THREE.MeshLambertMaterial({ color: o.color, transparent: true, opacity: o.opacity ?? 0.5, depthWrite: false });
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const puffs = Array.from({ length: o.count }, () => { const p = new THREE.Mesh(geo, m); p.raycast = () => {}; g.add(p); return p; });
  return (t) => puffs.forEach((p, i) => {
    const k = (t * (o.speed ?? 0.12) + i / o.count) % 1;
    p.position.set(at.x + k * o.drift + Math.sin(i * 2.4) * o.size * 0.5, at.y + k * o.rise, at.z + Math.cos(i * 1.7) * o.size * 0.5 - k * o.drift * 0.4);
    p.scale.setScalar(o.size * (0.35 + k) * Math.min(1, (1 - k) * 4)); // it thins out at the top
  });
}

/** A plain stone or plastered house with a gabled roof and lit windows. */
export function cottage(w: number, h: number, d: number, wall: number, roof: number, door: number = PAL.woodDark): THREE.Group {
  const c = group(box(w, h, d, wall, 0, 0, 0), gableRoof(w, h * 0.55, d, roof, 0, h, 0, 0.35), panel(w * 0.18, h * 0.62, door, 0, 0, d / 2 + 0.02));
  for (const s of [-1, 1]) c.add(panel(0.8, 0.8, PAL.glass, s * w * 0.31, h * 0.38, d / 2 + 0.02));
  windowsAround(c, w, d, h * 0.38, 0.8);
  return c;
}

/** Palm: a curved trunk and a head of drooping fronds, each one geometry. */
export function palmParts(): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.13, 0.24, 5, 6, 5), p = trunk.attributes.position;
  trunk.translate(0, 2.5, 0);
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + (p.getY(i) / 5) ** 2 * 0.9);
  trunk.computeVertexNormals();
  const pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), len = k % 2 ? 2.5 : 2.9;
    for (let i = 0; i <= 4; i++) {
      const f = i / 4, out = f * len, y = 5 + Math.sin(f * 2.2) * 0.75 - f * f * 1.7, w = Math.sin(0.35 + f * 2.7) * 0.42;
      for (const e of [-1, 0, 1]) pos.push(0.9 + c * out - s * w * e, y - Math.abs(e) * 0.22, s * out + c * w * e);
      if (i < 4) { const b = pos.length / 3 - 3; for (const j of [0, 1]) idx.push(b + j, b + j + 1, b + j + 3, b + j + 1, b + j + 4, b + j + 3); }
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  crown.setIndex(idx);
  crown.computeVertexNormals();
  return { trunk, crown };
}
