import * as THREE from 'three';
import { box, cone, cyl, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { WATER_OBSTACLES, makeSwayMaterial, makeWaterMaterial } from '../shaders';
import { riverX, RIVER_HALF, nearestFootprint } from './roads';
import { makeWorker } from '../models/characters';
import type { RoadNetwork } from './roadMesh';
import { LAKE } from './terrain';

/**
 * The river (v0.13): water surface, banks, the stage-dependent bridge and the
 * life on the water (ducks, jumping fish, an angler on the bank).
 *
 * The bridge grows with the farm: a wooden trestle bridge (stages 1–2), a
 * three-arch stone bridge (stage 3) and a grand stone bridge with a white
 * balustrade, lanterns and banners (stage 4+). All variants share one deck
 * profile, so the delivery truck follows the same curve over each of them.
 */

type P = [number, number];

export const BRIDGE_Z = 20.5;
export const BRIDGE_X = riverX(BRIDGE_Z);
export const BRIDGE_ROT = Math.atan2(0.1, 10);
/** Half length of the deck, where it meets the road surface. */
const DECK_HALF = 5.4;
/** Water surface height (the ribbon's y). */
export const WATER_Y = -0.45;
const WATER_W = RIVER_HALF * 2 + 2.6;

/** Top of the bridge deck at `s` metres from its middle (along the road). */
export function deckTop(s: number): number {
  const a = Math.min(1, Math.abs(s) / DECK_HALF);
  return 0.24 + 0.6 * Math.cos((a * Math.PI) / 2);
}

/** Deck height under a world x on the bridge road (for vehicles). */
export function bridgeDeckY(x: number): number {
  return deckTop((x - BRIDGE_X) / Math.cos(BRIDGE_ROT));
}

/** Seeded random so the banks look the same on every load. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Collects boxes per material and merges them into one mesh each, so the
 * bridges (hundreds of stones and balusters) cost a handful of draw calls.
 */
class Batch {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();

  /** Box with its bottom-centre at (x, y, z) before rotation about its centre. */
  box(w: number, h: number, d: number, color: number | THREE.Material, x: number, y: number, z: number, rz = 0, ry = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    this.add(g, color, x, y + h / 2, z, rz, ry);
  }
  /** Box between two deck points: follows the slope from (s0, y0) to (s1, y1), hanging `h` below them. */
  slab(s0: number, y0: number, s1: number, y1: number, h: number, d: number, z: number, color: number | THREE.Material, up = 0) {
    const len = Math.hypot(s1 - s0, y1 - y0) + 0.02;
    const a = Math.atan2(y1 - y0, s1 - s0);
    const g = new THREE.BoxGeometry(len, h, d);
    this.add(g, color, (s0 + s1) / 2, (y0 + y1) / 2 - h / 2 + up, z, a);
  }
  cyl(r: number, h: number, color: number | THREE.Material, x: number, y: number, z: number, seg = 8) {
    this.add(new THREE.CylinderGeometry(r, r, h, seg), color, x, y + h / 2, z);
  }
  add(g: THREE.BufferGeometry, color: number | THREE.Material, x: number, y: number, z: number, rz = 0, ry = 0) {
    const m = typeof color === 'number' ? mat(color) : color;
    this.q.setFromEuler(this.e.set(0, ry, rz));
    g.applyMatrix4(this.m4.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(1, 1, 1)));
    const ng = g.index ? g.toNonIndexed() : g;
    ng.deleteAttribute('uv');
    if (!this.parts.has(m)) this.parts.set(m, []);
    this.parts.get(m)!.push(ng);
  }
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [m, list] of this.parts) {
      const merged = mergeAll(list);
      const mesh = new THREE.Mesh(merged, m);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      out.add(mesh);
    }
    return out;
  }
}

function mergeAll(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}

// ------------------------------------------------------------------ bridges --

type BridgeKind = 'wood' | 'stone' | 'grand';

interface BridgeBuild { group: THREE.Group; obstacles: P[]; radius: number; lamps: THREE.Object3D[]; flags: THREE.Object3D[] }

