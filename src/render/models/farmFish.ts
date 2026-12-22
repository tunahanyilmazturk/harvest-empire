import * as THREE from 'three';
import { box, cone, cyl, gableRoof, group, panel, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { equip, makeWorker, poseIdle, poseWork } from './characters';
import { Machinery, smokePuffs } from './machines';
import type { ModelFactory } from './types';

/**
 * Fish chain (v0.13): fishing pier on the east bank → smokehouse.
 * The pier's local +z points at the river: the hut stands on the bank
 * (z −3..2.5) and the dock reaches out over the water to z ≈ 8.
 */

const FISH = 0x8fb7c9;
const FISH_BACK = 0x4f7f96;
const SMOKED = 0xc8803a;
const HUT = 0x5d8fb0;
const TAR = 0x4a3426;
/** Water surface in the building's frame (the river ribbon sits at y −0.45, the pad at ~0). */
const WATER_Y = -0.45;

/** A small fish: body, tail and a darker back. */
function makeFish(color = FISH, s = 1): THREE.Group {
  const body = sphere(0.16 * s, color, 0, 0, 0, 1);
  body.scale.set(0.55, 0.75, 1.6);
  const back = box(0.04 * s, 0.06 * s, 0.32 * s, color === FISH ? FISH_BACK : 0x8a4f22, 0, 0.1 * s, 0);
  const tail = cone(0.11 * s, 0.18 * s, color, 0, 0, -0.3 * s, 4);
  tail.rotation.x = Math.PI / 2;
  tail.scale.set(0.35, 1, 1);
  const g = group(body, back, tail);
  g.traverse((o) => { (o as THREE.Mesh).castShadow = false; });
  return g;
}

/** Rowing boat; its origin is the waterline. */
function makeRowboat(hull: number): THREE.Group {
  const g = new THREE.Group();
  const h = box(1.1, 0.4, 2.6, hull, 0, -0.15, 0);
  const bow = cone(0.55, 0.8, hull, 0, 0.05, 1.6, 4);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1, 1, 0.5);
  g.add(h, bow, box(0.9, 0.06, 2.3, PAL.woodLight, 0, 0.06, 0), box(1.12, 0.08, 0.16, PAL.woodDark, 0, 0.12, 0.3), box(1.12, 0.08, 0.16, PAL.woodDark, 0, 0.12, -0.7));
  const oar = box(0.06, 0.06, 1.8, PAL.woodLight, 0.4, 0.2, -0.2);
  oar.rotation.y = 0.25;
  g.add(oar);
  return g;
}

// ------------------------------------------------------------ fishing pier --

/**
 * A fisherman's hut with a drying rack on the bank and a plank dock on piles.
 * Tiers add a T-head with a moored rowboat, a net crane that dips its net into
 * the river while working, a second boat and lanterns along the dock.
 */
