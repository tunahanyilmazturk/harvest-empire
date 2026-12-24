import { fixedProps, setProps, type Prop } from './footpaths';
import * as THREE from 'three';
import { crownGeometry, pineGeometry, trunkGeometry } from '../foliage';
import { BUILDINGS, DISTRICTS, HOME_REGION, REGION_MAP } from '../../data';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cyl, gableRoof, group, panel, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { surfaceQuality } from '../surface';
import { globalUniforms, makeBloomMaterial, makeSwayMaterial } from '../shaders';
import { BANK_AVENUE, BREAD_STREET, BRIDGE_ROAD, EAST_AVENUE, MARKET_STREET, WEST_AVENUE, riverX, RIVER_HALF, RAIL_X } from './roads';
import { buildRailway, RAIL_BED_HALF } from './railway';
import { COSMETIC_PLOTS, COSMETIC_PROPS, Cosmetics, buildBalloon, type BalloonStyle } from './cosmetics';
import { LotDecor } from './lotDecor';
import { nearestLot } from './lots';
import { buildGround, drawnHeight } from './ground';
import { hash, terrainHeight, vnoise } from './terrain';
import { buildRoadNetwork, type RoadNetwork } from './roadMesh';
import { junctions, walkOut, yieldSigns } from './junctions';
import { resolveRoads } from './roads';
import { treeShadows } from '../contact';
import { BRIDGE_X, BRIDGE_Z, River } from './river';
import { DistrictSigns, SQUARE, buildSquare, signTexture } from './village';
import { RegionLayer } from './regions';

/** Village street furniture paint: a deep green instead of black reads softer from the isometric camera. */
const POST_GREEN = 0x4a7a5a;

export { terrainHeight };
type P = [number, number];

const TOWN_HOUSES: [number, number, number, number][] = [
  // a row behind the market square and two houses beside it
  // the village street behind the farm (v0.62): both rows look at it
  [-9.6, -29.6, 0, PAL.red], [-3, -30, 0, PAL.roofOrange], [4, -29.6, 0, PAL.red], [11, -30, 0, PAL.roofGreen], [17.6, -29.7, 0, PAL.roofOrange],
  [-9, -20.2, Math.PI, PAL.roofOrange], [-1.6, -20.2, Math.PI, PAL.red],
  [44, 37.5, 0, PAL.roofGreen], [51, 37.5, 0, PAL.roofOrange], [58, 37.5, 0, PAL.red], [60.4, 27, 0, PAL.roofGreen], [60.4, 18, 0, PAL.red],
];

/** The coffee house at the end of the village street. */
const COFFEE: P = [6.4, -20];

/** A picket fence, a path and flower beds before a cottage; the street is on its +z side. */
function cottageGarden(w: number, seed: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [box(0.8, 0.05, 1.5, 0xd9c49a, 0, 0, 2.55)];
  for (const s of [-1, 1]) {
    const len = w / 2 - 0.5;
    out.push(box(len, 0.07, 0.05, PAL.white, s * (0.5 + len / 2), 0.22, 3.2), box(len, 0.07, 0.05, PAL.white, s * (0.5 + len / 2), 0.42, 3.2));
    for (let k = 0; k <= 4; k++) out.push(box(0.1, 0.6, 0.06, PAL.white, s * (0.5 + (len * k) / 4), 0, 3.2));
    for (let k = 0; k < 3; k++) out.push(roundSphere(0.24, [PAL.pink, PAL.yellow, PAL.white, PAL.red, 0xa98ce0][(seed + k) % 5], s * (0.95 + k * 0.55), 0.22, 2.3, 7));
  }
  return out;
}

function buildCoffeeHouse(): THREE.Group {
  const g = group(box(5.4, 2.7, 3.4, PAL.cream), gableRoof(5.4, 1.5, 3.4, PAL.redDark, 0, 2.7, 0), box(5.44, 0.5, 3.44, 0x2f7f7a), panel(1, 1.7, 0x2f7f7a, 0, 0, -1.73, Math.PI), box(0.5, 1.3, 0.5, PAL.redDark, 1.6, 3.2, 0.5));
  for (const s of [-1, 1]) { g.add(panel(1.1, 1, PAL.glass, s * 1.7, 0.9, -1.73, Math.PI), panel(0.9, 0.9, PAL.glass, s * 1.7, 0.9, 1.73)); }
  const awning = box(4.8, 0.08, 1.1, 0xd2483a, 0, 2, -2.15); awning.rotation.x = -0.25;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.75), new THREE.MeshLambertMaterial({ map: signTexture('KÖY KAHVESİ', '#8a4a2a') }));
  board.position.set(0, 2.5, 1.86);
  g.add(awning, box(3.16, 0.9, 0.1, PAL.woodDark, 0, 2.05, 1.79), board);
  // the plane tree with two tables in its shade
  const leaf = makeSwayMaterial(0x6bb04a, 0.03, false, 'tree');
  g.add(cyl(0.35, 0.6, 3, 0x9a8466, 6, 0, 0, 9));
  for (const [x, y, z, s] of [[0, 4.6, 0, 2], [1.5, 3.9, 0.4, 1.4], [-1.4, 4, -0.3, 1.5], [0.1, 3.8, 1.3, 1.3], [0, 4, -1.3, 1.4]]) {
    const c = new THREE.Mesh(crownGeometry(s, 0.85, Math.round(s * 10)), leaf); c.position.set(6 + x, y, z); g.add(c);
  }
  for (const [x, z] of [[4.2, -1.5], [8, -1.2]]) {
    g.add(cyl(0.5, 0.5, 0.07, PAL.woodLight, x, 0.62, z, 14), cyl(0.06, 0.1, 0.62, PAL.woodDark, x, 0, z, 6), cyl(0.07, 0.05, 0.13, 0xb5452e, x + 0.15, 0.69, z, 8), cyl(0.07, 0.05, 0.13, 0xb5452e, x - 0.18, 0.69, z + 0.1, 8));
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + x; g.add(cyl(0.2, 0.17, 0.4, PAL.wood, x + Math.cos(a) * 0.85, 0, z + Math.sin(a) * 0.85, 9)); }
  }
  return g;
}

