import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceQuality } from './surface';

/**
 * Foliage shapes (v0.34). A crown is a handful of overlapping lumps with a
 * ragged surface; normals point away from the middle of the crown, so it is
 * lit as one soft volume instead of as separate balls.
 */
const cache = new Map<string, THREE.BufferGeometry>();

function rnd(seed: number) { let s = (seed * 9301 + 49297) % 233280; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }
/** Cheap smooth 3D wobble for ragged leaf edges. */
const wobble = (x: number, y: number, z: number) => Math.sin(x * 3.1 + y * 1.7) * Math.sin(y * 3.7 + z * 2.3) * Math.sin(z * 3.3 + x * 1.9);

/** Leafy crown around the origin, about `r` in radius. `sy` stretches it; `seed` picks the shape. */
export function crownGeometry(r: number, sy = 1, seed = 1): THREE.BufferGeometry {
  const q = surfaceQuality();
  const key = `${r}|${sy}|${seed}|${q}`;
  const hit = cache.get(key);
  if (hit) return hit.clone();
  let out: THREE.BufferGeometry;
  if (q < 1) out = new THREE.IcosahedronGeometry(r, 1);
  else {
    const rand = rnd(seed), small = r < 0.6;
    const n = small ? 3 : q >= 2 ? 6 : 5;
    const lumps: [number, number, number, number][] = [[0, 0.12 * r, 0, r * 0.74]];
    for (let i = 1; i < n; i++) {
      const a = (i / (n - 1)) * Math.PI * 2 + rand() * 0.7;
      const up = i === n - 1 && !small ? 0.52 : -0.28 + rand() * 0.5, out2 = i === n - 1 && !small ? 0.1 : 0.42 + rand() * 0.14;
      lumps.push([Math.cos(a) * r * out2, up * r, Math.sin(a) * r * out2, r * (0.46 + rand() * 0.14)]);
    }
    out = mergeGeometries(lumps.map(([cx, cy, cz, lr], k) => {
      const g = new THREE.IcosahedronGeometry(lr, small ? 1 : q >= 2 && r >= 1.5 ? 2 : 1);
      const p = g.getAttribute('position') as THREE.BufferAttribute, nn = g.getAttribute('normal') as THREE.BufferAttribute;
      const v = new THREE.Vector3(), c = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const d = 1 + wobble((v.x / r) * 3.4 + k, (v.y / r) * 3.4, (v.z / r) * 3.4) * 0.13;
        v.multiplyScalar(d);
        c.copy(v).normalize();
        v.x += cx; v.y += cy; v.z += cz;
        // half the lump's own normal, half the whole crown's
        const l = Math.hypot(v.x, v.y, v.z) || 1;
        c.set(c.x * 0.55 + (v.x / l) * 0.45, c.y * 0.55 + (v.y / l) * 0.45, c.z * 0.55 + (v.z / l) * 0.45).normalize();
        p.setXYZ(i, v.x, v.y, v.z); nn.setXYZ(i, c.x, c.y, c.z);
      }
      // triangles buried inside another lump are never seen: drop them
      const keep: number[] = [];
      const buried = (i: number) => lumps.some(([ox, oy, oz, or], j) => j !== k && Math.hypot(p.getX(i) - ox, p.getY(i) - oy, p.getZ(i) - oz) < or * 0.84);
      for (let i = 0; i < p.count; i += 3) if (!(buried(i) && buried(i + 1) && buried(i + 2))) keep.push(i, i + 1, i + 2);
      const cut = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) {
        const src = g.getAttribute(name) as THREE.BufferAttribute, w = src.itemSize, arr = new Float32Array(keep.length * w);
        keep.forEach((i, o) => { for (let e = 0; e < w; e++) arr[o * w + e] = src.array[i * w + e]; });
        cut.setAttribute(name, new THREE.BufferAttribute(arr, w));
      }
      return cut;
    }))!;
  }
  if (sy !== 1) out.scale(1, sy, 1);
  cache.set(key, out);
  return out.clone(); // callers move and stretch their copy
}

/** Conifer: drooping, toothed skirts of branches, standing on y = `base`. */
export function pineGeometry(r: number, h: number, base = 0, lite = false): THREE.BufferGeometry {
  const q = surfaceQuality();
  if (q < 1) { const c = new THREE.ConeGeometry(r, h, 7); c.translate(0, base + h / 2, 0); return c; }
  const tiers = lite ? 3 : q >= 2 ? 5 : 4, seg = lite ? 8 : q >= 2 ? 16 : 12;
  const pos: number[] = [], nor: number[] = [];
  for (let t = 0; t < tiers; t++) {
    const k = t / tiers;
    const y0 = base + h * k * 0.86, y1 = y0 + (h / tiers) * 1.75, rr = r * (1 - k * 0.80);
    const turn = t * 0.7;
    const rim = (i: number) => {
      const a = (i / seg) * Math.PI * 2 + turn, tooth = i % 2 ? 1 : 0.78;
      return [Math.cos(a) * rr * tooth, y0 - (i % 2 ? 0.10 : -0.06) * h / tiers, Math.sin(a) * rr * tooth, Math.cos(a), Math.sin(a)];
    };
    const top = Math.min(y1, base + h);
    for (let i = 0; i < seg; i++) {
      const a = rim(i), b = rim((i + 1) % seg);
      const m0 = (a[3] + b[3]) / 2, m1 = (a[4] + b[4]) / 2;
      pos.push(0, top, 0, b[0], b[1], b[2], a[0], a[1], a[2]);
      nor.push(m0 * 0.35, 0.93, m1 * 0.35, b[3] * 0.86, 0.42, b[4] * 0.86, a[3] * 0.86, 0.42, a[4] * 0.86);
      // dark underside
      pos.push(0, y0 + (h / tiers) * 0.35, 0, a[0], a[1], a[2], b[0], b[1], b[2]);
      nor.push(0, -1, 0, a[3] * 0.3, -0.95, a[4] * 0.3, b[3] * 0.3, -0.95, b[4] * 0.3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}
