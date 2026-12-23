import * as THREE from 'three';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, sphere, mesh } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial, makeSwayMaterial } from '../shaders';
import { equip, makeWorker, patrol, poseIdle, poseWork, wear } from './characters';
import { Machinery, smokePuffs } from './machines';
import type { ModelFactory } from './types';

/**
 * Regional chains (v0.17), first four regions: sunflowers and a seed roastery
 * on the plains, chestnuts and a confectioner in the forest, ducks and a
 * noodle house by the lake, a tea garden and a tea factory on the highland.
 * Fields fit [-8, -7, 8, 7], workshops [-5, -4, 5, 4] (local frame, front +z).
 */

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v = new THREE.Vector3();
const sc = new THREE.Vector3();
const put = (im: THREE.InstancedMesh, i: number, x: number, y: number, z: number, ry = 0, s = 1, sy = s, rx = 0) => {
  q.setFromEuler(e.set(rx, ry, 0));
  im.setMatrixAt(i, m4.compose(v.set(x, y, z), q, sc.set(s, sy, s)));
};
const instanced = (geo: THREE.BufferGeometry, material: THREE.Material, n: number) => {
  const im = new THREE.InstancedMesh(geo, material, Math.max(1, n));
  im.castShadow = true;
  im.receiveShadow = true;
  im.count = n;
  return im;
};
/** Plot centres for 1-4 plots of w×d with a path between them. */
function plots(tier: number, w: number, d: number, gap = 1): [number, number][] {
  const hx = (w + gap) / 2, hz = (d + gap) / 2;
  return [
    [[0, 0]],
    [[-hx, 0], [hx, 0]],
    [[-hx, -hz], [hx, -hz], [-hx, hz]],
    [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]],
  ][tier] as [number, number][];
}

// --------------------------------------------------------- sunflower field ---

/**
 * Rows of tall sunflowers whose heads swell with the cycle and turn to face
 * the sun; tiers add plots, a scarecrow and a drying rack of cut heads. A
 * farmer with a basket walks the rows when automated.
 */
