import { BUILDINGS, CITY, CITY_REGION, HOME_REGION, REGIONS, REGION_MAP, type RegionDef, type RegionScenery } from '../data';
import { AROUND, TURKIYE } from './turkiye';

/**
 * The painted map (v0.63): Türkiye itself, cut into the game's regions. Each
 * region is the part of the country nearest to its place, painted in its own
 * ground with its landmark on it. Land that is not owned yet looks like the
 * bare paper of an old map, so the country fills with colour as it is bought.
 *
 * Two pictures lie on top of each other: `landSvg` never moves, so the browser
 * paints it once; `liveSvg` holds the few things that do (train, ferry, balloons, sails, steam, clouds).
 */

export type P = [number, number];
/** Thickness of the country's edge. */
const SLAB = 8;
const WEST = 25.1, EAST = 45.3, NORTH = 42.55, SOUTH = 35.62;
const KX = 30, KY = 41;
/** Longitude, latitude → map (u right, v down). */
export const project = (lon: number, lat: number): P => [(lon - WEST) * KX, (NORTH - lat) * KY];
const n1 = (n: number) => n.toFixed(1).replace(/\.0$/, '');
const path = (pts: readonly P[]) => `M${pts.map(([u, v]) => `${n1(u)} ${n1(v)}`).join('L')}z`;

/** Picture bounds, in map units. */
export const FRAME = { x: 0, y: 0, w: (EAST - WEST) * KX, h: (NORTH - SOUTH) * KY + SLAB };
const VIEWBOX = [FRAME.x, FRAME.y, FRAME.w, FRAME.h].map(n1).join(' ');

const COUNTRY: P[][] = TURKIYE.map((r) => r.map(([lon, lat]) => project(lon, lat)));
const COUNTRY_PATH = COUNTRY.map(path).join('');
const AROUND_PATH = AROUND.map((r) => path(r.map(([lon, lat]) => project(lon, lat)))).join('');

