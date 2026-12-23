import * as THREE from 'three';

/**
 * How people and animals move (v0.37). Poses are pure functions of time or of
 * distance walked: each fills one scratch pose, and `apply` turns the bones to
 * it. When a figure changes what it is doing the bones ease over, so nobody
 * snaps from a walk into work. Angles are radians; for limbs a negative X
 * angle swings forward, a positive knee angle bends the shin back.
 */

/** Hip height and the lengths of the leg and arm segments, in metres. */
export const HIP = 0.42, THIGH = 0.2, UPPER_ARM = 0.18;
const SHIN = HIP - THIGH;

/** What a worker does where they stop. */
export type Job = 'lever' | 'stir' | 'knead' | 'hammer' | 'hoe' | 'rake' | 'pick' | 'gather' | 'feed' | 'check' | 'look' | 'shop' | 'knit' | 'fish' | 'pole' | 'carry';
type Grip = 'shoulder' | 'staff';
interface Held { obj: THREE.Object3D; grip: Grip }

export interface FigureData {
  hips: THREE.Object3D; torso: THREE.Object3D; head: THREE.Object3D;
  legs: THREE.Object3D[]; knees: THREE.Object3D[]; arms: THREE.Object3D[]; elbows: THREE.Object3D[];
  job: Job;
  /** Long tool in the right hand; its angle is set by each pose. */
  tool: Held | null;
  /** Things that hang straight down from a hand (basket, bucket). */
  hung: { obj: THREE.Object3D; side: number }[];
  /** Load carried in both arms while walking. */
  load: THREE.Object3D | null;
  umbrella?: THREE.Object3D;
  seed: number;
  gait: { amount: number; perMetre: number; lean: number; bounce: number };
  mode: string; since: number;
}

export interface AnimalData {
  body?: THREE.Object3D; neck?: THREE.Object3D; head: THREE.Object3D; tail?: THREE.Object3D;
  legs: THREE.Object3D[]; knees?: THREE.Object3D[];
  /** How far the neck bends down to graze, and the leg length. */
  reach?: number; leg?: number;
}

type Figure = THREE.Group;
const data = (w: Figure) => w.userData as FigureData;
let count = 0;

export function figureData(b: Pick<FigureData, 'hips' | 'torso' | 'head' | 'legs' | 'knees' | 'arms' | 'elbows'>): FigureData {
  return { ...b, job: 'lever', tool: null, hung: [], load: null, seed: (count++ * 2.399) % 40, gait: { amount: 1, perMetre: 5.5, lean: 0.05, bounce: 0 }, mode: '', since: 0 };
}

/** Step length by `amount`; the walk phase follows from it, so feet do not slide. */
export function setGait(w: Figure, amount: number, lean: number, bounce: number): void {
  data(w).gait = { amount, lean, bounce, perMetre: Math.PI / (2 * HIP * w.scale.y * Math.sin(STRIDE * amount)) };
}
const STRIDE = 0.68;

// ------------------------------------------------------------------ things --

/** Fixes something to the torso; coordinates are those of the standing figure. */
export function wear(w: Figure, ...objs: THREE.Object3D[]): void {
  for (const o of objs) { o.position.y -= HIP; data(w).torso.add(o); }
}

/** Puts a long tool in the right hand: its grip is at its origin, its working end points down. */
export function hold(w: Figure, obj: THREE.Object3D, grip: Grip = 'shoulder'): void {
  const h = new THREE.Group();
  h.position.y = -0.205;
  h.add(obj);
  data(w).elbows[1].add(h);
  data(w).tool = { obj: h, grip };
}

/** Hangs something from a hand (0 left, 1 right); it stays upright however the arm moves. */
export function hang(w: Figure, obj: THREE.Object3D, side: number): void {
  obj.position.y -= 0.205;
  data(w).elbows[side].add(obj);
  data(w).hung.push({ obj, side });
}

// ------------------------------------------------------------------- poses --

