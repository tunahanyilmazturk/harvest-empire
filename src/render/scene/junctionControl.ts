/**
 * Right of way at road junctions (v0.23), shared by trucks and building carts.
 *
 * Each frame every moving vehicle asks before it steps into a junction box.
 * It is held at the edge while a vehicle from another direction is crossing,
 * while a vehicle with priority (on a through road, when it comes from a stem)
 * is about to enter, or while a vehicle of equal priority has been waiting
 * longer. Vehicles driving the same or the opposite way never block each
 * other (they keep to their lanes), standing vehicles are ignored, and after
 * `MAX_WAIT` seconds a held vehicle goes anyway, so nothing can lock up.
 * Holding only delays the picture: the vehicle catches up with its trip from
 * the simulation afterwards, so the economy never changes.
 */
import { armAt, junctions, priority, roadAt, type Junction } from '../world/junctions';

/** A held vehicle enters anyway after this many seconds. */
export const MAX_WAIT = 3.5;
/** Vehicles stop with their centre this far outside the junction box (the bonnet at the stop line). */
export const STOP = 1.5;
/** Vehicles closer than this to a junction box are approaching it. */
const NEAR = 4;
/** Headings closer than this (|cos|) count as the same road, no conflict. */
const PARALLEL = 0.85;

/**
 * Traffic lights (v0.24), on asphalt from Stage 4. They react to traffic: a
 * green stays green until someone waits on another arm, then lasts at least
 * `MIN_GREEN`, longer while traffic keeps coming (up to `MAX_GREEN`), turns
 * yellow, then red on all arms for a moment before the waiting arm gets green.
 */
export const SIGNAL = { minGreen: 4, maxGreen: 10, yellow: 1.2, allRed: 0.8, maxWait: 20 } as const;
export type Light = 'green' | 'yellow' | 'red';

interface Seen { x: number; z: number; yaw: number; moving: boolean; half: number }
/** Half the length of a vehicle, unless it reports its own. */
const HALF = 1.6;
interface Claim { j: number; in: boolean; since: number; pr: number; arm: number }
interface Signal { phase: number; mode: 0 | 1 | 2; t: number }

export class JunctionControl {
  private list: Junction[];
  private prev = new Map<string, Seen>();
  private cur = new Map<string, Seen>();
  private claims = new Map<string, Claim>();
  private time = 0;
  private signal: Signal[];
  /** Villagers on the carriageway this frame and last frame (v0.25): vehicles stop for them. */
  private walkers: { x: number; z: number; waits: boolean }[] = [];
  private walkersPrev: { x: number; z: number; waits: boolean }[] = [];
  /** Vehicles held this frame (for tests and the debug overlay). */
  held = new Set<string>();
  /** Traffic lights on (Stage 4 asphalt); otherwise the give-way rules apply. */
  signals = false;

  constructor(list: Junction[] = junctions()) {
    this.list = list;
    this.signal = list.map(() => ({ phase: 0, mode: 0, t: 0 }));
  }

  /** What the light on arm `arm` of junction `ji` shows. */
  light(ji: number, arm: number): Light {
    const sg = this.signal[ji], a = this.list[ji].arms[arm];
    if (!a || sg.phase !== a.phase) return 'red';
    return sg.mode === 0 ? 'green' : sg.mode === 1 ? 'yellow' : 'red';
  }

  private signalled(ji: number): boolean {
    return this.signals && this.list[ji].phases > 1;
  }

