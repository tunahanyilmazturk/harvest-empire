import * as THREE from 'three';
import { vehicleTripTime } from '../../game/economy';
import type { VehicleState } from '../../game/state';
import { PAL } from '../materials';
import { makeTruck } from '../models';
import { CITY_ROUTE, CROSSING, ROAD_TUNNEL_X, TRUCK_BRIDGE, TRUCK_ROUTE } from '../world/roads';
import { bridgeDeckY } from '../world/river';
import { terrainHeight } from '../world/World';
import type { FrameInfo, SceneContext } from './context';

/** Cab colours of the pickups, so a fleet of them is easy to tell apart. */
const TRUCK_PAINT = [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen, PAL.yellow];

interface TruckView {
  group: ReturnType<typeof makeTruck>;
  model: number;
  odo: number;
  dust: number;
  /** Shown position along the path (may lag the simulation at the level crossing). */
  e?: number;
}

/**
 * The truck fleet (v0.14): one model per vehicle, driven along the market or
 * city route from its parking slot, with suspension, dust and a wait at the
 * level crossing while the barriers are down.
 */
export class FleetView {
  private trucks = new Map<number, TruckView>();
  /** Cached paths: `${slot}|${route}` → curve from that parking slot along the route. */
  private curves = new Map<string, THREE.CatmullRomCurve3>();
  private tmpV = new THREE.Vector3();

  constructor(private ctx: SceneContext) {}

  /** Where a truck is (for its cargo tag), or null when it has no view yet. */
  worldPos(id: number): THREE.Vector3 | null {
    const v = this.trucks.get(id);
    return v ? v.group.position.clone().setY(3.2) : null;
  }

  clear() {
    for (const v of this.trucks.values()) this.ctx.scene.remove(v.group);
    this.trucks.clear();
  }

  /** `crossingClosed`: 0..1 barrier state from the rail view. */
  update(f: FrameInfo, crossingClosed: number) {
    const s = this.ctx.game.state;
    const alive = new Set<number>();
    s.fleet.forEach((veh, slot) => {
      alive.add(veh.id);
      let view = this.trucks.get(veh.id);
      const model = [0, 1, 3, 4][veh.cls] ?? 0;
      if (!view || view.model !== model) {
        if (view) this.ctx.scene.remove(view.group);
        const group = makeTruck(model, model === 0 ? TRUCK_PAINT[slot % TRUCK_PAINT.length] : undefined);
        group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
        this.ctx.scene.add(group);
        view = { group, model, odo: view?.odo ?? 0, dust: 0, e: view?.e };
        this.trucks.set(veh.id, view);
      }
      this.updateTruck(veh, slot, view, f, crossingClosed);
    });
    for (const [id, v] of this.trucks) if (!alive.has(id)) { this.ctx.scene.remove(v.group); this.trucks.delete(id); }
  }

