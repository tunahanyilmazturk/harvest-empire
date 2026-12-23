import * as THREE from 'three';
import { COSMETICS, COSMETIC_MAP } from '../../data';
import type { Effects } from '../Effects';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cached, cone, cyl, group, mesh, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeTruck } from '../models';
import { mergeParts } from '../models/mergeStatic';
import { makeSwayMaterial } from '../shaders';
import type { Prop } from './footpaths';
import { styledPart } from './lotDecor';
import { terrainHeight } from './terrain';
import { SQUARE } from './village';

/**
 * The bazaar's goods (v0.58). Every decoration is a small model of its own,
 * built when it is first shown; looks (flowers, trees, trucks, balloon) are
 * colours handed to the views that draw those things.
 */
interface Piece { g: THREE.Group; moving?: THREE.Object3D[]; update?: (t: number, dt: number) => void }

const NAVY = 0x1f4fa8, SKY = 0x7cc8ee;
const GAY = [PAL.red, PAL.yellow, 0x3f9bd0, PAL.roofGreen, 0x9a6fd0, PAL.orange];
/** Light bulbs: the lamplight map finds them by this colour. */
const bulb = () => mat(PAL.yellow, { emissive: 0x806010 });
const both = (c: number) => mat(c, { side: THREE.DoubleSide });
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0): T => { o.position.set(x, y, z); o.rotation.y = ry; return o; };

/** A bar from a to b. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, color: number | THREE.Material): THREE.Mesh {
  const d = b.clone().sub(a), m = mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), color);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** An evil-eye bead of radius r, facing +z and -z. */
function eye(r: number): THREE.Group {
  const g = new THREE.Group();
  [[1, 0.3, NAVY], [0.66, 0.36, 0xffffff], [0.44, 0.42, SKY], [0.2, 0.48, PAL.black]].forEach(([k, d, c]) => {
    const m = cyl(r * k, r * k, r * d, c, 0, 0, 0, 18); m.position.y = 0; m.rotation.x = Math.PI / 2; g.add(m);
  });
  return g;
}

function pinwheels(): Piece {
  const g = new THREE.Group(), wheels: THREE.Group[] = [];
  const blade = cached('pinblade', () => { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.5, 0.06, 0.16, 0.42, 0.44, 0, 0, 0, 0, 0.42, 0.44, 0, 0.05, 0.3, 0.1], 3)); s.computeVertexNormals(); return s; });
  [[-1.5, 0.5, 1.5], [-0.6, -0.8, 2.1], [0.3, 0.7, 1.3], [1.1, -0.5, 1.8], [1.7, 0.8, 1.45], [-1.9, -0.7, 1.2]].forEach(([x, z, h], i) => {
    const w = new THREE.Group();
    for (let k = 0; k < 6; k++) { const b = mesh(blade, both(GAY[(i + (k % 2) * 3) % 6])); b.rotation.z = (k * Math.PI) / 3; w.add(b); }
    w.add(sphere(0.08, PAL.white, 0, 0, 0.1, 1));
    at(w, x, h, z + 0.08); wheels.push(w);
    g.add(cyl(0.035, 0.045, h, PAL.white, x, 0, z, 6), w);
  });
  const leaf = mat(0x5aa545);
  for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 0.5 + (k % 5) * 0.4, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.7; g.add(sphere(0.16, leaf, x, 0.1, z, 0), sphere(0.09, GAY[k % 6], x, 0.27, z, 0)); }
  return { g, moving: wheels, update: (t) => wheels.forEach((w, i) => { w.rotation.z = -t * (1.6 + i * 0.35) - Math.sin(t * 0.7 + i) * 0.8; }) };
}

function cat(color: number, lying = false): THREE.Group {
  const g = new THREE.Group(), body = sphere(0.2, color, 0, lying ? 0.13 : 0.24, 0, 2);
  body.scale.set(0.85, lying ? 0.7 : 1.25, lying ? 1.6 : 1);
  const hy = lying ? 0.28 : 0.56, hz = lying ? 0.3 : 0.08;
  g.add(body, sphere(0.15, color, 0, hy, hz, 2));
  for (const s of [-1, 1]) g.add(cone(0.055, 0.12, color, s * 0.08, hy + 0.1, hz, 4), sphere(0.022, PAL.black, s * 0.055, hy + 0.02, hz + 0.135, 0));
  g.add(sphere(0.02, PAL.pink, 0, hy - 0.03, hz + 0.15, 0));
  return g;
}
function cats(): Piece {
  const g = new THREE.Group();
  g.add(box(1.5, 0.9, 1.1, PAL.cream, -0.3, 0.12, -0.3), box(1.7, 0.12, 1.3, PAL.woodDark, -0.3, 0, -0.3), box(0.42, 0.5, 0.06, PAL.black, -0.55, 0.14, 0.26));
  for (const s of [-1, 1]) { const r = box(1.02, 0.1, 1.4, PAL.red, -0.3 + s * 0.42, 1.2, -0.3); r.rotation.z = -s * 0.65; g.add(r); }
  const plate = eye(0.13); at(plate, 0.05, 0.72, 0.27); g.add(plate);
  g.add(cyl(0.2, 0.16, 0.1, 0x3f9bd0, 0.35, 0, 0.75, 10), cyl(0.16, 0.16, 0.03, 0xd98e3f, 0.35, 0.08, 0.75, 10));
  g.add(at(cat(0xe08a3c), 0.95, 0, 0.55, -0.5), at(cat(0x4a4a50, true), -0.95, 0, 0.8, 0.9), at(cat(0xf3ead8), -0.2, 1.42, -0.3, 0.3));
  const tail = group(sphere(0.05, 0xe08a3c, 0, 0.05, 0, 0), rod(V(0, 0.05, 0), V(0, 0.42, -0.1), 0.035, 0xe08a3c)); at(tail, 0.98, 0.05, 0.36); g.add(tail);
  return { g, moving: [tail], update: (t) => { tail.rotation.z = Math.sin(t * 1.7) * 0.5; } };
}

