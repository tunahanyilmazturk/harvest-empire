import * as THREE from 'three';
import { HOME_REGION, REGIONS, REGION_MAP, type RegionScenery } from '../../../data';
import { buildForest } from './forest';
import { buildHighland } from './highland';
import { buildLake } from './lake';
import { buildPlains } from './plains';
import type { SceneryBuild, SceneryContext } from './shared';
import { RegionVeil } from './veil';
import { buildWild } from './wild';

/**
 * Scenery builders by region type. A new region with a new look: add a
 * builder file next to these and register it here (and its data in
 * `src/data/regions.ts`).
 */
const BUILDERS: Partial<Record<RegionScenery, (ctx: SceneryContext) => SceneryBuild>> = {
  plains: buildPlains,
  forest: buildForest,
  lake: buildLake,
  highland: buildHighland,
};

interface RegionView { id: string; build: SceneryBuild; veil: RegionVeil }

/**
 * Everything beyond the home valley: each region's scenery and its fog
 * veil while it is not owned, plus the mountains round the map.
 */
export class RegionLayer {
  readonly group = new THREE.Group();
  private views: RegionView[] = [];
  private tint = new THREE.Color(0xffffff);

  constructor(quality: number, roadClearance: (x: number, z: number) => number) {
    const home = REGION_MAP[HOME_REGION];
    for (const region of REGIONS) {
      const builder = BUILDERS[region.scenery];
      if (!builder) continue;
      const ctx: SceneryContext = { region, quality, roadClearance };
      const build = builder(ctx);
      build.group.name = `region:${region.id}`;
      const veil = new RegionVeil(region, ctx, home);
      this.group.add(build.group, veil.group);
      this.views.push({ id: region.id, build, veil });
    }
    this.group.add(buildWild(quality));
  }

  /** Shows owned regions clear and the rest veiled; `animate` dissolves newly owned veils. */
  setOwned(owned: readonly string[], animate: boolean) {
    for (const v of this.views) {
      // scenery under a veil is not drawn at all (it costs frames and nobody sees it)
      const own = owned.includes(v.id);
      v.build.group.visible = own;
      if (own) v.veil.reveal(animate);
      else v.veil.restore();
    }
  }

  /** Cloud colour follows the weather and night, like the sky clouds. */
  setTint(c: THREE.Color) { this.tint.copy(c); }

  /** Height of a region's top cloud layer (for the label above the sign). */
  veilTop(id: string): number { return this.views.find((v) => v.id === id)?.veil.top ?? 10; }

  update(t: number, dt: number) {
    for (const v of this.views) {
      if (v.build.group.visible) v.build.update?.(t, dt);
      v.veil.update(dt, this.tint);
    }
  }
}
