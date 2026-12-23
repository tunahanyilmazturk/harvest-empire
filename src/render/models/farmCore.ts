import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, roundSphere, sphere, leanRoof } from '../geom';
import { PAL, mat } from '../materials';
import { makeWheatMaterial } from '../shaders';
import { equip, makeWorker, patrol, poseWork } from './characters';
import { makeForklift, makeTractor } from './vehicles';
import { Machinery, smokePuffs, turnTo } from './machines';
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

export { smokePuffs };

// --------------------------------------------------------------- farmhouse --

export const farmhouse: ModelFactory = (_tier, stage) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
  const s = Math.max(1, Math.min(5, stage));
  // base house
  g.add(box(6, 0.3, 5, PAL.stone, 0, 0, 0));
  g.add(box(5.4, 2.6, 4.2, s >= 4 ? PAL.cream : PAL.white, 0, 0.3, 0));
  g.add(gableRoof(5.4, 1.8, 4.2, s >= 3 ? PAL.roofBlue : PAL.red, 0, 2.9, 0));
  g.add(box(0.6, 1.6, 0.6, PAL.red, 1.6, 3.2, -0.8), box(0.75, 0.2, 0.75, PAL.stoneDark, 1.6, 4.8, -0.8));
  fx.door(0.9, 1.5, PAL.woodDark, 0, 0.3, 2.12);
  const smoke = smokePuffs(g, 1.6, 5.2, -0.8, 4);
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
    fx.door(2, 1.5, PAL.woodLight, -4.2, 0.3, 2.03, 0, 'double');
  }
  if (s >= 3) {
    // dormer second floor
    g.add(box(2.2, 1.2, 1.2, PAL.white, 0, 3.1, 1.2));
    g.add(gableRoof(2.2, 0.8, 1.2, PAL.roofBlue, 0, 4.3, 1.2));
    windowsRow(g, 1, 2.2, 3.5, 1.82);
  }
  if (s >= 4) {
    // two-storey family wing: windows to the front and the garden side, a balcony over the terrace
    const wing = new THREE.Group(), side = new THREE.Group();
    wing.position.set(4.8, 0, -0.3);
    side.rotation.y = Math.PI / 2;
    wing.add(box(4.1, 0.35, 4.1, PAL.stone, 0, 0, 0), box(3.9, 3.9, 3.9, PAL.cream, 0, 0.3, 0), box(4, 0.16, 4, PAL.woodDark, 0, 2.2, 0), gableRoof(3.9, 1.7, 3.9, PAL.roofBlue, 0, 4.2, 0), side);
    for (const y of [1.3, 3.2]) { windowsRow(wing, 2, 3.7, y, 1.97); windowsRow(side, 2, 3.7, y, 1.97); }
    wing.add(box(3.3, 0.12, 0.8, PAL.woodLight, 0, 2.3, 2.3), box(3.3, 0.08, 0.08, PAL.white, 0, 2.95, 2.66));
    for (let i = 0; i < 7; i++) wing.add(box(0.07, 0.6, 0.07, PAL.white, -1.6 + i * 0.533, 2.4, 2.66));
    g.add(wing);
  }
  // flag pole – company colours, gets taller each stage
  const poleH = 4 + s;
  g.add(cyl(0.07, 0.09, poleH, PAL.metal, -2.8, 0.3, 3.6, 6));
  fx.flag(1.4, 0.8, s >= 5 ? PAL.gold : PAL.red, -2.76, poleH + 0.2, 3.6);
  if (s >= 5) g.add(box(6.2, 0.15, 5.0, PAL.gold, 0, 2.85, 0));
  return {
    group: g, anchorY: s >= 4 ? 6 : 5,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      smoke(t, true);
    },
  };
};

// ------------------------------------------------------------- wheat field --

