import { CONFIG, COUNTRY_MAP, PRODUCT_MAP } from '../data';
import { fmt, fmtTime } from '../core/format';
import { contractPayout, contractStreakMult, exportableAmount } from '../game/economy';
import type { ContractState, GameState } from '../game/state';
import { flagHtml, icon } from './icons';
import { howto } from './dom';

/**
 * Export contract cards, shared by the port panel and the orders screen.
 * Buttons use data-act="contract" (accept, arg = id) and "abandonContract".
 */
function card(s: GameState, c: ContractState, now: number, active: boolean): string {
  const country = COUNTRY_MAP[c.country];
  const p = PRODUCT_MAP[c.product];
  const stripe = country ? `style="--c1:${country.colors[0]};--c2:${country.colors[1]};--c3:${country.colors[2]}"` : '';
  const reward = `<span class="price">${icon('coin', 'ic sm')}${fmt(contractPayout(s, c.gold))}</span><span class="price gem">${icon('gem', 'ic sm')}${c.gems}</span>`;
  const who = `${country ? flagHtml(country) : ''}<b>${country?.name ?? 'Yurt dışı'}</b>`;
  if (active) {
    const pct = Math.min(100, (c.progress / c.amount) * 100);
    const left = Math.max(0, (c.expiresAt - now) / 1000);
    const urgent = !c.shipped && left < 300;
    const status = c.shipped
      ? `${icon('ship', 'ic xs')}Son yük yolda, ödeme varışta`
      : `${icon('clock', 'ic xs')}<span class="${urgent ? 'urgent' : ''}">${fmtTime(left)} kaldı</span> · depoda ${fmt(exportableAmount(s, c.product))} hazır`;
    return `<div class="contract active" ${stripe}>
      <div class="ct-head">${who}<span class="ct-tag">Aktif</span></div>
      <div class="ct-body">${icon(p.icon, 'ic lg')}<div class="ct-main"><b>${fmt(c.amount)} ${p.name}</b><small>${status}</small>
        <div class="bar thin"><i style="width:${pct.toFixed(1)}%"></i></div><small>${fmt(c.progress)} / ${fmt(c.amount)} gemiye yüklendi</small></div>
        <div class="ct-side">${reward}${c.shipped ? '' : `<button class="link" data-act="abandonContract">Vazgeç</button>`}</div></div>
    </div>`;
  }
  const busy = !!s.contracts.active;
  const left = Math.max(0, (c.expiresAt - now) / 1000);
  return `<div class="contract" ${stripe}>
    <div class="ct-head">${who}<small>teklif ${fmtTime(left)} geçerli</small></div>
    <div class="ct-body">${icon(p.icon, 'ic lg')}<div class="ct-main"><b>${fmt(c.amount)} ${p.name}</b><small>${icon('clock', 'ic xs')}Süre: ${fmtTime(c.duration)}</small></div>
      <div class="ct-side">${reward}<button class="btn btn-green sm" data-act="contract" data-arg="${c.id}" ${busy ? 'disabled' : ''}>Kabul et</button></div></div>
  </div>`;
}

export function contractsHtml(s: GameState, now: number): string {
  const C = CONFIG.contracts;
  const a = s.contracts.active;
  const streak = s.contracts.streak;
  const streakTxt = streak > 0 ? ` · seri ${streak} (ödül ×${contractStreakMult(s).toFixed(1)})` : '';
  const offers = s.contracts.offers.filter((o) => o.expiresAt > now);
  const wait = Math.max(0, (s.contracts.nextOfferAt - now) / 1000);
  const empty = offers.length < C.offerSlots ? `<div class="row-card ghost">${icon('clock')}<span>Yeni teklif ${fmtTime(wait)} içinde</span></div>` : '';
  return `<h3 class="sub">${icon('contract', 'ic sm')}İhracat sözleşmeleri <small>${streakTxt}</small></h3>
    ${a ? card(s, a, now, true) : ''}
    ${offers.map((o) => card(s, o, now, false)).join('')}${empty}
    ${howto('contracts', 'Sözleşme malını süre bitmeden gemiye yükle.', `Kabul edince ürün "İhraç" moduna geçer; kamyonetler önce onu rıhtıma taşır, gemi de önce onu yükler. Tüm miktar süre bitmeden gemiye yüklenmelidir; ödül, satış gelirinin üstüne eklenir. Art arda tamamlanan her sözleşme ödülü %${Math.round(C.streakBonus * 100)} artırır (en fazla ×${(1 + C.streakBonus * C.streakMax).toFixed(1)}); süre dolarsa ya da vazgeçersen seri sıfırlanır.${a ? ' Aynı anda tek sözleşme yürütülebilir.' : ''}`)}`;
}
