import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceQuality } from './surface';

/**
 * Foliage shapes (v0.34, leaves and species since v0.41).
 *
 * A crown is a few dark overlapping lumps wearing a coat of leaf sprays, so its
 * outline is leafy and light gets caught between the sprays. Normals point away
 * from the middle of the crown: it is lit as one soft volume.
 *
 * What a vertex is made of travels in the `uv` attribute, which foliage has no
 * other use for: x = 10 + openness (0 deep inside .. 1 at the tip of a leaf),
 * y = tone of the leaf (0..1), or 2 + how much snow lies there. `makeSwayMaterial`
 * reads it; anything without the mark is painted as a plain bush.
 */
const cache = new Map<string, THREE.BufferGeometry>();

function rnd(seed: number) { let s = (seed * 9301 + 49297) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
/** Cheap smooth 3D wobble for ragged leaf edges. */
const wobble = (x: number, y: number, z: number) => Math.sin(x * 3.1 + y * 1.7) * Math.sin(y * 3.7 + z * 2.3) * Math.sin(z * 3.3 + x * 1.9);

type Out = { pos: number[]; nor: number[]; uv: number[] };
const blank = (): Out => ({ pos: [], nor: [], uv: [] });
function toGeometry(o: Out): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  return g;
}

const _t = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();
/**
 * One spray of leaves: a folded rhombus rooted at `at`, pointing along `dir`
 * and facing `n`. Lit with the crown's normal, not its own.
 */
function spray(o: Out, at: THREE.Vector3, dir: THREE.Vector3, n: THREE.Vector3, len: number, wide: number, tone: number, open0: number): void {
  _b.crossVectors(n, dir).normalize().multiplyScalar(wide);
  _t.copy(at).addScaledVector(dir, len * 0.45).addScaledVector(n, len * 0.1);
  _d.copy(at).addScaledVector(dir, len);
  const L = [_t.x + _b.x, _t.y + _b.y, _t.z + _b.z], R = [_t.x - _b.x, _t.y - _b.y, _t.z - _b.z], A = [at.x, at.y, at.z], T = [_d.x, _d.y, _d.z];
  // wound so the face looks along n
  o.pos.push(...A, ...T, ...L, ...A, ...R, ...T);
  for (let i = 0; i < 6; i++) o.nor.push(n.x, n.y, n.z);
  const mid = (open0 + 1) / 2;
  o.uv.push(10 + open0, tone, 11, tone, 10 + mid, tone, 10 + open0, tone, 10 + mid, tone, 11, tone);
}

/** Even points on a sphere. */
function fib(i: number, n: number, out: THREE.Vector3): THREE.Vector3 {
  const y = 1 - ((i + 0.5) / n) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
  return out.set(Math.cos(a) * r, y, Math.sin(a) * r);
}