export const fishingPier: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  // bank deck
  const deck = box(8.4, 0.2, 5.4, PAL.plank, 0, 0, -0.3);
  deck.castShadow = false;
  g.add(deck);
  for (let x = -3.9; x <= 4; x += 0.75) { const seam = box(0.04, 0.02, 5.4, PAL.wood, x, 0.2, -0.3); seam.castShadow = false; g.add(seam); }
  // hut
  g.add(box(3.6, 2.3, 2.8, HUT, -2, 0.2, -1.4));
  g.add(gableRoof(3.6, 1.1, 2.8, PAL.red, -2, 2.5, -1.4, 0.25));
  fx.door(0.9, 1.6, PAL.woodDark, -1.4, 0.2, 0.02);
  g.add(panel(0.6, 0.6, PAL.glass, -2.9, 1.2, 0.02));
  g.add(box(0.7, 0.5, 0.06, PAL.white, -2.9, 1.95, 0.04));
  // life ring on the wall
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 6, 14), mat(PAL.orange));
  ring.position.set(-0.4, 1.3, 0.04);
  g.add(ring);
  // stovepipe
  g.add(cyl(0.12, 0.12, 1.4, PAL.metalDark, -3.2, 2.9, -2.2, 6));
  const smoke = smokePuffs(g, -3.2, 4.4, -2.2, 3);

  // drying rack with hanging fish
  const rack = new THREE.Group();
  rack.add(box(0.12, 1.8, 0.12, PAL.woodDark, -1.2, 0, 0), box(0.12, 1.8, 0.12, PAL.woodDark, 1.2, 0, 0), box(2.6, 0.1, 0.1, PAL.woodDark, 0, 1.75, 0));
  const hanging = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const f = makeFish(FISH, 1);
    f.rotation.x = Math.PI / 2;
    f.position.set(-1 + i * 0.4, 1.35, 0);
    hanging.add(f);
  }
  rack.add(hanging);
  rack.position.set(2.4, 0.2, -1.9);
  g.add(rack);

  // fish crates at the head of the dock: they fill through the cycle
  const crates: THREE.Group[] = [];
  for (let i = 0; i < 3 + tier; i++) {
    const c = new THREE.Group();
    c.add(box(0.8, 0.45, 0.6, PAL.woodLight, 0, 0, 0), box(0.82, 0.06, 0.62, PAL.wood, 0, 0.2, 0));
    const fill = new THREE.Group();
    for (let k = 0; k < 3; k++) { const f = makeFish(FISH, 0.9); f.rotation.y = 0.3 + k; f.position.set(-0.22 + k * 0.22, 0.48, (k % 2) * 0.12 - 0.06); fill.add(f); }
    c.add(fill);
    c.userData.fill = fill;
    c.position.set(1.4 + (i % 3) * 0.95, 0.2 + Math.floor(i / 3) * 0.5, 1.4);
    g.add(c);
    crates.push(c);
  }
  // barrel and coiled rope
  g.add(cyl(0.35, 0.35, 0.8, PAL.wood, 3.6, 0.2, -0.2, 10), cyl(0.37, 0.37, 0.06, PAL.metalDark, 3.6, 0.6, -0.2, 10));
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.07, 5, 12), mat(0xd9c49a));
  coil.rotation.x = Math.PI / 2;
  coil.position.set(-3.6, 0.28, 1.6);
  g.add(coil);

  // dock on piles
  const dockLen = [5.8, 6, 6, 6][tier];
  const dz0 = 2.3, dz1 = dz0 + dockLen;
  g.add(box(2.2, 0.2, dockLen, PAL.plank, 0, 0.05, (dz0 + dz1) / 2));
  for (let z = dz0 + 0.4; z < dz1; z += 0.5) { const s = box(2.2, 0.02, 0.04, PAL.wood, 0, 0.26, z); s.castShadow = false; g.add(s); }
  for (let z = dz0 + 0.8; z <= dz1 - 0.2; z += 1.6) for (const x of [-1, 1]) g.add(cyl(0.13, 0.13, 2.4, PAL.woodDark, x, -2.1, z, 6), cyl(0.15, 0.15, 0.25, PAL.woodDark, x, 0.25, z, 6));
  // T-head with a moored rowboat (tier 1+)
  const boats: THREE.Group[] = [];
  if (tier >= 1) {
    const tz = dz1 - 0.8;
    g.add(box(6.2, 0.2, 1.6, PAL.plank, 0, 0.05, tz));
    for (const x of [-2.8, 2.8]) g.add(cyl(0.13, 0.13, 2.4, PAL.woodDark, x, -2.1, tz, 6), cyl(0.15, 0.15, 0.4, PAL.woodDark, x, 0.25, tz - 0.6, 6));
    const b = makeRowboat(0xe0803a);
    b.position.set(3.85, WATER_Y, dz0 + 4.1);
    g.add(b);
    boats.push(b);
  }
  // net crane: a boom swings out over the water and dips the net (tier 2+)
  let boom: THREE.Group | undefined, net: THREE.Mesh | undefined;
  if (tier >= 2) {
    g.add(box(0.25, 3.2, 0.25, PAL.woodDark, 0.9, 0.25, dz1 - 0.9));
    boom = new THREE.Group();
    boom.add(box(0.16, 0.16, 2.5, PAL.woodDark, 0, 0, 1.1), box(0.04, 1, 0.04, PAL.black, 0, -0.5, 2.2));
    net = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.6, 10, 1, true), mat(0xe8dcc0, { opacity: 0.85, side: THREE.DoubleSide }));
    net.rotation.x = Math.PI;
    net.position.set(0, -1.2, 2.2);
    net.castShadow = false;
    boom.add(net);
    boom.position.set(0.9, 3.3, dz1 - 0.9);
    g.add(boom);
  }
  // lanterns along the dock and a second boat (tier 3)
  if (tier >= 3) {
    for (const z of [dz0 + 1, dz0 + 3.6]) {
      g.add(box(0.1, 1.6, 0.1, PAL.black, 1.05, 0.25, z));
      g.add(roundSphere(0.16, mat(PAL.yellow, { emissive: 0x806010 }), 1.05, 1.95, z, 8), cone(0.2, 0.2, PAL.black, 1.05, 2.12, z, 6));
    }
    const b2 = makeRowboat(0x3f7fb8);
    b2.position.set(-3.9, WATER_Y, dz0 + 3);
    b2.rotation.y = 0.15;
    g.add(b2);
    boats.push(b2);
    // pennant string from the hut to the crane
    for (let i = 0; i < 6; i++) {
      const fl = cone(0.14, 0.3, [PAL.red, PAL.yellow, PAL.white][i % 3], -0.9 + (i % 2 ? 0.05 : -0.05), 2.9 - i * 0.12, 0.8 + i * 0.95, 3);
      fl.rotation.x = Math.PI;
      g.add(fl);
    }
  }

  // fisherman casting from the end of the dock
  const fisher = equip(makeWorker(0x2f6f8f, PAL.yellow, 'straw'), 'fish');
  fisher.position.set(-0.85, 0.25, dz1 - 0.7);
  fisher.rotation.y = -Math.PI / 2; // casting sideways off the dock end
  const rod = new THREE.Group();
  const pole = box(0.04, 0.04, 2, PAL.woodDark, 0, 0, 1);
  const line = box(0.012, 2.5, 0.012, PAL.white, 0, -2.5, 2);
  line.castShadow = false;
  rod.add(pole, line);
  rod.position.set(0.22, 0.8, 0.28);
  rod.rotation.x = -0.5;
  fisher.add(rod);
  g.add(fisher);
  const bobber = sphere(0.08, PAL.red, -2.95, WATER_Y + 0.05, dz1 - 0.5, 0);
  g.add(bobber);
  // a fish that flips out of the water now and then when a catch comes in
  const jumper = makeFish(FISH, 1.2);
  jumper.visible = false;
  g.add(jumper);

  return {
    group: g, anchorY: 5.2,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      smoke(t, info.worker || a);
      const fill = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0.15;
      crates.forEach((c, i) => { c.userData.fill.visible = (i + 0.5) / crates.length <= fill + 0.01; });
      hanging.children.forEach((f, i) => { f.rotation.z = Math.sin(t * 1.3 + i) * 0.12; });
      for (const [i, b] of boats.entries()) { b.position.y = WATER_Y + Math.sin(t * 1.4 + i * 2) * 0.05; b.rotation.z = Math.sin(t * 1.1 + i) * 0.04; }
      if (boom && net) {
        const k = a ? (Math.sin(t * 0.8) + 1) / 2 : 0;
        boom.rotation.y = Math.PI / 2 + 0.1 + k * 0.6; // swings out beside the dock, back towards the bank
        net.position.y = -1.2 - k * 1.3;
      }
      // the rod twitches when a fish bites, near the end of each cycle
      const bite = a && info.progress > 0.8;
      rod.rotation.x = -0.5 + (bite ? Math.sin(t * 18) * 0.08 - 0.15 : Math.sin(t * 0.9) * 0.03);
      bobber.position.y = WATER_Y + 0.05 + (bite ? Math.sin(t * 16) * 0.05 - 0.04 : Math.sin(t * 2) * 0.02);
      fisher.visible = info.worker || a;
      bobber.visible = rod.visible = fisher.visible;
      if (fisher.visible) poseWork(fisher, t);
      // jump arc: once every few seconds while working
      const jp = (t * 0.33) % 1;
      jumper.visible = a && jp < 0.25;
      if (jumper.visible) {
        const u = jp / 0.25;
        jumper.position.set(-1.5 - u * 1.3, WATER_Y + Math.sin(u * Math.PI) * 1.1, dz0 + 3.3);
        jumper.rotation.set(0, -Math.PI / 2, 0);
        jumper.rotateX(-Math.PI / 2.6 + u * (Math.PI / 1.3));
      }
    },
  };
};

