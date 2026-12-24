import { CITY_BLOCKS } from '../render/world/cityPlan';
import { BUILDINGS, CITY, REGIONS, CITY_REGION, HOME_REGION, type RegionDef, type RegionScenery } from '../data';
import { RAIL_X, ROADS, riverX, type P } from '../render/world/roads';
import { BAY, CASTLE, DOME, ICE, ISLANDS, ISLES, LAKE, MARSH, OASIS, THEATRE, VOLCANO } from '../render/world/terrain';

/**
 * The painted map (v0.39): every region is a slab of land with its own scenery,
 * drawn as SVG and seen the way the default camera (yaw 45°) looks at the farm.
 * Screen right is world +x−z, screen down is +x+z, flattened by `TILT`.
 *
 * Two pictures lie on top of each other: `landSvg` never moves, so the browser
 * paints it once; `liveSvg` holds the few things that do (train, sails, steam, clouds).
 */

const K = Math.SQRT1_2, TILT = 0.6;
/** Thickness of the slabs. */
const SLAB = 9;
/** World (x, z) → map (u right, v down). */
export const project = (x: number, z: number): P => [(x - z) * K, (x + z) * K * TILT];
const n1 = (n: number) => n.toFixed(1).replace(/\.0$/, '');
const pt = (x: number, z: number) => project(x, z).map(n1).join(' ');
const line = (pts: P[]) => `M${pts.map(([x, z]) => pt(x, z)).join('L')}`;

const corners = (r: RegionDef, i = 0): P[] => { const [x0, z0, x1, z1] = r.rect; return [[x0 + i, z0 + i], [x1 - i, z0 + i], [x1 - i, z1 - i], [x0 + i, z1 - i]]; };
const middle = (r: RegionDef): P => [(r.rect[0] + r.rect[2]) / 2, (r.rect[1] + r.rect[3]) / 2];

/** Picture bounds: room above for mountains and clouds, below for the slab. */
export const FRAME = (() => {
  const all = REGIONS.flatMap((r) => corners(r).map(([x, z]) => project(x, z)));
  const us = all.map((p) => p[0]), vs = all.map((p) => p[1]);
  const x = Math.min(...us) - 9, y = Math.min(...vs) - 16;
  return { x, y, w: Math.max(...us) + 9 - x, h: Math.max(...vs) + SLAB + 8 - y };
})();
const VIEWBOX = [FRAME.x, FRAME.y, FRAME.w, FRAME.h].map(n1).join(' ');

/** Where a region's pin stands, in percent of the picture. */
export function pinAt(r: RegionDef): { left: number; top: number } {
  // the signs of the farm and the city stand at their south corner, clear of the buildings
  const [mx, mz] = middle(r), off = r.id === HOME_REGION || r.id === CITY_REGION ? 34 : 0;
  const [u, v] = project(mx + off, mz + off);
  return { left: ((u - FRAME.x) / FRAME.w) * 100, top: ((v - FRAME.y) / FRAME.h) * 100 };
}

export type LandState = 'owned' | 'open' | 'locked';

// ------------------------------------------------------------------- glyphs --

const INK = '#3b2a1e';
const shade = (rx: number, ry = rx * 0.45) => `<ellipse cx="1" cy=".4" rx="${rx}" ry="${ry}" fill="#1d3a16" opacity=".22"/>`;
/** A box with a gabled roof, seen from its corner. */
const house = (wall: string, wall2: string, roof: string, roof2: string, s = 1) => `<g transform="scale(${s})">${shade(6.4, 2.8)}
  <path d="M-5-1L0 1.6V-4.4L-5-7z" fill="${wall}"/><path d="M0 1.6L5-1V-7L0-4.4z" fill="${wall2}"/>
  <path d="M-5.8-6.6L-2.6-11.2L2.9-8.4L.2-3.8z" fill="${roof}"/><path d="M.2-3.8L2.9-8.4L5.8-7z" fill="${roof2}"/><path d="M1.6.6V-2.8L3.3-3.7V-.2z" fill="${INK}" opacity=".7"/></g>`;