/** Six poles round the square with lines zigzagging between them, clear of its middle. */
function overSquare(hang: (g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, line: number) => void): Piece {
  const g = new THREE.Group(), X = SQUARE.hx - 0.2, Z = SQUARE.hz - 0.2, H = 4.4;
  const p = [[-X, -Z], [0, Z], [X, -Z], [-X, Z], [0, -Z], [X, Z]].map(([x, z]) => V(x, H, z));
  for (const q of p) g.add(cyl(0.06, 0.09, H + 0.1, PAL.white, q.x, 0, q.z, 7), sphere(0.13, PAL.gold, q.x, H + 0.15, q.z, 1));
  [[0, 1], [1, 2], [3, 4], [4, 5]].forEach(([a, b], i) => hang(g, p[a], p[b], i));
  return { g };
}
/** Points along a slack line. */
function slack(a: THREE.Vector3, b: THREE.Vector3, n: number, sag: number): THREE.Vector3[] {
  return Array.from({ length: n + 1 }, (_, k) => { const f = k / n, v = a.clone().lerp(b, f); v.y -= Math.sin(f * Math.PI) * sag; return v; });
}
const cord = (g: THREE.Group, pts: THREE.Vector3[], c: number) => { for (let k = 1; k < pts.length; k++) g.add(rod(pts[k - 1], pts[k], 0.018, c)); };
function bunting(): Piece {
  const flag = cached('flag', () => { const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([-0.22, 0, 0, 0.22, 0, 0, 0, -0.5, 0], 3)); s.computeVertexNormals(); return s; });
  return overSquare((g, a, b, line) => {
    const pts = slack(a, b, 14, 0.7), yaw = Math.atan2(-(b.z - a.z), b.x - a.x);
    cord(g, pts, PAL.white);
    for (let k = 1; k < 14; k++) { const f = mesh(flag, both(GAY[(k + line) % 6])); f.position.copy(pts[k]); f.rotation.y = yaw; g.add(f); }
  });
}
function lanterns(): Piece {
  const glow = bulb();
  return overSquare((g, a, b) => {
    const pts = slack(a, b, 12, 0.8);
    cord(g, pts, 0x2f3a35);
    for (let k = 1; k < 12; k++) g.add(cyl(0.05, 0.05, 0.08, 0x2f3a35, pts[k].x, pts[k].y - 0.08, pts[k].z, 5), roundSphere(0.12, glow, pts[k].x, pts[k].y - 0.18, pts[k].z, 8));
  });
}

function kite(k: number): THREE.Group {
  const g = new THREE.Group(), c1 = GAY[k * 2 % 6], c2 = GAY[(k * 2 + 1) % 6];
  const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute([0, 1.2, 0, -0.85, 0.2, 0, 0, 0.2, 0.18, 0, 0.2, 0.18, 0.85, 0.2, 0, 0, -1.3, 0], 3)); s.setIndex([0, 1, 2, 3, 4, 0]); s.computeVertexNormals();
  const l = s.clone(); l.setIndex([1, 5, 2, 4, 3, 5]); l.computeVertexNormals();
  g.add(mesh(s, both(c1)), mesh(l, both(c2)));
  for (let n = 0; n < 5; n++) { const b = box(0.36, 0.12, 0.03, n % 2 ? c1 : c2, Math.sin(n * 1.1) * 0.25, -1.75 - n * 0.42, 0); b.rotation.z = Math.sin(n * 2) * 0.5; g.add(b); }
  g.add(rod(V(0, -1.3, 0), V(0.1, -3.6, 0), 0.015, PAL.white));
  return g;
}
function kites(): Piece {
  const g = new THREE.Group(), list = [0, 1, 2].map((k) => { const o = kite(k); g.add(o); return o; });
  const home = [[-31, 15, -2], [-25, 18, 4], [-36, 17, 6]];
  const update = (t: number) => list.forEach((o, k) => {
    o.position.set(home[k][0] + Math.sin(t * 0.35 + k * 2) * 3, home[k][1] + Math.sin(t * 0.8 + k) * 0.9, home[k][2] + Math.cos(t * 0.28 + k) * 2);
    o.rotation.set(-0.35, 0.6 + Math.sin(t * 0.4 + k) * 0.3, Math.sin(t * 1.1 + k * 1.7) * 0.28);
  });
  update(0);
  return { g, moving: list, update };
}

