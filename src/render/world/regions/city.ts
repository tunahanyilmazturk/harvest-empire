import * as THREE from 'three';
import { cypressGeometry, crownGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, group, roundSphere } from '../../geom';
import { hip } from '../../models/city';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { CITY_GRID, ROADS, nearestFootprint, type P } from '../roads';
import { nearestLot } from '../lots';
import { CITY_BLOCKS, CITY_HAL, WALKER_BLOCKS } from '../cityPlan';
import { signTexture } from '../village';
import { addAll, byQuality, instanced, placed, rng, stand, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Çınarkent (v0.62), the main city in the middle of the map. The eight civic
 * buildings the player raises stand in `CityView`; this is the city round
 * them: apartment blocks and towers (tall ones at the back, so nothing hides
 * the civic buildings), shops along the boulevard, the wholesale market the
 * trucks unload at, a square with the city's plane tree, traffic and people.
 */

const G = CITY_GRID;
const WALLS = [0xf3e3c3, 0xe9c9a0, 0xf0d9d0, 0xd9e2e4, 0xf7f1e4, 0xe3b48f, 0xcfdcc4, 0xf2cf8a];
const ROOFS = [0xc4593a, 0xb04a36, 0x8a6a55, 0x5f7f8e];
const FLOOR_H = 1.5;

/** The trucks' lay-by before the wholesale market: no lamp posts there. */
export const inYard = (x: number, z: number) => x > CITY_HAL[0] - 3 && x < CITY_HAL[2] + 4 && z > CITY_HAL[3] - 1 && z < G.market - 0.5;
/** Anything the city has at a point (blocks, wholesale market), for planting round it. */
const inBlock = (x: number, z: number, m: number) => CITY_BLOCKS.some((b) => Math.abs(x - b.x) < b.w / 2 + m && Math.abs(z - b.z) < b.d / 2 + m)
  || (x > CITY_HAL[0] - m && x < CITY_HAL[2] + m && z > CITY_HAL[1] - m && z < CITY_HAL[3] + m + 2.4);

export function buildCity(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(6201);
  const lit: THREE.Matrix4[] = [], dark: THREE.Matrix4[] = [], slabs: THREE.Matrix4[] = [];
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  /** One pane on a wall; two in three have someone home at night. */
  const pane = (x: number, y: number, z: number, rot: number, w: number, h: number) => (r() < 0.66 ? lit : dark).push(placed(x, y, z, rot, w, h, 1));

  for (const b of CITY_BLOCKS) {
    const { x, z, w, d } = b, h = b.floors * FLOOR_H + 0.5, wall = b.wall ?? pick(WALLS), o = new THREE.Group();
    o.add(box(w + 1, 0.14, d + 1, 0xcfc8b8), box(w, h, d, wall), box(w + 0.1, 0.5, d + 0.1, 0xa99a86), box(w + 0.3, 0.18, d + 0.3, 0xfaf4e4, 0, h, 0));
    const cols = Math.max(2, Math.round(w / 1.5)), side = Math.max(2, Math.round(d / 1.6));
    for (let f = b.shop ? 1 : 0; f < b.floors; f++) {
      const y = 0.95 + f * FLOOR_H + 0.35;
      for (let i = 0; i < cols; i++) { const u = (i + 0.5) / cols * w - w / 2; for (const s of [1, -1]) pane(x + u, y, z + s * (d / 2 + 0.03), s > 0 ? 0 : Math.PI, 0.62, 0.82); }
      for (let i = 0; i < side; i++) { const u = (i + 0.5) / side * d - d / 2; for (const s of [1, -1]) pane(x + s * (w / 2 + 0.03), y, z + u, s * Math.PI / 2, 0.62, 0.82); }
      if (f && b.floors > 2 && f % 2) for (const s of [1, -1]) slabs.push(placed(x, y - 0.55, z + s * (d / 2 + 0.3), 0, w * 0.62, 1, 0.6));
    }
    if (b.shop) for (const s of [1, -1]) {
      const awning = box(w - 0.4, 0.08, 0.9, pick([0xd2483a, 0x2f86c9, 0x3f9a5a, 0xe0a030]), 0, 1.75, s * (d / 2 + 0.4));
      awning.rotation.x = s * 0.25;
      o.add(awning);
      for (let i = 0; i < 3; i++) lit.push(placed(x + (i - 1) * w / 3.2, 0.95, z + s * (d / 2 + 0.03), s > 0 ? 0 : Math.PI, w / 4, 1.1, 1));
    } else o.add(box(0.9, 1.5, 0.12, 0x5e4632, 0, 0.1, d / 2 + 0.02), box(1.4, 0.1, 0.6, 0xfaf4e4, 0, 1.65, d / 2 + 0.25));
    if (b.top === 'hip') o.add(hip(w + 0.7, 1.5, d + 0.7, pick(ROOFS), 0, h + 0.18, 0), box(0.45, 1.1, 0.45, 0xa65a44, w * 0.2, h + 0.7, -d * 0.12));
    else {
      o.add(box(w + 0.2, 0.4, 0.16, wall, 0, h + 0.18, d / 2), box(w + 0.2, 0.4, 0.16, wall, 0, h + 0.18, -d / 2), box(0.16, 0.4, d, wall, w / 2, h + 0.18, 0), box(0.16, 0.4, d, wall, -w / 2, h + 0.18, 0));
      if (b.top === 'garden') { o.add(box(w - 1.4, 0.2, d - 1.6, 0x7dbb52, 0, h + 0.18, 0)); for (let i = 0; i < 4; i++) o.add(roundSphere(0.45, i % 2 ? PAL.leaf : PAL.leafLight, (i - 1.5) * w * 0.2, h + 0.7, (i % 2 - 0.5) * d * 0.35, 8)); }
      else o.add(cyl(0.7, 0.7, 1, 0x9fb3bd, -w * 0.22, h + 0.55, -d * 0.18, 12), cone(0.78, 0.35, 0x7f929c, -w * 0.22, h + 1.55, -d * 0.18, 12), box(1.3, 0.8, 1.1, 0xe8e0d0, w * 0.2, h + 0.18, 0), box(0.7, 0.5, 0.5, 0xb9c2c4, w * 0.05, h + 0.18, d * 0.25));
      if (b.top === 'crown') o.add(box(w * 0.6, 1.8, d * 0.6, wall, 0, h + 0.18, 0), cone(w * 0.36, 2.2, 0x1f8f8a, 0, h + 1.98, 0, 4), cyl(0.06, 0.08, 2.6, PAL.metal, 0, h + 4.1, 0, 6));
    }
    stand(g, o, x, z);
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  addAll(g, instanced(quad, mat(PAL.glass), lit, false), instanced(quad, mat(0x7fa9bd), dark, false), instanced(new THREE.BoxGeometry(1, 0.12, 1), mat(0xe8dfcd), slabs));

  g.add(wholesale(), gateway());
  const square = plaza(g);

  // ---- plane trees along the streets, and gardens where the blocks leave room
  const spots: [number, number, number][] = [], cyp: THREE.Matrix4[] = [], [x0, z0, x1, z1] = ctx.region.rect;
  const free = (x: number, z: number, gap: number, road: number) => x > x0 + 2 && x < x1 - 2 && z > z0 + 2 && z < z1 - 2 && ctx.roadClearance(x, z) > road && !inBlock(x, z, gap)
    && nearestFootprint(x, z).d > gap + 0.6 && nearestLot(x, z) > gap - 0.6 && !square(x, z) && Math.hypot(x + 65, z - 16.6) > 4 && Math.hypot(x + 66, z + 12) > 5 && spots.every(([a, b]) => Math.hypot(a - x, b - z) > 3.6);
  for (const road of ROADS) for (let i = 1; i < road.pts.length; i++) {
    const [a, b] = [road.pts[i - 1], road.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 2; d < len; d += 4) for (const s of [1, -1]) {
      const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len, off = road.w / 2 + 1.75, x = a[0] + tx * d - tz * s * off, z = a[1] + tz * d + tx * s * off;
      if (free(x, z, 1.1, 1.05)) spots.push([x, z, 0]);
    }
  }
  const want = spots.length + byQuality(q, [30, 60, 90]);
  for (let n = 0; n < 2500 && spots.length < want; n++) { const x = x0 + r() * (x1 - x0), z = z0 + r() * (z1 - z0); if (free(x, z, 1.4, 2.2)) spots.push([x, z, 0]); }
  spots.forEach(([x, z], i) => { if (i % 9 === 8) cyp.push(placed(x, 0, z, r() * 6, 0.62 + r() * 0.15)); });
  const crown = crownGeometry(1.25, 1.05, 7); crown.translate(0, 2.5, 0);
  const trees = spots.filter((_, i) => i % 9 !== 8).map(([x, z]) => placed(x, -0.05, z, r() * 6, 0.8 + r() * 0.35));
  addAll(g, instanced(trunkGeometry(0.13, 0.2, 1.9, 2, 0.6), mat(PAL.trunk), trees, false),
    instanced(crown, makeSwayMaterial(PAL.leaf, 0.04, false, 'tree'), trees.filter((_, i) => i % 3)), instanced(crown, makeSwayMaterial(PAL.leafLight, 0.04, false, 'tree'), trees.filter((_, i) => !(i % 3))),
    instanced(cypressGeometry(0.8, 5.4, 0.3), makeSwayMaterial(0x3f7d42, 0.03), cyp));

  const traffic = ambientCars(g, byQuality(q, [6, 9, 12])), crowd = pedestrians(g, byQuality(q, [16, 30, 44]), r);
  return { group: g, update: (t, dt) => { traffic(dt); crowd(t); } };
}

const signs = new Map<string, THREE.MeshLambertMaterial>();
function nameBoard(name: string, color: string, w: number, x: number, y: number, z: number, rot = 0): THREE.Group {
  if (!signs.has(name)) signs.set(name, new THREE.MeshLambertMaterial({ map: signTexture(name, color) }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), signs.get(name)!), o = group(box(w + 0.16, w / 4 + 0.16, 0.12, PAL.woodDark, 0, -w / 8 - 0.08, 0), face);
  face.position.z = 0.08;
  o.position.set(x, y, z); o.rotation.y = rot;
  return o;
}

/** Şehir Hali: a long hall with a saw-tooth roof; the farm's trucks unload at its doors. */
function wholesale(): THREE.Group {
  const [x0, z0, x1, z1] = CITY_HAL, w = x1 - x0, d = z1 - z0 - 1.2, o = new THREE.Group(), front = d / 2;
  o.add(box(w, 3.4, d, 0xf0e2c4), box(w + 0.1, 0.7, d + 0.1, 0x2f7f7a), box(w + 0.4, 0.2, d + 0.4, 0xfaf4e4, 0, 3.4, 0), box(w, 0.5, 1.2, 0xb9b0a0, 0, 0, front + 0.6));
  for (let i = 0; i < 4; i++) o.add(gableRoof(w / 4 - 0.1, 1.3, d + 0.2, i % 2 ? 0x2f8f8a : 0x3aa39d, (i - 1.5) * w / 4, 3.6, 0, 0.05));
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 2.6;
    o.add(box(1.8, 2, 0.1, 0x8a969a, x, 0.5, front + 0.02), box(2, 0.12, 0.9, i % 2 ? 0xfaf4e4 : 0xd2483a, x, 2.65, front + 0.45));
    for (let k = 0; k < 2; k++) o.add(box(0.6, 0.45, 0.6, 0xb98a55, x + 1.3, 0.5 + k * 0.46, front + 0.5), roundSphere(0.2, [0xd9534f, 0xf0ad4e, 0x5cb85c][(i + k) % 3], x + 1.3, 0.98 + k * 0.46, front + 0.5, 7));
  }
  o.add(nameBoard('ŞEHİR HALİ', '#1f8f8a', 5, 0, 3.4, front + 0.2));
  o.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2 - 0.6);
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

/** The arch over the boulevard where the road from the village comes in. */
function gateway(): THREE.Group {
  const o = new THREE.Group(), z = G.boulevard;
  for (const s of [-1, 1]) o.add(box(1, 5, 1, 0xefe2c4, 0, 0, s * 3.1), box(1.3, 0.4, 1.3, 0xc9b88f, 0, 0, s * 3.1), box(1.25, 0.3, 1.25, 0xfaf4e4, 0, 5, s * 3.1), cone(0.75, 0.9, 0xc4593a, 0, 5.3, s * 3.1, 4));
  o.add(box(0.7, 0.9, 5.4, 0xefe2c4, 0, 4.2, 0), nameBoard('ÇINARKENT', '#1f8f8a', 4.6, 0.42, 4.7, 0, Math.PI / 2), nameBoard('ÇINARKENT', '#1f8f8a', 4.6, -0.42, 4.7, 0, -Math.PI / 2));
  o.position.set(-62.6, 0, z);
  o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.castShadow = true; });
  return o;
}

