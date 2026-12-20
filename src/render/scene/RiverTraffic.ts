import * as THREE from 'three';
import { BUILDING_MAP, COUNTRY_MAP } from '../../data';
import { shipCapacity, shipTripTime } from '../../game/economy';
import { buildingTier } from '../../game/status';
import { box, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { makeShip } from '../models';
import { shipLoading } from '../../game/systems/port';
import { BRIDGE_Z } from '../world/river';
import { riverX } from '../world/roads';
import type { FrameInfo, SceneContext } from './context';

/**
 * Everything that moves on the river: the export ship (v0.9) sailing from the
 * port downstream, and the drifting river crate event (v0.13). Also lists the
 * piles of waterside buildings so the water shader can draw foam round them.
 */
export class RiverTraffic {
  private ship?: ReturnType<typeof makeShip>;
  private shipTier = -1;
  private shipFlag = '';
  private shipCurve: THREE.CatmullRomCurve3;
  private crate = makeRiverCrate();
  private crateId = 0;

  constructor(private ctx: SceneContext) {
    this.crate.visible = false;
    ctx.scene.add(this.crate);
    // ship: from the port pier downstream (south) to the edge of the valley
    const pd = BUILDING_MAP.port;
    const pz = pd ? pd.position[1] : 37;
    const shipPts = [new THREE.Vector3(pd ? pd.position[0] + 10.7 : 34.7, 0, pz)];
    for (let z = pz + 8; z <= 118; z += 8) shipPts.push(new THREE.Vector3(riverX(z), 0, z));
    this.shipCurve = new THREE.CatmullRomCurve3(shipPts, false, 'centripetal');
    ctx.game.bus.on('crateClaimed', () => {
      const p = this.crate.position.clone();
      ctx.effects.coinBurst(p.clone().setY(0.6), 20);
      ctx.effects.sparkle(p.clone().setY(0.4), 26, 0x9fe3ff);
      ctx.effects.ring(p.clone().setY(-0.3), 1.6, 0xffffff);
    });
  }

  shipWorldPos(): THREE.Vector3 | null {
    return this.ship?.group.visible ? this.ship.group.position.clone().setY(4.2) : null;
  }

  /** Label anchor above the drifting river crate, or null when there is none. */
  crateWorldPos(): THREE.Vector3 | null {
    return this.crate.visible ? this.crate.position.clone().setY(2) : null;
  }

  reset() { this.shipTier = -1; }

  update(f: FrameInfo) {
    this.updateShip(f.time);
    this.updateCrate(f.time);
  }

  /** Piles of the built waterside buildings standing in the river, in world space (foam in the water shader). */
  waterside(): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = [];
    const s = this.ctx.game.state;
    const local: Record<string, [number, number, number][]> = {
      port: [[9.35, -0.95, 0.22], [9.35, 0.95, 0.22], [8.1, -0.95, 0.2], [8.1, 0.95, 0.2], [8.6, -2.6, 0.28]],
      fishing_pier: [[-1, 7.9, 0.2], [1, 7.9, 0.2], [-2.8, 7.3, 0.2], [2.8, 7.3, 0.2], [-1, 6.3, 0.18], [1, 6.3, 0.18]],
    };
    for (const [id, pts] of Object.entries(local)) {
      if (!s.buildings[id]?.built) continue;
      const d = BUILDING_MAP[id];
      const c = Math.cos(d.rotation), sn = Math.sin(d.rotation);
      for (const [lx, lz, r] of pts) {
        if (id === 'port' && lx === 8.6 && buildingTier(s, 'port') < 1) continue;
        out.push({ x: d.position[0] + lx * c + lz * sn, z: d.position[1] - lx * sn + lz * c, r });
      }
    }
    return out;
  }

  private updateShip(time: number) {
    const s = this.ctx.game.state;
    const built = !!s.buildings.port?.built;
    if (!built) { if (this.ship) this.ship.group.visible = false; return; }
    const tier = buildingTier(s, 'port');
    if (tier !== this.shipTier) {
      if (this.ship) this.ctx.scene.remove(this.ship.group);
      this.ship = makeShip(tier);
      this.ctx.scene.add(this.ship.group);
      this.shipTier = tier;
      this.shipFlag = '';
    }
    const ship = this.ship!;
    ship.group.visible = true;
    const sh = s.ship;
    const trip = shipTripTime(s);
    let u = 0;
    if (sh.phase === 'out') u = Math.min(1, sh.t / (trip / 2));
    else if (sh.phase === 'back') u = Math.max(0, 1 - (sh.t - trip / 2) / (trip / 2));
    const e = u * u * (3 - 2 * u);
    const p = this.shipCurve.getPoint(e);
    const ahead = this.shipCurve.getPoint(Math.min(1, e + 0.01));
    const dir = ahead.sub(p);
    if (sh.phase === 'back') dir.negate();
    ship.group.position.set(p.x, -0.45 + Math.sin(time * 1.3) * 0.06, p.z);
    if (dir.lengthSq() > 1e-8) ship.group.rotation.y = Math.atan2(dir.x, dir.z);
    else ship.group.rotation.y = 0;
    ship.group.rotation.z = Math.sin(time * 0.9) * 0.02;
    // containers fill while the crane loads (v0.28), sail out full and come back empty
    const cap = shipCapacity(s);
    const aboard = Math.min(1, Object.values(sh.cargo).reduce((a, n) => a + n, 0) / Math.max(1, cap));
    const load = sh.phase === 'out' ? aboard : sh.phase === 'loading' ? aboard * Math.min(1, sh.t / Math.max(0.1, shipLoading(s))) : 0;
    ship.setLoad(load);
    const flagKey = sh.country || 'tr';
    if (flagKey !== this.shipFlag) { ship.setFlag(COUNTRY_MAP[flagKey]?.colors ?? ['#E30A17', '#FFFFFF', '#E30A17']); this.shipFlag = flagKey; }
    ship.update(time, sh.phase === 'out' || sh.phase === 'back');
  }

  /** Path of a crate drifting downstream: enters south of the farm, leaves past the port. */
  private updateCrate(time: number) {
    const k = this.ctx.game.crateProgress();
    const id = this.ctx.game.state.river.crate?.id ?? 0;
    this.crate.visible = k !== null;
    if (k === null) return;
    if (id !== this.crateId) { this.crateId = id; this.crate.rotation.y = Math.random() * Math.PI; }
    const z = -24 + k * 52; // about 0.9 m/s past the farm, slow enough to tap on a phone
    // drift a little across the stream, but thread the middle arch of the bridge
    const x = riverX(z) + Math.sin(z * 0.13 + id) * 1.1 * THREE.MathUtils.smoothstep(Math.abs(z - BRIDGE_Z), 2, 9);
    this.crate.position.set(x, -0.42 + Math.sin(time * 1.8) * 0.06, z);
    this.crate.rotation.y += 0.004;
    this.crate.rotation.x = Math.sin(time * 1.3) * 0.08;
    this.crate.rotation.z = Math.cos(time * 1.1) * 0.08;
  }
}

/** A small floating crate with a rope and a bright buoy so it reads on the water from afar. */
function makeRiverCrate(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.9, 0.7, 0.9, PAL.woodLight, 0, -0.25, 0));
  for (const y of [-0.2, 0.35]) g.add(box(0.94, 0.1, 0.94, PAL.woodDark, 0, y, 0));
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) g.add(box(0.1, 0.72, 0.1, PAL.woodDark, x, -0.26, z));
  g.add(box(0.5, 0.08, 0.5, PAL.gold, 0, 0.45, 0), roundSphere(0.16, mat(PAL.red, { emissive: 0x401010 }), 0.55, 0.05, 0.4, 8));
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return g;
}