function gazebo(): Piece {
  const g = new THREE.Group(), R = 2.2;
  g.add(cyl(2.75, 2.85, 0.2, PAL.stone, 0, 0, 0, 6), cyl(2.55, 2.55, 0.08, PAL.plank, 0, 0.2, 0, 6), cyl(3, 3, 0.16, PAL.woodDark, 0, 2.75, 0, 6), cone(3.15, 1.3, PAL.roofOrange, 0, 2.9, 0, 6), sphere(0.16, PAL.gold, 0, 4.25, 0, 1));
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, b = a + Math.PI / 3, p = V(Math.sin(a) * R, 0, Math.cos(a) * R), q = V(Math.sin(b) * R, 0, Math.cos(b) * R);
    g.add(cyl(0.1, 0.12, 2.6, PAL.wood, p.x, 0.25, p.z, 8));
    if (k === 0) continue; // the way in
    const m = p.clone().lerp(q, 0.5), yaw = (a + b) / 2, len = p.distanceTo(q) - 0.2;
    g.add(at(group(box(len, 0.08, 0.06, PAL.wood, 0, 0.75, 0.1), box(len, 0.3, 0.5, PAL.woodDark, 0, 0, -0.18), box(len, 0.14, 0.52, k % 2 ? PAL.red : 0x2f8f8a, 0, 0.3, -0.18), box(len * 0.42, 0.34, 0.12, PAL.cream, k % 2 ? 0.4 : -0.4, 0.44, 0.02)), m.x, 0.28, m.z, yaw));
  }
  g.add(cyl(0.5, 0.42, 0.42, PAL.wood, 0, 0.28, 0, 10), cyl(0.55, 0.55, 0.06, PAL.gold, 0, 0.7, 0, 14), cyl(0.09, 0.13, 0.22, PAL.metal, 0, 0.76, 0, 8), sphere(0.06, PAL.red, 0.25, 0.8, 0.1, 1), sphere(0.06, PAL.red, -0.22, 0.8, 0.15, 1));
  const lamp = roundSphere(0.17, bulb(), 0, 2.45, 0, 8); g.add(lamp, cyl(0.02, 0.02, 0.25, PAL.black, 0, 2.6, 0, 4));
  return { g };
}

function hodja(): Piece {
  const g = new THREE.Group(), GREY = 0x8d8a88, DARK = 0x6b6866, ROBE = 0x2f8f5a;
  g.add(box(3, 0.25, 2, PAL.stone, 0, 0, 0), box(2.6, 0.55, 1.6, 0xe6dcc4, 0, 0.22, 0), box(1.1, 0.28, 0.06, PAL.gold, 0, 0.36, 0.82));
  const d = new THREE.Group(); d.position.y = 0.77;
  const body = roundSphere(0.42, GREY, 0, 0.85, 0, 12); body.scale.set(1.75, 0.95, 0.95); d.add(body);
  for (const [x, z] of [[-0.45, -0.2], [-0.45, 0.2], [0.45, -0.2], [0.45, 0.2]]) d.add(cyl(0.085, 0.07, 0.62, GREY, x, 0.04, z, 7), cyl(0.09, 0.1, 0.1, DARK, x, 0, z, 7));
  const neck = cyl(0.17, 0.24, 0.62, GREY, 0.78, 0.92, 0, 8); neck.rotation.z = -0.65; d.add(neck);
  const head = roundSphere(0.21, GREY, 1.1, 1.42, 0, 10); head.scale.set(1.5, 0.95, 0.9); head.rotation.z = -0.35; d.add(head);
  d.add(sphere(0.13, 0xe9e2d6, 1.33, 1.34, 0, 2));
  for (const s of [-1, 1]) { const e = cone(0.075, 0.46, GREY, 0.96, 1.5, s * 0.13, 6); e.rotation.x = s * 0.35; d.add(e, sphere(0.03, PAL.black, 1.2, 1.5, s * 0.17, 0)); }
  d.add(rod(V(-0.7, 0.95, 0), V(-0.95, 0.5, 0), 0.03, DARK), sphere(0.08, DARK, -0.96, 0.46, 0, 1));
  d.add(box(0.8, 0.07, 0.86, PAL.red, 0, 1.2, 0), box(0.8, 0.4, 0.05, PAL.red, 0, 0.85, 0.42), box(0.8, 0.4, 0.05, PAL.red, 0, 0.85, -0.42));
  // he sits the wrong way round, looking back over the tail
  const robe = cyl(0.24, 0.42, 0.72, ROBE, 0, 1.24, 0, 12);
  d.add(robe, cyl(0.29, 0.31, 0.1, PAL.gold, 0, 1.5, 0, 12), roundSphere(0.21, PAL.skin, 0, 2.12, 0, 12));
  const beard = roundSphere(0.17, 0xffffff, -0.12, 1.98, 0, 10); beard.scale.set(0.8, 1.25, 1); d.add(beard);
  for (const s of [-1, 1]) { d.add(sphere(0.026, PAL.black, -0.19, 2.17, s * 0.075, 0), rod(V(0, 1.8, s * 0.24), V(-0.36, 1.5, s * 0.2), 0.075, ROBE), sphere(0.07, PAL.skin, -0.38, 1.48, s * 0.19, 1)); const l = cyl(0.1, 0.09, 0.55, 0x3e4a6e, -0.1, 0.8, s * 0.48, 7); d.add(l, box(0.26, 0.1, 0.14, 0x7a3b22, -0.18, 0.72, s * 0.49)); }
  d.add(sphere(0.04, PAL.skin, -0.215, 2.1, 0, 1));
  const turban = roundSphere(0.34, 0xffffff, 0, 2.38, 0, 14); turban.scale.y = 0.72; d.add(turban, cone(0.15, 0.26, ROBE, 0, 2.52, 0, 10));
  g.add(d);
  return { g };
}

