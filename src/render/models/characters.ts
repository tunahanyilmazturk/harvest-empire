import * as THREE from 'three';
import { cached, cone, cyl, mesh } from '../geom';
import { PAL } from '../materials';
import { surfaceQuality } from '../surface';
import { figureData, hang, HIP, hold, poseRest, setGait, THIGH, UPPER_ARM, wear, type AnimalData, type FigureData, type Job } from './motion';
import { bake, bakeRig, ball, joint, limb, rod, soft, turned, type BoneSpec } from './rig';

export { hang, hold, poseCycle, poseIdle, poseRun, poseSit, poseTalk, poseWalk, poseWave, poseWork, patrol, wander, wear } from './motion';

/** People and farm animals (v0.36): rounded figures with faces, hands, boots and work clothes. */

type HatStyle = 'straw' | 'cap' | 'chef' | 'none';
type Outfit = 'overalls' | 'apron' | 'vest' | 'dress' | 'waistcoat' | 'plain';
interface Look { shirt: number; hat: number; hatStyle: HatStyle; outfit: Outfit; hair: number; skin: number; trousers: number; accent: number; face: 'plain' | 'moustache' | 'beard' | 'girl' }

const EYE = 0x2a2320, BOOT = 0x5a3b26, HAIR = [0x3b2618, 0x5e3a1e, 0x8a5a2b, 0x241a15, 0xa8743a];
const SKINS = [PAL.skin, 0xe3ab7f, 0xc98d62];
const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
const tint = (c: number, k: number) => new THREE.Color(c).lerp(new THREE.Color(0xffffff), k).getHex();
const turn = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => { o.rotation.set(x, y, z); return o; };

/** Arc of a tube in the XY plane (smiles, handles, collars). */
function arc(r: number, tube: number, sweep: number, color: number, x: number, y: number, z: number, start = 0): THREE.Mesh {
  const m = mesh(cached(`arc${r},${tube},${sweep.toFixed(2)}`, () => new THREE.TorusGeometry(r, tube, 5, 12, sweep)), color, x, y, z);
  m.rotation.z = start;
  return m;
}