const DEFS: Record<string, string> = {
  tree: `${shade(3.6)}<path d="M-.6 0h1.2v-3h-1.2z" fill="#6d4526"/><circle cx="0" cy="-5" r="3.4" fill="#4c9a3c"/><circle cx="-1" cy="-6" r="2.2" fill="#74c052"/>`,
  pine: `${shade(3)}<path d="M-.5 0h1v-2h-1z" fill="#5d3d24"/><path d="M-3-1.6L0-7L3-1.6z" fill="#1f6b41"/><path d="M-2.4-4.6L0-9.8L2.4-4.6z" fill="#2c8350"/><path d="M-1.7-7.4L0-11.8L1.7-7.4z" fill="#3f9c60"/>`,
  snowpine: `${shade(3)}<path d="M-.5 0h1v-2h-1z" fill="#5d3d24"/><path d="M-3-1.6L0-7L3-1.6z" fill="#5f8f92"/><path d="M-2.4-4.6L0-9.8L2.4-4.6z" fill="#b9dbe2"/><path d="M-1.7-7.4L0-11.8L1.7-7.4z" fill="#fff"/>`,
  cypress: `${shade(1.8)}<path d="M0-11C2.2-7 1.9-2 0 0C-1.9-2-2.2-7 0-11z" fill="#2f6b3a"/><path d="M0-11C.4-7 0-3 0 0C-1.9-2-2.2-7 0-11z" fill="#4a8c4b"/>`,
  palm: `${shade(3)}<path d="M0 0C-.6-3 .4-5 1.4-7.4" stroke="#8a5d34" stroke-width="1.1" fill="none"/><path d="M1.4-7.6C-1-9.6-3-9-4-7C-2-7.6 0-7.8 1.4-7.4C3.6-7.8 5.6-7 6-5C6.6-8 4-9.6 1.4-7.6zM1.4-7.6C1-10 2.4-11 4.4-10.6C3-10 2.2-9 1.4-7.6z" fill="#3f9c4a"/>`,
  rock: `${shade(3)}<path d="M-3 0L-2-3L.6-4L3-1.6L2.4.6L-1.6 1z" fill="#a39c8f"/><path d="M-2-3L.6-4L.4-.8L-3 0z" fill="#c9c3b5"/>`,
  hay: `${shade(2.6)}<path d="M-2.4-.6A2.4 2.4 0 1 1 1.6-.6z" fill="#e8bd45"/><circle cx=".9" cy="-2" r="2" fill="#f6d876"/><circle cx=".9" cy="-2" r=".9" fill="#d6a733"/>`,
  sheep: `${shade(1.8)}<ellipse cx="0" cy="-1.5" rx="1.9" ry="1.4" fill="#fff"/><circle cx="1.8" cy="-1.9" r=".8" fill="${INK}"/>`,
  boat: `<path d="M-3.4-1h6.8L2.2 1h-4.4z" fill="#b4532f"/><path d="M-.2-1.4V-7L3-2z" fill="#fff"/><path d="M-.6-1.4V-6L-2.6-2z" fill="#ffe3a8"/>`,
  reed: `<path d="M-1 0V-4M.4 0V-5M1.6 0V-3.4" stroke="#5d8a3a" stroke-width=".6"/><path d="M-1-4v-1.4M.4-5v-1.4M1.6-3.4v-1.2" stroke="#7a4a2a" stroke-width="1"/>`,
  cottage: house('#f3e5c8', '#d9c49d', '#c8553a', '#a03f2a'),
  cabin: house('#a8744a', '#855836', '#5d8a4a', '#466e38', 0.95),
  lodge: house('#94623e', '#74492c', '#fbfdff', '#cfe0ee', 1.05),
  stone: house('#dccfb6', '#b9aa8f', '#a65a44', '#81402f', 1.1),
  hut: `${shade(4)}<path d="M-2.8-.6L0 .8V-3L-2.8-4.4z" fill="#d6b676"/><path d="M0 .8L2.8-.6V-4.4L0-3z" fill="#b89555"/><path d="M-4.2-3.8L0-9L4.2-3.8L0-1.6z" fill="#c79a4b"/><path d="M0-9L4.2-3.8L0-1.6z" fill="#a67c36"/>`,
  millbase: `${shade(4.4)}<path d="M-3 0L-2-9h4L3 0C1.6 1-1.6 1-3 0z" fill="#f3e8d2"/><path d="M.6.7L.6-9H2L3 0C2.2.5 1.4.7.6.7z" fill="#d6c7a6"/><path d="M-2.7-8.8L0-12.6L2.7-8.8z" fill="#c8553a"/>`,
  sails: `<g stroke="#5d3d24" stroke-width=".5" fill="#fff8ec"><path d="M0 0V-6.4h1.7V-1.6zM0 0H6.4V1.7H1.6zM0 0V6.4h-1.7V1.6zM0 0H-6.4V-1.7H-1.6z"/></g><circle r=".9" fill="${INK}"/>`,
  tower: `${shade(3)}<path d="M-2 0L-1.4-9h2.8L2 0z" fill="#9b7048"/><path d="M-2.6-9h5.2v-2.6h-5.2z" fill="#c39664"/><path d="M-3.2-11.6L0-14.4L3.2-11.6z" fill="#7a5aa8"/>`,
  lighthouse: `${shade(3)}<path d="M-2.2 0L-1.4-12h2.8L2.2 0z" fill="#fff"/><path d="M-2-3L-1.8-6h3.6L2-3zM-1.6-9L-1.4-12h2.8L1.6-9z" fill="#d2402f"/><path d="M-1.2-12h2.4v-2.4h-2.4z" fill="#ffe27a"/><path d="M-1.8-14.4L0-16.6L1.8-14.4z" fill="${INK}"/>`,
  hoodoo: `${shade(3)}<path d="M-2.6 0C-2-4-1.6-7-.8-9.6h1.6C1.6-7 2-4 2.6 0C1 1-1 1-2.6 0z" fill="#e6a878"/><path d="M.6-9.6H.8C1.6-7 2-4 2.6 0C2 .5 1.2.7.6.7z" fill="#c67f52"/><path d="M-2.2-9.4L0-13L2.4-9.4C1-8.6-1-8.6-2.2-9.4z" fill="#7b4a35"/>`,
  crane: `${shade(3)}<path d="M-.7 0h1.4v-13h-1.4z" fill="#f0a92c"/><path d="M-4-13h11v1.4h-11z" fill="#f0a92c"/><path d="M5.4-11.6v5" stroke="${INK}" stroke-width=".4"/><path d="M3.8-6.6h3.2v2h-3.2z" fill="#fff"/><path d="M-4-13h2v3h-2z" fill="#8b6a3a"/>`,
  block: `${shade(3)}<path d="M-3-1.6L0 0V-3L-3-4.6z" fill="#fff"/><path d="M0 0L3-1.6V-4.6L0-3z" fill="#d5d3cd"/><path d="M-3-4.6L0-6.1L3-4.6L0-3z" fill="#f6f5f1"/>`,
  mountain: `<path d="M-23 4L-9-19L-3-13L4-30L13-14L17-18L28 4C12 10-10 10-23 4z" fill="#8ea6bf"/><path d="M4-30L13-14L17-18L28 4C20 7 12 8 6 8.4L9-4L3-10z" fill="#6d86a3"/><path d="M-9-19L-3-13L4-30L13-14L9-10L6-14L2-9L-2-12L-6-8L-9-11L-14-11z" fill="#fff"/>`,
  fall: `<path d="M-17 4L-15-13L-7-19L6-18L15-12L18 4C8 9-8 9-17 4z" fill="#7d8b80"/><path d="M6-18L15-12L18 4C13 6.5 9 7.4 4 7.8z" fill="#5d6d64"/><path d="M-15-13L-7-19L6-18L15-12L4-10L-5-10z" fill="#63a559"/><path d="M-4-10.4L3-10.4L5 7H-6z" fill="#c9f0fa"/><path d="M-2-10L-3 7M1-10L2 7" stroke="#fff" stroke-width="1"/>`,
  // ---- v0.60: the far lands
  ...Object.fromEntries([['ball1', '#e2483d', '#ffd45c'], ['ball2', '#2f86c9', '#fff'], ['ball3', '#7a4fb0', '#f3a3c8']].map(([id, a, b]) => [id, `<ellipse cx="0" cy=".4" rx="3" ry="1.2" fill="#1d3a16" opacity=".16"/><path d="M-1.4-10.4L-.8-7.6M1.4-10.4L.8-7.6" stroke="${INK}" stroke-width=".3"/><path d="M-1-7.8h2v1.8h-2z" fill="#8a5a33"/><path d="M0-22.4C5-22.4 6.6-18.4 5.4-15.4C4.4-13 2.6-11.6 1.4-10.2h-2.8C-2.6-11.6-4.4-13-5.4-15.4C-6.6-18.4-5-22.4 0-22.4z" fill="${a}"/><path d="M0-22.4C2-22 2.8-18.4 2.3-15.4C1.9-13 1-11.6.6-10.2h-1.2C-1-11.6-1.9-13-2.3-15.4C-2.8-18.4-2-22 0-22.4z" fill="${b}"/>`])),
  temple: `${shade(8, 3.4)}<path d="M-7-1.6L0 2L7-1.6L0-5z" fill="#d6ccb4"/>${[-6, -4, -2, 0].map((x, i) => `<path d="M${x} ${n1(-1 + i * 1)}v-6.4h1.1v6.4z" fill="#f7f1e2"/>`).join('')}${[2, 4, 6].map((x, i) => `<path d="M${x} ${n1(1 - i)}v-6.4h-1.1v6.4z" fill="#ddd2b8"/>`).join('')}<path d="M-7-7.6L0-4L7-7.6L3.4-11.6L-3.4-11.4z" fill="#efe7d2"/><path d="M0-4L7-7.6L3.4-11.6z" fill="#cfc3a4"/>`,
  pillar: `${shade(2)}<path d="M-.8 0v-7.4h1.6V0z" fill="#f3ecda"/><path d="M.2 0v-7.4h.6V0z" fill="#d2c6a8"/><path d="M-1.4-8.4h2.8v1.1h-2.8z" fill="#e2d8c0"/>`,
  stilt: `<path d="M-3.6-2.6V1M0-1V2.4M3.6-2.6V1" stroke="#5d3d24" stroke-width=".7"/><path d="M-4.6-2.8L0-.4L4.6-2.8L0-5.2z" fill="#c98a4f"/><path d="M-3-3.4L0-1.8V-5.2L-3-6.8z" fill="#d6a868"/><path d="M0-1.8L3-3.4V-6.8L0-5.2z" fill="#b08248"/><path d="M-4-6.2L0-11L4-6.2L0-4.2z" fill="#e0bc62"/><path d="M0-11L4-6.2L0-4.2z" fill="#bd9540"/>`,
  flamingo: `<path d="M-.2 0V-2.6M.6 0V-2.6" stroke="#d9607f" stroke-width=".35"/><ellipse cx=".2" cy="-3.2" rx="1.7" ry="1.1" fill="#f59ab2"/><path d="M-1.2-3.4C-2.8-4.4-1-5.6-1.8-6.8C-2.2-7.4-3-7-3-6.4" stroke="#f59ab2" stroke-width=".6" fill="none"/><path d="M-3-6.6l-.5.9h.7z" fill="${INK}"/>`,
  castle: `${shade(9, 3.8)}<path d="M-8-2L0 2.2V-3.4L-8-7.4z" fill="#d3c7ae"/><path d="M0 2.2L8-2V-7.4L0-3.4z" fill="#ab9d84"/>${[[-8, -2], [0, 2.4], [8, -2]].map(([x, y]) => `<path d="M${x - 1.8} ${y}v-9h3.6v9z" fill="#dcd1ba"/><path d="M${x} ${y}v-9h1.8v9z" fill="#b4a78d"/><path d="M${x - 2.4} ${y - 9}L${x} ${y - 13.6}L${x + 2.4} ${y - 9}z" fill="#4f6f9a"/>`).join('')}<path d="M-3-6v-11h5v11z" fill="#dcd1ba"/><path d="M-.2-6v-11H2v11z" fill="#b4a78d"/><path d="M-3.8-17L-.5-22.6L2.8-17z" fill="#4f6f9a"/><path d="M-.5-22.6v-3.4l3.6 1.3l-3.6 1.1" stroke="${INK}" stroke-width=".4" fill="#d2483a"/><path d="M3.4.4v-3l1.8-.9v3z" fill="#4a3524"/>`,
  turbine: `${shade(2.4)}<path d="M-.7 0L-.3-14h.6L.7 0z" fill="#fff" stroke="#b9c6c6" stroke-width=".25"/><circle cx="0" cy="-14" r=".9" fill="#dfe8e8"/>`,
  rotor: `<g fill="#fff" stroke="#b9c6c6" stroke-width=".25"><path d="M-.4 0L0-7.4L.6 0z"/><path d="M-.4 0L0-7.4L.6 0z" transform="rotate(120)"/><path d="M-.4 0L0-7.4L.6 0z" transform="rotate(240)"/></g>`,
  ice: `<path d="M-4 0L-3-7L-1-9L0 0z" fill="#bfe8f8"/><path d="M-1 0L.4-13L2.4-9L3 0z" fill="#8fd0ee"/><path d="M.4-13L2.4-9L3 0H1.4z" fill="#69b4da"/><path d="M2.4 0L3.8-5.6L5.2 0z" fill="#d9f3fd"/>`,
  igloo: `${shade(4)}<path d="M-3.6 0C-3.6-5.4 3.6-5.4 3.6 0C2 1.2-2 1.2-3.6 0z" fill="#fff" stroke="#b7d3e2" stroke-width=".4"/><path d="M.2.9C.2-1.8 3-2.2 3 .2z" fill="#5c86a0"/>`,
  penguin: `<ellipse cx="0" cy="-1.6" rx="1" ry="1.7" fill="#2a3440"/><ellipse cx=".2" cy="-1.3" rx=".6" ry="1.2" fill="#fff"/><path d="M.7-2.8l.9.3l-.9.3z" fill="#f0a030"/>`,
  volcano: `<path d="M-24 6L-8-22L-4-20.6L2-20.6L6-22L24 6C12 12-12 12-24 6z" fill="#574c45"/><path d="M2-20.6L6-22L24 6C16 10 9 10.6 4 10.8z" fill="#3b332f"/><path d="M-8-22C-4-24.4 2-24.4 6-22C2-19.6-4-19.6-8-22z" fill="#ff8a2a"/><path d="M-4-20.6L-6-10L-3-2L-6 8L-3 9L0-2L-3-10L-1-20.4z" fill="#f0531e"/><path d="M3-20.8L7-9L5-1L10 7L12 6L8-2L10-9L5-21.4z" fill="#d8401a"/>`,
  inn: `${shade(7, 3)}<path d="M-6-1.4L0 1.8V-4L-6-7z" fill="#ecc893"/><path d="M0 1.8L6-1.4V-7L0-4z" fill="#cf9f66"/><path d="M-6-7L0-10L6-7L0-4z" fill="#b98a55"/><path d="M-2.4-7.4C-2.4-11 2.4-11 2.4-7.4C1.4-6.6-1.4-6.6-2.4-7.4z" fill="#3a9aa8"/><path d="M2 .7V-2.6L3.8-3.6V-.2z" fill="#5a3a24"/>`,
  camel: `${shade(2)}<path d="M-1.6 0V-2M-.8 0V-2M.9 0V-2M1.6 0V-2" stroke="#a87b45" stroke-width=".45"/><path d="M-2-2C-1.8-3.2-.8-4.8 0-4.6C.8-4.8 1.6-3.2 2-2.8L2.8-4.8L3.8-4.6L2.8-1.8z" fill="#c99a62"/><path d="M-.8-4.3h1.6v1.4h-1.6z" fill="#d2483a"/>`,
  tent: `${shade(3.6)}<path d="M-3.6 0L0-6L3.6 0C2 1.2-2 1.2-3.6 0z" fill="#f6ead0"/><path d="M0-6L3.6 0C2.6.8 1.4 1 .8 1.1z" fill="#d2483a"/>`,
  giant: `${shade(5, 2)}<path d="M-1.6 0L-.9-11h1.8L1.6 0z" fill="#9a5636"/><path d="M-5-8L0-15L5-8z" fill="#2f6b3a"/><path d="M-4.2-12L0-19L4.2-12z" fill="#3c7f42"/><path d="M-3-16L0-23L3-16z" fill="#549a50"/>`,
  dome: `${shade(6, 2.6)}<path d="M-5 0v-4.6h10V0C3 1.8-3 1.8-5 0z" fill="#f6f2e8"/><path d="M1 1.2v-5.8h4V0C4 .9 2.4 1.2 1 1.2z" fill="#d6cfbf"/><path d="M-5.2-4.6C-5.2-12 5.2-12 5.2-4.6C3-3-3-3-5.2-4.6z" fill="#6f8fc0"/><path d="M.6-10.2C1.8-9 2.4-6 2.4-3.6L3.8-3.9C3.8-6.6 3-9 2-9.8z" fill="#2c3650"/>`,
  dish: `${shade(2.4)}<path d="M-.7 0L-.3-3.4h.6L.7 0z" fill="#b9c2c4"/><path d="M-3-6.6C-2.4-3 2-2.6 3-4.6z" fill="#fff" stroke="#9fb0b4" stroke-width=".3"/><path d="M0-4.6L1.4-8" stroke="#8a969a" stroke-width=".4"/>`,
  townhouse: house('#f3e3c3', '#dcc49a', '#c4593a', '#9c4229', 0.72),
  ...Object.fromEntries([['block3', 9, '#f0d9d0', '#d2b5a8'], ['towerblock', 15, '#dfe8ea', '#b7c6cb']].map(([id, h, a, b]) => [id, `${shade(4.6, 2.2)}<path d="M-3.6-1L0 .9V-${+h - 0.9}L-3.6-${+h + 1}z" fill="${a}"/><path d="M0 .9L3.6-1V-${+h + 1}L0-${+h - 0.9}z" fill="${b}"/><path d="M-3.6-${+h + 1}L0-${+h + 2.9}L3.6-${+h + 1}L0-${+h - 0.9}z" fill="#faf4e4"/><path d="${Array.from({ length: Math.floor((+h - 1) / 2.6) }, (_, i) => `M-2.9-${(3.2 + i * 2.6).toFixed(1)}l2.2 1.15M.8-${(2.1 + i * 2.6).toFixed(1)}l2.2-1.15`).join('')}" stroke="#5f8fa6" stroke-width="1" fill="none"/>`])),
  flag: `<path d="M0 0V-9" stroke="${INK}" stroke-width=".8"/><path d="M.3-9L6-7.2L.3-5z" fill="#d2402f"/>`,
};
/** Building pictures by chain: [wall, shaded wall, roof, shaded roof]. */
const CHAIN: Record<string, [string, string, string, string]> = {
  core: ['#fff3da', '#dfc99f', '#4f86c4', '#36659b'], bread: ['#f8e2b0', '#d9bb7c', '#e08a35', '#b96a22'], dairy: ['#d9553f', '#ad3b29', '#fbf3e4', '#d9ccb4'],
  fish: ['#cfe1ea', '#a3bfcd', '#3a6f9a', '#285275'], fruit: ['#ffe8bd', '#e0c188', '#e2762f', '#b7581c'], wool: ['#eee6f8', '#c9bde0', '#8a7bc8', '#6a5ca6'],
  veggie: ['#c9674c', '#9e4b35', '#8a9099', '#6b7079'], sugar: ['#fbd3dd', '#dfa9b7', '#e0688f', '#b94c70'], breakfast: ['#f3e5c8', '#d3bf97', '#c8553a', '#9f3f29'],
  export: ['#8fb0cc', '#6c8da9', '#f0a030', '#c47d1c'],
};
const DEFAULT_CHAIN: [string, string, string, string] = ['#f6ead2', '#d6c4a0', '#5a9a52', '#417a3b'];

