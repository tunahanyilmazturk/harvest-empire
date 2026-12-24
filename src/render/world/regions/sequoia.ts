import * as THREE from 'three';
import { crownGeometry, fernGeometry, pineGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { trojanHorse } from './landmarks';
import { SITES } from '../terrain';
import { stand, addAll, byQuality, instanced, lantern, placed, plant, rng, scatter, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

/** The four giants that carry houses, linked by rope bridges: x, z, deck height above their feet. */
const HOMES: [number, number, number][] = [[-150, 140, 9], [-138, 150, 10.5], [-146, 164, 9.5], [-162, 154, 11]];

/** Kaz Dağları (v0.60): giants that hide the sky, houses in their arms and rope bridges between them. */
export function buildSequoia(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(701);
  // no giant stands between the horse of Truva and the camera
  const inView = (x: number, z: number) => { const a = x - SITES.truva.x, b = z - SITES.truva.z; return Math.abs(a - b) * 0.707 < 9 && a + b > -8 && a + b < 60; };
  const spots: [number, number, number][] = [...HOMES.map(([x, z]) => [x, z, terrainHeight(x, z)] as [number, number, number]),
    ...scatter(ctx, byQuality(q, [15, 18, 22]), 702, { margin: 5, spacing: 9.5, accept: (x, z) => !HOMES.some(([a, b]) => Math.hypot(a - x, b - z) < 9) && Math.hypot(x + 149, z - 152) > 12 && !inView(x, z) })];

  // a flared, fluted trunk; crowns start high, so the forest floor stays in view
  const trunk = new THREE.CylinderGeometry(0.75, 1.5, 24, 14, 10), p = trunk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 12, a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + Math.sin(a * 7) * 0.07 + Math.pow(Math.max(0, 1 - y / 5), 2) * (0.85 + Math.sin(a * 4) * 0.3);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  trunk.translate(0, 11.6, 0); trunk.computeVertexNormals();
  const giants = spots.map(([x, z, y], i) => placed(x, y - 0.3, z, r() * 6, i < 4 ? 1 : 0.85 + r() * 0.35));
  const crown = pineGeometry(4.2, 14, 0), tuft = crownGeometry(1.7, 0.6, 5);
  const crowns = giants.map((m) => m.clone().multiply(placed(0, 16.5, 0)));
  const arms: THREE.Matrix4[] = [], leaves: THREE.Matrix4[] = [];
  giants.forEach((m) => { for (let k = 0; k < 4; k++) {
    const a = k * 1.7 + r(), y = 13.5 + k * 0.9;
    arms.push(m.clone().multiply(placed(Math.cos(a) * 1.6, y, Math.sin(a) * 1.6, -a, 1, 1, 1, 0, 1.25)));
    leaves.push(m.clone().multiply(placed(Math.cos(a) * 3.1, y + 0.6, Math.sin(a) * 3.1, a)));
  } });
  const arm = new THREE.CylinderGeometry(0.14, 0.26, 3, 6);
  const bark = mat(0x9a5636), green = makeSwayMaterial(0x3c7f42, 0.02);
  addAll(g, instanced(trunk, bark, giants), instanced(crown, green, crowns), instanced(arm, bark, arms), instanced(tuft, green, leaves));

  // ---- houses built round the trunks
  const deckY = HOMES.map(([x, z, h]) => terrainHeight(x, z) + h);
  HOMES.forEach(([x, z], i) => {
    const h = group(cyl(3.6, 3.4, 0.3, PAL.plank, 0, 0, 0, 14), cyl(2.3, 2.3, 2.4, [0xc99a62, 0xb9824e, 0xd6ab74, 0xb07a4a][i], 0, 0.3, 0, 10), cone(3.3, 2.2, [0x5d8a4a, 0xb5552f, 0x4f7fb8, 0x8a5fb0][i], 0, 2.7, 0, 10));
    h.add(panel(0.9, 1.6, PAL.woodDark, 0, 0.3, 2.27), panel(0.7, 0.7, PAL.glass, 1.4, 1.1, 1.72, 0.7), panel(0.7, 0.7, PAL.glass, -1.4, 1.1, 1.72, -0.7));
    windowsAround(h, 3.9, 3.9, 1.1, 0.7);
    for (let k = 0; k < 14; k++) { const a = (k / 14) * Math.PI * 2; h.add(box(0.1, 0.9, 0.1, PAL.wood, Math.cos(a) * 3.4, 0.3, Math.sin(a) * 3.4)); }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.06, 5, 24), mat(PAL.wood)); rail.rotation.x = Math.PI / 2; rail.position.y = 1.2; h.add(rail);
    h.position.set(x, deckY[i], z); h.rotation.y = Math.PI / 4;
    h.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    g.add(h, lantern(x + 2.3, deckY[i] + 0.3, z + 2.3));
  });
  // ---- rope bridges that sag between the decks, and a ladder down
  const planks: THREE.Matrix4[] = [], ropes: THREE.Matrix4[] = [];
  for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {
    const A = new THREE.Vector3(HOMES[a][0], deckY[a] + 0.2, HOMES[a][1]), B = new THREE.Vector3(HOMES[b][0], deckY[b] + 0.2, HOMES[b][1]), d = B.clone().sub(A).setY(0), len = d.length(); d.normalize();
    A.addScaledVector(d, 3.4); B.addScaledVector(d, -3.4);
    const n = Math.round((len - 6.8) / 0.5), rot = -Math.atan2(d.z, d.x);
    for (let i = 0; i <= n; i++) {
      const f = i / n, y = THREE.MathUtils.lerp(A.y, B.y, f) - Math.sin(f * Math.PI) * 1.1, x = THREE.MathUtils.lerp(A.x, B.x, f), z = THREE.MathUtils.lerp(A.z, B.z, f);
      planks.push(placed(x, y, z, rot));
      for (const s of [-0.65, 0.65]) ropes.push(placed(x - d.z * s, y + 0.85, z + d.x * s, rot, 1, 1, 1, 0, -Math.cos(f * Math.PI) * 0.25), placed(x - d.z * s, y + 0.42, z + d.x * s, rot, 0.08, 14, 1));
    }
  }
  addAll(g, instanced(new THREE.BoxGeometry(0.36, 0.08, 1.4), mat(PAL.plank), planks), instanced(new THREE.BoxGeometry(0.56, 0.06, 0.06), mat(0xd8c49a), ropes, false));
  const [lx, lz, lh] = HOMES[1], ladder = group(box(0.08, lh, 0.08, PAL.wood, -0.35), box(0.08, lh, 0.08, PAL.wood, 0.35));
  for (let y = 0.4; y < lh; y += 0.5) ladder.add(box(0.7, 0.07, 0.07, PAL.woodLight, 0, y));
  ladder.position.set(lx + 2.65, terrainHeight(lx + 2.65, lz + 2.65), lz + 2.65); ladder.rotation.y = Math.PI / 4; g.add(ladder);

  // ---- the horse of Truva, waiting in the clearing
  stand(g, trojanHorse(), SITES.truva.x, SITES.truva.z, Math.PI / 4 - 0.8);

  // ---- the forest floor
  const free = (x: number, z: number) => !spots.some(([a, b]) => Math.hypot(a - x, b - z) < 3.4);
  addAll(g, instanced(fernGeometry(0.9, 0.9), makeSwayMaterial(0x5da24a, 0.05), scatter(ctx, byQuality(q, [130, 260, 400]), 703, { margin: 2, accept: free }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.7 + r() * 0.9)), false));
  const young = crownGeometry(1.3); young.translate(0, 2.4, 0);
  plant(g, r, scatter(ctx, byQuality(q, [18, 28, 38]), 704, { margin: 3, spacing: 4, accept: free }), { trunk: trunkGeometry(0.14, 0.24, 1.8), crown: young, crownMat: makeSwayMaterial(0x6bab4c, 0.04), min: 0.6 });
  const log = new THREE.CylinderGeometry(0.7, 0.8, 7, 9);
  addAll(g, instanced(log, bark, scatter(ctx, 5, 705, { margin: 8, spacing: 12, accept: (x, z) => !spots.some(([a, b]) => Math.hypot(a - x, b - z) < 6.5) }).map(([x, z, y]) => placed(x, y + 0.5, z, r() * 6, 1, 1, 1, 0, Math.PI / 2))));
  const cap = new THREE.SphereGeometry(0.42, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2), stem = new THREE.CylinderGeometry(0.12, 0.16, 0.5, 6); cap.translate(0, 0.42, 0); stem.translate(0, 0.25, 0);
  const shrooms = scatter(ctx, byQuality(q, [30, 50, 70]), 706, { margin: 3, accept: free }).map(([x, z, y]) => placed(x, y, z, 0, 0.6 + r() * 0.9));
  addAll(g, instanced(cap, mat(PAL.red), shrooms, false), instanced(stem, mat(PAL.white), shrooms, false));
  return { group: g };
}
