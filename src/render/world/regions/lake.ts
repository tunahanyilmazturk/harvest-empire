import * as THREE from 'three';
import { pineGeometry, trunkGeometry, willowGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, stillWater } from '../../water';
import { WATER_Y } from '../river';
import { RIVER_HALF, riverX } from '../roads';
import { LAKE, lakeEdge, terrainHeight } from '../terrain';
import { akdamar } from './landmarks';
import { SITES } from '../terrain';
import { addAll, byQuality, drapedRect, instanced, lantern, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/** West shore: the jetty, boathouse and rowing boats. North-west: the beach. */
const JETTY: [number, number] = [LAKE.x - 6, LAKE.z - LAKE.rz - 1];
const BEACH: [number, number] = [LAKE.x - LAKE.rx - 3, LAKE.z + 4];

/**
 * Van Gölü: a clear lake joined to the river, with reeds and lily pads,
 * a sandy beach with parasols, a wooden jetty with a boathouse, rowing
 * boats bobbing and a little sailboat circling, willows round the shore.
 */
export function buildLake(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(71);

  // ---- water; at the river mouth it fades into the river. Boats and jetty piles wear foam.
  const sailObs = new THREE.Vector3(0, 0, 0.8);
  const obstacles = [sailObs, new THREE.Vector3(SITES.akdamar.x, SITES.akdamar.z, 5.6)];
  for (let i = 0; i < 2; i++) obstacles.push(new THREE.Vector3(JETTY[0] + (i ? 1.8 : -1.8), JETTY[1] + 4 + i * 2.5, 0.75));
  for (let i = 1; i <= 4; i++) for (const s of [-0.8, 0.8]) obstacles.push(new THREE.Vector3(JETTY[0] + s, JETTY[1] + i * 2.25, 0.14));
  const water = stillWater(LAKE, WATER_Y + 0.01, {
    tones: WATER_TONES.lake, deep: 9, heightAt: terrainHeight, obstacles,
    opening: (x, z) => 1 - THREE.MathUtils.smoothstep(Math.abs(x - riverX(z)), RIVER_HALF - 1, RIVER_HALF + 0.6),
  });
  water.renderOrder = -2000;
  g.add(water);

  // ---- Akdamar with its church, in the middle of the lake
  const isle = akdamar(); isle.position.set(SITES.akdamar.x, WATER_Y, SITES.akdamar.z); isle.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.add(isle);

  // ---- reeds along the shore, lily pads in the shallows
  const reeds: THREE.Matrix4[] = [], pads: THREE.Matrix4[] = [], flowers: THREE.Matrix4[] = [];
  const n = byQuality(q, [160, 280, 420]);
  for (let i = 0; i < n * 3 && reeds.length < n; i++) {
    const a = r() * Math.PI * 2, k = 0.93 + r() * 0.12;
    const x = LAKE.x + Math.cos(a) * LAKE.rx * k, z = LAKE.z + Math.sin(a) * LAKE.rz * k;
    if (x > LAKE.x + LAKE.rx * 0.75) continue; // the river mouth stays open
    if (Math.hypot(x - JETTY[0], z - JETTY[1]) < 5 || Math.hypot(x - BEACH[0], z - BEACH[1]) < 9) continue;
    const e = lakeEdge(x, z);
    if (e < -0.06 || e > 0.06) continue;
    reeds.push(placed(x, Math.max(WATER_Y, terrainHeight(x, z)), z, r() * 6, 0.7 + r() * 0.5, 0.8 + r() * 0.6, 0.7 + r() * 0.5));
  }
  for (let i = 0; i < byQuality(q, [20, 35, 50]); i++) {
    const a = r() * Math.PI * 2, k = 0.6 + r() * 0.28;
    const x = LAKE.x + Math.cos(a) * LAKE.rx * k, z = LAKE.z + Math.sin(a) * LAKE.rz * k;
    if (x > LAKE.x + LAKE.rx * 0.6) continue;
    pads.push(placed(x, WATER_Y + 0.03, z, r() * 6, 0.6 + r() * 0.6, 1, 0.6 + r() * 0.6));
    if (r() < 0.3) flowers.push(placed(x + 0.15, WATER_Y + 0.05, z, 0, 1));
  }
  const reedGeo = new THREE.ConeGeometry(0.18, 1.6, 4); reedGeo.translate(0, 0.8, 0);
  const padGeo = new THREE.CircleGeometry(0.5, 8, 0.4, Math.PI * 1.8); padGeo.rotateX(-Math.PI / 2);
  const flowerGeo = new THREE.IcosahedronGeometry(0.14, 0);
  addAll(g, instanced(reedGeo, makeSwayMaterial(0x7d9a3a, 0.08), reeds, false), instanced(padGeo, mat(0x4f9a3c), pads, false), instanced(flowerGeo, mat(PAL.pink), flowers, false));

  // ---- beach: sand, parasols, towels
  g.add(drapedRect(BEACH[0], BEACH[1], 9, 16, 0.1, mat(0xecd9a0, { flat: false }), 0.05));
  for (let i = 0; i < 3; i++) {
    const x = BEACH[0] - 1.5 + (i % 2) * 2, z = BEACH[1] - 5 + i * 4.5;
    const y = terrainHeight(x, z);
    const parasol = new THREE.Group();
    parasol.add(cyl(0.05, 0.05, 2.2, PAL.white, 0, 0, 0, 5));
    const top = cone(1.3, 0.55, [PAL.red, PAL.roofBlue, PAL.yellow][i], 0, 2.05, 0, 8);
    parasol.add(top, box(0.9, 0.04, 1.8, [PAL.yellow, PAL.pink, PAL.white][i], 0.9, 0.03, 0.4));
    parasol.position.set(x, y, z);
    parasol.rotation.y = r() * 6;
    g.add(parasol);
  }

  // ---- jetty and boathouse on the south-west shore
  const jy = WATER_Y + 0.55;
  const jetty = new THREE.Group();
  const jl = 9;
  jetty.add(box(1.8, 0.14, jl, PAL.plank, 0, jy, jl / 2));
  for (let i = 0; i <= 4; i++) for (const s of [-0.8, 0.8]) jetty.add(cyl(0.1, 0.1, 1.6, PAL.woodDark, s, jy - 1.4, i * (jl / 4), 6));
  jetty.add(box(4, 0.14, 1.8, PAL.plank, 0, jy, jl + 0.8));
  for (const [x, z] of [[-0.8, 2], [0.8, 5.5], [-1.85, jl + 1.5], [1.85, jl + 1.5]]) jetty.add(lantern(x, jy + 0.14, z));
  jetty.position.set(JETTY[0], 0, JETTY[1]);
  g.add(jetty);
  const bh = new THREE.Group();
  bh.add(box(4.4, 2.6, 5, 0x5d7fa0, 0, 0, 0), gableRoof(4.4, 1.5, 5, PAL.roofGray, 0, 2.6, 0));
  bh.add(panel(2.6, 2, 0x2d3e52, 0, 0, 2.52), panel(0.7, 0.6, PAL.glass, 1.5, 1.6, -2.52));
  const bx = JETTY[0] - 5.5, bz = JETTY[1] - 3;
  bh.position.set(bx, terrainHeight(bx, bz), bz);
  g.add(bh);

  // ---- boats: two rowing boats at the jetty, a sailboat circling the lake
  const boats: { g: THREE.Group; phase: number }[] = [];
  for (let i = 0; i < 2; i++) {
    const b = rowBoat(i ? PAL.red : PAL.white);
    b.position.set(JETTY[0] + (i ? 1.8 : -1.8), WATER_Y + 0.1, JETTY[1] + 4 + i * 2.5);
    g.add(b);
    boats.push({ g: b, phase: i * 1.7 });
  }
  const sail = sailBoat();
  g.add(sail);

  // ---- willows and pines round the shore
  const trees = scatter(ctx, byQuality(q, [40, 70, 110]), 72, { spacing: 4.5, accept: (x, z) => { const e = lakeEdge(x, z); return e > 0.18 && e < 1.4 && Math.hypot(x - BEACH[0], z - BEACH[1]) > 9 && Math.hypot(x - bx, z - bz) > 5; } });
  const willowCrown = willowGeometry(1.9, 3.3);
  const trunk = trunkGeometry(0.17, 0.27, 2, 0), willowTrunk = trunkGeometry(0.2, 0.32, 2.6, 4, 0.9, 5);
  const pine = pineGeometry(1.5, 4.2, 1);
  const wm: THREE.Matrix4[] = [], pm: THREE.Matrix4[] = [];
  for (const [x, z, y] of trees) { const s = 0.8 + r() * 0.6; (lakeEdge(x, z) < 0.6 && r() < 0.7 ? wm : pm).push(placed(x, y, z, r() * 6, s)); }
  addAll(g, instanced(trunk, mat(PAL.trunk), pm), instanced(willowTrunk, mat(PAL.trunk), wm), instanced(willowCrown, makeSwayMaterial(0x86b84a, 0.07), wm), instanced(pine, makeSwayMaterial(0x3d8a4a, 0.03), pm));

  return {
    group: g,
    update(t) {
      for (const b of boats) {
        b.g.position.y = WATER_Y + 0.08 + Math.sin(t * 1.2 + b.phase) * 0.05;
        b.g.rotation.z = Math.sin(t * 0.9 + b.phase) * 0.05;
        b.g.rotation.y = 0.15 + Math.sin(t * 0.2 + b.phase) * 0.08;
      }
      const a = t * 0.035;
      const x = LAKE.x - 2 + Math.cos(a) * LAKE.rx * 0.5, z = LAKE.z + Math.sin(a) * LAKE.rz * 0.5;
      sailObs.set(x, z, 0.8);
      sail.position.set(x, WATER_Y + 0.06 + Math.sin(t * 1.1) * 0.05, z);
      sail.rotation.y = -a; // bow along the circle
      sail.rotation.z = 0.06 + Math.sin(t * 0.8) * 0.03;
    },
  };
}

function rowBoat(color: number): THREE.Group {
  const b = new THREE.Group();
  b.add(box(1.1, 0.4, 2.8, color, 0, 0, 0), box(0.9, 0.06, 2.4, PAL.woodLight, 0, 0.28, 0), box(1.1, 0.08, 0.3, PAL.woodDark, 0, 0.35, 0.3));
  b.add(cone(0.55, 0.6, color, 0, 0.2, 1.65, 4));
  (b.children[3] as THREE.Mesh).rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) { const oar = box(0.06, 0.06, 1.8, PAL.woodDark, s * 0.75, 0.4, 0.2); oar.rotation.y = s * 0.3; b.add(oar); }
  return b;
}

function sailBoat(): THREE.Group {
  const b = new THREE.Group();
  b.add(box(1.4, 0.5, 3.6, PAL.white, 0, 0, 0), box(1.2, 0.08, 3.2, PAL.woodLight, 0, 0.42, 0));
  b.add(cyl(0.06, 0.06, 4.2, PAL.woodDark, 0, 0.45, 0.2, 6));
  const sailGeo = new THREE.BufferGeometry();
  sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0.25, 0, 4.4, 0.25, 0, 0.8, -1.6], 3));
  sailGeo.computeVertexNormals();
  const s = new THREE.Mesh(sailGeo, mat(0xfdf6e3, { side: THREE.DoubleSide }));
  b.add(s);
  const jib = new THREE.Mesh(sailGeo, mat(PAL.red, { side: THREE.DoubleSide }));
  jib.scale.set(1, 0.8, -0.7); jib.position.z = 0.5;
  b.add(jib, roundSphere(0.12, PAL.yellow, 0, 4.7, 0.2, 6));
  b.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return b;
}
