import * as THREE from 'three';
import { trainCapacity, trainTripTime } from '../../game/economy';
import { buildingTier } from '../../game/status';
import { makeCrossing, makeTrain, LOCO_LEN, type CrossingModel, type TrainModel } from '../models';
import { CROSSING, RAIL_X } from '../world/roads';
import { RAIL_END } from '../world/railway';
import { terrainHeight } from '../world/World';
import type { FrameInfo, SceneContext } from './context';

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
      const load = tr.phase === 'out' ? Object.values(tr.cargo).reduce((a, n) => a + n, 0) / Math.max(1, trainCapacity(s))
        : tr.phase === 'idle' ? Object.keys(s.inventory).reduce((a, k) => a + (s.sell[k] === 'rail' ? s.inventory[k] : 0), 0) / Math.max(1, trainCapacity(s)) : 0;
      this.train.setLoad(Math.min(1, load));
      this.train.update(f.time, this.speed);
      const near = tail - 5 < CROSSING[1] && front + 16 > CROSSING[1];
      closed = tr.phase !== 'idle' && near ? 1 : 0;
    }
    // barriers move over about a second and a half
    this.closed += Math.sign(closed - this.closed) * Math.min(Math.abs(closed - this.closed), dt / 1.5);
    this.crossing.update(f.time, this.closed);
  }
}
