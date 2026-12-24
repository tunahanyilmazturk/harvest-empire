import * as THREE from 'three';
import { box, cone, cyl, group, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';

/**
 * Real places of Türkiye in the regions (v0.63): the buildings more than one
 * scene needs, or that would crowd their scene's own file. Every builder makes
 * a model round the origin that looks along +z; the scenes put it on the ground.
 */

const STONE = 0xe9dfc8, TRIM = 0xf7f0de, LEAD = 0x7f93a3, HONEY = 0xe2bf85, HONEY2 = 0xc9a066;
const glow = () => mat(PAL.yellow, { emissive: 0x806010 });

export function dome(r: number, color: number, x: number, y: number, z: number, tall = 0.92): THREE.Mesh {
  const d = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(color, { flat: false }));
  d.scale.y = tall; d.position.set(x, y, z);
  return d;
}

/** A slender Ottoman minaret with `rings` balconies, lit at night. */
export function minaret(h: number, rings = 2, k = 1): THREE.Group {
  const m = group(box(1.1 * k, h * 0.16, 1.1 * k, STONE, 0, 0, 0), cyl(0.3 * k, 0.4 * k, h * 0.84, TRIM, 0, h * 0.16, 0, 10), cone(0.42 * k, h * 0.17, LEAD, 0, h, 0, 10), roundSphere(0.1 * k, PAL.gold, 0, h * 1.18, 0, 6));
  for (let i = 0; i < rings; i++) {
    const y = h * (0.84 - i * 0.24);
    m.add(cyl(0.62 * k, 0.32 * k, 0.34 * k, STONE, 0, y, 0, 10), cyl(0.64 * k, 0.64 * k, 0.12 * k, glow(), 0, y + 0.34 * k, 0, 10));
  }
  return m;
}

/** An imperial mosque: a great dome on half domes, a porch and its minarets ([x, z] in body widths). */
export function mosque(s: number, minarets: readonly (readonly [number, number])[], tall = 13): THREE.Group {
  const g = new THREE.Group(), w = 7 * s, h = 3.6 * s;
  g.add(box(w + 1.2 * s, 0.5, w + 1.2 * s, PAL.stone, 0, -0.1, 0), box(w, h, w, STONE, 0, 0.4, 0), box(w + 0.3, 0.2, w + 0.3, TRIM, 0, h + 0.35, 0));
  g.add(box(w * 0.72, 1.5 * s, w * 0.72, STONE, 0, h + 0.5, 0), cyl(w * 0.35, w * 0.37, 0.9 * s, TRIM, 0, h + 2 * s, 0, 22), dome(w * 0.35, LEAD, 0, h + 2.85 * s, 0), cyl(0.05, 0.05, 1.1 * s, PAL.gold, 0, h + 2.85 * s + w * 0.31, 0, 5));
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.add(dome(w * 0.29, LEAD, x * w * 0.24, h + 1.1 * s, z * w * 0.24, 0.95));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(cyl(0.75 * s, 0.8 * s, 0.6 * s, STONE, x * w * 0.4, h + 0.5, z * w * 0.4, 12), dome(0.75 * s, LEAD, x * w * 0.4, h + 0.5 + 0.55 * s, z * w * 0.4));
  // two rows of windows on every side
  for (const a of [0, 1, 2, 3]) for (const y of [0.8, 2.2]) for (const u of [-0.36, -0.18, 0, 0.18, 0.36]) {
    if (a === 0 && y < 1 && u === 0) continue;
    const r = a * Math.PI / 2, d = w / 2 + 0.03;
    g.add(panel(0.5 * s, 0.95 * s, PAL.glass, Math.sin(r) * d + Math.cos(r) * u * w, 0.4 + y * s, Math.cos(r) * d - Math.sin(r) * u * w, r));
  }
  g.add(panel(1.1 * s, 1.9 * s, 0x2b6e78, 0, 0.4, w / 2 + 0.05));
  for (let i = -2; i <= 2; i++) g.add(cyl(0.12 * s, 0.14 * s, 1.9 * s, TRIM, (i + 0.5) * 1.3 * s, 0.3, w / 2 + 1.35 * s, 6), dome(0.62 * s, LEAD, i * 1.3 * s, 0.3 + 2.1 * s, w / 2 + 0.7 * s));
  g.add(cyl(0.12 * s, 0.14 * s, 1.9 * s, TRIM, -2.5 * 1.3 * s, 0.3, w / 2 + 1.35 * s, 6), box(6.7 * s, 0.25, 1.5 * s, STONE, 0, 0.3 + 1.85 * s, w / 2 + 0.75 * s));
  for (const [x, z] of minarets) { const m = minaret(tall * s, 2, Math.max(0.8, s)); m.position.set(x * w, 0, z * w); g.add(m); }
  return g;
}

