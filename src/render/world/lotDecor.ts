import * as THREE from 'three';
import { DISTRICTS } from '../../data';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cyl, group, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { mergeParts } from '../models/mergeStatic';
import { makeSwayMaterial } from '../shaders';
import { PADS } from './bays';
import { driveDistance, drives } from './drives';
import { onRoad, type Prop } from './footpaths';
import { junctions } from './junctions';
import { LOT_Y, lotDistance, lots, type Lot } from './lots';
import { gateOf } from './roadGraph';
import { resolveRoads, toWorld, type P } from './roads';
import { terrainHeight } from './terrain';

/**
 * Street furniture (v0.57): flower boxes, benches, hedges and street trees on
 * the paved lots. Places are worked out once (pure, `decorSpots`); a building
 * shows the ones its model leaves free, and more of them as it grows.
 */
export type DecorKind = 'flowers' | 'blooms' | 'bench' | 'hedge' | 'topiary' | 'tree';
export interface Spot {
  kind: DecorKind;
  /** Position in the building's own frame, and which way the front faces there. */
  lx: number; lz: number; turn: number;
  x: number; z: number;
  /** Shown from this model tier on. */
  tier: number;
}
/** Half length, half depth and height of each kind. */
const SIZE: Record<DecorKind, [number, number, number]> = {
  flowers: [0.6, 0.25, 0.8], blooms: [0.6, 0.25, 0.8], bench: [0.75, 0.25, 0.9], hedge: [0.55, 0.22, 0.7], topiary: [0.3, 0.3, 1.5], tree: [0.45, 0.45, 3.4],
};
const TIER: Record<DecorKind, number> = { hedge: 0, flowers: 0, blooms: 0, bench: 1, topiary: 1, tree: 1 };
/** What stands along a street front, over and over. */
const FRONT: DecorKind[] = ['topiary', 'flowers', 'bench', 'blooms'];

/** Clear of roads, drives, gates, crossings, parked trucks, name boards and whatever `taken` lists. */
function free(l: Lot, kind: DecorKind, x: number, z: number, turn: number, taken: Prop[]): boolean {
  const r = SIZE[kind][0];
  if (lotDistance(l, x, z) > -0.2) return false;
  for (const road of resolveRoads()) for (let n = 1; n < road.pts.length; n++) if (segDist(x, z, road.pts[n - 1], road.pts[n]) < road.w / 2 + SIZE[kind][1] + (kind === 'bench' ? 0.3 : 0.24)) return false;
  for (const d of drives()) if (driveDistance(d, Math.max(...d.len), x, z) < r + 0.35) return false;
  const g = gateOf(l.id);
  if (Math.hypot(x - g.door[0], z - g.door[1]) < r + 1.9) return false; // its cart and the goods beside it
  for (const j of junctions()) if (j.arms.length >= 3 && Math.hypot(x - j.x, z - j.z) < j.r + 1 + r) return false;
  for (const p of Object.values(PADS)) if (x > p.x0 - r - 0.4 && x < p.x1 + r + 0.4 && z > p.z0 - r - 0.4 && z < p.z1 + r + 0.4) return false;
  if (DISTRICTS.some((d) => d.sign && Math.hypot(x - d.sign[0], z - d.sign[1]) < 2.3 + r)) return false;
  if (taken.some((p) => Math.hypot(x - p[0], z - p[1]) < p[2] + r + 0.25)) return false;
  // the trucks' ways through the yards, measured along its length
  const yaw = turn + Math.atan2(l.f.sin, l.f.cos), ax = Math.cos(yaw) * r, az = -Math.sin(yaw) * r;
  return ![-1, 0, 1].some((k) => onRoad(x + ax * k, z + az * k));
}

function segDist(x: number, z: number, a: P, b: P): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