const PLAZA = { x: -103, z: 19.4, hx: 8.6, hz: 4.2 };
/** The square before the hospital: paving, a fountain, and the old plane tree the city is named after. */
function plaza(g: THREE.Group): (x: number, z: number) => boolean {
  const o = new THREE.Group(), { hx, hz } = PLAZA;
  o.add(box(hx * 2, 0.12, hz * 2, 0xe6dcc4), box(hx * 2 + 0.4, 0.08, hz * 2 + 0.4, 0xb8ad96));
  for (let i = -3; i <= 3; i++) o.add(box(0.12, 0.02, hz * 2, 0xcdbf9f, i * 2.4, 0.12, 0));
  // fountain
  o.add(cyl(1.9, 2, 0.5, 0xf7f0df, -4.6, 0.12, 0, 20), cyl(1.65, 1.65, 0.08, 0x57bfe0, -4.6, 0.56, 0, 20), cyl(0.25, 0.35, 1.2, 0xf7f0df, -4.6, 0.5, 0, 10), cyl(0.85, 0.3, 0.25, 0xf7f0df, -4.6, 1.6, 0, 14), roundSphere(0.3, 0xbfe9f7, -4.6, 1.95, 0, 8));
  // the plane tree in its ring of benches
  const trunk = cyl(0.42, 0.75, 3.4, 0x9a8466, 4.6, 0.1, 0, 9), leaf = makeSwayMaterial(0x6bb04a, 0.03, false, 'tree');
  o.add(trunk, cyl(1.5, 1.6, 0.45, 0xb8ad96, 4.6, 0.1, 0, 16));
  for (const [x, y, z, s] of [[0, 5.2, 0, 2.3], [1.7, 4.4, 0.5, 1.6], [-1.6, 4.5, -0.4, 1.7], [0.2, 4.3, 1.5, 1.5], [0, 4.5, -1.5, 1.6]]) {
    const c = new THREE.Mesh(crownGeometry(s, 0.85, Math.round(s * 10)), leaf); c.position.set(4.6 + x, y, z); o.add(c);
  }
  for (const [x, z] of [[-1, 2.6], [-1, -2.6], [-7.6, 2.6], [-7.6, -2.6], [7.6, 2.8], [7.6, -2.8]]) o.add(box(1.5, 0.1, 0.45, PAL.wood, x, 0.5, z), box(1.5, 0.45, 0.08, PAL.wood, x, 0.55, z - 0.2), box(0.1, 0.4, 0.4, PAL.metalDark, x - 0.6, 0.12, z), box(0.1, 0.4, 0.4, PAL.metalDark, x + 0.6, 0.12, z));
  for (const s of [-1, 1]) for (const x of [-8, 0, 8]) { const bulb = roundSphere(0.24, PAL.yellow, x, 2.7, s * 3.7, 8); bulb.material = mat(PAL.yellow, { emissive: 0x806010 }); o.add(cyl(0.06, 0.1, 2.6, 0x3f5a52, x, 0.1, s * 3.7, 6), bulb); }
  stand(g, o, PLAZA.x, PLAZA.z);
  return (x, z) => Math.abs(x - PLAZA.x) < hx + 1 && Math.abs(z - PLAZA.z) < hz + 1;
}