/** A timber-framed town house whose upper floors lean out over the street (Safranbolu, the Bosphorus shore). */
export function konak(wall: number, roof: number, floors = 2, w = 5, d = 4.4): THREE.Group {
  const g = group(box(w, 1.7, d, PAL.stone, 0, -0.6, 0), panel(1, 1.2, PAL.woodDark, 0, 0, d / 2 + 0.02));
  let y = 1.1;
  for (let f = 0; f < floors; f++, y += 1.75) {
    const o = 0.35 * (f + 1);
    g.add(box(w + o, 1.75, d + o, wall, 0, y, 0), box(w + o + 0.12, 0.14, d + o + 0.12, PAL.woodDark, 0, y, 0));
    for (const a of [0, 1, 2, 3]) {
      const r = a * Math.PI / 2, wide = a % 2 ? d + o : w + o, far = (a % 2 ? w + o : d + o) / 2 + 0.03;
      for (const u of [-0.32, 0, 0.32]) g.add(panel(0.62, 1.05, PAL.glass, Math.sin(r) * far + Math.cos(r) * u * wide, y + 0.4, Math.cos(r) * far - Math.sin(r) * u * wide, r));
    }
  }
  const top = cone(1, 1.5, roof, 0, y, 0, 4); top.rotation.y = Math.PI / 4; top.scale.set((w + 2) * 0.7, 1, (d + 2) * 0.7);
  g.add(box(w + 1.5, 0.14, d + 1.5, PAL.woodDark, 0, y - 0.05, 0), top);
  return g;
}

/** Konya: the turquoise fluted dome of Mevlana over a low stone lodge. */
export function mevlana(): THREE.Group {
  const g = group(box(11, 0.4, 9, PAL.stone, 0, -0.1, 0), box(8, 2.8, 5, STONE, 0, 0.3, -0.6), box(8.3, 0.2, 5.3, TRIM, 0, 3.1, -0.6), panel(1.1, 1.8, PAL.woodDark, 0.6, 0.3, 1.93));
  for (const x of [-3, -1.6, 2.4, 3.4]) g.add(panel(0.7, 1.1, PAL.glass, x, 1.1, 1.93));
  for (const [x, z, r] of [[1, -0.6, 1.5], [3, 0.5, 0.85], [3, -1.7, 0.85], [1, 1.2, 0.6]]) g.add(cyl(r, r, 0.5, TRIM, x, 3.2, z, 14), dome(r, LEAD, x, 3.65, z));
  // the drum and its sixteen flutes
  g.add(cyl(1.55, 1.6, 2.6, 0x2f9f97, -2.2, 3.2, -0.8, 16));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; g.add(cyl(0.27, 0.27, 2.7, i % 2 ? 0x39b3a8 : 0x27857f, -2.2 + Math.sin(a) * 1.5, 3.3, -0.8 + Math.cos(a) * 1.5, 7)); }
  g.add(cyl(1.85, 1.85, 0.25, 0x1f6f78, -2.2, 5.95, -0.8, 16), cone(1.85, 2.9, 0x2f9f97, -2.2, 6.2, -0.8, 16), roundSphere(0.16, PAL.gold, -2.2, 9.2, -0.8, 6));
  const m = minaret(8.4, 1, 0.8); m.position.set(4.4, 0, -2.6); g.add(m);
  // roses round the court
  for (const x of [-4.6, -3.4, 3.2, 4.4]) for (const z of [3.2, 4]) g.add(roundSphere(0.34, x + z > 0 ? 0xd9476a : 0xf07f97, x, 0.55, z, 6));
  return g;
}