export const sunflowerField: ModelFactory = (tier, _stage, quality) => {
  const g = new THREE.Group();
  const PW = 6.6, PD = 5.6;
  const ps = plots(tier, PW, PD);
  const step = quality >= 2 ? 0.75 : 0.95;
  const pts: [number, number][] = [];
  for (const [cx, cz] of ps) {
    const soil = box(PW, 0.18, PD, PAL.soil, cx, 0, cz);
    soil.castShadow = false;
    g.add(soil);
    for (let x = cx - PW / 2 + 0.5; x < cx + PW / 2 - 0.2; x += step) for (let z = cz - PD / 2 + 0.5; z < cz + PD / 2 - 0.2; z += step * 1.25) pts.push([x + Math.sin(z * 7) * 0.08, z]);
  }
  const stemGeo = new THREE.CylinderGeometry(0.035, 0.05, 1.7, 4); stemGeo.translate(0, 0.85, 0);
  const leafGeo = new THREE.IcosahedronGeometry(0.22, 0); leafGeo.scale(1.4, 0.35, 0.8);
  const headGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.07, 12); headGeo.rotateX(Math.PI / 2);
  const discGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.09, 9); discGeo.rotateX(Math.PI / 2); discGeo.translate(0, 0, 0.02);
  const stems = instanced(stemGeo, makeSwayMaterial(0x5f8f34, 0.05, false, 'crop'), pts.length);
  const leaves = instanced(leafGeo, makeSwayMaterial(PAL.leaf, 0.05, false, 'crop'), pts.length * 2);
  const headMat = mat(0xf7c51e);
  const heads = instanced(headGeo, headMat, pts.length);
  const discs = instanced(discGeo, mat(0x6b4a2e), pts.length);
  pts.forEach(([x, z], i) => {
    const h = 0.9 + ((i * 37) % 10) / 30;
    put(stems, i, x, 0.18, z, 0, 1, h);
    put(leaves, i * 2, x + 0.18, 0.18 + 0.7 * h, z, i, 1);
    put(leaves, i * 2 + 1, x - 0.18, 0.18 + 1.05 * h, z, i + 2, 0.85);
    // heads lean towards the afternoon sun (+x, +z)
    // heads tip up towards the sky and the afternoon sun (+x, +z), so the petals read from above
    put(heads, i, x + 0.08, 0.18 + 1.72 * h, z + 0.1, 0.6, 0.8, 0.8, -0.95);
    put(discs, i, x + 0.08, 0.18 + 1.72 * h, z + 0.1, 0.6, 0.8, 0.8, -0.95);
  });
  g.add(stems, leaves, heads, discs);

  // a wooden harvest cart full of cut heads
  const xs = ps.map((p) => p[0]), zs = ps.map((p) => p[1]);
  const fx1 = Math.max(...xs) + PW / 2, fz1 = Math.max(...zs) + PD / 2, fx0 = Math.min(...xs) - PW / 2, fz0 = Math.min(...zs) - PD / 2;
  const cart = group(box(1.6, 0.5, 1, PAL.wood, 0, 0.45, 0), cyl(0.35, 0.35, 0.1, PAL.woodDark, 0, 0, 0, 10), cyl(0.35, 0.35, 0.1, PAL.woodDark, 0, 0, 0, 10), box(0.08, 0.08, 1.2, PAL.woodDark, 1.1, 0.5, 0));
  cart.children[1].rotation.x = Math.PI / 2; cart.children[1].position.set(-0.3, 0.35, 0.55);
  cart.children[2].rotation.x = Math.PI / 2; cart.children[2].position.set(-0.3, 0.35, -0.55);
  const load = new THREE.Group();
  for (let k = 0; k < 7; k++) {
    const hd = group(cyl(0.26, 0.26, 0.07, PAL.yellow, 0, 0, 0, 10), cyl(0.15, 0.15, 0.08, 0x6b4a2e, 0, 0.01, 0, 8));
    hd.position.set(-0.55 + (k % 4) * 0.36, 0.98 + Math.floor(k / 4) * 0.1, (k % 2) * 0.3 - 0.15);
    hd.rotation.z = 0.2 * (k % 3 - 1);
    load.add(hd);
  }
  cart.add(load);
  cart.position.set(fx1 - 1.2, 0, Math.min(fz1 + 0.9, 6.3));
  g.add(cart);
  g.add(fenceLine(fx0 - 0.4, fz0 - 0.4, fx1 + 0.4, fz0 - 0.4, PAL.wood), fenceLine(fx0 - 0.4, fz0 - 0.4, fx0 - 0.4, -1.3, PAL.wood), fenceLine(fx0 - 0.4, 1.3, fx0 - 0.4, fz1 + 0.3, PAL.wood));

  // tier 1+: scarecrow; tier 2+: drying rack of heads; tier 3: a seed sack pile
  if (tier >= 1) {
    const crow = group(cyl(0.06, 0.06, 2.2, PAL.woodDark, 0, 0, 0, 5), box(1.4, 0.08, 0.08, PAL.woodDark, 0, 1.6, 0), cyl(0.25, 0.3, 0.7, PAL.red, 0, 1.2, 0, 8), sphere(0.22, PAL.cream, 0, 2.05, 0, 1), cyl(0.38, 0.38, 0.05, PAL.yellow, 0, 2.2, 0, 10));
    crow.position.set(ps[0][0], 0.18, ps[0][1]);
    g.add(crow);
  }
  if (tier >= 2) {
    const rack = group(box(0.12, 1.6, 0.12, PAL.wood, -1.4, 0, 0), box(0.12, 1.6, 0.12, PAL.wood, 1.4, 0, 0), box(3, 0.1, 0.1, PAL.woodDark, 0, 1.5, 0));
    for (let k = 0; k < 6; k++) { const hd = cyl(0.26, 0.26, 0.07, PAL.yellow, -1.1 + k * 0.44, 1.05, 0, 10); hd.rotation.x = Math.PI / 2; rack.add(hd); }
    rack.position.set(fx0 + 2, 0, Math.min(fz1 + 0.9, 6.4));
    g.add(rack);
  }
  if (tier >= 3) for (let k = 0; k < 5; k++) g.add(cyl(0.3, 0.34, 0.6, 0xe6d3a3, fx1 + 0.2 - (k % 3) * 0.6, 0.6 * Math.floor(k / 3), fz0 + 0.3 + (k % 2) * 0.2, 8));

  const farmer = makeWorker(0xe0b84a, PAL.yellow);
  equip(farmer, 'pick');
  wear(farmer, cyl(0.22, 0.18, 0.35, PAL.woodLight, 0, 0.5, -0.28, 8));
  g.add(farmer);
  const walk = patrol(farmer, [new THREE.Vector3(fx0 + 0.6, 0.18, fz1 + 0.6), new THREE.Vector3(fx1 - 2.4, 0.18, fz1 + 0.6)], 1, 2, Math.PI);
  return {
    group: g, anchorY: 3.4,
    update(t, dt, info) {
      load.visible = info.status === 'ready' || info.worker;
      farmer.visible = info.worker;
      if (info.worker) walk(t, dt, info.status === 'working');
    },
  };
};

// ------------------------------------------------------------ seed roastery --

/**
 * Brick roastery with a red-and-white awning: a drum roaster turns over a
 * fire while smoke rises from the chimney, sacks of seeds wait by the door.
 * Tiers add a second drum, a packing table and a neon "çekirdek" sign.
 */
