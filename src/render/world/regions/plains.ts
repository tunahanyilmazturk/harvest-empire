import * as THREE from 'three';
import { crownGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, group, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { mevlana } from './landmarks';
import { SITES } from '../terrain';
import { stand, addAll, blockedLand, byQuality, drapedRect, drapedStrip, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

type Crop = 'wheat' | 'sunflower' | 'green' | 'plough' | 'stubble';
const CROPS: Crop[] = ['wheat', 'sunflower', 'wheat', 'plough', 'green', 'stubble', 'wheat', 'green', 'sunflower', 'plough', 'stubble', 'wheat'];
const SOIL: Record<Crop, number> = { wheat: 0xc9a54a, sunflower: 0x7a6a34, green: 0x6f8f3a, plough: 0x7a5232, stubble: 0xd8c27a };

/** Stage 4 wind turbines stand on these spots (see World.buildStageDecor): keep them clear. */
const TURBINES: [number, number][] = [[83.6, -3.8], [72.4, -36.3]];
const WINDMILL: [number, number] = [97, -16];
const FARMSTEAD: [number, number] = [111, 27];

/**
 * Konya Ovası: a patchwork of fields (wheat, sunflowers, green crops,
 * fresh furrows, stubble with hay bales), hedgerows, farm tracks, an old
 * stone windmill and a farmstead.
 */
export function buildPlains(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(31);
  const [x0, z0, x1, z1] = ctx.region.rect;

  // ---- fields on a loose grid, with tracks between them
  const tufts: THREE.Matrix4[] = [], stems: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], greens: THREE.Matrix4[] = [], ridges: THREE.Matrix4[] = [], bales: THREE.Matrix4[] = [], hedges: THREE.Matrix4[] = [];
  const density = byQuality(q, [0.45, 0.75, 1]);
  let k = 0;
  const fw = 15, fd = 19, gap = 3.2;
  for (let fx = x0 + 6; fx + fw < x1 - 3; fx += fw + gap) {
    for (let fz = z0 + 5; fz + fd < z1 - 3; fz += fd + gap) {
      const cx = fx + fw / 2, cz = fz + fd / 2;
      k++;
      if (Math.hypot(cx - WINDMILL[0], cz - WINDMILL[1]) < 13) continue;
      if (Math.hypot(cx - FARMSTEAD[0], cz - FARMSTEAD[1]) < 15) continue;
      if (TURBINES.some(([tx, tz]) => Math.abs(cx - tx) < fw / 2 + 3 && Math.abs(cz - tz) < fd / 2 + 3)) continue;
      if (blockedLand(ctx, cx, cz, fd / 2)) continue;
      const crop = CROPS[(k * 7) % CROPS.length];
      const rot = (r() - 0.5) * 0.08;
      g.add(drapedRect(cx, cz, fw, fd, rot, mat(SOIL[crop], { flat: false }), 0.04));
      const c = Math.cos(rot), s = Math.sin(rot);
      const at = (lx: number, lz: number): [number, number] => [cx + lx * c + lz * s, cz - lx * s + lz * c];
      if (crop === 'wheat' || crop === 'green') {
        const step = crop === 'wheat' ? 1.15 : 1.4;
        for (let lx = -fw / 2 + 0.6; lx < fw / 2; lx += step) for (let lz = -fd / 2 + 0.6; lz < fd / 2; lz += step * 0.8) {
          if (r() > density) continue;
          const [x, z] = at(lx + (r() - 0.5) * 0.3, lz);
          const sc = 0.8 + r() * 0.4;
          (crop === 'wheat' ? tufts : greens).push(placed(x, terrainHeight(x, z), z, r() * 6, sc, sc * (0.9 + r() * 0.3), sc));
        }
      } else if (crop === 'sunflower') {
        for (let lx = -fw / 2 + 0.8; lx < fw / 2; lx += 1.6) for (let lz = -fd / 2 + 0.8; lz < fd / 2; lz += 1.3) {
          if (r() > density) continue;
          const [x, z] = at(lx, lz);
          const y = terrainHeight(x, z), h = 0.9 + r() * 0.4;
          stems.push(placed(x, y, z, 0, 1, h, 1));
          heads.push(placed(x, y + 1.55 * h, z, -Math.PI / 2 + 0.4, 1, 1, 1, Math.PI / 2 - 0.35));
        }
      } else if (crop === 'plough') {
        for (let lx = -fw / 2 + 0.6; lx < fw / 2; lx += 1) {
          for (let lz = -fd / 2 + 2; lz < fd / 2 - 1; lz += 4) {
            const [x, z] = at(lx, lz);
            ridges.push(placed(x, terrainHeight(x, z), z, rot, 1, 1, 1));
          }
        }
      } else {
        const n = 5 + Math.floor(r() * 6);
        for (let i = 0; i < n; i++) {
          const [x, z] = at((r() - 0.5) * (fw - 3), (r() - 0.5) * (fd - 3));
          bales.push(placed(x, terrainHeight(x, z), z, r() * 6));
        }
      }
      // hedgerow along one long side
      if (r() < 0.6) {
        const side = r() < 0.5 ? -1 : 1;
        for (let lz = -fd / 2; lz <= fd / 2; lz += 1.4) {
          const [x, z] = at(side * (fw / 2 + gap / 2), lz);
          if (blockedLand(ctx, x, z, 0.8)) continue;
          const sc = 0.7 + r() * 0.5;
          hedges.push(placed(x, terrainHeight(x, z), z, r() * 6, sc, sc * 0.9, sc));
        }
      }
    }
  }
  const tuftGeo = new THREE.ConeGeometry(0.28, 0.95, 5); tuftGeo.translate(0, 0.47, 0);
  const greenGeo = new THREE.IcosahedronGeometry(0.42, 0); greenGeo.translate(0, 0.35, 0);
  const stemGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.5, 4); stemGeo.translate(0, 0.75, 0);
  const headGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 9);
  const ridgeGeo = new THREE.BoxGeometry(0.42, 0.22, 3.6); ridgeGeo.translate(0, 0.08, 0);
  const baleGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10); baleGeo.rotateZ(Math.PI / 2); baleGeo.translate(0, 0.55, 0);
  const hedgeGeo = crownGeometry(0.8); hedgeGeo.translate(0, 0.5, 0);
  addAll(g,
    instanced(tuftGeo, makeSwayMaterial(0xe0bd52, 0.06), tufts, false),
    instanced(greenGeo, makeSwayMaterial(0x6fae3c, 0.03), greens, false),
    instanced(stemGeo, mat(0x5f8f34), stems, false),
    instanced(headGeo, mat(PAL.yellow), heads),
    instanced(ridgeGeo, mat(PAL.soilWet), ridges, false),
    instanced(baleGeo, mat(0xe6cc78), bales),
    instanced(hedgeGeo, makeSwayMaterial(PAL.leafDark, 0.03), hedges),
  );

  // ---- farm tracks: off the paved lanes to the farmstead and the windmill
  const track = mat(PAL.dirt, { flat: false });
  g.add(drapedStrip([[99.5, 27.4], [103, 26.4], [FARMSTEAD[0] - 6.4, FARMSTEAD[1] - 0.8]], 2.2, track, 0.07));
  g.add(drapedStrip([[90, -12.4], [92.4, -13.6], [WINDMILL[0] - 3, WINDMILL[1] + 1.6]], 1.8, track, 0.07));

  // ---- Mevlana's turquoise dome
  stand(g, mevlana(), SITES.mevlana.x, SITES.mevlana.z, Math.PI / 4);

  // ---- the old stone windmill, sails turning slowly
  const mill = new THREE.Group();
  mill.add(cyl(1.9, 2.6, 8, PAL.stone, 0, 0, 0, 10), cone(2.3, 2.4, PAL.redDark, 0, 8, 0, 10));
  mill.add(panel(1, 1.8, PAL.woodDark, 0, 0, 2.55), panel(0.6, 0.7, PAL.glass, 0, 4.4, 2.2));
  const sails = new THREE.Group();
  sails.position.set(0, 7.6, 2.4);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.add(box(0.18, 6.2, 0.12, PAL.woodDark, 0, 0, 0), box(1.1, 5, 0.06, 0xf0e6d0, 0.62, 0.9, 0.02));
    arm.rotation.z = (i * Math.PI) / 2;
    sails.add(arm);
  }
  sails.add(roundSphere(0.3, PAL.woodDark, 0, 0, 0.1, 8));
  mill.add(sails);
  mill.position.set(WINDMILL[0], terrainHeight(WINDMILL[0], WINDMILL[1]), WINDMILL[1]);
  mill.rotation.y = -Math.PI / 2 + 0.5; // sails face the valley
  mill.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(mill);

  // ---- farmstead: house, red barn, a small silo and a fenced paddock
  const farm = new THREE.Group();
  farm.add(box(6, 3.2, 4.4, PAL.cream, -4, 0, 3), gableRoof(6, 2, 4.4, PAL.roofOrange, -4, 3.2, 3));
  farm.add(panel(1, 1.8, PAL.woodDark, -4, 0, 5.22), panel(0.8, 0.8, PAL.glass, -5.8, 1.5, 5.22), panel(0.8, 0.8, PAL.glass, -2.2, 1.5, 5.22));
  farm.add(box(0.5, 1.4, 0.5, PAL.redDark, -2.5, 4.3, 2));
  farm.add(box(7, 4.2, 6, PAL.red, 4, 0, -2), gableRoof(7, 2.6, 6, PAL.roofGray, 4, 4.2, -2));
  farm.add(panel(2.6, 3, PAL.white, 4, 0, 1.02), panel(2.2, 2.6, PAL.redDark, 4, 0.1, 1.04));
  farm.add(cyl(1.4, 1.4, 7, PAL.metal, 9.5, 0, -4, 12), cone(1.6, 1.2, PAL.metalDark, 9.5, 7, -4, 12));
  for (let i = 4; i <= 8; i++) { // the lane to the coast passes its near end
    farm.add(box(0.14, 1.1, 0.14, PAL.woodDark, -9 + i * 1.6, 0, -6));
    if (i < 8) farm.add(box(1.6, 0.1, 0.08, PAL.wood, -8.2 + i * 1.6, 0.8, -6));
  }
  farm.position.set(FARMSTEAD[0], terrainHeight(FARMSTEAD[0], FARMSTEAD[1]), FARMSTEAD[1]);
  farm.rotation.y = Math.PI / 2 + 0.15;
  farm.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(farm);

  // ---- a scarecrow and a few shade trees along the tracks
  const crow = group(cyl(0.06, 0.06, 2.2, PAL.woodDark, 0, 0, 0, 5), box(1.6, 0.08, 0.08, PAL.woodDark, 0, 1.6, 0), box(0.7, 0.9, 0.35, PAL.denim, 0, 1.05, 0), roundSphere(0.24, 0xe9d7a8, 0, 1.75, 0, 8), cone(0.36, 0.35, 0xc79a3e, 0, 1.92, 0, 8));
  crow.position.set(80, terrainHeight(80, 30), 30);
  g.add(crow);
  const trees = scatter(ctx, byQuality(q, [25, 45, 70]), 77, { spacing: 6, accept: (x, z) => Math.hypot(x - WINDMILL[0], z - WINDMILL[1]) > 8 && Math.hypot(x - FARMSTEAD[0], z - FARMSTEAD[1]) > 13 && !TURBINES.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 5) && isFieldGap(x, z, x0, z0, fw, fd, gap) });
  const trunk = trunkGeometry(0.17, 0.27, 1.9, 3, 0.75);
  const crown = crownGeometry(1.75); crown.translate(0, 2.7, 0);
  const tm = trees.map(([x, z, y]) => { const s = 0.8 + r() * 0.6; return placed(x, y, z, r() * 6, s); });
  addAll(g, instanced(trunk, mat(PAL.trunk), tm), instanced(crown, makeSwayMaterial(PAL.leafLight, 0.05), tm));

  return {
    group: g,
    update(_t, dt) { sails.rotation.z -= dt * 0.5; },
  };
}

/** True on the tracks between fields (where hedges and trees may grow). */
function isFieldGap(x: number, z: number, x0: number, z0: number, fw: number, fd: number, gap: number): boolean {
  const ux = (x - (x0 + 6)) % (fw + gap), uz = (z - (z0 + 5)) % (fd + gap);
  return ux > fw - 0.5 || uz > fd - 0.5 || ux < 0 || uz < 0;
}
