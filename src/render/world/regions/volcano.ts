import * as THREE from 'three';
import { pineGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { SITES, VOLCANO, terrainHeight } from '../terrain';
import { ark, ishakPasa } from './landmarks';
import { addAll, byQuality, instanced, lantern, placed, plant, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

/** Ağrı Dağı (v0.63): the highest mountain with its snow cap, İshak Paşa's palace and the ark of legend. */
export function buildAgri(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(671), { x: vx, z: vz } = VOLCANO, dist = (x: number, z: number) => Math.hypot(x - vx, z - vz);
  const { ishak, ark: rest } = SITES;
  stand(g, ishakPasa(), ishak.x, ishak.z, Math.PI / 4);
  const ship = ark(); stand(g, ship, rest.x, rest.z, Math.PI / 4 - 0.5, 1.6); ship.rotation.z = 0.1;
  for (const [dx, dz] of [[9.4, -1], [-1, 9.4]]) g.add(lantern(ishak.x + dx, terrainHeight(ishak.x + dx, ishak.z + dz), ishak.z + dz));

  // ---- lava rock of long ago, thinning towards the meadows; cold steppe with a few pines
  const rock = new THREE.DodecahedronGeometry(1, 0), stones = scatter(ctx, byQuality(q, [100, 160, 230]), 672, { margin: 1, accept: (x, z, y) => dist(x, z) > 6 && y < 24 && r() < 1.1 - dist(x, z) / 60 });
  addAll(g, instanced(rock, mat(0x5a504b), stones.filter(([, , y]) => y < 14).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.4 + r() * 1.1, 0.4 + r() * 0.8, 0.5 + r() * 0.8))),
    instanced(rock, mat(0xe9f0f5), stones.filter(([, , y]) => y >= 14).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.5 + r() * 1.2, 0.4 + r() * 0.7, 0.5 + r()))));
  plant(g, r, scatter(ctx, byQuality(q, [22, 32, 44]), 674, { margin: 3, spacing: 4, accept: (x, z, y) => y < 9 && dist(x, z) > 26 }), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.5, 4.6, 0.7), crownMat: makeSwayMaterial(0x4f7f52, 0.03) });
  const tuft = new THREE.IcosahedronGeometry(0.45, 0); tuft.scale(1, 0.7, 1); tuft.translate(0, 0.2, 0);
  const steppe = scatter(ctx, byQuality(q, [80, 150, 230]), 675, { margin: 2, accept: (_x, _z, y) => y < 9 });
  [0xc9b45c, 0xe0605a].forEach((c, k) => addAll(g, instanced(tuft, makeSwayMaterial(c, 0.1), steppe.filter((_, i) => (i % 4 === 0) === (k === 1)).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.6 + r() * 0.7)), false)));

  // ---- climbers' tents and a flag at the camp under the snow line
  const [cx, cz] = [107, -154], tent = new THREE.ConeGeometry(1.1, 1.3, 4); tent.rotateY(Math.PI / 4); tent.translate(0, 0.6, 0);
  addAll(g, instanced(tent, mat(PAL.orange), [[0, 0], [2.6, 1.6]].map(([a, b]) => placed(cx + a, terrainHeight(cx + a, cz + b), cz + b, 0.4 + a))), instanced(tent, mat(0x2f86c9), [placed(cx + 2.6, terrainHeight(cx + 2.6, cz - 1.8), cz - 1.8, 1)]));
  const flag = group(box(1.7, 1.1, 0.05, PAL.red, 0.86, 0, 0)), pole = group(cyl(0.06, 0.07, 3.6, PAL.woodDark, 0, 0, 0, 5), flag); flag.position.y = 2.3; stand(g, pole, vx, vz, 0, -0.1);

  return { group: g, update(t) { flag.rotation.y = -0.6 + Math.sin(t * 1.8) * 0.3; flag.scale.x = 0.9 + Math.sin(t * 5) * 0.1; } };
}
