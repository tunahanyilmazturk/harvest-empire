import { BUILDINGS, MARKET, PRODUCT_MAP, ROUTES, STALLS, STALL_OF, STALL_MAP, type StallId } from '../data';
import { fmt, fmtTime } from '../core/format';
import type { Game } from '../game/Game';
import { marketMult, sellPrice } from '../game/economy';
import { fairReady, fairRemaining, fairRest, hotProducts, hotRemaining, madeProducts, marketPrice, stallBlocker, stallCost, stallLevel, stallsReady } from '../game/market';
import { icon } from './icons';

/**
 * Kasaba Pazarı window (v0.61): today's favourites and the fair on top, then
 * the stalls, the price board or the ledger. Parts are redrawn on their own,
 * so a countdown never replaces the button under a finger.
 */
export type MarketTab = 'stalls' | 'prices' | 'book';
const TABS: [MarketTab, string][] = [['stalls', 'Tezgâhlar'], ['prices', 'Fiyat tahtası'], ['book', 'Kasa']];

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const pct = (n: number) => `%${Math.round(n * 100)}`;
const name = (p: string) => PRODUCT_MAP[p].name;

export function marketHtml(tab: MarketTab): string {
  return `<div class="mk"><div data-part="fair"></div><div data-part="hot"></div>
    <div class="tabs mk-tabs" role="tablist">${TABS.map(([id, label]) => `<button role="tab" aria-selected="${id === tab}" class="${id === tab ? 'on' : ''}" data-act="mktab" data-arg="${id}">${label}${id === 'stalls' ? '<span data-part="badge"></span>' : ''}</button>`).join('')}</div>
    ${tab === 'stalls' ? `<div class="mk-stalls">${STALLS.map((d) => `<article class="mk-stall" style="--c:${hex(d.color)}" data-stall="${d.id}" data-part="${d.id}"></article>`).join('')}</div>` : `<div data-part="${tab}"></div>`}</div>`;
}

function fairPart(g: Game): Record<string, string> {
  const s = g.state, now = g.now(), left = fairRemaining(s, now);
  if (left) return { fair: `<div class="mk-fair on"><i class="mk-flags"></i><div><b>Pazar şenliği sürüyor</b><small>Pazarda her ürün ×${MARKET.fairMult} fiyata gidiyor</small></div><span class="mk-clock" data-part="fairLeft"></span></div>`, fairLeft: fmtTime(Math.ceil(left)) };
  if (s.buildings.market.level < MARKET.fairLevel) return { fair: `<div class="mk-fair off"><i class="mk-flags"></i><div><b>Pazar şenliği</b><small>${icon('lock', 'ic xs')}Pazar ${MARKET.fairLevel}. seviyede açılır</small></div></div>` };
  if (fairReady(s, now)) return { fair: `<div class="mk-fair ready"><i class="mk-flags"></i><div><b>Pazar şenliği hazır</b><small>${MARKET.fairSeconds} saniye her şey ×${MARKET.fairMult} fiyat</small></div><button class="btn btn-gold sm" data-act="fair">Şenliği başlat</button></div>` };
  return { fair: `<div class="mk-fair rest"><i class="mk-flags"></i><div><b>Şenlik hazırlığı</b><small>Davulcular dinleniyor</small></div><span class="mk-clock" data-part="fairLeft"></span></div>`, fairLeft: fmtTime(Math.ceil(fairRest(s, now))) };
}

function hotPart(g: Game): Record<string, string> {
  const s = g.state, now = g.now(), hot = hotProducts(s, now);
  if (!hot.length) {
    const why = s.buildings.market.level < MARKET.hotLevel ? `Pazar ${MARKET.hotLevel}. seviyeye gelince her 5 dakikada bir gözde ürün seçilir.` : 'En az üç çeşit ürün üretince müşteriler gözdesini seçer.';
    return { hot: `<div class="mk-hot empty">${icon('star', 'ic')}<p>${why}</p></div>` };
  }
  const next = hotProducts(s, now, 1);
  return {
    hot: `<div class="mk-hot"><div class="mk-hot-top"><b>Gözde ürünler</b><small data-part="hotLeft"></small></div>
      <div class="mk-tags">${hot.map((p) => `<div class="mk-tag">${icon(PRODUCT_MAP[p].icon, 'ic lg')}<span><b>${name(p)}</b><small>Fiyatı +${pct(MARKET.hotBonus)}</small></span></div>`).join('')}</div>
      <small class="mk-next">Sırada: ${next.map((p) => `${icon(PRODUCT_MAP[p].icon, 'ic sm')}${name(p)}`).join(' ')}</small></div>`,
    hotLeft: `${fmtTime(Math.ceil(hotRemaining(now)))} sonra değişir`,
  };
}