const PLOT_W = 7.6, PLOT_D = 4.6, GAP = 0.9;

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
  const fx = new Machinery(g);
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

  fx.spray(sprinklers.map((s) => [s.parent!.position.x, 1.25, s.parent!.position.z]), { reach: 2, up: 0.5, drop: 1, spin: 3 });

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
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const target = info.status === 'working' ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0;
      const u = wheatMat.userData.uGrowth;
      u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 6);
      for (const s of sprinklers) s.rotation.y = t * 3;
      sc1.rotation.z = Math.sin(t * 1.1) * 0.05; sc1.rotation.y = Math.sin(t * 0.6) * 0.18;
      shown += ((info.worker ? 1 : 0) - shown) * Math.min(1, dt * 2);
      tractor.visible = shown > 0.05;
      if (tractor.visible) {
        // boustrophedon path along the outside lane
        tPhase += dt * 0.06;
        const lane = (tPhase % 1);
        const goingDown = Math.floor(tPhase) % 2 === 0;
        const z = goingDown ? zMin + (zMax - zMin) * lane : zMax - (zMax - zMin) * lane;
        tractor.position.set(-0.0, 0.05, z);
        turnTo(tractor, goingDown ? 0 : Math.PI, dt);
        for (const w of tractor.userData.wheels) w.rotation.x += dt * 4;
      }
    },
  };
};

// ------------------------------------------------------------- silo/barn ---

export const silo: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
  // classic red barn (granary)
  g.add(box(5, 0.25, 4.2, PAL.stone, -1, 0, 0));
  g.add(box(4.6, 2.6, 3.8, PAL.red, -1, 0.25, 0));
  g.add(gableRoof(4.6, 1.7, 3.8, PAL.roofGray, -1, 2.85, 0));
  fx.door(1.7, 1.9, PAL.redDark, -1, 0.45, 1.92, 0, 'barn');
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
  // how full the granary is, on the frontmost silo
  fx.gauge(2.3, 1.6, -1 + Math.floor((silos - 1) / 2) * 2.4 + 0.99, 2.6);
  fx.vane(-1, 4.55, 0);
  if (tier >= 3) g.add(box(0.4, 0.3, 4.4, PAL.metalDark, 3.3, 6.8, 0.2));
  // v0.20 loading yard: gravel apron, a low ramp edge and a grain chute over each loading bay
  g.add(box(6.5, 0.1, 3.5, metal ? PAL.asphalt : PAL.road, -0.95, 0, 3.65));
  g.add(box(5.2, 0.45, 0.7, PAL.stone, -1.6, 0.02, 2.25));
  const bays = [0, -1.85, -3.65];
  const chutes: THREE.Group[] = [];
  const streams: THREE.Mesh[] = [];
  for (const x of bays) {
    const ch = new THREE.Group();
    const pipe = cyl(0.13, 0.13, 1.6, metal ? PAL.metal : PAL.metalDark, 0, 0, 0, 8);
    pipe.rotation.x = 0.95;
    pipe.position.set(0, 2.25, 2.45);
    ch.add(pipe, box(0.5, 0.35, 0.45, PAL.metalDark, 0, 2.55, 1.95));
    const stream = cyl(0.07, 0.11, 1.2, PAL.yellow, 0, 0.75, 3.05, 6);
    stream.visible = false;
    ch.add(stream);
    ch.position.x = x;
    g.add(ch);
    chutes.push(ch);
    streams.push(stream);
  }
  // dryer (Kurutma Ünitesi), extra grain bins (Raf Sistemi) and a front loader (Forklift)
  const dryer = group(box(1.2, 3.2, 1.2, PAL.metal, 0, 0, 0), box(1.3, 0.2, 1.3, PAL.metalDark, 0, 3.2, 0), box(0.5, 0.5, 1.7, PAL.metalDark, -0.6, 2.4, 0));
  const fans: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const fan = cyl(0.32, 0.32, 0.08, PAL.black, 0.62, 0.7 + i * 0.85, 0, 10);
    fan.rotation.z = Math.PI / 2;
    dryer.add(fan); fans.push(fan);
  }
  dryer.position.set(5.0, 0, 2.6);
  g.add(dryer);
  const bins: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const bin = group(cyl(0.48, 0.48, 2.6, metal ? PAL.metal : PAL.white, 0, 0, 0, 10), cone(0.5, 0.5, metal ? PAL.metalDark : PAL.roofGray, 0, 2.6, 0, 10));
    bin.position.set(-3.1 + i * 1.15, 0, -2.45);
    g.add(bin); bins.push(bin);
  }
  const loader = group(box(0.8, 0.5, 1.2, PAL.yellow, 0, 0.25, 0), box(0.7, 0.7, 0.55, PAL.yellow, 0, 0.75, -0.25), box(0.9, 0.35, 0.3, PAL.metalDark, 0, 0.2, 0.8));
  loader.position.set(3.4, 0, 4.4);
  loader.rotation.y = -2.2;
  g.add(loader);
  return {
    group: g, anchorY: 7.5 + tier * 0.5,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const st = info.storage;
      const docks = st?.docks ?? 1, mods = st?.mods ?? {};
      chutes.forEach((c, i) => (c.visible = i < docks));
      streams.forEach((sm, i) => {
        const b = st?.bays[i] ?? -1;
        sm.visible = b > 0 && b < 1;
        if (sm.visible) sm.scale.set(1 + Math.sin(t * 23 + i) * 0.12, 1, 1 + Math.cos(t * 19 + i) * 0.12);
      });
      const dry = mods.special ?? 0;
      dryer.visible = dry > 0;
      fans.forEach((fn, i) => { fn.visible = i < dry; fn.rotation.y = t * 9 + i; });
      bins.forEach((bn, i) => (bn.visible = i < (mods.racks ?? 0)));
      loader.visible = (mods.forklift ?? 0) > 0;
    },
  };
};