const use = (id: string, u: number, v: number, s = 1, extra = '') => `<use href="#mg-${id}" transform="translate(${n1(u)} ${n1(v)})${s === 1 ? '' : ` scale(${s})`}"${extra}/>`;

// -------------------------------------------------------------- composition --

const GROUND: Record<RegionScenery, [string, string]> = {
  home: ['#a5da6d', '#83c353'], city: ['#ddd3bd', '#bfb196'], plains: ['#e9d27a', '#cfb150'], forest: ['#6fb562', '#4c964c'], lake: ['#a8dd8c', '#7fc275'], highland: ['#b4d48a', '#93b579'],
  vineyard: ['#c8cf83', '#a3b063'], canyon: ['#efc08d', '#d99a64'], falls: ['#8fce8c', '#62ad79'], peak: ['#f7fbff', '#cfe0ef'], coast: ['#f3e2ae', '#dcc383'],
  paddy: ['#a9d977', '#83bb58'], quarry: ['#e4dfd2', '#c5beac'], springs: ['#f5f8f5', '#d3e4e2'],
  lavender: ['#c3cf86', '#9db05f'], balloons: ['#f3d9b2', '#dcb488'], ruins: ['#d3d694', '#b0b56c'], marsh: ['#a5cf86', '#7dae66'], castle: ['#a9cf7c', '#83ad5c'], wind: ['#b6cf96', '#93b07a'],
  glacier: ['#f2f9fd', '#c8dfec'], volcano: ['#8b8468', '#5b5147'], isles: ['#7fdcd8', '#46b3bd'], desert: ['#f4d48c', '#dcb263'], sequoia: ['#6aa858', '#4a8446'], observatory: ['#c9d6d2', '#9fb0b4'],
};

