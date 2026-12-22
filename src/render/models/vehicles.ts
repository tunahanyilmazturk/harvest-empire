import type { Beam } from '../lightField';
import * as THREE from 'three';
import { cached, mesh } from '../geom';
import { PAL, mat } from '../materials';
import { surfaceQuality } from '../surface';
import { driverParts } from './characters';
import { bake, ball, guard, joint, lampMaterial, limb, pane, profile, rod, soft, turned, wheel } from './rig';

/** Road vehicles (v0.36): rounded bodies built with the rig kit. Every vehicle's nose points towards +z. */

const CHROME = 0xd5d9dd, RUBBER = 0x2b2b30, PLATE = 0xf4f1e8, TAIL = 0xc9302c;
/** Loose goods in a wagon: smooth, so a heap reads as grain or fruit rather than rock. */
const goods = (c: number) => mat(c, { flat: false });
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
const tint = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();

/** Slatted crate, optionally heaped with produce. */
export function crate(w: number, h: number, d: number, wood: number, fill?: number): THREE.Group {
  const rich = surfaceQuality() >= 2;
  return bake(`crate${w},${h},${d},${wood},${fill}`, () => {
    const out: THREE.Object3D[] = [soft(w * 0.94, h * 0.9, d * 0.94, shade(wood, 0.72), 0, 0, 0, 0.01)];
    const t = 0.035, n = 3;
    for (let i = 0; i < n; i++) {
      const y = (i * h) / n + h * 0.03, sh = h / n - h * 0.07;
      out.push(soft(w, sh, d * 0.99, i % 2 ? wood : tint(wood, 0.12), 0, y, 0, 0.012));
    }
    for (const x of [-w / 2 + t, w / 2 - t]) for (const z of [-d / 2 + t, d / 2 - t]) out.push(soft(t * 2.2, h, t * 2.2, shade(wood, 0.85), x, 0, z, 0.01));
    if (fill !== undefined && !rich) out.push(soft(w * 0.86, h * 0.14, d * 0.86, fill, 0, h * 0.94, 0));
    else if (fill !== undefined) for (let i = 0; i < 9; i++) out.push(ball(w * 0.17, w * 0.13, w * 0.17, i % 3 ? fill : tint(fill, 0.18), ((i % 3) - 1) * w * 0.27, h * 0.96, (Math.floor(i / 3) - 1) * d * 0.27, 7));
    return out;
  });
}

/** Shipping container: corrugated walls, corner posts, doors with lock bars at the −z end. */
export function container(w: number, h: number, d: number, color: number): THREE.Group {
  return bake(`container${w},${h},${d},${color}`, () => {
    const dark = shade(color, 0.8), k = Math.min(1, h);
    const out: THREE.Object3D[] = [soft(w * 0.96, h * 0.97, d * 0.98, color, 0, h * 0.015, 0, 0.02)];
    const n = Math.max(4, Math.round(d / (0.24 * k)));
    for (let i = 1; i < n; i++) { const z = -d / 2 + (i * d) / n; for (const s of [-1, 1]) out.push(soft(0.04, h * 0.8, (d / n) * 0.45, dark, s * w * 0.485, h * 0.1, z)); out.push(soft(w * 0.86, 0.03, (d / n) * 0.45, tint(color, 0.12), 0, h * 0.975, z)); }
    for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(soft(0.09 * k, h, 0.09 * k, dark, x * (w / 2 - 0.045 * k), 0, z * (d / 2 - 0.045 * k), 0.015));
    for (const x of [-0.3, -0.1, 0.1, 0.3]) out.push(soft(0.03, h * 0.82, 0.03, CHROME, x * w, h * 0.09, -d / 2, 0.01));
    return out;
  });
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
  /** Turns the front wheels (radians, left positive) and lets the engine shake the body. */
  drive(steer: number, running: boolean, time: number): void;
  len: number;
}

/** Eases a steering wheel and shakes a running engine's body; shared by trucks and tractors. */
function driveTrain(front: THREE.Object3D[], body: THREE.Object3D) {
  let now = 0;
  for (const w of front) w.rotation.order = 'YXZ'; // steer first, then roll
  return (steer: number, running: boolean, time: number) => {
    now += (Math.max(-0.6, Math.min(0.6, steer)) - now) * 0.2;
    for (const w of front) w.rotation.y = now;
    body.position.y = running ? Math.sin(time * 47) * 0.006 : 0;
    body.rotation.z = running ? Math.sin(time * 31) * 0.003 : 0;
  };
}