function beadtree(): Piece {
  const g = new THREE.Group(), hung: THREE.Group[] = [];
  const trunk = new THREE.Mesh(trunkGeometry(0.16, 0.34, 2.6, 4, 1.1, 5), mat(PAL.trunk)); trunk.castShadow = true;
  g.add(trunk, cyl(1.7, 1.8, 0.16, PAL.stone, 0, 0, 0, 14), cyl(1.5, 1.5, 0.05, PAL.grassDark, 0, 0.15, 0, 14));
  const leaf = makeSwayMaterial(0x8fa86a, 0.02, false, 'evergreen');
  [[0, 3.2, 0, 1.15], [0.95, 2.8, 0.3, 0.8], [-0.9, 2.9, -0.2, 0.85], [0.1, 2.75, 0.95, 0.7]].forEach(([x, y, z, r], i) => { const m = new THREE.Mesh(crownGeometry(r, 0.72, 21 + i), leaf); m.position.set(x, y, z); m.castShadow = true; g.add(m); });
  for (let k = 0; k < 11; k++) {
    const a = k * 2.399, r = 0.9 + (k % 3) * 0.36, drop = 0.5 + (k % 4) * 0.22, h = new THREE.Group(), e = eye(0.17 + (k % 2) * 0.05);
    e.position.y = -drop; h.add(rod(V(0, 0, 0), V(0, -drop, 0), 0.014, PAL.white), e);
    at(h, Math.cos(a) * r, 2.65, Math.sin(a) * r, 0.6); hung.push(h); g.add(h);
  }
  return { g, moving: hung, update: (t) => hung.forEach((h, k) => { h.rotation.z = Math.sin(t * 1.2 + k) * 0.13; }) };
}

function pond(): Piece {
  const g = new THREE.Group(), ducks: THREE.Group[] = [];
  const water = cyl(3.1, 3.1, 0.1, 0x5fc0dc, 0, 0.1, 0, 28); water.castShadow = false;
  g.add(cyl(3.3, 3.4, 0.14, PAL.stoneDark, 0, 0, 0, 28), water);
  for (let k = 0; k < 24; k++) { const a = (k * Math.PI) / 12, s = sphere(0.3 + (k % 3) * 0.06, k % 2 ? PAL.stone : 0xd8d0c0, Math.cos(a) * 3.25, 0.16, Math.sin(a) * 3.25, 1); s.scale.y = 0.65; s.rotation.y = k; g.add(s); }
  [[1.5, 0.9, 0.5], [2, 0.1, 0.36], [-1.6, -1.2, 0.5], [-0.9, -1.9, 0.38], [-2, 0.9, 0.42], [0.6, 2.1, 0.4]].forEach(([x, z, r], i) => {
    g.add(cyl(r, r, 0.04, 0x4f9a45, x, 0.2, z, 10));
    if (i % 2) return;
    for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3, p = sphere(0.1, i ? PAL.pink : 0xffffff, x + Math.cos(a) * 0.13, 0.31, z + Math.sin(a) * 0.13, 1); p.scale.y = 1.4; g.add(p); }
    g.add(sphere(0.08, PAL.yellow, x, 0.36, z, 1));
  });
  for (let k = 0; k < 9; k++) { const x = -2.3 + (k % 3) * 0.2, z = -1.9 + Math.floor(k / 3) * 0.22, h = 1 + (k % 4) * 0.2; g.add(cyl(0.02, 0.03, h, 0x5a8f3c, x, 0.15, z, 5)); if (k % 2) g.add(cyl(0.06, 0.06, 0.26, 0x7a4a26, x, h * 0.92, z, 6)); }
  for (let k = 0; k < 3; k++) {
    const d = new THREE.Group(), s = k === 0 ? 1 : 0.62, c = k === 0 ? 0xffffff : PAL.yellow, b = sphere(0.24, c, 0, 0.16, 0, 2); b.scale.set(0.85, 0.75, 1.35);
    d.add(b, cyl(0.07, 0.09, 0.26, c, 0, 0.24, 0.22, 7), sphere(0.13, c, 0, 0.54, 0.25, 2), box(0.1, 0.04, 0.16, PAL.orange, 0, 0.49, 0.39), sphere(0.02, PAL.black, 0.1, 0.57, 0.33, 0), sphere(0.02, PAL.black, -0.1, 0.57, 0.33, 0));
    d.scale.setScalar(s); ducks.push(d); g.add(d);
  }
  const update = (t: number) => ducks.forEach((d, k) => { const a = t * 0.22 - k * 0.42; d.position.set(Math.cos(a) * 1.15, 0.19 + Math.sin(t * 2 + k) * 0.012, Math.sin(a) * 1.15); d.rotation.y = -a; });
  update(0);
  return { g, moving: ducks, update };
}

