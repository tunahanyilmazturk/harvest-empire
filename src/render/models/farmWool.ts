import * as THREE from 'three';
import { box, cone, cyl, fenceLine, gableRoof, group, panel, sphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeGrowMaterial } from '../shaders';
import { makeWorker, patrol, poseWork, wander } from './characters';
import { smokePuffs } from './farmCore';
import type { ModelFactory } from './types';

/** Wool chain (v0.6): sheep farm → spinning mill → textile workshop, south of the dairy. */

const WOOL = 0xf3eee2;
const FACE = 0x2f2a28;
const YARN = [0x5b8fd6, 0xc8443a, 0xf5c23e, 0x5aae46, 0x8a7bc8, 0xf39bb5];
const LAVENDER = 0x8a7bc8;

/**
 * A fluffy sheep. The fleece uses a shared grow material so the whole flock
 * looks freshly shorn after a collect and fluffs up through the cycle.
 */
function makeSheep(fleece: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const puffs: [number, number, number, number][] = [[0, 0.72, 0, 0.42], [0.18, 0.8, 0.3, 0.3], [-0.18, 0.8, 0.3, 0.3], [0.18, 0.8, -0.3, 0.3], [-0.18, 0.8, -0.3, 0.3], [0, 0.95, 0, 0.32], [0, 0.78, -0.45, 0.28]];
  for (const [x, y, z, r] of puffs) {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), fleece);
    m.position.set(x, y, z);
    m.castShadow = true;
    body.add(m);
  }
  body.add(box(0.5, 0.36, 0.9, 0xe6dfcf, 0, 0.55, 0));
  g.add(body);
  const head = new THREE.Group();
  head.add(box(0.3, 0.32, 0.36, FACE, 0, -0.1, 0.14), box(0.14, 0.06, 0.12, FACE, -0.2, 0, 0.06), box(0.14, 0.06, 0.12, FACE, 0.2, 0, 0.06));
  head.add(sphere(0.13, WOOL, 0, 0.1, 0.05, 0), sphere(0.03, PAL.white, -0.09, -0.04, 0.33, 0), sphere(0.03, PAL.white, 0.09, -0.04, 0.33, 0));
  head.position.set(0, 0.95, 0.55);
  g.add(head);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.16, 0.3], [0.16, 0.3], [-0.16, -0.3], [0.16, -0.3]]) {
    const leg = group(box(0.1, 0.42, 0.1, FACE, 0, -0.42, 0));
    leg.position.set(x, 0.45, z);
    g.add(leg);
    legs.push(leg);
  }
  g.userData = { legs, head };
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Simple dog for the tier-3 pasture: circles the flock. */
function makeDog(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.3, 0.28, 0.7, FACE, 0, 0.35, 0), box(0.3, 0.12, 0.5, PAL.white, 0, 0.26, 0.05));
  g.add(box(0.26, 0.26, 0.3, FACE, 0, 0.6, 0.42), box(0.12, 0.1, 0.16, PAL.white, 0, 0.53, 0.6), box(0.06, 0.14, 0.06, FACE, -0.09, 0.78, 0.4), box(0.06, 0.14, 0.06, FACE, 0.09, 0.78, 0.4));
  for (const [x, z] of [[-0.1, 0.25], [0.1, 0.25], [-0.1, -0.25], [0.1, -0.25]]) g.add(box(0.07, 0.25, 0.07, FACE, x, 0, z));
  const tail = box(0.05, 0.05, 0.3, PAL.white, 0, 0.5, -0.45);
  tail.rotation.x = -0.6;
  g.add(tail);
  return g;
}

// ------------------------------------------------------------ sheep farm ---

/**
 * Fenced pasture with a shearing shed. Tiers add sheep, a wind pump with a
 * water trough, a stack of wool bales and a sheepdog. The shepherd walks the
 * fence line when automated.
 */
