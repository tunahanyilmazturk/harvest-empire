import * as THREE from 'three';
import { CITY_MAP, type CityId } from '../../data';
import { box, cone, cyl, gableRoof, group, leanRoof, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { crownGeometry, trunkGeometry } from '../foliage';
import { makeSwayMaterial } from '../shaders';
import { signTexture } from '../world/village';
import type { BuildingModel } from './types';

/**
 * Town centre buildings (v0.59). Each grows through four looks; the row of
 * homes gains something with every level. Fronts that the camera sees (south)
 * carry the name board; buildings on the south side of the street have doors
 * on both faces.
 */
const STONE = 0xefe2c4, TRIM = 0xfaf4e4, TILE = 0xc4593a, LEAD = 0x7f96a3, TEAL = 0x1f8f8a, NAVY = 0x2f5f9e, ENGINE = 0xd0352b, SCHOOL = 0xf2b84b, MED = 0xd8363a;

type Update = (t: number, dt: number) => void;
interface Kit { g: THREE.Group; add(...o: THREE.Object3D[]): void; moves: Update[] }

const signs = new Map<string, THREE.CanvasTexture>();
function board(k: Kit, name: string, color: string, w: number, x: number, y: number, z: number) {
  const key = name + color;
  if (!signs.has(key)) signs.set(key, signTexture(name, color));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshLambertMaterial({ map: signs.get(key) }));
  face.position.set(x, y + w / 8, z + 0.07);
  k.add(box(w + 0.14, w / 4 + 0.12, 0.1, PAL.woodDark, x, y - 0.06, z), face);
}

/** Windows with a pale frame along a wall facing north and south. */
function windows(k: Kit, w: number, y: number, z0: number, z1: number, n: number, o: { h?: number; wd?: number; skip?: number[]; x?: number; arch?: boolean } = {}) {
  const h = o.h ?? 0.8, wd = o.wd ?? 0.5;
  for (let i = 0; i < n; i++) {
    if (o.skip?.includes(i)) continue;
    const x = (o.x ?? 0) - w / 2 + (w * (i + 0.5)) / n;
    for (const [z, s] of [[z0, -1], [z1, 1]]) {
      k.add(box(wd + 0.18, h + 0.18, 0.08, TRIM, x, y - 0.09, z + s * 0.02), box(wd, h, 0.1, PAL.glass, x, y, z + s * 0.04), box(wd + 0.3, 0.08, 0.2, TRIM, x, y - 0.17, z + s * 0.08));
      if (o.arch) { const a = cyl((wd + 0.18) / 2, (wd + 0.18) / 2, 0.08, TRIM, 0, -0.04, 0, 14); const p = group(a); p.rotation.x = Math.PI / 2; p.position.set(x, y + h + 0.08, z + s * 0.02); k.add(p); }
    }
  }
}
function sideWindows(k: Kit, d: number, y: number, x0: number, x1: number, n: number, h = 0.8, wd = 0.5) {
  for (let i = 0; i < n; i++) {
    const z = -d / 2 + (d * (i + 0.5)) / n;
    for (const [x, s] of [[x0, -1], [x1, 1]]) k.add(box(0.08, h + 0.18, wd + 0.18, TRIM, x + s * 0.02, y - 0.09, z), box(0.1, h, wd, PAL.glass, x + s * 0.04, y, z));
  }
}
function door(k: Kit, x: number, z: number, s: number, w: number, h: number, color: number) {
  k.add(box(w + 0.3, h + 0.16, 0.1, TRIM, x, 0.1, z + s * 0.03), box(w, h, 0.12, color, x, 0.1, z + s * 0.06), box(0.05, h, 0.14, PAL.black, x, 0.1, z + s * 0.065), box(w + 0.9, 0.1, 0.7, PAL.stone, x, 0, z + s * 0.35));
}
/** Hip roof. */
export function hip(w: number, h: number, d: number, color: number, x: number, y: number, z: number) {
  const m = cone(Math.SQRT1_2, 1, color, 0, 0, 0, 4);
  m.rotation.y = Math.PI / 4;
  const p = group(m); m.position.y = 0.5;
  p.scale.set(w, h, d); p.position.set(x, y, z);
  return p;
}
function dome(r: number, color: number, x: number, y: number, z: number, tip = PAL.gold) {
  const b = roundSphere(r, color, x, y, z, 20); b.scale.y = 0.92;
  return group(b, cyl(0.04, 0.07, 0.35, tip, x, y + r * 0.9, z, 8), roundSphere(0.09, tip, x, y + r * 0.9 + 0.38, z, 8));
}
function tree(k: Kit, x: number, z: number, s = 1, seed = 3) {
  const t = new THREE.Mesh(trunkGeometry(0.08, 0.14, 1.2, 2, 0.4), mat(PAL.trunk)), c = new THREE.Mesh(crownGeometry(0.85, 1, seed), makeSwayMaterial(PAL.leafLight, 0.02, false, 'tree'));
  c.position.y = 1.75;
  t.castShadow = c.castShadow = true;
  const p = group(t, c); p.position.set(x, 0.05, z); p.scale.setScalar(s);
  k.add(cyl(0.5 * s, 0.55 * s, 0.14, PAL.stoneDark, x, 0, z, 12), p);
}
function lamp(k: Kit, x: number, z: number) {
  const head = roundSphere(0.16, mat(PAL.yellow, { emissive: 0x806010 }), x, 2.05, z, 8);
  k.add(cyl(0.05, 0.08, 1.95, 0x2f3a35, x, 0, z, 6), head, cyl(0.03, 0.2, 0.12, 0x2f3a35, x, 2.18, z, 6));
}
function flag(k: Kit, x: number, y: number, z: number, h: number, color: number) {
  const cloth = group(box(0.95, 0.58, 0.04, color, 0.5, 0, 0), roundSphere(0.13, PAL.white, 0.42, 0.29, 0, 10));
  cloth.position.set(x, y + h - 0.72, z);
  k.add(cyl(0.035, 0.05, h, PAL.metal, x, y, z, 6), roundSphere(0.08, PAL.gold, x, y + h, z, 8), cloth);
  k.moves.push((t) => { cloth.rotation.y = 0.5 + Math.sin(t * 1.7 + x) * 0.22; });
}
/** Two lamps that take turns (emergency vehicles and stations). */
function beacon(k: Kit, x: number, y: number, z: number, a: number, b: number) {
  const on = [a, b].map((c, i) => roundSphere(0.14, mat(c, { emissive: c }), x + (i ? 0.2 : -0.2), y + 0.12, z, 8));
  k.add(box(0.75, 0.08, 0.26, PAL.black, x, y, z), ...on);
  k.moves.push((t) => on.forEach((m, i) => m.scale.setScalar(Math.floor(t * 2.4) % 2 === i ? 1.15 : 0.7)));
}