/** Every place for street furniture, by building. `props`: lamps, poles and signs that are there already. */
export function decorSpots(props: Prop[]): Map<string, Spot[]> {
  const out = new Map<string, Spot[]>(), all = lots();
  for (const l of all) {
    if (l.kind !== 'paved') continue;
    const { f } = l, list: Spot[] = [], taken = props.slice();
    const add = (kind: DecorKind, lx: number, lz: number, turn: number): boolean => {
      const [x, z] = toWorld(f, lx, lz);
      if (!free(l, kind, x, z, turn, taken)) return false;
      list.push({ kind, lx, lz, turn, x, z, tier: TIER[kind] });
      if (kind === 'tree') taken.push([x, z, 1]);
      return true;
    };
    // each side: its outward direction, the building's edge, the lot's edge and its two ends
    const sides = [
      { n: [0, 1], own: f.cz + f.hz, edge: l.z1, a: f.cx - f.hx, b: f.cx + f.hx },
      { n: [0, -1], own: -(f.cz - f.hz), edge: -l.z0, a: f.cx - f.hx, b: f.cx + f.hx },
      { n: [1, 0], own: f.cx + f.hx, edge: l.x1, a: f.cz - f.hz, b: f.cz + f.hz },
      { n: [-1, 0], own: -(f.cx - f.hx), edge: -l.x0, a: f.cz - f.hz, b: f.cz + f.hz },
    ];
    for (const s of sides) {
      const [nx, nz] = s.n, turn = Math.atan2(nx, nz);
      const at = (o: number, t: number): P => (nz ? [t, o * nz] : [o * nx, t]);
      const street = l.street.some((q) => q[0] === nx && q[1] === nz);
      if (street) {
        // the trees first: they need the widest places
        if (s.edge - s.own > 2) for (let t = s.a + 1.4; t < s.b - 0.6; t += 4.4) add('tree', ...at(s.own + (s.edge - s.own - 0.5) * 0.5, t), turn);
        // along the line between yard and pavement, where nobody walks
        let k = 0;
        for (let t = s.a + 0.6; t < s.b - 0.4;) {
          const kind = FRONT[k % FRONT.length];
          if (add(kind, ...at(s.own - 0.05, t), turn)) { t += SIZE[kind][0] + 0.5 + SIZE[FRONT[(k + 1) % FRONT.length]][0]; k++; } else t += 0.5;
        }
      } else {
        const len = s.b - s.a, n = Math.floor((len - 0.8) / 1.12);
        for (let i = 0; i < n; i++) {
          const t = (s.a + s.b) / 2 + (i - (n - 1) / 2) * 1.12, [ox, oz] = toWorld(f, ...at(s.edge + 0.5, t));
          if (all.some((o) => o !== l && lotDistance(o, ox, oz) < 0)) continue; // open towards a neighbour's yard
          add('hedge', ...at(s.edge - 0.5, t), turn);
        }
      }
    }
    out.set(l.id, list);
  }
  return out;
}

/** Small leaves are plain facets: the detailed crowns cost more than all the buildings together here. */
const tuft = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);

/** Looks from the bazaar (v0.58): ids of what the flower boxes and the street trees wear. */
export interface DecorStyle { flowers?: string; trees?: string }
const FLOWERS: Record<string, [number[], number[]]> = {
  '': [[PAL.red, PAL.yellow, 0xffffff], [PAL.pink, 0x9a6fd0, 0xffffff]],
  fl_rose: [[0xc81e3a, 0xe8456a, 0xc81e3a], [0xf3a3b8, 0xfbdde4, 0xe8456a]],
  fl_lavender: [[0x8a5fc8, 0xa984e0, 0x8a5fc8], [0xb79af0, 0x7a4fb8, 0xd9c8fa]],
};
const TREES: Record<string, [color: number, leaves: boolean]> = { '': [PAL.leafLight, false], st_sakura: [0xf2a9c4, true], st_orange: [PAL.leafDark, false], st_maple: [0xd9502a, true] };

/** One piece of street furniture in a given look. */
export const styledPart = (kind: DecorKind, style: DecorStyle): THREE.Group => MODELS[kind](style);

