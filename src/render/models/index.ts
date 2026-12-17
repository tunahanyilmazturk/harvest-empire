import type { ModelFactory } from './types';
import { bakery, farmhouse, market, mill, silo, truckDepot, warehouse, wheatField } from './farmCore';
import { cowBarn, creamery, juicer, orchard } from './farmExpansion';
import { cannery, greenhouse } from './farmVeggie';

/**
 * Registry: building data refers to models by key (BuildingDef.model).
 * Adding a new production chain = new data entry + new factory here.
 */
export const MODEL_FACTORIES: Record<string, ModelFactory> = {
  farmhouse, wheatField, silo, mill, bakery, warehouse, truckDepot, market, cowBarn, creamery, orchard, juicer, greenhouse, cannery,
};

export { constructionSite } from './farmExpansion';
export { makeTruck, makeWorker, makeCow } from './characters';
export type { BuildingModel, BuildingStatus, ViewInfo, ModelFactory } from './types';
