import * as THREE from 'three';
import { box, cyl, gableRoof, panel, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeWorker, patrol } from './characters';
import { smokePuffs } from './farmCore';
import type { ModelFactory } from './types';

/**
 * Railway (v0.14): the station building, the freight train and the level crossing.
 * The station's local −x faces the track (the rails run along local z at x ≈ −6.5).
 */

const STATION_WALL = 0xf0dcb4;
const STATION_TRIM = 0x8a5a3a;
const LOCO = 0x2f6d4a;
const LOCO_DARK = 0x214d35;
/** Wagon colours, by position in the train. */
const WAGONS = [0xb0473a, 0x4f7fb8, 0xd9a03a, 0xb0473a, 0x5d9b50, 0x4f7fb8];

/** Height of the rail heads above the bed (the train's wheels sit here). */
export const RAIL_TOP = 0.32;
/** Length of the locomotive and of one wagon, metres. */
export const LOCO_LEN = 6.4;
export const WAGON_LEN = 5.4;

// ----------------------------------------------------------------- station --

/**
 * A two-storey brick-trimmed station with a canopy over the platform. Tiers add
 * benches and lamps, a goods shed with a crane, then a clock tower.
 */
export const railStation: ModelFactory = (tier) => {
  const g = new THREE.Group();
  // platform: from the building to the track edge
  const plat = box(3.6, 0.55, 15, PAL.stone, -2.8, 0, 0);
  plat.castShadow = false;
  g.add(plat);
  const edge = box(0.35, 0.03, 15, PAL.yellow, -4.42, 0.55, 0);
  edge.castShadow = false;
  g.add(edge);
  for (let z = -7; z <= 7; z += 1.5) { const seam = box(3.6, 0.02, 0.04, PAL.stoneDark, -2.8, 0.55, z); seam.castShadow = false; g.add(seam); }
  // forecourt toward the road
  const yard = box(5.2, 0.12, 15, 0xcfc6b5, 1.6, 0, 0);
  yard.castShadow = false;
  g.add(yard);

  // building
  const w = tier >= 3 ? 9 : 7.4;
  g.add(box(3.4, 3.2, w, STATION_WALL, 0.6, 0.12, 0));
  g.add(box(3.5, 0.3, w + 0.1, STATION_TRIM, 0.6, 0.12, 0));
  g.add(box(3.5, 0.18, w + 0.1, STATION_TRIM, 0.6, 3.2, 0));
  const roof = gableRoof(w, 1.5, 3.4, PAL.roofOrange, 0.6, 3.32, 0, 0.35);
  roof.rotation.y = Math.PI / 2;
  g.add(roof);
  g.add(box(0.5, 1.1, 0.5, STATION_TRIM, 1.2, 3.8, w / 2 - 1.2));
  // doors and windows on the platform side (−x) and the road side (+x)
  for (const side of [-1, 1]) {
    const x = 0.6 + side * 1.72;
    const rot = side < 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(panel(1.1, 2.0, PAL.woodDark, x, 0.42, 0, rot));
    for (const z of [-w / 2 + 1.1, w / 2 - 1.1, -1.7, 1.7]) g.add(panel(0.8, 1.0, PAL.glass, x, 1.4, z, rot));
  }
  // station sign over the platform door
  g.add(box(0.1, 0.5, 2.6, PAL.roofBlue, -1.18, 2.55, 0), box(0.12, 0.12, 2.2, PAL.white, -1.22, 2.74, 0));
  // canopy on posts
  const canopyLen = tier >= 1 ? 13 : 8;
  g.add(box(3.4, 0.14, canopyLen, PAL.roofGray, -2.7, 2.75, 0));
  g.add(box(3.5, 0.2, 0.1, STATION_TRIM, -2.7, 2.62, canopyLen / 2), box(3.5, 0.2, 0.1, STATION_TRIM, -2.7, 2.62, -canopyLen / 2));
  for (let z = -canopyLen / 2 + 0.6; z <= canopyLen / 2 - 0.5; z += 2.4) g.add(cyl(0.08, 0.08, 2.2, STATION_TRIM, -3.6, 0.55, z, 6));
  // platform clock
  const clock = cyl(0.32, 0.32, 0.12, PAL.white, -3.6, 2.2, 0, 14);
  clock.rotation.z = Math.PI / 2;
  g.add(clock);

  // luggage and parcels waiting on the platform
  const parcels = new THREE.Group();
  for (let i = 0; i < 6; i++) parcels.add(box(0.5, 0.42, 0.5, i % 3 ? PAL.plank : PAL.woodLight, -2.6 + (i % 2) * 0.55, 0.55 + Math.floor(i / 4) * 0.42, -5.4 + (i % 4) * 0.55));
  g.add(parcels);

  if (tier >= 1) {
    for (const z of [-3.2, 3.2]) {
      g.add(box(0.5, 0.45, 1.6, PAL.wood, -1.7, 0.55, z), box(0.12, 0.45, 1.6, PAL.woodDark, -1.5, 1.0, z));
    }
    for (const z of [-6.6, 6.6]) {
      g.add(cyl(0.06, 0.06, 2.4, PAL.black, -4.0, 0.55, z, 6), roundSphere(0.2, 0xfff1b8, -4.0, 3.0, z, 8));
    }
  }
  if (tier >= 2) {
    // goods shed at the north end with a small jib crane
    g.add(box(3.6, 2.4, 3.8, PAL.redDark, 2.4, 0.12, -7.4));
    g.add(gableRoof(3.6, 0.9, 3.8, PAL.roofGray, 2.4, 2.52, -7.4));
    g.add(panel(1.6, 1.8, PAL.woodDark, 0.59, 0.12, -7.4, -Math.PI / 2));
    const yard2 = box(5.2, 0.12, 2.2, 0xcfc6b5, 1.6, 0, -8.6);
    yard2.castShadow = false;
    g.add(yard2);
  }
  if (tier >= 3) {
    g.add(box(1.6, 2.6, 1.6, STATION_WALL, 0.6, 4.6, 0), box(1.7, 0.2, 1.7, STATION_TRIM, 0.6, 7.2, 0));
    const spire = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.6, 4), mat(PAL.roofOrange));
    spire.position.set(0.6, 8.2, 0);
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = true;
    g.add(spire);
    const face = cyl(0.55, 0.55, 0.1, PAL.white, -0.24, 6.0, 0, 16);
    face.rotation.z = Math.PI / 2;
    g.add(face);
  }

  // the stationmaster walks the platform; a porter wheels parcels to the train
  const master = makeWorker(PAL.roofBlue, PAL.black, 'cap');
  g.add(master);
  const walk = patrol(master, [new THREE.Vector3(-3.4, 0.55, -5.5), new THREE.Vector3(-3.4, 0.55, 5.5)], 1.1, 2.5);
  master.position.y = 0.55;
  const porter = makeWorker(PAL.orange, PAL.yellow, 'cap');
  g.add(porter);
  const carry = patrol(porter, [new THREE.Vector3(-1.9, 0.55, -4.8), new THREE.Vector3(-3.9, 0.55, -2.6)], 1.3, 1.2);

  return {
    group: g, anchorY: tier >= 3 ? 9.5 : 6.4,
    update(t, dt, info) {
      const busy = info.worker || info.status === 'working';
      walk(t, dt, true);
      master.position.y = 0.55;
      porter.visible = info.worker;
      if (porter.visible) { carry(t, dt, true); porter.position.y += 0.55; }
      parcels.visible = info.status === 'idle';
      void busy;
    },
  };
};