/** Ellipse on the ground around a world point. */
const pool = (x: number, z: number, rx: number, fill: string, extra = '') => { const [u, v] = project(x, z); return `<ellipse cx="${n1(u)}" cy="${n1(v)}" rx="${n1(rx)}" ry="${n1(rx * TILT)}" fill="${fill}"${extra}/>`; };
/** Rectangle on the ground (world coordinates), optionally striped along x. */
const plot = (x0: number, z0: number, x1: number, z1: number, fill: string, stripe?: string, gap = 4): string => {
  let s = `<path d="M${pt(x0, z0)}L${pt(x1, z0)}L${pt(x1, z1)}L${pt(x0, z1)}z" fill="${fill}"/>`;
  if (stripe) { const rows: string[] = []; for (let z = z0 + gap / 2; z < z1; z += gap) rows.push(line([[x0 + 1, z], [x1 - 1, z]])); s += `<path d="${rows.join('')}" stroke="${stripe}" stroke-width="1.3" fill="none"/>`; }
  return s;
};

/** What lies flat on a region's land. */
const FLOOR: Partial<Record<RegionScenery, string>> = {
  home: plot(-34, -8, -14, 7, '#8a5a35', '#e8bd45', 3) + plot(40, -24, 55, -9, '#8a5a35', '#5aa54a', 3),
  city: plot(-111, 15, -95, 24, '#efe6cf') + plot(-111, -31, -95, -14, '#cfe0a6') + plot(-89, -31, -73, -14, '#cfe0a6') + plot(-122, 36, -62, 52, '#cbdc9f'),
  plains: plot(70, -50, 96, -26, '#f0cd58', '#c99c2e') + plot(100, -46, 122, -20, '#d9b344', '#f6e08a') + plot(94, 0, 114, 16, '#9a6a3a', '#ffcf33', 3.4),
  lake: pool(LAKE.x, LAKE.z, 25, '#f1dfa6') + pool(LAKE.x, LAKE.z, 22, '#4fb2dc') + pool(LAKE.x - 2, LAKE.z - 2, 15, '#7ccbea'),
  vineyard: plot(70, 60, 122, 78, '#a98a55', '#6d9a3c', 3.6) + plot(70, 82, 100, 98, '#a98a55', '#7a4a86', 3.6),
  canyon: pool(100, -100, 24, '#e0a873') + pool(80, -72, 13, '#e0a873'),
  falls: pool(-88, 82, 14, '#d5e6c8') + pool(-88, 82, 11.5, '#58bcd8') + pool(-89, 81, 7, '#93dcec'),
  peak: pool(-78, -84, 11, '#b7dcf0') + pool(-79, -85, 7, '#def2fb'),
  coast: pool(BAY.x, BAY.z, 46, '#fff3cf') + pool(BAY.x, BAY.z, 41, '#57bfe0') + pool(BAY.x + 4, BAY.z + 2, 31, '#2f95cf') + plot(136, 14, 150, 22, '#e6f3f6', '#b9d9e0', 3),
  paddy: [0, 1, 2, 3].map((k) => plot(-50 + k * 16, 150 - k * 3, -37 + k * 16, 174 - k * 3, '#6c9c3f') + plot(-49 + k * 16, 151 - k * 3, -38 + k * 16, 173 - k * 3, '#8fd6dd', '#5fae4a', 3)).join('') + plot(16, 122, 56, 138, '#6c9c3f') + plot(17, 123, 55, 137, '#a5dfe4', '#5fae4a', 3),
  quarry: plot(-246, -50, -198, -8, '#cfc9ba') + plot(-242, -46, -204, -14, '#efece4') + plot(-237, -42, -211, -20, '#d8d3c6') + plot(-231, -37, -217, -26, '#fbfaf6'),
  springs: [[-34, -166, 15], [-14, -158, 13], [4, -167, 11], [-32, -142, 12], [-10, -138, 9]].map(([x, z, r]) => pool(x, z + 1.5, r + 2, '#dbe6e4') + pool(x, z, r + 1.4, '#ffffff') + pool(x, z, r, '#5fd0dc') + pool(x - 1, z - 1, r * 0.6, '#a6ecf0')).join(''),
};

