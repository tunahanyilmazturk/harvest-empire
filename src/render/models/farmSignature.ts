import * as THREE from 'three';
import { box, cone, cyl, gableRoof, group, panel, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { equip, makeWorker, patrol, poseIdle, poseWork } from './characters';
import { Machinery, smokePuffs } from './machines';
import type { ModelFactory } from './types';

/**
 * Signature buildings of the stage 6 regions (v0.17): one per region, each
 * making the product the land is known for. All fit [-6, -5, 6, 5] in their
 * local frame (front +z) and grow over the four visual tiers.
 */

/** A turned pot (lathe), `h` tall with a belly of radius `r`. */
function pot(r: number, h: number, color: number | THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.55, 0), new THREE.Vector2(r, h * 0.45), new THREE.Vector2(r * 0.55, h * 0.85), new THREE.Vector2(r * 0.62, h), new THREE.Vector2(r * 0.5, h)];
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 10), typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const flame = (x: number, y: number, z: number, w = 0.6) => { const f = box(w, 0.25, w * 0.6, 0xff7a2a, x, y, z); f.castShadow = false; return f; };
const fillCount = (info: { status: string; progress: number }, n: number, min = 1) => min + Math.round((info.status === 'ready' ? 1 : info.progress) * (n - min));

// ----------------------------------------------------------------- pekmez ---

/**
 * Stone vineyard house with an arched door: grapes are trodden in a stone
 * basin and the juice boils down to pekmez in copper cauldrons over fires.
 * Tiers add cauldrons, barrels and a vine pergola.
 */
export const pekmezHouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.16, 9.6, 0xd8c8a8, 0, 0, 0));
  const W = [5.4, 6, 6.6, 7.2][tier];
  g.add(box(W, 3, 3.8, 0xcdb896, -1.6 + (7.2 - W) / 2 - 0.4, 0.16, -2.6));
  const hx = -1.6 + (7.2 - W) / 2 - 0.4;
  g.add(gableRoof(W, 1.3, 3.8, PAL.roofOrange, hx, 3.16, -2.6));
  const door = group(cyl(0.6, 0.6, 0.1, 0x5a3a22, 0, 1.6, 0, 12));
  door.children[0].rotation.x = Math.PI / 2;
  fx.door(1.2, 1.6, 0x5a3a22, hx, 0.16, -0.68, 0, 'double');
  door.position.set(hx, 0.16, -0.65);
  g.add(door);
  g.add(panel(0.8, 0.8, PAL.glass, hx + W / 2 - 1, 1.4, -0.68), panel(0.8, 0.8, PAL.glass, hx - W / 2 + 1, 1.4, -0.68));
  // treading basin full of grapes
  g.add(box(2.4, 0.6, 1.8, PAL.stone, 3.8, 0.16, -2.8));
  const grapes = box(2.1, 0.12, 1.5, 0x5b1e3a, 3.8, 0.66, -2.8);
  grapes.castShadow = false;
  g.add(grapes);
  for (let k = 0; k < 4; k++) g.add(box(0.7, 0.45, 0.5, PAL.woodLight, 2.8 + (k % 2) * 0.8, 0.16 + Math.floor(k / 2) * 0.45, -0.9), sphere(0.22, 0x6a2a5a, 2.8 + (k % 2) * 0.8, 0.75 + Math.floor(k / 2) * 0.45, -0.9, 0));
  // cauldrons
  const nc = [1, 2, 2, 3][tier];
  const fires: THREE.Mesh[] = [];
  const steams: ((t: number, a: boolean) => void)[] = [];
  for (let k = 0; k < nc; k++) {
    const x = -3.8 + k * 2.4, z = 2.2;
    g.add(box(1.5, 0.55, 1.5, PAL.stoneDark, x, 0.16, z));
    const f = flame(x, 0.3, z + 0.76);
    g.add(f); fires.push(f);
    g.add(cyl(0.72, 0.5, 0.75, 0xc87533, x, 0.7, z, 14));
    const s = cyl(0.64, 0.64, 0.05, 0x3a0f22, x, 1.42, z, 14); s.castShadow = false; g.add(s);
    fx.stir(x, 1.48, z, 0.62);
    steams.push(smokePuffs(g, x, 1.6, z, 3));
  }
  // barrels of finished pekmez
  const barrels = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const b = group(cyl(0.38, 0.38, 0.9, PAL.wood, 0, 0, 0, 10), cyl(0.4, 0.4, 0.07, PAL.metalDark, 0, 0.2, 0, 10), cyl(0.4, 0.4, 0.07, PAL.metalDark, 0, 0.65, 0, 10));
    b.rotation.z = Math.PI / 2;
    b.position.set(3.3 + (k % 3) * 0.9, 0.55 + Math.floor(k / 3) * 0.78, 3.4);
    barrels.add(b);
  }
  g.add(barrels);
  if (tier >= 2) {
    // vine pergola over the yard
    for (const [x, z] of [[-5, 0.6], [-0.4, 0.6], [-5, 4], [-0.4, 4]]) g.add(box(0.14, 2.5, 0.14, PAL.woodDark, x, 0.16, z));
    for (let k = 0; k < 5; k++) g.add(box(4.8, 0.08, 0.1, PAL.woodDark, -2.7, 2.6, 0.7 + k * 0.82));
    for (let k = 0; k < 9; k++) g.add(sphere(0.45, PAL.leafDark, -4.6 + (k % 5) * 1.05, 2.8, 1 + Math.floor(k / 5) * 2.2, 0));
  }
  const cook = equip(makeWorker(0x6a2a5a, PAL.yellow), 'stir');
  cook.position.set(-2.6, 0.16, 3.4);
  g.add(cook);
  return {
    group: g, anchorY: 5.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      fires.forEach((f, i) => { f.visible = fx.power > 0.05; f.scale.y = fx.power + Math.sin(t * 12 + i) * 0.35; });
      steams.forEach((s) => s(t, a));
      barrels.children.forEach((b, i) => (b.visible = i < fillCount(info, 6)));
      cook.visible = info.worker;
      if (info.worker) { if (a) poseWork(cook, t); else poseIdle(cook, t); }
    },
  };
};

