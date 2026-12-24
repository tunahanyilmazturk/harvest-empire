import * as THREE from 'three';
import { crownGeometry, fernGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { globalUniforms, makeSwayMaterial } from '../../shaders';
import { BAY, bayEdge, terrainHeight } from '../terrain';
import { aegeanMill, bodrum } from './landmarks';
import { SITES } from '../terrain';
import { stand, addAll, byQuality, instanced, lantern, placed, rng, scatter, type SceneryBuild, type SceneryContext, windowsAround } from './shared';

const SEA_Y = -0.45;
/** Pier piles and boats, which the sea draws foam around (x, z, radius). Filled when the coast is built. */
export const BAY_OBSTACLES: THREE.Vector3[] = [];

/** A point on the shore line of the bay at angle `a` (0 = +x), `out` ellipse radii beyond it. */
function shore(a: number, out = 0): [number, number] {
  const c = Math.cos(a), s = Math.sin(a);
  let lo = 0.6, hi = 1.6;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (bayEdge(BAY.x + c * BAY.rx * m, BAY.z + s * BAY.rz * m) < 0) lo = m; else hi = m; }
  const k = lo + out;
  return [BAY.x + c * BAY.rx * k, BAY.z + s * BAY.rz * k];
}

/**
 * Bodrum (v0.16): a sandy beach round the bay (its water is part of
 * the world, see `wild.ts`), a lighthouse on the northern headland, a pier
 * with fishing boats bobbing beside it, parasols and sun loungers, a fish
 * restaurant, pines, and gulls circling over the water.
 */
