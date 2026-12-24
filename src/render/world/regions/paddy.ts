import * as THREE from 'three';
import { box, cone, cyl, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { hash, paddyPlot, paddyStep, paddyWet, terrainHeight } from '../terrain';
import { mosque } from './landmarks';
import { SITES } from '../terrain';
import { stand, addAll, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Edirne Çeltikleri (v0.16): rice terraces stepping up from the river.
 * Flat treads hold shallow water with rows of rice tufts; stilt
 * huts with thatched roofs, bamboo groves, and white egrets that wade and
 * now and then lift off and circle.
 */
export function buildPaddy(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(1401);
  const [x0, z0, x1, z1] = ctx.region.rect;

  // ---- rice in the flooded fields. The ground shader draws water and banks
  // (v0.40); every field is planted at its own time: seedlings, green or ripe.
  const young: THREE.Matrix4[] = [], green: THREE.Matrix4[] = [], ripe: THREE.Matrix4[] = [];
  const water: THREE.Vector3[] = [];
  const gap = byQuality(q, [1.5, 1.05, 0.82]);
  for (let x = x0 + 2; x < x1 - 2; x += gap) for (let z = z0 + 2; z < z1 - 2; z += gap) {
    const f = paddyPlot(x, z);
    if (!f || ctx.roadClearance(x, z) < 1) continue;
    const y = terrainHeight(x, z), age = hash(f.level * 3.1 + 5, f.plot * 1.7);
    const list = age < 0.3 ? young : age > 0.72 ? ripe : green;
    if (list === young) { if (r() < 0.1) water.push(new THREE.Vector3(x, y, z)); if (r() < 0.35) continue; }
    const sc = list === young ? 0.5 : list === ripe ? 1.1 : 0.92;
    list.push(placed(x + (r() - 0.5) * 0.15, y - 0.02, z + (r() - 0.5) * 0.15, r() * 6, sc * (0.85 + r() * 0.3), sc * (0.8 + r() * 0.4)));
  }
  const tuftGeo = new THREE.ConeGeometry(0.3, 0.85, 5); tuftGeo.translate(0, 0.42, 0);
  addAll(g,
    instanced(tuftGeo, makeSwayMaterial(0xb6e27a, 0.05), young, false),
    instanced(tuftGeo, makeSwayMaterial(0x6fbf3f, 0.06), green, false),
    instanced(tuftGeo, makeSwayMaterial(0xd9c25a, 0.07), ripe, false));

  // ---- Selimiye looks over the fields with its four minarets
  stand(g, mosque(1, [[0.66, 0.66], [-0.66, 0.66], [0.66, -0.66], [-0.66, -0.66]], 15), SITES.selimiye.x, SITES.selimiye.z, Math.PI / 4);

  // ---- stilt huts on dry ground between the treads
  const dry = (x: number, z: number) => paddyWet(x, z) < 0.4 || (paddyStep(x, z) % 1) > 0.88;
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
    const home = water[Math.floor(r() * water.length)].clone();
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
