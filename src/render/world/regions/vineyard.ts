import * as THREE from 'three';
import { crownGeometry, cypressGeometry, trunkGeometry } from '../../foliage';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cyl, gableRoof, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, blockedLand, byQuality, drapedRect, drapedStrip, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext, windowsAround } from './shared';

const WINERY: [number, number] = [104, 98];

/**
 * Bağ Tepeleri (v0.16): rows of vines over sunny hills, split by dirt
 * tracks lined with cypresses, and a stone vineyard house with barrels and
 * a pergola at the end of the main track.
 */
export function buildVineyard(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(311);
  const [x0, z0, x1, z1] = ctx.region.rect;

  // ---- tracks: one from the plains side to the house, one across
  const main: [number, number][] = [[70, 60], [80, 70], [90, 82], [98, 92], [WINERY[0] - 4, WINERY[1] - 4]];
  const cross: [number, number][] = [[x0 + 4, 92], [86, 90], [102, 76], [x1 - 6, 66]];
  const trackMat = mat(0xc9a77a);
  g.add(drapedStrip(main, 3, trackMat, 0.07), drapedStrip(cross, 2.6, trackMat, 0.07));
  const nearTrack = (x: number, z: number, d: number) => [main, cross].some((line) => line.some(([px, pz], i) => {
    if (i === 0) return false;
    const [ax, az] = line[i - 1];
    const dx = px - ax, dz = pz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < d;
  }));

  // ---- vine rows in blocks, each block with its own row direction
  const posts: THREE.Matrix4[] = [], leaves: THREE.Matrix4[] = [], grapes: THREE.Matrix4[] = [];
  const soil: THREE.BufferGeometry[] = [];
  const soilMat = mat(0x9a7048);
  const step = byQuality(q, [1.8, 1.4, 1.15]);
  for (let bx = x0 + 6; bx < x1 - 10; bx += 19) for (let bz = z0 + 6; bz < z1 - 10; bz += 19) {
    if (Math.hypot(bx + 8 - WINERY[0], bz + 8 - WINERY[1]) < 16) continue;
    const ang = r() < 0.5 ? 0 : Math.PI / 2 + (r() - 0.5) * 0.3;
    const c = Math.cos(ang), s = Math.sin(ang);
    for (let row = 0; row < 7; row++) {
    let run: number | null = null, last = 0;
    // tilled soil under each unbroken run of vines (tracks and banks stay grass)
    const closeRun = () => {
      if (run === null) return;
      const lx = row * 2.4 - 7.2, mid = (run + last) / 2, len = last - run + step;
      soil.push(drapedRect(bx + 8 + lx * c + mid * s, bz + 8 - lx * s + mid * c, 1.6, len, ang, soilMat, 0.04, 1.5).geometry);
      run = null;
    };
    for (let k = 0; k < 15 / step; k++) {
      const lx = row * 2.4 - 7.2, lz = k * step - 7.5;
      const x = bx + 8 + lx * c + lz * s, z = bz + 8 - lx * s + lz * c;
      if (blockedLand(ctx, x, z, 1.5) || nearTrack(x, z, 2.6)) { closeRun(); continue; }
      if (run === null) run = lz;
      last = lz;
      const y = terrainHeight(x, z);
      if (k % 4 === 0) posts.push(placed(x, y, z));
      leaves.push(placed(x, y + 0.55, z, ang, 0.9 + r() * 0.25, 0.8 + r() * 0.3, 1));
      // bunches hang on both faces of the row, just under the leaves
      for (const side of [-1, 1]) if (r() < 0.45) {
        const o = side * 0.32, along = (r() - 0.5) * 0.8;
        grapes.push(placed(x + o * c + along * s, y + 0.25 + r() * 0.2, z - o * s + along * c, r() * 6, 0.9 + r() * 0.4, 1.3, 0.9 + r() * 0.4));
      }
    }
    closeRun();
    }
  }
  if (soil.length) { const m = new THREE.Mesh(mergeGeometries(soil), soilMat); m.receiveShadow = true; g.add(m); soil.forEach((x) => x.dispose()); }
  const postGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.4, 4); postGeo.translate(0, 0.7, 0);
  // leafy, slightly lumpy clumps that overlap along the row (a hedge of boxes read as bricks)
  const leafGeo = crownGeometry(0.8, 1, 9); leafGeo.scale(0.46, 0.58, 1.05); leafGeo.translate(0, 0.4, 0);
  const grapeGeo = new THREE.IcosahedronGeometry(0.16, 0);
  addAll(g, instanced(postGeo, mat(PAL.woodDark), posts, false), instanced(leafGeo, makeSwayMaterial(0x5f9a35, 0.04), leaves), instanced(grapeGeo, mat(0x5b2a6e), grapes, false));

  // ---- cypresses along the tracks and a few olive trees between the blocks
  const cyp: THREE.Matrix4[] = [], olive: THREE.Matrix4[] = [], trunks: THREE.Matrix4[] = [];
  for (const line of [main, cross]) {
    for (let i = 1; i < line.length; i++) {
      const [ax, az] = line[i - 1], [bx, bz] = line[i];
      const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let d = 2; d < len; d += 6) for (const side of [-1, 1]) {
        const x = ax + (bx - ax) * (d / len) + nx * side * 2.8, z = az + (bz - az) * (d / len) + nz * side * 2.8;
        if (blockedLand(ctx, x, z, 1)) continue;
        cyp.push(placed(x, terrainHeight(x, z), z, 0, 0.9 + r() * 0.3, 0.9 + r() * 0.4));
      }
    }
  }
  for (const [x, z, y] of scatter(ctx, byQuality(q, [12, 20, 30]), 312, { margin: 4, spacing: 7 })) {
    if (nearTrack(x, z, 3) || Math.hypot(x - WINERY[0], z - WINERY[1]) < 10) continue;
    trunks.push(placed(x, y, z, r() * 6));
    olive.push(placed(x, y + 1.4, z, r() * 6, 1.3 + r() * 0.5, 0.9, 1.3 + r() * 0.5));
  }
  const cypGeo = cypressGeometry(0.85, 6.4, 0.3);
  const trunkGeo = trunkGeometry(0.14, 0.24, 1.35, 4, 0.7, 4);
  const oliveGeo = crownGeometry(1.05); oliveGeo.scale(1, 0.75, 1);
  addAll(g, instanced(cypGeo, makeSwayMaterial(0x2c5a35, 0.015), cyp), instanced(trunkGeo, mat(PAL.trunk), trunks), instanced(oliveGeo, makeSwayMaterial(0x8aa25a, 0.03), olive));

  // ---- the vineyard house: stone, terracotta roof, barrels, pergola
  const house = new THREE.Group();
  house.add(box(9, 3.6, 6, 0xd8c7a6, 0, 0, 0), gableRoof(9, 2, 6, 0xb5552f, 0, 3.6, 0));
  house.add(box(4, 2.6, 4, 0xd8c7a6, 6, 0, 1), gableRoof(4, 1.3, 4, 0xb5552f, 6, 2.6, 1));
  windowsAround(house, 9, 6, 1.6);
  windowsAround(house, 4, 4, 1.1, 0.8, 6, 1);
  house.add(panel(1.4, 2.2, PAL.woodDark, 0, 0, 3.02), panel(0.9, 0.9, PAL.glass, -2.8, 1.6, 3.02), panel(0.9, 0.9, PAL.glass, 2.8, 1.6, 3.02));
  for (let i = 0; i < 6; i++) {
    const b = cyl(0.55, 0.55, 1.1, 0x8a5a33, -3.6 + (i % 3) * 1.2, (i < 3 ? 0.55 : 1.6), 4.5, 10);
    b.rotation.z = Math.PI / 2;
    house.add(b);
  }
  for (const [px, pz] of [[-4, 6.5], [0, 6.5], [4, 6.5], [-4, 9], [0, 9], [4, 9]]) house.add(cyl(0.1, 0.1, 2.6, PAL.woodDark, px, 0, pz, 5));
  for (let i = 0; i < 6; i++) house.add(box(9, 0.12, 0.15, PAL.wood, 0, 2.6, 6.2 + i * 0.6));
  // bulbs strung along its edges
  const bulb = mat(PAL.yellow, { emissive: 0x806010 });
  for (let i = 0; i < 6; i++) for (const z of [6.1, 9.5]) { const b = roundSphere(0.1, PAL.yellow, -4 + i * 1.6, 2.5 - (i % 2) * 0.12, z, 6); b.material = bulb; house.add(b); }
  // vine leaves over the pergola, in clumps so the slats show between them
  const vineLeaf = makeSwayMaterial(0x5f9a35, 0.05);
  for (let i = 0; i < 9; i++) {
    const clump = new THREE.Mesh(crownGeometry(0.89, 1, 1 + i % 3), vineLeaf);
    clump.position.set(-3.8 + (i % 5) * 1.9 + (i >= 5 ? 0.95 : 0), 2.85, i >= 5 ? 8.6 : 7);
    const cs = 1.1 + r() * 0.4; clump.scale.set(cs, 0.5, cs); clump.rotation.y = r() * 6;
    house.add(clump);
  }
  for (let i = 0; i < 6; i++) house.add(new THREE.Mesh(grapeGeo, mat(0x5b2a6e)).translateX(-3.5 + i * 1.4).translateY(2.35).translateZ(6.6 + (i % 2) * 1.8));
  house.add(box(2.6, 0.8, 1.2, PAL.wood, 0, 0, 7.8));
  house.position.set(WINERY[0], terrainHeight(WINERY[0], WINERY[1]), WINERY[1]);
  house.rotation.y = Math.PI * 0.75;
  house.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(house);

  // grape baskets beside the rows near the sign
  const baskets: THREE.Matrix4[] = [];
  for (let i = 0; i < 6; i++) { const x = 74 + i * 1.3, z = 66 + (i % 2); baskets.push(placed(x, terrainHeight(x, z), z, r() * 6)); }
  const basketGeo = new THREE.CylinderGeometry(0.4, 0.3, 0.45, 8); basketGeo.translate(0, 0.22, 0);
  addAll(g, instanced(basketGeo, mat(0xb98a4e), baskets));
  return { group: g };
}
