import * as THREE from 'three';
import { pineGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, byQuality, cottage, drapedStrip, instanced, lantern, placed, plant, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

/** Along the ridge, then two on the slope. */
const MASTS: [number, number, number][] = [[-178, -110, 1], [-168, -101, 1.08], [-157, -91, 1.12], [-146, -81, 1.08], [-136, -70, 1], [-139, -107, 0.85], [-175, -72, 0.85]];

/** Kangal Sırtı (v0.60): white turbines along a bare ridge, heather bending in the wind. */
export function buildWind(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(651);
  const blade = (() => {
    const s = new THREE.Shape([[0, 0], [0.55, 1.4], [0.42, 3], [0.08, 8.4], [-0.08, 8.4], [-0.22, 1.2]].map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: false });
  })();
  const white = mat(0xf7f8f6, { surface: 'plain' });
  const rotors = MASTS.map(([x, z, s], i) => {
    const mast = group(cyl(1.7, 1.9, 0.5, PAL.stone, 0, -0.2, 0, 14), cyl(0.42, 0.85, 17, white, 0, 0.2, 0, 14), box(1.3, 1.3, 3.2, white, 0, 16.9, 0.2), box(0.8, 1.7, 0.06, PAL.woodDark, 0, 0.2, 0.84));
    const rotor = group(roundSphere(0.62, white, 0, 0, 0.2, 12));
    for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(blade, white); b.rotation.z = (k / 3) * Math.PI * 2; const tip = box(0.34, 1.1, 0.18, PAL.red, 0, 7.2, 0.07); b.add(tip); rotor.add(b); }
    rotor.position.set(0, 17.5, 1.95); mast.add(rotor);
    mast.scale.setScalar(s);
    stand(g, mast, x, z, Math.PI / 4 + 0.15);
    return { rotor, v: 0.75 + (i % 3) * 0.12 };
  });
  const track: [number, number][] = [[-129, -64], [-141, -73], [-153, -84], [-165, -95], [-180, -107]];
  g.add(drapedStrip(track, 2.4, mat(0xc2b08c), 0.08));
  const clear = (x: number, z: number) => !MASTS.some(([a, b]) => Math.hypot(a - x, b - z) < 4) && Math.hypot(x + 134, z + 92) > 9 && Math.abs((x + 156) * 0.72 - (z + 86) * 0.7) > 3;

  // the control house and its transformers
  stand(g, group(cottage(5.6, 2.7, 4, 0xe8e4d6, 0x5b7f8c), box(2, 1.6, 1.4, 0x9aa6a8, 5, 0, 0), box(1.6, 1.3, 1.4, 0x9aa6a8, 7.4, 0, 0), cyl(0.12, 0.12, 2.6, 0xe0803a, 5, 1.6, 0, 6), cyl(0.12, 0.12, 2.4, 0xe0803a, 7.4, 1.3, 0, 6)), -134, -92, Math.PI / 4);
  g.add(lantern(-130, terrainHeight(-130, -90), -90));

  // ---- a flock on the ridge, and the Kangal dogs that watch it
  const kangal = () => { const c = 0xd9b27c, k = 0x2f2823, o = group(box(0.55, 0.62, 1.35, c, 0, 0.72, 0), box(0.46, 0.5, 0.5, c, 0, 1.18, 0.78), box(0.3, 0.28, 0.4, k, 0, 1.16, 1.12), box(0.12, 0.3, 0.16, k, -0.24, 1.42, 0.74), box(0.12, 0.3, 0.16, k, 0.24, 1.42, 0.74), box(0.58, 0.12, 0.2, PAL.red, 0, 1.06, 0.58)); for (const x of [-0.18, 0.18]) for (const z of [-0.5, 0.5]) o.add(box(0.17, 0.75, 0.19, c, x, 0, z)); const tail = group(box(0.14, 0.7, 0.14, c, 0, 0, 0)); tail.position.set(0, 1.2, -0.66); tail.rotation.x = -0.6; o.add(tail); return { o, tail }; };
  const dogs = ([[-151, -74, 0.6], [-160, -73, 1.2], [-149, -66, 0.2]] as const).map(([x, z, a]) => { const d = kangal(); d.o.scale.setScalar(1.5); stand(g, d.o, x, z, a); return d.tail; });
  const wool = new THREE.IcosahedronGeometry(0.62, 1); wool.scale(1, 0.85, 1.35); wool.translate(0, 0.75, 0); const face = new THREE.BoxGeometry(0.32, 0.36, 0.42); face.translate(0, 0.86, 0.9);
  const flock = scatter({ ...ctx, region: { ...ctx.region, rect: [-166, -78, -146, -60] } }, byQuality(q, [12, 18, 24]), 655, { margin: 0, spacing: 1.9 }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.9 + r() * 0.3));
  addAll(g, instanced(wool, mat(0xf6f2e8), flock), instanced(face, mat(0x3a332d), flock));

  const tuft = new THREE.IcosahedronGeometry(0.5, 0); tuft.scale(1, 0.7, 1); tuft.translate(0, 0.25, 0);
  const heath = scatter(ctx, byQuality(q, [260, 480, 760]), 652, { margin: 2, accept: clear });
  [0xb98ac8, 0xd8a0c0, 0xa8b868].forEach((c, k) => addAll(g, instanced(tuft, makeSwayMaterial(c, 0.12), heath.filter((_, i) => i % 3 === k).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.7 + r() * 0.9)), false)));
  plant(g, r, scatter(ctx, byQuality(q, [16, 26, 36]), 653, { margin: 4, spacing: 4, accept: (x, z, y) => y < 8 && clear(x, z) }), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.5, 4.4, 0.7), crownMat: makeSwayMaterial(0x3f7a52, 0.05) });
  const rock = new THREE.DodecahedronGeometry(0.9, 0);
  addAll(g, instanced(rock, mat(PAL.stone), scatter(ctx, 46, 654, { accept: clear }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.5 + r() * 1.2, 0.5 + r() * 0.7, 0.6 + r()))));
  return { group: g, update(t, dt) { dogs.forEach((d, i) => { d.rotation.z = Math.sin(t * 5 + i * 2) * 0.35 * Math.max(0, Math.sin(t * 0.5 + i)); }); for (const { rotor, v } of rotors) rotor.rotation.z -= v * dt; } };
}