// ------------------------------------------------------------------- train --

export interface TrainModel {
  group: THREE.Group;
  /** Total length in metres (front of the locomotive to the end of the last wagon). */
  length: number;
  /** Shows how full the wagons are (0..1). */
  setLoad(k: number): void;
  update(time: number, speed: number): void;
}

/**
 * A diesel locomotive with box and container wagons. The group's origin is the
 * front of the locomotive; the train extends along local −z.
 */
export function makeTrain(wagons: number): TrainModel {
  const g = new THREE.Group();
  const wheels: THREE.Mesh[] = [];
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.2, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = mat(PAL.black);
  const bogie = (z: number) => {
    for (const dz of [-0.55, 0.55]) for (const x of [-0.72, 0.72]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(x, RAIL_TOP + 0.38, z + dz);
      g.add(w);
      wheels.push(w);
    }
    g.add(box(1.5, 0.22, 2.0, PAL.metalDark, 0, RAIL_TOP + 0.5, z));
  };

  // locomotive: hood unit with the cab at the front
  const L = LOCO_LEN;
  g.add(box(2.2, 0.3, L, PAL.black, 0, RAIL_TOP + 0.72, -L / 2));
  g.add(box(1.8, 1.7, L - 2.2, LOCO, 0, RAIL_TOP + 1.02, -L / 2 - 1.0));
  g.add(box(2.2, 2.3, 1.9, LOCO, 0, RAIL_TOP + 1.02, -1.15));
  g.add(box(2.24, 0.12, 2.0, LOCO_DARK, 0, RAIL_TOP + 3.32, -1.15));
  g.add(box(2.26, 0.55, 1.6, PAL.glass, 0, RAIL_TOP + 2.35, -1.15), box(1.9, 0.6, 0.06, PAL.glass, 0, RAIL_TOP + 2.3, -0.18));
  g.add(box(2.24, 0.22, L - 0.1, PAL.yellow, 0, RAIL_TOP + 1.12, -L / 2));
  g.add(box(2.3, 0.3, 0.3, PAL.redDark, 0, RAIL_TOP + 0.55, -0.1));
  const lamp = roundSphere(0.16, mat(0xfff1b8, { emissive: 0xb0a070 }), 0, RAIL_TOP + 3.0, -0.12, 8);
  g.add(lamp);
  g.add(cyl(0.16, 0.2, 0.6, PAL.metalDark, 0, RAIL_TOP + 2.72, -3.6, 8));
  g.add(box(1.6, 0.5, 1.4, PAL.metalDark, 0, RAIL_TOP + 2.72, -5.0));
  bogie(-1.4);
  bogie(-L + 1.4);
  const smoke = smokePuffs(g, 0, RAIL_TOP + 3.3, -3.6, 5);

  // wagons: alternating covered box cars and flat cars with containers
  const loads: THREE.Object3D[] = [];
  let z = -L - 0.4;
  for (let i = 0; i < wagons; i++) {
    const c = WAGONS[i % WAGONS.length];
    const z0 = z - WAGON_LEN / 2;
    g.add(box(2.0, 0.25, WAGON_LEN - 0.2, PAL.black, 0, RAIL_TOP + 0.72, z0));
    if (i % 2 === 0) {
      g.add(box(2.1, 2.0, WAGON_LEN - 0.4, c, 0, RAIL_TOP + 0.97, z0));
      const rf = box(2.2, 0.16, WAGON_LEN - 0.3, PAL.roofGray, 0, RAIL_TOP + 2.97, z0);
      g.add(rf);
      g.add(panel(1.3, 1.6, PAL.woodDark, 1.06, RAIL_TOP + 1.1, z0, Math.PI / 2), panel(1.3, 1.6, PAL.woodDark, -1.06, RAIL_TOP + 1.1, z0, -Math.PI / 2));
      // a little load poking out of the open roof hatch
      const hatch = box(1.2, 0.3, 1.6, PAL.plank, 0, RAIL_TOP + 3.0, z0);
      g.add(hatch);
      loads.push(hatch);
    } else {
      g.add(box(2.1, 0.35, WAGON_LEN - 0.3, PAL.woodDark, 0, RAIL_TOP + 0.97, z0));
      for (const [k, dz] of [[0, -1.25], [1, 1.25]] as const) {
        const cont = box(1.9, 1.8, 2.3, k ? WAGONS[(i + 2) % WAGONS.length] : c, 0, RAIL_TOP + 1.32, z0 + dz);
        g.add(cont);
        loads.push(cont);
      }
    }
    bogie(z0 - WAGON_LEN / 2 + 1.2);
    bogie(z0 + WAGON_LEN / 2 - 1.2);
    // couplers between cars
    g.add(box(0.25, 0.2, 0.6, PAL.metalDark, 0, RAIL_TOP + 0.8, z + 0.2));
    z -= WAGON_LEN + 0.3;
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  const length = -z;
  return {
    group: g,
    length,
    setLoad(k) {
      // anything aboard shows at least a third of the loads; the rest fill with the cargo
      const n = k > 0 ? Math.ceil((0.3 + 0.7 * Math.min(1, k)) * loads.length) : 0;
      loads.forEach((o, i) => { o.visible = i < Math.max(0, n); });
    },
    update(time, speed) {
      for (const w of wheels) w.rotation.x += speed / 0.38 / 60;
      smoke(time * (1 + Math.min(2, Math.abs(speed) * 0.2)), true);
    },
  };
}

// ---------------------------------------------------------- level crossing --

export interface CrossingModel {
  group: THREE.Group;
  /** 0 = barriers up (open), 1 = down (closed). Lamps flash while closing or closed. */
  update(time: number, closed: number): void;
}

/**
 * Half barriers on both sides of the track, St Andrew's crosses with twin red lamps,
 * and a plank deck between the rails. Origin is where the road meets the track centre;
 * the road runs along local x, the track along local z.
 */
export function makeCrossing(roadHalf: number): CrossingModel {
  const g = new THREE.Group();
  const arms: THREE.Group[] = [];
  const lamps: THREE.Mesh[] = [];
  const red = mat(0xff4a36, { emissive: 0xc02010 });
  const lampOff = mat(0x5a1d18);
  // plank deck between and beside the rails (sits on the road)
  const deck = box(roadHalf * 2 + 0.2, 0.08, 2.6, 0x6f6458, 0, 0.06, 0);
  deck.castShadow = false;
  deck.rotation.y = Math.PI / 2;
  g.add(deck);

  for (const side of [-1, 1]) {
    // side −1 stands on the −x (farm) side of the track, right-hand lane; +1 opposite
    const px = side * 3.2, pz = side * (roadHalf + 0.6);
    const post = new THREE.Group();
    post.position.set(px, 0, pz);
    post.add(cyl(0.1, 0.12, 2.6, PAL.white, 0, 0, 0, 8));
    for (let y = 0.3; y < 2.6; y += 0.6) post.add(cyl(0.11, 0.11, 0.25, PAL.red, 0, y, 0, 8));
    // St Andrew's cross facing the road
    for (const r of [0.75, -0.75]) {
      const bar = box(0.12, 1.2, 0.05, PAL.white, 0, 2.4, 0);
      bar.rotation.x = 0;
      bar.rotation.z = r;
      bar.rotation.y = Math.PI / 2;
      post.add(bar);
      const stripe = box(0.13, 0.35, 0.06, PAL.red, 0, 2.82, 0);
      stripe.rotation.z = r;
      stripe.rotation.y = Math.PI / 2;
      post.add(stripe);
    }
    // twin lamps on a black bar
    post.add(box(0.12, 0.25, 1.1, PAL.black, 0, 1.85, 0));
    for (const dz of [-0.42, 0.42]) {
      const l = roundSphere(0.14, lampOff, -side * 0.12, 1.98, dz, 8);
      post.add(l);
      lamps.push(l);
    }
    // barrier box and arm (pivots at the post, swings up)
    post.add(box(0.5, 0.9, 0.5, 0xe6e2d6, 0, 0, side * 0.5));
    const arm = new THREE.Group();
    arm.position.set(0, 0.85, side * 0.5);
    const len = roadHalf * 2 - 0.6;
    for (let i = 0; i < 6; i++) arm.add(box(0.1, 0.12, len / 6, i % 2 ? PAL.red : PAL.white, 0, -0.06, -side * (len / 12 + (i * len) / 6)));
    arm.add(box(0.14, 0.2, 0.6, PAL.metalDark, 0, -0.1, side * 0.25));
    post.add(arm);
    arms.push(arm);
    g.add(post);
  }
  return {
    group: g,
    update(time, closed) {
      // up = 85°, down = horizontal
      arms.forEach((a, i) => { a.rotation.x = (1 - closed) * (i === 0 ? 1 : -1) * 1.48; });
      const flash = closed > 0.02;
      const on = Math.floor(time * 2.2) % 2;
      lamps.forEach((l, i) => { l.material = flash && (i % 2) === on ? red : lampOff; });
    },
  };
}