// ---------------------------------------------------------------- buildings --

function hall(k: Kit, t: number) {
  const w = [4.6, 5.6, 6.8, 7.4][t - 1], d = 3.6, floors = t >= 3 ? 2 : 1, h = floors * 1.75 + 0.3, z = -0.5;
  k.add(box(w + 0.5, 0.35, d + 0.5, PAL.stone, 0, 0, z), box(w, h, d, STONE, 0, 0.3, z), box(w + 0.3, 0.18, d + 0.3, TRIM, 0, h + 0.25, z));
  for (let f = 0; f < floors; f++) {
    windows(k, w - 0.3, 0.85 + f * 1.75, z - d / 2, z + d / 2, t >= 3 ? 7 : 5, { h: 0.95, skip: f ? [] : t >= 3 ? [2, 3, 4] : [2], arch: f === floors - 1 });
    sideWindows(k, d, 0.85 + f * 1.75, -w / 2, w / 2, 3, 0.95);
  }
  const top = h + 0.43;
  if (t < 4) k.add(hip(w + 0.7, 1.25, d + 0.7, TILE, 0, top, z));
  else {
    k.add(hip(w + 0.7, 0.9, d + 0.7, TILE, 0, top, z), cyl(1.25, 1.3, 1, STONE, 0, top + 0.3, z, 20), cyl(1.42, 1.42, 0.14, TRIM, 0, top + 1.25, z, 20), dome(1.25, LEAD, 0, top + 1.35, z));
    for (const s of [-1, 1]) k.add(box(1.5, h + 0.5, d + 0.4, STONE, s * (w / 2 - 0.55), 0.3, z), hip(1.9, 1.1, d + 0.8, TILE, s * (w / 2 - 0.55), h + 0.8, z), box(0.7, 1, 0.1, PAL.glass, s * (w / 2 - 0.55), 1, z + d / 2 + 0.2), box(0.7, 1, 0.1, PAL.glass, s * (w / 2 - 0.55), 2.65, z + d / 2 + 0.2));
  }
  // porch with columns
  const pw = t >= 3 ? 2.6 : 1.9, pz = z + d / 2 + 0.55;
  k.add(box(pw + 0.5, 0.35, 1.5, PAL.stone, 0, 0, pz), box(pw + 0.9, 0.18, 1.9, PAL.stone, 0, 0, pz + 0.1));
  for (let i = 0; i < (t >= 3 ? 4 : 2); i++) { const n = t >= 3 ? 3 : 1; k.add(cyl(0.12, 0.15, 1.75, TRIM, -pw / 2 + (pw * i) / n, 0.35, pz + 0.45, 10)); }
  k.add(box(pw + 0.5, 0.2, 1.3, TRIM, 0, 2.1, pz), gableRoof(pw + 0.4, 0.7, 1.2, TILE, 0, 2.3, pz, 0.1));
  door(k, 0, z + d / 2, 1, 0.95, 1.5, 0x7a4a2a);
  board(k, 'BELEDİYE', '#1f8f8a', t >= 3 ? 3 : 2.4, 0, t >= 3 ? 3.2 : 2.35, t >= 3 ? z + d / 2 + 0.1 : pz + 0.72);
  if (t === 2 || t === 3) { // clock turret
    k.add(box(1.3, 1.5, 1.3, STONE, 0, top + 0.5, z), hip(1.7, 1.1, 1.7, LEAD, 0, top + 2, z));
    for (const s of [-1, 1]) { const f = group(cyl(0.42, 0.42, 0.08, 0xffffff, 0, 0, 0, 18), box(0.05, 0.05, 0.3, PAL.black, 0, 0.06, -0.1), box(0.22, 0.05, 0.05, PAL.black, 0.08, 0.06, 0)); f.rotation.x = (s * Math.PI) / 2; f.position.set(0, top + 1.35, z + s * 0.62); k.add(f); }
  }
  for (const s of [-1, 1]) { flag(k, s * 3.1, 0, 2.3, t >= 3 ? 3.6 : 2.9, s < 0 ? PAL.red : TEAL); if (t >= 2) k.add(box(1.1, 0.3, 0.5, PAL.stoneDark, s * 2.1, 0, 2.3), sphere(0.24, PAL.leafLight, s * 2.35, 0.42, 2.3), sphere(0.22, [PAL.pink, PAL.yellow][s < 0 ? 0 : 1], s * 1.95, 0.4, 2.3)); }
}