// --------------------------------------------------------- pottery workshop --

/**
 * A workshop carved into a rounded tuff rock: a potter's wheel spins in the
 * doorway, a domed kiln glows and rows of terracotta pots dry in the sun.
 * Tiers add a second rock dwelling, shelves and a striped canopy.
 */
export const potteryWorkshop: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.16, 9.6, 0xd9b48a, 0, 0, 0));
  const tuff = 0xe8cfa8;
  const rock = group(sphere(2.6, tuff, 0, 1.2, 0, 1), cone(1.5, 2.8, tuff, 0, 3, 0, 9), cone(0.9, 0.9, 0x8b5a3a, 0, 5.6, 0, 8));
  rock.children[0].scale.set(1, 0.9, 0.9);
  rock.position.set(-3, 0.16, -2.4);
  g.add(rock);
  const arch = group(box(1.1, 1.5, 0.12, 0x4a2e1e, 0, 0, 0), cyl(0.55, 0.55, 0.12, 0x4a2e1e, 0, 1.5, 0, 10));
  arch.children[1].rotation.x = Math.PI / 2;
  arch.position.set(-3, 0.16, -0.25);
  g.add(arch);
  for (const [x, y] of [[-4.3, 2.4], [-1.8, 2.8], [-3, 3.9]]) g.add(panel(0.45, 0.5, 0x4a2e1e, x, y, -0.2 - Math.abs(x + 3) * 0.25));
  if (tier >= 1) {
    const r2 = group(sphere(1.8, tuff, 0, 0.9, 0, 1), cone(1, 2, tuff, 0, 2.2, 0, 8), cone(0.6, 0.6, 0x8b5a3a, 0, 4.1, 0, 7));
    r2.position.set(1.4, 0.16, -3.4);
    g.add(r2);
  }
  // kiln
  g.add(sphere(1.2, 0xb5563c, 3.8, 0.4, -2.4, 1));
  const glow = box(0.6, 0.5, 0.1, 0xff8a3a, 3.8, 0.5, -1.25);
  glow.castShadow = false;
  g.add(glow);
  const smoke = smokePuffs(g, 3.8, 1.8, -2.4, 3);
  // potter's wheel
  const wheel = group(cyl(0.45, 0.45, 0.1, PAL.woodDark, 0, 0, 0, 12), pot(0.25, 0.5, 0xb5603a, 0, 0.1, 0));
  wheel.position.set(-1.2, 0.75, 1.2);
  g.add(cyl(0.12, 0.2, 0.6, PAL.woodDark, -1.2, 0.16, 1.2, 8), wheel);
  const potter = equip(makeWorker(0xc46a3a, PAL.white, 'cap'), 'knead');
  potter.position.set(-1.2, 0.16, 2);
  potter.rotation.y = Math.PI;
  g.add(potter);
  // drying pots in rows
  const pots = new THREE.Group();
  const colors = [0xc46a3a, 0xb5563c, 0xd98a4f, 0x8f4a2a];
  for (let k = 0; k < 14; k++) pots.add(pot(0.28 + (k % 3) * 0.06, 0.6 + (k % 4) * 0.12, colors[k % 4], 1.2 + (k % 7) * 0.65, 0.16, 1.4 + Math.floor(k / 7) * 1.2));
  g.add(pots);
  if (tier >= 2) for (let k = 0; k < 3; k++) { g.add(box(2.4, 0.08, 0.5, PAL.wood, 3.6, 0.8 + k * 0.7, -4.4)); for (let j = 0; j < 4; j++) g.add(pot(0.16, 0.38, colors[(j + k) % 4], 2.7 + j * 0.6, 0.88 + k * 0.7, -4.4)); }
  if (tier >= 3) for (let i = 0; i < 6; i++) { const s = box(0.8, 0.06, 3, i % 2 ? PAL.white : 0x2f86c9, -4.6 + i * 0.8, 2.4, 2.6); s.rotation.x = 0.12; g.add(s); }
  return {
    group: g, anchorY: 6.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      wheel.rotation.y = fx.clock * 9;
      glow.visible = a;
      (glow.material as THREE.MeshLambertMaterial).emissive?.setHex(a ? 0xff6a1a : 0);
      smoke(t, a);
      pots.children.forEach((p, i) => (p.visible = i < fillCount(info, 14, 3)));
      potter.visible = info.worker;
      if (info.worker) { if (a) poseWork(potter, t); else poseIdle(potter, t); }
    },
  };
};