function clock(): Piece {
  const g = new THREE.Group(), W = 0xe9ddc2, hands: THREE.Group[] = [];
  g.add(box(3.1, 0.3, 3.1, PAL.stone, 0, 0.1, 0), box(2.5, 0.3, 2.5, 0xd6c8a8, 0, 0.4, 0), box(1.7, 4.4, 1.7, W, 0, 0.7, 0), box(1.95, 0.18, 1.95, PAL.stone, 0, 3.1, 0), box(2.1, 0.22, 2.1, PAL.stone, 0, 5.1, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(cyl(0.1, 0.1, 1.1, W, x * 0.7, 5.3, z * 0.7, 8), box(0.16, 2.3, 0.16, PAL.stone, x * 0.82, 0.8, z * 0.82));
  g.add(roundSphere(0.34, PAL.gold, 0, 5.75, 0, 12), box(2, 0.16, 2, PAL.stone, 0, 6.35, 0), cone(1.5, 1.5, PAL.roofOrange, 0, 6.5, 0, 4), sphere(0.13, PAL.gold, 0, 8.05, 0, 1));
  g.children.filter((o) => (o as THREE.Mesh).geometry.type === 'ConeGeometry').forEach((o) => { o.rotation.y = Math.PI / 4; });
  for (let k = 0; k < 4; k++) {
    const face = new THREE.Group(); face.rotation.y = (k * Math.PI) / 2;
    const disc = (r: number, d: number, m: number | THREE.Material) => { const c = cyl(r, r, d, m, 0, 0, 0, 24); c.position.set(0, 4.2, 0.86); c.rotation.x = Math.PI / 2; return c; };
    face.add(disc(0.72, 0.1, PAL.woodDark), disc(0.62, 0.16, mat(0xfffaf0, { emissive: 0x5a4a28 })));
    for (let h = 0; h < 12; h++) { const a = (h * Math.PI) / 6, m = box(0.05, h % 3 ? 0.08 : 0.15, 0.03, PAL.black, 0, 0, 0); m.position.set(Math.sin(a) * 0.51, 4.2 + Math.cos(a) * 0.51, 0.95); m.rotation.z = -a; face.add(m); }
    for (const [len, w] of [[0.32, 0.07], [0.46, 0.045]]) { const h = new THREE.Group(); h.position.set(0, 4.2, 0.97); h.add(box(w, len, 0.03, PAL.black, 0, 0, 0)); hands.push(h); face.add(h); }
    face.add(box(0.5, 0.9, 0.08, k ? PAL.glass : PAL.woodDark, 0, 1.2, 0.86));
    g.add(face);
  }
  return { g, moving: hands, update: (t) => hands.forEach((h, i) => { h.rotation.z = -(i % 2 ? t * 0.1 : t * 0.1 / 12) - (i % 2 ? 0 : 4.9); }) };
}

function monument(): Piece {
  const g = new THREE.Group(), GOLD = mat(PAL.gold, { emissive: 0x4a3000 });
  g.add(cyl(1.75, 1.85, 0.3, PAL.stone, 0, 0.1, 0, 8), cyl(1.35, 1.45, 0.35, 0xf0ead8, 0, 0.4, 0, 8), cyl(0.85, 1.05, 1.5, 0xe6e2da, 0, 0.75, 0, 8), cyl(1.05, 0.9, 0.2, PAL.gold, 0, 2.25, 0, 8));
  for (let k = 0; k < 9; k++) {
    const a = k ? (k * Math.PI) / 4 : 0, lean = k ? 0.3 : 0, e = new THREE.Group();
    e.add(cyl(0.05, 0.06, 2.3, GOLD, 0, 0, 0, 6));
    for (let n = 0; n < 7; n++) for (const s of [-1, 1]) { const o = sphere(0.13, GOLD, s * 0.11, 1.75 + n * 0.17, 0, 1); o.scale.set(0.75, 1.35, 0.75); o.rotation.z = -s * 0.5; e.add(o); }
    const tip = cone(0.05, 0.6, GOLD, 0, 2.9, 0, 5); e.add(tip);
    e.rotation.set(Math.cos(a) * lean, 0, -Math.sin(a) * lean); e.position.y = 2.35; g.add(e);
  }
  const band = mesh(new THREE.TorusGeometry(0.34, 0.1, 6, 16), PAL.red, 0, 3.2, 0); band.rotation.x = Math.PI / 2; g.add(band);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2, e = eye(0.24); e.position.set(Math.sin(a) * 0.95, 1.5, Math.cos(a) * 0.95); e.rotation.y = a; g.add(e); }
  return { g };
}

function carousel(): Piece {
  const g = new THREE.Group(), ride = new THREE.Group(), glow = bulb(), horses: THREE.Group[] = [];
  g.add(cyl(3, 3.1, 0.25, PAL.stone, 0, 0, 0, 24));
  ride.add(cyl(2.8, 2.8, 0.14, 0xc98a4f, 0, 0.25, 0, 24), cyl(0.55, 0.6, 2.6, PAL.cream, 0, 0.35, 0, 12));
  const roof = cached('carouselroof', () => new THREE.ConeGeometry(3.15, 1.15, 12, 1, true, 0, Math.PI / 6));
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6, r = mesh(roof, both(k % 2 ? PAL.white : PAL.red)); at(r, 0, 3.5, 0, a); ride.add(r);
    const m = a + Math.PI / 12, v = box(1.56, 0.34, 0.08, k % 2 ? PAL.gold : 0x3f9bd0, 0, 0, 0); at(v, Math.sin(m) * 3, 2.72, Math.cos(m) * 3, m); ride.add(v);
    ride.add(roundSphere(0.09, glow, Math.sin(a) * 3.1, 2.72, Math.cos(a) * 3.1, 6));
    const p = box(0.24, 1.3, 0.04, k % 2 ? 0x3f9bd0 : PAL.pink, 0, 0, 0); at(p, Math.sin(a) * 0.58, 1.1, Math.cos(a) * 0.58, a); ride.add(p);
  }
  ride.add(sphere(0.2, PAL.gold, 0, 4.2, 0, 1));
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3, h = new THREE.Group(), c = [0xffffff, 0x9c6b45, 0xf3e3c3, 0x5d5a60, 0xffffff, 0xd9a066][k];
    const b = roundSphere(0.27, c, 0, 0, 0, 10); b.scale.set(1.75, 0.95, 0.9);
    const n = cyl(0.11, 0.18, 0.5, c, 0.44, 0.1, 0, 7); n.rotation.z = -0.55;
    const hd = roundSphere(0.14, c, 0.66, 0.56, 0, 8); hd.scale.set(1.5, 0.95, 0.85); hd.rotation.z = -0.4;
    h.add(b, n, hd, box(0.42, 0.1, 0.5, GAY[k], 0, 0.2, 0), rod(V(0.36, 0.62, 0), V(0.22, 0.2, 0), 0.06, GAY[(k + 2) % 6]), rod(V(-0.42, 0.1, 0), V(-0.68, -0.2, 0), 0.06, GAY[(k + 2) % 6]));
    for (const [x, z, s] of [[0.32, 0.12, 0.25], [0.28, -0.12, 0.05], [-0.3, 0.12, -0.2], [-0.32, -0.12, 0.05]]) h.add(rod(V(x, -0.12, z), V(x + s, -0.55, z), 0.05, c));
    h.rotation.y = a; h.position.set(Math.sin(a) * 1.95, 1.2, Math.cos(a) * 1.95); horses.push(h);
    ride.add(h, cyl(0.035, 0.035, 2.5, PAL.gold, Math.sin(a) * 1.95, 0.35, Math.cos(a) * 1.95, 6));
  }
  g.add(ride);
  return { g, moving: [ride, ...horses], update: (t) => { ride.rotation.y = t * 0.5; horses.forEach((h, k) => { h.position.y = 1.2 + Math.sin(t * 2.2 + k * 2.1) * 0.22; }); } };
}

