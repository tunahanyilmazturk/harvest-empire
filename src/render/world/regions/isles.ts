import * as THREE from 'three';
import { crownGeometry } from '../../foliage';
import { box, cone, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, stillWater } from '../../water';
import { ISLANDS, ISLES, islesEdge, terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, lantern, palmParts, placed, plant, rng, scatter, stand, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

const Y = -0.45;

/** Mercan Adaları (v0.60): palm islands in a turquoise lagoon, bungalows over the water, coral and dolphins. */
export function buildIsles(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(681);
  const sail = new THREE.Vector3(0, 0, 1);
  g.add(stillWater({ x: ISLES.x, z: ISLES.z, rx: ISLES.rx, rz: ISLES.rz }, Y, { tones: WATER_TONES.sea, deep: 10, heightAt: terrainHeight, waves: true, obstacles: [sail], islands: true }));

  // ---- palms on the islands and round the shore
  const onIsle = (x: number, z: number) => ISLANDS.some(([a, b, d]) => Math.hypot(a - x, b - z) < d * 0.8);
  const palm = palmParts(), leaf = new THREE.MeshLambertMaterial({ color: 0x4fa84a, side: THREE.DoubleSide, flatShading: true });
  const spots = [...scatter(ctx, byQuality(q, [26, 34, 44]), 682, { margin: 2, spacing: 2.3, accept: (x, z, y) => y > 0.7 && onIsle(x, z) }), ...scatter(ctx, byQuality(q, [22, 32, 42]), 683, { margin: 3, spacing: 3.6, accept: (x, z, y) => y > 0.4 && islesEdge(x, z) > 0.08 })];
  plant(g, r, spots, { ...palm, crownMat: leaf, trunkMat: mat(0xa07a4e), min: 0.75, vary: 0.5 });
  const bush = crownGeometry(0.7, 0.8); bush.translate(0, 0.4, 0);
  addAll(g, instanced(bush, makeSwayMaterial(0x5fae4e, 0.05), scatter(ctx, byQuality(q, [40, 70, 100]), 684, { accept: (_x, _z, y) => y > 0.8 }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.6 + r() * 0.6))));

  // ---- coral heads that break the surface round the islands
  const reef: THREE.Matrix4[][] = [[], [], [], []];
  for (let i = 0; i < byQuality(q, [70, 120, 180]); i++) {
    const [ix, iz, rad] = ISLANDS[i % ISLANDS.length], a = r() * 6.28, d = rad + 2.4 + r() * 3.4, x = ix + Math.cos(a) * d, z = iz + Math.sin(a) * d;
    if (islesEdge(x, z) > -0.12 || terrainHeight(x, z) > -0.7) continue;
    reef[i % 4].push(placed(x, Y - 0.35, z, r() * 6, 0.5 + r() * 0.7, 0.5 + r() * 0.5, 0.5 + r() * 0.7));
  }
  const branch = new THREE.ConeGeometry(0.5, 1.2, 5, 1, true); branch.rotateX(Math.PI); branch.translate(0, 0.3, 0);
  const brain = new THREE.IcosahedronGeometry(0.6, 1); brain.scale(1, 0.7, 1);
  [0xf0705f, 0xf5a742, 0xd86ab0, 0xf7d9a0].forEach((c, i) => addAll(g, instanced(i % 2 ? brain : branch, mat(c, { side: THREE.DoubleSide }), reef[i], false)));

  // ---- bungalows over the water, off the big island, on one jetty
  const [bx, bz] = ISLANDS[0], dir = [0.94, 0.34], jet = group();
  const at = (d: number, s = 0): [number, number] => [bx + dir[0] * d - dir[1] * s, bz + dir[1] * d + dir[0] * s];
  const len = 19, a = -Math.atan2(dir[1], dir[0]);
  const [jx, jz] = at(6 + len / 2);
  const deck = box(len, 0.16, 1.7, PAL.plank, 0, 0.35); deck.rotation.y = a; deck.position.x = jx; deck.position.z = jz; jet.add(deck);
  for (let d = 9; d < 25; d += 3) for (const s of [-0.7, 0.7]) { const [x, z] = at(d, s); jet.add(cyl(0.1, 0.12, 2.8, PAL.woodDark, x, -2.3, z, 5)); }
  for (const [d, s] of [[14, 4.4], [14, -4.4], [21, 4.4], [21, -4.4]] as const) {
    const [x, z] = at(d, s), h = group(box(4.6, 0.2, 5, PAL.plank, 0, 0.35), box(3.4, 2, 3, 0xe6c894, 0, 0.55), panel(0.9, 1.5, PAL.woodDark, 0, 0.55, 1.53));
    const roof = cone(3.2, 2.1, 0xc99d4e, 0, 2.5, 0, 4); roof.rotation.y = Math.PI / 4; h.add(roof);
    windowsAround(h, 3.4, 3, 1.1, 0.7);
    for (const px of [-2, 2]) for (const pz of [-2.2, 2.2]) h.add(cyl(0.11, 0.13, 2.8, PAL.woodDark, px, -2.3, pz, 5));
    h.position.set(x, 0, z); h.rotation.y = a + (s > 0 ? Math.PI : 0); jet.add(h);
  }
  jet.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  g.add(jet);
  for (const d of [8, 17.5, 24.5]) { const [x, z] = at(d, 0.7); g.add(lantern(x, 0.5, z)); }

  // ---- beach life on the second island
  const [cx, cz] = ISLANDS[3];
  for (let i = 0; i < 4; i++) {
    const ang = 0.3 + i * 0.5, x = cx + Math.cos(ang) * 5.8, z = cz + Math.sin(ang) * 5.8;
    stand(g, group(cyl(0.05, 0.05, 2, PAL.white, 0, 0, 0, 5), cone(1.3, 0.6, [0xe2483d, 0xf5c23e, 0x2f86c9, 0xf08a32][i], 0, 1.8, 0, 8), box(0.7, 0.18, 1.7, PAL.white, 1, 0.15, 0)), x, z, -ang + 1.2);
  }

  const boat = group(box(1.7, 0.6, 5, 0xf7f3ea, 0, -0.1), box(1.75, 0.16, 5.05, 0x2f86c9, 0, 0.36), cyl(0.07, 0.08, 6, PAL.woodDark, 0, 0.4, 0.3, 6));
  const cloth = new THREE.BufferGeometry(); cloth.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0.2, 0, 6, 0.2, 0.5, 1.2, -2.3, 0, 1, 0.5, 0, 5.4, 0.4, 0.3, 1.1, 2.4], 3)); cloth.computeVertexNormals();
  boat.add(new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({ color: 0xfff6e0, side: THREE.DoubleSide })));
  boat.traverse((o) => { o.castShadow = true; }); g.add(boat);

  const dolphins = Array.from({ length: 3 }, () => {
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 2), mat(0x5f87a8)); body.scale.set(0.75, 0.85, 2.3);
    const fin = cone(0.24, 0.6, 0x4f7594, 0, 0.3, -0.1, 4), tail = box(1, 0.08, 0.4, 0x4f7594, 0, -0.04, -1.1), nose = cone(0.14, 0.5, 0x7fa3bd, 0, 0, 0, 6);
    nose.rotation.x = Math.PI / 2; nose.position.set(0, -0.03, 1.15);
    const d = group(body, fin, tail, nose); d.traverse((o) => { o.castShadow = true; }); g.add(d); return d;
  });
  return {
    group: g,
    update(t) {
      const k = t * 0.05, bx2 = ISLES.x + Math.cos(k) * 24, bz2 = ISLES.z + Math.sin(k) * 24;
      boat.position.set(bx2, Y + 0.2 + Math.sin(t * 1.3) * 0.06, bz2); boat.rotation.set(0, -k, Math.sin(t * 0.9) * 0.05);
      sail.x = bx2; sail.y = bz2;
      dolphins.forEach((d, i) => {
        const p = (t * 0.33 + i * 0.13) % 1.9, c = Math.floor((t * 0.33 + i * 0.13) / 1.9), side = c % 2 ? 1 : -1;
        d.visible = p < 1;
        const x = -220 + side * 2 + i * 1.5, z = 149 - 5 + p * 9;
        d.position.set(x, Y - 0.9 + Math.sin(p * Math.PI) * 3.1, z); d.rotation.x = -Math.cos(p * Math.PI) * 0.95;
      });
    },
  };
}