  /** Path from a parking slot in the depot yard along a route (market or city). */
  private curve(slot: number, route: 'market' | 'city'): THREE.CatmullRomCurve3 {
    const key = `${slot}|${route}`;
    let c = this.curves.get(key);
    if (!c) {
      const pts = route === 'city' ? CITY_ROUTE : TRUCK_ROUTE;
      // slots side by side in front of the garage, across the drive
      const off = [0, -2.1, 2.1, -4.0, 4.0][slot] ?? 0;
      const first: [number, number] = [pts[0][0] + off * 0.98, pts[0][1] - off * 0.2 + Math.abs(off) * 0.12];
      c = new THREE.CatmullRomCurve3([first, ...pts.slice(1)].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      // positions are looked up by distance (getPointAt), so a long segment such as the bridge is not crossed faster
      c.arcLengthDivisions = Math.ceil(c.getLength() * 25);
      c.updateArcLengths();
      this.curves.set(key, c);
    }
    return c;
  }

  /** Curve parameters of the stop lines on either side of the level crossing. */
  private crossingStops(curve: THREE.CatmullRomCurve3): [number, number] {
    const c = curve as THREE.CatmullRomCurve3 & { stops?: [number, number] };
    if (!c.stops) {
      let out = 0, back = 1;
      for (let i = 0; i <= 2000; i++) {
        const k = i / 2000, p = curve.getPointAt(k);
        if (Math.abs(p.z - CROSSING[1]) > 3) continue;
        if (p.x > CROSSING[0] + 4.6) out = k; // last point before the farm-side stop line
        if (p.x < CROSSING[0] - 4.6 && back === 1) back = k; // first point past the hill-side stop line
      }
      c.stops = [out, back];
    }
    return c.stops;
  }

  private updateTruck(t: VehicleState, slot: number, view: TruckView, f: FrameInfo, crossingClosed: number) {
    const s = this.ctx.game.state;
    const dt = f.dt;
    const route = t.job ? 'market' : t.route;
    const curve = this.curve(slot, route);
    const trip = vehicleTripTime(s, t);
    let u = 0; // 0 = depot, 1 = market / edge of the map
    if (t.phase === 'out') u = Math.min(1, t.t / (trip / 2));
    else if (t.phase === 'back') u = Math.max(0, 1 - (t.t - trip / 2) / (trip / 2));
    // ease at both ends
    let e = u * u * (3 - 2 * u);
    // city trucks wait at the level crossing while the barriers are down, then catch up
    if (route === 'city' && t.phase !== 'idle') {
      const [sOut, sIn] = this.crossingStops(curve);
      const prev = view.e ?? e;
      const blocked = crossingClosed > 0.05;
      let target = e;
      if (blocked && t.phase === 'out' && prev <= sOut + 1e-4 && e > sOut) target = sOut;
      if (blocked && t.phase === 'back' && prev >= sIn - 1e-4 && e < sIn) target = sIn;
      const lag = target - prev;
      const step = Math.max(Math.abs(lag) * Math.min(1, dt * 1.5), dt * 0.012);
      e = Math.abs(lag) <= step ? target : prev + Math.sign(lag) * step;
    }
    view.e = e;
    const p = curve.getPointAt(e);
    const tan = curve.getTangentAt(e);
    const dir = t.phase === 'back' ? tan.clone().negate() : tan;
    const truck = view.group;
    // keep to the right-hand lane so trucks pass each other instead of overlapping
    const lane = t.phase === 'idle' ? 0 : 0.55 * Math.min(1, e * 12, (1 - e) * 12);
    p.x += -dir.z * lane; p.z += dir.x * lane;
    const prevX = truck.position.x, prevZ = truck.position.z;
    // bridge deck height, otherwise follow the (levelled) ground
    const bridgeX = TRUCK_ROUTE[TRUCK_BRIDGE[0]][0], bridgeX2 = TRUCK_ROUTE[TRUCK_BRIDGE[1]][0];
    const onBridge = route === 'market' && p.x > bridgeX - 0.5 && p.x < bridgeX2 + 0.5;
    const inTunnel = route === 'city' && p.x < ROAD_TUNNEL_X + 0.6;
    const ground = onBridge ? Math.max(bridgeDeckY(p.x), Math.max(0, terrainHeight(p.x, p.z)) + 0.05)
      : inTunnel ? Math.max(0, terrainHeight(ROAD_TUNNEL_X + 0.6, p.z)) + 0.05 : Math.max(0, terrainHeight(p.x, p.z)) + 0.05;
    if (dir.lengthSq() > 1e-6 && t.phase !== 'idle') truck.rotation.y = Math.atan2(dir.x, dir.z);
    else if (t.phase === 'idle') { const q = curve.getPointAt(0.02); truck.rotation.y = Math.atan2(q.x - p.x, q.z - p.z); }
    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    view.odo += moved;
    for (const w of truck.userData.wheels) w.rotation.x += moved / 0.32;
    truck.userData.cargo.visible = t.phase === 'out';
    // suspension: bumps keyed to distance travelled, rougher on dirt than on cobbles or asphalt
    const style = f.stage >= 4 || onBridge ? 0 : f.stage >= 2 ? 1 : 2;
    const rough = [0.012, 0.03, 0.06][style];
    const o = view.odo;
    const go = moved > 1e-4 && moved < 5 ? 1 : 0;
    const bump = (Math.sin(o * 2.9) * 0.6 + Math.sin(o * 7.3 + 1.3) * 0.4) * rough * go;
    truck.position.set(p.x, ground + bump, p.z);
    truck.rotation.z = (Math.sin(o * 2.1 + 0.7) * 0.5 + Math.sin(o * 5.7) * 0.5) * rough * 0.6 * go;
    truck.rotation.x = Math.sin(o * 3.4 + 2.1) * rough * 0.4 * go;
    // dust from the rear wheels on dirt (a little on cobbles), none when the road is wet
    const speed = dt > 0 && go ? moved / dt : 0;
    const rate = [0, 0.35, 1][style] * (1 - f.rain) * this.ctx.dustRate;
    if (rate > 0 && speed > 0.8) {
      view.dust += speed * dt * rate * 1.6;
      const fx = Math.sin(truck.rotation.y), fz = Math.cos(truck.rotation.y);
      while (view.dust >= 1) {
        view.dust -= 1;
        for (const sideX of [-0.75, 0.75]) {
          // rear axle, just behind the truck
          this.tmpV.set(p.x - fx * 1.5 + fz * sideX, ground + 0.25, p.z - fz * 1.5 - fx * sideX);
          this.ctx.effects.wheelDust(this.tmpV, fx, fz, speed, style === 2 ? 0xd6b98a : 0xd9cfb8, style === 2 ? 1 : 0.7);
        }
      }
    }
  }
}
