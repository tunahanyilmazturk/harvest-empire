import * as THREE from 'three';
import { crownGeometry, cypressGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, group, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, stillWater } from '../../water';
import { BOSPHORUS, EUROPE_ROAD, ISLES, straitAt, straitEdge, straitOf, terrainHeight } from '../terrain';
import { konak, mosque } from './landmarks';
import { addAll, byQuality, drapedStrip, instanced, lantern, placed, plant, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

const Y = -0.45;
/** Heading of a model that looks along the strait (+s, at the camera) or across it (+t). */
const SOUTH = Math.PI / 4, ACROSS = Math.PI * 0.75;
const ASPHALT = 0x4c505a, STEEL = 0xdfe3e6;

/** Height of the bridge deck `t` metres from the middle of the strait. */
const deckY = (t: number) => BOSPHORUS.land + 0.12 + 1.15 * (1 - (t / BOSPHORUS.half) ** 2);
const TOWER_T = 9.4, TOWER_TOP = 17.5, SAG = 7.6;
/** Height of the main cables: a parabola between the towers, straight down to the anchors outside them. */
const cableY = (t: number) => { const a = Math.abs(t); return a <= TOWER_T ? SAG + (TOWER_TOP - 0.4 - SAG) * (t / TOWER_T) ** 2 : THREE.MathUtils.lerp(TOWER_TOP - 0.4, BOSPHORUS.land + 0.5, (a - TOWER_T) / 8); };

/** The Boğaz bridge, built along x and turned across the strait: slender towers, hung deck, lamps on its cables. */
function bridge(q: number): THREE.Group {
  const g = new THREE.Group(), B = BOSPHORUS.half, n = 26, light = mat(0xff5a72, { emissive: 0xc01838 }), warm = mat(PAL.yellow, { emissive: 0x806010 });
  for (let i = 0; i < n; i++) {
    const a = -B + (i / n) * 2 * B, b = a + (2 * B) / n, len = Math.hypot(b - a, deckY(b) - deckY(a)) + 0.03, tilt = Math.atan2(deckY(b) - deckY(a), b - a);
    const o = group(box(len, 0.16, 4.3, ASPHALT, 0, -0.16, 0), box(len, 0.42, 5, 0xb7bdc4, 0, -0.58, 0), box(len, 0.12, 0.34, 0xe9e4d6, 0, 0, 2.3), box(len, 0.12, 0.34, 0xe9e4d6, 0, 0, -2.3), box(len, 0.07, 0.07, STEEL, 0, 0.72, 2.44), box(len, 0.07, 0.07, STEEL, 0, 0.72, -2.44));
    if (i % 2) o.add(box(len * 0.8, 0.02, 0.1, PAL.white, 0, 0.005, 0));
    for (const s of [-1, 1]) o.add(box(0.06, 0.7, 0.06, STEEL, 0, 0.05, s * 2.44));
    o.position.set((a + b) / 2, (deckY(a) + deckY(b)) / 2, 0); o.rotation.z = tilt; g.add(o);
  }
  for (const t of [-TOWER_T, TOWER_T]) {
    for (const s of [-1, 1]) g.add(box(0.85, TOWER_TOP + 3, 0.62, STEEL, t, -3, s * 2.75), box(1.05, 0.35, 0.82, 0xc8ced4, t, TOWER_TOP - 0.1, s * 2.75), roundSphere(0.2, light, t, TOWER_TOP + 0.5, s * 2.75, 6));
    for (const y of [4.7, 11, 16]) g.add(box(0.6, 0.6, 5.2, STEEL, t, y, 0));
    g.add(box(3, 1.7, 8.4, PAL.stone, t, -2.4, 0));
  }
  // main cables, hangers and the string of lights along them
  const span = TOWER_T + 8, segs = 34;
  for (const s of [-1, 1]) {
    for (let i = 0; i < segs; i++) {
      const a = -span + (i / segs) * 2 * span, b = a + (2 * span) / segs, dy = cableY(b) - cableY(a), len = Math.hypot(b - a, dy) + 0.04;
      const c = box(len, 0.17, 0.17, 0xcfd5da, 0, 0, 0); c.position.set((a + b) / 2, (cableY(a) + cableY(b)) / 2, s * 2.75); c.rotation.z = Math.atan2(dy, b - a); g.add(c);
      if (q > 0 || i % 2) g.add(roundSphere(0.13, light, a, cableY(a) + 0.16, s * 2.75, 5));
    }
    for (let t = -TOWER_T + 0.94; t < TOWER_T - 0.5; t += 0.94) { const y = deckY(t); g.add(box(0.05, cableY(t) - y, 0.05, 0xd8dde1, t, y, s * 2.6)); }
    for (const t of [-B + 1, B - 1, -4.5, 0, 4.5]) g.add(cyl(0.05, 0.06, 1.9, 0x6f7a80, t, deckY(t), s * 2.2, 5), box(0.12, 0.1, 0.6, 0x6f7a80, t, deckY(t) + 1.9, s * 2), roundSphere(0.15, warm, t, deckY(t) + 1.85, s * 1.75, 6));
  }
  return g;
}

/** Galata: a round tower of rough stone under a tall blue-grey cone. */
function galata(): THREE.Group {
  const S = 0xd2bf9c, S2 = 0xb7a27d;
  const g = group(cyl(2.6, 2.9, 0.7, S2, 0, -0.4, 0, 20), cyl(2.15, 2.35, 8, S, 0, 0.2, 0, 20), cyl(2.5, 2.2, 0.5, S2, 0, 8.1, 0, 20), cyl(2.5, 2.5, 0.24, 0xe6d8ba, 0, 8.6, 0, 20), cyl(1.9, 1.95, 2.3, S, 0, 8.8, 0, 20), cyl(2.15, 2, 0.3, S2, 0, 11, 0, 20), cone(2.25, 5.2, 0x5b7488, 0, 11.3, 0, 20), cyl(0.06, 0.06, 1.1, PAL.gold, 0, 16.3, 0, 5), panel(0.9, 1.6, PAL.woodDark, 0, 0.1, 2.33));
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; g.add(box(0.05, 0.5, 0.05, PAL.metalDark, Math.sin(a) * 2.42, 8.84, Math.cos(a) * 2.42), panel(0.44, 1.1, PAL.glass, Math.sin(a) * 1.95, 9.3, Math.cos(a) * 1.95, a)); }
  for (const y of [3, 5.4]) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + y; g.add(panel(0.4, 0.9, PAL.glass, Math.sin(a) * 2.27, y, Math.cos(a) * 2.27, a)); }
  const rail = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.05, 5, 24), mat(PAL.yellow, { emissive: 0x806010 })); rail.rotation.x = Math.PI / 2; rail.position.y = 9.36; g.add(rail);
  return g;
}