// v0.60: the far lands
Object.assign(FLOOR, {
  lavender: plot(-246, 60, -224, 82, '#b79a72', '#8d63cf', 3.4) + plot(-218, 64, -194, 84, '#b79a72', '#a27be0', 3.4) + plot(-246, 90, -222, 112, '#b79a72', '#7650b8', 3.4) + plot(-214, 92, -194, 112, '#b79a72', '#8d63cf', 3.4),
  balloons: pool(-214, -76, 9, '#e3c08f') + pool(-234, -104, 13, '#e9c79c'),
  ruins: pool(THEATRE.x, THEATRE.z, 17, '#e9e0c8') + pool(THEATRE.x, THEATRE.z, 13, '#d9cdae') + pool(THEATRE.x, THEATRE.z, 9, '#efe7d2') + pool(THEATRE.x, THEATRE.z, 5, '#d2c39c'),
  marsh: pool(MARSH.x, MARSH.z, 27, '#d9d59c') + pool(MARSH.x, MARSH.z, 25, '#64b8a8') + pool(MARSH.x - 5, MARSH.z - 4, 14, '#8fd2c0'),
  castle: pool(CASTLE.x, CASTLE.z, 22, '#93b86c') + pool(CASTLE.x, CASTLE.z, 16, '#c3b596'),
  wind: `<path d="${line([[-184, -114], [-156, -90], [-128, -64]])}" stroke="#c8d7a8" stroke-width="15" stroke-linecap="round" fill="none"/>`,
  glacier: pool(ICE.x, ICE.z, 20, '#ffffff') + pool(ICE.x, ICE.z, 18, '#a9dcf0') + pool(ICE.x, ICE.z, 11, '#8accea'),
  volcano: pool(VOLCANO.x, VOLCANO.z, 31, '#4b423c'),
  isles: pool(ISLES.x, ISLES.z, 31, '#c8f2ea') + pool(ISLES.x, ISLES.z, 28, '#3fbfd0') + pool(ISLES.x, ISLES.z, 15, '#2aa0c4') + ISLANDS.map(([x, z, r]) => pool(x, z, r + 2.6, '#9fece2') + pool(x, z, r, '#f6e2a4') + pool(x, z, r * 0.6, '#83c35c')).join(''),
  desert: [[-178, -246], [-168, -230], [-130, -240], [-134, -212], [-158, -200]].map(([z, x]) => pool(x, z, 12, '#ecc676')).join('') + pool(OASIS.x, OASIS.z, 14, '#9cc45e') + pool(OASIS.x, OASIS.z, 8.5, '#4fb2dc'),
  sequoia: pool(-150, 152, 20, '#5d9a4e'),
  observatory: pool(DOME.x, DOME.z, 24, '#e9f0f2') + pool(DOME.x, DOME.z, 14, '#d5dedf'),
} satisfies Partial<Record<RegionScenery, string>>);

