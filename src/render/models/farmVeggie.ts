import * as THREE from 'three';
import { box, cyl, gableRoof, group, panel, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial, makeSwayMaterial } from '../shaders';
import { makeWorker, patrol, poseWork } from './characters';
import { smokePuffs } from './farmCore';
import type { ModelFactory } from './types';

const TOMATO = 0xe8412c;

// ------------------------------------------------------------- greenhouse ---

/**
 * Glass greenhouses with rows of tomato plants. Tiers add houses, a rain tank
 * and roof vents; tomatoes swell with the production cycle.
 */
export const greenhouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const houses = [1, 2, 2, 3][tier];
  const len = [6, 6.5, 7.5, 7.5][tier];
  const hw = 3.2;
  const span = houses * (hw + 0.5);
  const x0 = -span / 2 + (hw + 0.5) / 2;

  const slab = box(span + 2.4, 0.18, len + 3, PAL.stone, 0, 0, 0.4);
  slab.castShadow = false;
  g.add(slab);

  const glass = mat(PAL.glass, { opacity: 0.38 });
  const frame = PAL.white;
  const leafMat = makeSwayMaterial(PAL.leaf, 0.03);
  const tomatoMat = makeGrowMaterial(TOMATO);
  const perRow = Math.round(len / 0.9);
  const bushes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.42, 0), leafMat, houses * 2 * perRow);
  const fruits = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 7, 5), tomatoMat, houses * 2 * perRow * 3);
  const stakes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 1.3, 0.05), mat(PAL.woodLight), houses * 2 * perRow);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  let bi = 0, fi = 0;
  const vents: THREE.Mesh[] = [];

  for (let h = 0; h < houses; h++) {
    const cx = x0 + h * (hw + 0.5);
    g.add(box(hw, 0.45, len, PAL.white, cx, 0.18, 0));
    const walls = box(hw - 0.05, 1.9, len - 0.05, glass, cx, 0.63, 0);
    walls.castShadow = false;
    g.add(walls);
    const roof = gableRoof(hw, 1.3, len, PAL.glass, cx, 2.53, 0, 0.05);
    roof.material = glass;
    roof.castShadow = false;
    g.add(roof);
    // white frame: corner posts, ridge and ribs
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.1, 2.35, 0.1, frame, cx + sx * hw / 2, 0.18, sz * len / 2));
    g.add(box(0.12, 0.12, len + 0.1, frame, cx, 3.78, 0));
    const ribs = Math.max(3, Math.round(len / 1.6));
    for (let r = 0; r <= ribs; r++) {
      const z = -len / 2 + (r / ribs) * len;
      for (const sx of [-1, 1]) {
        const rib = box(0.07, 2.06, 0.07, frame, cx + sx * hw * 0.25, 2.15, z);
        rib.rotation.z = sx * 0.89;
        g.add(rib);
      }
    }
    // door on the front gable
    g.add(panel(1, 1.8, PAL.metal, cx, 0.18, len / 2 + 0.05));
    // roof vent that opens while producing
    const vent = box(1.1, 0.06, len * 0.5, glass, 0, 0, 0);
    const pivot = group(vent);
    vent.position.set(0.55, 0, 0);
    pivot.position.set(cx + 0.05, 3.72, 0);
    pivot.rotation.z = -0.68;
    g.add(pivot);
    vents.push(pivot as unknown as THREE.Mesh);
    // two planting rows
    for (const rx of [-0.8, 0.8]) {
      g.add(box(0.7, 0.3, len - 0.8, PAL.soil, cx + rx, 0.18, 0));
      for (let i = 0; i < perRow; i++) {
        const z = -len / 2 + 0.6 + (i / Math.max(1, perRow - 1)) * (len - 1.2);
        m4.compose(v.set(cx + rx, 0.9, z), q, new THREE.Vector3(1, 1.25, 1)); bushes.setMatrixAt(bi, m4);
        m4.makeTranslation(cx + rx + 0.12, 1.05, z - 0.1); stakes.setMatrixAt(bi, m4);
        bi++;
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1 + i;
          m4.makeTranslation(cx + rx + Math.cos(a) * 0.36, 0.7 + k * 0.22, z + Math.sin(a) * 0.36);
          fruits.setMatrixAt(fi++, m4);
        }
      }
    }
  }
  for (const im of [bushes, fruits, stakes]) { im.castShadow = true; im.receiveShadow = true; g.add(im); }

  // rain water tank + pipe
  if (tier >= 1) {
    const tx = span / 2 + 0.9;
    g.add(cyl(0.8, 0.8, 2.4, 0x3f7fb8, tx, 0.18, -len / 2 + 1.2, 14), roundSphere(0.82, 0x2f6aa0, tx, 2.58, -len / 2 + 1.2, 14));
    g.add(box(0.12, 0.12, 1.4, PAL.metalDark, tx - 0.6, 2.2, -len / 2 + 2.2));
  }
  // crates of harvested tomatoes by the door
  const crates: THREE.Group[] = [];
  for (let i = 0; i < 3 + tier; i++) {
    const c = group(box(0.7, 0.45, 0.55, PAL.plank, 0, 0, 0));
    for (let k = 0; k < 4; k++) c.add(sphere(0.13, TOMATO, -0.2 + (k % 2) * 0.4, 0.5, -0.1 + Math.floor(k / 2) * 0.2, 0));
    c.position.set(x0 - 0.6 + (i % 3) * 0.8, 0.18 + Math.floor(i / 3) * 0.5, len / 2 + 1.4);
    g.add(c);
    crates.push(c);
  }
  // gardener walks the front path
  const gardener = makeWorker(0x5aae46, PAL.yellow);
  g.add(gardener);
  const walk = patrol(gardener, [new THREE.Vector3(x0 - 1, 0.18, len / 2 + 0.9), new THREE.Vector3(x0 + span - 2, 0.18, len / 2 + 0.9)], 1, 2.2);

  return {
    group: g, anchorY: 5,
    update(t, dt, info) {
      const working = info.status === 'working';
      const target = working ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0.05;
      const u = tomatoMat.userData.uGrowth;
      u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 5);
      for (const p of vents) p.rotation.z += ((working ? -0.3 : -0.68) - p.rotation.z) * Math.min(1, dt * 2);
      crates.forEach((c, i) => (c.visible = info.status === 'ready' || info.status === 'full' || i < 2));
      gardener.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// ---------------------------------------------------------------- cannery ---

/**
 * Brick factory: cooking kettles, a conveyor of cans, pallets that fill up
 * and (from tier 2) a forklift shuttling pallets out.
 */
export const cannery: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [6, 7, 8, 9][tier];
  const d = 4.6;
  const brick = 0xb5533c;
  g.add(box(w + 5, 0.2, d + 4.5, PAL.asphalt, 0.8, 0, 0.9));
  g.add(box(w, 3.4, d, brick, 0, 0.2, 0));
  g.add(box(w + 0.1, 0.3, d + 0.1, PAL.cream, 0, 3.6, 0));
  // saw-tooth roof
  const teeth = Math.round(w / 2);
  for (let i = 0; i < teeth; i++) {
    const x = -w / 2 + (i + 0.5) * (w / teeth);
    const tooth = box(w / teeth - 0.05, 1.1, d - 0.1, PAL.roofGray, x, 3.9, 0);
    g.add(tooth);
    g.add(panel(w / teeth - 0.25, 0.7, PAL.glass, x, 4.05, d / 2 - 0.02));
  }
  g.add(panel(2.2, 2.4, PAL.metalDark, -w / 4, 0.2, d / 2 + 0.03));
  for (let i = 0; i < 3; i++) g.add(panel(0.8, 0.8, PAL.glass, w / 8 + i * 1.05, 1.7, d / 2 + 0.03));
  // sign: a tomato can
  const logo = group(cyl(0.45, 0.45, 0.9, PAL.metal, 0, 0, 0, 12), cyl(0.46, 0.46, 0.5, TOMATO, 0, 0.2, 0, 12), sphere(0.16, PAL.yellow, 0, 0.45, 0.42, 0));
  logo.position.set(w / 2 - 1, 4.9, 1.2);
  g.add(logo);
  // chimney
  const chx = -w / 2 + 0.8;
  g.add(cyl(0.35, 0.45, 3.4, brick, chx, 3.7, -1.2, 10), cyl(0.42, 0.42, 0.25, PAL.stoneDark, chx, 7.1, -1.2, 10));
  const steam = smokePuffs(g, chx, 7.4, -1.2, 4);
  // cooking kettles on the side
  const kettles: THREE.Group[] = [];
  const nk = [1, 2, 2, 3][tier];
  for (let i = 0; i < nk; i++) {
    const k = group(cyl(0.75, 0.6, 1.5, PAL.metal, 0, 0.6, 0, 14), cyl(0.12, 0.12, 0.6, PAL.metalDark, 0.3, 0, 0.3, 6), cyl(0.12, 0.12, 0.6, PAL.metalDark, -0.3, 0, -0.3, 6), cyl(0.7, 0.7, 0.08, TOMATO, 0, 2.05, 0, 14));
    k.position.set(w / 2 + 1.2, 0.2, -1.4 + i * 1.7);
    g.add(k);
    kettles.push(k);
  }
  g.add(box(0.2, 0.2, Math.max(1, nk * 1.7 - 0.6), PAL.metalDark, w / 2 + 0.4, 2.6, -1.4 + (nk - 1) * 0.85));
  // tall tank from tier 1
  if (tier >= 1) g.add(cyl(0.9, 0.9, 4.2, PAL.white, -w / 2 - 1.3, 0.2, -0.8, 14), roundSphere(0.92, PAL.white, -w / 2 - 1.3, 4.4, -0.8, 14), cyl(0.92, 0.92, 0.6, TOMATO, -w / 2 - 1.3, 2.8, -0.8, 14));
  // conveyor of cans along the front
  const beltLen = w * 0.55;
  const beltX = w / 6;
  g.add(box(beltLen, 0.55, 0.7, PAL.metalDark, beltX, 0.2, d / 2 + 1.1));
  g.add(box(beltLen, 0.06, 0.6, PAL.black, beltX, 0.75, d / 2 + 1.1));
  const cans: THREE.Group[] = [];
  for (let i = 0; i < 7; i++) {
    const c = group(cyl(0.13, 0.13, 0.32, PAL.metal, 0, 0, 0, 8), cyl(0.135, 0.135, 0.16, TOMATO, 0, 0.08, 0, 8));
    c.position.set(0, 0.81, d / 2 + 1.1);
    g.add(c);
    cans.push(c);
  }
  // pallets of finished cans fill up with the cycle
  const pallets: THREE.Group[] = [];
  const np = 2 + tier;
  for (let i = 0; i < np; i++) {
    const p = group(box(1, 0.15, 1, PAL.plank, 0, 0, 0));
    const stack = new THREE.Group();
    for (let k = 0; k < 9; k++) stack.add(cyl(0.14, 0.14, 0.34, k % 2 ? TOMATO : PAL.metal, -0.33 + (k % 3) * 0.33, 0.15, -0.33 + Math.floor(k / 3) * 0.33, 8));
    stack.add(box(0.98, 0.04, 0.98, PAL.cream, 0, 0.5, 0));
    p.add(stack);
    p.userData.stack = stack;
    p.position.set(-w / 2 + 0.7 + i * 1.25, 0.2, d / 2 + 2.6);
    g.add(p);
    pallets.push(p);
  }
  // forklift
  let fork: THREE.Group | undefined;
  if (tier >= 2) {
    fork = group(
      box(1, 0.6, 1.4, PAL.yellow, 0, 0.25, 0), box(0.9, 0.08, 0.9, PAL.black, 0, 1.6, -0.1),
      box(0.06, 1.4, 0.06, PAL.black, 0.4, 0.85, -0.5), box(0.06, 1.4, 0.06, PAL.black, -0.4, 0.85, -0.5),
      box(0.06, 1.4, 0.06, PAL.black, 0.4, 0.85, 0.4), box(0.06, 1.4, 0.06, PAL.black, -0.4, 0.85, 0.4),
      box(0.08, 1.6, 0.08, PAL.metalDark, 0.3, 0.2, 0.75), box(0.08, 1.6, 0.08, PAL.metalDark, -0.3, 0.2, 0.75),
      box(0.12, 0.05, 0.9, PAL.metalDark, 0.25, 0.25, 1.15), box(0.12, 0.05, 0.9, PAL.metalDark, -0.25, 0.25, 1.15),
    );
    for (const [x, z] of [[0.5, 0.45], [-0.5, 0.45], [0.5, -0.45], [-0.5, -0.45]]) { const wh = cyl(0.22, 0.22, 0.15, PAL.black, x, 0.22, z, 10); wh.rotation.z = Math.PI / 2; fork.add(wh); }
    g.add(fork);
  }
  // line operator
  const op = makeWorker(TOMATO, PAL.white, 'cap');
  op.position.set(beltX, 0.2, d / 2 + 1.8);
  op.rotation.y = Math.PI;
  g.add(op);

  return {
    group: g, anchorY: 6.5,
    update(t, _dt, info) {
      const a = info.status === 'working';
      steam(t, a);
      cans.forEach((c, i) => { c.visible = a; c.position.x = beltX - beltLen / 2 + 0.2 + ((t * 0.35 + i / cans.length) % 1) * (beltLen - 0.4); });
      kettles.forEach((k, i) => (k.rotation.y = a ? Math.sin(t * 9 + i) * 0.015 : 0));
      const fill = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0.3;
      pallets.forEach((p, i) => { p.userData.stack.visible = (i + 0.5) / pallets.length <= fill + 0.01 || i === 0; });
      op.visible = info.worker;
      if (info.worker) poseWork(op, a ? t : t * 0.2);
      if (fork) {
        const k = (Math.sin(t * 0.35) + 1) / 2;
        fork.position.set(-w / 2 + 0.6 + k * (w - 1), 0.2, d / 2 + 4.2);
        fork.rotation.y = Math.cos(t * 0.35) > 0 ? Math.PI / 2 : -Math.PI / 2;
      }
    },
  };
};
