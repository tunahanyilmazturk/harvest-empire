import * as THREE from 'three';
import { mat } from './materials';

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

export function box(w: number, h: number, d: number, color: number | THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const g = cached(`box${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
  // y is the bottom of the box for easier stacking
  return mesh(g, color, x, y + h / 2, z);
}

export function cyl(rTop: number, rBot: number, h: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const g = cached(`cyl${rTop},${rBot},${h},${seg}`, () => new THREE.CylinderGeometry(rTop, rBot, h, seg));
  return mesh(g, color, x, y + h / 2, z);
}

export function cone(r: number, h: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const g = cached(`cone${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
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

/** Triangular prism roof spanning width w (X), depth d (Z), height h. */
export function gableRoof(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, overhang = 0.25): THREE.Mesh {
  const g = cached(`roof${w},${h},${d},${overhang}`, () => {
    const hw = w / 2 + overhang;
    const shape = new THREE.Shape();
    shape.moveTo(-hw, 0);
    shape.lineTo(hw, 0);
    shape.lineTo(0, h);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d + overhang * 2, bevelEnabled: false });
    geo.translate(0, 0, -(d + overhang * 2) / 2);
    return geo;
  });
  return mesh(g, color, x, y, z);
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
