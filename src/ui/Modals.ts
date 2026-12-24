import type { CityId } from '../data';
import { cityTier } from '../game/city';
import { cityHtml, cityParts } from './city';
import { ACHIEVEMENTS, BUILDINGS, BUILDING_MAP, COSMETICS, COSMETIC_MAP, HERITAGE_GOALS, HERITAGE_RANKS, CHAPTERS, REGIONS, CONFIG, LEGACY_PERKS, MAIN_QUESTS, PRODUCTS, PRODUCT_MAP, SHOP_ITEMS, STAGES } from '../data';
import type { LegacyPerkDef, RouteId, SellMode } from '../data';
import type { Game, OfflineReport } from '../game/Game';
import { goalValue } from '../game/actions/heritage';
import type { GameState } from '../game/state';
import { categoryCapacity, categoryUsed, exportPrice, offlineCapSeconds, sellReserve, sellPrice, trainPrice } from '../game/economy';
import { farmHtml } from './farm';
import { achievementTier, buildingProducing, chapterOf, chapterRange, dailyProgress, mainQuestProgress, questDone } from '../game/progression';
import { questHint } from '../game/questHint';
import { fmt, fmtTime } from '../core/format';
import { contractsHtml } from './contracts';
import { deliveriesHtml, fleetHtml, railHtml } from './logistics';
import { nextLand, regionsHtml, regionsParts } from './regions';
import { escapeHtml, h, howto, onTapAction, setHTML, toggle, toggleHowto } from './dom';
import { icon } from './icons';
import { cleanFarmName, suggestFarmName } from '../game/farmName';
import { nameField } from './nameField';

/** "Now → next" summary of a Legacy perk's effect. */
function legacyEffectText(p: LegacyPerkDef, lv: number): string {
  const max = p.costs.length;
  const e = p.effect;
  const at = (l: number): string => {
    switch (e.type) {
      case 'startGold': return l > 0 ? fmt(e.values[l - 1]) + ' altın' : 'yok';
      case 'autoWorkers': return l > 0 ? 'açık' : 'kapalı';
      case 'storageMult': case 'truckCapacity': case 'orderReward': return `+%${Math.round(l * e.perLevel * 100)}`;
      case 'offlineCap': return l > 0 ? `+${fmtTime(l * e.secondsPerLevel)}` : 'yok';
      case 'startBuildings': return l > 0 ? e.ids.slice(0, l).map((id) => BUILDING_MAP[id].name).join(', ') : 'yok';
      case 'productionSpeed': case 'exportPrice': case 'beads': return `+%${Math.round(l * e.perLevel * 100)}`;
    }
  };
  return lv >= max ? `Şu an: ${at(lv)}` : `Şu an: ${at(lv)} → Sonraki: ${at(lv + 1)}`;
}

export interface ModalHost {
  game: Game;
  sfx(name: string): void;
  focusBuilding(id: string): void;
  focusRegion(id: string): void;
  /** Fly over a land that may not be owned yet (v0.60). */
  visitRegion(id: string): void;
  /** Flies to a building without opening its panel. */
  lookAtTown(id: string): void;
  /** Picture of a bazaar item, once drawn; showing one in the valley for a while (v0.58). */
  picture(id: string): string | undefined;
  tryOut(id: string): void;
  saveNow(): Promise<boolean>;
  exportSave(): string;
  importSave(text: string): boolean;
  resetGame(): void;
  applySettings(): void;
  qualityLabel(): string;
  /** Point at the current story quest ("Göster"). */
  showQuest(): void;
  claimQuest(): void;
  restartTutorial(): void;
  /** Show the board in the yard. */
  focusSign(): void;
}

interface Screen {
  title: string;
  icon: string;
  tone: string;
  tabs?: [string, string][];
  /** Tab to open on when the caller names none (default: the first). */
  firstTab?(): string;
  /** Finished work waiting behind a tab, shown as a red number on it. */
  tabCount?(tab: string): number;
  body(tab: string): string;
  /** Return 'keep' to skip the re-render (e.g. to preserve form input). */
  act?(act: string, arg: string | undefined, el: HTMLElement): void | 'keep';
  /** Sections (`data-part` in the body) redrawn one by one, each only when it changes. */
  parts?(tab: string): Record<string, string>;
  /** Static screens (forms) are not re-rendered while open. */
  static?: boolean;
}

/** Windows that sell something: they show the purse in their header. */
const SPENDS = new Set(['city', 'shop', 'logistics', 'regions', 'orders', 'inventory', 'farm']);

/** Modal window manager + every full-screen menu of the game. */
export class Modals {
  private backdrop = h('div', 'backdrop');
  private box = h('div', 'modal');
  private current: string | null = null;
  private tab = '';
  private screens: Record<string, Screen>;
  private offline?: OfflineReport;
  private generation = { count: 0, sheaves: 0, beads: 0 };
  private stageShown = 0;
  private chapterShown = 1;
  /** Chapter expanded in the story tab (-1: none, undefined: the current one). */
  private chapOpen?: number;
  private confirmReset = false;
  private confirmPrestige = false;