  /** Advance the lights: switch only when a vehicle waits on a red arm. */
  private stepSignals(dt: number): void {
    for (let ji = 0; ji < this.list.length; ji++) {
      if (!this.signalled(ji)) continue;
      const j = this.list[ji], sg = this.signal[ji];
      sg.t += dt;
      if (sg.mode === 0) {
        if (sg.t < SIGNAL.minGreen) continue;
        const waiting = this.waitingPhases(ji);
        if (!waiting.some((p) => p !== sg.phase)) continue;
        if (sg.t < SIGNAL.maxGreen && this.comingOn(ji, sg.phase)) continue;
        sg.mode = 1; sg.t = 0;
      } else if (sg.mode === 1) {
        if (sg.t >= SIGNAL.yellow) { sg.mode = 2; sg.t = 0; }
      } else if (sg.t >= SIGNAL.allRed) {
        const waiting = this.waitingPhases(ji);
        let next = (sg.phase + 1) % j.phases;
        for (let k = 1; k <= j.phases; k++) {
          const p = (sg.phase + k) % j.phases;
          if (waiting.includes(p)) { next = p; break; }
        }
        sg.phase = next; sg.mode = 0; sg.t = 0;
      }
    }
  }

  /** Phases with a vehicle held at the stop line. */
  private waitingPhases(ji: number): number[] {
    const out: number[] = [];
    for (const c of this.claims.values()) if (c.j === ji && !c.in && c.arm >= 0) {
      const p = this.list[ji].arms[c.arm].phase;
      if (!out.includes(p)) out.push(p);
    }
    return out;
  }

  /** Is a vehicle driving up to the junction on a green arm? */
  private comingOn(ji: number, phase: number): boolean {
    const j = this.list[ji];
    for (const o of this.prev.values()) {
      if (!o.moving) continue;
      const d = Math.hypot(o.x - j.x, o.z - j.z);
      if (d <= j.r + STOP - 0.05 || d > j.r + NEAR + 2) continue;
      if (Math.sin(o.yaw) * (j.x - o.x) + Math.cos(o.yaw) * (j.z - o.z) <= 0) continue;
      if (j.arms[armAt(j, o.x, o.z)]?.phase === phase) return true;
    }
    return false;
  }

  /** Start a frame: last frame's positions become what others see. */
  begin(dt: number): void {
    this.time += dt;
    this.prev = this.cur;
    this.cur = new Map();
    this.held.clear();
    this.walkersPrev = this.walkers;
    this.walkers = [];
    for (const k of this.claims.keys()) if (!this.prev.has(k)) this.claims.delete(k);
    this.stepSignals(dt);
  }

  clear(): void {
    this.prev.clear(); this.cur.clear(); this.claims.clear(); this.held.clear(); this.walkers = []; this.walkersPrev = [];
    for (const sg of this.signal) { sg.phase = 0; sg.mode = 0; sg.t = 0; }
  }

  /** A villager crossing the road at (x, z) this frame; `waits` while standing there for a vehicle to pass. */
  walker(x: number, z: number, waits = false): void {
    this.walkers.push({ x, z, waits });
  }

