import * as THREE from 'three';
import { CITY_REGION, HOME_REGION, REGIONS, REGION_MAP, isCore, type RegionScenery } from '../../../data';
import { BAY, terrainHeight } from '../terrain';
import { buildCanyon } from './canyon';
import { buildCity, inYard } from './city';
import { buildCoast } from './coast';
import { buildFalls } from './falls';
import { buildForest } from './forest';
import { buildHighland } from './highland';
import { buildLake } from './lake';
import { buildPaddy } from './paddy';
import { buildPeak } from './peak';
import { buildPlains } from './plains';
import { buildQuarry } from './quarry';
import { roadLamps, type SceneryBuild, type SceneryContext } from './shared';
import { RegionVeil } from './veil';
import { mergeParts, probeDynamic } from '../../models/mergeStatic';
import { buildSprings } from './springs';
import { buildVineyard } from './vineyard';
import { WATER_TONES, stillWater } from '../../water';
import { BAY_OBSTACLES } from './coast';
import { buildLavender } from './lavender';
import { buildBalloons } from './balloons';
import { buildRuins } from './ruins';
import { buildMarsh } from './marsh';
import { buildCastle } from './castle';
import { buildWind } from './wind';
import { buildGlacier } from './glacier';
import { buildVolcano } from './volcano';
import { buildIsles } from './isles';
import { buildDesert } from './desert';
import { buildSequoia } from './sequoia';
import { buildObservatory } from './observatory';
import { buildWild } from './wild';

/**
 * Scenery builders by region type. A new region with a new look: add a
 * builder file next to these and register it here (and its data in
 * `src/data/regions.ts`).
 */
const BUILDERS: Partial<Record<RegionScenery, (ctx: SceneryContext) => SceneryBuild>> = {
  city: buildCity,
  plains: buildPlains,
  forest: buildForest,
  lake: buildLake,
  highland: buildHighland,
  vineyard: buildVineyard,
  canyon: buildCanyon,
  falls: buildFalls,
  peak: buildPeak,
  coast: buildCoast,
  paddy: buildPaddy,
  quarry: buildQuarry,
  springs: buildSprings,
  lavender: buildLavender,
  balloons: buildBalloons,
  ruins: buildRuins,
  marsh: buildMarsh,
  castle: buildCastle,
  wind: buildWind,
  glacier: buildGlacier,
  volcano: buildVolcano,
  isles: buildIsles,
  desert: buildDesert,
  sequoia: buildSequoia,
  observatory: buildObservatory,
};

interface RegionView { id: string; build: SceneryBuild | null; make: () => SceneryBuild; veil: RegionVeil }

/**
 * Everything beyond the home valley: each region's scenery and its fog
 * veil while it is not owned, plus the mountains round the map.
 */
export class RegionLayer {
  readonly group = new THREE.Group();
  private views: RegionView[] = [];
  private tint = new THREE.Color(0xffffff);
  private owned: readonly string[] = [];
  private visiting: string | null = null;

  constructor(quality: number, roadClearance: (x: number, z: number) => number) {
    for (const region of REGIONS) {
      const builder = BUILDERS[region.scenery];
      if (!builder) continue;
      const ctx: SceneryContext = { region, quality, roadClearance };
      const make = () => {
        const build = builder(ctx);
        build.group.add(region.id === CITY_REGION ? roadLamps(ctx, 13, inYard) : roadLamps(ctx));
        build.group.name = `region:${region.id}`;
        // fold the static props into one mesh per material; whatever update() animates stays separate
        const update = build.update?.bind(build);
        mergeParts(build.group, probeDynamic(build.group, update ? Array.from({ length: 12 }, (_, i) => () => update(i * 2.3, 0.4)) : []));
        this.group.add(build.group);
        return build;
      };
      const gates = (region.requires ?? [HOME_REGION, CITY_REGION]).map((id) => REGION_MAP[id]);
      const veil = new RegionVeil(region, ctx, gates);
      this.group.add(veil.group);
      // the coast shares its moored boats with the bay's water, which is always drawn
      this.views.push({ id: region.id, build: region.scenery === 'coast' ? make() : null, make, veil });
    }
    this.group.add(buildWild(quality));
    // the bay reaches past Mavi Körfez into the wild band, so its sea is always drawn
    this.group.add(stillWater(BAY, -0.45, { tones: WATER_TONES.sea, deep: 17, heightAt: terrainHeight, waves: true, obstacles: BAY_OBSTACLES, segments: 128 }));
  }

  /** Shows owned regions clear and the rest veiled; `animate` dissolves newly owned veils. */
  setOwned(owned: readonly string[], animate: boolean) {
    this.owned = owned;
    this.visiting = null;
    for (const v of this.views) this.show(v, isCore(v.id) || owned.includes(v.id), isCore(v.id) ? false : animate);
  }

  /** Lifts the veil of one more region while it is being looked at (null: put it back). */
  visit(id: string | null) {
    if (id === this.visiting) return;
    const old = this.visiting;
    this.visiting = id;
    for (const v of this.views) if (v.id === id || v.id === old) this.show(v, v.id === id || isCore(v.id) || this.owned.includes(v.id), true);
  }

  /** Scenery is built when it is first seen: most of the map is still under its veil at the start. */
  private show(v: RegionView, open: boolean, animate: boolean) {
    if (open) v.build ??= v.make();
    if (v.build) v.build.group.visible = open;
    if (open) v.veil.reveal(animate);
    else v.veil.restore();
  }

  /** Cloud colour follows the weather and night, like the sky clouds. */
  setTint(c: THREE.Color) { this.tint.copy(c); }

  /** Height of a region's top cloud layer (for the label above the sign). */
  veilTop(id: string): number { return this.views.find((v) => v.id === id)?.veil.top ?? 10; }

  update(t: number, dt: number) {
    for (const v of this.views) {
      if (v.build?.group.visible) v.build.update?.(t, dt);
      v.veil.update(dt, this.tint);
    }
  }
}
