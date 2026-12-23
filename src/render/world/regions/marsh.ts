import * as THREE from 'three';
import { crownGeometry, trunkGeometry, willowGeometry } from '../../foliage';
import { box, cone, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { WATER_TONES, stillWater } from '../../water';
import { MARSH, marshEdge, terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, lantern, placed, plant, rng, scatter, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

const Y = -0.45;
/** Stilt houses, and the boardwalk that links them to the shore. */
const HOUSES: [number, number, number][] = [[-84, 138, 0.6], [-94, 144, 1.2], [-86, 154, 0.3]];
const WALK: [number, number][] = [[-62, 124], [-74, 131], [-84, 141], [-90, 146], [-85, 157]];

/** Flamingo Sazlığı (v0.60): shallow water full of reeds and flamingos, with thatched houses on stilts. */
export function buildMarsh(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(631);
  g.add(stillWater({ x: MARSH.x, z: MARSH.z, rx: MARSH.rx * 1.12, rz: MARSH.rz * 1.12 }, Y, { tones: [[0.42, 0.68, 0.52], [0.20, 0.52, 0.50], [0.08, 0.34, 0.42]] as unknown as typeof WATER_TONES.lake, deep: 8, heightAt: terrainHeight, islands: true }));

  const curve = new THREE.CatmullRomCurve3(WALK.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const nearWalk = (() => { const p = curve.getSpacedPoints(40); return (x: number, z: number, d: number) => p.some((k) => Math.hypot(k.x - x, k.z - z) < d) || HOUSES.some(([a, b]) => Math.hypot(a - x, b - z) < d + 3); })();

  // reeds thick along the shore and in islands out in the water
  const reeds: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [900, 1700, 2600]), 632, { margin: 2, accept: (x, z) => { const e = marshEdge(x, z); return e > -0.16 && e < 0.1 && !nearWalk(x, z, 1.8); } })) {
    const h = 0.8 + r() * 0.8;
    reeds.push(placed(x, Math.max(y, Y - 0.2), z, r() * 6, 1, h));
    if (r() < 0.35) heads.push(placed(x, Math.max(y, Y - 0.2) + 1.75 * h, z, 0, 1));
  }
  const reed = new THREE.ConeGeometry(0.16, 2, 4); reed.translate(0, 1, 0);
  addAll(g, instanced(reed, makeSwayMaterial(0x93a848, 0.09), reeds, false), instanced(new THREE.CylinderGeometry(0.09, 0.09, 0.45, 5), mat(0x7a4a2a), heads, false));
  const pads: THREE.Matrix4[] = [], blooms: THREE.Matrix4[] = [];
  for (const [x, z] of scatter(ctx, byQuality(q, [40, 80, 120]), 633, { accept: (x, z) => marshEdge(x, z) < -0.14 && !nearWalk(x, z, 2) })) { pads.push(placed(x, Y + 0.03, z, r() * 6, 0.7 + r() * 0.8)); if (r() < 0.4) blooms.push(placed(x, Y + 0.12, z)); }
  const pad = new THREE.CircleGeometry(0.55, 9, 0.4, Math.PI * 1.8); pad.rotateX(-Math.PI / 2);
  addAll(g, instanced(pad, mat(0x5aa24a), pads, false), instanced(new THREE.IcosahedronGeometry(0.17, 0), mat(0xfbd9e6), blooms, false));

  // ---- boardwalk and houses
  const planks: THREE.Matrix4[] = [], piles: THREE.Matrix4[] = [], len = curve.getLength();
  for (let d = 0; d <= len; d += 0.55) {
    const p = curve.getPointAt(d / len), t = curve.getTangentAt(d / len), a = -Math.atan2(t.z, t.x);
    planks.push(placed(p.x, Math.max(0.3, terrainHeight(p.x, p.z) + 0.1), p.z, a));
    if (Math.round(d / 0.55) % 6 === 0) for (const s of [-0.9, 0.9]) piles.push(placed(p.x - t.z * s, -1.6, p.z + t.x * s));
  }
  const pile = new THREE.CylinderGeometry(0.1, 0.12, 2.6, 5); pile.translate(0, 1.3, 0);
  addAll(g, instanced(new THREE.BoxGeometry(0.48, 0.12, 2), mat(PAL.plank), planks), instanced(pile, mat(PAL.woodDark), piles));
  for (const [x, z, rot] of HOUSES) {
    const h = group(box(7, 0.25, 6, PAL.plank, 0, 1.6), box(4.6, 2.3, 3.8, 0xc99a62, 0, 1.85, -0.4), panel(0.9, 1.6, PAL.woodDark, 0, 1.85, 1.53), panel(0.8, 0.8, PAL.glass, 1.5, 2.4, 1.53), panel(0.8, 0.8, PAL.glass, -1.5, 2.4, 1.53));
    const roof = cone(4.1, 2.6, 0xd6b25e, 0, 4.1, -0.4, 4); roof.rotation.y = Math.PI / 4; roof.scale.z = 0.88; h.add(roof);
    windowsAround(h, 4.6, 3.8, 2.4, 0.8, 0, -0.4);
    for (const px of [-3.2, 0, 3.2]) for (const pz of [-2.7, 2.7]) h.add(cyl(0.14, 0.16, 3.4, PAL.woodDark, px, -1.8, pz, 6));
    for (const s of [-3.4, 3.4]) h.add(box(0.1, 0.8, 5.8, PAL.wood, s, 1.85));
    h.position.set(x, -0.2, z); h.rotation.y = rot;
    h.traverse((c) => { c.castShadow = c.receiveShadow = true; });
    g.add(h);
  }
  for (const f of [0.2, 0.45, 0.7, 0.97]) { const p = curve.getPointAt(f), t = curve.getTangentAt(f); g.add(lantern(p.x - t.z, Math.max(0.36, terrainHeight(p.x, p.z) + 0.1), p.z + t.x)); }

  // ---- willows on the dry rim
  const dry = scatter(ctx, byQuality(q, [16, 24, 32]), 634, { margin: 4, spacing: 7, accept: (x, z) => marshEdge(x, z) > 0.16 && !nearWalk(x, z, 4) });
  plant(g, r, dry.filter((_, i) => i % 2), { trunk: trunkGeometry(0.22, 0.36, 2.6), crown: willowGeometry(1.7, 3.2), crownMat: makeSwayMaterial(0x86b858, 0.05) });
  const round = crownGeometry(1.6); round.translate(0, 3, 0);
  plant(g, r, dry.filter((_, i) => !(i % 2)), { trunk: trunkGeometry(0.18, 0.3, 2.2), crown: round, crownMat: makeSwayMaterial(0x4f9a4a, 0.04) });

  // ---- flamingos: standing in the shallows, dipping their heads; a few fly rounds
  const spots = scatter(ctx, byQuality(q, [22, 34, 48]), 635, { spacing: 1.3, accept: (x, z) => { const e = marshEdge(x, z); return e < -0.08 && e > -0.75 && x > -92 && z > 136 && !nearWalk(x, z, 2.2); } });
  const pink = mat(0xf59ab2), deep = mat(0xe8708f);
  const bodyGeo = new THREE.IcosahedronGeometry(0.42, 1); bodyGeo.scale(0.75, 0.72, 1.25); bodyGeo.translate(0, 1.5, 0);
  const legGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.5, 4); legGeo.translate(0.08, 0.7, 0);
  const neckGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.35, 0.3], [0, 0.8, 0.16], [0, 1.1, 0.3], [0, 1.02, 0.52], [0, 0.86, 0.58]].map(([x, y, z]) => new THREE.Vector3(x, y, z))), 10, 0.08, 5);
  const place = (geo: THREE.BufferGeometry, m: THREE.Material) => { const im = new THREE.InstancedMesh(geo, m, spots.length); im.castShadow = true; im.frustumCulled = false; g.add(im); return im; };
  const bodies = place(bodyGeo, pink), legs = place(legGeo, deep), necks = place(neckGeo, pink);
  const birds = spots.map(([x, z]) => ({ x, z, a: r() * 6, p: r() * 6, s: 0.85 + r() * 0.3 }));
  const flyers = Array.from({ length: 5 }, () => {
    const wing = (s: number) => { const w = box(1.3, 0.05, 0.5, 0xf59ab2, s * 0.65, 0, 0); const p = group(w); p.position.set(s * 0.15, 0.05, 0); return p; };
    const l = wing(-1), rr = wing(1), f = group(cone(0.24, 1.5, 0xf8b0c2, 0, -0.75, 0, 6), l, rr);
    f.children[0].rotation.x = Math.PI / 2; f.children[0].position.set(0, 0, 0.1);
    g.add(f); return { f, l, rr };
  });
  const m = new THREE.Matrix4(), n = new THREE.Matrix4(), rot = new THREE.Matrix4();
  // a rowing boat drifting between the reeds
  const boat = group(box(1.2, 0.4, 3.4, 0x8a5a33, 0, -0.1), box(0.9, 0.1, 0.4, PAL.wood, 0, 0.25, -0.6), box(0.9, 0.1, 0.4, PAL.wood, 0, 0.25, 0.7));
  g.add(boat);
  return {
    group: g,
    update(t) {
      birds.forEach((b, i) => {
        m.copy(placed(b.x, Y - 0.3, b.z, b.a + Math.sin(t * 0.2 + b.p) * 0.4, b.s));
        bodies.setMatrixAt(i, m); legs.setMatrixAt(i, m);
        const dip = THREE.MathUtils.smoothstep(Math.sin(t * 0.5 + b.p), 0.55, 0.9) * 1.9 + Math.sin(t * 1.4 + b.p) * 0.05;
        necks.setMatrixAt(i, m.multiply(n.makeTranslation(0, 1.6, 0.4)).multiply(rot.makeRotationX(dip)));
      });
      for (const im of [bodies, legs, necks]) im.instanceMatrix.needsUpdate = true;
      flyers.forEach(({ f, l, rr }, i) => {
        const a = t * 0.16 - Math.abs(i - 2) * 0.07, d = 22 + (i - 2) * 1.6;
        f.position.set(MARSH.x + Math.cos(a) * d, 13 + Math.sin(t * 0.4) * 1.5, MARSH.z + Math.sin(a) * d);
        f.rotation.y = -a; // flies along the circle
        const flap = Math.sin(t * 5 + i) * 0.55; l.rotation.z = -flap; rr.rotation.z = flap;
      });
      boat.position.set(-76 + Math.sin(t * 0.05) * 2, Y + 0.12 + Math.sin(t) * 0.03, 150 + Math.cos(t * 0.06) * 2); boat.rotation.y = 0.8 + Math.sin(t * 0.08) * 0.3;
    },
  };
}