export const seedRoastery: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const W = [5.6, 6.2, 7, 7.6][tier], D = 4.2;
  g.add(box(Math.min(W + 2, 9.8), 0.18, 7.6, PAL.stone, 0, 0, 0));
  g.add(box(W, 3.2, D, 0xb5563c, 0, 0.18, -1.4));
  g.add(gableRoof(W, 1.3, D, PAL.roofGray, 0, 3.38, -1.4));
  fx.door(1.3, 2, PAL.woodDark, -W / 4, 0.18, -1.4 + D / 2 + 0.02, 0, 'double');
  fx.gears(W / 2 + 0.02, 1.4, -0.7, Math.PI / 2, [{ r: 0.62 }, { r: 0.42, at: 0.8, color: PAL.red }, { r: 0.3, at: 0.1, color: PAL.metal }]);
  g.add(panel(1.6, 1, PAL.glass, W / 4, 1.2, -1.4 + D / 2 + 0.02));
  // striped awning
  for (let i = 0; i < 8; i++) {
    const s = box(W / 8, 0.08, 1.3, i % 2 ? PAL.white : PAL.red, -W / 2 + W / 16 + (i * W) / 8, 2.5, -1.4 + D / 2 + 0.6);
    s.rotation.x = 0.28;
    g.add(s);
  }
  g.add(box(0.5, 2.2, 0.5, 0x9a4632, W / 2 - 0.7, 3.4, -2.6));
  const smoke = smokePuffs(g, W / 2 - 0.7, 5.8, -2.6, 4);
  // drum roasters on brick hearths in the yard
  const drums: THREE.Object3D[] = [];
  const fires: THREE.Mesh[] = [];
  const nd = tier >= 1 ? 2 : 1;
  for (let k = 0; k < nd; k++) {
    const x = -1.6 + k * 2.8;
    g.add(box(1.6, 0.7, 1, 0xa04a32, x, 0.18, 2.2));
    const fire = box(0.7, 0.25, 0.1, 0xff7a2a, x, 0.4, 2.72);
    fire.castShadow = false;
    g.add(fire); fires.push(fire);
    const drum = group(cyl(0.45, 0.45, 1.4, PAL.metalDark, 0, -0.7, 0, 12), cyl(0.47, 0.47, 0.08, PAL.metal, 0, -0.2, 0, 12), cyl(0.47, 0.47, 0.08, PAL.metal, 0, 0.2, 0, 12));
    drum.rotation.z = Math.PI / 2;
    drum.position.set(x, 1.4, 2.2);
    g.add(drum); drums.push(drum);
    g.add(box(0.1, 0.9, 0.1, PAL.metalDark, x - 0.85, 0.88, 2.2), box(0.1, 0.9, 0.1, PAL.metalDark, x + 0.85, 0.88, 2.2));
  }
  // sacks
  const sacks = new THREE.Group();
  for (let k = 0; k < 6; k++) sacks.add(cyl(0.28, 0.32, 0.55, 0xe6d3a3, 0, 0.18 + Math.floor(k / 4) * 0.5, 0, 8));
  sacks.children.forEach((s, k) => { s.position.x = (k % 4) * 0.55 - (Math.floor(k / 4) ? -0.3 : 0); s.position.z = (k % 2) * 0.1; });
  sacks.position.set(-W / 2 + 0.2, 0, 0.9);
  g.add(sacks);
  if (tier >= 2) g.add(box(1.8, 0.85, 0.8, PAL.woodLight, W / 2 - 1.2, 0.18, 0.8), box(1.6, 0.25, 0.6, PAL.red, W / 2 - 1.2, 1.03, 0.8));
  if (tier >= 3) {
    const sign = group(box(2.6, 0.7, 0.12, PAL.yellow, 0, 0, 0), box(2.3, 0.4, 0.14, 0x6b4a2e, 0, 0.15, 0));
    sign.position.set(0, 4.95, -1.4 + D / 2 - 0.4);
    g.add(sign);
  }
  const op = makeWorker(PAL.red, PAL.white, 'cap');
  g.add(op);
  op.position.set(-0.2, 0.18, 3.1);
  op.rotation.y = Math.PI;
  return {
    group: g, anchorY: 5.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      drums.forEach((d, i) => { d.rotation.x = fx.clock * (3 + i * 0.6); });
      fires.forEach((f, i) => { f.visible = fx.power > 0.05; f.scale.y = fx.power + Math.sin(t * 14 + i) * 0.3; });
      smoke(t, a);
      sacks.children.forEach((s, i) => (s.visible = i < 2 + Math.round((info.status === 'ready' ? 1 : info.progress) * 4)));
      op.visible = info.worker;
      if (info.worker) { if (a) poseWork(op, t); else poseIdle(op, t); }
    },
  };
};

// ---------------------------------------------------------- chestnut grove --

/**
 * Broad old chestnut trees with spiky burrs; burrs ripen from green to brown
 * with the cycle and lie split open under the trees when the harvest is in.
 * Tiers add trees, a drying shed and a stack of baskets.
 */
