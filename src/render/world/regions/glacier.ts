import * as THREE from 'three';
import { pineGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { ICE, terrainHeight, vnoise } from '../terrain';
import { addAll, byQuality, instanced, lantern, placed, plant, rng, scatter, smoke, stand, type SceneryBuild, type SceneryContext } from './shared';

/** Buzul Gölü (v0.60): a frozen lake under towers of blue ice, igloos and waddling penguins. */
export function buildGlacier(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(661);
  // ---- the ice: a pale sheet with cracks and swept snow
  const sheetGeo = new THREE.RingGeometry(0.01, ICE.r + 1.5, 72, 14), sp = sheetGeo.attributes.position, col = new Float32Array(sp.count * 3);
  const shallow = new THREE.Color(0xd3f0fa), deepIce = new THREE.Color(0x74bfe4), snowy = new THREE.Color(0xffffff), c0 = new THREE.Color();
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i), z = sp.getY(i), n = vnoise(x * 0.16 + 9, z * 0.16), e = Math.hypot(x, z) / ICE.r;
    c0.copy(deepIce).lerp(shallow, THREE.MathUtils.smoothstep(e + (n - 0.5) * 0.7, 0.3, 0.95)).lerp(snowy, THREE.MathUtils.smoothstep(vnoise(x * 0.09, z * 0.3 + 4), 0.68, 0.85) * 0.8);
    c0.toArray(col, i * 3);
  }
  sheetGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sheet = new THREE.Mesh(sheetGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  sheet.rotation.x = -Math.PI / 2; sheet.position.set(ICE.x, ICE.y, ICE.z); sheet.receiveShadow = true; g.add(sheet);
  const cracks: THREE.Matrix4[] = [];
  for (let c = 0; c < 9; c++) {
    let a = (c / 9) * Math.PI * 2 + r(), x = ICE.x + Math.cos(a) * 2, z = ICE.z + Math.sin(a) * 2;
    for (let k = 0; k < 7; k++) {
      const l = 1.2 + r() * 1.6; a += (r() - 0.5) * 0.9;
      const nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l;
      if (Math.hypot(nx - ICE.x, nz - ICE.z) > ICE.r - 1) break;
      cracks.push(placed((x + nx) / 2, ICE.y + 0.045, (z + nz) / 2, -a, l, 1, 0.09 + r() * 0.08));
      x = nx; z = nz;
    }
  }
  addAll(g, instanced(new THREE.BoxGeometry(1, 0.02, 1), mat(0xf2fbff), cracks, false));

  // ---- towers of ice behind the lake, leaning every way
  const shard = new THREE.CylinderGeometry(0.28, 1, 1, 6); shard.translate(0, 0.5, 0);
  const ice: THREE.Matrix4[][] = [[], []];
  for (let i = 0; i < byQuality(q, [46, 64, 84]); i++) {
    const a = Math.PI * (0.78 + r() * 0.94), d = ICE.r + 1 + r() * 11, x = ICE.x + Math.cos(a) * d, z = ICE.z + Math.sin(a) * d;
    if (x < -122 || z < -184) continue;
    const h = 2.5 + r() * r() * 11, w = 0.8 + r() * 1.1;
    ice[i % 2].push(placed(x, terrainHeight(x, z) - 0.6, z, r() * 6, w, h, w, (r() - 0.5) * 0.35, (r() - 0.5) * 0.35));
  }
  addAll(g, instanced(shard, mat(0x9fdcf5, { emissive: 0x0c2a38 }), ice[0]), instanced(shard, mat(0xd6f3fd, { emissive: 0x14303c }), ice[1]));

  // ---- igloos with a lit door, sledges, a fishing hole
  const dome = new THREE.SphereGeometry(2.2, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), snow = mat(0xf6fbff), warm = mat(PAL.yellow, { emissive: 0x806010 });
  const camp: [number, number, number][] = [[-73, -134, 0.6], [-80, -128, 0.9], [-66, -141, 0.2]];
  for (const [x, z, a] of camp) {
    const o = group(new THREE.Mesh(dome, snow), cyl(1, 1, 1.7, snow, 0, -0.35, 2.3, 12), box(0.9, 0.9, 0.06, warm, 0, 0, 3.17));
    (o.children[1] as THREE.Mesh).rotation.x = Math.PI / 2; o.children[1].position.set(0, 0.2, 2.2);
    for (let k = 1; k < 3; k++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2 * Math.cos(k * 0.45), 0.035, 4, 20), mat(0xc4e0ee)); ring.rotation.x = Math.PI / 2; ring.position.y = 2.2 * Math.sin(k * 0.45); o.add(ring); }
    stand(g, o, x, z, a);
  }
  stand(g, group(box(0.9, 0.12, 2.4, PAL.wood, 0, 0.35), box(0.08, 0.12, 2.8, PAL.red, -0.4, 0.1), box(0.08, 0.12, 2.8, PAL.red, 0.4, 0.1), box(0.8, 0.5, 0.9, 0xc98a4f, 0, 0.46, -0.5)), -76, -139, 1.1);
  g.add(lantern(-74, terrainHeight(-74, -130), -130), lantern(-69, terrainHeight(-69, -137), -137));
  const hole = group(cyl(0.9, 0.9, 0.04, 0x1f5f86, 0, 0, 0, 18), box(0.5, 0.45, 0.5, PAL.wood, 1.5, 0, 0.3), cyl(0.03, 0.03, 1.8, PAL.woodDark, 0.9, 0.2, 0.2, 4));
  hole.children[2].rotation.z = 0.7; hole.position.set(ICE.x + 9, ICE.y + 0.05, ICE.z + 7); g.add(hole);

  const off = (x: number, z: number) => Math.hypot(x - ICE.x, z - ICE.z) > ICE.r + 5 && !camp.some(([a, b]) => Math.hypot(a - x, b - z) < 5);
  plant(g, r, scatter(ctx, byQuality(q, [34, 50, 70]), 662, { margin: 3, spacing: 4, accept: (x, z) => off(x, z) && (x - ICE.x) + (z - ICE.z) > -14 }), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.5, 4.8, 0.7, false, true), crownMat: makeSwayMaterial(0xdcebf0, 0.02) });

  // ---- penguins: a procession sliding over the ice
  const N = byQuality(q, [12, 18, 24]);
  const part = (geo: THREE.BufferGeometry, c: number) => { const im = new THREE.InstancedMesh(geo, mat(c), N); im.castShadow = true; im.frustumCulled = false; g.add(im); return im; };
  const back = new THREE.IcosahedronGeometry(0.4, 2); back.scale(0.8, 1.35, 0.75); back.translate(0, 0.55, 0);
  const belly = new THREE.IcosahedronGeometry(0.34, 2); belly.scale(0.75, 1.3, 0.7); belly.translate(0, 0.5, 0.11);
  const head = new THREE.IcosahedronGeometry(0.22, 1); head.translate(0, 1.15, 0.03);
  const beak = new THREE.ConeGeometry(0.07, 0.24, 5); beak.rotateX(Math.PI / 2); beak.translate(0, 1.13, 0.32);
  const size = (i: number) => 1.3 + (i % 4) * 0.1;
  const birds = [part(back, 0x2a3440), part(belly, 0xf8f8f2), part(head, 0x2a3440), part(beak, 0xf0a030)];
  const steam = smoke(g, new THREE.Vector3(-80, terrainHeight(-80, -128) + 2.3, -128), { color: 0xf4f8fa, count: 5, size: 0.5, rise: 4, drift: 1.4, opacity: 0.45 });
  return {
    group: g,
    update(t) {
      for (let i = 0; i < N; i++) {
        const lane = i % 3, a = t * 0.035 * (lane + 2) * 0.5 + i * 0.27 + lane * 2, d = 7 + lane * 3.4;
        const m = placed(ICE.x + Math.cos(a) * d, ICE.y + Math.abs(Math.sin(t * 4 + i)) * 0.05, ICE.z + Math.sin(a) * d, -a, size(i), size(i), size(i), 0, Math.sin(t * 4 + i) * 0.12);
        for (const b of birds) b.setMatrixAt(i, m);
      }
      for (const b of birds) b.instanceMatrix.needsUpdate = true;
      steam(t);
    },
  };
}
