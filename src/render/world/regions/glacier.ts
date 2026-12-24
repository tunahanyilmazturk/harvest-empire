import * as THREE from 'three';
import { pineGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { ICE, terrainHeight, vnoise } from '../terrain';
import { horse } from './landmarks';
import { addAll, byQuality, cottage, instanced, lantern, placed, plant, rng, scatter, smoke, stand, type SceneryBuild, type SceneryContext } from './shared';

/** Çıldır Gölü (v0.63; the ice is from v0.60): horse-drawn sleighs over the frozen lake, ice fishers and snowed-in stone houses. */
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

  // ---- a few blocks of ice pushed up along the far shore
  const shard = new THREE.CylinderGeometry(0.4, 1, 1, 6); shard.translate(0, 0.5, 0);
  const ice: THREE.Matrix4[] = [];
  for (let i = 0; i < byQuality(q, [22, 30, 40]); i++) {
    const a = Math.PI * (0.78 + r() * 0.94), d = ICE.r + r() * 3, x = ICE.x + Math.cos(a) * d, z = ICE.z + Math.sin(a) * d, w = 0.6 + r() * 0.9;
    if (x > -122 && z > -184) ice.push(placed(x, terrainHeight(x, z) - 0.4, z, r() * 6, w, 0.9 + r() * r() * 2.6, w, (r() - 0.5) * 0.6, (r() - 0.5) * 0.6));
  }
  addAll(g, instanced(shard, mat(0xbfe6f5, { emissive: 0x0c2a38 }), ice));

  // ---- stone village houses under snow, a stack of hay, sledges, the holes of the ice fishers
  const camp: [number, number, number][] = [[-73, -134, 0.6], [-81, -127, 0.9], [-66, -142, 0.4]];
  camp.forEach(([x, z, a], i) => { const h = cottage(4.6, 2.3, 3.8, [0xb9ab97, 0xc9bca6, 0xa99c8a][i], 0xf4f9fc); h.add(box(0.6, 1.6, 0.6, PAL.stoneDark, 1.2, 2.6, -0.8)); stand(g, h, x, z, a); });
  stand(g, group(cyl(1.3, 1.5, 1.4, 0xd9b75a, 0, 0, 0, 12), cyl(0.2, 1.35, 1.1, 0xf4f9fc, 0, 1.4, 0, 12)), -76.6, -129.4);
  g.add(lantern(-74, terrainHeight(-74, -130), -130), lantern(-69, terrainHeight(-69, -137), -137));
  const fishers = ([[9, 7, 0.4], [4, 12, 2.2], [12.5, 1.5, -0.8]] as const).map(([dx, dz, a], i) => {
    const o = group(cyl(0.8, 0.8, 0.04, 0x1f5f86, 0, 0, 0, 18), box(0.6, 0.45, 0.5, PAL.wood, 0, 0, -1.7), box(0.62, 0.9, 0.5, [0x2f5f9e, 0xb5452e, 0x4f7f4a][i], 0, 0.42, -1.6), roundSphere(0.26, PAL.skin, 0, 1.55, -1.55, 8), cyl(0.2, 0.3, 0.3, 0x6b4a34, 0, 1.68, -1.57, 8), box(0.24, 0.3, 0.8, 0x3a3f4a, 0.16, 0.3, -1.1), box(0.24, 0.3, 0.8, 0x3a3f4a, -0.16, 0.3, -1.1), box(0.6, 0.4, 0.5, 0x9b6c42, 1.4, 0, -1.4), box(0.5, 0.12, 0.18, 0x8fb7c9, 1.4, 0.42, -1.4));
    const rod = group(cyl(0.025, 0.035, 1.9, PAL.woodDark, 0, 0, 0, 4)); rod.position.set(0, 0.95, -1.25); rod.rotation.x = 0.95; o.add(rod);
    o.position.set(ICE.x + dx, ICE.y + 0.05, ICE.z + dz); o.rotation.y = a; o.traverse((m) => { m.castShadow = true; }); g.add(o); return rod;
  });

  const off = (x: number, z: number) => Math.hypot(x - ICE.x, z - ICE.z) > ICE.r + 5 && !camp.some(([a, b]) => Math.hypot(a - x, b - z) < 5);
  plant(g, r, scatter(ctx, byQuality(q, [34, 50, 70]), 662, { margin: 3, spacing: 4, accept: (x, z) => off(x, z) && (x - ICE.x) + (z - ICE.z) > -14 }), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.5, 4.8, 0.7, false, true), crownMat: makeSwayMaterial(0xdcebf0, 0.02) });

  // ---- horse-drawn sleighs jingle round over the ice
  const sleighs = Array.from({ length: byQuality(q, [2, 3, 3]) }, (_, i) => {
    const a = horse([0x8a5a36, 0xd9cbb4, 0x5a4030][i]), c = [PAL.red, 0x2f7f9a, 0xe0a030][i];
    const s = group(box(1.5, 0.22, 2.5, c, 0, 0.5, -3.3), box(0.12, 0.7, 2.3, c, -0.75, 0.6, -3.3), box(0.12, 0.7, 2.3, c, 0.75, 0.6, -3.3), box(1.5, 0.95, 0.14, c, 0, 0.6, -4.5), box(1.3, 0.3, 0.6, 0xf0e2c4, 0, 0.72, -4), box(0.1, 0.12, 3.4, PAL.woodDark, -0.6, 0.02, -3.2), box(0.1, 0.12, 3.4, PAL.woodDark, 0.6, 0.02, -3.2), box(0.07, 0.07, 3, PAL.woodDark, -0.5, 1, -0.9), box(0.07, 0.07, 3, PAL.woodDark, 0.5, 1, -0.9));
    for (const x of [-0.34, 0.34]) s.add(box(0.5, 0.75, 0.42, x < 0 ? 0x4f6f9a : 0xb84a5a, x, 1, -4), roundSphere(0.22, PAL.skin, x, 1.98, -3.98, 8), cyl(0.18, 0.25, 0.24, x < 0 ? 0x3b3330 : 0xf0e6d0, x, 2.08, -4, 8));
    for (const x of [-0.6, 0.6]) for (const z of [-2.4, -4.2]) s.add(box(0.08, 0.42, 0.08, PAL.woodDark, x, 0.1, z));
    s.add(a.group); s.traverse((m) => { m.castShadow = true; }); g.add(s); return { s, legs: a.legs };
  });
  const smokes = camp.map(([x, z], i) => smoke(g, new THREE.Vector3(x + 1, terrainHeight(x, z) + 4.4, z - 1), { color: 0xf4f8fa, count: 4, size: 0.5, rise: 4, drift: 1.4, opacity: 0.45, speed: 0.1 + i * 0.02 }));
  return {
    group: g,
    update(t) {
      sleighs.forEach(({ s, legs }, i) => {
        const a = t * 0.16 + i * 2.1, d = 11.5 + (i % 2) * 3;
        s.position.set(ICE.x - 3 + Math.cos(a) * d, ICE.y + 0.04, ICE.z - 3 + Math.sin(a) * d * 0.92); s.rotation.y = -a;
        legs.forEach((l, k) => { l.rotation.x = Math.sin(t * 7 + i + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.5; });
      });
      fishers.forEach((f, i) => { f.rotation.x = 0.95 + Math.sin(t * 1.3 + i * 2) * 0.06; });
      smokes.forEach((s) => s(t));
    },
  };
}
