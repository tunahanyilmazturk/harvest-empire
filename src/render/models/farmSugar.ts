import * as THREE from 'three';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial, makeSwayMaterial } from '../shaders';
import { equip, makeWorker, patrol, poseIdle, poseWork } from './characters';
import { makeTractor } from './vehicles';
import { Machinery, smokePuffs, turnTo } from './machines';
import type { ModelFactory } from './types';

/** Sugar chain (v0.5): beet field → sugar mill → patisserie, on the east bank. */

const BEET = 0x9b2d5b;
const PINK = 0xf39bb5;
const PINK_DARK = 0xd9719a;
const SUGAR = 0xf8f6f1;

// ------------------------------------------------------------ beet field ---

/**
 * Plots of beet rows: leafy tops sway in the wind, purple roots swell out of the
 * soil with the production cycle. Tiers add plots, a sprinkler and a storage
 * clamp; a worker turns into a harvester tractor that pulls a beet trailer.
 */
export const beetField: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const PW = 6, PD = 5, GAP = 0.9;
  const layouts: [number, number][][] = [
    [[0, 0]],
    [[-(PW + GAP) / 2, 0], [(PW + GAP) / 2, 0]],
    [[-(PW + GAP) / 2, -(PD + GAP) / 2], [(PW + GAP) / 2, -(PD + GAP) / 2], [-(PW + GAP) / 2, (PD + GAP) / 2]],
    [[-(PW + GAP) / 2, -(PD + GAP) / 2], [(PW + GAP) / 2, -(PD + GAP) / 2], [-(PW + GAP) / 2, (PD + GAP) / 2], [(PW + GAP) / 2, (PD + GAP) / 2]],
  ];
  const plots = layouts[tier];
  const ROWS = 5, PER = 9;
  const leafMat = makeSwayMaterial(PAL.leafDark, 0.05, false, 'crop');
  const rootMat = makeGrowMaterial(BEET);
  const leafGeo = new THREE.IcosahedronGeometry(0.32, 0);
  leafGeo.scale(1, 1.5, 0.8);
  leafGeo.translate(0, 0.45, 0);
  const rootGeo = new THREE.SphereGeometry(0.26, 8, 6);
  rootGeo.scale(1, 0.85, 1);
  const n = plots.length * ROWS * PER;
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, n * 2);
  const roots = new THREE.InstancedMesh(rootGeo, rootMat, n);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  let li = 0, ri = 0;
  for (const [cx, cz] of plots) {
    const soil = box(PW, 0.2, PD, PAL.soil, cx, 0, cz);
    soil.castShadow = false;
    g.add(soil);
    for (let r = 0; r < ROWS; r++) {
      const x = cx - PW / 2 + 0.7 + (r / (ROWS - 1)) * (PW - 1.4);
      const ridge = box(0.6, 0.18, PD - 0.4, PAL.soilWet, x, 0.2, cz);
      ridge.castShadow = false;
      g.add(ridge);
      for (let i = 0; i < PER; i++) {
        const z = cz - PD / 2 + 0.45 + (i / (PER - 1)) * (PD - 0.9);
        const jitter = Math.sin(r * 7.1 + i * 3.3) * 0.05;
        m4.makeTranslation(x + jitter, 0.42, z);
        roots.setMatrixAt(ri++, m4);
        for (let k = 0; k < 2; k++) {
          e.set(0.35 * (k ? 1 : -1), r + i * 1.7, 0.25 * (k ? -1 : 1));
          q.setFromEuler(e);
          m4.compose(v.set(x + jitter, 0.38, z), q, sc.set(1, 0.9 + ((r + i + k) % 3) * 0.12, 1));
          leaves.setMatrixAt(li++, m4);
        }
      }
    }
  }
  for (const im of [leaves, roots]) { im.castShadow = true; im.receiveShadow = true; g.add(im); }

  // fence around the plots
  const xs = plots.map((p) => p[0]), zs = plots.map((p) => p[1]);
  const fx0 = Math.min(...xs) - PW / 2 - 0.7, fx1 = Math.max(...xs) + PW / 2 + 0.7;
  const fz0 = Math.min(...zs) - PD / 2 - 0.7, fz1 = Math.max(...zs) + PD / 2 + 0.7;
  const fc = tier >= 3 ? PAL.white : PAL.wood;
  g.add(fenceLine(fx0, fz0, fx1, fz0, fc), fenceLine(fx0, fz1, fx1, fz1, fc), fenceLine(fx0, fz0, fx0, -1.3, fc), fenceLine(fx0, 1.3, fx0, fz1, fc), fenceLine(fx1, fz0, fx1, fz1, fc));

  // tool shed with a beet heap that grows when the harvest is waiting
  const shed = group(box(2.2, 1.6, 1.8, PAL.red, 0, 0, 0), gableRoof(2.2, 0.8, 1.8, PAL.roofGray, 0, 1.6, 0, 0.2), panel(0.8, 1.1, PAL.woodDark, 0, 0, 0.92));
  shed.position.set(fx1 + 1.8, 0, fz0 + 1.6);
  shed.rotation.y = -Math.PI / 2;
  g.add(shed);
  const heap = new THREE.Group();
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4, r = 0.25 + (k % 4) * 0.18;
    heap.add(sphere(0.22, BEET, Math.cos(a) * r, 0.18 + Math.floor(k / 5) * 0.2, Math.sin(a) * r, 0));
  }
  heap.position.set(fx1 + 1.8, 0, fz0 + 3.6);
  g.add(heap);

  // tier 1+: a rotating sprinkler per plot; tier 2+: beet clamp (covered storage pile)
  const sprinklers: THREE.Object3D[] = [];
  if (tier >= 1) {
    for (const [cx, cz] of plots) {
      const s = group(cyl(0.05, 0.05, 1.1, PAL.metalDark, 0, 0, 0, 5), box(1, 0.06, 0.06, PAL.metal, 0, 1.1, 0));
      s.position.set(cx, 0.2, cz);
      g.add(s);
      sprinklers.push(s.children[1]);
    }
  }
  fx.spray(sprinklers.map((s) => [s.parent!.position.x, 1.3, s.parent!.position.z]), { reach: 2, up: 0.5, drop: 1, spin: 2.5 });
  if (tier >= 2) {
    const clamp = group(box(3.4, 0.25, 1.8, PAL.stone, 0, 0, 0), cyl(0.85, 0.85, 3.2, 0x3d5a3a, 0, 0.25, 0, 10));
    (clamp.children[1] as THREE.Mesh).rotation.z = Math.PI / 2;
    clamp.children[1].position.set(0, 0.6, 0);
    clamp.children[1].scale.set(1, 1, 0.75);
    clamp.position.set(fx1 + 2, 0, fz1 - 1.4);
    clamp.rotation.y = Math.PI / 2;
    g.add(clamp);
  }

  // farmer (tiers 0–1) or harvester tractor with trailer (tier 2+), shown when automated
  const farmer = equip(makeWorker(0x8c5a9e, PAL.yellow), 'hoe');
  g.add(farmer);
  const walk = patrol(farmer, [new THREE.Vector3(fx0 + 0.6, 0.2, fz1 + 0.6), new THREE.Vector3(fx1 - 0.6, 0.2, fz1 + 0.6)], 1, 2.5, Math.PI);
  let tractor: ReturnType<typeof makeTractor> | undefined;
  let trailerLoad: THREE.Group | undefined;
  if (tier >= 2) {
    tractor = makeTractor();
    tractor.scale.setScalar(0.85);
    const trailer = group(box(1.2, 0.5, 1.4, PAL.red, 0, 0.45, 0), cyl(0.3, 0.3, 1.5, PAL.black, 0, 0.3, 0, 10));
    (trailer.children[1] as THREE.Mesh).rotation.z = Math.PI / 2;
    trailer.position.set(0, 0, -2.6);
    trailerLoad = new THREE.Group();
    for (let k = 0; k < 8; k++) trailerLoad.add(sphere(0.2, BEET, -0.35 + (k % 3) * 0.35, 1.05, -0.4 + Math.floor(k / 3) * 0.4, 0));
    trailer.add(trailerLoad);
    tractor.add(trailer);
    g.add(tractor);
  }
  let tPhase = 0;

  return {
    group: g, anchorY: 3.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const target = info.status === 'working' ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0.08;
      const u = rootMat.userData.uGrowth;
      u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 5);
      heap.visible = info.status === 'ready' || info.status === 'full';
      for (const s of sprinklers) s.rotation.y = t * 2.5;
      farmer.visible = info.worker && !tractor;
      if (farmer.visible) walk(t, dt, true);
      if (tractor) {
        tractor.visible = info.worker;
        if (tractor.visible) {
          tPhase += dt * 0.05;
          const lane = tPhase % 1;
          const down = Math.floor(tPhase) % 2 === 0;
          const z = down ? fz0 + 1 + (fz1 - fz0 - 2) * lane : fz1 - 1 - (fz1 - fz0 - 2) * lane;
          tractor.position.set(tractor.position.x + ((down ? -0.45 : 0.45) - tractor.position.x) * Math.min(1, dt * 2), 0.2, z);
          turnTo(tractor, down ? 0 : Math.PI, dt);
          for (const w of tractor.userData.wheels) w.rotation.x += dt * 4;
          trailerLoad!.visible = info.progress > 0.3 || info.status === 'ready';
        }
      }
    },
  };
};

