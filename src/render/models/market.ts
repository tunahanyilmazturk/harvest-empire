import * as THREE from 'three';
import { STALLS, type StallId } from '../../data';
import { box, cone, cyl, gableRoof, group, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { signTexture } from '../world/village';
import { equip, makeVillager, makeWorker, patrol, poseTalk } from './characters';
import { Machinery } from './machines';
import type { ModelFactory } from './types';

/**
 * Kasaba Pazarı (v0.61). A paved square with six pitches, each showing how far
 * its stall has come, a fountain, a hall that grows with the market and flags
 * from a mast in the middle. The fair brings a drum, a pipe and more guests.
 * The north-west corner stays clear: trucks unload and turn there.
 */
const FLOOR = 0.15, STONE = 0xefe2c4, TRIM = 0xfaf4e4, ROPE = 0x6b5236;
/** Where the stalls stand, in the order of STALLS: four along the front, two before the hall. */
export const PITCHES: [number, number][] = [[-5.1, 3.15], [-1.7, 3.15], [1.7, 3.15], [5.1, 3.15], [2.35, -0.75], [5.45, -0.75]];

const signs = new Map<string, THREE.MeshLambertMaterial>();
function sign(name: string, color: string, w: number, x: number, y: number, z: number): THREE.Object3D[] {
  if (!signs.has(name)) signs.set(name, new THREE.MeshLambertMaterial({ map: signTexture(name, color) }));
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), signs.get(name)!);
  face.position.set(x, y + w / 8, z + 0.07);
  return [box(w + 0.12, w / 4 + 0.1, 0.1, PAL.woodDark, x, y - 0.05, z), face];
}
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; return o; };
/** A lamp that lights the square at night. */
const lamp = (x: number, y: number, z: number, r = 0.13) => roundSphere(r, mat(PAL.yellow, { emissive: 0x806010 }), x, y, z, 8);
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Open crate with a heap of round goods. */
function crate(x: number, y: number, z: number, color: number, w = 0.56, d = 0.5, r = 0.095): THREE.Group {
  const g = group(box(w, 0.2, d, PAL.plank, 0, 0, 0), box(w - 0.08, 0.02, d - 0.08, PAL.woodDark, 0, 0.19, 0));
  const nx = Math.max(2, Math.floor((w - 0.1) / (r * 1.9))), nz = Math.max(2, Math.floor((d - 0.1) / (r * 1.9)));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) g.add(roundSphere(r, color, (i - (nx - 1) / 2) * r * 1.85, 0.2 + ((i * 3 + j * 5) % 3) * 0.02, (j - (nz - 1) / 2) * r * 1.85, 7));
  g.add(roundSphere(r, color, 0, 0.31, 0, 7));
  return at(g, x, y, z);
}
/** Open sack with a cone of seeds, flour or tea. */
const sack = (x: number, y: number, z: number, color: number, r = 0.21) => at(group(cyl(r, r * 0.86, r * 1.5, 0xd9c08c, 0, 0, 0, 10), cyl(r * 1.1, r * 1.1, 0.07, 0xc7aa72, 0, r * 1.45, 0, 10), cone(r * 0.96, r * 0.75, color, 0, r * 1.5, 0, 10)), x, y, z);
const jar = (x: number, y: number, z: number, color: number, lid: number) => at(group(cyl(0.1, 0.11, 0.22, color, 0, 0, 0, 9), cyl(0.11, 0.11, 0.06, lid, 0, 0.22, 0, 9)), x, y, z);
function loaf(x: number, y: number, z: number, long: boolean, ry = 0): THREE.Group {
  const m = roundSphere(0.13, long ? 0xc9813a : 0xb76f2e, 0, 0.09, 0, 9);
  m.scale.set(long ? 2.1 : 1.15, 0.8, 1);
  return at(group(m), x, y, z, ry);
}
function fish(x: number, y: number, z: number, color: number, ry: number): THREE.Group {
  const b = roundSphere(0.1, color, 0, 0.05, 0, 8), t = cone(0.09, 0.14, color, 0, 0, 0, 4);
  b.scale.set(2.1, 0.55, 0.9); t.rotation.z = -Math.PI / 2; t.position.set(-0.17, 0.055, 0);
  return at(group(b, t), x, y, z, ry);
}

