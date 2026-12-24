import * as THREE from 'three';
import { patchSeason } from '../surface';
import { WORLD } from '../../data';
import { globalUniforms } from '../shaders';
import { patchClouds } from '../surface';
import { RIVER_HALF, riverX } from './roads';
import { ICE, bayEdge, marshEdge, oasisEdge, grassTexture, lakeEdge, landWeights, paddyStep, paddyWet, quarryEdge, springsBasin, springsStep, springsWet, straitEdge, terrainHeight, vnoise } from './terrain';

/**
 * The ground itself (v0.40): one mesh of tiles whose shader knows what it is
 * made of. Every vertex carries two colours, the grass and the bare ground
 * under it, with how much of the bare ground shows and what kind it is. The
 * shader draws the border between them with noise, so meadows end in ragged
 * edges instead of fog, and gives each kind its own grain: rock is faceted and
 * layered, sand rippled, snow smooth, soil pebbled.
 *
 * Travertine pools and rice paddies are drawn here too. Their terraces come
 * from a smooth "step" value (see `springsStep`), so basins follow the hillside
 * exactly, whatever the size of the triangles.
 */

const sm = THREE.MathUtils.smoothstep;
const C = (h: number) => new THREE.Color(h);
const cGrass = C(0x7cc24f), cDark = C(0x529a39), cLight = C(0xadd96c), cDry = C(0xc2cc6e), cHill = C(0x5b9c45);
const cVine = C(0x9fae57), cMoss = C(0x4c9447), cCoast = C(0xb3cf78), cPaddy = C(0x86c94f), cGold = C(0xd2c46a), cForest = C(0x3f7d34), cNeedle = C(0x6b6a3a), cMoor = C(0x8fae63), cAlpine = C(0x6f9a58);
const cSand = C(0xead79a), cWet = C(0xb39a68), cSoil = C(0xa98a5c), cOchre = C(0xdfa56c), cRust = C(0xbd6a43), cMarble = C(0xe6e2d8), cTrav = C(0xf4f1e8), cRock = C(0x8f8c83), cSnow = C(0xf4f8fc), cMossRock = C(0x77796a);
const cPave = C(0xcfc6b2);
const cTuff = C(0xeed3ae), cTuff2 = C(0xe3b793), cBasalt = C(0x37322f), cDune = C(0xf0c878);

export interface Ground {
  grass: THREE.Color;
  bare: THREE.Color;
  /** How much bare ground shows, 0..1. */
  amount: number;
  /** What the bare ground is made of; the rest up to 1 is soil. */
  rock: number; sand: number; snow: number;
}