/** Van: a rock of an island with the church of Akdamar and almond trees in bloom. */
export function akdamar(): THREE.Group {
  const g = new THREE.Group(), rock = new THREE.IcosahedronGeometry(1, 2), p = rock.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), n = Math.sin(x * 5 + z * 3) * 0.05 + Math.cos(z * 6) * 0.05; p.setXYZ(i, x * (6.2 + n * 9), Math.min(p.getY(i) * 2.4, 1.25 + n * 2), z * (5 + n * 9)); }
  rock.computeVertexNormals();
  const top = rock.clone(); top.scale(0.86, 1.04, 0.86); top.translate(0, 0.09, 0);
  g.add(new THREE.Mesh(rock, mat(0xb9a98b)), new THREE.Mesh(top, mat(0x86b45a)));
  const RED = 0xcf8a62, y = 1.1, church = group(box(3.4, 2.5, 1.7, RED, 0, y, 0), box(1.7, 2.5, 3.4, RED, 0, y, 0), box(3.6, 0.2, 1.9, HONEY2, 0, y + 2.5, 0), box(1.9, 0.2, 3.6, HONEY2, 0, y + 2.5, 0), cyl(1.05, 1.1, 1.8, RED, 0, y + 2.6, 0, 16), cone(1.35, 1.9, 0xa9674a, 0, y + 4.4, 0, 16));
  for (const a of [0, 1, 2, 3]) { const r = a * Math.PI / 2; church.add(panel(0.4, 1, 0x4a3428, Math.sin(r) * 1.72, y + (a ? 0.8 : 0.1), Math.cos(r) * 1.72, r), panel(0.24, 0.7, PAL.glass, Math.sin(r) * 1.08, y + 3.1, Math.cos(r) * 1.08, r)); }
  church.position.set(-0.6, 0, -0.4); church.rotation.y = 0.5; g.add(church);
  for (const [x, z, s] of [[2.8, 1, 0.9], [3.2, -1.2, 0.75], [-3.6, 1.2, 0.8], [1.2, 2.7, 0.7]]) g.add(cyl(0.09, 0.13, 1.1, PAL.trunk, x, 1, z, 5), new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), mat(0xf7c6d6)).translateX(x).translateY(2.4).translateZ(z));
  return g;
}

/** A great head of the terrace: brow, eyes, nose and lips, with the cap of a king or the hair of a goddess. */
function godHead(kind: number): THREE.Group {
  const S1 = 0xdccfb2, S2 = 0xbba985, D = 0x6f6149, h = new THREE.Group();
  h.add(cyl(0.84, 0.74, 1.75, S1, 0, 0, 0, 14), box(0.9, 0.3, 0.4, S1, 0, 0.12, 0.55), box(1.34, 0.2, 0.36, S2, 0, 1.22, 0.62), box(0.28, 0.62, 0.42, S1, 0, 0.64, 0.8), box(0.56, 0.11, 0.14, D, 0, 0.42, 0.8));
  for (const s of [-1, 1]) h.add(box(0.36, 0.2, 0.12, 0xf3ead4, s * 0.36, 0.95, 0.76), box(0.14, 0.16, 0.06, D, s * 0.36, 0.96, 0.82), box(0.2, 0.75, 0.5, S2, s * 0.86, 0.6, 0));
  if (kind === 2) { h.add(cyl(0.98, 0.9, 0.5, S2, 0, 1.6, 0, 14)); for (let i = 0; i < 9; i++) { const a = -1.5 + i * 0.375; h.add(roundSphere(0.2, S2, Math.sin(a) * 0.95, 1.6, Math.cos(a) * 0.95, 6)); } } // Kommagene's goddess, fruit in her hair
  else { h.add(cyl(0.9, 0.9, 0.3, S2, 0, 1.6, 0, 14), cone(0.86, 1.5, S1, 0, 1.9, 0, 14)); if (kind % 2 === 0) { const b = box(1.1, 0.85, 0.5, S2, 0, 0, 0); b.position.set(0, 0.02, 0.5); h.add(b); } }
  return h;
}

