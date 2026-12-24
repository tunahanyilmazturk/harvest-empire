import * as THREE from 'three';
import { birchBark, birchTrunkGeometry, crownGeometry, fernGeometry, pineGeometry, trunkGeometry } from '../../foliage';
import { box, cone, cyl, gableRoof, panel, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { konak } from './landmarks';
import { SITES } from '../terrain';
import { stand, addAll, byQuality, drapedRect, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

const CLEARING: [number, number] = [-156, -28];
const TOWER: [number, number] = [-168, 34];
const GLADE: [number, number] = [-144, 38];

/**
 * Küre Dağları: dense pines over rolling hills, a logging clearing with a
 * woodcutter's cabin (smoke from the chimney), log piles and stumps, a
 * ranger's lookout tower and deer grazing in a glade.
 */
export function buildForest(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(53);
  const open = (x: number, z: number) => Math.hypot(x - CLEARING[0], z - CLEARING[1]) > 13 && Math.hypot(x - TOWER[0], z - TOWER[1]) > 5 && Math.hypot(x - GLADE[0], z - GLADE[1]) > 9;

  // ---- the forest itself: tall pines, a darker variety, some birches at the edges
  const pts = scatter(ctx, byQuality(q, [170, 320, 520]), 101, { margin: 1, spacing: 2.6, roadMargin: 2.6, accept: (x, z) => open(x, z) });
  const pine: THREE.Matrix4[][] = [[], []], trunks: THREE.Matrix4[] = [], birch: THREE.Matrix4[] = [];
  for (const [x, z, y] of pts) {
    const s = 0.9 + r() * 0.8;
    const m = placed(x, y, z, r() * 6, s, s * (1 + r() * 0.35), s);
    if (r() < 0.1 && (x > -136 || Math.abs(z - 12) < 10)) birch.push(m); else { pine[r() < 0.45 ? 1 : 0].push(m); trunks.push(m); }
  }
  const trunkGeo = trunkGeometry(0.16, 0.26, 1.8, 0);
  const pineGeo = pineGeometry(1.75, 4.9, 0.9);
  const birchGeo = crownGeometry(1.3, 1.25, 7); birchGeo.translate(0, 3, 0);
  const sway1 = makeSwayMaterial(0x2f7a3e, 0.025), sway2 = makeSwayMaterial(0x3d8a4a, 0.025);
  addAll(g,
    instanced(trunkGeo, mat(0x6a4426), trunks),
    instanced(pineGeo, sway1, pine[0]),
    instanced(pineGeo, sway2, pine[1]),
    instanced(birchTrunkGeometry(0.17, 3.4), birchBark(), birch),
    instanced(birchGeo, makeSwayMaterial(0x9ccc5a, 0.05), birch),
  );
  // undergrowth: ferns and mushrooms
  const ferns: THREE.Matrix4[] = [], caps: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [80, 160, 260]), 102, { margin: 1, accept: open })) {
    if (r() < 0.82) ferns.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.5)); else caps.push(placed(x, y, z, 0, 0.8 + r() * 0.6));
  }
  const fernGeo = fernGeometry(0.75, 0.5);
  const capGeo = new THREE.SphereGeometry(0.16, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2); capGeo.translate(0, 0.16, 0);
  addAll(g, instanced(fernGeo, makeSwayMaterial(0x4f9a3c, 0.04), ferns, false), instanced(capGeo, mat(PAL.red), caps, false));

  // ---- timber town houses of Safranbolu, at the edge of the trees
  const { x: hx, z: hz } = SITES.konak;
  stand(g, konak(0xfaf3e2, 0xb0523a, 2, 5, 4.4), hx - 2.6, hz + 2.6, Math.PI / 4);
  stand(g, konak(0xf3dfb4, 0xa84a34, 2, 4.4, 4), hx + 2.8, hz - 2.6, Math.PI / 4 + 0.12);

  // ---- logging clearing: cabin, log piles, stumps, a sawhorse with an axe
  const cy = terrainHeight(CLEARING[0], CLEARING[1]);
  g.add(drapedRect(CLEARING[0], CLEARING[1], 20, 18, 0.2, mat(0x9b7a4c, { flat: false }), 0.04));
  const cabin = new THREE.Group();
  cabin.add(box(5, 2.8, 4, 0x8a5a32, 0, 0, 0), gableRoof(5, 1.7, 4, 0x4e5a3c, 0, 2.8, 0));
  for (let i = 0; i < 6; i++) cabin.add(box(5.05, 0.08, 4.05, 0x6e4325, 0, 0.3 + i * 0.45, 0));
  cabin.add(panel(0.9, 1.7, PAL.woodDark, 0.8, 0, 2.02), panel(0.7, 0.6, PAL.glass, -1.3, 1.3, 2.02));
  cabin.add(box(0.6, 1.8, 0.6, PAL.stoneDark, -1.6, 2.4, -0.8));
  cabin.add(box(3.2, 0.12, 1.4, PAL.wood, 0, 0, 2.7)); // porch
  cabin.position.set(CLEARING[0] - 3, cy, CLEARING[1] - 3);
  cabin.rotation.y = 0.9;
  g.add(cabin);
  const logGeo = new THREE.CylinderGeometry(0.32, 0.32, 4, 8); logGeo.rotateZ(Math.PI / 2);
  const logs: THREE.Matrix4[] = [];
  for (const [px, pz, rot] of [[CLEARING[0] + 5, CLEARING[1] + 2, 0.3], [CLEARING[0] + 2, CLEARING[1] + 7, -0.5]] as const) {
    const base = terrainHeight(px, pz);
    for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
      const off = (i - (3 - row) / 2) * 0.66;
      logs.push(placed(px + Math.sin(rot) * off, base + 0.32 + row * 0.56, pz + Math.cos(rot) * off, rot + Math.PI / 2));
    }
  }
  const stumpGeo = new THREE.CylinderGeometry(0.35, 0.45, 0.5, 8); stumpGeo.translate(0, 0.25, 0);
  const stumps: THREE.Matrix4[] = [];
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2, d = 5 + r() * 5;
    const x = CLEARING[0] + Math.cos(a) * d, z = CLEARING[1] + Math.sin(a) * d;
    stumps.push(placed(x, terrainHeight(x, z), z, r() * 6, 0.8 + r() * 0.5));
  }
  addAll(g, instanced(logGeo, mat(0x8a5a32), logs), instanced(stumpGeo, mat(0xb08350), stumps));
  const saw = new THREE.Group();
  saw.add(box(1.6, 0.12, 0.12, PAL.woodDark, 0, 0.8, 0));
  for (const s of [-0.6, 0.6]) { const l = box(0.08, 1, 0.08, PAL.woodDark, s, 0, 0.25); l.rotation.x = 0.4; const l2 = box(0.08, 1, 0.08, PAL.woodDark, s, 0, -0.25); l2.rotation.x = -0.4; saw.add(l, l2); }
  saw.add(cyl(0.22, 0.22, 1.4, 0xb08350, 0, 1.08, 0, 8));
  (saw.children[saw.children.length - 1] as THREE.Mesh).rotation.z = Math.PI / 2;
  saw.position.set(CLEARING[0] + 1, cy, CLEARING[1] - 2);
  g.add(saw);
  // chimney smoke: a few soft puffs rising and fading in a loop
  const smokeMat = new THREE.MeshLambertMaterial({ color: 0xdedede, transparent: true, opacity: 0.6, depthWrite: false });
  const puffs: THREE.Mesh[] = [];
  const chimney = new THREE.Vector3(-1.6, 3.4, -0.8).applyAxisAngle(new THREE.Vector3(0, 1, 0), cabin.rotation.y).add(cabin.position);
  for (let i = 0; i < 5; i++) {
    const p = roundSphere(0.45, smokeMat.clone(), 0, 0, 0, 7);
    p.castShadow = false;
    puffs.push(p);
    g.add(p);
  }

  // ---- ranger's lookout tower
  const tower = new THREE.Group();
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const leg = box(0.22, 9, 0.22, PAL.woodDark, x, 0, z); leg.rotation.z = -x * 0.05; leg.rotation.x = z * 0.05; tower.add(leg); }
  for (const y of [2.5, 5.5]) tower.add(box(2.4, 0.12, 0.12, PAL.wood, 0, y, -1), box(2.4, 0.12, 0.12, PAL.wood, 0, y, 1), box(0.12, 0.12, 2.4, PAL.wood, -1, y, 0), box(0.12, 0.12, 2.4, PAL.wood, 1, y, 0));
  tower.add(box(3, 0.2, 3, PAL.plank, 0, 9, 0), box(3, 1, 0.1, PAL.wood, 0, 9.2, 1.45), box(3, 1, 0.1, PAL.wood, 0, 9.2, -1.45), box(0.1, 1, 3, PAL.wood, 1.45, 9.2, 0));
  tower.add(cone(2.4, 1.4, PAL.redDark, 0, 10.9, 0, 4));
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) tower.add(box(0.12, 1.7, 0.12, PAL.woodDark, x, 9.2, z));
  (tower.children[tower.children.length - 5] as THREE.Mesh).rotation.y = Math.PI / 4;
  tower.position.set(TOWER[0], terrainHeight(TOWER[0], TOWER[1]), TOWER[1]);
  g.add(tower);

  // ---- deer in the glade (head bobs while grazing)
  g.add(drapedRect(GLADE[0], GLADE[1], 14, 12, 0.4, mat(0x7dbb52, { flat: false }), 0.03));
  const deer: { head: THREE.Group; phase: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const d = new THREE.Group();
    const coat = i === 0 ? 0x9a6a3c : 0xb47e48;
    d.add(box(0.5, 0.55, 1.3, coat, 0, 0.75, 0));
    for (const [x, z] of [[-0.18, -0.5], [0.18, -0.5], [-0.18, 0.5], [0.18, 0.5]]) d.add(box(0.1, 0.75, 0.1, 0x5e3d24, x, 0, z));
    d.add(box(0.12, 0.12, 0.12, PAL.white, 0, 1.0, -0.66));
    const head = new THREE.Group();
    head.position.set(0, 1.15, 0.6);
    head.add(box(0.18, 0.5, 0.2, coat, 0, -0.05, 0.05), box(0.24, 0.24, 0.4, coat, 0, 0.25, 0.22));
    if (i === 0) for (const s of [-1, 1]) { const a = box(0.05, 0.5, 0.05, 0xe8dcc0, s * 0.1, 0.55, 0.12); a.rotation.z = -s * 0.4; head.add(a); }
    d.add(head);
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const x = GLADE[0] + Math.cos(a) * 3, z = GLADE[1] + Math.sin(a) * 2.5;
    d.position.set(x, terrainHeight(x, z), z);
    d.rotation.y = a + Math.PI / 2 + r();
    d.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    g.add(d);
    deer.push({ head, phase: r() * 6 });
  }

  return {
    group: g,
    update(t) {
      puffs.forEach((p, i) => {
        const k = (t * 0.22 + i / puffs.length) % 1;
        p.position.set(chimney.x + Math.sin(t * 0.7 + i) * 0.3 + k * 1.4, chimney.y + k * 4.5, chimney.z + k * 0.8);
        p.scale.setScalar(0.6 + k * 1.4);
        (p.material as THREE.MeshLambertMaterial).opacity = 0.55 * (1 - k) * Math.min(1, k * 6);
      });
      for (const d of deer) {
        const graze = Math.max(0, Math.sin(t * 0.35 + d.phase));
        d.head.rotation.x = 0.2 + graze * 0.95;
      }
    },
  };
}
