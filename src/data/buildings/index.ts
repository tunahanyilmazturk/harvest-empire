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
import { REGIONAL, SIGNATURE } from './regional';

/**
 * Every building, in build/display order. Each chain lives in its own file;
 * to add a chain, create a file here and append its array below (order is
 * the unlock order shown to the player).
 */
export const BUILDINGS: BuildingDef[] = [
  ...HOMESTEAD,
  ...DAIRY,
  ...FISH,
  ...REGIONAL.slice(0, 2), // Nehir Ötesi Ovası
  ...FRUIT,
  ...WOOL,
  ...REGIONAL.slice(2, 4), // Çam Ormanı
  ...VEGGIE,
  ...SUGAR,
  ...REGIONAL.slice(4, 6), // Göl Kıyısı
  ...BREAKFAST,
  ...REGIONAL.slice(6, 8), // Yayla
  ...SIGNATURE, // stage 6 regions
  ...TRANSPORT,
];

export const BUILDING_MAP: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));