  constructor(root: HTMLElement, private host: ModalHost) {
    root.appendChild(this.backdrop);
    this.backdrop.appendChild(this.box);
    this.backdrop.addEventListener('pointerdown', (e) => { if (e.target === this.backdrop) this.close(); e.stopPropagation(); });
    this.backdrop.addEventListener('wheel', (e) => e.stopPropagation());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.current) this.close(); });
    onTapAction(this.box, (act, arg, el) => this.handle(act, arg, el));
    this.box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).classList.contains('name-in')) this.handle('rename', undefined, e.target as HTMLElement); });
    // volume sliders apply live; releasing the effects slider plays a sample at the new level
    this.box.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.classList.contains('name-in')) { this.previewName(); return; }
      const k = el.dataset.vol as 'musicVol' | 'sfxVol' | 'ambVol' | undefined;
      if (!k) return;
      this.host.game.state.settings[k] = Number(el.value) / 100;
      const out = el.nextElementSibling;
      if (out) out.textContent = el.value;
      this.host.applySettings();
    });
    this.box.addEventListener('change', (e) => { if ((e.target as HTMLElement).dataset.vol === 'sfxVol') this.host.sfx('coin'); });
    this.screens = this.defineScreens();
  }

  /** The board above the name field shows what will be painted on it. */
  private previewName() {
    this.box.querySelector('[data-ref="board"]')!.textContent = cleanFarmName(this.box.querySelector<HTMLInputElement>('.name-in')!.value) || 'Çiftliğinin adı';
  }

  get isOpen() { return this.current !== null; }
  get openName() { return this.current; }
  get openTab() { return this.tab; }

  open(name: string, tab?: string) {
    const sc = this.screens[name];
    if (!sc) return;
    this.current = name;
    this.tab = tab ?? sc.firstTab?.() ?? sc.tabs?.[0][0] ?? '';
    this.confirmReset = false;
    this.confirmPrestige = false;
    this.renderFrame();
    this.backdrop.classList.add('open');
    if (name === 'city' && tab) { const c = this.box.querySelector(`[data-town="${tab}"]`); c?.classList.add('picked'); c?.scrollIntoView({ block: 'center' }); }
    this.host.sfx('open');
  }

  close() {
    if (!this.current) return;
    this.current = null;
    this.backdrop.classList.remove('open');
    this.host.sfx('close');
  }

  showOffline(r: OfflineReport) { this.offline = r; this.open('offline'); }
  showGeneration(r: { count: number; sheaves: number; beads: number }) { this.generation = r; this.open('generation'); }
  showStage(stage: number) { this.stageShown = stage; this.open('stage'); }
  showChapter(id: number) { this.chapterShown = id; this.chapOpen = undefined; this.open('chapter'); }

  private renderFrame() {
    const sc = this.screens[this.current!];
    this.box.className = `modal tone-${sc.tone} screen-${this.current}`;
    this.box.innerHTML = `
      <header class="packet tone-${sc.tone}">
        <div class="packet-art">${icon(sc.icon, 'ic xl')}</div>
        <div class="packet-title"><h2>${sc.title}</h2></div>${SPENDS.has(this.current!) ? '<div class="purse"></div>' : ''}
        <button class="x" data-act="close" aria-label="Kapat">${icon('close')}</button>
      </header>
      ${sc.tabs ? `<div class="tabs">${sc.tabs.map(([k, l]) => `<button data-act="tab" data-arg="${k}" class="${k === this.tab ? 'on' : ''}">${l}<i class="badge"></i></button>`).join('')}</div>` : ''}
      <div class="modal-body" data-ref="body"></div>`;
    this.update(true);
  }

  update(force = false) {
    if (!this.current) return;
    const sc = this.screens[this.current];
    if (sc.static && !force) return;
    const body = this.box.querySelector('[data-ref="body"]');
    if (!body) return;
    setHTML(body, sc.body(this.tab));
    const purse = this.box.querySelector('.purse'), s = this.host.game.state;
    if (purse) setHTML(purse, `<span>${this.current === 'shop' ? `${icon('bead', 'ic sm')}${fmt(this.host.game.beadsAvailable())}` : `${icon('coin', 'ic sm')}${fmt(s.gold)}`}</span><span>${icon('gem', 'ic sm')}${fmt(s.gems)}</span>`);
    if (sc.tabCount) for (const b of this.box.querySelectorAll<HTMLElement>('.tabs [data-act="tab"]')) {
      const n = sc.tabCount(b.dataset.arg!), i = b.querySelector('.badge')!;
      setHTML(i, n ? String(n) : ''); toggle(i, 'show', n > 0);
    }
    for (const [k, html] of Object.entries(sc.parts?.(this.tab) ?? {})) { const el = body.querySelector(`[data-part="${k}"]`); if (el) setHTML(el, html); }
    if (this.current === 'regions') {
      for (const el of body.querySelectorAll('[data-land]')) toggle(el, 'focus', (el as HTMLElement).dataset.land === this.tab);
      // a phone shows part of the country: bring the picked place to the middle, once per pick
      const scene = body.querySelector<HTMLElement>('.map-scene'), pin = body.querySelector<HTMLElement>(`.map-pin[data-arg="${this.tab}"]`);
      if (scene && pin && scene.dataset.at !== this.tab) {
        scene.scrollTo({ left: pin.offsetLeft - scene.clientWidth / 2, behavior: scene.dataset.at ? 'smooth' : 'auto' });
        scene.dataset.at = this.tab;
      }
    }
  }

  private handle(act: string, arg: string | undefined, el: HTMLElement) {
    if (act === 'close') { this.close(); return; }
    if (act === 'howto') { toggleHowto(arg!); this.host.sfx('click'); this.update(true); return; }
    if (act === 'tab') { this.tab = arg!; this.host.sfx('click'); this.renderFrame(); return; }
    const res = this.screens[this.current!]?.act?.(act, arg, el);
    if (res !== 'keep' && this.current) this.update(true);
  }

  private fail(r: { ok: boolean; reason?: string }) {
    if (!r.ok) { this.host.sfx('error'); this.host.game.toast(r.reason!, 'warn'); }
    return r.ok;
  }

  // ---------------------------------------------------------------- screens --

  private defineScreens(): Record<string, Screen> {
    const host = this.host;
    const G = () => host.game;
    const S = () => host.game.state;
    const coin = (n: number) => `<span class="price">${icon('coin', 'ic sm')}${fmt(n)}</span>`;
    const gem = (n: number) => `<span class="price gem">${icon('gem', 'ic sm')}${fmt(n)}</span>`;
    const rewardHtml = (gold: number, gems: number) => `${gold > 0 ? coin(gold) : ''}${gems > 0 ? gem(gems) : ''}`;

    /** The family's rank and the way to the next one. */
    const rankHtml = () => {
      const s = S(), r = G().heritageRank(), cur = HERITAGE_RANKS[r - 1], next = HERITAGE_RANKS[r];
      return `<div class="rank-card"><div class="rank-ic">${icon('bead', 'ic lg')}<b>${r}</b></div><div><b>${cur.name}</b>
        ${next ? `<div class="bar"><i style="width:${(((s.heritage.beads - cur.beads) / (next.beads - cur.beads)) * 100).toFixed(1)}%"></i></div><small>${next.name} için ${fmt(next.beads - s.heritage.beads)} boncuk daha kazan</small>` : '<small>En yüksek rütbe. Çarşının tamamı sana açık.</small>'}</div></div>`;
    };
    const wares = (kind: 'decor' | 'skin') => {
      const s = S(), rank = G().heritageRank(), purse = G().beadsAvailable();
      return `<div class="wares">${COSMETICS.filter((c) => c.kind === kind).map((c) => {
        const own = s.heritage.owned.includes(c.id), on = s.heritage.worn[c.slot] === c.id, locked = !own && rank < c.rank, pic = host.picture(c.id);
        return `<article class="ware${on ? ' on' : ''}${locked ? ' locked' : ''}">
          <button class="ware-pic" data-act="try" data-arg="${c.id}" aria-label="${c.name}: vadide göster">${pic ? `<img src="${pic}" alt="">` : icon('shop', 'ic lg')}<span>Vadide gör</span></button>
          <b>${c.name}</b><small>${c.description}</small>
          ${own ? `<button class="btn ${on ? 'btn-plain' : 'btn-green'} sm" data-act="wear" data-arg="${c.id}">${on ? 'Kaldır' : 'Kullan'}</button>`
            : locked ? `<span class="ware-lock">${icon('lock', 'ic xs')}${HERITAGE_RANKS[c.rank - 1].name}</span>`
            : `<button class="btn btn-blue sm ${purse < c.cost ? 'poor' : ''}" data-act="ware" data-arg="${c.id}">${icon('bead', 'ic sm')}${c.cost}</button>`}
        </article>`;
      }).join('')}</div>`;
    };

    return {
      quests: {
        title: 'Görevler', icon: 'calendar', tone: 'green',
        tabs: [['story', 'Hikâye'], ['daily', 'Günlük'], ['ach', 'Başarımlar']],
        // open where a reward is waiting, else on the story
        firstTab: () => ['story', 'daily', 'ach'].find((t) => this.screens.quests.tabCount!(t) > 0) ?? 'story',
        tabCount: (tab) => {
          const s = S();
          if (tab === 'story') return mainQuestProgress(s)?.done ? 1 : 0;
          if (tab === 'daily') return s.quests.daily.list.filter((d) => !d.claimed && dailyProgress(s, d) >= d.amount).length;
          return ACHIEVEMENTS.filter((a) => { const t = achievementTier(s, a.id); return t.reached > t.claimed; }).length;
        },
        body: (tab) => {
          const s = S();
          if (tab === 'daily') {
            const list = s.quests.daily.list;
            const now = new Date(G().now());
            const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
            return `<p class="hint">Yeni görevler gece yarısı gelir · ${fmtTime((midnight - G().now()) / 1000)}</p>` + list.map((d) => {
              const p = dailyProgress(s, d);
              const done = p >= d.amount;
              return `<div class="row-card ${d.claimed ? 'claimed' : ''}">
                <div class="rc-main"><b>${escapeHtml(d.title)}</b><div class="bar thin"><i style="width:${((p / d.amount) * 100).toFixed(1)}%"></i></div><small>${fmt(p)} / ${fmt(d.amount)}</small></div>
                <div class="rc-side">${rewardHtml(d.gold, d.gems)}${d.claimed ? `<span class="hired-tag">${icon('check')}Alındı</span>` : `<button class="btn btn-green sm" data-act="daily" data-arg="${d.id}" ${done ? '' : 'disabled'}>Al</button>`}</div>
              </div>`;
            }).join('');
          }
          if (tab === 'story') {
            const idx = s.quests.mainIndex;
            const q = MAIN_QUESTS[idx];
            const cur = chapterOf(idx);
            const p = mainQuestProgress(s);
            const now = q && p ? `<div class="quest-now${p.done ? ' done' : ''}">
                <small class="qn-ch">Bölüm ${cur.id} · ${cur.title}</small>
                ${q.story ? `<div class="coach-line"><div class="coach-face">${icon('bekir')}</div><p><b>Bekir Amca</b>${escapeHtml(q.story)}</p></div>` : ''}
                <h3>${escapeHtml(q.title)}</h3>
                <div class="tracker-row"><div class="bar"><i style="width:${((p.value / p.target) * 100).toFixed(1)}%"></i></div><b class="tracker-num">${fmt(p.value)}/${fmt(p.target)}</b></div>
                <p class="qn-hint">${icon('target', 'ic sm')}${escapeHtml(questHint(q, s))}</p>
                <div class="qn-foot">${rewardHtml(q.reward.gold ?? 0, q.reward.gems ?? 0)}${p.done
                  ? `<button class="btn btn-gold sm" data-act="qclaim">${icon('star', 'ic sm')}Ödülü al</button>`
                  : `<button class="btn btn-green sm" data-act="qshow">${icon('target', 'ic sm')}Göster</button>`}</div>
              </div>` : '<div class="quest-now done"><h3>Hikâye tamamlandı!</h3><p class="hint">Şükrü Dede\'nin çiftliği artık bir hanedan. Günlük görevler ve başarımlar seni bekliyor.</p></div>';
            const open = this.chapOpen ?? cur.id;
            const chapters = CHAPTERS.map((ch) => {
              const [a, b] = chapterRange(ch);
              const done = MAIN_QUESTS.slice(a, b).filter((_, j) => questDone(s, a + j)).length;
              const state = idx >= b ? 'done' : idx >= a ? 'cur' : 'locked';
              const isOpen = open === ch.id && state !== 'locked';
              const list = isOpen ? `<p class="ch-story">${escapeHtml(ch.story)}</p><ol class="story">${MAIN_QUESTS.slice(a, b).map((x, j) => {
                const i = a + j, ok = questDone(s, i);
                return `<li class="${ok ? 'done' : i === idx ? 'cur' : ''}">${ok ? icon('check', 'ic sm') : `<span class="num">${j + 1}</span>`}<span>${ok || i <= idx + 2 ? escapeHtml(x.title) : '???'}</span>${rewardHtml(x.reward.gold ?? 0, x.reward.gems ?? 0)}</li>`;
              }).join('')}</ol>` : '';
              return `<div class="chapter ${state}${isOpen ? ' open' : ''}">
                <button class="ch-head" data-act="chap" data-arg="${ch.id}" ${state === 'locked' ? 'disabled' : ''}>
                  <span class="ch-num">${state === 'done' ? icon('check', 'ic sm') : state === 'locked' ? icon('lock', 'ic sm') : ch.id}</span>
                  <span class="ch-title"><b>${state === 'locked' ? `Bölüm ${ch.id}` : ch.title}</b><small>${state === 'locked' ? 'Kilitli' : `${done}/${b - a} görev`}</small></span>
                  <span class="ch-bar"><i style="width:${((done / (b - a)) * 100).toFixed(0)}%"></i></span>
                </button>${list}</div>`;
            }).join('');
            return now + `<h3 class="sub">Bölümler</h3><div class="chapters">${chapters}</div>`;
          }
          return ACHIEVEMENTS.map((a) => {
            const t = achievementTier(s, a.id);
            const v = s.stats[a.stat] ?? 0;
            const nextT = a.thresholds[Math.min(t.claimed, a.thresholds.length - 1)];
            const can = t.reached > t.claimed;
            const maxed = t.claimed >= a.thresholds.length;
            return `<div class="row-card">
              <div class="rc-ic">${icon('trophy', 'ic lg')}<span class="tier">${t.claimed}/${a.thresholds.length}</span></div>
              <div class="rc-main"><b>${a.title}</b><small>${a.description}: ${fmt(Math.min(v, nextT))} / ${fmt(nextT)}</small><div class="bar thin"><i style="width:${maxed ? 100 : Math.min(100, (v / nextT) * 100).toFixed(1)}%"></i></div></div>
              <div class="rc-side">${maxed ? `<span class="hired-tag">${icon('check')}Tamam</span>` : `${gem(a.gems[t.claimed])}<button class="btn btn-green sm" data-act="ach" data-arg="${a.id}" ${can ? '' : 'disabled'}>Al</button>`}</div>
            </div>`;
          }).join('');
        },
        act: (act, arg) => {
          if (act === 'qshow') { this.close(); host.showQuest(); return; }
          if (act === 'qclaim') { host.claimQuest(); return; }
          if (act === 'chap') { const n = Number(arg); this.chapOpen = this.chapOpen === n ? -1 : n; host.sfx('click'); return; }
          if (act === 'daily' && this.fail(G().claimDaily(arg!))) host.sfx('reward');
          if (act === 'ach' && this.fail(G().claimAchievement(arg!))) host.sfx('reward');
        },
      },

      orders: {
        title: 'Siparişler', icon: 'orders', tone: 'red',
        body: () => {
          const s = S(), now = G().now();
          const cards = s.orders.list.map((o) => {
            const p = PRODUCT_MAP[o.product];
            const ok = G().canDeliverOrder(o), got = Math.min(o.amount, o.packed + (ok ? s.inventory[o.product] : 0));
            const note = ok ? 'Hazır, teslim edebilirsin' : o.packing ? `${fmt(o.packed)} / ${fmt(o.amount)} ayrıldı` : o.packed ? `${fmt(o.packed)} ayrıldı, bekliyor` : `Depoda ${fmt(s.inventory[o.product])}`;
            return `<div class="row-card order${o.packing ? ' packing' : ''}${ok ? ' ready' : ''}">
              <div class="rc-ic">${icon(p.icon, 'ic lg')}</div>
              <div class="rc-main"><b>${fmt(o.amount)} ${p.name}</b><small>${note} · ${icon('clock', 'ic xs')}${fmtTime((o.expiresAt - now) / 1000)}</small><div class="bar thin"><i style="width:${((got / o.amount) * 100).toFixed(1)}%"></i></div></div>
              <div class="rc-side">${rewardHtml(o.gold, o.gems)}${ok ? `<button class="btn btn-gold sm" data-act="deliver" data-arg="${o.id}">Teslim et</button>`
                : o.packing ? `<button class="link" data-act="goto" data-arg="${o.product}">Üretime git</button>`
                : `<button class="btn btn-green sm" data-act="prepare" data-arg="${o.id}">Hazırla</button>`}</div>
            </div>`;
          }).join('');
          const empty = CONFIG.orders.slots - s.orders.list.length;
          const wait = Math.max(0, (s.orders.nextRefreshAt - now) / 1000);
          return `<p class="hint">Siparişler pazar fiyatının ${CONFIG.orders.rewardMult.toLocaleString('tr-TR')} katını öder. <b>Hazırla</b> dersen o ürün satılmaz, binalara da gitmez, önce siparişe ayrılır. Aynı anda bir sipariş hazırlanır.</p>${requestHtml(s, now, rewardHtml)}${cards}${empty > 0 ? `<div class="row-card ghost">${icon('clock')}<span>Yeni sipariş ${fmtTime(wait)} içinde</span></div>` : ''}${s.buildings.port?.built ? contractsHtml(s, now) : ''}`;
        },
        act: (act, arg) => {
          if (act === 'deliver' && this.fail(G().deliverOrder(arg!))) host.sfx('reward');
          if (act === 'request' && this.fail(G().deliverRequest())) host.sfx('reward');
          if (act === 'contract' && this.fail(G().acceptContract(arg!))) host.sfx('reward');
          if (act === 'abandonContract' && this.fail(G().abandonContract())) host.sfx('error');
          if (act === 'prepare' && this.fail(G().prepareOrder(arg!))) host.sfx('click');
          if (act === 'goto') { const b = buildingProducing(arg!); if (b) { this.close(); host.focusBuilding(b); } }
        },
      },

      logistics: {
        title: 'Nakliye Merkezi', icon: 'route', tone: 'green',
        tabs: [['fleet', 'Filo'], ['deliveries', 'Teslimat'], ['rail', 'Tren']],
        body: (tab) => tab === 'deliveries' ? deliveriesHtml(G()) : tab === 'rail' ? railHtml(G()) : fleetHtml(G()),
        act: (act, arg) => {
          const g = G();
          if (act === 'vsend' && this.fail(g.dispatchVehicle(Number(arg)))) host.sfx('truck');
          if (act === 'vbuy' && this.fail(g.buyVehicle())) host.sfx('build');
          if (act === 'vup' && this.fail(g.upgradeVehicle(Number(arg)))) host.sfx('upgrade');
          if (act === 'route') { const [id, r] = arg!.split(':'); if (this.fail(g.setRoute(Number(id), r as RouteId))) host.sfx('click'); }
          if (act === 'dsend' && this.fail(g.sendDelivery(arg!))) host.sfx('truck');
          if (act === 'ddecline' && this.fail(g.declineDelivery(arg!))) host.sfx('click');
          if (act === 'tsend' && this.fail(g.dispatchTrain())) host.sfx('whistle');
          if (act === 'rail') { g.setSell(arg!, g.state.sell[arg!] === 'rail' ? PRODUCT_MAP[arg!].defaultSell : 'rail'); host.sfx('click'); }
          if (act === 'focus' || act === 'goto') { const b = act === 'focus' ? arg! : buildingProducing(arg!); if (b) { this.close(); host.focusBuilding(b); } }
        },
      },

      // the "tab" is the building tapped on the map
      city: {
        title: 'Çınarkent', icon: 'city', tone: 'teal',
        body: () => cityHtml(),
        parts: () => cityParts(G(), (id) => host.picture(id)),
        act: (act, arg) => {
          if (act === 'tax' && this.fail(G().takeTax())) return;
          if (act === 'crew' && this.fail(G().sendCrew())) { const e = S().city.event; this.close(); if (e) host.lookAtTown(e.at); return; }
          if (act === 'cgo') { this.close(); host.lookAtTown(arg!); return; }
          if (act === 'cbuild') {
            const from = S().city.levels[arg as CityId] ?? 0;
            if (!this.fail(G().buildCity(arg!))) return;
            // a new look is worth watching from the street
            if (arg === 'city_homes' || cityTier(from) !== cityTier(from + 1)) { this.close(); host.lookAtTown(arg!); }
          }
        },
      },

      // the "tab" of this tab-less screen is the highlighted region (from a sign tap or a map tap)
      regions: {
        title: 'Harita', icon: 'map', tone: 'green',
        body: () => regionsHtml(),
        parts: (tab) => regionsParts(G(), (this.tab = tab || nextLand(G()))),
        act: (act, arg) => {
          if (act === 'rpick') { this.tab = arg!; host.sfx('click'); return; }
          if (act === 'rbuy' && this.fail(G().buyRegion(arg!))) { host.sfx('build'); this.close(); return; }
          if (act === 'rvisit') { this.close(); host.visitRegion(arg!); return; }
          if (act === 'rgo') { this.close(); host.focusRegion(arg!); }
        },
      },

      inventory: {
        title: 'Depo ve satış', icon: 'crate', tone: 'brown',
        tabs: [['raw', 'Ambar · ham'], ['goods', 'Depo · işlenmiş']],
        firstTab: () => (categoryUsed(S(), 'goods') / categoryCapacity(S(), 'goods') > categoryUsed(S(), 'raw') / categoryCapacity(S(), 'raw') ? 'goods' : 'raw'),
        body: (tab) => {
          const s = S(), now = G().now();
          const port = s.buildings.port?.built;
          const rail = s.buildings.rail_station?.built;
          const modes: SellMode[] = ['all', 'surplus', ...(rail ? ['rail' as const] : []), ...(port ? ['export' as const] : []), 'none'];
          const label: Record<SellMode, string> = { all: 'Sat', surplus: 'Fazlası', export: 'İhraç', none: 'Tut', rail: 'Tren' };
          const section = (cat: 'raw' | 'goods', name: string) => {
            const used = categoryUsed(s, cat), cap = categoryCapacity(s, cat);
            const prods = PRODUCTS.filter((p) => p.category === cat && (buildingProducing(p.id) && s.buildings[buildingProducing(p.id)!].built || s.inventory[p.id] > 0));
            return `<div class="inv-head"><b>${name}</b><span>${fmt(used)} / ${fmt(cap)}</span></div><div class="bar ${used >= cap ? 'danger' : ''}"><i style="width:${Math.min(100, (used / cap) * 100).toFixed(1)}%"></i></div>
              ${prods.map((p) => {
                const mode = s.sell[p.id];
                const res = sellReserve(s, p.id);
                return `<div class="inv-row">
                  <div class="rc-ic">${icon(p.icon, 'ic lg')}</div>
                  <div class="rc-main"><b>${p.name}</b><small>${fmt(s.inventory[p.id])} adet${(mode === 'surplus' || mode === 'export' || mode === 'rail') && res > 0 ? ` · ${fmt(res)} yedek` : ''}</small><small class="prices">${icon('coin', 'ic xs')}${fmt(sellPrice(s, p.id, now))}/adet${rail ? ` · tren ${fmt(trainPrice(s, p.id, now))}` : ''}${port ? ` · ihracat ${fmt(exportPrice(s, p.id, now))}` : ''}</small></div>
                  <div class="seg sm">${modes.map((m) => `<button data-act="sell" data-arg="${p.id}:${m}" class="${mode === m ? 'on' : ''}">${label[m]}</button>`).join('')}</div>
                </div>`;
              }).join('') || '<small class="hint">Henüz ürün yok.</small>'}`;
          };
          return `${howto('inventory', 'Her ürünün nasıl satılacağını seç.', `Kamyon "Sat" işaretli ürünlerin hepsini, "Fazlası" işaretlileri binaların ihtiyacından artanı taşır. En değerli ürünler önce yüklenir.${rail ? ' "Tren" işaretli ürünleri yalnızca yük treni şehre taşır (yedek bırakarak) ve pazardan pahalıya satar.' : ''}${port ? ' "İhraç" işaretli ürünleri yalnızca limandaki gemi taşır (yedek bırakarak) ve ülke talebine göre daha yüksek fiyata satar.' : ''} "Tut" işaretli ürünler satılmaz.`)}${tab === 'goods' ? section('goods', 'Depo · işlenmiş ürünler') : section('raw', 'Ambar · ham ürünler')}`;
        },
        act: (act, arg) => {
          if (act === 'sell') { const [p, m] = arg!.split(':'); G().setSell(p, m as SellMode); host.sfx('click'); }
        },
      },

      shop: {
        title: 'Mağaza', icon: 'shop', tone: 'blue',
        tabs: [['decor', 'Süsler'], ['skin', 'Görünümler'], ['gems', 'Elmas']],
        body: (tab) => {
          const s = S();
          if (tab !== 'gems') return `${rankHtml()}<p class="hint">Nazar Boncuğu <b>kuşak hedeflerinden</b> ve <b>miras yatırımından</b> gelir. Aldıkların her kuşakta seninle kalır.</p>
            <button class="btn btn-gold sm wide" data-act="goals">${icon('target', 'ic sm')}Kuşak hedeflerini göster</button>${wares(tab as 'decor' | 'skin')}`;
          return `<div class="gem-balance">${icon('gem', 'ic lg')}<b>${fmt(s.gems)}</b><small>Elmaslar görevlerden, başarımlardan, siparişlerden ve seviye atlayarak kazanılır.</small></div>
            ${SHOP_ITEMS.map((it) => {
              const cost = G().shopCost(it.id);
              const avail = G().shopAvailable(it.id);
              const extra = it.effect.type === 'offlineCap' ? `<small>Şu anki sınır: ${fmtTime(offlineCapSeconds(s))} · ${s.shop.purchases[it.id] ?? 0}/${it.effect.maxPurchases}</small>` : '';
              return `<div class="row-card">
                <div class="rc-ic">${icon(it.icon, 'ic lg')}</div>
                <div class="rc-main"><b>${it.name}</b><small>${it.description}</small>${extra}</div>
                <div class="rc-side"><button class="btn btn-blue sm ${s.gems < cost ? 'poor' : ''}" data-act="buy" data-arg="${it.id}" ${avail ? '' : 'disabled'}>${avail ? `${icon('gem', 'ic sm')}${cost}` : 'Maks'}</button></div>
              </div>`;
            }).join('')}`;
        },
        act: (act, arg) => {
          if (act === 'buy' && this.fail(G().buyShopItem(arg!))) host.sfx('reward');
          if (act === 'goals') this.open('prestige', 'goals');
          if (act === 'wear' && this.fail(G().toggleCosmetic(arg!))) host.sfx('click');
          if (act === 'ware' && this.fail(G().buyCosmetic(arg!))) { this.close(); host.sfx('build'); host.tryOut(arg!); G().toast(`${COSMETIC_MAP[arg!].name} artık vadinde!`, 'good'); }
          if (act === 'try') { this.close(); host.tryOut(arg!); if (!S().heritage.owned.includes(arg!)) G().toast(`${COSMETIC_MAP[arg!].name}: kısa bir önizleme`, 'info'); }
        },
      },

      name: {
        title: 'Çiftliğinin adı', icon: 'home', tone: 'gold', static: true,
        body: () => `<div class="name-board"><b data-ref="board">${S().farmName || 'Çiftliğinin adı'}</b></div>
          <p class="hint">Tabelana, ekranın üstündeki plakaya ve açılış ekranına yazılır. İstediğin zaman değiştirebilirsin.</p>
          ${nameField(S().farmName)}
          <button class="btn btn-green" data-act="rename">Tabelayı as</button>`,
        act: (act) => {
          const input = this.box.querySelector<HTMLInputElement>('.name-in')!;
          if (act === 'dice') { host.sfx('click'); input.value = suggestFarmName(input.value); this.previewName(); }
          if (act === 'rename' && this.fail(G().renameFarm(input.value))) { this.close(); host.sfx('build'); host.focusSign(); }
          return 'keep';
        },
      },
      farm: {
        title: 'Çiftlik', icon: 'home', tone: 'gold',
        tabs: [['build', 'Binalar'], ['stats', 'İstatistik']],
        act: (act, arg) => {
          if (act === 'name') { this.open('name'); return; }
          if (act === 'goto') { this.close(); host.focusBuilding(arg!); }
          if (act === 'land') this.open('regions', arg);
        },
        body: (tab) => {
          if (tab === 'build') return farmHtml(G());
          const s = S(), st = s.stats;
          const row = (k: string, v: string) => `<div class="kv"><span>${k}</span><b>${v}</b></div>`;
          const n = (k: string) => fmt(st[k] ?? 0);
          const group = (title: string, ic: string, rows: string) => `<h3 class="sub">${icon(ic, 'ic sm')}${title}</h3><div class="stat-grid">${rows}</div>`;
          const produced = PRODUCTS.filter((p) => (st[`produced_${p.id}`] ?? 0) > 0)
            .sort((a, b) => (st[`produced_${b.id}`] ?? 0) - (st[`produced_${a.id}`] ?? 0))
            .map((p) => `<div class="kv"><span>${icon(p.icon, 'ic xs')}${p.name}</span><b>${fmt(st[`produced_${p.id}`])}</b></div>`).join('');
          const built = BUILDINGS.filter((b) => s.buildings[b.id].built).length;
          return `<div class="fleet-sum">
              <div><b>${fmt(G().incomePerSecond())}</b><small>gelir / sn</small></div>
              <div><b>${s.level}</b><small>oyuncu seviyesi</small></div>
              <div><b>${built}/${BUILDINGS.length}</b><small>bina</small></div>
              <div><b>${fmtTime(st.playSeconds ?? 0)}</b><small>oyun süresi</small></div>
            </div>
            ${group('Çiftlik', 'home', `
              ${row('Çiftlik aşaması', `${s.stage} · ${STAGES.find((x) => x.id === s.stage)!.name}`)}
              ${row('Bölgeler', `${s.regions.length}/${REGIONS.length - 1}`)}
              ${row('Geliştirme', n('upgrades'))}
              ${row('İşe alınan personel', n('hires'))}
              ${row('Elle toplama', n('taps'))}`)}
            ${group('Kazanç', 'coin', `
              ${row('Bu turda kazanılan', fmt(s.run.earned))}
              ${row('Toplam kazanç', n('totalEarned'))}
              ${row('Teslim edilen sipariş', n('orders'))}
              ${(st.requests ?? 0) > 0 ? row('Köylü isteği', n('requests')) : ''}
              ${(st.contracts ?? 0) > 0 ? row('Tamamlanan sözleşme', n('contracts')) : ''}
              ${row('Miras yatırımı', fmt(s.prestige.count))}
              ${row('Altın Başak (toplam / harcanabilir)', `${fmt(s.prestige.tokens)} / ${fmt(G().sheavesAvailable())}`)}`)}
            ${group('Nakliye', 'truck', `
              ${row('Kamyon seferi', n('trips'))}
              ${row('Müşteri teslimatı', n('deliveries'))}
              ${row('Tren seferi', n('trainTrips'))}
              ${(st.voyages ?? 0) > 0 ? row('Gemi seferi', n('voyages')) : ''}
              ${(st.cartTrips ?? 0) > 0 ? row('Araba turu', n('cartTrips')) : ''}`)}
            ${produced ? group('Üretim', 'crate', produced) : ''}`;
        },
      },

      settings: {
        title: 'Ayarlar', icon: 'gear', tone: 'gray', static: true,
        body: () => {
          const s = S().settings;
          const vol = (k: 'musicVol' | 'sfxVol' | 'ambVol', ic: Parameters<typeof icon>[0], l: string) =>
            `<label class="set-row vol"><span>${icon(ic)}${l}</span><input type="range" min="0" max="100" step="5" value="${Math.round(s[k] * 100)}" data-vol="${k}" aria-label="${l}"><output>${Math.round(s[k] * 100)}</output></label>`;
          const qBtn = (v: string, l: string) => `<button data-act="quality" data-arg="${v}" class="${s.quality === v ? 'on' : ''}">${l}</button>`;
          return `
            <div class="set-row"><span>${icon('home')}${S().farmName || 'Çiftliğinin adı'}</span><button class="btn btn-green sm" data-act="name">${S().farmName ? 'Değiştir' : 'İsim ver'}</button></div>
            <div class="set-row"><span>${icon('sound')}Ses efektleri</span><button class="switch ${s.sfx ? 'on' : ''}" data-act="sfx" aria-pressed="${s.sfx}"><i></i></button></div>
            <div class="set-row"><span>${icon('music')}Müzik</span><button class="switch ${s.music ? 'on' : ''}" data-act="music" aria-pressed="${s.music}"><i></i></button></div>
            ${vol('musicVol', 'music', 'Müzik sesi')}${vol('sfxVol', 'sound', 'Efekt sesi')}${vol('ambVol', 'wheat', 'Çevre sesleri')}
            <p class="hint">Çevre sesleri: rüzgâr, nehir, kuşlar, gece böcekleri; yakınlaşınca hayvanlar ve çalışan binalar. Kameranın baktığı yere göre değişir.</p>
            <div class="set-row"><span>${icon('sun')}Gün-gece ve hava durumu</span><button class="switch ${s.dayNight ? 'on' : ''}" data-act="dayNight" aria-pressed="${s.dayNight}"><i></i></button></div>
            <div class="set-row"><span>${icon('autumn')}Mevsimler</span><button class="switch ${s.seasons ? 'on' : ''}" data-act="seasons" aria-pressed="${s.seasons}"><i></i></button></div>
            <p class="hint">Yalnızca görseldir; üretimi etkilemez.</p>
            <div class="set-row col"><span>${icon('star')}Grafik kalitesi <small>(şu an: ${host.qualityLabel()})</small></span><div class="seg">${qBtn('auto', 'Otomatik')}${qBtn('low', 'Düşük')}${qBtn('medium', 'Orta')}${qBtn('high', 'Yüksek')}</div><small class="hint">Orta: renk düzenleme ve gece ışık parlaması. Yüksek: ayrıca ortam gölgesi. Kalite değişikliği oyunu yeniden yükleyerek uygulanır. İlerlemen kaydedilir.</small></div>
            <h3 class="sub">Kayıt</h3>
            <p class="hint">Oyun her ${CONFIG.autosaveSeconds} saniyede ve kapatılırken otomatik kaydedilir.</p>
            <div class="btn-row"><button class="btn btn-green sm" data-act="save">Şimdi kaydet</button><button class="btn btn-blue sm" data-act="export">Dışa aktar</button></div>
            <textarea data-ref="saveText" placeholder="Kayıt kodunu buraya yapıştır" rows="3" spellcheck="false"></textarea>
            <div class="btn-row"><button class="btn btn-gold sm" data-act="import">İçe aktar</button><button class="btn btn-red sm" data-act="reset">${this.confirmReset ? 'Emin misin? Tekrar dokun' : 'Oyunu sıfırla'}</button></div>
            <h3 class="sub">Eğitim</h3>
            <p class="hint">Açılış hikâyesini ve Bekir Amca'nın rehberliğini baştan izle. İlerlemen değişmez.</p>
            <div class="btn-row"><button class="btn btn-blue sm" data-act="tutorial">Eğitimi yeniden başlat</button></div>
            <h3 class="sub">Kontroller</h3>
            ${howto('controls', 'Fare, dokunmatik ve klavye kontrolleri.', `Sürükle: haritada gez · Tekerlek / iki parmak: imlecin olduğu yere yakınlaştır · Çift dokun: o noktaya yakınlaş · Sağ tık veya iki parmakla çevir: döndür · Sağdaki düğmeler: yakınlaştır, döndür, tüm çiftlik · Klavye: WASD/oklar (basılı tut), Q/E döndür, +/- yakınlaştır, H tüm çiftlik, [ ] önceki/sonraki bina, Esc kapat · Geliştir düğmesini basılı tutarak art arda geliştir`)}
            <p class="hint ver">Bereket Vadisi v${__APP_VERSION__} · Kayıt sürümü ${CONFIG.saveVersion}</p>`;
        },
        act: (act, arg, el) => {
          const s = S().settings;
          const ta = this.box.querySelector<HTMLTextAreaElement>('[data-ref="saveText"]');
          if (act === 'name') { this.open('name'); return 'keep'; }
          if (act === 'sfx') { s.sfx = !s.sfx; host.applySettings(); }
          if (act === 'music') { s.music = !s.music; host.applySettings(); }
          if (act === 'dayNight' || act === 'seasons') {
            s[act] = !s[act];
            host.applySettings();
            el?.classList.toggle('on', s[act]);
            el?.setAttribute('aria-pressed', String(s[act]));
            host.sfx('click');
            return 'keep';
          }
          if (act === 'quality') { s.quality = arg as typeof s.quality; host.saveNow().then(() => location.reload()); }
          if (act === 'save') host.saveNow().then((ok) => G().toast(ok ? 'Oyun kaydedildi' : 'Kayıt başarısız oldu', ok ? 'good' : 'warn'));
          if (act === 'export' && ta) {
            const text = host.exportSave();
            ta.value = text;
            ta.select();
            navigator.clipboard?.writeText(text).then(() => G().toast('Kayıt kodu panoya kopyalandı', 'good'), () => G().toast('Kayıt kodu kutuya yazıldı; elle kopyala', 'info'));
            return 'keep';
          }
          if (act === 'import' && ta) {
            if (!ta.value.trim()) { G().toast('Önce kayıt kodunu yapıştır', 'warn'); return 'keep'; }
            if (host.importSave(ta.value)) { G().toast('Kayıt yüklendi', 'good'); this.close(); } else G().toast('Kayıt kodu geçersiz', 'warn');
            return 'keep';
          }
          if (act === 'tutorial') { this.close(); host.restartTutorial(); return undefined; }
          if (act === 'reset') {
            if (!this.confirmReset) { this.confirmReset = true; }
            else { host.resetGame(); this.close(); return undefined; }
          }
          host.sfx('click');
          return undefined;
        },
      },

      prestige: {
        title: 'Miras yatırımı', icon: 'sheaf', tone: 'gold',
        tabs: [['invest', 'Yatırım'], ['goals', 'Hedefler'], ['perks', 'Miras Mağazası']],
        body: (tab) => {
          const s = S();
          if (tab === 'goals') return `${rankHtml()}<p class="hint">Bu hedefler her kuşakta yeniden başlar, ödülü kendiliğinden gelir.</p>
            ${HERITAGE_GOALS.map((x) => {
              const done = s.heritage.goals.includes(x.id), v = Math.min(x.amount, goalValue(s, x));
              return `<div class="row-card goal${done ? ' claimed' : ''}"><div class="rc-ic">${icon(done ? 'check' : x.icon, 'ic lg')}</div>
                <div class="rc-main"><b>${x.title}</b>${done ? '<small>Tamamlandı</small>' : `<div class="bar thin"><i style="width:${((v / x.amount) * 100).toFixed(1)}%"></i></div><small>${v} / ${x.amount}</small>`}</div>
                <div class="rc-side"><span class="price bead">${icon('bead', 'ic sm')}${x.beads}</span></div></div>`;
            }).join('')}
            <button class="btn btn-blue wide" data-act="bazaar">${icon('shop', 'ic sm')}Süs çarşısına git</button>`;
          if (tab === 'perks') {
            const avail = G().sheavesAvailable();
            return `<div class="prestige-card">${icon('sheaf', 'ic lg')}<div><b>${fmt(avail)} Altın Başak harcanabilir</b><small>Harcamak kâr bonusunu düşürmez: bonus, şimdiye kadar kazandığın tüm başaklardan (${fmt(s.prestige.tokens)}) hesaplanır.</small></div></div>
              ${LEGACY_PERKS.map((p) => {
                const lv = s.prestige.perks[p.id] ?? 0;
                const cost = G().legacyCost(p.id);
                const pips = p.costs.map((_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('');
                return `<div class="row-card">
                  <div class="rc-ic">${icon(p.icon, 'ic lg')}</div>
                  <div class="rc-main"><b>${p.name}</b><small>${p.description}</small><div class="pips">${pips}</div><small class="hint">${legacyEffectText(p, lv)}</small></div>
                  <div class="rc-side">${cost === undefined ? '<span class="tag-max">Maks</span>' : `<button class="btn btn-gold sm ${avail < cost ? 'poor' : ''}" data-act="perk" data-arg="${p.id}">${icon('sheaf', 'ic sm')}${cost}</button>`}</div>
                </div>`;
              }).join('')}`;
          }
          const gain = G().prestigeAvailable(), beads = G().prestigeBeads();
          const curBonus = Math.round(s.prestige.tokens * CONFIG.prestige.profitPerToken * 100);
          const newBonus = Math.round((s.prestige.tokens + gain) * CONFIG.prestige.profitPerToken * 100);
          return `${rankHtml()}<p class="desc">Çiftliği varislerine devret ve yatırımcılarla yeniden başla. Altın, binalar, personel ve stoklar sıfırlanır; elmaslar, başarımlar, geliştirmeler, süsler, şehrin ilk iki seviyesi, <b>Altın Başaklar</b> ve <b>Nazar Boncukları</b> kalır.</p>
            <div class="prestige-card big">${icon('sheaf', 'ic xl')}<div><b>+${fmt(gain)} Altın Başak</b><small>Kâr bonusu: +%${fmt(curBonus)} → +%${fmt(newBonus)}</small></div></div>
            <div class="prestige-card bead">${icon('bead', 'ic lg')}<div><b>+${fmt(beads)} Nazar Boncuğu</b><small>Süs çarşısında harcanır. Yüksek aşamada ve rütbede daha çok gelir.</small></div></div>
            <div class="kv"><span>Bu turda kazanılan</span><b>${fmt(s.run.earned)}</b></div>
            <div class="kv"><span>Gerekli asgari kazanç</span><b>${fmt(CONFIG.prestige.minRunEarnings)}</b></div>
            <p class="hint">Daha fazla kazandıkça daha çok başak alırsın (kazancın karekökü ile artar). Her başak tüm satışlara kalıcı +%${CONFIG.prestige.profitPerToken * 100} ekler. Başaklarını <b>Miras Mağazası</b> sekmesinde kalıcı geliştirmelere de harcayabilirsin.</p>
            <button class="btn btn-gold wide big" data-act="prestige" ${gain > 0 ? '' : 'disabled'}>${icon('sheaf')}<b>${this.confirmPrestige ? 'Onaylıyor musun? Tekrar dokun' : 'Yatırım yap ve yeniden başla'}</b></button>`;
        },
        act: (act, arg) => {
          if (act === 'bazaar') { this.open('shop', 'decor'); return; }
          if (act === 'perk') { if (this.fail(G().buyLegacy(arg!))) host.sfx('reward'); return; }
          if (act !== 'prestige') return;
          if (!this.confirmPrestige) { this.confirmPrestige = true; host.sfx('click'); return; }
          if (this.fail(G().prestige())) host.sfx('levelUp');
        },
      },

      generation: {
        title: 'Yeni kuşak', icon: 'sheaf', tone: 'gold', static: true,
        body: () => {
          const g = this.generation;
          return `<div class="stage-hero"><span class="num big">${g.count + 1}</span><h3>${HERITAGE_RANKS[G().heritageRank() - 1].name}</h3><p>Çiftlik ${g.count + 1}. kuşağa geçti. Toprak aynı, bereket daha büyük.</p></div>
            <div class="spoils"><div class="prestige-card">${icon('sheaf', 'ic lg')}<div><b>+${fmt(g.sheaves)} Altın Başak</b><small>Tüm kârlar artık +%${fmt(Math.round(S().prestige.tokens * CONFIG.prestige.profitPerToken * 100))}</small></div></div>
            <div class="prestige-card bead">${icon('bead', 'ic lg')}<div><b>+${fmt(g.beads)} Nazar Boncuğu</b><small>Harcanabilir: ${fmt(G().beadsAvailable())}</small></div></div></div>
            <div class="btn-row center"><button class="btn btn-gold" data-act="perks">${icon('sheaf', 'ic sm')}Geliştir</button><button class="btn btn-blue" data-act="bazaar">${icon('shop', 'ic sm')}Süs çarşısı</button></div>
            <button class="btn btn-green wide" data-act="ok">Tarlaya dön</button>`;
        },
        act: (act) => {
          if (act === 'ok') this.close();
          if (act === 'perks') this.open('prestige', 'perks');
          if (act === 'bazaar') this.open('shop', 'decor');
        },
      },

      offline: {
        title: 'Tekrar hoş geldin!', icon: 'moon', tone: 'purple', static: true,
        body: () => {
          const r = this.offline;
          if (!r) return '';
          const capped = r.seconds > r.cappedSeconds;
          const items = Object.entries(r.produced).map(([p, n]) => `<span class="chipp">${icon(PRODUCT_MAP[p].icon)}${fmt(n)}</span>`).join('');
          return `<p class="desc">Sen yokken ${fmtTime(r.seconds)} geçti. İşçilerin çiftliği çalıştırmaya devam etti.</p>
            <div class="big-reward">${icon('coin', 'ic xl')}<b>+${fmt(r.revenue)}</b></div>
            ${items ? `<div class="contents center">${items}</div>` : '<p class="hint center">Otomatik üretim yoktu. İşçi alırsan çiftlik sen yokken de çalışır.</p>'}
            ${capped ? `<p class="hint center">Çevrimdışı kazanç ${fmtTime(r.cappedSeconds)} ile sınırlı. Mağazadaki "Gece Vardiyası" sınırı uzatır.</p>` : ''}
            <div class="btn-row center"><button class="btn btn-green" data-act="ok">Harika!</button>${r.revenue > 0 ? `<button class="btn btn-blue" data-act="double">×2 al ${icon('gem', 'ic sm')}10</button>` : ''}</div>`;
        },
        act: (act) => {
          if (act === 'ok') { this.close(); host.sfx('coin'); }
          if (act === 'double') {
            const s = S();
            if (s.gems < 10) { this.fail({ ok: false, reason: 'Yeterli elmas yok' }); return; }
            s.gems -= 10;
            s.gold += this.offline!.revenue;
            s.run.earned += this.offline!.revenue;
            s.stats.totalEarned = (s.stats.totalEarned ?? 0) + this.offline!.revenue;
            host.sfx('reward');
            this.close();
          }
        },
      },

      chapter: {
        title: 'Yeni bölüm', icon: 'scroll', tone: 'green', static: true,
        body: () => {
          const ch = CHAPTERS.find((c) => c.id === this.chapterShown);
          if (!ch) return '';
          const first = MAIN_QUESTS[chapterRange(ch)[0]];
          return `<div class="stage-hero chapter-hero"><span class="num big">${ch.id}</span><small>Bölüm ${ch.id}</small><h3>${ch.title}</h3></div>
            <div class="coach-line big"><div class="coach-face">${icon('bekir')}</div><p><b>Bekir Amca</b>${escapeHtml(ch.story)}</p></div>
            ${first ? `<div class="kv"><span>İlk görev</span><b>${escapeHtml(first.title)}</b></div>` : ''}
            <div class="btn-row center"><button class="btn btn-green" data-act="go">${icon('target', 'ic sm')}Başlayalım</button></div>`;
        },
        act: (act) => { if (act === 'go') { this.close(); host.showQuest(); } },
      },

      stage: {
        title: 'Yeni aşama!', icon: 'trophy', tone: 'gold', static: true,
        body: () => {
          const st = STAGES.find((x) => x.id === this.stageShown);
          if (!st) return '';
          const unlocked = BUILDINGS.filter((b) => b.stageRequired === st.id);
          const lands = REGIONS.filter((r) => r.stageRequired === st.id);
          return `<div class="stage-hero"><span class="num big">${st.id}</span><h3>${st.name}</h3><p>${st.description}</p></div>
            <div class="kv"><span>Kalıcı kâr çarpanı</span><b>×${st.profitMult}</b></div>
            ${unlocked.length ? `<h3 class="sub">Açılan binalar</h3><div class="contents">${unlocked.map((b) => `<button class="chipp out" data-act="goto" data-arg="${b.id}">${icon('hammer')}${b.name}</button>`).join('')}</div>` : ''}
            ${lands.length ? `<h3 class="sub">Açılan bölgeler</h3><div class="contents">${lands.map((r) => `<button class="chipp out" data-act="land" data-arg="${r.id}">${icon('map')}${r.name}</button>`).join('')}</div>` : ''}
            <div class="btn-row center"><button class="btn btn-green" data-act="ok">Devam et</button></div>`;
        },
        act: (act, arg) => {
          if (act === 'ok') this.close();
          if (act === 'goto') { this.close(); host.focusBuilding(arg!); }
          if (act === 'land') this.open('regions', arg);
        },
      },
    };
  }
}