// --------------------------------------------------------------- trout farm --

/**
 * Concrete raceways fed by the waterfall's cold water; speckled trout circle
 * in each pool, a paddle aerator splashes and a feeding hut stands at the end.
 * Tiers add pools and a cold store.
 */
export const troutFarm: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.16, 9.6, 0xb9c4bc, 0, 0, 0));
  const np = [2, 3, 3, 4][tier];
  const fishGeo = new THREE.IcosahedronGeometry(0.2, 0); fishGeo.scale(0.6, 0.45, 1.6);
  const fishMat = mat(0x8aa8b8);
  const fish: { m: THREE.Mesh; cx: number; cz: number; r: number; ph: number }[] = [];
  const splashes: THREE.Mesh[] = [];
  for (let p = 0; p < np; p++) {
    const x = -4.6 + p * 2.5;
    // a walled basin; the water sits a little below its rim
    g.add(box(2.1, 0.24, 6.4, PAL.stoneDark, x, 0.16, -0.4));
    for (const sd of [-1, 1]) g.add(box(0.18, 0.66, 6.4, PAL.stone, x + sd * 0.96, 0.16, -0.4), box(1.74, 0.66, 0.18, PAL.stone, x, 0.16, -0.4 + sd * 3.11));
    const w = box(1.74, 0.1, 6.04, mat(0x4fb0c8, { opacity: 0.85 }), x, 0.6, -0.4);
    w.castShadow = false;
    g.add(w);
    for (let k = 0; k < 5; k++) {
      const m = new THREE.Mesh(fishGeo, fishMat);
      m.position.y = 0.6;
      g.add(m);
      fish.push({ m, cx: x, cz: -0.4, r: 0.5 + (k % 3) * 0.2, ph: k * 1.3 + p });
    }
    const sp = sphere(0.35, mat(PAL.white, { opacity: 0.7 }), x, 0.8, -3.2, 0);
    sp.castShadow = false;
    g.add(sp); splashes.push(sp);
  }
  // feed pipe and the hut
  g.add(box(np * 2.5, 0.16, 0.16, PAL.metalDark, -4.6 + (np - 1) * 1.25, 1.2, -3.8));
  const hut = group(box(2.2, 2, 1.8, PAL.white, 0, 0, 0), gableRoof(2.2, 0.8, 1.8, PAL.roofBlue, 0, 2, 0, 0.2), panel(0.7, 1.4, PAL.roofBlue, 0, 0, 0.92));
  hut.position.set(4.6, 0.16, 3.4);
  g.add(hut);
  const buckets = new THREE.Group();
  for (let k = 0; k < 6; k++) buckets.add(cyl(0.22, 0.18, 0.35, PAL.roofBlue, 3.2 + (k % 3) * 0.5, 0.16, 1.6 + Math.floor(k / 3) * 0.5, 8));
  g.add(buckets);
  if (tier >= 2) g.add(box(2.4, 2.2, 2.4, 0xdde6ec, 4.6, 0.16, -3), box(2.5, 0.2, 2.5, PAL.metalDark, 4.6, 2.36, -3), box(1, 0.6, 0.12, PAL.metal, 4.6, 1.2, -1.75));
  const keeper = equip(makeWorker(PAL.roofBlue, PAL.white, 'cap'), 'feed');
  g.add(keeper);
  const walk = patrol(keeper, [new THREE.Vector3(-4.6, 0.16, 3.4), new THREE.Vector3(-4.6 + (np - 1) * 2.5, 0.16, 3.4)], 0.8, 2.4, Math.PI);
  return {
    group: g, anchorY: 3.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      const sp = a ? 1 : 0.35;
      for (const f of fish) {
        const ang = t * sp + f.ph;
        f.m.position.x = f.cx + Math.sin(ang) * 0.45;
        f.m.position.z = f.cz + Math.cos(ang) * f.r * 3.6;
        f.m.rotation.y = ang + (Math.cos(ang) > 0 ? Math.PI : 0) * 0;
        f.m.rotation.y = Math.atan2(Math.cos(ang) * 0.45, -Math.sin(ang) * f.r * 3.6);
      }
      splashes.forEach((s, i) => { s.visible = a; s.scale.setScalar(0.7 + Math.abs(Math.sin(t * 6 + i)) * 0.6); });
      buckets.children.forEach((b, i) => (b.visible = i < fillCount(info, 6)));
      keeper.visible = info.worker;
      if (info.worker) walk(t, dt, a);
    },
  };
};

