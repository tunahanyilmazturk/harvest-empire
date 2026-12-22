import * as THREE from 'three';
import { RAIL_FEED } from '../../data';
import type { FeederState } from '../../game/state';
import { BUILDING_MAP } from '../../data';
import { feederCapacity, feederLeg, yardTier, type TerminalId } from '../../game/systems/yard';
import { PAL } from '../materials';
import { makeTruck } from '../models';
import { routeBetween } from '../world/roadGraph';
import { LegPath, steerAngle } from './truckMotion';
import type { JunctionControl } from './junctionControl';
import { roadGround } from './FleetView';
import type { FrameInfo, SceneContext } from './context';

const PAINT: Record<TerminalId, number[]> = {
  rail_station: [PAL.orange, PAL.roofBlue, PAL.roofGreen, PAL.red],
  port: [PAL.roofBlue, PAL.white, PAL.roofBlue, PAL.white],
};
/** Port parking bays in the port's local frame (+x towards the water), nose to the access road. */
const PORT_BAYS: [number, number][] = [[1.6, -4], [3.6, -4], [1.6, -8.4], [3.6, -8.4]];
/** Sideways offset of the right-hand lane from the road centre. */
const LANE = 0.55;
/** Truck model per Kasa (bed) tier: the pickup grows into a lorry as the bed is upgraded. */
const BED_MODEL = [0, 0, 1, 1, 2, 2];

interface View {
  truck: ReturnType<typeof makeTruck>;
  key: string;
  path: LegPath | null;
  s: number;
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

  private path(from: string, to: string): LegPath | null {
    const k = `${from}>${to}`;
    if (!this.paths.has(k)) {
      const r = routeBetween(from, to);
      this.paths.set(k, r.road && r.pts.length >= 2 ? new LegPath([{ pts: r.pts, rev: false }]) : null);
    }
    return this.paths.get(k)!;
  }

  /** Parking bay i: in the station forecourt one behind the other, or on the port slab. */
  private parking(i: number): { x: number; z: number; yaw: number } {
    if (this.terminal === 'port') {
      const [px, pz] = BUILDING_MAP.port.position;
      const [lx, lz] = PORT_BAYS[i % PORT_BAYS.length];
      return { x: px + lx, z: pz + lz, yaw: Math.PI };
    }
    const r = routeBetween('rail_station', 'silo');
    const [a, b] = r.pts.length >= 2 ? [r.pts[0], r.pts[1]] : [r.pts[0], r.pts[0]];
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) || 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    // in a line along the station's road front, nose to the road
    const side = 2.6, back = -1.4 - i * 3.3;
    return { x: a[0] + fz * side + fx * back, z: a[1] - fx * side + fz * back, yaw };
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
    while (this.views.length > feeders.length) this.ctx.scene.remove(this.views.pop()!.truck);
    while (this.views.length < feeders.length) {
      const truck = makeTruck(model, PAINT[id][this.views.length % 4]);
      this.ctx.scene.add(truck);
      this.views.push({ truck, key: '', path: null, s: 0, yaw: 0, odo: 0 });
    }
    feeders.forEach((fd, i) => this.pose(i, this.views[i], fd, f));
  }

  private blocked(self: View, x: number, z: number, yaw: number): boolean {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const o of this.views) {
      if (o === self || !o.path || !o.truck.visible) continue;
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
    const park = this.parking(i);
    let path: LegPath | null = null, key = '', target = 0;
    const id = this.terminal;
    const leg = fd.src ? Math.max(0.05, feederLeg(s, id, fd.src)) : 1;
    if ((fd.phase === 'out' || fd.phase === 'load') && fd.src) {
      path = this.path(id, fd.src); key = `o${fd.src}`;
      target = fd.phase === 'load' || !path ? (path?.L ?? 0) : path.sAt(fd.t / leg);
      // a second truck loading at the same storage waits a truck length short
      if (fd.phase === 'load') {
        const ahead = (id === 'port' ? s.ship : s.train).feeders.slice(0, i).filter((o) => o.phase === 'load' && o.src === fd.src).length;
        target = Math.max(0, target - ahead * 5);
      }
    } else if (fd.phase === 'back' && fd.src) {
      path = this.path(fd.src, id); key = `b${fd.src}`;
      target = path ? path.sAt(fd.t / leg) : 0;
    }
    truck.visible = fd.phase === 'idle' || fd.phase === 'unload' || !!path;
    let px: number, pz: number, yaw: number;
    if (!path) {
      // parked (also while unloading onto the platform)
      px = park.x; pz = park.z; yaw = park.yaw;
      v.key = ''; v.path = null; v.s = 0;
    } else {
      if (v.key !== key) { v.key = key; v.path = path; v.s = f.dt >= 0.5 ? target : Math.min(target, 0.5); }
      const vNom = path.L / leg;
      let next = target > v.s ? Math.min(target, v.s + Math.max(vNom * 2.5, 6) * f.dt) : v.s;
      if (Math.abs(target - v.s) > 30) next = target;
      else if (next > v.s) {
        const fr = path.frameAt(next, this.tmpT);
        const q = path.pointAt(next, this.tmpV);
        const fy = Math.atan2(fr.dir.x, fr.dir.z);
        const lx = q.x - fr.dir.z * LANE, lz = q.z + fr.dir.x * LANE;
        if (this.blocked(v, lx, lz, fy) || this.junctions?.walkerAhead(lx, lz, fy)) next = v.s;
        else if (this.junctions && f.dt < 0.5) {
          const a = path.pointAt(v.s, this.tmpA);
          if (!this.junctions.allow(`${id === 'port' ? 'p' : 'f'}${i}`, a.x, a.z, q.x, q.z, fy)) next = v.s;
        }
      }
      v.s = next;
      const p = path.pointAt(v.s, this.tmpV);
      const fr = path.frameAt(v.s, this.tmpT);
      yaw = Math.atan2(fr.dir.x, fr.dir.z);
      const lane = LANE * Math.min(1, fr.fromEnd / 3);
      px = p.x - fr.dir.z * lane; pz = p.z + fr.dir.x * lane;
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
    for (const w of truck.userData.wheels) w.rotation.x += (moved * go) / 0.36;
    const dyaw = Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw));
    const turned = dyaw * Math.min(1, f.dt * 10);
    v.yaw += turned;
    truck.userData.drive(go ? steerAngle(turned, moved, truck.userData.len * 0.6) : 0, !!path, f.time + i);
    if (!go && !path) v.yaw = yaw;
    truck.position.set(px, roadGround(px, pz), pz);
    if (path && truck.visible) this.junctions?.report(`${id === 'port' ? 'p' : 'f'}${i}`, px, pz, yaw, f.dt > 0 && moved / f.dt > 0.3);
    truck.rotation.set(0, v.yaw, 0);
  }
}
