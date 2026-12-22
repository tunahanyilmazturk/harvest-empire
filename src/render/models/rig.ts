import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cached, chamferBox, mesh } from '../geom';
import { PAL, mat, paintMaterial } from '../materials';
import { surfaceQuality } from '../surface';

/**
 * Kit for things that move: people, animals, vehicles (v0.36).
 *
 * A figure is described with many small rounded parts, then `bake` folds
 * every rigid piece (a torso with its head and hat, one leg, one wheel) into
 * a single mesh with the colours in its vertices. All of them share one
 * material and the geometry is cached per key, so a detailed villager costs
 * five draw calls and twenty villagers share their shapes.
 */
interface Baked { geo: THREE.BufferGeometry; material: THREE.Material }
const bakes = new Map<string, Baked[]>();

/** Glass, lamps and see-through parts keep their own material (the night lights them). */
const special = (m: THREE.MeshLambertMaterial) => m.transparent || !m.color || m.emissive?.getHex() !== 0 || m.color.getHex() === PAL.glass;
/** Window glow changes the glass's emissive at night, so ask by colour first. */
const isGlass = (m: THREE.MeshLambertMaterial) => m.color?.getHex() === PAL.glass;

/** Folds the parts into as few meshes as possible. `key` must name everything that changes the result. */
export function bake(key: string, parts: () => THREE.Object3D[]): THREE.Group {
  const k = `${key}|${surfaceQuality()}`;
  let list = bakes.get(k);
  if (!list) {
    const root = new THREE.Group();
    root.add(...parts());
    root.updateMatrixWorld(true);
    const tiny = [0.034, 0.032, 0][surfaceQuality()];
    const paint: THREE.BufferGeometry[] = [], rest = new Map<THREE.Material, THREE.BufferGeometry[]>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mt = m.material as THREE.MeshLambertMaterial;
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      // rivets, buttons and wheel nuts are not worth drawing below high quality
      g.applyMatrix4(m.matrixWorld);
      g.computeBoundingSphere();
      if (g.boundingSphere!.radius < tiny) { g.dispose(); return; }
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name);
      if (isGlass(mt) || special(mt)) { const l = rest.get(mt) ?? []; l.push(g); rest.set(mt, l); return; }
      const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.set([mt.color.r, mt.color.g, mt.color.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      paint.push(g);
    });
    const fold = (gs: THREE.BufferGeometry[], id: string) => cached(`bake:${k}:${id}`, () => { const out = mergeGeometries(gs, false)!; gs.forEach((g) => g.dispose()); return out; });
    list = [];
    if (paint.length) list.push({ geo: fold(paint, 'paint'), material: paintMaterial() });
    let i = 0;
    for (const [material, gs] of rest) list.push({ geo: fold(gs, `m${i++}`), material });
    bakes.set(k, list);
  }
  const g = new THREE.Group();
  for (const b of list) g.add(mesh(b.geo, b.material));
  return g;
}

export interface BoneSpec {
  /** Index of the parent bone in the list, or -1. */
  parent: number;
  /** Rest position relative to the parent (to the figure for a root bone). */
  at: [number, number, number];
  /** Parts that move with this bone, placed relative to it. */
  parts?: () => THREE.Object3D[];
}
const rigs = new Map<string, { geo: THREE.BufferGeometry; inverses: THREE.Matrix4[] }>();

/**
 * A jointed figure in one draw call (v0.37): every part is baked into a single
 * skinned mesh, each vertex following exactly one bone. Things a figure holds
 * are added to a bone like to any other object. `key` follows the rule of `bake`.
 */
