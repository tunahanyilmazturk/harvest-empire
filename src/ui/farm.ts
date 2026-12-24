import { BUILDINGS, DISTRICTS, CITY_REGION, LANDS, PRODUCT_MAP, REGIONS, REGION_MAP, STAGES } from '../data';
import type { BuildingDef, DistrictDef } from '../data';
import type { Game } from '../game/Game';
import { isUnlockable } from '../game/progression';
import { buildingStatus } from '../game/status';
import { fmt } from '../core/format';
import { icon } from './icons';

/**
 * The farm menu (v0.44): how far the farm is from its next stage, then every
 * building street by street. A tap flies to the building and opens its panel.
 */
const KIND_ICON: Partial<Record<BuildingDef['kind'], string>> = { hq: 'home', storage: 'crate', logistics: 'truck', market: 'market', port: 'ship', station: 'train' };
const defOf = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

export const iconOf = (d: BuildingDef) => (d.id === 'silo' ? 'wheat' : d.recipe ? PRODUCT_MAP[d.recipe.outputs[0].product].icon : KIND_ICON[d.kind] ?? 'hammer');

/** What needs the player: hand work waiting, a full store or missing input. */
const NOTE: Record<string, [string, string]> = { ready: ['Topla', 'go'], full: ['Depo dolu', 'bad'], noInput: ['Hammadde bekliyor', 'bad'] };

function tile(g: Game, id: string): string {
  const s = g.state, d = defOf[id], b = s.buildings[id];
  let cls = '', sub: string;
  if (b.built) {
    const n = NOTE[buildingStatus(s, id)];
    sub = n ? `<small class="${n[1]}">${n[0]}</small>` : d.kind === 'hq' ? `<small>Aşama ${s.stage}</small>` : `<small>Seviye ${b.level}</small>`;
  } else {
    const u = isUnlockable(s, id);
    cls = u.ok ? (s.gold >= d.buildCost ? ' can' : ' soon') : ' locked';
    sub = u.ok ? `<small class="cost">${icon('coin', 'ic xs')}${fmt(d.buildCost)}</small>` : `<small>${u.reason}</small>`;
  }
  return `<button class="farm-tile${cls}" data-act="goto" data-arg="${id}"><span class="ft-ic">${icon(cls === ' locked' ? 'lock' : iconOf(d))}</span><span class="ft-main"><b>${d.name}</b>${sub}</span></button>`;
}

function district(g: Game, d: DistrictDef): string {
  const built = d.buildings.filter((b) => g.state.buildings[b].built).length;
  return `<section class="district" style="--d:${d.color}"><h3><span>${d.name}</span><small>${built}/${d.buildings.length}</small></h3><div class="farm-tiles">${d.buildings.map((b) => tile(g, b)).join('')}</div></section>`;
}

function stageCard(g: Game): string {
  const s = g.state, cur = STAGES[s.stage - 1], next = STAGES[s.stage];
  if (!next) return `<div class="stage-next"><b>${cur.name}</b><small>En yüksek aşamadasın. Kâr ×${cur.profitMult}</small></div>`;
  const pct = Math.max(0, Math.min(100, ((s.run.earned - cur.earningsRequired) / (next.earningsRequired - cur.earningsRequired)) * 100));
  const names = [...BUILDINGS.filter((b) => b.stageRequired === next.id).map((b) => b.name), ...REGIONS.filter((r) => r.stageRequired === next.id).map((r) => r.name)];
  const more = names.length - 4;
  return `<div class="stage-next"><div class="sn-top"><b>${cur.name}</b><small>Aşama ${s.stage}/${STAGES.length}</small></div>
    <div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>
    <small>Sıradaki: <b>${next.name}</b> için bu turda ${fmt(Math.min(s.run.earned, next.earningsRequired))} / ${fmt(next.earningsRequired)} altın kazan.</small>
    <small>Açılacaklar: ${names.slice(0, 4).join(', ')}${more > 0 ? ` ve ${more} yer daha` : ''}</small></div>`;
}

export function farmHtml(g: Game): string {
  const s = g.state;
  // a street is listed once something on it is built or its stage has come; the rest is summed up in one line
  const open = (d: DistrictDef) => (d.region === CITY_REGION ? false : d.region ? s.regions.includes(d.region) : d.buildings.some((b) => s.buildings[b].built || defOf[b].stageRequired <= s.stage));
  const shown = DISTRICTS.filter(open), streets = DISTRICTS.filter((d) => !d.region && !open(d));
  const land = LANDS.filter((r) => !s.regions.includes(r.id) && s.stage >= r.stageRequired && (r.requires ?? []).every((n) => s.regions.includes(n))).sort((a, b) => a.cost - b.cost)[0];
  const name = `<div class="farm-name"><b>${s.farmName || 'Çiftliğinin henüz adı yok'}</b><button class="btn btn-green sm" data-act="name">${s.farmName ? 'Adını değiştir' : 'İsim ver'}</button></div>`;
  return name + stageCard(g) + shown.map((d) => district(g, d)).join('')
    + (land ? `<button class="farm-land" data-act="land" data-arg="${land.id}">${icon('map')}<span><b>${REGION_MAP[land.id].name} satılık</b><small>Yeni bölge, yeni üretim zinciri</small></span><span class="price">${icon('coin', 'ic sm')}${fmt(land.cost)}</span></button>` : '')
    + (streets.length ? `<p class="hint">Çiftlik büyüdükçe açılacak sokaklar: ${streets.map((d) => d.name).join(', ')}.</p>` : '');
}