// ------------------------------------------------------------ sugar mill ---

/**
 * Sugar mill: a beet hopper feeds a conveyor into the main hall, a rotating
 * diffuser drum, steaming chimney and tall white sugar silos (more per tier).
 * Sacks of sugar stack up on pallets as the cycle completes.
 */
export const sugarMill: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [6, 6.5, 7.5, 8.5][tier];
  const d = 5;
  const wall = 0xd9d4c7;
  // the yard stays inside the footprint at every tier (the hall grows into it)
  g.add(box(13.4, 0.2, 10.2, PAL.asphalt, 0.35, 0, 0.5));
  // main hall with a stepped upper storey
  g.add(box(w, 3.6, d, wall, 0, 0.2, 0));
  g.add(box(w * 0.55, 1.8, d - 1, wall, -w * 0.18, 3.8, -0.3));
  g.add(box(w + 0.1, 0.25, d + 0.1, PAL.roofBlue, 0, 3.8, 0));
  g.add(box(w * 0.55 + 0.1, 0.25, d - 0.9, PAL.roofBlue, -w * 0.18, 5.6, -0.3));
  for (let i = 0; i < 4; i++) g.add(panel(0.9, 0.9, PAL.glass, -w / 2 + 0.9 + i * (w - 1.8) / 3, 2.2, d / 2 + 0.03));
  for (let i = 0; i < 2; i++) g.add(panel(0.8, 0.7, PAL.glass, -w * 0.18 - 0.8 + i * 1.6, 4.4, d / 2 - 0.47));
  fx.door(1.8, 2, PAL.metalDark, w / 2 - 1.4, 0.2, d / 2 + 0.03, 0, 'roll');
  fx.gears(w / 2 + 0.02, 1.3, 1.5, Math.PI / 2, [{ r: 0.66 }, { r: 0.44, at: 1.1, color: PAL.roofBlue }, { r: 0.36, at: 0, color: PAL.metal }], 1.1);
  fx.vent(w * 0.3, 4.05, -1.4, 1.3);
  // sign: a sugar cube
  const cube = box(0.8, 0.8, 0.8, SUGAR, 0, 0, 0);
  cube.rotation.set(0.5, 0.6, 0.2);
  const sign = group(cube);
  sign.position.set(w / 2 - 1, 4.4, 1.5);
  g.add(sign);
  // chimney
  const chx = -w / 2 + 0.7;
  const chH = tier >= 3 ? 6.5 : 5;
  g.add(cyl(0.4, 0.55, chH, PAL.stoneDark, chx, 3.8, -1.6, 10));
  if (tier >= 3) for (const y of [0.25, 0.6]) g.add(cyl(0.44, 0.44 + 0.05, 0.4, PAL.red, chx, 3.8 + chH * y, -1.6, 10));
  const steam = smokePuffs(g, chx, 3.8 + chH + 0.3, -1.6, 5);
  // beet hopper + conveyor up to the hall roof
  const hx = w / 2 + 2.2, hz = -1.2;
  g.add(box(1.6, 1.2, 1.6, PAL.metalDark, hx, 0.2, hz));
  g.add(cone(1.1, 1, PAL.metal, hx, 1.4, hz, 4));
  const hopperBeets = new THREE.Group();
  for (let k = 0; k < 7; k++) hopperBeets.add(sphere(0.2, BEET, hx - 0.35 + (k % 3) * 0.35, 2.25, hz - 0.3 + Math.floor(k / 3) * 0.3, 0));
  g.add(hopperBeets);
  // conveyor rises from the hopper (low, +x) to the hall roof (high, -x)
  const beltLen = 2.6;
  const belt = box(beltLen, 0.15, 0.6, PAL.black, 0, 0, 0);
  const beltG = group(belt, box(beltLen, 0.08, 0.08, PAL.metalDark, 0, 0.12, 0.32), box(beltLen, 0.08, 0.08, PAL.metalDark, 0, 0.12, -0.32));
  beltG.position.set(w / 2 + 0.8, 2.95, hz);
  beltG.rotation.z = -0.58;
  g.add(beltG, box(0.15, 2.5, 0.15, PAL.metalDark, w / 2 + 1.1, 0.2, hz));
  fx.belt(0, 0.15, 0, beltLen, 0.52, Math.PI, 0.72, beltG);
  const beltBeets: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) { const b = sphere(0.14, BEET, 0, 0.2, 0, 0); beltG.add(b); beltBeets.push(b); }
  // diffuser drum on the side (rotates while working)
  const drum = cyl(0.9, 0.9, 3, PAL.metal, 0, 0, 0, 16);
  drum.rotation.z = Math.PI / 2;
  drum.position.y = 0; // turns about its own axis
  const drumG = group(drum, box(0.2, 0.12, 0.2, PAL.yellow, 0, 0.9, 0));
  for (const x of [-1, 0, 1]) drumG.add(cyl(0.93, 0.93, 0.12, PAL.metalDark, x, -0.06, 0, 16).rotateZ(Math.PI / 2) as THREE.Mesh);
  drumG.position.set(0.3, 1.25, -d / 2 - 1.2);
  g.add(drumG, box(0.3, 1, 0.3, PAL.metalDark, -0.9, 0.2, -d / 2 - 1.2), box(0.3, 1, 0.3, PAL.metalDark, 1.5, 0.2, -d / 2 - 1.2));
  // sugar silos (white, conical caps)
  const silos = [1, 1, 2, 3][tier];
  for (let i = 0; i < silos; i++) {
    const sx = -w / 2 - 1.6, sz = -1.8 + i * 2.1;
    g.add(cyl(0.95, 0.95, 4.8, PAL.white, sx, 0.2, sz, 14), cone(1, 0.8, PAL.metal, sx, 5, sz, 14), cyl(0.97, 0.97, 0.3, PINK_DARK, sx, 3.6, sz, 14));
  }
  if (silos > 1) g.add(box(0.2, 0.2, (silos - 1) * 2.1, PAL.metalDark, -w / 2 - 1.6, 5.2, -1.8 + (silos - 1) * 1.05));
  // pallets of sugar sacks that fill with the cycle
  const pallets: THREE.Group[] = [];
  const np = 2 + tier;
  for (let i = 0; i < np; i++) {
    const p = group(box(1, 0.15, 1, PAL.plank, 0, 0, 0));
    const stack = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const sack = box(0.44, 0.22, 0.42, SUGAR, -0.23 + (k % 2) * 0.46, 0.15 + Math.floor(k / 2) * 0.23, 0);
      stack.add(sack);
    }
    stack.add(box(0.2, 0.05, 0.43, 0x6ec1e4, -0.23, 0.6, 0.0));
    p.add(stack);
    p.userData.stack = stack;
    p.position.set(-w / 2 + 0.9 + i * 1.3, 0.2, d / 2 + 1.6);
    g.add(p);
    pallets.push(p);
  }
  // tanker truck parked at tier 2+
  if (tier >= 2) {
    const tank = group(box(1.3, 1, 1.5, PAL.roofBlue, 0, 0.45, 1.6), cyl(0.65, 0.65, 3, PAL.white, 0, 1.15, -0.6, 12));
    (tank.children[1] as THREE.Mesh).rotation.x = Math.PI / 2;
    tank.children[1].position.y = 1.15; // lies on its chassis
    tank.add(box(1, 0.2, 4.2, PAL.metalDark, 0, 0.32, 0));
    for (const [x, z] of [[0.6, 1.6], [-0.6, 1.6], [0.6, -1.4], [-0.6, -1.4]]) { const wh = cyl(0.3, 0.3, 0.2, PAL.black, x, 0.3, z, 10); wh.rotation.z = Math.PI / 2; tank.add(wh); }
    tank.position.set(Math.min(w / 2 + 2.6, 5.7), 0.2, d / 2 + 0.6);
    tank.rotation.y = 0.2;
    g.add(tank);
  }
  // operator by the hopper
  const op = makeWorker(0x4f7fb8, PAL.white, 'cap');
  op.position.set(hx - 1.2, 0.2, hz + 1.3);
  op.rotation.y = -Math.PI / 2;
  g.add(op);

  return {
    group: g, anchorY: 7,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      steam(t, a);
      drumG.rotation.x = fx.clock * 1.2;
      beltBeets.forEach((b, i) => { b.visible = fx.power > 0.02; b.position.x = beltLen / 2 - 0.2 - ((fx.clock * 0.3 + i / beltBeets.length) % 1) * (beltLen - 0.4); });
      hopperBeets.visible = info.status !== 'noInput';
      const fill = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0.3;
      pallets.forEach((p, i) => { p.userData.stack.visible = (i + 0.5) / pallets.length <= fill + 0.01 || i === 0; });
      op.visible = info.worker;
      if (info.worker) { if (a) poseWork(op, t); else poseIdle(op, t); }
    },
  };
};