/** What the ground is made of at a point of height `h` and slope `slope` (rise over run). */
export function groundAt(x: number, z: number, h: number, slope: number, out: Ground = { grass: new THREE.Color(), bare: new THREE.Color(), amount: 0, rock: 0, sand: 0, snow: 0 }): Ground {
  const g = out.grass, b = out.bare, w = landWeights(x, z);
  const n = vnoise(x * 0.08, z * 0.08), n2 = vnoise(x * 0.31 + 7, z * 0.31), n3 = vnoise(x * 0.035 + 31, z * 0.035 - 17);
  g.copy(cGrass).lerp(n > 0.5 ? cLight : cDark, Math.min(1, Math.abs(n - 0.5) * 1.8)).lerp(cDark, n2 > 0.72 ? 0.25 : 0);
  g.lerp(cDry, sm(n3, 0.62, 0.9) * 0.45).lerp(cHill, sm(h, 1, 10) * 0.6);
  // region character: golden plains, needle-carpeted forest, moorland highs
  g.lerp(cGold, w.plains * (0.35 + vnoise(x * 0.06, z * 0.11) * 0.4));
  g.lerp(n2 > 0.6 ? cNeedle : cForest, w.forest * 0.65);
  g.lerp(cMoor, w.highland * 0.5).lerp(cVine, w.vineyard * 0.5).lerp(cMoss, w.falls * 0.55).lerp(cCoast, w.coast * 0.5).lerp(cPaddy, w.paddy * 0.5);
  g.lerp(cAlpine, Math.min(1, w.wild + w.peak + w.observatory) * 0.45);
  // v0.60: the far lands
  g.lerp(cVine, (w.lavender + w.ruins) * 0.55).lerp(cMoss, w.marsh * 0.6).lerp(cMoor, (w.castle * 0.3 + w.wind * 0.7)).lerp(n2 > 0.55 ? cNeedle : cForest, w.sequoia * 0.75);
  g.lerp(cMoor, w.volcano * 0.6).lerp(cCoast, w.isles * 0.6).lerp(cDry, w.desert * 0.8);

  // layers of bare ground, each covering the ones before it
  let amount = 0, rock = 0, sand = 0, snow = 0;
  b.copy(cSoil);
  const lay = (c: THREE.Color, k: number, kind: 'rock' | 'sand' | 'snow' | 'soil') => {
    if (k <= 0.004) return;
    k = Math.min(1, k);
    const t = k / Math.max(k, amount + k * (1 - amount)); // share of the new layer in what is bare
    b.lerp(c, t); rock *= 1 - t; sand *= 1 - t; snow *= 1 - t;
    if (kind === 'rock') rock += t; else if (kind === 'sand') sand += t; else if (kind === 'snow') snow += t;
    amount += (1 - amount) * k;
  };
  lay(cSoil, w.vineyard * 0.35 + w.plains * sm(n3, 0.7, 0.95) * 0.4, 'soil');
  lay(cPave, w.city * (0.5 + n2 * 0.35), 'soil'); // trodden ground between the city's blocks
  // meadows wear thin on steep ground everywhere; high ground is rock
  const steep = sm(slope, 0.6, 1.05);
  lay(cRock, w.wild * Math.max(steep, sm(h + (n - 0.5) * 9, 15, 25) * 0.9), 'rock');
  lay(cRock, w.highland * Math.max(steep, sm(h + n * 3, 12.5, 16) * 0.6), 'rock');
  lay(cMossRock, w.falls * steep, 'rock');
  lay(h % 3.2 > 1.7 ? cRust : cOchre, w.canyon * (0.42 + sm(h, 1.5, 5) * 0.6 + n * 0.25), 'soil');
  lay(cRust, w.canyon * sm(slope, 0.35, 0.8), 'rock');
  const pit = 1 - sm(quarryEdge(x, z), 1, 7);
  lay(cMarble, w.quarry * Math.max(pit, sm(slope, 0.4, 0.8), sm(n3 + n * 0.3, 0.8, 1.05) * 0.6), 'rock');
  lay(cRock, w.peak * steep, 'rock');
  lay(cTrav, w.springs * sm(20 - x + (n - 0.5) * 8, 0, 9), 'rock');
  // v0.60: tuff, temple paving, castle crag, lava rock, dunes
  lay(n > 0.5 ? cTuff : cTuff2, w.balloons * (0.6 + n3 * 0.4), 'soil');
  lay(cSoil, w.lavender * 0.4, 'soil');
  lay(cMarble, w.ruins * sm(n3 + n * 0.3, 0.7, 1) * 0.5, 'rock');
  lay(cRock, (w.castle + w.wind + w.observatory) * steep, 'rock');
  // Ağrı: dark lava rock from long ago on its flanks
  if (w.volcano > 0.004) lay(cBasalt, w.volcano * Math.max(steep * 0.55, sm(h + n * 5, 9, 19) * 0.6), 'rock');
  lay(n > 0.55 ? cDune : cSand, w.desert * sm(oasisEdge(x, z) + n * 0.4, 0.4, 1.1), 'sand');
  // İstanbul: paved between its houses, a stone quay along the water
  if (w.isles > 0.004) { lay(cPave, w.isles * (0.24 + n2 * 0.34), 'soil'); lay(cMarble, w.isles * (1 - sm(straitEdge(x, z) + n * 0.8, 1.6, 2.6)) * (1 - sm(h, 1.3, 2.4)) * 0.85, 'rock'); }
  // snow lies where it can, and slides off the steepest faces
  const cap = Math.max(w.wild * sm(h + (n - 0.5) * 6, 24, 29), w.peak * sm(h + (n - 0.5) * 5, 8, 13),
    w.glacier * sm(Math.hypot(x - ICE.x, z - ICE.z), 8, 18), w.observatory * sm(n3 + n * 0.4, 0.55, 0.85) * 0.9, w.volcano * sm(h + (n - 0.5) * 7, 12, 18));
  lay(cSnow, cap * (1 - sm(slope, 1.15, 1.55) * 0.88), 'snow');
  // shores, with a darker wet line just above the water
  const shore = (d: number, dry0: number, dry1: number, wet0: number, wet1: number) => {
    if (d < dry1) lay(cSand, 1 - sm(d, dry0, dry1), 'sand');
    if (d < wet1) b.lerp(cWet, (1 - sm(d, wet0, wet1)) * 0.7);
  };
  const be = bayEdge(x, z);
  if (w.coast > 0.01) lay(cSand, w.coast * (1 - sm(be, 0.45, 0.85)) * 0.5, 'sand');
  shore(Math.abs(x - riverX(z)), RIVER_HALF + 0.4, RIVER_HALF + 2.8, RIVER_HALF + 0.6, RIVER_HALF + 1.6);
  shore(lakeEdge(x, z), 0.05, 0.3, -0.02, 0.1);
  shore(be, 0.12, 0.62, -0.02, 0.12);
  if (w.desert > 0.5) shore(oasisEdge(x, z), 0.1, 0.6, 0, 0.2);
  if (w.marsh > 0.5 && marshEdge(x, z) < 0.12) b.lerp(cWet, 0.6);
  out.amount = amount; out.rock = rock; out.sand = sand; out.snow = snow;
  return out;
}

