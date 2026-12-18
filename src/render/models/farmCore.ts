import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeWheatMaterial } from '../shaders';
import { makeTractor, makeWorker, patrol, poseWork } from './characters';
import type { ModelFactory, ViewInfo } from './types';

const working = (i: ViewInfo) => i.status === 'working';

function windowsRow(g: THREE.Group, count: number, w: number, y: number, z: number, rot = 0, color = PAL.glass) {
  for (let i = 0; i < count; i++) {
    const x = -w / 2 + (w / (count + 1)) * (i + 1);
    const p = panel(0.6, 0.6, PAL.white, x, y - 0.05, z, rot);
    const gl = panel(0.48, 0.48, color, x, y + 0.01, z + (rot === 0 ? 0.02 : -0.02), rot);
    g.add(p, gl);
  }
}

export function smokePuffs(parent: THREE.Group, x: number, y: number, z: number, count = 4) {
  const puffs: THREE.Mesh[] = [];
  const m = mat(0xeeeeee, { opacity: 0.85 });
  for (let i = 0; i < count; i++) {
    const s = sphere(0.3, m, x, y, z, 0);
    s.castShadow = false;
    parent.add(s);
    puffs.push(s);
  }
  return (t: number, active: boolean) => {
    puffs.forEach((p, i) => {
      const k = ((t * 0.45 + i / count) % 1);
      p.visible = active;
      p.position.set(x + Math.sin(k * 4 + i) * 0.3 * k, y + k * 3, z + k * 0.6);
      const sc = 0.4 + k * 1.3;
      p.scale.setScalar(sc * (1 - k * 0.4));
    });
  };
}

// --------------------------------------------------------------- farmhouse --

export const farmhouse: ModelFactory = (_tier, stage) => {
  const g = new THREE.Group();
  const s = Math.max(1, Math.min(5, stage));
  // base house
  g.add(box(6, 0.3, 5, PAL.stone, 0, 0, 0));
  g.add(box(5.4, 2.6, 4.2, s >= 4 ? PAL.cream : PAL.white, 0, 0.3, 0));
  g.add(gableRoof(5.4, 1.8, 4.2, s >= 3 ? PAL.roofBlue : PAL.red, 0, 2.9, 0));
  g.add(box(0.6, 1.6, 0.6, PAL.red, 1.6, 3.2, -0.8), box(0.75, 0.2, 0.75, PAL.stoneDark, 1.6, 4.8, -0.8));
  g.add(panel(0.9, 1.5, PAL.woodDark, 0, 0.3, 2.12));
  windowsRow(g, 2, 5.4, 1.4, 2.12);
  // porch
  g.add(box(5.6, 0.15, 1.4, PAL.woodLight, 0, 0.3, 2.8));
  for (const x of [-2.6, 2.6]) g.add(box(0.15, 1.7, 0.15, PAL.white, x, 0.4, 3.4));
  const porchRoof = box(5.8, 0.15, 1.6, PAL.redDark, 0, 2.1, 2.8);
  porchRoof.rotation.x = 0.12;
  g.add(porchRoof);
  // flower boxes
  for (const x of [-1.6, 1.6]) {
    g.add(box(0.9, 0.2, 0.25, PAL.wood, x, 0.95, 2.25));
    for (let i = 0; i < 3; i++) g.add(sphere(0.12, [PAL.pink, PAL.yellow, PAL.red][i], x - 0.3 + i * 0.3, 1.2, 2.25, 0));
  }
  if (s >= 2) {
    // side wing / garage
    g.add(box(3, 2, 3.6, PAL.white, -4.2, 0.3, 0.2));
    g.add(gableRoof(3, 1.1, 3.6, s >= 3 ? PAL.roofBlue : PAL.red, -4.2, 2.3, 0.2));
    g.add(panel(2, 1.5, PAL.woodLight, -4.2, 0.3, 2.03));
  }
  if (s >= 3) {
    // dormer second floor
    g.add(box(2.2, 1.2, 1.2, PAL.white, 0, 3.1, 1.2));
    g.add(gableRoof(2.2, 0.8, 1.2, PAL.roofBlue, 0, 4.3, 1.2));
    windowsRow(g, 1, 2.2, 3.5, 1.82);
  }
  if (s >= 4) {
    // glass office annex
    g.add(box(4, 4.5, 4, PAL.glass, 4.8, 0.3, -0.3), box(4.2, 0.3, 4.2, PAL.white, 4.8, 4.8, -0.3));
    for (let y = 1.4; y < 4.8; y += 1.1) g.add(box(4.05, 0.08, 4.05, PAL.white, 4.8, y, -0.3));
  }
  // flag pole – company colours, gets taller each stage
  const poleH = 4 + s;
  g.add(cyl(0.07, 0.09, poleH, PAL.metal, -2.8, 0.3, 3.6, 6));
  const flag = box(1.4, 0.8, 0.05, s >= 5 ? PAL.gold : PAL.red, -2.1, poleH - 0.6, 3.6);
  g.add(flag);
  if (s >= 5) g.add(box(6.2, 0.15, 5.0, PAL.gold, 0, 2.85, 0));
  return {
    group: g, anchorY: s >= 4 ? 6 : 5,
    update(t) { flag.rotation.y = Math.sin(t * 2) * 0.15; flag.scale.x = 1 + Math.sin(t * 3.4) * 0.05; },
  };
};