// ------------------------------------------------------------------ mill ---

export const mill: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const h = [5, 6, 7, 7.5][tier];
  const stone = tier >= 2;
  g.add(cyl(2.2, 2.2, 0.3, PAL.stone, 0, 0, 0, 10));
  g.add(cyl(1.3, 1.9, h, stone ? PAL.stone : PAL.cream, 0, 0.3, 0, 8));
  if (!stone) for (let y = 1; y < h; y += 1.2) g.add(cyl(1.9 - (y / h) * 0.6 + 0.02, 1.9 - (y / h) * 0.6 + 0.05, 0.08, PAL.woodLight, 0, y + 0.3, 0, 8));
  g.add(cone(1.6, 1.8, tier >= 2 ? PAL.roofBlue : PAL.red, 0, h + 0.3, 0, 8));
  fx.door(0.8, 1.3, PAL.woodDark, 0, 0.3, 1.88);
  // sack hoist beside the tower
  const hy = h * 0.72;
  { const beam = box(0.14, 0.14, 1.6, PAL.woodDark, 1.75, hy + 0.3, 0.75); beam.rotation.y = 1.25; g.add(beam); }
  fx.hoist(2.38, 0.95, 0.1, hy);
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
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      speed += ((working(info) ? 1.6 : 0.15) - speed) * Math.min(1, dt * 1.5);
      hub.rotation.z -= speed * dt;
    },
  };
};

// ---------------------------------------------------------------- bakery ---

export const bakery: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [4.4, 5.4, 6.2, 7.5][tier], d = 3.8, h = tier >= 2 ? 3.6 : 2.6;
  g.add(box(w + 0.6, 0.25, d + 1.6, PAL.stone, 0, 0, 0.3));
  g.add(box(w, h, d, PAL.cream, 0, 0.25, 0));
  g.add(box(w + 0.05, 0.6, d + 0.05, PAL.woodDark, 0, 0.25, 0));
  g.add(gableRoof(w, 1.5, d, PAL.roofOrange, 0, h + 0.25, 0));
  fx.door(1, 1.6, PAL.wood, -w / 4, 0.25, d / 2 + 0.02);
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
    fx.belt(w / 2 + 0.8, 0.76, 1, 3.9, 0.7, -Math.PI / 2, 2);
  }
  const loaves: THREE.Mesh[] = [];
  if (tier >= 3) for (let i = 0; i < 5; i++) { const l = roundSphere(0.2, PAL.orange, w / 2 + 0.8, 0.9, 0, 6); l.scale.set(1, 0.7, 1.6); g.add(l); loaves.push(l); }
  const baker = equip(makeWorker(PAL.white, PAL.white, 'chef'), 'carry');
  g.add(baker);
  const walk = patrol(baker, [new THREE.Vector3(-w / 4, 0.25, d / 2 + 1.2), new THREE.Vector3(w / 4, 0.25, d / 2 + 1.3), new THREE.Vector3(w / 2 + 0.6, 0.25, 0.8)], 1.2, 2.2);
  return {
    group: g, anchorY: h + 3.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = working(info);
      for (const c of chimneys) c(t, a);
      baker.visible = info.worker;
      if (info.worker) walk(t, dt, true);
      loaves.forEach((l, i) => { l.position.z = -1 + ((fx.clock * 0.5 + i / 5) % 1) * 4; l.visible = fx.power > 0.02; });
    },
  };
};

