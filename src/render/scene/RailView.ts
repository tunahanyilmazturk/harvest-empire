import * as THREE from 'three';
import { BUILDING_MAP } from '../../data';
import { trainCapacity, trainTripTime } from '../../game/economy';
import { trainLoading } from '../../game/systems/rail';
import { platformTotal } from '../../game/systems/yard';
import { box } from '../geom';
import { PAL } from '../materials';
import { buildingTier } from '../../game/status';
import { makeCrossing, makeTrain, LOCO_LEN, type CrossingModel, type TrainModel } from '../models';
import { CROSSING, RAIL_X } from '../world/roads';
import { RAIL_END } from '../world/railway';
import { terrainHeight } from '../world/World';
import type { FrameInfo, SceneContext } from './context';

const STATION = BUILDING_MAP.rail_station.position;
/** Freight ramp north of the station (v0.27): centre offset from the station, length along the track. */
const RAMP_DZ = -11.2, RAMP_LEN = 7;
/** Pallets in a row along the ramp's back edge (z offsets from the ramp centre) and crates per pallet. */
const PALLET_Z = [-2.75, -1.65, -0.55, 0.55, 1.65, 2.75];
const PALLETS = PALLET_Z.length, STACK = 3;
const CRATE = [PAL.plank, PAL.woodLight, 0xc98d4a, PAL.plank];

/**
 * Freight train and level crossing (v0.14). Parked at the platform with its
 * nose just short of the crossing, the train pulls out north (+z) towards the
 * city and comes back from the south, as if round a loop. The barriers come
 * down while any part of it is near the crossing.
 */
export class RailView {
  private train?: TrainModel;
  private wagons = -1;
  private speed = 0;
  private front = 0;
  private crossing: CrossingModel;
  private platform?: THREE.Group;
  private crates: THREE.Mesh[] = [];
  private lifts: THREE.Group[] = [];
  private platformY = 0;
  /** 0..1, how far down the barriers are. Trucks read it to wait. */
  closed = 0;

  constructor(private ctx: SceneContext) {
    this.crossing = makeCrossing(1.3);
    this.crossing.group.position.set(CROSSING[0], Math.max(0, terrainHeight(CROSSING[0], CROSSING[1])), CROSSING[1]);
    ctx.scene.add(this.crossing.group);
  }

  /** The locomotive (for its tag), or null while the train is off the map. */
  worldPos(): THREE.Vector3 | null {
    return this.train?.group.visible ? this.train.group.position.clone().add(new THREE.Vector3(0, 4.6, -LOCO_LEN / 2)) : null;
  }

  reset() { this.wagons = -1; }

  /**
   * Crates on the platform (v0.27): pallets in a row beside the track, stacked
   * by how full the platform is. They go down as the forklifts load the train.
   */
  private buildPlatform(): THREE.Group {
    const g = new THREE.Group();
    const [sx, sz] = STATION;
    const rz = sz + RAMP_DZ;
    const ground = Math.max(0, terrainHeight(sx - 2.8, rz));
    const y = ground + 0.55;
    // the ramp: a raised stone deck beside the track, with a yellow edge and steps at the end
    const deck = box(3.6, 0.55, RAMP_LEN, PAL.stone, sx - 2.8, ground, rz);
    deck.castShadow = false;
    g.add(deck, box(0.35, 0.03, RAMP_LEN, PAL.yellow, sx - 4.42, y, rz));
    for (let k = 0; k < 3; k++) { const st = box(3.6, 0.18 * (k + 1), 0.35, PAL.stoneDark, sx - 2.8, ground, rz - RAMP_LEN / 2 - 1.05 + k * 0.35); st.castShadow = false; g.add(st); }
    for (const z of [-RAMP_LEN / 2 + 0.3, RAMP_LEN / 2 - 0.3]) g.add(box(0.12, 0.9, 0.12, PAL.woodDark, sx - 1.15, y, rz + z));
    g.add(box(0.06, 0.06, RAMP_LEN - 0.6, PAL.woodDark, sx - 1.15, y + 0.8, rz));
    for (let i = 0; i < PALLETS; i++) {
      const z = rz + PALLET_Z[i];
      g.add(box(0.85, 0.1, 0.85, PAL.wood, sx - 1.75, y, z));
      for (let k = 0; k < STACK; k++) {
        const c = box(0.72, 0.36, 0.72, CRATE[(i + k) % CRATE.length], sx - 1.75 + ((i + k) % 2 ? 0.03 : -0.03), y + 0.1 + k * 0.37, z);
        c.rotation.y = ((i * 3 + k) % 4 - 1.5) * 0.04;
        g.add(c);
        this.crates.push(c);
      }
    }
    // two forklifts that carry the crates across to the wagons
    for (let k = 0; k < 2; k++) {
      const fl = new THREE.Group();
      fl.add(box(0.6, 0.4, 0.9, PAL.yellow, 0, 0.1, 0), box(0.54, 0.52, 0.4, PAL.yellow, 0, 0.5, -0.2),
        box(0.07, 1.05, 0.07, PAL.black, -0.2, 0.1, 0.48), box(0.07, 1.05, 0.07, PAL.black, 0.2, 0.1, 0.48));
      const fork = new THREE.Group();
      fork.add(box(0.52, 0.04, 0.45, PAL.metalDark, 0, 0, 0));
      const crate = box(0.44, 0.36, 0.42, PAL.plank, 0, 0.04, 0);
      fork.add(crate);
      fork.position.set(0, 0.18, 0.7);
      fl.add(fork);
      fl.userData.crate = crate;
      fl.scale.setScalar(0.9);
      g.add(fl);
      this.lifts.push(fl);
    }
    this.platformY = y;
    this.ctx.scene.add(g);
    return g;
  }

