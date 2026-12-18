import type { BuildingDef } from '../types';
import { HOMESTEAD } from './homestead';
import { DAIRY } from './dairy';
import { FISH } from './fish';
import { FRUIT } from './fruit';
import { WOOL } from './wool';
import { VEGGIE } from './veggie';
import { SUGAR } from './sugar';
import { BREAKFAST } from './breakfast';
import { TRANSPORT } from './transport';

/**
 * Every building, in build/display order. Each chain lives in its own file;
 * to add a chain, create a file here and append its array below (order is
 * the unlock order shown to the player).
 */
export const BUILDINGS: BuildingDef[] = [
  ...HOMESTEAD,
  ...DAIRY,
  ...FISH,
  ...FRUIT,
  ...WOOL,
  ...VEGGIE,
  ...SUGAR,
  ...BREAKFAST,
  ...TRANSPORT,
];

export const BUILDING_MAP: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
