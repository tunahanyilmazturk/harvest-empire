import * as THREE from 'three';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cone, cyl, gableRoof, group, mesh, panel, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial, makeSwayMaterial } from '../shaders';
import { equip, hold, makeWorker, patrol, poseIdle, poseSit, poseWork } from './characters';
import { Machinery, smokePuffs, turnTo } from './machines';
import type { ModelFactory } from './types';

/**
 * Stage 5 "Kahvaltı Vadisi" (v0.7): apiary + olive grove → olive-oil press →
 * breakfast mansion, in the valley north of the orchard.
 */

const HONEY = 0xf2a516;
const OLIVE_LEAF = 0x8a9a5b;
const OLIVE_DARK = 0x3e4a1c;
const OLIVE_TRUNK = 0x7d6b55;
const TERRACOTTA = 0xc8643b;
const PLASTER = 0xfaf5ea;
const BEAM = 0x5a3a22;
const COPPER = 0xc87533;
const DRY_EARTH = 0xcdb47c;

/** Shrinks the progress target back to 0 instantly after a collect, eases up otherwise. */
function easeGrowth(u: { value: number }, target: number, dt: number): void {
  u.value = target < u.value - 0.3 ? target : u.value + (target - u.value) * Math.min(1, dt * 5);
}

function growthTarget(info: { status: string; progress: number }): number {
  return info.status === 'working' ? info.progress : info.status === 'ready' || info.status === 'full' ? 1 : 0;
}

/** Hipped roof: a four-sided pyramid stretched to the footprint (own geometry, never the shared cache). */
function hipRoof(w: number, h: number, d: number, color: number, x: number, y: number, z: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(Math.SQRT1_2, h, 4);
  geo.rotateY(Math.PI / 4);
  geo.translate(0, h / 2, 0);
  const r = mesh(geo, color, x, y, z);
  r.scale.set(w, 1, d);
  return r;
}

/** A sitting café guest: legs bent forward, arms on the table. */
function makeGuest(shirt: number, hat: number): THREE.Group {
  const w = makeWorker(shirt, hat, 'cap');
  poseSit(w);
  return w;
}

// ---------------------------------------------------------------- apiary ---

/**
 * Rows of painted hives in a wildflower meadow. Bees loop between the hives and
 * the flowers while the building works; the jars on the honey house shelf fill
 * with the production cycle. Tiers add hives, the honey house, a roadside stall
 * and a giant wooden bee sign. The beekeeper (veil + smoker) walks the rows.
 */