export const chestnutGrove: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const spots: [number, number][] = [[-4.2, -2.6], [3.8, 2.4], [-3.6, 3.2], [4.4, -3.4], [0, -4.6], [0.2, 4.4], [-6.4, 0.4], [5.7, 0.2]];
  const n = [3, 4, 6, 8][tier];
  const ground = box(15.6, 0.12, 13.4, 0x8fae4a, 0, 0, 0);
  ground.castShadow = false;
  g.add(ground);
  const canopyMat = makeSwayMaterial(0x3f7f2f, 0.02);
  const burrMat = makeGrowMaterial(0x7a9a2a);
  const burrGeo = new THREE.IcosahedronGeometry(0.16, 0);
  const burrs = instanced(burrGeo, burrMat, n * 10);
  const fallen = instanced(new THREE.IcosahedronGeometry(0.13, 0), mat(0x8b4a26), n * 8);
  let bi = 0, fi = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = spots[i];
    const s = 0.85 + (i % 3) * 0.12;
    g.add(mesh(trunkGeometry(0.24 * s, 0.38 * s, 2.3 * s, 4, 1.0 * s, i + 1), mat(PAL.trunk), x, 0.1, z));
    const c1 = mesh(crownGeometry(1.7 * s), canopyMat, x, 2.9 * s, z);
    const c2 = mesh(crownGeometry(1.2 * s), canopyMat, x + 0.9 * s, 2.5 * s, z + 0.4);
    const c3 = mesh(crownGeometry(1.1 * s), canopyMat, x - 0.8 * s, 2.6 * s, z - 0.5);
    g.add(c1, c2, c3);
    for (let k = 0; k < 10; k++) {
      const a = k * 2.39 + i, r = 1.5 * s;
      put(burrs, bi++, x + Math.cos(a) * r, (2.4 + (k % 3) * 0.5) * s, z + Math.sin(a) * r * 0.9, a);
    }
    for (let k = 0; k < 8; k++) {
      const a = k * 1.9 + i * 0.7, r = 0.6 + (k % 4) * 0.35;
      put(fallen, fi++, x + Math.cos(a) * r, 0.18, z + Math.sin(a) * r, a);
    }
  }
  g.add(burrs, fallen);
  // drying shed with baskets
  if (tier >= 1) {
    const shed = group(box(2.6, 1.8, 1.8, PAL.wood, 0, 0, 0), gableRoof(2.6, 0.9, 1.8, PAL.roofOrange, 0, 1.8, 0, 0.25), panel(0.8, 1.2, PAL.woodDark, 0, 0, 0.92));
    shed.position.set(-5.6, 0.1, -5);
    g.add(shed);
  }
  if (tier >= 2) for (let k = 0; k < 4; k++) g.add(cyl(0.32, 0.25, 0.45, 0xc8a060, 5.6 - (k % 2) * 0.75, 0.1 + Math.floor(k / 2) * 0.45, 5.2, 9));
  if (tier >= 3) g.add(fenceLine(-7.6, 6.5, 7.6, 6.5, PAL.woodDark), fenceLine(-7.6, -6.5, -7.6, 6.5, PAL.woodDark));
  const picker = makeWorker(0x8b5a2b, PAL.yellow);
  wear(picker, cyl(0.24, 0.2, 0.36, 0xc8a060, 0, 0.55, -0.28, 8));
  g.add(picker);
  const walk = patrol(picker, spots.slice(0, n).map(([x, z]) => new THREE.Vector3(x + 1.6, 0.1, z + 1.4)), 0.9, 2.2);
  return {
    group: g, anchorY: 4.8,
    update(t, dt, info) {
      burrMat.userData.uGrowth.value = info.status === 'ready' ? 1 : 0.4 + info.progress * 0.6;
      fallen.visible = info.status === 'ready' || info.worker;
      picker.visible = info.worker;
      if (info.worker) walk(t, dt, info.status === 'working');
    },
  };
};

// --------------------------------------------------- chestnut confectioner --

/**
 * A stone shop with a green awning; a copper cauldron of syrup steams in the
 * yard and the window shows rows of gold-wrapped chestnuts. Tiers add a
 * second storey, a café table and a hanging sign.
 */