// ------------------------------------------------------------------ traffic --

/** Emergency vehicles on their way: the city's own cars pull over for them (set by CityView). */
export const siren: { at: THREE.Vector3 | null } = { at: null };

const loopCurve = (pts: P[]) => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); c.arcLengthDivisions = 600; return c; };
/** Round the northern blocks: streets the farm's trucks do not use. */
const RING: P[] = (() => {
  const { west: w, east: e, north: n, bazaar: b } = G, c = 2.6;
  return [[w, b - 6], [w, (n + b) / 2], [w, n + 6], [w, n + c], [w + c, n], [w + 7, n], [G.avenue, n], [e - 7, n], [e - c, n], [e, n + c], [e, n + 6], [e, (n + b) / 2], [e, b - 6], [e, b - c], [e - c, b], [e - 7, b], [G.avenue, b], [w + 7, b], [w + c, b], [w, b - c]] as P[];
})();

function ambientCars(g: THREE.Group, count: number): (dt: number) => void {
  const curve = loopCurve(RING), L = curve.getLength(), colors = [0xd2483a, 0x2f86c9, 0xf2c23e, 0xf7f3ea, 0x3f9a5a, 0x7a5aa8];
  const cars = Array.from({ length: count }, (_, i) => {
    const c = colors[i % colors.length], taxi = i % 6 === 2, o = group(box(1, 0.42, 2.1, c, 0, 0.26, 0), box(0.88, 0.4, 1.15, 0x9fd0e0, 0, 0.66, -0.12), box(0.92, 0.08, 1.05, c, 0, 1.04, -0.12), box(0.8, 0.12, 0.05, 0xfff3c0, 0, 0.45, 1.05), box(0.8, 0.12, 0.05, 0xa02a20, 0, 0.45, -1.05));
    if (taxi) o.add(box(0.4, 0.16, 0.2, 0x2b2420, 0, 1.12, -0.12));
    for (const x of [-0.5, 0.5]) for (const z of [-0.65, 0.65]) { const w = cyl(0.23, 0.23, 0.16, 0x2b2622, 0, -0.08, 0, 10), a = group(w); a.rotation.z = Math.PI / 2; a.position.set(x, 0.23, z); o.add(a); }
    o.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = true; });
    g.add(o);
    return { o, dir: i % 2 ? 1 : -1, s: (i / count) * L + (i % 2) * 5, v: 0, off: 0.62 };
  });
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  return (dt) => {
    for (const c of cars) {
      const near = !!siren.at && Math.hypot(siren.at.x - c.o.position.x, siren.at.z - c.o.position.z) < 9;
      // the gap ahead decides the speed, so nobody runs into a car that pulled over
      let gap = 99;
      for (const o of cars) if (o !== c && o.dir === c.dir) { const a = (((o.s - c.s) * c.dir) % L + L) % L; if (a > 0) gap = Math.min(gap, a); }
      const want = near ? 0 : 3.4 * Math.min(1, Math.max(0, (gap - 3.4) / 3));
      c.v += (want - c.v) * Math.min(1, dt * 2.5);
      c.off += ((near ? 1.05 : 0.62) - c.off) * Math.min(1, dt * 3);
      c.s = (c.s + c.v * c.dir * dt + L) % L;
      const u = c.s / L;
      curve.getPointAt(u, p); curve.getTangentAt(u, d).multiplyScalar(c.dir);
      c.o.position.set(p.x - d.z * c.off, 0.06, p.z + d.x * c.off);
      c.o.rotation.y = Math.atan2(d.x, d.z);
    }
  };
}

