import * as THREE from 'three';
import { BUILDING_MAP } from '../../data';
import { shipCapacity } from '../../game/economy';
import { shipLoading } from '../../game/systems/port';
import { platformTotal } from '../../game/systems/yard';
import { box } from '../geom';
import { PAL } from '../materials';
import { terrainHeight } from '../world/World';
import type { SceneContext } from './context';

/** Pallets along the quay edge (port-local z, at local x = 3.4 between the gantry legs and the bollards). */
const PALLET_Z = [-1.4, -0.4, 0.6, 1.6];
const STACK = 3;
const CRATE = [PAL.plank, 0x3f7fb8, PAL.woodLight, 0xd2483a];

/**
 * The port quay (v0.28): crates the yard trucks unload wait in stacks along
 * the quay edge, by how full the quay is, and go down as the crane loads them.
 */
export class QuayView {
  private group?: THREE.Group;
  private crates: THREE.Mesh[] = [];

  constructor(private ctx: SceneContext) {}

  private build(): THREE.Group {
    const g = new THREE.Group();
    const [px, pz] = BUILDING_MAP.port.position;
    const y = Math.max(0, terrainHeight(px, pz)) + 0.25;
    PALLET_Z.forEach((lz, i) => {
      g.add(box(0.85, 0.1, 0.85, PAL.wood, px + 3.4, y, pz + lz));
      for (let k = 0; k < STACK; k++) {
        const c = box(0.72, 0.36, 0.72, CRATE[(i + k) % CRATE.length], px + 3.4 + ((i + k) % 2 ? 0.03 : -0.03), y + 0.1 + k * 0.37, pz + lz);
        c.rotation.y = ((i * 3 + k) % 4 - 1.5) * 0.04;
        g.add(c);
        this.crates.push(c);
      }
    });
    this.ctx.scene.add(g);
    return g;
  }

  update(): void {
    const s = this.ctx.game.state;
    if (!s.buildings.port?.built) { if (this.group) this.group.visible = false; return; }
    this.group ??= this.build();
    this.group.visible = true;
    const sh = s.ship;
    const cap = Math.max(1, shipCapacity(s));
    let fill = platformTotal(s, 'port') / cap;
    // what the crane is loading still stands on the quay until it is lifted aboard
    if (sh.phase === 'loading') fill += Object.values(sh.cargo).reduce((a, n) => a + n, 0) / cap * (1 - Math.min(1, sh.t / Math.max(0.1, shipLoading(s))));
    const n = Math.ceil(Math.min(1, fill) * this.crates.length - 0.01);
    const P = PALLET_Z.length;
    this.crates.forEach((c, i) => { const pallet = Math.floor(i / STACK), k = i % STACK; c.visible = k * P + pallet < n; });
  }
}
