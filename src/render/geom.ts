import * as THREE from 'three';
import { PAL, mat, wallSurface } from './materials';
import { surfaceQuality, type Surface } from './surface';

/**
 * Tiny procedural modelling kit. Every model in the game is assembled from
 * these primitives, so there are no external model files to license or load.
 */
const geoCache = new Map<string, THREE.BufferGeometry>();
const sharedGeos = new Set<THREE.BufferGeometry>();
/** Geometry shared by every model that asks for the same key; never disposed with a model. */
export function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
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
export function chamferBox(w: number, h: number, d: number, c: number): THREE.BufferGeometry {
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

/**
 * Ground slab for yards (v0.35). Earth and grass get a ragged outline that
 * slopes into the lawn; paved yards get rounded corners. Always inside w × d.
 */
function slabGeometry(w: number, h: number, d: number, ragged: boolean): THREE.BufferGeometry {
  const top: number[][] = [], foot: number[][] = [];
  const hw = w / 2, hd = d / 2, r = ragged ? Math.min(1.1, hw * 0.4, hd * 0.4) : 0.35, slope = ragged ? 0.32 : 0.04;
  // outline: rounded rectangle, straight sides cut into short pieces when ragged
  const out: [number, number, number, number][] = []; // x, z, outward normal
  const corners: [number, number, number][] = [[hw - r, hd - r, 0], [-hw + r, hd - r, 1], [-hw + r, -hd + r, 2], [hw - r, -hd + r, 3]];
  corners.forEach(([cx, cz, q], i) => {
    for (let k = 0; k <= 5; k++) { const a = (q + k / 5) * Math.PI / 2; out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); }
    if (!ragged) return;
    const [nx, nz] = corners[(i + 1) % 4], a = ((q + 1) * Math.PI) / 2;
    const x0 = cx + Math.cos(a) * r, z0 = cz + Math.sin(a) * r, x1 = nx + Math.cos(a) * r, z1 = nz + Math.sin(a) * r;
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.7));
    for (let k = 1; k < n; k++) out.push([x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n, Math.cos(a), Math.sin(a)]);
  });
  for (const [x, z, nx, nz] of out) {
    const wob = ragged ? 0.17 + 0.17 * Math.sin(x * 1.9 + z * 2.7) * Math.cos(z * 1.3 - x * 0.8) : 0;
    foot.push([x - nx * wob, -h / 2, z - nz * wob, nx, nz]);
    top.push([x - nx * (wob + slope), h / 2, z - nz * (wob + slope), nx, nz]);
  }
  const pos: number[] = [], nor: number[] = [];
  const put = (p: number[], up: boolean) => {
    pos.push(p[0], p[1], p[2]);
    const l = Math.hypot(h, slope);
    if (up) nor.push(0, 1, 0); else nor.push((p[3] * h) / l, slope / l, (p[4] * h) / l);
  };
  for (let i = 0; i < out.length; i++) {
    const j = (i + 1) % out.length;
    put([0, h / 2, 0], true); put(top[j], true); put(top[i], true);
    for (const p of [foot[i], top[i], top[j], foot[i], top[j], foot[j]]) put(p, false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

/** Raised kerb stones round a paved yard. */
function rimGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const path = (s: THREE.Path, hw: number, hd: number, r: number) => {
    s.moveTo(hw, hd - r); s.absarc(hw - r, hd - r, r, 0, Math.PI / 2); s.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI);
    s.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5); s.absarc(hw - r, -hd + r, r, Math.PI * 1.5, Math.PI * 2);
  };
  const s = new THREE.Shape(); path(s, w / 2, d / 2, 0.35);
  const hole = new THREE.Path(); path(hole, w / 2 - 0.22, d / 2 - 0.22, 0.18); s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 5 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Yard slab for a big flat box on the ground, or null when the colour is a deck or a floor. */
function groundSlab(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh | null {
  const s = wallSurface(color, true), r = (color >> 16) & 255, gr = (color >> 8) & 255;
  if (s === 'wood' || s === 'roof' || s === 'metal' || s === 'curtain') return null;
  const green = gr > r * 1.08, ragged = s === 'soil' || s === 'turf' || green;
  const surface = ragged ? (green ? 'turf' : 'soil') : s === 'plain' || s === 'plaster' ? 'paving' : s;
  const m = mesh(cached(`slab${w},${h},${d},${ragged}`, () => slabGeometry(w, h, d, ragged)), mat(color, { surface }), x, y + h / 2, z);
  m.castShadow = false;
  if (!ragged && h >= 0.1) {
    const rim = mesh(cached(`rim${w},${h},${d}`, () => rimGeometry(w, h + 0.05, d)), mat(new THREE.Color(color).lerp(new THREE.Color(0xe2dccb), 0.55).getHex(), { surface: 'concrete' }), 0, -h / 2, 0);
    m.add(rim);
  }
  return m;
}

/**
 * Lean-to roof (v0.35): a thin slab over w × d whose front edge (+Z) hangs
 * `drop` lower than the back. The slope is part of the geometry, so tiles and
 * ribs follow it. `y` is the top of the back edge.
 */
export function leanRoof(w: number, d: number, drop: number, color: number, x = 0, y = 0, z = 0, surface: Surface = 'roof'): THREE.Mesh {
  const g = cached(`lean${w},${d},${drop}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-d / 2, 0); s.lineTo(d / 2, -drop); s.lineTo(d / 2, -drop - 0.12); s.lineTo(-d / 2, -0.12); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
    geo.translate(0, 0, -w / 2);
    geo.rotateY(-Math.PI / 2); // profile X → world Z
    return geo;
  });
  return mesh(g, mat(color, { surface }), x, y, z);
}

export function box(w: number, h: number, d: number, color: number | THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const min = Math.min(w, h, d);
  if (typeof color === 'number' && surfaceQuality() >= 1 && Math.abs(y) <= 0.05 && h >= 0.08 && h <= 0.3 && w >= 3.4 && d >= 3.4) {
    const yard = groundSlab(w, h, d, color, x, y, z);
    if (yard) return yard;
  }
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
