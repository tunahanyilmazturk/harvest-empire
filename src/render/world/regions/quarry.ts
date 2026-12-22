import * as THREE from 'three';
import { crownGeometry, pineGeometry } from '../../foliage';
import { box, cyl, gableRoof, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { QUARRY_PIT, terrainHeight } from '../terrain';
import { addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext, windowsAround } from './shared';

const MARBLE = 0xece8df, MARBLE_VEIN = 0xd6d0c4;

/**
 * Mermer Ocağı (v0.16): a stepped white pit cut into the hills, stacks of
 * cut marble blocks on its rim, a timber derrick crane that slowly swings
 * its boom, a stone shed, rubble heaps and pines on the hills around.
 */
export function buildQuarry(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(1301);
  const P = QUARRY_PIT;
  const free = (x: number, z: number, m = 3) => !blockedLand(ctx, x, z, m);

  // ---- marble blocks: on the pit benches and stacked by the rim
  const blocks: THREE.Matrix4[] = [], veins: THREE.Matrix4[] = [];
  const block = (x: number, y: number, z: number, rot: number, s: number) => {
    blocks.push(placed(x, y, z, rot, 1.4 * s, 0.9 * s, 1 * s));
    if (r() < 0.5) veins.push(placed(x, y + 0.9 * s - 0.02, z, rot, 1.42 * s, 0.05, 0.4 * s));
  };
  for (let i = 0; i < byQuality(q, [14, 22, 30]); i++) {
    const a = r() * Math.PI * 2, d = 4 + r() * (P.r - 6);
    const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    block(x, terrainHeight(x, z) - 0.05, z, r() * 6, 0.7 + r() * 0.5);
  }
  // stacks along the rim, on the road side
  for (let s = 0; s < 4; s++) {
    const a = Math.PI * (0.3 + s * 0.12), d = P.r + 4;
    const x = P.x + Math.cos(a) * d, z = P.z + Math.sin(a) * d;
    if (!free(x, z)) continue;
    const y = terrainHeight(x, z), rot = a + Math.PI / 2;
    for (let lvl = 0; lvl < 3; lvl++) for (let k = 0; k < 3 - lvl; k++) {
      const off = (k - (2 - lvl) / 2) * 1.5;
      block(x + Math.cos(rot) * off, y + lvl * 0.9, z - Math.sin(rot) * off, rot, 1);
    }
  }
  const blockGeo = new THREE.BoxGeometry(1, 1, 1); blockGeo.translate(0, 0.5, 0);
  addAll(g, instanced(blockGeo, mat(MARBLE), blocks), instanced(blockGeo, mat(MARBLE_VEIN), veins, false));

  // ---- the derrick crane on the north rim: mast, guy lines, a swinging boom
  const ca = Math.PI * 1.15;
  const cx = P.x + Math.cos(ca) * (P.r + 2), cz = P.z + Math.sin(ca) * (P.r + 2);
  const crane = new THREE.Group();
  crane.add(box(2.6, 0.6, 2.6, PAL.stoneDark, 0, 0, 0), cyl(0.22, 0.3, 11, PAL.woodDark, 0, 0.6, 0, 8));
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3), len = 7;
    const leg = cyl(0.06, 0.06, Math.hypot(len, 11), PAL.black, 0, 0, 0, 4);
    leg.geometry = leg.geometry.clone(); leg.geometry.translate(0, Math.hypot(len, 11) / 2, 0);
    leg.position.set(Math.cos(a) * len, 0.2, Math.sin(a) * len);
    leg.lookAt(0, 11.6, 0); leg.rotateX(Math.PI / 2);
    crane.add(leg);
  }
  const boom = new THREE.Group();
  boom.position.y = 1.8;
  const arm = cyl(0.14, 0.2, 13, PAL.wood, 0, 0, 0, 6);
  arm.rotation.z = -Math.PI / 2 + 0.45; arm.position.set(0, 0, 0);
  arm.geometry = arm.geometry.clone(); arm.geometry.translate(0, 6.5, 0);
  boom.add(arm);
  const tip = new THREE.Vector3(Math.cos(0.45) * 13, Math.sin(0.45) * 13, 0);
  const rope = cyl(0.03, 0.03, 5, PAL.black, tip.x, tip.y - 5, 0, 4);
  const load = box(1.6, 1, 1.1, MARBLE, tip.x, tip.y - 6, 0);
  boom.add(rope, load, box(1.2, 1.2, 1.2, PAL.metalDark, -0.6, 0, 0));
  crane.add(boom);
  crane.position.set(cx, terrainHeight(cx, cz), cz);
  crane.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.add(crane);

  // ---- stone shed with a tile roof and a block saw out front, near the road
  let shed: [number, number] = [P.x + 6, P.z + P.r + 14];
  for (let tries = 0; tries < 12 && !free(shed[0], shed[1], 5); tries++) shed = [shed[0] + 3, shed[1] - 2];
  const sh = new THREE.Group();
  sh.add(box(7, 3, 4.5, 0xd8d2c4, 0, 0, 0), gableRoof(7, 1.4, 4.5, PAL.roofOrange, 0, 3, 0), panel(2.2, 2.2, PAL.woodDark, -1.6, 0, 2.27), panel(1, 0.8, PAL.glass, 1.8, 1.4, 2.27));
  windowsAround(sh, 7, 4.5, 1.4);
  sh.add(box(3, 0.9, 1.6, PAL.metalDark, 1, 0, 4.3), cyl(0.8, 0.8, 0.08, PAL.metal, 1, 0.9, 4.3, 16), box(1.4, 0.8, 1, MARBLE, 2.2, 0.9, 4.3));
  sh.position.set(shed[0], terrainHeight(shed[0], shed[1]), shed[1]);
  sh.rotation.y = Math.PI;
  sh.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(sh);

  // ---- rubble, scrub and pines on the hills (none inside the pit)
  const rubble: THREE.Matrix4[] = [], trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], scrub: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [90, 150, 230]), 1302, { margin: 2, spacing: 1.4 })) {
    const d = Math.hypot(x - P.x, z - P.z);
    if (d < P.r + 3 || Math.hypot(x - cx, z - cz) < 8 || Math.hypot(x - shed[0], z - shed[1]) < 7) continue;
    if (d < P.r + 12 && r() < 0.6) { rubble.push(placed(x, y - 0.15, z, r() * 6, 0.4 + r() * 0.6)); continue; }
    if (r() < 0.35) { scrub.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.5)); continue; }
    const s = 0.8 + r() * 0.6;
    trunks.push(placed(x, y, z, 0, s));
    crowns.push(placed(x, y, z, r() * 6, s, s * (0.9 + r() * 0.3)));
  }
  const rubbleGeo = new THREE.DodecahedronGeometry(0.7, 0); rubbleGeo.translate(0, 0.3, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.6, 5); trunkGeo.translate(0, 0.8, 0);
  const crownGeo = pineGeometry(1.4, 4.3, 1.1);
  const scrubGeo = crownGeometry(0.65); scrubGeo.translate(0, 0.35, 0);
  addAll(g, instanced(rubbleGeo, mat(0xdcd6ca), rubble), instanced(trunkGeo, mat(PAL.trunk), trunks, false), instanced(crownGeo, makeSwayMaterial(0x3b6b45, 0.02), crowns), instanced(scrubGeo, makeSwayMaterial(0x7d8f4f, 0.05), scrub, false));

  return {
    group: g,
    update(t) {
      // the boom swings out over the pit and back, the load hangs just off plumb
      boom.rotation.y = -ca + Math.PI + Math.sin(t * 0.18) * 0.9;
      load.rotation.y = Math.sin(t * 0.7) * 0.2;
    },
  };
}
