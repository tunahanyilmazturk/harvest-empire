import * as THREE from 'three';
import { crownGeometry, cypressGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, byQuality, cottage, drapedStrip, instanced, lantern, placed, plant, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

const HOUSE: [number, number] = [-230, 78];

/** Isparta Lavantaları (v0.60): long purple rows over the hills, beehives and a stone farmhouse with blue shutters. */
export function buildLavender(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(601), [x0, z0, x1, z1] = ctx.region.rect;
  const track: [number, number][] = [[x0 + 6, z0 + 8], [-238, 70], [-224, 88], [-208, 94], [x1 - 6, z1 - 8]];
  g.add(drapedStrip(track, 2.8, mat(0xcdb083), 0.07));
  const line = new THREE.CatmullRomCurve3(track.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(60);
  const clear = (x: number, z: number, d: number) => Math.hypot(x - HOUSE[0], z - HOUSE[1]) > 12 && !line.some((p) => Math.hypot(p.x - x, p.z - z) < d);

  // rows follow the slope of each hill; three shades keep them from reading as one carpet
  const rows: THREE.Matrix4[][] = [[], [], []], step = byQuality(q, [1.7, 1.25, 1.05]);
  for (let row = 0, x = x0 + 5; x < x1 - 4; x += 2.3, row++) for (let z = z0 + 5; z < z1 - 4; z += step) {
    if (Math.floor((z - z0) / 19) % 3 === 2 && x > -220) continue; // meadow between the fields
    const px = x + Math.sin(z * 0.09) * 1.6;
    if (!clear(px, z, 2.6) || ctx.roadClearance(px, z) < 1) continue;
    const band = Math.floor((x - x0) / 21 + (z > 86 ? 1 : 0)) % 3;
    rows[band].push(placed(px, terrainHeight(px, z), z, r() * 6, 0.85 + r() * 0.3, 0.8 + r() * 0.35));
  }
  const clump = crownGeometry(0.72, 0.85, 3); clump.translate(0, 0.42, 0);
  [0x8d63cf, 0xa27be0, 0x7650b8].forEach((c, i) => addAll(g, instanced(clump, makeSwayMaterial(c, 0.05), rows[i], q > 1)));

  const free = (n: number, seed: number, sp: number) => scatter(ctx, n, seed, { margin: 4, spacing: sp, accept: (x, z) => clear(x, z, 3.4) });
  const crown = crownGeometry(1.7); crown.translate(0, 3.2, 0);
  plant(g, r, free(byQuality(q, [6, 9, 12]), 602, 14), { trunk: trunkGeometry(0.18, 0.32, 2.4), crown, crownMat: makeSwayMaterial(0x8fa862, 0.03) });
  const cyp = cypressGeometry(0.85, 6.4, 0.3);
  addAll(g, instanced(cyp, makeSwayMaterial(0x2f6040, 0.015), line.filter((_, i) => i % 5 === 2).map((p, i) => [p.x + (i % 2 ? 2.6 : -2.6), p.z + (i % 2 ? -2.2 : 2.2)]).filter(([x, z]) => ctx.roadClearance(x, z) > 1.2)
    .map(([x, z]) => placed(x, terrainHeight(x, z), z, 0, 0.9 + r() * 0.25))));

  const house = cottage(9, 3.8, 6, 0xe6d9bd, 0xc27a4e, 0x5b86b8);
  for (const s of [-1, 1]) for (const k of [-1, 1]) house.add(box(0.34, 1, 0.08, 0x5b86b8, s * 2.79 + k * 0.62, 1.35, 3.06));
  const barn = cottage(4.6, 2.8, 4.6, 0xdccba6, 0xc27a4e, 0x5b86b8); barn.position.set(7.2, 0, -0.8); house.add(barn);
  // bunches drying on a rack, baskets at the door
  house.add(box(4.4, 0.1, 0.1, PAL.wood, -1.4, 2, 6), box(0.1, 2, 0.1, PAL.wood, -3.5, 0, 6), box(0.1, 2, 0.1, PAL.wood, 0.7, 0, 6));
  for (let i = 0; i < 9; i++) house.add(cyl(0.1, 0.24, 0.7, 0x8d63cf, -3.2 + i * 0.46, 1.3, 6, 6));
  for (let i = 0; i < 3; i++) house.add(cyl(0.45, 0.34, 0.45, 0xb98a4e, 2.2 + i, 0, 4.6, 8), cyl(0.4, 0.4, 0.2, 0xa27be0, 2.2 + i, 0.4, 4.6, 8));
  stand(g, house, HOUSE[0], HOUSE[1], Math.PI / 4);
  g.add(lantern(HOUSE[0] + 6, terrainHeight(HOUSE[0] + 6, HOUSE[1] + 2), HOUSE[1] + 2));

  // hives in a row, and their bees
  const hives: [number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const x = -220 + i * 1.9, z = 74 - i * 0.4;
    hives.push([x, z]);
    const c = [0xf0c85a, 0xe8f0f0, 0x8fc4d8][i % 3];
    stand(g, group(box(1.1, 0.3, 1, PAL.woodDark), box(1, 0.8, 0.9, c, 0, 0.3), box(1.15, 0.14, 1.05, 0xf4efe2, 0, 1.1)), x, z, 0.8);
  }
  const bees = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 0), mat(0xf0b52a), byQuality(q, [10, 18, 28]));
  bees.frustumCulled = false; g.add(bees);
  const m = new THREE.Matrix4();
  return {
    group: g,
    update(t) {
      for (let i = 0; i < bees.count; i++) {
        const [hx, hz] = hives[i % hives.length], a = t * (1.1 + (i % 5) * 0.16) + i * 2.1, d = 1.2 + (i % 4) * 1.1;
        bees.setMatrixAt(i, m.makeTranslation(hx + Math.cos(a) * d, terrainHeight(hx, hz) + 1.6 + Math.sin(a * 2.3 + i) * 0.5, hz + Math.sin(a * 1.3) * d));
      }
      bees.instanceMatrix.needsUpdate = true;
    },
  };
}