const WALLS = [0xf2d9a8, 0xe9a08a, 0xa9cfd6, 0xf3efe2, 0xb9d3a0], ROOFS = [TILE, 0x9a4a35, PAL.roofBlue, TILE, 0x6b7480];
/** Five plots: a cottage each, then a second storey, then flats with balconies. */
function homes(k: Kit, level: number) {
  for (let i = 0; i < 5; i++) {
    const st = level > i + 10 ? 3 : level > i + 5 ? 2 : level > i ? 1 : 0, x = -5.4 + i * 2.7, wall = WALLS[i], zf = 0.95;
    if (!st) { k.add(box(2.1, 0.08, 3, PAL.dirt, x, 0, -0.4)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(cyl(0.05, 0.05, 0.6, PAL.woodLight, x + sx, 0, -0.4 + sz * 1.4, 5)); continue; }
    const h = [0, 1.7, 3.2, 5.4][st];
    k.add(box(2.35, h, 2.9, wall, x, 0, -0.5), box(2.45, 0.14, 3, PAL.stone, x, 0, -0.5));
    if (st < 3) k.add(gableRoof(2.35, 1.05, 2.9, ROOFS[i], x, h, -0.5, 0.16), box(0.34, 1.1, 0.34, PAL.redDark, x + 0.62, h + 0.2, -1.1));
    else k.add(box(2.6, 0.2, 3.15, TRIM, x, h, -0.5), box(0.9, 0.6, 0.9, PAL.stone, x - 0.4, h + 0.2, -0.9), cyl(0.3, 0.3, 0.6, PAL.metal, x + 0.6, h + 0.2, -0.3, 10));
    k.add(box(0.72, 1.25, 0.1, [0x3f7a5a, 0x7a4a2a, 0x2f5f9e, 0xa3342b, 0x5b4a86][i], x - 0.5, 0.1, zf), box(0.95, 0.08, 0.5, PAL.stone, x - 0.5, 0, zf + 0.3));
    for (let f = 0; f < st + (st === 3 ? 0 : 0); f++) {
      const y = 0.65 + f * 1.6;
      windows(k, 0, y, -1.95, 0.95, 1, { x: x + 0.52, h: 0.7 });
      if (f) windows(k, 0, y, -1.95, 0.95, 1, { x: x - 0.52, h: 0.7 });
      if (f && st === 3) k.add(box(2, 0.1, 0.6, TRIM, x, y - 0.35, zf + 0.28), box(2, 0.4, 0.05, PAL.metalDark, x, y - 0.25, zf + 0.56));
      else k.add(box(0.7, 0.16, 0.22, PAL.wood, x + 0.52, y - 0.28, zf + 0.12), sphere(0.13, [PAL.red, PAL.pink, PAL.yellow, 0xc77dd8, PAL.white][(i + f) % 5], x + 0.42, y - 0.08, zf + 0.14), sphere(0.13, PAL.leafLight, x + 0.64, y - 0.09, zf + 0.14));
    }
    for (const s of [-1, 1]) k.add(box(0.06, 0.5, 1, PAL.white, x + s * 1.24, 0, 1.75));
  }
}

const AWN = [0xd0453a, 0x2f8f8a, 0xe8a83a, 0x4a78b8, 0x8a5ab0, 0x5b9a48];
function stall(k: Kit, x: number, z: number, i: number, face: number) {
  const c = AWN[i % 6], p = new THREE.Group();
  p.add(box(1.4, 0.7, 0.75, PAL.wood, 0, 0, 0), box(1.5, 0.08, 0.85, PAL.woodLight, 0, 0.7, 0));
  for (const s of [-1, 1]) p.add(cyl(0.04, 0.04, 1.7, PAL.woodDark, s * 0.7, 0, 0.45, 5), cyl(0.04, 0.04, 2, PAL.woodDark, s * 0.7, 0, -0.4, 5));
  for (let q = 0; q < 4; q++) p.add(leanRoof(0.41, 1.3, 0.4, q % 2 ? PAL.white : c, -0.615 + q * 0.41, 2.1, 0.1, 'plain'));
  for (let q = 0; q < 6; q++) p.add(sphere(0.14, [PAL.apple, PAL.yellow, PAL.leaf, PAL.orange, 0x7a3b7a, PAL.cream][(q + i) % 6], -0.52 + (q % 3) * 0.5, 0.86, q < 3 ? -0.15 : 0.17));
  p.position.set(x, 0, z); p.rotation.y = face;
  k.add(p);
}
function bazaar(k: Kit, t: number) {
  // arcade hall with a row of small domes, stalls on both sides
  const n = [2, 3, 4, 5][t - 1], step = 2, w = n * step, h = 2.3;
  if (t > 1) {
    k.add(box(w + 0.3, 0.2, 2.6, PAL.stone, 0, 0, -0.2), box(w, h, 2.3, STONE, 0, 0, -0.2), box(w + 0.3, 0.2, 2.6, TRIM, 0, h, -0.2));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + step * (i + 0.5), big = t === 4 && i === 2;
      if (big) k.add(cyl(1.25, 1.3, 1, STONE, x, h + 0.1, -0.2, 20), cyl(1.4, 1.4, 0.14, TRIM, x, h + 1.05, -0.2, 20), dome(1.25, LEAD, x, h + 1.15, -0.2));
      else k.add(cyl(0.86, 0.9, 0.3, STONE, x, h + 0.15, -0.2, 16), dome(0.82, t >= 3 ? LEAD : TILE, x, h + 0.42, -0.2));
      for (const s of [-1, 1]) {
        const a = cyl(0.62, 0.62, 0.1, 0x5b3d28, 0, -0.05, 0, 18), r = cyl(0.74, 0.74, 0.08, TRIM, 0, -0.05, 0, 18), p = group(r, a);
        p.rotation.x = Math.PI / 2; p.position.set(x, 1.3, -0.2 + s * 1.15);
        k.add(p, box(1.24, 1.3, 0.12, 0x5b3d28, x, 0, -0.2 + s * 1.16), box(0.9, 0.5, 0.3, AWN[(i + (s > 0 ? 1 : 3)) % 6], x, 0.2, -0.2 + s * 1.2));
      }
    }
    board(k, 'ANA PAZAR', '#c8452f', 2.6, 0, h - 0.35, 1.05);
  }
  const rows = t === 1 ? [-3.8, -1.9, 0, 1.9, 3.8] : t === 2 ? [-4.6, -2.3, 0, 2.3, 4.6] : [-5, -3, -1, 1, 3, 5];
  rows.forEach((x, i) => { stall(k, x, 1.95, i, 0); if (t !== 1 && Math.abs(x) > 0.5) stall(k, x, -2, i + 2, Math.PI); });
  if (t === 1) { rows.forEach((x, i) => stall(k, x, -1.4, i + 3, Math.PI)); board(k, 'ANA PAZAR', '#c8452f', 2.8, 0, 2.2, 0.3); for (const s of [-1, 1]) k.add(cyl(0.06, 0.06, 2.5, PAL.woodDark, s * 1.3, 0, 0.3, 6)); }
}