// --------------------------------------------------------- ice cream parlor --

/**
 * A snowy alpine chalet with a striped awning and a giant cone on the roof;
 * the ice cream master beats the stretchy dondurma with a long paddle at the
 * counter. Tiers add a freezer cart, benches and a second wing.
 */
export const iceCreamParlor: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.16, 9.6, 0xe9eef2, 0, 0, 0));
  const W = [5, 5.6, 6.2, 6.8][tier];
  g.add(box(W, 3, 4, 0x8b5a3a, -1, 0.16, -2.4));
  g.add(gableRoof(W, 1.8, 4, PAL.white, -1, 3.16, -2.4, 0.5));
  for (let i = 0; i < 4; i++) g.add(box(0.12, 3, 0.12, 0x6e4325, -1 - W / 2 + 0.3 + i * (W - 0.6) / 3, 0.16, -0.38));
  // counter with the cooling tubs
  g.add(box(W - 1, 1.1, 0.8, PAL.white, -1, 0.16, 0.2));
  const tubs: THREE.Mesh[] = [];
  const flavours = [0xf6ebd3, 0xf39bb5, 0x8fb34a, 0x6b4a2e];
  for (let k = 0; k < 4; k++) { const tb = cyl(0.3, 0.3, 0.16, flavours[k], -1 - (W - 1) / 2 + 0.6 + k * 0.9, 1.26, 0.2, 10); tubs.push(tb); g.add(tb); }
  for (let i = 0; i < 6; i++) { const s = box(W / 6, 0.08, 1.4, i % 2 ? PAL.white : PAL.red, -1 - W / 2 + W / 12 + (i * W) / 6, 2.6, 0.5); s.rotation.x = 0.3; g.add(s); }
  // giant cone on the roof
  const cone1 = group(cone(0.6, 1.6, 0xe0b070, 0, 0, 0, 10), sphere(0.7, 0xf6ebd3, 0, 1.75, 0, 1), sphere(0.25, PAL.red, 0, 2.4, 0, 0));
  cone1.children[0].rotation.x = Math.PI;
  cone1.children[0].position.y = 0.8;
  cone1.position.set(-1, 5.1, -2.4);
  g.add(cone1);
  // the master with the paddle
  const master = equip(makeWorker(PAL.white, PAL.red, 'cap'), 'stir');
  master.position.set(-1, 0.16, -0.7);
  g.add(master);
  const stretch = box(0.12, 0.6, 0.12, 0xf6ebd3, -1, 1.4, 0.3);
  g.add(stretch);
  // snow piles and a few customers' cones
  for (const [x, z, r] of [[4.4, -3.6, 1], [5, 3.8, 0.7], [-5.4, 3.6, 0.8]]) { const s = sphere(r, PAL.white, x, 0.1, z, 1); s.scale.y = 0.45; g.add(s); }
  const cones = new THREE.Group();
  for (let k = 0; k < 6; k++) { const c = group(cone(0.12, 0.35, 0xe0b070, 0, 0, 0, 6), sphere(0.13, flavours[k % 4], 0, 0.36, 0, 0)); c.children[0].rotation.x = Math.PI; c.children[0].position.y = 0.17; c.position.set(-3.1 + k * 0.4, 1.28, 0.55); cones.add(c); }
  g.add(cones);
  if (tier >= 1) {
    const cart = group(box(1.8, 1, 1, PAL.white, 0, 0.3, 0), box(1.9, 0.12, 1.1, 0x2f86c9, 0, 1.3, 0), cyl(0.3, 0.3, 0.1, PAL.black, -0.6, 0, 0.55, 10), cyl(0.3, 0.3, 0.1, PAL.black, 0.6, 0, 0.55, 10));
    cart.children[2].rotation.x = Math.PI / 2; cart.children[2].position.y = 0.3;
    cart.children[3].rotation.x = Math.PI / 2; cart.children[3].position.y = 0.3;
    cart.position.set(3.6, 0.16, 1.4);
    g.add(cart);
  }
  if (tier >= 2) for (const x of [1.2, 3.6]) g.add(box(1.6, 0.1, 0.5, PAL.wood, x, 0.6, 3.8), box(0.1, 0.45, 0.4, PAL.woodDark, x - 0.7, 0.16, 3.8), box(0.1, 0.45, 0.4, PAL.woodDark, x + 0.7, 0.16, 3.8));
  if (tier >= 3) g.add(box(2.6, 2.4, 3, 0x8b5a3a, 4, 0.16, -2.8), gableRoof(2.6, 1.2, 3, PAL.white, 4, 2.56, -2.8, 0.35));
  return {
    group: g, anchorY: 7.6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      const beat = a ? Math.sin(t * 5) : 0;
      stretch.scale.y = 1 + Math.max(0, beat) * 1.6;
      master.rotation.y = beat * 0.25;
      tubs.forEach((tb, i) => (tb.rotation.y = fx.clock * (1 + i * 0.2)));
      cone1.rotation.y = t * 0.4;
      cones.children.forEach((c, i) => (c.visible = i < fillCount(info, 6)));
      master.visible = info.worker;
      stretch.visible = info.worker && a;
      if (info.worker) { if (a) poseWork(master, t); else poseIdle(master, t); }
    },
  };
};