/** Cab of a truck whose front is at z = f: bonneted and round for the small ones, a tall cab-over for the rigs. */
function cab(f: number, c: number, big: boolean): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], lamp = lampMaterial(), dark = shade(c, 0.6);
  const b = f - 1.1; // back wall
  if (big) {
    out.push(profile([[b, 0.42], [f, 0.42], [f, 1.02], [f - 0.12, 1.7], [f - 0.26, 1.8], [b, 1.8]], 1.32, c, 0.07));
    out.push(pane(1.12, [f + 0.005, 1.08], [f - 0.105, 1.62]));
    out.push(profile([[b + 0.3, 1.1], [f - 0.16, 1.1], [f - 0.25, 1.6], [b + 0.3, 1.6]], 1.36, PAL.glass, 0));
    // grille, visor, roof deflector and marker lamps
    for (let i = 0; i < 4; i++) out.push(soft(0.8, 0.045, 0.05, i % 2 ? CHROME : 0x3a3d42, 0, 0.66 + i * 0.075, f + 0.005, 0.01));
    out.push(soft(1.24, 0.08, 0.2, dark, 0, 1.68, f - 0.02, 0.03));
    out.push(profile([[b + 0.05, 1.8], [f - 0.3, 1.8], [b + 0.35, 2.02], [b + 0.05, 2.06]], 1.1, c, 0.04));
    for (const x of [-0.36, 0, 0.36]) out.push(ball(0.045, 0.035, 0.045, 0xf6a623, x, 1.83, f - 0.3, 6));
    for (const s of [-1, 1]) {
      out.push(rod(0.055, 1.5, CHROME, 'z', s * 0.6, 1.25, b - 0.06)); // stack, stood up below
      (out[out.length - 1] as THREE.Mesh).rotation.x = 0;
      out.push(soft(0.24, 0.1, 0.42, CHROME, s * 0.58, 0.3, b + 0.2, 0.03)); // step
    }
    // painted stripe round the cab
    out.push(soft(1.335, 0.07, 1.0, tint(c, 0.75), 0, 0.92, b + 0.56, 0.02));
  } else {
    out.push(profile([[b, 0.42], [f - 0.02, 0.42], [f, 0.52], [f - 0.02, 0.86], [f - 0.12, 0.96], [f - 0.4, 1.02], [f - 0.56, 1.45], [f - 0.68, 1.54], [b + 0.06, 1.54], [b, 1.48]], 1.28, c, 0.08));
    out.push(pane(1.08, [f - 0.415, 1.05], [f - 0.548, 1.42]));
    out.push(profile([[b + 0.1, 1.05], [f - 0.47, 1.05], [f - 0.6, 1.43], [b + 0.1, 1.43]], 1.31, PAL.glass, 0));
    out.push(pane(0.9, [b - 0.005, 1.08], [b - 0.005, 1.4]));
    // lighter roof, bonnet crease, grille
    out.push(soft(1.16, 0.07, 0.5, tint(c, 0.7), 0, 1.5, b + 0.27, 0.03));
    out.push(soft(0.1, 0.04, 0.34, tint(c, 0.25), 0, 0.965, f - 0.25, 0.015));
    for (let i = 0; i < 3; i++) out.push(soft(0.5, 0.04, 0.05, CHROME, 0, 0.6 + i * 0.08, f - 0.005, 0.01));
  }
  // head lamps in chrome rings, indicators, bumper, plate, mirrors, door seam and handle
  for (const s of [-1, 1]) {
    out.push(rod(0.115, 0.07, CHROME, 'z', s * 0.46, 0.72, f - 0.005), rod(0.088, 0.09, lamp, 'z', s * 0.46, 0.72, f + 0.008));
    out.push(ball(0.05, 0.035, 0.03, 0xf6a623, s * 0.46, 0.56, f + 0.01, 6));
    out.push(soft(0.05, 0.2, 0.12, 0x3a3d42, s * 0.76, 1.1, f - (big ? 0.12 : 0.5), 0.02), rod(0.015, 0.14, 0x3a3d42, 'x', s * 0.69, 1.18, f - (big ? 0.12 : 0.5), 5));
    out.push(soft(0.012, 0.9, 0.018, dark, s * 0.645, 0.52, b + 0.1, 0.004), soft(0.03, 0.035, 0.12, CHROME, s * 0.66, 0.93, b + 0.22, 0.01));
    out.push(guard(0.37, 0.24, dark, s * 0.66, 0.33, f - 0.55));
  }
  out.push(soft(1.36, 0.15, 0.14, CHROME, 0, 0.32, f + 0.02, 0.05), soft(0.34, 0.1, 0.03, PLATE, 0, 0.35, f + 0.1, 0.01));
  return out;
}

