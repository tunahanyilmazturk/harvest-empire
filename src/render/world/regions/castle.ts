import * as THREE from 'three';
import { crownGeometry, pineGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { CASTLE, terrainHeight } from '../terrain';
import { mardinHouse, minaret } from './landmarks';
import { byQuality, drapedStrip, instanced, addAll, lantern, placed, plant, rng, scatter, stand, windowsAround, type SceneryBuild, type SceneryContext } from './shared';

const WALL = 0xdfc08c, TRIM = 0xc0985f, ROOF = 0xb98a55;

/** Mardin (v0.63; the castle on its crag is from v0.60): honey-coloured houses climb to the walls, banners in the wind. */
export function buildCastle(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(641), flags: THREE.Object3D[] = [];
  const keep = new THREE.Group(), stone = mat(WALL, { surface: 'stone' }), trim = mat(TRIM, { surface: 'stone' });
  const banner = (x: number, y: number, z: number, c: number) => {
    keep.add(cyl(0.07, 0.07, 2.6, PAL.woodDark, x, y, z, 5));
    const f = group(box(1.5, 0.85, 0.05, c, 0.78, 0)); f.position.set(x, y + 1.6, z); keep.add(f); flags.push(f);
  };
  const tower = (x: number, z: number, h: number, w: number, roof = false) => {
    keep.add(cyl(w, w * 1.12, h + 3, stone, x, -3, z, 12), cyl(w * 1.2, w * 1.05, 0.7, trim, x, h, z, 12));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; keep.add(box(0.55, 0.6, 0.45, stone, x + Math.cos(a) * w * 1.02, h + 0.7, z + Math.sin(a) * w * 1.02)); }
    if (roof) { keep.add(cone(w * 1.05, w * 1.9, ROOF, x, h + 0.75, z, 12)); banner(x, h + 0.75 + w * 1.8, z, 0xd2483a); }
    keep.add(panel(0.45, 1, 0x3a3530, x + w * 0.74, h * 0.55, z + w * 0.74, Math.PI / 4));
  };
  // ---- curtain wall: six towers, battlements, a gatehouse on the side facing the camera
  const n = 6, R = 12, at = (i: number): [number, number] => { const a = Math.PI / 4 + ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a) * R, Math.sin(a) * R]; };
  for (let i = 0; i < n; i++) {
    const [ax, az] = at(i), [bx, bz] = at(i + 1), len = Math.hypot(bx - ax, bz - az), w = new THREE.Group();
    tower(ax, az, 6.4, 1.7); if (i % 2) banner(ax, 7.2, az, 0xd2483a);
    w.add(box(len, 7, 1.1, stone, 0, -3), box(len, 0.25, 1.5, trim, 0, 4));
    for (let k = 1; k < len / 1.3; k++) w.add(box(0.7, 0.65, 0.35, stone, -len / 2 + k * 1.3, 4.2, 0.55));
    w.position.set((ax + bx) / 2, 0, (az + bz) / 2);
    w.rotation.y = -Math.atan2(bz - az, bx - ax);
    keep.add(w);
  }
  const gate = group(box(5, 9.5, 3, stone, 0, -3), box(5.4, 0.4, 3.4, trim, 0, 6.5), panel(2.4, 3, 0x4a3524, 0, 0, 1.53), panel(2.9, 0.4, TRIM, 0, 3, 1.55), panel(0.6, 0.9, PAL.glass, -1.5, 4.4, 1.53), panel(0.6, 0.9, PAL.glass, 1.5, 4.4, 1.53));
  for (let k = 0; k < 4; k++) gate.add(box(0.8, 0.7, 0.5, stone, -2 + k * 1.33, 6.9, 1.3));
  gate.position.set(Math.cos(Math.PI / 4) * R * 0.87, 0, Math.sin(Math.PI / 4) * R * 0.87); gate.rotation.y = Math.PI / 4;
  keep.add(gate);
  // ---- the great hall and its tall tower, towards the back
  const hall = mardinHouse(9, 5.4, 6); hall.position.set(-2.4, 0, -2.4); hall.rotation.y = Math.PI / 4; keep.add(hall);
  for (const s of [-1, 1]) hall.add(panel(1, 1.6, PAL.glass, s * 2.8, 3.8, 3.02));
  tower(-6.5, -4, 12.5, 2.3); tower(-1, -7.5, 9.5, 1.7);
  windowsAround(keep, 2.6, 2.6, 8.5, 0.8, -6.5, -4);
  keep.add(cyl(0.9, 1, 0.8, trim, 4, 0, 1, 10), cyl(0.7, 0.7, 0.1, 0x3a88a8, 4, 0.75, 1, 10));
  keep.position.set(CASTLE.x, CASTLE.top, CASTLE.z);
  keep.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
  g.add(keep);

  // ---- off the country lane up to the gate, and the village beside it
  const road: [number, number][] = [[-130.4, 104], [-134, 106], [-144, 101], [-146, 96]];
  g.add(drapedStrip(road, 2.8, mat(0xcbb48a), 0.09, 1));
  const line = new THREE.CatmullRomCurve3(road.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(50);
  const homes: [number, number, number][] = [[-139, 65, 0.9], [-138, 55, 1.2], [-141, 74, 0.5], [-136, 114, 2.6], [-147, 112, 2.3], [-138.5, 121, -1.2], [-157, 113, 1.9]];
  homes.forEach(([x, z, a], i) => { stand(g, mardinHouse(4.8 + (i % 2) * 0.8, 2.7 + (i % 3) * 0.5, 4), x, z, a); });
  // more of them on the slope below the walls, one above the other, and the fluted minaret of Ulu Cami
  ([[-140.6, 88.5], [-143.4, 93.4], [-150.6, 104.4], [-137.4, 82.6], [-156.6, 106.4]] as const).forEach(([x, z], i) => stand(g, mardinHouse(4.4, 2.5 + (i % 2) * 0.6, 3.6), x, z, Math.PI / 4 + (i - 2) * 0.12));
  stand(g, minaret(13, 1, 1.2), -135.4, 88, Math.PI / 4);
  for (const i of [12, 32]) { const p = line[i]; g.add(lantern(p.x + 2, terrainHeight(p.x + 2, p.z), p.z)); }
  const clear = (x: number, z: number) => Math.hypot(x - CASTLE.x, z - CASTLE.z) > 18 && !line.some((p) => Math.hypot(p.x - x, p.z - z) < 3.4) && !homes.some(([a, b]) => Math.hypot(a - x, b - z) < 5) && !(x > -160 && x < -132 && z > 78 && z < 109 && x + z > -58);
  const spots = scatter(ctx, byQuality(q, [44, 66, 90]), 642, { margin: 3, spacing: 4.2, accept: clear });
  const crown = crownGeometry(1.6); crown.translate(0, 3.1, 0);
  plant(g, r, spots.filter((_, i) => i % 3), { trunk: trunkGeometry(0.18, 0.3, 2.3), crown, crownMat: makeSwayMaterial(0x5a9e44, 0.04) });
  plant(g, r, spots.filter((_, i) => !(i % 3)), { trunk: trunkGeometry(0.18, 0.28, 1.4, 0), crown: pineGeometry(1.6, 5, 0.8), crownMat: makeSwayMaterial(0x2f6e3e, 0.02) });
  const rock = new THREE.DodecahedronGeometry(1, 0);
  addAll(g, instanced(rock, mat(PAL.stoneDark), scatter(ctx, 40, 643, { accept: (x, z) => { const d = Math.hypot(x - CASTLE.x, z - CASTLE.z); return d > 15 && d < 27 && clear(x, z); } }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.6 + r() * 1.3, 0.6 + r(), 0.7 + r()))));
  return { group: g, update(t) { flags.forEach((f, i) => { f.rotation.y = -0.6 + Math.sin(t * 1.7 + i) * 0.3; f.scale.x = 0.9 + Math.sin(t * 5 + i * 2) * 0.1; }); } };
}