export const sheepFarm: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const W = [10, 11, 12.5, 13.5][tier], D = [7.5, 8, 9, 9.5][tier];
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const fc = tier >= 3 ? PAL.white : PAL.wood;
  const grassPatch = box(W, 0.06, D, PAL.grassLight, 0, 0, 0);
  grassPatch.castShadow = false;
  g.add(grassPatch);
  g.add(fenceLine(x0, z0, x1, z0, fc), fenceLine(x0, z1, -1.2, z1, fc), fenceLine(1.2, z1, x1, z1, fc), fenceLine(x0, z0, x0, z1, fc), fenceLine(x1, z0, x1, z1, fc));
  // gate posts
  g.add(box(0.2, 1.4, 0.2, PAL.woodDark, -1.2, 0, z1), box(0.2, 1.4, 0.2, PAL.woodDark, 1.2, 0, z1));

  // shearing shed on the back corner
  const shed = group(
    box(3.6, 2.2, 2.6, 0xe8dcc4, 0, 0, 0),
    gableRoof(3.6, 1.2, 2.6, LAVENDER, 0, 2.2, 0, 0.25),
    panel(1.3, 1.6, PAL.woodDark, 0, 0, 1.32),
    panel(0.6, 0.5, PAL.glass, 1.2, 1.3, 1.32),
    panel(0.6, 0.5, PAL.glass, -1.2, 1.3, 1.32),
  );
  shed.position.set(x0 + 2.4, 0, z0 + 1.7);
  g.add(shed);
  // wool sacks by the shed: shown when the clip is waiting
  const clip = new THREE.Group();
  for (let k = 0; k < 4; k++) clip.add(sphere(0.32, WOOL, (k % 2) * 0.6, 0.32 + Math.floor(k / 2) * 0.45, 0, 1));
  clip.position.set(x0 + 4.8, 0, z0 + 1.2);
  g.add(clip);
  // hay bales
  for (let k = 0; k < 2 + tier; k++) {
    const b = cyl(0.42, 0.42, 0.7, PAL.yellow, 0, 0, 0, 10);
    b.rotation.z = Math.PI / 2;
    b.position.set(x1 - 1 - (k % 3) * 0.95, 0.45, z0 + 0.9 + Math.floor(k / 3) * 0.9);
    g.add(b);
  }
  // wind pump + trough (tier 1+)
  let rotor: THREE.Group | undefined;
  if (tier >= 1) {
    const tx = x1 - 1.6, tz = z1 - 1.8;
    g.add(box(1.6, 0.35, 0.6, PAL.stoneDark, tx - 0.4, 0.05, tz + 0.4), box(1.45, 0.06, 0.45, PAL.water, tx - 0.4, 0.36, tz + 0.4));
    for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) g.add(cyl(0.04, 0.04, 3.6, PAL.metalDark, tx + x, 0, tz - 0.9 + z, 4));
    for (const y of [1.2, 2.4]) g.add(box(0.5, 0.05, 0.5, PAL.metalDark, tx, y, tz - 0.9));
    rotor = new THREE.Group();
    for (let k = 0; k < 8; k++) { const b = box(0.12, 0.8, 0.03, PAL.metal, 0, 0.45, 0); const p = group(b); p.rotation.z = (k * Math.PI) / 4; rotor.add(p); }
    rotor.position.set(tx, 3.6, tz - 0.75);
    g.add(rotor, box(0.06, 0.4, 0.7, PAL.red, tx, 3.6, tz - 1.4));
  }
  // wool bale stack (tier 2+)
  if (tier >= 2) {
    for (let k = 0; k < 5; k++) {
      const bale = box(0.8, 0.6, 0.6, WOOL, x0 + 0.9 + (k % 3) * 0.85 - (k >= 3 ? -0.4 : 0), (k >= 3 ? 0.6 : 0), z1 + 1.1);
      g.add(bale, box(0.82, 0.08, 0.62, LAVENDER, bale.position.x, bale.position.y + 0.28, z1 + 1.1));
    }
  }
  // flock
  const fleece = makeGrowMaterial(WOOL);
  const nSheep = [4, 6, 8, 11][tier];
  const flock: ((t: number, dt: number) => void)[] = [];
  for (let i = 0; i < nSheep; i++) {
    const s = makeSheep(fleece);
    s.scale.setScalar(0.9 + (i % 3) * 0.08);
    g.add(s);
    flock.push(wander(s, x0 + 1, x1 - 1, z0 + 3.4, z1 - 0.8, 0.45));
  }
  // lamb or two from tier 1 for charm
  if (tier >= 1) for (let i = 0; i < Math.min(2, tier); i++) { const l = makeSheep(fleece); l.scale.setScalar(0.6); g.add(l); flock.push(wander(l, x0 + 1, x1 - 1, z0 + 3.4, z1 - 0.8, 0.6)); }
  // sheepdog (tier 3)
  let dog: THREE.Group | undefined;
  if (tier >= 3) { dog = makeDog(); g.add(dog); }
  // shepherd
  const shepherd = makeWorker(LAVENDER, PAL.yellow);
  shepherd.add(cyl(0.03, 0.03, 1.5, PAL.woodDark, 0.32, 0.05, 0.1, 4));
  g.add(shepherd);
  const walk = patrol(shepherd, [new THREE.Vector3(x0 + 0.6, 0, z1 + 0.7), new THREE.Vector3(x1 - 0.6, 0, z1 + 0.7)], 0.9, 3);

  return {
    group: g, anchorY: 3.4,
    update(t, dt, info) {
      // fleece: freshly shorn after a collect, fluffy when the clip is ready
      const target = info.status === 'working' ? 0.72 + info.progress * 0.33 : info.status === 'ready' || info.status === 'full' ? 1.05 : 0.8;
      const u = fleece.userData.uGrowth;
      u.value = target < u.value - 0.15 ? target : u.value + (target - u.value) * Math.min(1, dt * 4);
      for (const f of flock) f(t, dt);
      clip.visible = info.status === 'ready' || info.status === 'full';
      if (rotor) rotor.rotation.z -= dt * 2.2;
      if (dog) {
        const a = t * 0.5;
        dog.position.set(Math.cos(a) * (W / 2 - 1.4), 0, 0.8 + Math.sin(a) * (D / 2 - 2.4));
        dog.rotation.y = -a;
      }
      shepherd.visible = info.worker;
      if (info.worker) walk(t, dt, true);
    },
  };
};