function ferris(): Piece {
  const g = new THREE.Group(), wheel = new THREE.Group(), R = 4.3, H = 5.6, glow = bulb(), cabs: THREE.Group[] = [], N = 10;
  g.add(box(6.4, 0.25, 3.2, PAL.stone, 0, 0, 0), box(1.5, 0.35, 1, PAL.plank, 0, 0.2, 1.4));
  for (const z of [-0.85, 0.85]) for (const x of [-2.3, 2.3]) g.add(rod(V(x, 0.2, z * 1.45), V(0, H, z), 0.13, PAL.white));
  const axle = cyl(0.22, 0.22, 2.1, PAL.gold, 0, 0, 0, 12); axle.position.set(0, H, 0); axle.rotation.x = Math.PI / 2; g.add(axle);
  wheel.position.y = H;
  for (const z of [-0.55, 0.55]) {
    wheel.add(mesh(new THREE.TorusGeometry(R, 0.09, 6, 40), 0x3f9bd0, 0, 0, z), mesh(new THREE.TorusGeometry(R * 0.55, 0.06, 5, 30), PAL.white, 0, 0, z));
    for (let k = 0; k < N; k++) { const a = (k * 2 * Math.PI) / N; wheel.add(rod(V(0, 0, z), V(Math.cos(a) * R, Math.sin(a) * R, z), 0.05, PAL.white), roundSphere(0.1, glow, Math.cos(a + 0.31) * R, Math.sin(a + 0.31) * R, z * 1.12, 6)); }
    const boss = eye(0.6); boss.position.z = z * 1.9; wheel.add(boss);
  }
  for (let k = 0; k < N; k++) {
    const a = (k * 2 * Math.PI) / N, c = new THREE.Group(), col = GAY[k % 6]; c.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    const bar = cyl(0.05, 0.05, 1.2, PAL.metalDark, 0, 0, 0, 6); bar.position.y = 0; bar.rotation.x = Math.PI / 2;
    c.add(bar, box(0.05, 0.6, 0.05, PAL.metalDark, 0, -0.6, 0), box(0.95, 0.42, 0.8, col, 0, -1.25, 0), box(1.05, 0.08, 0.9, PAL.white, 0, -0.62, 0));
    for (const x of [-0.42, 0.42]) c.add(box(0.05, 0.3, 0.6, PAL.white, x, -0.86, 0));
    cabs.push(c); wheel.add(c);
  }
  g.add(wheel); g.rotation.y = 0.5;
  return { g, moving: [wheel, ...cabs], update: (t) => { wheel.rotation.z = t * 0.16; for (const c of cabs) c.rotation.z = -wheel.rotation.z; } };
}