/** Head with its face, hair and hat; its centre is the origin. */
function headParts(l: Look): THREE.Object3D[] {
  const out: THREE.Object3D[] = [ball(0.195, 0.2, 0.19, l.skin, 0, 0, 0, 16)];
  for (const s of [-1, 1]) {
    out.push(ball(0.03, 0.045, 0.035, l.skin, s * 0.193, -0.01, 0, 8));
    out.push(ball(0.026, 0.036, 0.018, EYE, s * 0.072, 0.025, 0.174, 8), ball(0.009, 0.01, 0.008, PAL.white, s * 0.072 + 0.009, 0.038, 0.19, 5));
    out.push(ball(0.034, 0.02, 0.014, 0xe88f78, s * 0.115, -0.045, 0.148, 8));
    if (l.face !== 'girl') out.push(turn(soft(0.06, 0.014, 0.016, l.hair, s * 0.072, 0.074, 0.178, 0.006), 0, s * 0.35, s * -0.12));
    else out.push(turn(soft(0.045, 0.01, 0.014, 0x3b2618, s * 0.078, 0.058, 0.176, 0.004), 0, s * 0.35, s * -0.25));
  }
  out.push(ball(0.026, 0.024, 0.026, shade(l.skin, 0.94), 0, -0.018, 0.193, 8));
  if (l.face === 'moustache') for (const s of [-1, 1]) out.push(turn(ball(0.05, 0.02, 0.022, l.hair, s * 0.04, -0.057, 0.181, 8), 0, s * 0.3, s * -0.3));
  else if (l.face === 'beard') out.push(ball(0.15, 0.1, 0.09, l.hair, 0, -0.125, 0.1, 12), turn(ball(0.07, 0.018, 0.02, l.hair, 0, -0.055, 0.184, 8)));
  if (l.face !== 'beard') out.push(arc(0.05, 0.008, 1.9, 0x9c4a3c, 0, -0.04 - (l.face === 'moustache' ? 0.02 : 0), 0.174, Math.PI + 0.62));
  // hair: a cap of it at the back and sides, below the hat line
  if (l.outfit !== 'dress') out.push(ball(0.203, 0.19, 0.17, l.hair, 0, 0.022, -0.045, 14));
  if (l.hatStyle === 'none' && l.outfit !== 'dress') out.push(ball(0.19, 0.1, 0.17, l.hair, 0, 0.12, -0.01, 12));
  const hat: THREE.Object3D[] = [];
  if (l.hatStyle === 'straw') {
    hat.push(turned([[0.17, 0.0], [0.27, -0.012], [0.35, 0.015], [0.355, 0.03], [0.27, 0.018], [0.18, 0.03]], l.hat, 0, 0.1, 0, 18));
    hat.push(turned([[0.19, 0], [0.185, 0.09], [0.15, 0.17], [0.08, 0.19], [0, 0.18]], l.hat, 0, 0.11, 0, 16), turned([[0.196, 0], [0.193, 0.05]], l.accent, 0, 0.128, 0, 16));
  } else if (l.hatStyle === 'cap') {
    hat.push(turned([[0.207, 0], [0.205, 0.05], [0.17, 0.115], [0.09, 0.15], [0, 0.155]], l.hat, 0, 0.075, -0.005, 16), ball(0.02, 0.014, 0.02, shade(l.hat, 0.8), 0, 0.232, -0.005, 6));
    hat.push(turn(ball(0.13, 0.014, 0.13, shade(l.hat, 0.86), 0, 0.085, 0.2, 12), 0.16));
  } else if (l.hatStyle === 'chef') {
    hat.push(turned([[0.19, 0], [0.185, 0.16]], PAL.white, 0, 0.09, 0, 16), ball(0.23, 0.12, 0.22, PAL.white, 0, 0.29, 0, 14));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; hat.push(ball(0.09, 0.08, 0.09, PAL.white, Math.sin(a) * 0.15, 0.32, Math.cos(a) * 0.15, 8)); }
  }
  // hats sit back on the head, so the face shows from above
  if (hat.length) out.push(turn(joint(0, 0.012, -0.012, ...hat), l.hatStyle === 'straw' ? -0.24 : l.hatStyle === 'cap' ? -0.2 : -0.08));
  if (l.outfit === 'dress') {
    // headscarf: hood with a rim round the face, knotted under the chin, tail at the back
    out.push(ball(0.222, 0.228, 0.205, l.hat, 0, 0.03, -0.045, 16), ball(0.13, 0.045, 0.06, l.hair, 0, 0.115, 0.115, 10), ball(0.12, 0.17, 0.05, l.hat, 0, -0.18, -0.19, 10));
    out.push(ball(0.045, 0.03, 0.035, l.hat, 0, -0.195, 0.12, 8), turn(ball(0.022, 0.06, 0.02, l.hat, -0.04, -0.235, 0.13, 6), 0, 0, -0.5), turn(ball(0.022, 0.06, 0.02, l.hat, 0.04, -0.235, 0.13, 6), 0, 0, 0.5));
    for (let i = 0; i < 9; i++) { const a = i * 2.4, e = 0.25 + (i % 3) * 0.4, z = Math.cos(a) * Math.cos(e); if (z < 0.45) out.push(ball(0.02, 0.02, 0.02, tint(l.hat, 0.65), Math.sin(a) * Math.cos(e) * 0.22, 0.03 + Math.sin(e) * 0.226, -0.045 + z * 0.203, 5)); }
  }
  return out;
}