export function buildCoast(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(1201);

  // ---- lighthouse on the headland north of the beach
  const [lx, lz] = shore(Math.PI * 0.62, 0.32);
  const lh = new THREE.Group();
  for (let i = 0; i < 5; i++) lh.add(cyl(1.5 - i * 0.12, 1.6 - i * 0.12, 2, i % 2 ? PAL.red : PAL.white, 0, i * 2, 0, 14));
  lh.add(cyl(1.3, 1.3, 0.3, PAL.stoneDark, 0, 10, 0, 14), cyl(0.85, 0.85, 1.4, PAL.glass, 0, 10.3, 0, 12), cone(1.1, 1.1, PAL.red, 0, 11.7, 0, 12));
  lh.add(box(3.4, 2.2, 2.6, PAL.white, 2.6, 0, 0), gableRoof(3.4, 1, 2.6, PAL.red, 2.6, 2.2, 0));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff2b8 });
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lampMat);
  lamp.position.set(0, 10.9, 0);
  const beam = new THREE.Mesh(new THREE.ConeGeometry(2.4, 18, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2b8, transparent: true, opacity: 0.0, depthWrite: false, side: THREE.DoubleSide }));
  beam.geometry.translate(0, -9, 0);
  beam.rotation.z = Math.PI / 2;
  const beamPivot = new THREE.Group();
  beamPivot.position.set(0, 11, 0);
  beamPivot.add(beam);
  beam.raycast = () => {};
  lh.add(lamp, beamPivot);
  lh.position.set(lx, terrainHeight(lx, lz), lz);
  lh.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== beam && o !== lamp) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(lh);

  // ---- the white houses of Bodrum and their windmill
  stand(g, bodrum(), SITES.bodrum.x, SITES.bodrum.z, Math.PI / 4);
  const mill = aegeanMill(); stand(g, mill.group, SITES.bodrum.x - 5.6, SITES.bodrum.z + 8.6, Math.PI / 4);

  // ---- pier from the western beach into the bay, boats beside it
  const [px, pz] = shore(Math.PI, 0.02);
  const pier = new THREE.Group();
  const len = 16;
  pier.add(box(2.2, 0.25, len, PAL.wood, 0, 0.55, len / 2));
  for (let i = 0; i <= 8; i++) for (const s of [-0.95, 0.95]) pier.add(cyl(0.12, 0.12, 2.6, PAL.woodDark, s, -2, i * (len / 8), 6));
  for (let i = 0; i < 5; i++) pier.add(lantern(i % 2 ? 0.95 : -0.95, 0.8, 1.5 + i * 3.4));
  pier.position.set(px, 0, pz);
  pier.rotation.y = Math.PI / 2; // local +z points into the bay (+x)
  pier.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(pier);
  const boats: { g: THREE.Group; phase: number; base: THREE.Vector3 }[] = [];
  const hulls = [0x2f6db0, 0xe2574c, 0xf2e4c4];
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Group();
    b.add(box(1.6, 0.7, 4.2, hulls[i], 0, 0, 0), box(1.3, 0.1, 3.8, PAL.wood, 0, 0.62, 0), box(1, 0.9, 1.2, PAL.white, 0, 0.7, -0.6));
    b.add(cyl(0.05, 0.05, 2.8, PAL.woodDark, 0, 0.7, 0.8, 5));
    b.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    const base = new THREE.Vector3(px + 5 + i * 4.5, SEA_Y, pz + (i % 2 ? 2.6 : -2.6));
    b.position.copy(base);
    b.rotation.y = Math.PI / 2 + (r() - 0.5) * 0.3;
    g.add(b);
    boats.push({ g: b, phase: r() * 6, base });
  }

  BAY_OBSTACLES.length = 0;
  for (const b of boats) BAY_OBSTACLES.push(new THREE.Vector3(b.base.x, b.base.z, 1.1));
  for (let i = 3; i <= 7; i++) for (const s of [-0.95, 0.95]) BAY_OBSTACLES.push(new THREE.Vector3(px + i * (len / 8), pz - s, 0.16));

  // ---- beach: parasols and loungers along the sand, a fish restaurant behind
  const poles: THREE.Matrix4[] = [], shades: THREE.Matrix4[] = [], loungers: THREE.Matrix4[] = [], shadeColors: number[] = [];
  for (let i = 0; i < byQuality(q, [7, 10, 14]); i++) {
    const a = Math.PI * (1.08 + (i / 14) * 0.4);
    const [x, z] = shore(a, 0.12 + r() * 0.06);
    if (z < ctx.region.rect[1] + 3) continue; // the beach ends where the mountains begin
    const y = terrainHeight(x, z);
    poles.push(placed(x, y, z));
    shades.push(placed(x, y + 2.1, z, r() * 6));
    shadeColors.push(i % 3);
    loungers.push(placed(x + 1.2, y, z + 0.4, a + Math.PI / 2));
  }
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 5); poleGeo.translate(0, 1.1, 0);
  const shadeGeo = new THREE.ConeGeometry(1.3, 0.55, 8); shadeGeo.translate(0, 0.27, 0);
  const loungerGeo = new THREE.BoxGeometry(0.7, 0.3, 1.8); loungerGeo.translate(0, 0.3, 0);
  for (const [k, color] of [[0, 0xe2574c], [1, 0xf5c23e], [2, 0x4f9fd8]] as const) addAll(g, instanced(shadeGeo, mat(color), shades.filter((_, i) => shadeColors[i] === k)));
  addAll(g, instanced(poleGeo, mat(PAL.white), poles, false), instanced(loungerGeo, mat(0xf2e4c4), loungers));
  const [rx, rz] = shore(Math.PI * 1.32, 0.38);
  const resto = new THREE.Group();
  resto.add(box(6, 2.8, 4.5, PAL.white, 0, 0, 0), gableRoof(6, 1.3, 4.5, 0x2f6db0, 0, 2.8, 0), panel(1.2, 2, 0x2f6db0, 0, 0, 2.27), panel(1.3, 0.9, PAL.glass, -1.9, 1.3, 2.27), panel(1.3, 0.9, PAL.glass, 1.9, 1.3, 2.27));
  windowsAround(resto, 6, 4.5, 1.3, 1.1);
  windowsAround(lh, 3.4, 2.6, 0.9, 0.7, 2.6, 0);
  for (let i = 0; i < 3; i++) resto.add(cyl(0.6, 0.6, 0.08, PAL.wood, -2 + i * 2, 0.8, 4, 10), cyl(0.06, 0.06, 0.8, PAL.woodDark, -2 + i * 2, 0, 4, 5));
  resto.position.set(rx, terrainHeight(rx, rz), rz);
  resto.rotation.y = Math.atan2(BAY.x - rx, BAY.z - rz);
  resto.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(resto);

  // ---- maritime pines and dune grass on the land
  const trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], grass: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [70, 120, 180]), 1202, { margin: 2, accept: (xx, zz) => bayEdge(xx, zz) > 0.32 })) {
    if (bayEdge(x, z) < 0.6 || r() < 0.4) { grass.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.5)); continue; }
    const tall = 1 + r() * 0.45, wide = 1.5 + r() * 0.5;
    trunks.push(placed(x, y, z, r() * 6, 1, tall));
    crowns.push(placed(x, y + 4.15 * tall, z, r() * 6, wide, 0.95, wide));
  }
  const trunkGeo = trunkGeometry(0.13, 0.22, 3.6, 5, 1.15, 3);
  const crownGeo = crownGeometry(1.3); crownGeo.scale(1, 0.55, 1);
  const grassGeo = fernGeometry(0.42, 0.75, 6);
  addAll(g, instanced(trunkGeo, mat(PAL.trunk), trunks), instanced(crownGeo, makeSwayMaterial(0x3f7a3c, 0.03), crowns), instanced(grassGeo, makeSwayMaterial(0xb9b86a, 0.07), grass, false));

  // ---- gulls circling over the bay
  const gullGeo = new THREE.BufferGeometry();
  gullGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.6, 0.15, 0, 0, 0, 0.1, 0, 0, -0.1, 0.6, 0.15, 0, 0, 0, 0.1, 0, 0, -0.1], 3));
  gullGeo.computeVertexNormals();
  const gulls = Array.from({ length: byQuality(q, [3, 5, 7]) }, (_, i) => {
    const m = new THREE.Mesh(gullGeo, mat(PAL.white, { side: THREE.DoubleSide }));
    m.raycast = () => {};
    g.add(m);
    return { m, phase: i * 1.7, rad: 8 + (i % 3) * 5, y: 9 + (i % 4) * 2 };
  });

  return {
    group: g,
    update(t) {
      mill.sails.rotation.z = t * 0.5;
      for (const b of boats) {
        b.g.position.y = b.base.y + 0.12 + Math.sin(t * 1.3 + b.phase) * 0.12;
        b.g.rotation.z = Math.sin(t * 1.1 + b.phase) * 0.05;
      }
      for (const gu of gulls) {
        const a = t * 0.35 + gu.phase;
        gu.m.position.set(BAY.x - 6 + Math.cos(a) * gu.rad, gu.y + Math.sin(t * 1.4 + gu.phase) * 0.5, BAY.z + Math.sin(a) * gu.rad);
        gu.m.rotation.y = -a;
        gu.m.scale.y = 1 + Math.sin(t * 7 + gu.phase) * 0.6;
      }
      // the lighthouse sweeps at night (beam and lamp follow the light level)
      const l = globalUniforms.uLight.value;
      const night = THREE.MathUtils.clamp(1.6 - (l.r + l.g + l.b) / 3 * 1.8, 0, 1);
      beamPivot.rotation.y = t * 0.8;
      (beam.material as THREE.MeshBasicMaterial).opacity = night * 0.22;
      lampMat.color.setRGB(0.55 + night * 0.45, 0.5 + night * 0.45, 0.35 + night * 0.37);
    },
  };
}

