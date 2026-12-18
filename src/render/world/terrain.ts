import * as THREE from 'three';
import { RAIL_X, RIVER_HALF, nearestFootprint, riverX } from './roads';
import { RAIL_BED_HALF } from './railway';

type P = [number, number];

/** Ground shape and texture shared by the world, vehicles and decor. */

export function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
export function vnoise(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function distToSegment(px: number, pz: number, a: P, b: P) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
}
export function distToPolyline(px: number, pz: number, line: P[]) {
  let d = Infinity;
  for (let i = 0; i < line.length - 1; i++) d = Math.min(d, distToSegment(px, pz, line[i], line[i + 1]));
  return d;
}

export function terrainHeight(x: number, z: number): number {
  const r = Math.hypot(x - 6, z - 4);
  let h = 0;
  const hill = THREE.MathUtils.smoothstep(r, 62, 95);
  h += hill * (6 + vnoise(x * 0.06, z * 0.06) * 10);
  h += (vnoise(x * 0.15, z * 0.15) - 0.5) * 0.25;
  // level ground under buildings, blending back over a few metres, so pads,
  // yards and road ends sit flush instead of grass poking through them
  const fd = nearestFootprint(x, z).d;
  if (fd < 3.5) h *= THREE.MathUtils.smoothstep(fd, 0.2, 3.5);
  const dr = Math.abs(x - riverX(z));
  if (dr < RIVER_HALF + 2.5) {
    const k = 1 - THREE.MathUtils.smoothstep(dr, RIVER_HALF - 1.2, RIVER_HALF + 2.5);
    h = THREE.MathUtils.lerp(h, -1.4, k);
  }
  // flat rail bed: a cutting where the line runs through the hills
  const dx = Math.abs(x - RAIL_X);
  if (dx < RAIL_BED_HALF + 9) h = THREE.MathUtils.lerp(h, 0.02, 1 - THREE.MathUtils.smoothstep(dx, RAIL_BED_HALF, RAIL_BED_HALF + 9));
  return h;
}

/**
 * Tileable grass detail: short blades and speckles on a light neutral base.
 * It is multiplied with the terrain's vertex colours, so it adds texture
 * without changing the meadow palette.
 */
export function grassTexture(): THREE.CanvasTexture {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgb(236,238,232)';
  g.fillRect(0, 0, S, S);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // soft blotches for low-frequency variation inside one tile
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 26, dark = rnd() < 0.5;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, dark ? 'rgba(190,200,175,0.35)' : 'rgba(255,255,240,0.35)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  // blades
  g.lineCap = 'round';
  for (let i = 0; i < 1500; i++) {
    const x = rnd() * S, y = rnd() * S, len = 2.5 + rnd() * 5, a = -Math.PI / 2 + (rnd() - 0.5) * 1.1;
    const t = rnd();
    g.strokeStyle = t < 0.55 ? `rgba(160,178,140,${0.25 + rnd() * 0.25})` : t < 0.9 ? `rgba(255,255,235,${0.25 + rnd() * 0.3})` : `rgba(255,240,170,${0.3 + rnd() * 0.3})`;
    g.lineWidth = 1 + rnd() * 1.2;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