/** Nemrut: a gravel tumulus, its row of enthroned gods and the great heads fallen before them. */
export function nemrut(): { tumulus: THREE.Group; heads: THREE.Group } {
  const cap = new THREE.ConeGeometry(12.5, 10, 30, 7), p = cap.attributes.position;
  for (let i = 0; i < p.count; i++) { const n = Math.sin(p.getX(i) * 0.9 + p.getZ(i) * 1.3) * 0.35; p.setXYZ(i, p.getX(i) + n, p.getY(i) + 5, p.getZ(i) + n); }
  cap.computeVertexNormals();
  const tumulus = group(new THREE.Mesh(cap, mat(0xd6c7a6, { surface: 'soil' })));
  const heads = new THREE.Group(), S1 = 0xd5c8ac, S2 = 0xb4a27e;
  heads.add(box(19, 0.9, 10, S2, 0, -0.6, 0.8), box(20, 0.45, 11, S1, 0, -0.75, 0.8), box(17, 1.2, 3.4, S1, 0, 0.2, -2.6));
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 3.4;
    // a throne with a seated body: shoulders, arms on the rests, knees and a robe down to the feet
    heads.add(box(2.7, 3.4, 0.6, S2, x, 1.3, -4), box(1.7, 1.9, 1, S1, x, 2.4, -3.3), box(2.2, 0.6, 1.05, S1, x, 3.9, -3.3), box(1.9, 1.1, 1.9, S1, x, 1.3, -2.4), box(1.7, 1.3, 0.6, S2, x, 0.6, -1.25));
    for (const s of [-1, 1]) heads.add(box(0.45, 0.5, 1.9, S2, x + s * 1.15, 2.3, -2.5), box(0.5, 0.3, 0.7, S1, x + s * 0.4, 0.3, -0.7));
    const h = godHead(i); h.scale.setScalar(1.75); h.position.set(x + (i % 2 ? 0.25 : -0.2), 0.75, 3 + (i % 2) * 0.9); h.rotation.set(-0.42, (i - 2) * -0.12, (i % 2 ? 1 : -1) * 0.06); heads.add(h);
  }
  // the eagle at one end, the lion at the other
  heads.add(box(1.3, 2, 1.3, S1, -9, 0.3, 0.4), roundSphere(0.62, S1, -9, 2.7, 0.6, 8), cone(0.26, 0.7, S2, -9, 2.35, 1.2, 5), box(1.5, 1.6, 1.8, S1, 9, 0.3, 0.2), roundSphere(1.05, S2, 9, 2.4, 0.8, 9), roundSphere(0.62, S1, 9, 2.35, 1.4, 8));
  return { tumulus, heads };
}

/** Bodrum: white cubes with blue doors, bougainvillea over the walls, and a windmill on the rise. */
export function bodrum(): THREE.Group {
  const g = new THREE.Group(), white = 0xfbfaf4, blue = 0x2f7fc4, pink = 0xd9418f;
  for (const [x, z, w, d, h, a] of [[-4.6, -2.6, 4.4, 4, 2.6, 0], [0.2, -4, 4, 4, 3.6, 0.1], [4.8, -2.4, 4.6, 4, 2.6, -0.08], [-2.4, 2.4, 4.2, 3.6, 2.3, 0.08], [3.4, 2.8, 3.8, 3.4, 2.4, -0.05]]) {
    const b = group(box(w, h + 0.8, d, white, 0, -0.8, 0), box(w + 0.16, 0.2, d + 0.16, white, 0, h, 0), box(w - 0.5, 0.06, d - 0.5, 0xe9e2d2, 0, h + 0.17, 0), panel(0.85, 1.5, blue, w * 0.24, 0, d / 2 + 0.03), box(1, 0.6, 1, white, -w * 0.25, h + 0.1, -d * 0.2));
    for (const s of [-1, 1]) b.add(panel(0.7, 0.8, PAL.glass, -w * 0.22, 1, s * (d / 2 + 0.03), s < 0 ? Math.PI : 0), panel(0.7, 0.8, PAL.glass, s * (w / 2 + 0.03), 1, 0, s * Math.PI / 2), box(0.12, 0.85, 0.06, blue, -w * 0.22 + s * 0.46, 1, d / 2 + 0.05));
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42 + (i % 2) * 0.12, 0), mat(pink)); f.position.set(w / 2 - 0.1 - i * 0.42, h - 0.1 - i * 0.18, d / 2 + 0.12); b.add(f); }
    b.position.set(x, 0, z); b.rotation.y = a; g.add(b);
  }
  return g;
}
/** The white tower of an Aegean windmill; `sails` turns. */
export function aegeanMill(): { group: THREE.Group; sails: THREE.Group } {
  const g = group(cyl(1.7, 2, 4.4, 0xfbfaf4, 0, -0.6, 0, 16), cone(2.05, 1.5, 0x9a7348, 0, 3.8, 0, 16), panel(0.8, 1.5, 0x2f7fc4, 0, 0, 1.94)), sails = new THREE.Group();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, arm = box(0.07, 2.7, 0.07, PAL.woodDark, 0, 0, 0), c = box(0.75, 1.5, 0.03, 0xfff8ec, 0.36, 1.1, 0), o = group(arm, c); o.rotation.z = a; sails.add(o); }
  sails.position.set(0, 3.5, 2.1); g.add(sails);
  return { group: g, sails };
}

