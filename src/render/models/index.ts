import type { ModelFactory } from './types';
import { market } from './market';
import { bakery, farmhouse, mill, silo, truckDepot, warehouse, wheatField } from './farmCore';
import { cowBarn, creamery, juicer, orchard } from './farmExpansion';
import { cannery, greenhouse } from './farmVeggie';
import { beetField, patisserie, sugarMill } from './farmSugar';
import { sheepFarm, spinningMill, textile } from './farmWool';
import { apiary, breakfastHouse, oilPress, oliveGrove } from './farmBreakfast';
import { port } from './port';
import { fishingPier, smokehouse } from './farmFish';
import { railStation } from './rail';
import { chestnutConfectioner, chestnutGrove, duckFarm, noodleHouse, seedRoastery, sunflowerField, teaFactory, teaGarden } from './farmRegional';
import { iceCreamParlor, marbleWorkshop, mineralWaterPlant, pekmezHouse, potteryWorkshop, riceMill, saltWorks, troutFarm } from './farmSignature';

/**
 * Registry: building data refers to models by key (BuildingDef.model).
 * Adding a new production chain = new data entry + new factory here.
 */
export const MODEL_FACTORIES: Record<string, ModelFactory> = {
  farmhouse, wheatField, silo, mill, bakery, warehouse, truckDepot, market, cowBarn, creamery, orchard, juicer, greenhouse, cannery, port, beetField, sugarMill, patisserie, sheepFarm, spinningMill, textile,
  apiary, oliveGrove, oilPress, breakfastHouse, fishingPier, smokehouse, railStation,
  // v0.17 regional chains
  sunflowerField, seedRoastery, chestnutGrove, chestnutConfectioner, duckFarm, noodleHouse, teaGarden, teaFactory,
  pekmezHouse, potteryWorkshop, troutFarm, iceCreamParlor, saltWorks, riceMill, marbleWorkshop, mineralWaterPlant,
};

export { constructionSite } from './farmExpansion';
export { makeVillager, poseIdle, poseTalk, poseWalk, poseWave, type VillagerStyle } from './characters';
export { walkPhase } from './motion';
export { crate, makeTruck, makeCart, makeForklift, TRUCK_LENGTHS } from './vehicles';
export { makeShip } from './port';
export { makeTrain, makeCrossing, LOCO_LEN, type TrainModel, type CrossingModel } from './rail';
export type { BuildingModel, ViewInfo, ModelFactory } from './types';