function mosque(k: Kit, t: number) {
  const s = [0.72, 0.86, 1, 1][t - 1], w = 5 * s, h = 2.9 * s, z = -1.6;
  k.add(box(w + 0.6, 0.3, w + 0.6, PAL.stone, 0, 0, z), box(w, h, w, STONE, 0, 0.25, z), box(w + 0.25, 0.16, w + 0.25, TRIM, 0, h + 0.2, z));
  windows(k, w - 0.4, 1, z - w / 2, z + w / 2, 5, { h: 1.1 * s, wd: 0.42, skip: [2], arch: true });
  sideWindows(k, w - 0.4, 1, -w / 2, w / 2, 4, 1.1 * s, 0.42);
  door(k, 0, z + w / 2, 1, 1, 1.7 * s, TEAL);
  const r = w * 0.43, y = h + 0.35;
  k.add(cyl(r + 0.1, r + 0.2, 0.75 * s, STONE, 0, y, z, 28), cyl(r + 0.22, r + 0.22, 0.12, TRIM, 0, y + 0.7 * s, z, 28), dome(r, LEAD, 0, y + 0.75 * s, z));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; const p = box(0.24, 0.42 * s, 0.1, PAL.glass, 0, 0, 0); p.position.set(Math.sin(a) * (r + 0.14), y + 0.36 * s, z + Math.cos(a) * (r + 0.14)); p.rotation.y = a; k.add(p); }
  if (t >= 3) for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(cyl(0.6, 0.65, 0.3, STONE, sx * (w / 2 - 0.6), h + 0.3, z + sz * (w / 2 - 0.6), 14), dome(0.58, LEAD, sx * (w / 2 - 0.6), h + 0.6, z + sz * (w / 2 - 0.6)));
  const minarets = t === 1 ? [[1, 1]] : t < 4 ? [[1, 1], [-1, 1]] : [[1, 1], [-1, 1], [1, -1], [-1, -1]], mh = [5.4, 6.8, 8.4, 9.4][t - 1];
  for (const [sx, sz] of minarets) {
    const x = sx * (w / 2 + 0.55), mz = z + sz * (w / 2 - 0.2);
    k.add(box(0.95, 1.2, 0.95, STONE, x, 0, mz), cyl(0.3, 0.38, mh - 1.2, TRIM, x, 1.2, mz, 14), cyl(0.56, 0.34, 0.3, STONE, x, mh * 0.66, mz, 14), cyl(0.56, 0.56, 0.22, TRIM, x, mh * 0.66 + 0.3, mz, 14), cone(0.4, 1.3, LEAD, x, mh, mz, 14), roundSphere(0.1, PAL.gold, x, mh + 1.4, mz, 8));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.045, 6, 20), mat(PAL.yellow, { emissive: 0xa07010 }));
    ring.rotation.x = Math.PI / 2; ring.position.set(x, mh * 0.66 + 0.55, mz); k.add(ring);
  }
  // courtyard: portico, fountain, plane trees
  const cz = 2.9;
  if (t >= 2) {
    const n = t >= 3 ? 5 : 3, pw = w * (n === 5 ? 1 : 0.7), pz = z + w / 2 + 0.6;
    for (let i = 0; i < n; i++) { const x = -pw / 2 + (pw * (i + 0.5)) / n; k.add(cyl(0.09, 0.11, 1.7, TRIM, x - pw / n / 2, 0, pz + 0.45, 8), dome(0.45, LEAD, x, 1.9, pz)); }
    k.add(cyl(0.09, 0.11, 1.7, TRIM, pw / 2, 0, pz + 0.45, 8), box(pw + 0.3, 0.2, 1.25, STONE, 0, 1.7, pz));
  }
  const water = cyl(0.62, 0.62, 0.06, 0x7fd0e8, 0, 0.5, cz + 0.3, 16);
  k.add(cyl(0.8, 0.86, 0.5, PAL.white, 0, 0, cz + 0.3, 8), water, cyl(0.1, 0.14, 0.9, TRIM, 0, 0.3, cz + 0.3, 8));
  if (t >= 2) { for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.add(cyl(0.05, 0.06, 1.7, PAL.woodDark, Math.sin(a) * 1.05, 0, cz + 0.3 + Math.cos(a) * 1.05, 6)); } k.add(cone(1.5, 0.75, LEAD, 0, 1.7, cz + 0.3, 6), roundSphere(0.09, PAL.gold, 0, 2.5, cz + 0.3, 8)); }
  tree(k, -4.4, 3.2, 1.15, 5); tree(k, 4.4, 3.2, 1.05, 8);
  if (t >= 3) for (const sx of [-1, 1]) { k.add(box(3.6, 0.7, 0.24, STONE, sx * 3.7, 0, 4.5), box(3.7, 0.1, 0.34, TRIM, sx * 3.7, 0.7, 4.5)); lamp(k, sx * 1.6, 4.4); }
  k.add(box(1.4, 0.35, 0.4, PAL.wood, -2.6, 0.1, 3.6), box(1.4, 0.35, 0.4, PAL.wood, 2.6, 0.1, 3.6));
}