/** Efes: the two-storey front of the library of Celsus. */
export function celsus(): THREE.Group {
  const g = new THREE.Group(), M = 0xf0e6cf, M2 = 0xd8c9a8, D = 0x7a6a52;
  for (let i = 0; i < 4; i++) g.add(box(13.4 - i * 0.5, 0.28, 5.4 - i * 0.6, i % 2 ? M : M2, 0, i * 0.28 - 0.3, 0.4 - i * 0.05));
  g.add(box(11.4, 5.2, 0.9, M2, 0, 0.8, -1), box(9.4, 3.6, 0.8, M2, 0, 6, -1.05));
  for (const x of [-3.4, 0, 3.4]) g.add(panel(1.25, 2.9, D, x, 0.8, -0.52), panel(1, 1.5, D, x, 6.8, -0.62));
  // paired columns: four pairs below, three above set over the gaps
  for (const x of [-5, -1.75, 1.75, 5]) { for (const s of [-0.5, 0.5]) g.add(cyl(0.22, 0.26, 3.9, M, x + s, 1.1, 0.7, 9), box(0.62, 0.3, 0.62, M2, x + s, 0.8, 0.7), box(0.66, 0.34, 0.66, M, x + s, 5, 0.7)); g.add(box(1.9, 0.6, 2, M, x, 5.35, 0.1)); g.add(cyl(0.28, 0.36, 1.7, 0xf7f0e0, x, 1.5, -0.2, 8), roundSphere(0.24, 0xf7f0e0, x, 3.35, -0.2, 7)); }
  for (const x of [-3.4, 0, 3.4]) { for (const s of [-0.75, 0.75]) g.add(cyl(0.17, 0.2, 2.5, M, x + s, 6.2, 0.5, 8)); g.add(box(2.2, 0.4, 1.7, M, x, 8.7, -0.1)); const t = cone(1.35, 0.9, M2, x, 9.1, -0.1, x === 0 ? 14 : 4); if (x) t.rotation.y = Math.PI / 4; t.scale.z = 0.7; g.add(t); }
  g.add(box(11.8, 0.3, 1.4, M, 0, 5.7, -0.9), box(9.8, 0.35, 1.3, M, 0, 9.5, -1));
  // blocks that came down with the years
  for (const [x, z, a] of [[-6.6, 3.4, 0.4], [6.4, 3, 1], [5, 4.2, 0.2]]) { const c = cyl(0.32, 0.32, 1.5, M, 0, 0, 0, 9); c.rotation.set(Math.PI / 2, 0, a); c.position.set(x, 0.2, z); g.add(c); }
  return g;
}