/** Stone abutments where the deck lands on each bank, under the road ends. */
function abutments(b: Batch, w: number, color: number) {
  for (const sg of [-1, 1]) {
    b.box(1.8, 1.85, w + 1.2, color, sg * 5.9, -1.65, 0);
    // wing walls angled back along the banks
    for (const zs of [-1, 1]) b.box(1.6, 1.6, 0.5, color, sg * 6.2, -1.6, zs * (w / 2 + 0.75), 0, sg * zs * 0.45);
    b.box(1.9, 0.12, w + 1.3, PAL.stoneDark, sg * 5.9, 0.12, 0);
  }
}

function woodBridge(): BridgeBuild {
  const b = new Batch();
  const W = 4;
  const N = 28;
  // plank deck: alternating tones read as boards laid across the road
  for (let i = 0; i < N; i++) {
    const s0 = -6 + (12 * i) / N, s1 = -6 + (12 * (i + 1)) / N;
    b.slab(s0, deckTop(s0), s1, deckTop(s1), 0.16, W, 0, i % 2 ? PAL.plank : PAL.woodLight);
  }
  // stringers under the deck, and rails
  for (let i = 0; i < 12; i++) {
    const s0 = -6 + i, s1 = s0 + 1;
    for (const z of [-1.5, 1.5]) b.slab(s0, deckTop(s0) - 0.16, s1, deckTop(s1) - 0.16, 0.3, 0.3, z, PAL.woodDark);
    for (const z of [-1.9, 1.9]) b.slab(s0, deckTop(s0) + 0.95, s1, deckTop(s1) + 0.95, 0.12, 0.14, z, PAL.woodDark);
    for (const z of [-1.9, 1.9]) b.slab(s0, deckTop(s0) + 0.5, s1, deckTop(s1) + 0.5, 0.08, 0.08, z, PAL.wood);
  }
  for (let s = -5.5; s <= 5.51; s += 1.1) for (const z of [-1.9, 1.9]) b.box(0.16, 1, 0.16, PAL.woodDark, s, deckTop(s) - 0.05, z);
  // trestles: pairs of piles with an X brace, either side of the channel
  const obstacles: P[] = [];
  for (const s of [-2.6, 2.6]) {
    const top = deckTop(s) - 0.4;
    for (const z of [-1.5, 0, 1.5]) { b.cyl(0.16, top + 2.2, PAL.woodDark, s, -2.2, z, 7); obstacles.push([s, z]); }
    b.box(0.22, 0.22, 3.4, PAL.woodDark, s, top - 0.2, 0);
  }
  abutments(b, W, PAL.stone);
  const g = b.build();
  // X braces (rotated about x, easier as meshes)
  for (const s of [-2.6, 2.6]) for (const sg of [-1, 1]) {
    const top = deckTop(s) - 0.6;
    const br = box(0.08, Math.hypot(3, top + 0.5), 0.08, PAL.wood, 0, 0, 0);
    br.geometry = br.geometry.clone();
    br.geometry.translate(0, -Math.hypot(3, top + 0.5) / 2, 0);
    br.position.set(s - 0.12, top, sg * 1.5);
    br.rotation.x = sg * Math.atan2(3, top + 0.5);
    g.add(br);
  }
  return { group: g, obstacles, radius: 0.16, lamps: [], flags: [] };
}

/** Bottom of the arch ring at s: three spans over the river, solid over piers and abutments. */
const SPANS: [number, number, number][] = [[-5, -2.2, 0.72], [-1.5, 1.5, 1.05], [2.2, 5, 0.72]];
function archBottom(s: number): number {
  for (const [a, b, rise] of SPANS) if (s > a && s < b) return -0.6 + rise * Math.sin((Math.PI * (s - a)) / (b - a));
  return -1.7;
}