// ---------------------------------------------------------------- salt works --

/**
 * Shallow evaporation pans by the bay: the brine turns from blue to pink to
 * white, salt cones rise as the cycle runs and a little wind pump keeps the
 * pans filled. Tiers add pans, a conveyor and a sack store.
 */
export const saltWorks: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.12, 9.6, 0xe4d8b8, 0, 0, 0));
  const np = [2, 3, 4, 4][tier];
  const brine: THREE.Mesh[] = [];
  const pans: [number, number][] = [[-3.4, -2.4], [0.4, -2.4], [-3.4, 1.4], [0.4, 1.4]];
  for (let p = 0; p < np; p++) {
    const [x, z] = pans[p];
    g.add(box(3.6, 0.22, 3.4, 0xc9b28a, x, 0.12, z));
    const b = box(3.2, 0.06, 3, mat([0x7fc3d8, 0xe8b3c0, 0xf3eff0, 0x9fd3e0][p]), x, 0.34, z);
    b.castShadow = false;
    g.add(b); brine.push(b);
  }
  // salt cones
  const cones: THREE.Mesh[] = [];
  for (let k = 0; k < 5; k++) { const c = cone(0.7, 1.3, PAL.white, 3.6 + (k % 2) * 1.2, 0.12, -3.6 + k * 1.5, 10); cones.push(c); g.add(c); }
  // wind pump
  const pumpRotor = new THREE.Group();
  for (let k = 0; k < 6; k++) { const bl = box(0.12, 1, 0.04, PAL.white, 0, 0.5, 0); bl.rotation.z = (k * Math.PI) / 3; bl.position.set(Math.sin((k * Math.PI) / 3) * 0.5, Math.cos((k * Math.PI) / 3) * 0.5, 0); pumpRotor.add(bl); }
  pumpRotor.position.set(-5, 4, 4.4);
  g.add(cyl(0.08, 0.14, 4, PAL.metalDark, -5, 0.12, 4, 6), pumpRotor, box(0.1, 0.6, 0.8, PAL.red, -5, 3.7, 3.6));
  if (tier >= 2) { const belt = box(0.6, 0.12, 4, PAL.metalDark, 4.2, 0.9, 2.6); belt.rotation.x = -0.2; g.add(belt); }
  if (tier >= 3) for (let k = 0; k < 6; k++) g.add(cyl(0.28, 0.32, 0.55, PAL.white, 2.6 + (k % 3) * 0.62, 0.12 + Math.floor(k / 3) * 0.5, 4.3, 8));
  const raker = equip(makeWorker(PAL.white, PAL.yellow), 'rake');
  g.add(raker);
  const walk = patrol(raker, [new THREE.Vector3(-1.5, 0.12, -0.5), new THREE.Vector3(2.4, 0.12, -0.5)], 0.6, 2.5);
  return {
    group: g, anchorY: 4.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      const f = info.status === 'ready' ? 1 : info.progress;
      cones.forEach((c, i) => { const s = Math.max(0.15, Math.min(1, f * 5 - i)); c.scale.set(s, s, s); });
      pumpRotor.rotation.z = fx.clock * 3 + t * 0.4;
      brine.forEach((b, i) => (b.position.y = 0.34 - (a ? ((t * 0.05 + i * 0.25) % 1) * 0.04 : 0)));
      raker.visible = info.worker;
      if (info.worker) walk(t, dt, a);
    },
  };
};

