import * as THREE from 'three';
import { fernGeometry } from '../../foliage';
import { box, cone, cyl, group, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, stillWater } from '../../water';
import { OASIS, oasisEdge, terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, lantern, palmParts, placed, plant, rng, scatter, stand, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

const INN: [number, number] = [-208, -138];
const MUD = 0xe0b987, MUD2 = 0xcfa36e;

function camel(load: number): { o: THREE.Group; legs: THREE.Group[] } {
  const c = 0xc99a62, o = group(roundSphere(0.75, c, 0, 1.9, 0, 10), roundSphere(0.42, c, 0, 2.55, -0.1, 8), box(0.95, 0.12, 1.2, load, 0, 2.62, -0.1), box(0.4, 0.55, 0.8, PAL.wood, 0.72, 1.9, -0.1), box(0.4, 0.55, 0.8, PAL.wood, -0.72, 1.9, -0.1));
  o.children[0].scale.set(0.85, 0.85, 1.4);
  const neck = cyl(0.17, 0.25, 1.5, c, 0, 0, 0, 7); neck.position.set(0, 2.45, 1.35); neck.rotation.x = 0.6;
  const head = box(0.36, 0.36, 0.75, c, 0, 0, 0); head.position.set(0, 3.12, 1.95); o.add(neck, head);
  const legs = [[-0.36, 0.7], [0.36, 0.7], [-0.36, -0.7], [0.36, -0.7]].map(([x, z]) => { const l = group(cyl(0.11, 0.13, 1.6, c, 0, -1.6, 0, 6)); l.position.set(x, 1.6, z); o.add(l); return l; });
  o.traverse((m) => { m.castShadow = true; });
  return { o, legs };
}

/** Vaha Çölü (v0.60): wind-combed dunes, a palm-ringed pool, a mud-brick inn and a caravan going round. */
export function buildDesert(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(691);
  g.add(stillWater(OASIS, Y, { tones: WATER_TONES.lake, deep: 6, heightAt: terrainHeight, segments: 64 }));
  const nearInn = (x: number, z: number, d: number) => Math.hypot(x - INN[0], z - INN[1]) < d;
  const palm = palmParts();
  plant(g, r, scatter(ctx, byQuality(q, [26, 36, 46]), 692, { spacing: 2.2, accept: (x, z) => { const e = oasisEdge(x, z); return e > 0.3 && e < 1.05 && !nearInn(x, z, 9); } }), { ...palm, crownMat: new THREE.MeshLambertMaterial({ color: 0x5a9e42, side: THREE.DoubleSide, flatShading: true }), trunkMat: mat(0x9a7348), min: 0.8, vary: 0.5 });
  addAll(g, instanced(fernGeometry(0.7, 0.8), makeSwayMaterial(0x7fb04a, 0.06), scatter(ctx, byQuality(q, [70, 130, 190]), 693, { accept: (x, z) => { const e = oasisEdge(x, z); return e > 0.18 && e < 0.8; } }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.7 + r() * 0.7)), false));
  addAll(g, instanced(fernGeometry(0.5, 0.6), makeSwayMaterial(0xc0b060, 0.06), scatter(ctx, byQuality(q, [30, 60, 90]), 694, { margin: 3, accept: (x, z) => oasisEdge(x, z) > 1.4 }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.7 + r() * 0.6)), false));
  const rock = new THREE.DodecahedronGeometry(1, 0);
  addAll(g, instanced(rock, mat(0xc98f5a), scatter(ctx, 26, 695, { margin: 3, accept: (x, z) => oasisEdge(x, z) > 1.3 && !nearInn(x, z, 11) }).map(([x, z, y]) => placed(x, y - 0.2, z, r() * 6, 0.6 + r() * 1.6, 0.5 + r() * 1.1, 0.7 + r()))));

  // ---- the caravan inn: a court between thick walls, corner towers, a tall gate, a dome
  const inn = new THREE.Group(), wall = mat(MUD, { surface: 'plaster' }), dark = mat(MUD2, { surface: 'plaster' });
  for (const [w, d, x, z] of [[13, 1.2, 0, -5.4], [1.2, 12, -6, 0], [1.2, 12, 6, 0], [4.4, 1.2, -4.2, 5.4], [4.4, 1.2, 4.2, 5.4]]) inn.add(box(w, 6, d, wall, x, -2, z), box(w + 0.2, 0.35, d + 0.2, dark, x, 4, z));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) inn.add(cyl(1.25, 1.5, 7.4, wall, sx * 6, -2, sz * 5.4, 10), cyl(1.4, 1.3, 0.5, dark, sx * 6, 5.4, sz * 5.4, 10));
  inn.add(box(4.2, 7.4, 1.7, wall, 0, -2, 5.4), panel(2, 3.2, 0x5a3a24, 0, 0, 6.27), panel(2.5, 0.35, 0x2f86a0, 0, 3.3, 6.28), box(4.5, 0.4, 2, dark, 0, 5.4, 5.4));
  inn.add(box(10.5, 3.2, 3.6, dark, 0, 0, -3), roundSphere(1.9, 0x3a9aa8, 0, 3.4, -3, 16));
  for (const x of [-3.6, -1.2, 1.2, 3.6]) inn.add(panel(0.8, 1.1, PAL.glass, x, 1, -1.17));
  windowsAround(inn, 13.2, 12, 2.2, 0.7);
  inn.add(cyl(0.7, 0.8, 0.7, dark, 0, 0, 1.6, 10));
  stand(g, inn, INN[0], INN[1], Math.PI / 4, -0.2);

  // ---- tents by the water
  [[-237, -139, 0xd2483a], [-233, -134.5, 0x2f7f9a], [-239, -147, 0xe0a030]].forEach(([x, z, c], i) => {
    const t = group(cone(2.3, 2.2, 0xf6ead0, 0, 1, 0, 8), cyl(2.3, 2.1, 1.05, c, 0, 0, 0, 8), panel(1, 1.2, 0x4a3524, 0, 0, 2.08), cyl(0.05, 0.05, 0.9, PAL.woodDark, 0, 3, 0, 4), box(0.6, 0.35, 0.04, c, 0.3, 3.5));
    stand(g, t, x, z, 0.9 - i * 0.2);
    g.add(lantern(x + 2.6, terrainHeight(x + 2.6, z + 1.6), z + 1.6));
  });
  stand(g, group(box(3, 0.05, 2, 0xb8323a), box(2.4, 0.06, 1.4, 0xf5c23e, 0, 0.02), cyl(0.5, 0.4, 0.4, PAL.wood, 0, 0.05, 0, 8)), -231.5, -139.5, 0.5, 0.03);

  // ---- the caravan walks a wide round over the dunes
  const loop = new THREE.CatmullRomCurve3(([[-240, -128], [-220, -127], [-196, -130], [-194, -150], [-199, -170], [-220, -177], [-242, -172], [-247, -150]] as const).map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'), len = loop.getLength();
  const caravan = Array.from({ length: byQuality(q, [5, 6, 7]) }, (_, i) => { const c = camel([0xd2483a, 0x2f86a0, 0xe8b23a, 0x7a4fb0][i % 4]); g.add(c.o); return c; });
  const p = new THREE.Vector3(), d = new THREE.Vector3();
  return {
    group: g,
    update(t) {
      caravan.forEach(({ o, legs }, i) => {
        const u = ((t * 1.1 - i * 4.4) / len % 1 + 1) % 1;
        loop.getPointAt(u, p); loop.getTangentAt(u, d);
        const ahead = terrainHeight(p.x + d.x, p.z + d.z), behind = terrainHeight(p.x - d.x, p.z - d.z);
        o.position.set(p.x, terrainHeight(p.x, p.z) - 0.05, p.z);
        o.rotation.set(0, Math.atan2(d.x, d.z), 0); o.rotateX(-Math.atan2(ahead - behind, 2) * 0.7);
        legs.forEach((l, k) => { l.rotation.x = Math.sin(t * 2.6 + i + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.36; });
      });
    },
  };
}
const Y = -0.45;
