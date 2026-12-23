import { CITY, CITY_MAP, CITY_RULES, type CityDef, type CityEventKind } from '../data';
import { fmt, fmtTime } from '../core/format';
import type { Game } from '../game/Game';
import { cityBlocker, cityCollector, cityCost, cityLevel, cityMood, cityPeople, cityServices, cityTax } from '../game/city';
import { placeName } from '../game/chatter';
import { icon } from './icons';

/** Town centre window (v0.59): people, happiness and tax on top, a card for every building below. */

export const EVENT_TEXT: Record<CityEventKind, { title: string; icon: string; send: string; done: string; missed: string }> = {
  theft: { title: 'Hırsızlık ihbarı', icon: 'police', send: 'Polis yolla', done: 'Hırsız yakalandı', missed: 'Hırsız kaçtı' },
  fire: { title: 'Yangın var', icon: 'fire', send: 'İtfaiye yolla', done: 'Yangın söndürüldü', missed: 'Komşular yangını kendileri söndürdü' },
  sick: { title: 'Acil hasta', icon: 'hospital', send: 'Ambulans yolla', done: 'Hasta iyileşti', missed: 'Hasta kendi imkânıyla gitti' },
};

const pct = (n: number) => `%${(n * 100).toLocaleString('tr', { maximumFractionDigits: 1 })}`;
/** What a building gives at `level`. */
function gives(d: CityDef, level: number): string {
  if (d.id === 'city_homes') return `${fmt(CITY_RULES.people[level])} kişi, ${pct(CITY_RULES.taxPerLevel * level)} vergi`;
  if (d.perk) return `${d.perk.type === 'offline' ? `+${Math.round((d.perk.perLevel * level) / 60)} dk` : `+${pct(d.perk.perLevel * level)}`} ${d.perk.text}`;
  return level >= CITY_RULES.collectorLevel ? `${level}. seviyeye kadar izin, tahsildar` : `${level}. seviyeye kadar izin`;
}

export function cityHtml(): string {
  return `<div class="town"><div class="town-top" data-part="top"></div><div data-part="event"></div><div class="town-needs" data-part="needs"></div>
    <div class="wares town-grid">${CITY.map((c) => `<article class="ware town-card" data-town="${c.id}" data-part="${c.id}"></article>`).join('')}</div>
    <p class="hint">Mirasa yatırım yaptığında şehrin ilk ${CITY_RULES.keptLevel} seviyesi yeni kuşağa kalır.</p></div>`;
}

export function cityParts(g: Game, picture: (id: string) => string | undefined): Record<string, string> {
  const s = g.state, mood = cityMood(s), purse = Math.floor(s.city.purse), e = s.city.event, people = cityPeople(s);
  const face = mood >= 0.85 ? 'Çok mutlu' : mood >= 0.65 ? 'Mutlu' : mood >= 0.5 ? 'Hizmet bekliyor' : 'Mutsuz';
  const out: Record<string, string> = {
    top: `<div class="town-stat">${icon('people', 'ic lg')}<span><small>Nüfus</small><b>${fmt(people)}</b></span></div>
      <div class="town-stat">${icon('heart', 'ic lg')}<span><small>${people ? face : 'Mutluluk'}</small><b>${people ? pct(Math.round(mood * 100) / 100) : '–'}</b></span></div>
      <div class="town-stat">${icon('coin', 'ic lg')}<span><small>Satış vergisi</small><b>${pct(cityTax(s))}</b></span></div>
      <button class="btn btn-gold town-safe" data-act="tax" ${purse ? '' : 'disabled'}><span><small>${cityCollector(s) ? 'Tahsildar her dakika toplar' : 'Belediye kasası'}</small><b>${icon('coin', 'ic sm')}${fmt(purse)}</b></span><em>Topla</em></button>`,
    event: e ? `<div class="town-event">${icon(EVENT_TEXT[e.kind].icon, 'ic lg')}<div><b>${EVENT_TEXT[e.kind].title}</b><small>${placeName(e.at)}${e.phase === 'wait' ? '<span data-part="left"></span>' : e.phase === 'drive' ? ': ekip yolda' : ': ekip iş başında'}</small></div>${e.phase === 'wait' ? `<button class="btn btn-red sm" data-act="crew">${EVENT_TEXT[e.kind].send}</button>` : ''}</div>` : '',
    needs: people ? cityServices(s).map((x) => `<span class="need${x.share < 0.999 ? ' low' : ''}"><small>${x.name}</small><i><u style="width:${Math.round(x.share * 100)}%"></u></i></span>`).join('') : `<p class="hint">Konutlar kurulunca halkın neye ihtiyacı olduğu burada görünür.</p>`,
  };
  // on its own, so the count does not redraw the button under a finger
  if (e?.phase === 'wait') out.left = `, ${fmtTime(Math.max(0, (e.until - g.now()) / 1000))} kaldı`;
  for (const c of CITY) {
    const lv = cityLevel(s, c.id), why = cityBlocker(s, c.id), cost = cityCost(c.id, lv), top = lv >= CITY_RULES.maxLevel, locked = !lv && !!why;
    const pic = picture(`${c.id}@${Math.max(1, lv)}`);
    out[c.id] = `<button class="ware-pic${lv ? '' : ' plan'}" data-act="cgo" data-arg="${c.id}" aria-label="${c.name}: haritada göster">${pic ? `<img src="${pic}" alt="">` : icon(c.icon, 'ic lg')}<span>${lv ? `Seviye ${lv}` : 'Boş arsa'}</span></button>
      <b>${c.name}</b><small>${locked ? c.description : `${lv ? gives(c, lv) : gives(c, 1)}${c.service ? `, ${c.service.toLocaleLowerCase('tr')}` : ''}`}${lv && !top ? `<i class="town-next">Sonraki: ${gives(c, lv + 1)}</i>` : ''}</small>
      ${top ? `<span class="ware-lock">${icon('check', 'ic xs')}Tamamlandı</span>` : why ? `<span class="ware-lock">${icon('lock', 'ic xs')}${why}</span>`
        : `<button class="btn btn-green sm ${s.gold < cost ? 'poor' : ''}" data-act="cbuild" data-arg="${c.id}">${icon('coin', 'ic sm')}${fmt(cost)}<em>${lv ? 'Geliştir' : 'Kur'}</em></button>`}`;
  }
  return out;
}

/** Things that can be bought now: the number on the dock button. */
export const cityReady = (g: Game): number => CITY.filter((c) => !cityBlocker(g.state, c.id) && cityCost(c.id, cityLevel(g.state, c.id)) <= g.state.gold).length;
export const cityName = (id: string) => CITY_MAP[id as keyof typeof CITY_MAP]?.name;