  /** Forklifts: carry crates from the pallets to the ramp edge while the train loads, otherwise parked. */
  private updateLifts(time: number): void {
    const loading = this.ctx.game.state.train.phase === 'loading';
    const [sx, sz] = STATION;
    const rz = sz + RAMP_DZ;
    const y = this.platformY;
    this.lifts.forEach((fl, k) => {
      if (!loading) {
        fl.position.set(sx - 3.2, y, rz + (k ? 2.6 : -2.6));
        fl.rotation.y = k ? 0 : Math.PI;
        fl.userData.crate.visible = false;
        return;
      }
      const cyc = time * 0.45 + k * 0.5;
      const ph = cyc % 1; // 0..0.5 to the wagon, 0.5..1 back
      const slot = PALLET_Z[(Math.floor(cyc) * 2 + k * 3) % PALLETS];
      const go = ph < 0.5;
      const u = go ? ph * 2 : (1 - ph) * 2;
      const e = u * u * (3 - 2 * u);
      const hx = sx - 2.75, hz = rz + slot, tx = sx - 3.85, tz = rz + slot * 0.6;
      fl.position.set(hx + (tx - hx) * e, y, hz + (tz - hz) * e);
      fl.rotation.y = Math.atan2(tx - hx, tz - hz) + (go ? 0 : Math.PI);
      fl.userData.crate.visible = go;
    });
  }

  private updatePlatform(built: boolean, time: number): void {
    const s = this.ctx.game.state;
    if (!built) { if (this.platform) this.platform.visible = false; return; }
    this.platform ??= this.buildPlatform();
    this.platform.visible = true;
    const tr = s.train;
    const cap = Math.max(1, trainCapacity(s));
    let fill = platformTotal(s, 'rail_station') / cap;
    // what is being loaded still stands on the platform until the forklifts take it
    if (tr.phase === 'loading') fill += Object.values(tr.cargo).reduce((a, n) => a + n, 0) / cap * (1 - Math.min(1, tr.t / Math.max(0.1, trainLoading(s))));
    const n = Math.ceil(Math.min(1, fill) * this.crates.length - 0.01);
    // fill pallet by pallet, bottom crate first
    this.crates.forEach((c, i) => { const pallet = Math.floor(i / STACK), k = i % STACK; c.visible = k * PALLETS + pallet < n; });
    this.updateLifts(time);
  }

  update(f: FrameInfo) {
    const s = this.ctx.game.state;
    const dt = f.dt;
    const built = !!s.buildings.rail_station?.built;
    const wagons = built ? 3 + Math.min(3, buildingTier(s, 'rail_station')) : 0;
    if (wagons !== this.wagons) {
      if (this.train) this.ctx.scene.remove(this.train.group);
      this.train = built ? makeTrain(wagons) : undefined;
      if (this.train) this.ctx.scene.add(this.train.group);
      this.wagons = wagons;
    }
    const tr = s.train;
    let closed = 0;
    if (this.train) {
      const stop = CROSSING[1] - 3.6;
      const far = RAIL_END + this.train.length + 40;
      const trip = trainTripTime(s);
      let front = stop;
      if (tr.phase === 'out') { const u = Math.min(1, tr.t / (trip / 2)); front = stop + (far - stop) * u * u; }
      else if (tr.phase === 'back') { const u = Math.min(1, (tr.t - trip / 2) / (trip / 2)); front = stop - (far + stop) * (1 - u) * (1 - u); }
      const moved = front - this.front;
      this.front = front;
      this.speed = dt > 0 && Math.abs(moved) < 30 ? moved / dt : 0;
      const g = this.train.group;
      const tail = front - this.train.length;
      g.visible = tail < RAIL_END && front > -RAIL_END;
      g.position.set(RAIL_X, Math.max(0, terrainHeight(RAIL_X, front)), front);
      // wagons fill while the forklifts load them, ride full to the city and come back empty
      const aboard = Object.values(tr.cargo).reduce((a, n) => a + n, 0) / Math.max(1, trainCapacity(s));
      const load = tr.phase === 'out' ? aboard : tr.phase === 'loading' ? aboard * Math.min(1, tr.t / Math.max(0.1, trainLoading(s))) : 0;
      this.train.setLoad(Math.min(1, load));
      this.train.update(f.time, this.speed);
      const near = tail - 5 < CROSSING[1] && front + 16 > CROSSING[1];
      closed = (tr.phase === 'out' || tr.phase === 'back') && near ? 1 : 0;
    }
    this.updatePlatform(built, f.time);
    // barriers move over about a second and a half
    this.closed += Math.sign(closed - this.closed) * Math.min(Math.abs(closed - this.closed), dt / 1.5);
    this.crossing.update(f.time, this.closed);
  }
}