/** Regions whose cliffs, steps and peaks need small triangles. */
const FINE = ['canyon', 'falls', 'peak', 'quarry', 'springs', 'paddy', 'balloons', 'ruins', 'castle', 'volcano', 'marsh', 'isles', 'desert', 'observatory'] as const;
const TILES = 9;
const SKIRT = 1.4;

/** The terrain: tiles are culled one by one, and are finer where the land is steep. */
interface Tile { n: number; W: number; H: Float32Array }
let tiles: Tile[] = [];
/**
 * Height of the ground as it is drawn: the mesh is coarser than the terrain and
 * cuts across hollows. Roads lie on this, or grass would show through them.
 */
export function drawnHeight(x: number, z: number): number {
  const side = WORLD.size / TILES, u = (x - WORLD.centerX + WORLD.size / 2) / side, v = (z - WORLD.centerZ + WORLD.size / 2) / side;
  const t = tiles[Math.floor(v) * TILES + Math.floor(u)];
  if (!t || u < 0 || u >= TILES || v < 0) return terrainHeight(x, z);
  const fx = (u - Math.floor(u)) * t.n, fz = (v - Math.floor(v)) * t.n, i = Math.min(t.n - 1, Math.floor(fx)), j = Math.min(t.n - 1, Math.floor(fz));
  const at = (j + 1) * t.W + i + 1, a = t.H[at], b = t.H[at + 1], c = t.H[at + t.W], d = t.H[at + t.W + 1], s = fx - i, r = fz - j;
  // the same diagonal as the mesh below
  if (Math.abs(a - d) < Math.abs(b - c)) return r > s ? a + (c - a) * r + (d - c) * s : a + (b - a) * s + (d - b) * r;
  return s + r < 1 ? a + (b - a) * s + (c - a) * r : d + (c - d) * (1 - s) + (b - d) * (1 - r);
}