/** The scratch pose. Arrays are [left, right]. */
const P = {
  legs: [0, 0], knees: [0, 0], arms: [0, 0], splay: [0, 0], elbows: [0, 0],
  lean: 0, twist: 0, tilt: 0, nod: 0, look: 0, cock: 0, sway: 0, lift: 0, tool: 0,
};
function rest(): void {
  P.legs[0] = P.legs[1] = P.knees[0] = P.knees[1] = P.arms[0] = P.arms[1] = 0;
  P.splay[0] = P.splay[1] = 0.13; P.elbows[0] = P.elbows[1] = -0.18;
  P.lean = P.twist = P.tilt = P.nod = P.look = P.cock = P.sway = P.lift = P.tool = 0;
}

const ease = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0→1→0 over a cycle: up by `a`, held until `b`, down by `c`. */
const pulse = (u: number, a: number, b: number, c: number) => ease(u / a) * (1 - ease((u - b) / (c - b)));
const now = () => performance.now() / 1000;

/** Hand on an umbrella pole; `makeVillager` puts the pole where this hand is. */
const RAIN_ARM = [-0.35, -1.9];
/** Angle that puts the end of a tool of length `len` on the ground, for the scratch pose. */
function toGround(len: number): number {
  const a = P.lean + P.arms[1], hand = HIP - 0.03 + 0.41 * Math.cos(P.lean) - UPPER_ARM * Math.cos(a) - 0.205 * Math.cos(a + P.elbows[1]);
  return -Math.acos(Math.max(0, Math.min(1, hand / len)));
}
/** Seconds to ease from one activity into another. */
const EASE_TIME = 0.3;

function apply(w: Figure, mode: string, instant = false): void {
  const d = data(w), t = now();
  if (d.mode !== mode) { d.mode = mode; d.since = t; }
  const k = instant ? 1 : Math.max(0.15, Math.min(1, (t - d.since) / EASE_TIME));
  const go = (from: number, to: number) => from + (to - from) * k;
  if (d.umbrella?.visible) { P.arms[0] = RAIN_ARM[0]; P.elbows[0] = RAIN_ARM[1]; P.splay[0] = 0.04; }
  let foot = 0;
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    const hip = (d.legs[i].rotation.x = go(d.legs[i].rotation.x, P.legs[i]));
    const knee = (d.knees[i].rotation.x = go(d.knees[i].rotation.x, P.knees[i]));
    foot = Math.max(foot, THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee));
    d.arms[i].rotation.x = go(d.arms[i].rotation.x, P.arms[i]);
    d.arms[i].rotation.z = go(d.arms[i].rotation.z, side * P.splay[i]);
    d.elbows[i].rotation.x = go(d.elbows[i].rotation.x, P.elbows[i]);
  }
  // the hips sink until the lower foot stands on the ground
  d.hips.position.y = (mode === 'sit' ? HIP : foot) + go(0, P.lift);
  d.hips.position.x = go(d.hips.position.x, P.sway);
  const T = d.torso.rotation, H = d.head.rotation;
  T.set(go(T.x, P.lean), go(T.y, P.twist), go(T.z, P.tilt));
  H.set(go(H.x, P.nod), go(H.y, P.look), go(H.z, P.cock));
  if (d.tool) {
    const o = d.tool.obj.rotation, arm = T.x + d.arms[1].rotation.x + d.elbows[1].rotation.x;
    // eased in the torso's frame, so the tool never swings with the arm by accident
    const was = d.tool.obj.userData.angle ?? P.tool;
    o.x = (d.tool.obj.userData.angle = go(was, P.tool)) - arm;
    o.z = -d.arms[1].rotation.z;
  }
  for (const h of d.hung) { h.obj.rotation.x = -(T.x + d.arms[h.side].rotation.x + d.elbows[h.side].rotation.x) * 0.92; h.obj.rotation.z = -d.arms[h.side].rotation.z; }
  if (d.load) d.load.visible = mode === 'walk' || mode === 'carry';
}

/** Arms round a load at the chest. */
function carryArms(): void {
  P.arms[0] = P.arms[1] = -0.42; P.elbows[0] = P.elbows[1] = -1.05; P.splay[0] = P.splay[1] = -0.04;
}
/** The right hand with a tool in it, while not using it. */
function restTool(d: FigureData, swing = 0): void {
  if (!d.tool) return;
  if (d.tool.grip === 'staff') { P.arms[1] = -0.22 + swing * 0.35; P.elbows[1] = -0.8; P.splay[1] = 0.16; P.tool = -swing * 0.22; }
  else { P.arms[1] = -0.4 + swing * 0.06; P.elbows[1] = -1.85; P.splay[1] = 0.06; P.tool = 2.45; }
}