/** Ağrı: İshak Paşa's palace of honey stone, its striped dome and one minaret. */
export function ishakPasa(): THREE.Group {
  const g = group(box(14, 3.2, 10, HONEY2, 0, -2.9, 0), box(12.6, 2.6, 1, HONEY, 0, 0.3, 4.3), box(1, 2.6, 8.6, HONEY, -5.9, 0.3, 0), box(1, 2.6, 8.6, HONEY, 5.9, 0.3, 0), box(5.2, 3.6, 4.6, HONEY, -3, 0.3, -2), box(5.6, 2.9, 4, HONEY2, 2.8, 0.3, -2.2));
  g.add(box(3, 4.6, 1.5, HONEY, 0, 0.3, 4.4), panel(1.4, 2.8, 0x4a3524, 0, 0.3, 5.18), panel(1.9, 0.3, 0x7a4a2c, 0, 3.4, 5.19), box(3.2, 0.3, 1.7, HONEY2, 0, 4.9, 4.4));
  g.add(cyl(1.75, 1.8, 1.4, 0xeed3a2, -3, 3.9, -2, 16), dome(1.75, 0xd2a86c, -3, 5.3, -2, 1.05), roundSphere(0.14, PAL.gold, -3, 7.2, -2, 6), cone(1.1, 1.8, HONEY2, 3.4, 3.2, -2.2, 8));
  for (let i = 0; i < 9; i++) g.add(cyl(0.42, 0.42, 0.8, i % 2 ? 0xb9763f : 0xf0d9ac, -5.4, 3 + i * 0.8, -4, 9)); // the striped minaret
  g.add(cyl(0.75, 0.45, 0.3, HONEY2, -5.4, 8.6, -4, 9), cyl(0.33, 0.33, 1.2, 0xf0d9ac, -5.4, 8.9, -4, 9), cone(0.5, 1.1, 0x8a7a68, -5.4, 10.1, -4, 9));
  for (const x of [-4.6, -3, 3, 4.6]) g.add(panel(0.6, 1, PAL.glass, x, 1.1, 4.82));
  for (const z of [-2.4, 0, 2.4]) for (const s of [-1, 1]) g.add(panel(0.6, 1, PAL.glass, s * 6.43, 1.1, z, s * Math.PI / 2));
  return g;
}

/** The ark that came to rest on Ağrı: a weathered hull, half out of the snow. */
export function ark(): THREE.Group {
  const hull = new THREE.CylinderGeometry(1, 1, 11, 9, 8, true, Math.PI / 2, Math.PI), p = hull.attributes.position;
  for (let i = 0; i < p.count; i++) { const f = Math.abs(p.getY(i)) / 5.5, k = Math.sqrt(1 - f * f * 0.93); p.setX(i, p.getX(i) * 2.3 * k); p.setZ(i, p.getZ(i) * 2.6 * (0.45 + k * 0.55) + f * f * -1.1); }
  hull.rotateX(Math.PI / 2); hull.rotateY(Math.PI / 2); hull.computeVertexNormals();
  const body = new THREE.Mesh(hull, mat(0x8a5f3a, { side: THREE.DoubleSide }));
  const g = group(body, box(8.6, 0.2, 3.7, PAL.plank, 0, -0.15, 0), box(5.2, 1.7, 2.5, 0x9b6c42, 0, 0, 0));
  for (const s of [-1, 1]) { const r = box(5.8, 0.14, 1.75, 0x6b482b, 0, 0, 0); r.position.set(0, 2.1, s * 0.75); r.rotation.x = s * 0.5; g.add(r); for (const x of [-1.8, 0, 1.8]) g.add(panel(0.6, 0.7, 0x3b2a1e, x, 0.6, s * 1.27, s < 0 ? Math.PI : 0)); }
  return g;
}

