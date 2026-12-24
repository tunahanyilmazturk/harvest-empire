import * as THREE from 'three';
import { pineGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { konak } from './landmarks';
import { SITES } from '../terrain';
import { smoke, stand, addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

const HUT: [number, number] = [-22, -84];

/**
 * Yayla: cool rolling highlands with dry-stone walls, a grazing flock that
 * wanders slowly, lavender patches, cairns, a shepherd's hut and a stone
 * watchtower on the highest hill.
 */
export function buildHighland(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(97);
  const [x0, z0, x1, z1] = ctx.region.rect;

  // ---- watchtower on the highest spot of a coarse search
  let top: [number, number, number] = [0, -95, -Infinity];
  for (let x = x0 + 12; x < x1 - 12; x += 6) for (let z = z0 + 14; z < z1 - 14; z += 6) {
    if (blockedLand(ctx, x, z, 4)) continue;
    const y = terrainHeight(x, z);
    if (y > top[2]) top = [x, z, y];
  }
  const tower = new THREE.Group();
  tower.add(cyl(1.7, 2.1, 7, PAL.stone, 0, 0, 0, 10), cyl(2.1, 2.1, 0.6, PAL.stoneDark, 0, 7, 0, 10));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; tower.add(box(0.6, 0.7, 0.5, PAL.stone, Math.cos(a) * 1.8, 7.6, Math.sin(a) * 1.8)); }
  tower.add(panel(0.9, 1.6, PAL.woodDark, 0, 0, 2.08), panel(0.4, 0.8, 0x2d3e52, 0, 4, 1.92));
  tower.add(cyl(0.05, 0.05, 3, PAL.woodDark, 0, 7.6, 0, 5));
  const flag = box(1.2, 0.7, 0.04, PAL.red, 0.6, 9.9, 0);
  tower.add(flag);
  tower.position.set(top[0], top[2], top[1]);
  tower.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(tower);

  // ---- dry-stone walls wandering over the hills
  const stones: THREE.Matrix4[] = [];
  for (let w = 0; w < byQuality(q, [5, 8, 11]); w++) {
    let x = x0 + 8 + r() * (x1 - x0 - 16), z = z0 + 8 + r() * (z1 - z0 - 16);
    let a = r() * Math.PI * 2;
    const len = 30 + r() * 40;
    for (let d = 0; d < len; d += 0.9) {
      a += (r() - 0.5) * 0.12;
      x += Math.cos(a) * 0.9; z += Math.sin(a) * 0.9;
      if (x < x0 + 3 || x > x1 - 3 || z < z0 + 3 || z > z1 - 3) break;
      if (blockedLand(ctx, x, z, 1) || Math.hypot(x - top[0], z - top[1]) < 4) continue;
      const y = terrainHeight(x, z);
      stones.push(placed(x, y, z, -a, 1, 0.9 + r() * 0.3, 1));
      if (r() < 0.6) stones.push(placed(x + (r() - 0.5) * 0.2, y + 0.45, z + (r() - 0.5) * 0.2, -a + 0.3, 0.75, 0.8, 0.8));
    }
  }
  const stoneGeo = new THREE.DodecahedronGeometry(0.5, 0); stoneGeo.scale(1, 0.7, 0.8); stoneGeo.translate(0, 0.3, 0);
  addAll(g, instanced(stoneGeo, mat(PAL.stoneDark), stones));

  // ---- rocks, cairns, lavender, sparse pines
  const rocks: THREE.Matrix4[] = [], lav: THREE.Matrix4[] = [], pines: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [90, 160, 240]), 98, { margin: 2 })) {
    const t = r();
    if (t < 0.3) rocks.push(placed(x, y - 0.1, z, r() * 6, 0.6 + r() * 1.4, 0.5 + r() * 0.8, 0.7 + r() * 1.2));
    else if (t < 0.8) lav.push(placed(x, y, z, r() * 6, 0.7 + r() * 0.5));
    else pines.push(placed(x, y, z, r() * 6, 0.8 + r() * 0.5));
  }
  const cairns: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, 6, 99, { margin: 10, spacing: 20 })) for (let i = 0; i < 4; i++) cairns.push(placed(x, y + i * 0.42, z, r() * 6, 1 - i * 0.2));
  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0); rockGeo.translate(0, 0.3, 0);
  const lavGeo = new THREE.IcosahedronGeometry(0.4, 0); lavGeo.scale(1, 0.8, 1); lavGeo.translate(0, 0.3, 0);
  const pineGeo = pineGeometry(1.4, 4, 0.5);
  const cairnGeo = new THREE.DodecahedronGeometry(0.35, 0); cairnGeo.scale(1, 0.6, 1); cairnGeo.translate(0, 0.2, 0);
  addAll(g, instanced(rockGeo, mat(PAL.stone), rocks), instanced(lavGeo, makeSwayMaterial(0x9b7fcf, 0.05), lav, false), instanced(pineGeo, makeSwayMaterial(0x356f43, 0.03), pines), instanced(cairnGeo, mat(PAL.stoneDark), cairns));

  // ---- the wooden houses of Ayder, smoke from their hearths
  const { x: yx, z: yz } = SITES.yayla;
  const homes = ([[-3.6, 2.6, 0x9a6a40], [3.2, 0.6, 0xa8784a], [-1.4, -4.6, 0x8a5c36]] as const).map(([dx, dz, c], i) => stand(g, konak(c, 0x5b5148, 1 + (i === 1 ? 1 : 0), 4.4, 3.9), yx + dx, yz + dz, Math.PI / 4 + i * 0.2 - 0.2));
  const smokes = homes.map((h, i) => smoke(g, new THREE.Vector3(h.position.x + 0.8, h.position.y + (i === 1 ? 6 : 4.4), h.position.z), { color: 0xf0f2f4, count: 4, size: 0.6, rise: 5, drift: 2, opacity: 0.45 }));

  // ---- shepherd's hut with a pen
  const hut = new THREE.Group();
  hut.add(box(4, 2.4, 3.4, PAL.stone, 0, 0, 0), gableRoof(4, 1.4, 3.4, 0x6b5a42, 0, 2.4, 0), panel(0.8, 1.5, PAL.woodDark, 0.6, 0, 1.72));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; hut.add(box(0.14, 1, 0.14, PAL.woodDark, 6 + Math.cos(a) * 3, 0, Math.sin(a) * 3)); }
  hut.position.set(HUT[0], terrainHeight(HUT[0], HUT[1]), HUT[1]);
  hut.rotation.y = 0.4;
  hut.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.add(hut);

  // ---- the flock: instanced bodies and heads; each sheep drifts slowly on its own heading
  const flock = byQuality(q, [18, 30, 44]);
  const sheep: { x: number; z: number; a: number; s: number; phase: number }[] = [];
  const fx = HUT[0] + 14, fz = HUT[1] + 6;
  for (let i = 0; i < flock * 4 && sheep.length < flock; i++) {
    const x = fx + (r() - 0.5) * 34, z = fz + (r() - 0.5) * 26;
    if (blockedLand(ctx, x, z, 1)) continue;
    sheep.push({ x, z, a: r() * Math.PI * 2, s: 0.25 + r() * 0.35, phase: r() * 6 });
  }
  const bodyGeo = new THREE.IcosahedronGeometry(0.55, 1); bodyGeo.scale(1, 0.85, 1.35); bodyGeo.translate(0, 0.62, 0);
  const headGeo = new THREE.BoxGeometry(0.3, 0.32, 0.4); headGeo.translate(0, 0.72, 0.78);
  const bodies = new THREE.InstancedMesh(bodyGeo, mat(0xf6f2e8), sheep.length);
  const heads = new THREE.InstancedMesh(headGeo, mat(0x3a332d), sheep.length);
  bodies.castShadow = heads.castShadow = true;
  g.add(bodies, heads);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = new THREE.Vector3(), s3 = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const placeFlock = (t: number, dt: number) => {
    sheep.forEach((sh, i) => {
      const walking = Math.sin(t * 0.25 + sh.phase) > 0.3;
      if (walking) {
        sh.a += Math.sin(t * 0.13 + sh.phase * 3) * dt * 0.3;
        const nx = sh.x + Math.sin(sh.a) * sh.s * dt, nz = sh.z + Math.cos(sh.a) * sh.s * dt;
        if (Math.hypot(nx - fx, nz - fz) > 20 || blockedLand(ctx, nx, nz, 1)) sh.a += Math.PI * dt; // turn back towards the pasture
        else { sh.x = nx; sh.z = nz; }
      }
      const y = terrainHeight(sh.x, sh.z) + (walking ? Math.abs(Math.sin(t * 6 + sh.phase)) * 0.04 : 0);
      q4.setFromAxisAngle(up, sh.a);
      m4.compose(v3.set(sh.x, y, sh.z), q4, s3);
      bodies.setMatrixAt(i, m4);
      heads.setMatrixAt(i, m4);
    });
    bodies.instanceMatrix.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
  };
  placeFlock(0, 0);
  void cone;

  return {
    group: g,
    update(t, dt) {
      placeFlock(t, Math.min(dt, 0.1)); smokes.forEach((s) => s(t));
      flag.rotation.y = Math.sin(t * 2.2) * 0.25;
    },
  };
}