/** Standing upright at once (for a figure that has just been made). */
export function poseRest(w: Figure): void { rest(); apply(w, 'rest', true); }

/** Phase to add for `dist` metres walked. */
export function walkPhase(w: Figure, dist: number): number { return dist * data(w).gait.perMetre; }

/** Walk cycle; `phase` advances with distance travelled (`walkPhase`). */
export function poseWalk(w: Figure, phase: number): void {
  const d = data(w), g = d.gait, a = STRIDE * g.amount;
  rest();
  for (let i = 0; i < 2; i++) {
    const p = phase + i * Math.PI, s = Math.sin(p);
    P.legs[i] = a * s - 0.04;
    // the knee folds while the leg swings forward and is nearly straight when it lands
    P.knees[i] = 0.06 + Math.max(0, -Math.cos(p)) * (0.5 + 0.55 * g.amount);
    P.arms[i] = -s * 0.62 * g.amount;
    P.elbows[i] = -0.35 - Math.max(0, s) * 0.45 * g.amount;
  }
  const s = Math.sin(phase);
  P.lean = g.lean; P.twist = s * -0.13 * g.amount; P.tilt = Math.cos(phase) * 0.035;
  P.sway = Math.cos(phase) * 0.012; P.look = -P.twist * 0.8; P.nod = -g.lean * 0.7 + Math.cos(phase * 2) * 0.025;
  P.lift = g.bounce * Math.abs(Math.cos(phase));
  restTool(d, Math.sin(phase));
  // a basket keeps its arm quieter
  for (const h of d.hung) { P.arms[h.side] *= 0.35; P.elbows[h.side] = -0.25; }
  if (d.load) carryArms();
  apply(w, 'walk');
}

/** Standing about: breathing, shifting weight, looking round and now and then a small gesture. */
export function poseIdle(w: Figure, time: number): void {
  const d = data(w), t = time + d.seed;
  rest();
  const shift = Math.sin(t * 0.55);
  P.lean = d.gait.lean * 0.7 + Math.sin(t * 1.7) * 0.014; P.tilt = shift * 0.03; P.sway = shift * 0.018;
  P.arms[0] = Math.sin(t * 1.7) * 0.04; P.arms[1] = -Math.sin(t * 1.7 + 0.4) * 0.04;
  P.knees[shift > 0 ? 0 : 1] = Math.abs(shift) * 0.14; P.legs[shift > 0 ? 0 : 1] = -Math.abs(shift) * 0.07;
  // glances: hold a direction, then turn to the next one
  const step = t / 2.6, n = Math.floor(step), glance = (k: number) => Math.sin(k * 12.9898 + d.seed) * 0.55;
  P.look = mix(glance(n), glance(n + 1), ease((step - n) * 4 - 3)); P.twist = P.look * 0.18; P.nod = -P.lean * 0.6;
  restTool(d);
  const cyc = t / 7.3, u = cyc - Math.floor(cyc), what = Math.floor(cyc) % 4;
  const free = !d.tool && !d.hung.some((h) => h.side === 1);
  if (what === 1 && free) { // wipes the brow
    const e = pulse(u, 0.12, 0.3, 0.42);
    P.arms[1] = mix(P.arms[1], -2.0, e); P.elbows[1] = mix(P.elbows[1], -1.75 + Math.sin(t * 7) * 0.12, e); P.splay[1] = mix(P.splay[1], -0.25, e); P.nod += 0.1 * e;
  } else if (what === 2 && free) { // stretches the back
    const e = pulse(u, 0.15, 0.3, 0.45);
    P.lean -= 0.16 * e; P.nod -= 0.2 * e;
    for (let i = 0; i < 2; i++) { P.arms[i] = mix(P.arms[i], 0.5, e); P.elbows[i] = mix(P.elbows[i], -0.9, e); P.splay[i] = mix(P.splay[i], 0.3, e); }
  } else if (what === 3) { // rocks on the heels
    const e = pulse(u, 0.1, 0.4, 0.5);
    P.lift = Math.max(0, Math.sin(t * 5)) * 0.025 * e;
  }
  apply(w, 'idle');
}