// ---------------------------------------------------------------- rice mill --

/**
 * A wooden mill on stilts beside a channel: the water wheel turns while the
 * mill hulls the paddy, rice dries on woven mats and sacks pile up by the
 * door. Tiers add mats, a granary and a second wheel.
 */
export const riceMill: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.14, 9.6, 0xc9b98a, 0, 0, 0));
  // channel
  const ch = box(1.6, 0.1, 9.4, mat(0x4f9ea6, { opacity: 0.9 }), -4.9, 0.12, 0);
  ch.castShadow = false;
  g.add(box(2, 0.18, 9.6, PAL.stoneDark, -4.9, 0, 0), ch);
  // mill house on stilts
  for (const [x, z] of [[-3.2, -3.8], [0.8, -3.8], [-3.2, -0.6], [0.8, -0.6]]) g.add(box(0.22, 1, 0.22, PAL.woodDark, x, 0.14, z));
  g.add(box(4.6, 0.2, 3.8, PAL.wood, -1.2, 1.1, -2.2));
  g.add(box(4.2, 2.4, 3.4, 0xc8a060, -1.2, 1.3, -2.2));
  g.add(gableRoof(4.2, 1.6, 3.4, 0x8b6a3a, -1.2, 3.7, -2.2, 0.45));
  fx.door(1, 1.6, PAL.woodDark, -1.2, 1.3, -0.48);
  fx.spray([[-4.4, 0.45, -1.2]], { reach: 0.6, up: 0.4, drop: 0.3, jets: 5, per: 4, size: 0.06, always: true });
  const steps = box(1, 0.1, 1.4, PAL.wood, -1.2, 0.6, 0.2); steps.rotation.x = 0.5; g.add(steps);
  const wheel = new THREE.Group();
  for (let k = 0; k < 8; k++) { const sp = box(0.12, 2.6, 0.1, PAL.woodDark, 0, 0, 0); sp.position.y = -1.3; const arm = group(sp); arm.rotation.x = (k * Math.PI) / 4; wheel.add(arm); const paddle = box(0.5, 0.1, 0.6, PAL.wood, 0, 0, 0); paddle.position.set(0, Math.cos((k * Math.PI) / 4) * 1.3, Math.sin((k * Math.PI) / 4) * 1.3); wheel.add(paddle); }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.07, 6, 18), mat(PAL.woodDark)); rim.rotation.y = Math.PI / 2; wheel.add(rim);
  wheel.position.set(-4.4, 1.5, -2.2);
  g.add(wheel);
  // drying mats with rice
  const nm = [2, 3, 4, 4][tier];
  const rice: THREE.Mesh[] = [];
  for (let k = 0; k < nm; k++) {
    const x = 0.6 + (k % 2) * 2.6, z = 1.6 + Math.floor(k / 2) * 2;
    g.add(box(2.3, 0.05, 1.7, 0xc8a060, x, 0.14, z));
    const r = box(2, 0.08, 1.4, 0xf3eedc, x, 0.19, z); r.castShadow = false; g.add(r); rice.push(r);
  }
  const sacks = new THREE.Group();
  for (let k = 0; k < 6; k++) sacks.add(cyl(0.26, 0.3, 0.55, PAL.white, 2.4 + (k % 3) * 0.58, 0.14 + Math.floor(k / 3) * 0.5, -3.6, 8));
  g.add(sacks);
  if (tier >= 2) g.add(box(2, 2.2, 2, 0xc8a060, 4.6, 0.14, -2.6), cone(1.6, 1.4, 0x8b6a3a, 4.6, 2.34, -2.6, 4));
  const farmer = equip(makeWorker(0x8ccf6a, 0xe6c97a), 'hoe');
  farmer.userData.head.add(cone(0.45, 0.25, 0xe6c97a, 0, 0.28, 0, 10));
  g.add(farmer);
  const walk = patrol(farmer, [new THREE.Vector3(0.2, 0.14, 3.9), new THREE.Vector3(4, 0.14, 3.9)], 0.7, 2.6, Math.PI);
  return {
    group: g, anchorY: 6,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      wheel.rotation.x = -(fx.clock * 1.2 + t * 0.35);
      const f = info.status === 'ready' ? 1 : info.progress;
      rice.forEach((r, i) => (r.visible = f > i / nm * 0.8));
      sacks.children.forEach((s, i) => (s.visible = i < fillCount(info, 6)));
      farmer.visible = info.worker;
      if (info.worker) walk(t, dt, a);
    },
  };
};