export const chestnutConfectioner: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const W = [5.4, 6, 6.8, 7.4][tier], D = 4;
  const H = tier >= 2 ? 5 : 3;
  g.add(box(Math.min(W + 2, 9.8), 0.18, 7.6, 0xd8cfbf, 0, 0, 0));
  g.add(box(W, H, D, 0xe4d6bb, 0, 0.18, -1.6));
  g.add(box(W + 0.1, 0.3, D + 0.1, 0x8b5a2b, 0, 0.18 + H, -1.6));
  g.add(gableRoof(W, 1.2, D, PAL.roofGreen, 0, 0.48 + H, -1.6));
  const fz = -1.6 + D / 2 + 0.02;
  fx.door(1.1, 2, 0x5a3a22, -W / 2 + 1.2, 0.18, fz);
  g.add(panel(2.4, 1.3, PAL.glass, W / 2 - 1.8, 0.9, fz));
  // gold-wrapped chestnuts in the window
  const shelf = new THREE.Group();
  for (let k = 0; k < 10; k++) shelf.add(sphere(0.12, PAL.gold, W / 2 - 2.8 + (k % 5) * 0.48, 1.25 + Math.floor(k / 5) * 0.4, fz + 0.12, 0));
  g.add(shelf);
  if (tier >= 2) for (let i = 0; i < 3; i++) g.add(panel(0.8, 0.9, PAL.glass, -W / 2 + 1.2 + i * (W - 2.4) / 2, 3.4, fz));
  // awning
  const aw = box(W - 0.6, 0.08, 1.2, 0x3f8f4e, 0, 2.45, fz + 0.55);
  aw.rotation.x = 0.3;
  g.add(aw);
  // copper cauldron over a fire
  g.add(box(1.4, 0.6, 1.4, PAL.stoneDark, -1.8, 0.18, 2));
  const fire = box(0.6, 0.2, 0.1, 0xff7a2a, -1.8, 0.35, 2.72);
  fire.castShadow = false;
  g.add(fire);
  g.add(cyl(0.7, 0.55, 0.8, 0xc87533, -1.8, 0.78, 2, 14));
  const syrup = cyl(0.62, 0.62, 0.05, 0x8b4a1e, -1.8, 1.5, 2, 14);
  syrup.castShadow = false;
  g.add(syrup);
  fx.stir(-1.8, 1.55, 2, 0.6);
  const steam = smokePuffs(g, -1.8, 1.7, 2, 3);
  if (tier >= 1) {
    const sign = group(box(0.08, 0.08, 1.2, PAL.metalDark, 0, 0, 0.5), box(0.9, 0.7, 0.08, 0x3f8f4e, 0, -0.55, 1), sphere(0.18, PAL.gold, 0, -0.55, 1.06, 0));
    sign.position.set(-W / 2 + 0.3, 2.9, fz);
    g.add(sign);
  }
  if (tier >= 3) g.add(cyl(0.5, 0.5, 0.06, PAL.white, 2.2, 0.9, 2.2, 12), cyl(0.06, 0.06, 0.72, PAL.metalDark, 2.2, 0.18, 2.2, 6), cyl(0.2, 0.2, 0.5, PAL.red, 1.4, 0.18, 2.2, 8), cyl(0.2, 0.2, 0.5, PAL.red, 3, 0.18, 2.2, 8));
  const cook = equip(makeWorker(PAL.white, PAL.white, 'chef'), 'stir');
  cook.position.set(-0.6, 0.18, 2.1);
  cook.rotation.y = -Math.PI / 2;
  g.add(cook);
  return {
    group: g, anchorY: H + 2.4,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      fire.visible = fx.power > 0.05;
      fire.scale.y = fx.power + Math.sin(t * 13) * 0.3;
      steam(t, a);
      syrup.position.y = 1.48 + Math.sin(t * 3) * 0.02;
      shelf.children.forEach((c, i) => (c.visible = i < 3 + Math.round((info.status === 'ready' ? 1 : info.progress) * 7)));
      cook.visible = info.worker;
      if (info.worker) { if (a) poseWork(cook, t); else poseIdle(cook, t); }
    },
  };
};

// ---------------------------------------------------------------- duck farm --

/**
 * A fenced duck pond with an A-frame coop; ducks paddle in circles and eggs
 * collect in the nesting boxes. Tiers add ducks, a second coop and egg crates.
 */
