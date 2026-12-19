import { BUILDINGS, REGIONS, REGION_MAP, HOME_REGION, STAGES } from '../data';
import type { Game } from '../game/Game';
import { regionProfitMult } from '../game/economy';
import { fmt } from '../core/format';
import { icon } from './icons';
import { RAIL_X, riverX } from '../render/world/roads';
import { BAY } from '../render/world/terrain';

/**
 * "Harita" screen (v0.15): a top-down mini-map of the regions plus one card
 * per region with its bonus, requirement and buy button.
 *
 * The map is turned the way the default camera (yaw 45°) looks at the farm,
 * so it reads like the screen: screen right is world +x−z, screen down +x+z.
 */

const K = Math.SQRT1_2;
/** World (x, z) → map (u right, v down). */
const P = (x: number, z: number): [number, number] => [(x - z) * K, (x + z) * K];
const pt = (x: number, z: number) => P(x, z).map((n) => n.toFixed(1)).join(' ');

const B = (() => {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const r of REGIONS) {
    const [x0, z0, x1, z1] = r.rect;
    for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
      const [u, v] = P(x, z);
      u0 = Math.min(u0, u); v0 = Math.min(v0, v); u1 = Math.max(u1, u); v1 = Math.max(v1, v);
    }
  }
  return { u0, v0, u1, v1 };
})();
const PAD = 6;
const VIEWBOX = `${(B.u0 - PAD).toFixed(1)} ${(B.v0 - PAD).toFixed(1)} ${(B.u1 - B.u0 + PAD * 2).toFixed(1)} ${(B.v1 - B.v0 + PAD * 2).toFixed(1)}`;

/** North and south ends of the owned map (the river and rail are drawn between them). */
const Z_MAX = Math.max(...REGIONS.map((r) => r.rect[3])), Z_MIN = Math.min(...REGIONS.map((r) => r.rect[1]));

const RIVER_PATH = (() => {
  const pts: string[] = [];
  for (let z = Z_MAX - 2; z >= Z_MIN + 2; z -= 6) pts.push(`${pts.length ? 'L' : 'M'}${pt(riverX(z), z)}`);
  return pts.join('');
})();

function miniMap(g: Game, focus: string | null): string {
  const s = g.state;
  const cells: string[] = [], labels: string[] = [];
  for (const r of REGIONS) {
    const [x0, z0, x1, z1] = r.rect;
    const owned = g.regionOwned(r.id);
    const need = r.requires?.find((n) => !g.regionOwned(n));
    const open = !owned && s.stage >= r.stageRequired && !need;
    const cls = `mm-cell${owned ? ' owned' : open ? ' open' : ' locked'}${focus === r.id ? ' focus' : ''}`;
    const i = 1.2; // inset so neighbours show a seam
    cells.push(`<g class="${cls}" data-act="rpick" data-arg="${r.id}"><polygon points="${pt(x0 + i, z0 + i)} ${pt(x0 + i, z1 - i)} ${pt(x1 - i, z1 - i)} ${pt(x1 - i, z0 + i)}" style="--c:${r.color}"/></g>`);
    // home's label sits below its middle, clear of the building dots
    const [cu, cv] = P((x0 + x1) / 2 + (r.id === HOME_REGION ? 34 : 0), (z0 + z1) / 2 + (r.id === HOME_REGION ? 30 : 0));
    const sub = owned ? (r.id === HOME_REGION ? '' : 'Senin') : open ? fmt(r.cost) : s.stage < r.stageRequired ? `Aşama ${r.stageRequired}` : 'Komşu gerekli';
    labels.push(`<text class="${cls}" x="${cu.toFixed(1)}" y="${cv.toFixed(1)}">${r.name}${sub ? `<tspan x="${cu.toFixed(1)}" dy="11">${sub}</tspan>` : ''}</text>`);
  }
  const dots = BUILDINGS.filter((b) => s.buildings[b.id].built)
    .map((b) => { const [u, v] = P(b.position[0], b.position[1]); return `<circle cx="${u.toFixed(1)}" cy="${v.toFixed(1)}" r="2.6"/>`; }).join('');
  const [lu, lv] = P(7, 88);
  const [bu, bv] = P(BAY.x, BAY.z);
  const [cx0, cz0, cx1, cz1] = REGION_MAP.coast.rect;
  return `<svg class="minimap" viewBox="${VIEWBOX}" role="img" aria-label="Bölge haritası">
    ${cells.join('')}
    <ellipse class="mm-lake" cx="${lu.toFixed(1)}" cy="${lv.toFixed(1)}" rx="21" ry="20" transform="rotate(45 ${lu.toFixed(1)} ${lv.toFixed(1)})"/>
    <clipPath id="mm-coast"><polygon points="${pt(cx0, cz0)} ${pt(cx0, cz1)} ${pt(cx1, cz1)} ${pt(cx1, cz0)}"/></clipPath>
    <ellipse class="mm-lake" clip-path="url(#mm-coast)" cx="${bu.toFixed(1)}" cy="${bv.toFixed(1)}" rx="${(BAY.rx * 1.05).toFixed(1)}" ry="${(BAY.rz * 1.05).toFixed(1)}" transform="rotate(45 ${bu.toFixed(1)} ${bv.toFixed(1)})"/>
    <path class="mm-rail" d="M${pt(RAIL_X, Z_MAX - 1)}L${pt(RAIL_X, Z_MIN + 1)}"/>
    <path class="mm-river" d="${RIVER_PATH}"/>
    <g class="mm-dots">${dots}</g>
    <g class="mm-labels">${labels.join('')}</g>
  </svg>`;
}

