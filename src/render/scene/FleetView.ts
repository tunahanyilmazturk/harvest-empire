import * as THREE from 'three';
import { TRUCK_TRIP } from '../../data';
import type { DockId } from '../../data';
import { dockCount, legTime, vehicleCapacity } from '../../game/economy';
import type { VehicleState } from '../../game/state';
import { PAL } from '../materials';
import { makeTruck, TRUCK_LENGTHS } from '../models';
import { ROAD_TUNNEL_X, TRUCK_BRIDGE, TRUCK_ROUTE, type P } from '../world/roads';
import { arriveLeg, destLeg, dockInLeg, dockOutLeg, homeLeg, storyLeg, slotPoint, type Leg } from '../world/truckPaths';
import { bridgeDeckY } from '../world/river';
import { terrainHeight } from '../world/World';
import { LegPath, steerAngle } from './truckMotion';
import { STREET_Z } from '../world/roads';
import { LegQueue } from './legQueue';
import type { JunctionControl } from './junctionControl';
import type { FrameInfo, SceneContext } from './context';

/** Cab colours of the pickups, so a fleet of them is easy to tell apart. */
const TRUCK_PAINT = [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen, PAL.yellow];
/** Gap kept behind a truck queuing for a ramp or driving ahead. */
const QUEUE_GAP = 5.6;
const FOLLOW_GAP = 4.4;

interface TruckView {
  group: ReturnType<typeof makeTruck>;
  model: number;
  odo: number;
  dust: number;
  /** The trip as it is shown (it may lag behind the simulation after a hold). */
  legs: LegQueue;
  /** Leg kind shown now: a, i, o, d or h. */
  kind: string;
  /** Reversing out of the garage onto the street now. */
  backing: boolean;
  /** Seconds waited for the street to clear. */
  held: number;
  /** Ramp the truck used last (its pull-out and next leg start there). */
  lastBay: number;
  yaw: number;
  speed: number;
  accel: number;
  roll: number;
  pitch: number;
}

/** Per-ramp activity for the storage models: -1 empty, else 0..1 share loaded (0 while manoeuvring). */
export interface DockActivity { docks: number; bays: number[] }

/** The road surface lies 0.2 above the terrain (roadMesh.ts); tyres sink in a little. */
const WHEELS = 0.17;
/** Height of the driving surface at (x, z): terrain, the bridge deck, or the tunnel floor. */
export function roadGround(x: number, z: number): number {
  const bx = TRUCK_ROUTE[TRUCK_BRIDGE[0]][0], bx2 = TRUCK_ROUTE[TRUCK_BRIDGE[1]][0];
  if (x > bx - 0.5 && x < bx2 + 0.5 && Math.abs(z - 20.5) < 2.6) return Math.max(bridgeDeckY(x), Math.max(0, terrainHeight(x, z)) + WHEELS);
  if (x < ROAD_TUNNEL_X + 0.6) return Math.max(0, terrainHeight(ROAD_TUNNEL_X + 0.6, z)) + WHEELS;
  return Math.max(0, terrainHeight(x, z)) + WHEELS;
}

const total = (c: Record<string, number>) => { let n = 0; for (const p in c) n += c[p]; return n; };

/**
 * The truck fleet (v0.20): every truck drives its trip from the simulation —
 * out of the garage, onto a loading ramp of the Ambar or the Depo, to the
 * market or the city, and home — with a solved speed profile, a gap to the
 * truck ahead, a queue at busy ramps, a wait at the level crossing, body roll
 * and pitch, suspension, dust, opening rear doors and a load that grows on
 * the ramp and empties at the market.
 */
export class FleetView {
  private trucks = new Map<number, TruckView>();
  private paths = new Map<string, LegPath>();
  /** Ramp assignments: dock → truck id → bay. */
  private bays: Record<DockId, Map<number, number>> = { silo: new Map(), warehouse: new Map() };
  private tmpV = new THREE.Vector3();
  private tmpT = new THREE.Vector3();
  private tmpA = new THREE.Vector3();

  constructor(private ctx: SceneContext, private junctions?: JunctionControl) {}

  /** Where a truck is (for its cargo tag), or null when it has no view yet. */
  worldPos(id: number): THREE.Vector3 | null {
    const v = this.trucks.get(id);
    return v ? v.group.position.clone().setY(3.2) : null;
  }