export function bakeRig(key: string, spec: BoneSpec[], radius = 1.3): { group: THREE.Group; bones: THREE.Bone[] } {
  const k = `${key}|${surfaceQuality()}`;
  const group = new THREE.Group();
  const bones = spec.map((b) => { const o = new THREE.Bone(); o.position.set(...b.at); return o; });
  spec.forEach((b, i) => (b.parent < 0 ? group : bones[b.parent]).add(bones[i]));
  let rig = rigs.get(k);
  if (!rig) {
    group.updateMatrixWorld(true);
    const geos: THREE.BufferGeometry[] = [];
    spec.forEach((b, i) => {
      if (!b.parts) return;
      for (const m of bake(`${key}#${i}`, b.parts).children as THREE.Mesh[]) {
        const g = m.geometry.clone().applyMatrix4(bones[i].matrixWorld);
        const n = g.getAttribute('position').count;
        const index = new Uint8Array(n * 4), weight = new Uint8Array(n * 4);
        for (let v = 0; v < n; v++) { index[v * 4] = i; weight[v * 4] = 255; }
        g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
        geos.push(g);
      }
    });
    const geo = cached(`rig:${k}`, () => { const out = mergeGeometries(geos, false)!; geos.forEach((g) => g.dispose()); return out; });
    rig = { geo, inverses: bones.map((b) => b.matrixWorld.clone().invert()) };
    rigs.set(k, rig);
  }
  const skin = new THREE.SkinnedMesh(rig.geo, paintMaterial(true));
  skin.castShadow = skin.receiveShadow = true;
  skin.bind(new THREE.Skeleton(bones, rig.inverses), new THREE.Matrix4());
  // roomy enough for any pose, so it never has to be measured per frame
  skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, radius * 0.55, 0), radius);
  group.add(skin);
  return { group, bones };
}

/** A joint: a group at (x, y, z) whose children hang from it. */
export function joint(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(...children);
  return g;
}

/** Box with soft edges; `y` is its bottom. Thin parts stay plain, small ones get a chamfer, bodies are rounded. */
export function soft(w: number, h: number, d: number, color: number | THREE.Material, x = 0, y = 0, z = 0, r = Math.min(w, h, d) * 0.3): THREE.Mesh {
  const min = Math.min(w, h, d), q = surfaceQuality();
  const kind = q < 1 || min < (q < 2 ? 0.13 : 0.045) ? 0 : min < 0.3 || q < 2 ? 1 : 2;
  const g = cached(`soft${w},${h},${d},${r},${kind}`, () => (kind === 0 ? new THREE.BoxGeometry(w, h, d) : kind === 1 ? chamferBox(w, h, d, Math.min(r * 0.8, min * 0.4)) : new RoundedBoxGeometry(w, h, d, 2, Math.min(r, min * 0.49))));
  return mesh(g, color, x, y + h / 2, z);
}

/** Segments round a shape of radius `r`: nothing small spends many. */
function round(r: number, seg: number): number {
  const q = surfaceQuality();
  const cap = r < 0.03 ? 5 : r < 0.06 ? 7 : r < 0.13 ? 9 : r < 0.34 ? 14 : 18;
  return Math.max(4, Math.min(seg, q < 1 ? Math.round(cap * 0.5) : q < 2 ? Math.round(cap * 0.7) : cap));
}

/** Turned shape: `profile` lists [radius, height] from the bottom up. */
export function turned(profile: [number, number][], color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 14): THREE.Mesh {
  const n = round(Math.max(...profile.map((p) => p[0])), seg);
  return mesh(cached(`turn${profile.join(';')},${n}`, () => new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), n)), color, x, y, z);
}

/** Rounded limb hanging down from (x, y, z). */
export function limb(r: number, len: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const n = round(r, 9);
  return mesh(cached(`limb${r},${len},${n}`, () => new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), n > 6 ? 2 : 1, n)), color, x, y - len / 2, z);
}