function police(k: Kit, t: number) {
  const w = t >= 3 ? 5.2 : 4.4, d = 3.3, fl = t >= 4 ? 3 : t >= 2 ? 2 : 1, h = fl * 1.6 + 0.2, z = -0.9;
  k.add(box(w, h, d, 0xeef1f4, 0, 0, z), box(w + 0.06, 0.5, d + 0.06, NAVY, 0, 0, z), box(w + 0.06, 0.24, d + 0.06, NAVY, 0, h - 0.24, z), box(w + 0.3, 0.2, d + 0.3, TRIM, 0, h, z));
  for (let f = 0; f < fl; f++) { windows(k, w - 0.3, 0.75 + f * 1.6, z - d / 2, z + d / 2, 4, { h: 0.7, wd: 0.62, skip: f ? [] : [1, 2] }); sideWindows(k, d, 0.75 + f * 1.6, -w / 2, w / 2, 2, 0.7, 0.62); }
  door(k, 0, z + d / 2, 1, 1.05, 1.35, NAVY);
  k.add(box(2, 0.14, 1, NAVY, 0, 1.62, z + d / 2 + 0.45));
  for (const s of [-1, 1]) k.add(cyl(0.06, 0.06, 1.6, PAL.metal, s * 0.85, 0, z + d / 2 + 0.85, 6));
  board(k, 'KARAKOL', '#2f5f9e', 2.1, 0, 1.76, z + d / 2 + 0.85);
  beacon(k, 0, h + 0.2, z + 0.9, 0x3b7dff, 0xff3b30);
  if (t >= 3) { k.add(cyl(0.05, 0.07, 2.2, PAL.metal, w / 2 - 0.6, h + 0.2, z - 0.8, 6), box(0.9, 0.05, 0.05, PAL.metal, w / 2 - 0.6, h + 1.7, z - 0.8), box(0.6, 0.05, 0.05, PAL.metal, w / 2 - 0.6, h + 2.1, z - 0.8)); }
  flag(k, -w / 2 + 0.3, 0, 1.6, 3, PAL.red);
}