  /** What is happening on a storage's ramps (for the building model). */
  dockActivity(dock: DockId): DockActivity {
    const s = this.ctx.game.state;
    const bays = [-1, -1, -1];
    for (const v of s.fleet) {
      if (v.phase !== 'loading' || v.stops[v.stop] !== dock) continue;
      const bay = this.bays[dock].get(v.id);
      if (bay === undefined) continue;
      bays[bay] = v.sub === 1 ? Math.min(1, total(v.cargo) / Math.max(1, vehicleCapacity(s, v))) : 0;
    }
    return { docks: dockCount(s, dock), bays };
  }

  /** Paints the whole fleet one colour (v0.58), or each truck its own again. */
  setPaint(paint: number | undefined) {
    if (paint === this.paint) return;
    this.paint = paint;
    let slot = 0;
    for (const v of this.trucks.values()) {
      const group = this.make(v.model, slot++);
      group.position.copy(v.group.position); group.quaternion.copy(v.group.quaternion);
      this.ctx.scene.remove(v.group);
      this.ctx.scene.add(group);
      v.group = group;
    }
  }
  /** The opening story (v0.62): the first truck drives from the city to the farm, whatever the simulation says. */
  private ride: { t: number; dur: number } | null = null;
  startRide(seconds: number) {
    this.ride = { t: 0, dur: seconds };
    const first = this.trucks.values().next().value;
    if (first) first.legs = new LegQueue();
  }
  /** Ends the ride; the truck is back where the simulation has it. */
  stopRide() {
    if (!this.ride) return;
    this.ride = null;
    const first = this.trucks.values().next().value;
    if (first) first.legs = new LegQueue();
  }
  /** Share of the ride driven, or null when there is none. */
  get rideShare(): number | null { return this.ride ? Math.min(1, this.ride.t / this.ride.dur) : null; }

  /** Where one of the trucks is now. */
  anyTruck(): THREE.Vector3 | undefined { return this.trucks.values().next().value?.group.position; }
  private paint: number | undefined;
  private make(model: number, slot: number) { return makeTruck(model, this.paint ?? (model === 0 ? TRUCK_PAINT[slot % TRUCK_PAINT.length] : undefined)); }

  clear() {
    for (const v of this.trucks.values()) this.ctx.scene.remove(v.group);
    this.trucks.clear();
    this.bays.silo.clear();
    this.bays.warehouse.clear();
  }

  /** `crossingClosed`: 0..1 barrier state from the rail view. */
  update(f: FrameInfo, crossingClosed: number) {
    const s = this.ctx.game.state;
    const alive = new Set<number>();
    if (this.ride) this.ride.t += Math.min(f.dt, 0.1);
    this.assignBays();
    s.fleet.forEach((veh, slot) => {
      alive.add(veh.id);
      let view = this.trucks.get(veh.id);
      const model = [0, 1, 3, 4][veh.cls] ?? 0;
      if (!view || view.model !== model) {
        if (view) this.ctx.scene.remove(view.group);
        const group = this.make(model, slot);
        this.ctx.scene.add(group);
        view = { group, model, odo: 0, dust: 0, legs: new LegQueue(), kind: '', backing: false, held: 0, lastBay: view?.lastBay ?? 0, yaw: Math.PI, speed: 0, accel: 0, roll: 0, pitch: 0 };
        this.trucks.set(veh.id, view);
      }
      this.updateTruck(veh, slot, view, f, crossingClosed);
    });
    for (const [id, v] of this.trucks) if (!alive.has(id)) { this.ctx.scene.remove(v.group); this.trucks.delete(id); }
  }

  /** Keeps each truck heading for or standing on a ramp on its own bay. */
  private assignBays() {
    const s = this.ctx.game.state;
    for (const dock of ['silo', 'warehouse'] as DockId[]) {
      const map = this.bays[dock];
      const n = dockCount(s, dock);
      const users = s.fleet.filter((v) => (v.phase === 'toDock' || v.phase === 'queue' || v.phase === 'loading') && v.stops[v.stop] === dock);
      for (const id of [...map.keys()]) if (!users.some((v) => v.id === id)) map.delete(id);
      // trucks on a ramp hold it; anyone else on that bay moves to a free one when there is one
      const held = new Set<number>();
      for (const v of users) if (v.phase === 'loading') {
        let b = map.get(v.id);
        if (b === undefined || b >= n || held.has(b)) { b = [0, 1, 2].find((k) => k < n && !held.has(k)) ?? 0; map.set(v.id, b); }
        held.add(b);
      }
      const taken = new Set(held);
      const waiting = users.filter((v) => v.phase !== 'loading').sort((x, y) => (x.phase === 'queue' ? 0 : 1) - (y.phase === 'queue' ? 0 : 1) || y.t - x.t);
      for (const v of waiting) {
        let b = map.get(v.id);
        if (b === undefined || b >= n || taken.has(b)) {
          const free = [0, 1, 2].find((k) => k < n && !taken.has(k));
          b = free ?? (b !== undefined && b < n ? b : 0);
        }
        map.set(v.id, b);
        taken.add(b);
      }
    }
  }