/** Harran: a cluster of beehive houses of sun-dried mud round a court. */
export function harran(): THREE.Group {
  const g = new THREE.Group(), pts = [[1.75, 0], [1.72, 1.5], [1.5, 2.5], [1.05, 3.5], [0.5, 4.3], [0.22, 4.6]].map(([x, y]) => new THREE.Vector2(x, y)), hive = new THREE.LatheGeometry(pts, 14);
  for (const [x, z, s] of [[-4.8, -3, 1], [-1.4, -4, 1.15], [2.1, -3.7, 1], [5.3, -2.2, 0.9], [-5.6, 0.7, 0.95], [5.6, 1.5, 1], [-4, 4, 0.8]]) {
    const h = group(new THREE.Mesh(hive, mat(0xdcae76)), box(3.3, 1.7, 3.3, 0xd3a269, 0, -0.3, 0), cyl(0.3, 0.3, 0.12, 0x6a4a2e, 0, 4.56, 0, 8));
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) h.add(panel(r ? 0.4 : 0.85, r ? 0.45 : 1.3, r ? PAL.glass : 0x5a3a24, Math.sin(r) * 1.68, r ? 0.75 : 0, Math.cos(r) * 1.68, r));
    h.scale.setScalar(s); h.position.set(x, 0, z); h.rotation.y = -Math.sign(x) * Math.min(1, Math.abs(x) / 6); g.add(h);
  }
  g.add(cyl(0.7, 0.8, 0.7, 0xc08f5c, 0, 0, 0.4, 10), cyl(0.5, 0.5, 0.05, 0x3a9aa8, 0, 0.66, 0.4, 10), box(2.6, 0.06, 1.8, 0xb8323a, 1, 0.02, 3.2), box(2, 0.07, 1.2, 0xf5c23e, 1, 0.03, 3.2));
  return g;
}

/** Göbeklitepe: rings of T-shaped pillars, older than any town, with beasts cut into them. */
export function gobekli(): THREE.Group {
  const g = new THREE.Group(), S = 0xd9c49c, S2 = 0xbfa87e;
  g.add(cyl(6.6, 6.8, 0.3, 0xcfae78, 0, -0.22, 0, 24));
  const pillar = (h: number, x: number, z: number, a: number) => { const t = group(box(0.55, h, 1.15, S, 0, -0.2, 0), box(0.62, h * 0.24, 1.95, S2, 0, h - 0.25, 0), box(0.06, 0.4, 0.55, 0x8d7650, 0.3, h * 0.55, 0), box(0.06, 0.4, 0.55, 0x8d7650, -0.3, h * 0.55, 0)); t.position.set(x, 0, z); t.rotation.y = a; g.add(t); };
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.3;
    pillar(2.6 + (i % 3) * 0.25, Math.sin(a) * 5.2, Math.cos(a) * 5.2, a + Math.PI / 2);
    const b = a + Math.PI / 11; const w = box(2.4, 1.1, 0.8, S2, 0, -0.1, 0); w.position.x = Math.sin(b) * 5.5; w.position.z = Math.cos(b) * 5.5; w.rotation.y = b; g.add(w);
  }
  pillar(4.4, -1.1, 0, 0.2); pillar(4.4, 1.1, 0, -0.1);
  return g;
}

/** Truva: the wooden horse on its wheels, a ladder up to the hatch. */
export function trojanHorse(): THREE.Group {
  const W = PAL.wood, L = PAL.woodLight, D = PAL.woodDark, g = new THREE.Group();
  g.add(box(3.4, 0.4, 7.4, D, 0, 0.7, 0));
  for (const x of [-1.8, 1.8]) for (const z of [-2.6, 2.6]) { const w = cyl(0.85, 0.85, 0.4, L, 0, -0.2, 0, 14); w.rotation.z = Math.PI / 2; const o = group(w, box(0.46, 0.3, 0.3, D, 0, -0.15, 0)); o.position.set(x, 0.75, z); g.add(o); }
  for (const x of [-0.95, 0.95]) for (const z of [-2.1, 2.1]) g.add(box(0.62, 3.2, 0.75, W, x, 1.1, z));
  // the barrel of the body, planked, with a roofed hatch
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8, b = box(1.15, 0.3, 5.6, i % 2 ? W : L, 0, 0, 0); b.position.set(Math.sin(a) * 1.35, 5.35 + Math.cos(a) * 1.35, 0); b.rotation.z = -a; g.add(b); }
  for (const z of [-2.5, 2.5]) { const c = cyl(1.4, 1.4, 0.5, D, 0, 0, 0, 8); c.rotation.x = Math.PI / 2; c.position.set(0, 5.35, z - 0.25); g.add(c); }
  for (const s of [-1, 1]) for (const z of [-1.4, 0, 1.4]) g.add(panel(0.65, 0.55, 0x3b2a1e, s * 1.52, 5.1, z, s * Math.PI / 2));
  const neck = box(1.15, 3.7, 1.5, W, 0, 0, 0); neck.position.set(0, 5.9, 2.3); neck.rotation.x = 0.5;
  const head = box(1.05, 1.1, 2.4, L, 0, 0, 0); head.position.set(0, 8.75, 4.5); head.rotation.x = 0.35;
  g.add(neck, head);
  for (let i = 0; i < 6; i++) { const m = box(0.35, 0.9, 0.5, D, 0, 0, 0); m.position.set(0, 6.5 + i * 0.55, 1.75 + i * 0.32); m.rotation.x = 0.5; g.add(m); }
  for (const x of [-0.35, 0.35]) g.add(cone(0.2, 0.7, D, x, 9.7, 3.7, 4), box(0.1, 0.22, 0.3, 0x3b2a1e, x * 1.6, 9, 4.6));
  const tail = box(0.35, 2.6, 0.45, D, 0, 0, 0); tail.position.set(0, 3.6, -3.3); tail.rotation.x = 0.2; g.add(tail);
  for (const s of [-0.35, 0.35]) { const r = box(0.12, 4.8, 0.12, L, 0, 0, 0); r.position.set(2.75, 0, s); r.rotation.z = 0.28; g.add(r); }
  for (let i = 0; i < 8; i++) g.add(box(0.1, 0.08, 0.8, L, 2.65 - i * 0.16, 0.5 + i * 0.55, 0));
  return g;
}