export function makeTruck(tier: number, paint?: number): THREE.Group & { userData: TruckData } {
  const g = new THREE.Group() as THREE.Group & { userData: TruckData };
  const reefer = tier >= 4;
  tier = Math.min(tier, 3);
  const c = paint ?? [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen][tier];
  const len = [2.6, 3.0, 3.6, 4.4][tier], f = len / 2;
  const bedLen = len - 1.2, bedZ = -0.6, back = bedZ - bedLen / 2;
  const by = 0.6, bh = 1.3, bodyCol = tier >= 2 ? 0xf3f1ea : PAL.cream;
  const zs = tier >= 3 ? [f - 0.55, -f + 0.5, -f + 1.2] : [f - 0.55, -f + 0.55];
  const body = bake(`truck${tier},${reefer},${c}`, () => {
    const out = cab(f, c, tier >= 3);
    out.push(soft(0.9, 0.2, len - 0.1, RUBBER, 0, 0.36, 0, 0.03));
    for (const z of zs) out.push(rod(0.05, 1.2, 0x55585e, 'x', 0, 0.32, z, 6));
    // rear: lamps, plate, bumper bar, mud flaps
    for (const s of [-1, 1]) {
      out.push(soft(0.2, 0.11, 0.05, TAIL, s * 0.52, 0.45, back - 0.03, 0.02), soft(0.07, 0.09, 0.055, 0xf6a623, s * 0.37, 0.46, back - 0.03, 0.01));
      out.push(soft(0.24, 0.22, 0.02, RUBBER, s * 0.62, 0.14, -f + 0.12, 0.005));
    }
    out.push(soft(0.32, 0.1, 0.03, PLATE, 0, 0.45, back - 0.03, 0.01));
    if (tier === 0) {
      // timber bed: planked floor, three-board sides with posts, a rounded tailgate
      out.push(soft(1.3, 0.09, bedLen, PAL.woodDark, 0, by, bedZ, 0.02));
      const boards = [PAL.woodLight, tint(PAL.woodLight, 0.1), shade(PAL.woodLight, 0.92)];
      for (let i = 0; i < 3; i++) {
        const y = by + 0.09 + i * 0.115;
        for (const s of [-1, 1]) out.push(soft(0.05, 0.1, bedLen, boards[i], s * 0.625, y, bedZ, 0.015));
        out.push(soft(1.24, 0.1, 0.05, boards[(i + 1) % 3], 0, y, back + 0.03, 0.015), soft(1.24, 0.1, 0.05, boards[i], 0, y, bedZ + bedLen / 2 - 0.02, 0.015));
      }
      for (const s of [-1, 1]) for (const z of [back + 0.08, bedZ, bedZ + bedLen / 2 - 0.08]) out.push(soft(0.05, 0.4, 0.07, PAL.wood, s * 0.66, by + 0.03, z, 0.01));
      for (const s of [-1, 1]) out.push(guard(0.37, 0.2, shade(c, 0.6), s * 0.67, 0.33, -f + 0.55));
    } else {
      // box body: rounded shell in thin panels, corner posts, a coloured band and a wheat-ear badge
      out.push(soft(1.4, 0.07, bedLen, 0x55585e, 0, by - 0.01, bedZ, 0.02));
      for (const s of [-1, 1]) {
        out.push(soft(0.05, bh, bedLen, bodyCol, s * 0.675, by, bedZ, 0.02));
        for (const z of [back + 0.05, bedZ + bedLen / 2 - 0.05]) out.push(soft(0.09, bh + 0.02, 0.1, CHROME, s * 0.67, by, z, 0.03));
        out.push(soft(0.02, 0.3, bedLen - 0.2, reefer ? 0x5fb4e0 : c, s * 0.7, 0.98, bedZ, 0.005));
        out.push(soft(0.025, 0.05, bedLen - 0.2, reefer ? 0xbfe6f7 : tint(c, 0.6), s * 0.7, 1.33, bedZ, 0.005));
        // badge: a cream disc with an ear of wheat (a snowflake on the reefer)
        out.push(rod(0.25, 0.02, 0xfaf3df, 'x', s * 0.715, 1.13, bedZ, 18));
        if (reefer) for (let i = 0; i < 3; i++) { const b = soft(0.02, 0.36, 0.045, 0x3f9fd4, s * 0.728, 0.95, bedZ, 0.008); b.position.y = 1.13; b.rotation.x = (i * Math.PI) / 3; out.push(b); }
        else { out.push(soft(0.02, 0.34, 0.025, 0x9a6b1f, s * 0.728, 0.96, bedZ, 0.006)); for (let i = 0; i < 3; i++) for (const q of [-1, 1]) { const b = ball(0.012, 0.055, 0.03, 0xe0a52c, s * 0.73, 1.12 + i * 0.075, bedZ + q * 0.045, 8); b.rotation.x = q * 0.5; out.push(b); } }
        out.push(soft(0.04, 0.16, bedLen - 0.95, 0x8d949b, s * 0.62, 0.3, bedZ + 0.12, 0.02)); // side guard
      }
      out.push(soft(1.4, bh, 0.05, bodyCol, 0, by, bedZ + bedLen / 2 - 0.025, 0.02));
      out.push(soft(1.42, 0.08, bedLen + 0.02, tint(bodyCol, 0.4), 0, by + bh - 0.05, bedZ, 0.035));
      for (let z = back + 0.35; z < bedZ + bedLen / 2 - 0.1; z += 0.5) out.push(soft(1.3, 0.025, 0.06, CHROME, 0, by + bh + 0.025, z, 0.01));
      if (reefer) {
        const z = bedZ + bedLen / 2 + 0.06;
        out.push(soft(1.0, 0.55, 0.22, PAL.metal, 0, 1.4, z, 0.06), rod(0.17, 0.04, 0x3a3d42, 'z', -0.22, 1.68, z + 0.11), rod(0.17, 0.04, 0x3a3d42, 'z', 0.22, 1.68, z + 0.11), rod(0.05, 0.05, CHROME, 'z', -0.22, 1.68, z + 0.12), rod(0.05, 0.05, CHROME, 'z', 0.22, 1.68, z + 0.12));
      }
    }
    return out;
  });
  g.add(body);
  const doors: THREE.Group[] = [];
  const cargo = new THREE.Group(), crates: THREE.Object3D[] = [];
  const woods = [PAL.plank, PAL.woodLight, PAL.wood], goods = [PAL.apple, 0xf0b93a, PAL.leaf, 0xe07b39];
  if (tier === 0) {
    for (let i = 0; i < 6; i++) {
      const cr = crate(0.48, 0.36, 0.42, woods[i % 3], goods[i % 4]);
      cr.position.set(i % 2 ? 0.27 : -0.27, 0.69 + Math.floor(i / 4) * 0.4, bedZ + 0.45 - (Math.floor(i / 2) % 2) * 0.5);
      cargo.add(cr); crates.push(cr);
    }
  } else {
    for (const side of [-1, 1]) {
      const hinge = joint(side * 0.7, by, back, bake(`leaf${side},${bodyCol}`, () => [
        soft(0.69, bh - 0.05, 0.05, bodyCol, -side * 0.35, 0.02, -0.03, 0.02), soft(0.03, bh - 0.12, 0.04, CHROME, -side * 0.58, 0.05, -0.065, 0.01),
        soft(0.07, 0.05, 0.05, 0x3a3d42, -side * 0.58, 0.5, -0.08, 0.01), soft(0.06, 0.08, 0.05, CHROME, -side * 0.03, 0.2, -0.05, 0.01), soft(0.06, 0.08, 0.05, CHROME, -side * 0.03, 0.95, -0.05, 0.01)]));
      hinge.userData.side = side;
      body.add(hinge);
      doors.push(hinge);
    }
    const rows = Math.max(2, Math.floor(bedLen / 0.62));
    for (let i = 0; i < rows * 2; i++) {
      const cr = crate(0.55, 0.48, 0.5, woods[i % 3], goods[i % 4]);
      cr.position.set(i % 2 ? 0.3 : -0.3, by + 0.07, bedZ + bedLen / 2 - 0.35 - Math.floor(i / 2) * 0.6);
      cargo.add(cr); crates.push(cr);
    }
  }
  body.add(cargo);
  const wheels: THREE.Object3D[] = [];
  for (const z of zs) for (const x of [-0.66, 0.66]) {
    const w = wheel(0.32, 0.24, tier === 0 ? 0xf0e6cf : 0xc3c8cd);
    w.position.set(x, 0.32, z);
    g.add(w); wheels.push(w);
  }
  let shown = -1, open = -1, settled = true;
  const data: TruckData = {
    wheels, cargo, len, drive: driveTrain(wheels.slice(0, 2), body),
    setLoad(k) {
      // a crate just put aboard grows into place
      if (!settled) { settled = true; for (const cr of crates) if (cr.visible && cr.scale.x < 1) { const v = Math.min(1, cr.scale.x + 0.09); cr.scale.setScalar(v); if (v < 1) settled = false; } }
      // box trucks fill from the front, so the last pallets in are the first seen through the doors
      const n = Math.round(Math.max(0, Math.min(1, k)) * crates.length);
      if (n === shown) return;
      crates.forEach((cr, i) => { const on = i < n; if (on && !cr.visible && shown >= 0) { cr.scale.setScalar(0.3); settled = false; } cr.visible = on; });
      shown = n;
    },
    setDoors(v) {
      const k = Math.max(0, Math.min(1, v));
      if (Math.abs(k - open) < 1e-3) return;
      open = k;
      for (const d of doors) d.rotation.y = d.userData.side * k * 1.9;
    },
  };
  data.setLoad(0);
  const beam: Beam = { front: len / 2 + 0.2, half: 0.7, reach: 11 };
  g.userData = Object.assign(data, { beam });
  return g;
}