export function buildGround(quality: number): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ground';
  const material = groundMaterial(quality);
  const [fine, normal, coarse] = ([[24, 18, 13], [42, 30, 20], [62, 42, 28]] as const)[quality];
  const side = WORLD.size / TILES, x0 = WORLD.centerX - WORLD.size / 2, z0 = WORLD.centerZ - WORLD.size / 2;
  const info: Ground = groundAt(0, 0, 0, 0);
  tiles = [];
  for (let tj = 0; tj < TILES; tj++) for (let ti = 0; ti < TILES; ti++) {
    const tx = x0 + ti * side, tz = z0 + tj * side;
    let wild = 1, rough = 0;
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) {
      const w = landWeights(tx + (a / 4) * side, tz + (b / 4) * side);
      wild = Math.min(wild, w.wild);
      for (const k of FINE) rough = Math.max(rough, w[k]);
    }
    const n = rough > 0.3 ? fine : wild > 0.95 ? coarse : normal;
    const cell = side / n, W = n + 3;
    const H = new Float32Array(W * W);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = terrainHeight(tx + (i - 1) * cell, tz + (j - 1) * cell);
    tiles.push({ n, W, H });
    const pos: number[] = [], nor: number[] = [], col: number[] = [], bare: number[] = [], kind: number[] = [], step: number[] = [], idx: number[] = [];
    const vertex = (i: number, j: number, drop: number) => {
      const x = tx + i * cell, z = tz + j * cell, at = (j + 1) * W + i + 1, h = H[at];
      const dx = (H[at + 1] - H[at - 1]) / (2 * cell), dz = (H[at + W] - H[at - W]) / (2 * cell), l = Math.hypot(dx, 1, dz);
      pos.push(x, h - drop, z);
      nor.push(-dx / l, 1 / l, -dz / l);
      const g = groundAt(x, z, h, Math.hypot(dx, dz), info);
      col.push(g.grass.r, g.grass.g, g.grass.b);
      bare.push(g.bare.r, g.bare.g, g.bare.b, g.amount);
      kind.push(g.rock, g.sand, g.snow);
      // pools are positive, paddies negative
      const s = springsWet(x, z), p = s > 0 ? 0 : paddyWet(x, z);
      step.push(z < 0 ? springsStep(x, z) : paddyStep(x, z), s > 0 ? s : -p, z < 0 ? springsBasin(x, z) : 0);
      return pos.length / 3 - 1;
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vertex(i, j, 0);
    const row = n + 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      // split each square along its flatter diagonal, so cliffs that run across the grid get no saw teeth
      if (Math.abs(pos[a * 3 + 1] - pos[d * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[c * 3 + 1])) idx.push(a, c, d, a, d, b); else idx.push(a, c, b, b, c, d);
    }
    // a skirt round the tile hides the hairline gaps to neighbours of another fineness
    const rim: [number, number][] = [];
    for (let i = 0; i < n; i++) rim.push([i, 0]);
    for (let j = 0; j < n; j++) rim.push([n, j]);
    for (let i = n; i > 0; i--) rim.push([i, n]);
    for (let j = n; j > 0; j--) rim.push([0, j]);
    const low = rim.map(([i, j]) => vertex(i, j, SKIRT));
    rim.forEach(([i, j], k) => {
      const m = (k + 1) % rim.length, a = j * row + i, b = rim[m][1] * row + rim[m][0];
      idx.push(a, b, low[k], b, low[m], low[k]);
    });
    const geo = new THREE.BufferGeometry();
    const set = (name: string, data: number[], size: number) => geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    set('position', pos, 3); set('normal', nor, 3); set('color', col, 3); set('aBare', bare, 4); set('aKind', kind, 3); set('aStep', step, 3);
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, material);
    m.receiveShadow = true;
    m.name = 'ground';
    group.add(m);
  }
  return group;
}