/** Mardin: flat-roofed honey stone houses that climb the hill, arches in every wall. */
export function mardinHouse(w: number, h: number, d: number): THREE.Group {
  const g = group(box(w, h + 2, d, HONEY, 0, -2, 0), box(w + 0.24, 0.24, d + 0.24, HONEY2, 0, h, 0), box(w * 0.55, h * 0.6, d * 0.6, 0xecd09c, -w * 0.18, h, -d * 0.15), box(w * 0.55 + 0.2, 0.18, d * 0.6 + 0.2, HONEY2, -w * 0.18, h * 1.6, -d * 0.15), panel(0.9, 1.5, 0x5a3a24, w * 0.28, 0, d / 2 + 0.03));
  for (const x of [-0.3, -0.02]) g.add(panel(0.62, 1.05, PAL.glass, x * w, h * 0.4, d / 2 + 0.03), panel(0.86, 0.16, HONEY2, x * w, h * 0.4 + 1.08, d / 2 + 0.05));
  for (const s of [-1, 1]) g.add(panel(0.62, 1.05, PAL.glass, s * (w / 2 + 0.03), h * 0.4, 0, s * Math.PI / 2));
  return g;
}

/** A horse in harness; legs in pairs for the trot. */
export function horse(coat: number): { group: THREE.Group; legs: THREE.Group[] } {
  const mane = 0x3b2a20, g = new THREE.Group(), body = roundSphere(0.62, coat, 0, 1.42, 0, 10);
  body.scale.set(0.8, 0.95, 1.75);
  const neck = cyl(0.2, 0.34, 1.15, coat, 0, 0, 0, 7); neck.position.set(0, 1.62, 0.85); neck.rotation.x = 0.65;
  const head = box(0.32, 0.36, 0.8, coat, 0, 0, 0); head.position.set(0, 2.3, 1.6); head.rotation.x = 0.5;
  const crest = box(0.12, 1.15, 0.24, mane, 0, 0, 0); crest.position.set(0, 1.75, 0.68); crest.rotation.x = 0.65;
  const tail = box(0.16, 0.95, 0.18, mane, 0, 0, 0); tail.position.set(0, 0.85, -1.12); tail.rotation.x = 0.2;
  g.add(body, neck, head, crest, tail, box(1.08, 0.14, 0.16, PAL.red, 0, 1.75, 0.35));
  const legs = [[-0.28, 0.62], [0.28, 0.62], [-0.28, -0.62], [0.28, -0.62]].map(([x, z]) => { const l = group(cyl(0.1, 0.09, 1.2, coat, 0, -1.2, 0, 6), cyl(0.11, 0.12, 0.14, mane, 0, -1.22, 0, 6)); l.position.set(x, 1.22, z); g.add(l); return l; });
  g.traverse((o) => { o.castShadow = true; });
  return { group: g, legs };
}