// ------------------------------------------------------------- wheat field --

const PLOT_W = 7.6, PLOT_D = 4.6, GAP = 0.9;
export const FIELD_LAYOUT = { cols: 2, rows: 3, w: PLOT_W, d: PLOT_D, gap: GAP };

function plotCenter(i: number): [number, number] {
  const col = i % 2, row = Math.floor(i / 2);
  const x = (col - 0.5) * (PLOT_W + GAP);
  const z = (row - 1) * (PLOT_D + GAP);
  return [x, z];
}

function makeStalkGeometry(): THREE.BufferGeometry {
  const stalk = new THREE.CylinderGeometry(0.025, 0.035, 0.9, 4);
  stalk.translate(0, 0.45, 0);
  const head = new THREE.CylinderGeometry(0.07, 0.045, 0.32, 5);
  head.translate(0, 1.0, 0);
  const leaf = new THREE.BoxGeometry(0.22, 0.02, 0.05);
  leaf.rotateZ(0.6);
  leaf.translate(0.07, 0.4, 0);
  const parts = [stalk, head, leaf].map((g) => g.toNonIndexed());
  const flags = [0, 1, 0];
  parts.forEach((p, i) => p.setAttribute('aHead', new THREE.BufferAttribute(new Float32Array(p.attributes.position.count).fill(flags[i]), 1)));
  parts.forEach((p) => p.deleteAttribute('uv'));
  return mergeGeometries(parts)!;
}