// ------------------------------------------------------------ patisserie ---

/**
 * Pastel patisserie with a striped awning, a giant cake on the roof, display
 * windows of cakes and café tables. The oven window glows while baking; tiers
 * add a second storey, a delivery van and string lights.
 */
export const patisserie: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [4.6, 5, 5.6, 6.4][tier];
  const d = 4;
  const floors = tier >= 1 ? 2 : 1;
  const H = 2.8;
  g.add(box(Math.min(w + 5, 9.6), 0.15, d + 5, PAL.stone, 0.6, 0, 1));
  g.add(box(w, H * floors, d, 0xf6bfd0, 0, 0.15, 0));
  g.add(box(w + 0.1, 0.35, d + 0.1, PAL.white, 0, 0.15, 0));
  for (let f = 1; f <= floors; f++) g.add(box(w + 0.16, 0.18, d + 0.16, PAL.white, 0, 0.15 + H * f - 0.18, 0));
  g.add(gableRoof(w, 1.4, d, PINK_DARK, 0, 0.15 + H * floors, 0, 0.3));
  // shop front: door + two display windows with little cakes
  fx.door(0.9, 1.9, PAL.woodDark, 0, 0.5, d / 2 + 0.03);
  const ovenGlow = mat(0xffc46b, { emissive: 0x7a3a00 });
  const shopGlass = mat(PAL.glass, { emissive: 0x000000 });
  for (const sx of [-1, 1]) {
    const x = sx * (w / 4 + 0.35);
    g.add(box(1.4, 1.3, 0.08, shopGlass, x, 0.75, d / 2 + 0.02));
    g.add(box(1.5, 0.12, 0.3, PAL.white, x, 0.68, d / 2 + 0.12));
    for (let k = 0; k < 2; k++) {
      const cx = x - 0.35 + k * 0.7;
      g.add(cyl(0.22, 0.22, 0.24, k ? PINK : PAL.cream, cx, 0.82, d / 2 + 0.12, 10), sphere(0.06, PAL.red, cx, 1.1, d / 2 + 0.12, 0));
    }
  }
  // oven window on the side (glows while baking)
  const oven = box(0.08, 0.8, 1.1, ovenGlow, w / 2 + 0.02, 1.1, -0.6);
  g.add(oven);
  g.add(cyl(0.22, 0.26, 1.6, PAL.stoneDark, w / 2 - 0.7, 0.15 + H * floors + 0.4, -1, 8));
  const smoke = smokePuffs(g, w / 2 - 0.7, 0.15 + H * floors + 2.2, -1, 3);
  // upper floor windows with flower boxes
  if (floors > 1) {
    for (const sx of [-1, 1]) {
      const x = sx * (w / 4 + 0.3);
      g.add(panel(0.9, 1, PAL.glass, x, H + 0.7, d / 2 + 0.03));
      g.add(box(1, 0.22, 0.3, PAL.woodDark, x, H + 0.55, d / 2 + 0.15));
      for (let k = 0; k < 3; k++) g.add(sphere(0.12, [PAL.red, PAL.yellow, PINK][k], x - 0.3 + k * 0.3, H + 0.85, d / 2 + 0.18, 0));
    }
  }
  // striped awning over the shop front
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const a = box(w / stripes, 0.06, 1.1, i % 2 ? PAL.white : PINK, -w / 2 + (i + 0.5) * (w / stripes), 2.25, d / 2 + 0.5);
    a.rotation.x = 0.35;
    g.add(a);
  }
  for (let i = 0; i < stripes; i++) g.add(cone(w / stripes / 2, 0.22, i % 2 ? PAL.white : PINK, -w / 2 + (i + 0.5) * (w / stripes), 1.85, d / 2 + 1.0, 3).rotateX(Math.PI) as THREE.Mesh);
  // giant cake on the roof (spins slowly from tier 3)
  const cake = new THREE.Group();
  cake.add(cyl(0.9, 0.9, 0.55, PAL.cream, 0, 0, 0, 16), cyl(0.92, 0.92, 0.12, PINK, 0, 0.55, 0, 16));
  cake.add(cyl(0.62, 0.62, 0.45, PINK, 0, 0.67, 0, 16), cyl(0.64, 0.64, 0.1, PAL.white, 0, 1.12, 0, 16));
  for (let k = 0; k < 6; k++) cake.add(sphere(0.09, PAL.white, Math.cos(k) * 0.78, 0.62, Math.sin(k) * 0.78, 0));
  cake.add(sphere(0.18, PAL.red, 0, 1.36, 0, 1), cyl(0.02, 0.02, 0.25, PAL.leafDark, 0.05, 1.45, 0, 4));
  const cakeH = 0.15 + H * floors + 1.15;
  cake.position.set(-w / 4, cakeH, 0.4);
  if (tier === 0) cake.position.set(0, 0.15 + H * floors + 1.15, 0.5);
  g.add(group(cyl(0.08, 0.08, 1.2, PAL.metalDark, cake.position.x, cakeH - 1.1, 0.4, 6)), cake);
  // café tables with umbrellas
  const tables = Math.min(3, 1 + tier);
  for (let i = 0; i < tables; i++) {
    const tx = -w / 2 + 0.4 + i * 1.9, tz = d / 2 + 2.6;
    g.add(cyl(0.45, 0.45, 0.06, PAL.white, tx, 0.85, tz, 10), cyl(0.05, 0.05, 0.75, PAL.metalDark, tx, 0.15, tz, 5));
    g.add(cyl(0.03, 0.03, 1.6, PAL.metalDark, tx, 0.85, tz, 4), cone(0.9, 0.4, i % 2 ? PAL.white : PINK, tx, 2.3, tz, 8));
    for (const sx of [-0.6, 0.6]) g.add(box(0.35, 0.45, 0.35, PAL.woodLight, tx + sx, 0.15, tz));
  }
  // string lights from tier 3 (glow at night via the yellow lamp material)
  if (tier >= 3) {
    const bulb = mat(PAL.yellow, { emissive: 0x806010 });
    for (let k = 0; k < 9; k++) {
      const x = -w / 2 + (k / 8) * w;
      g.add(sphere(0.07, bulb, x, 2.5 - Math.sin((k / 8) * Math.PI) * 0.25, d / 2 + 1.25, 0));
    }
  }
  // delivery van from tier 2: drives out and back on a loop
  let van: THREE.Group | undefined;
  if (tier >= 2) {
    van = group(box(1.2, 1.1, 2.2, PINK, 0, 0.35, 0), box(1.1, 0.55, 0.6, PAL.glass, 0, 0.9, 0.85), box(1.25, 0.12, 2.25, PAL.white, 0, 1.45, 0));
    for (const [x, z] of [[0.6, 0.7], [-0.6, 0.7], [0.6, -0.7], [-0.6, -0.7]]) { const wh = cyl(0.26, 0.26, 0.18, PAL.black, x, 0.26, z, 10); wh.rotation.z = Math.PI / 2; van.add(wh); }
    van.add(cyl(0.3, 0.3, 0.04, PAL.white, 0.62, 0.95, -0.2, 12).rotateZ(Math.PI / 2) as THREE.Mesh);
    g.add(van);
  }
  // pastry chef
  const chef = equip(makeWorker(PAL.white, PAL.white, 'chef'), 'stir');
  chef.position.set(w / 2 + 0.9, 0.15, 0.4);
  chef.rotation.y = -Math.PI / 2;
  g.add(chef);

  return {
    group: g, anchorY: 0.15 + H * floors + 3,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      smoke(t, a);
      const target = a ? 0.55 + Math.sin(t * 6) * 0.08 : 0;
      ovenGlow.emissiveIntensity += (target * 1.8 - ovenGlow.emissiveIntensity) * Math.min(1, dt * 4);
      if (tier >= 3) cake.rotation.y += dt * 0.6;
      else cake.rotation.y = Math.sin(t * 0.8) * 0.15;
      chef.visible = info.worker;
      if (info.worker) { if (a) poseWork(chef, t); else poseIdle(chef, t); }
      if (van) {
        // park → drive to the road → return, a simple shuttle
        const k = (t * 0.06) % 1;
        const out = k < 0.5 ? k * 2 : (1 - k) * 2;
        const e2 = out * out * (3 - 2 * out);
        van.position.set(Math.min(w / 2 + 2.2, 5), 0.15, -1 + e2 * 5.4); // stays on the lot
        turnTo(van, k < 0.5 ? 0 : Math.PI, dt);
        van.position.x -= Math.abs(Math.sin(van.rotation.y)) * 0.95; // swings in while turning, off the kerb
        van.visible = true;
      }
    },
  };
};