// ---------------------------------------------------------- marble workshop --

/**
 * An open steel shed where a gantry crane lifts quarry blocks onto the wire
 * saw; polished slabs lean in racks and dust flies while it cuts. Tiers add
 * racks, a polishing line and a second crane bay.
 */
export const marbleWorkshop: ModelFactory = (tier) => {
  const g = new THREE.Group();
  g.add(box(11.6, 0.16, 9.6, 0xd6d0c4, 0, 0, 0));
  const MARBLE = 0xece8df;
  // shed frame and roof
  for (const x of [-5, -1.5, 2]) for (const z of [-4, 0.4]) g.add(box(0.25, 4.2, 0.25, 0x6b7480, x, 0.16, z));
  const roof = box(7.6, 0.18, 5, 0x9aa3ad, -1.5, 4.36, -1.8);
  roof.rotation.x = 0.06;
  g.add(roof);
  // gantry crane
  const bridge = group(box(0.3, 0.3, 4.8, 0xf5c23e, 0, 0, 0));
  bridge.position.set(-1.5, 3.7, -1.8);
  const hook = group(box(0.08, 1.2, 0.08, PAL.metalDark, 0, -1.2, 0), box(1.3, 0.7, 0.9, MARBLE, 0, -1.9, 0));
  bridge.add(hook);
  g.add(bridge);
  // saw bed and the wire
  g.add(box(2.2, 0.8, 1.6, PAL.metalDark, -3.2, 0.16, -1.8), box(0.12, 2.6, 0.12, PAL.metal, -4.4, 0.16, -1.8), box(0.12, 2.6, 0.12, PAL.metal, -2, 0.16, -1.8));
  const block = box(1.8, 1, 1.4, MARBLE, -3.2, 0.96, -1.8);
  g.add(block);
  const wire = box(2.5, 0.04, 0.04, PAL.metalDark, -3.2, 1.8, -1.8);
  g.add(wire);
  const dust = sphere(0.4, mat(PAL.white, { opacity: 0.6 }), -3.2, 1.2, -1.1, 0);
  dust.castShadow = false;
  g.add(dust);
  // slab racks
  const slabs = new THREE.Group();
  const nr = [1, 2, 2, 3][tier];
  for (let r = 0; r < nr; r++) for (let k = 0; k < 5; k++) {
    const s = box(1.6, 1.8, 0.1, k % 2 ? MARBLE : 0xe0dcd2, 0, 0, 0);
    s.position.set(3.4 + r * 0.9, 0.16, -3.6 + k * 0.32);
    s.rotation.z = 0.12;
    slabs.add(s);
  }
  g.add(slabs);
  // blocks waiting in the yard
  for (let k = 0; k < 3 + tier; k++) g.add(box(1.2, 0.9, 1, MARBLE, -4.6 + (k % 4) * 1.4, 0.16 + Math.floor(k / 4) * 0.9, 2.8));
  if (tier >= 2) g.add(box(3, 0.7, 1, PAL.metalDark, 2.6, 0.16, 2.6), box(2.6, 0.12, 0.8, MARBLE, 2.6, 0.86, 2.6));
  const op = equip(makeWorker(0xf5c23e, PAL.white, 'cap'), 'hammer');
  g.add(op);
  const walk = patrol(op, [new THREE.Vector3(-0.4, 0.16, 1.4), new THREE.Vector3(3, 0.16, 1.4)], 0.9, 2.2, 0);
  return {
    group: g, anchorY: 5.6,
    update(t, dt, info) {
      const a = info.status === 'working';
      const f = info.status === 'ready' ? 1 : info.progress;
      wire.position.y = a ? 1.8 - f * 0.8 : 1.8;
      wire.position.x = -3.2 + (a ? Math.sin(t * 20) * 0.05 : 0);
      dust.visible = a;
      dust.scale.setScalar(0.6 + Math.abs(Math.sin(t * 9)) * 0.7);
      bridge.position.z = -1.8 + Math.sin(t * 0.3) * (a ? 1.2 : 0);
      slabs.children.forEach((s, i) => (s.visible = i % 5 < fillCount(info, 5)));
      op.visible = info.worker;
      if (info.worker) walk(t, dt, a);
    },
  };
};