  /** Is a villager crossing the road just ahead of a vehicle at (x, z) heading `yaw`? */
  walkerAhead(x: number, z: number, yaw: number, half = HALF): boolean {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const w of this.walkersPrev) {
      const dx = w.x - x, dz = w.z - z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      // someone beside the vehicle waits for it instead
      if (((ahead > half && side < (w.waits ? 0.7 : 1.5)) || (ahead > 0.2 && side < 0.6)) && ahead < half + 1.8) return true;
    }
    return false;
  }

  /** Is a moving vehicle coming towards (x, z) within `range`? Villagers wait at the kerb for it. */
  vehicleComing(x: number, z: number, range: number): boolean {
    for (const o of this.prev.values()) {
      if (!o.moving) continue;
      const dx = x - o.x, dz = z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > range) continue;
      if (d < 2.2) return true; // right beside it
      const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (ahead > 0 && side < 3) return true;
    }
    return false;
  }

  /** Where a vehicle ended up this frame. */
  report(key: string, x: number, z: number, yaw: number, moving: boolean, half = HALF): void {
    this.cur.set(key, { x, z, yaw, moving, half });
  }

  /** Is (x, z) inside a vehicle on the road? Nobody walks into its side (v0.52). */
  vehicleAt(x: number, z: number): boolean {
    for (const o of this.prev.values()) {
      const dx = x - o.x, dz = z - o.z, fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
      if (Math.abs(dx * fx + dz * fz) < o.half + 0.2 && Math.abs(dx * fz - dz * fx) < 0.85) return true;
    }
    return false;
  }

  private find(x: number, z: number, pad: number): number {
    for (let i = 0; i < this.list.length; i++) {
      const j = this.list[i];
      if (Math.hypot(x - j.x, z - j.z) <= j.r + pad) return i;
    }
    return -1;
  }

  /**
   * May the vehicle step from (x0, z0) to (x1, z1) heading `yaw`?
   * Positions are on the road centre line. Returns false to hold it.
   */
  allow(key: string, x0: number, z0: number, x1: number, z1: number, yaw: number): boolean {
    const c = this.claims.get(key);
    if (c && c.in) {
      const j = this.list[c.j];
      if (Math.hypot(x1 - j.x, z1 - j.z) <= j.r + STOP + 0.1) return true; // still crossing
      this.claims.delete(key);
    }
    const ji = this.find(x1, z1, STOP);
    if (ji < 0) { if (c && !c.in) this.claims.delete(key); return true; }
    const j = this.list[ji];
    // already inside (spawned there, or a time warp): just go on
    if (Math.hypot(x0 - j.x, z0 - j.z) <= j.r + STOP - 0.05 && !(c && c.j === ji)) {
      this.claims.set(key, { j: ji, in: true, since: this.time, pr: 0, arm: -1 });
      return true;
    }
    const same = c && c.j === ji;
    const pr = same ? c.pr : priority(j, roadAt(j, x0, z0));
    const arm = same ? c.arm : armAt(j, x0, z0);
    const since = same ? c.since : this.time;
    let go: boolean;
    if (this.signalled(ji)) {
      // traffic lights: go on green (if nobody from another direction is still crossing)
      go = this.time - since >= SIGNAL.maxWait || (this.light(ji, arm) === 'green' && this.clearInside(key, ji, yaw));
    } else go = this.time - since >= MAX_WAIT || this.clearFor(key, ji, pr, since, yaw);
    this.claims.set(key, { j: ji, in: go, since, pr, arm });
    if (!go) this.held.add(key);
    return go;
  }

  /** Nobody from another direction is moving inside the junction box. */
  private clearInside(key: string, ji: number, yaw: number): boolean {
    const j = this.list[ji];
    for (const [k, o] of this.prev) {
      if (k === key || !o.moving || Math.abs(Math.cos(o.yaw - yaw)) > PARALLEL) continue;
      const oc = this.claims.get(k);
      if (oc && oc.j === ji && oc.in && Math.hypot(o.x - j.x, o.z - j.z) <= j.r + STOP + 0.1) return false;
    }
    return true;
  }

  private clearFor(key: string, ji: number, pr: number, since: number, yaw: number): boolean {
    const j = this.list[ji];
    for (const [k, o] of this.prev) {
      if (k === key) continue;
      if (Math.abs(Math.cos(o.yaw - yaw)) > PARALLEL) continue; // same road, own lane
      const oc = this.claims.get(k);
      const d = Math.hypot(o.x - j.x, o.z - j.z);
      // someone from another direction is crossing
      if (oc && oc.j === ji && oc.in && o.moving && d <= j.r + STOP + 0.1) return false;
      if (oc && oc.j === ji && !oc.in) {
        // waiting at the same junction: priority first, then who came first
        if (oc.pr > pr || (oc.pr === pr && oc.since < since)) return false;
        continue;
      }
      // a vehicle with priority about to enter
      if (pr === 0 && o.moving && d <= j.r + NEAR && d > j.r + STOP - 0.05) {
        const towards = Math.sin(o.yaw) * (j.x - o.x) + Math.cos(o.yaw) * (j.z - o.z) > 0;
        if (towards && priority(j, roadAt(j, o.x, o.z)) > 0) return false;
      }
    }
    return true;
  }
}
