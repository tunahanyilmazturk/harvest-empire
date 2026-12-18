import * as THREE from 'three';
import { ROADS, TRUCK_ROAD, riverX, RIVER_HALF, type P, type Road } from './roads';

/**
 * Road rendering. Each road is one ribbon whose texture carries the surface
 * and its shoulders (worn grass, kerb stones or concrete kerbs, by stage).
 * Junctions and dead ends get round patches with a radial version of the
 * same texture, so crossings look like one surface instead of two strips
 * fighting each other. Roads do not write depth and draw in a fixed order
 * just above the ground, so overlaps never flicker.
 */

type Style = 'dirt' | 'stone' | 'asphalt';
/** Shoulder share of the ribbon width on each side (texture is laid out to match). */
const SHOULDER = 0.18;
const TEX_W = 128, TEX_H = 256;

export interface RoadNetwork {
  group: THREE.Group;
  setStage(stage: number): void;
  /** Distance from (x, z) to the nearest road edge including shoulders (negative = on a road). */
  clearance(x: number, z: number): number;
}

interface Sampled { road: Road; pts: THREE.Vector3[] }

export function buildRoadNetwork(heightAt: (x: number, z: number) => number): RoadNetwork {
  const group = new THREE.Group();
  group.name = 'roads';
  const roads = [...ROADS, TRUCK_ROAD];
  const outer = (r: Road) => r.w / (1 - 2 * SHOULDER);
  const yAt = (x: number, z: number) => Math.max(0, heightAt(x, z)) + 0.2;

  // sample every road once: used for meshes, junction detection and clearance queries
  const sampled: Sampled[] = roads.map((road) => {
    const curve = new THREE.CatmullRomCurve3(road.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const n = Math.max(8, Math.ceil(curve.getLength() / 0.5));
    return { road, pts: curve.getSpacedPoints(n) };
  });

  // transparent so shoulders fade into whatever grass colour is underneath; drawn first among transparent objects
  const matsMain = new THREE.MeshLambertMaterial({ transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  const matsLane = matsMain.clone();
  const matsPatch = matsMain.clone();

  // Two layers: first every road at full width (surface + shoulders), then
  // every road again at surface width only. A shoulder can then never show on
  // top of another road's surface where roads meet.
  const layerA = new THREE.Group(), layerB = new THREE.Group();
  sampled.forEach((s) => {
    const W = outer(s.road);
    // the truck route is cut at the bridge so its shoulders never float over the water
    const parts: THREE.Vector3[][] = [[]];
    for (const p of s.pts) {
      const wet = Math.abs(p.x - riverX(p.z)) < RIVER_HALF + 1.2;
      if (wet) { if (parts[parts.length - 1].length) parts.push([]); continue; }
      parts[parts.length - 1].push(p);
    }
    for (const part of parts) {
      if (part.length < 2) continue;
      const m = s.road.main ? matsMain : matsLane;
      layerA.add(new THREE.Mesh(ribbonGeometry(part, W, yAt, 0, 1), m));
      layerB.add(new THREE.Mesh(ribbonGeometry(part, s.road.w, yAt, SHOULDER, 1 - SHOULDER), m));
    }
  });

  // junctions (an end that meets another road) and rounded dead ends
  const patches: { x: number; z: number; r: number; junction: boolean }[] = [];
  sampled.forEach((s, i) => {
    for (const end of [s.pts[0], s.pts[s.pts.length - 1]]) {
      if (Math.abs(end.x - riverX(end.z)) < RIVER_HALF + 1.5) continue;
      // dead end: a round cap as wide as the road; junction: just enough plain surface
      // to interrupt the crossing roads' edge lines, ringed by a small kerb fillet
      let r = outer(s.road) / 2;
      let junction = false;
      sampled.forEach((o, j) => {
        if (i === j || nearest(o.pts, end.x, end.z) > 0.9) return;
        junction = true;
        r = Math.max(r, (Math.max(o.road.w, s.road.w) / 2) * 1.18 / 0.66);
      });
      const same = patches.find((p) => Math.hypot(p.x - end.x, p.z - end.z) < 0.6);
      if (same) same.r = Math.max(same.r, r);
      else patches.push({ x: end.x, z: end.z, r, junction });
    }
  });
  const inner = 1 - 2 * SHOULDER;
  const patchA: THREE.Mesh[] = [], patchB: THREE.Mesh[] = [];
  for (const p of patches) {
    patchA.push(new THREE.Mesh(discGeometry(p.x, p.z, p.r, yAt, 1), matsPatch));
    // junctions: plain surface reaching past the roads' edge lines, like a kerb radius
    const rb = p.junction ? p.r * 0.66 : p.r * inner;
    patchB.push(new THREE.Mesh(discGeometry(p.x, p.z, rb, yAt, inner * 0.98), matsPatch));
  }
  let order = 1;
  for (const m of [...layerA.children, ...patchA, ...layerB.children, ...patchB] as THREE.Mesh[]) {
    m.receiveShadow = true;
    m.renderOrder = -1000 + order++; // before other transparent objects (clouds, effects, rings)
    group.add(m);
  }

  const cache = new Map<string, THREE.CanvasTexture>();
  const tex = (style: Style, kind: 'main' | 'lane' | 'patch') => {
    const key = `${style}-${kind}`;
    let t = cache.get(key);
    if (!t) { t = makeTexture(style, kind); cache.set(key, t); }
    return t;
  };

  let current: Style | null = null;
  return {
    group,
    setStage(stage: number) {
      const style: Style = stage >= 4 ? 'asphalt' : stage >= 2 ? 'stone' : 'dirt';
      if (style === current) return;
      current = style;
      matsMain.map = tex(style, 'main');
      matsLane.map = tex(style, 'lane');
      matsPatch.map = tex(style, 'patch');
      for (const m of [matsMain, matsLane, matsPatch]) m.needsUpdate = true;
    },
    clearance(x: number, z: number) {
      let best = Infinity;
      for (const s of sampled) best = Math.min(best, nearest(s.pts, x, z) - outer(s.road) / 2);
      return best;
    },
  };
}

function nearest(pts: THREE.Vector3[], x: number, z: number): number {
  let d = Infinity;
  for (const p of pts) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2);
  return Math.sqrt(d);
}

/** Flat ribbon following the ground; u runs across (0..1), v along in units of two ribbon widths. */
function ribbonGeometry(pts: THREE.Vector3[], width: number, yAt: (x: number, z: number) => number, u0: number, u1: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  const tan = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i > 0) along += p.distanceTo(pts[i - 1]);
    tan.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    const nx = -tan.z, nz = tan.x;
    // more cross-section vertices keep wide roads hugging uneven ground
    for (let k = 0; k <= 4; k++) {
      const u = k / 4, off = (u - 0.5) * width;
      const x = p.x + nx * off, z = p.z + nz * off;
      pos.push(x, yAt(x, z), z);
      // v is measured in full (shouldered) widths so both layers line up
      uv.push(u0 + (u1 - u0) * u, (along / (width * 2)) * (u1 - u0));
    }
    if (i < pts.length - 1) {
      const a = i * 5, b = a + 5;
      for (let k = 0; k < 4; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Round patch for junctions and road ends; UVs map the radial patch texture. */
function discGeometry(cx: number, cz: number, r: number, yAt: (x: number, z: number) => number, uvScale: number): THREE.BufferGeometry {
  const seg = 28, rings = 3;
  const pos: number[] = [cx, yAt(cx, cz) + 0.005, cz], uv: number[] = [0.5, 0.5], idx: number[] = [];
  for (let ring = 1; ring <= rings; ring++) {
    const rr = (ring / rings) * r;
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
      pos.push(x, yAt(x, z) + 0.005, z);
      uv.push(0.5 + Math.cos(a) * 0.5 * uvScale * (ring / rings), 0.5 + Math.sin(a) * 0.5 * uvScale * (ring / rings));
    }
  }
  for (let i = 0; i < seg; i++) idx.push(0, 1 + ((i + 1) % seg), 1 + i);
  for (let ring = 1; ring < rings; ring++) {
    const a0 = 1 + (ring - 1) * seg, b0 = 1 + ring * seg;
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      idx.push(a0 + i, a0 + i1, b0 + i, a0 + i1, b0 + i1, b0 + i);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------- textures --

interface Palette { shoulder: string; kerb?: string; kerbJoint?: string; surface: string; dark: string; light: string }
const PALETTES: Record<Style, Palette> = {
  dirt: { shoulder: '#a8915a', surface: '#c9a66d', dark: '#ad8a55', light: '#dcc08b' },
  stone: { shoulder: '#9c9473', kerb: '#d3cab3', kerbJoint: '#9f957d', surface: '#d8c393', dark: '#b39b6c', light: '#ead8ad' },
  asphalt: { shoulder: '#8d8a80', kerb: '#dcd7ca', kerbJoint: '#a9a497', surface: '#565a61', dark: '#46494f', light: '#6d7178' },
};

/** Deterministic noise so every device draws the same road. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function makeTexture(style: Style, kind: 'main' | 'lane' | 'patch'): THREE.CanvasTexture {
  const P = PALETTES[style];
  const patch = kind === 'patch';
  const c = document.createElement('canvas');
  c.width = TEX_W; c.height = patch ? TEX_W : TEX_H;
  const g = c.getContext('2d')!;
  const W = c.width, H = c.height;
  const rand = rng(style.length * 977 + kind.length * 131);
  const sh = Math.round(W * SHOULDER);

  // shoulders: grass fading into a worn edge (straight texture) or a ring (patch)
  if (patch) {
    const grad = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    grad.addColorStop(0, P.surface);
    grad.addColorStop(1 - SHOULDER * 2 - 0.01, P.surface);
    grad.addColorStop(1 - SHOULDER * 2 + 0.06, P.kerb ?? P.shoulder);
    grad.addColorStop(0.86, P.shoulder);
    grad.addColorStop(1, fade(P.shoulder));
    g.clearRect(0, 0, W, H);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  } else {
    const grad = g.createLinearGradient(0, 0, W, 0);
    const e = SHOULDER;
    grad.addColorStop(0, fade(P.shoulder));
    grad.addColorStop(e * 0.5, P.shoulder);
    grad.addColorStop(e, P.shoulder);
    grad.addColorStop(e + 0.001, P.surface);
    grad.addColorStop(1 - e - 0.001, P.surface);
    grad.addColorStop(1 - e, P.shoulder);
    grad.addColorStop(1 - e * 0.5, P.shoulder);
    grad.addColorStop(1, fade(P.shoulder));
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
  }

  // surface grain
  const inSurface = (x: number, y: number) => patch ? Math.hypot(x - W / 2, y - H / 2) < W / 2 * (1 - SHOULDER * 2) : x > sh && x < W - sh;
  for (let i = 0; i < (style === 'asphalt' ? 900 : 650); i++) {
    const x = rand() * W, y = rand() * H;
    if (!inSurface(x, y)) continue;
    g.fillStyle = rand() < 0.5 ? P.dark : P.light;
    g.globalAlpha = 0.25 + rand() * 0.35;
    const s = style === 'asphalt' ? 1 + rand() * 1.5 : 1.5 + rand() * 2.5;
    g.fillRect(x, y, s, s);
  }
  g.globalAlpha = 1;

  if (style === 'dirt' && !patch) {
    // wheel ruts and, on farm lanes, a strip of grass down the middle
    for (const u of [0.36, 0.64]) {
      const x = W * u;
      const rg = g.createLinearGradient(x - 9, 0, x + 9, 0);
      rg.addColorStop(0, 'rgba(150,115,70,0)'); rg.addColorStop(0.5, 'rgba(150,115,70,0.55)'); rg.addColorStop(1, 'rgba(150,115,70,0)');
      g.fillStyle = rg; g.fillRect(x - 9, 0, 18, H);
    }
    if (kind === 'lane') {
      for (let i = 0; i < 160; i++) {
        const y = rand() * H, x = W / 2 + (rand() - 0.5) * 12;
        g.fillStyle = rand() < 0.5 ? '#86b04f' : '#9bbf5e';
        g.globalAlpha = 0.5 + rand() * 0.4;
        g.fillRect(x, y, 2, 3 + rand() * 4);
      }
      g.globalAlpha = 1;
    }
  }

  if (style === 'stone') {
    // cobbles: staggered rows of rounded stones
    const rows = patch ? 10 : 20, rowH = H / rows;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * 7;
      for (let x = -7 + off; x < W; x += 14) {
        const cx = x + 7, cy = r * rowH + rowH / 2;
        if (!inSurface(cx, cy)) continue;
        g.fillStyle = [P.surface, P.light, '#cdb684'][Math.floor(rand() * 3)];
        roundRect(g, x + 1.2, r * rowH + 1.2, 11.6, rowH - 2.4, 3);
        g.fill();
        g.strokeStyle = P.dark; g.globalAlpha = 0.55; g.lineWidth = 1; g.stroke(); g.globalAlpha = 1;
      }
    }
  }

  if (P.kerb && !patch) {
    // kerb stones between surface and shoulder, with joints along the road
    const kw = Math.max(4, Math.round(W * 0.045));
    for (const x0 of [sh - kw, W - sh]) {
      g.fillStyle = P.kerb; g.fillRect(x0, 0, kw, H);
      g.fillStyle = P.kerbJoint!;
      for (let y = 0; y < H; y += 16) g.fillRect(x0, y, kw, 1.5);
    }
  }

  if (style === 'asphalt' && !patch) {
    // edge lines, and a dashed centre line on main roads
    g.fillStyle = '#f2efe6';
    g.fillRect(sh + 5, 0, 3, H);
    g.fillRect(W - sh - 8, 0, 3, H);
    if (kind === 'main') { g.fillStyle = '#f3c94c'; g.fillRect(W / 2 - 2, 0, 4, H * 0.5); }
  }

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Same colour, fully transparent (for soft edges). */
function fade(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},0)`;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

export type { P };