/** Leafy crown around the origin, about `r` in radius. `sy` stretches it; `seed` picks the shape. */
export function crownGeometry(r: number, sy = 1, seed = 1): THREE.BufferGeometry {
  const q = surfaceQuality();
  const key = `${r}|${sy}|${seed}|${q}`;
  const hit = cache.get(key);
  if (hit) return hit.clone();
  let out: THREE.BufferGeometry;
  if (q < 1) out = new THREE.IcosahedronGeometry(r, 1);
  else {
    const rand = rnd(seed), small = r < 0.9;
    const n = small ? 3 : q >= 2 ? 6 : 5;
    const lumps: [number, number, number, number][] = [[0, 0.1 * r, 0, r * 0.7]];
    for (let i = 1; i < n; i++) {
      const top = i === n - 1 && !small;
      const a = (i / (n - 1)) * Math.PI * 2 + rand() * 0.7;
      const up = top ? 0.5 : -0.26 + rand() * 0.46, out2 = top ? 0.12 : 0.42 + rand() * 0.14;
      lumps.push([Math.cos(a) * r * out2, up * r, Math.sin(a) * r * out2, r * (0.42 + rand() * 0.13)]);
    }
    const o = blank();
    const v = new THREE.Vector3(), c = new THREE.Vector3(), dir = new THREE.Vector3();
    const inside = (k: number, slack: number) => lumps.some(([ox, oy, oz, or], j) => j !== k && Math.hypot(v.x - ox, v.y - oy, v.z - oz) < or * slack);
    lumps.forEach(([cx, cy, cz, lr], k) => {
      // the dark inside
      const g = new THREE.IcosahedronGeometry(lr, 1), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i += 3) {
        const pts: number[] = [], nn: number[] = [], uu: number[] = [];
        let hid = 0;
        for (let e = 0; e < 3; e++) {
          v.fromBufferAttribute(p, i + e);
          v.multiplyScalar(0.94 + wobble((v.x / r) * 3.4 + k, (v.y / r) * 3.4, (v.z / r) * 3.4) * 0.12);
          c.copy(v).normalize();
          v.x += cx; v.y += cy; v.z += cz;
          if (inside(k, 0.84)) hid++;
          dir.copy(v).normalize(); c.lerp(dir, 0.45).normalize();
          pts.push(v.x, v.y, v.z); nn.push(c.x, c.y, c.z); uu.push(10.22, 0.35);
        }
        if (hid < 3) { o.pos.push(...pts); o.nor.push(...nn); o.uv.push(...uu); } // buried triangles are never seen
      }
      // its coat of leaves, hanging outwards and a little down
      const m = Math.round((small ? 20 : q >= 2 ? 46 : 26) * (k ? 0.75 : 1.15));
      for (let i = 0; i < m; i++) {
        fib(i, m, c);
        v.copy(c).multiplyScalar(lr * 0.9); v.x += cx; v.y += cy; v.z += cz;
        if (inside(k, 0.92)) continue;
        dir.copy(v).normalize();
        const nrm = c.clone().lerp(dir, 0.45).normalize();
        dir.set(rand() - 0.5, -0.55 + rand() * 0.5, rand() - 0.5).addScaledVector(nrm, -0.1);
        dir.addScaledVector(nrm, -dir.dot(nrm)).normalize().addScaledVector(nrm, 0.42 + rand() * 0.3).normalize();
        const len = r * (small ? 0.52 : 0.36) * (0.8 + rand() * 0.5);
        v.addScaledVector(dir, -len * 0.3);
        // the face looks out of the crown, across the spray's direction
        const face = nrm.clone().addScaledVector(dir, -nrm.dot(dir)).normalize();
        const at0 = o.nor.length;
        spray(o, v, dir, face, len, len * 0.42, rand(), 0.3);
        for (let e = at0; e < o.nor.length; e += 3) { o.nor[e] = nrm.x; o.nor[e + 1] = nrm.y; o.nor[e + 2] = nrm.z; }
      }
    });
    out = toGeometry(o);
  }
  if (sy !== 1) out.scale(1, sy, 1);
  cache.set(key, out);
  return out.clone(); // callers move and stretch their copy
}

/** Weeping willow, standing on the ground: a rounded head with long strands almost down to the grass. */
export function willowGeometry(r: number, h: number): THREE.BufferGeometry {
  const q = surfaceQuality(), crown = crownGeometry(r, 0.85, 17);
  crown.translate(0, h, 0);
  if (q < 1) { crown.scale(1, 1.2, 1); return crown; }
  const rand = rnd(23), o = blank(), n = q >= 2 ? 44 : 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rand() * 0.2, ring = 0.62 + rand() * 0.42, len = h * (0.5 + rand() * 0.32), w = r * 0.13, tone = rand();
    const ca = Math.cos(a), sa = Math.sin(a), y0 = h + r * 0.35 * (1.1 - ring), steps = 3;
    const at = (k: number) => { const f = k / steps, rr = r * ring * (1 + 0.16 * Math.sin(f * 2.2)); return [ca * rr, y0 - len * f, sa * rr, w * (1 - f * 0.75)]; };
    for (let k = 0; k < steps; k++) {
      const [x0, ya, z0, w0] = at(k), [x1, yb, z1, w1] = at(k + 1);
      const A = [x0 + sa * w0, ya, z0 - ca * w0], B = [x0 - sa * w0, ya, z0 + ca * w0], C = [x1 + sa * w1, yb, z1 - ca * w1], D = [x1 - sa * w1, yb, z1 + ca * w1];
      o.pos.push(...A, ...B, ...C, ...B, ...D, ...C, ...A, ...C, ...B, ...B, ...C, ...D);
      for (let e = 0; e < 12; e++) { o.nor.push(ca * 0.8, 0.6, sa * 0.8); o.uv.push(10 + 0.45 + (k / steps) * 0.55, tone); }
    }
  }
  return mergeGeometries([crown, toGeometry(o)])!;
}