export const apiary: ModelFactory = (tier, _stage, quality) => {
  const g = new THREE.Group();
  const W = 13, D = 10;
  const meadow = box(W, 0.12, D, PAL.grassLight, 0, 0, 0);
  meadow.castShadow = false;
  g.add(meadow);
  // wildflowers: one instanced mesh, per-instance colours, swaying in the wind
  const flowerCount = [70, 100, 130, 160][tier] * (quality >= 1 ? 1 : 0.6) | 0;
  const flowerGeo = new THREE.IcosahedronGeometry(0.13, 0);
  flowerGeo.translate(0, 0.3, 0);
  const flowers = new THREE.InstancedMesh(flowerGeo, makeSwayMaterial(0xffffff, 0.06, false, 'indoor'), flowerCount);
  const fcol = [0x9b7fd6, 0xf5c23e, PAL.white, 0xf39bb5, 0x8a7bc8].map((c) => new THREE.Color(c));
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < flowerCount; i++) {
    // keep the hive rows (centre band) mostly clear
    let x = (Math.random() - 0.5) * (W - 0.6), z = (Math.random() - 0.5) * (D - 0.6);
    if (Math.abs(z) < 3.2 && Math.abs(x) < 4.6 && Math.random() < 0.8) z = Math.sign(z || 1) * (3.2 + Math.random() * 1.5);
    m4.makeTranslation(x, 0.06, z);
    flowers.setMatrixAt(i, m4);
    flowers.setColorAt(i, fcol[i % fcol.length]);
  }
  flowers.castShadow = false;
  g.add(flowers);

  // hives in rows facing the camera (+z)
  const hiveCount = [4, 6, 9, 12][tier];
  const perRow = Math.min(hiveCount, tier >= 2 ? 6 : 4);
  const rows = Math.ceil(hiveCount / perRow);
  const HIVE_COLORS = [PAL.white, 0xf5d36b, 0x9fd0e8, 0xb5e3b0, 0xf6bfd0];
  const hivePos: THREE.Vector3[] = [];
  for (let i = 0; i < hiveCount; i++) {
    const r = Math.floor(i / perRow), c = i % perRow;
    const x = (c - (perRow - 1) / 2) * 1.55;
    const z = (r - (rows - 1) / 2) * 2.4 - 0.2;
    const hive = new THREE.Group();
    hive.add(box(0.95, 0.28, 0.85, PAL.woodDark, 0, 0.12, 0));
    const supers = 2 + ((i * 7) % 3 === 0 ? 1 : 0);
    for (let k = 0; k < supers; k++) hive.add(box(0.82, 0.36, 0.72, HIVE_COLORS[(i + k) % HIVE_COLORS.length], 0, 0.4 + k * 0.37, 0));
    const top = 0.4 + supers * 0.37;
    hive.add(box(0.98, 0.1, 0.88, PAL.metalDark, 0, top, 0));
    hive.add(box(0.4, 0.05, 0.04, PAL.black, 0, 0.45, 0.37));
    hive.add(box(0.5, 0.04, 0.18, PAL.woodLight, 0, 0.42, 0.45)); // landing board
    hive.position.set(x, 0, z);
    hive.rotation.y = (Math.random() - 0.5) * 0.15;
    g.add(hive);
    hivePos.push(new THREE.Vector3(x, top + 0.1, z));
  }

  // honey house with a hexagon sign and a shelf of jars that fill with progress
  const jarMat = makeGrowMaterial(HONEY);
  let jarsGroup: THREE.Group | undefined;
  if (tier >= 1) {
    const hx = -W / 2 + 1.9, hz = -D / 2 + 1.8;
    const hut = new THREE.Group();
    hut.add(box(3, 2.2, 2.4, PAL.woodLight, 0, 0.1, 0), gableRoof(3, 1.1, 2.4, PAL.roofOrange, 0, 2.3, 0, 0.3));
    hut.add(panel(0.8, 1.5, PAL.woodDark, 0.5, 0.1, 1.22));
    const sign = cyl(0.55, 0.55, 0.12, HONEY, -0.6, 2.75, 1.25, 6);
    sign.rotation.x = Math.PI / 2;
    hut.add(sign, cyl(0.3, 0.3, 0.14, 0xffd35c, -0.6, 2.75, 1.27, 6).rotateX(Math.PI / 2) as THREE.Mesh);
    // jar shelf on the front wall
    hut.add(box(1.4, 0.08, 0.35, PAL.woodDark, -0.6, 1.1, 1.35));
    jarsGroup = new THREE.Group();
    const honeyGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.26, 8);
    honeyGeo.translate(0, 0.13, 0);
    for (let k = 0; k < 4; k++) {
      const jx = -1.1 + k * 0.33;
      jarsGroup.add(cyl(0.13, 0.13, 0.3, mat(PAL.glass, { transparent: true, opacity: 0.45 }), jx, 1.15, 1.35, 8));
      const honey = new THREE.Mesh(honeyGeo, jarMat);
      honey.position.set(jx, 1.16, 1.35);
      jarsGroup.add(honey, cyl(0.13, 0.13, 0.06, PAL.red, jx, 1.45, 1.35, 8));
    }
    hut.add(jarsGroup);
    hut.position.set(hx, 0, hz);
    hut.rotation.y = 0.25;
    g.add(hut);
  }
  // roadside honey stall
  if (tier >= 2) {
    const sx = W / 2 - 1.4, sz = D / 2 - 1.2;
    g.add(box(2, 0.9, 0.8, PAL.wood, sx, 0, sz), box(2.1, 0.08, 0.9, PAL.woodLight, sx, 0.9, sz));
    for (let k = 0; k < 6; k++) g.add(cyl(0.12, 0.12, 0.28, HONEY, sx - 0.75 + k * 0.3, 0.98, sz + 0.1, 8), cyl(0.12, 0.12, 0.05, PAL.red, sx - 0.75 + k * 0.3, 1.26, sz + 0.1, 8));
    g.add(cyl(0.04, 0.04, 2.2, PAL.woodDark, sx, 0, sz - 0.3, 5), cone(1.3, 0.5, 0xf5d36b, sx, 2.2, sz - 0.3, 8));
  }
  // giant wooden bee on posts
  let bigBee: THREE.Group | undefined;
  if (tier >= 3) {
    bigBee = new THREE.Group();
    const body = sphere(0.7, 0xf5c23e, 0, 0, 0, 1);
    body.scale.set(1.3, 0.9, 0.9);
    bigBee.add(body);
    for (const x of [-0.35, 0.25]) { const st = cyl(0.66, 0.66, 0.2, PAL.black, x, 0, 0, 12); st.rotation.z = Math.PI / 2; st.scale.set(1, 1, 0.92); bigBee.add(st); }
    bigBee.add(sphere(0.38, PAL.black, 0.95, 0.12, 0, 1), sphere(0.08, PAL.white, 1.2, 0.25, 0.2, 0), sphere(0.08, PAL.white, 1.2, 0.25, -0.2, 0));
    for (const z of [-0.5, 0.5]) { const wing = sphere(0.45, mat(0xe8f6ff, { transparent: true, opacity: 0.7 }), 0, 0.65, z * 0.8, 1); wing.scale.set(1, 0.25, 0.6); bigBee.add(wing); }
    const bx = W / 2 - 1.2, bz = -D / 2 + 1.4;
    g.add(cyl(0.08, 0.08, 3, PAL.woodDark, bx - 0.4, 0, bz, 5), cyl(0.08, 0.08, 3, PAL.woodDark, bx + 0.4, 0, bz, 5));
    bigBee.position.set(bx, 3.6, bz);
    bigBee.rotation.y = -Math.PI / 2 + 0.3;
    g.add(bigBee);
  }

  // bees: tiny instanced dots looping between hives and flowers
  const beeCount = [14, 22, 32, 44][tier];
  const beeGeo = new THREE.SphereGeometry(0.1, 6, 4);
  beeGeo.scale(1.4, 1, 1);
  const bees = new THREE.InstancedMesh(beeGeo, mat(0xf5c23e, { emissive: 0x3a2a00 }), beeCount);
  bees.castShadow = false;
  const beeData = Array.from({ length: beeCount }, (_, i) => ({
    hive: hivePos[i % hivePos.length], r: 0.5 + Math.random() * 1.8, speed: 0.8 + Math.random() * 1.2, phase: Math.random() * 6.28, lift: 0.2 + Math.random() * 0.9,
  }));
  g.add(bees);

  // beekeeper: white suit, veil and smoker
  const keeper = equip(makeWorker(PAL.white, PAL.white, 'straw'), 'shop');
  keeper.userData.head.add(cyl(0.3, 0.3, 0.42, mat(0x30343a, { transparent: true, opacity: 0.55 }), 0, -0.06, 0, 10));
  const smoker = group(cyl(0.08, 0.08, 0.22, PAL.metal, 0, 0, 0, 8), cone(0.08, 0.1, PAL.metal, 0, 0.16, 0, 8));
  smoker.position.set(0, -0.27, 0.05);
  keeper.userData.elbows[1].add(smoker);
  g.add(keeper);
  const rowZ = hivePos.length ? hivePos[0].z + 1.2 : 1;
  const walk = patrol(keeper, [new THREE.Vector3(-perRow * 0.8, 0.06, rowZ), new THREE.Vector3(0, 0.06, rowZ), new THREE.Vector3(perRow * 0.8, 0.06, rowZ), new THREE.Vector3(perRow * 0.8, 0.06, -rowZ + 0.4)], 1.0, 2.2);
  const smokeFx = smokePuffs(keeper, 0.32, 0.85, 0.15, 3);
  keeper.children.slice(-3).forEach((p) => p.scale.setScalar(0.4));

  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3(1, 1, 1);
  const tmpP = new THREE.Vector3();
  return {
    group: g, anchorY: 4.2,
    update(t, dt, info) {
      const active = info.status === 'working';
      easeGrowth(jarMat.userData.uGrowth, growthTarget(info), dt);
      for (let i = 0; i < beeCount; i++) {
        const b = beeData[i];
        const a = t * b.speed * (active ? 1.6 : 0.5) + b.phase;
        // figure-eight around the hive; idle bees stay close
        const rr = active ? b.r : b.r * 0.35;
        tmpP.set(b.hive.x + Math.sin(a) * rr, b.hive.y + b.lift + Math.sin(a * 2.3) * 0.25, b.hive.z + Math.sin(a * 2) * rr * 0.6);
        m4.compose(tmpP, tmpQ, tmpS);
        bees.setMatrixAt(i, m4);
      }
      bees.instanceMatrix.needsUpdate = true;
      if (bigBee) bigBee.position.y = 3.6 + Math.sin(t * 2) * 0.12;
      keeper.visible = info.worker;
      if (info.worker) { walk(t, dt, true); smokeFx(t * 1.5, true); }
    },
  };
};