  private path(key: string, make: () => Leg): LegPath {
    let p = this.paths.get(key);
    if (!p) { p = new LegPath(make()); this.paths.set(key, p); }
    return p;
  }

  /** The leg a truck is on now, how far along the simulation says it is, and the cap from queues. */
  private target(v: VehicleState, slot: number, view: TruckView): { key: string; path: LegPath; s: number; u: number; dur: number; load: number; doors: number } | null {
    const s = this.ctx.game.state, T = TRUCK_TRIP;
    if (this.ride && slot === 0) {
      const u = Math.min(1, this.ride.t / this.ride.dur), path = this.path(`story|${view.model}`, () => storyLeg(TRUCK_LENGTHS[view.model]));
      return { key: 'story', path, s: path.sAt(u), u, dur: this.ride.dur, load: 0, doors: 0 };
    }
    const len = TRUCK_LENGTHS[view.model];
    const cap = Math.max(1, vehicleCapacity(s, v));
    const route = v.job ? 'market' : v.route;
    const loadNow = total(v.cargo) / cap;
    const dock = v.stops[v.stop];
    const arrivalDir = (d: DockId, from: 'depot' | DockId): P => (d === 'warehouse' && from === 'silo') || d === 'silo' ? [1, 0] : [-1, 0];
    switch (v.phase) {
      case 'idle': return null;
      case 'toDock':
      case 'queue': {
        const from = v.stop === 0 ? 'depot' : v.stops[v.stop - 1];
        const bay = this.bays[dock].get(v.id) ?? 0;
        const fromBay = view.lastBay;
        const key = `a|${from}|${dock}#${bay}|${fromBay}|${slot}|${view.model}`;
        const path = this.path(key, () => arriveLeg(from, dock, bay, len, slot, fromBay));
        const dur = legTime(s, v, from, dock);
        // stop short of the ramp while it is taken: one truck length per truck waiting ahead
        const waiting = s.fleet.filter((x) => x !== v && x.phase === 'queue' && x.stops[x.stop] === dock && (v.phase !== 'queue' || x.t > v.t)).length;
        const blocked = waiting > 0 || s.fleet.some((x) => x !== v && x.phase === 'loading' && x.stops[x.stop] === dock && this.bays[dock].get(x.id) === bay);
        let sT = v.phase === 'queue' ? path.L : path.sAt(v.t / Math.max(1e-6, dur));
        if (blocked) sT = Math.min(sT, path.L - QUEUE_GAP * (waiting + 1));
        return { key, path, s: Math.max(0, sT), u: v.phase === 'queue' ? 1 : v.t / Math.max(1e-6, dur), dur, load: loadNow, doors: 0 };
      }
      case 'loading': {
        const bay = this.bays[dock].get(v.id) ?? 0;
        view.lastBay = bay;
        const from = v.stop === 0 ? 'depot' : v.stops[v.stop - 1];
        if (v.sub === 2) {
          const key = `o|${dock}#${bay}|${view.model}`;
          const path = this.path(key, () => dockOutLeg(dock, bay, len));
          return { key, path, s: path.sAt(v.t / T.dockOut), u: v.t / T.dockOut, dur: T.dockOut, load: loadNow, doors: Math.max(0, 1 - v.t / 0.5) };
        }
        const dir = arrivalDir(dock, from);
        const key = `i|${dock}#${bay}|${dir[0]}|${view.model}`;
        const path = this.path(key, () => dockInLeg(dock, bay, len, dir));
        if (v.sub === 0) return { key, path, s: path.sAt(v.t / T.dockIn), u: v.t / T.dockIn, dur: T.dockIn, load: loadNow, doors: Math.max(0, (v.t - T.dockIn + 0.5) / 0.5) };
        return { key, path, s: path.L, u: 1, dur: T.dockIn, load: loadNow, doors: 1 };
      }
      case 'out':
      case 'unloading': {
        const from = v.stops[v.stops.length - 1] ?? 'depot';
        const bay = view.lastBay;
        const key = `d|${from}|${route}#${bay}|${slot}|${view.model}`;
        const path = this.path(key, () => destLeg(from, route, bay, len, slot));
        const dur = legTime(s, v, from, 'dest');
        if (v.phase === 'out') return { key, path, s: path.sAt(v.t / Math.max(1e-6, dur)), u: v.t / Math.max(1e-6, dur), dur, load: loadNow, doors: 0 };
        const k = Math.min(1, v.t / T.unloadSeconds);
        return { key, path, s: path.L, u: 1, dur, load: loadNow * (1 - k), doors: Math.min(1, k * 4, (1 - k) * 4) };
      }
      case 'back': {
        const key = `h|${route}#${slot}|${view.model}`;
        const path = this.path(key, () => homeLeg(route, slot, len));
        const dur = legTime(s, v, 'depot', 'home');
        return { key, path, s: path.sAt(v.t / Math.max(1e-6, dur)), u: v.t / Math.max(1e-6, dur), dur, load: 0, doors: 0 };
      }
    }
  }

