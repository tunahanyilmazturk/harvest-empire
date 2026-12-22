import * as THREE from 'three';
import { box, cyl, gableRoof, panel, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { equip, makeWorker, patrol } from './characters';
import { bake, ball, joint, pane, profile, rod, soft, turned } from './rig';
import { container, crate } from './vehicles';
import { Machinery, smokePuffs } from './machines';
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
const WAGON_LEN = 5.4;

// ----------------------------------------------------------------- station --

/**
 * A two-storey brick-trimmed station with a canopy over the platform. Tiers add
 * benches and lamps, a goods shed with a crane, then a clock tower.
 */
export const railStation: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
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
    fx.door(1.1, 2.0, PAL.woodDark, x, 0.42, 0, rot, 'double');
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
    fx.door(1.6, 1.8, PAL.woodDark, 0.59, 0.12, -7.4, -Math.PI / 2, 'double');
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
  const master = equip(makeWorker(PAL.roofBlue, PAL.black, 'cap'), 'check');
  g.add(master);
  const walk = patrol(master, [new THREE.Vector3(-3.4, 0.55, -5.5), new THREE.Vector3(-3.4, 0.55, 5.5)], 1.1, 2.5);
  const porter = equip(makeWorker(PAL.orange, PAL.yellow, 'cap'), 'carry');
  g.add(porter);
  const carry = patrol(porter, [new THREE.Vector3(-1.9, 0.55, -4.8), new THREE.Vector3(-3.9, 0.55, -2.6)], 1.3, 1.2);

  return {
    group: g, anchorY: tier >= 3 ? 9.5 : 6.4,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      const busy = info.worker || info.status === 'working';
      walk(t, dt, true);
      porter.visible = info.worker;
      if (porter.visible) { carry(t, dt, true); }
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
  g.userData.beam = { front: 0, half: 0.9, reach: 22 };
  const wheels: THREE.Object3D[] = [];
  const T = RAIL_TOP;
  const bogie = (z: number) => {
    for (const dz of [-0.55, 0.55]) for (const x of [-0.72, 0.72]) {
      // flanged steel wheels with a coupling pin that shows them turning
      const w = bake('railWheel', () => [rod(0.38, 0.16, 0x4a4d53, 'x', 0, 0, 0, 16), rod(0.28, 0.2, 0x8d949b, 'x', 0, 0, 0, 14), rod(0.08, 0.26, 0x33363b, 'x', 0, 0, 0, 8),
        ...[0, 1, 2, 3].map((k) => rod(0.05, 0.22, 0x33363b, 'x', 0, Math.cos(k * 1.571) * 0.18, Math.sin(k * 1.571) * 0.18, 6))]);
      w.position.set(x, T + 0.38, z + dz);
      g.add(w);
      wheels.push(w);
    }
    g.add(joint(0, T, z, bake('bogie', () => {
      const out: THREE.Object3D[] = [soft(1.2, 0.22, 2.0, PAL.metalDark, 0, 0.5, 0, 0.05)];
      for (const x of [-0.84, 0.84]) {
        out.push(soft(0.1, 0.16, 1.9, 0x3a3d42, x, 0.46, 0, 0.04));
        for (const dz of [-0.55, 0.55]) out.push(soft(0.12, 0.24, 0.26, 0x55585e, x, 0.27, dz, 0.05));
        for (const dz of [-0.12, 0.12]) out.push(rod(0.06, 0.2, 0x8d949b, 'z', x, 0.4, dz, 8));
      }
      return out;
    })));
  };

  // locomotive (v0.36): rounded cab with a sloped nose, a hood with grilles, walkway with handrails
  const L = LOCO_LEN, wasp = 0x2b2b30;
  g.add(bake('loco', () => {
    const chrome = 0xd5d9dd, lamp = mat(0xfff1b8, { emissive: 0xb0a070 });
    const out: THREE.Object3D[] = [soft(2.2, 0.3, L, wasp, 0, T + 0.72, -L / 2, 0.06)];
    out.push(profile([[-2.15, T + 1.02], [-0.12, T + 1.02], [-0.04, T + 1.5], [-0.12, T + 2.02], [-0.5, T + 3.1], [-0.72, T + 3.32], [-2.15, T + 3.32]], 2.2, LOCO, 0.12));
    out.push(pane(0.86, [-0.13, T + 2.14], [-0.44, T + 3.0]), pane(0.86, [-0.13, T + 2.14], [-0.44, T + 3.0]));
    out[2].position.x = -0.5; out[3].position.x = 0.5;
    out.push(profile([[-1.95, T + 2.2], [-0.42, T + 2.2], [-0.66, T + 2.95], [-1.95, T + 2.95]], 2.24, PAL.glass, 0));
    for (const z of [-1.25]) out.push(soft(2.27, 0.85, 0.12, LOCO, 0, T + 2.15, z, 0.02));
    out.push(soft(2.1, 0.14, 1.7, LOCO_DARK, 0, T + 3.28, -1.35, 0.06), soft(0.7, 0.16, 0.6, PAL.metal, 0, T + 3.4, -1.4, 0.05));
    // hood
    out.push(soft(1.7, 1.75, L - 2.3, LOCO, 0, T + 1.02, -L / 2 - 1.05, 0.2), soft(1.2, 0.1, L - 2.7, LOCO_DARK, 0, T + 2.75, -L / 2 - 1.05, 0.04));
    out.push(soft(2.24, 0.2, L - 0.1, PAL.yellow, 0, T + 1.0, -L / 2, 0.04));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) { const z = -2.9 - i * 0.62; if (z > -L + 0.5) { out.push(soft(0.05, 0.8, 0.46, LOCO_DARK, s * 0.855, T + 1.55, z, 0.02)); for (let k = 0; k < 4; k++) out.push(soft(0.04, 0.05, 0.4, chrome, s * 0.885, T + 1.64 + k * 0.17, z, 0.01)); } }
      out.push(rod(0.025, L - 2.7, chrome, 'z', s * 1.04, T + 2.05, -L / 2 - 1.1, 6));
      for (let z = -2.5; z > -L + 0.2; z -= 1.15) out.push(soft(0.04, 1.0, 0.04, chrome, s * 1.04, T + 1.06, z, 0.01));
      // buffers, head lamps, steps
      out.push(rod(0.08, 0.3, 0x55585e, 'z', s * 0.7, T + 0.85, 0.08, 8), rod(0.17, 0.07, 0x3a3d42, 'z', s * 0.7, T + 0.85, 0.24, 14));
      out.push(rod(0.16, 0.08, chrome, 'z', s * 0.72, T + 1.62, -0.03, 14), rod(0.12, 0.1, lamp, 'z', s * 0.72, T + 1.62, -0.015, 12));
      for (const y of [0.25, 0.5]) out.push(soft(0.3, 0.05, 0.5, 0x55585e, s * 0.98, T + y, -2.4, 0.02));
      // wasp stripes on the front beam
      for (let i = 0; i < 3; i++) { const b = soft(0.12, 0.3, 0.04, PAL.yellow, s * (0.25 + i * 0.3), T + 0.72, 0.0, 0.01); b.rotation.z = s * -0.5; out.push(b); }
    }
    out.push(soft(1.5, 0.36, 0.2, PAL.redDark, 0, T + 0.3, -0.12, 0.06), rod(0.15, 0.1, lamp, 'z', 0, T + 3.22, -0.6, 12), rod(0.3, 0.05, 0xfaf3df, 'z', 0, T + 1.62, -0.03, 20));
    for (let i = 0; i < 3; i++) for (const q of [-1, 1]) { const b = ball(0.03, 0.085, 0.02, 0xe0a52c, q * 0.06, T + 1.56 + i * 0.1, 0.0, 8); b.rotation.z = q * -0.5; out.push(b); }
    // exhaust, radiator fans, horns
    out.push(turned([[0.2, 0], [0.17, 0.1], [0.17, 0.4], [0.22, 0.46]], PAL.metalDark, 0, T + 2.78, -3.6, 12));
    for (const z of [-4.75, -5.55]) if (z > -L + 0.4) out.push(turned([[0.42, 0], [0.42, 0.14], [0.36, 0.16], [0.34, 0.1], [0, 0.1]], PAL.metalDark, 0, T + 2.8, z, 16), soft(0.66, 0.03, 0.08, chrome, 0, T + 2.92, z, 0.01), soft(0.08, 0.03, 0.66, chrome, 0, T + 2.92, z, 0.01));
    for (const s of [-1, 1]) out.push(rod(0.045, 0.4, chrome, 'z', s * 0.35, T + 3.46, -0.85, 8));
    return out;
  }));
  bogie(-1.4);
  bogie(-L + 1.4);
  const smoke = smokePuffs(g, 0, RAIL_TOP + 3.3, -3.6, 5);

  // wagons: alternating covered box cars and flat cars with containers
  const loads: THREE.Object3D[] = [];
  let z = -L - 0.4;
  for (let i = 0; i < wagons; i++) {
    const c = WAGONS[i % WAGONS.length];
    const z0 = z - WAGON_LEN / 2;
    const W = WAGON_LEN, van = i % 2 === 0;
    g.add(joint(0, T, z0, bake(`wagon${van},${c}`, () => {
      const out: THREE.Object3D[] = [soft(2.0, 0.25, W - 0.2, wasp, 0, 0.72, 0, 0.05)], dark = new THREE.Color(c).multiplyScalar(0.78).getHex();
      for (const s of [-1, 1]) for (const e of [-1, 1]) out.push(rod(0.07, 0.24, 0x55585e, 'z', s * 0.7, 0.85, e * (W / 2 - 0.02), 8), rod(0.15, 0.06, 0x3a3d42, 'z', s * 0.7, 0.85, e * (W / 2 + 0.1), 12));
      if (van) {
        out.push(soft(2.06, 1.9, W - 0.4, c, 0, 0.97, 0, 0.05));
        out.push(profile([[-1.1, 2.82], [1.1, 2.82], [1.0, 2.98], [0.55, 3.12], [0, 3.16], [-0.55, 3.12], [-1.0, 2.98]], W - 0.3, 0xb9bec4, 0));
        out[out.length - 1].rotation.y = Math.PI / 2; // barrel roof runs along the wagon
        for (const s of [-1, 1]) {
          for (let z = -W / 2 + 0.3; z < W / 2 - 0.2; z += 0.52) if (Math.abs(z) > 0.85) out.push(soft(0.07, 1.8, 0.09, dark, s * 1.04, 1.0, z, 0.02));
          // sliding door with a cross brace, on its rail
          out.push(soft(0.08, 1.7, 1.5, PAL.plank, s * 1.05, 1.02, 0, 0.02), soft(0.06, 0.07, 3.1, 0x3a3d42, s * 1.08, 2.7, 0.4, 0.02));
          for (const y of [1.08, 2.55]) out.push(soft(0.06, 0.12, 1.46, PAL.woodDark, s * 1.09, y, 0, 0.02));
          const br = soft(0.05, 0.11, 1.9, PAL.woodDark, s * 1.09, 1.81, 0, 0.02); br.rotation.x = 0.78; out.push(br);
          out.push(soft(0.02, 0.36, 0.8, 0xfaf3df, s * 1.035, 1.9, W / 2 - 0.95, 0.005));
        }
      } else {
        out.push(soft(2.1, 0.32, W - 0.3, PAL.woodDark, 0, 0.97, 0, 0.04));
        for (let z = -W / 2 + 0.4; z < W / 2 - 0.3; z += 0.42) out.push(soft(2.04, 0.03, 0.34, PAL.plank, 0, 1.28, z, 0.01));
      }
      return out;
    })));
    if (van) {
      // a little load poking out of the open roof hatch
      const hatch = joint(0, T + 3.0, z0, ...[-0.45, 0.45].map((dz) => { const cr = crate(0.8, 0.34, 0.8, PAL.plank, dz > 0 ? PAL.apple : 0xf0b93a); cr.position.z = dz; return cr; }));
      g.add(hatch);
      loads.push(hatch);
    } else {
      for (const [k, dz] of [[0, -1.25], [1, 1.25]] as const) {
        const cont = container(1.9, 1.75, 2.3, k ? WAGONS[(i + 2) % WAGONS.length] : c);
        cont.position.set(0, T + 1.31, z0 + dz);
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
