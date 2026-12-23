import * as THREE from 'three';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial, makeSwayMaterial } from '../shaders';
import { equip, makeCow, makeWorker, patrol, wander } from './characters';
import { Machinery } from './machines';
import type { ModelFactory } from './types';

// --------------------------------------------------------------- cow barn ---

export const cowBarn: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const bx = -4.5;
  const w = [5, 5.5, 6.5, 7.5][tier];
  g.add(box(w + 0.6, 0.25, 5, PAL.stone, bx, 0, 0));
  g.add(box(w, 3, 4.4, PAL.red, bx, 0.25, 0));
  g.add(gableRoof(w, 2, 4.4, PAL.white, bx, 3.25, 0, 0.3));
  g.add(gableRoof(w - 0.2, 1.9, 4.5, PAL.redDark, bx, 3.28, 0, 0.3));
  fx.door(2, 2.1, PAL.redDark, bx, 0.25, 2.22, 0, 'barn');
  fx.vane(bx, 5.2, 0);
  g.add(panel(0.9, 0.9, PAL.white, bx, 3.6, 2.25));
  if (tier >= 2) g.add(cyl(0.9, 0.9, 5.5, PAL.metal, bx - w / 2 - 1.2, 0, -1, 12), roundSphere(0.92, PAL.metalDark, bx - w / 2 - 1.2, 5.5, -1, 12));
  // hay bales
  for (let i = 0; i < 2 + tier; i++) {
    const h = cyl(0.55, 0.55, 0.9, PAL.yellow, bx - w / 2 + 0.6 + i * 1.2, 0.55, 3.2, 10);
    h.rotation.z = Math.PI / 2;
    h.position.y = 0.55;
    g.add(h);
  }
  // pasture
  const px0 = -0.5, px1 = 8.5, pz0 = -4.5, pz1 = 4.5;
  g.add(fenceLine(px0, pz0, 2.7, pz0, PAL.white), fenceLine(5.3, pz0, px1, pz0, PAL.white), fenceLine(px1, pz0, px1, pz1, PAL.white), fenceLine(px0, pz1, px1, pz1, PAL.white), fenceLine(px0, pz0, px0, -1.2, PAL.white), fenceLine(px0, 1.2, px0, pz1, PAL.white));
  // water trough
  g.add(box(2, 0.6, 0.7, PAL.wood, 7, 0, -3.6), box(1.8, 0.05, 0.5, PAL.water, 7, 0.56, -3.6));
  const cows: ((t: number, dt: number) => void)[] = [];
  const n = [2, 3, 5, 7][tier];
  for (let i = 0; i < n; i++) {
    const c = makeCow();
    c.scale.setScalar(0.85);
    g.add(c);
    cows.push(wander(c, px0 + 1.2, px1 - 1.2, pz0 + 1.2, pz1 - 1.2, 0.5));
  }
  const farmer = equip(makeWorker(PAL.roofGreen, PAL.yellow), 'feed');
  // rounds inside the pasture: gate, trough, far corner — never through the barn or a fence
  const walk = patrol(farmer, [new THREE.Vector3(0.6, 0, 0), new THREE.Vector3(6.6, 0, -2.7), new THREE.Vector3(7.4, 0, 3.2), new THREE.Vector3(1, 0, 3.4)], 1.1, 2.2);
  return {
    group: g, anchorY: 6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      for (const c of cows) c(t, dt);
      farmer.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// -------------------------------------------------------------- creamery ---

export const creamery: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [4.5, 5.5, 6.5, 7.5][tier];
  g.add(box(w + 3, 0.2, 5, PAL.stone, 0.8, 0, 0.3));
  g.add(box(w, 3, 3.8, PAL.white, 0, 0.2, 0));
  g.add(box(w + 0.05, 0.5, 3.85, PAL.roofBlue, 0, 0.2, 0));
  g.add(gableRoof(w, 1.3, 3.8, PAL.roofBlue, 0, 3.2, 0));
  fx.door(1, 1.8, PAL.roofBlue, -w / 4, 0.2, 1.92);
  g.add(panel(1.4, 0.9, PAL.glass, w / 5, 1.2, 1.92));
  // sign: cheese wedge
  const wedge = cyl(0.5, 0.5, 0.3, PAL.yellow, 0, 0, 0, 3);
  wedge.rotation.x = Math.PI / 2;
  const sign = group(box(1.3, 0.8, 0.1, PAL.roofBlue, 0, 0, 0), wedge);
  wedge.position.set(0, 0.4, 0.12);
  sign.position.set(0, 3.3, 2.0);
  g.add(sign);
  const tanks = [1, 2, 3, 4][tier];
  const tankMeshes: THREE.Object3D[] = [];
  for (let i = 0; i < tanks; i++) {
    const t = group(cyl(0.75, 0.75, 2.8, PAL.metal, 0, 0, 0, 14), roundSphere(0.76, PAL.metal, 0, 2.8, 0, 12), cyl(0.1, 0.1, 0.4, PAL.metalDark, 0, 3.4, 0, 6));
    t.position.set(w / 2 + 1 + (i % 2) * 1.7, 0.2, -1 + Math.floor(i / 2) * 1.8);
    fx.agitator(0, 3.72, 0, t);
    g.add(t);
    tankMeshes.push(t);
  }
  // cheese wheels stacked by the door
  for (let i = 0; i < 3 + tier; i++) g.add(cyl(0.4, 0.4, 0.25, PAL.yellow, -w / 2 + 0.6 + (i % 3) * 0.85, 0.2 + Math.floor(i / 3) * 0.26, 2.6, 12));
  const maker = equip(makeWorker(PAL.white, PAL.roofBlue, 'cap'), 'check');
  g.add(maker);
  const walk = patrol(maker, [new THREE.Vector3(-w / 4, 0.2, 2.7), new THREE.Vector3(w / 2 + 0.5, 0.2, 1.5)], 1, 2.5, Math.PI);
  return {
    group: g, anchorY: 5.5,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      tankMeshes.forEach((m, i) => (m.scale.y = a ? 1 + Math.sin(t * 6 + i) * 0.01 : 1));
      maker.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// --------------------------------------------------------------- orchard ---

export const orchard: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const cols = [3, 3, 4, 4][tier], rows = [2, 3, 3, 4][tier];
  const sp = 3.6;
  const grass = box(cols * sp + 1.5, 0.12, rows * sp + 1.5, PAL.grassDark, 0, 0, 0);
  grass.castShadow = false;
  g.add(grass);
  const foliageMat = makeSwayMaterial(PAL.leafDark, 0.04);
  const foliageGeo = crownGeometry(1.4);
  const appleMat = makeGrowMaterial(PAL.apple);
  const appleGeo = new THREE.SphereGeometry(0.17, 8, 6);
  const treeCount = cols * rows;
  const apples = new THREE.InstancedMesh(appleGeo, appleMat, treeCount * 9);
  const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount * 2);
  const trunk = new THREE.InstancedMesh(trunkGeometry(0.15, 0.25, 1.7, 3, 0.6), mat(PAL.trunk), treeCount);
  const m4 = new THREE.Matrix4();
  let ai = 0, fi = 0, ti = 0;
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = (c - (cols - 1) / 2) * sp, z = (r - (rows - 1) / 2) * sp;
    m4.makeTranslation(x, 0.1, z);
    trunk.setMatrixAt(ti++, m4);
    m4.makeTranslation(x, 2.4, z); foliage.setMatrixAt(fi++, m4);
    m4.compose(new THREE.Vector3(x + 0.4, 2.9, z - 0.2), new THREE.Quaternion(), new THREE.Vector3(0.75, 0.75, 0.75)); foliage.setMatrixAt(fi++, m4);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + Math.random();
      const y = 1.9 + Math.random() * 1.3;
      const rr = 1.2 + Math.random() * 0.15;
      m4.makeTranslation(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr);
      apples.setMatrixAt(ai++, m4);
    }
  }
  for (const im of [apples, foliage, trunk]) { im.castShadow = true; im.receiveShadow = true; g.add(im); }
  // fence + crates
  const hw = (cols * sp) / 2 + 1, hd = (rows * sp) / 2 + 1;
  g.add(fenceLine(-hw, -hd, hw, -hd, PAL.wood), fenceLine(-hw, hd, -1.2, hd, PAL.wood), fenceLine(1.2, hd, hw, hd, PAL.wood), fenceLine(-hw, -hd, -hw, hd, PAL.wood), fenceLine(hw, -hd, hw, hd, PAL.wood));
  for (let i = 0; i < 4; i++) {
    g.add(box(0.7, 0.5, 0.7, PAL.plank, hw + 1 + (i % 2) * 0.8, 0, -1 + Math.floor(i / 2) * 0.8));
    for (let k = 0; k < 3; k++) g.add(sphere(0.15, PAL.apple, hw + 0.85 + (i % 2) * 0.8 + k * 0.15, 0.55, -1 + Math.floor(i / 2) * 0.8, 0));
  }
  // ladder & picker
  const picker = equip(makeWorker(PAL.orange, PAL.yellow), 'pick');
  g.add(picker);
  const pts: THREE.Vector3[] = [];
  for (let c = 0; c < cols; c++) pts.push(new THREE.Vector3((c - (cols - 1) / 2) * sp + 1.6, 0.06, ((c % 2) - 0.5) * sp * 0.8));
  const walk = patrol(picker, pts, 1.1, 2.5);
  return {
    group: g, anchorY: 5,
    update(t, dt, info) {
      const target = info.status === 'working' ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0;
      const u = appleMat.userData.uGrowth;
      u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 5);
      picker.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// ---------------------------------------------------------------- juicer ---

export const juicer: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [5.5, 6.5, 7.5, 8.5][tier];
  // yard: building in front, a row of juice tanks behind it
  g.add(box(w + 3, 0.2, 9, PAL.asphalt, 0, 0, -0.5));
  g.add(box(w, 3.6, 4.2, PAL.cream, 0, 0.2, 0));
  g.add(box(w + 0.1, 0.4, 4.3, PAL.orange, 0, 3.8, 0));
  for (let i = 0; i < 3; i++) g.add(box(w / 3 - 0.2, 0.9, 4.1, PAL.roofGray, -w / 3 + i * (w / 3), 4.2, 0));
  fx.door(2.2, 2.4, PAL.metalDark, -w / 4, 0.2, 2.12, 0, 'roll');
  fx.gears(w / 2 + 0.02, 1.35, 0.95, Math.PI / 2, [{ r: 0.72, color: PAL.orange }, { r: 0.42, at: 0.85 }, { r: 0.56, at: 0.1, color: PAL.metal }]);
  fx.vent(-w / 3, 5.1, 0, 1.3);
  fx.belt(-w / 4, 0.81, 3.3, 3.9, 0.72, 0, 2.1);
  for (let i = 0; i < 3; i++) g.add(panel(0.9, 0.9, PAL.glass, w / 6 + i * 1.1, 1.6, 2.12));
  // logo: orange bottle
  const bottle = group(cyl(0.35, 0.35, 0.9, PAL.orange, 0, 0, 0, 10), cyl(0.12, 0.3, 0.35, PAL.orange, 0, 0.9, 0, 10), cyl(0.13, 0.13, 0.15, PAL.white, 0, 1.25, 0, 8));
  bottle.position.set(w / 2 - 0.9, 5.1, 1.2);
  g.add(bottle);
  const tanks: THREE.Group[] = [];
  const n = [2, 3, 4, 5][tier];
  for (let i = 0; i < n; i++) {
    const t = group(cyl(0.9, 0.9, 3.6, PAL.orange, 0, 0, 0, 14), cone(0.92, 0.6, PAL.metal, 0, 3.6, 0, 14), box(0.15, 3.6, 0.15, PAL.metalDark, 0.95, 0, 0));
    t.position.set(-w / 2 + 0.9 + i * 2, 0.2, -3.35);
    g.add(t);
    tanks.push(t);
  }
  g.add(box(w - 1, 0.3, 0.3, PAL.metal, 0, 3.0, -2.25));
  const bottles: THREE.Mesh[] = [];
  g.add(box(4, 0.6, 0.8, PAL.metalDark, -w / 4, 0.2, 3.3));
  for (let i = 0; i < 6; i++) { const b = cyl(0.12, 0.12, 0.4, PAL.orange, 0, 0.8, 3.3, 8); g.add(b); bottles.push(b); }
  const op = equip(makeWorker(PAL.orange, PAL.white, 'cap'), 'check');
  g.add(op);
  const walk = patrol(op, [new THREE.Vector3(-w / 2 + 0.5, 0.2, 4.1), new THREE.Vector3(0.5, 0.2, 4.1)], 1, 2, Math.PI);
  return {
    group: g, anchorY: 6.5,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      bottles.forEach((b, i) => { b.visible = fx.power > 0.02; b.position.x = -w / 4 - 1.8 + ((fx.clock * 0.6 + i / 6) % 1) * 3.6; });
      tanks.forEach((tk, i) => (tk.rotation.y = a ? Math.sin(t * 10 + i) * 0.01 : 0));
      op.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// ------------------------------------------------------- construction site --

/** Placeholder for unbuilt plots: dug earth, stakes, scaffolding and a sign. */
export function constructionSite(radius: number, locked: boolean) {
  const g = new THREE.Group();
  const r = Math.min(5, Math.max(2.6, radius * 0.5));
  if (locked) {
    // v0.33: a surveyed plot waiting for its owner: mown stripes, staked corners, a rope and a plan board
    const n = Math.max(4, Math.round(r * 1.4));
    for (let i = 0; i < n; i++) {
      const s = box(r * 1.8 / n, 0.08, r * 1.6, i % 2 ? 0x84b552 : 0x96c260, -r * 0.9 + (i + 0.5) * (r * 1.8 / n), 0, 0);
      s.castShadow = false; g.add(s);
    }
    for (const [x, z] of [[-r * 0.9, -r * 0.8], [r * 0.9, -r * 0.8], [-r * 0.9, r * 0.8], [r * 0.9, r * 0.8]]) {
      g.add(box(0.14, 0.75, 0.14, PAL.woodLight, x, 0, z), box(0.16, 0.16, 0.16, PAL.red, x, 0.75, z));
    }
    for (const z of [-r * 0.8, r * 0.8]) { const rope = box(r * 1.8, 0.04, 0.04, 0xefe3c2, 0, 0.55, z); rope.castShadow = false; g.add(rope); }
    for (const x of [-r * 0.9, r * 0.9]) { const rope = box(0.04, 0.04, r * 1.6, 0xefe3c2, x, 0.55, 0); rope.castShadow = false; g.add(rope); }
    // a few wildflowers that have moved in meanwhile
    const fc = [0xffffff, PAL.yellow, PAL.pink, 0xb18be0];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4, rr = r * (0.25 + ((i * 37) % 10) / 16);
      const fx = Math.cos(a) * rr * 0.8, fz = Math.sin(a) * rr * 0.6;
      const stem = cyl(0.025, 0.03, 0.4, 0x5f9a45, fx, 0.04, fz, 4), leaf = box(0.18, 0.03, 0.07, 0x6fae4a, fx + 0.06, 0.16, fz);
      const f = sphere(0.12, fc[i % fc.length], fx, 0.46, fz, 0);
      for (const m of [stem, leaf, f]) { m.castShadow = false; g.add(m); }
    }
    const post = group(cyl(0.07, 0.07, 1.3, PAL.woodDark, -0.5, 0, 0, 6), cyl(0.07, 0.07, 1.3, PAL.woodDark, 0.5, 0, 0, 6));
    const board = group(box(1.35, 0.75, 0.08, PAL.woodLight, 0, 0, 0), box(1.1, 0.55, 0.04, 0xf6eedb, 0, 0.1, 0.05), box(0.5, 0.06, 0.02, 0x6f8fb8, -0.1, 0.45, 0.08), box(0.7, 0.04, 0.02, 0xb8ac90, 0, 0.3, 0.08), box(0.55, 0.04, 0.02, 0xb8ac90, -0.07, 0.2, 0.08));
    board.position.y = 0.85;
    post.add(board);
    post.position.set(r * 0.55, 0, r * 0.98);
    g.add(post);
    return g;
  }
  const ground = box(r * 1.8, 0.1, r * 1.6, PAL.dirt, 0, 0, 0);
  ground.castShadow = false;
  g.add(ground);
  const c = PAL.orange;
  for (const [x, z] of [[-r * 0.9, -r * 0.8], [r * 0.9, -r * 0.8], [-r * 0.9, r * 0.8], [r * 0.9, r * 0.8]]) g.add(box(0.15, 1, 0.15, PAL.woodLight, x, 0, z));
  for (const z of [-r * 0.8, r * 0.8]) { const tape = box(r * 1.8, 0.08, 0.04, c, 0, 0.8, z); tape.castShadow = false; g.add(tape); }
  for (const x of [-r * 0.9, r * 0.9]) { const tape = box(0.04, 0.08, r * 1.6, c, x, 0.8, 0); tape.castShadow = false; g.add(tape); }
  if (!locked) {
    // scaffolding frame and lumber
    for (const x of [-1.2, 1.2]) for (const z of [-0.8, 0.8]) g.add(box(0.12, 2.6, 0.12, PAL.woodLight, x, 0, z));
    g.add(box(2.6, 0.12, 1.8, PAL.plank, 0, 1.3, 0), box(2.6, 0.12, 1.8, PAL.plank, 0, 2.6, 0));
    for (let i = 0; i < 4; i++) g.add(box(2.2, 0.15, 0.25, PAL.woodLight, -r * 0.4, 0.1 + i * 0.15, r * 0.4));
    g.add(sphere(0.5, PAL.dirtDark, r * 0.4, 0.1, -r * 0.3, 0));
  }
  const post = cyl(0.08, 0.08, 1.6, PAL.woodDark, r * 0.6, 0, r * 0.95, 6);
  const board = box(1.3, 0.8, 0.08, locked ? PAL.stone : PAL.yellow, r * 0.6, 1.2, r * 1.0);
  g.add(post, board);
  return g;
}