/** Torso from the hips (y = 0) to the neck, with the clothes on it. */
function torsoParts(l: Look): THREE.Object3D[] {
  const round = (p: [number, number][], c: number, y = 0, d = 0.82) => { const m = turned(p, c, 0, y, 0, 16); m.scale.z = d; return m; };
  const out: THREE.Object3D[] = [];
  const low = l.outfit === 'dress' ? l.accent : l.trousers;
  out.push(round([[0, -0.04], [0.17, -0.03], [0.225, 0.04], [0.232, 0.13]], low));
  out.push(round([[0.23, 0.11], [0.225, 0.2], [0.222, 0.32], [0.2, 0.41], [0.13, 0.475], [0.07, 0.5]], l.shirt));
  out.push(cyl(0.065, 0.075, 0.1, l.skin, 0, 0.47, 0, 10));
  for (const s of [-1, 1]) out.push(turn(soft(0.1, 0.03, 0.06, tint(l.shirt, 0.25), s * 0.055, 0.465, 0.075, 0.01), 0.5, 0, s * -0.5)); // collar
  const T = 0.186; // front of the chest
  if (l.outfit === 'overalls') {
    out.push(soft(0.25, 0.2, 0.05, l.trousers, 0, 0.12, T - 0.022, 0.02), soft(0.12, 0.08, 0.03, shade(l.trousers, 0.85), 0, 0.18, T + 0.006, 0.01));
    for (const s of [-1, 1]) {
      out.push(turn(soft(0.045, 0.22, 0.025, l.trousers, s * 0.115, 0.28, 0.135, 0.01), -0.34), turn(soft(0.045, 0.36, 0.025, l.trousers, s * 0.09, 0.1, -0.175, 0.01), 0.14, 0, s * 0.1), ball(0.045, 0.02, 0.1, l.trousers, s * 0.115, 0.462, 0.0, 8));
      out.push(ball(0.02, 0.02, 0.012, 0xe8c04a, s * 0.1, 0.295, T + 0.004, 8));
    }
  } else if (l.outfit === 'apron') {
    const apron = round([[0.262, -0.16], [0.252, 0], [0.242, 0.14]], tint(PAL.cream, 0.4)); out.push(apron);
    out.push(soft(0.24, 0.24, 0.04, tint(PAL.cream, 0.4), 0, 0.13, T - 0.014, 0.018), soft(0.15, 0.08, 0.03, PAL.cream, 0, 0.0, T + 0.028, 0.01), round([[0.24, 0.115], [0.256, 0.12], [0.256, 0.155], [0.23, 0.16]], 0xd9534f));
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) out.push(ball(0.014, 0.014, 0.01, 0x55585e, s * 0.05, 0.4 - i * 0.03, 0.158 + i * 0.01, 6));
  } else if (l.outfit === 'vest') {
    // work vest left open over the shirt, reflective bands, belt with a buckle
    const vest = shade(l.shirt, 0.72);
    for (const s of [-1, 1]) out.push(soft(0.12, 0.3, 0.05, vest, s * 0.112, 0.125, 0.148, 0.02), soft(0.1, 0.028, 0.012, 0xf4eebd, s * 0.112, 0.23, T - 0.008, 0.004));
    out.push(soft(0.33, 0.3, 0.05, vest, 0, 0.125, -0.168, 0.02), soft(0.3, 0.028, 0.012, 0xf4eebd, 0, 0.23, -0.196, 0.004));
    out.push(round([[0.24, 0.07], [0.24, 0.115]], BOOT), soft(0.06, 0.055, 0.03, 0xe8c04a, 0, 0.065, 0.2, 0.01));
  } else if (l.outfit === 'waistcoat') {
    out.push(round([[0.24, 0.02], [0.238, 0.2], [0.232, 0.32], [0.205, 0.41]], l.accent), soft(0.075, 0.38, 0.02, l.shirt, 0, 0.04, T + 0.004, 0.006));
    for (let i = 0; i < 3; i++) out.push(ball(0.014, 0.014, 0.01, 0xe8c04a, 0.055, 0.12 + i * 0.08, T + 0.014, 6));
  } else if (l.outfit === 'dress') {
    // long gathered skirt with a hem band and a flowered apron over it
    out.push(turned([[0.335, -0.24], [0.33, -0.2], [0.3, -0.08], [0.25, 0.08], [0.225, 0.16]], l.accent, 0, 0, 0, 18), turned([[0.34, -0.245], [0.338, -0.19]], tint(l.accent, 0.55), 0, 0, 0, 18));
    out.push(turn(soft(0.25, 0.32, 0.05, tint(PAL.cream, 0.5), 0, -0.19, 0.282, 0.015), -0.26), turned([[0.23, 0.115], [0.252, 0.12], [0.246, 0.17], [0.22, 0.175]], tint(PAL.cream, 0.5), 0, 0, 0, 16));
    for (let i = 0; i < 4; i++) out.push(ball(0.018, 0.018, 0.012, [0xd64d6a, 0xf1c232][i % 2], (i % 2 ? 0.06 : -0.06), -0.12 + i * 0.05, 0.35 - i * 0.013, 6));
  } else out.push(round([[0.238, 0.07], [0.238, 0.115]], BOOT), soft(0.05, 0.05, 0.03, 0xe8c04a, 0, 0.066, 0.2, 0.01));
  return out;
}

/** Upper leg from the hip, and the shin with its rolled cuff and boot from the knee. */
const thighParts = (l: Look): THREE.Object3D[] => [l.outfit === 'dress' ? limb(0.05, 0.27, l.skin, 0, 0.05, 0) : limb(0.088, 0.29, l.trousers, 0, 0.05, 0)];
const shinParts = (l: Look): THREE.Object3D[] => [
  ...(l.outfit === 'dress' ? [limb(0.048, 0.24, l.skin, 0, 0.05, 0)] : [limb(0.084, 0.22, l.trousers, 0, 0.08, 0), turned([[0.05, -0.004], [0.09, 0], [0.098, 0.012], [0.098, 0.04], [0.08, 0.055]], tint(l.trousers, 0.3), 0, -0.12, 0, 12)]),
  soft(0.13, 0.12, 0.15, BOOT, 0, -0.195, 0, 0.045), ball(0.07, 0.05, 0.1, BOOT, 0, -0.165, 0.07, 10), soft(0.145, 0.03, 0.25, shade(BOOT, 0.55), 0, -0.22, 0.04, 0.012),
];