/** Talking with the hands. */
export function poseTalk(w: Figure, time: number): void {
  const d = data(w), t = time + d.seed;
  rest();
  const beat = Math.sin(t * 3.1), other = Math.sin(t * 2.3 + 1);
  P.arms[0] = -0.45 - Math.max(0, other) * 0.4; P.elbows[0] = -1.15 - other * 0.3; P.splay[0] = 0.2 + Math.max(0, other) * 0.25;
  P.arms[1] = -0.5 - Math.max(0, beat) * 0.5; P.elbows[1] = -1.2 - beat * 0.35; P.splay[1] = 0.2 + Math.max(0, beat) * 0.3;
  P.lean = d.gait.lean * 0.7 + 0.03 + beat * 0.02; P.twist = other * 0.08; P.nod = Math.sin(t * 4.6) * 0.07 - P.lean * 0.5; P.cock = other * 0.08; P.look = other * 0.12;
  if (d.tool) restTool(d);
  for (const h of d.hung) { P.arms[h.side] = -0.05; P.elbows[h.side] = -0.25; P.splay[h.side] = 0.13; }
  apply(w, 'talk');
}

/** Waving to be noticed, with a rest between waves. */
export function poseWave(w: Figure, time: number): void {
  const d = data(w), t = time + d.seed, u = (t / 3.4) % 1, side = d.tool || d.hung.some((h) => h.side === 1) ? 0 : 1;
  rest();
  const e = pulse(u, 0.1, 0.55, 0.7);
  P.arms[side] = mix(0, -2.75, e); P.splay[side] = mix(0.13, 0.3 + Math.sin(t * 9) * 0.28, e); P.elbows[side] = mix(-0.2, -0.35, e);
  P.lift = Math.abs(Math.sin(t * 4.5)) * 0.03 * e; P.tilt = (side ? 1 : -1) * 0.06 * e; P.nod = -0.12 * e; P.lean = d.gait.lean * 0.6;
  restTool(d);
  apply(w, 'wave');
}

