import * as THREE from 'three';
import { box, cyl, group, roundSphere, sphere } from '../geom';
import { PAL, mat } from '../materials';

/** Little stylised farm worker. `shirt` and hat colours identify the role. */
export function makeWorker(shirt: number, hat: number = PAL.yellow, hatStyle: 'straw' | 'cap' | 'chef' | 'none' = 'straw'): THREE.Group & { userData: { legs: THREE.Object3D[]; arms: THREE.Object3D[] } } {
  const g = new THREE.Group() as any;
  const legL = box(0.16, 0.42, 0.16, PAL.denim, 0, -0.42, 0);
  const legR = box(0.16, 0.42, 0.16, PAL.denim, 0, -0.42, 0);
  const legPivotL = group(legL); legPivotL.position.set(-0.1, 0.42, 0);
  const legPivotR = group(legR); legPivotR.position.set(0.1, 0.42, 0);
  const body = cyl(0.2, 0.24, 0.5, shirt, 0, 0.4, 0, 8);
  const head = roundSphere(0.19, PAL.skin, 0, 1.08, 0, 10);
  const armL = box(0.11, 0.42, 0.11, shirt, 0, -0.4, 0);
  const armR = box(0.11, 0.42, 0.11, shirt, 0, -0.4, 0);
  const armPivotL = group(armL); armPivotL.position.set(-0.28, 0.86, 0);
  const armPivotR = group(armR); armPivotR.position.set(0.28, 0.86, 0);
  g.add(legPivotL, legPivotR, body, head, armPivotL, armPivotR);
  if (hatStyle === 'straw') {
    g.add(cyl(0.34, 0.34, 0.04, hat, 0, 1.2, 0, 12), cyl(0.15, 0.19, 0.16, hat, 0, 1.22, 0, 10));
  } else if (hatStyle === 'cap') {
    g.add(cyl(0.2, 0.2, 0.12, hat, 0, 1.2, 0, 10), box(0.2, 0.03, 0.18, hat, 0, 1.2, 0.18));
  } else if (hatStyle === 'chef') {
    g.add(cyl(0.18, 0.15, 0.3, PAL.white, 0, 1.22, 0, 10), roundSphere(0.2, PAL.white, 0, 1.52, 0, 8));
  }
  // eyes
  g.add(sphere(0.03, PAL.black, -0.07, 1.1, 0.17, 0), sphere(0.03, PAL.black, 0.07, 1.1, 0.17, 0));
  g.userData = { legs: [legPivotL, legPivotR], arms: [armPivotL, armPivotR] };
  g.traverse((o: THREE.Object3D) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Walk-cycle pose. `phase` advances with distance travelled. */
export function poseWalk(w: THREE.Group, phase: number, amount = 1): void {
  const { legs, arms } = w.userData as { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  const s = Math.sin(phase) * 0.7 * amount;
  legs[0].rotation.x = s; legs[1].rotation.x = -s;
  arms[0].rotation.x = -s; arms[1].rotation.x = s;
}

export type VillagerStyle = 'farmer' | 'scarf' | 'elder' | 'kid';
export interface VillagerData { legs: THREE.Object3D[]; arms: THREE.Object3D[]; umbrella: THREE.Object3D; basket: THREE.Object3D | null; style: VillagerStyle }

const SHIRTS = [0x6aa84f, 0xc0504d, 0x4f81bd, 0xe69138, 0x8e7cc3, 0x76a5af, 0xd5a6bd, 0xbf9000];
const SCARVES = [0xd64d6a, 0x3d85c6, 0xf1c232, 0x93c47d, 0xe06666];

/**
 * A villager (v0.25): built on the worker figure, in four looks: a farmer in
 * a straw hat, a woman in a headscarf and long skirt, an elder with white
 * hair and a cane, and a child. Some carry a basket; an umbrella opens in the rain.
 */
export function makeVillager(style: VillagerStyle, seed: number): THREE.Group & { userData: VillagerData } {
  const pick = <T,>(a: T[], k = 0) => a[Math.abs(Math.floor(seed * 7919 + k * 104729)) % a.length];
  const shirt = style === 'elder' ? 0x8f8a80 : pick(SHIRTS);
  const g = makeWorker(shirt, style === 'farmer' ? PAL.yellow : pick(SCARVES, 1), style === 'farmer' ? 'straw' : style === 'kid' ? 'cap' : 'none') as any;
  const extra: THREE.Object3D[] = [];
  if (style === 'scarf') {
    const scarf = pick(SCARVES, 2);
    extra.push(roundSphere(0.215, scarf, 0, 1.13, -0.065, 10));
    extra.push(cyl(0.12, 0.2, 0.22, scarf, 0, 0.92, -0.06, 8)); // knot and fall at the back
    extra.push(cyl(0.24, 0.33, 0.5, pick(SCARVES, 3), 0, 0.2, 0, 10)); // long skirt over the legs
  } else if (style === 'elder') {
    extra.push(roundSphere(0.19, 0xeeeeee, 0, 1.15, -0.075, 8));
    const cane = cyl(0.025, 0.025, 0.9, PAL.woodDark, 0.36, 0.45, 0.12, 5);
    cane.rotation.z = -0.12;
    extra.push(cane);
  }
  for (const e of extra) { e.castShadow = true; g.add(e); }
  // basket in the right hand for some
  let basket: THREE.Object3D | null = null;
  if (style !== 'elder' && seed % 1 > 0.45) {
    basket = group(box(0.3, 0.2, 0.22, PAL.wood, 0, 0, 0), box(0.26, 0.05, 0.18, pick([0xd9534f, 0xf0ad4e, 0x5cb85c, 0xf7e27c], 4), 0, 0.12, 0));
    basket.position.set(0, -0.48, 0.06);
    (g.userData.arms[1] as THREE.Object3D).add(basket);
  }
  // umbrella, folded away until it rains
  const umbrella = group(cyl(0.012, 0.012, 0.75, PAL.black, 0, 0.37, 0, 4), cylinderCanopy(pick(SCARVES, 5)));
  umbrella.position.set(-0.28, 1.0, 0.1);
  umbrella.visible = false;
  g.add(umbrella);
  g.userData = { ...g.userData, umbrella, basket, style };
  if (style === 'kid') g.scale.setScalar(0.72);
  return g;
}

function cylinderCanopy(color: number): THREE.Mesh {
  const c = cyl(0.03, 0.55, 0.22, color, 0, 0.78, 0, 8);
  c.castShadow = true;
  return c;
}

/** Standing pose: arms and legs at rest. */
export function poseIdle(w: THREE.Group, t: number): void {
  const { legs, arms } = w.userData as { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  legs[0].rotation.x = 0; legs[1].rotation.x = 0;
  arms[0].rotation.x = Math.sin(t * 1.3) * 0.05; arms[1].rotation.x = -Math.sin(t * 1.3) * 0.05;
}

/** Working pose: arms move up and down (hammering, kneading...). */
export function poseWork(w: THREE.Group, t: number): void {
  const { legs, arms } = w.userData as { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  legs[0].rotation.x = 0; legs[1].rotation.x = 0;
  arms[0].rotation.x = -1.2 + Math.sin(t * 8) * 0.5;
  arms[1].rotation.x = -1.2 + Math.cos(t * 8) * 0.5;
}

/**
 * Moves a worker between waypoints, pausing to "work" at each one.
 * Purely cosmetic; returns an updater.
 */
export function patrol(w: THREE.Group, points: THREE.Vector3[], speed = 1.4, pause = 1.6) {
  let i = 0, wait = Math.random() * pause, phase = 0;
  w.position.copy(points[0]);
  return (t: number, dt: number, active: boolean) => {
    if (!active) { poseWork(w, t * 0.2); return; }
    if (wait > 0) { wait -= dt; poseWork(w, t); return; }
    const target = points[(i + 1) % points.length];
    const d = target.clone().sub(w.position);
    d.y = 0;
    const dist = d.length();
    if (dist < 0.05) { i = (i + 1) % points.length; wait = pause; return; }
    const step = Math.min(dist, speed * dt);
    w.position.addScaledVector(d.normalize(), step);
    w.rotation.y = Math.atan2(d.x, d.z);
    phase += step * 5;
    poseWalk(w, phase);
    w.position.y = Math.abs(Math.sin(phase)) * 0.05;
  };
}

export function makeCow(): THREE.Group {
  const g = new THREE.Group();
  const body = box(1.0, 0.6, 1.5, PAL.cow, 0, 0.55, 0);
  g.add(body);
  // spots
  g.add(box(0.5, 0.35, 0.02, PAL.cowSpot, 0.2, 0.7, 0.76), box(0.02, 0.3, 0.5, PAL.cowSpot, 0.51, 0.75, -0.2), box(0.02, 0.35, 0.45, PAL.cowSpot, -0.51, 0.65, 0.3), box(0.55, 0.02, 0.5, PAL.cowSpot, -0.1, 1.15, -0.2));
  const head = new THREE.Group();
  head.add(box(0.55, 0.5, 0.55, PAL.cow, 0, -0.25, 0.15), box(0.5, 0.25, 0.25, PAL.pink, 0, -0.3, 0.48));
  head.add(cyl(0.04, 0.06, 0.22, PAL.cream, -0.2, 0.02, 0.05, 6), cyl(0.04, 0.06, 0.22, PAL.cream, 0.2, 0.02, 0.05, 6));
  head.add(sphere(0.05, PAL.black, -0.15, 0.05, 0.43, 0), sphere(0.05, PAL.black, 0.15, 0.05, 0.43, 0));
  head.add(box(0.18, 0.08, 0.12, PAL.cowSpot, -0.33, -0.02, 0.1), box(0.18, 0.08, 0.12, PAL.cowSpot, 0.33, -0.02, 0.1));
  head.position.set(0, 1.05, 0.8);
  g.add(head);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.35, 0.55], [0.35, 0.55], [-0.35, -0.55], [0.35, -0.55]]) {
    const leg = group(box(0.18, 0.5, 0.18, PAL.cow, 0, -0.5, 0), box(0.2, 0.1, 0.2, PAL.cowSpot, 0, -0.55, 0));
    leg.position.set(x, 0.55, z);
    g.add(leg);
    legs.push(leg);
  }
  g.add(cyl(0.03, 0.03, 0.5, PAL.cow, 0, 0.5, -0.78, 5));
  g.userData = { legs, head };
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Wander behaviour inside a rectangle for animals. */
export function wander(obj: THREE.Group, minX: number, maxX: number, minZ: number, maxZ: number, speed = 0.6) {
  const target = new THREE.Vector3();
  let wait = Math.random() * 3, phase = Math.random() * 10;
  const pick = () => target.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  obj.position.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  pick();
  const { legs, head } = obj.userData as { legs: THREE.Object3D[]; head: THREE.Object3D };
  return (t: number, dt: number) => {
    if (wait > 0) {
      wait -= dt;
      head.rotation.x = 0.35 + Math.sin(t * 2 + phase) * 0.15; // grazing
      for (const l of legs) l.rotation.x *= 0.9;
      return;
    }
    head.rotation.x *= 0.9;
    const d = target.clone().sub(obj.position);
    const dist = d.length();
    if (dist < 0.1) { wait = 2 + Math.random() * 5; pick(); return; }
    const want = Math.atan2(d.x, d.z);
    let diff = want - obj.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    obj.rotation.y += diff * Math.min(1, dt * 3);
    obj.position.addScaledVector(d.normalize(), Math.min(dist, speed * dt));
    phase += dt * 6;
    legs[0].rotation.x = legs[3].rotation.x = Math.sin(phase) * 0.4;
    legs[1].rotation.x = legs[2].rotation.x = -Math.sin(phase) * 0.4;
  };
}

/**
 * Delivery truck. Tier changes size/colour: pickup → box truck → big rig; tier 4 is the
 * refrigerated rig (white reefer box with a cooling unit). `paint` overrides the cab colour.
 */
/** Length of each truck model (pikap, kamyonet, -, tır, soğutmalı tır). */
export const TRUCK_LENGTHS = [2.6, 3.0, 3.6, 4.4, 4.4];

export interface TruckData {
  wheels: THREE.Object3D[];
  /** Crates/pallets in the bed or box; shown according to the load. */
  cargo: THREE.Group;
  /** 0..1 share of the load aboard. */
  setLoad(f: number): void;
  /** 0..1 how far the rear doors are open (box trucks). */
  setDoors(f: number): void;
  len: number;
}

export function makeTruck(tier: number, paint?: number): THREE.Group & { userData: TruckData } {
  const g = new THREE.Group() as any;
  const reefer = tier >= 4;
  tier = Math.min(tier, 3);
  const colors = [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen];
  const c = paint ?? colors[tier];
  const len = [2.6, 3.0, 3.6, 4.4][tier];
  const wheels: THREE.Object3D[] = [];
  // chassis
  g.add(box(1.3, 0.25, len, PAL.black, 0, 0.35, 0));
  // cab
  g.add(box(1.3, 0.9, 1.1, c, 0, 0.55, len / 2 - 0.55));
  g.add(box(1.22, 0.4, 0.05, PAL.glass, 0, 1.0, len / 2 + 0.01));
  g.add(box(1.32, 0.35, 0.6, PAL.glass, 0, 1.0, len / 2 - 0.5));
  g.add(box(1.3, 0.12, 1.1, c, 0, 1.4, len / 2 - 0.55));
  g.add(box(0.2, 0.12, 0.05, PAL.yellow, -0.45, 0.65, len / 2 + 0.02), box(0.2, 0.12, 0.05, PAL.yellow, 0.45, 0.65, len / 2 + 0.02));
  // tail lights
  g.add(box(0.16, 0.1, 0.04, PAL.redDark, -0.5, 0.5, -len / 2 - 0.01), box(0.16, 0.1, 0.04, PAL.redDark, 0.5, 0.5, -len / 2 - 0.01));
  const bedLen = len - 1.2;
  const bedZ = -0.6;
  const cargo = new THREE.Group();
  const crates: THREE.Mesh[] = [];
  const doors: THREE.Group[] = [];
  const crateColors = [PAL.plank, PAL.woodLight, PAL.wood];
  if (tier === 0) {
    // open bed: floor, low sides, tailgate; crates stack two rows deep
    g.add(box(1.3, 0.08, bedLen, PAL.woodDark, 0, 0.6, bedZ));
    g.add(box(0.06, 0.32, bedLen, PAL.woodLight, -0.62, 0.68, bedZ), box(0.06, 0.32, bedLen, PAL.woodLight, 0.62, 0.68, bedZ));
    g.add(box(1.3, 0.32, 0.06, PAL.woodLight, 0, 0.68, bedZ - bedLen / 2 + 0.03));
    for (let i = 0; i < 6; i++) {
      const cr = box(0.48, 0.42, 0.42, crateColors[i % 3], i % 2 ? 0.27 : -0.27, 0.68 + Math.floor(i / 4) * 0.42, bedZ + 0.45 - (Math.floor(i / 2) % 2) * 0.5);
      cargo.add(cr); crates.push(cr);
    }
  } else {
    // box body with an open back closed by two doors; pallets inside show through
    const bh = 1.3, by = 0.6, bodyCol = tier >= 2 ? PAL.white : PAL.cream;
    g.add(box(1.4, 0.06, bedLen, PAL.woodDark, 0, by, bedZ));
    g.add(box(0.05, bh, bedLen, bodyCol, -0.675, by, bedZ), box(0.05, bh, bedLen, bodyCol, 0.675, by, bedZ));
    g.add(box(1.4, bh, 0.05, bodyCol, 0, by, bedZ + bedLen / 2 - 0.025));
    g.add(box(1.4, 0.05, bedLen, bodyCol, 0, by + bh - 0.05, bedZ));
    g.add(box(1.42, 0.25, bedLen * 0.7, reefer ? 0x5fb4e0 : c, 0, 1.1, bedZ));
    if (reefer) {
      // cooling unit on the front of the box and a frosty stripe
      g.add(box(1.0, 0.7, 0.3, PAL.metal, 0, 1.15, bedZ + bedLen / 2 + 0.1));
      g.add(box(0.7, 0.08, 0.04, PAL.metalDark, 0, 1.5, bedZ + bedLen / 2 + 0.26));
      g.add(box(1.43, 0.08, bedLen * 0.9, 0xbfe6f7, 0, 1.75, bedZ));
    }
    for (const side of [-1, 1]) {
      const hinge = new THREE.Group();
      hinge.position.set(side * 0.7, by, bedZ - bedLen / 2);
      const leaf = box(0.7, bh - 0.04, 0.05, bodyCol, -side * 0.35, 0.02, -0.03);
      hinge.add(leaf, box(0.04, 0.9, 0.06, PAL.metalDark, -side * 0.62, 0.2, -0.06));
      hinge.userData.side = side;
      g.add(hinge);
      doors.push(hinge);
    }
    const rows = Math.max(2, Math.floor(bedLen / 0.62));
    for (let i = 0; i < rows * 2; i++) {
      const cr = box(0.55, 0.55, 0.5, crateColors[i % 3], i % 2 ? 0.3 : -0.3, by + 0.06, bedZ + bedLen / 2 - 0.35 - Math.floor(i / 2) * 0.6);
      cargo.add(cr); crates.push(cr);
    }
  }
  g.add(cargo);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.25, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const zs = tier >= 3 ? [len / 2 - 0.55, -len / 2 + 0.5, -len / 2 + 1.2] : [len / 2 - 0.55, -len / 2 + 0.55];
  for (const z of zs) for (const x of [-0.68, 0.68]) {
    const w = new THREE.Mesh(wheelGeo, (box(1, 1, 1, PAL.black).material as THREE.Material));
    w.position.set(x, 0.32, z);
    w.castShadow = true;
    g.add(w);
    wheels.push(w);
  }
  let shown = -1, open = -1;
  const data: TruckData = {
    wheels, cargo, len,
    setLoad(f) {
      // box trucks fill from the front, so the last pallets in are the first seen through the doors
      const n = Math.round(Math.max(0, Math.min(1, f)) * crates.length);
      if (n === shown) return;
      shown = n;
      crates.forEach((cr, i) => (cr.visible = i < n));
    },
    setDoors(f) {
      const k = Math.max(0, Math.min(1, f));
      if (Math.abs(k - open) < 1e-3) return;
      open = k;
      for (const d of doors) d.rotation.y = d.userData.side * k * 1.9;
    },
  };
  data.setLoad(0);
  g.userData = data;
  return g;
}

export function makeTractor(): THREE.Group & { userData: { wheels: THREE.Object3D[] } } {
  const g = new THREE.Group() as any;
  g.add(box(1.0, 0.6, 1.8, PAL.roofGreen, 0, 0.55, 0.2));
  g.add(box(0.9, 0.9, 0.8, PAL.roofGreen, 0, 1.1, -0.4));
  g.add(box(0.85, 0.5, 0.82, PAL.glass, 0, 1.3, -0.4));
  g.add(box(0.95, 0.08, 0.9, PAL.yellow, 0, 2.0, -0.4));
  g.add(cyl(0.06, 0.06, 0.6, PAL.black, 0.3, 1.1, 0.8, 6));
  const wheels: THREE.Object3D[] = [];
  const big = new THREE.CylinderGeometry(0.55, 0.55, 0.35, 12); big.rotateZ(Math.PI / 2);
  const small = new THREE.CylinderGeometry(0.32, 0.32, 0.25, 10); small.rotateZ(Math.PI / 2);
  const tire = box(1, 1, 1, PAL.black).material as THREE.Material;
  for (const x of [-0.65, 0.65]) {
    const b = new THREE.Mesh(big, tire); b.position.set(x, 0.55, -0.45); b.castShadow = true; g.add(b); wheels.push(b);
    const s = new THREE.Mesh(small, tire); s.position.set(x, 0.32, 0.85); s.castShadow = true; g.add(s); wheels.push(s);
  }
  // rear harvester rake
  g.add(box(2.2, 0.3, 0.3, PAL.yellow, 0, 0.35, -1.25));
  const driver = new THREE.Group();
  driver.add(roundSphere(0.17, PAL.skin, 0, 1.45, -0.4, 8), cyl(0.3, 0.3, 0.04, PAL.yellow, 0, 1.6, -0.4, 10));
  g.add(driver);
  g.userData = { wheels };
  return g;
}

export interface CartData {
  wheels: THREE.Object3D[];
  /** Load share 0..1 and the colour of what it carries. */
  setLoad(share: number, color: number): void;
  /** Engine and wagon upgrade tiers (v0.22). */
  setTier(speed: number, cap: number): void;
}

/** One wagon: floor, sides and a load heap that grows from the floor. */
function makeWagon(len: number, wheelGeo: THREE.BufferGeometry, tire: THREE.Material, wheels: THREE.Object3D[]) {
  const w = new THREE.Group();
  w.add(box(1.06, 0.12, len, PAL.wood, 0, 0.5, 0));
  for (const x of [-0.5, 0.5]) w.add(box(0.06, 0.32, len, PAL.woodDark, x, 0.62, 0));
  w.add(box(1.06, 0.32, 0.06, PAL.woodDark, 0, 0.62, -len / 2 + 0.03));
  w.add(box(1.06, 0.32, 0.06, PAL.woodDark, 0, 0.62, len / 2 - 0.03));
  const load = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.5, len - 0.14).translate(0, 0.25, 0), mat(0xf2c14e));
  load.position.set(0, 0.62, 0);
  load.castShadow = true;
  w.add(load);
  for (const x of [-0.56, 0.56]) for (const z of len > 1.8 ? [-len / 2 + 0.45, len / 2 - 0.45] : [0]) {
    const wh = new THREE.Mesh(wheelGeo, tire); wh.position.set(x, 0.26, z); wh.castShadow = true; w.add(wh); wheels.push(wh);
  }
  return { w, load };
}

/**
 * A building's own farm cart (v0.21): a small tractor towing a wagon. The load
 * heaps up in the wagon in the colour of the goods. Nose towards +z.
 * Upgrades show (v0.22): the wagon grows, a second wagon joins from wagon tier 3;
 * the engine gets twin exhausts, a roof beacon and a racing stripe.
 */
export function makeCart(paint: number): THREE.Group & { userData: CartData } {
  const g = new THREE.Group() as THREE.Group & { userData: CartData };
  const tractor = new THREE.Group();
  tractor.add(box(0.9, 0.5, 1.2, paint, 0, 0.42, 0.95));
  tractor.add(box(0.8, 0.7, 0.62, paint, 0, 0.9, 0.62));
  tractor.add(box(0.74, 0.42, 0.64, PAL.glass, 0, 1.05, 0.62));
  tractor.add(box(0.86, 0.07, 0.72, PAL.white, 0, 1.6, 0.62));
  tractor.add(cyl(0.04, 0.04, 0.42, PAL.black, 0.24, 0.92, 1.35, 6));
  tractor.add(roundSphere(0.14, PAL.skin, 0, 1.22, 0.6, 8));
  const exhaust2 = cyl(0.05, 0.05, 0.6, PAL.metal, -0.24, 0.92, 1.3, 6);
  const beacon = new THREE.Group();
  beacon.add(box(0.5, 0.08, 0.14, PAL.black, 0, 1.67, 0.62), box(0.16, 0.1, 0.12, 0xff8a1e, -0.15, 1.75, 0.62), box(0.16, 0.1, 0.12, 0xff8a1e, 0.15, 1.75, 0.62));
  const stripe = new THREE.Group();
  stripe.add(box(0.92, 0.08, 1.22, PAL.white, 0, 0.93, 0.95), box(0.2, 0.52, 0.02, PAL.white, 0, 0.42, 1.56));
  tractor.add(exhaust2, beacon, stripe);
  g.add(tractor);
  g.add(box(0.12, 0.08, 0.5, PAL.black, 0, 0.42, 0.15));
  const wheels: THREE.Object3D[] = [];
  const big = new THREE.CylinderGeometry(0.4, 0.4, 0.26, 12); big.rotateZ(Math.PI / 2);
  const small = new THREE.CylinderGeometry(0.24, 0.24, 0.2, 10); small.rotateZ(Math.PI / 2);
  const tire = mat(PAL.black);
  for (const x of [-0.52, 0.52]) {
    for (const [geo, y, z] of [[big, 0.4, 0.62], [small, 0.24, 1.3]] as const) {
      const w = new THREE.Mesh(geo, tire); w.position.set(x, y, z); w.castShadow = true; tractor.add(w); wheels.push(w);
    }
  }
  // wagons for each look: [length, second wagon]
  const wagons = [1.5, 1.8, 2.1].map((len) => makeWagon(len, small, tire, wheels));
  const second = makeWagon(1.8, small, tire, wheels);
  const bar2 = box(0.12, 0.08, 0.4, PAL.black, 0, 0.42, 0);
  g.add(...wagons.map((x) => x.w), second.w, bar2);
  let shown = -1, col = -1, look = 0, twin = false;
  const place = () => {
    const len = [1.5, 1.8, 2.1][look];
    wagons.forEach((x, i) => { x.w.visible = i === look; x.w.position.z = -len / 2; });
    second.w.visible = twin; bar2.visible = twin;
    bar2.position.z = -len - 0.18;
    second.w.position.z = -len - 0.36 - 0.9;
  };
  const loads = () => [wagons[look].load, ...(twin ? [second.load] : [])];
  g.userData = {
    wheels,
    setLoad(share: number, color: number) {
      const s = Math.round(Math.max(0, Math.min(1, share)) * 8) / 8;
      if (s !== shown) { shown = s; for (const l of [...wagons.map((x) => x.load), second.load]) { l.visible = s > 0; l.scale.set(1, Math.max(0.05, s), 1); } }
      if (color !== col) { col = color; for (const l of loads()) l.material = mat(color); second.load.material = mat(color); for (const x of wagons) x.load.material = mat(color); }
    },
    setTier(speed: number, cap: number) {
      look = cap >= 3 ? (cap >= 5 ? 2 : 1) : Math.min(2, cap);
      twin = cap >= 3;
      place();
      exhaust2.visible = speed >= 2;
      beacon.visible = speed >= 3;
      stripe.visible = speed >= 4;
      tractor.scale.setScalar(1 + 0.05 * speed);
    },
  };
  g.userData.setTier(0, 0);
  g.userData.setLoad(0, 0xf2c14e);
  return g;
}
