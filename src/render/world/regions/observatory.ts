import * as THREE from 'three';
import { pineGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { DOME, terrainHeight } from '../terrain';
import { addAll, byQuality, cottage, drapedStrip, instanced, lantern, placed, plant, rng, scatter, stand, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

/** Karakaya Gözlemevi (v0.60): an observatory above the clouds; its dome turns, its dishes sweep the sky. */
export function buildObservatory(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(711);
  // ---- the great dome: a slit with the telescope looking out of it
  const base = group(cyl(8.4, 8.8, 0.6, PAL.stone, 0, -0.3, 0, 28), cyl(6.2, 6.4, 5, 0xf3efe4, 0, 0.3, 0, 24), cyl(6.7, 6.5, 0.6, 0xc9b48a, 0, 5.3, 0, 24));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2, p = panel(0.9, 1.5, PAL.glass, Math.sin(a) * 6.32, 1.9, Math.cos(a) * 6.32, a); base.add(p); }
  base.add(box(3, 3.4, 2, 0xf3efe4, 0, 0.3, 6.2), box(3.4, 0.3, 2.4, 0xc9b48a, 0, 3.7, 6.2), panel(1.4, 2.3, PAL.woodDark, 0, 0.3, 7.23), box(3.6, 0.3, 1.6, PAL.stone, 0, 0, 7.8));
  const wing = cottage(8, 3.4, 5, 0xeee8d8, 0x4a5f8a); wing.position.set(-9.6, 0.1, -1.5); base.add(wing);
  stand(g, base, DOME.x, DOME.z, Math.PI / 4);
  const slit = 0.62, shell = new THREE.SphereGeometry(6.1, 30, 12, slit / 2, Math.PI * 2 - slit, 0, Math.PI / 2);
  const dome = group(new THREE.Mesh(shell, mat(0x6f8fc0, { side: THREE.DoubleSide, surface: 'plain' })));
  // SphereGeometry starts at -x, so the slit opens that way
  const scope = group(cyl(0.7, 0.85, 5.6, 0xf7f3ea, 0, 0, 0, 14), cyl(0.95, 0.95, 0.7, PAL.gold, 0, 5.2, 0, 14), cyl(0.9, 0.9, 0.5, 0x4a5f8a, 0, 1.6, 0, 14));
  scope.position.set(-0.8, 2.2, 0); scope.rotation.z = 0.85; dome.add(scope);
  for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { // ribs beside the slit
    const e = (i / 13) * Math.PI / 2, a = s * slit / 2, b = box(0.26, 0.95, 0.26, PAL.gold, 0, 0, 0);
    b.position.set(-Math.cos(a) * Math.cos(e) * 6.15, Math.sin(e) * 6.15, Math.sin(a) * Math.cos(e) * 6.15); b.rotation.z = -e; dome.add(b);
  }
  dome.traverse((o) => { o.castShadow = o.receiveShadow = true; });
  dome.position.set(DOME.x, DOME.top + 5.9, DOME.z); g.add(dome);

  // ---- radio dishes on their own knolls
  const bowl: THREE.Vector2[] = []; for (let i = 0; i <= 8; i++) bowl.push(new THREE.Vector2((i / 8) * 3.1, (i / 8) ** 2 * 1.15));
  const bowlGeo = new THREE.LatheGeometry(bowl, 22);
  const dishes = ([[-138, -166, 1], [-134, -146, 0.85], [-146, -132, 0.95], [-178, -134, 0.8]] as const).map(([x, z, s]) => {
    const head = group(new THREE.Mesh(bowlGeo, mat(0xf4f6f6, { side: THREE.DoubleSide })), cyl(0.06, 0.06, 2.4, PAL.metalDark, 0, 0, 0, 5), box(0.4, 0.4, 0.4, PAL.red, 0, 2.3, 0));
    head.rotation.x = 0.75; const turn = group(head); turn.position.y = 3.4;
    const o = group(cyl(0.45, 0.9, 3.2, 0xdfe3e3, 0, 0, 0, 10), cyl(1.5, 1.7, 0.4, PAL.stone, 0, -0.1, 0, 12), turn);
    o.scale.setScalar(s); stand(g, o, x, z);
    return turn;
  });
  const path: [number, number][] = [[-130, -128], [-139, -138], [-146, -145], [-151, -149]];
  g.add(drapedStrip(path, 2.4, mat(0xcfc6b2), 0.1, 1));
  for (const [x, z] of [[-138, -134], [-145, -141], [-150, -146], [-153, -147]]) g.add(lantern(x + 2.2, terrainHeight(x + 2.2, z - 2), z - 2));
  stand(g, group(box(5.2, 0.2, 2.6, PAL.stone), windowed()), -168, -140, Math.PI / 4);

  const clear = (x: number, z: number) => Math.hypot(x - DOME.x, z - DOME.z) > 17 && ![[-138, -166], [-134, -146], [-146, -132], [-178, -134], [-168, -140]].some(([a, b]) => Math.hypot(a - x, b - z) < 5) && Math.abs((x + 130) - (z + 128)) > 3.4;
  plant(g, r, scatter(ctx, byQuality(q, [44, 64, 90]), 712, { margin: 3, spacing: 3.6, accept: clear }), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.5, 5.4, 0.7, false, true), crownMat: makeSwayMaterial(0x7fa6a0, 0.02) });
  const rock = new THREE.DodecahedronGeometry(1, 0);
  addAll(g, instanced(rock, mat(PAL.stoneDark), scatter(ctx, 46, 713, { accept: clear }).map(([x, z, y]) => placed(x, y - 0.1, z, r() * 6, 0.5 + r() * 1.4, 0.5 + r(), 0.6 + r()))));
  return {
    group: g,
    update(t) {
      // the dome creeps to a new star, rests, and moves on
      const k = t / 14, i = Math.floor(k), star = (n: number) => Math.PI * 0.75 + Math.sin(n * 2.3) * 1.1;
      dome.rotation.y = THREE.MathUtils.lerp(star(i), star(i + 1), THREE.MathUtils.smoothstep(k - i, 0.1, 0.55));
      dishes.forEach((d, n) => { d.rotation.y = 0.8 + Math.sin(t * 0.1) * 0.9 + n * 0.08; });
    },
  };
}

/** A small workshop for the astronomers. */
function windowed(): THREE.Group {
  const c = cottage(4.4, 2.6, 3.2, 0xe4ddcb, 0x4a5f8a);
  windowsAround(c, 4.4, 3.2, 1, 0.7);
  return c;
}