// ---------------------------------------------------------- spinning mill ---

/**
 * Two-storey brick mill: wool bales at the intake, a big flywheel and drive
 * belt on the side, spinning frames with turning bobbins behind a roll-up door
 * and racks of colourful yarn cones that fill with the cycle.
 */
export const spinningMill: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [6, 6.6, 7.4, 8.2][tier];
  const d = 4.4;
  const brick = 0xa8553f;
  g.add(box(w + 5.5, 0.18, d + 4.6, PAL.stone, 0.4, 0, 0.9));
  g.add(box(w, 4.4, d, brick, 0, 0.18, 0));
  g.add(box(w + 0.12, 0.25, d + 0.12, PAL.cream, 0, 2.3, 0));
  g.add(gableRoof(w, 1.3, d, PAL.roofGray, 0, 4.58, 0, 0.3));
  // arched windows (two rows)
  const nWin = Math.max(3, Math.round(w / 1.7));
  for (let i = 0; i < nWin; i++) {
    const x = -w / 2 + (i + 0.5) * (w / nWin);
    g.add(panel(0.8, 1.1, PAL.glass, x, 3.0, d / 2 + 0.03), box(0.9, 0.12, 0.12, PAL.cream, x, 4.15, d / 2 + 0.06));
  }
  // open roll-up door showing the spinning frame inside
  const doorW = Math.min(3.2, w * 0.5);
  g.add(box(doorW, 1.9, 0.05, 0x3a2b24, -w / 4 + 0.2, 0.18, d / 2 - 0.3));
  g.add(box(doorW + 0.2, 0.3, 0.2, PAL.metalDark, -w / 4 + 0.2, 2.05, d / 2 + 0.05));
  const bobbins: THREE.Mesh[] = [];
  const frame = box(doorW - 0.3, 0.9, 0.5, PAL.metal, -w / 4 + 0.2, 0.2, d / 2 - 0.05);
  g.add(frame);
  for (let i = 0; i < 6; i++) {
    const b = cyl(0.11, 0.11, 0.4, YARN[i % YARN.length], -w / 4 + 0.2 - (doorW - 0.6) / 2 + i * ((doorW - 0.6) / 5), 1.12, d / 2 + 0.05, 8);
    g.add(b);
    bobbins.push(b);
  }
  g.add(panel(0.9, 1.7, PAL.woodDark, w / 4, 0.18, d / 2 + 0.03));
  // sign: a big ball of yarn on the roof edge
  const ball = group(sphere(0.6, YARN[0], 0, 0, 0, 1));
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.05, 4, 16), mat(0x3e6eb8)); r.rotation.set(k * 1.1, k * 0.7, 0); ball.add(r); }
  ball.position.set(w / 2 - 0.9, 5.4, 1.4);
  g.add(ball);
  // flywheel + drive belt on the side wall
  const fly = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 6, 18), mat(PAL.metalDark));
  fly.add(rim);
  for (let k = 0; k < 4; k++) { const sp = box(0.1, 2.1, 0.08, PAL.metalDark, 0, 0, 0); sp.rotation.z = (k * Math.PI) / 4; fly.add(sp); }
  fly.rotation.y = Math.PI / 2;
  const flyX = w / 2 + 0.35;
  fly.position.set(flyX, 1.6, -0.6);
  g.add(fly, box(0.3, 1.2, 0.3, PAL.stoneDark, flyX, 0.18, -0.6));
  const beltA = box(0.06, 1.5, 0.12, PAL.black, flyX, 2.85, -0.1);
  beltA.rotation.x = 0.35;
  g.add(beltA);
  // chimney (steam engine)
  const chx = -w / 2 + 0.6;
  g.add(cyl(0.32, 0.42, 3, brick, chx, 4.6, -1.3, 8), cyl(0.38, 0.38, 0.22, PAL.stoneDark, chx, 7.6, -1.3, 8));
  const smoke = smokePuffs(g, chx, 7.9, -1.3, 4);
  // wool bales at the intake (side), shown while there is wool to spin
  const intake = new THREE.Group();
  for (let k = 0; k < 3 + tier; k++) {
    const bale = box(0.75, 0.55, 0.55, WOOL, (k % 3) * 0.8, Math.floor(k / 3) * 0.56, 0);
    intake.add(bale, box(0.77, 0.06, 0.57, LAVENDER, bale.position.x, bale.position.y + 0.25, 0));
  }
  intake.position.set(-w / 2 - 2.2, 0.18, 1);
  intake.rotation.y = Math.PI / 2;
  g.add(intake);
  // yarn racks that fill with the cycle
  const racks: THREE.Group[] = [];
  const nr = 2 + tier;
  for (let i = 0; i < nr; i++) {
    const r = group(box(1.1, 0.08, 0.5, PAL.woodDark, 0, 0.75, 0), box(0.06, 0.8, 0.06, PAL.woodDark, -0.5, 0, 0), box(0.06, 0.8, 0.06, PAL.woodDark, 0.5, 0, 0));
    const cones = new THREE.Group();
    for (let k = 0; k < 6; k++) cones.add(cone(0.14, 0.38, YARN[(i + k) % YARN.length], -0.4 + (k % 3) * 0.4, 0.83, -0.1 + Math.floor(k / 3) * 0.22, 8));
    r.add(cones);
    r.userData.cones = cones;
    r.position.set(-w / 2 + 0.8 + i * 1.3, 0.18, d / 2 + 1.5);
    g.add(r);
    racks.push(r);
  }
  // water tower on the roof (tier 2+)
  if (tier >= 2) {
    const tw = group(cyl(0.6, 0.6, 1, PAL.woodLight, 0, 1.2, 0, 10), cone(0.7, 0.5, PAL.roofGray, 0, 2.2, 0, 10));
    for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) tw.add(box(0.07, 1.2, 0.07, PAL.woodDark, x, 0, z));
    tw.position.set(-w / 4, 4.9, -0.6);
    g.add(tw);
  }
  // clock on the gable (tier 3)
  let hand: THREE.Mesh | undefined;
  if (tier >= 3) {
    const face = cyl(0.5, 0.5, 0.08, PAL.white, 0, 0, 0, 16);
    face.rotation.x = Math.PI / 2;
    face.position.set(0, 4.95, d / 2 + 0.33);
    hand = box(0.05, 0.4, 0.04, PAL.black, 0, 0, 0);
    const hp = group(hand);
    hand.position.y = 0.17;
    hp.position.set(0, 4.95, d / 2 + 0.39);
    g.add(face, hp);
    hand = hp as unknown as THREE.Mesh;
  }
  const op = makeWorker(LAVENDER, PAL.white, 'cap');
  op.position.set(-w / 4 + 0.2, 0.18, d / 2 + 0.7);
  op.rotation.y = Math.PI;
  g.add(op);

  return {
    group: g, anchorY: 6.8,
    update(t, dt, info) {
      const a = info.status === 'working';
      smoke(t, a);
      if (a) { fly.rotation.x += dt * 3; for (const b of bobbins) b.rotation.y += dt * 12; }
      intake.visible = info.status !== 'noInput';
      const fill = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0.3;
      racks.forEach((r, i) => { r.userData.cones.visible = (i + 0.5) / racks.length <= fill + 0.01 || i === 0; });
      if (hand) hand.rotation.z = -t * 0.2;
      op.visible = info.worker;
      if (info.worker) poseWork(op, a ? t : t * 0.2);
    },
  };
};