function stoneBridge(grand: boolean): BridgeBuild {
  const b = new Batch();
  const W = grand ? 5 : 4.6;
  const stone = grand ? 0xc9c0b0 : PAL.stone;
  const dark = grand ? 0xa39a8c : PAL.stoneDark;
  const light = grand ? 0xf2ece0 : 0xd8cfc0;
  const N = 36;
  for (let i = 0; i < N; i++) {
    const s0 = -6 + (12 * i) / N, s1 = -6 + (12 * (i + 1)) / N;
    const y0 = deckTop(s0), y1 = deckTop(s1);
    b.slab(s0, y0, s1, y1, 0.3, W - 0.2, 0, i % 3 === 1 ? (grand ? 0xbdb4a4 : 0xaea79a) : stone);
    // kerb strips either side of the carriageway
    for (const z of [-(W / 2 - 0.7), W / 2 - 0.7]) b.slab(s0, y0 + 0.05, s1, y1 + 0.05, 0.08, 0.3, z, light);
  }
  // spandrel walls with arch openings, and the voussoir ring under them
  const step = 0.3;
  for (let s = -5.4; s < 5.4 - 1e-6; s += step) {
    const sm = s + step / 2;
    const top = deckTop(sm) - 0.05;
    const bot = archBottom(sm);
    for (const zs of [-1, 1]) {
      b.box(step + 0.01, top - bot, 0.45, (Math.floor(s / step) % 4 === 0) ? dark : stone, sm, bot, zs * (W / 2 - 0.22));
      if (bot > -1.6) b.box(step + 0.02, 0.24, 0.5, light, sm, bot - 0.02, zs * (W / 2 - 0.2));
    }
    // vault soffit across the width
    if (bot > -1.6) b.box(step + 0.01, 0.12, W - 0.6, dark, sm, bot - 0.02, 0);
  }
  // piers with pointed cutwaters (upstream is -z, the river flows to +z)
  const obstacles: P[] = [];
  for (const s of [-1.85, 1.85]) {
    b.box(0.75, 1.3, W, dark, s, -1.8, 0);
    for (const zs of [-1, 1]) {
      b.box(0.53, 1.4, 0.53, dark, s, -1.8, zs * (W / 2), 0, Math.PI / 4);
      b.add(new THREE.ConeGeometry(0.4, 0.4, 4), light, s, -0.2, zs * (W / 2), 0, Math.PI / 4);
      obstacles.push([s, zs * (W / 2 - 0.2)]);
    }
    obstacles.push([s, 0]);
  }
  // parapets: a solid wall with a cap, or a white balustrade on the grand bridge
  const lamps: THREE.Object3D[] = [];
  for (let s = -5.8; s < 5.8 - 1e-6; s += step) {
    const s1 = s + step, y0 = deckTop(s), y1 = deckTop(s1);
    for (const zs of [-1, 1]) {
      const z = zs * (W / 2 - 0.15);
      if (grand) {
        b.slab(s, y0 + 0.12, s1, y1 + 0.12, 0.12, 0.34, z, light);
        b.box(0.11, 0.55, 0.11, light, s + step / 2, (y0 + y1) / 2 + 0.06, z);
        b.slab(s, y0 + 0.82, s1, y1 + 0.82, 0.14, 0.36, z, light);
      } else {
        b.slab(s, y0 + 0.62, s1, y1 + 0.62, 0.62, 0.3, z, stone);
        b.slab(s, y0 + 0.72, s1, y1 + 0.72, 0.1, 0.38, z, light);
      }
    }
  }
  abutments(b, W, dark);
  // end pillars
  for (const sg of [-1, 1]) for (const zs of [-1, 1]) {
    const s = sg * 5.75, y = deckTop(s) - 0.1;
    b.box(0.6, grand ? 1.3 : 1.05, 0.6, grand ? light : stone, s, y, zs * (W / 2 - 0.15));
    if (grand) b.add(new THREE.IcosahedronGeometry(0.24, 1), light, s, y + 1.52, zs * (W / 2 - 0.15));
  }
  const g = b.build();
  const flags: THREE.Object3D[] = [];
  if (grand) {
    // lanterns over the piers and at the ends, glowing at night
    const bulb = mat(PAL.yellow, { emissive: 0x806010 });
    for (const s of [-5.75, -1.85, 1.85, 5.75]) for (const zs of [-1, 1]) {
      const z = zs * (W / 2 - 0.15);
      const y = s === -5.75 || s === 5.75 ? deckTop(s) + 1.2 : deckTop(s) + 0.95;
      const lamp = new THREE.Group();
      lamp.add(cyl(0.05, 0.07, 1.1, PAL.black, 0, 0, 0, 6), box(0.26, 0.06, 0.26, PAL.black, 0, 1.1, 0));
      lamp.add(roundSphere(0.15, bulb, 0, 1.3, 0, 8), cone(0.2, 0.2, PAL.black, 0, 1.42, 0, 4));
      lamp.position.set(s, y, z);
      g.add(lamp);
      lamps.push(lamp);
    }
    // banners on tall poles at both ends
    for (const sg of [-1, 1]) for (const zs of [-1, 1]) {
      const pole = cyl(0.06, 0.06, 4.2, PAL.white, sg * 6.6, -0.2, zs * (W / 2 + 0.9), 6);
      const flag = new THREE.Group();
      const cloth = box(0.04, 1.1, 0.75, zs > 0 ? PAL.red : PAL.gold, 0, -1.1, 0.4);
      cloth.castShadow = false;
      flag.add(cloth, box(0.05, 0.2, 0.75, zs > 0 ? PAL.gold : PAL.red, 0, -1.35, 0.4));
      flag.position.set(sg * 6.6, 3.95, zs * (W / 2 + 0.9));
      g.add(pole, flag);
      flags.push(flag);
    }
  }
  return { group: g, obstacles, radius: 0.42, lamps, flags };
}