/** Sleeve with its cuff from the shoulder; forearm and a hand with a thumb from the elbow. */
const sleeveParts = (l: Look): THREE.Object3D[] => [
  limb(0.07, 0.28, l.shirt, 0, 0.055, 0), turned([[0.04, -0.003], [0.07, 0], [0.078, 0.01], [0.078, 0.035], [0.06, 0.05]], tint(l.shirt, 0.25), 0, -0.22, 0, 10),
];
const forearmParts = (l: Look): THREE.Object3D[] => [
  limb(0.048, 0.25, l.skin, 0, 0.05, 0), ball(0.055, 0.062, 0.05, l.skin, 0, -0.205, 0, 10), ball(0.02, 0.036, 0.022, l.skin, 0, -0.19, 0.052, 6),
];

type Worker = THREE.Group & { userData: FigureData };

/**
 * Bones: hips (moves only up, down and sideways) carry the legs and the torso;
 * the torso bends at the waist and carries the head and arms.
 */
function makeFigure(l: Look): Worker {
  const T = HIP, side = [-1, 1];
  const { group, bones } = bakeRig(`figure${Object.values(l).join(',')}`, [
    { parent: -1, at: [0, HIP, 0] },
    { parent: 0, at: [0, 0, 0], parts: () => torsoParts(l) },
    { parent: 1, at: [0, 0.94 - T, 0], parts: () => [joint(0, 0.15, 0, ...headParts(l))] },
    ...side.map((s): BoneSpec => ({ parent: 0, at: [s * 0.105, 0, 0], parts: () => thighParts(l) })),
    ...[3, 4].map((parent): BoneSpec => ({ parent, at: [0, -THIGH, 0], parts: () => shinParts(l) })),
    ...side.map((s): BoneSpec => ({ parent: 1, at: [s * 0.255, 0.83 - T, 0], parts: () => sleeveParts(l) })),
    ...[7, 8].map((parent): BoneSpec => ({ parent, at: [0, -UPPER_ARM, 0], parts: () => forearmParts(l) })),
  ]);
  const g = group as Worker;
  g.userData = figureData({ hips: bones[0], torso: bones[1], head: bones[2], legs: [bones[3], bones[4]], knees: [bones[5], bones[6]], arms: [bones[7], bones[8]], elbows: [bones[9], bones[10]] });
  poseRest(g);
  return g;
}

/** Hash that keeps a worker's hair and face the same on every load. */
const hash = (n: number) => Math.abs((Math.imul(n ^ 0x5bd1, 2654435761) >>> 9));

function workerLook(shirt: number, hat: number, hatStyle: HatStyle): Look {
  const h = hash(shirt + hat);
  return {
    shirt, hat, hatStyle, hair: HAIR[h % HAIR.length], skin: SKINS[(h >> 3) % 2], trousers: hatStyle === 'chef' ? 0x565b66 : PAL.denim, accent: shade(shirt, 0.8),
    outfit: hatStyle === 'chef' ? 'apron' : hatStyle === 'cap' ? 'vest' : hatStyle === 'straw' ? 'overalls' : 'plain',
    face: (h >> 5) % 3 === 0 ? 'moustache' : 'plain',
  };
}

/** Little stylised farm worker. `shirt` and hat colours identify the role; the hat picks the work clothes. */
export function makeWorker(shirt: number, hat: number = PAL.yellow, hatStyle: HatStyle = 'straw'): Worker {
  const w = makeFigure(workerLook(shirt, hat, hatStyle));
  w.userData.job = hatStyle === 'chef' ? 'stir' : hatStyle === 'cap' ? 'lever' : 'gather';
  return w;
}

/**
 * Gives a worker their job and what they need for it: a hoe or a rake over the
 * shoulder, a feed bucket, a clipboard, a spoon, a mallet or a crate to carry.
 */
