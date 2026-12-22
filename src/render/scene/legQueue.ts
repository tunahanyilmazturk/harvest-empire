import type { LegPath } from './truckMotion';

/** The leg the simulation has a vehicle on: its path, how far along it should be, and the share of its time gone (1 once there). */
export interface LegTarget { key: string; path: LegPath; s: number; u: number; dur: number; load?: number }

interface Queued { key: string; path: LegPath; vNom: number; load: number }

/** Two leg ends closer than this are the same place. */
const SAME = 1.2;
/** Average speed on a leg never looks faster than this, however short upgrades make the trips. */
const TOP = 13;
/** Seconds a late vehicle still stands at the end of a leg. */
const PAUSE = 0.7;

/**
 * Plays a vehicle's trip without gaps (v0.52). The simulation never waits, but
 * the picture does: at junctions, for villagers, behind another vehicle. Legs
 * that began meanwhile queue up here and are driven one after the other, a bit
 * faster, until the vehicle is back on its timetable. Before, a late vehicle
 * jumped to the start of the next leg. When upgrades make trips shorter than
 * a lorry could drive them, it drives at a believable speed and leaves out rounds.
 */
export class LegQueue {
  private q: Queued[] = [];
  /** Distance driven along the leg shown now. */
  s = 0;
  private lastU = 0;
  private target = 0;
  private stood = 0;
  private gx = 0;
  private gz = 0;
  private swapped = false;
  private first = true;

  get path(): LegPath | null { return this.q[0]?.path ?? null; }
  get key(): string { return this.q[0]?.key ?? ''; }
  /** Average speed of the leg shown (units/s). */
  get vNom(): number { return this.q[0]?.vNom ?? 1; }
  /** Showing the leg the simulation is on (not still catching up)? */
  get live(): boolean { return this.q.length === 1; }
  /** Share of a load aboard on the leg shown (while catching up). */
  get load(): number { return this.q[0]?.load ?? 0; }
  get behind(): number { return Math.max(0, this.q.length - 1); }

  clear(): void { this.q = []; this.s = 0; this.gx = this.gz = 0; this.swapped = false; this.first = true; }

  /**
   * Tell the queue where the simulation is; null when the vehicle is parked.
   * `snap` places it there at once (first frame, time warp). Legs whose keys
   * share the text before `#` are the same leg with another end (a different ramp).
   */
  follow(t: LegTarget | null, snap: boolean): void {
    if (!t) {
      if (snap || (this.live && this.s >= this.path!.L - 0.02)) this.clear();
      else if (this.q.length) this.target = Infinity;
      return;
    }
    const vNom = t.path.L / Math.max(0.2, t.dur);
    if (snap || !this.q.length) {
      const fresh = !this.q.length && !snap;
      this.q = [{ key: t.key, path: t.path, vNom, load: t.load ?? 0 }];
      this.s = fresh ? Math.min(t.s, 0.5) : t.s;
    } else {
      const last = this.q[this.q.length - 1];
      const stem = (k: string) => k.split('#')[0];
      if (last.key === t.key && t.u >= this.lastU - 0.5) last.vNom = vNom;
      else if (last.key !== t.key && stem(last.key) === stem(t.key)) {
        if (this.live) { this.swapped = true; this.s = Math.min(this.s, t.path.L); }
        last.key = t.key; last.path = t.path; last.vNom = vNom;
      } else this.q.push({ key: t.key, path: t.path, vNom, load: t.load ?? 0 });
    }
    const cur = this.q[this.q.length - 1];
    cur.load = Math.max(cur.load, t.load ?? 0);
    this.lastU = t.u;
    this.target = t.s;
    this.skipRounds();
  }

  /** Far behind: leave out whole rounds, so it still drives on from where it is. */
  private skipRounds(): void {
    if (this.q.length < 4) return;
    const end = this.q[0].path.pointAt(this.q[0].path.L).clone();
    // a very late one also takes the next ramp over, easing across on the way
    const near = this.q.length > 7 ? 5 : SAME;
    for (let i = this.q.length - 1; i > 1; i--) if (this.q[i].path.pointAt(0).distanceTo(end) < near) { this.q.splice(1, i - 1); return; }
  }

  /** How far it would like to be after `dt` seconds on the leg shown: pulling away, braking for bends. */
  next(dt: number): number {
    const p = this.path!;
    const speed = Math.min(TOP, Math.max(this.vNom * 1.7, 5));
    const goal = this.live ? Math.min(this.target, p.L) : p.L;
    return Math.max(this.s, Math.min(goal, p.sAt(p.uAt(this.s) + (dt * speed) / p.L)));
  }

  /** Drive on to `s`; at the end of a leg the next one begins. */
  advance(s: number, dt: number): void {
    this.s = s;
    if (this.q.length < 2 || s < this.path!.L - 1e-3) { this.stood = 0; return; }
    if ((this.stood += dt) >= PAUSE) {
      const end = this.path!.pointAt(this.path!.L).clone();
      this.q.shift(); this.s = 0; this.stood = 0;
      this.swapped = this.path!.pointAt(0).distanceTo(end) > 0.3;
    }
  }

  /**
   * Sideways offset from the centre line of the leg (the right-hand lane), eased:
   * at a hairpin the lane changes sides, and a leg may get another end under way.
   */
  offset(x: number, z: number, lx: number, lz: number, wasX: number, wasZ: number, dt: number): [number, number] {
    if (dt >= 0.5 || this.first) { this.gx = lx; this.gz = lz; this.first = false; }
    if (this.swapped) { this.swapped = false; this.gx = wasX - x; this.gz = wasZ - z; }
    const k = Math.min(1, dt * 5);
    this.gx += (lx - this.gx) * k; this.gz += (lz - this.gz) * k;
    return [x + this.gx, z + this.gz];
  }
}