const inside = (ring: readonly P[], u: number, v: number) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i], [c, d] = ring[j];
    if (b > v !== d > v && u < ((c - a) * (v - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};
/** Whether a map point is on Turkish soil. */
export const onLand = (u: number, v: number): boolean => COUNTRY.some((r) => inside(r, u, v));

/** A region's share of the country: everything nearer to it than to any other place (cut to the coast when drawn). */
function shareOf(r: RegionDef): P[] {
  const [cu, cv] = project(...r.geo);
  let poly: P[] = [[-20, -20], [FRAME.w + 20, -20], [FRAME.w + 20, FRAME.h + 20], [-20, FRAME.h + 20]];
  for (const o of REGIONS) {
    if (o.id === r.id) continue;
    const [ou, ov] = project(...o.geo), nu = ou - cu, nv = ov - cv, lim = (ou * ou + ov * ov - cu * cu - cv * cv) / 2;
    const side = ([u, v]: P) => u * nu + v * nv - lim;
    const cut: P[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], sa = side(a), sb = side(b);
      if (sa <= 0) cut.push(a);
      if (sa <= 0 !== sb <= 0) { const k = sa / (sa - sb); cut.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
    });
    poly = cut;
  }
  return poly;
}
const SHARES = new Map(REGIONS.map((r) => [r.id, shareOf(r)] as const));
/** Whether a map point belongs to the region. */
export const inShare = (r: RegionDef, u: number, v: number): boolean => onLand(u, v) && inside(SHARES.get(r.id)!, u, v);

/** The pin hangs under the landmark. */
const PIN_DROP = 13;
/** Where a region's pin stands, in percent of the picture. */
export function pinAt(r: RegionDef): { left: number; top: number } {
  const [u, v] = project(...r.geo);
  return { left: (u / FRAME.w) * 100, top: ((v + PIN_DROP) / FRAME.h) * 100 };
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
  cottage: house('#f3e5c8', '#d9c49d', '#c8553a', '#a03f2a'),
  cabin: house('#a8744a', '#855836', '#5d8a4a', '#466e38', 0.95),
  stone: house('#dccfb6', '#b9aa8f', '#a65a44', '#81402f', 1.1),
  millbase: `${shade(4.4)}<path d="M-3 0L-2-9h4L3 0C1.6 1-1.6 1-3 0z" fill="#f3e8d2"/><path d="M.6.7L.6-9H2L3 0C2.2.5 1.4.7.6.7z" fill="#d6c7a6"/><path d="M-2.7-8.8L0-12.6L2.7-8.8z" fill="#c8553a"/>`,
  sails: `<g stroke="#5d3d24" stroke-width=".5" fill="#fff8ec"><path d="M0 0V-6.4h1.7V-1.6zM0 0H6.4V1.7H1.6zM0 0V6.4h-1.7V1.6zM0 0H-6.4V-1.7H-1.6z"/></g><circle r=".9" fill="${INK}"/>`,
  lighthouse: `${shade(3)}<path d="M-2.2 0L-1.4-12h2.8L2.2 0z" fill="#fff"/><path d="M-2-3L-1.8-6h3.6L2-3zM-1.6-9L-1.4-12h2.8L1.6-9z" fill="#d2402f"/><path d="M-1.2-12h2.4v-2.4h-2.4z" fill="#ffe27a"/><path d="M-1.8-14.4L0-16.6L1.8-14.4z" fill="${INK}"/>`,
  hoodoo: `${shade(3)}<path d="M-2.6 0C-2-4-1.6-7-.8-9.6h1.6C1.6-7 2-4 2.6 0C1 1-1 1-2.6 0z" fill="#e6a878"/><path d="M.6-9.6H.8C1.6-7 2-4 2.6 0C2 .5 1.2.7.6.7z" fill="#c67f52"/><path d="M-2.2-9.4L0-13L2.4-9.4C1-8.6-1-8.6-2.2-9.4z" fill="#7b4a35"/>`,
  crane: `${shade(3)}<path d="M-.7 0h1.4v-13h-1.4z" fill="#f0a92c"/><path d="M-4-13h11v1.4h-11z" fill="#f0a92c"/><path d="M5.4-11.6v5" stroke="${INK}" stroke-width=".4"/><path d="M3.8-6.6h3.2v2h-3.2z" fill="#fff"/><path d="M-4-13h2v3h-2z" fill="#8b6a3a"/>`,
  block: `${shade(3)}<path d="M-3-1.6L0 0V-3L-3-4.6z" fill="#fff"/><path d="M0 0L3-1.6V-4.6L0-3z" fill="#d5d3cd"/><path d="M-3-4.6L0-6.1L3-4.6L0-3z" fill="#f6f5f1"/>`,
  mountain: `<path d="M-23 4L-9-19L-3-13L4-30L13-14L17-18L28 4C12 10-10 10-23 4z" fill="#8ea6bf"/><path d="M4-30L13-14L17-18L28 4C20 7 12 8 6 8.4L9-4L3-10z" fill="#6d86a3"/><path d="M-9-19L-3-13L4-30L13-14L9-10L6-14L2-9L-2-12L-6-8L-9-11L-14-11z" fill="#fff"/>`,
  fall: `<path d="M-17 4L-15-13L-7-19L6-18L15-12L18 4C8 9-8 9-17 4z" fill="#7d8b80"/><path d="M6-18L15-12L18 4C13 6.5 9 7.4 4 7.8z" fill="#5d6d64"/><path d="M-15-13L-7-19L6-18L15-12L4-10L-5-10z" fill="#63a559"/><path d="M-4-10.4L3-10.4L5 7H-6z" fill="#c9f0fa"/><path d="M-2-10L-3 7M1-10L2 7" stroke="#fff" stroke-width="1"/>`,
  // ---- v0.60: the far lands
  ...Object.fromEntries([['ball1', '#e2483d', '#ffd45c'], ['ball2', '#2f86c9', '#fff'], ['ball3', '#7a4fb0', '#f3a3c8']].map(([id, a, b]) => [id, `<ellipse cx="0" cy=".4" rx="3" ry="1.2" fill="#1d3a16" opacity=".16"/><path d="M-1.4-10.4L-.8-7.6M1.4-10.4L.8-7.6" stroke="${INK}" stroke-width=".3"/><path d="M-1-7.8h2v1.8h-2z" fill="#8a5a33"/><path d="M0-22.4C5-22.4 6.6-18.4 5.4-15.4C4.4-13 2.6-11.6 1.4-10.2h-2.8C-2.6-11.6-4.4-13-5.4-15.4C-6.6-18.4-5-22.4 0-22.4z" fill="${a}"/><path d="M0-22.4C2-22 2.8-18.4 2.3-15.4C1.9-13 1-11.6.6-10.2h-1.2C-1-11.6-1.9-13-2.3-15.4C-2.8-18.4-2-22 0-22.4z" fill="${b}"/>`])),
  stilt: `<path d="M-3.6-2.6V1M0-1V2.4M3.6-2.6V1" stroke="#5d3d24" stroke-width=".7"/><path d="M-4.6-2.8L0-.4L4.6-2.8L0-5.2z" fill="#c98a4f"/><path d="M-3-3.4L0-1.8V-5.2L-3-6.8z" fill="#d6a868"/><path d="M0-1.8L3-3.4V-6.8L0-5.2z" fill="#b08248"/><path d="M-4-6.2L0-11L4-6.2L0-4.2z" fill="#e0bc62"/><path d="M0-11L4-6.2L0-4.2z" fill="#bd9540"/>`,
  flamingo: `<path d="M-.2 0V-2.6M.6 0V-2.6" stroke="#d9607f" stroke-width=".35"/><ellipse cx=".2" cy="-3.2" rx="1.7" ry="1.1" fill="#f59ab2"/><path d="M-1.2-3.4C-2.8-4.4-1-5.6-1.8-6.8C-2.2-7.4-3-7-3-6.4" stroke="#f59ab2" stroke-width=".6" fill="none"/><path d="M-3-6.6l-.5.9h.7z" fill="${INK}"/>`,
  turbine: `${shade(2.4)}<path d="M-.7 0L-.3-14h.6L.7 0z" fill="#fff" stroke="#b9c6c6" stroke-width=".25"/><circle cx="0" cy="-14" r=".9" fill="#dfe8e8"/>`,
  rotor: `<g fill="#fff" stroke="#b9c6c6" stroke-width=".25"><path d="M-.4 0L0-7.4L.6 0z"/><path d="M-.4 0L0-7.4L.6 0z" transform="rotate(120)"/><path d="M-.4 0L0-7.4L.6 0z" transform="rotate(240)"/></g>`,
  camel: `${shade(2)}<path d="M-1.6 0V-2M-.8 0V-2M.9 0V-2M1.6 0V-2" stroke="#a87b45" stroke-width=".45"/><path d="M-2-2C-1.8-3.2-.8-4.8 0-4.6C.8-4.8 1.6-3.2 2-2.8L2.8-4.8L3.8-4.6L2.8-1.8z" fill="#c99a62"/><path d="M-.8-4.3h1.6v1.4h-1.6z" fill="#d2483a"/>`,
  giant: `${shade(5, 2)}<path d="M-1.6 0L-.9-11h1.8L1.6 0z" fill="#9a5636"/><path d="M-5-8L0-15L5-8z" fill="#2f6b3a"/><path d="M-4.2-12L0-19L4.2-12z" fill="#3c7f42"/><path d="M-3-16L0-23L3-16z" fill="#549a50"/>`,
  dome: `${shade(6, 2.6)}<path d="M-5 0v-4.6h10V0C3 1.8-3 1.8-5 0z" fill="#f6f2e8"/><path d="M1 1.2v-5.8h4V0C4 .9 2.4 1.2 1 1.2z" fill="#d6cfbf"/><path d="M-5.2-4.6C-5.2-12 5.2-12 5.2-4.6C3-3-3-3-5.2-4.6z" fill="#6f8fc0"/><path d="M.6-10.2C1.8-9 2.4-6 2.4-3.6L3.8-3.9C3.8-6.6 3-9 2-9.8z" fill="#2c3650"/>`,
  // ---- v0.63: Türkiye
  bridge: `<path d="M-15-1.4C-7-3.6 7-3.6 15-1.4" stroke="#6b7680" stroke-width="1.7" fill="none"/><path d="M-15-2C-7-4.2 7-4.2 15-2" stroke="#fff" stroke-width=".5" fill="none"/><path d="M-8.6 1.6V-13.4M8.6 1.6V-13.4" stroke="#e9edf0" stroke-width="1.5"/><path d="M-8 1.6V-13.4M9.2 1.6V-13.4" stroke="#a8b4bc" stroke-width=".5"/><path d="M-15-1.8L-8.6-13C-5-3.6 5-3.6 8.6-13L15-1.8" stroke="#d2402f" stroke-width=".7" fill="none"/><path d="${[-6.4, -4.2, -2, 0, 2, 4.2, 6.4].map((x) => `M${x}-3.7V${n1(-5.4 - (x * x) / 8.6)}`).join('')}" stroke="#d2402f" stroke-width=".3"/>`,
  mosque: `${shade(8, 3)}<path d="M-5.6 0v-5h11.2v5C3 1.4-3 1.4-5.6 0z" fill="#f5efe1"/><path d="M1 1v-6h4.6v5C4.4.6 2.6 1 1 1z" fill="#d6ccb6"/><path d="M-4.8-5C-4.8-7.6-2.6-8-2.6-8h5.2S4.8-7.6 4.8-5z" fill="#8296a8"/><path d="M-3.4-7.6C-3.4-12.6 3.4-12.6 3.4-7.6z" fill="#6f8699"/><path d="M0-11.2v-1.6" stroke="#e9b93a" stroke-width=".6"/><path d="M-1 1.1v-2.8a1 1 0 0 1 2 0V1z" fill="#2d6b72"/><path d="M-3.8-1.6v-1.2M3.4-1.6v-1.2" stroke="#6fa6b6" stroke-width=".9"/><path d="M-7 .4V-13M7 .4V-13" stroke="#f8f4ea" stroke-width="1.2"/><path d="M-8-9h2M6-9h2" stroke="#d8c27a" stroke-width=".8"/><path d="M-7.8-13L-7-16.4L-6.2-13zM6.2-13L7-16.4L7.8-13z" fill="#5f7689"/>`,
  galata: `${shade(3)}<path d="M-2.2 0L-1.9-9h3.8L2.2 0C1 .9-1 .9-2.2 0z" fill="#dcc7a0"/><path d="M.5.7L.6-9h1.3L2.2 0C1.8.4 1 .6.5.7z" fill="#b89f74"/><path d="M-2.4-9h4.8v-2.2h-4.8z" fill="#efe0bf"/><path d="M-2.8-11L0-16.6L2.8-11z" fill="#4c6a86"/><path d="M-.6-3v-1.4M-.6-6.4v-1.4" stroke="${INK}" stroke-width=".7"/>`,
  mevlana: `${shade(8, 3)}<path d="M-7 0v-4.6H7V0C4 1.4-4 1.4-7 0z" fill="#efe3c6"/><path d="M2 1.1v-5.7h5V0C5.6.7 3.8 1 2 1.1z" fill="#d0bf98"/><path d="M-5.4-4.6v-5h5.6v5z" fill="#2fb3a4"/><path d="M-4.2-4.6v-5M-2.6-4.6v-5M-1-4.6v-5" stroke="#1c8a80" stroke-width=".5"/><path d="M-6-9.4L-2.6-15.4L.8-9.4z" fill="#23a092"/><path d="M-2.6-15.4L.8-9.4h-2.4z" fill="#167c72"/><path d="M1-4.6C1-7.6 5.4-7.6 5.4-4.6z" fill="#7d93a5"/><path d="M6.6 0V-12.4" stroke="#f8f4ea" stroke-width="1"/><path d="M5.8-12.4l.8-2.8l.8 2.8z" fill="#5f7689"/>`,
  konak: `${shade(6.4, 2.6)}<path d="M-4.6-.8L0 1.4V-3L-4.6-5.2z" fill="#d8cbb2"/><path d="M0 1.4L4.6-.8V-5.2L0-3z" fill="#b9a988"/><path d="M-5.2-4.9L0-2.4V-7.4L-5.2-9.9z" fill="#fffaf0"/><path d="M0-2.4L5.2-4.9V-9.9L0-7.4z" fill="#e0d4bc"/><path d="M-5.2-4.9L0-2.4L5.2-4.9M-5.2-9.9V-4.9M0-7.4V-2.4M5.2-9.9V-4.9" stroke="#6b4022" stroke-width=".6" fill="none"/><path d="M-3.8-6.2v-1.9M-1.6-5.2v-1.9M1.6-5.2v-1.9M3.8-6.2v-1.9" stroke="#4d7f96" stroke-width="1"/><path d="M-6.4-9.8L0-14L6.4-9.8L0-6.6z" fill="#c8553a"/><path d="M0-14L6.4-9.8L0-6.6z" fill="#a03f2a"/>`,
  akdamar: `<ellipse cx="0" cy=".6" rx="9" ry="3.2" fill="#d9ceb0"/><ellipse cx="0" cy="0" rx="8" ry="2.7" fill="#8cc46a"/><path d="M-3.4-.4v-5.2L0-7.4L3.4-5.6v5.2C1.6.4-1.6.4-3.4-.4z" fill="#d18e62"/><path d="M.6.1v-7.2L3.4-5.6v5.2z" fill="#a9683f"/><path d="M-1.8-6.4v-3h3.6v3z" fill="#dda078"/><path d="M-2.4-9.2L0-13.8L2.4-9.2z" fill="#a8583c"/><circle cx="-5.6" cy="-1.8" r="1.6" fill="#f2b8cb"/><circle cx="5.8" cy="-1.4" r="1.4" fill="#f2b8cb"/>`,
  nemrut: `<path d="M-19 3L-3-16L2-16L19 3C10 7-10 7-19 3z" fill="#d9c9a4"/><path d="M0-16h2L19 3C14 5.4 9 6 5 6.2z" fill="#b8a57c"/>${[[-11, 6, 'c'], [-3.6, 8, 'h'], [4, 8, 'c'], [11.4, 6, 'h']].map(([x, y, k]) => `<g transform="translate(${x} ${y})"><path d="M-2.9 0V-4.6C-2.9-7.4 2.9-7.4 2.9-4.6V0C1.6 1.2-1.6 1.2-2.9 0z" fill="#f0e4c6"/><path d="M.9.8V-6.3C2-6 2.9-5.4 2.9-4.6V0C2.4.5 1.6.7.9.8z" fill="#cdbb92"/>${k === 'c' ? '<path d="M-3-5.4L-.2-11L2.8-5.4C1.6-6.6-1.8-6.6-3-5.4z" fill="#e3d4b0"/>' : '<path d="M-3.3-4.6C-3.8-8.8 3.8-8.8 3.3-4.6C2-6-2-6-3.3-4.6z" fill="#c4b083"/>'}<path d="M-1.8-3.7h1.2M.8-3.7H2" stroke="${INK}" stroke-width=".7"/><path d="M.1-3.4V-1.9H-.6" stroke="#9c8a60" stroke-width=".5" fill="none"/><path d="M-1-.6H1.2" stroke="#8c6f4c" stroke-width=".6"/></g>`).join('')}`,
  bodrum: `${shade(8, 3)}${[[-3.6, -2.4, 0.9], [3.8, -2.6, 1], [-0.2, 0.6, 1.05]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-3.4-1.2L0 .5V-4.6L-3.4-6.3z" fill="#fff"/><path d="M0 .5L3.4-1.2V-6.3L0-4.6z" fill="#d7e2ea"/><path d="M-3.4-6.3L0-8L3.4-6.3L0-4.6z" fill="#f4f8fa"/><path d="M-2.4-2v-1.9l1.1.5v1.9z" fill="#2f86c9"/><path d="M1.2 0V-2.4L2.4-3V-.7z" fill="#2468a8"/></g>`).join('')}<circle cx="-2.8" cy="-3.4" r="1.2" fill="#d83a86"/><circle cx="-1.7" cy="-4.2" r=".9" fill="#ef62a4"/><circle cx="5" cy="-4.6" r="1.1" fill="#d83a86"/>`,
  cable: `<path d="M-20 3L-20-3M-3-6V-13" stroke="#5b6670" stroke-width=".9"/><path d="M-20-3C-14-6-9-10-3-13C1-17 3-21 5-25" stroke="${INK}" stroke-width=".45" fill="none"/>`,
  ski: `<path d="M0-3.8v2" stroke="${INK}" stroke-width=".4"/><path d="M-1.6-2h3.2v2.6h-3.2z" fill="#d2402f"/><path d="M-1.6-1.4h3.2v1.1h-3.2z" fill="#d7eef6"/>`,
  agri: `<path d="M9 5L19-9L23-5L32 5C24 9 14 9 9 5z" fill="#7d8a97"/><path d="M15.2-3.6L19-9L23-5L24.4-3.4L21-1.6L19-3.4L17-1.8z" fill="#fff"/><path d="M-26 5L-7-24L-3-27.6L2-24L23 5C10 12-12 12-26 5z" fill="#8c98a4"/><path d="M-3-27.6L2-24L23 5C15 9 7 10.2 0 10.4L4-4L-1-14z" fill="#66727f"/><path d="M-15.4-11.2L-7-24L-3-27.6L2-24L11.4-11L7-7.6L4-12L0-6.4L-4-11.6L-8-6.6L-11-11z" fill="#fff"/><path d="M-3-27.6L2-24L11.4-11L7-7.6L4-12L1-8z" fill="#dce9f3"/>`,
  truva: `${shade(7, 2.6)}<path d="M-6-.4h11.4v1.4H-6z" fill="#7a4a2a"/><circle cx="-4.4" cy="1.2" r="1.3" fill="#5d3820"/><circle cx="4" cy="1.2" r="1.3" fill="#5d3820"/><path d="M-4.4 0V-5M-2.4 0V-5M2.4 0V-5M4 0V-5" stroke="#a06a3c" stroke-width="1.2"/><path d="M-5-4.4h8.4L6-11.2L9.4-10.4L9-8.6L7-8.4L5-3.6C2-2.4-3-2.4-5-4.4z" fill="#c98a4f"/><path d="M-5-4.4C-6-8.6-1.6-9.4 1.8-8.2L5.6-13L7-11L3.4-4.4z" fill="#dba266"/><path d="M1.4-8.4L5.4-13.6L6-12L2.8-7.2z" fill="#7a4a2a"/><path d="M-5-5.6L-7-3" stroke="#7a4a2a" stroke-width=".9"/><path d="M-3-5.4h1.6M.2-5.4h1.6" stroke="#6b4022" stroke-width=".8"/>`,
  celsus: `${shade(9, 3)}<path d="M-8.4 1.2h16.8l1 1.4H-9.4z" fill="#d9cdb0"/><path d="M-7.6 1.2V-6.6h15.2v7.8z" fill="#cbb98f"/><path d="M-6.4-6.6v-6h12.8v6z" fill="#d6c6a0"/><path d="M-5.6 1.2V-4h1.8v5.2M-.9 1.2V-4.6H.9v5.8M3.8 1.2V-4h1.8v5.2" fill="#5a4632"/><path d="M-4.4-7.6v-3h1.5v3M-.8-7.6v-3.2H.8v3.2M2.9-7.6v-3h1.5v3" fill="#6f583f"/><path d="M-7 1.2V-6.4M-2.4 1.2V-6.4M2.4 1.2V-6.4M7 1.2V-6.4M-5.6-7V-12.4M-1.8-7V-12.4M1.8-7V-12.4M5.6-7V-12.4" stroke="#fdf6e4" stroke-width="1.1"/><path d="M-8.4-7.4h16.8v1.3H-8.4zM-7-13.4H7v1.2H-7z" fill="#f6ecd2"/><path d="M-2.6-13.2L0-15.4L2.6-13.2z" fill="#efe2c2"/>`,
  mardin: `${shade(10, 3.6)}<path d="M-9-7C-7-13 7-13 9-7L11 1H-11z" fill="#c9a266"/><path d="M-5-11.4V-15H5v3.6z" fill="#d9b97e"/><path d="M-5-15v-1.2h1.6V-15M-1.6-15v-1.2H0V-15M2-15v-1.2h1.6V-15" stroke="#d9b97e" stroke-width="1"/><path d="M2-16v-3.4l3.4 1.1L2-17.4" fill="#d2402f" stroke="${INK}" stroke-width=".3"/>${[[-6, -5], [-1, -6], [4.4, -5.2], [-8, 0], [-2.8, 0], [2.6, 0], [7.6, 0]].map(([x, y], i) => `<path d="M${x - 2.4} ${y + 1.4}v-4.6h4.8v4.6z" fill="${i % 2 ? '#f0d29a' : '#e6c284'}"/><path d="M${x + 1.2} ${y + 1.4}v-4.6h1.2v4.6z" fill="#bd9355"/><path d="M${x - 1.3} ${y - 0.2}v-1.6M${x + 0.3} ${y - 0.2}v-1.6" stroke="#5f4a34" stroke-width=".7"/>`).join('')}`,
  harran: `${shade(9, 3)}${[[-5, -2, 0.9], [4.6, -2.2, 0.95], [-0.4, -1.6, 1.15], [-7, 1, 0.75], [6.6, 1.2, 0.8]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-3.2.6V-2C-3-7-1-10 0-10S3-7 3.2-2V.6C1.6 1.6-1.6 1.6-3.2.6z" fill="#dfae72"/><path d="M.8 1.3C1-4 .8-8 0-10C1-10 3-7 3.2-2V.6C2.6 1 1.6 1.2.8 1.3z" fill="#bb8549"/><path d="M-1.1 1.2v-2.6a1 1 0 0 1 1.8 0V1.3z" fill="#5a3a24"/></g>`).join('')}`,
  sleigh: `<path d="M-8.4-1V-3M-6.6-1V-3M-4.4-1V-3M-3-1V-3" stroke="#6b4022" stroke-width=".7"/><path d="M-9-3C-9-5.4-3-5.4-2.6-3.4zM-9-3.4L-10.8-7L-12.6-5.8L-11-3.8z" fill="#8a5a36"/><path d="M-2.4-3.2H2" stroke="${INK}" stroke-width=".4"/><path d="M1.6-1C1-4.4 3-3.4 6-3.4S9-6 9.6-6.2L9.2-1z" fill="#d2402f"/><path d="M.6.2h9.2" stroke="#7a4a2a" stroke-width=".8"/><circle cx="5" cy="-5" r="1.1" fill="#f0c49c"/><path d="M3.8-3.2h2.6v-1.4H3.8z" fill="#2f6f9a"/>`,
  kangal: `${shade(4, 1.4)}<path d="M-3.2 0V-3M-2 0V-3M1.8 0V-3M3 0V-3" stroke="#c79a60" stroke-width="1"/><path d="M-3.8-2.4C-4-5 3-5.4 3.6-4.6L4.4-7.4L7-6.6L7-5L5-4.4L3.6-2.2z" fill="#e2bd86"/><path d="M4.2-7.6L5-6.6L4.4-5zM5.8-6.7L7.4-6.2L7.2-4.8L5.6-4.8z" fill="#33291f"/><path d="M-3.8-3.4C-6-4-5.6-6.8-4-6.4" stroke="#e2bd86" stroke-width="1" fill="none"/><path d="M3.6-4.8l1.2.7" stroke="#d2402f" stroke-width=".7"/>`,
  pools: `${[[-6, -5, 6], [5, -6.4, 5.4], [0, -1.4, 7], [-10, 0.6, 5], [9.6, -0.6, 5.2], [1, 4, 6.4]].map(([x, y, w]) => `<path d="M${x - w} ${y}C${x - w} ${y + 4} ${x + w} ${y + 4} ${x + w} ${y}z" fill="#dfeae8"/><ellipse cx="${x}" cy="${y}" rx="${w}" ry="${n1(w * 0.36)}" fill="#fff"/><ellipse cx="${x}" cy="${n1(+y + 0.1)}" rx="${n1(w * 0.82)}" ry="${n1(w * 0.26)}" fill="#5fd0dc"/><ellipse cx="${n1(+x - w * 0.2)}" cy="${y}" rx="${n1(w * 0.4)}" ry="${n1(w * 0.11)}" fill="#b2f0f2"/>`).join('')}`,
  steps: `<path d="M-13-1L0-8L13-1L0 6z" fill="#cfc9ba"/><path d="M-13-1L0 6V8.4L-13 1.4zM13-1L0 6V8.4L13 1.4z" fill="#a9a292"/><path d="M-9.6-1.4L0-6.6L9.6-1.4L0 3.8z" fill="#efece4"/><path d="M-6-1.8L0-5L6-1.8L0 1.4z" fill="#d3cdbf"/><path d="M-3.2-2.2L0-3.9L3.2-2.2L0-.5z" fill="#fff"/>`,
  rows: `${[-7, -4.2, -1.4, 1.4, 4.2, 7].map((y, i) => `<path d="M${n1(-12 + Math.abs(y) * 0.5)} ${y * 0.55}h${n1(24 - Math.abs(y))}" stroke="${i % 2 ? '#8d63cf' : '#a886e4'}" stroke-width="2" stroke-linecap="round" stroke-dasharray=".1 2.3"/>`).join('')}`,
  vines: `${[-6, -3, 0, 3, 6].map((y) => `<path d="M${n1(-11 + Math.abs(y) * 0.5)} ${y * 0.6}h${n1(22 - Math.abs(y))}" stroke="#5f8a35" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="1.2 2.4"/><path d="M${n1(-9.6 + Math.abs(y) * 0.5)} ${n1(y * 0.6 + 0.9)}h${n1(20 - Math.abs(y))}" stroke="#7d3f8c" stroke-width="1" stroke-linecap="round" stroke-dasharray=".1 3.5"/>`).join('')}`,
  wheat: `<path d="M-12-1L0-6L12-1L0 4z" fill="#f2d468"/><path d="M-9-1.2L2 3M-6-2.4L5 1.8M-3-3.6L8 .4" stroke="#d1a336" stroke-width=".9"/>`,
  tea: `${[-3, 0, 3].map((y) => `<path d="M${-9 + Math.abs(y)} ${y}q${9 - Math.abs(y)}-3.4 ${18 - 2 * Math.abs(y)} 0" stroke="#3f8f43" stroke-width="2.2" stroke-linecap="round" fill="none"/>`).join('')}`,
  paddy: `<path d="M-13-1L-1-7L13-2L1 5z" fill="#6c9c3f"/><path d="M-11-1L-1.4-5.8L4-3.8L-5.6 1zM-4 1.7L5.4-3.3L11-1.8L1 3.9z" fill="#9adbe2"/><path d="M-8.4-1.2l1 0M-5-2.8l1 0M-1.4-4l1 0M-5.4-.4l1 0M-.6 1.4l1 0M3.4-.6l1 0M6.6-1.6l1 0M2 2l1 0" stroke="#4f9a3c" stroke-width="1.2"/>`,
  lake: `<path d="M-15-2C-13-8-4-6 0-8S10-9 13-5C16-1 12 1 9 4S-2 8-6 5S-17 3-15-2z" fill="#f1dfa6"/><path d="M-13.6-2C-11.6-7-3.6-5 0-6.8S9.6-7.8 12-4.4C14.6-1 11 0 8 3S-2 6.6-5.4 4S-15.4 2.4-13.6-2z" fill="#4fb2dc"/><path d="M-9-2.4C-6-5-1-3 2-4.4S8-5 9-3S5 2 1 3S-12 1-9-2.4z" fill="#7ccbea"/>`,
  frozen: `<ellipse cx="0" cy="0" rx="14" ry="6.4" fill="#fff"/><ellipse cx="0" cy="0" rx="12.4" ry="5.4" fill="#bfe6f5"/><path d="M-6-2L0 0L5-2.6M0 0L-1 4M0 0L7 2" stroke="#fff" stroke-width=".6" fill="none"/>`,
  marsh: `<ellipse cx="0" cy="0" rx="14" ry="6.4" fill="#d9d59c"/><ellipse cx="0" cy="0" rx="12.6" ry="5.4" fill="#64b8a8"/><ellipse cx="-2" cy="-1" rx="7" ry="2.6" fill="#8fd2c0"/><path d="M-11 1V-5M-10 2V-3.4M10.6 1V-5M9.6 2V-3.6" stroke="#5d8a3a" stroke-width=".7"/><path d="M-11-4.4V-6.4M10.6-4.4V-6.4" stroke="#7a4a2a" stroke-width="1.1"/>`,
  farm: `<path d="M-13 0L-4-4.4L3-1L-6 3.6z" fill="#8a5a35"/><path d="M-10 0L-2.8-3.4M-7.6 1.2L-.4-2.2M-5.2 2.4L2-1" stroke="#e8bd45" stroke-width="1.3"/>`,
  ferry: `<path d="M-8-.6h16L6.4 2h-13z" fill="#23486b"/><path d="M-6-.6v-2.4H5.6v2.4z" fill="#fff"/><path d="M-3.4-3v-1.8h6.4V-3z" fill="#fff"/><path d="M-.8-4.8v-2.8h2v2.8z" fill="#e9b93a"/><path d="M-4.8-1.8h9.4" stroke="#5f8fa6" stroke-width=".8" stroke-dasharray="1.2 .8"/>`,
  banner: `<path d="M0 0V-9" stroke="${INK}" stroke-width=".8"/><path d="M.3-9L6-7.2L.3-5z" fill="#d2402f"/>`,
  hall: `${shade(9, 3.4)}<path d="M-8-1V-7.6h16V-1C4 1.6-4 1.6-8-1z" fill="#fff3da"/><path d="M3 .8V-7.6h5V-1C6.6-.1 5 .5 3 .8z" fill="#dfc99f"/><path d="M-9-7.4L0-12L9-7.4z" fill="#1f8f8a"/><path d="M0-12L9-7.4H3z" fill="#176d69"/><path d="M-2-11v-6h4v6z" fill="#fff3da"/><circle cx="0" cy="-14.4" r="1.3" fill="#fff" stroke="${INK}" stroke-width=".4"/><path d="M-2.8-17L0-20.4L2.8-17z" fill="#1f8f8a"/><path d="M0-20.4V-24.4L3.6-23.2L0-22z" fill="#d2402f" stroke="${INK}" stroke-width=".3"/><path d="M-5.6-2.4v-2.6M-3-1.8v-2.6M5.6-2.4v-2.6" stroke="#4d7f96" stroke-width="1.2"/><path d="M-1.2.9V-3a1.2 1.2 0 0 1 2.4 0V.8z" fill="#6b4022"/>`,
};

const use = (id: string, u: number, v: number, s = 1, extra = '') => `<use href="#mg-${id}" transform="translate(${n1(u)} ${n1(v)})${s === 1 ? '' : ` scale(${s})`}"${extra}/>`;

// -------------------------------------------------------------- composition --

const GROUND: Record<RegionScenery, [string, string]> = {
  home: ['#a5da6d', '#83c353'], city: ['#ddd3bd', '#bfb196'], plains: ['#e9d27a', '#cfb150'], forest: ['#6fb562', '#4c964c'], lake: ['#a8dd8c', '#7fc275'], highland: ['#b4d48a', '#93b579'],
  vineyard: ['#c8cf83', '#a3b063'], canyon: ['#e8a878', '#cc8250'], falls: ['#8fce8c', '#62ad79'], peak: ['#cfe0c4', '#a5bf9c'], coast: ['#f3e2ae', '#dcc383'],
  paddy: ['#a9d977', '#83bb58'], quarry: ['#ddd9b8', '#b9b48c'], springs: ['#dfe9d2', '#b9cbb0'],
  lavender: ['#c3cf86', '#9db05f'], balloons: ['#f3d9b2', '#dcb488'], ruins: ['#d3d694', '#b0b56c'], marsh: ['#a5cf86', '#7dae66'], castle: ['#ecd195', '#caa962'], wind: ['#b6cf96', '#93b07a'],
  glacier: ['#e4eff2', '#bfd3dc'], volcano: ['#bfc79a', '#98a274'], isles: ['#b9d88f', '#8fb56a'], desert: ['#f4d48c', '#dcb263'], sequoia: ['#7db865', '#588f4a'], observatory: ['#c9d6d2', '#9fb0b4'],
};

/** Landmarks round a region's place: [glyph, right, down, scale]. The first one is what the place is known for. */
type Mark = [string, number, number, number];
const MARKS: Record<RegionScenery, Mark[]> = {
  home: [['farm', 9, -16, 1.1], ['cottage', -4, -5, 1.45], ['hay', 17, -5, 1.2], ['tree', -15, -6, 1.2], ['tree', -12, -16, 1]],
  city: [['hall', 0, -5, 1.3], ['cottage', -16, -6, 0.95], ['cottage', 16, -6, 0.95], ['tree', -24, -4, 1.1], ['tree', 24, -5, 1.1]],
  plains: [['wheat', 19, -6, 1.1], ['mevlana', -3, -4, 1.35], ['wheat', -22, -3, 1], ['millbase', 24, -13, 1.15], ['hay', -20, -14, 1.2]],
  forest: [['konak', 1, -3, 1.35], ['pine', -14, -6, 1.3], ['pine', 15, -5, 1.35], ['pine', 23, -8, 1.15], ['pine', -22, -5, 1.15], ['pine', 30, -3, 1]],
  lake: [['lake', 0, -4, 1.9], ['akdamar', 2, -4, 1.15], ['boat', -15, -1, 1], ['boat', 17, -9, 0.8]],
  highland: [['tea', 16, -8, 1], ['cabin', -5, -4, 1.3], ['cabin', 7, -11, 1.05], ['pine', -18, -5, 1.25], ['pine', -25, -9, 1.05], ['sheep', 21, 0, 1.4]],
  vineyard: [['vines', -9, -4, 0.95], ['stone', 6, -7, 1], ['cypress', 15, -5, 1], ['cypress', 19, -3, 0.85]],
  canyon: [['nemrut', 0, -13, 1.05], ['rock', -23, -4, 1.1], ['rock', 23, -6, 1]],
  falls: [['fall', 0, -7, 0.85], ['tree', -18, -6, 1], ['tree', 18, -6, 1]],
  peak: [['mountain', 0, -8, 0.8], ['cable', 0, -5, 0.8], ['snowpine', -19, -2, 0.95], ['snowpine', 19, -4, 1]],
  coast: [['bodrum', 1, -4, 1.1], ['lighthouse', 17, -7, 0.85], ['cypress', -11, -5, 0.9]],
  paddy: [['paddy', 11, -4, 0.85], ['mosque', -2, -4, 1], ['tree', 18, -10, 0.8]],
  quarry: [['steps', -4, -8, 1.15], ['crane', 9, -8, 1], ['block', -17, 0, 1], ['block', 17, -2, 0.9]],
  springs: [['pools', 0, -8, 0.95], ['cypress', 14, -14, 0.9], ['cypress', -13, -13, 0.8]],
  lavender: [['rows', 2, -5, 1.05], ['stone', 0, -12, 0.9], ['cypress', 10, -12, 0.95]],
  balloons: [['hoodoo', -7, -3, 1.3], ['hoodoo', 0, -6, 1.5], ['hoodoo', 8, -3, 1.2], ['hoodoo', -15, -5, 1], ['hoodoo', 15, -7, 1]],
  ruins: [['celsus', 0, -5, 1.15], ['cypress', -15, -5, 1], ['cypress', 14, -6, 0.9]],
  marsh: [['marsh', 0, -6, 1.35], ['flamingo', -6, -4, 1.7], ['flamingo', 3, -2, 1.9], ['flamingo', 10, -6, 1.5], ['stilt', -17, -10, 0.9]],
  castle: [['mardin', 0, -5, 1.25], ['cypress', -17, -4, 0.9]],
  wind: [['kangal', -4, -4, 1.4], ['sheep', 9, -4, 1.5], ['sheep', 16, -8, 1.4], ['turbine', -19, -8, 1.4], ['turbine', 23, -14, 1.5]],
  glacier: [['frozen', 0, -5, 1.45], ['sleigh', 2, -5, 1.25], ['snowpine', -21, -3, 1.05], ['snowpine', 19, -10, 1]],
  volcano: [['agri', -2, -9, 0.95], ['stone', -19, 0, 0.8]],
  isles: [['mosque', -15, -5, 0.8], ['bridge', 0, -8, 1.1], ['galata', -6.4, -9, 0.7], ['konak', 14, -4, 0.62], ['tree', 20, -8, 0.7]],
  desert: [['harran', -2, -4, 1.2], ['palm', 13, -6, 1.3], ['camel', 14, 0, 1.4], ['palm', -17, -7, 1.1]],
  sequoia: [['giant', 11, -6, 0.95], ['giant', 17, -3, 0.8], ['truva', -3, -4, 1.1]],
  observatory: [['dome', 0, -5, 1.25], ['snowpine', -14, -4, 1.1], ['snowpine', 14, -6, 1]],
};
/** What grows on the rest of the land: [glyph, how many at most]. */
const SCATTER: Record<RegionScenery, [string, number]> = {
  home: ['tree', 7], city: ['tree', 6], plains: ['hay', 6], forest: ['pine', 14], lake: ['tree', 5], highland: ['pine', 9], vineyard: ['tree', 4], canyon: ['rock', 6],
  falls: ['tree', 7], peak: ['snowpine', 4], coast: ['cypress', 4], paddy: ['tree', 3], quarry: ['rock', 3], springs: ['tree', 3],
  lavender: ['tree', 4], balloons: ['rock', 5], ruins: ['tree', 3], marsh: ['tree', 7], castle: ['rock', 6], wind: ['rock', 7], glacier: ['snowpine', 6], volcano: ['rock', 5], isles: ['tree', 3], desert: ['palm', 5], sequoia: ['pine', 5], observatory: ['snowpine', 7],
};

export interface Placed { id: string; u: number; v: number; s: number }
/** Landmarks and trees of a region. Trees keep clear of the landmark and of the pin with its name. */
export function sceneryOf(r: RegionDef): Placed[] {
  const [cu, cv] = project(...r.geo);
  const marks = MARKS[r.scenery].map(([id, a, b, s]) => ({ id, u: cu + a, v: cv + b, s }));
  const [kind, count] = SCATTER[r.scenery], out: Placed[] = [...marks];
  let seed = Math.round(cu * 977 + cv * 31);
  const rnd = () => { seed = (seed * 16807 + 12345) % 2147483647; return Math.abs(seed / 2147483647); };
  for (let tries = 0, n = 0; n < count && tries < 500; tries++) {
    const u = cu + (rnd() - 0.5) * 130, v = cv + (rnd() - 0.5) * 120, s = 0.75 + rnd() * 0.35;
    if (Math.abs(u - cu) < 27 && v > cv - 24 && v < cv + 36) continue;
    if (![[0, 0], [-5, 0], [5, 0], [0, -9], [0, 3]].every(([a, b]) => inShare(r, u + a, v + b))) continue;
    if (out.some((o) => Math.hypot(o.u - u, o.v - v) < (marks.includes(o as never) ? 13 : 9))) continue;
    out.push({ id: kind, u, v, s }); n++;
  }
  return out;
}

const scenery = new Map<string, Placed[]>();
const placed = (r: RegionDef) => { let s = scenery.get(r.id); if (!s) scenery.set(r.id, (s = sceneryOf(r))); return s; };
/** Northern places first, so that nearer ones stand in front of them. */
const ORDER = [...REGIONS].sort((a, b) => b.geo[1] - a.geo[1]);

/** A road on the map: a gentle bend between two places, always the same one. */
function roadBetween(a: RegionDef, b: RegionDef): string {
  const [au, av] = project(...a.geo), [bu, bv] = project(...b.geo), k = (a.id.length + b.id.length) % 2 ? 0.12 : -0.12;
  return `M${n1(au)} ${n1(av)}Q${n1((au + bu) / 2 + (bv - av) * k)} ${n1((av + bv) / 2 - (bu - au) * k)} ${n1(bu)} ${n1(bv)}`;
}
/** The road network: out from the city, each place joined to the nearest one that already has a road. `beyond` lists all places reached over a piece. */
const ROADS_TO = (() => {
  const from = new Map([[HOME_REGION, CITY_REGION]]), done = [CITY_REGION, HOME_REGION], left = REGIONS.map((r) => r.id).filter((id) => !done.includes(id));
  const far = (a: string, b: string) => { const [p, q] = [project(...REGION_MAP[a].geo), project(...REGION_MAP[b].geo)]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
  while (left.length) {
    let best = ['', '', Infinity] as [string, string, number];
    for (const a of done) for (const b of left) { const d = far(a, b); if (d < best[2]) best = [a, b, d]; }
    from.set(best[1], best[0]); done.push(best[1]); left.splice(left.indexOf(best[1]), 1);
  }
  const via = (id: string, piece: string): boolean => id === piece || (from.has(id) && via(from.get(id)!, piece));
  return [...from].map(([id, a]) => ({ beyond: REGIONS.map((r) => r.id).filter((r) => via(r, id)), d: roadBetween(REGION_MAP[a], REGION_MAP[id]) }));
})();
/** The railway runs the length of the country: Edirne, İstanbul, Çınarkent, the village, Sivas, Erzurum, Van. */
const RAIL = (() => {
  const st = ['paddy', 'isles', 'peak', 'city', 'home', 'wind', 'observatory', 'lake'].map((id) => { const [u, v] = project(...REGION_MAP[id].geo); return [u, v + 3] as P; });
  let d = `M${n1(st[0][0])} ${n1(st[0][1])}`;
  for (let i = 1; i < st.length; i++) { const [a, b] = [st[i - 1], st[i]], mu = (a[0] + b[0]) / 2; d += `C${n1(mu)} ${n1(a[1])} ${n1(mu)} ${n1(b[1])} ${n1(b[0])} ${n1(b[1])}`; }
  return d;
})();
const BOSPHORUS = (() => { const at = (lon: number, lat: number) => project(lon, lat).map(n1).join(' '); return `M${at(29.13, 41.34)}C${at(29.02, 41.2)} ${at(29.12, 41.1)} ${at(28.98, 40.93)}`; })();
const SEAS: [string, number, number, number][] = [['Karadeniz', 36.2, 42.2, 0], ['Marmara', 28.05, 40.6, 0], ['Ege', 25.75, 38.75, -68], ['Akdeniz', 30.5, 35.72, 0]];
const waves = (lon: number, lat: number) => { const [u, v] = project(lon, lat); return `M${n1(u)} ${n1(v)}q3-3 6 0t6 0t6 0`; };
const WAVES = [[30.6, 42.0], [33.2, 42.3], [38.9, 41.9], [40.3, 42.2], [28.9, 42.1], [25.6, 37.6], [26, 36.7], [27.4, 35.9], [30.9, 36.4], [34, 35.8], [35.2, 36.2]].map(([a, b]) => waves(a, b)).join('');

/** The still picture. `built` lists the buildings that stand. */
export function landSvg(state: (id: string) => LandState, built: (id: string) => boolean): string {
  const defs = Object.entries(DEFS).map(([id, g]) => `<g id="mg-${id}">${g}</g>`).join('');
  const far = `<path d="${AROUND_PATH}" class="m-around"/>`;
  const shore = `<path d="${COUNTRY_PATH}" class="m-shoal wide"/><path d="${COUNTRY_PATH}" class="m-shoal"/>`;
  const slab = `<g transform="translate(0 ${SLAB})"><path d="${COUNTRY_PATH}" fill="#6d4327" stroke="#6d4327" stroke-width="1.6" stroke-linejoin="round"/></g><g transform="translate(0 ${SLAB / 2})"><path d="${COUNTRY_PATH}" fill="#8f5d38" stroke="#8f5d38" stroke-width="1.6" stroke-linejoin="round"/></g>`;
  const tiles = ORDER.map((r) => {
    const st = state(r.id), [a, b] = GROUND[r.scenery], share = path(SHARES.get(r.id)!);
    return `<g class="mt ${st}" data-land="${r.id}" data-act="rpick" data-arg="${r.id}"><path class="top" d="${share}" fill="${a}"/><path d="${share}" class="edge" stroke="${b}"/>${st === 'owned' ? '' : `<path class="mist" d="${share}"/>`}<path class="rim" d="${share}"/></g>`;
  }).join('');
  const roads = ROADS_TO.map(({ beyond, d }) => (beyond.some((id) => state(id) === 'owned') ? `<path class="m-road" d="${d}"/><path class="m-road in" d="${d}"/>` : `<path class="m-way" d="${d}"/>`)).join('');
  const rails = built('rail_station') ? `<path d="${RAIL}" class="m-ties"/><path d="${RAIL}" class="m-rail"/>` : '';
  const [tu, tv] = project(33.42, 38.72), tuz = `<ellipse cx="${n1(tu)}" cy="${n1(tv)}" rx="4.6" ry="7.6" fill="#fffdf4" transform="rotate(-18 ${n1(tu)} ${n1(tv)})"/><ellipse cx="${n1(tu)}" cy="${n1(tv)}" rx="3" ry="5.8" fill="#bfe3ec" transform="rotate(-18 ${n1(tu)} ${n1(tv)})"/>`;
  const strait = `<path d="${BOSPHORUS}" stroke="#d8f0f2" stroke-width="6.4" fill="none"/><path d="${BOSPHORUS}" stroke="#58b8dc" stroke-width="4.4" fill="none"/>`;
  const things = ORDER.map((r) => {
    const st = state(r.id), made = BUILDINGS.filter((d) => (d.region ?? HOME_REGION) === r.id && built(d.id)).length + (r.id === CITY_REGION ? CITY.filter((c) => built(c.id)).length : 0);
    const list = [...placed(r)].sort((p, q) => p.v - q.v), flats = new Set(['lake', 'marsh', 'frozen', 'pools', 'rows', 'vines', 'wheat', 'paddy', 'farm', 'steps', 'mountain', 'tea', 'bridge']);
    const draw = (p: Placed) => use(p.id, p.u, p.v, +p.s.toFixed(2));
    // a flag goes up where something of yours stands
    const [cu, cv] = project(...r.geo), flag = st === 'owned' && made ? use('banner', cu + 25, cv - 1, 1) : '';
    return `<g class="mt things ${st}" data-land="${r.id}">${list.filter((p) => flats.has(p.id)).map(draw).join('')}${list.filter((p) => !flats.has(p.id)).map(draw).join('')}${flag}</g>`;
  }).join('');
  const names = SEAS.map(([name, lon, lat, turn]) => { const [u, v] = project(lon, lat); return `<text class="m-sea${name === 'Marmara' ? ' small' : ''}" x="${n1(u)}" y="${n1(v)}"${turn ? ` transform="rotate(${turn} ${n1(u)} ${n1(v)})"` : ''}>${name}</text>`; }).join('');
  return `<svg class="map-land" viewBox="${VIEWBOX}" aria-hidden="true"><defs>${defs}<clipPath id="mc-land"><path d="${COUNTRY_PATH}"/></clipPath></defs><path d="${WAVES}" class="m-waves"/>${far}${shore}${slab}<g clip-path="url(#mc-land)">${tiles}${tuz}${strait}${roads}${rails}</g><path class="m-coast" d="${COUNTRY_PATH}"/>${names}${things}</svg>`;
}

/** Two wisps of cloud over land that is still closed, clear of its landmark. */
function clouds(r: RegionDef, k: number): string {
  const [u, v] = project(...r.geo), one = (du: number, dv: number, s: number) => `<use href="#mg-cloud" transform="translate(${n1(u + du)} ${n1(v + dv)}) scale(${s.toFixed(2)})"/>`;
  return `<g class="mt locked bank" data-land="${r.id}" style="--d:${n1(-k * 1.7)}s">${one(k % 2 ? 21 : -21, -23, 0.5 + (k % 3) * 0.06)}</g>`;
}

/** The moving picture, laid over the still one. */
export function liveSvg(state: (id: string) => LandState, built: (id: string) => boolean): string {
  const parts: string[] = [], at = (id: string) => project(...REGION_MAP[id].geo), scale = (id: RegionScenery, glyph: string) => MARKS[id].filter((m) => m[0] === glyph);
  const seen = (id: string) => state(id) !== 'locked';
  if (built('rail_station')) {
    const car = (x: number, c: string) => `<path d="M${x}-3.2h6.4v3.4h-6.4z" fill="${c}" stroke="${INK}" stroke-width=".5"/><path d="M${x + 0.8}-2.4h4.8v1.2h-4.8z" fill="#fff" opacity=".7"/>`;
    parts.push(`<g class="m-train" style="offset-path:path('${RAIL}')">${car(-10.5, '#b5452e')}${car(-3.4, '#4f86c4')}${car(3.7, '#2f7d52')}</g>`);
  }
  // sails, turbines and balloons turn and rise only over land that can be reached
  const spin = (id: RegionScenery, glyph: string, part: string, up: number) => { if (seen(id)) { const [u, v] = at(id); for (const [, a, b, s] of scale(id, glyph)) parts.push(`<g data-land="${id}" class="mt"><g transform="translate(${n1(u + a)} ${n1(v + b - up * s)}) scale(${s})"><g class="m-spin"><use href="#mg-${part}"/></g></g></g>`); } };
  spin('plains', 'millbase', 'sails', 8.5); spin('wind', 'turbine', 'rotor', 14);
  if (seen('balloons')) { const [u, v] = at('balloons'); ([['ball1', -15, -10, 0.85], ['ball2', 13, -13, 0.75], ['ball3', 0, -20, 0.62]] as const).forEach(([id, a, b, s], i) => parts.push(`<g data-land="balloons" class="mt"><g class="m-float" style="--d:${-i * 1.3}s">${use(id, u + a, v + b, s)}</g></g>`)); }
  if (seen('peak')) { const [u, v] = at('peak'); parts.push(`<g data-land="peak" class="mt"><g class="m-lift" style="offset-path:path('M${n1(u - 16)} ${n1(v - 5)}L${n1(u - 2.4)} ${n1(v - 13)}L${n1(u + 4)} ${n1(v - 23)}')">${DEFS.ski}</g></g>`); }
  const puff = (id: string, du: number, dv: number, d: number) => { if (!seen(id)) return; const [u, v] = at(id); parts.push(`<circle class="m-puff" style="--d:${d}s" cx="${n1(u + du)}" cy="${n1(v + dv)}" r="2"/>`); };
  puff('springs', -6, -14, 0); puff('springs', 5, -15, -1.3); puff('springs', 0, -9, -2.4); puff('highland', -3, -19, -0.8);
  if (seen('coast')) { const [u, v] = at('coast'); parts.push(`<circle class="m-lamp" cx="${n1(u + 17)}" cy="${n1(v - 18.2)}" r="4"/>`); }
  // boats on the seas round the country
  const boat = (lon: number, lat: number, id: string, s: number, d: number) => { const [u, v] = project(lon, lat); parts.push(`<g class="m-float" style="--d:${d}s">${use(id, u, v, s)}</g>`); };
  boat(28.75, 40.8, 'ferry', 0.5, 0); boat(27.1, 36.55, 'boat', 1.2, -1); boat(34.4, 36.3, 'boat', 1.1, -2); boat(37.6, 41.75, 'ferry', 1.05, -0.6); boat(31.4, 41.95, 'boat', 1.1, -1.6);
  const banks = ORDER.map((r, k) => (state(r.id) === 'locked' ? clouds(r, k) : '')).join('');
  return `<svg class="map-live" viewBox="${VIEWBOX}" aria-hidden="true"><defs><clipPath id="mc-live"><path d="${COUNTRY_PATH}"/></clipPath><g id="mg-cloud"><path d="M-17 5C-22 5-22-2-16-3C-15-9-7-11-3-7C1-12 11-10 11-4C18-5 21 4 14 5C8 8-10 8-17 5z" fill="#cfdfe6"/><path d="M-16 3C-20 3-20-3-15-3.6C-14-9-7-10.6-3-6.6C1-11.6 10.4-9.6 10.4-4C17-5 18.6 2 13 3C7 5-9 5-16 3z" fill="#fff"/></g></defs><g clip-path="url(#mc-live)">${REGIONS.map((r) => `<path class="m-rim" data-land="${r.id}" d="${path(SHARES.get(r.id)!)}"/>`).join('')}</g>${parts.join('')}${banks}</svg>`;
}