export function equip(w: Worker, job: Job): Worker {
  const d = w.userData, WOOD = PAL.woodLight, STEEL = 0x8d949b;
  d.job = job;
  if (job === 'hoe') hold(w, bake('hoe', () => [cyl(0.018, 0.02, 1.15, WOOD, 0, -0.72, 0, 6), turn(soft(0.17, 0.13, 0.025, STEEL, 0, -0.8, 0.05, 0.005), 0.9)]));
  else if (job === 'rake') hold(w, bake('rake', () => [cyl(0.018, 0.02, 1.3, WOOD, 0, -0.85, 0, 6), soft(0.46, 0.035, 0.035, WOOD, 0, -0.87, 0.01, 0.008), ...Array.from({ length: 7 }, (_, i) => soft(0.014, 0.1, 0.014, STEEL, -0.2 + i * 0.066, -0.96, 0.02, 0.003))]));
  else if (job === 'feed') hang(w, joint(0, 0, 0, joint(0, -0.27, 0, bake('bucket', () => [turned([[0.085, 0], [0.12, 0.19], [0.128, 0.2]], STEEL, 0, 0, 0, 12), turned([[0.112, 0], [0, 0.03]], 0xe0b34a, 0, 0.16, 0, 10), arc(0.12, 0.009, Math.PI, 0x55585e, 0, 0.18, 0)]))), 0);
  else if (job === 'check') d.elbows[0].add(joint(0, -0.27, 0.055, bake('clipboard', () => [soft(0.21, 0.28, 0.018, PAL.wood, 0, -0.14, 0, 0.004), soft(0.18, 0.23, 0.01, PAL.white, 0, -0.13, 0.013, 0.002), soft(0.08, 0.035, 0.03, STEEL, 0, 0.1, 0.012, 0.005)])));
  else if (job === 'stir') d.elbows[1].add(turn(joint(0, -0.205, 0, bake('spoon', () => [cyl(0.016, 0.016, 0.52, WOOD, 0, -0.4, 0, 6), ball(0.05, 0.065, 0.025, WOOD, 0, -0.43, 0, 8)])), 1.15));
  else if (job === 'hammer') d.elbows[1].add(turn(joint(0, -0.205, 0, bake('mallet', () => [cyl(0.018, 0.02, 0.36, WOOD, 0, -0.3, 0, 6), rod(0.055, 0.17, STEEL, 'z', 0, -0.3, 0, 10)])), -0.9));
  else if (job === 'carry') {
    d.load = bake('carryCrate', () => [soft(0.4, 0.22, 0.27, PAL.plank, 0, 0, 0, 0.02), soft(0.42, 0.05, 0.29, PAL.wood, 0, 0.03, 0, 0.01), soft(0.42, 0.05, 0.29, PAL.wood, 0, 0.15, 0, 0.01), ...[-1, 0, 1].map((k) => ball(0.075, 0.055, 0.09, k ? 0xd99a4a : 0xc98536, k * 0.115, 0.225, 0, 9))]);
    d.load.position.set(0, 0.53, 0.33);
    wear(w, d.load);
  }
  return w;
}

/** Someone sitting at the wheel, hips at y = 0.42, hands out in front; for baking into a vehicle. */
export function driverParts(shirt: number, hatStyle: HatStyle = 'straw'): THREE.Object3D[] {
  const l = workerLook(shirt, PAL.yellow, hatStyle);
  const out: THREE.Object3D[] = [joint(0, 0.4, 0, ...torsoParts(l)), joint(0, 1.06, 0, ...headParts(l))];
  for (const s of [-1, 1]) {
    // legs sit behind the bonnet: only drawn at high quality
    if (surfaceQuality() >= 2) out.push(joint(s * 0.11, 0.42, 0.12, turn(limb(0.085, 0.34, l.trousers, 0, 0, 0), -1.35)), joint(s * 0.13, 0.4, 0.3, limb(0.075, 0.3, l.trousers, 0, 0.02, 0), soft(0.12, 0.1, 0.2, BOOT, 0, -0.32, 0.05, 0.04)));
    out.push(turn(joint(s * 0.24, 0.8, 0, ...sleeveParts(l), turn(joint(0, -UPPER_ARM, 0, ...forearmParts(l)), -0.45)), -0.85, 0, s * -0.3));
  }
  return out;
}

export type VillagerStyle = 'farmer' | 'scarf' | 'elder' | 'kid';
export interface VillagerData extends FigureData { umbrella: THREE.Object3D; basket: THREE.Object3D | null; style: VillagerStyle }

const SHIRTS = [0x6aa84f, 0xc0504d, 0x4f81bd, 0xe69138, 0x8e7cc3, 0x76a5af, 0xd5a6bd, 0xbf9000];
const SCARVES = [0xd64d6a, 0x3d85c6, 0xf1c232, 0x93c47d, 0xe06666];
const TROUSERS = [PAL.denim, 0x6b5a48, 0x4c5a4a, 0x7a6a8a];

/** Wicker basket with a hoop handle and something in it. */
const basketParts = (fill: number): THREE.Object3D[] => [
  turned([[0.11, 0], [0.15, 0.08], [0.165, 0.17], [0.175, 0.18]], PAL.wood, 0, -0.1, 0, 12), turned([[0.158, 0], [0.17, 0.02], [0.158, 0.04]], PAL.woodLight, 0, -0.04, 0, 12),
  turn(arc(0.15, 0.013, Math.PI, PAL.woodDark, 0, 0.07, 0), 0, Math.PI / 2), turned([[0.15, 0], [0, 0.01]], shade(fill, 0.7), 0, 0.05, 0, 10),
  ...Array.from({ length: 6 }, (_, i) => ball(0.055, 0.052, 0.055, i % 2 ? fill : tint(fill, 0.2), Math.sin(i * 1.05) * 0.085, 0.075, Math.cos(i * 1.05) * 0.085, 8)),
];