/** Kız Kulesi on its rock in the middle of the water. */
function maidensTower(): THREE.Group {
  const W = 0xfaf4e4, L = 0x7d8f9c;
  const g = group(cyl(3.3, 3.8, 1.7, PAL.stone, 0, -1.3, 0, 12), cyl(3.4, 3.4, 0.16, 0xe6dcc6, 0, 0.35, 0, 12), box(4, 1.7, 2.8, W, 0.3, 0.5, 0), gableRoof(4, 0.9, 2.8, 0xb7583c, 0.3, 2.2, 0, 0.2), box(1.9, 5, 1.9, W, -1.1, 0.5, 0), box(2.3, 0.2, 2.3, 0xe6dcc6, -1.1, 5.4, 0), box(1.35, 1.3, 1.35, W, -1.1, 5.6, 0), cone(1.25, 1.5, L, -1.1, 6.9, 0, 8), cyl(0.05, 0.05, 2, PAL.metalDark, -1.1, 8.2, 0, 5), box(0.75, 0.45, 0.03, PAL.red, -0.72, 9.6, 0));
  for (const y of [2.6, 4.2]) for (const r of [0, 1, 2, 3]) g.add(panel(0.45, 0.75, PAL.glass, -1.1 + Math.sin(r * Math.PI / 2) * 0.98, y, Math.cos(r * Math.PI / 2) * 0.98, r * Math.PI / 2));
  for (const x of [0.5, 1.5]) for (const s of [-1, 1]) g.add(panel(0.5, 0.75, PAL.glass, x, 0.9, s * 1.43, s < 0 ? Math.PI : 0));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.add(roundSphere(0.11, mat(PAL.yellow, { emissive: 0x806010 }), Math.sin(a) * 3.2, 0.62, Math.cos(a) * 3.2, 5)); }
  return g;
}