/** Landmarks: [glyph, x, z, scale]. */
type Mark = [string, number, number, number];
const MARKS: Partial<Record<RegionScenery, Mark[]>> = {
  city: CITY_BLOCKS.map(({ x, z, floors }): Mark => [floors > 5 ? 'towerblock' : floors > 2 ? 'block3' : 'townhouse', x, z, floors > 5 ? 0.75 + floors * 0.05 : 0.95]),
  plains: [['millbase', 78, -10, 1.25], ['hay', 100, -10, 1], ['hay', 108, -8, 1], ['hay', 92, -14, 1], ['cottage', 118, 40, 1]],
  forest: [['cabin', -140, 34, 1.15]],
  lake: [['boat', 2, 84, 1.1], ['boat', 16, 92, 0.9], ['reed', -14, 86, 1.2], ['reed', 6, 110, 1.2], ['cottage', -44, 110, 1]],
  highland: [['tower', -28, -92, 1.2], ['sheep', -36, -72, 1.1], ['sheep', -42, -78, 1.1], ['sheep', -30, -78, 1.1], ['sheep', -46, -106, 1.1], ['sheep', -14, -112, 1.1], ['cabin', -48, -90, 0.9]],
  vineyard: [['stone', 112, 88, 1.2], ['cypress', 104, 82, 1.1], ['cypress', 120, 82, 1.1], ['cypress', 106, 96, 1.1], ['cypress', 121, 96, 1.1]],
  canyon: [['hoodoo', 80, -104, 1.7], ['hoodoo', 90, -108, 1.3], ['hoodoo', 74, -92, 1.2], ['hoodoo', 112, -106, 1.9], ['hoodoo', 118, -92, 1.3], ['hoodoo', 104, -114, 1.4], ['hoodoo', 76, -68, 1.1], ['rock', 114, -68, 1.2]],
  falls: [['fall', -103, 74, 1]],
  peak: [['mountain', -101, -101, 1], ['lodge', -72, -70, 1]],
  coast: [['lighthouse', 156, -46, 1.35], ['boat', 176, 12, 1.4], ['boat', 180, -18, 1.1], ['boat', 164, 2, 1], ['palm', 136, -44, 1.2], ['palm', 144, -30, 1.1], ['palm', 138, 44, 1.2], ['palm', 156, 46, 1.1]],
  paddy: [['hut', -20, 134, 1.15], ['hut', 42, 156, 1.05], ['hut', 34, 168, 0.95]],
  quarry: [['crane', -224, -16, 1.35], ['block', -204, -2, 1.1], ['block', -212, 2, 0.9], ['block', -236, 40, 1.1], ['block', -230, -31, 1]],
  springs: [['cypress', 40, -172, 1.1], ['cypress', 48, -164, 1], ['cottage', 48, -146, 1]],
  lavender: [['stone', -222, 86, 1.25], ['cypress', -230, 86, 1.1], ['cypress', -212, 88, 1.1]],
  balloons: [['hoodoo', -238, -106, 1.7], ['hoodoo', -229, -101, 1.3], ['hoodoo', -242, -92, 1.4], ['hoodoo', -204, -108, 1.6], ['hoodoo', -196, -94, 1.2], ['hoodoo', -234, -72, 1.3], ['ball1', -220, -92, 1.5], ['ball2', -202, -76, 1.25], ['ball3', -244, -78, 1.15]],
  ruins: [['temple', 112, 168, 1.4], ['pillar', 104, 128, 1.1], ['pillar', 111, 134, 1.1], ['pillar', 117, 142, 1.1], ['cypress', 122, 156, 1]],
  marsh: [['stilt', -98, 140, 1.15], ['stilt', -80, 146, 1.05], ['flamingo', -92, 158, 1.5], ['flamingo', -84, 160, 1.3], ['flamingo', -100, 152, 1.3], ['reed', -110, 142, 1.3], ['reed', -74, 158, 1.3], ['reed', -90, 128, 1.2]],
  castle: [['castle', CASTLE.x, CASTLE.z, 1.35], ['cottage', -134, 70, 0.85], ['cottage', -132, 104, 0.9], ['cottage', -146, 112, 0.85]],
  wind: [['turbine', -176, -108, 1.25], ['turbine', -158, -92, 1.35], ['turbine', -140, -75, 1.25], ['cabin', -136, -96, 0.9]],
  glacier: [['ice', -104, -166, 1.5], ['ice', -92, -174, 1.7], ['ice', -110, -152, 1.2], ['igloo', -72, -134, 1.2], ['igloo', -82, -128, 1], ['penguin', -86, -148, 1.4], ['penguin', -91, -145, 1.4], ['penguin', -82, -144, 1.4]],
  volcano: [['volcano', 96, -152, 1.25]],
  isles: [['palm', -232, 139, 1.3], ['palm', -228, 143, 1.1], ['palm', -209, 136, 1.2], ['palm', -233, 163, 1.2], ['palm', -208, 161, 1.3], ['palm', -212, 158, 1], ['stilt', -220, 150, 0.9], ['boat', -198, 152, 1.1]],
  desert: [['palm', -234, -152, 1.2], ['palm', -220, -154, 1.1], ['palm', -235, -142, 1.1], ['palm', -217, -143, 1.2], ['inn', -206, -134, 1.25], ['camel', -232, -128, 1.4], ['camel', -224, -127, 1.4], ['tent', -240, -140, 1.1]],
  sequoia: [['giant', -152, 142, 1.25], ['giant', -138, 154, 1.35], ['giant', -164, 154, 1.3], ['giant', -148, 170, 1.2], ['giant', -174, 134, 1.1], ['giant', -132, 130, 1]],
  observatory: [['dome', DOME.x, DOME.z, 1.4], ['dish', -136, -148, 1.2], ['dish', -146, -132, 1.1]],
};
/** Trees that fill the free ground: [glyph, how many]. */
const SCATTER: Record<RegionScenery, [string, number]> = {
  home: ['tree', 34], city: ['tree', 16], plains: ['tree', 10], forest: ['pine', 62], lake: ['tree', 18], highland: ['pine', 16], vineyard: ['tree', 8], canyon: ['rock', 9],
  falls: ['tree', 26], peak: ['snowpine', 20], coast: ['palm', 6], paddy: ['tree', 12], quarry: ['rock', 12], springs: ['rock', 8],
  lavender: ['tree', 5], balloons: ['rock', 7], ruins: ['tree', 14], marsh: ['tree', 12], castle: ['tree', 18], wind: ['rock', 9], glacier: ['snowpine', 14], volcano: ['rock', 10], isles: ['palm', 6], desert: ['rock', 6], sequoia: ['pine', 16], observatory: ['snowpine', 16],
};
const WATER: Partial<Record<RegionScenery, [number, number, number][]>> = {
  lake: [[LAKE.x, LAKE.z, 27]], coast: [[BAY.x, BAY.z, 47]], falls: [[-88, 82, 15]], peak: [[-78, -84, 12]],
  springs: [[-34, -166, 18], [-14, -158, 16], [4, -167, 14], [-32, -142, 15], [-10, -138, 12]], quarry: [[-222, -30, 30]],
  home: [[-24, 0, 14], [47, -16, 12]], plains: [[83, -38, 19], [111, -33, 18]], vineyard: [[83, 70, 17], [105, 70, 19], [85, 90, 18]],
  lavender: [[-235, 71, 14], [-206, 74, 15], [-234, 101, 15], [-204, 102, 14]], ruins: [[THEATRE.x, THEATRE.z, 18]], marsh: [[MARSH.x, MARSH.z, 28]], castle: [[CASTLE.x, CASTLE.z, 20]], glacier: [[ICE.x, ICE.z, 21]],
  volcano: [[VOLCANO.x, VOLCANO.z, 30]], isles: [[ISLES.x, ISLES.z, 32]], desert: [[OASIS.x, OASIS.z, 14]], observatory: [[DOME.x, DOME.z, 17]],
  paddy: [[-42, 160, 16], [-20, 158, 16], [2, 154, 16], [22, 152, 14], [36, 130, 22]],
};

