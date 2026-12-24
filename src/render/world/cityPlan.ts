import { CITY_GRID, type P } from './roads';

/** Plan of Çınarkent (v0.62, pure): what stands where besides the civic buildings, and where people walk. */

type Top = 'flat' | 'hip' | 'garden' | 'crown';
export interface Block { x: number; z: number; w: number; d: number; floors: number; wall?: number; top?: Top; shop?: boolean }

/** [x, z, width, depth, floors, roof] – positions checked against streets and civic plots by tests/run.ts. */
export const CITY_BLOCKS: Block[] = [
  // behind the north street: the skyline
  { x: -119, z: -51, w: 6.4, d: 6.4, floors: 9, top: 'crown', wall: 0xd9e2e4 }, { x: -110.5, z: -51, w: 7, d: 6, floors: 6, top: 'garden' }, { x: -102, z: -51, w: 6.6, d: 6, floors: 7 },
  { x: -84, z: -50.5, w: 6, d: 6, floors: 6 }, { x: -75.6, z: -50.5, w: 6.6, d: 6, floors: 5, top: 'garden' }, { x: -67, z: -49, w: 5.6, d: 6, floors: 3, top: 'hip' }, { x: -66, z: -39.5, w: 5, d: 6, floors: 3, top: 'hip' },
  // the west side
  { x: -119, z: -40, w: 5.6, d: 7, floors: 6 }, { x: -119, z: -30, w: 5.6, d: 8, floors: 5, top: 'garden' }, { x: -119, z: -19.5, w: 5.6, d: 8, floors: 6 }, { x: -119, z: -9.5, w: 5.6, d: 7, floors: 4, top: 'hip' }, { x: -119, z: 0.5, w: 5.6, d: 7, floors: 4 },
  { x: -119, z: 22, w: 5.6, d: 7, floors: 4, top: 'hip' }, { x: -119, z: 31.5, w: 5.6, d: 7, floors: 4 }, { x: -119, z: 42, w: 5.6, d: 7, floors: 3, top: 'hip' },
  // inside the ring
  { x: -107.6, z: -28.2, w: 7, d: 5, floors: 3, shop: true }, { x: -98.6, z: -28.2, w: 7, d: 5, floors: 3, top: 'hip' }, { x: -85.6, z: -28.2, w: 7, d: 5, floors: 3, top: 'garden', shop: true }, { x: -76.6, z: -28.2, w: 7, d: 5, floors: 3, top: 'hip' },
  { x: -108.6, z: -5.6, w: 5.4, d: 4.8, floors: 2, top: 'hip' }, { x: -97.4, z: -5.6, w: 5.4, d: 4.8, floors: 2, top: 'hip' }, { x: -86.4, z: -5.8, w: 5.4, d: 4.4, floors: 2, top: 'hip' }, { x: -75.6, z: -5.8, w: 5.4, d: 4.4, floors: 2, top: 'hip' },
  { x: -86, z: 17.6, w: 5.6, d: 4.4, floors: 1, shop: true, top: 'hip' }, { x: -79.4, z: 17.6, w: 5.6, d: 4.4, floors: 2, shop: true, top: 'garden' }, { x: -74.3, z: 17.6, w: 3, d: 4.4, floors: 1, shop: true, top: 'hip' },
  // low houses towards the village and the south
  { x: -64.6, z: -29, w: 4.8, d: 6, floors: 2, top: 'hip' }, { x: -64.6, z: -20.5, w: 4.8, d: 6, floors: 2, top: 'hip' }, { x: -64.6, z: -2.5, w: 4.8, d: 6, floors: 2, top: 'hip' }, { x: -64.6, z: 26, w: 4.8, d: 6, floors: 2, top: 'hip' }, { x: -64.6, z: 34.5, w: 4.8, d: 6, floors: 2, top: 'hip' },
  { x: -109, z: 40.6, w: 7, d: 5.4, floors: 3 }, { x: -100, z: 40.6, w: 6.4, d: 5.4, floors: 2, top: 'hip' }, { x: -83.5, z: 40.6, w: 7, d: 5.4, floors: 2, top: 'hip' }, { x: -74.5, z: 40.6, w: 6.4, d: 5.4, floors: 2, top: 'garden' },
];
/** The wholesale market: footprint [x0, z0, x1, z1]. */
export const CITY_HAL: [number, number, number, number] = [-88, 22.6, -74, 29.8];
/**
 * Pavement loops of Çınarkent's townspeople (v0.62, pure): one round each block
 * inside the ring, a hand's breadth from the kerb, cutting the corners where the streets bend. Nobody has to cross a street.
 */
const G = CITY_GRID;
const loop = (x0: number, z0: number, x1: number, z1: number): P[] => {
  const c = 2.2, out: P[] = [], side = (a: P, b: P) => { const n = 5; for (let i = 0; i < n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)]); };
  side([x0 + c, z0], [x1 - c, z0]); side([x1, z0 + c], [x1, z1 - c]); side([x1 - c, z1], [x0 + c, z1]); side([x0, z1 - c], [x0, z0 + c]);
  return out;
};
/** From a street's centre line to the pavement. */
const S = 1.65;
export const WALKER_BLOCKS: P[][] = [
  loop(G.west + S, G.north + S, G.avenue - S, G.bazaar - S),
  loop(G.avenue + S, G.north + S, G.east - S, G.bazaar - S),
  loop(G.west + S, G.bazaar + S, G.avenue - S, G.boulevard - S),
  loop(G.avenue + S, G.bazaar + S, G.east - S, G.boulevard - S),
  loop(G.west + S, G.boulevard + S, G.avenue - S, G.market - S),
  // the wholesale market's yard belongs to the trucks
  loop(G.avenue + S, G.boulevard + S, G.east - S, 21.2),
];