  private ground(x: number, z: number): number {
    return roadGround(x, z);
  }

  /** Is another truck close ahead, driving the same way? */
  /** Reversing out of the garage: wait until no other truck is near on the street (but not for ever). */
  private streetBusy(self: TruckView, dt: number): boolean {
    const legs = self.legs;
    if (!/^[ad]\|depot/.test(legs.key) || legs.s > 0.5) return false;
    const g = self.group.position;
    for (const o of this.trucks.values()) {
      if (o === self || !o.legs.path) continue;
      if (Math.hypot(o.group.position.x - g.x, o.group.position.z - STREET_Z) < 8 && (o.legs.s > 0.5 || o.group.position.x < g.x) && self.held < 7) { self.held += dt; return true; }
    }
    self.held = 0;
    return false;
  }

  private blockedAhead(self: TruckView, x: number, z: number, yaw: number): boolean {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const o of this.trucks.values()) {
      if (o === self || !o.legs.path) continue; // parked trucks are not in the way
      const dx = o.group.position.x - x, dz = o.group.position.z - z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      // one reversing out of the garage has the street
      if (o.backing && ahead > 0.5 && ahead < FOLLOW_GAP && side < 2) return true;
      if (ahead > 0.5 && ahead < FOLLOW_GAP && side < 0.9 && Math.cos(o.yaw - yaw) > 0.5) return true;
    }
    return false;
  }

  private updateTruck(v: VehicleState, slot: number, view: TruckView, f: FrameInfo, crossingClosed: number) {
    const dt = f.dt;
    const truck = view.group;
    const prevX = truck.position.x, prevZ = truck.position.z;
    const tg = this.target(v, slot, view);
    const legs = view.legs, half = TRUCK_LENGTHS[view.model] / 2;
    legs.follow(tg, dt >= 0.5);
    const path = legs.path;
    let px: number, pz: number, yaw: number, rev = false, lane = 0;
    if (!path) {
      // parked nose-in in front of the garage
      const p = slotPoint(slot, TRUCK_LENGTHS[view.model]);
      px = p[0]; pz = p[1]; yaw = Math.PI;
      view.kind = ''; view.backing = false; view.held = 0;
      truck.userData.setLoad(0);
      truck.userData.setDoors(0);
    } else {
      let next = legs.next(dt);
      // level crossing: wait at the stop line while the barriers are down
      if (crossingClosed > 0.05) for (const sc of path.crossStops) if (legs.s <= sc + 1e-3 && next > sc) next = sc;
      // keep a gap to the truck ahead, stop for villagers, and give way at junctions
      if (next > legs.s && dt < 0.5) {
        const fr = path.frameAt(next, this.tmpT);
        const q = path.pointAt(next, this.tmpV);
        const fy = Math.atan2(fr.dir.x, fr.dir.z);
        if (fr.rev) { if (this.junctions?.walkerAhead(q.x, q.z, fy + Math.PI, half) || this.streetBusy(view, dt)) next = legs.s; }
        else if (this.blockedAhead(view, q.x, q.z, fy) || this.junctions?.walkerAhead(q.x - fr.dir.z * 0.55, q.z + fr.dir.x * 0.55, fy, half)) next = legs.s;
        else if (this.junctions) {
          const a = path.pointAt(legs.s, this.tmpA);
          if (!this.junctions.allow(`t${v.id}`, a.x, a.z, q.x, q.z, fy)) next = legs.s;
        }
      }
      const p = path.pointAt(next, this.tmpV);
      const fr = path.frameAt(next, this.tmpT);
      rev = fr.rev;
      yaw = Math.atan2(fr.dir.x, fr.dir.z);
      // keep to the right-hand lane on the open road, centred near stops and on ramps
      lane = rev ? 0 : 0.55 * Math.min(1, fr.fromEnd / 3);
      [px, pz] = legs.offset(p.x, p.z, -fr.dir.z * lane, fr.dir.x * lane, prevX, prevZ, dt);
      view.backing = rev && next > 0.5 && /^[ad]\|depot/.test(legs.key);
      view.kind = rev ? 'i' : tg && legs.live ? tg.key.charAt(0) : 'd';
      if (tg && legs.live) { truck.userData.setLoad(tg.load); truck.userData.setDoors(tg.doors); }
      else if (!rev) { truck.userData.setLoad(legs.load); truck.userData.setDoors(0); }
      legs.advance(next, dt);
    }
    const ground = this.ground(px, pz);
    const moved = Math.hypot(px - prevX, pz - prevZ);
    const go = moved > 1e-4 && moved < 5 ? 1 : 0;
    // body dynamics from the motion: lean out of bends, dip the nose when braking
    const speed = dt > 0 && go ? moved / dt : 0;
    const dyaw = Math.atan2(Math.sin(yaw - view.yaw), Math.cos(yaw - view.yaw));
    truck.userData.drive(go ? steerAngle(rev ? -dyaw : dyaw, moved, truck.userData.len * 0.6) : 0, !!path, f.time + v.id);
    const yawRate = dt > 0 ? dyaw / dt : 0;
    const k = Math.min(1, dt * 6);
    view.accel += ((dt > 0 ? (speed - view.speed) / dt : 0) - view.accel) * k;
    view.speed = speed;
    view.yaw = yaw;
    const rollT = Math.max(-0.07, Math.min(0.07, yawRate * speed * 0.012 * (rev ? -1 : 1)));
    const pitchT = Math.max(-0.045, Math.min(0.045, -view.accel * 0.012 * (rev ? -1 : 1)));
    view.roll += (rollT - view.roll) * Math.min(1, dt * 5);
    view.pitch += (pitchT - view.pitch) * Math.min(1, dt * 5);
    view.odo += moved;
    for (const w of truck.userData.wheels) w.rotation.x += (rev ? -moved : moved) / 0.32;
    // suspension: bumps keyed to distance travelled, rougher on dirt than on cobbles or asphalt
    const bx = TRUCK_ROUTE[TRUCK_BRIDGE[0]][0], bx2 = TRUCK_ROUTE[TRUCK_BRIDGE[1]][0];
    const onBridge = px > bx - 0.5 && px < bx2 + 0.5 && Math.abs(pz - 20.5) < 2.6;
    const style = f.stage >= 4 || onBridge || (px < -60 && px > -124) ? 0 : f.stage >= 2 ? 1 : 2;
    const rough = [0.012, 0.03, 0.06][style];
    const o = view.odo;
    const bump = (Math.sin(o * 2.9) * 0.6 + Math.sin(o * 7.3 + 1.3) * 0.4) * rough * go;
    truck.position.set(px, ground + bump, pz);
    if (path) this.junctions?.report(`t${v.id}`, px, pz, yaw, speed > 0.3, half);
    truck.rotation.set(0, 0, 0);
    truck.rotation.y = yaw;
    truck.rotateZ(view.roll + (Math.sin(o * 2.1 + 0.7) * 0.5 + Math.sin(o * 5.7) * 0.5) * rough * 0.6 * go);
    truck.rotateX(view.pitch + Math.sin(o * 3.4 + 2.1) * rough * 0.4 * go);
    // dust from the rear wheels on dirt (a little on cobbles), none when the road is wet
    // no dust while reversing or creeping about the loading yards
    const yard = rev || view.kind === 'i' || view.kind === 'o';
    const rate = yard ? 0 : [0, 0.35, 1][style] * (1 - f.rain) * this.ctx.dustRate;
    if (rate > 0 && speed > 0.8) {
      view.dust += speed * dt * rate * 0.9;
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      while (view.dust >= 1) {
        view.dust -= 1;
        for (const sideX of [-0.75, 0.75]) {
          this.tmpV.set(px - fx * 1.5 + fz * sideX, ground + 0.25, pz - fz * 1.5 - fx * sideX);
          this.ctx.effects.wheelDust(this.tmpV, fx, fz, Math.min(speed, 9), style === 2 ? 0xd6b98a : 0xd9cfb8, style === 2 ? 1 : 0.7);
        }
      }
    }
  }
}