/** What lies on the counter (top at y, 2.2 wide) and, from a real stall on, beside it on the ground. */
const GOODS: Record<StallId, (y: number, big: boolean) => { top: THREE.Object3D[]; ground: THREE.Object3D[] }> = {
  bakery: (y, big) => ({
    top: [...[0, 1, 2].map((i) => loaf(-0.78, y + i * 0.0, 0.3 - i * 0.26, true)), loaf(-0.78, y + 0.13, 0.16, true, 0.2), ...[0, 1, 2, 3, 4, 5].map((i) => loaf(-0.1 + (i % 3) * 0.33, y, 0.28 - Math.floor(i / 3) * 0.32, false)),
      ...(big ? [cyl(0.24, 0.26, 0.05, PAL.white, 0.9, y, 0.1, 14), cyl(0.2, 0.2, 0.17, 0xf39bb5, 0.9, y + 0.05, 0.1, 14), roundSphere(0.05, PAL.apple, 0.9, y + 0.23, 0.1, 6)] : [])],
    ground: [sack(1.05, 0, 0.98, 0xf4eee1, 0.25), sack(0.55, 0, 1.0, PAL.yellow, 0.22)],
  }),
  dairy: (y, big) => ({
    top: [cyl(0.3, 0.3, 0.17, 0xffc93c, -0.72, y, 0.12, 16), cyl(0.27, 0.27, 0.16, 0xf7b733, -0.72, y + 0.17, 0.12, 16), cyl(0.21, 0.21, 0.14, 0xfbe7a8, -0.2, y, 0.25, 14), cyl(0.18, 0.18, 0.13, 0xfff4d0, -0.2, y + 0.14, 0.25, 14),
      ...[0, 1, 2, 3].map((i) => jar(0.25 + (i % 2) * 0.25, y, 0.3 - Math.floor(i / 2) * 0.28, 0xfbfbf6, PAL.roofBlue)), crate(0.86, y, 0.12, big ? 0xcfe3d8 : 0xf7efe0, 0.46, 0.46, 0.075)],
    ground: [-0.95, -0.5].map((x) => at(group(cyl(0.2, 0.24, 0.5, PAL.metal, 0, 0, 0, 12), cyl(0.13, 0.2, 0.12, PAL.metal, 0, 0.5, 0, 12), cyl(0.16, 0.16, 0.05, PAL.metalDark, 0, 0.62, 0, 12)), x, 0, 1.0)),
  }),
  greens: (y, big) => ({
    top: [crate(-0.8, y, 0.12, PAL.apple), crate(-0.2, y, 0.12, PAL.orange), crate(0.4, y, 0.12, PAL.leafLight), ...(big ? [crate(0.95, y, 0.12, 0x9b2d5b, 0.46)] : [])],
    ground: [crate(-0.75, 0, 1.0, 0xe8412c, 0.62), crate(-0.05, 0, 1.0, PAL.yellow, 0.62), crate(0.65, 0, 1.0, 0x5e6b2a, 0.62, 0.5, 0.07)],
  }),
  fish: (y, big) => ({
    top: [box(2.05, 0.09, 0.78, 0xe9f4f8, 0, y, 0.08), ...[0, 1, 2, 3, 4, 5].map((i) => fish(-0.72 + i * 0.29, y + 0.08, i % 2 ? 0.24 : -0.04, i % 3 === 1 ? 0xe5907a : 0x7fa9bd, 1.2)), ...(big ? [roundSphere(0.13, PAL.apple2, 0.92, y + 0.12, 0.1, 8), roundSphere(0.1, PAL.apple2, 0.86, y + 0.12, -0.12, 8)] : [])],
    ground: [at(group(box(0.72, 0.32, 0.5, 0x3a8fb0, 0, 0, 0), box(0.62, 0.05, 0.4, 0xeef8fc, 0, 0.3, 0), fish(0.05, 0.33, 0, 0x8fb6c6, 0.2)), 0.75, 0, 1.0), at(group(cyl(0.24, 0.2, 0.42, PAL.wood, 0, 0, 0, 12), cyl(0.21, 0.21, 0.03, PAL.water, 0, 0.4, 0, 12)), -0.8, 0, 1.0)],
  }),
  dry: (y, big) => ({
    top: [0x6b4a2e, 0xf5c518, 0x8b4a26, 0x4f9a3a, 0xa33a1e].slice(0, big ? 5 : 4).map((c, i) => sack(-0.84 + i * 0.42, y, 0.16, c, 0.17)).concat([-0.62, -0.38, 0.5, 0.74].map((x) => jar(x, y, -0.24, 0xf2a516, PAL.yellow))),
    ground: [sack(-0.9, 0, 1.0, 0x6b4a2e, 0.26), sack(-0.35, 0, 1.02, 0xc88a3a, 0.24), sack(0.2, 0, 1.0, 0x5b1e3a, 0.23)],
  }),
  craft: (y, big) => ({
    top: [[-0.82, 0xc8443a], [-0.48, 0x5b8fd6], [-0.14, 0xf3eee2]].flatMap(([x, c]) => [0, 1, 2].map((k) => box(0.3, 0.08, 0.42, k % 2 ? PAL.cream : (c as number), x as number, y + k * 0.08, 0.14))).concat([roundSphere(0.13, 0xe07ab0, 0.24, y + 0.1, 0.25, 9), roundSphere(0.13, 0x5fae58, 0.2, y + 0.1, -0.05, 9), roundSphere(0.13, 0x5b8fd6, 0.46, y + 0.1, 0.12, 9)], big ? [cyl(0.09, 0.15, 0.3, 0xc46a3a, 0.88, y, 0.12, 12)] : []),
    ground: [at(group(cyl(0.12, 0.24, 0.32, 0xc46a3a, 0, 0, 0, 12), cyl(0.18, 0.12, 0.1, 0xa9552b, 0, 0.32, 0, 12)), 0.95, 0, 0.98), at(group(cyl(0.1, 0.19, 0.26, 0xb55f33, 0, 0, 0, 12), cyl(0.14, 0.1, 0.08, 0x8f4522, 0, 0.26, 0, 12)), 0.5, 0, 1.05),
      ...[0, 1, 2].map((k) => { const r = cyl(0.11, 0.11, 0.95, [0xc8443a, 0x2f7f9a, 0xe0a93a][k], 0, 0, 0, 10); r.rotation.z = Math.PI / 2; r.position.set(-0.55, 0.11 + (k === 2 ? 0.19 : 0), 0.95 + (k === 1 ? 0.23 : k === 2 ? 0.11 : 0)); return r; })],
  }),
};