/** Only in its picture: the real ones are sparks (see `Cosmetics.update`). */
function fireworks(): Piece {
  const g = new THREE.Group();
  [[0, 0, 0, 1.6], [2.1, -0.9, -0.5, 1.05], [-1.8, -1.2, 0.3, 1.2]].forEach(([x, y, z, r], i) => {
    for (let k = 0; k < 26; k++) { const f = 1 - (2 * (k + 0.5)) / 26, a = k * 2.4, s = Math.sqrt(1 - f * f), d = V(Math.cos(a) * s, f, Math.sin(a) * s); g.add(rod(V(x, y, z).addScaledVector(d, r * 0.45), V(x, y, z).addScaledVector(d, r), 0.035, mat(GAY[(i * 2 + (k % 2)) % 6], { emissive: GAY[(i * 2) % 6] }))); }
  });
  return { g };
}

export type BalloonStyle = 'bl_rainbow' | 'bl_eye' | undefined;
/** The hot-air balloon: company colours, all colours or one big bead. */
export function buildBalloon(style: BalloonStyle): THREE.Group {
  const g = new THREE.Group();
  const env = roundSphere(3.2, style === 'bl_eye' ? NAVY : PAL.gold, 0, 0, 0, 24); env.scale.y = 1.2; g.add(env);
  if (style === 'bl_rainbow') {
    env.scale.set(0.98, 1.18, 0.98);
    [0xd2483a, 0xf08a32, 0xf5c23e, 0x5d9b50, 0x3f9bd0, 0x3a57a8, 0x8a5fc0].forEach((c, i) => { const m = mesh(new THREE.SphereGeometry(3.2, 24, 4, 0, Math.PI * 2, (i * Math.PI) / 7, Math.PI / 7), c); m.scale.y = 1.2; g.add(m); });
  } else if (style === 'bl_eye') {
    for (let k = 0; k < 4; k++) [[0.62, 0xffffff], [0.43, SKY], [0.21, PAL.black]].forEach(([a, c], i) => {
      const cap = new THREE.SphereGeometry(3.22 + i * 0.03, 22, 6, 0, Math.PI * 2, 0, a); cap.rotateX(Math.PI / 2); cap.rotateY((k * Math.PI) / 2);
      const m = mesh(cap, c); m.scale.y = 1.2; g.add(m);
    });
  } else for (let k = 0; k < 4; k++) { const s = roundSphere(3.25, PAL.red, 0, 0, 0, 16); s.scale.set(0.25, 1.2, 1.02); s.rotation.y = (k * Math.PI) / 4; g.add(s); }
  g.add(box(1.2, 0.9, 1.2, PAL.woodDark, 0, -5.2, 0));
  for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) g.add(box(0.05, 2.2, 0.05, PAL.black, x, -4.3, z));
  return g;
}