export const duckFarm: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const yard = box(13.6, 0.12, 11.6, 0x86b84e, 0, 0, 0);
  yard.castShadow = false;
  g.add(yard);
  const PR = [2.6, 3, 3.4, 3.6][tier];
  const rim = cyl(PR + 0.4, PR + 0.4, 0.16, 0xc8b98a, 1.6, 0.06, 0.6, 24);
  rim.castShadow = false;
  const water = cyl(PR, PR, 0.12, 0x4fa9c9, 1.6, 0.14, 0.6, 24);
  water.castShadow = false;
  g.add(rim, water);
  for (let k = 0; k < 7; k++) { const a = k * 0.9; g.add(cone(0.08, 0.9, 0x6f9a3a, 1.6 + Math.cos(a) * (PR + 0.2), 0.1, 0.6 + Math.sin(a) * (PR + 0.2), 4)); }
  const makeDuck = (white: boolean) => {
    const c = white ? PAL.white : 0x8b6a4a;
    const d = group(sphere(0.28, c, 0, 0.22, 0, 1), sphere(0.16, white ? PAL.white : 0x3f7f4e, 0, 0.5, 0.22, 1), box(0.14, 0.05, 0.16, PAL.orange, 0, 0.47, 0.42));
    d.children[0].scale.set(0.8, 0.7, 1.15);
    return d;
  };
  const nd = [4, 6, 8, 10][tier];
  const ducks: THREE.Group[] = [];
  for (let i = 0; i < nd; i++) { const d = makeDuck(i % 3 !== 2); g.add(d); ducks.push(d); }
  // A-frame coop with nesting boxes
  const coop = (x: number, z: number) => {
    const c = group(box(2.8, 0.5, 2, PAL.woodDark, 0, 0, 0), gableRoof(2.8, 1.6, 2, PAL.roofOrange, 0, 0.5, 0, 0.2), panel(0.6, 0.6, 0x3a2a1a, 0, 0.5, 1.02));
    const ramp = box(0.5, 0.06, 1.3, PAL.wood, 0, 0.2, 1.5);
    ramp.rotation.x = -0.35;
    c.add(ramp);
    c.position.set(x, 0.1, z);
    g.add(c);
  };
  coop(-4, -3);
  if (tier >= 2) coop(-4, 1.4);
  const eggs = new THREE.Group();
  for (let k = 0; k < 9; k++) { const egg = sphere(0.1, 0xe6efe8, (k % 3) * 0.24, 0.26 + Math.floor(k / 3) * 0.02, Math.floor(k / 3) * 0.24, 1); egg.scale.y = 1.3; eggs.add(egg); }
  eggs.position.set(-4.6, 0.1, 3.6);
  g.add(box(0.95, 0.2, 0.95, PAL.woodLight, -4.35, 0.1, 3.85), eggs);
  if (tier >= 1) for (let k = 0; k < 3; k++) g.add(box(0.9, 0.35, 0.6, PAL.woodLight, -2.4 + k * 1, 0.1, 4.6));
  g.add(fenceLine(-6.6, -5.6, -1.2, -5.6, PAL.white), fenceLine(1.2, -5.6, 6.6, -5.6, PAL.white), fenceLine(-6.6, 5.6, 6.6, 5.6, PAL.white), fenceLine(-6.6, -5.6, -6.6, 5.6, PAL.white), fenceLine(6.6, -5.6, 6.6, 5.6, PAL.white));
  const keeper = equip(makeWorker(0x3f9fc4, PAL.yellow), 'feed');
  g.add(keeper);
  const walk = patrol(keeper, [new THREE.Vector3(-2.4, 0.1, -3), new THREE.Vector3(-2.4, 0.1, 3.6)], 0.9, 2, Math.PI / 2);
  return {
    group: g, anchorY: 3.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      ducks.forEach((d, i) => {
        const r = PR * (0.35 + (i % 3) * 0.22), sp = (a ? 0.35 : 0.12) * (i % 2 ? 1 : -1), ang = t * sp + i * 2.1;
        d.position.set(1.6 + Math.cos(ang) * r, 0.12 + Math.sin(t * 3 + i) * 0.02, 0.6 + Math.sin(ang) * r);
        d.rotation.y = -ang + (sp > 0 ? 0 : Math.PI);
        // tips up to feed now and then
        const dip = Math.max(0, Math.sin(t * 0.55 + i * 2.6) * 6 - 5);
        d.rotation.x = dip * 1.1;
      });
      eggs.children.forEach((c, i) => (c.visible = i < 2 + Math.round((info.status === 'ready' ? 1 : info.progress) * 7)));
      keeper.visible = info.worker;
      if (info.worker) walk(t, dt, a);
    },
  };
};

// ------------------------------------------------------------- noodle house --

/**
 * A whitewashed house with a red tile roof; long strands of noodles hang to
 * dry on wooden racks in the yard and sway in the lake breeze. Tiers add
 * racks, a flour store and a blue-shuttered upper floor.
 */
export const noodleHouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const W = [5, 5.6, 6.2, 6.8][tier], D = 3.8;
  const H = tier >= 3 ? 4.6 : 2.8;
  g.add(box(9.6, 0.15, 7.6, 0xe8dcc0, 0, 0, 0));
  g.add(box(W, H, D, PAL.white, -0.8, 0.15, -1.8));
  g.add(gableRoof(W, 1.2, D, PAL.red, -0.8, 0.15 + H, -1.8));
  const fz = -1.8 + D / 2 + 0.02;
  fx.door(1, 1.9, PAL.roofBlue, -0.8 - W / 4, 0.15, fz);
  g.add(panel(1, 0.9, PAL.glass, -0.8 + W / 4, 1.1, fz), panel(1.2, 0.9, PAL.roofBlue, -0.8 + W / 4, 1.1, fz - 0.01));
  if (tier >= 3) for (const x of [-W / 4, W / 4]) g.add(panel(0.9, 0.8, PAL.glass, -0.8 + x, 3.2, fz));
  // drying racks with hanging strands
  const strandMat = makeSwayMaterial(0xf5d66e, 0.06);
  const nr = [1, 2, 2, 3][tier];
  const strands = new THREE.Group();
  for (let r = 0; r < nr; r++) {
    const z = 1.3 + r * 1.15;
    g.add(box(0.1, 1.9, 0.1, PAL.wood, -1.7, 0.15, z), box(0.1, 1.9, 0.1, PAL.wood, 3.8, 0.15, z), box(5.6, 0.08, 0.08, PAL.woodDark, 1.05, 2.0, z)); // clear of the cart's bay on the left
    for (let k = 0; k < 24; k++) {
      const s = box(0.11, 1.2, 0.05, strandMat, -1.5 + k * 0.22, 0.82, z);
      s.castShadow = false;
      strands.add(s);
    }
  }
  g.add(strands);
  // flour sacks and the kneading table
  g.add(box(1.4, 0.8, 0.7, PAL.woodLight, 3.2, 0.15, -2.6));
  for (let k = 0; k < (tier >= 1 ? 4 : 2); k++) g.add(cyl(0.26, 0.3, 0.55, PAL.white, 3.6 - (k % 2) * 0.6, 0.15 + Math.floor(k / 2) * 0.5, -0.9, 8));
  const cook = equip(makeWorker(0xf0d78a, PAL.white, 'chef'), 'knead');
  cook.position.set(3.2, 0.15, -1.9);
  cook.rotation.y = Math.PI;
  g.add(cook);
  return {
    group: g, anchorY: H + 2.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const fill = info.status === 'ready' ? 1 : info.progress;
      strands.children.forEach((s, i) => (s.visible = (i % 24) / 24 < 0.25 + fill * 0.75));
      cook.visible = info.worker;
      if (info.worker) { if (info.status === 'working') poseWork(cook, t); else poseIdle(cook, t); }
    },
  };
};

