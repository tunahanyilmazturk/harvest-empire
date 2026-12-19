import * as THREE from 'three';
import { box, cone, cyl, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { globalUniforms, makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Çeltik Basamakları (v0.16): rice terraces stepping up from the river.
 * Flat treads hold shallow sky-blue water with rows of rice tufts; stilt
 * huts with thatched roofs, bamboo groves, and white egrets that wade and
 * now and then lift off and circle.
 */
export function buildPaddy(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(1401);
  const [x0, z0, x1, z1] = ctx.region.rect;

  // ---- flooded treads: a fine grid; a cell floods where its ground is flat
  // (one terrace step) and clear of river, rail and road. Neighbouring cells
  // on the same step merge into one field; a low earth bund runs only where
  // a field meets dry ground or the next step.
  const CELL = 3;
  const level = new Map<string, number>();
  const key = (i: number, j: number) => `${i},${j}`;
  const ni = Math.floor((x1 - x0 - 6) / CELL), nj = Math.floor((z1 - z0 - 6) / CELL);
  const cellX = (i: number) => x0 + 3 + i * CELL, cellZ = (j: number) => z0 + 3 + j * CELL;
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
    const x = cellX(i), z = cellZ(j), cx = x + CELL / 2, cz = z + CELL / 2;
    if (blockedLand(ctx, cx, cz, 3)) continue;
    const hs = [terrainHeight(x, z), terrainHeight(x + CELL, z), terrainHeight(x, z + CELL), terrainHeight(x + CELL, z + CELL), terrainHeight(cx, cz)];
    if (Math.max(...hs) - Math.min(...hs) > 0.22) continue;
    level.set(key(i, j), Math.max(...hs));
  }
  const water: THREE.Matrix4[] = [], bunds: THREE.Matrix4[] = [];
  const young: THREE.Matrix4[] = [], green: THREE.Matrix4[] = [], ripe: THREE.Matrix4[] = [];
  for (const [k, hi] of level) {
    const [i, j] = k.split(',').map(Number);
    const x = cellX(i), z = cellZ(j), cx = x + CELL / 2, cz = z + CELL / 2;
    water.push(placed(cx, hi + 0.1, cz, 0, CELL + 0.02, 1, CELL + 0.02));
    // a bund on each side that does not continue the same field
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = level.get(key(i + di, j + dj));
      if (n !== undefined && Math.abs(n - hi) < 0.15) continue;
      bunds.push(placed(cx + di * CELL / 2, hi - 0.05, cz + dj * CELL / 2, 0, dj ? CELL + 0.3 : 0.35, 1, di ? CELL + 0.3 : 0.35));
    }
    // fields are planted at different times: freshly set seedlings, lush green, or ripening gold
    const stage = Math.sin(cx * 0.09 + Math.sin(cz * 0.05) * 2) + Math.sin(cz * 0.11 - 1.3);
    const list = stage < -0.6 ? young : stage > 0.9 ? ripe : green;
    const cols = byQuality(q, [2, 3, 4]), rows = list === young ? Math.max(2, cols - 1) : cols;
    for (let a = 0; a < rows; a++) for (let b = 0; b < cols; b++) {
      const tx = x + (a + 0.5) * (CELL / rows) + (r() - 0.5) * 0.15, tz = z + (b + 0.5) * (CELL / cols) + (r() - 0.5) * 0.15;
      const sc = list === young ? 0.55 : list === ripe ? 1.15 : 0.95;
      list.push(placed(tx, hi + 0.02, tz, r() * 6, sc * (0.85 + r() * 0.3), sc * (0.8 + r() * 0.4)));
    }
  }
  const flooded = new Set([...level.keys()].map((k) => { const [i, j] = k.split(',').map(Number); return `${cellX(i)},${cellZ(j)}`; }));
  const waterGeo = new THREE.PlaneGeometry(1, 1); waterGeo.rotateX(-Math.PI / 2);
  const waterMat = new THREE.MeshLambertMaterial({ color: 0x4f9ea6, emissive: 0x0e2c30, transparent: true, opacity: 0.9 });
  const bundGeo = new THREE.BoxGeometry(1, 0.3, 1); bundGeo.translate(0, 0.15, 0);
  const tuftGeo = new THREE.ConeGeometry(0.3, 0.85, 5); tuftGeo.translate(0, 0.42, 0);
  const wm = instanced(waterGeo, waterMat, water, false);
  if (wm) wm.receiveShadow = true;
  addAll(g, instanced(bundGeo, mat(0x7d6a3a), bunds, false), wm,
    instanced(tuftGeo, makeSwayMaterial(0xb6e27a, 0.05), young, false),
    instanced(tuftGeo, makeSwayMaterial(0x6fbf3f, 0.06), green, false),
    instanced(tuftGeo, makeSwayMaterial(0xd9c25a, 0.07), ripe, false));

  // ---- stilt huts on dry ground between the treads
  const dry = (x: number, z: number) => !flooded.has(`${cellX(Math.floor((x - x0 - 3) / CELL))},${cellZ(Math.floor((z - z0 - 3) / CELL))}`);
  const huts = scatter(ctx, byQuality(q, [3, 4, 6]), 1402, { margin: 6, spacing: 18, roadMargin: 4, accept: (x, z) => dry(x, z) && dry(x + 2.5, z) && dry(x - 2.5, z) && dry(x, z + 2.5) && dry(x, z - 2.5) });
  for (const [x, z, y] of huts) {
    const h = new THREE.Group();
    for (const sx of [-1.3, 1.3]) for (const sz of [-1.1, 1.1]) h.add(cyl(0.1, 0.12, 1.4, PAL.woodDark, sx, 0, sz, 5));
    h.add(box(3, 0.15, 2.6, PAL.plank, 0, 1.4, 0), box(2.6, 1.6, 2.2, PAL.woodLight, 0, 1.55, 0), box(0.8, 1.1, 0.05, PAL.woodDark, 0, 1.55, 1.12));
    h.add(panel(0.6, 0.5, PAL.glass, 1.32, 2, 0, Math.PI / 2), panel(0.6, 0.5, PAL.glass, -1.32, 2, 0, Math.PI / 2), panel(0.6, 0.5, PAL.glass, 0, 2, -1.12));
    const roof = cone(2.4, 1.6, 0xc9a45c, 0, 3.15, 0, 4);
    roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 0.85);
    h.add(roof, box(0.5, 0.08, 1.2, PAL.woodDark, 0, 0.7, 1.9));
    h.position.set(x, y, z);
    h.rotation.y = r() * Math.PI * 2;
    h.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(h);
  }

  // ---- bamboo groves and palms on the dry ground
  const canes: THREE.Matrix4[] = [], leaves: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [16, 26, 36]), 1403, { margin: 3, spacing: 7, accept: (xx, zz) => dry(xx, zz) && huts.every(([hx, hz]) => Math.hypot(hx - xx, hz - zz) > 5) })) {
    for (let i = 0; i < 7; i++) {
      const a = r() * 6.28, d = r() * 1.4, hgt = 3 + r() * 2.5;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      canes.push(placed(px, y, pz, 0, 1, hgt, 1, (r() - 0.5) * 0.15, (r() - 0.5) * 0.15));
      leaves.push(placed(px, y + hgt * 0.8, pz, r() * 6, 0.9 + r() * 0.4, 1.2, 0.9 + r() * 0.4));
    }
  }
  const caneGeo = new THREE.CylinderGeometry(0.06, 0.08, 1, 5); caneGeo.translate(0, 0.5, 0);
  const leafGeo = new THREE.IcosahedronGeometry(0.7, 0); leafGeo.scale(1, 1.4, 1);
  addAll(g, instanced(caneGeo, mat(0x8fae4a), canes, false), instanced(leafGeo, makeSwayMaterial(0x5d9b3c, 0.08), leaves));

  // ---- egrets: wade on the water, occasionally fly a lap and land again
  const birdMat = mat(PAL.white);
  const egrets = water.length ? Array.from({ length: byQuality(q, [3, 5, 8]) }, (_, i) => {
    const m = water[Math.floor(r() * water.length)];
    const home = new THREE.Vector3().setFromMatrixPosition(m);
    const b = new THREE.Group();
    const body = box(0.35, 0.3, 0.7, birdMat, 0, 0.55, 0);
    const neck = cyl(0.05, 0.06, 0.5, birdMat, 0, 0.75, 0.28, 5);
    neck.rotation.x = 0.35;
    const legs = cyl(0.02, 0.02, 0.55, PAL.black, 0, 0, 0, 4);
    const wings = box(1.6, 0.04, 0.4, birdMat, 0, 0.68, 0);
    wings.visible = false;
    b.add(body, neck, legs, wings, cone(0.04, 0.22, PAL.yellow, 0, 1.15, 0.5, 4));
    b.position.copy(home);
    b.rotation.y = r() * 6.28;
    b.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    b.children.forEach((c) => { c.raycast = () => {}; });
    g.add(b);
    return { b, home, wings, legs, phase: i * 13.7 + r() * 20, heading: b.rotation.y };
  }) : [];

  return {
    group: g,
    update(t) {
      const l = globalUniforms.uLight.value;
      waterMat.emissive.setRGB(0.055 * l.r, 0.17 * l.g, 0.19 * l.b);
      for (const e of egrets) {
        const cyc = (t + e.phase) % 40;
        if (cyc < 32) {
          // wading: a slow step now and then, head bobbing
          e.b.position.set(e.home.x + Math.sin((t + e.phase) * 0.15) * 0.8, e.home.y, e.home.z + Math.cos((t + e.phase) * 0.11) * 0.8);
          e.b.rotation.y = e.heading + Math.sin((t + e.phase) * 0.2) * 0.8;
          e.wings.visible = false; e.legs.visible = true;
        } else {
          const k = (cyc - 32) / 8, a = k * Math.PI * 2;
          const lift = Math.sin(k * Math.PI);
          e.b.position.set(e.home.x + Math.sin(a) * 9, e.home.y + lift * 7, e.home.z + (1 - Math.cos(a)) * 6);
          e.b.rotation.y = a + Math.PI / 2;
          e.wings.visible = true; e.legs.visible = false;
          e.wings.scale.z = 1; e.wings.rotation.z = Math.sin(t * 10) * 0.4;
        }
      }
    },
  };
}