/**
 * A villager (v0.25): built on the worker figure, in four looks: a farmer in
 * a straw hat, a woman in a headscarf and long skirt, an elder with white
 * hair and a cane, and a child. Some carry a basket; an umbrella opens in the rain.
 */
export function makeVillager(style: VillagerStyle, seed: number): THREE.Group & { userData: VillagerData } {
  const pick = <T,>(a: T[], k = 0) => a[Math.abs(Math.floor(seed * 7919 + k * 104729)) % a.length];
  const skin = pick(SKINS, 6), hair = pick(HAIR, 7);
  const looks: Record<VillagerStyle, Look> = {
    farmer: { shirt: pick(SHIRTS), hat: 0xf0cf6a, hatStyle: 'straw', outfit: pick(['overalls', 'waistcoat', 'overalls'] as Outfit[], 8), hair, skin, trousers: pick(TROUSERS, 9), accent: pick([0x8a4a2a, 0x5a6b3a, 0x7a3a3a], 1), face: pick(['plain', 'moustache', 'beard'] as const, 3) },
    scarf: { shirt: tint(pick(SHIRTS), 0.25), hat: pick(SCARVES, 2), hatStyle: 'none', outfit: 'dress', hair, skin, trousers: PAL.denim, accent: pick(SCARVES, 3) === pick(SCARVES, 2) ? 0x4a6a8a : pick(SCARVES, 3), face: 'girl' },
    elder: { shirt: 0xe9e2d2, hat: 0x6b5a48, hatStyle: 'cap', outfit: 'waistcoat', hair: 0xeeeeee, skin, trousers: 0x5a5148, accent: 0x7d776c, face: 'beard' },
    kid: { shirt: pick(SHIRTS), hat: pick(SCARVES, 1), hatStyle: 'cap', outfit: 'overalls', hair, skin, trousers: pick(TROUSERS, 9), accent: PAL.white, face: 'plain' },
  };
  const g = makeFigure(looks[style]) as unknown as THREE.Group & { userData: VillagerData };
  if (style === 'elder') hold(g, bake('cane', () => [cyl(0.02, 0.026, 0.55, PAL.woodDark, 0, -0.52, 0, 7), turn(arc(0.05, 0.02, Math.PI, PAL.woodDark, 0, 0.03, 0.05), 0, Math.PI / 2)]), 'staff');
  // basket in the right hand for some
  let basket: THREE.Object3D | null = null;
  if (style !== 'elder' && seed % 1 > 0.45) {
    const fill = pick([0xd9534f, 0xf0ad4e, 0x5cb85c, 0xf7e27c], 4);
    basket = joint(0, 0, 0, joint(0, -0.21, 0, bake(`basket${fill}`, () => basketParts(fill))));
    hang(g, basket, 1);
  }
  // umbrella, folded away until it rains
  const umbrella = bakeUmbrella(pick(SCARVES, 5));
  umbrella.position.set(-0.27, 0.48, 0.21); // where the raised left hand is, see RAIN_ARM
  umbrella.rotation.set(-0.08, 0, -0.16);
  umbrella.visible = false;
  g.userData.torso.add(umbrella);
  Object.assign(g.userData, { umbrella, basket, style });
  if (style === 'kid') g.scale.setScalar(0.72);
  // short quick steps under a long skirt, slow ones with a cane, a bouncy walk for children
  setGait(g, { farmer: 1, scarf: 0.62, elder: 0.6, kid: 1.1 }[style], { farmer: 0.045, scarf: 0.03, elder: 0.17, kid: 0.02 }[style], style === 'kid' ? 0.05 : 0);
  return g;
}

/** Eight-panel umbrella in two shades with a hooked handle. */
function bakeUmbrella(color: number): THREE.Group {
  return bake(`umbrella${color}`, () => {
    const out: THREE.Object3D[] = [cyl(0.012, 0.012, 1.05, 0x3a3d42, 0, -0.2, 0, 6), ball(0.018, 0.03, 0.018, 0x3a3d42, 0, 0.88, 0, 6), turn(arc(0.045, 0.014, Math.PI, PAL.woodDark, 0, -0.2, 0.045, 0), 0, Math.PI / 2, Math.PI)];
    for (let i = 0; i < 8; i++) {
      const p = mesh(cached('canopy', () => new THREE.SphereGeometry(0.62, 3, 5, 0, Math.PI / 4, 0, Math.PI / 3.2)), i % 2 ? color : tint(color, 0.35), 0, 0.24, 0);
      p.rotation.y = (i * Math.PI) / 4;
      out.push(p);
    }
    return out;
  });
}