/** At work: the movement belongs to the worker's job. */
export function poseWork(w: Figure, time: number, job: Job = data(w).job): void {
  const d = data(w), t = time + d.seed;
  rest();
  switch (job) {
    case 'stir': { // both hands on a long spoon, going round
      const c = Math.cos(t * 3), s = Math.sin(t * 3);
      P.arms[0] = -0.75 + c * 0.16; P.arms[1] = -0.8 + c * 0.22; P.elbows[0] = -0.85 - c * 0.2; P.elbows[1] = -0.8 - c * 0.25;
      P.splay[0] = -0.12 - s * 0.16; P.splay[1] = -0.12 + s * 0.2; P.lean = 0.16 + c * 0.03; P.twist = s * 0.1; P.nod = 0.16; P.sway = s * 0.015;
      break;
    }
    case 'knead': { // leans into the dough, then draws back
      const k = 0.5 + 0.5 * Math.sin(t * 3.4), a = Math.sin(t * 1.7) * 0.12;
      P.arms[0] = mix(-0.55, -0.95, k) - a; P.arms[1] = mix(-0.55, -0.95, k) + a; P.elbows[0] = P.elbows[1] = mix(-1.15, -0.3, k);
      P.splay[0] = P.splay[1] = -0.06; P.lean = 0.12 + k * 0.2; P.nod = 0.12; P.legs[0] = -0.22; P.legs[1] = 0.22; P.twist = a * 0.6;
      break;
    }
    case 'hammer': { // slow lift, quick blow, a moment to look
      const u = (t * 0.85) % 1, up = ease(u / 0.5) * (1 - ease((u - 0.52) / 0.1)), hit = pulse(u, 0.6, 0.66, 0.9);
      P.arms[1] = mix(-0.75, -2.5, up); P.elbows[1] = mix(-0.5, -1.1, up); P.arms[0] = -0.7; P.elbows[0] = -0.7; P.splay[0] = -0.1;
      P.lean = 0.14 - up * 0.16 + hit * 0.12; P.twist = -up * 0.2; P.nod = 0.15 - up * 0.1; P.legs[0] = -0.2; P.legs[1] = 0.2;
      break;
    }
    case 'hoe': { // tool lifted and brought down, dragged back
      const u = (t * 0.6) % 1, up = pulse(u, 0.35, 0.42, 0.55), drag = ease((u - 0.58) / 0.3) * (1 - ease((u - 0.9) / 0.1));
      P.arms[1] = mix(-0.75, -1.75, up) + drag * 0.4; P.elbows[1] = mix(-0.45, -0.8, up) - drag * 0.35; P.arms[0] = P.arms[1] - 0.12; P.elbows[0] = P.elbows[1] + 0.1; P.splay[0] = -0.3;
      P.lean = 0.3 - up * 0.26 + drag * 0.02; P.nod = 0.12; P.legs[0] = -0.3; P.legs[1] = 0.26; P.knees[0] = 0.25; P.knees[1] = 0.12;
      P.tool = mix(toGround(0.86), -1.7, up);
      break;
    }
    case 'rake': { // long pulls, one after the other
      const k = 0.5 + 0.5 * Math.sin(t * 2.3), s = Math.sin(t * 2.3);
      P.arms[1] = mix(-0.95, -0.25, k); P.elbows[1] = mix(-0.25, -1.05, k); P.arms[0] = mix(-1.05, -0.5, k); P.elbows[0] = mix(-0.2, -0.7, k); P.splay[0] = -0.3;
      P.lean = 0.3 - k * 0.14; P.twist = s * -0.12; P.nod = 0.1; P.legs[0] = -0.32; P.legs[1] = 0.28; P.knees[0] = 0.3 - k * 0.2; P.tool = toGround(0.98);
      break;
    }
    case 'pick': { // reaches up into the branches, then lowers the fruit
      const u = (t * 0.42) % 1, side = Math.floor(t * 0.42) % 2, up = pulse(u, 0.22, 0.48, 0.68), low = pulse(u, 0.72, 0.8, 0.98);
      P.arms[side] = mix(-0.2, -2.75, up) - low * 0.45; P.elbows[side] = -0.2 - low * 0.9; P.arms[1 - side] = -0.5; P.elbows[1 - side] = -1.0;
      P.lift = up * 0.035; P.nod = -0.42 * up + 0.25 * low; P.lean = -0.06 * up + 0.12 * low; P.tilt = (side ? 1 : -1) * 0.07 * up; P.look = (side ? -1 : 1) * 0.2 * up;
      break;
    }
    case 'gather': { // bends down to the plants, straightens up with a handful
      const u = (t * 0.3) % 1, down = pulse(u, 0.2, 0.62, 0.85), g = Math.sin(t * 5) * down;
      P.lean = 0.05 + down * 0.88; P.nod = -0.18 * down; P.legs[0] = -0.75 * down; P.legs[1] = -0.35 * down; P.knees[0] = 1.05 * down; P.knees[1] = 0.85 * down;
      P.arms[0] = -0.75 * down - 0.1 + g * 0.16; P.arms[1] = -0.75 * down - 0.1 - g * 0.16; P.elbows[0] = -0.3 - g * 0.12; P.elbows[1] = -0.3 + g * 0.12; P.twist = g * 0.08;
      break;
    }
    case 'feed': { // a handful out of the bucket, thrown wide
      const u = (t * 0.55) % 1, dip = pulse(u, 0.16, 0.24, 0.42), cast = pulse(u, 0.5, 0.54, 0.85) * ease((u - 0.34) / 0.1);
      P.arms[0] = -0.35; P.elbows[0] = -0.75; P.splay[0] = 0.05;
      P.arms[1] = -0.2 - dip * 0.4 - cast * 1.0; P.elbows[1] = -0.35 - dip * 0.75; P.splay[1] = 0.13 - dip * 0.4 + cast * 0.6;
      P.twist = dip * 0.2 - cast * 0.4; P.lean = 0.05 + dip * 0.08; P.nod = 0.12 * dip; P.look = -cast * 0.1;
      break;
    }
    case 'check': { // reads the gauge, writes it down
      const u = (t * 0.17) % 1, read = pulse(u, 0.08, 0.36, 0.45);
      P.arms[0] = -0.55; P.elbows[0] = -1.25; P.splay[0] = -0.2; P.arms[1] = -0.6 - read * 0.55; P.elbows[1] = mix(-1.3, -0.45, read) + (1 - read) * Math.sin(t * 11) * 0.05; P.splay[1] = mix(-0.28, 0.1, read) + (1 - read) * Math.sin(t * 7) * 0.05;
      P.nod = mix(0.32, -0.15, read); P.look = read * 0.2; P.lean = 0.04;
      break;
    }
    case 'shop': { // looks the goods over, picks one up, nods
      const u = (t * 0.22) % 1, take = pulse(u, 0.18, 0.45, 0.6);
      P.arms[1] = -0.15 - take * 0.95; P.elbows[1] = -0.3 - take * 0.55; P.nod = 0.2 + take * Math.max(0, Math.sin(t * 6)) * 0.12; P.lean = 0.05 + take * 0.08; P.look = Math.sin(t * 0.8) * 0.35 * (1 - take);
      break;
    }
    case 'knit': { // quick small hands
      const s = Math.sin(t * 9), c = Math.cos(t * 9);
      P.arms[0] = -0.45 + s * 0.05; P.arms[1] = -0.45 - s * 0.05; P.elbows[0] = -1.3 + c * 0.12; P.elbows[1] = -1.3 - c * 0.12; P.splay[0] = P.splay[1] = -0.2; P.nod = 0.28 + Math.sin(t * 0.9) * 0.05; P.lean = 0.05; P.tilt = Math.sin(t * 1.1) * 0.025;
      break;
    }
    case 'fish': { // both hands on the rod
      const s = Math.sin(t * 0.9) * 0.03;
      P.arms[1] = -0.7 + s; P.elbows[1] = -1.3; P.splay[1] = 0.04; P.arms[0] = -0.85 + s; P.elbows[0] = -1.05; P.splay[0] = -0.35; P.lean = 0.03 + s; P.nod = 0.1; P.look = Math.sin(t * 0.37) * 0.2;
      break;
    }
    case 'pole': { // knocks the fruit down with a long pole
      const u = (t * 0.7) % 1, hit = Math.sin(u * Math.PI * 4) * (1 - ease((u - 0.5) / 0.1));
      P.arms[1] = -1.15 + hit * 0.14; P.elbows[1] = -0.75; P.arms[0] = -1.35 + hit * 0.12; P.elbows[0] = -0.7; P.splay[0] = -0.25; P.nod = -0.38; P.lean = -0.05 + hit * 0.03; P.legs[0] = -0.18; P.legs[1] = 0.18; P.tool = 0.22 + hit * 0.1;
      break;
    }
    case 'look': { // minds the flock, a hand over the eyes now and then
      const u = (t * 0.13) % 1, e = pulse(u, 0.08, 0.4, 0.5);
      P.look = Math.sin(t * 0.5) * 0.6; P.twist = P.look * 0.25; P.arms[0] = -e * 1.95; P.elbows[0] = -0.2 - e * 1.6; P.splay[0] = 0.13 - e * 0.35; P.nod = -0.05; P.lean = 0.03 + e * 0.05;
      restTool(d);
      break;
    }
    case 'carry': { // sets the load down and takes the next
      const u = (t * 0.7) % 1, k = pulse(u, 0.4, 0.5, 0.95);
      carryArms(); P.lean = 0.1 + k * 0.6; P.legs[0] = -0.6 * k; P.legs[1] = -0.4 * k; P.knees[0] = 0.95 * k; P.knees[1] = 0.8 * k;
      break;
    }
    default: { // 'lever': pulls a lever, minds the machine with the other hand
      const u = (t * 0.45) % 1, k = pulse(u, 0.25, 0.4, 0.6);
      P.arms[1] = mix(-1.65, -0.7, k); P.elbows[1] = mix(-0.35, -1.0, k); P.arms[0] = -0.7; P.elbows[0] = -0.75 + Math.sin(t * 2) * 0.05; P.splay[0] = 0;
      P.lean = 0.1 - k * 0.1; P.twist = -0.12 + k * 0.24; P.nod = 0.06; P.look = 0.12 + Math.sin(t * 0.6) * 0.2; P.legs[0] = -0.12; P.legs[1] = 0.14; P.knees[0] = k * 0.12;
    }
  }
  if (d.tool && !['hoe', 'rake', 'pole', 'look'].includes(job)) restTool(d);
  apply(w, job === 'carry' ? 'carry' : `work:${job}`);
}