function segDist(px: number, pz: number, [ax, az]: P, [bx, bz]: P): number {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

export interface Placed { id: string; x: number; z: number; s: number }
/** Landmarks and trees of a region. Trees keep off roads, water, rails and building sites. */
export function sceneryOf(r: RegionDef): Placed[] {
  const marks = (MARKS[r.scenery] ?? []).map(([id, x, z, s]) => ({ id, x, z, s }));
  const [kind, count] = SCATTER[r.scenery];
  const [x0, z0, x1, z1] = r.rect;
  let seed = r.id.length * 977 + x0 * 31 + z0;
  const rnd = () => { seed = (seed * 16807 + 12345) % 2147483647; return Math.abs(seed / 2147483647); };
  const out: Placed[] = [...marks];
  const taken = r.id === CITY_REGION ? CITY.map((c) => c.position) : [];
  for (let tries = 0, n = 0; n < count && tries < 900; tries++) {
    const x = x0 + 5 + rnd() * (x1 - x0 - 10), z = z0 + 5 + rnd() * (z1 - z0 - 10), s = 0.8 + rnd() * 0.4;
    if (Math.abs(x - riverX(z)) < 8 || Math.abs(x - RAIL_X) < 5) continue;
    if (BUILDINGS.some((b) => Math.hypot(b.position[0] - x, b.position[1] - z) < 10.5)) continue;
    if (taken.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 7)) continue;
    if (WATER[r.scenery]?.some(([wx, wz, wr]) => Math.hypot(wx - x, wz - z) < wr)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < (marks.includes(o) ? 11 * o.s : 5.5))) continue;
    if (ROADS.some((d) => d.pts.some((p, i) => i > 0 && segDist(x, z, d.pts[i - 1], p) < 4.5))) continue;
    out.push({ id: kind, x, z, s }); n++;
  }
  return out;
}

const Z_MAX = Math.max(...REGIONS.map((r) => r.rect[3])), Z_MIN = Math.min(...REGIONS.map((r) => r.rect[1]));
const RIVER = (() => { const pts: P[] = []; for (let z = Z_MAX + 4; z >= Z_MIN - 4; z -= 6) pts.push([riverX(z), z]); return line(pts); })();
const ROAD_LINES = ROADS.map((r) => line(r.pts)).join('');
/** Far tiles first, so nearer ones cover their slabs. */
const ORDER = [...REGIONS].sort((a, b) => { const [ax, az] = middle(a), [bx, bz] = middle(b); return ax + az - bx - bz; });
const SCENERY = new Map(REGIONS.map((r) => [r.id, r] as const));
const scenery = new Map<string, Placed[]>();
const placed = (id: string) => { let s = scenery.get(id); if (!s) scenery.set(id, (s = sceneryOf(SCENERY.get(id)!))); return s; };

const outline = (r: RegionDef, i: number) => `M${corners(r, i).map(([x, z]) => pt(x, z)).join('L')}z`;

