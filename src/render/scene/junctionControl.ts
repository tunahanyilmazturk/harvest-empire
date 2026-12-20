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
import { junctions, priority, roadAt, type Junction } from '../world/junctions';

/** A held vehicle enters anyway after this many seconds. */
export const MAX_WAIT = 3.5;
/** Vehicles stop this far outside the junction box. */
const STOP = 0.6;
/** Vehicles closer than this to a junction box are approaching it. */
const NEAR = 4;
/** Headings closer than this (|cos|) count as the same road, no conflict. */
const PARALLEL = 0.85;

interface Seen { x: number; z: number; yaw: number; moving: boolean }
interface Claim { j: number; in: boolean; since: number; pr: number }

export class JunctionControl {
  private list: Junction[];
  private prev = new Map<string, Seen>();
  private cur = new Map<string, Seen>();
  private claims = new Map<string, Claim>();
  private time = 0;
  /** Vehicles held this frame (for tests and the debug overlay). */
  held = new Set<string>();

  constructor(list: Junction[] = junctions()) { this.list = list; }

  /** Start a frame: last frame's positions become what others see. */
  begin(dt: number): void {
    this.time += dt;
    this.prev = this.cur;
    this.cur = new Map();
    this.held.clear();
    for (const k of this.claims.keys()) if (!this.prev.has(k)) this.claims.delete(k);
  }

  clear(): void {
    this.prev.clear(); this.cur.clear(); this.claims.clear(); this.held.clear();
  }

  /** Where a vehicle ended up this frame. */
  report(key: string, x: number, z: number, yaw: number, moving: boolean): void {
    this.cur.set(key, { x, z, yaw, moving });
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
      this.claims.set(key, { j: ji, in: true, since: this.time, pr: 0 });
      return true;
    }
    const pr = c && c.j === ji ? c.pr : priority(j, roadAt(j, x0, z0));
    const since = c && c.j === ji ? c.since : this.time;
    const go = this.time - since >= MAX_WAIT || this.clearFor(key, ji, pr, since, yaw);
    this.claims.set(key, { j: ji, in: go, since, pr });
    if (!go) this.held.add(key);
    return go;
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