/** Striped cloth sloping from the back to the front, with a scalloped hem. */
function awning(color: number, w: number, d: number, yBack: number, yFront: number, z: number, hem: boolean): THREE.Object3D[] {
  const n = 8, sw = w / n, out: THREE.Object3D[] = [], len = Math.hypot(d, yBack - yFront), a = Math.atan2(yBack - yFront, d);
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? TRIM : color, x = -w / 2 + sw * (i + 0.5);
    const s = box(sw, 0.06, len, c, 0, -0.03, 0);
    out.push(at(group(s), x, (yBack + yFront) / 2, z)); out[out.length - 1].rotation.x = a;
    if (!hem) continue;
    const f = cyl(sw / 2, sw / 2, 0.05, c, 0, -0.025, 0, 12), h = group(f); // half round flap
    f.rotation.x = Math.PI / 2; h.position.set(x, yFront - 0.12, z + d / 2);
    out.push(box(sw, 0.13, 0.05, c, x, yFront - 0.13, z + d / 2), h);
  }
  return out;
}

function stall(i: number, look: number): { group: THREE.Group; keeper?: THREE.Group } {
  const d = STALLS[i], g = new THREE.Group(), H = 0.86;
  if (!look) {
    // a pitch waiting for its trader: chalked corners and a small board
    for (const x of [-1.2, 1.2]) for (const z of [-0.6, 0.75]) g.add(cyl(0.05, 0.06, 0.5, PAL.woodLight, x, 0, z, 6));
    for (const z of [-0.6, 0.75]) g.add(box(2.4, 0.03, 0.03, ROPE, 0, 0.42, z));
    for (const x of [-1.2, 1.2]) g.add(box(0.03, 0.03, 1.35, ROPE, x, 0.42, 0.075));
    g.add(cyl(0.05, 0.05, 0.75, PAL.woodDark, 0, 0, 0.05, 6), ...sign(d.name, '#a08a6a', 1.5, 0, 0.7, 0.08));
    return { group: g };
  }
  const big = look >= 2, top = look >= 3, goods = GOODS[d.id](H, big);
  g.add(box(2.3, H - 0.08, 0.86, PAL.woodLight, 0, 0, 0.05), box(2.44, 0.08, 1.0, PAL.plank, 0, H - 0.08, 0.05));
  // a skirt of the stall's own cloth
  if (big) for (let k = 0; k < 6; k++) g.add(box(0.385, 0.5, 0.04, k % 2 ? TRIM : d.color, -0.96 + k * 0.385, H - 0.6, 0.5));
  g.add(...goods.top);
  if (big) g.add(...goods.ground);
  const hB = top ? 2.5 : 2.42, hF = 1.98;
  for (const x of [-1.16, 1.16]) g.add(cyl(0.05, 0.06, hB, PAL.woodDark, x, 0, -0.72, 7), cyl(0.05, 0.06, hF, PAL.woodDark, x, 0, 0.62, 7));
  if (top) {
    // a kiosk: pitched striped roof, name board, gilt finials and shelves behind
    const w = 2.84, half = 0.98, rise = 0.62, len = Math.hypot(half, rise), n = 8;
    for (const s of [-1, 1]) for (let k = 0; k < n; k++) {
      const p = group(box(w / n, 0.06, len + 0.04, k % 2 ? TRIM : d.color, 0, -0.03, 0));
      p.position.set(-w / 2 + (w / n) * (k + 0.5), hF + 0.05 + rise / 2, -0.05 + (s * half) / 2); p.rotation.x = s * Math.atan2(rise, half);
      g.add(p);
      if (s > 0) { const f = cyl(w / n / 2, w / n / 2, 0.05, k % 2 ? TRIM : d.color, 0, -0.025, 0, 12), h = group(f); f.rotation.x = Math.PI / 2; h.position.set(p.position.x, hF, -0.05 + half); g.add(h); }
    }
    g.add(box(w + 0.1, 0.09, 0.09, PAL.gold, 0, hF + rise + 0.03, -0.05));
    for (const s of [-1, 1]) g.add(roundSphere(0.11, PAL.gold, s * (w / 2 + 0.03), hF + rise + 0.16, -0.05, 9));
    g.add(...sign(d.name, hex(d.color), 1.5, 0, hF + 0.02, 0.98));
    g.add(box(2.3, 0.05, 0.3, PAL.plank, 0, 1.25, -0.72), box(2.3, 1.7, 0.05, PAL.wood, 0, 0.1, -0.9));
    for (let k = 0; k < 6; k++) g.add(jar(-0.9 + k * 0.36, 1.3, -0.72, d.color, PAL.gold));
  } else {
    g.add(...awning(d.color, 2.7, 1.72, hB, hF, -0.04, big));
    if (big) g.add(...sign(d.name, hex(d.color), 1.36, 0, hB - 0.02, -0.6));
  }
  if (big) for (const x of top ? [-1.16, 1.16] : [1.16]) g.add(cyl(0.012, 0.012, 0.22, PAL.black, x, hF - 0.34, 0.78, 4), lamp(x, hF - 0.42, 0.78, 0.12));
  const keeper = makeWorker(d.color, i % 2 ? PAL.white : PAL.roofGray, 'cap');
  at(keeper, 0.1, 0, -0.52);
  g.add(keeper);
  return { group: g, keeper };
}