/** Sitting on something about hip high, forearms on the table. */
export function poseSit(w: Figure, lift = 0, instant = true): void {
  rest();
  P.legs[0] = -1.42; P.legs[1] = -1.36; P.knees[0] = 1.3; P.knees[1] = 1.38;
  P.arms[0] = -0.65; P.arms[1] = -0.65 - lift * 0.6; P.elbows[0] = -0.7; P.elbows[1] = -0.7 - lift * 1.15; P.splay[0] = P.splay[1] = 0.02; P.lean = 0.06 - lift * 0.06; P.nod = -lift * 0.12;
  apply(w, 'sit', instant);
}

/** Riding a bicycle. */
export function poseCycle(w: Figure, phase: number): void {
  rest();
  for (let i = 0; i < 2; i++) { const p = phase + i * Math.PI; P.legs[i] = -1.1 + Math.sin(p) * 0.4; P.knees[i] = 1.25 + Math.cos(p) * 0.45; P.arms[i] = -1.0; P.elbows[i] = -0.3; P.splay[i] = 0.1; }
  P.lean = 0.2; P.nod = -0.12; P.tilt = Math.sin(phase) * 0.03;
  apply(w, 'sit');
}

/**
 * Moves a worker between waypoints, stopping to do their job at each one.
 * Purely cosmetic; returns an updater. The points' heights are the ground.
 * `face` is the heading they turn to while working (towards the field, the stall…).
 */