export const FLEET_PAINT: Record<string, number> = { tr_teal: 0x23a6a0, tr_night: 0x24489c, tr_gold: 0xe8b021 };

const DECOR: Record<string, () => Piece> = { pinwheels, cats, bunting, kites, gazebo, hodja, lanterns, beadtree, pond, clock, fireworks, carousel, monument, ferris };

/** A model of any item for its picture in the bazaar. */
export function cosmeticModel(id: string): THREE.Group {
  const c = COSMETIC_MAP[id];
  if (id === 'kites') { const g = new THREE.Group(); g.add(at(kite(0), -1, 0, 0), at(kite(1), 1.1, -0.8, 0.3, 0.4)); return g; }
  if (c.kind === 'decor') return DECOR[id]().g;
  if (c.slot === 'truck') return makeTruck(1, FLEET_PAINT[id]);
  if (c.slot === 'balloon') return buildBalloon(id as BalloonStyle);
  if (c.slot === 'trees') return styledPart('tree', { trees: id });
  return group(at(styledPart('flowers', { flowers: id }), 0, 0, 0), at(styledPart('blooms', { flowers: id }), 0.1, 0, 0.75));
}

/** Ground the items need, kept free of trees, and what people walk round there. */
export const COSMETIC_PLOTS = COSMETICS.flatMap((c) => (c.at ? [c.at] : []));
export const COSMETIC_PROPS: Prop[] = [...COSMETIC_PLOTS.map(([x, z, r]): Prop => [x, z, r * 0.9]),
  ...[-1, 0, 1].flatMap((k) => [-1, 1].map((s): Prop => [SQUARE.x + k * (SQUARE.hx - 0.2), SQUARE.z + s * (SQUARE.hz - 0.2), 0.05]))];

/** Decorations on show in the valley. */
export class Cosmetics {
  readonly group = new THREE.Group();
  private pieces = new Map<string, Piece>();
  private shown = new Set<string>();
  private nextBurst = 0;

  constructor(private fountain: THREE.Object3D) { this.group.name = 'cosmetics'; }

  show(worn: Readonly<Record<string, string>>): void {
    this.shown = new Set(Object.values(worn).filter((id) => DECOR[id]));
    for (const id of this.shown) if (id !== 'fireworks' && !this.pieces.has(id)) {
      const p = DECOR[id](), c = COSMETIC_MAP[id];
      mergeParts(p.g, new Set(p.moving));
      p.g.traverse((o) => { o.raycast = () => {}; });
      for (const m of p.moving?.slice(1) ?? []) m.traverse((o) => { o.castShadow = false; }); // small parts: their shadows cost more than they show
      if (c.at) p.g.position.set(c.at[0], terrainHeight(c.at[0], c.at[1]) - 0.02, c.at[1]);
      else if (id !== 'kites') p.g.position.set(SQUARE.x, terrainHeight(SQUARE.x, SQUARE.z) + (c.slot === 'over' ? 0.1 : 0.05), SQUARE.z);
      this.pieces.set(id, p);
      this.group.add(p.g);
    }
    for (const [id, p] of this.pieces) p.g.visible = this.shown.has(id);
    this.fountain.visible = !this.shown.has('clock') && !this.shown.has('monument');
  }

  /** Where the camera should look to see an item, or undefined for one that is everywhere. */
  static spot(id: string): [number, number, number] {
    const c = COSMETIC_MAP[id];
    if (c.at) return [c.at[0], c.at[1], 20 + c.at[2] * 5];
    if (id === 'kites') return [-30, -4, 62];
    if (c.slot === 'truck') return [30, 20, 48];
    if (c.slot === 'flowers' || c.slot === 'trees') return [-3, 23, 34];
    if (c.slot === 'balloon') return [8, 2, 90];
    return [SQUARE.x, SQUARE.z - (id === 'fireworks' ? 6 : 1), id === 'fireworks' ? 58 : 30];
  }

  /** `night` 0..1; fireworks go up only in the dark, or at once while they are being tried out. */
  update(t: number, dt: number, night: number, effects: Effects, trying = false): void {
    for (const id of this.shown) this.pieces.get(id)?.update?.(t, dt);
    if (!this.shown.has('fireworks') || (night < 0.6 && !trying) || t < this.nextBurst) return;
    this.nextBurst = t + (Math.random() < 0.6 ? 0.7 : trying ? 1.5 : 5 + Math.random() * 6);
    const p = V(SQUARE.x + (Math.random() - 0.5) * 22, 13 + Math.random() * 5, SQUARE.z - 4 + (Math.random() - 0.5) * 12);
    effects.firework(p, GAY[Math.floor(Math.random() * 6)]);
  }
}