/** A string of flags hanging between two points. */
function bunting(a: [number, number, number], b: [number, number, number], lamps: boolean): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(len / 0.52), ry = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  const p = (t: number) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * len * 0.07, a[2] + (b[2] - a[2]) * t);
  const colors = [PAL.red, PAL.yellow, PAL.roofBlue, TRIM, PAL.roofGreen];
  for (let i = 0; i < n; i++) {
    const q = p(i / n), r = p((i + 1) / n), l = q.distanceTo(r), rope = group(box(l, 0.025, 0.025, ROPE, l / 2, 0, 0));
    rope.position.copy(q); rope.rotation.set(0, ry, Math.asin((r.y - q.y) / l), 'YXZ');
    out.push(rope);
    if (!i) continue;
    if (lamps && i % 4 === 2) { out.push(lamp(q.x, q.y - 0.16, q.z, 0.1)); continue; }
    const f = cone(0.17, 0.36, colors[i % 5], 0, 0, 0, 4), flag = group(f); // a pennant: a flat cone, point down
    f.rotation.x = Math.PI; f.scale.z = 0.12;
    flag.position.copy(q); flag.position.y -= 0.18; flag.rotation.y = ry;
    out.push(flag);
  }
  return out;
}

function fountain(g: THREE.Group, fx: Machinery, tier: number, x: number, z: number) {
  if (!tier) {
    // the old village well
    g.add(cyl(0.72, 0.78, 0.62, PAL.stone, x, FLOOR, z, 14), cyl(0.54, 0.54, 0.02, 0x2f5f78, x, FLOOR + 0.61, z, 14));
    for (const s of [-1, 1]) g.add(box(0.12, 1.75, 0.12, PAL.woodDark, x + s * 0.68, FLOOR, z));
    g.add(gableRoof(1.7, 0.55, 1.3, PAL.roofOrange, x, FLOOR + 1.72, z), box(1.3, 0.1, 0.1, PAL.wood, x, FLOOR + 1.3, z), cyl(0.12, 0.1, 0.2, PAL.metal, x, FLOOR + 0.8, z, 8));
    return;
  }
  g.add(cyl(1.32, 1.42, 0.42, STONE, x, FLOOR, z, 8), cyl(1.42, 1.42, 0.1, TRIM, x, FLOOR + 0.4, z, 8), cyl(1.16, 1.16, 0.03, PAL.water, x, FLOOR + 0.48, z, 8));
  g.add(cyl(0.2, 0.3, 0.9, STONE, x, FLOOR + 0.4, z, 10), cyl(0.72, 0.3, 0.2, TRIM, x, FLOOR + 1.25, z, 16), cyl(0.62, 0.62, 0.03, PAL.water, x, FLOOR + 1.44, z, 16), cyl(0.1, 0.16, 0.42, STONE, x, FLOOR + 1.4, z, 10));
  if (tier >= 2) g.add(cyl(0.34, 0.14, 0.12, TRIM, x, FLOOR + 1.8, z, 14), roundSphere(0.13, PAL.gold, x, FLOOR + 2.02, z, 9));
  fx.spray([[x, FLOOR + (tier >= 2 ? 2.1 : 1.95), z]], { reach: 0.85, up: 0.42, drop: 1.45, jets: 6, per: 5, size: 0.06, always: true });
}