function fire(k: Kit, t: number) {
  const bays = t >= 3 ? 3 : t === 2 ? 2 : 1, w = 1.75 * bays + 1.2, d = 3.4, z = -0.8, h = t >= 3 ? 3.7 : 2.3, x0 = -0.5;
  k.add(box(w, h, d, 0xc7483a, x0, 0, z), box(w + 0.25, 0.22, d + 0.25, TRIM, x0, h, z), box(w + 0.06, 0.16, d + 0.06, TRIM, x0, 2.15, z));
  for (let i = 0; i < bays; i++) {
    const x = x0 - ((bays - 1) * 1.75) / 2 + i * 1.75;
    k.add(box(1.5, 1.85, 0.1, TRIM, x, 0, z + d / 2 + 0.02), box(1.3, 1.72, 0.12, i === 0 && t > 1 ? 0x2c2f33 : ENGINE, x, 0, z + d / 2 + 0.03));
    if (!(i === 0 && t > 1)) for (let q = 1; q < 5; q++) k.add(box(1.3, 0.04, 0.14, TRIM, x, q * 0.34, z + d / 2 + 0.03));
  }
  if (h > 3) windows(k, w - 0.3, 2.6, z - d / 2, z + d / 2, bays + 2, { h: 0.7 });
  sideWindows(k, d, 0.9, x0 - w / 2, x0 + w / 2, 2, 0.7);
  board(k, 'İTFAİYE', '#c8352b', 2, x0, h - (h > 3 ? 1.5 : 0.35) + 0.02, z + d / 2 + 0.1);
  if (t >= 2) { // hose tower
    const th = [0, 0, 4.4, 5.6, 6.8][t], tx = x0 + w / 2 + 0.4, wd = 1.2;
    k.add(box(wd, th, wd, 0xc7483a, tx, 0, z - 0.7), box(wd + 0.25, 0.16, wd + 0.25, TRIM, tx, th, z - 0.7), hip(wd + 0.25, 0.9, wd + 0.25, 0x6b7480, tx, th + 0.16, z - 0.7));
    for (let y = 1.2; y < th - 0.7; y += 1.5) for (const s of [-1, 1]) k.add(box(0.4, 0.8, 0.1, PAL.glass, tx, y, z - 0.7 + s * (wd / 2)), box(0.1, 0.8, 0.4, PAL.glass, tx + s * (wd / 2), y, z - 0.7));
  }
  beacon(k, x0 - w / 2 + 0.6, h + 0.22, z + 1.1, 0xff3b30, 0xffa02e);
  k.add(cyl(0.13, 0.17, 0.6, PAL.red, 2.9, 0, 2, 10), roundSphere(0.14, PAL.red, 2.9, 0.62, 2, 8), box(0.46, 0.12, 0.12, PAL.red, 2.9, 0.36, 2));
}

function school(k: Kit, t: number) {
  const w = [3.6, 4.6, 5.8, 5.8][t - 1], d = 2.6, fl = t >= 4 ? 3 : t >= 2 ? 2 : 1, h = fl * 1.55 + 0.25, z = -0.6;
  k.add(box(w, h, d, SCHOOL, 0, 0, z), box(w + 0.08, 0.4, d + 0.08, 0xc9703a, 0, 0, z), box(w + 0.25, 0.16, d + 0.25, TRIM, 0, h, z), hip(w + 0.6, 1, d + 0.6, 0xb8452f, 0, h + 0.16, z));
  for (let f = 0; f < fl; f++) windows(k, w - 0.2, 0.75 + f * 1.55, z - d / 2, z + d / 2, t >= 3 ? 7 : 5, { h: 0.75, wd: 0.52, skip: f ? [] : [t >= 3 ? 3 : 2] });
  sideWindows(k, d, 0.75, -w / 2, w / 2, 2, 0.75);
  door(k, 0, z + d / 2, 1, 0.85, 1.35, 0x3f7a5a); door(k, 0, z - d / 2, -1, 0.85, 1.35, 0x3f7a5a);
  board(k, 'OKUL', '#d9822b', 1.7, 0, 1.6, z + d / 2 + 0.12);
  const y = h + 0.9;
  k.add(box(0.8, 0.9, 0.8, TRIM, 0, y - 0.3, z), hip(1.2, 0.8, 1.2, 0xb8452f, 0, y + 0.6, z), cone(0.2, 0.32, PAL.gold, 0, y + 0.08, z + 0.42, 10));
  // playground: ball, slide, hopscotch
  k.add(roundSphere(0.16, PAL.orange, -1.3, 0.2, 1.9, 10));
  const slide = box(0.42, 0.06, 1.5, PAL.roofBlue, 0, 0, 0); slide.rotation.x = 0.62; slide.position.set(2.5, 0.62, 1.75);
  k.add(slide, box(0.46, 1.05, 0.4, PAL.red, 2.5, 0, 0.98)); 
  if (t >= 2) for (let i = 0; i < 5; i++) k.add(box(0.34, 0.03, 0.34, [PAL.pink, PAL.yellow, PAL.glass, PAL.leafLight, PAL.white][i], -2.6 + i * 0.4, 0.02, 1.4));
  flag(k, -2.8, 0, 2, 2.8, PAL.red);
}