// -------------------------------------------------------------------- ducks --

function makeDuck(scale: number, mother: boolean): THREE.Group {
  const g = new THREE.Group();
  const bodyC = mother ? 0x9a7a55 : 0xf3d35a;
  const body = sphere(0.28, bodyC, 0, 0.08, 0, 1);
  body.scale.set(0.8, 0.6, 1.15);
  const tail = cone(0.1, 0.22, bodyC, 0, 0.1, -0.32, 4);
  tail.rotation.x = -2.2;
  const head = roundSphere(0.14, mother ? 0x3f7f4a : 0xf3d35a, 0, 0.34, 0.22, 8);
  const beak = box(0.12, 0.05, 0.14, PAL.orange, 0, 0.29, 0.38);
  g.add(body, tail, head, beak, sphere(0.025, PAL.black, -0.07, 0.38, 0.32, 0), sphere(0.025, PAL.black, 0.07, 0.38, 0.32, 0));
  if (mother) g.add(box(0.3, 0.04, 0.05, PAL.white, 0, 0.26, 0.16));
  g.scale.setScalar(scale);
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

// -------------------------------------------------------------------- river --

export class River {
  readonly group = new THREE.Group();
  private water: THREE.Mesh;
  private waterMat: ReturnType<typeof makeWaterMaterial>;
  private bridgeKind: BridgeKind | null = null;
  private bridge?: BridgeBuild;
  private bridgeGroup = new THREE.Group();
  /** Static obstacles (rocks), then the bridge's, then built piers and the ducks. */
  private rockObs: THREE.Vector3[] = [];
  private bridgeObs: THREE.Vector3[] = [];
  private sideObs: THREE.Vector3[] = [];
  private ducks: THREE.Group[] = [];
  private duckPhase = 0;
  private duckObs = new THREE.Vector3();
  private fish: THREE.Group;
  private fishJump = { t: 99, next: 3, x: 0, z: 0, dx: 0, dz: 1 };
  private splashes: { mesh: THREE.Mesh; t: number }[] = [];
  private angler?: { rod: THREE.Group; bob: THREE.Mesh; base: THREE.Vector3 };
  private watersideKey = '';

  constructor(private quality: number, private roads: RoadNetwork, private heightAt: (x: number, z: number) => number) {
    const pts: P[] = [];
    for (let z = -204; z <= 204; z += 6) pts.push([riverX(z), z]);
    this.waterMat = makeWaterMaterial(WATER_W);
    this.waterMat.uniforms.uLake.value.set(LAKE.x, LAKE.z, LAKE.rx * 1.04, LAKE.rz * 1.04);
    this.water = waterRibbon(pts, WATER_W, WATER_Y, this.waterMat);
    this.water.renderOrder = -2000; // under the (transparent) roads at the bridge approaches
    this.group.add(this.water);
    this.bridgeGroup.position.set(BRIDGE_X, 0, BRIDGE_Z);
    this.bridgeGroup.rotation.y = BRIDGE_ROT;
    this.group.add(this.bridgeGroup);
    this.buildBanks();
    this.buildLilies();
    this.buildDucks();
    this.fish = makeFishShape();
    this.fish.visible = false;
    this.group.add(this.fish);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 24), ringMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = -1900;
      m.visible = false;
      this.group.add(m);
      this.splashes.push({ mesh: m, t: 9 });
    }
    this.buildAngler();
    this.setStage(1);
  }

  /** Swaps the bridge when the stage crosses a threshold. */
  setStage(stage: number) {
    const kind: BridgeKind = stage >= 4 ? 'grand' : stage >= 3 ? 'stone' : 'wood';
    if (kind === this.bridgeKind) return;
    this.bridgeKind = kind;
    if (this.bridge) {
      this.bridgeGroup.remove(this.bridge.group);
      this.bridge.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose(); });
    }
    this.bridge = kind === 'wood' ? woodBridge() : stoneBridge(kind === 'grand');
    this.bridgeGroup.add(this.bridge.group);
    const c = Math.cos(BRIDGE_ROT), sn = Math.sin(BRIDGE_ROT);
    this.bridgeObs = this.bridge.obstacles.map(([s, z]) => new THREE.Vector3(BRIDGE_X + s * c + z * sn, BRIDGE_Z - s * sn + z * c, this.bridge!.radius));
    this.pushObstacles();
  }

  /** Foam around the piles of waterside buildings once they stand. */
  setWaterside(piers: { x: number; z: number; r: number }[]) {
    const key = piers.map((p) => `${p.x},${p.z}`).join('|');
    if (key === this.watersideKey) return;
    this.watersideKey = key;
    this.sideObs = piers.map((p) => new THREE.Vector3(p.x, p.z, p.r));
    this.pushObstacles();
  }

  private pushObstacles() {
    const all = [this.duckObs, ...this.bridgeObs, ...this.sideObs, ...this.rockObs].slice(0, WATER_OBSTACLES);
    const arr = this.waterMat.uniforms.uObs.value;
    for (let i = 0; i < WATER_OBSTACLES; i++) {
      if (i < all.length) arr[i] = all[i]; else arr[i] = new THREE.Vector3(0, 0, 0);
    }
  }

  // -------------------------------------------------------------- banks --

  private bankSpot(dr0: number, dr1: number, r: () => number, clear = 0.4): { x: number; z: number; side: number; dr: number } | null {
    const z = -105 + r() * 215;
    const side = r() < 0.5 ? -1 : 1;
    const dr = dr0 + r() * (dr1 - dr0);
    const x = riverX(z) + side * dr;
    if (Math.abs(z - BRIDGE_Z) < 7.5) return null;
    if (this.roads.clearance(x, z) < clear) return null;
    if (nearestFootprint(x, z).d < 0.8) return null;
    return { x, z, side, dr };
  }

  private buildBanks() {
    const q = this.quality;
    const r = rng(1337);
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler();
    const col = new THREE.Color();
    // big rocks on the banks and a few in the shallows (with foam)
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshLambertMaterial({ flatShading: true }), 44);
    let n = 0;
    for (let tries = 0; tries < 400 && n < 44; tries++) {
      const inWater = n < 8;
      const p = this.bankSpot(inWater ? RIVER_HALF - 0.4 : RIVER_HALF + 0.2, inWater ? RIVER_HALF + 0.3 : RIVER_HALF + 2, r);
      if (!p) continue;
      const s = inWater ? 0.35 + r() * 0.35 : 0.25 + r() * 0.55;
      const y = inWater ? WATER_Y - s * 0.35 : this.heightAt(p.x, p.z) - s * 0.3;
      m4.compose(new THREE.Vector3(p.x, y, p.z), qt.setFromEuler(e.set(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(s * (1 + r() * 0.5), s * 0.7, s));
      rocks.setMatrixAt(n, m4);
      rocks.setColorAt(n, col.setHex([0xa9a397, 0x8f897f, 0xbdb6a8, 0x9c9488][Math.floor(r() * 4)]));
      if (inWater) this.rockObs.push(new THREE.Vector3(p.x, p.z, s * 0.9));
      n++;
    }
    rocks.count = n;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    this.group.add(rocks);
    // pebbles in the wet sand band
    const pc = q >= 2 ? 420 : q === 1 ? 260 : 110;
    const pebbles = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), pc);
    n = 0;
    for (let tries = 0; tries < pc * 4 && n < pc; tries++) {
      const p = this.bankSpot(RIVER_HALF + 0.6, RIVER_HALF + 2.4, r, 0.1);
      if (!p) continue;
      const s = 0.06 + r() * 0.12;
      m4.compose(new THREE.Vector3(p.x, this.heightAt(p.x, p.z) - s * 0.2, p.z), qt.setFromEuler(e.set(0, r() * 6, 0)), new THREE.Vector3(s * 1.3, s * 0.6, s));
      pebbles.setMatrixAt(n, m4);
      pebbles.setColorAt(n, col.setHex([0xd9d2c2, 0xb8b0a0, 0xe8e0cc, 0x9d978b][Math.floor(r() * 4)]));
      n++;
    }
    pebbles.count = n;
    pebbles.receiveShadow = true;
    this.group.add(pebbles);
    // reed clumps: thin leaning blades, some with cattails
    const clumps = q >= 2 ? 120 : q === 1 ? 80 : 40;
    const bladeGeo = new THREE.ConeGeometry(0.045, 1.4, 3);
    bladeGeo.translate(0, 0.7, 0);
    const blades = new THREE.InstancedMesh(bladeGeo, makeSwayMaterial(0xffffff, 0.12), clumps * 7);
    const stalkGeo = new THREE.CylinderGeometry(0.02, 0.025, 1.7, 4);
    stalkGeo.translate(0, 0.85, 0);
    const headGeo = new THREE.CylinderGeometry(0.07, 0.07, 0.32, 6);
    headGeo.translate(0, 1.55, 0);
    const stalks = new THREE.InstancedMesh(stalkGeo, makeSwayMaterial(0x6a9a3c, 0.12), clumps * 2);
    const heads = new THREE.InstancedMesh(headGeo, makeSwayMaterial(0x7a4f2c, 0.12), clumps * 2);
    let nb = 0, ns = 0;
    for (let c = 0, tries = 0; c < clumps && tries < clumps * 6; tries++) {
      const p = this.bankSpot(RIVER_HALF - 0.1, RIVER_HALF + 1.3, r, 0.3);
      if (!p) continue;
      c++;
      const base = Math.max(WATER_Y - 0.1, this.heightAt(p.x, p.z) - 0.1);
      const k = 4 + Math.floor(r() * 4);
      for (let i = 0; i < k && nb < blades.count; i++) {
        const a = r() * Math.PI * 2, d = r() * 0.35;
        const s = 0.6 + r() * 0.7;
        m4.compose(new THREE.Vector3(p.x + Math.cos(a) * d, base, p.z + Math.sin(a) * d), qt.setFromEuler(e.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25)), new THREE.Vector3(s, s * (0.8 + r() * 0.5), s));
        blades.setMatrixAt(nb, m4);
        blades.setColorAt(nb, col.setHex([0x6ca447, 0x5c9440, 0x83b552, 0x9bb85a][Math.floor(r() * 4)]));
        nb++;
      }
      if (r() < 0.45) for (let i = 0; i < 1 + Math.floor(r() * 2) && ns < stalks.count; i++) {
        const s = 0.8 + r() * 0.3;
        m4.compose(new THREE.Vector3(p.x + (r() - 0.5) * 0.4, base, p.z + (r() - 0.5) * 0.4), qt.setFromEuler(e.set((r() - 0.5) * 0.15, 0, (r() - 0.5) * 0.15)), new THREE.Vector3(s, s, s));
        stalks.setMatrixAt(ns, m4);
        heads.setMatrixAt(ns, m4);
        ns++;
      }
    }
    blades.count = nb; stalks.count = ns; heads.count = ns;
    for (const im of [blades, stalks, heads]) { im.castShadow = true; this.group.add(im); }
  }

  /** Lily pad clusters in calm water by the banks, some in flower. */
  private buildLilies() {
    const r = rng(99);
    const pads: THREE.Matrix4[] = [], flowers: THREE.Vector3[] = [];
    const m4 = new THREE.Matrix4(), qt = new THREE.Quaternion(), e = new THREE.Euler();
    for (let c = 0, tries = 0; c < 16 && tries < 200; tries++) {
      const p = this.bankSpot(RIVER_HALF - 1.6, RIVER_HALF - 0.6, r, -99);
      if (!p || Math.abs(p.z - 37) < 9) continue; // keep the port's quay clear
      c++;
      const k = 3 + Math.floor(r() * 5);
      for (let i = 0; i < k; i++) {
        const x = p.x + (r() - 0.5) * 1.6, z = p.z + (r() - 0.5) * 2.2;
        const s = 0.22 + r() * 0.2;
        m4.compose(new THREE.Vector3(x, WATER_Y + 0.07, z), qt.setFromEuler(e.set(0, r() * 6, 0)), new THREE.Vector3(s, 1, s));
        pads.push(m4.clone());
        if (r() < 0.2) flowers.push(new THREE.Vector3(x, WATER_Y + 0.1, z));
      }
    }
    // a pad is a disc with a notch cut out
    const geo = new THREE.CircleGeometry(1, 12, 0.5, Math.PI * 2 - 0.5);
    geo.rotateX(-Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0x4f9a3a, flatShading: true }), pads.length);
    const col = new THREE.Color();
    pads.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, col.setHex([0x4f9a3a, 0x5fae45, 0x3f8a35][i % 3])); });
    im.receiveShadow = true;
    this.group.add(im);
    for (const f of flowers) {
      const fl = new THREE.Group();
      for (let k = 0; k < 5; k++) { const pt = cone(0.07, 0.16, 0xf6b5c8, Math.cos(k * 1.26) * 0.06, 0, Math.sin(k * 1.26) * 0.06, 4); pt.rotation.set(Math.sin(k * 1.26) * 0.6, 0, -Math.cos(k * 1.26) * 0.6); fl.add(pt); }
      fl.add(sphere(0.04, PAL.yellow, 0, 0.08, 0, 0));
      fl.position.copy(f);
      this.group.add(fl);
    }
  }

  // --------------------------------------------------------------- life --

  private buildDucks() {
    this.ducks.push(makeDuck(1, true));
    for (let i = 0; i < 4; i++) this.ducks.push(makeDuck(0.55, false));
    for (const d of this.ducks) this.group.add(d);
  }

  /** Path of the duck family: a slow loop by the west bank, upstream of the bridge. */
  private duckPos(th: number, out: THREE.Vector3) {
    const z = -2 + 13 * Math.sin(th);
    return out.set(riverX(z) - 1.1 - 1.3 * Math.cos(th), WATER_Y, z);
  }

  private buildAngler() {
    // first free spot on the west bank, north of the bridge
    for (let z = -6; z <= 14; z += 0.5) {
      const x = riverX(z) - RIVER_HALF - 1.3;
      if (this.roads.clearance(x, z) < 1.4 || nearestFootprint(x, z).d < 1.5) continue;
      const y = Math.max(-0.4, this.heightAt(x, z));
      const g = new THREE.Group();
      const w = makeWorker(0xc8443a, PAL.yellow, 'straw');
      const { legs, arms } = w.userData;
      for (const l of legs) l.rotation.x = -1.45;
      arms[0].rotation.x = -1.1; arms[1].rotation.x = -1.2;
      w.position.set(0, 0.05, 0);
      g.add(box(0.5, 0.45, 0.45, PAL.woodDark, 0, 0, -0.05), w);
      const rod = new THREE.Group();
      rod.add(box(0.035, 0.035, 2.8, PAL.woodDark, 0, 0, 1.4));
      const line = box(0.01, 1.7, 0.01, PAL.white, 0, -1.7, 2.8);
      line.castShadow = false;
      rod.add(line);
      rod.position.set(0.18, 0.95, 0.3);
      rod.rotation.x = -0.55;
      g.add(rod, cyl(0.16, 0.13, 0.3, 0x7f8891, 0.55, 0, 0.1, 8), box(0.4, 0.3, 0.3, 0x3f7fb8, -0.6, 0, 0.05));
      g.position.set(x, y, z);
      g.rotation.y = Math.PI / 2; // facing the water (+x)
      this.group.add(g);
      const bob = sphere(0.07, PAL.red, 0, 0, 0, 0);
      this.group.add(bob);
      this.angler = { rod, bob, base: new THREE.Vector3(x + 2.9, WATER_Y + 0.04, z + 0.15) };
      return;
    }
  }

  private splash(x: number, z: number) {
    const s = this.splashes.find((p) => p.t > 1) ?? this.splashes[0];
    s.t = 0;
    s.mesh.position.set(x, WATER_Y + 0.06, z);
    s.mesh.visible = true;
  }

  update(t: number, dt: number) {
    // ducks: mother leads, ducklings trail with a little wobble
    this.duckPhase += dt * 0.028;
    const p = new THREE.Vector3(), a = new THREE.Vector3();
    this.ducks.forEach((d, i) => {
      const th = this.duckPhase - i * 0.065 - (i > 0 ? 0.04 : 0);
      this.duckPos(th, p);
      this.duckPos(th + 0.01, a);
      const wob = i > 0 ? Math.sin(t * 2 + i * 1.7) * 0.12 : 0;
      d.position.set(p.x + wob, WATER_Y + Math.sin(t * 2.4 + i) * 0.02, p.z);
      d.rotation.y = Math.atan2(a.x - p.x, a.z - p.z);
      d.rotation.z = Math.sin(t * 2 + i) * 0.05;
      if (i === 0) this.duckObs.set(p.x, p.z, 0.16);
    });
    // a fish jumps somewhere every few seconds
    const fj = this.fishJump;
    fj.t += dt;
    if (fj.t > fj.next) {
      fj.t = 0;
      fj.next = 2.5 + Math.random() * 4;
      for (let k = 0; k < 6; k++) {
        const z = -70 + Math.random() * 140;
        if (Math.abs(z - BRIDGE_Z) < 7 || Math.abs(z - 37) < 6) continue;
        fj.z = z; fj.x = riverX(z) + (Math.random() - 0.5) * 3.4;
        const ang = Math.random() * Math.PI * 2;
        fj.dx = Math.cos(ang); fj.dz = Math.sin(ang);
        this.splash(fj.x, fj.z);
        break;
      }
    }
    const dur = 0.75;
    this.fish.visible = fj.t < dur;
    if (this.fish.visible) {
      const u = fj.t / dur;
      this.fish.position.set(fj.x + fj.dx * u * 1.3, WATER_Y + Math.sin(u * Math.PI) * 0.9, fj.z + fj.dz * u * 1.3);
      this.fish.rotation.set(0, Math.atan2(fj.dx, fj.dz), 0);
      this.fish.rotateX(-Math.PI / 2.6 + u * (Math.PI / 1.3));
      if (fj.t + dt >= dur) this.splash(fj.x + fj.dx * 1.3, fj.z + fj.dz * 1.3);
    }
    for (const s of this.splashes) {
      if (s.t > 1) continue;
      s.t += dt;
      const k = Math.min(1, s.t / 0.9);
      s.mesh.scale.setScalar(0.25 + k * 1.1);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7;
      s.mesh.visible = k < 1;
    }
    // the angler's rod twitches now and then
    if (this.angler) {
      const bite = Math.sin(t * 0.21) > 0.93;
      this.angler.rod.rotation.x = -0.55 + (bite ? Math.sin(t * 20) * 0.07 - 0.12 : Math.sin(t * 0.8) * 0.02);
      this.angler.bob.position.copy(this.angler.base).setY(WATER_Y + 0.04 + (bite ? Math.sin(t * 17) * 0.04 - 0.03 : Math.sin(t * 2.1) * 0.015));
    }
    // the grand bridge's banners flutter
    if (this.bridge) this.bridge.flags.forEach((f, i) => { f.rotation.y = Math.sin(t * 2.2 + i) * 0.25; f.rotation.x = Math.sin(t * 3.1 + i) * 0.05; });
  }
}

function makeFishShape(): THREE.Group {
  const body = sphere(0.16, 0x8fb7c9, 0, 0, 0, 1);
  body.scale.set(0.55, 0.75, 1.7);
  const tail = cone(0.13, 0.2, 0x8fb7c9, 0, -0.1, -0.32, 4);
  tail.rotation.x = Math.PI / 2;
  tail.scale.set(0.3, 1, 1);
  const g = new THREE.Group();
  g.add(body, tail, box(0.04, 0.07, 0.3, 0x4f7f96, 0, 0.1, 0));
  return g;
}

/** The river surface: a ribbon whose uv.x runs across (0..1) and uv.y downstream in widths. */
function waterRibbon(points: P[], width: number, y: number, material: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = points.length * 4;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  let prev = curve.getPoint(0);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    along += p.distanceTo(prev);
    prev = p;
    const nx = -tan.z, nz = tan.x;
    // three strips across so the surface can bend a little in the middle
    for (const u of [0, 0.5, 1]) {
      const side = u * 2 - 1;
      pos.push(p.x + nx * side * width / 2, y, p.z + nz * side * width / 2);
      uv.push(u, along / width);
    }
    if (i < n) { const a = i * 3; idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = false;
  return m;
}