/** Dairy cow: rounded barrel, patches, udder, curved horns, a bell on a red collar. */
export function makeCow(): THREE.Group {
  const spot = PAL.cowSpot;
  const body = () => {
    const barrel = turn(turned([[0, -0.8], [0.2, -0.79], [0.35, -0.7], [0.42, -0.45], [0.46, -0.05], [0.44, 0.35], [0.38, 0.62], [0.24, 0.8], [0, 0.84]], PAL.cow, 0, 0.88, 0, 18), Math.PI / 2);
    barrel.scale.z = 0.82;
    const out: THREE.Object3D[] = [barrel];
    // patches wrap the barrel: balls of nearly the same curve that surface only in places
    const patch = (rx: number, ry: number, rz: number, x: number, y: number, z: number) => out.push(ball(rx, ry, rz, spot, x, y, z, 14));
    patch(0.3, 0.2, 0.3, 0.185, 0.99, 0.28); patch(0.27, 0.22, 0.34, -0.215, 0.97, -0.16); patch(0.28, 0.16, 0.24, 0.17, 1.03, -0.45); patch(0.16, 0.15, 0.17, -0.27, 0.8, 0.42);
    for (const x of [-0.27, 0.27]) out.push(ball(0.17, 0.26, 0.2, PAL.cow, x, 0.72, -0.54, 10), ball(0.15, 0.24, 0.18, PAL.cow, x, 0.72, 0.54, 10));
    out.push(ball(0.17, 0.13, 0.19, PAL.pink, 0, 0.5, -0.38, 10));
    for (const x of [-0.07, 0.07]) for (const z of [-0.45, -0.31]) out.push(ball(0.022, 0.05, 0.022, 0xe58f9a, x, 0.38, z, 6));
    return out;
  };
  const head = () => {
    const out: THREE.Object3D[] = [ball(0.2, 0.22, 0.27, PAL.cow, 0, 0, 0.17, 14), ball(0.075, 0.17, 0.12, PAL.white, 0, 0.03, 0.36, 10), ball(0.165, 0.125, 0.14, PAL.pink, 0, -0.1, 0.4, 12), turn(ball(0.21, 0.15, 0.16, spot, 0.06, 0.09, 0.11, 12), 0, 0, -0.2)];
    out.push(arc(0.06, 0.009, 2, 0xa85a62, 0, -0.09, 0.525, Math.PI + 0.57), turn(arc(0.215, 0.032, Math.PI * 2, 0xc0392b, 0, -0.1, 0.0), -0.9));
    out.push(turned([[0.075, 0], [0.06, 0.03], [0.045, 0.1], [0, 0.12]], 0xe8b83a, 0, -0.42, 0.16, 10));
    for (const s of [-1, 1]) {
      out.push(ball(0.022, 0.03, 0.02, 0x7a3a42, s * 0.065, -0.07, 0.525, 6), ball(0.045, 0.05, 0.035, PAL.white, s * 0.135, 0.06, 0.345, 8), ball(0.03, 0.036, 0.03, EYE, s * 0.14, 0.06, 0.362, 8));
      out.push(turn(ball(0.13, 0.06, 0.035, s > 0 ? spot : PAL.cow, s * 0.29, 0.06, 0.08, 10), 0, 0, s * -0.25), turn(ball(0.085, 0.035, 0.025, PAL.pink, s * 0.29, 0.055, 0.1, 8), 0, 0, s * -0.25));
      out.push(turn(cone(0.045, 0.2, PAL.cream, s * 0.16, 0.13, 0.08, 8), 0, 0, s * -0.55));
    }
    return out;
  };
  const upper = () => [turned([[0.07, 0], [0.082, 0.06], [0.13, 0.35], [0, 0.4]], PAL.cow, 0, -0.27, 0, 10)];
  const lower = () => [turned([[0.075, 0], [0.068, 0.12], [0.078, 0.22], [0, 0.25]], PAL.cow, 0, -0.18, 0, 10), turned([[0.1, 0], [0.105, 0.05], [0.1, 0.13], [0.07, 0.15]], spot, 0, -0.3, 0, 10)];
  const { group, bones } = bakeRig('cow', [
    { parent: -1, at: [0, 0, 0], parts: body },
    { parent: 0, at: [0, 0.98, 0.64], parts: () => [turn(ball(0.18, 0.23, 0.31, PAL.cow, 0, 0.03, 0.12, 12), -0.2)] },
    { parent: 1, at: [0, 0.09, 0.28], parts: head },
    { parent: 0, at: [0, 1.08, -0.76], parts: () => [turn(limb(0.026, 0.52, PAL.cow, 0, 0, 0), 0.12), ball(0.05, 0.1, 0.05, spot, 0, -0.54, -0.07, 8)] },
    ...LEG4(0.27, 0.54).map(([x, z]): BoneSpec => ({ parent: 0, at: [x, 0.55, z], parts: upper })),
    ...[4, 5, 6, 7].map((parent): BoneSpec => ({ parent, at: [0, -0.25, 0], parts: lower })),
  ], 1.6);
  group.userData = { body: bones[0], neck: bones[1], head: bones[2], tail: bones[3], legs: bones.slice(4, 8), knees: bones.slice(8), reach: 1.05, leg: 0.55 } satisfies AnimalData;
  return group;
}