function cross(k: Kit, x: number, y: number, z: number, s: number) {
  k.add(box(s * 1.35, s * 1.35, 0.08, PAL.white, x, y - s * 0.675, z), box(s, s * 0.32, 0.12, MED, x, y - s * 0.16, z + 0.02), box(s * 0.32, s, 0.12, MED, x, y - s / 2, z + 0.02));
}
function hospital(k: Kit, t: number) {
  const w = [4.6, 5.6, 7.2, 7.6][t - 1], d = 3.4, fl = [2, 2, 3, 4][t - 1], h = fl * 1.5 + 0.25, z = -0.9;
  k.add(box(w, h, d, 0xfafbfb, 0, 0, z), box(w + 0.06, 0.35, d + 0.06, 0x8fc7c9, 0, 0, z), box(w + 0.3, 0.2, d + 0.3, 0x8fc7c9, 0, h, z));
  for (let f = 0; f < fl; f++) { windows(k, w - 0.2, 0.7 + f * 1.5, z - d / 2, z + d / 2, t >= 3 ? 7 : 5, { h: 0.72, wd: 0.62, skip: f ? [] : t >= 3 ? [2, 3, 4] : [2] }); sideWindows(k, d, 0.7 + f * 1.5, -w / 2, w / 2, 3, 0.72, 0.6); }
  door(k, 0, z + d / 2, 1, 1.3, 1.3, 0x8fd0e8);
  k.add(box(2.6, 0.16, 1.7, MED, 0, 1.6, z + d / 2 + 0.75)); for (const s of [-1, 1]) k.add(cyl(0.07, 0.07, 1.6, PAL.metal, s * 1.15, 0, z + d / 2 + 1.4, 8));
  board(k, 'HASTANE', '#d8363a', 2.3, 0, 1.76, z + d / 2 + 1.5);
  cross(k, 0, h + 0.95, z + d / 2 - 0.3, 0.95); k.add(box(0.12, 0.5, 0.1, PAL.metalDark, 0, h + 0.15, z + d / 2 - 0.32));
  if (t >= 3) k.add(cyl(1.25, 1.25, 0.12, PAL.asphalt, -w / 2 + 1.7, h + 0.2, z, 24), cyl(1.02, 1.02, 0.13, PAL.white, -w / 2 + 1.7, h + 0.205, z, 24), cyl(0.92, 0.92, 0.14, PAL.asphalt, -w / 2 + 1.7, h + 0.21, z, 24), box(0.16, 0.05, 0.9, PAL.white, -w / 2 + 1.42, h + 0.34, z), box(0.16, 0.05, 0.9, PAL.white, -w / 2 + 1.98, h + 0.34, z), box(0.5, 0.05, 0.16, PAL.white, -w / 2 + 1.7, h + 0.34, z));
  for (const s of [-1, 1]) tree(k, s * 3.5, 2, 0.8, 4 + s);
}

const BUILD: Record<CityId, (k: Kit, tier: number, level: number) => void> = {
  city_hall: hall, city_homes: (k, _, l) => homes(k, l), city_bazaar: bazaar, city_mosque: mosque, city_police: police, city_fire: fire, city_school: school, city_hospital: hospital,
};
const ANCHOR: Record<CityId, number[]> = {
  city_hall: [4.2, 6.2, 7.6, 7.4], city_homes: [4, 5.2, 6.2, 6.8], city_bazaar: [3.6, 4.2, 4.4, 5.6], city_mosque: [6.4, 7.6, 8.6, 9.2], city_police: [3.4, 5, 5.4, 6.8], city_fire: [4, 5.2, 6.4, 7.6], city_school: [4.4, 6, 6, 7.6], city_hospital: [5.2, 5.2, 6.6, 8],
};

export function cityModel(id: CityId, tier: number, level: number): BuildingModel {
  const g = new THREE.Group(), k: Kit = { g, moves: [], add: (...o) => { g.add(...o); } };
  BUILD[id](k, tier, level);
  return { group: g, anchorY: ANCHOR[id][tier - 1], update: (t, dt) => { for (const m of k.moves) m(t, dt); } };
}

/** The empty plot: mown grass, young trees, and a board that says what the city is waiting for. */
export function cityPlot(id: CityId): THREE.Group {
  const def = CITY_MAP[id], [x0, z0, x1, z1] = def.footprint, g = new THREE.Group(), k: Kit = { g, moves: [], add: (...o) => { g.add(...o); } };
  const X0 = x0 + 0.4, X1 = x1 - 0.4, Z0 = z0 + 0.4, Z1 = z1 - 0.4, w = X1 - X0, d = Z1 - Z0;
  k.add(box(w + 0.3, 0.1, d + 0.3, 0xd8ceb6, x0 + (x1 - x0) / 2, 0, (Z0 + Z1) / 2), box(w, 0.13, d, 0x86bf57, (X0 + X1) / 2, 0, (Z0 + Z1) / 2));
  for (const x of [X0, X1]) for (const z of [Z0, Z1]) k.add(cyl(0.07, 0.09, 0.8, PAL.woodLight, x, 0, z, 6));
  for (const y of [0.35, 0.65]) { k.add(box(w, 0.06, 0.05, PAL.white, (X0 + X1) / 2, y, Z0)); for (const x of [X0, X1]) k.add(box(0.05, 0.06, d, PAL.white, x, y, (Z0 + Z1) / 2)); }
  for (const s of [-1, 1]) tree(k, (X0 + X1) / 2 + s * w * 0.36, Z0 + d * 0.32, 0.8, 3 + s);
  for (const s of [-1, 1]) k.add(cyl(0.06, 0.08, 1.2, PAL.woodDark, (X0 + X1) / 2 + s * 1.1, 0, Z1 - 0.5, 6));
  board(k, `${def.name.toLocaleUpperCase('tr')} ARSASI`, '#1f8f8a', 2.7, (X0 + X1) / 2, 0.75, Z1 - 0.5);
  return g;
}