// -------------------------------------------------------- textile workshop ---

function sweaterShape(color: number, accent: number, s = 1): THREE.Group {
  const g = group(
    box(0.9 * s, 0.95 * s, 0.08 * s, color, 0, 0, 0),
    box(0.32 * s, 0.75 * s, 0.08 * s, color, -0.56 * s, 0.1 * s, 0),
    box(0.32 * s, 0.75 * s, 0.08 * s, color, 0.56 * s, 0.1 * s, 0),
    box(0.92 * s, 0.12 * s, 0.1 * s, accent, 0, 0.45 * s, 0),
    box(0.92 * s, 0.1 * s, 0.1 * s, accent, 0, 0.12 * s, 0),
    box(0.4 * s, 0.1 * s, 0.1 * s, accent, 0, 0.85 * s, 0),
  );
  (g.children[1] as THREE.Mesh).rotation.z = -0.35;
  (g.children[2] as THREE.Mesh).rotation.z = 0.35;
  return g;
}

/**
 * Bright workshop with a shop window: a giant sweater on the roof, a knitting
 * machine whose carriage slides while working, clothes racks out front that
 * fill with sweaters, and (tier 2+) a cargo bike making deliveries.
 */
export const textile: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const w = [5.4, 6, 6.8, 7.6][tier];
  const d = 4.2;
  const wall = 0xeee7f7;
  g.add(box(w + 5, 0.16, d + 5, PAL.stone, 0.5, 0, 1));
  g.add(box(w, 3.2, d, wall, 0, 0.16, 0));
  g.add(box(w + 0.15, 0.4, d + 0.15, LAVENDER, 0, 3.36, 0));
  // flat roof with skylights
  g.add(box(w - 0.4, 0.1, d - 0.4, PAL.roofGray, 0, 3.76, 0));
  for (let i = 0; i < 2; i++) g.add(box(1, 0.3, 1.2, PAL.glass, -w / 4 + i * (w / 2), 3.8, -0.6));
  // big shop window with a knitting machine behind it
  const winW = w * 0.55;
  g.add(box(winW, 2, 0.06, mat(PAL.glass, { opacity: 0.45 }), -w / 2 + winW / 2 + 0.3, 0.6, d / 2 + 0.02));
  g.add(box(winW + 0.15, 0.12, 0.15, LAVENDER, -w / 2 + winW / 2 + 0.3, 2.6, d / 2 + 0.06));
  const mx = -w / 2 + winW / 2 + 0.3;
  g.add(box(winW - 0.5, 0.8, 0.6, PAL.metal, mx, 0.16, d / 2 - 0.6), box(winW - 0.5, 0.08, 0.7, PAL.metalDark, mx, 0.96, d / 2 - 0.6));
  const carriage = box(0.5, 0.35, 0.6, YARN[1], mx, 1.04, d / 2 - 0.6);
  g.add(carriage);
  const knit = box(winW - 0.8, 0.5, 0.04, YARN[0], mx, 0.4, d / 2 - 0.25);
  g.add(knit);
  // spools on top of the machine
  for (let i = 0; i < 4; i++) g.add(cone(0.12, 0.35, YARN[(i + 2) % YARN.length], mx - (winW - 1.2) / 2 + i * ((winW - 1.2) / 3), 1.4, d / 2 - 0.75, 8));
  g.add(panel(0.9, 1.9, PAL.woodDark, w / 2 - 1, 0.16, d / 2 + 0.03));
  // awning (tier 1+)
  if (tier >= 1) for (let i = 0; i < 6; i++) { const a = box(winW / 6, 0.05, 0.9, i % 2 ? PAL.white : LAVENDER, mx - winW / 2 + (i + 0.5) * (winW / 6), 2.75, d / 2 + 0.42); a.rotation.x = 0.3; g.add(a); }
  // giant sweater sign on the roof
  const sign = sweaterShape(YARN[1], PAL.yellow, 1.7);
  sign.position.set(w / 4 - 0.2, 5.1, 0.6);
  g.add(sign, box(0.1, 1.1, 0.1, PAL.metalDark, w / 4 - 0.2, 3.8, 0.55));
  // clothes racks in front, filled with the cycle
  const racks: THREE.Group[] = [];
  const nr = 2 + tier;
  for (let i = 0; i < nr; i++) {
    const r = group(box(1.3, 0.05, 0.05, PAL.metalDark, 0, 1.5, 0), box(0.05, 1.5, 0.05, PAL.metalDark, -0.62, 0, 0), box(0.05, 1.5, 0.05, PAL.metalDark, 0.62, 0, 0), box(0.5, 0.05, 0.4, PAL.metalDark, -0.62, 0, 0), box(0.5, 0.05, 0.4, PAL.metalDark, 0.62, 0, 0));
    const hung = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const sw = sweaterShape(YARN[(i * 2 + k) % YARN.length], PAL.white, 0.45);
      sw.position.set(-0.4 + k * 0.4, 1.15, 0);
      sw.rotation.y = Math.PI / 2 - 0.3;
      hung.add(sw);
    }
    r.add(hung);
    r.userData.hung = hung;
    r.position.set(-w / 2 + 0.9 + i * 1.6, 0.16, d / 2 + 2.1);
    g.add(r);
    racks.push(r);
  }
  // mannequins in the window (tier 2+)
  if (tier >= 2) for (let i = 0; i < 2; i++) {
    const mq = group(cyl(0.05, 0.05, 0.9, PAL.metalDark, 0, 0.16, 0, 5), sweaterShape(YARN[(i + 3) % YARN.length], PAL.white, 0.55), sphere(0.15, PAL.cream, 0, 1.6, 0, 1));
    mq.children[1].position.set(0, 1.25, 0);
    mq.position.set(w / 2 - 2.2 + i * 0.7, 0, d / 2 + 0.6);
    g.add(mq);
  }
  // cargo bike delivering parcels (tier 2+)
  let bike: THREE.Group | undefined;
  if (tier >= 2) {
    bike = group(box(0.8, 0.5, 0.7, LAVENDER, 0, 0.45, 0.35), box(0.5, 0.35, 0.5, PAL.plank, 0, 0.95, 0.35), box(0.06, 0.06, 1.2, PAL.metalDark, 0, 0.5, -0.3));
    for (const z of [0.4, -0.8]) { const wh = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 4, 12), mat(PAL.black)); wh.rotation.y = Math.PI / 2; wh.position.set(0, 0.28, z); bike.add(wh); }
    const rider = makeWorker(YARN[3], PAL.red, 'cap');
    rider.scale.setScalar(0.8);
    rider.position.set(0, 0.35, -0.55);
    bike.add(rider);
    g.add(bike);
  }
  // fairy-light outline (tier 3) – glows at night with the lamp material
  if (tier >= 3) {
    const bulb = mat(PAL.yellow, { emissive: 0x806010 });
    for (let k = 0; k <= 10; k++) g.add(sphere(0.07, bulb, -w / 2 + (k / 10) * w, 3.62, d / 2 + 0.12, 0));
  }
  const knitter = makeWorker(YARN[4], PAL.white, 'cap');
  knitter.position.set(mx + 0.6, 0.16, d / 2 - 1.3);
  g.add(knitter);

  return {
    group: g, anchorY: 6.4,
    update(t, dt, info) {
      const a = info.status === 'working';
      if (a) carriage.position.x = mx + Math.sin(t * 3) * (winW - 1.2) / 2;
      const fill = info.status === 'ready' || info.status === 'full' ? 1 : a ? info.progress : 0.3;
      knit.scale.y = 0.2 + (a ? info.progress : fill) * 0.8;
      racks.forEach((r, i) => { r.userData.hung.visible = (i + 0.5) / racks.length <= fill + 0.01 || i < 2; });
      sign.rotation.y = Math.sin(t * 0.7) * 0.2;
      knitter.visible = info.worker;
      if (info.worker) poseWork(knitter, a ? t : t * 0.2);
      if (bike) {
        const k = (t * 0.05) % 1;
        const out = k < 0.5 ? k * 2 : (1 - k) * 2;
        const e2 = out * out * (3 - 2 * out);
        bike.position.set(w / 2 + 1.6, 0.16, d / 2 + 1 - e2 * 6);
        bike.rotation.y = k < 0.5 ? Math.PI : 0;
        for (const c of bike.children) if ((c as THREE.Mesh).geometry instanceof THREE.TorusGeometry) c.rotation.x += dt * 6;
      }
      void dt;
    },
  };
};
