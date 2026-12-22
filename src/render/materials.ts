import * as THREE from 'three';
import { applySurface, type Surface } from './surface';

/** World palette – stylised, warm and saturated. Shared by all models. */
export const PAL = {
  grass: 0x7cc456, grassDark: 0x5ea83f, grassLight: 0x9bd66a,
  dirt: 0xb88a5a, dirtDark: 0x8e6640, soil: 0x7a5232, soilWet: 0x5e3d24,
  road: 0xd8b98a, asphalt: 0x8e8b83, stone: 0xb9b2a6, stoneDark: 0x8b857b,
  wood: 0xa0673a, woodDark: 0x6e4325, woodLight: 0xd29a5f, plank: 0xc98a4f,
  red: 0xd2483a, redDark: 0xa3342b, white: 0xf7f3ea, cream: 0xf3e3c3,
  roofBlue: 0x4f7fb8, roofGreen: 0x5d9b50, roofOrange: 0xe0803a, roofGray: 0x6b7480,
  yellow: 0xf5c23e, gold: 0xf2b630, orange: 0xf08a32,
  metal: 0xc6ccd2, metalDark: 0x7f8891, glass: 0x9fd8f0, black: 0x2a2a2e,
  leaf: 0x5aae46, leafDark: 0x3f8f39, leafLight: 0x8acb52, trunk: 0x7a4f2c,
  water: 0x3fb3d8, skin: 0xf2c49b, denim: 0x3e6ea8, cow: 0xfaf7f0, cowSpot: 0x2f2a28, pink: 0xf3a3a8,
  apple: 0xe03b2f, apple2: 0xf2c94c,
};

const cache = new Map<string, THREE.Material>();
const sharedMats = new Set<THREE.Material>();

/** What a colour is usually made of. Big wall-sized boxes ask for `wallSurface` instead. */
const MATERIAL_OF = new Map<number, Surface>([
  ...[PAL.wood, PAL.woodDark, PAL.woodLight, PAL.plank, PAL.trunk].map((c) => [c, 'wood'] as [number, Surface]),
  ...[PAL.roofBlue, PAL.roofGreen, PAL.roofOrange, PAL.roofGray].map((c) => [c, 'roof'] as [number, Surface]),
  ...[PAL.metal, PAL.metalDark].map((c) => [c, 'metal'] as [number, Surface]),
  ...[PAL.stone, PAL.stoneDark].map((c) => [c, 'stone'] as [number, Surface]),
  ...[PAL.grass, PAL.grassDark, PAL.grassLight].map((c) => [c, 'turf'] as [number, Surface]),
  ...[PAL.road, PAL.dirt, PAL.dirtDark, PAL.soil, PAL.soilWet].map((c) => [c, 'soil'] as [number, Surface]),
  [PAL.asphalt, 'concrete'], [PAL.glass, 'glass'], [PAL.cream, 'plaster'],
]);

/** Surface of a wall- or floor-sized box, by colour. */
export function wallSurface(color: number, flat: boolean): Surface {
  const s = MATERIAL_OF.get(color);
  if (color === PAL.glass) return 'curtain';
  if (flat) return s === 'stone' || color === PAL.cream || color === PAL.white ? 'paving' : s ?? 'plain';
  if (s === 'wood' || color === PAL.red || color === PAL.redDark) return 'boards';
  if (s === 'metal' || s === 'roof') return 'steel';
  if (s === 'stone' || s === 'concrete') return 'stone';
  if (s) return s;
  // light, greyish or brownish paint is plaster
  return ((color >> 8) & 255) > 170 ? 'plaster' : 'plain';
}

/** Shared Lambert material per colour (+flags). Keeps draw state small. */
export function mat(color: number, opts: { flat?: boolean; emissive?: number; transparent?: boolean; opacity?: number; side?: THREE.Side; surface?: Surface } = {}): THREE.MeshLambertMaterial {
  const surface: Surface = opts.surface ?? MATERIAL_OF.get(color) ?? 'plain';
  const key = `${color}|${opts.flat ? 1 : 0}|${opts.emissive ?? 0}|${opts.opacity ?? 1}|${opts.side ?? 0}|${surface}`;
  let m = cache.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) {
    m = new THREE.MeshLambertMaterial({
      color,
      flatShading: opts.flat ?? true,
      emissive: opts.emissive ?? 0x000000,
      transparent: opts.transparent ?? (opts.opacity !== undefined && opts.opacity < 1),
      opacity: opts.opacity ?? 1,
      side: opts.side ?? THREE.FrontSide,
    });
    applySurface(m, surface);
    cache.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

/** One smooth material for every baked figure and vehicle part; colours are in the vertices (v0.36). */
export function paintMaterial(skinned = false): THREE.MeshLambertMaterial {
  // skinned meshes get their own copy: sharing one would swap shader programs back and forth
  const key = skinned ? 'paint:skinned' : 'paint';
  let m = cache.get(key) as THREE.MeshLambertMaterial | undefined;
  if (!m) {
    m = new THREE.MeshLambertMaterial({ vertexColors: true });
    applySurface(m, 'plain');
    cache.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

/** Every cached material (used by the day/night system to light windows). */
export function cachedMaterials(): IterableIterator<THREE.Material> {
  return cache.values();
}

/** True for materials from the shared cache (never dispose those). */
export function isSharedMaterial(m: THREE.Material): boolean {
  return sharedMats.has(m) || m === HIT_MATERIAL;
}

export const HIT_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