export function patrol(w: Figure, points: THREE.Vector3[], speed = 1.4, pause = 1.6, face?: number) {
  w.userData.roams = true; // no contact shadow left behind
  let i = 0, wait = Math.random() * pause, phase = 0;
  const dir = new THREE.Vector3();
  w.position.copy(points[0]);
  /** Turns towards `yaw`; returns how far it was off. */
  const turnTo = (yaw: number, dt: number) => {
    const off = Math.atan2(Math.sin(yaw - w.rotation.y), Math.cos(yaw - w.rotation.y));
    w.rotation.y += off * Math.min(1, dt * 9);
    return off;
  };
  return (t: number, dt: number, active: boolean) => {
    if (!active) { poseIdle(w, t); return; }
    if (wait > 0) { wait -= dt; if (face !== undefined) turnTo(face, dt); poseWork(w, t); return; }
    const target = points[(i + 1) % points.length];
    dir.copy(target).sub(w.position);
    const climb = dir.y; dir.y = 0;
    const dist = dir.length();
    if (dist < 0.05) { i = (i + 1) % points.length; wait = pause; return; }
    const off = turnTo(Math.atan2(dir.x, dir.z), dt);
    // turn first, then set off
    const step = Math.min(dist, speed * dt * Math.max(0, Math.cos(off)));
    w.position.addScaledVector(dir.divideScalar(dist), step);
    w.position.y += climb * Math.min(1, step / dist);
    phase += walkPhase(w, Math.max(step, Math.abs(off) * 0.1 * Math.min(1, dt * 9)));
    poseWalk(w, phase);
  };
}

// ----------------------------------------------------------------- animals --

/** Four-beat walk (hind foot, then the front foot of the same side). `k` fades it in. */
function gaitWalk(a: AnimalData, phase: number, k: number): void {
  const beat = [Math.PI / 2, (Math.PI * 3) / 2, 0, Math.PI];
  a.legs.forEach((l, i) => {
    const p = phase - beat[i];
    l.rotation.x = Math.sin(p) * 0.42 * k;
    if (a.knees) a.knees[i].rotation.x = Math.max(0, -Math.cos(p)) * 0.6 * k * (i < 2 ? 1 : 0.8);
  });
}

/** Running dog: hind and front pairs reach in turn, the back rocks. */
export function poseRun(o: THREE.Group, phase: number, t: number): void {
  const a = o.userData as AnimalData;
  a.legs.forEach((l, i) => { l.rotation.x = Math.sin(phase + (i < 2 ? 0 : 2.4) + (i % 2) * 0.45) * 0.85; });
  if (a.body) { a.body.rotation.x = Math.sin(phase + 0.6) * 0.1; a.body.position.y = 0.4 + Math.max(0, Math.sin(phase * 1 + 1.8)) * 0.07; }
  a.head.rotation.x = -Math.sin(phase + 0.6) * 0.1; a.head.rotation.y = Math.sin(t * 0.7) * 0.35;
  if (a.tail) { a.tail.rotation.y = Math.sin(t * 9) * 0.35; a.tail.rotation.x = Math.sin(phase) * 0.15; }
}