let poolGeo: THREE.PlaneGeometry | null = null;
function lightPoolGeometry() {
  if (!poolGeo) { poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2); }
  return poolGeo;
}
function lightPoolTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Static environment: terrain, river, roads, vegetation, clouds, the market
 * town and stage-dependent decorations (lamps, power lines, turbines...).
 */
export class World {
  readonly group = new THREE.Group();
  private roads!: RoadNetwork;
  private yieldGroup!: THREE.Group;
  private signalGroup!: THREE.Group;
  private lamps: Lamp[] = [];
  river!: River;
  /** Regions beyond the valley with their fog veils, and the mountains (v0.15). */
  regions!: RegionLayer;
  private stageGroups: THREE.Group[] = [];
  private signs = new DistrictSigns();
  private clouds: THREE.Group[] = [];
  private turbines: THREE.Object3D[] = [];
  private balloonHolder = new THREE.Group();
  private balloonStyle: BalloonStyle;
  private stage = 1;
  private zeppelin?: THREE.Group;
  private zeppelinProp?: THREE.Object3D;
  private birds: THREE.Group[] = [];
  /** Own material so weather can grey the clouds without touching other white meshes. */
  private cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92, depthWrite: false });
  /** Warm additive light pools under street lamps; opacity follows the night. */
  private poolMat = new THREE.MeshBasicMaterial({ color: 0xffc86a, map: lightPoolTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  private cloudDay = new THREE.Color(0xffffff);
  private cloudStorm = new THREE.Color(0x8d97a3);

  /** Benches, flowers and hedges on the paved lots (v0.57). */
  decor!: LotDecor;
  cosmetics!: Cosmetics;
  /** What people have to walk round (v0.52). */
  private props: Prop[] = fixedProps(SQUARE);

  constructor(private quality: number) {
    this.group.add(buildGround(quality));
    this.buildRoads();
    this.buildWater();
    this.buildTown();
    this.buildVegetation();
    this.regions = new RegionLayer(quality, (x, z) => this.roads.clearance(x, z));
    this.group.add(this.regions.group);
    this.buildClouds();
    this.buildBirds();
    this.buildStageDecor();
    setProps(this.props);
    this.decor = new LotDecor(this.props);
    this.group.add(this.decor.group);
    setProps([...this.props, ...this.decor.props]);
  }

  private buildWater() {
    this.river = new River(this.quality, this.roads, terrainHeight);
    this.group.add(this.river.group);
  }

  private buildRoads() {
    this.roads = buildRoadNetwork(terrainHeight, drawnHeight);
    this.group.add(this.roads.group);
    this.group.add(buildRailway(terrainHeight, this.quality));
    this.yieldGroup = buildYieldSigns();
    for (const sg of this.yieldGroup.children) this.props.push([sg.position.x, sg.position.z, 0.05]);
    this.group.add(this.yieldGroup);
    const sig = buildSignals();
    this.signalGroup = sig.group;
    this.lamps = sig.lamps;
    for (const pole of this.signalGroup.children) if (pole.children.length) this.props.push([pole.position.x, pole.position.z, 0.07]);
    this.group.add(this.signalGroup);
  }

  /** Switch the traffic lights to what `light` says (called every frame while they are shown). */
  updateSignals(light: (junction: number, arm: number) => 'green' | 'yellow' | 'red'): void {
    if (!this.signalGroup.visible) return;
    for (const l of this.lamps) {
      const on = light(l.j, l.arm);
      if (on === l.on) continue;
      l.on = on;
      l.red.material = on === 'red' ? LAMP_ON.red : LAMP_OFF;
      l.yellow.material = on === 'yellow' ? LAMP_ON.yellow : LAMP_OFF;
      l.green.material = on === 'green' ? LAMP_ON.green : LAMP_OFF;
    }
  }

  private buildTown() {
    for (const [x, z, rot, roof] of TOWN_HOUSES) {
      const h = new THREE.Group();
      const w = 4 + hash(x, z) * 2;
      h.add(box(w, 2.8, 3.6, [PAL.cream, PAL.white, 0xf1d6b0][Math.floor(hash(z, x) * 3)], 0, 0, 0));
      h.add(gableRoof(w, 1.6, 3.6, roof, 0, 2.8, 0));
      h.add(panel(0.9, 1.5, PAL.woodDark, 0, 0, 1.82));
      h.add(panel(0.7, 0.7, PAL.glass, -w / 3, 1.3, 1.82), panel(0.7, 0.7, PAL.glass, w / 3, 1.3, 1.82));
      h.add(box(0.5, 1.2, 0.5, PAL.redDark, w / 3, 3.4, -0.6));
      this.props.push([x, z, 3.2]);
      h.position.set(x, terrainHeight(x, z), z);
      h.rotation.y = rot;
      if (z < 0) h.add(...cottageGarden(w, Math.floor(hash(x + 3, z) * 7)));
      this.group.add(h);
    }
    // the village coffee house: tables under its plane tree
    const cafe = buildCoffeeHouse();
    cafe.position.set(COFFEE[0], terrainHeight(...COFFEE), COFFEE[1]);
    cafe.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(cafe);
    this.props.push([COFFEE[0] - 1.4, COFFEE[1], 1.9], [COFFEE[0] + 1.4, COFFEE[1], 1.9], [COFFEE[0] + 6, COFFEE[1], 0.9], [COFFEE[0] + 4.2, COFFEE[1] - 1.5, 0.7], [COFFEE[0] + 8, COFFEE[1] - 1.2, 0.7]);
  }

  /**
   * Evenly spaced spots beside a road (`side` 1 = left of travel, -1 = right,
   * 0 = alternate), skipping spots that land on buildings, other roads or the river.
   */
  private roadside(pts: P[], spacing: number, offset: number, start = spacing / 2, side: 0 | 1 | -1 = 0) {
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const len = curve.getLength();
    const out: { x: number; z: number; nx: number; nz: number; tx: number; tz: number }[] = [];
    let k = 0;
    for (let d = start; d < len - 1; d += spacing, k++) {
      const t = curve.getUtoTmapping(d / len, 0);
      const p = curve.getPoint(t), tan = curve.getTangent(t);
      const sgn = side === 0 ? (k % 2 ? -1 : 1) : side;
      const nx = -tan.z * sgn, nz = tan.x * sgn;
      const x = p.x + nx * offset, z = p.z + nz * offset;
      if (this.roads.clearance(x, z) < 0.15) continue;
      if (Math.abs(x - riverX(z)) < RIVER_HALF + 1.5) continue;
      if (Math.abs(x - BRIDGE_X) < 7.8 && Math.abs(z - BRIDGE_Z) < 4.5) continue; // bridge ends, pillars and banners
      if (BUILDINGS.some((b) => Math.hypot(x - b.position[0], z - b.position[1]) < b.radius * 0.95 + 0.4)) continue;
      // nx/nz point from the spot towards the road
      out.push({ x, z, nx: -nx, nz: -nz, tx: tan.x, tz: tan.z });
    }
    return out;
  }

  /** `roadMargin`: free space to keep from road shoulders (tree canopies need more than rocks). */
  private blocked(x: number, z: number, margin: number, roadMargin = margin + 0.6): boolean {
    for (const b of BUILDINGS) {
      const r = b.radius + margin + (b.id === 'wheat_field' ? 0 : 1);
      if (b.id === 'wheat_field') { if (Math.abs(x - b.position[0]) < 11 && Math.abs(z - b.position[1]) < 10.5) return true; continue; }
      if (b.id === 'olive_grove') { if (Math.abs(x - b.position[0]) < 10.5 && Math.abs(z - b.position[1]) < 10.5) return true; continue; }
      if (b.id === 'cow_barn') { if (Math.abs(x - (b.position[0] - 0.5)) < 11 && Math.abs(z - b.position[1]) < 7.5) return true; continue; }
      if (Math.hypot(x - b.position[0], z - b.position[1]) < r) return true;
    }
    if (this.roads.clearance(x, z) < roadMargin || nearestLot(x, z) < margin) return true;
    if (Math.abs(x - riverX(z)) < RIVER_HALF + 2.5) return true;
    if (Math.abs(x - SQUARE.x) < SQUARE.hx + margin && Math.abs(z - SQUARE.z) < SQUARE.hz + margin) return true;
    if (DISTRICTS.some((d) => d.sign && Math.hypot(x - d.sign[0] - 1.5, z - d.sign[1] - 1.5) < 3 + margin)) return true;
    // room for what the bazaar sells, and a clear view of it from where the camera starts
    if (COSMETIC_PLOTS.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + margin + 0.6 || Math.hypot(x - px - r, z - pz - r) < r + margin)) return true;
    if (x > 38 && x < 54 && z > -54 && z < -44) return true; // solar field
    if (Math.abs(x - RAIL_X) < RAIL_BED_HALF + 1.5 + margin) return true; // railway
    if (x > COFFEE[0] - 4 && x < COFFEE[0] + 10 && Math.abs(z - COFFEE[1]) < 3.6) return true;
    for (const [hx, hz] of TOWN_HOUSES) if (Math.hypot(x - hx, z - hz) < 5) return true;
    return false;
  }

  private buildVegetation() {
    const q = this.quality;
    const target = q >= 2 ? 340 : q === 1 ? 210 : 110;
    const round: THREE.Matrix4[] = [], pine: THREE.Matrix4[] = [], trunks: THREE.Matrix4[] = [];
    const blobs: [number, number, number, number][] = [];
    const tmp = new THREE.Vector3();
    let tries = 0;
    while (round.length + pine.length < target && tries++ < 8000) {
      const a = Math.random() * Math.PI * 2;
      // denser towards the edges, a few groves inside
      const r = Math.random() < 0.75 ? 48 + Math.random() * 55 : Math.random() * 50;
      const x = 6 + Math.cos(a) * r, z = 4 + Math.sin(a) * r;
      if (!inHome(x, z, 1)) continue; // the other regions plant their own
      if (this.blocked(x, z, 1.5, 2.8)) continue;
      const y = terrainHeight(x, z);
      const s = 0.8 + Math.random() * 0.7;
      const isPine = y > 3 ? Math.random() < 0.7 : Math.random() < 0.25;
      const m = new THREE.Matrix4().compose(tmp.set(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6), new THREE.Vector3(s, s * (0.9 + Math.random() * 0.3), s));
      (isPine ? pine : round).push(m);
      trunks.push(m);
      blobs.push([x, y, z, s * (isPine ? 0.9 : 1.25)]);
      this.props.push([x, z, s * 0.35]);
    }
    const trunkGeo = trunkGeometry(0.17, 0.27, 1.9, 3, 0.75);
    const roundGeos = [crownGeometry(1.75, 1, 3), crownGeometry(1.6, 1.22, 11), crownGeometry(1.85, 0.86, 29)];
    roundGeos.forEach((x) => x.translate(0, 2.7, 0));
    const pineGeo = pineGeometry(1.7, 4.4, 1.1);
    const add = (geo: THREE.BufferGeometry, material: THREE.Material, list: THREE.Matrix4[], cast = true) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = cast; im.receiveShadow = true;
      this.group.add(im);
      return im;
    };
    add(trunkGeo, mat(PAL.trunk), trunks);
    const leafColors = [PAL.leaf, PAL.leafLight, PAL.leafDark];
    // split round trees into colour variants for a livelier canopy
    leafColors.forEach((c, k) => add(roundGeos[k], makeSwayMaterial(c, 0.05, false, 'tree'), round.filter((_, i) => i % 3 === k && i % 17 !== 5)));
    // here and there one in blossom
    add(roundGeos[1], makeSwayMaterial(0xf2a9c4, 0.05, true), round.filter((_, i) => i % 17 === 5));
    add(pineGeo, makeSwayMaterial(0x3d8a4a, 0.03), pine);

    // bushes, rocks and flowers
    const bushes: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [], flowers: THREE.Matrix4[][] = [[], [], []];
    const nSmall = q >= 2 ? 500 : q === 1 ? 300 : 120;
    for (let i = 0; i < nSmall; i++) {
      const x = -60 + Math.random() * 140, z = -60 + Math.random() * 130;
      if (!inHome(x, z, 0.5)) continue;
      if (this.blocked(x, z, 0.3)) continue;
      const y = terrainHeight(x, z);
      const r = Math.random();
      const s = 0.4 + Math.random() * 0.6;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 6, 0)), new THREE.Vector3(s, s * 0.8, s));
      if (r < 0.42) this.props.push([x, z, s * 0.7]);
      if (r < 0.3) { bushes.push(m); blobs.push([x, y, z, s * 0.55]); } else if (r < 0.42) rocks.push(m); else flowers[i % 3].push(m);
    }
    const bushGeo = crownGeometry(0.85, 0.85, 5); bushGeo.translate(0, 0.45, 0);
    const rockGeo = new THREE.DodecahedronGeometry(0.6, 0); rockGeo.translate(0, 0.2, 0);
    const flowerGeo = new THREE.IcosahedronGeometry(0.12, 0); flowerGeo.translate(0, 0.25, 0);
    add(bushGeo, makeSwayMaterial(PAL.leafDark, 0.03), bushes);
    add(rockGeo, mat(PAL.stone), rocks);
    [0xffffff, PAL.yellow, PAL.pink].forEach((c, k) => add(flowerGeo, makeBloomMaterial(c), flowers[k], false));
    // v0.33 meadow detail: grass tufts everywhere, flower clumps in drifts
    const tufts: THREE.Matrix4[][] = [[], []], clumps: THREE.Matrix4[][] = [[], [], [], []];
    const nTuft = q >= 2 ? 3200 : q === 1 ? 1700 : 0;
    const e = new THREE.Euler(), qt = new THREE.Quaternion(), sc = new THREE.Vector3();
    for (let i = 0; i < nTuft; i++) {
      const x = -70 + Math.random() * 150, z = -66 + Math.random() * 140;
      if (!inHome(x, z, 0.5) || this.blocked(x, z, 0.2, 0.9)) continue;
      const s = 1.2 + Math.random() * 0.9;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, terrainHeight(x, z), z), qt.setFromEuler(e.set(0, Math.random() * 6, 0)), sc.set(s, s * (0.8 + Math.random() * 0.5), s));
      // flowers gather where the meadow noise is high, so they read as drifts, not confetti
      const drift = vnoise(x * 0.07 + 3, z * 0.07 - 9);
      if (drift > 0.62 && Math.random() < 0.7) clumps[Math.floor(drift * 97) % 4].push(m);
      else tufts[i % 2].push(m);
    }
    const blade = (h: number, a: number, lean: number) => {
      const c = new THREE.ConeGeometry(0.07, h, 3); c.translate(0, h / 2, 0); c.rotateZ(lean); c.rotateY(a); return c;
    };
    const tuftGeo = mergeGeometries([blade(0.55, 0, 0.15), blade(0.45, 2.1, -0.3), blade(0.5, 4.2, 0.35), blade(0.38, 1, 0.5), blade(0.42, 5, -0.45)]);
    // stems and heads in one mesh, coloured by vertex so one draw call per flower colour
    const clumpGeo = (head: number) => mergeGeometries(([
      [blade(0.35, 0, 0.1), 0x5f9a45], [blade(0.3, 2, -0.3), 0x5f9a45], [blade(0.3, 4, 0.3), 0x5f9a45],
      ...[[0.12, 0, 0.42], [-0.1, 0.1, 0.36], [0, -0.13, 0.32]].map(([fx, fz, fy]) => { const f = new THREE.IcosahedronGeometry(0.1, 0); f.translate(fx, fy, fz); return [f, head] as [THREE.BufferGeometry, number]; }),
    ] as [THREE.BufferGeometry, number][]).map(([g0, c0]) => {
      const g = g0.index ? g0.toNonIndexed() : g0;
      const n = g.getAttribute('position').count, col = new Float32Array(n * 3), c = new THREE.Color(c0);
      for (let v = 0; v < n; v++) col.set([c.r, c.g, c.b], v * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    }));
    const tuftG = tuftGeo.index ? tuftGeo.toNonIndexed() : tuftGeo;
    add(tuftG, makeSwayMaterial(0x5a9a3a, 0.04), tufts[0], false);
    add(tuftG, makeSwayMaterial(0x9ccc5a, 0.04), tufts[1], false);
    const clumpMat = makeBloomMaterial(0xffffff, true);
    [0xffffff, PAL.yellow, 0xf08aa0, 0xa98ce0].forEach((c, k) => add(clumpGeo(c), clumpMat, clumps[k], false));
    const ts = treeShadows(blobs);
    if (ts) this.group.add(ts);
  }

  private buildClouds() {
    for (let i = 0; i < 24; i++) {
      const c = new THREE.Group();
      // Own material per cloud so each can fade on its own when it drifts in front of the camera.
      const cm = this.cloudMat.clone();
      c.userData.mat = cm;
      const n = 3 + Math.floor(Math.random() * 3);
      for (let k = 0; k < n; k++) {
        const s = sphere(1.6 + Math.random() * 1.6, cm, k * 2.2 - n, Math.random() * 0.8, (Math.random() - 0.5) * 2, 1);
        s.castShadow = false;
        s.receiveShadow = false;
        c.add(s);
      }
      c.position.set(-300 + Math.random() * 540, 50 + Math.random() * 8, -240 + Math.random() * 480);
      c.userData.speed = 0.6 + Math.random() * 0.8;
      this.clouds.push(c);
      this.group.add(c);
    }
  }

  private buildBirds() {
    for (let i = 0; i < 5; i++) {
      const b = new THREE.Group();
      const wingL = box(0.45, 0.03, 0.16, 0x4a4a52, -0.22, 0, 0);
      const wingR = box(0.45, 0.03, 0.16, 0x4a4a52, 0.22, 0, 0);
      b.add(wingL, wingR, box(0.12, 0.1, 0.28, 0x4a4a52, 0, -0.04, 0));
      b.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
      b.userData = { wingL, wingR, r: 20 + Math.random() * 25, phase: Math.random() * 6, h: 22 + Math.random() * 6, speed: 0.08 + Math.random() * 0.06 };
      this.birds.push(b);
      this.group.add(b);
    }
  }

  private buildStageDecor() {
    // Stage 2: lamp posts along the avenues and the two main streets, flower beds on bread street
    const s2 = new THREE.Group();
    const lampHead = mat(PAL.yellow, { emissive: 0x806010 });
    const pools: [number, number, number][] = [];
    for (const road of [BREAD_STREET, MARKET_STREET, WEST_AVENUE, EAST_AVENUE, BANK_AVENUE]) {
      for (const p of this.roadside(road.pts, 10, road.w / 2 + 0.9)) {
        const lamp = group(cyl(0.08, 0.1, 3, POST_GREEN, 0, 0, 0, 6), box(0.55, 0.12, 0.12, POST_GREEN, 0.22, 2.9, 0), roundSphere(0.18, PAL.yellow, 0.45, 2.75, 0, 8));
        (lamp.children[2] as THREE.Mesh).material = lampHead;
        lamp.position.set(p.x, terrainHeight(p.x, p.z), p.z);
        lamp.rotation.y = Math.atan2(-p.nz, p.nx); // local +x (the arm) points at the road
        s2.add(lamp);
        this.props.push([p.x, p.z, 0.08]);
        // pool of light on the road under the lamp head, shown at night
        const head = new THREE.Vector3(0.45, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), lamp.rotation.y);
        pools.push([p.x + head.x, terrainHeight(p.x + head.x, p.z + head.z), p.z + head.z]);
      }
    }
    if (pools.length) {
      const im = new THREE.InstancedMesh(lightPoolGeometry(), this.poolMat, pools.length);
      const m4 = new THREE.Matrix4();
      pools.forEach(([x, y, z], i) => im.setMatrixAt(i, m4.makeScale(4.2, 1, 4.2).setPosition(x, y + 0.12, z)));
      im.renderOrder = -400;
      im.raycast = () => {};
      s2.add(im);
    }
    for (const p of this.roadside(BREAD_STREET.pts, 8, BREAD_STREET.w / 2 + 1.6, 5, -1).slice(0, 4)) {
      const bed = new THREE.Group();
      bed.add(box(2.4, 0.3, 1.1, PAL.woodDark, 0, 0, 0));
      for (let k = 0; k < 6; k++) bed.add(sphere(0.2, [PAL.red, PAL.yellow, PAL.pink][k % 3], -0.9 + (k % 3) * 0.9, 0.45, -0.25 + Math.floor(k / 3) * 0.5, 0));
      bed.position.set(p.x, terrainHeight(p.x, p.z), p.z);
      bed.rotation.y = Math.atan2(-p.tz, p.tx); // long side along the road
      s2.add(bed);
      for (const u of [-0.8, 0, 0.8]) this.props.push([p.x + p.tx * u, p.z + p.tz * u, 0.5]);
    }
    // Stage 3: power line along the truck route
    const s3 = new THREE.Group();
    // along the south street and over the river with the bridge road, on the open (river-side) verge
    const line = [...MARKET_STREET.pts.slice(3), ...BRIDGE_ROAD.pts.slice(1)];
    const poles = this.roadside(line, 9, 3.4 / 2 + 1.5, 0, 1);
    const wire = new THREE.LineBasicMaterial({ color: 0x2b2420 });
    poles.forEach((p, i) => {
      const y = terrainHeight(p.x, p.z);
      const pole = group(cyl(0.12, 0.15, 6, PAL.woodDark, 0, 0, 0, 6), box(1.6, 0.12, 0.12, PAL.woodDark, 0, 5.4, 0));
      pole.position.set(p.x, y, p.z);
      pole.rotation.y = Math.atan2(-p.nz, p.nx); // cross-arm across the line
      s3.add(pole);
      this.props.push([p.x, p.z, 0.13]);
      const q = poles[i + 1];
      if (!q || Math.hypot(q.x - p.x, q.z - p.z) > 16) return; // gap over the river: no wire
      const yq = terrainHeight(q.x, q.z);
      for (const side of [-0.65, 0.65]) {
        const pts: THREE.Vector3[] = [];
        const ox = p.nx * side, oz = p.nz * side;
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          pts.push(new THREE.Vector3(p.x + (q.x - p.x) * t + ox, y + (yq - y) * t + 5.5 - Math.sin(t * Math.PI) * 0.6, p.z + (q.z - p.z) * t + oz));
        }
        s3.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wire));
      }
    });
    // Stage 4: wind turbines on the hills + solar field
    const s4 = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const a = -1.9 + i * 0.45;
      const x = 6 + Math.cos(a) * 78, z = 4 + Math.sin(a) * 78;
      const y = terrainHeight(x, z);
      const t = new THREE.Group();
      t.add(cyl(0.35, 0.6, 16, PAL.white, 0, 0, 0, 10), box(1, 1, 2, PAL.white, 0, 16, 0));
      const rotor = new THREE.Group();
      rotor.position.set(0, 16.5, 1.1);
      for (let k = 0; k < 3; k++) { const blade = box(0.5, 7, 0.15, PAL.white, 0, 0, 0); blade.rotation.z = (k * Math.PI * 2) / 3; blade.position.set(Math.sin(-blade.rotation.z) * 3.5, Math.cos(blade.rotation.z) * 3.5, 0); rotor.add(blade); }
      t.add(rotor);
      this.turbines.push(rotor);
      t.position.set(x, y, z);
      t.lookAt(6, y, 4);
      s4.add(t);
    }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      // east bank, south of the fishing pier (moved in v0.13 to make room for the fish chain)
      const px = 40 + c * 2.4, pz = -52 + r * 2, py = terrainHeight(px, pz);
      const p = box(2, 0.1, 1.3, 0x2b4a7a, px, py + 1, pz);
      p.rotation.x = -0.4;
      s4.add(p, box(0.1, 1, 0.1, PAL.metalDark, px, py, pz));
    }
    // Stage 5: hot-air balloon in company colours
    const s5 = new THREE.Group();
    this.balloonHolder.scale.setScalar(0.8);
    this.balloonHolder.visible = false;
    this.balloonHolder.add(buildBalloon(undefined));
    this.group.add(this.balloonHolder);
    // Stage 6 (v0.16): the company zeppelin on a slow tour over the whole map
    const s6 = new THREE.Group();
    const zep = new THREE.Group();
    const hull = roundSphere(1, PAL.white, 0, 0, 0, 20);
    hull.scale.set(9, 2.6, 2.6);
    const band = roundSphere(1.02, PAL.gold, 0, 0, 0, 20);
    band.scale.set(1.6, 2.65, 2.65);
    zep.add(hull, band, box(3.2, 1, 1.3, PAL.red, 0, -3.2, 0), box(0.1, 0.8, 0.1, PAL.black, -1, -2.6, 0), box(0.1, 0.8, 0.1, PAL.black, 1, -2.6, 0));
    for (let k = 0; k < 4; k++) {
      const fin = box(2.4, 0.15, 2.2, PAL.red, -7.6, 0, 0);
      fin.geometry = fin.geometry.clone(); fin.geometry.translate(0, -0.07, 1.6);
      fin.position.y = 0; fin.rotation.x = (k * Math.PI) / 2;
      zep.add(fin);
    }
    const prop = box(0.1, 1.6, 0.25, PAL.black, -9.2, 0, 0);
    zep.add(prop);
    zep.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.raycast = () => {}; } });
    s6.add(zep);
    this.zeppelin = zep;
    this.zeppelinProp = prop;
    const square = buildSquare();
    this.cosmetics = new Cosmetics(square.getObjectByName('fountain')!);
    this.group.add(square, this.signs.group, this.cosmetics.group);
    this.props.push(...COSMETIC_PROPS);
    this.stageGroups = [s2, s3, s4, s5, s6];
    for (const g of this.stageGroups) { g.visible = false; this.group.add(g); }
  }

  /** 0 = clear, 1 = full rain. Clouds turn grey and drift faster. */
  setWeather(rain: number, night: number) {
    this.poolMat.opacity = Math.max(night, rain * 0.3) * 0.55;
    this.poolMat.visible = surfaceQuality() < 1 && this.poolMat.opacity > 0.01; // better quality has real lamplight
    this.cloudMat.color.copy(this.cloudDay).lerp(this.cloudStorm, rain).multiplyScalar(1 - night * 0.45);
    for (const c of this.clouds) { c.userData.rainBoost = 1 + rain * 1.5; (c.userData.mat as THREE.MeshLambertMaterial).color.copy(this.cloudMat.color); }
    this.regions.setTint(this.cloudMat.color);
  }

  setFarmName(name: string) { this.signs.setFarmName(name); }

  /** What the family has on show (v0.58): slot → item. */
  setCosmetics(worn: Readonly<Record<string, string>>) {
    this.cosmetics.show(worn);
    this.decor.setStyle({ flowers: worn.flowers, trees: worn.trees });
    const style = worn.balloon as BalloonStyle;
    if (style !== this.balloonStyle) {
      this.balloonStyle = style;
      this.balloonHolder.clear();
      this.balloonHolder.add(buildBalloon(style));
    }
    this.balloonHolder.visible = this.stage >= 5 || !!style;
  }
  /** Keeps the balloon over the middle of the valley while it is being tried out. */
  balloonHeld = false;

  /** Drives of the buildings that stand (id → model tier). */
  setBuilt(tiers: ReadonlyMap<string, number>) { this.roads.setBuilt(tiers); this.decor.flush(); }

  setStage(stage: number) {
    this.stage = stage;
    this.balloonHolder.visible = stage >= 5 || !!this.balloonStyle;
    this.stageGroups.forEach((g, i) => (g.visible = stage >= i + 2));
    // traffic lights come with the asphalt; before that, give-way signs
    this.signalGroup.visible = stage >= SIGNAL_STAGE;
    this.yieldGroup.visible = stage < SIGNAL_STAGE;
    this.signs.setStage(stage);
    this.roads.setStage(stage);
    this.river.setStage(stage);
  }

  update(t: number, dt: number, cam?: THREE.Vector3, look?: THREE.Vector3) {
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * (c.userData.rainBoost ?? 1) * dt;
      if (c.position.x > 240) c.position.x = -300;
      if (cam && look) {
        // Fade clouds that are close to the camera or sit on the line of sight, so they never block the farm.
        _seg.set(look, cam);
        _seg.closestPointToPoint(c.position, true, _tmp);
        const offAxis = _tmp.distanceTo(c.position);
        const near = c.position.distanceTo(cam);
        const a = THREE.MathUtils.clamp((offAxis - 9) / 14, 0, 1) * THREE.MathUtils.clamp((near - 20) / 25, 0, 1);
        const m = c.userData.mat as THREE.MeshLambertMaterial;
        m.opacity = 0.92 * a;
        c.visible = a > 0.02;
      }
    }
    for (const r of this.turbines) r.rotation.z -= dt * 1.2;
    if (this.balloonHolder.visible) {
      // Slow loop around the edge of the farm, high enough to stay clear of the buildings.
      const a = t * 0.018;
      this.balloonHolder.position.set(8 + Math.sin(a) * 62, 28 + Math.sin(t * 0.4) * 1.2, 2 + Math.cos(a) * 52);
      if (this.balloonHeld) this.balloonHolder.position.set(4, 19 + Math.sin(t * 0.4) * 1.2, 6);
      this.balloonHolder.rotation.y = t * 0.05;
    }
    if (this.zeppelin?.parent?.visible) {
      // a wide loop over the first ring of lands, nose along the direction of travel
      const a = t * 0.012;
      this.zeppelin.position.set(2 + Math.cos(a) * 82, 40 + Math.sin(t * 0.3) * 1.5, -2 + Math.sin(a) * 74);
      this.zeppelin.rotation.y = Math.atan2(-Math.cos(a) * 74, -Math.sin(a) * 82);
      this.zeppelinProp!.rotation.x = t * 12;
      // like the clouds, never let it block the view (its materials are shared, so hide rather than fade)
      if (cam && look) {
        _seg.set(look, cam);
        _seg.closestPointToPoint(this.zeppelin.position, true, _tmp);
        this.zeppelin.visible = _tmp.distanceTo(this.zeppelin.position) > 14 && this.zeppelin.position.distanceTo(cam) > 40;
      }
    }
    for (const b of this.birds) {
      const u = b.userData;
      const a = t * u.speed + u.phase;
      b.position.set(6 + Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.phase) * 1.5, 4 + Math.sin(a) * u.r);
      b.rotation.y = -a;
      const flap = Math.sin(t * 9 + u.phase) * 0.6;
      u.wingL.rotation.z = flap; u.wingR.rotation.z = -flap;
    }
    this.river.update(t, dt);
    this.regions.update(t, dt);
    globalUniforms.uWind.value = 0.85 + Math.sin(t * 0.25) * 0.25 + globalUniforms.uRain.value * 0.6;
  }
}

