import * as THREE from 'three';
import { birchBark, birchTrunkGeometry, crownGeometry, fernGeometry, trunkGeometry } from '../../foliage';
import { box, cyl } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, fallMaterial, sprayMist, stillWater } from '../../water';
import { FALLS_POOL, fallsU, terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/** Unit vector across the corner, from the inner corner out to the cliff. */
const OUT = new THREE.Vector2(-Math.SQRT1_2, Math.SQRT1_2);

/**
 * Düden Şelalesi (v0.16): a cliff across the corner with a waterfall pouring
 * from the plateau into a round pool, mist rising where it lands, mossy
 * boulders, ferns, broadleaf trees and a wooden viewing deck.
 */
export function buildFalls(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(733);

  // ---- the pool and the falling water
  const foot = new THREE.Vector2(FALLS_POOL.x, FALLS_POOL.z).addScaledVector(OUT, FALLS_POOL.r - 2.5);
  g.add(stillWater({ x: FALLS_POOL.x, z: FALLS_POOL.z, rx: FALLS_POOL.r, rz: FALLS_POOL.r }, -0.45, { tones: WATER_TONES.pool, deep: 4.5, heightAt: terrainHeight, splash: { x: foot.x, z: foot.y }, segments: 64 }));
  // the fall is a sheet draped over the cliff face (u 52 → pool), lifted off
  // the rock and fanning out as it drops, so it reads from any camera angle
  const width = 5.5;
  const fallMat = fallMaterial(true);
  const poolU = fallsU(FALLS_POOL.x, FALLS_POOL.z);
  const across = new THREE.Vector2(OUT.y, -OUT.x);
  const fall = new THREE.Mesh(drapedSheet(poolU + FALLS_POOL.r - 1.5, poolU + 14, width, across), fallMat);
  fall.raycast = () => {};
  fall.renderOrder = 2;
  g.add(fall);
  const lip = new THREE.Vector2(FALLS_POOL.x, FALLS_POOL.z).addScaledVector(OUT, 14);
  // the stream on the plateau feeding it
  const streamPts: THREE.Vector3[] = [];
  for (let d = 0; d <= 26; d += 2) {
    const x = lip.x + OUT.x * d + Math.sin(d * 0.35) * 1.2 * Math.min(1, d / 6), z = lip.y + OUT.y * d + Math.cos(d * 0.3) * 1.2 * Math.min(1, d / 6);
    streamPts.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.12, z));
  }
  const stream = new THREE.Mesh(ribbon(streamPts, 3.4), fallMaterial(false));
  stream.raycast = () => {};
  g.add(stream);

  // ---- spray where it lands
  g.add(sprayMist(foot.x, -0.3, foot.y, 1.7, byQuality(q, [10, 16, 26])));

  // ---- mossy boulders round the pool, ferns, broadleaf trees, birches
  const rocks: THREE.Matrix4[] = [];
  for (let i = 0; i < 22; i++) {
    const a = r() * Math.PI * 2, d = FALLS_POOL.r * (1.05 + r() * 0.5);
    const x = FALLS_POOL.x + Math.cos(a) * d, z = FALLS_POOL.z + Math.sin(a) * d;
    rocks.push(placed(x, terrainHeight(x, z) - 0.2, z, r() * 6, 0.7 + r() * 1.2, 0.5 + r() * 0.8, 0.7 + r()));
  }
  const ferns: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], trunks: THREE.Matrix4[] = [], birch: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [120, 200, 300]), 734, { margin: 2 })) {
    if (Math.hypot(x - FALLS_POOL.x, z - FALLS_POOL.z) < FALLS_POOL.r + 2) continue;
    const u = fallsU(x, z);
    if (u > 44 && u < 52) { if (r() < 0.5) rocks.push(placed(x, y - 0.2, z, r() * 6, 0.8 + r(), 0.6 + r() * 0.8, 0.8 + r())); continue; } // cliff face
    const t = r();
    if (t < 0.45) ferns.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.6));
    else if (t < 0.85) { trunks.push(placed(x, y, z, r() * 6, 1, 1 + r() * 0.4)); crowns.push(placed(x, y + 2.6, z, r() * 6, 1.4 + r() * 0.6)); }
    else birch.push(placed(x, y, z, r() * 6, 0.9 + r() * 0.3));
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.9, 0); rockGeo.translate(0, 0.3, 0);
  const fernGeo = fernGeometry(0.8, 0.6);
  const trunkGeo = trunkGeometry(0.18, 0.28, 2.5, 4, 0.8);
  const crownGeo = crownGeometry(1.6);
  const birchGeo = birchTrunkGeometry(0.15, 4.4);
  const birchTop = crownGeometry(1.05); birchTop.scale(0.9, 1.3, 0.9); birchTop.translate(0, 4.4, 0);
  addAll(g, instanced(rockGeo, mat(0x6f7c62), rocks), instanced(fernGeo, makeSwayMaterial(0x4d8f3e, 0.06), ferns, false),
    instanced(trunkGeo, mat(PAL.trunk), trunks), instanced(crownGeo, makeSwayMaterial(0x3f8a45, 0.03), crowns),
    instanced(birchGeo, birchBark(), birch), instanced(birchTop, makeSwayMaterial(0x8cc25a, 0.04), birch));

  // ---- a wooden viewing deck facing the fall, with a bench
  const deckC = new THREE.Vector2(FALLS_POOL.x, FALLS_POOL.z).addScaledVector(OUT, -FALLS_POOL.r - 3.5);
  const deck = new THREE.Group();
  const dy = terrainHeight(deckC.x, deckC.y);
  deck.add(box(5, 0.2, 3, PAL.wood, 0, 0.5, 0));
  for (const [px, pz] of [[-2.3, -1.3], [2.3, -1.3], [-2.3, 1.3], [2.3, 1.3]]) deck.add(cyl(0.1, 0.1, 1.6, PAL.woodDark, px, -0.5, pz, 5));
  deck.add(box(5, 0.1, 0.1, PAL.woodDark, 0, 1.6, 1.45), box(1.8, 0.12, 0.5, PAL.wood, 0, 0.95, -0.9), box(1.8, 0.5, 0.08, PAL.wood, 0, 1.07, -1.15));
  deck.position.set(deckC.x, dy, deckC.y);
  deck.rotation.y = Math.atan2(OUT.x, OUT.y);
  deck.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(deck);

  return { group: g };
}