/** Bones of a sheep: the fleece itself is the pasture's grow material. */
export function sheepParts(face: number, wool: number): { head: THREE.Group; leg: () => THREE.Group } {
  const key = `${face},${wool}`;
  return {
    head: bake(`sheepHead${key}`, () => {
      const out: THREE.Object3D[] = [ball(0.13, 0.15, 0.2, face, 0, -0.03, 0.16, 12), ball(0.085, 0.07, 0.08, tint(face, 0.18), 0, -0.09, 0.31, 10), ball(0.13, 0.09, 0.12, wool, 0, 0.1, 0.07, 9), ball(0.08, 0.07, 0.08, wool, 0.05, 0.13, 0.13, 8)];
      for (const s of [-1, 1]) out.push(turn(ball(0.1, 0.03, 0.05, face, s * 0.19, 0.02, 0.08, 8), 0, 0, s * -0.4), ball(0.032, 0.036, 0.022, PAL.white, s * 0.085, 0.0, 0.3, 8), ball(0.018, 0.022, 0.018, EYE, s * 0.088, 0.0, 0.315, 6));
      return out;
    }),
    leg: () => bake(`sheepLeg${key}`, () => [limb(0.045, 0.42, face, 0, 0.02, 0), ball(0.085, 0.12, 0.09, wool, 0, 0, 0, 8), soft(0.1, 0.07, 0.12, shade(face, 0.6), 0, -0.45, 0.01, 0.03)]),
  };
}

/** Sheepdog, black and white, tongue out. */
export function makeSheepdog(coat: number): THREE.Group {
  const W = PAL.white;
  const { group, bones } = bakeRig(`dog${coat}`, [
    { parent: -1, at: [0, 0.4, 0], parts: () => [ball(0.15, 0.17, 0.36, coat, 0, 0.04, -0.02, 12), ball(0.13, 0.17, 0.15, W, 0, 0.05, 0.23, 10), turn(limb(0.09, 0.28, coat, 0, 0.3, 0.33), 0.35)] },
    { parent: 0, at: [0, 0.2, 0.3], parts: () => {
      const out: THREE.Object3D[] = [ball(0.135, 0.14, 0.15, coat, 0, 0.1, 0.1, 12), ball(0.045, 0.12, 0.06, W, 0, 0.12, 0.2, 8), ball(0.065, 0.055, 0.11, W, 0, 0.05, 0.24, 8), ball(0.03, 0.025, 0.025, EYE, 0, 0.08, 0.345, 6), ball(0.022, 0.01, 0.05, 0xe0707a, 0.01, 0.005, 0.3, 6), rod(0.1, 0.03, 0xc0392b, 'z', 0, -0.03, 0.02, 10)];
      for (const s of [-1, 1]) out.push(ball(0.02, 0.022, 0.015, EYE, s * 0.06, 0.125, 0.225, 6), turn(cone(0.05, 0.12, coat, s * 0.09, 0.19, 0.07, 7), 0, 0, s * -0.35));
      return out;
    } },
    { parent: 0, at: [0, 0.13, -0.32], parts: () => [turn(ball(0.05, 0.05, 0.2, coat, 0, 0.08, -0.14, 8), 0.7), ball(0.045, 0.045, 0.06, W, 0, 0.21, -0.28, 8)] },
    ...LEG4(0.085, 0.23).map(([x, z]): BoneSpec => ({ parent: 0, at: [x, -0.04, z], parts: () => [limb(0.04, 0.34, z > 0 ? W : coat, 0, 0, 0), ball(0.045, 0.03, 0.06, W, 0, -0.33, 0.02, 8)] })),
  ], 0.9);
  group.userData = { body: bones[0], head: bones[1], tail: bones[2], legs: bones.slice(3), leg: 0.36 } satisfies AnimalData;
  return group;
}

/** Leg places in walking order: front left, front right, hind left, hind right. */
function LEG4(x: number, z: number): [number, number][] { return [[-x, z], [x, z], [-x, -z], [x, -z]]; }