// ----------------------------------------------------------------- vehicles --

export interface CrewVehicle { group: THREE.Group; wheels: THREE.Object3D[]; siren(t: number, on: boolean): void }
/** Fire engine, police car and ambulance; they look along +z like every vehicle. */
export function crewVehicle(kind: 'theft' | 'fire' | 'sick'): CrewVehicle {
  const g = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const len = { theft: 2.3, fire: 3.6, sick: 2.8 }[kind], f = len / 2;
  const lamp = (y: number, z: number, a: number, b: number) => {
    const on = [a, b].map((c, i) => box(0.3, 0.14, 0.2, mat(c, { emissive: c }), i ? 0.2 : -0.2, y + 0.04, z));
    g.add(box(0.86, 0.06, 0.26, PAL.black, 0, y, z), ...on);
    return on;
  };
  let lights: THREE.Mesh[];
  for (const s of [-1, 1]) g.add(box(0.2, 0.13, 0.05, 0xfff3c0, s * 0.42, 0.55, f), box(0.2, 0.12, 0.05, PAL.redDark, s * 0.42, 0.55, -f));
  if (kind === 'theft') {
    g.add(box(1.18, 0.42, len, PAL.white, 0, 0.3, 0), box(1.2, 0.2, len - 0.5, NAVY, 0, 0.42, 0), box(1.0, 0.42, 1.2, PAL.glass, 0, 0.72, -0.15), box(1.04, 0.08, 1.1, PAL.white, 0, 1.12, -0.15));
    lights = lamp(1.2, -0.1, 0x3b7dff, 0xff3b30);
  } else if (kind === 'sick') {
    g.add(box(1.26, 1.15, 1.8, PAL.white, 0, 0.34, -0.45), box(1.28, 0.22, 1.82, MED, 0, 0.75, -0.45), box(1.2, 0.6, 0.85, PAL.white, 0, 0.34, 0.92), box(1.1, 0.45, 0.6, PAL.glass, 0, 0.92, 0.72), box(1.16, 0.07, 0.62, PAL.white, 0, 1.37, 0.7));
    for (const s of [-1, 1]) g.add(box(0.04, 0.42, 0.15, MED, s * 0.64, 1.02, -0.45), box(0.04, 0.15, 0.42, MED, s * 0.64, 1.155, -0.45));
    lights = lamp(1.5, 0.2, 0x3b7dff, 0xff3b30);
  } else {
    g.add(box(1.3, 0.95, 2.3, ENGINE, 0, 0.36, -0.62), box(1.32, 0.14, 2.32, PAL.white, 0, 0.72, -0.62), box(1.28, 1.05, 1.05, ENGINE, 0, 0.36, 1.2), box(1.18, 0.42, 0.75, PAL.glass, 0, 0.95, 1.4), box(1.3, 0.08, 1.07, PAL.white, 0, 1.41, 1.2));
    for (const s of [-1, 1]) { g.add(box(0.06, 0.06, 3, PAL.metal, s * 0.22, 1.5, -0.35), box(0.02, 0.4, 0.5, PAL.metal, s * 0.66, 0.9, -1.1), box(0.02, 0.4, 0.5, PAL.metal, s * 0.66, 0.9, -0.3)); }
    for (let i = 0; i < 9; i++) g.add(box(0.44, 0.05, 0.05, PAL.metal, 0, 1.5, -1.75 + i * 0.35));
    lights = lamp(1.5, 1.35, 0xff3b30, 0x3b7dff);
  }
  for (const s of [-1, 1]) for (const z of kind === 'fire' ? [f - 0.6, -f + 0.5, -f + 1.15] : [f - 0.5, -f + 0.5]) {
    const tyre = cyl(0.3, 0.3, 0.2, PAL.black, 0, -0.1, 0, 14), hub = cyl(0.15, 0.15, 0.22, PAL.metal, 0, -0.11, 0, 8), axle = group(tyre, hub);
    axle.rotation.z = Math.PI / 2;
    const w = group(axle); w.position.set(s * 0.56, 0.3, z);
    g.add(w); wheels.push(w);
  }
  return { group: g, wheels, siren: (t, on) => lights.forEach((l, i) => { const lit = on && Math.floor(t * 5) % 2 === i; l.scale.set(1, lit ? 1.7 : 0.8, 1); }) };
}