export const wheatField: ModelFactory = (tier, _stage, quality) => {
  const g = new THREE.Group();
  const plots = [2, 4, 6, 6][tier];
  const spacing = quality >= 2 ? 0.36 : quality === 1 ? 0.46 : 0.6;
  const wheatMat = makeWheatMaterial();
  const positions: number[][] = [];
  for (let p = 0; p < plots; p++) {
    const [cx, cz] = plotCenter(p);
    const soil = box(PLOT_W, 0.22, PLOT_D, PAL.soil, cx, -0.05, cz);
    soil.castShadow = false;
    g.add(soil);
    // furrows
    for (let r = 0; r < 5; r++) {
      const f = box(PLOT_W - 0.4, 0.06, 0.18, PAL.soilWet, cx, 0.17, cz - PLOT_D / 2 + 0.55 + r * ((PLOT_D - 1.1) / 4));
      f.castShadow = false;
      g.add(f);
    }
    for (let x = -PLOT_W / 2 + 0.3; x < PLOT_W / 2 - 0.2; x += spacing) {
      for (let z = -PLOT_D / 2 + 0.3; z < PLOT_D / 2 - 0.2; z += spacing) {
        positions.push([cx + x + (Math.random() - 0.5) * 0.18, cz + z + (Math.random() - 0.5) * 0.18, 0.8 + Math.random() * 0.45, Math.random() * Math.PI]);
      }
    }
  }
  const geo = makeStalkGeometry();
  const inst = new THREE.InstancedMesh(geo, wheatMat, positions.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3();
  positions.forEach(([x, z, s, r], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r);
    m4.compose(pos.set(x, 0.15, z), q, sc.set(s, s, s));
    inst.setMatrixAt(i, m4);
  });
  inst.receiveShadow = true;
  inst.castShadow = false;
  g.add(inst);

  // fence around the whole field
  const rowsUsed = Math.ceil(plots / 2);
  const hw = PLOT_W + GAP / 2 + 0.8;
  const fz0 = plotCenter(0)[1] - PLOT_D / 2 - 0.8, fz1 = plotCenter((rowsUsed - 1) * 2)[1] + PLOT_D / 2 + 0.8;
  const fc = tier >= 3 ? PAL.white : PAL.wood;
  g.add(fenceLine(-hw, fz0, hw, fz0, fc), fenceLine(-hw, fz1, -1.5, fz1, fc), fenceLine(1.5, fz1, hw, fz1, fc), fenceLine(-hw, fz0, -hw, fz1, fc), fenceLine(hw, fz0, hw, fz1, fc));

  // scarecrow
  const sc1 = new THREE.Group();
  sc1.add(cyl(0.06, 0.06, 2, PAL.woodDark, 0, 0, 0, 5), box(1.4, 0.08, 0.08, PAL.woodDark, 0, 1.5, 0), cyl(0.3, 0.35, 0.7, PAL.denim, 0, 1.1, 0, 6), roundSphere(0.24, PAL.cream, 0, 2.05, 0, 8), cyl(0.42, 0.42, 0.04, PAL.yellow, 0, 2.2, 0, 10), cone(0.2, 0.3, PAL.yellow, 0, 2.22, 0, 8));
  sc1.position.set(-hw - 1.3, 0, (fz0 + fz1) / 2);
  g.add(sc1);

  // sprinklers at tier 2+
  const sprinklers: THREE.Object3D[] = [];
  if (tier >= 2) {
    for (let p = 0; p < plots; p++) {
      const [cx, cz] = plotCenter(p);
      const s = group(cyl(0.05, 0.05, 1.2, PAL.metalDark, 0, 0, 0, 5), box(0.9, 0.06, 0.06, PAL.metal, 0, 1.2, 0));
      s.position.set(cx, 0, cz);
      g.add(s);
      sprinklers.push(s.children[1]);
    }
  }

  // tractor (shown when automated)
  const tractor = makeTractor();
  tractor.scale.setScalar(0.9);
  g.add(tractor);
  let tPhase = 0;
  let shown = 0;
  const rows = Math.ceil(plots / 2);
  const zMin = plotCenter(0)[1] - PLOT_D / 2 + 0.5;
  const zMax = plotCenter((rows - 1) * 2)[1] + PLOT_D / 2 - 0.5;

  return {
    dusters: [tractor],
    group: g, anchorY: 3,
    update(t, dt, info) {
      const target = info.status === 'working' ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0;
      const u = wheatMat.userData.uGrowth;
      u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 6);
      for (const s of sprinklers) s.rotation.y = t * 3;
      shown += ((info.worker ? 1 : 0) - shown) * Math.min(1, dt * 2);
      tractor.visible = shown > 0.05;
      if (tractor.visible) {
        // boustrophedon path along the outside lane
        tPhase += dt * 0.06;
        const lane = (tPhase % 1);
        const goingDown = Math.floor(tPhase) % 2 === 0;
        const z = goingDown ? zMin + (zMax - zMin) * lane : zMax - (zMax - zMin) * lane;
        tractor.position.set(-0.0, 0.05, z);
        tractor.rotation.y = goingDown ? 0 : Math.PI;
        for (const w of tractor.userData.wheels) w.rotation.x += dt * 4;
      }
    },
  };
};

// ------------------------------------------------------------- silo/barn ---