/** Shared tractor body: engine hood, platform, mudguards, seat, wheel, roof on four posts and a driver. Rear axle at z = 0. */
function tractorBody(c: number, driverShirt: number): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], dark = shade(c, 0.62), lamp = lampMaterial();
  // hood with a rounded nose, grille and side vents
  out.push(profile([[0.28, 0.5], [1.52, 0.5], [1.58, 0.62], [1.56, 0.98], [1.46, 1.08], [0.28, 1.16]], 0.62, c, 0.08));
  out.push(soft(0.44, 0.4, 0.05, 0x3a3d42, 0, 0.58, 1.56, 0.02));
  for (let i = 0; i < 4; i++) out.push(soft(0.4, 0.03, 0.05, CHROME, 0, 0.62 + i * 0.085, 1.575, 0.01));
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) out.push(soft(0.03, 0.18, 0.05, dark, s * 0.31, 0.72, 0.7 + i * 0.12, 0.01));
    out.push(soft(0.025, 0.06, 1.1, tint(c, 0.7), s * 0.31, 0.98, 0.9, 0.01));
    out.push(rod(0.085, 0.09, CHROME, 'z', s * 0.38, 0.92, 1.42), rod(0.065, 0.11, lamp, 'z', s * 0.38, 0.92, 1.428));
    out.push(guard(0.6, 0.36, c, s * 0.62, 0.55, 0, 0.12, 0.98), soft(0.05, 0.3, 0.5, dark, s * 0.43, 0.72, 0.02, 0.02));
    out.push(soft(0.09, 0.07, 0.05, TAIL, s * 0.66, 0.98, -0.5, 0.02));
    // roof posts
    out.push(limb(0.028, 1.05, 0x3a3d42, s * 0.42, 2.02, -0.42), limb(0.028, 1.0, 0x3a3d42, s * 0.4, 2.02, 0.42));
  }
  out.push(soft(0.5, 0.35, 0.9, RUBBER, 0, 0.42, 0.1, 0.05), soft(0.86, 0.06, 0.7, 0x55585e, 0, 0.66, 0.2, 0.02));
  out.push(turned([[0.06, 0], [0.06, 0.34], [0.045, 0.36], [0.045, 0.62], [0.065, 0.64]], 0x3a3d42, 0.17, 1.06, 1.0, 8), turned([[0.07, 0], [0.09, 0.05], [0.07, 0.13], [0, 0.15]], CHROME, -0.15, 1.08, 1.1, 8));
  out.push(soft(0.42, 0.1, 0.4, 0x4a3322, 0, 0.86, -0.12, 0.04), soft(0.42, 0.38, 0.09, 0x4a3322, 0, 0.94, -0.32, 0.04));
  // steering column and wheel
  const col = limb(0.025, 0.4, 0x3a3d42, 0, 1.36, 0.28); col.rotation.x = 0.5; out.push(col);
  const sw = mesh(cached('steer', () => new THREE.TorusGeometry(0.15, 0.022, 6, 16)), RUBBER, 0, 1.33, 0.2); sw.rotation.x = -0.95; out.push(sw);
  // roof: two tones, rounded
  out.push(soft(1.02, 0.1, 1.12, tint(c, 0.75), 0, 2.0, 0, 0.045), soft(0.8, 0.06, 0.86, c, 0, 2.08, 0, 0.03));
  const d = joint(0, 0.62, -0.1, ...driverParts(driverShirt));
  out.push(d);
  return out;
}