// --------------------------------------------------------------- tea garden --

/**
 * Terraced rows of round tea bushes stepping up the slope, with pickers who
 * carry baskets on their backs. New shoots brighten as the cycle runs.
 * Tiers add terraces, a shelter and a basket store.
 */
export const teaGarden: ModelFactory = (tier, _stage, quality) => {
  const g = new THREE.Group();
  const rows = [3, 4, 5, 6][tier];
  const rowD = 2.0, W = 14.6;
  const z0 = -6.5;
  const bushGeo = new THREE.SphereGeometry(0.55, 8, 6); bushGeo.scale(1, 0.75, 1);
  const tipGeo = new THREE.SphereGeometry(0.5, 7, 5); tipGeo.scale(1, 0.35, 1);
  const per = quality >= 2 ? 13 : 10;
  const bushes = instanced(bushGeo, makeSwayMaterial(0x2f7a2f, 0.02, false, 'evergreen'), rows * per);
  const tipMat = makeGrowMaterial(0x8fd14f);
  const tips = instanced(tipGeo, tipMat, rows * per);
  let i = 0;
  for (let r = 0; r < rows; r++) {
    const z = z0 + r * rowD, y = 0.1 + (rows - 1 - r) * 0.35;
    const step = box(W, y + 0.2, rowD, 0x7a5a3a, 0, 0, z);
    step.castShadow = false;
    g.add(step, box(W, 0.06, 0.4, 0x8fae4a, 0, y + 0.2, z + rowD / 2 - 0.2));
    for (let k = 0; k < per; k++) {
      const x = -W / 2 + 0.6 + (k * (W - 1.2)) / (per - 1);
      put(bushes, i, x, y + 0.55, z - 0.2, k, 1);
      put(tips, i, x, y + 0.86, z - 0.2, k, 0.9);
      i++;
    }
  }
  g.add(bushes, tips);
  const zEnd = z0 + rows * rowD - rowD / 2;
  if (tier >= 1) {
    const shelter = group(box(0.12, 2, 0.12, PAL.wood, -1, 0, -0.8), box(0.12, 2, 0.12, PAL.wood, 1, 0, -0.8), box(0.12, 2, 0.12, PAL.wood, -1, 0, 0.8), box(0.12, 2, 0.12, PAL.wood, 1, 0, 0.8), gableRoof(2.3, 0.8, 1.9, PAL.roofGreen, 0, 2, 0, 0.15));
    shelter.position.set(5.8, 0.1, zEnd + 1.6);
    g.add(shelter);
  }
  const baskets = new THREE.Group();
  for (let k = 0; k < 6; k++) baskets.add(cyl(0.3, 0.22, 0.45, 0xc8a060, (k % 3) * 0.7, Math.floor(k / 3) * 0.45, 0, 9));
  baskets.position.set(-6.4, 0.1, zEnd + 1.4);
  g.add(baskets);
  if (tier >= 2) g.add(box(2.4, 1.6, 1.6, PAL.woodLight, 2.8, 0.1, zEnd + 1.5), gableRoof(2.4, 0.7, 1.6, PAL.roofOrange, 2.8, 1.7, zEnd + 1.5));
  const pickers: { w: THREE.Group; walk: ReturnType<typeof patrol> }[] = [];
  for (let p = 0; p < (tier >= 2 ? 2 : 1); p++) {
    const w = makeWorker(p ? 0xd94f6a : 0x4f9a3a, p ? PAL.white : PAL.yellow);
    wear(w, cyl(0.26, 0.2, 0.45, 0xc8a060, 0, 0.55, -0.3, 9));
    g.add(w);
    const rz = z0 + (p ? 2 : 1) * rowD + rowD / 2 - 0.2, ry = 0.1 + (rows - 1 - (p ? 2 : 1)) * 0.35 + 0.2;
    pickers.push({ w, walk: patrol(w, [new THREE.Vector3(-6, ry, rz), new THREE.Vector3(6, ry, rz)], 0.6, 2.5, Math.PI) });
  }
  return {
    group: g, anchorY: 3.8,
    update(t, dt, info) {
      tipMat.userData.uGrowth.value = info.status === 'ready' ? 1 : 0.3 + info.progress * 0.7;
      baskets.children.forEach((b, k) => (b.visible = k < 2 + Math.round((info.status === 'ready' ? 1 : info.progress) * 4)));
      for (const p of pickers) { p.w.visible = info.worker; if (info.worker) p.walk(t, dt, info.status === 'working'); }
    },
  };
};