export const silo: ModelFactory = (tier) => {
  const g = new THREE.Group();
  // classic red barn (granary)
  g.add(box(5, 0.25, 4.2, PAL.stone, -1, 0, 0));
  g.add(box(4.6, 2.6, 3.8, PAL.red, -1, 0.25, 0));
  g.add(gableRoof(4.6, 1.7, 3.8, PAL.roofGray, -1, 2.85, 0));
  g.add(panel(1.8, 2.0, PAL.white, -1, 0.25, 1.92), panel(1.5, 1.7, PAL.redDark, -1, 0.3, 1.97));
  const xb = box(0.1, 2.2, 0.06, PAL.white, -1, 0.3, 2.01); xb.rotation.z = 0.7; g.add(xb);
  const xb2 = box(0.1, 2.2, 0.06, PAL.white, -1, 0.3, 2.01); xb2.rotation.z = -0.7; g.add(xb2);
  g.add(panel(0.8, 0.8, PAL.white, -1, 3.0, 1.95));
  const silos = [1, 2, 3, 4][tier];
  const metal = tier >= 2;
  for (let i = 0; i < silos; i++) {
    const x = 2.3 + (i % 2) * 2.1, z = -1 + Math.floor(i / 2) * 2.4;
    const h = 5.5 + tier * 0.6;
    g.add(cyl(0.95, 0.95, h, metal ? PAL.metal : PAL.white, x, 0, z, 14));
    if (!metal) for (let b = 1; b < h; b += 1.4) g.add(cyl(0.97, 0.97, 0.2, PAL.red, x, b, z, 14));
    else for (let b = 0.8; b < h; b += 0.9) g.add(cyl(0.97, 0.97, 0.06, PAL.metalDark, x, b, z, 14));
    const dome = roundSphere(0.97, metal ? PAL.metalDark : PAL.roofGray, x, h, z, 14);
    dome.scale.y = 0.55;
    g.add(dome);
  }
  if (tier >= 3) g.add(box(0.4, 0.3, 4.4, PAL.metalDark, 3.3, 6.8, 0.2));
  return { group: g, anchorY: 7.5 + tier * 0.5 };
};

// ------------------------------------------------------------------ mill ---

export const mill: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const h = [5, 6, 7, 7.5][tier];
  const stone = tier >= 2;
  g.add(cyl(2.2, 2.2, 0.3, PAL.stone, 0, 0, 0, 10));
  g.add(cyl(1.3, 1.9, h, stone ? PAL.stone : PAL.cream, 0, 0.3, 0, 8));
  if (!stone) for (let y = 1; y < h; y += 1.2) g.add(cyl(1.9 - (y / h) * 0.6 + 0.02, 1.9 - (y / h) * 0.6 + 0.05, 0.08, PAL.woodLight, 0, y + 0.3, 0, 8));
  g.add(cone(1.6, 1.8, tier >= 2 ? PAL.roofBlue : PAL.red, 0, h + 0.3, 0, 8));
  g.add(panel(0.8, 1.3, PAL.woodDark, 0, 0.3, 1.88));
  g.add(panel(0.5, 0.5, PAL.glass, 0, h * 0.55, 1.62));
  if (tier >= 1) {
    // balcony
    g.add(cyl(2.0, 2.0, 0.12, PAL.wood, 0, h * 0.45, 0, 10));
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.add(box(0.06, 0.5, 0.06, PAL.wood, Math.cos(a) * 1.95, h * 0.45, Math.sin(a) * 1.95)); }
  }
  if (tier >= 2) {
    g.add(box(3, 2.2, 2.6, PAL.cream, -3.4, 0, 0.4), gableRoof(3, 1.1, 2.6, PAL.roofBlue, -3.4, 2.2, 0.4));
    for (let i = 0; i < 3; i++) g.add(box(0.6, 0.5, 0.6, PAL.white, -3.4 + (i - 1) * 0.7, 0, 2.2));
  }
  if (tier >= 3) {
    g.add(cyl(0.6, 0.6, 3.5, PAL.metal, 3.2, 0, -0.6, 10), cone(0.6, 0.8, PAL.metalDark, 3.2, -0.8 + 0.8, -0.6, 10));
    g.add(box(2, 0.25, 0.4, PAL.metalDark, 2.0, 3.2, -0.6));
  }
  // blades
  const hub = new THREE.Group();
  hub.position.set(0, h - 0.4, 1.75);
  hub.add(cyl(0.25, 0.25, 0.4, PAL.woodDark, 0, -0.2, 0, 8).rotateX(Math.PI / 2));
  const bladeLen = 3.2 + tier * 0.4;
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = (i * Math.PI) / 2;
    arm.add(box(0.14, bladeLen, 0.1, PAL.woodDark, 0, 0, 0.1));
    const sail = box(0.7, bladeLen * 0.8, 0.04, tier >= 2 ? PAL.white : PAL.cream, 0.42, bladeLen * 0.2, 0.12);
    arm.add(sail);
    hub.add(arm);
  }
  g.add(hub);
  let speed = 0;
  return {
    group: g, anchorY: h + 2.2,
    update(_t, dt, info) {
      speed += ((working(info) ? 1.6 : 0.15) - speed) * Math.min(1, dt * 1.5);
      hub.rotation.z -= speed * dt;
    },
  };
};