/** A Şehir Hatları ferry: white decks over a dark hull and one yellow funnel. */
function ferry(): THREE.Group {
  const hull = new THREE.CylinderGeometry(1, 0.82, 1, 12), p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) { p.setX(i, p.getX(i) * 1.25); p.setZ(i, Math.sign(p.getZ(i)) * Math.abs(p.getZ(i)) ** 1.25 * 3.9); }
  hull.computeVertexNormals();
  const h = new THREE.Mesh(hull, mat(0x24384c)); h.position.y = 0.05;
  const g = group(h, box(2.3, 0.14, 6.6, 0xb5472f, 0, 0.5, 0), box(2, 0.9, 5.2, PAL.white, 0, 0.62, 0), box(2.35, 0.12, 5.9, PAL.white, 0, 1.52, 0), box(1.7, 0.8, 3.4, PAL.white, 0, 1.62, 0.2), box(2, 0.1, 3.9, PAL.white, 0, 2.42, 0.2), box(1.3, 0.62, 0.9, PAL.white, 0, 2.5, 1.5), cyl(0.42, 0.46, 1.3, PAL.yellow, 0, 2.5, -0.4, 12), cyl(0.44, 0.44, 0.24, PAL.black, 0, 3.7, -0.4, 12));
  for (const s of [-1, 1]) { g.add(box(0.05, 0.42, 4.6, PAL.glass, s * 1.02, 0.88, 0), box(0.05, 0.4, 3, PAL.glass, s * 0.87, 1.84, 0.2)); for (const z of [-2.5, -1.2, 1.2, 2.5]) g.add(box(0.07, 0.8, 0.07, PAL.white, s * 1.1, 0.66, z)); }
  g.add(box(1, 0.3, 0.05, PAL.glass, 0, 2.72, 1.97));
  g.traverse((o) => { o.castShadow = true; });
  return g;
}

/** Houses of the hills, one geometry each: walls, tiled roof, windows on every side. */
function houseParts() {
  const win: THREE.BufferGeometry[] = [], w = 3.2, d = 3;
  for (const r of [0, 1, 2, 3]) for (const u of [-0.8, 0.8]) for (const y of [0.55, 1.85]) {
    const p = new THREE.PlaneGeometry(0.62, 0.82), a = r * Math.PI / 2; p.translate(u, y + 0.41, (r % 2 ? w : d) / 2 + 0.02); p.rotateY(a); win.push(p);
  }
  const wall = new THREE.BoxGeometry(w, 4.6, d); wall.translate(0, 0.8, 0);
  const roof = new THREE.ConeGeometry(1, 1.15, 4); roof.rotateY(Math.PI / 4); roof.scale((w + 0.6) * Math.SQRT1_2, 1, (d + 0.6) * Math.SQRT1_2); roof.translate(0, 3.67, 0);
  return { wall, roof, win: merge(win) };
}
function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const g of list) { const b = pos.length / 3; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); idx.push(...Array.from(g.index!.array, (i) => i + b)); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
  return out;
}