// ----------------------------------------------------------- olive grove ---

/**
 * Old olive trees behind a dry-stone wall. Twisted trunks, silvery foliage that
 * sways, and dark olives that ripen with the production cycle. Harvest nets are
 * spread under the trees once the crop is ripe; the picker shakes the branches
 * with a long pole. Tiers add trees, crates, a stone hut and a tractor.
 */
export const oliveGrove: ModelFactory = (tier) => {
  // the walled grove sits a little back so the crates and the trailer fit in front of the gate
  const root = new THREE.Group();
  const g = new THREE.Group();
  g.position.z = -0.6;
  root.add(g);
  const cols = [3, 3, 4, 4][tier], rows = [2, 3, 3, 3][tier];
  const sp = Math.min(3.8, 12 / cols), spz = Math.min(3.8, 7.4 / rows);
  const hw = (cols * sp) / 2 + 1, hd = (rows * spz) / 2 + 1;
  const earth = box(hw * 2, 0.12, hd * 2, DRY_EARTH, 0, 0, 0);
  earth.castShadow = false;
  g.add(earth);
  // dry-stone wall with a gate gap facing the camera
  const stoneGeo = new THREE.DodecahedronGeometry(0.32, 0);
  const wallStones: THREE.Matrix4[] = [];
  const addWall = (ax: number, az: number, bx: number, bz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.ceil(len / 0.5);
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      for (let layer = 0; layer < 2; layer++) {
        const s = 0.8 + Math.random() * 0.5;
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(ax + (bx - ax) * k + (Math.random() - 0.5) * 0.12, 0.25 + layer * 0.4, az + (bz - az) * k + (Math.random() - 0.5) * 0.12),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, 0)),
          new THREE.Vector3(s, s * 0.8, s),
        );
        wallStones.push(m);
      }
    }
  };
  addWall(-hw, -hd, hw, -hd); addWall(-hw, -hd, -hw, hd); addWall(hw, -hd, hw, hd);
  addWall(-hw, hd, -1.4, hd); addWall(1.4, hd, hw, hd);
  const wall = new THREE.InstancedMesh(stoneGeo, mat(PAL.stone), wallStones.length);
  wallStones.forEach((m, i) => wall.setMatrixAt(i, m));
  wall.castShadow = true; wall.receiveShadow = true;
  g.add(wall);

  const n = cols * rows;
  const trunkGeo = trunkGeometry(0.16, 0.28, 1.6, 2, 0.5, 6);
  const trunks = new THREE.InstancedMesh(trunkGeo, mat(OLIVE_TRUNK), n * 2);
  const foliageGeo = crownGeometry(1.05);
  foliageGeo.scale(1.25, 0.7, 1.25);
  const foliage = new THREE.InstancedMesh(foliageGeo, makeSwayMaterial(OLIVE_LEAF, 0.035, false, 'evergreen'), n * 3);
  const oliveMat = makeGrowMaterial(OLIVE_DARK);
  const oliveGeo = new THREE.SphereGeometry(0.11, 6, 4);
  oliveGeo.scale(0.8, 1, 0.8);
  const olives = new THREE.InstancedMesh(oliveGeo, oliveMat, n * 12);
  const nets: THREE.Mesh[] = [];
  const netMat = mat(0x2f8f57);
  let ti = 0, fi = 0, oi = 0;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const treeSpots: THREE.Vector3[] = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = (c - (cols - 1) / 2) * sp + (Math.random() - 0.5) * 0.4;
    const z = (r - (rows - 1) / 2) * spz + (Math.random() - 0.5) * 0.4;
    treeSpots.push(new THREE.Vector3(x, 0, z));
    const lean = (Math.random() - 0.5) * 0.4;
    // two crossing trunk pieces give the gnarled look
    trunks.setMatrixAt(ti++, new THREE.Matrix4().compose(v.set(x, 0.05, z), q.setFromEuler(e.set(lean, 0, 0.25)), sc.set(1, 1, 1)));
    trunks.setMatrixAt(ti++, new THREE.Matrix4().compose(v.set(x + 0.1, 0.05, z), q.setFromEuler(e.set(-lean, 0.8, -0.3)), sc.set(0.8, 1.1, 0.8)));
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + Math.random();
      foliage.setMatrixAt(fi++, new THREE.Matrix4().compose(v.set(x + Math.cos(a) * 0.55, 2 + k * 0.25, z + Math.sin(a) * 0.55), q.identity(), sc.setScalar(0.75 + Math.random() * 0.25)));
    }
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2 + Math.random() * 0.4;
      const rr = 1.05 + Math.random() * 0.25;
      olives.setMatrixAt(oi++, new THREE.Matrix4().makeTranslation(x + Math.cos(a) * rr, 1.75 + Math.random() * 0.7, z + Math.sin(a) * rr));
    }
    if (nets.length < Math.min(n, 2 + tier)) {
      const net = box(2.6, 0.03, 2.6, netMat, x, 0.12, z);
      net.castShadow = false;
      net.visible = false;
      nets.push(net);
      g.add(net);
    }
  }
  for (const im of [trunks, foliage, olives]) { im.castShadow = true; im.receiveShadow = true; g.add(im); }

  // crates of olives by the gate
  const crateCount = [2, 4, 6, 8][tier];
  for (let i = 0; i < crateCount; i++) {
    const cx = 2.2 + (i % 2) * 0.75, cz = hd + 0.6 + Math.floor(i / 2) % 2 * 0.65, cy = Math.floor(i / 4) * 0.42;
    g.add(box(0.65, 0.4, 0.55, i % 3 ? 0x3f8f39 : PAL.red, cx, cy, cz), box(0.56, 0.06, 0.46, OLIVE_DARK, cx, cy + 0.36, cz));
  }
  if (tier >= 2) {
    const hut = group(box(2.4, 1.8, 2, PAL.stone, 0, 0, 0), gableRoof(2.4, 0.9, 2, TERRACOTTA, 0, 1.8, 0, 0.25), panel(0.7, 1.3, PAL.woodDark, 0, 0, 1.01));
    hut.position.set(-hw + 1.8, 0, hd - 1.6);
    g.add(hut);
  }
  if (tier >= 3) {
    const trailer = group(box(1.6, 0.6, 2.2, 0x3f8f39, 0, 0.45, 0));
    for (let k = 0; k < 4; k++) trailer.add(box(0.6, 0.35, 0.5, OLIVE_DARK, -0.4 + (k % 2) * 0.8, 1.05, -0.5 + Math.floor(k / 2) * 1));
    for (const x of [-0.85, 0.85]) { const wh = cyl(0.35, 0.35, 0.2, PAL.black, x, 0.35, 0, 10); wh.rotation.z = Math.PI / 2; trailer.add(wh); }
    trailer.position.set(-4.4, 0, hd + 1.1);
    trailer.rotation.y = Math.PI / 2;
    g.add(trailer);
  }

  // picker with a long pole
  const picker = makeWorker(0x3f8f39, PAL.yellow);
  const pole = box(0.05, 2.6, 0.05, PAL.woodLight, 0, 0.3, 0.1);
  pole.position.set(0, 0.75, 0);
  equip(picker, 'pole');
  hold(picker, pole, 'staff');
  g.add(picker);
  const stops = treeSpots.slice(0, Math.min(treeSpots.length, 5)).map((p) => new THREE.Vector3(p.x + 1.1, 0.06, p.z + 0.6));
  const walk = patrol(picker, stops, 1.0, 2.6);

  return {
    group: root, anchorY: 4.4,
    update(t, dt, info) {
      const target = growthTarget(info);
      easeGrowth(oliveMat.userData.uGrowth, target, dt);
      const ripe = oliveMat.userData.uGrowth.value > 0.6;
      for (const net of nets) net.visible = ripe;
      picker.visible = info.worker;
      if (info.worker) walk(t, dt, info.status === 'working');
    },
  };
};

