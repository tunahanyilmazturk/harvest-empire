import * as THREE from 'three';
import type { P } from '../world/roads';
import type { Leg } from '../world/truckPaths';
import { CROSSING } from '../world/roads';

/**
 * Driving physics for one leg of a truck trip (v0.20). The leg's segments
 * become curves; a speed profile is solved along them once: trucks pull away
 * gently, brake for bends (the tighter the bend the slower), reverse slowly,
 * and stop between segments. `sAt(u)` maps the share of the leg's time that
 * has passed (from the simulation) to the distance driven, so the truck keeps
 * exactly to the simulated timetable while moving like a vehicle.
 */

/** Normalised kinematics: top speed 1, accelerations per unit of distance. */
const ACCEL = 0.11;
const BRAKE = 0.16;
const LATERAL = 0.32;
const REVERSE_MAX = 0.42;
const STEP = 0.3;

interface SegCurve { curve: THREE.CatmullRomCurve3; len: number; rev: boolean; s0: number }

/**
 * Extra points near both ends of long straights (v0.52): the smoothed curve then
 * bends only at the corners. Without them it swung more than a metre off the road.
 */
function holdStraights(pts: P[]): P[] {
  const out: P[] = [];
  pts.forEach((p, i) => {
    out.push(p);
    const q = pts[i + 1];
    if (!q) return;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 5) return;
    for (const d of [1.7, l - 1.7]) out.push([p[0] + ((q[0] - p[0]) * d) / l, p[1] + ((q[1] - p[1]) * d) / l]);
  });
  return out;
}

export class LegPath {
  readonly segs: SegCurve[] = [];
  readonly L: number;
  /** Distances along the leg where a truck waits while the level crossing is closed. */
  readonly crossStops: number[] = [];
  private sArr: Float32Array;
  private tArr: Float32Array;

  constructor(leg: Leg) {
    let s0 = 0;
    for (const seg of leg) {
      const pts = holdStraights(seg.pts.filter((p, i) => i === 0 || Math.hypot(p[0] - seg.pts[i - 1][0], p[1] - seg.pts[i - 1][1]) > 0.05));
      if (pts.length < 2) continue;
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      curve.arcLengthDivisions = Math.max(50, Math.ceil(curve.getLength() * 20));
      curve.updateArcLengths();
      const len = curve.getLength();
      this.segs.push({ curve, len, rev: seg.rev, s0 });
      s0 += len;
    }
    this.L = Math.max(1e-3, s0);
    // sample the path, solve the speed profile, integrate time
    const S: number[] = [], V: number[] = [], lim: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const sg of this.segs) {
      const n = Math.max(6, Math.ceil(sg.len / STEP));
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        sg.curve.getPointAt(Math.max(0, u - 1 / n), a);
        sg.curve.getPointAt(u, b);
        sg.curve.getPointAt(Math.min(1, u + 1 / n), c);
        const d1x = b.x - a.x, d1z = b.z - a.z, d2x = c.x - b.x, d2z = c.z - b.z;
        const l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
        let k = 0;
        if (l1 > 1e-6 && l2 > 1e-6) k = Math.acos(Math.max(-1, Math.min(1, (d1x * d2x + d1z * d2z) / (l1 * l2)))) / ((l1 + l2) / 2);
        let v = Math.min(sg.rev ? REVERSE_MAX : 1, k > 1e-4 ? Math.sqrt(LATERAL / k) : 1);
        if (i === 0 || i === n) v = 0; // stop at both ends of every segment
        S.push(sg.s0 + u * sg.len);
        lim.push(v);
        V.push(v);
      }
    }
    for (let i = 1; i < V.length; i++) V[i] = Math.min(V[i], Math.sqrt(V[i - 1] ** 2 + 2 * ACCEL * Math.max(0, S[i] - S[i - 1])));
    for (let i = V.length - 2; i >= 0; i--) V[i] = Math.min(V[i], Math.sqrt(V[i + 1] ** 2 + 2 * BRAKE * Math.max(0, S[i + 1] - S[i])));
    const T: number[] = [0];
    for (let i = 1; i < S.length; i++) {
      const ds = Math.max(0, S[i] - S[i - 1]);
      T.push(T[i - 1] + ds / Math.max(0.04, (V[i] + V[i - 1]) / 2));
    }
    const total = T[T.length - 1] || 1;
    this.sArr = Float32Array.from(S);
    this.tArr = Float32Array.from(T.map((t) => t / total));
    // stop lines before the level crossing (only city legs pass it)
    let inside = false;
    for (let s = 0; s <= this.L; s += 0.25) {
      const p = this.pointAt(s, b);
      const near = Math.abs(p.z - CROSSING[1]) < 3 && Math.abs(p.x - CROSSING[0]) < 4.6;
      if (near && !inside) this.crossStops.push(Math.max(0, s - 0.3));
      inside = near;
    }
  }

  /** Distance driven once share `u` (0..1) of the leg's time has passed. */
  sAt(u: number): number {
    if (u <= 0) return 0;
    if (u >= 1) return this.L;
    const t = this.tArr;
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (t[m] <= u) lo = m; else hi = m; }
    const k = (u - t[lo]) / Math.max(1e-9, t[hi] - t[lo]);
    return this.sArr[lo] + (this.sArr[hi] - this.sArr[lo]) * k;
  }

  /** Share of the leg's time that has passed at distance `s` (the reverse of `sAt`). */
  uAt(s: number): number {
    const S = this.sArr, t = this.tArr;
    if (s <= 0) return 0;
    if (s >= this.L) return 1;
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; }
    return t[lo] + (t[hi] - t[lo]) * ((s - S[lo]) / Math.max(1e-9, S[hi] - S[lo]));
  }

  private segAt(s: number): { sg: SegCurve; u: number } {
    let sg = this.segs[0];
    for (const x of this.segs) { if (s >= x.s0) sg = x; else break; }
    return { sg, u: Math.max(0, Math.min(1, (s - sg.s0) / sg.len)) };
  }

  pointAt(s: number, out = new THREE.Vector3()): THREE.Vector3 {
    const { sg, u } = this.segAt(Math.max(0, Math.min(this.L, s)));
    return sg.curve.getPointAt(u, out);
  }

  /**
   * Where the truck's nose points at distance `s` (reverse segments flip the tangent),
   * whether it is reversing, and how far it is from either end of its segment.
   */
  frameAt(s: number, out = new THREE.Vector3()): { dir: THREE.Vector3; rev: boolean; fromEnd: number } {
    const { sg, u } = this.segAt(Math.max(0, Math.min(this.L, s)));
    sg.curve.getTangentAt(Math.min(0.999, Math.max(0.001, u)), out);
    if (sg.rev) out.negate();
    return { dir: out, rev: sg.rev, fromEnd: Math.min(u, 1 - u) * sg.len };
  }
}

/** Front wheel angle for a vehicle that turned `dyaw` over `moved` metres (bicycle model). */
export function steerAngle(dyaw: number, moved: number, wheelbase: number): number {
  return moved > 1e-3 ? Math.atan((wheelbase * dyaw) / moved) : 0;
}

/** Heading of a trailer after its hitch moved `moved` metres along `yaw`. */
export function trail(tow: number, yaw: number, moved: number, length: number): number {
  const off = Math.atan2(Math.sin(yaw - tow), Math.cos(yaw - tow));
  // folded further than a real drawbar allows (turned on the spot): swing round with it
  const held = Math.max(-0.9, Math.min(0.9, off));
  return yaw - held * Math.exp(-moved / length);
}