export function makeTractor(): THREE.Group & { userData: { wheels: THREE.Object3D[] } } {
  const g = new THREE.Group() as THREE.Group & { userData: { wheels: THREE.Object3D[] } };
  // rear axle where it always was, so fields and paths still line up
  const body = bake('tractor', () => [joint(0, 0, -0.45, ...tractorBody(PAL.roofGreen, 0x4f81bd)),
    // cultivator: frame, tines and a slatted roller
    soft(0.12, 0.1, 0.5, 0x3a3d42, 0, 0.42, -1.0, 0.02), soft(2.2, 0.1, 0.12, PAL.yellow, 0, 0.45, -1.2, 0.03), soft(2.2, 0.08, 0.1, PAL.yellow, 0, 0.45, -1.42, 0.03),
    ...Array.from({ length: 9 }, (_, i) => { const t = limb(0.028, 0.42, 0x55585e, -1.0 + i * 0.25, 0.48, i % 2 ? -1.2 : -1.42); t.rotation.x = 0.35; return t; }),
    rod(0.13, 2.1, 0x8a4a2a, 'x', 0, 0.16, -1.62, 9)]);
  g.add(body);
  const wheels: THREE.Object3D[] = [];
  for (const x of [-0.65, 0.65]) {
    const b = wheel(0.55, 0.34, PAL.yellow, 12); b.position.set(x, 0.55, -0.45);
    const s = wheel(0.32, 0.22, PAL.yellow, 9); s.position.set(x * 0.86, 0.32, 0.85);
    g.add(b, s); wheels.push(b, s);
  }
  g.userData = { wheels };
  return g;
}