// -------------------------------------------------------------- tea factory --

/**
 * A white highland factory with green trim and a long withering loft; a
 * conveyor carries leaves into the rolling hall, the chimney steams and a
 * tulip tea glass crowns the roof. Tiers add the loft, a silo and a lorry bay.
 */
export const teaFactory: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const W = [6, 6.8, 7.6, 8.4][tier], D = 4.2;
  g.add(box(Math.min(W + 1.4, 9.8), 0.18, 7.8, PAL.asphalt, 0, 0, 0));
  g.add(box(W, 3.6, D, PAL.white, 0, 0.18, -1.6));
  g.add(box(W + 0.1, 0.35, D + 0.1, 0x3f8f4e, 0, 3.78, -1.6));
  g.add(gableRoof(W, 1.1, D, 0x3f8f4e, 0, 4.13, -1.6));
  const fz = -1.6 + D / 2 + 0.02;
  fx.door(1.8, 2.3, PAL.metalDark, -W / 4, 0.18, fz, 0, 'roll');
  fx.gears(W / 2 + 0.02, 1.5, -0.8, Math.PI / 2, [{ r: 0.68, color: 0x3f8f4e }, { r: 0.42, at: 0.9 }, { r: 0.5, at: 0.05, color: PAL.metal }]);
  fx.belt(-W / 2 - 0.1, 1.32, 1.2, 3.1, 0.7, Math.PI / 2, 1.5);
  for (let k = 0; k < 3; k++) g.add(panel(0.8, 0.8, PAL.glass, W / 8 + k * 1, 1.8, fz));
  if (tier >= 1) {
    // withering loft with slatted sides
    g.add(box(W * 0.6, 1.3, D * 0.8, PAL.cream, -W * 0.15, 5.0, -1.6));
    for (let k = 0; k < 6; k++) g.add(box(0.08, 1.1, D * 0.82, 0x3f8f4e, -W * 0.45 + 0.3 + k * (W * 0.6 - 0.6) / 5, 5.1, -1.6));
    g.add(gableRoof(W * 0.6, 0.7, D * 0.8, 0x3f8f4e, -W * 0.15, 6.3, -1.6, 0.15));
  }
  g.add(cyl(0.3, 0.38, 3, PAL.metal, W / 2 - 0.6, 4.1, -3.1, 10));
  const steam = smokePuffs(g, W / 2 - 0.6, 7.2, -3.1, 4);
  // tea glass on the roof
  const glassY = tier >= 1 ? 6.95 : 5.25, gx = tier >= 1 ? W * 0.3 : 0;
  const glass = group(cyl(0.45, 0.55, 0.06, PAL.red, 0, 0, 0, 12), cyl(0.28, 0.2, 0.45, 0xa33a1e, 0, 0.06, 0, 10), cyl(0.36, 0.28, 0.45, 0xa33a1e, 0, 0.5, 0, 10));
  glass.position.set(gx, glassY, -1.6);
  g.add(glass);
  // leaf conveyor into the side door
  g.add(box(0.8, 0.12, 3.2, PAL.metalDark, -W / 2 - 0.1, 1.2, 1.2));
  g.add(box(0.1, 1.1, 0.1, PAL.metalDark, -W / 2 - 0.1, 0.18, 2.6));
  const leaves: THREE.Mesh[] = [];
  for (let k = 0; k < 6; k++) { const l = box(0.5, 0.12, 0.35, 0x4f9a3a, -W / 2 - 0.1, 1.32, 0); l.castShadow = false; g.add(l); leaves.push(l); }
  if (tier >= 2) g.add(cyl(0.9, 0.9, 3.4, PAL.metal, W / 2 - 1.1, 0.18, 1.8, 12), cone(0.92, 0.6, PAL.metalDark, W / 2 - 1.1, 3.58, 1.8, 12));
  if (tier >= 3) for (let k = 0; k < 4; k++) g.add(box(0.8, 0.6, 0.6, 0xa33a1e, -0.6 + (k % 2) * 0.9, 0.18 + Math.floor(k / 2) * 0.6, 2.6));
  const op = equip(makeWorker(0x3f8f4e, PAL.white, 'cap'), 'check');
  g.add(op);
  const walk = patrol(op, [new THREE.Vector3(-W / 2 + 1, 0.18, 3.2), new THREE.Vector3(W / 2 - 2.4, 0.18, 3.2)], 1, 2, Math.PI);
  return {
    group: g, anchorY: 7.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      leaves.forEach((l, i) => { l.visible = fx.power > 0.02; l.position.z = 2.6 - ((fx.clock * 0.5 + i / 6) % 1) * 3; });
      steam(t, a);
      op.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};