function groundMaterial(quality: number): THREE.MeshLambertMaterial {
  const rich = quality >= 1;
  // pushed back a little in depth, so roads and yards lying on it never flicker
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const map = { value: grassTexture() };
  material.onBeforeCompile = (s) => {
    patchClouds(s);
    patchSeason(s);
    s.uniforms.uGrass = map;
    s.uniforms.uSky = globalUniforms.uSkyHor;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aBare; attribute vec3 aKind; attribute vec3 aStep; varying vec4 vBare; varying vec3 vKind; varying vec3 vStep; varying vec3 vGp; varying vec3 vGn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBare = aBare; vKind = aKind; vStep = aStep; vGp = position; vGn = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vBare; varying vec3 vKind; varying vec3 vStep; varying vec3 vGp; varying vec3 vGn; uniform sampler2D uGrass; uniform vec3 uSky;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float gFacet = 0.0, gWet = 0.0, gPud = 0.0;
        {
          vec2 p = vGp.xz;
          vec3 gr = seasonGrass(diffuseColor.rgb), ba = vBare.rgb;
          float amt = vBare.a;
          vec3 blades = texture2D(uGrass, p * vec2(0.2, -0.2)).rgb;
          ${rich ? RICH : `gr *= blades; amt = smoothstep(0.25, 0.75, amt);`}
          vec3 c = mix(gr, ba, amt);
          gFacet = amt * vKind.x;
          ${POOLS}
          ${rich ? `if (uWet > 0.0) {
            float bareK = amt * (1.0 - vKind.z), flatK = smoothstep(0.985, 0.998, vGn.y);
            c *= 1.0 - uWet * mix(0.13, 0.30, bareK) * (1.0 - vKind.z * amt);
            gPud = puddle(p, mix(-0.17, -0.02, bareK)) * flatK * (1.0 - gWet) * (1.0 - vKind.z * amt) * smoothstep(0.1, 0.35, vGp.y + 0.3);
          }` : ''}
          ${rich ? LITTER : ''}
          if (uSeason.z > 0.0) {
            // beaches and bare rock hold less; pools and cliffs none
            float sn = snowCover(p, 0.22 - amt * (0.28 * vKind.y + 0.18 * vKind.x)) * smoothstep(0.62, 0.86, vGn.y) * (1.0 - min(1.0, gWet * 2.5)) * smoothstep(-0.65, -0.35, vGp.y);
            c = mix(c, snowTone(p), sn * 0.96); gPud *= 1.0 - sn; gFacet *= 1.0 - sn;
          }
          diffuseColor.rgb = c;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { // rock breaks into facets, like the boulders lying on it
          vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
          normal = normalize(mix(normal, fn * sign(dot(fn, normal) + 1e-4), gFacet * 0.75));
        }`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = mix(outgoingLight, uSky * (0.55 + 0.45 * diffuseColor.rgb), gWet * 0.22);
        ${quality >= 1 ? 'outgoingLight = puddleLight(outgoingLight, gPud);' : ''}
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `ground:${quality}`;
  return material;
}

/** Medium and high: grain for every kind of ground, and ragged borders between them. */
const RICH = /* glsl */ `
  float big = sNoise(p * 0.16), mid = sNoise(p * 0.9 + 3.7), fine = sNoise(p * 3.1), fv = sFade(p.x * 3.1);
  // a second, larger and turned sample hides the tiling of the blades
  vec3 blades2 = texture2D(uGrass, vec2(p.x * 0.083 + p.y * 0.061, p.x * 0.061 - p.y * 0.083)).rgb;
  gr *= mix(blades, blades2, 0.45) * (0.93 + 0.16 * mid);
  gr = mix(gr, gr * vec3(1.10, 1.05, 0.80), smoothstep(0.55, 0.85, big) * 0.6);
  amt = smoothstep(0.38, 0.62, amt + ((mid - 0.5) * 0.55 + (fine - 0.5) * 0.3 * fv) * smoothstep(0.0, 0.2, amt) * smoothstep(1.0, 0.8, amt));
  // a worn, darker seam where turf ends
  gr *= 1.0 - 0.16 * smoothstep(0.0, 0.5, amt);
  vec3 rock = ba, sand = ba, snow = ba, soil = ba;
  { // layered stone: beds of uneven tone that show on the faces, cracks running down
    float y = vGp.y * 0.5 + mid * 0.35 + big * 2.6 + sNoise(p * 0.4) * 0.8, bed = floor(y), face = smoothstep(0.97, 0.75, vGn.y);
    rock *= mix(0.94 + 0.1 * mid, 0.86 + 0.24 * sHash(vec2(bed, 4.0)), face);
    rock *= mix(1.0, 0.84 + 0.16 * smoothstep(0.0, 0.22, fract(y)), face);
    rock *= mix(1.0, 0.86 + 0.14 * smoothstep(0.32, 0.44, sNoise(vec2((p.x - p.y) * 0.8, vGp.y * 0.35))), face);
    rock *= 0.95 + 0.1 * fine * fv;
  }
  { // wind ripples and a few dark grains
    float r = (p.x * 0.55 + p.y * 0.83) * 1.7 + mid * 2.2 + big * 5.0;
    sand *= 1.0 + 0.055 * sin(r * 6.2832) * sFade(r) + 0.05 * (mid - 0.5);
    sand *= 1.0 - 0.10 * step(0.86, sHash(floor(p * 5.0))) * sFade(p.x * 5.0);
  }
  // drifts: cool hollows between bright crests
  snow = mix(snow * vec3(0.84, 0.91, 1.0), snow, smoothstep(0.25, 0.7, sNoise(p * vec2(0.28, 0.5)) * 0.7 + mid * 0.3));
  { // crumbly earth with pebbles
    soil *= 0.88 + 0.2 * mid + 0.12 * (fine - 0.5) * fv;
    float peb = smoothstep(0.70, 0.78, sNoise(p * 2.3 + 17.0)) * sFade(p.x * 2.3);
    soil = mix(soil, soil * vec3(1.22, 1.18, 1.1), peb * 0.6);
  }
  ba = rock * vKind.x + sand * vKind.y + snow * vKind.z + soil * max(0.0, 1.0 - vKind.x - vKind.y - vKind.z);
`;

/** Fallen leaves in autumn, daisies in spring: specks on the turf that fade out before they shimmer. */
const LITTER = /* glsl */ `
  float turf = (1.0 - amt) * sFade(p.x * 2.4);
  if (turf * (uSeason.x + uSeason.y) > 0.01) {
    vec2 q = p * 2.4, id = floor(q); float h = sHash(id + 3.0), h2 = sHash(id + 41.0);
    vec2 o = fract(q) - 0.5 - (vec2(h2, sHash(id + 77.0)) - 0.5) * 0.5;
    float drift = smoothstep(0.42, 0.75, sNoise(p * 0.22 + 60.0));
    float a = h2 * 6.283; vec2 r = vec2(o.x * cos(a) - o.y * sin(a), o.x * sin(a) + o.y * cos(a));
    float leaf = smoothstep(0.24, 0.16, length(r * vec2(1.0, 1.9))) * step(h, uSeason.y * (0.12 + 0.55 * drift));
    c = mix(c, h2 < 0.5 ? vec3(0.80, 0.36, 0.05) : vec3(0.62, 0.17, 0.04), leaf * turf * 0.85);
    float bud = smoothstep(0.15, 0.09, length(o)) * step(h, uSeason.x * 0.38 * drift);
    c = mix(c, h2 < 0.45 ? vec3(0.92) : h2 < 0.8 ? vec3(0.95, 0.72, 0.10) : vec3(0.90, 0.45, 0.62), bud * turf);
  }
`;

/** All levels: travertine basins and flooded rice fields, drawn along their terrace steps. */
const POOLS = /* glsl */ `
  float wetK = abs(vStep.y);
  float f = fract(vStep.x), lvl = floor(vStep.x), aa = fwidth(vStep.x) + 0.004;
  float u = (p.x + p.y * 0.35) / 12.0 + lvl * 0.37, fu = fract(u), au = fwidth(p.x + p.y * 0.35) / 12.0 + 0.002;
  if (wetK > 0.02) {
    float on = smoothstep(0.45, 0.6, wetK);
    if (vStep.y > 0.0) {
      // walls between the basins of a step, bulging like the real ones
      float fq = abs(fract(vStep.z) - 0.5) * 2.0, aq = fwidth(vStep.z) * 2.0 + 0.01, r4 = fq * fq * fq * fq;
      if (aq > 0.6) aq = 0.03;
      float in1 = min(smoothstep(0.10, 0.10 + aa, f - 0.12 * r4), smoothstep(0.80, 0.80 - aa, f + 0.16 * r4));
      in1 *= smoothstep(0.92, 0.92 - aq, fq);
      float edge = min(min(f - 0.10 - 0.12 * r4, 0.8 - f - 0.16 * r4) * 3.6, (0.92 - fq) * 2.0);
      vec3 water = mix(vec3(0.50, 0.86, 0.86), vec3(0.09, 0.56, 0.70), smoothstep(0.0, 0.55, edge));
      // calcite curtains on the risers
      c = mix(c, vBare.rgb * vec3(0.97, 0.94, 0.87) * (0.94 + 0.07 * sin(p.x * 9.0)), smoothstep(0.84, 0.9, f) * on);
      c = mix(c, water, in1 * on);
      gWet = in1 * on; gFacet *= 1.0 - on;
    } else {
      float in2 = min(smoothstep(0.10, 0.10 + aa, f), smoothstep(0.80, 0.80 - aa, f)) * min(smoothstep(0.02, 0.02 + au, fu), smoothstep(0.98, 0.98 - au, fu));
      vec3 bund = vec3(0.27, 0.23, 0.08);
      c = mix(c, bund, on * (smoothstep(0.03, 0.03 + aa, f) * smoothstep(0.87, 0.87 - aa, f)));
      c = mix(c, mix(vec3(0.10, 0.40, 0.42), vec3(0.16, 0.50, 0.46), fract(lvl * 0.37 + floor(u) * 0.61)), in2 * on);
      gWet = in2 * on * 0.5;
    }
  }
`;