/** Inside the home valley, `margin` metres in from its edge. */
function inHome(x: number, z: number, margin: number): boolean {
  const [x0, z0, x1, z1] = REGION_MAP[HOME_REGION].rect;
  return x > x0 + margin && x < x1 - margin && z > z0 + margin && z < z1 - margin;
}

const _seg = new THREE.Line3();
const _tmp = new THREE.Vector3();

/** "Give way" signs on the side roads of junctions (v0.23): a red-rimmed triangle, point down, on a post. */
function buildYieldSigns(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'yield-signs';
  for (const sg of yieldSigns()) {
    const rim = cyl(0.42, 0.42, 0.05, PAL.red, 0, 0, 0, 3);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 1.55, 0);
    const face = cyl(0.27, 0.27, 0.06, PAL.white, 0, 0, 0, 3);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, 1.55, 0.01);
    const post = cyl(0.045, 0.05, 1.5, 0x9aa1a8, 0, 0.75, -0.04, 6);
    const sign = group(post, rim, face);
    sign.position.set(sg.x, Math.max(0, terrainHeight(sg.x, sg.z)), sg.z);
    sign.rotation.y = sg.yaw;
    g.add(sign);
  }
  return g;
}

/** Stage from which junctions have traffic lights (the roads are asphalt). */
export const SIGNAL_STAGE = 4;