function stallPart(g: Game, id: StallId): string {
  const s = g.state, d = STALL_MAP[id], lv = stallLevel(s, id), why = stallBlocker(s, id), cost = stallCost(id, lv), top = lv >= MARKET.maxStall;
  const made = new Set(madeProducts(s)), hot = hotProducts(s, g.now());
  // what the farm makes comes first, the rest stays in the shade
  const goods = [...d.products].sort((a, b) => +made.has(b) - +made.has(a));
  const shown = goods.slice(0, 5), more = goods.length - shown.length;
  return `<div class="mk-awn"><b>${d.name}</b></div>
    <div class="mk-counter">${shown.map((p) => `<span class="${made.has(p) ? '' : 'no'}${hot.includes(p) ? ' hot' : ''}" title="${name(p)}">${icon(PRODUCT_MAP[p].icon)}</span>`).join('')}${more > 0 ? `<em>+${more}</em>` : ''}</div>
    <div class="mk-lv" role="img" aria-label="Seviye ${lv} / ${MARKET.maxStall}">${Array.from({ length: MARKET.maxStall }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
    <p>${lv ? `Fiyatlar <b>+${pct(lv * MARKET.stallBonus)}</b>${top ? '' : `<small>sonraki +${pct((lv + 1) * MARKET.stallBonus)}</small>`}` : `Boş yer<small>${d.keeper} usta bekliyor, +${pct(MARKET.stallBonus)}</small>`}</p>
    ${top ? `<span class="mk-lock done">${icon('check', 'ic xs')}Tamamlandı</span>` : why ? `<span class="mk-lock">${icon('lock', 'ic xs')}${why}</span>`
      : `<button class="btn btn-green sm ${s.gold < cost ? 'poor' : ''}" data-act="stall" data-arg="${id}">${icon('coin', 'ic sm')}${fmt(cost)}<em>${lv ? 'Geliştir' : 'Aç'}</em></button>`}`;
}

/** Products worth a line: made now or in stock. */
function boardProducts(g: Game, all: boolean): string[] {
  const s = g.state, made = new Set(madeProducts(s)), now = g.now();
  const price = (p: string) => sellPrice(s, p, now) * marketPrice(s, p, now).total;
  const order = Object.keys(PRODUCT_MAP).filter((p) => all ? BUILDINGS.some((b) => b.recipe?.outputs.some((o) => o.product === p)) : made.has(p) || s.inventory[p] >= 1);
  const v = new Map(order.map((p) => [p, price(p)]));
  return order.sort((a, b) => Number(made.has(b)) - Number(made.has(a)) || v.get(b)! - v.get(a)!);
}

function pricesPart(g: Game, all: boolean): string {
  const s = g.state, now = g.now(), made = new Set(madeProducts(s)), city = s.stage >= 3;
  const rows = boardProducts(g, all).map((p) => {
    const base = sellPrice(s, p, now), m = marketPrice(s, p, now), id = STALL_OF[p], lv = id ? stallLevel(s, id) : 0;
    const why = [lv ? `${STALL_MAP[id].name} +${pct(lv * MARKET.stallBonus)}` : '', m.hot > 1 ? 'gözde' : '', m.fair > 1 ? `şenlik ×${MARKET.fairMult}` : ''].filter(Boolean).join(', ');
    return `<tr class="${made.has(p) ? '' : 'no'}${m.hot > 1 ? ' hot' : ''}"><th scope="row">${icon(PRODUCT_MAP[p].icon)}<span>${name(p)}${why ? `<small>${why}</small>` : ''}</span></th><td>${fmt(base * m.total)}</td>${city ? `<td class="far">${fmt(base * ROUTES.city.priceMult)}</td>` : ''}</tr>`;
  }).join('');
  return `<div class="mk-board"><table><thead><tr><th scope="col">Bugünün fiyatları</th><td>Pazar</td>${city ? '<td class="far">Şehir</td>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    <div class="mk-foot"><small>Pazar kademesi ×${marketMult(s).toFixed(2)}${city ? '. Şehre giden yol daha uzun sürer.' : ''}</small><button class="btn btn-blue sm" data-act="mkall">${all ? 'Yalnız benimkiler' : 'Tüm ürünler'}</button></div>`;
}

function bookPart(g: Game): string {
  const s = g.state, book = Object.entries(s.market.book).sort((a, b) => b[1] - a[1]), sum = book.reduce((a, [, v]) => a + v, 0);
  if (!sum) return `<div class="mk-book"><p class="hint">Defter henüz boş. İlk kamyon pazara varınca kazancın buraya yazılır.</p></div>`;
  const byStall = STALLS.map((d) => ({ d, v: d.products.reduce((a, p) => a + (s.market.book[p] ?? 0), 0) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  return `<div class="mk-book"><div class="mk-sum"><span>Bu kuşakta pazardan kazanılan</span><b>${icon('coin')}${fmt(sum)}</b></div>
    <div class="mk-share" role="img" aria-label="Tezgâhların payı">${byStall.map((x) => `<i style="flex:${(x.v / sum).toFixed(4)};background:${hex(x.d.color)}"></i>`).join('')}</div>
    <div class="mk-key">${byStall.map((x) => `<span><i style="background:${hex(x.d.color)}"></i>${x.d.name} ${pct(x.v / sum)}</span>`).join('')}</div>
    <ol>${book.slice(0, 8).map(([p, v]) => `<li>${icon(PRODUCT_MAP[p].icon)}<span>${name(p)}<i><u style="width:${Math.max(2, (v / book[0][1]) * 100).toFixed(1)}%;background:${hex(STALL_MAP[STALL_OF[p]]?.color ?? 0xf5b82e)}"></u></i></span><b>${fmt(v)}</b></li>`).join('')}</ol></div>`;
}

export function marketParts(g: Game, tab: MarketTab, all: boolean): Record<string, string> {
  const n = stallsReady(g.state), out: Record<string, string> = { ...fairPart(g), ...hotPart(g), badge: n && tab !== 'stalls' ? `<i class="badge">${n}</i>` : '' };
  if (tab === 'stalls') for (const d of STALLS) out[d.id] = stallPart(g, d.id);
  else if (tab === 'prices') out.prices = pricesPart(g, all);
  else out.book = bookPart(g);
  return out;
}
