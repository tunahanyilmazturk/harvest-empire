import { CITY, type CityId, type CityPerk, type IconId } from '../data';
import { BUILDINGS, HOME_REGION, PRODUCT_MAP, CITY_REGION, LANDS, REGIONS, REGION_MAP, STAGES, isCore, type RegionDef } from '../data';
import type { Game } from '../game/Game';
import { cityMood, cityPeople } from '../game/city';
import { regionProfitMult } from '../game/economy';
import { fmt } from '../core/format';
import { icon } from './icons';
import { landSvg, liveSvg, pinAt, type LandState } from './mapArt';

/**
 * "Harita" screen (v0.39): a painted map of Türkiye (since v0.63) with a pin per
 * region, and one card for the region the player has picked.
 */

const PERK_ICON: Record<CityPerk, IconId> = { price: 'market', offline: 'moon', trips: 'truck', storage: 'crate', orders: 'orders', speed: 'speed' };
const lands = LANDS;

export function landState(g: Game, r: RegionDef): LandState {
  if (g.regionOwned(r.id)) return 'owned';
  return g.state.stage >= r.stageRequired && !r.requires?.some((n) => !g.regionOwned(n)) ? 'open' : 'locked';
}

/** The region the map opens on: the cheapest one for sale, else the next to unlock. */
export function nextLand(g: Game): string {
  const left = lands.filter((r) => !g.regionOwned(r.id));
  const by = (a: RegionDef, b: RegionDef) => a.cost - b.cost;
  return (left.filter((r) => landState(g, r) === 'open').sort(by)[0] ?? left.sort(by)[0] ?? REGION_MAP[HOME_REGION]).id;
}

function pins(g: Game): string {
  return REGIONS.map((r) => {
    const st = landState(g, r), at = pinAt(r);
    const sub = st === 'owned' ? (r.id === HOME_REGION ? icon('home') : r.id === CITY_REGION ? icon('city') : icon('check'))
      : st === 'open' ? `${icon('coin')}<i>${fmt(r.cost)}</i>`
        : g.state.stage < r.stageRequired ? `${icon('lock')}<i>Aşama ${r.stageRequired}</i>` : icon('lock');
    const say = st === 'owned' ? 'senin' : st === 'open' ? `satılık, ${fmt(r.cost)} altın` : 'kilitli';
    return `<button class="map-pin ${st}${st === 'open' && g.state.gold >= r.cost ? ' afford' : ''}" data-act="rpick" data-arg="${r.id}" data-land="${r.id}" style="left:${at.left.toFixed(2)}%;top:${at.top.toFixed(2)}%" aria-label="${r.name}: ${say}"><b>${r.name}</b><span>${sub}</span></button>`;
  }).join('');
}

/** What the region makes once its buildings stand. */
function produce(g: Game, r: RegionDef): string {
  const list = BUILDINGS.filter((b) => (b.region ?? HOME_REGION) === r.id && b.recipe);
  if (isCore(r.id) || !list.length) return '';
  return `<h4>Buraya kurulur</h4><div class="lc-builds">${list.map((b) => {
    const p = PRODUCT_MAP[b.recipe!.outputs[0].product];
    return `<span class="${g.state.buildings[b.id].built ? 'built' : ''}">${icon(p.icon, 'ic')}${b.name}</span>`;
  }).join('')}</div>`;
}

function needs(g: Game, r: RegionDef): string {
  if (g.regionOwned(r.id)) return '';
  const row = (ok: boolean, text: string) => `<li class="${ok ? 'ok' : 'lock-tag'}">${icon(ok ? 'check' : 'lock', 'ic sm')}${text}</li>`;
  const stage = STAGES.find((x) => x.id === r.stageRequired)?.name ?? '';
  return `${landState(g, r) === 'locked' ? '<h4>Açmak için</h4>' : ''}<ul class="lc-needs">${row(g.state.stage >= r.stageRequired, `<span>Aşama ${r.stageRequired}: ${stage}</span>`)}${(r.requires ?? []).map((n) => {
    const ok = g.regionOwned(n);
    return row(ok, ok ? `<span>${REGION_MAP[n].name}</span>` : `<button class="link" data-act="rpick" data-arg="${n}">${REGION_MAP[n].name}</button>`);
  }).join('')}</ul>`;
}