// ---------------------------------------------------------------- bakery ---

export const bakery: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [4.4, 5.4, 6.2, 7.5][tier], d = 3.8, h = tier >= 2 ? 3.6 : 2.6;
  g.add(box(w + 0.6, 0.25, d + 1.6, PAL.stone, 0, 0, 0.3));
  g.add(box(w, h, d, PAL.cream, 0, 0.25, 0));
  g.add(box(w + 0.05, 0.6, d + 0.05, PAL.woodDark, 0, 0.25, 0));
  g.add(gableRoof(w, 1.5, d, PAL.roofOrange, 0, h + 0.25, 0));
  g.add(panel(1, 1.6, PAL.wood, -w / 4, 0.25, d / 2 + 0.02));
  g.add(panel(1.6, 1.0, PAL.glass, w / 5, 0.95, d / 2 + 0.02));
  // striped awning
  for (let i = 0; i < 6; i++) {
    const a = box(0.35, 0.08, 1.1, i % 2 ? PAL.white : PAL.red, w / 5 - 0.875 + i * 0.35, 2.05, d / 2 + 0.5);
    a.rotation.x = 0.35;
    g.add(a);
  }
  // sign: loaf
  const sign = group(box(1.2, 0.7, 0.1, PAL.woodDark, 0, 0, 0), roundSphere(0.28, PAL.orange, 0, 0.35, 0.1, 8));
  (sign.children[1] as THREE.Mesh).scale.set(1.5, 0.8, 0.6);
  sign.position.set(0, h + 0.2, d / 2 + 0.15);
  g.add(sign);
  const chimneys: ((t: number, a: boolean) => void)[] = [];
  const chimCount = [1, 2, 2, 3][tier];
  for (let i = 0; i < chimCount; i++) {
    const x = w / 2 - 0.8 - i * 1.6;
    g.add(box(0.7, 2.2, 0.7, PAL.redDark, x, h + 0.3, -0.7), box(0.85, 0.2, 0.85, PAL.stoneDark, x, h + 2.5, -0.7));
    chimneys.push(smokePuffs(g, x, h + 2.9, -0.7, 4));
  }
  if (tier >= 3) {
    // conveyor with loaves
    g.add(box(0.8, 0.5, 4, PAL.metalDark, w / 2 + 0.8, 0.25, 1));
  }
  const loaves: THREE.Mesh[] = [];
  if (tier >= 3) for (let i = 0; i < 5; i++) { const l = roundSphere(0.2, PAL.orange, w / 2 + 0.8, 0.9, 0, 6); l.scale.set(1, 0.7, 1.6); g.add(l); loaves.push(l); }
  const baker = makeWorker(PAL.white, PAL.white, 'chef');
  g.add(baker);
  const walk = patrol(baker, [new THREE.Vector3(-w / 4, 0.25, d / 2 + 1.2), new THREE.Vector3(w / 4, 0.25, d / 2 + 1.3), new THREE.Vector3(w / 2 + 0.6, 0.25, 0.8)], 1.2, 2.2);
  return {
    group: g, anchorY: h + 3.6,
    update(t, dt, info) {
      const a = working(info);
      for (const c of chimneys) c(t, a);
      baker.visible = info.worker;
      if (info.worker) walk(t, dt, true);
      loaves.forEach((l, i) => { l.position.z = -1 + ((t * 0.5 + i / 5) % 1) * 4; l.visible = a; });
    },
  };
};