/** Townspeople strolling round the blocks; they keep to the pavement and never cross a street. */
function pedestrians(g: THREE.Group, count: number, r: () => number): (t: number) => void {
  const curves = WALKER_BLOCKS.map((b) => loopCurve(b)), lens = curves.map((c) => c.getLength());
  const body = new THREE.CapsuleGeometry(0.17, 0.42, 3, 8); body.translate(0, 0.62, 0);
  const legs = new THREE.CylinderGeometry(0.13, 0.11, 0.42, 6); legs.translate(0, 0.21, 0);
  const head = new THREE.SphereGeometry(0.16, 10, 8); head.translate(0, 1.18, 0);
  const make = (geo: THREE.BufferGeometry, cast: boolean) => { const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), count); m.castShadow = cast; m.frustumCulled = false; m.raycast = () => {}; g.add(m); return m; };
  const parts = [make(body, true), make(legs, false), make(head, false)], c = new THREE.Color();
  const shirts = [0xd2483a, 0x2f86c9, 0xf2c23e, 0x3f9a5a, 0xf7f3ea, 0x7a5aa8, 0xe58aa0], skins = [0xf0c8a0, 0xd9a57c, 0xb97f58];
  const who = Array.from({ length: count }, (_, i) => {
    parts[0].setColorAt(i, c.set(shirts[i % shirts.length])); parts[1].setColorAt(i, c.set(i % 2 ? 0x4a5568 : 0x6b4f3a)); parts[2].setColorAt(i, c.set(skins[i % 3]));
    const k = i % curves.length;
    return { k, at: r(), dir: Math.floor(i / curves.length) % 2 ? 1 : -1, v: 0.55 + (i % 3) * 0.05, h: 0.9 + r() * 0.2 };
  });
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), d = new THREE.Vector3();
  return (t) => {
    who.forEach((w, i) => {
      const u = ((w.at + (w.dir * w.v * t) / lens[w.k]) % 1 + 1) % 1;
      curves[w.k].getPointAt(u, p); curves[w.k].getTangentAt(u, d).multiplyScalar(w.dir);
      m.copy(placed(p.x - d.z * 0.12, 0.05 + Math.abs(Math.sin(t * 5 + i)) * 0.05, p.z + d.x * 0.12, Math.atan2(d.x, d.z), w.h));
      for (const part of parts) part.setMatrixAt(i, m);
    });
    for (const part of parts) part.instanceMatrix.needsUpdate = true;
  };
}