export interface CartData {
  /** Headlights, found by the lamplight map (v0.43). */
  beam: Beam;
  wheels: THREE.Object3D[];
  /** Load share 0..1 and the colour of what it carries. */
  setLoad(share: number, color: number): void;
  /** Engine and wagon upgrade tiers (v0.22). */
  setTier(speed: number, cap: number): void;
  drive(steer: number, running: boolean, time: number): void;
  /** How far the wagons are turned from the tractor and from each other (radians). */
  setTow(first: number, second: number): void;
}

/** Heap of loose goods over w × d: domed, lumpy, half a metre high at the middle; its base is at y = 0. */
function heapGeometry(w: number, d: number): THREE.BufferGeometry {
  return cached(`heap${w},${d}`, () => {
    const nx = 7, nz = Math.round((d / w) * 7), q = surfaceQuality();
    const g = new THREE.BoxGeometry(w, 0.5, d, q < 1 ? 3 : nx, 1, q < 1 ? 4 : nz).translate(0, 0.25, 0);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0.4) continue;
      const u = (p.getX(i) / w) * 2, v = (p.getZ(i) / d) * 2;
      const dome = (1 - u * u * 0.75) * (1 - v * v * v * v * 0.75);
      p.setY(i, 0.14 + 0.4 * dome + 0.05 * Math.sin(p.getX(i) * 17 + 1) * Math.cos(p.getZ(i) * 14));
    }
    // smooth over the top; the box keeps its own walls
    g.computeVertexNormals();
    return g;
  });
}

