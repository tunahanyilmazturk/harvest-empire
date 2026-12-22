import * as THREE from 'three';
import { RAIL_FEED } from '../../data';
import type { FeederState } from '../../game/state';
import { feederCapacity, feederLeg, yardTier, type TerminalId } from '../../game/systems/yard';
import { PAL } from '../materials';
import { makeTruck } from '../models';
import { routeBetween } from '../world/roadGraph';
import { LegPath, steerAngle } from './truckMotion';
import { LegQueue } from './legQueue';
import { bayIn, bayOut, bayPose, PADS } from '../world/bays';
import { box, group } from '../geom';
import { terrainHeight } from '../world/terrain';
import type { JunctionControl } from './junctionControl';
import { roadGround } from './FleetView';
import type { FrameInfo, SceneContext } from './context';

const PAINT: Record<TerminalId, number[]> = {
  rail_station: [PAL.orange, PAL.roofBlue, PAL.roofGreen, PAL.red],
  port: [PAL.roofBlue, PAL.white, PAL.roofBlue, PAL.white],
};
/** Sideways offset of the right-hand lane from the road centre. */
const LANE = 0.55;
/** Truck model per Kasa (bed) tier: the pickup grows into a lorry as the bed is upgraded. */
const BED_MODEL = [0, 0, 1, 1, 2, 2];

interface View {
  truck: ReturnType<typeof makeTruck>;
  legs: LegQueue;
  yaw: number;
  odo: number;
}

/**
 * Terminal yard trucks (rail v0.27, port v0.28): small pickups that shuttle
 * between the station or the port and the Ambar / Depo along the road graph,
 * following the simulation's yard truck phases. They keep to the right-hand
 * lane, give way at junctions and to villagers, and park at their terminal.
 */
export class FeederView {
  private views: View[] = [];
  private paths = new Map<string, LegPath | null>();
  private tmpV = new THREE.Vector3();
  private tmpT = new THREE.Vector3();
  private tmpA = new THREE.Vector3();
  private model = 0;
  private pad: THREE.Group | null = null;

  constructor(private ctx: SceneContext, private junctions: JunctionControl | undefined, private terminal: TerminalId) {}

  clear(): void {
    for (const v of this.views) this.ctx.scene.remove(v.truck);
    this.views = [];
  }

  /** Truck position (for tests), or null. */
  worldPos(i: number): THREE.Vector3 | null {
    const v = this.views[i];
    return v?.truck.visible ? v.truck.position.clone() : null;
  }

  /** Bay `i` to a storage (`out`), or back into the bay. */
  private path(i: number, dock: string, out: boolean): LegPath | null {
    const k = `${i}${out ? '>' : '<'}${dock}`;
    if (!this.paths.has(k)) this.paths.set(k, routeBetween(this.terminal, dock).road ? new LegPath((out ? bayOut : bayIn)(this.terminal, i, dock)) : null);
    return this.paths.get(k)!;
  }

  /** The paved pad with marked bays (v0.52). */
  private buildPad(): THREE.Group {
    const r = PADS[this.terminal], w = r.x1 - r.x0, d = r.z1 - r.z0, port = this.terminal === 'port';
    const g = group(box(w, 0.1, d, PAL.asphalt, 0, 0, 0));
    for (let i = 0; i <= 4; i++) {
      const a = bayPose(this.terminal, 0), b = bayPose(this.terminal, 1), step = port ? b.z - a.z : b.x - a.x, off = (i - 0.5) * step;
      g.add(port ? box(3.7, 0.02, 0.09, PAL.white, 0.25, 0.1, a.z + off - (r.z0 + r.z1) / 2) : box(0.09, 0.02, 3.5, PAL.white, a.x + off - (r.x0 + r.x1) / 2, 0.1, -0.25));
    }
    const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
    g.position.set(x, Math.max(0, terrainHeight(x, z)) + 0.02, z);
    g.traverse((o) => { o.castShadow = false; o.receiveShadow = true; o.raycast = () => {}; });
    return g;
  }

  update(f: FrameInfo): void {
    const s = this.ctx.game.state;
    const id = this.terminal;
    const feeders = s.buildings[id]?.built ? (id === 'port' ? s.ship : s.train).feeders : [];
    const model = BED_MODEL[Math.min(BED_MODEL.length - 1, yardTier(s, id, 'cap'))];
    if (model !== this.model) {
      // bed upgraded: swap every truck for the bigger body, keeping its place on the road
      this.model = model;
      this.views.forEach((v, i) => {
        const truck = makeTruck(model, PAINT[id][i % 4]);
        truck.position.copy(v.truck.position);
        truck.rotation.copy(v.truck.rotation);
        this.ctx.scene.remove(v.truck);
        this.ctx.scene.add(truck);
        v.truck = truck;
      });
    }
    if (feeders.length && !this.pad) this.ctx.scene.add((this.pad = this.buildPad()));
    if (this.pad) this.pad.visible = feeders.length > 0;
    while (this.views.length > feeders.length) this.ctx.scene.remove(this.views.pop()!.truck);
    while (this.views.length < feeders.length) {
      const truck = makeTruck(model, PAINT[id][this.views.length % 4]);
      this.ctx.scene.add(truck);
      this.views.push({ truck, legs: new LegQueue(), yaw: bayPose(id, this.views.length).yaw, odo: 0 });
    }
    feeders.forEach((fd, i) => this.pose(i, this.views[i], fd, f));
  }