/** v0.32: the villager waiting for a little of something, on top of the orders. */
function requestHtml(s: GameState, now: number, rewardHtml: (gold: number, gems: number) => string): string {
  const q = s.requests.active;
  if (!q) return '';
  const p = PRODUCT_MAP[q.product];
  const have = q.packed + s.inventory[q.product];
  const ok = have >= q.amount;
  return `<div class="row-card order villager-req">
    <div class="rc-ic">${icon(p.icon, 'ic lg')}</div>
    <div class="rc-main"><small class="req-who">${icon('gift', 'ic xs')}${escapeHtml(q.name)} istiyor</small><b>${fmt(q.amount)} ${p.name}</b><small>Elinde: ${fmt(have)} · ${icon('clock', 'ic xs')}${fmtTime(Math.max(0, (q.expiresAt - now) / 1000))}</small><div class="bar thin"><i style="width:${Math.min(100, (have / q.amount) * 100).toFixed(1)}%"></i></div></div>
    <div class="rc-side">${rewardHtml(q.gold, q.gems)}<button class="btn btn-green sm" data-act="request" ${ok ? '' : 'disabled'}>Teslim et</button>${ok ? '' : `<button class="link" data-act="goto" data-arg="${q.product}">Üretime git</button>`}</div>
  </div>`;
}