/** One wagon: planked floor and sides on a drawbar, and a load heap that grows from the floor. */
function makeWagon(len: number, wheels: THREE.Object3D[]) {
  const w = new THREE.Group();
  w.add(bake(`wagon${len}`, () => {
    const out: THREE.Object3D[] = [soft(1.06, 0.1, len, PAL.wood, 0, 0.5, 0, 0.02), soft(0.3, 0.1, len - 0.2, RUBBER, 0, 0.4, 0, 0.02)];
    const boards = [PAL.plank, tint(PAL.plank, 0.12), shade(PAL.plank, 0.9)];
    for (let i = 0; i < 3; i++) {
      const y = 0.6 + i * 0.12;
      for (const s of [-1, 1]) out.push(soft(0.05, 0.105, len, boards[i], s * 0.5, y, 0, 0.015), soft(1.0, 0.105, 0.05, boards[(i + 1) % 3], 0, y, s * (len / 2 - 0.03), 0.015));
    }
    for (const s of [-1, 1]) for (const z of [-len / 2 + 0.06, 0, len / 2 - 0.06]) out.push(soft(0.05, 0.44, 0.08, PAL.woodDark, s * 0.535, 0.52, z, 0.012));
    for (const s of [-1, 1]) out.push(soft(0.1, 0.07, 0.03, TAIL, s * 0.4, 0.5, -len / 2 - 0.01, 0.01));
    return out;
  }));
  const load = new THREE.Mesh(heapGeometry(0.92, len - 0.12), goods(0xf2c14e));
  load.position.set(0, 0.6, 0);
  load.castShadow = true;
  w.add(load);
  for (const x of [-0.56, 0.56]) for (const z of len > 1.8 ? [-len / 2 + 0.45, len / 2 - 0.45] : [0]) {
    const wh = wheel(0.25, 0.18, PAL.redDark); wh.position.set(x, 0.25, z); w.add(wh); wheels.push(wh);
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
  const tractor = new THREE.Group(), K = 0.76, Z = 0.5; // the field tractor's body, scaled down
  const body = bake(`cart${paint}`, () => { const b = joint(0, 0, Z, ...tractorBody(paint, [0xc0504d, 0x4f81bd, 0xe69138, 0x6aa84f][Math.abs(paint) % 4])); b.scale.setScalar(K); return [b]; });
  tractor.add(body);
  const exhaust2 = bake('cartPipe', () => [turned([[0.05, 0], [0.05, 0.5], [0.065, 0.52]], CHROME, -0.2, 0.8, Z + 0.62, 8)]);
  const beacon = bake('cartBeacon', () => [soft(0.5, 0.06, 0.14, RUBBER, 0, 1.63, Z, 0.02), ball(0.08, 0.08, 0.07, 0xff8a1e, -0.15, 1.72, Z, 8), ball(0.08, 0.08, 0.07, 0xff8a1e, 0.15, 1.72, Z, 8)]);
  const stripe = bake('cartStripe', () => { const s = profile([[0.3, 1.165], [1.46, 1.085], [1.565, 0.99], [1.59, 0.62], [1.6, 0.62], [1.58, 1.0], [1.47, 1.105], [0.3, 1.185]], 0.16, PAL.white, 0); s.scale.setScalar(K); s.position.z = Z; return [s]; });
  body.add(exhaust2, beacon, stripe);
  g.add(tractor);
  g.add(bake('hitch', () => [soft(0.1, 0.07, 0.42, 0x3a3d42, 0, 0.42, 0.18, 0.02), ball(0.07, 0.07, 0.07, CHROME, 0, 0.46, 0.32, 8)]));
  const wheels: THREE.Object3D[] = [], front: THREE.Object3D[] = [];
  for (const x of [-0.48, 0.48]) for (const [r, w, y, z, lugs] of [[0.42, 0.26, 0.42, Z, 11], [0.25, 0.17, 0.25, Z + 0.98, 8]]) {
    const wh = wheel(r, w, 0xf0d9a0, lugs); wh.position.set(x * (r > 0.3 ? 1 : 0.88), y, z); tractor.add(wh); wheels.push(wh); if (r < 0.3) front.push(wh);
  }
  // wagons for each look: [length, second wagon]
  const wagons = [1.5, 1.8, 2.1].map((len) => makeWagon(len, wheels));
  const second = makeWagon(1.8, wheels);
  const bar2 = soft(0.1, 0.07, 0.42, 0x3a3d42, 0, 0.42, 0, 0.02);
  // each wagon swings about its hitch
  const tow1 = new THREE.Group(), tow2 = new THREE.Group();
  tow1.add(...wagons.map((x) => x.w), tow2);
  tow2.add(second.w, bar2);
  g.add(tow1);
  let shown = -1, col = -1, look = 0, twin = false;
  const place = () => {
    const len = [1.5, 1.8, 2.1][look];
    wagons.forEach((x, i) => { x.w.visible = i === look; x.w.position.z = -len / 2; });
    second.w.visible = twin; bar2.visible = twin;
    tow2.position.z = -len;
    bar2.position.z = -0.18;
    second.w.position.z = -0.36 - 0.9;
  };
  const loads = [...wagons.map((x) => x.load), second.load];
  const beam: Beam = { front: 1.6, half: 0.5, reach: 8 };
  g.userData = {
    beam,
    wheels, drive: driveTrain(front, body),
    setTow(first: number, second: number) { tow1.rotation.y = first; tow2.rotation.y = second; },
    setLoad(share: number, color: number) {
      const s = Math.round(Math.max(0, Math.min(1, share)) * 8) / 8;
      if (s !== shown) { shown = s; for (const l of loads) { l.visible = s > 0; l.scale.set(1, Math.max(0.05, s), 1); } }
      if (color !== col) { col = color; for (const l of loads) l.material = goods(color); }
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

/** Forklift with a caged driver's seat. `userData.pallet` is the crate on the forks. */
export function makeForklift(): THREE.Group & { userData: { pallet: THREE.Object3D } } {
  const g = new THREE.Group() as THREE.Group & { userData: { pallet: THREE.Object3D } };
  g.add(bake('forklift', () => {
    const out: THREE.Object3D[] = [profile([[-0.56, 0.16], [0.42, 0.16], [0.42, 0.4], [0.1, 0.44], [0.02, 0.58], [-0.5, 0.62], [-0.56, 0.5]], 0.66, PAL.yellow, 0.05),
      soft(0.6, 0.2, 0.14, 0x3a3d42, 0, 0.2, -0.53, 0.05), soft(0.3, 0.08, 0.28, RUBBER, 0, 0.6, -0.26, 0.03), soft(0.3, 0.26, 0.07, RUBBER, 0, 0.64, -0.4, 0.03),
      soft(0.62, 0.05, 0.66, PAL.yellow, 0, 1.42, -0.1, 0.02), joint(0, 0.4, -0.2, ...driverParts(0xe07b39, 'cap').map((o) => o))];
    out[5].scale.setScalar(0.72);
    for (const s of [-1, 1]) {
      out.push(limb(0.022, 0.86, 0x3a3d42, s * 0.28, 1.44, -0.4), limb(0.022, 1.0, 0x3a3d42, s * 0.28, 1.44, 0.2), soft(0.06, 1.35, 0.07, 0x3a3d42, s * 0.2, 0.1, 0.52, 0.01));
      for (const z of [-0.36, 0.28]) out.push(rod(0.14, 0.12, RUBBER, 'x', s * 0.33, 0.14, z), rod(0.07, 0.13, CHROME, 'x', s * 0.33, 0.14, z, 8));
    }
    for (const y of [0.3, 0.8, 1.36]) out.push(soft(0.42, 0.05, 0.05, 0x3a3d42, 0, y, 0.52, 0.01));
    return out;
  }));
  const pallet = crate(0.5, 0.42, 0.45, PAL.plank);
  pallet.position.set(0, 0.06, 0);
  const fork = joint(0, 0.2, 0.8, bake('forks', () => [soft(0.09, 0.04, 0.5, 0x8d949b, -0.15, 0, 0, 0.01), soft(0.09, 0.04, 0.5, 0x8d949b, 0.15, 0, 0, 0.01), soft(0.46, 0.2, 0.04, 0x55585e, 0, 0, -0.24, 0.01)]), pallet);
  g.add(fork);
  g.userData = { pallet };
  return g;
}