/** Hall along the back: an open shed, a stone hall with arches, then one with a clock tower. */
function hall(g: THREE.Group, fx: Machinery, tier: number) {
  const X = 2.3, Z = -4.75, W = 8.4, D = 2.9, F = FLOOR, front = Z + D / 2;
  if (tier === 0) {
    g.add(box(3.4, 0.24, 1.9, PAL.stone, X + 1.6, F, Z));
    for (const x of [-1.5, 1.5]) for (const z of [-0.75, 0.75]) g.add(box(0.16, 2.1, 0.16, PAL.woodDark, X + 1.6 + x, F + 0.2, Z + z));
    g.add(gableRoof(3.6, 0.95, 2, PAL.roofOrange, X + 1.6, F + 2.3, Z), ...sign('KASABA PAZARI', '#c8452f', 2.5, X + 1.6, F + 1.7, Z + 1.02));
    for (let k = 0; k < 3; k++) g.add(crate(X + 0.7 + k * 0.85, F + 0.24, Z - 0.1, [PAL.apple, PAL.yellow, PAL.leafLight][k], 0.7, 0.6));
    return;
  }
  const h = tier >= 2 ? 2.9 : 2.3, n = 5, step = W / n;
  g.add(box(W + 0.3, 0.2, D + 0.4, PAL.stone, X, F, Z));
  if (tier === 1) {
    // timber market hall, open at the front
    g.add(box(W, h, 0.2, PAL.cream, X, F + 0.2, Z - D / 2 + 0.1));
    for (const s of [-1, 1]) g.add(box(0.2, h, D, PAL.cream, X + s * (W / 2 - 0.1), F + 0.2, Z));
    for (let i = 0; i <= n; i++) g.add(box(0.2, h, 0.2, PAL.woodDark, X - W / 2 + step * i + (i === 0 ? 0.1 : i === n ? -0.1 : 0), F + 0.2, front - 0.1));
    g.add(box(W, 0.24, 0.24, PAL.woodDark, X, F + h, front - 0.1));
    for (let i = 0; i < n; i++) g.add(crate(X - W / 2 + step * (i + 0.5), F + 0.2, Z + 0.4, [PAL.apple, PAL.yellow, PAL.orange, PAL.leafLight, 0x8b4a26][i], 1.1, 0.7, 0.13));
  } else {
    g.add(box(W, h, D, STONE, X, F + 0.2, Z), box(W + 0.2, 0.18, D + 0.2, TRIM, X, F + h + 0.1, Z), box(W + 0.06, 0.4, D + 0.06, PAL.stone, X, F + 0.2, Z));
    for (let i = 0; i < n; i++) {
      // arches: a door in the middle and at the ends, lit shop windows between
      const x = X - W / 2 + step * (i + 0.5), round = (r: number, c: number, z: number) => { const m = cyl(r, r, 0.1, c, 0, -0.05, 0, 18), p = group(m); p.rotation.x = Math.PI / 2; p.position.set(x, F + 1.72, z); return p; };
      g.add(round(0.62, TRIM, front + 0.02), box(1.24, 1.5, 0.1, TRIM, x, F + 0.22, front + 0.02), round(0.5, i % 2 ? PAL.glass : PAL.woodDark, front + 0.06));
      if (i % 2) g.add(box(1, 1.0, 0.1, PAL.glass, x, F + 0.72, front + 0.06), box(1.14, 0.1, 0.24, PAL.woodLight, x, F + 0.62, front + 0.12), ...[0, 1, 2].map((k) => roundSphere(0.09, [PAL.pink, PAL.yellow, PAL.red][k], x - 0.3 + k * 0.3, F + 0.8, front + 0.16, 7)));
      else fx.door(1, 1.5, PAL.wood, x, F + 0.22, front + 0.08, 0, 'double');
      if (i < n - 1) g.add(box(0.2, h, 0.14, TRIM, x + step / 2, F + 0.2, front + 0.03), lamp(x + step / 2, F + 2.0, front + 0.2, 0.11));
    }
  }
  g.add(gableRoof(W, tier >= 2 ? 1.35 : 1.2, D, tier >= 2 ? 0xc4593a : PAL.roofOrange, X, F + h + (tier >= 2 ? 0.28 : 0.22), Z, 0.32));
  if (tier < 3) g.add(...sign('KASABA PAZARI', '#c8452f', 3.4, X, F + h - (tier >= 2 ? 0.1 : 0.42), front + (tier >= 2 ? 0.2 : 0.16)));
  if (tier >= 3) {
    // clock tower over the middle door
    const y = F + 0.2, tz = front - 0.62, th = 5.3;
    g.add(box(1.75, th, 1.5, STONE, X, y, tz), box(1.95, 0.16, 1.7, TRIM, X, y + 3.2, tz), box(2, 0.2, 1.75, TRIM, X, y + th, tz));
    for (const [dx, dz, ry] of [[0, 0.76, 0], [0.885, 0, Math.PI / 2], [-0.885, 0, -Math.PI / 2]]) {
      const c = cyl(0.56, 0.56, 0.06, PAL.gold, 0, -0.03, 0, 24), w = cyl(0.47, 0.47, 0.08, 0xfffbf0, 0, -0.03, 0, 24), dial = new THREE.Group(), flat = group(c, w);
      flat.rotation.x = Math.PI / 2;
      const m = box(0.05, 0.36, 0.03, PAL.black, 0, 0, 0.07), hr = group(box(0.06, 0.25, 0.03, PAL.black, 0, 0, 0.075)); hr.rotation.z = -1.15;
      dial.add(flat, m, hr); dial.position.set(X + dx, y + 4.3, tz + dz); dial.rotation.y = ry; g.add(dial);
    }
    g.add(cyl(0.72, 0.82, 0.35, STONE, X, y + th + 0.18, tz, 14));
    const dome = roundSphere(0.8, 0x7f96a3, X, y + th + 0.5, tz, 18); dome.scale.y = 1.05;
    g.add(dome, cyl(0.03, 0.05, 0.55, PAL.gold, X, y + th + 1.25, tz, 6), roundSphere(0.12, PAL.gold, X, y + th + 1.85, tz, 9));
    fx.door(1.05, 1.7, PAL.woodDark, X, F + 0.22, front + 0.18, 0, 'double');
    g.add(...sign('KASABA PAZARI', '#c8452f', 2.3, X, F + 2.35, front + 0.24));
    for (const s of [-1, 1]) g.add(cyl(0.045, 0.045, 1.7, PAL.white, X + s * (W / 2 - 0.3), F + h + 0.4, Z, 6));
    for (const s of [-1, 1]) fx.flag(0.8, 0.5, s < 0 ? PAL.red : PAL.yellow, X + s * (W / 2 - 0.3) + 0.04, F + h + 1.5, Z);
  }
}