// ------------------------------------------------------------- warehouse ---

export const warehouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
  const w = [4.5, 6, 7, 8.5][tier], d = [3.5, 4, 4.5, 5][tier], h = [2.6, 3, 3.6, 4.4][tier];
  const metal = tier >= 2;
  // yard slab and the building
  g.add(box(11.2, 0.1, 8.0, metal ? PAL.asphalt : PAL.dirt, 0.3, 0, 0.6));
  // v0.33: the steel shed is painted cream with a brick plinth and a teal roof, like a country co-op store
  g.add(box(w, h, d, metal ? 0xeadfc8 : PAL.plank, 0, 0.1, 0));
  if (!metal) for (let x = -w / 2 + 0.4; x < w / 2; x += 0.5) g.add(box(0.05, h, d + 0.04, PAL.wood, x, 0.1, 0));
  else {
    for (let x = -w / 2 + 0.3; x < w / 2; x += 0.6) g.add(box(0.06, h, d + 0.04, 0xd2c4a6, x, 0.1, 0));
    g.add(box(w + 0.08, 0.7, d + 0.08, 0xa8553f, 0, 0.1, 0));
    g.add(box(w + 0.1, 0.12, d + 0.1, 0x2f6b62, 0, h - 0.02, 0));
    // high windows along the sides
    for (let x = -w / 2 + 1; x < w / 2 - 0.6; x += 1.4) for (const z of [-d / 2 - 0.03, d / 2 + 0.03]) { const win = box(0.8, 0.35, 0.04, PAL.glass, x + 0.2, h - 0.75, z); win.castShadow = false; g.add(win); }
  }
  g.add(gableRoof(w, metal ? 0.8 : 1.3, d, metal ? 0x3f8577 : PAL.roofGreen, 0, h + 0.1, 0));
  // name board on the gable end: a crate on cream
  if (tier >= 1) {
    const sx = w / 2 + 0.06, sy = h * 0.62;
    const board = group(box(0.08, 0.9, 1.7, PAL.woodDark, 0, 0, 0), box(0.05, 0.72, 1.52, 0xf6eedb, 0.04, 0.09, 0), box(0.06, 0.42, 0.46, PAL.plank, 0.06, 0.24, 0), box(0.07, 0.05, 0.48, PAL.wood, 0.07, 0.44, 0));
    board.position.set(sx, sy, 0);
    g.add(board);
  }
  // v0.20 loading dock: a raised platform along the front, a canopy, and a roller door per ramp
  const edge = 3.3, platH = 0.62, platD = edge - d / 2;
  g.add(box(Math.max(w, 6.3), platH, platD, PAL.stone, 0, 0.05, d / 2 + platD / 2));
  g.add(box(Math.max(w, 6.3) + 0.2, 0.08, platD + 0.4, PAL.stoneDark, 0, platH + 0.03, d / 2 + platD / 2));
  // v0.35: a tiled lean-to on timber posts instead of a flat board
  const canW = Math.max(w, 6.3) + 0.3, canY = Math.min(h + 0.02, h * 0.78 + 0.5);
  g.add(leanRoof(canW, platD + 1.0, 0.42, metal ? 0x3f8577 : PAL.roofGreen, 0, canY, d / 2 + platD / 2 + 0.24));
  g.add(box(canW - 0.2, 0.14, 0.12, metal ? 0x2f6b62 : PAL.wood, 0, canY - 0.62, d / 2 + platD - 0.1));
  for (const x of [-canW / 2 + 0.2, canW / 2 - 0.2]) g.add(box(0.16, canY - 0.6 - platH, 0.16, metal ? 0x2f6b62 : PAL.wood, x, platH + 0.08, d / 2 + platD - 0.1));
  const bayX = [0, -2.05, 2.05];
  const shutters: THREE.Mesh[] = [], lamps: THREE.Mesh[] = [], bumpers: THREE.Group[] = [];
  const lampOn = mat(0x8ee06a), lampOff = mat(0xc0504a);
  for (const x of bayX) {
    g.add(box(1.7, 2.0, 0.08, PAL.metalDark, x, platH + 0.05, d / 2 + 0.02));
    const sh = box(1.5, 1.85, 0.06, metal ? PAL.roofBlue : PAL.woodLight, x, platH + 0.1, d / 2 + 0.07);
    g.add(sh); shutters.push(sh);
    const lamp = box(0.22, 0.16, 0.08, PAL.black, x + 0.95, platH + 2.0, d / 2 + 0.08);
    lamp.material = lampOff;
    g.add(lamp); lamps.push(lamp);
    const bump = group(box(0.25, 0.35, 0.12, PAL.black, -0.55, 0.15, edge + 0.04), box(0.25, 0.35, 0.12, PAL.black, 0.55, 0.15, edge + 0.04), box(1.3, 0.04, 0.3, PAL.yellow, 0, platH + 0.03, edge - 0.15));
    bump.position.x = x;
    g.add(bump); bumpers.push(bump);
  }
  // pallet stacks beside the building: they rise with the stock, rack frames come with Raf Sistemi
  const crateColors = [PAL.plank, PAL.woodLight, PAL.wood];
  const stacks: THREE.Mesh[] = [];
  const racks: THREE.Group[] = [];
  const sideW = (x0: number, x1: number) => Math.max(1, Math.floor((x1 - x0) / 0.72));
  const sides: [number, number][] = [[w / 2 + 0.35, 5.6], [-5.2, -w / 2 - 0.35]];
  const rows = Math.max(3, Math.floor((d + 0.6) / 0.72));
  const levels = 6;
  for (let lv = 0; lv < levels; lv++) for (const [x0, x1] of sides) {
    const cols = sideW(x0, x1);
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
      const cr = box(0.6, 0.5, 0.6, crateColors[(c + r + lv) % 3], x0 + 0.36 + c * 0.72, 0.1 + lv * 0.56, -d / 2 + 0.05 + r * 0.72);
      g.add(cr); stacks.push(cr);
    }
  }
  for (const [x0, x1] of sides) {
    const rk = new THREE.Group();
    const cols = sideW(x0, x1);
    for (const xx of [x0, x0 + cols * 0.72]) for (const zz of [-d / 2 - 0.3, -d / 2 - 0.3 + rows * 0.72]) rk.add(box(0.08, levels * 0.56 + 0.2, 0.08, PAL.orange, xx, 0.1, zz));
    for (let lv = 1; lv < levels; lv++) rk.add(box(cols * 0.72, 0.05, 0.08, PAL.orange, x0 + cols * 0.36, 0.1 + lv * 0.56 - 0.04, -d / 2 - 0.3), box(cols * 0.72, 0.05, 0.08, PAL.orange, x0 + cols * 0.36, 0.1 + lv * 0.56 - 0.04, -d / 2 - 0.3 + rows * 0.72));
    g.add(rk); racks.push(rk);
  }
  fx.gauge(-w / 2 + 0.32, 1.1, d / 2 + 0.04, 1.5);
  // cold room units at the back (Soğuk Oda)
  const coolers: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const cu = group(box(0.9, 0.75, 0.6, PAL.white, 0, 0.1, 0), cyl(0.26, 0.26, 0.05, PAL.metalDark, 0, 0.45, 0.31, 10), box(0.95, 0.06, 0.65, 0x5fb4e0, 0, 0.85, 0));
    (cu.children[1] as THREE.Mesh).rotation.x = Math.PI / 2;
    cu.position.set(-w / 2 + 0.8 + i * 1.15, 0, -d / 2 - 0.45);
    g.add(cu); coolers.push(cu);
  }
  // forklifts shuttle pallets from the stacks to the truck on the ramp
  const makeLift = () => { const fl = makeForklift(); g.add(fl); return fl; };
  const lifts = [makeLift(), makeLift()];
  const home: [number, number][] = [[w / 2 + 0.2, d / 2 + platD / 2], [-w / 2 - 0.2, d / 2 + platD / 2]];
  return {
    group: g, anchorY: h + 2.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const st = info.storage;
      const docks = st?.docks ?? 1, mods = st?.mods ?? {}, bays = st?.bays ?? [-1, -1, -1];
      bayX.forEach((_x, i) => {
        const open = i < docks && bays[i] >= 0;
        // rolls up around its top edge (the box is centred on its position)
        const sy = shutters[i].scale.y + ((open ? 0.18 : 1) - shutters[i].scale.y) * Math.min(1, dt * 3.5);
        shutters[i].scale.y = sy;
        shutters[i].position.y = platH + 0.1 + 1.85 * (1 - sy / 2);
        lamps[i].visible = i < docks;
        lamps[i].material = open ? lampOn : lampOff;
        bumpers[i].visible = i < docks;
      });
      const rk = mods.racks ?? 0;
      const lv = 2 + rk; // levels in use
      const per = stacks.length / levels;
      const n = Math.round(info.fill * per * lv);
      stacks.forEach((c, i) => (c.visible = i < n));
      racks.forEach((r) => (r.visible = rk > 0));
      coolers.forEach((c, i) => (c.visible = i < (mods.special ?? 0)));
      // forklifts: one, a second from Forklift tier 2; each serves a busy ramp
      const busy = bays.map((b, i) => (b > 0 && b < 1 ? i : -1)).filter((i) => i >= 0);
      const fk = mods.forklift ?? 0;
      lifts.forEach((fl, k) => {
        fl.visible = k === 0 || fk >= 2;
        const target = busy[k];
        const [hx, hz] = home[k];
        if (target === undefined) {
          fl.position.set(hx, platH + 0.05, hz);
          fl.rotation.y = k ? Math.PI / 2 : -Math.PI / 2;
          fl.userData.pallet.visible = false;
          return;
        }
        const speed = 1 + fk * 0.5;
        const ph = (t * speed * 0.6 + k * 0.5) % 1; // 0..0.5 to the truck, 0.5..1 back
        const go = ph < 0.5;
        const u = go ? ph * 2 : (1 - ph) * 2;
        const e = u * u * (3 - 2 * u);
        const tx = bayX[target], tz = edge - 0.55;
        fl.position.set(hx + (tx - hx) * e, platH + 0.05, hz + (tz - hz) * e);
        fl.rotation.y = Math.atan2(tx - hx, tz - hz) + (go ? 0 : Math.PI);
        fl.userData.pallet.visible = go;
      });
    },
  };
};