// -------------------------------------------------------------- smokehouse --

/**
 * Tarred timber smokehouse with a stone kiln chimney. Racks of golden fish
 * hang in an open slatted shed and darken through the cycle; oak logs are
 * stacked by the wall. Tiers add a barrel smoker, a fish sign and a shop
 * counter with an awning.
 */
export const smokehouse: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g);
  const pad = box(7.6, 0.18, 7, PAL.stone, 0, 0, 0.1);
  pad.castShadow = false;
  g.add(pad);
  // main house
  const w = [4.4, 4.6, 4.8, 5][tier];
  g.add(box(w, 2.8, 3.4, TAR, -1, 0.18, -1.6));
  for (let y = 0.5; y < 2.9; y += 0.45) { const s = box(w + 0.04, 0.05, 3.44, 0x3a281d, -1, y, -1.6); s.castShadow = false; g.add(s); }
  g.add(gableRoof(w, 1.3, 3.4, PAL.roofGray, -1, 2.98, -1.6, 0.3));
  fx.door(1, 1.7, PAL.woodLight, -1.8, 0.18, 0.12);
  g.add(panel(0.6, 0.6, 0xf3c36a, -0.1, 1.4, 0.12));
  // stone kiln chimney at the back corner
  const kx = -1 + w / 2 + 0.8;
  g.add(box(1.5, 1.6, 1.5, PAL.stoneDark, kx, 0.18, -2.2), cyl(0.42, 0.55, 4.2, PAL.stone, kx, 1.6, -2.2, 8), cyl(0.5, 0.5, 0.25, PAL.stoneDark, kx, 5.8, -2.2, 8));
  const fireGlow = box(0.6, 0.45, 0.05, mat(PAL.orange, { emissive: 0xb04a10 }), kx, 0.4, -1.43);
  g.add(fireGlow);
  const smoke = smokePuffs(g, kx, 6.1, -2.2, 5);
  // open slatted smoking shed in front
  const shed = new THREE.Group();
  for (const [x, z] of [[-1.3, -0.7], [1.3, -0.7], [-1.3, 0.9], [1.3, 0.9]]) shed.add(box(0.14, 2.3, 0.14, PAL.woodDark, x, 0, z));
  shed.add(box(3, 0.12, 1.9, PAL.woodDark, 0, 2.3, 0.1));
  const roofS = box(3.3, 0.1, 2.3, PAL.roofGray, 0, 2.5, 0.1);
  roofS.rotation.x = -0.12;
  shed.add(roofS);
  const fishRows: THREE.Group[] = [];
  for (let r = 0; r < 2; r++) {
    shed.add(box(2.6, 0.06, 0.06, PAL.wood, 0, 2.05 - r * 0.7, 0.1));
    const row = new THREE.Group();
    for (let i = 0; i < 6; i++) { const f = makeFish(SMOKED, 1); f.rotation.x = Math.PI / 2; f.position.set(-1.05 + i * 0.42, 1.68 - r * 0.7, 0.1); row.add(f); }
    shed.add(row);
    fishRows.push(row);
  }
  shed.position.set(1.4, 0.18, 1.4);
  g.add(shed);
  const fishMats = fishRows.flatMap((r) => r.children).map((f) => {
    const m = (f.children[0] as THREE.Mesh).material as THREE.MeshLambertMaterial;
    const own = m.clone();
    (f.children[0] as THREE.Mesh).material = own;
    return own;
  });
  // oak log pile along the side wall
  for (let k = 0; k < 7; k++) {
    const lg = cyl(0.18, 0.18, 1.4, PAL.trunk, 0, 0, 0, 7);
    lg.rotation.z = Math.PI / 2;
    lg.position.set(-1 - (w / 2) + 0.9, 0.36 + Math.floor(k / 4) * 0.32, 0.6 + (k % 4) * 0.36 - Math.floor(k / 4) * 0.18);
    lg.rotation.y = Math.PI / 2;
    g.add(lg);
  }
  // delivery baskets of fresh fish at the door (shown while there is input)
  const basket = new THREE.Group();
  for (let k = 0; k < 2; k++) {
    basket.add(cyl(0.36, 0.3, 0.42, 0xc9a46a, k * 0.85, 0, 0, 10));
    for (let i = 0; i < 3; i++) { const f = makeFish(FISH, 0.8); f.position.set(k * 0.85 - 0.12 + i * 0.12, 0.46, (i % 2) * 0.1); f.rotation.y = i; basket.add(f); }
  }
  basket.position.set(-2.6, 0.18, 1.2);
  g.add(basket);
  // barrel smoker (tier 1+)
  let smoke2: ((t: number, a: boolean) => void) | undefined;
  if (tier >= 1) {
    const bs = cyl(0.55, 0.55, 1.3, PAL.metalDark, 0, 0, 0, 12);
    bs.rotation.z = Math.PI / 2;
    bs.position.set(-3.1, 0.9, -0.2);
    g.add(bs, box(0.1, 0.7, 0.9, PAL.black, -3.6, 0.18, -0.2), box(0.1, 0.7, 0.9, PAL.black, -2.6, 0.18, -0.2), cyl(0.1, 0.1, 0.9, PAL.metalDark, -2.6, 1.4, -0.2, 6));
    smoke2 = smokePuffs(g, -2.6, 2.4, -0.2, 3);
  }
  // hanging sign with a golden fish (tier 2+)
  if (tier >= 2) {
    g.add(box(0.12, 2.6, 0.12, PAL.woodDark, -3.4, 0.18, 2.6), box(1.2, 0.1, 0.1, PAL.woodDark, -2.9, 2.7, 2.6));
    g.add(box(1, 0.6, 0.06, PAL.cream, -2.8, 2.05, 2.6));
    const sf = makeFish(SMOKED, 1.4);
    sf.rotation.y = Math.PI / 2;
    sf.position.set(-2.8, 2.35, 2.66);
    g.add(sf);
  }
  // shop counter with a striped awning (tier 3)
  if (tier >= 3) {
    g.add(box(2.2, 0.9, 0.6, PAL.woodLight, -1.2, 0.18, 2.9), box(2.3, 0.08, 0.7, PAL.woodDark, -1.2, 1.08, 2.9));
    for (let i = 0; i < 5; i++) { const s = box(0.46, 0.06, 1.2, i % 2 ? PAL.white : 0x3a9bb0, -2.12 + i * 0.46, 2.1, 2.9); s.rotation.x = 0.25; g.add(s); }
    for (const x of [-2.25, -0.15]) g.add(box(0.08, 1.95, 0.08, PAL.woodDark, x, 0.18, 3.35));
  }
  const smoker = equip(makeWorker(0x7a4f2c, PAL.white, 'cap'), 'pick');
  smoker.position.set(0.2, 0.18, 1.6);
  smoker.rotation.y = Math.PI / 2;
  g.add(smoker);
  const raw = new THREE.Color(0xe8c48a), done = new THREE.Color(SMOKED).multiplyScalar(0.8);

  return {
    group: g, anchorY: 7,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const a = info.status === 'working';
      smoke(t, a);
      smoke2?.(t + 0.5, a);
      (fireGlow.material as THREE.MeshLambertMaterial).emissiveIntensity = a ? 0.8 + Math.sin(t * 9) * 0.2 : 0.15;
      const k = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0;
      for (const m of fishMats) m.color.copy(raw).lerp(done, k);
      fishRows.forEach((r, i) => { r.visible = a || k > 0 || i === 0; r.children.forEach((f, j) => { f.rotation.z = Math.sin(t + j * 0.7) * 0.08; }); });
      basket.visible = info.status !== 'noInput';
      smoker.visible = info.worker;
      if (info.worker) { if (a) poseWork(smoker, t); else poseIdle(smoker, t); }
    },
  };
};