// ------------------------------------------------------------- warehouse ---

export const warehouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [4.5, 6, 7, 8.5][tier], d = [3.5, 4, 4.5, 5][tier], h = [2.6, 3, 3.6, 4.4][tier];
  const metal = tier >= 2;
  g.add(box(w + 2, 0.2, d + 3, metal ? PAL.asphalt : PAL.dirt, 0, 0, 0.6));
  g.add(box(w, h, d, metal ? PAL.metal : PAL.plank, 0, 0.2, 0));
  if (!metal) for (let x = -w / 2 + 0.4; x < w / 2; x += 0.5) g.add(box(0.05, h, d + 0.04, PAL.wood, x, 0.2, 0));
  else for (let x = -w / 2 + 0.3; x < w / 2; x += 0.6) g.add(box(0.06, h, d + 0.04, PAL.metalDark, x, 0.2, 0));
  const roof = gableRoof(w, metal ? 0.8 : 1.3, d, metal ? PAL.roofGray : PAL.roofGreen, 0, h + 0.2, 0);
  g.add(roof);
  const doors = tier >= 2 ? 3 : tier + 1;
  for (let i = 0; i < doors; i++) g.add(panel(1.3, 1.9, metal ? PAL.metalDark : PAL.woodDark, -w / 2 + (w / (doors + 1)) * (i + 1), 0.2, d / 2 + 0.02));
  // crates outside reflect fill level
  const crates: THREE.Mesh[] = [];
  const crateColors = [PAL.plank, PAL.woodLight, PAL.wood];
  for (let i = 0; i < 12; i++) {
    const c = box(0.7, 0.6, 0.7, crateColors[i % 3], -w / 2 + 0.5 + (i % 6) * 0.85, 0.2 + Math.floor(i / 6) * 0.6, d / 2 + 1.3);
    g.add(c);
    crates.push(c);
  }
  if (tier >= 2) {
    // forklift
    const fl = group(box(0.9, 0.6, 1.3, PAL.yellow, 0, 0.3, 0), box(0.8, 0.8, 0.6, PAL.yellow, 0, 0.9, -0.3), box(0.1, 1.6, 0.1, PAL.black, -0.3, 0.3, 0.75), box(0.1, 1.6, 0.1, PAL.black, 0.3, 0.3, 0.75), box(0.8, 0.06, 0.6, PAL.metalDark, 0, 0.35, 1.0));
    fl.position.set(w / 2 + 0.9, 0.2, 1.4);
    fl.rotation.y = -0.6;
    g.add(fl);
  }
  return {
    group: g, anchorY: h + 2.2,
    update(_t, _dt, info) {
      const n = Math.round(info.fill * crates.length);
      crates.forEach((c, i) => (c.visible = i < n));
    },
  };
};

// ----------------------------------------------------------- truck depot ---

export const truckDepot: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [4, 5, 6, 7][tier];
  g.add(box(w + 3, 0.15, 7, PAL.asphalt, 0, 0, 0.5));
  for (let i = 0; i < 3; i++) g.add(box(0.12, 0.02, 2.4, PAL.white, -w / 2 + 1 + i * 1.8, 0.15, 2.4));
  // garage
  g.add(box(w, 3, 3.2, tier >= 2 ? PAL.roofBlue : PAL.red, 0, 0.15, -1.8));
  g.add(box(w + 0.3, 0.3, 3.5, PAL.white, 0, 3.15, -1.8));
  g.add(panel(2.2, 2.3, PAL.metal, -w / 4, 0.15, -0.18));
  for (let y = 0.5; y < 2.4; y += 0.35) g.add(panel(2.2, 0.04, PAL.metalDark, -w / 4, 0.15 + y, -0.14));
  g.add(panel(0.8, 1.7, PAL.white, w / 4 + 0.6, 0.15, -0.18));
  // fuel pump
  g.add(box(0.6, 1.4, 0.4, PAL.red, w / 2 + 0.9, 0.15, 1), box(0.45, 0.35, 0.05, PAL.glass, w / 2 + 0.9, 1.0, 1.21));
  // traffic cones
  for (let i = 0; i < 3; i++) g.add(cone(0.18, 0.5, PAL.orange, -w / 2 - 0.8, 0.15, 0.5 + i * 0.8, 8));
  return { group: g, anchorY: 5 };
};

