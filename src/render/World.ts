import * as THREE from 'three';
import { BUILDINGS } from '../data';
import { box, cone, cyl, gableRoof, group, panel, roundSphere, sphere } from './geom';
import { PAL, mat } from './materials';
import { globalUniforms, makeSwayMaterial, makeWaterMaterial } from './shaders';
import { ROADS, BRIDGE_ROAD, TRUCK_ROUTE, riverX, RIVER_HALF, nearestFootprint } from './roads';
import { buildRoadNetwork, type RoadNetwork } from './roadMesh';
import { treeShadows } from './contact';

export { riverX, RIVER_HALF, TRUCK_ROUTE };
type P = [number, number];

const TOWN_HOUSES: [number, number, number, number][] = [
  [58, 31, -0.3, PAL.red], [44, 35, 0.1, PAL.roofGreen], [52, 39, 0.6, PAL.roofOrange], [61, 22, 1.2, PAL.red], [59, 1, -0.2, PAL.roofGreen],
];

function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, z: number) {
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
  return h;
}

/**
 * Tileable grass detail: short blades and speckles on a light neutral base.
 * It is multiplied with the terrain's vertex colours, so it adds texture
 * without changing the meadow palette.
 */
function grassTexture(): THREE.CanvasTexture {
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

/** Ribbon mesh along a polyline (roads, river). */
function ribbon(points: P[], width: number, y: number, material: THREE.Material, samples = 12, yFn?: (x: number, z: number) => number): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const n = Math.max(2, Math.floor(points.length * samples));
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
    for (const side of [-1, 1]) {
      const x = p.x + nx * side * width / 2, z = p.z + nz * side * width / 2;
      pos.push(x, yFn ? yFn(x, z) + y : y, z);
      uv.push(side < 0 ? 0 : 1, along / width);
    }
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  return m;
}

/**
 * Static environment: terrain, river, roads, vegetation, clouds, the market
 * town and stage-dependent decorations (lamps, power lines, turbines...).
 */