/**
 * Grazing animals: they amble to a spot, lower their heads and eat, look up
 * now and then. Animals under the same parent keep out of each other's way.
 */
export function wander(obj: THREE.Group, minX: number, maxX: number, minZ: number, maxZ: number, speed = 0.6) {
  const target = new THREE.Vector3(), d = new THREE.Vector3();
  let wait = Math.random() * 3, phase = Math.random() * 10, down = 0, stride = 0;
  const seed = phase;
  const pick = () => target.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  obj.position.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  pick();
  const a = obj.userData as AnimalData;
  const neck = a.neck ?? a.head, reach = a.reach ?? 0.7, headY = a.neck ? 0 : a.head.position.y;
  const perMetre = Math.PI / (2 * (a.leg ?? 0.45) * obj.scale.y * Math.sin(0.42));
  obj.userData.grazer = true;
  return (t: number, dt: number) => {
    const k = Math.min(1, dt * 3), time = t + seed;
    let walking = false;
    if (wait > 0) wait -= dt;
    else {
      d.copy(target).sub(obj.position);
      const dist = d.length();
      if (dist < 0.1) { wait = 4 + Math.random() * 7; pick(); }
      else {
        const off = Math.atan2(Math.sin(Math.atan2(d.x, d.z) - obj.rotation.y), Math.cos(Math.atan2(d.x, d.z) - obj.rotation.y));
        obj.rotation.y += off * Math.min(1, dt * 1.6);
        // the head comes up before the feet move; it walks where it faces
        const step = Math.min(dist, speed * dt * Math.max(0.15, Math.cos(off)) * (1 - ease(down)));
        obj.position.x += Math.sin(obj.rotation.y) * step; obj.position.z += Math.cos(obj.rotation.y) * step;
        phase += step * perMetre;
        walking = true;
      }
    }
    // keep a body's width apart
    for (const o of obj.parent?.children ?? []) if (o !== obj && o.userData.grazer) {
      const dx = obj.position.x - o.position.x, dz = obj.position.z - o.position.z, gap = 1.55 * (obj.scale.y + o.scale.y) * (a.neck ? 0.74 : 0.52), r = Math.hypot(dx, dz);
      if (r < gap && r > 1e-3) {
        const push = (gap - r) * Math.min(1, dt * 1.5);
        obj.position.x += (dx / r) * push; obj.position.z += (dz / r) * push;
        if (walking && Math.random() < dt) pick(); // give up on a spot that is taken
      }
    }
    obj.position.x = Math.max(minX, Math.min(maxX, obj.position.x)); obj.position.z = Math.max(minZ, Math.min(maxZ, obj.position.z));
    stride += ((walking ? 1 : 0) - stride) * k;
    // eats most of the time, looks up for a while in between
    const up = Math.sin(time * 0.35) > 0.72;
    down += ((walking || up ? 0 : 1) - down) * Math.min(1, dt * 2);
    const g = ease(down);
    gaitWalk(a, phase, stride);
    neck.rotation.x = g * reach + Math.sin(phase * 2) * 0.05 * stride + Math.sin(time * 1.3) * 0.02;
    neck.rotation.y = (1 - g) * Math.sin(time * 0.6) * 0.3 * (1 - stride) + g * Math.sin(time * 0.45) * 0.22;
    if (a.neck) a.head.rotation.x = g * (0.15 + Math.max(0, Math.sin(time * 5)) * 0.09) + (1 - g) * Math.sin(time * 4) * 0.02; // chewing
    else a.head.position.y = headY - g * 0.14;
    if (a.body) { a.body.rotation.z = Math.sin(phase) * 0.018 * stride; a.body.position.y = Math.abs(Math.sin(phase)) * -0.012 * stride; }
    if (a.tail) { const flick = Math.max(0, Math.sin(time * 0.9)) ** 4; a.tail.rotation.z = Math.sin(time * 5.5) * (0.12 + flick * 0.55); a.tail.rotation.x = 0.05 + flick * 0.12; }
  };
}