export const market: ModelFactory = (tier, _stage, quality, looks = []) => {
  const g = new THREE.Group(), fx = new Machinery(g, true);
  g.add(box(14, FLOOR, 11, PAL.stone, 0, 0, 0));
  hall(g, fx, tier);
  fountain(g, fx, tier, -1.15, -0.55);

  const keepers: THREE.Group[] = [], open: number[] = [];
  STALLS.forEach((_, i) => {
    const s = stall(i, looks[i] ?? 0);
    at(s.group, PITCHES[i][0], FLOOR, PITCHES[i][1]);
    g.add(s.group);
    if (s.keeper) keepers.push(s.keeper);
    if (looks[i]) open.push(i);
  });

  // mast and flags
  if (tier >= 1) {
    const M: [number, number, number] = [-2.35, 5.1, -2.7], top: [number, number, number] = [M[0], M[1] + FLOOR - 0.25, M[2]];
    g.add(cyl(0.07, 0.11, M[1], PAL.white, M[0], FLOOR, M[2], 9), cyl(0.3, 0.36, 0.3, PAL.stone, M[0], FLOOR, M[2], 10), roundSphere(0.15, PAL.gold, M[0], M[1] + FLOOR + 0.05, M[2], 9));
    const E: [number, number, number] = [6.85, FLOOR + 3.2, 1.25];
    for (const [x, z, from] of [[-6.75, 1.25, top], [E[0], E[2], top], [6.85, -2.6, E]] as [number, number, [number, number, number]][]) {
      g.add(cyl(0.055, 0.07, 3.3, PAL.woodDark, x, FLOOR, z, 7), lamp(x, FLOOR + 3.36, z, 0.15));
      g.add(...bunting(from, [x, FLOOR + 3.2, z], tier >= 2));
    }
  }

  // ---- people: shoppers from stall to stall, more of them and a band during the fair
  type Step = (t: number, dt: number) => void;
  const walks: Step[] = [], guests: { o: THREE.Object3D; go: Step }[] = [];
  const spots = open.length ? open : [0, 1, 2, 3];
  const count = Math.min(2 + tier + Math.ceil(open.length / 2), quality < 1 ? 4 : 8), extra = quality < 1 ? 2 : 4;
  const styles = ['scarf', 'farmer', 'elder', 'kid'] as const;
  for (let i = 0; i < count + extra; i++) {
    const w = i % 2 ? makeVillager(styles[(i >> 1) % 4], i * 7 + 3) : equip(makeWorker([PAL.red, PAL.roofGreen, PAL.orange, PAL.roofBlue, PAL.pink][i % 5], PAL.roofGray, 'cap'), 'shop');
    // each keeps to one side of the front row, so nobody walks through a stall
    const row = spots.filter((k) => (k < 4) === (i % 3 !== 2)), use = row.length ? row : spots, front = use[0] < 4, from = i % use.length;
    const pts = [0, 1, 2].map((k) => { const p = PITCHES[use[(from + k) % use.length]]; return new THREE.Vector3(THREE.MathUtils.clamp(p[0] + ((i * 0.37 + k * 0.29) % 1 - 0.5) * 1.7, -6.3, 6.3), FLOOR, front ? 4.75 + (i % 3) * 0.26 : 0.75 + (i % 2) * 0.2); });
    g.add(w);
    const go = patrol(w as unknown as Parameters<typeof patrol>[0], pts, 0.85 + (i % 4) * 0.12, 4 + (i % 3) * 1.4, Math.PI);
    if (i < count) walks.push((t, dt) => go(t, dt, true)); else guests.push({ o: w, go: (t, dt) => go(t, dt, true) });
  }
  const drum = group(cyl(0.3, 0.3, 0.26, 0xc8452f, 0, -0.13, 0, 16), cyl(0.31, 0.31, 0.03, TRIM, 0, 0.13, 0, 16), cyl(0.31, 0.31, 0.03, TRIM, 0, -0.16, 0, 16));
  drum.rotation.x = Math.PI / 2; drum.position.set(0, 0.68, 0.34);
  const pipe = group(cyl(0.025, 0.07, 0.42, PAL.woodDark, 0, 0, 0, 8)); pipe.rotation.x = 2.2; pipe.position.set(0, 1.0, 0.2);
  const band = [[-3.4, 3.95, drum], [0, 3.95, pipe]].map(([x, z, tool]) => { const m = makeWorker(PAL.redDark, PAL.black, 'cap'); at(m, x as number, FLOOR, z as number); m.add(tool as THREE.Object3D); g.add(m); return m; });
  const balloons = new THREE.Group();
  [0, 3].forEach((k) => [PAL.red, PAL.yellow, 0x4a93cf].forEach((c, j) => { const x = PITCHES[k][0] + (k ? 1.3 : -1.3) + (j - 1) * 0.24, y = 3.1 + (j % 2) * 0.32, z = PITCHES[k][1] - 0.7; const b = roundSphere(0.2, c, x, FLOOR + y, z, 10); b.scale.y = 1.2; balloons.add(b, cyl(0.008, 0.008, y - 1.9, TRIM, x, FLOOR + 1.9, z, 3)); }));
  g.add(balloons);
  const show = (on: boolean) => { for (const o of [...band, balloons, ...guests.map((x) => x.o)]) o.visible = on; };
  show(false);

  return {
    group: g, anchorY: [4.6, 6, 6.4, 8.6][tier], onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      keepers.forEach((k, i) => poseTalk(k as unknown as Parameters<typeof poseTalk>[0], t + i * 3.1));
      for (const w of walks) w(t, dt);
      show(!!info.fair);
      if (!info.fair) return;
      for (const x of guests) x.go(t, dt);
      band.forEach((m, i) => { poseTalk(m, t * 1.6 + i * 1.7); m.position.y = FLOOR + Math.abs(Math.sin(t * 5 + i)) * 0.07; m.rotation.y = Math.sin(t * 0.9 + i) * 0.35; });
      balloons.position.y = Math.sin(t * 1.3) * 0.05;
    },
  };
};
