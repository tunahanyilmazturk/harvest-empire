import * as THREE from 'three';
import { CITY, CITY_MAP, type CityDef, type CityEventKind, type CityId } from '../../data';
import { cityLevel, cityTier } from '../../game/city';
import { crewSeconds, stationOf } from '../../game/systems/city';
import { contactShadows } from '../contact';
import { HIT_MATERIAL } from '../materials';
import { cityModel, cityPlot, crewVehicle, type CrewVehicle } from '../models/city';
import { mergeStatic } from '../models/mergeStatic';
import { settleOnLot } from '../models/settle';
import type { BuildingModel, ViewInfo } from '../models';
import { solidParts } from '../world/lotDecor';
import { LOT_Y } from '../world/lots';
import { routeBetween } from '../world/roadGraph';
import { siren } from '../world/regions/city';
import type { World } from '../world/World';
import { roadGround } from './FleetView';
import { LegPath } from './truckMotion';
import type { JunctionControl } from './junctionControl';
import type { FrameInfo, SceneContext } from './context';

interface View { def: CityDef; root: THREE.Group; hit: THREE.Mesh; model?: BuildingModel; plot?: THREE.Group; key: string; bounce: number }

/** Merging looks at what the models animate; the town's need nothing but the time. */
const IDLE: ViewInfo = { status: 'idle', progress: 0, level: 1, tier: 1, worker: false, manager: false, stage: 1, fill: 0 };
/** Right-hand lane, a little nearer the middle than the other traffic. */
const LANE = 0.4;

/** Çınarkent's civic buildings (v0.59), the emergency going on and the crew that drives there and back. */
export class CityView {
  private views = new Map<CityId, View>();
  private crew: { kind: CityEventKind; at: string; car: CrewVehicle; out: LegPath; back: LegPath; s: number; home: boolean; yaw: number } | null = null;
  private tmp = new THREE.Vector3();
  private puff = 0;

