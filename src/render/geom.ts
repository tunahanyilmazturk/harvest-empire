import * as THREE from 'three';
import { PAL, mat, wallSurface } from './materials';
import { surfaceQuality } from './surface';

/**
 * Tiny procedural modelling kit. Every model in the game is assembled from
 * these primitives, so there are no external model files to license or load.
 */
const geoCache = new Map<string, THREE.BufferGeometry>();
const sharedGeos = new Set<THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) { geoCache.set(key, (g = make())); sharedGeos.add(g); }
  return g;
}

/** True for geometry owned by the shared cache (must never be disposed or mutated). */
export function isSharedGeometry(g: THREE.BufferGeometry): boolean {
  return sharedGeos.has(g);
}

export function mesh(geo: THREE.BufferGeometry, color: number | THREE.Material, x = 0, y = 0, z = 0, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

/**
 * Box with chamfered edges (v0.34): the thin bevel faces catch the light, so
 * walls, crates and vehicles read as solid objects instead of folded paper.
 */
function chamferBox(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
  const H = [w / 2, h / 2, d / 2], pos: number[] = [], nor: number[] = [];
  const tri = (a: number[], b: number[], e: number[], n: number[]) => {
    // wind counter-clockwise as seen from outside
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const s = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2];
    for (const p of s >= 0 ? [a, b, e] : [a, e, b]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); }
  };
  const quad = (a: number[], b: number[], e: number[], f: number[], n: number[]) => { tri(a, b, e, n); tri(a, e, f, n); };
  /** Corner point belonging to the face of `axis`, with the signs of the octant. */
  const pt = (sg: number[], axis: number) => sg.map((s, i) => s * (i === axis ? H[i] : H[i] - c));
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
    const at = (a: number, b: number) => { const sg = [0, 0, 0]; sg[ax] = s; sg[u] = a; sg[v] = b; return pt(sg, ax); };
    quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), n);
  }
  const k = Math.SQRT1_2, t = 1 / Math.sqrt(3);
  for (let ax = 0; ax < 3; ax++) { // edges parallel to `ax`
    const u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const n = [0, 0, 0]; n[u] = a * k; n[v] = b * k;
      const at = (e: number, face: number) => { const sg = [0, 0, 0]; sg[ax] = e; sg[u] = a; sg[v] = b; return pt(sg, face); };
      quad(at(-1, u), at(1, u), at(1, v), at(-1, v), n);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(pt([x, y, z], 0), pt([x, y, z], 1), pt([x, y, z], 2), [x * t, y * t, z * t]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

export function box(w: number, h: number, d: number, color: number | THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const min = Math.min(w, h, d);
  const bevel = surfaceQuality() >= 1 && min >= 0.22 ? Math.min(0.075, min * 0.13) : 0;
  const g = cached(`box${w},${h},${d},${bevel}`, () => (bevel ? chamferBox(w, h, d, bevel) : new THREE.BoxGeometry(w, h, d)));
  // walls and yards are finished by size: boards, plaster, steel sheet, paving
  let m: number | THREE.Material = color;
  if (typeof color === 'number') {
    if (h >= 1.6 && Math.max(w, d) >= 2.2 && min >= 0.5) m = mat(color, { surface: wallSurface(color, false) });
    else if (h <= 0.35 && w >= 2.5 && d >= 2.5) m = mat(color, { surface: y < 0.6 ? wallSurface(color, true) : 'concrete' });
  }
  // y is the bottom of the box for easier stacking
  return mesh(g, m, x, y + h / 2, z);
}

export function cyl(rTop: number, rBot: number, h: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const g = cached(`cyl${rTop},${rBot},${h},${seg}`, () => new THREE.CylinderGeometry(rTop, rBot, h, seg));
  return mesh(g, color, x, y + h / 2, z);
}

export function cone(r: number, h: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const g = cached(`cone${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
  if (typeof color === 'number' && r >= 1.2) color = mat(color, { surface: 'roof' });
  return mesh(g, color, x, y + h / 2, z);
}

export function sphere(r: number, color: number | THREE.Material, x = 0, y = 0, z = 0, detail = 1): THREE.Mesh {
  const g = cached(`sph${r},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
  return mesh(g, color, x, y, z);
}

export function roundSphere(r: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const g = cached(`rsph${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.75)));
  return mesh(g, color, x, y, z);
}

/**
 * Pitched roof spanning width w (X), depth d (Z), height h: two thick shingled
 * slopes with a ridge cap (v0.34), over a gable wall set back under the eaves.
 */
export function gableRoof(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, overhang = 0.25): THREE.Mesh {
  const hw = w / 2 + overhang, len = d + overhang * 2;
  const t = Math.min(0.24, h * 0.35);
  const g = cached(`roof${w},${h},${d},${overhang}`, () => {
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(-hw + (t * hw) / h, 0);
    shape.lineTo(0, h - t);
    shape.lineTo(hw - (t * hw) / h, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false });
    geo.translate(0, 0, -len / 2);
    return geo;
  });
  const roof = mesh(g, mat(color, { surface: 'roof' }), x, y, z);
  const wall = cached(`gable${w},${h},${d},${t}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h - t * 0.6); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    return geo;
  });
  roof.add(mesh(wall, mat(PAL.cream, { surface: 'boards' })));
  const c = new THREE.Color(color).multiplyScalar(0.72);
  roof.add(box(0.3, 0.16, len + 0.06, mat(c.getHex()), 0, h - 0.1, 0));
  return roof;
}

/** Simple door/window panel slightly in front of a wall. */
export function panel(w: number, h: number, color: number, x: number, y: number, z: number, rotY = 0): THREE.Mesh {
  const g = cached(`panel${w},${h}`, () => new THREE.BoxGeometry(w, h, 0.08));
  const m = mesh(g, color, x, y + h / 2, z, false);
  m.rotation.y = rotY;
  return m;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

export function fenceLine(ax: number, az: number, bx: number, bz: number, color: number, postEvery = 1.4): THREE.Group {
  const g = new THREE.Group();
  const dx = bx - ax, dz = bz - az;
  const len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.round(len / postEvery));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    g.add(box(0.16, 0.9, 0.16, color, ax + dx * t, 0, az + dz * t));
  }
  const ang = Math.atan2(dx, dz);
  for (const y of [0.35, 0.7]) {
    const rail = box(0.08, 0.1, len, color, (ax + bx) / 2, y, (az + bz) / 2);
    rail.rotation.y = ang;
    rail.castShadow = false;
    g.add(rail);
  }
  return g;
}