export class World {
  readonly group = new THREE.Group();
  private roads!: RoadNetwork;
  private stageGroups: THREE.Group[] = [];
  private clouds: THREE.Group[] = [];
  private turbines: THREE.Object3D[] = [];
  private balloon?: THREE.Group;
  private birds: THREE.Group[] = [];
  /** Own material so weather can grey the clouds without touching other white meshes. */
  private cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: 0.92, depthWrite: false });
  /** Warm additive light pools under street lamps; opacity follows the night. */
  private poolMat = new THREE.MeshBasicMaterial({ color: 0xffc86a, map: lightPoolTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  private cloudDay = new THREE.Color(0xffffff);
  private cloudStorm = new THREE.Color(0x8d97a3);

  constructor(private quality: number) {
    this.buildTerrain();
    this.buildRoads();
    this.buildWater();
    this.buildTown();
    this.buildVegetation();
    this.buildClouds();
    this.buildBirds();
    this.buildStageDecor();
  }

  private buildTerrain() {
    const size = 240, seg = this.quality >= 2 ? 160 : this.quality === 1 ? 110 : 70;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors: number[] = [];
    const cGrass = new THREE.Color(0x7cc24f), cDark = new THREE.Color(0x529a39), cLight = new THREE.Color(0xadd96c), cDry = new THREE.Color(0xc2cc6e), cSand = new THREE.Color(0xe2cf8f), cHill = new THREE.Color(0x5b9c45);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + 6, z = pos.getZ(i) + 4;
      pos.setX(i, x); pos.setZ(i, z);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const n = vnoise(x * 0.08, z * 0.08);
      const n2 = vnoise(x * 0.31 + 7, z * 0.31);
      c.copy(cGrass).lerp(n > 0.5 ? cLight : cDark, Math.min(1, Math.abs(n - 0.5) * 1.8)).lerp(cDark, n2 > 0.72 ? 0.25 : 0);
      const n3 = vnoise(x * 0.035 + 31, z * 0.035 - 17);
      c.lerp(cDry, THREE.MathUtils.smoothstep(n3, 0.62, 0.9) * 0.45);
      c.lerp(cHill, THREE.MathUtils.smoothstep(h, 1, 10) * 0.6);
      const dr = Math.abs(x - riverX(z));
      if (dr < RIVER_HALF + 2.2) c.lerp(cSand, 1 - THREE.MathUtils.smoothstep(dr, RIVER_HALF, RIVER_HALF + 2.2));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const map = grassTexture();
    map.repeat.set(size / 5, size / 5);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, map }));
    m.receiveShadow = true;
    m.name = 'ground';
    this.group.add(m);
  }

  private buildWater() {
    const pts: P[] = [];
    for (let z = -120; z <= 125; z += 6) pts.push([riverX(z), z]);
    const water = ribbon(pts, RIVER_HALF * 2 + 1.5, -0.45, makeWaterMaterial(), 3);
    water.receiveShadow = false;
    water.renderOrder = -2000; // under the (transparent) roads at the bridge approaches
    this.group.add(water);
    // bridge
    const bz = 20.5, bx = riverX(bz);
    const b = new THREE.Group();
    b.add(box(11, 0.5, 4, PAL.wood, 0, 0.25, 0));
    for (let x = -5; x <= 5; x += 0.7) { const plank = box(0.6, 0.06, 4, PAL.woodLight, x, 0.75, 0); plank.castShadow = false; b.add(plank); }
    for (const z of [-1.9, 1.9]) {
      b.add(box(11, 0.15, 0.15, PAL.woodDark, 0, 1.6, z));
      for (let x = -5; x <= 5; x += 1.25) b.add(box(0.18, 1, 0.18, PAL.woodDark, x, 0.75, z));
    }
    for (const x of [-2.5, 2.5]) for (const z of [-1.6, 1.6]) b.add(cyl(0.3, 0.3, 2, PAL.stone, x, -1.6, z, 8));
    b.position.set(bx, 0, bz);
    b.rotation.y = Math.atan2(0.1, 10);
    this.group.add(b);
    // reeds & stones along banks
    const reedMat = makeSwayMaterial(0x6ca447, 0.12);
    const reedGeo = new THREE.ConeGeometry(0.08, 1.2, 4);
    reedGeo.translate(0, 0.6, 0);
    const count = this.quality >= 1 ? 220 : 90;
    const reeds = new THREE.InstancedMesh(reedGeo, reedMat, count);
    const m4 = new THREE.Matrix4();
    let placed = 0;
    for (let i = 0; i < count; i++) {
      const z = -90 + Math.random() * 180;
      const side = Math.random() < 0.5 ? -1 : 1;
      const x = riverX(z) + side * (RIVER_HALF + 0.3 + Math.random() * 1.2);
      // skipped slots must not keep their default (identity) matrix, or a reed appears at the origin
      if (Math.abs(z - bz) < 3 || this.roads.clearance(x, z) < 0.3) continue;
      const s = 0.6 + Math.random() * 0.8;
      m4.compose(new THREE.Vector3(x, terrainHeight(x, z) - 0.1, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      reeds.setMatrixAt(placed++, m4);
    }
    reeds.count = placed;
    this.group.add(reeds);
  }

  private buildRoads() {
    this.roads = buildRoadNetwork(terrainHeight);
    this.group.add(this.roads.group);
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
      h.position.set(x, terrainHeight(x, z), z);
      h.rotation.y = rot;
      this.group.add(h);
    }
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
    if (this.roads.clearance(x, z) < roadMargin) return true;
    if (Math.abs(x - riverX(z)) < RIVER_HALF + 2.5) return true;
    if (x > 36 && x < 52 && z > -36 && z < -27) return true; // solar field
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
      if (this.blocked(x, z, 1.5, 2.8)) continue;
      const y = terrainHeight(x, z);
      const s = 0.8 + Math.random() * 0.7;
      const isPine = y > 3 ? Math.random() < 0.7 : Math.random() < 0.25;
      const m = new THREE.Matrix4().compose(tmp.set(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6), new THREE.Vector3(s, s * (0.9 + Math.random() * 0.3), s));
      (isPine ? pine : round).push(m);
      trunks.push(m);
      blobs.push([x, y, z, s * (isPine ? 0.9 : 1.25)]);
    }
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.32, 1.6, 6); trunkGeo.translate(0, 0.8, 0);
    const roundGeo = new THREE.IcosahedronGeometry(1.5, 1); roundGeo.translate(0, 2.6, 0);
    const pineGeo = new THREE.ConeGeometry(1.4, 3.6, 7); pineGeo.translate(0, 3.0, 0);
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
    leafColors.forEach((c, k) => add(roundGeo, makeSwayMaterial(c, 0.05), round.filter((_, i) => i % 3 === k)));
    add(pineGeo, makeSwayMaterial(0x3d8a4a, 0.03), pine);

    // bushes, rocks and flowers
    const bushes: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [], flowers: THREE.Matrix4[][] = [[], [], []];
    const nSmall = q >= 2 ? 500 : q === 1 ? 300 : 120;
    for (let i = 0; i < nSmall; i++) {
      const x = -60 + Math.random() * 140, z = -60 + Math.random() * 130;
      if (this.blocked(x, z, 0.3)) continue;
      const y = terrainHeight(x, z);
      const r = Math.random();
      const s = 0.4 + Math.random() * 0.6;
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 6, 0)), new THREE.Vector3(s, s * 0.8, s));
      if (r < 0.3) { bushes.push(m); blobs.push([x, y, z, s * 0.55]); } else if (r < 0.42) rocks.push(m); else flowers[i % 3].push(m);
    }
    const bushGeo = new THREE.IcosahedronGeometry(0.8, 0); bushGeo.translate(0, 0.45, 0);
    const rockGeo = new THREE.DodecahedronGeometry(0.6, 0); rockGeo.translate(0, 0.2, 0);
    const flowerGeo = new THREE.IcosahedronGeometry(0.12, 0); flowerGeo.translate(0, 0.25, 0);
    add(bushGeo, makeSwayMaterial(PAL.leafDark, 0.03), bushes);
    add(rockGeo, mat(PAL.stone), rocks);
    [0xffffff, PAL.yellow, PAL.pink].forEach((c, k) => add(flowerGeo, mat(c), flowers[k], false));
    const ts = treeShadows(blobs);
    if (ts) this.group.add(ts);
  }

  private buildClouds() {
    for (let i = 0; i < 9; i++) {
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
      c.position.set(-90 + Math.random() * 180, 50 + Math.random() * 8, -80 + Math.random() * 160);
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
    // Stage 2: lamp posts along the farm spine and the south street, flower beds by the spine
    const s2 = new THREE.Group();
    const lampHead = mat(PAL.yellow, { emissive: 0x806010 });
    const pools: [number, number, number][] = [];
    for (const road of [ROADS[0], ROADS[2]]) {
      for (const p of this.roadside(road.pts, 10, road.w / 2 + 0.9)) {
        const lamp = group(cyl(0.08, 0.1, 3, PAL.black, 0, 0, 0, 6), box(0.55, 0.12, 0.12, PAL.black, 0.22, 2.9, 0), roundSphere(0.18, PAL.yellow, 0.45, 2.75, 0, 8));
        (lamp.children[2] as THREE.Mesh).material = lampHead;
        lamp.position.set(p.x, terrainHeight(p.x, p.z), p.z);
        lamp.rotation.y = Math.atan2(-p.nz, p.nx); // local +x (the arm) points at the road
        s2.add(lamp);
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
    for (const p of this.roadside(ROADS[0].pts, 13, ROADS[0].w / 2 + 1.6, 5, -1).slice(0, 4)) {
      const bed = new THREE.Group();
      bed.add(box(2.4, 0.3, 1.1, PAL.woodDark, 0, 0, 0));
      for (let k = 0; k < 6; k++) bed.add(sphere(0.2, [PAL.red, PAL.yellow, PAL.pink][k % 3], -0.9 + (k % 3) * 0.9, 0.45, -0.25 + Math.floor(k / 3) * 0.5, 0));
      bed.position.set(p.x, terrainHeight(p.x, p.z), p.z);
      bed.rotation.y = Math.atan2(-p.tz, p.tx); // long side along the road
      s2.add(bed);
    }
    // Stage 3: power line along the truck route
    const s3 = new THREE.Group();
    // along the south street and over the river with the bridge road, on the open (river-side) verge
    const line = [...ROADS[2].pts.slice(3), ...BRIDGE_ROAD.pts.slice(1)];
    const poles = this.roadside(line, 9, 3.4 / 2 + 1.5, 0, 1);
    const wire = new THREE.LineBasicMaterial({ color: 0x2b2420 });
    poles.forEach((p, i) => {
      const y = terrainHeight(p.x, p.z);
      const pole = group(cyl(0.12, 0.15, 6, PAL.woodDark, 0, 0, 0, 6), box(1.6, 0.12, 0.12, PAL.woodDark, 0, 5.4, 0));
      pole.position.set(p.x, y, p.z);
      pole.rotation.y = Math.atan2(-p.nz, p.nx); // cross-arm across the line
      s3.add(pole);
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
      // east bank, north of the beet field (moved in v0.7 to make room for the Kahvaltı Vadisi road)
      const px = 38 + c * 2.4, pz = -34 + r * 2, py = terrainHeight(px, pz);
      const p = box(2, 0.1, 1.3, 0x2b4a7a, px, py + 1, pz);
      p.rotation.x = -0.4;
      s4.add(p, box(0.1, 1, 0.1, PAL.metalDark, px, py, pz));
    }
    // Stage 5: hot-air balloon in company colours
    const s5 = new THREE.Group();
    const balloon = new THREE.Group();
    const env = roundSphere(3.2, PAL.gold, 0, 0, 0, 16);
    env.scale.y = 1.2;
    balloon.add(env);
    for (let k = 0; k < 4; k++) { const stripe = roundSphere(3.25, PAL.red, 0, 0, 0, 16); stripe.scale.set(0.25, 1.2, 1.02); stripe.rotation.y = (k * Math.PI) / 4; balloon.add(stripe); }
    balloon.add(box(1.2, 0.9, 1.2, PAL.woodDark, 0, -5.2, 0));
    for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) balloon.add(box(0.05, 2.2, 0.05, PAL.black, x, -4.3, z));
    balloon.scale.setScalar(0.8);
    s5.add(balloon);
    this.balloon = balloon;
    this.stageGroups = [s2, s3, s4, s5];
    for (const g of this.stageGroups) { g.visible = false; this.group.add(g); }
  }

  /** 0 = clear, 1 = full rain. Clouds turn grey and drift faster. */
  setWeather(rain: number, night: number) {
    this.poolMat.opacity = Math.max(night, rain * 0.3) * 0.55;
    this.poolMat.visible = this.poolMat.opacity > 0.01;
    this.cloudMat.color.copy(this.cloudDay).lerp(this.cloudStorm, rain).multiplyScalar(1 - night * 0.45);
    for (const c of this.clouds) { c.userData.rainBoost = 1 + rain * 1.5; (c.userData.mat as THREE.MeshLambertMaterial).color.copy(this.cloudMat.color); }
  }

  setStage(stage: number) {
    this.stageGroups.forEach((g, i) => (g.visible = stage >= i + 2));
    this.roads.setStage(stage);
  }

  update(t: number, dt: number, cam?: THREE.Vector3, look?: THREE.Vector3) {
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * (c.userData.rainBoost ?? 1) * dt;
      if (c.position.x > 110) c.position.x = -110;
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
    if (this.balloon) {
      // Slow loop around the edge of the farm, high enough to stay clear of the buildings.
      const a = t * 0.018;
      this.balloon.position.set(8 + Math.sin(a) * 62, 28 + Math.sin(t * 0.4) * 1.2, 2 + Math.cos(a) * 52);
      this.balloon.rotation.y = t * 0.05;
    }
    for (const b of this.birds) {
      const u = b.userData;
      const a = t * u.speed + u.phase;
      b.position.set(6 + Math.cos(a) * u.r, u.h + Math.sin(t * 0.7 + u.phase) * 1.5, 4 + Math.sin(a) * u.r);
      b.rotation.y = -a;
      const flap = Math.sin(t * 9 + u.phase) * 0.6;
      u.wingL.rotation.z = flap; u.wingR.rotation.z = -flap;
    }
    globalUniforms.uWind.value = 0.85 + Math.sin(t * 0.25) * 0.25;
  }
}

const _seg = new THREE.Line3();
const _tmp = new THREE.Vector3();

export { cone };