/** The still picture. `built` lists the buildings that stand. */
export function landSvg(state: (id: string) => LandState, built: (id: string) => boolean): string {
  const defs = Object.entries(DEFS).map(([id, g]) => `<g id="mg-${id}">${g}</g>`).join('');
  const tiles = ORDER.map((r) => {
    const st = state(r.id);
    const [a, b] = GROUND[r.scenery];
    const [, e, s, w] = corners(r, 0.9).map(([x, z]) => project(x, z));
    const side = (p: P, q: P, c: string, d: number, h: number) => `<path d="M${n1(p[0])} ${n1(p[1] + d)}L${n1(q[0])} ${n1(q[1] + d)}V${n1(q[1] + d + h)}L${n1(p[0])} ${n1(p[1] + d + h)}z" fill="${c}"/>`;
    const slab = side(w, s, '#8f5d38', 0, SLAB) + side(s, e, '#6d4327', 0, SLAB) + side(w, s, b, 0, 2.4) + side(s, e, b, 0, 2.4);
    const flat = `<g clip-path="url(#mc-${r.id})">${FLOOR[r.scenery] ?? ''}
      <path d="${RIVER}" stroke="#e9dba5" stroke-width="7.6" fill="none"/><path d="${RIVER}" stroke="#46a9d8" stroke-width="5.8" fill="none"/><path d="${RIVER}" stroke="#8fd6ef" stroke-width="1.4" stroke-dasharray="9 13" fill="none"/>
      ${st === 'owned' ? `<path d="${ROAD_LINES}" stroke="#fff4da" stroke-width="3.6" stroke-linejoin="round" stroke-linecap="round" fill="none"/><path d="${ROAD_LINES}" stroke="#5a5f69" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" fill="none"/>` : ''}
      <path d="${line([[RAIL_X, Z_MAX], [RAIL_X, Z_MIN]])}" stroke="#7b5537" stroke-width="3.4" stroke-dasharray="1 1.5" fill="none"/><path d="${line([[RAIL_X, Z_MAX], [RAIL_X, Z_MIN]])}" stroke="#4a4038" stroke-width="1.2" fill="none"/></g>`;
    const things: [number, string][] = placed(r.id).map((p) => { const [u, v] = project(p.x, p.z); return [v, use(p.id, u, v, +p.s.toFixed(2))]; });
    for (const d of BUILDINGS) if ((d.region ?? HOME_REGION) === r.id && built(d.id)) {
      const [u, v] = project(d.position[0], d.position[1]);
      things.push([v, `<g transform="translate(${n1(u)} ${n1(v)})">${house(...(CHAIN[d.chain] ?? DEFAULT_CHAIN), d.id === 'farmhouse' ? 1.25 : 1)}</g>`]);
    }
    // Çınarkent: a teal civic house for each building, bigger for the hall
    if (r.id === CITY_REGION) for (const c of CITY) if (built(c.id)) { const [u, v] = project(c.position[0], c.position[1]); things.push([v, `<g transform="translate(${n1(u)} ${n1(v)})">${house('#fff3da', '#dfc99f', '#1f8f8a', '#176d69', c.hall ? 1 : 1.3)}</g>`]); }
    if (r.id === HOME_REGION) { const [u, v] = project(47, 32); things.push([v, use('flag', u, v, 1.3)]); }
    things.sort((p, q) => p[0] - q[0]);
    const mist = st === 'owned' ? '' : `<path class="mist" d="${outline(r, 0.9)}"/>`;
    return `<g class="mt ${st}" data-land="${r.id}" data-act="rpick" data-arg="${r.id}">${slab}
      <path class="top" d="${outline(r, 0.9)}" fill="${a}"/>${flat}<g class="things">${things.map((t) => t[1]).join('')}</g>${mist}<path class="rim" d="${outline(r, 0.9)}"/></g>`;
  }).join('');
  const clips = REGIONS.map((r) => `<clipPath id="mc-${r.id}"><path d="${outline(r, 0.9)}"/></clipPath>`).join('');
  return `<svg class="map-land" viewBox="${VIEWBOX}" aria-hidden="true"><defs>${defs}${clips}</defs>${tiles}</svg>`;
}

/** One bank of cloud over a hidden region, as big as the tile. */
function clouds(r: RegionDef, st: LandState, k: number): string {
  const [x0, z0, x1, z1] = r.rect, [mx, mz] = middle(r);
  // open land keeps only wisps along its far edges, so its scenery shows
  const spots: P[] = st === 'locked'
    ? [[0, -0.33], [-0.33, 0], [0.33, 0.02], [0.02, 0.33], [-0.02, 0], [-0.28, -0.28], [0.27, 0.28], [0.27, -0.27], [-0.27, 0.27]]
    : [[-0.38, -0.3], [-0.34, 0.36], [0.36, -0.36]];
  const puffs = spots.map(([a, b], i) => {
    const [u, v] = project(mx + a * (x1 - x0), mz + b * (z1 - z0)), s = (st === 'locked' ? 1.15 : 0.7) * (0.9 + ((i * 37 + k * 11) % 10) / 28);
    return `<use href="#mg-cloud" transform="translate(${n1(u)} ${n1(v)}) scale(${s.toFixed(2)})"/>`;
  }).join('');
  return `<g class="mt ${st} bank" data-land="${r.id}" style="--d:${-k * 1.7}s">${puffs}</g>`;
}

/** The moving picture, laid over the still one. */
export function liveSvg(state: (id: string) => LandState, built: (id: string) => boolean): string {
  const parts: string[] = [];
  if (built('rail_station')) {
    const [au, av] = project(RAIL_X, Z_MAX - 6), [bu, bv] = project(RAIL_X, Z_MIN + 6), a = (Math.atan2(bv - av, bu - au) * 180) / Math.PI;
    const car = (x: number, c: string) => `<path d="M${x} -3.4h6.4v3h-6.4z" fill="${c}"/><path d="M${x} -4.4h6.4v1.2h-6.4z" fill="#fff" opacity=".45"/>`;
    parts.push(`<g class="m-train" style="--x0:${n1(au)}px;--y0:${n1(av)}px;--x1:${n1(bu)}px;--y1:${n1(bv)}px"><g transform="rotate(${n1(a)})">${car(-21, '#b5452e')}${car(-14, '#4f86c4')}${car(-7, '#2f7d52')}</g></g>`);
  }
  const seen = (id: string) => state(id) !== 'locked';
  if (seen('plains')) { const [u, v] = project(78, -10); parts.push(`<g data-land="plains" class="mt"><g transform="translate(${n1(u)} ${n1(v - 10.6)}) scale(1.25)"><g class="m-spin"><use href="#mg-sails"/></g></g></g>`); }
  const puff = (land: string, x: number, z: number, up: number, d: number) => { if (!seen(land)) return; const [u, v] = project(x, z); parts.push(`<circle class="m-puff" style="--d:${d}s" cx="${n1(u)}" cy="${n1(v - up)}" r="2.6"/>`); };
  puff('springs', -34, -166, 2, 0); puff('springs', -14, -158, 2, -1.3); puff('springs', -32, -142, 2, -2.4); puff('peak', -72, -70, 11, -0.8);
  // v0.60: turbines turn, the volcano smokes
  if (seen('wind')) for (const [x, z, s] of [[-176, -108, 1.25], [-158, -92, 1.35], [-140, -75, 1.25]]) { const [u, v] = project(x, z); parts.push(`<g data-land="wind" class="mt"><g transform="translate(${n1(u)} ${n1(v - 14 * s)}) scale(${s})"><g class="m-spin"><use href="#mg-rotor"/></g></g></g>`); }
  puff('volcano', 96, -152, 28, -0.5); puff('volcano', 98, -154, 28, -1.9);
  if (seen('coast')) { const [u, v] = project(156, -46); parts.push(`<circle class="m-lamp" cx="${n1(u)}" cy="${n1(v - 17.8)}" r="5"/>`); }
  const banks = ORDER.map((r, k) => { const st = state(r.id); return st === 'owned' ? '' : clouds(r, st, k); }).join('');
  return `<svg class="map-live" viewBox="${VIEWBOX}" aria-hidden="true"><defs><g id="mg-cloud"><path d="M-17 5C-22 5-22-2-16-3C-15-9-7-11-3-7C1-12 11-10 11-4C18-5 21 4 14 5C8 8-10 8-17 5z" fill="#cfdfe6"/><path d="M-16 3C-20 3-20-3-15-3.6C-14-9-7-10.6-3-6.6C1-11.6 10.4-9.6 10.4-4C17-5 18.6 2 13 3C7 5-9 5-16 3z" fill="#fff"/></g></defs>${parts.join('')}${banks}${REGIONS.map((r) => `<path class="mt m-rim" data-land="${r.id}" d="${outline(r, 0.9)}"/>`).join('')}</svg>`;
}