/** Cypress: a tight, twisting flame of foliage standing on y = `base`. */
export function cypressGeometry(r: number, h: number, base = 0): THREE.BufferGeometry {
  const q = surfaceQuality();
  if (q < 1) { const c = new THREE.ConeGeometry(r, h, 7); c.translate(0, base + h / 2, 0); return c; }
  const o = blank(), rings = q >= 2 ? 9 : 6, seg = q >= 2 ? 10 : 8, rand = rnd(5);
  const at = (j: number, i: number) => {
    const f = j / rings, a = (i / seg) * Math.PI * 2 + f * 1.3, rib = i % 2 ? 1 : 0.8;
    const rr = r * Math.pow(Math.sin(Math.min(1, f * 0.86 + 0.14) * Math.PI), 0.75) * (1 - f * 0.25) * rib;
    return { p: [Math.cos(a) * rr, base + h * f, Math.sin(a) * rr], n: [Math.cos(a) * 0.93, 0.36, Math.sin(a) * 0.93], u: i % 2 ? 0.75 : 0.25 };
  };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = at(j, i), b = at(j, (i + 1) % seg), c = at(j + 1, i), d = at(j + 1, (i + 1) % seg);
    for (const v of [a, c, b, b, c, d]) { o.pos.push(...v.p); o.nor.push(...v.n); o.uv.push(10 + v.u, 0.4); }
  }
  // upswept sprays roughen the outline
  const v = new THREE.Vector3(), n = new THREE.Vector3(), dir = new THREE.Vector3(), m = q >= 2 ? 54 : 26;
  for (let k = 0; k < m; k++) {
    const f = 0.03 + (k / m) * 0.85, a = k * 2.39996;
    const rr = r * Math.pow(Math.sin(Math.min(1, f * 0.86 + 0.14) * Math.PI), 0.75) * (1 - f * 0.25) * 0.86;
    n.set(Math.cos(a), 0.25, Math.sin(a)).normalize();
    v.set(Math.cos(a) * rr, base + h * f, Math.sin(a) * rr);
    dir.set(Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3).normalize();
    n.addScaledVector(dir, -n.dot(dir)).normalize();
    spray(o, v, dir, n, h * 0.13, r * 0.2, rand(), 0.35);
  }
  return toGeometry(o);
}

/**
 * Conifer: drooping skirts of branches of uneven length, standing on y = `base`.
 * `snow` lays snow on the upper side of every skirt.
 */
export function pineGeometry(r: number, h: number, base = 0, lite = false, snow = false): THREE.BufferGeometry {
  const q = surfaceQuality();
  if (q < 1) { const c = new THREE.ConeGeometry(r, h, 7); c.translate(0, base + h / 2, 0); return c; }
  const tiers = lite ? 4 : q >= 2 ? 6 : 5, seg = lite ? 10 : q >= 2 ? 18 : 14;
  const o = blank(), rand = rnd(31);
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers, th = h / tiers;
    const y0 = base + h * k * 0.9, rr = r * (1 - k * 0.84), top = Math.min(y0 + th * 1.9, base + h), turn = t * 1.1;
    // branch tips (odd) reach out and hang; the gaps between them (even) sit back
    const rim = Array.from({ length: seg }, (_, i) => {
      const a = (i / seg) * Math.PI * 2 + turn, tip = i % 2 === 1, reach = rr * (tip ? 0.9 + rand() * 0.24 : 0.62);
      return { x: Math.cos(a) * reach, y: y0 + th * (tip ? -0.22 + rand() * 0.16 : 0.16), z: Math.sin(a) * reach, ca: Math.cos(a), sa: Math.sin(a), tip, tone: rand() };
    });
    for (let i = 0; i < seg; i++) {
      const a = rim[i], b = rim[(i + 1) % seg], m0 = (a.ca + b.ca) / 2, m1 = (a.sa + b.sa) / 2;
      const y = (v: { tone: number; tip: boolean }) => (snow ? 2 + (v.tip ? 0.42 : 0.66) : v.tone);
      o.pos.push(0, top, 0, b.x, b.y, b.z, a.x, a.y, a.z);
      o.nor.push(m0 * 0.35, 0.93, m1 * 0.35, b.ca * 0.84, 0.46, b.sa * 0.84, a.ca * 0.84, 0.46, a.sa * 0.84);
      o.uv.push(10.42, snow ? 3 : 0.4, b.tip ? 11 : 10.12, y(b), a.tip ? 11 : 10.12, y(a));
      // dark underside
      o.pos.push(0, y0 + th * 0.4, 0, a.x, a.y, a.z, b.x, b.y, b.z);
      o.nor.push(0, -1, 0, a.ca * 0.3, -0.95, a.sa * 0.3, b.ca * 0.3, -0.95, b.sa * 0.3);
      o.uv.push(10, 0.3, 10.3, 0.3, 10.3, 0.3);
    }
  }
  return toGeometry(o);
}

/**
 * A trunk standing on the ground: flared roots, a slight bend, and `limbs`
 * branches that reach into the crown (`reach` metres to the side).
 */