function action(g: Game, r: RegionDef): string {
  const st = landState(g, r);
  if (st === 'owned') return `<button class="btn btn-blue wide" data-act="rgo" data-arg="${r.id}">${icon('target', 'ic sm')}${r.id === HOME_REGION ? 'Çiftliğe dön' : r.id === CITY_REGION ? 'Şehre git' : 'Bölgeye git'}</button>`;
  const visit = `<button class="btn btn-blue wide visit" data-act="rvisit" data-arg="${r.id}">${icon('globe', 'ic sm')}Gez</button>`;
  if (st === 'locked') return visit; // the list above says what is missing
  const poor = g.state.gold < r.cost;
  // whole twentieths: the card is redrawn only when the bar visibly moves
  const part = Math.floor(Math.min(1, g.state.gold / r.cost) * 20) * 5;
  return `${poor ? `<div class="bar thin"><i style="width:${part}%"></i></div>` : ''}<button class="btn btn-gold wide" data-act="rbuy" data-arg="${r.id}" ${poor ? 'disabled' : ''}>Satın al<span class="price">${icon('coin', 'ic sm')}${fmt(r.cost)}</span></button>${visit}`;
}

function card(g: Game, id: string): string {
  const r = REGION_MAP[id];
  const st = landState(g, r), foot = action(g, r);
  // the main city: how it is doing, instead of what buying it would bring
  const s = g.state, town = r.id === CITY_REGION && s.city.levels.city_hall ? `<div class="lc-perks"><span>${icon('home')}<b>${fmt(cityPeople(s))}</b> kişi</span><span>${icon('heart')}<b>%${Math.round(cityMood(s) * 100)}</b> mutlu</span></div>` : '';
  const perks = isCore(r.id) ? town : `<div class="lc-perks"><span>${icon('coin')}<b>+%${Math.round((r.profitMult - 1) * 100)}</b> kâr</span><span>${icon('gem')}<b>${r.gems}</b> elmas${st === 'owned' ? ' alındı' : ''}</span>${r.perk ? `<span>${icon(PERK_ICON[r.perk.type])}<b>+${r.perk.type === 'offline' ? `${r.perk.amount / 3600} saat` : `%${Math.round(r.perk.amount * 100)}`}</b> ${r.perk.text}</span>` : ''}</div>`;
  return `<article class="land-card ${st}" data-region="${r.id}">
    <header><i style="background:${r.color}"></i><h3>${r.name}</h3>${st === 'owned' ? `<span class="hired-tag">${icon(r.id === CITY_REGION ? 'city' : 'check')}${r.id === CITY_REGION ? 'Ana şehir' : 'Senin'}</span>` : ''}</header>
    <span class="lc-where">${icon('map', 'ic sm')}${r.where}</span>
    <p>${r.description}</p>${perks}${st === 'locked' ? needs(g, r) + produce(g, r) : produce(g, r) + needs(g, r)}
    ${foot ? `<footer class="${foot.includes('rbuy') ? 'two' : ''}">${foot}</footer>` : ''}</article>`;
}

/** The two pictures of the last look at the map: they are long, and change only with land and buildings. */
let art = { key: '', land: '', live: '' };

export function regionsHtml(): string {
  return `<div class="map-view"><div class="map-scene"><div class="map-canvas"><div data-part="land"></div><div data-part="live"></div><div data-part="pins"></div></div></div><div class="map-side" data-part="side"></div></div>`;
}

/** The map's layers. Each is redrawn only when it changes, so the pictures keep still (and their motion running). */
export function regionsParts(g: Game, focus: string): Record<string, string> {
  const s = g.state;
  const state = (id: string) => landState(g, REGION_MAP[id]);
  const built = (id: string) => s.buildings[id]?.built || (s.city.levels[id as CityId] ?? 0) > 0;
  const owned = lands.filter((r) => s.regions.includes(r.id)).length;
  const bonus = Math.round((regionProfitMult(s) - 1) * 100);
  const key = REGIONS.map((r) => state(r.id)).join() + [...BUILDINGS, ...CITY].filter((b) => built(b.id)).map((b) => b.id).join();
  if (key !== art.key) art = { key, land: landSvg(state, built), live: liveSvg(state, built) };
  return {
    land: art.land, live: art.live, pins: pins(g),
    side: `<div class="map-sum"><span>${icon('map')}<b>${owned}/${lands.length}</b> bölge</span><span>${icon('coin')}<b>+%${bonus}</b> kâr</span></div>${card(g, focus)}
      <p class="hint">Topraklar kâr bonusu verir. Miras yatırımında sıfırlanır.</p>`,
  };
}