// ------------------------------------------------------------- oil press ---

/**
 * Stone press house with a terracotta roof. Under the open shed a stone wheel
 * rolls round the basin while it works, stainless tanks stand at the side and
 * crates of bottles fill up through the cycle. Tiers add tanks, a stone tower
 * and a delivery truck.
 */
export const oilPress: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [5, 5.6, 6.2, 6.8][tier], d = 4.2, H = 3;
  g.add(box(Math.min(w + 6, 11.6), 0.15, d + 5, PAL.stone, 0.85, 0, 0.8));
  g.add(box(w, H, d, 0xe9dcc0, 0, 0.15, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.35, H, 0.35, PAL.stoneDark, sx * (w / 2 - 0.1), 0.15, sz * (d / 2 - 0.1)));
  g.add(gableRoof(w, 1.5, d, TERRACOTTA, 0, 0.15 + H, 0, 0.35));
  // arched door + windows with green shutters
  fx.door(1.1, 1.7, PAL.woodDark, -w / 4, 0.15, d / 2 + 0.03);
  const arch = cyl(0.55, 0.55, 0.06, PAL.woodDark, -w / 4, 1.85, d / 2 + 0.03, 12);
  arch.rotation.x = Math.PI / 2;
  g.add(arch);
  for (const x of [w / 8, w / 2.9]) {
    g.add(panel(0.7, 0.8, PAL.glass, x, 1.45, d / 2 + 0.03));
    for (const s of [-1, 1]) g.add(panel(0.32, 0.85, 0x5d8a3a, x + s * 0.53, 1.43, d / 2 + 0.04));
  }
  g.add(box(w * 0.5, 0.5, 0.08, PAL.cream, 0, 0.15 + H - 0.7, d / 2 + 0.05));
  // olive-branch emblem on the sign
  for (let k = 0; k < 3; k++) g.add(sphere(0.12, OLIVE_DARK, -0.4 + k * 0.4, 0.15 + H - 0.45, d / 2 + 0.12, 0));

  // open shed with the stone mill (side facing the camera)
  const shx = Math.min(w / 2 + 2.1, 5.2), shz = 0.6;
  for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) g.add(box(0.18, 2.6, 0.18, PAL.woodDark, shx + x, 0.15, shz + z));
  const shedRoof = box(3.8, 0.15, 3.8, TERRACOTTA, shx, 2.8, shz);
  shedRoof.rotation.z = -0.12;
  g.add(shedRoof);
  g.add(cyl(1.35, 1.45, 0.6, PAL.stoneDark, shx, 0.15, shz, 16), cyl(1.15, 1.15, 0.05, 0x9da33a, shx, 0.72, shz, 16));
  const millArm = new THREE.Group();
  millArm.position.set(shx, 0.75, shz);
  const wheel = cyl(0.62, 0.62, 0.38, PAL.stone, 0.55, 0.62, 0, 14);
  wheel.rotation.z = Math.PI / 2;
  millArm.add(cyl(0.08, 0.08, 1.8, PAL.woodDark, 0, 0, 0, 6), box(1.3, 0.12, 0.12, PAL.woodDark, 0.55, 0.62, 0), wheel);
  g.add(millArm);

  // stainless tanks
  const tanks = [1, 2, 3, 4][tier];
  for (let i = 0; i < tanks; i++) {
    const tx = -w / 2 - 1.1, tz = -d / 2 + 0.8 + i * 1.3;
    g.add(cyl(0.55, 0.55, 2.2, PAL.metal, tx, 0.15, tz, 12), cone(0.55, 0.45, PAL.metal, tx, 2.35, tz, 12), cyl(0.06, 0.06, 0.3, PAL.metalDark, tx, 2.75, tz, 6));
    for (const [lx, lz] of [[-0.35, -0.35], [0.35, 0.35]]) g.add(box(0.08, 0.2, 0.08, PAL.metalDark, tx + lx, 0, tz + lz));
  }

  // bottle crates: instanced bottles, visible count follows the cycle
  const CR = tier >= 2 ? 3 : 2;
  const perCrate = 12;
  const bottleGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.34, 6);
  bottleGeo.translate(0, 0.17, 0);
  const bottles = new THREE.InstancedMesh(bottleGeo, mat(0x6f8f22), CR * perCrate);
  let bi = 0;
  for (let c = 0; c < CR; c++) {
    const cx = shx - 1 + c * 1, cz = shz + 2.6;
    g.add(box(0.9, 0.25, 0.7, PAL.plank, cx, 0.15, cz));
    for (let k = 0; k < perCrate; k++) bottles.setMatrixAt(bi++, new THREE.Matrix4().makeTranslation(cx - 0.33 + (k % 4) * 0.22, 0.4, cz - 0.22 + Math.floor(k / 4) * 0.22));
  }
  bottles.castShadow = true;
  g.add(bottles);

  // stone tower with a weather vane
  let vane: THREE.Object3D | undefined;
  if (tier >= 2) {
    const tx = w / 2 - 0.8, tz = -d / 2 + 0.6;
    g.add(box(1.4, H + 2.4, 1.4, PAL.stone, tx, 0.15, tz), hipRoof(1.9, 1.3, 1.9, TERRACOTTA, tx, 0.15 + H + 2.4, tz));
    g.add(panel(0.5, 0.6, PAL.glass, tx, H + 0.8, tz + 0.71));
    vane = group(box(0.05, 0.6, 0.05, PAL.black, 0, 0, 0), box(0.7, 0.18, 0.04, PAL.black, 0.2, 0.5, 0));
    vane.position.set(tx, 0.15 + H + 3.7, tz);
    g.add(vane);
  }
  // delivery truck with oil drums
  let truck: THREE.Group | undefined;
  if (tier >= 3) {
    truck = group(box(1.3, 1.1, 1.2, 0x5d8a3a, 0, 0.4, 1), box(1.2, 0.5, 0.05, PAL.glass, 0, 0.9, 1.6), box(1.4, 0.3, 2.2, PAL.metalDark, 0, 0.35, -0.6));
    for (let k = 0; k < 4; k++) truck.add(cyl(0.25, 0.25, 0.6, 0xb9b42e, -0.3 + (k % 2) * 0.6, 0.65, -1.2 + Math.floor(k / 2) * 0.7, 10));
    for (const [x, z] of [[0.65, 1], [-0.65, 1], [0.65, -1.1], [-0.65, -1.1]]) { const wh = cyl(0.28, 0.28, 0.2, PAL.black, x, 0.28, z, 10); wh.rotation.z = Math.PI / 2; truck.add(wh); }
    g.add(truck);
  }

  const miller = makeWorker(0x8a6d3b, 0x5d8a3a, 'cap');
  miller.position.set(shx - 1.9, 0.15, shz + 0.4);
  miller.rotation.y = Math.PI / 2;
  g.add(miller);

  return {
    group: g, anchorY: H + 3.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const working = info.status === 'working';
      millArm.rotation.y = fx.clock * 1.4; wheel.rotation.x = fx.clock * 2.6;
      const fillK = growthTarget(info);
      bottles.count = Math.round(fillK * CR * perCrate);
      if (vane) vane.rotation.y = Math.sin(t * 0.3) * 0.6;
      if (truck) {
        const k = (t * 0.05) % 1;
        const out = k < 0.5 ? k * 2 : (1 - k) * 2;
        const e2 = out * out * (3 - 2 * out);
        // shuttles across the yard: oil drums from the shed to the front door and back (stays on the lot)
        truck.position.set(-2 + e2 * 5, 0.15, 4.5);
        turnTo(truck, k < 0.5 ? Math.PI / 2 : -Math.PI / 2, dt);
        truck.position.z -= Math.abs(Math.cos(truck.rotation.y)) * 0.95; // swings in while turning, off the kerb
      }
      miller.visible = info.worker;
      if (info.worker) { if (working) poseWork(miller, t); else poseIdle(miller, t); }
    },
  };
};