const MODELS: Record<DecorKind, (style: DecorStyle) => THREE.Group> = {
  flowers: (s) => flowerBox(FLOWERS[s.flowers ?? ''][0]),
  blooms: (s) => flowerBox(FLOWERS[s.flowers ?? ''][1]),
  bench: () => group(
    box(1.5, 0.08, 0.42, PAL.wood, 0, 0.42, 0.04), box(1.5, 0.34, 0.07, PAL.wood, 0, 0.56, -0.2),
    box(0.1, 0.42, 0.42, 0x3a4a44, -0.58, 0, 0.02), box(0.1, 0.42, 0.42, 0x3a4a44, 0.58, 0, 0.02)),
  hedge: () => {
    const leaf = makeSwayMaterial(0x4f9a45, 0.01), g = new THREE.Group();
    for (const x of [-0.36, 0, 0.36]) { const m = new THREE.Mesh(tuft(0.34), leaf); m.position.set(x, 0.3, 0); m.scale.set(0.85, 1, 0.75); g.add(m); }
    return g;
  },
  topiary: () => {
    const g = group(cyl(0.3, 0.22, 0.42, 0xb8663f, 0, 0, 0, 10), cyl(0.33, 0.33, 0.08, 0xc97a50, 0, 0.38, 0, 10), cyl(0.05, 0.06, 0.5, PAL.trunk, 0, 0.42, 0, 6));
    const ball = new THREE.Mesh(tuft(0.42), makeSwayMaterial(PAL.leafDark, 0.015)); ball.position.y = 1.12;
    g.add(ball);
    return g;
  },
  tree: (s) => {
    const [leaf, leaves] = TREES[s.trees ?? ''];
    const g = group(box(0.95, 0.05, 0.95, 0x7a746a, 0, 0, 0), box(0.75, 0.07, 0.75, PAL.soil, 0, 0, 0));
    const trunk = new THREE.Mesh(trunkGeometry(0.08, 0.13, 1.6, 3, 0.5), mat(PAL.trunk));
    const crown = new THREE.Mesh(crownGeometry(0.95, 1.05, 12), makeSwayMaterial(leaf, 0.03, leaves, leaves ? undefined : 'tree')); crown.position.y = 2.35;
    g.add(trunk, crown);
    if (s.trees === 'st_orange') for (let k = 0; k < 16; k++) { const f = 1 - (2 * (k + 0.5)) / 16, a = k * 2.4, r = Math.sqrt(1 - f * f) * 0.95; g.add(sphere(0.11, PAL.orange, Math.cos(a) * r, 2.35 + f * 0.9, Math.sin(a) * r, 1)); }
    return g;
  },
};

function flowerBox(colors: number[]): THREE.Group {
  const g = group(box(1.2, 0.36, 0.44, PAL.wood, 0, 0, 0), box(1.26, 0.07, 0.5, PAL.woodDark, 0, 0.32, 0));
  const leaf = makeSwayMaterial(0x5aa545, 0.01);
  for (let k = 0; k < 5; k++) {
    const x = -0.46 + k * 0.23, m = new THREE.Mesh(tuft(0.17, 0), leaf); m.position.set(x, 0.44, 0); g.add(m);
    for (const z of [-0.09, 0.1]) g.add(sphere(0.085, colors[(k + (z > 0 ? 1 : 0)) % colors.length], x + z * 0.5, 0.58 + (k % 2) * 0.04, z, 0));
  }
  return g;
}

export class LotDecor {
  readonly group = new THREE.Group();
  /** Trees stand where people walk; the rest keeps to the edge of the yards. */
  readonly props: Prop[] = [];
  private spots: Map<string, Spot[]>;
  private shown = new Map<string, Spot[]>();
  private parts = new Map<DecorKind, { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; m: THREE.Matrix4 }[]>();
  private dirty = false;