/** Squashed ball. */
export function ball(rx: number, ry: number, rz: number, color: number | THREE.Material, x = 0, y = 0, z = 0, seg = 12): THREE.Mesh {
  const n = round(Math.max(rx, ry, rz), seg), q = surfaceQuality();
  const m = mesh(cached(`ball${n},${q < 2}`, () => new THREE.SphereGeometry(1, n, Math.max(3, Math.round(n * (q < 2 ? 0.55 : 0.65))))), color, x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
}

/** Side profile ([z, y] points) pulled out to `w` along X, with a bevelled outline. */
export function profile(points: [number, number][], w: number, color: number | THREE.Material, bevel = 0.05): THREE.Mesh {
  const b = surfaceQuality() < 1 ? 0 : bevel;
  return mesh(cached(`prof${points.join(';')},${w},${b}`, () => {
    const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ExtrudeGeometry(s, b ? { depth: w - b * 2, bevelEnabled: true, bevelSize: b, bevelOffset: -b, bevelThickness: b, bevelSegments: 1 } : { depth: w, bevelEnabled: false });
    g.translate(0, 0, -(w - b * 2) / 2);
    g.rotateY(-Math.PI / 2); // profile X → world Z
    return g;
  }), color);
}

/** Flat window between two points of a side profile. */
export function pane(w: number, a: [number, number], b: [number, number], color: number | THREE.Material = PAL.glass, thick = 0.05): THREE.Mesh {
  const dz = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dz, dy);
  const m = mesh(cached(`pane${w},${l.toFixed(3)},${thick}`, () => new THREE.BoxGeometry(w, l, thick)), color, 0, (a[1] + b[1]) / 2, (a[0] + b[0]) / 2);
  m.rotation.x = Math.atan2(dz, dy);
  return m;
}

/** Mudguard: a half ring over a wheel at (x, y, z). */
export function guard(r: number, w: number, color: number, x: number, y: number, z: number, from = 0.05, to = 0.95): THREE.Mesh {
  return mesh(cached(`guard${r},${w},${from},${to}`, () => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r + 0.05, Math.PI * from, Math.PI * to, false);
    s.absarc(0, 0, r, Math.PI * to, Math.PI * from, true);
    const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 7 });
    g.translate(0, 0, -w / 2);
    g.rotateY(-Math.PI / 2);
    return g;
  }), color, x, y, z);
}

/** Lying cylinder: `axis` 'x' (axles) or 'z' (lamps). */
export function rod(r: number, len: number, color: number | THREE.Material, axis: 'x' | 'z', x: number, y: number, z: number, seg = 12): THREE.Mesh {
  const n = round(r, seg);
  const m = mesh(cached(`rod${r},${len},${n}`, () => new THREE.CylinderGeometry(r, r, len, n)), color, x, y, z);
  if (axis === 'x') m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
  return m;
}

/** Glowing headlight bulb: lit by the night like the street lamps. */
export const lampMaterial = () => mat(PAL.yellow, { emissive: 0x6b5a20 });

/** A tyre on a rim with wheel nuts, turning about X. `lugs` adds a tractor tread. */
export function wheel(r: number, w: number, rim: number, lugs = 0): THREE.Group {
  const g = bake(`wheel${r},${w},${rim},${lugs}`, () => {
    const h = w / 2;
    const tyre = turned([[r * 0.58, -h * 0.75], [r * 0.64, -h], [r * 0.9, -h], [r, -h * 0.55], [r, h * 0.55], [r * 0.9, h], [r * 0.64, h], [r * 0.58, h * 0.75]], 0x2b2b30, 0, 0, 0, 18);
    tyre.rotation.z = Math.PI / 2;
    const out: THREE.Object3D[] = [tyre, rod(r * 0.6, w * 0.72, rim, 'x', 0, 0, 0, 14), rod(r * 0.2, w * 0.98, 0xd9dce0, 'x', 0, 0, 0, 8)];
    if (surfaceQuality() >= 2) for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; out.push(rod(r * 0.07, w * 0.8, 0x55585e, 'x', 0, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, 5)); }
    if (surfaceQuality() >= 2) for (let i = 0; i < lugs; i++) for (const s of [-1, 1]) {
      const a = ((i + (s > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2;
      const l = mesh(cached(`lug${r},${w}`, () => new THREE.BoxGeometry(h * 1.05, r * 0.09, r * 0.13)), 0x232327, s * h * 0.45, Math.cos(a) * r, Math.sin(a) * r);
      l.rotation.set(a, 0, 0);
      out.push(l);
    }
    return out;
  });
  // the body above throws the shadow; wheels would only add to its cost
  for (const m of g.children) m.castShadow = false;
  return g;
}