// ----------------------------------------------------------- truck depot ---

export const truckDepot: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
  const w = [4, 5, 6, 7][tier];
  // v0.52: a deeper apron with a marked bay per truck; everything else stands beside the garage
  const bays = [2, 3, 4, 5][tier], apron = [6.4, 8, 9, 10.2][tier];
  g.add(box(apron, 0.15, 8.1, PAL.asphalt, 0, 0, 0.6));
  const lines = bays % 2 ? bays / 2 : bays / 2 + 0.5;
  for (let x = -lines; x <= lines + 0.01; x++) if (Math.abs(x * 2) < apron / 2) g.add(box(0.1, 0.02, 3.9, PAL.white, x * 2, 0.15, 2.35));
  // garage
  g.add(box(w, 3, 3.2, tier >= 2 ? PAL.roofBlue : PAL.red, 0, 0.15, -1.8));
  // v0.35: a pitched tile roof with a name board on the gable, a roof vent and a wall lamp
  g.add(box(w + 0.14, 0.2, 3.34, PAL.white, 0, 3.0, -1.8));
  g.add(gableRoof(w, 1.35, 3.2, tier >= 2 ? PAL.roofGray : PAL.roofBlue, 0, 3.18, -1.8, 0.3));
  g.add(cyl(0.2, 0.2, 0.55, PAL.metal, w / 4, 3.75, -2.6, 10), cone(0.3, 0.2, PAL.metalDark, w / 4, 4.3, -2.6, 10));
  // tyre bumper posts at the mouth of the yard
  for (const x of [-apron / 2 + 0.15, apron / 2 - 0.15]) g.add(cyl(0.12, 0.13, 0.6, PAL.yellow, x, 0.15, 0.1, 8), cyl(0.125, 0.125, 0.12, PAL.black, x, 0.45, 0.1, 8));
  // v0.33: brick plinth, an awning over the door, a roof sign with a truck, a tyre stack
  g.add(box(w + 0.06, 0.45, 3.26, 0x8d4a3a, 0, 0.15, -1.8));
  g.add(leanRoof(1.3, 0.8, 0.22, PAL.yellow, w / 4 + 0.6, 2.72, 0.18, 'steel'));
  const sign = group(box(2.4, 0.8, 0.1, PAL.woodDark, 0, 0, 0), box(2.2, 0.62, 0.06, 0xf6eedb, 0, 0.09, 0.04),
    box(0.9, 0.3, 0.04, PAL.red, -0.15, 0.25, 0.08), box(0.35, 0.22, 0.04, 0x4f7fb8, 0.45, 0.25, 0.08),
    cyl(0.09, 0.09, 0.04, PAL.black, -0.4, 0.15, 0.1, 10), cyl(0.09, 0.09, 0.04, PAL.black, 0.4, 0.15, 0.1, 10));
  (sign.children[4] as THREE.Mesh).rotation.x = Math.PI / 2; (sign.children[5] as THREE.Mesh).rotation.x = Math.PI / 2;
  sign.scale.setScalar(0.72);
  sign.position.set(0, 3.05, 0.16);
  g.add(sign);
  for (let i = 0; i < 3; i++) { const t = cyl(0.35, 0.35, 0.22, PAL.black, -w / 2 - 0.6, 0.15 + i * 0.23, -2.7, 12); g.add(t); }
  fx.door(2.2, 2.3, PAL.metal, -w / 4, 0.15, -0.18, 0, 'roll');
  fx.door(0.8, 1.7, PAL.white, w / 4 + 0.6, 0.15, -0.18);
  fx.vent(-w / 4, 4.1, -2.4);
  fx.flag(0.9, 0.55, PAL.yellow, w / 2 + 0.44, 3.5, -3.2);
  g.add(cyl(0.05, 0.05, 3.4, PAL.white, w / 2 + 0.4, 0.15, -3.2, 6));
  // fuel pump
  g.add(box(0.6, 1.4, 0.4, PAL.red, w / 2 + 0.75, 0.15, -1.2), box(0.45, 0.35, 0.05, PAL.glass, w / 2 + 0.75, 1.0, -0.99));
  // traffic cones
  for (let i = 0; i < 3; i++) g.add(cone(0.18, 0.5, PAL.orange, -w / 2 - 0.6, 0.15, -1.7 + i * 0.6, 8));
  return { group: g, anchorY: 5, onCollect: fx.collect, update: (t, dt, info) => fx.update(t, dt, info) };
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
  const fx = new Machinery(g, true);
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
    fx.spray([[0, 2.2, -1]], { reach: 0.95, up: 0.45, drop: 1.6, jets: 6, per: 5, size: 0.065, always: true });
  }
  if (tier >= 2) {
    // market hall
    g.add(box(8, 3.5, 3.5, PAL.cream, 0, 0.15, -4), gableRoof(8, 1.6, 3.5, PAL.red, 0, 3.65, -4));
    for (let i = 0; i < 4; i++) fx.door(1, 2, PAL.woodDark, -3 + i * 2, 0.15, -2.23, 0, i % 3 ? 'double' : 'swing');
  }
  if (tier >= 3) {
    g.add(box(5, 1.2, 0.2, PAL.gold, 0, 5.4, -3.8));
  }
  // shoppers
  const shoppers: ((t: number, dt: number, a: boolean) => void)[] = [];
  const colors = [PAL.red, PAL.roofGreen, PAL.orange, PAL.roofBlue, PAL.pink];
  for (let i = 0; i < 2 + tier; i++) {
    const w = equip(makeWorker(colors[i % colors.length], PAL.roofGray, 'cap'), 'shop');
    g.add(w);
    // from stall to stall, on the open side of the fountain
    const from = Math.floor(Math.random() * n);
    const pts = [0, 1, 2].map((k) => new THREE.Vector3(-4.9 + ((from + k) % n) * 3 + Math.random() * 0.8, 0.15, 1.5 + (i % 3) * 0.28));
    shoppers.push(patrol(w, pts, 0.9 + Math.random() * 0.4, 4 + Math.random() * 3, 0));
  }
  return { group: g, anchorY: 6, onCollect: fx.collect, update(t, dt, info) { fx.update(t, dt, info); for (const s of shoppers) s(t, dt, true); } };
};

export { poseWork };