/** The falling sheet: a grid over the cliff from u0 (bottom) to u1 (top), widening as it falls. */
function drapedSheet(u0: number, u1: number, width: number, across: THREE.Vector2): THREE.BufferGeometry {
  const poolU = fallsU(FALLS_POOL.x, FALLS_POOL.z);
  const ROWS = 24, COLS = 6;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= ROWS; i++) {
    const v = i / ROWS, u = u0 + (u1 - u0) * v;
    const cx = FALLS_POOL.x + OUT.x * (u - poolU), cz = FALLS_POOL.z + OUT.y * (u - poolU);
    const w = width * (1.25 - 0.3 * v);
    for (let j = 0; j <= COLS; j++) {
      const a = j / COLS - 0.5;
      const x = cx + across.x * a * w, z = cz + across.y * a * w;
      // off the rock by more where the slope is steep, never below the pool surface
      const h = Math.max(-0.35, terrainHeight(x, z) + 0.35 + Math.sin(v * Math.PI) * 0.9);
      pos.push(x, h, z); uv.push(j / COLS, v);
      if (i < ROWS && j < COLS) { const k = i * (COLS + 1) + j; idx.push(k, k + COLS + 1, k + 1, k + 1, k + COLS + 1, k + COLS + 2); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A flat strip along points (for the plateau stream). */
function ribbon(pts: THREE.Vector3[], width: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    for (const s of [-1, 1]) { pos.push(pts[i].x + nx * s * width / 2, pts[i].y, pts[i].z + nz * s * width / 2); uv.push(s * 0.5 + 0.5, i * 0.5); }
    if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}
