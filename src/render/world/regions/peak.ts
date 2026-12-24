import * as THREE from 'three';
import { pineGeometry } from '../../foliage';
import { box, cyl, gableRoof, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { PEAK, terrainHeight } from '../terrain';
import { SITES } from '../terrain';
import { stand, addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext, windowsAround } from './shared';

const LODGE: [number, number] = [-85, -80];

/**
 * Uludağ (v0.16): a snow-capped peak with a summit flag, snowy pines
 * on its flanks, a frozen pond, and a timber lodge whose chimney smokes.
 */
export function buildPeak(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(911);

  // ---- snowy pines: a green cone with a white cap, thinning out up the slope
  const pines: THREE.Matrix4[] = [], rocks: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [110, 190, 280]), 912, { margin: 2, spacing: 1.6 })) {
    if (Math.hypot(x - LODGE[0], z - LODGE[1]) < 7) continue;
    // a lane through the trees under the cable car
    if (Math.abs((x - SITES.cable.x) * 0.5615 - (z - SITES.cable.z) * 0.8275) < 2.8) continue;
    if (y > 22 || (y > 14 && r() < 0.6)) { rocks.push(placed(x, y - 0.2, z, r() * 6, 0.6 + r() * 1.2, 0.5 + r() * 0.7, 0.6 + r())); continue; }
    pines.push(placed(x, y, z, r() * 6, 0.8 + r() * 0.6, 0.8 + r() * 0.7));
  }
  const trunk = new THREE.CylinderGeometry(0.18, 0.26, 1.2, 5); trunk.translate(0, 0.6, 0);
  const green = pineGeometry(1.45, 4.1, 0.7, false, true);
  // the snow is painted on the branches; low quality wears a cap instead
  const snow = new THREE.ConeGeometry(0.85, 1.5, 7); snow.translate(0, 3.85, 0);
  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0); rockGeo.translate(0, 0.3, 0);
  addAll(g, instanced(trunk, mat(PAL.trunk), pines, false), instanced(green, makeSwayMaterial(0x2e5f44, 0.02), pines), q < 1 ? instanced(snow, mat(0xf4f7fa), pines, false) : null, instanced(rockGeo, mat(0x8f939a), rocks));

  // ---- summit flag on a cairn
  const summit = new THREE.Group();
  const sy = terrainHeight(PEAK.x, PEAK.z);
  for (let i = 0; i < 4; i++) summit.add(box(1.4 - i * 0.3, 0.45, 1.2 - i * 0.25, PAL.stoneDark, 0, i * 0.45, 0));
  summit.add(cyl(0.05, 0.05, 3.2, PAL.woodDark, 0, 1.6, 0, 5));
  const flag = box(1.3, 0.75, 0.04, PAL.red, 0.65, 4.0, 0);
  summit.add(flag);
  summit.position.set(PEAK.x, sy - 0.2, PEAK.z);
  summit.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  g.add(summit);

  // ---- the cable car (teleferik) up to the shoulder of the mountain
  const low = new THREE.Vector3(SITES.cable.x, 0, SITES.cable.z), high = new THREE.Vector3(-98, 0, -98), along = high.clone().sub(low).normalize();
  const rope: THREE.Vector3[] = [], turn = Math.atan2(along.x, along.z);
  for (const [f, h] of [[0, 4.2], [0.36, 7], [0.7, 6.4], [1, 4]] as const) {
    const at = low.clone().lerp(high, f), y = terrainHeight(at.x, at.z), end = f === 0 || f === 1;
    stand(g, end ? group(box(4.4, 3.2, 3.4, 0xe8e2d2, 0, -0.6, 0), box(4.9, 0.3, 4.6, PAL.red, 0, 2.6, 0), panel(1.2, 1.8, PAL.woodDark, 0, 0, 1.73), panel(1.2, 1.8, PAL.woodDark, 0, 0, -1.73), box(3, 0.4, 0.4, PAL.metalDark, 0, h - 0.3, 0), box(0.4, 1.3, 0.4, PAL.metalDark, 0, 2.8, 0))
      : group(cyl(0.24, 0.42, h + 0.4, PAL.metalDark, 0, -0.4, 0, 8), box(3.2, 0.25, 0.4, PAL.metalDark, 0, h - 0.2, 0)), at.x, at.z, turn);
    rope.push(new THREE.Vector3(at.x, y + h, at.z));
  }
  const cableAt = (f: number, side: number, out: THREE.Vector3) => { // sagging a little between the pylons
    const stops = [0, 0.36, 0.7, 1], i = f < stops[1] ? 0 : f < stops[2] ? 1 : 2, k = (f - stops[i]) / (stops[i + 1] - stops[i]);
    out.lerpVectors(rope[i], rope[i + 1], k); out.y -= Math.sin(k * Math.PI) * 0.9; out.x += along.z * side * 1.3; out.z -= along.x * side * 1.3; return out;
  };
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3();
  for (const side of [-1, 1]) for (let i = 0; i < 24; i++) { cableAt(i / 24, side, p0); cableAt(Math.min(0.9999, (i + 1) / 24), side, p1); const c = cyl(0.045, 0.045, p0.distanceTo(p1) + 0.05, PAL.black, 0, 0, 0, 4); c.position.copy(p0).add(p1).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize()); g.add(c); }
  const cabins = Array.from({ length: 4 }, (_, i) => { const c = group(box(1.5, 1.35, 1.2, [PAL.red, PAL.yellow, 0x2f86c9, PAL.red][i], 0, -2.5, 0), box(1.56, 0.6, 1.26, PAL.glass, 0, -2, 0), box(1.6, 0.14, 1.3, PAL.white, 0, -1.2, 0), box(0.08, 1.2, 0.08, PAL.metalDark, 0, -1.1, 0)); c.traverse((o) => { o.castShadow = true; }); c.rotation.y = turn; g.add(c); return c; });

  // ---- frozen pond on the flattest low spot found
  let best: [number, number, number] = [-110, -70, Infinity];
  for (let x = -118; x < -66; x += 4) for (let z = -116; z < -64; z += 4) {
    if (blockedLand(ctx, x, z, 6.5) || Math.hypot(x - LODGE[0], z - LODGE[1]) < 12) continue;
    const h = terrainHeight(x, z);
    const flat = Math.abs(terrainHeight(x + 4, z) - h) + Math.abs(terrainHeight(x, z + 4) - h) + Math.abs(terrainHeight(x - 4, z) - h) + Math.abs(terrainHeight(x, z - 4) - h);
    if (h < 9 && flat < best[2]) best = [x, z, flat];
  }
  const ice = new THREE.Mesh(new THREE.CircleGeometry(4.2, 24), new THREE.MeshLambertMaterial({ color: 0xcfe8f5, transparent: true, opacity: 0.92 }));
  ice.rotation.x = -Math.PI / 2;
  ice.position.set(best[0], terrainHeight(best[0], best[1]) + 0.12, best[1]);
  ice.scale.set(1.2, 0.85, 1);
  ice.receiveShadow = true;
  g.add(ice);

  // ---- the lodge: log walls, a steep roof under snow, a smoking chimney
  const lodge = new THREE.Group();
  lodge.add(box(7, 3, 5, 0x8a5a33, 0, 0, 0), gableRoof(7, 2.6, 5, 0xf4f7fa, 0, 3, 0, 0.5));
  for (let i = 0; i < 6; i++) lodge.add(box(7.1, 0.12, 5.1, 0x6e4325, 0, 0.4 + i * 0.48, 0));
  lodge.add(panel(1.1, 1.9, PAL.woodDark, 0, 0, 2.52), panel(0.9, 0.8, PAL.glass, -2.2, 1.4, 2.52), panel(0.9, 0.8, PAL.glass, 2.2, 1.4, 2.52));
  windowsAround(lodge, 7, 5, 1.4);
  lodge.add(box(0.8, 3, 0.8, PAL.stone, 2.4, 3, -1));
  lodge.add(box(7.6, 0.2, 2, PAL.wood, 0, 0.3, 3.4));
  const woodpile: [number, number][] = [[-4.3, 1], [-4.3, 0], [-4.3, -1]];
  for (const [wx, wz] of woodpile) { const l = cyl(0.22, 0.22, 1.6, 0x9b6a3c, wx, 0.25, wz, 6); l.rotation.x = Math.PI / 2; lodge.add(l); }
  lodge.position.set(LODGE[0], terrainHeight(LODGE[0], LODGE[1]), LODGE[1]);
  lodge.rotation.y = Math.PI * 0.25;
  lodge.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(lodge);
  const chimneyTop = new THREE.Vector3(2.4, 6.2, -1).applyMatrix4(new THREE.Matrix4().makeRotationY(lodge.rotation.y)).add(lodge.position);
  const smokeMat = new THREE.MeshLambertMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.6, depthWrite: false });
  const puffs = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), smokeMat); m.raycast = () => {}; g.add(m); return m; });

  return {
    group: g,
    update(t) {
      cabins.forEach((c, i) => { const u = (t * 0.02 + i / 4) % 1, up = u < 0.5; cableAt(Math.min(0.9999, up ? u * 2 : 2 - u * 2), up ? 1 : -1, c.position); c.rotation.z = Math.sin(t * 1.1 + i) * 0.04; });
      flag.scale.x = 0.85 + Math.sin(t * 6) * 0.15;
      puffs.forEach((p, i) => {
        const k = (t * 0.25 + i / puffs.length) % 1;
        p.position.set(chimneyTop.x + k * 2.2, chimneyTop.y + k * 4.5, chimneyTop.z + Math.sin(k * 5 + i) * 0.5);
        p.scale.setScalar(0.6 + k * 1.6);
      });
      smokeMat.opacity = 0.5;
    },
  };
}