// ------------------------------------------------------- breakfast house ---

/**
 * Kahvaltı Konağı – the empire's showpiece. A two-storey Ottoman mansion: stone
 * ground floor, white plaster upper floor with dark timber beams and a bay
 * window (cumba), wide hipped terracotta roof. In the courtyard a plane tree
 * shades the breakfast tables, a copper samovar steams and guests eat. Tiers add
 * tables, a third floor bay, the basket van and festive lights with a rooftop
 * basket sign.
 */
export const breakfastHouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const w = [6, 6.6, 7.2, 7.8][tier], d = 4.6;
  const G = 2.6, U = 2.6;
  g.add(box(Math.min(w + 5, 12.2), 0.15, d + 6, 0xd9cdb3, 0, 0, 1.2));
  // ground floor: stone
  g.add(box(w, G, d, 0xd8c9a8, 0, 0.15, 0));
  for (let k = 0; k < 4; k++) g.add(box(w + 0.04, 0.06, d + 0.04, 0xbfae8a, 0, 0.5 + k * 0.55, 0));
  // upper floor: overhanging plaster with timber frame
  const uy = 0.15 + G;
  g.add(box(w + 0.6, 0.25, d + 0.6, BEAM, 0, uy, 0));
  g.add(box(w + 0.5, U, d + 0.5, PLASTER, 0, uy + 0.25, 0));
  const fz = (d + 0.5) / 2 + 0.02;
  for (let k = 0; k <= 6; k++) g.add(box(0.12, U, 0.05, BEAM, -(w + 0.5) / 2 + (k / 6) * (w + 0.5), uy + 0.25, fz));
  g.add(box(w + 0.5, 0.12, 0.05, BEAM, 0, uy + 0.25 + U / 2, fz));
  for (let k = 0; k < 6; k++) { const br = box(0.09, 1.3, 0.05, BEAM, -(w + 0.5) / 2 + ((k + 0.5) / 6) * (w + 0.5), uy + 0.35, fz); br.rotation.z = k % 2 ? 0.55 : -0.55; g.add(br); }
  // bay window (cumba) projecting from the upper floor
  // windows use the shared glass material, so the day/night system lights them at dusk
  const glow = mat(PAL.glass);
  const bay = new THREE.Group();
  bay.add(box(2.2, U - 0.2, 0.9, PLASTER, 0, 0, 0), box(2.4, 0.15, 1.1, BEAM, 0, -0.1, 0), box(2.4, 0.15, 1.1, BEAM, 0, U - 0.3, 0));
  for (let k = 0; k < 3; k++) bay.add(box(0.5, 0.9, 0.04, glow, -0.7 + k * 0.7, 0.75, 0.46));
  for (const sx of [-1, 1]) { const brace = box(0.12, 0.9, 0.12, BEAM, sx * 0.9, -0.75, 0.2); brace.rotation.x = 0.6; bay.add(brace); }
  bay.position.set(0, uy + 0.35, fz + 0.45);
  g.add(bay);
  // upper floor side windows with shutters
  for (const x of [-(w / 2) + 0.9, w / 2 - 0.9]) {
    g.add(box(0.7, 0.9, 0.04, glow, x, uy + 1.0, fz + 0.03));
    for (const s of [-1, 1]) g.add(box(0.3, 0.95, 0.04, 0x7a4a2a, x + s * 0.5, uy + 0.98, fz + 0.04));
  }
  // ground floor: arched double door, windows with iron bars
  fx.door(1.3, 1.9, 0x6e4325, 0, 0.15, d / 2 + 0.03, 0, 'double');
  const arch = cyl(0.65, 0.65, 0.06, 0x6e4325, 0, 2.05, d / 2 + 0.03, 14);
  arch.rotation.x = Math.PI / 2;
  g.add(arch);
  for (const x of [-w / 3, w / 3]) {
    g.add(box(0.9, 1, 0.04, glow, x, 0.95, d / 2 + 0.03));
    for (let k = 0; k < 4; k++) g.add(box(0.04, 1, 0.05, PAL.black, x - 0.33 + k * 0.22, 0.95, d / 2 + 0.06));
  }
  // wide hipped roof with eaves + chimney
  const roofY = uy + 0.25 + U;
  const roof = hipRoof(w + 1.8, 1.9, d + 1.8, 0xb5452e, 0, roofY, 0);
  g.add(roof, box(w + 1.2, 0.15, d + 1.2, BEAM, 0, roofY - 0.05, 0));
  g.add(box(0.5, 1.6, 0.5, PAL.stoneDark, w / 3, roofY + 0.3, -0.6), box(0.7, 0.15, 0.7, BEAM, w / 3, roofY + 1.9, -0.6));
  const chimney = smokePuffs(g, w / 3, roofY + 2.2, -0.6, 3);

  // courtyard: plane tree, tables, samovar
  const cz = d / 2 + 1.9;
  const treeX = Math.max(-w / 2 - 1.8, -5.2);
  const planeTrunk = new THREE.Mesh(trunkGeometry(0.3, 0.42, 2.9, 4, 1.1, 2), mat(PAL.trunk));
  planeTrunk.position.set(treeX, 0.15, cz - 0.6); planeTrunk.castShadow = true;
  g.add(planeTrunk);
  const crown = new THREE.Group();
  const crownMat = makeSwayMaterial(PAL.leaf, 0.03);
  for (const [x, y, z, r] of [[0, 3.6, 0, 1.8], [1.1, 3.3, 0.6, 1.2], [-1, 3.4, -0.5, 1.3], [0.2, 4.4, 0.2, 1.2]] as [number, number, number, number][]) {
    const s = new THREE.Mesh(crownGeometry(r), crownMat);
    s.position.set(x, y, z);
    s.castShadow = true;
    crown.add(s);
  }
  crown.position.set(treeX, 0.15, cz - 0.6);
  g.add(crown);

  const tableCount = [2, 3, 4, 5][tier];
  const guests: THREE.Group[] = [];
  const shirts = [PAL.red, PAL.denim, 0xf5c23e, 0x5aae46, 0x8a7bc8, PAL.orange];
  const dishColors = [0xffc93c, PAL.red, OLIVE_DARK, HONEY, PAL.white, 0xd98e3f];
  for (let i = 0; i < tableCount; i++) {
    const tx = -w / 2 + 0.6 + (i % 3) * 2.3, tz = cz + Math.floor(i / 3) * 1.9;
    g.add(box(1.6, 0.08, 0.9, PAL.white, tx, 0.85, tz), box(0.1, 0.7, 0.1, PAL.woodDark, tx - 0.6, 0.15, tz), box(0.1, 0.7, 0.1, PAL.woodDark, tx + 0.6, 0.15, tz));
    for (let k = 0; k < 6; k++) g.add(cyl(0.12, 0.12, 0.05, dishColors[(k + i) % dishColors.length], tx - 0.55 + (k % 3) * 0.55, 0.93, tz - 0.2 + Math.floor(k / 3) * 0.4, 8));
    g.add(cyl(0.05, 0.05, 0.15, 0xb0302a, tx, 0.93, tz, 6)); // tea glass
    for (const s of [-1, 1]) {
      g.add(box(0.5, 0.45, 0.4, PAL.woodLight, tx + s * 0.35, 0.15, tz + s * 0.75));
      if ((i + (s > 0 ? 1 : 0)) % 2 === 0 || tier >= 2) {
        const guest = makeGuest(shirts[(i * 2 + (s > 0 ? 1 : 0)) % shirts.length], shirts[(i + 3) % shirts.length]);
        guest.position.set(tx + s * 0.35, 0.18, tz + s * 0.78);
        guest.rotation.y = s > 0 ? Math.PI : 0;
        guest.scale.setScalar(0.95);
        g.add(guest);
        guests.push(guest);
      }
    }
  }
  // copper samovar with steam
  const smx = w / 2 - 0.4, smz = cz + 0.5;
  g.add(box(1, 0.85, 0.7, PAL.woodDark, smx, 0.15, smz));
  g.add(cyl(0.3, 0.36, 0.7, COPPER, smx, 1, smz, 12), sphere(0.3, COPPER, smx, 1.72, smz, 1), cyl(0.07, 0.07, 0.3, COPPER, smx, 2, smz, 6), cyl(0.12, 0.12, 0.14, PAL.white, smx, 2.3, smz, 8));
  const steam = smokePuffs(g, smx, 2.45, smz, 3);
  // cook
  const cook = makeWorker(PAL.white, PAL.white, 'chef');
  cook.position.set(smx + 0.1, 0.15, smz - 0.8);
  g.add(cook);

  // basket van (tier 2+)
  let van: THREE.Group | undefined;
  if (tier >= 2) {
    van = group(box(1.3, 1.2, 2.4, 0xe07a3c, 0, 0.35, 0), box(1.2, 0.55, 0.6, PAL.glass, 0, 0.95, 0.95), box(1.35, 0.12, 2.45, PAL.white, 0, 1.55, 0));
    const basketIcon = cyl(0.32, 0.26, 0.3, 0xd98e3f, 0.67, 0.95, -0.3, 10);
    basketIcon.rotation.z = Math.PI / 2;
    van.add(basketIcon);
    for (const [x, z] of [[0.65, 0.75], [-0.65, 0.75], [0.65, -0.8], [-0.65, -0.8]]) { const wh = cyl(0.27, 0.27, 0.18, PAL.black, x, 0.27, z, 10); wh.rotation.z = Math.PI / 2; van.add(wh); }
    g.add(van);
  }
  // festive lights + rooftop basket sign (tier 3)
  let basket: THREE.Group | undefined;
  if (tier >= 3) {
    const bulb = mat(PAL.yellow, { emissive: 0x806010 });
    const wire = mat(PAL.black);
    const sag = (k: number) => 2.6 - Math.sin(k * Math.PI) * 0.35;
    for (let row = 0; row < 2; row++) {
      const z = cz - 0.9 + row * 1.9;
      // poles at both ends, a sagging wire and bulbs hanging from it
      for (const x of [-w / 2 - 0.5, w / 2 + 0.5]) g.add(cyl(0.05, 0.05, 2.7, PAL.woodDark, x, 0.15, z, 5));
      for (let k = 0; k < 9; k++) {
        const x0 = -w / 2 - 0.5 + (k / 9) * (w + 1), x1 = -w / 2 - 0.5 + ((k + 1) / 9) * (w + 1);
        const y0 = sag(k / 9) + 0.12, y1 = sag((k + 1) / 9) + 0.12;
        const seg = box(Math.hypot(x1 - x0, y1 - y0), 0.025, 0.025, wire, (x0 + x1) / 2, (y0 + y1) / 2 - 0.0125, z);
        seg.rotation.z = Math.atan2(y1 - y0, x1 - x0);
        seg.castShadow = false;
        g.add(seg);
      }
      for (let k = 0; k < 10; k++) g.add(sphere(0.07, bulb, -w / 2 - 0.5 + (k / 9) * (w + 1), sag(k / 9), z, 0));
    }
  }
  if (tier >= 1) {
    basket = new THREE.Group();
    basket.add(cyl(0.75, 0.55, 0.6, 0xd98e3f, 0, 0, 0, 12));
    for (let k = 0; k < 3; k++) basket.add(cyl(0.77 - k * 0.07, 0.77 - k * 0.07, 0.05, 0x8e4e16, 0, 0.12 + k * 0.17, 0, 12));
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.06, 6, 16, Math.PI), mat(0x8e4e16));
    handle.position.y = 0.6;
    basket.add(handle);
    basket.add(sphere(0.22, 0xffc93c, -0.3, 0.68, 0.1, 1), sphere(0.2, PAL.red, 0.25, 0.7, -0.1, 1), sphere(0.15, OLIVE_DARK, 0.05, 0.72, 0.3, 1), cyl(0.12, 0.14, 0.3, HONEY, 0.3, 0.68, 0.25, 8));
    basket.position.set(-w / 4, roofY + 1.6, 0.7);
    g.add(group(cyl(0.06, 0.06, 1, PAL.metalDark, -w / 4, roofY + 0.6, 0.7, 6)), basket);
  }
  // flags of the export countries along the front (tier 2+)
  if (tier >= 2) {
    const flagCols = [[0xd52b1e, PAL.white], [0x2e9e44, 0xf7d417], [0x012169, PAL.white], [0xff9933, 0x138808]];
    flagCols.forEach(([a, b], k) => {
      const fx = Math.min(w / 2 + 3.2, 6), fz = -d / 2 + 0.6 + k * 1.3;
      g.add(cyl(0.04, 0.04, 3.4, PAL.metal, fx, 0.15, fz, 5), box(0.04, 0.4, 0.8, a, fx, 3.15, fz + 0.4), box(0.045, 0.2, 0.8, b, fx, 3.05, fz + 0.4));
    });
  }

  return {
    group: g, anchorY: roofY + 2.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const working = info.status === 'working';
      chimney(t, working);
      steam(t * 0.8, true);
      if (basket) basket.rotation.y += dt * (working ? 0.8 : 0.2);
      guests.forEach((gu, i) => {
        // now and then the cup goes up to the mouth
        poseSit(gu, Math.max(0, Math.sin(t * 0.9 + i * 1.7) * 2.2 - 1.2), false);
      });
      cook.visible = info.worker;
      if (info.worker) { if (working) poseWork(cook, t); else poseIdle(cook, t); }
      if (van) {
        const k = (t * 0.045) % 1;
        const out = k < 0.5 ? k * 2 : (1 - k) * 2;
        const e2 = out * out * (3 - 2 * out);
        van.position.set(Math.min(w / 2 + 2.2, 5.2), 0.15, -d / 2 - 0.4 + e2 * 7.5);
        turnTo(van, k < 0.5 ? 0 : Math.PI, dt);
      }
    },
  };
};