  private blocked(self: View, x: number, z: number, yaw: number): boolean {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const o of this.views) {
      if (o === self || !o.legs.path || !o.truck.visible) continue;
      const dx = o.truck.position.x - x, dz = o.truck.position.z - z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (side >= 0.8 || Math.cos(o.yaw - yaw) <= 0.5) continue;
      if (ahead > 0.4 && ahead < 5) return true;
      // two trucks that set off together: the later one lets the first go ahead
      if (Math.abs(ahead) <= 0.4 && this.views.indexOf(o) < this.views.indexOf(self)) return true;
    }
    return false;
  }

  private pose(i: number, v: View, fd: FeederState, f: FrameInfo): void {
    const s = this.ctx.game.state;
    const truck = v.truck;
    const prevX = truck.position.x, prevZ = truck.position.z;
    const park = bayPose(this.terminal, i);
    const legs = v.legs;
    let path: LegPath | null = null, key = '', target = 0;
    const id = this.terminal;
    const leg = fd.src ? Math.max(0.05, feederLeg(s, id, fd.src)) : 1;
    if ((fd.phase === 'out' || fd.phase === 'load') && fd.src) {
      path = this.path(i, fd.src, true); key = `o${fd.src}`;
      target = fd.phase === 'load' || !path ? (path?.L ?? 0) : path.sAt(fd.t / leg);
      // a second truck loading at the same storage waits a truck length short
      if (fd.phase === 'load') {
        const ahead = (id === 'port' ? s.ship : s.train).feeders.slice(0, i).filter((o) => o.phase === 'load' && o.src === fd.src).length;
        target = Math.max(0, target - ahead * 5);
      }
    } else if (fd.phase === 'back' && fd.src) {
      path = this.path(i, fd.src, false); key = `b${fd.src}`;
      target = path ? path.sAt(fd.t / leg) : 0;
    }
    const offroad = fd.phase !== 'idle' && fd.phase !== 'unload' && !path;
    truck.visible = !offroad;
    legs.follow(path ? { key, path, s: target, u: fd.phase === 'load' ? 1 : fd.t / leg, dur: leg } : null, f.dt >= 0.5 || offroad);
    path = legs.path;
    let px: number, pz: number, yaw: number, rev = false;
    if (!path) {
      // parked (also while unloading onto the platform)
      px = park.x; pz = park.z; yaw = park.yaw;
    } else {
      let next = legs.next(f.dt);
      if (next > legs.s && f.dt < 0.5) {
        const fr = path.frameAt(next, this.tmpT);
        const q = path.pointAt(next, this.tmpV);
        const fy = Math.atan2(fr.dir.x, fr.dir.z);
        const lx = q.x - fr.dir.z * LANE, lz = q.z + fr.dir.x * LANE;
        const a = path.pointAt(legs.s, this.tmpA);
        if (fr.rev) { if (this.junctions?.walkerAhead(q.x, q.z, fy + Math.PI)) next = legs.s; }
        else if (this.blocked(v, lx, lz, fy) || this.junctions?.walkerAhead(lx, lz, fy)
          || (this.junctions && !this.junctions.allow(`${id === 'port' ? 'p' : 'f'}${i}`, a.x, a.z, q.x, q.z, fy))) next = legs.s;
      }
      const p = path.pointAt(next, this.tmpV);
      const fr = path.frameAt(next, this.tmpT);
      rev = fr.rev;
      yaw = Math.atan2(fr.dir.x, fr.dir.z);
      const lane = rev ? 0 : LANE * Math.min(1, fr.fromEnd / 3);
      [px, pz] = legs.offset(p.x, p.z, -fr.dir.z * lane, fr.dir.x * lane, prevX, prevZ, f.dt);
      legs.advance(next, f.dt);
    }
    // load in the bed: fills while loading, empties while unloading onto the platform
    let n = 0;
    for (const p in fd.cargo) n += fd.cargo[p];
    const share = Math.min(1, n / Math.max(1, feederCapacity(s, id)));
    const k = fd.phase === 'load' ? Math.min(1, fd.t / RAIL_FEED.loadSeconds) : fd.phase === 'unload' ? 1 - Math.min(1, fd.t / RAIL_FEED.unloadSeconds) : 1;
    truck.userData.setLoad(n > 0 ? Math.max(0.3, share) * k : 0);
    const moved = Math.hypot(px - prevX, pz - prevZ);
    const go = moved > 1e-4 && moved < 5 ? 1 : 0;
    v.odo += moved * go;
    for (const w of truck.userData.wheels) w.rotation.x += ((rev ? -moved : moved) * go) / 0.36;
    const dyaw = Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw));
    const turned = dyaw * Math.min(1, f.dt * 10);
    v.yaw += turned;
    truck.userData.drive(go ? steerAngle(turned, moved, truck.userData.len * 0.6) : 0, !!path, f.time + i);
    truck.position.set(px, roadGround(px, pz), pz);
    if (path && truck.visible) this.junctions?.report(`${id === 'port' ? 'p' : 'f'}${i}`, px, pz, yaw, f.dt > 0 && moved / f.dt > 0.3);
    truck.rotation.set(0, v.yaw, 0);
  }
}