interface Lamp { j: number; arm: number; red: THREE.Mesh; yellow: THREE.Mesh; green: THREE.Mesh; on: string }

const LAMP_OFF = new THREE.MeshLambertMaterial({ color: 0x1e2a23 });
const LAMP_ON = {
  red: new THREE.MeshBasicMaterial({ color: 0xff3b2f }),
  yellow: new THREE.MeshBasicMaterial({ color: 0xffc233 }),
  green: new THREE.MeshBasicMaterial({ color: 0x3dff7a }),
};
const STOP_LINE = new THREE.MeshLambertMaterial({ color: 0xf4f1e8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

/**
 * Traffic lights (v0.24): a post with a three-lamp head on the right of every
 * way into a junction, facing the traffic, and a white stop line across the
 * incoming lane where the vehicles wait.
 */
function buildSignals(): { group: THREE.Group; lamps: Lamp[] } {
  const g = new THREE.Group();
  g.name = 'traffic-lights';
  g.visible = false;
  const lamps: Lamp[] = [];
  const roads = resolveRoads();
  junctions().forEach((j, ji) => {
    if (j.phases < 2) return;
    j.arms.forEach((a, ai) => {
      const w = roads[a.road].w;
      const side = w / 2 + 0.45;
      const px = a.x - a.dz * side, pz = a.z + a.dx * side;
      const yaw = Math.atan2(-a.dx, -a.dz);
      const post = cyl(0.06, 0.07, 2.5, 0x8d969e, 0, 1.25, 0, 6);
      const head = box(0.34, 0.95, 0.24, POST_GREEN, 0, 2.55, 0.02);
      const visor = box(0.4, 0.04, 0.16, POST_GREEN, 0, 3.05, 0.14);
      const lamp = (y: number) => {
        const m = cyl(0.1, 0.1, 0.05, LAMP_OFF, 0, 0, 0, 10);
        m.rotation.x = Math.PI / 2;
        m.position.set(0, y, 0.15);
        m.castShadow = false;
        return m;
      };
      const red = lamp(2.84), yellow = lamp(2.55), green = lamp(2.26);
      const pole = group(post, head, visor, red, yellow, green);
      pole.position.set(px, Math.max(0, terrainHeight(px, pz)), pz);
      pole.rotation.y = yaw;
      g.add(pole);
      lamps.push({ j: ji, arm: ai, red, yellow, green, on: '' });
      // stop line across the incoming (right-hand) half of the road, just short of the box
      const sl = walkOut(roads[a.road].pts, j.x, j.z, j.r + 0.25).find((q) => Math.hypot(q.x - a.x, q.z - a.z) < 1.2);
      if (sl) {
        const half = w / 2 - 0.15;
        const line = new THREE.Mesh(new THREE.BoxGeometry(half, 0.02, 0.22), STOP_LINE);
        line.rotation.y = yaw;
        const cx = sl.x - sl.dz * (half / 2 + 0.05), cz = sl.z + sl.dx * (half / 2 + 0.05);
        line.position.set(cx, Math.max(0, terrainHeight(cx, cz)) + 0.21, cz);
        line.receiveShadow = true;
        g.add(line);
      }
    });
  });
  return { group: g, lamps };
}