  constructor(props: Prop[]) {
    this.group.name = 'lot-decor';
    this.spots = decorSpots(props);
    for (const list of this.spots.values()) for (const s of list) if (s.kind === 'tree') this.props.push([s.x, s.z, 0.35]);
    for (const kind of Object.keys(MODELS) as DecorKind[]) this.parts.set(kind, this.partsOf(kind, {}));
  }

  private style: DecorStyle = {};
  private made = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; m: THREE.Matrix4 }[]>();

  /** Changes the look of the flower boxes and the street trees; shows at once. */
  setStyle(style: DecorStyle): void {
    if (style.flowers === this.style.flowers && style.trees === this.style.trees) return;
    this.style = { ...style };
    this.parts.set('flowers', this.partsOf('flowers', { flowers: style.flowers }));
    this.parts.set('blooms', this.partsOf('blooms', { flowers: style.flowers }));
    this.parts.set('tree', this.partsOf('tree', { trees: style.trees }));
    this.dirty = true;
    this.flush();
  }

  private partsOf(kind: DecorKind, style: DecorStyle) {
    const key = `${kind}|${style.flowers ?? ''}|${style.trees ?? ''}`, hit = this.made.get(key);
    if (hit) return hit;
    const g = MODELS[kind](style), list: { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; m: THREE.Matrix4 }[] = [];
    mergeParts(g, new Set());
    g.updateMatrixWorld(true);
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) list.push({ geo: m.geometry, mat: m.material, m: m.matrixWorld.clone() }); });
    this.made.set(key, list);
    return list;
  }

  /** The building's model changed: `solid` are the boxes of its parts in its own frame, null when it is gone. */
  set(id: string, tier: number, solid: THREE.Box3[] | null): void {
    const all = this.spots.get(id);
    if (!all) return;
    this.shown.set(id, !solid ? [] : all.filter((s) => {
      if (s.tier > tier) return false;
      const [w, d, h] = SIZE[s.kind], side = Math.abs(Math.sin(s.turn)) > 0.5, hx = (side ? d : w) + 0.08, hz = (side ? w : d) + 0.08;
      return !solid.some((b) => b.min.y < h && b.max.y > LOT_Y + 0.06 && b.min.x < s.lx + hx && b.max.x > s.lx - hx && b.min.z < s.lz + hz && b.max.z > s.lz - hz);
    }));
    this.dirty = true;
  }

  /** Redraws everything after one or more `set` calls. */
  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    for (const c of [...this.group.children]) { (c as THREE.InstancedMesh).dispose(); this.group.remove(c); }
    const by = new Map<DecorKind, THREE.Matrix4[]>();
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (const [id, list] of this.shown) {
      const f = lots().find((l) => l.id === id)!.f, base = Math.atan2(f.sin, f.cos);
      for (const s of list) {
        const m = new THREE.Matrix4().compose(new THREE.Vector3(s.x, Math.max(0, terrainHeight(s.x, s.z)) + LOT_Y, s.z), q.setFromAxisAngle(up, base + s.turn), one);
        const l = by.get(s.kind); if (l) l.push(m); else by.set(s.kind, [m]);
      }
    }
    const m4 = new THREE.Matrix4();
    for (const [kind, list] of by) for (const p of this.parts.get(kind)!) {
      const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m4.multiplyMatrices(m, p.m)));
      im.castShadow = im.receiveShadow = true;
      im.raycast = () => {};
      this.group.add(im);
    }
  }
}

/** Boxes of a model's solid parts in the building's frame, instance by instance. */
export function solidParts(model: THREE.Object3D): THREE.Box3[] {
  model.updateMatrixWorld(true);
  const out: THREE.Box3[] = [], m4 = new THREE.Matrix4();
  model.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || !m.visible) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    if (m.isInstancedMesh) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); out.push(m.geometry.boundingBox!.clone().applyMatrix4(m4.premultiply(m.matrixWorld))); }
    else out.push(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
  });
  return out;
}
