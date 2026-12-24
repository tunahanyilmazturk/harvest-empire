import * as THREE from 'three';
import { mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { SITES, terrainHeight } from '../terrain';
import { nemrut } from './landmarks';
import { addAll, byQuality, instanced, lantern, placed, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Nemrut Dağı (v0.63; the stepped mesas are from v0.16): a gravel tumulus on
 * the summit, a row of enthroned gods and their great stone heads, over a
 * dry land of rust-coloured rock.
 */
export function buildCanyon(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(523);

  // ---- the tumulus on the summit; gods of stone sit before it and their heads look at the sunrise
  const { x: nx, z: nz } = SITES.nemrut, { tumulus, heads } = nemrut();
  stand(g, tumulus, nx - 4.8, nz - 4.8, 0, -0.3);
  stand(g, heads, nx + 5, nz + 5, Math.PI / 4);
  // broken blocks round the terrace, and torches for those who come before dawn
  const blocks: THREE.Matrix4[] = [];
  for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = 14.5 + r() * 3.6, x = nx + Math.cos(a) * d, z = nz + Math.sin(a) * d; if (ctx.roadClearance(x, z) > 2) blocks.push(placed(x, terrainHeight(x, z), z, r() * 6, 0.7 + r(), 0.5 + r() * 0.6, 0.6 + r() * 0.5)); }
  const block = new THREE.BoxGeometry(1, 1, 1); block.translate(0, 0.4, 0);
  addAll(g, instanced(block, mat(0xcfc3a8), blocks));
  for (const [dx, dz] of [[15, 1], [1, 15]]) g.add(lantern(nx + dx, terrainHeight(nx + dx, nz + dz), nz + dz));

  // ---- loose boulders and dry shrubs
  const rocks: THREE.Matrix4[] = [], shrubs: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [60, 110, 170]), 525, { margin: 2 })) {
    if (r() < 0.4) rocks.push(placed(x, y - 0.1, z, r() * 6, 0.5 + r() * 1.3, 0.4 + r() * 0.7, 0.5 + r()));
    else shrubs.push(placed(x, y, z, r() * 6, 0.5 + r() * 0.5));
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0); rockGeo.translate(0, 0.3, 0);
  const shrubGeo = new THREE.IcosahedronGeometry(0.6, 0); shrubGeo.scale(1, 0.6, 1); shrubGeo.translate(0, 0.3, 0);
  addAll(g, instanced(rockGeo, mat(0xc98a5a), rocks), instanced(shrubGeo, makeSwayMaterial(0x8d9a52, 0.05), shrubs, false));

  return { group: g };
}