// ------------------------------------------------------ mineral water plant --

/**
 * A clean white bottling hall over the spring: a fountain basin bubbles at the
 * source, green bottles ride the conveyor and crates stack up for the lorries.
 * Tiers add tanks, a glass front and a crate yard.
 */
export const mineralWaterPlant: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  g.add(box(11.6, 0.16, 9.6, 0xe8ecee, 0, 0, 0));
  const W = [5.6, 6.2, 6.8, 7.4][tier];
  g.add(box(W, 3.4, 3.8, PAL.white, -1.6 + (7.4 - W) / 2, 0.16, -2.6));
  const hx = -1.6 + (7.4 - W) / 2;
  g.add(box(W + 0.1, 0.35, 3.9, 0x2f86c9, hx, 3.56, -2.6));
  g.add(panel(W - 1.2, 1.4, tier >= 2 ? PAL.glass : 0xdde6ec, hx, 1.2, -0.68));
  fx.door(1.2, 2.2, PAL.metalDark, hx - W / 2 + 1, 0.16, -0.65, 0, 'roll');
  fx.vent(hx + W / 4, 3.9, -3.2, 1.2);
  fx.belt(-1.4, 1.02, 1, 4.9, 0.62, 0, 2.4);
  fx.gears(hx + W / 2 + 0.02, 1.4, -1.7, Math.PI / 2, [{ r: 0.6, color: 0x2f86c9 }, { r: 0.4, at: 1.2 }, { r: 0.3, at: 0.1, color: PAL.metal }]);
  fx.spray([[3.6, 1.5, 2.6]], { reach: 0.85, up: 0.35, drop: 0.85, jets: 6, per: 5, size: 0.06, always: true });
  // logo drop
  g.add(sphere(0.45, 0x7fd3e0, hx, 4.5, -0.8, 1));
  // spring basin with a bubbling fountain
  g.add(cyl(1.4, 1.5, 0.5, 0xf2f0ea, 3.6, 0.16, 2.6, 16));
  const pool = cyl(1.2, 1.2, 0.06, 0x7fd3e0, 3.6, 0.62, 2.6, 16); pool.castShadow = false; g.add(pool);
  const jet = cyl(0.08, 0.16, 1, mat(PAL.white, { opacity: 0.75 }), 3.6, 0.66, 2.6, 6); jet.castShadow = false; g.add(jet);
  // tanks
  const nt = [1, 2, 2, 3][tier];
  for (let k = 0; k < nt; k++) g.add(cyl(0.7, 0.7, 3, 0x9fd3e0, 4.6 - k * 0, 0.16, -3.6 + k * 1.6 - (nt > 2 ? 0.8 : 0), 12), cone(0.72, 0.4, PAL.metal, 4.6, 3.16, -3.6 + k * 1.6 - (nt > 2 ? 0.8 : 0), 12));
  // conveyor with bottles
  g.add(box(5, 0.12, 0.7, PAL.metalDark, -1.4, 0.9, 1));
  for (const x of [-3.6, 0.8]) g.add(box(0.1, 0.75, 0.6, PAL.metalDark, x, 0.16, 1));
  const bottles: THREE.Object3D[] = [];
  for (let k = 0; k < 8; k++) { const b = group(cyl(0.11, 0.11, 0.34, 0x3f9a5a, 0, 0, 0, 8), cyl(0.05, 0.1, 0.12, 0x3f9a5a, 0, 0.34, 0, 8), cyl(0.05, 0.05, 0.05, PAL.red, 0, 0.46, 0, 6)); b.position.set(-3.8, 1.02, 1); g.add(b); bottles.push(b); }
  const crates = new THREE.Group();
  for (let k = 0; k < 8; k++) crates.add(box(0.8, 0.4, 0.6, 0x2f86c9, -4.8 + (k % 4) * 0.9, 0.16 + Math.floor(k / 4) * 0.4, 3.4));
  g.add(crates);
  const op = equip(makeWorker(0x2f86c9, PAL.white, 'cap'), 'check');
  g.add(op);
  const walk = patrol(op, [new THREE.Vector3(-3.6, 0.16, 2.3), new THREE.Vector3(1.2, 0.16, 2.3)], 1, 2, Math.PI);
  return {
    group: g, anchorY: 5.4,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      bottles.forEach((b, i) => { b.visible = fx.power > 0.02; b.position.x = -3.8 + ((fx.clock * 0.5 + i / 8) % 1) * 4.8; });
      jet.scale.y = 0.6 + Math.abs(Math.sin(t * 4)) * 0.6;
      crates.children.forEach((c, i) => (c.visible = i < fillCount(info, 8, 2)));
      op.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};