  constructor(private ctx: SceneContext, private world: World, private junctions: JunctionControl, private merge: boolean, private dispose: (o: THREE.Object3D) => void) {
    for (const def of CITY) {
      const root = new THREE.Group(), [x0, z0, x1, z1] = def.footprint;
      root.position.set(def.position[0], 0, def.position[1]);
      const hit = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 5, z1 - z0).translate((x0 + x1) / 2, 2.5, (z0 + z1) / 2), HIT_MATERIAL);
      hit.userData.buildingId = def.id;
      root.add(hit);
      ctx.scene.add(root);
      this.views.set(def.id, { def, root, hit, key: '', bounce: 0 });
    }
  }

  get hits(): THREE.Mesh[] { return [...this.views.values()].map((v) => v.hit); }

  /** Buildings that stand, with their look (0–3) for the ground around them. */
  tiers(): [string, number][] {
    const s = this.ctx.game.state;
    return CITY.filter((c) => cityLevel(s, c.id) > 0).map((c) => [c.id, cityTier(cityLevel(s, c.id)) - 1]);
  }

  anchor(id: CityId): THREE.Vector3 {
    const { def, model } = this.views.get(id)!;
    return new THREE.Vector3(def.position[0], model ? model.anchorY : 1.6, def.position[1]);
  }

  /** Rebuilds what changed its look; true when anything did (the paving has to follow). */
  sync(): boolean {
    const s = this.ctx.game.state;
    let any = false;
    for (const [id, v] of this.views) {
      const level = cityLevel(s, id), tier = cityTier(level), key = !level ? 'plot' : id === 'city_homes' ? `l${level}` : `t${tier}`;
      if (key === v.key) continue;
      const fresh = v.key !== '' && level > 0;
      v.key = key; any = true;
      if (v.model) { v.root.remove(v.model.group); this.dispose(v.model.group); v.model = undefined; }
      if (v.plot) { v.root.remove(v.plot); this.dispose(v.plot); v.plot = undefined; }
      v.hit.scale.y = level ? 1 : 0.3;
      if (!level) { v.root.add((v.plot = cityPlot(id))); this.world.decor.set(id, 0, null); continue; }
      const m = (v.model = cityModel(id, tier, level));
      const lift = settleOnLot(m.group), solid = solidParts(m.group), blobs = contactShadows(m.group, LOT_Y + 0.03 - lift);
      if (this.merge) mergeStatic(m, tier, s.stage, solid);
      this.world.decor.set(id, tier - 1, solid);
      if (blobs) m.group.add(blobs);
      v.root.add(m.group);
      if (fresh) { v.bounce = 1; this.ctx.effects.dust(v.root.position.clone(), v.def.radius); this.ctx.effects.confetti(this.anchor(id)); }
    }
    return any;
  }

  /** Where the emergency vehicle is, or null. */
  crewPos(): THREE.Vector3 | null { return this.crew ? this.crew.car.group.position.clone() : null; }

  clear(): void {
    if (this.crew) { this.ctx.scene.remove(this.crew.car.group); this.dispose(this.crew.car.group); this.crew = null; }
  }

  update(f: FrameInfo, placeAt: (id: string) => THREE.Vector3): void {
    for (const v of this.views.values()) {
      v.model?.update?.(f.time, f.dt, IDLE);
      if (v.bounce > 0) {
        v.bounce = Math.max(0, v.bounce - f.dt * 1.8);
        const sq = Math.sin(v.bounce * Math.PI * 3) * 0.08 * v.bounce;
        v.root.scale.set(1 - sq, 1 + sq, 1 - sq);
      } else if (v.root.scale.x !== 1) v.root.scale.set(1, 1, 1);
    }
    this.trouble(f, placeAt);
    this.drive(f);
    siren.at = this.crew && !this.crew.home ? this.crew.car.group.position : null;
  }

  /** Smoke and sparks over a fire, water once the crew is there. */
  private trouble(f: FrameInfo, placeAt: (id: string) => THREE.Vector3): void {
    const e = this.ctx.game.state.city.event;
    if (!e || e.kind !== 'fire' || f.dt <= 0) return;
    this.puff += f.dt * (e.phase === 'work' ? 5 : 9) * this.ctx.dustRate;
    while (this.puff >= 1) {
      this.puff--;
      const p = placeAt(e.at);
      p.x += (Math.random() - 0.5) * 2.4; p.z += 0.8 + (Math.random() - 0.5); p.y *= 0.75;
      if (e.phase === 'work' && Math.random() < 0.6) this.ctx.effects.grains(p, 0x9fdcf5, 3);
      else { this.ctx.effects.smoke(p); if (Math.random() < 0.5) this.ctx.effects.grains(p, 0xff8a2a, 2); }
    }
  }

  private drive(f: FrameInfo): void {
    const e = this.ctx.game.state.city.event;
    if (e && e.phase !== 'wait' && (!this.crew || this.crew.home || this.crew.kind !== e.kind || this.crew.at !== e.at)) {
      this.clear();
      const home = stationOf(e.kind), out = routeBetween(home, e.at), back = routeBetween(e.at, home);
      const car = crewVehicle(e.kind);
      this.ctx.scene.add(car.group);
      this.crew = { kind: e.kind, at: e.at, car, out: new LegPath([{ pts: out.pts, rev: false }]), back: new LegPath([{ pts: back.pts, rev: false }]), s: 0, home: false, yaw: 0 };
    }
    const c = this.crew;
    if (!c) return;
    const g = c.car.group, first = g.position.lengthSq() === 0;
    if (!c.home && (!e || e.kind !== c.kind || e.at !== c.at)) { c.home = true; c.s = 0; }
    let path = c.out;
    if (c.home) {
      path = c.back;
      c.s += f.dt / Math.max(1, crewSeconds(stationOf(c.kind), c.at) * 1.5);
      if (c.s >= 1) { this.clear(); return; }
    }
    const at = c.home ? path.sAt(c.s) : e!.phase === 'work' ? path.L : path.sAt(e!.t / crewSeconds(stationOf(c.kind), c.at));
    const p = path.pointAt(at, this.tmp), fr = path.frameAt(at, new THREE.Vector3());
    const x = p.x - fr.dir.z * LANE, z = p.z + fr.dir.x * LANE;
    const moved = first ? 0 : Math.hypot(x - g.position.x, z - g.position.z), yaw = Math.atan2(fr.dir.x, fr.dir.z);
    c.yaw = first ? yaw : c.yaw + Math.atan2(Math.sin(yaw - c.yaw), Math.cos(yaw - c.yaw)) * Math.min(1, f.dt * 9);
    g.position.set(x, roadGround(x, z), z);
    g.rotation.y = c.yaw;
    for (const w of c.car.wheels) w.rotation.x += moved / 0.3;
    c.car.siren(f.time, !c.home);
    this.junctions.report('crew', x, z, c.yaw, f.dt > 0 && moved / f.dt > 0.3);
  }

  static def(id: string): CityDef | undefined { return CITY_MAP[id as CityId]; }
}