export function regionsHtml(g: Game, focus: string | null): string {
  const s = g.state;
  const owned = REGIONS.filter((r) => r.id !== HOME_REGION && s.regions.includes(r.id)).length;
  const bonus = Math.round((regionProfitMult(s) - 1) * 100);
  const cards = REGIONS.filter((r) => r.id !== HOME_REGION).map((r) => {
    const mine = s.regions.includes(r.id);
    const why = g.regionBlocker(r.id);
    const stageName = STAGES.find((x) => x.id === r.stageRequired)?.name ?? '';
    const side = mine
      ? `<span class="hired-tag">${icon('check')}Senin</span><button class="btn btn-blue sm" data-act="rgo" data-arg="${r.id}">${icon('target', 'ic sm')}Git</button>`
      : s.stage < r.stageRequired
        ? `<span class="lock-tag">${icon('lock', 'ic sm')}Aşama ${r.stageRequired}</span>`
        : r.requires?.some((n) => !s.regions.includes(n))
          ? `<span class="lock-tag">${icon('lock', 'ic sm')}Önce ${REGION_MAP[r.requires.find((n) => !s.regions.includes(n))!].name}</span>`
        : `<button class="btn btn-gold sm" data-act="rbuy" data-arg="${r.id}" ${why ? 'disabled' : ''}>${icon('coin', 'ic sm')}${fmt(r.cost)}</button>`;
    return `<div class="row-card region-card${mine ? ' owned' : ''}${focus === r.id ? ' focus' : ''}" data-region="${r.id}">
      <div class="rc-ic"><i class="swatch" style="background:${r.color}"></i></div>
      <div class="rc-main"><b>${r.name}</b><small>${r.description}</small>
        <div class="perks"><span>${icon('coin', 'ic sm')}Kâr +%${Math.round((r.profitMult - 1) * 100)}</span><span>${icon('gem', 'ic sm')}${r.gems}</span>${mine ? '' : `<span>${icon('star', 'ic sm')}${stageName}</span>`}</div>
      </div>
      <div class="rc-side">${side}</div>
    </div>`;
  }).join('');
  return `${miniMap(g, focus)}
    <p class="hint">${owned}/${REGIONS.length - 1} bölge · kalıcı kâr bonusu +%${bonus}. Yeni topraklar miras yatırımında sıfırlanır.</p>
    ${cards}`;
}