// ---------------------------------------------------------------- market ---

function stall(color: number, produce: number[]): THREE.Group {
  const g = new THREE.Group();
  g.add(box(2.4, 0.9, 1.2, PAL.woodLight, 0, 0, 0));
  for (const x of [-1.1, 1.1]) for (const z of [-0.5, 0.5]) g.add(box(0.1, 2.4, 0.1, PAL.woodDark, x, 0, z));
  for (let i = 0; i < 6; i++) {
    const a = box(0.42, 0.08, 1.7, i % 2 ? PAL.white : color, -1.05 + i * 0.42, 2.4, 0.15);
    a.rotation.x = -0.2;
    g.add(a);
  }
  produce.forEach((c, i) => {
    for (let k = 0; k < 4; k++) g.add(sphere(0.14, c, -0.8 + i * 0.55 + (k % 2) * 0.18, 1.0 + Math.floor(k / 2) * 0.12, 0.2 - (k % 2) * 0.2, 0));
  });
  return g;
}

export const market: ModelFactory = (tier) => {
  const g = new THREE.Group();
  g.add(box(14, 0.15, 11, PAL.stone, 0, 0, 0));
  for (let x = -6; x <= 6; x += 1.5) for (let z = -5; z <= 5; z += 1.5) { const tile = box(1.4, 0.02, 1.4, (Math.round(x + z) % 2) ? PAL.stoneDark : PAL.cream, x, 0.15, z); tile.castShadow = false; g.add(tile); }
  const stallDefs: [number, number[]][] = [[PAL.red, [PAL.apple, PAL.yellow, PAL.orange]], [PAL.roofBlue, [PAL.white, PAL.cream, PAL.yellow]], [PAL.roofGreen, [PAL.leaf, PAL.apple2, PAL.red]], [PAL.orange, [PAL.orange, PAL.apple, PAL.cream]]];
  const n = [2, 3, 4, 4][tier];
  for (let i = 0; i < n; i++) {
    const s = stall(stallDefs[i][0], stallDefs[i][1]);
    s.position.set(-4.5 + i * 3, 0.15, 3);
    g.add(s);
  }
  if (tier >= 1) {
    // fountain
    g.add(cyl(1.4, 1.5, 0.5, PAL.stone, 0, 0.15, -1), cyl(1.2, 1.2, 0.05, PAL.water, 0, 0.6, -1), cyl(0.2, 0.25, 1.4, PAL.stone, 0, 0.6, -1), cyl(0.6, 0.4, 0.2, PAL.stone, 0, 2.0, -1));
  }
  if (tier >= 2) {
    // market hall
    g.add(box(8, 3.5, 3.5, PAL.cream, 0, 0.15, -4), gableRoof(8, 1.6, 3.5, PAL.red, 0, 3.65, -4));
    for (let i = 0; i < 4; i++) g.add(panel(1, 2, PAL.woodDark, -3 + i * 2, 0.15, -2.23));
  }
  if (tier >= 3) {
    g.add(box(5, 1.2, 0.2, PAL.gold, 0, 5.4, -3.8));
  }
  // shoppers
  const shoppers: ((t: number, dt: number, a: boolean) => void)[] = [];
  const colors = [PAL.red, PAL.roofGreen, PAL.orange, PAL.roofBlue, PAL.pink];
  for (let i = 0; i < 2 + tier; i++) {
    const w = makeWorker(colors[i % colors.length], PAL.roofGray, 'cap');
    g.add(w);
    const pts = [new THREE.Vector3(-5 + Math.random() * 10, 0.15, 0.5 + Math.random()), new THREE.Vector3(-5 + Math.random() * 10, 0.15, 1.2 + Math.random()), new THREE.Vector3(-5 + Math.random() * 10, 0.15, -2 + Math.random())];
    shoppers.push(patrol(w, pts, 0.9 + Math.random() * 0.4, 2 + Math.random() * 2));
  }
  return { group: g, anchorY: 6, update(t, dt) { for (const s of shoppers) s(t, dt, true); } };
};

export { poseWork };