export function trunkGeometry(rTop: number, rBase: number, h: number, limbs = 3, reach = rBase * 3, seed = 1): THREE.BufferGeometry {
  const q = surfaceQuality();
  if (q < 1) { const c = new THREE.CylinderGeometry(rTop, rBase, h, 6); c.translate(0, h / 2, 0); return c; }
  const rand = rnd(seed * 7 + 3), parts: THREE.BufferGeometry[] = [], seg = q >= 2 ? 8 : 6;
  const lean = rand() * 6.28, bend = rBase * 0.5;
  const mid = (f: number): [number, number] => [Math.cos(lean) * Math.sin(f * Math.PI) * bend, Math.sin(lean) * Math.sin(f * Math.PI) * bend];
  const tube = (rows: [number, number, number, number][], n: number, roots: boolean) => {
    const pos: number[] = [], idx: number[] = [], uv: number[] = [];
    rows.forEach(([x, y, z, r], j) => { for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, k = roots && j === 0 ? (i % 2 ? 1.25 : 0.9) : 1;
      pos.push(x + Math.cos(a) * r * k, y, z + Math.sin(a) * r * k); uv.push(i / n, j / rows.length);
      const b = (i + 1) % n;
      if (j) idx.push((j - 1) * n + i, j * n + i, (j - 1) * n + b, (j - 1) * n + b, j * n + i, j * n + b);
    } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  };
  tube(([[0, 1.5], [0.12, 1.02], [0.5, 0.86], [1, rTop / rBase]] as const).map(([f, k]) => { const [x, z] = mid(f); return [x, h * f, z, rBase * k]; }), seg, true);
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2 + rand(), f = 0.62 + rand() * 0.2, [x, z] = mid(f), up = h * (0.3 + rand() * 0.18);
    tube([[x, h * f, z, rTop * 0.62], [x + Math.cos(a) * reach * 0.6, h * f + up * 0.5, z + Math.sin(a) * reach * 0.6, rTop * 0.45], [x + Math.cos(a) * reach, h * f + up, z + Math.sin(a) * reach, rTop * 0.2]], 4, false);
  }
  const g = mergeGeometries(parts)!.toNonIndexed();
  parts.forEach((p) => p.dispose());
  return g;
}

/** A slim birch trunk: white bark with dark scars. Uses `birchBark()`. */
export function birchTrunkGeometry(r: number, h: number): THREE.BufferGeometry {
  const seg = 6, rows = surfaceQuality() >= 1 ? 13 : 5, pos: number[] = [], col: number[] = [], nor: number[] = [], rand = rnd(41);
  const white = new THREE.Color(0xf1ede3), scar = new THREE.Color(0x4a443e);
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const c = rand() < 0.2 || (j === 0 && rand() < 0.6) ? scar : white;
    const v = (jj: number, ii: number) => { const f = jj / rows, a = (ii / seg) * Math.PI * 2, rr = r * (1.2 - f * 0.65) * (jj === 0 ? 1.25 : 1); return [Math.cos(a) * rr + Math.sin(f * 3) * r * 0.5, h * f, Math.sin(a) * rr]; };
    const n = (ii: number) => { const a = (ii / seg) * Math.PI * 2; return [Math.cos(a), 0, Math.sin(a)]; };
    for (const [jj, ii] of [[j, i], [j + 1, i], [j, i + 1], [j, i + 1], [j + 1, i], [j + 1, i + 1]]) { pos.push(...v(jj, ii)); nor.push(...n(ii)); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
let bark: THREE.MeshLambertMaterial | null = null;
export const birchBark = () => (bark ??= new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }));

/** Fern or tuft: arching blades round a middle. */
export function fernGeometry(r: number, h: number, blades = 7): THREE.BufferGeometry {
  if (surfaceQuality() < 1) { const c = new THREE.ConeGeometry(r, h, 5); c.translate(0, h / 2, 0); return c; }
  const o = blank(), rand = rnd(13);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rand() * 0.5, ca = Math.cos(a), sa = Math.sin(a), l = r * (0.8 + rand() * 0.4), w = r * 0.2, y = h * (0.75 + rand() * 0.4), tone = rand();
    const M1 = [ca * l * 0.5 + sa * w, y, sa * l * 0.5 - ca * w], M2 = [ca * l * 0.5 - sa * w, y, sa * l * 0.5 + ca * w], T = [ca * l, y * 0.55, sa * l];
    o.pos.push(0, 0, 0, ...M2, ...M1, ...M1, ...M2, ...T, 0, 0, 0, ...M1, ...M2, ...M1, ...T, ...M2);
    for (let e = 0; e < 12; e++) o.nor.push(ca * 0.4, 0.9, sa * 0.4);
    for (const u of [0, 0.7, 0.7, 0.7, 0.7, 1, 0, 0.7, 0.7, 0.7, 1, 0.7]) o.uv.push(10 + u, tone);
  }
  return toGeometry(o);
}