/** İstanbul (v0.63): the Boğaz with its bridge, Asia on the right and Europe on the left, ferries and seagulls between. */
export function buildIstanbul(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(911), at = straitAt;
  const wakes = [new THREE.Vector3(0, 0, 2.6), new THREE.Vector3(0, 0, 2.6)], [kx, kz] = at(19, 3.4);
  g.add(stillWater({ x: ISLES.x, z: ISLES.z, rx: ISLES.rx, rz: ISLES.rz }, Y, { tones: WATER_TONES.sea, deep: 9, heightAt: terrainHeight, obstacles: [...wakes, new THREE.Vector3(kx, kz, 3.6)], islands: true }));

  // ---- the bridge, and the road on from it into Europe
  const span = bridge(q), [bx, bz] = at(BOSPHORUS.s, 0);
  span.position.set(bx, 0, bz); span.rotation.y = Math.PI / 4; // local +x lies across the strait, towards Asia
  span.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.add(span);
  const st = (list: [number, number][]) => list.map(([s, t]) => at(s, t));
  const europe = st(EUROPE_ROAD as [number, number][]), tram = st([[-10, -20.6], [-16, -19.4], [-21, -18.4]]);
  const road = (pts: [number, number][], w: number) => { g.add(drapedStrip(pts, w + 0.9, mat(0xd9d2c0), 0.07, 0.8), drapedStrip(pts, w, mat(ASPHALT), 0.11, 0.8), drapedStrip(pts, 0.12, mat(PAL.white), 0.14, 0.8)); };
  road(europe, 4.2);
  g.add(drapedStrip(tram, 2.6, mat(0xb9ab93), 0.08, 0.8));
  for (const s of [-0.55, 0.55]) g.add(drapedStrip(tram.map(([x, z]): [number, number] => [x + s * 0.707, z - s * 0.707]), 0.1, mat(PAL.metalDark), 0.13, 0.8));

  // ---- the landmarks: [model, s, t, heading, ground kept free]
  const spots: [THREE.Object3D, number, number, number, number][] = [
    [mosque(1.1, [[0.62, 0.62], [-0.62, 0.62], [0.62, -0.62], [-0.62, -0.62]], 14), 20.5, -16.8, SOUTH, 8],
    [galata(), 3.6, -18.4, SOUTH, 3.4],
    [mosque(0.52, [[0.68, -0.4], [-0.68, -0.4]], 14), -1.6, -14.4, SOUTH, 3.4],
    [mosque(0.62, [[0.66, -0.5]], 13), 9, 24, SOUTH, 4.4],
  ];
  const kept: [number, number, number][] = spots.map(([o, s, t, a, k]) => { const [x, z] = at(s, t); stand(g, o, x, z, a); return [s, t, k]; });
  // towers of glass on the skyline of Levent
  [[-23, -13.6, 13], [-26.5, -15.2, 17], [-21.5, -18, 10]].forEach(([s, t, h], i) => { const [x, z] = at(s, t); stand(g, group(box(3, h + 1, 3, mat([0x9fc6da, 0x86b4cf, 0xb3d0dc][i], { surface: 'curtain' }), 0, -1, 0), box(3.2, 0.3, 3.2, PAL.white, 0, h, 0), box(1.4, 0.9, 1.4, 0xd5dde2, 0, h + 0.3, 0), cyl(0.05, 0.05, 2.4, PAL.metalDark, 0, h + 1.2, 0, 4)), x, z, SOUTH); kept.push([s, t, 2.8]); });
  // yalıs: timber mansions with their feet in the water
  const shore = (s: number, side: number) => { let t = side * 6; while (straitEdge(...at(s, t)) < 0.6 && Math.abs(t) < 24) t += side * 0.25; return t; };
  ([[-1.4, 1, 0xf5efe0], [3.6, 1, 0xb84c3a], [8.6, 1, 0xf0d18e], [13.6, 1, 0xe9a9a0], [-15.4, 1, 0xf5efe0], [-20, 1, 0xd98c62], [-14.4, -1, 0xf2dfb6], [1.4, -1, 0xe7b3a6]] as const).forEach(([s, side, c], i) => {
    const t = shore(s, side) + side * 2.3, [x, z] = at(s, t);
    stand(g, konak(c, i % 3 ? 0xa84f36 : 0x7a5a48, 2, 3.9, 3.3), x, z, ACROSS + (side > 0 ? Math.PI : 0), 0.1); kept.push([s, t, 2.9]);
    const [jx, jz] = at(s, t - side * 3.1), jetty = box(1.9, 0.16, 2.6, PAL.plank, 0, 0, 0); jetty.position.set(jx, 0.5, jz); jetty.rotation.y = SOUTH; g.add(jetty);
  });
  const tower = maidensTower(); tower.position.set(kx, 0, kz); tower.rotation.y = SOUTH; tower.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.add(tower);

  // ---- houses climb the hills, judas trees in bloom between them
  const onRoad = (x: number, z: number, d: number) => { for (const l of [europe, tram]) for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], [cx, cz] = l[i], ux = cx - ax, uz = cz - az, k = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz))); if (Math.hypot(x - ax - ux * k, z - az - uz * k) < d) return true; } return false; };
  const free = (x: number, z: number, d: number) => { const [s, t] = straitOf(x, z); return straitEdge(x, z) > d && !onRoad(x, z, 2.4 + d) && !kept.some(([a, b, k]) => Math.hypot(a - s, b - t) < k + d) && !(Math.abs(s - BOSPHORUS.s) < 3.4 && Math.abs(t) < BOSPHORUS.half + 8); };
  const homes = scatter(ctx, byQuality(q, [80, 110, 135]), 912, { margin: 2.4, spacing: 4.5, roadMargin: 2.4, accept: (x, z) => free(x, z, 1.9) });
  const parts = houseParts(), tint = new THREE.Color(), walls = [0xf5ead2, 0xf1d3b0, 0xe9b9a2, 0xf7f1e4, 0xd9e0d2, 0xf0dc9a, 0xdfa58c], roofs = [0xc4593a, 0xb34f34, 0xd06a44, 0xa84a38];
  const list = homes.map(([x, z, y]) => placed(x, y, z, SOUTH + (r() < 0.5 ? Math.PI / 2 : 0) + (r() - 0.5) * 0.2, 0.92 + r() * 0.24, 0.85 + r() * 0.6, 0.92 + r() * 0.2));
  const paint = (m: THREE.InstancedMesh | null, set: number[]) => { if (m) { for (let i = 0; i < m.count; i++) m.setColorAt(i, tint.setHex(set[Math.floor(r() * set.length)])); m.instanceColor!.needsUpdate = true; } return m; };
  addAll(g, paint(instanced(parts.wall, new THREE.MeshLambertMaterial({ color: 0xffffff }), list), walls), paint(instanced(parts.roof, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), list), roofs), instanced(parts.win, mat(PAL.glass), list, false));
  const clear = (d: number) => (x: number, z: number) => free(x, z, d) && !homes.some(([a, b]) => Math.hypot(a - x, b - z) < 2.7);
  const crown = crownGeometry(1.05); crown.translate(0, 2.3, 0); const trunk = trunkGeometry(0.12, 0.2, 1.7);
  plant(g, r, scatter(ctx, byQuality(q, [26, 40, 56]), 913, { margin: 1.5, spacing: 2.2, roadMargin: 1.4, accept: clear(0.8) }), { trunk, crown, crownMat: makeSwayMaterial(0xe0679f, 0.05), min: 0.7 });
  plant(g, r, scatter(ctx, byQuality(q, [24, 36, 50]), 914, { margin: 1.5, spacing: 2.4, roadMargin: 1.4, accept: clear(0.8) }), { trunk, crown, crownMat: makeSwayMaterial(0x5b9c48, 0.05), min: 0.7 });
  addAll(g, instanced(cypressGeometry(0.6, 4.4, 0.2), makeSwayMaterial(0x3f7a44, 0.04), scatter(ctx, byQuality(q, [16, 24, 32]), 915, { margin: 1.5, spacing: 2, roadMargin: 1.2, accept: clear(0.6) }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.8 + r() * 0.5))));

  // ---- a tulip bed, simit and tea by the water, lamps along the quays
  const tulips = new THREE.ConeGeometry(0.16, 0.34, 5); tulips.rotateX(Math.PI); tulips.translate(0, 0.42, 0);
  for (const [k, c] of [0xe23b45, 0xf5c23e, 0x9b4fb0, 0xf7f0e6].entries()) { const m: THREE.Matrix4[] = []; for (let i = 0; i < 26; i++) { const [x, z] = at(18.4 + k * 0.62, 17.2 + i * 0.32 + (k % 2) * 0.16); m.push(placed(x, terrainHeight(x, z), z, i)); } addAll(g, instanced(tulips, mat(c), m, false)); }
  const cart = group(box(1.5, 0.75, 0.85, PAL.red, 0, 0.45, 0), box(1.6, 0.08, 0.95, PAL.plank, 0, 1.2, 0), box(1.7, 0.1, 1.1, PAL.cream, 0, 2.2, 0)); for (const x of [-0.7, 0.7]) cart.add(cyl(0.04, 0.04, 1, PAL.woodDark, x, 1.25, 0.4, 5), cyl(0.04, 0.04, 1, PAL.woodDark, x, 1.25, -0.4, 5));
  for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.055, 5, 10), mat(0xc07a35)); s.position.set(-0.5 + i * 0.25, 1.33, 0.15); s.rotation.x = Math.PI / 2; cart.add(s); }
  stand(g, cart, ...at(17, shore(17, 1) + 1.6), ACROSS + Math.PI);
  for (let s = -26; s < 28; s += 5.4) for (const side of [-1, 1]) { const t = shore(s, side) + side * 0.5, [x, z] = at(s, t); if (Math.abs(s - BOSPHORUS.s) > 4.5 && Math.abs(t) < 22 && !kept.some(([a, b, k]) => Math.hypot(a - s, b - t) < k - 0.6)) g.add(lantern(x, terrainHeight(x, z), z)); }

  // ---- what moves: two ferries, cars on the bridge, the red tram, seagulls
  const ferries = [ferry(), ferry()]; ferries.forEach((f) => g.add(f));
  const cars = Array.from({ length: byQuality(q, [6, 9, 11]) }, (_, i) => {
    const c = [0xf2b630, 0xd2483a, 0xf7f3ea, 0x4f7fb8, 0xf2b630, 0x4a4f58][i % 6], bus = i % 5 === 3;
    const o = bus ? group(box(1.05, 1.15, 2.9, 0xd2483a, 0, 0.22, 0), box(1.1, 0.4, 2.6, PAL.glass, 0, 0.75, 0)) : group(box(0.95, 0.42, 1.9, c, 0, 0.2, 0), box(0.84, 0.38, 1, PAL.glass, 0, 0.62, -0.1), box(0.8, 0.05, 0.9, c, 0, 1, -0.1));
    for (const x of [-0.46, 0.46]) for (const z of bus ? [-0.95, 0.95] : [-0.6, 0.6]) o.add(box(0.12, 0.38, 0.38, PAL.black, x, 0.02, z));
    o.traverse((m) => { m.castShadow = true; }); g.add(o); return o;
  });
  const tramCar = group(box(1.35, 1.1, 3.4, 0xc7352f, 0, 0.35, 0), box(1.4, 0.55, 3.1, PAL.glass, 0, 1.2, 0), box(1.45, 0.2, 3.6, PAL.cream, 0, 1.78, 0), box(0.05, 0.9, 0.05, PAL.metalDark, 0, 1.95, -0.3), box(1.42, 0.12, 3.45, PAL.cream, 0, 0.92, 0)); tramCar.traverse((m) => { m.castShadow = true; }); g.add(tramCar);
  const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, 0, 0, -0.18, 0.85, 0.05, -0.12], 3)); wing.computeVertexNormals();
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const gulls = Array.from({ length: byQuality(q, [7, 11, 15]) }, () => { const a = new THREE.Mesh(wing, white), b = new THREE.Mesh(wing, white), body = roundSphere(0.13, PAL.white, 0, 0, 0, 6); body.scale.z = 2.2; const o = group(body, a, b); g.add(o); return { o, a, b }; });
  // the cars leave the bridge at both ends along the real road
  const lane = new THREE.CatmullRomCurve3(([[-8, 21], [-8, 17], [-8, 13], [-8, 6], [-8, 0], [-8, -6], ...EUROPE_ROAD] as [number, number][]).map(([s, t]) => { const [x, z] = at(s, t); return new THREE.Vector3(x, 0, z); }), false, 'centripetal'), len = lane.getLength();
  const p = new THREE.Vector3(), d = new THREE.Vector3(), level = (x: number, z: number) => { const t = straitOf(x, z)[1]; return Math.abs(t) < BOSPHORUS.half ? deckY(t) : Math.max(terrainHeight(x, z) + 0.12, 0); };
  return {
    group: g,
    update(t) {
      ferries.forEach((f, i) => {
        // out and home again: the path is a long thin loop, so the ferry turns in open water
        const k = t * 0.045 + i * Math.PI, s = Math.cos(k) * 27, c = Math.sin(k) * (3.4 + (s > 4 ? Math.min(1, (s - 4) / 8) * 4.6 : 0)), [x, z] = at(s, c - (s > 4 ? 0 : 0.4));
        const k2 = k + 0.02, s2 = Math.cos(k2) * 27, c2 = Math.sin(k2) * (3.4 + (s2 > 4 ? Math.min(1, (s2 - 4) / 8) * 4.6 : 0)), [x2, z2] = at(s2, c2 - (s2 > 4 ? 0 : 0.4));
        f.position.set(x, Y + 0.12 + Math.sin(t * 1.1 + i) * 0.05, z); f.rotation.set(0, Math.atan2(x2 - x, z2 - z), Math.sin(t * 0.8 + i * 2) * 0.025);
        wakes[i].x = x; wakes[i].y = z;
      });
      cars.forEach((o, i) => {
        const dir = i % 2 ? 1 : -1, u = (((t * 4.6 * dir + i * (len / cars.length) * 1.02) / len) % 1 + 1) % 1;
        lane.getPointAt(u, p); lane.getTangentAt(u, d); d.multiplyScalar(dir);
        const x = p.x - d.z * 1.05, z = p.z + d.x * 1.05;
        const rise = level(p.x + d.x * 0.7, p.z + d.z * 0.7) - level(p.x - d.x * 0.7, p.z - d.z * 0.7);
        o.position.set(x, level(p.x, p.z), z); o.rotation.set(0, Math.atan2(d.x, d.z), 0); o.rotateX(-Math.atan2(rise, 1.4));
        o.scale.setScalar(Math.min(1, Math.min(u, 1 - u) * 16));
      });
      const e = 0.5 - Math.cos(t * 0.22) * 0.38, f = e * (tram.length - 1), i = Math.min(tram.length - 2, Math.floor(f)), k = f - i, [ax, az] = tram[i], [cx, cz] = tram[i + 1], x = ax + (cx - ax) * k, z = az + (cz - az) * k;
      tramCar.position.set(x, terrainHeight(x, z) + 0.12, z); tramCar.rotation.y = Math.atan2(cx - ax, cz - az);
      gulls.forEach(({ o, a, b }, j) => {
        const w = t * (0.22 + (j % 4) * 0.04) + j * 2.1, ring = 5 + (j % 5) * 2.2, [cx2, cz2] = at(8 + Math.sin(t * 0.05 + j) * 14, Math.cos(j * 1.7) * 5), flap = Math.sin(t * 7 + j * 1.3) * (Math.sin(t * 0.6 + j) > -0.2 ? 0.55 : 0.08);
        o.position.set(cx2 + Math.cos(w) * ring, 5.5 + (j % 4) * 1.6 + Math.sin(t * 0.5 + j) * 0.8, cz2 + Math.sin(w) * ring); o.rotation.y = -w; a.rotation.z = flap; b.rotation.set(0, 0, Math.PI - flap);
      });
    },
  };
}
