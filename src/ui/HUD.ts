import { cityReady } from './city';
import { BUILDINGS, REGIONS, STAGES, seasonAt } from '../data';
import type { GoalType } from '../data';
import type { HudPart } from './Tutorial';
import type { Game } from '../game/Game';
import { categoryCapacity, categoryUsed, xpForLevel } from '../game/economy';
import { achievementTier, chapterOf, chapterRange, currentMainQuest, dailyProgress, dockOpen, isUnlockable, mainQuestProgress } from '../game/progression';
import { questHint } from '../game/questHint';
import { ACHIEVEMENTS } from '../data';
import { fmt, fmtRate } from '../core/format';
import { h, onTapAction, q, setHTML, setText, toggle } from './dom';
import { icon } from './icons';

/** What a quest asks for, at a glance. */
const GOAL_ICON: Partial<Record<GoalType, string>> = {
  stalls: 'market', fairs: 'market', taps: 'wheat', collect: 'wheat', produce: 'gear', sell: 'coin', earn: 'coin', trips: 'truck', vehicles: 'truck', vehicleUpgrades: 'truck', deliveries: 'gift',
  build: 'hammer', signatures: 'hammer', level: 'up', upgrades: 'up', cartUpgrades: 'up', hire: 'worker', hireManager: 'manager', orders: 'orders', contracts: 'contract',
  voyages: 'ship', trainTrips: 'train', regions: 'map', stage: 'trophy', achievements: 'trophy', dailies: 'calendar', sellModes: 'crate', crates: 'crate', prestige: 'sheaf', perks: 'sheaf',
};

/** Always-visible heads-up display: currencies, level, quest tracker and dock. */
export class HUD {
  readonly el = h('div', 'hud');
  onAction?: (act: string, arg?: string) => void;
  private goldShown = 0;
  private trackerBottom = 0;
  /** Phones: the quest note is one slim line; a tap unfolds its hint until then. */
  private peekUntil = 0;
  peekQuest(): void { this.peekUntil = performance.now() + 6000; }
  /** The guide is pointing at the current quest: show its hint. */
  guideOn = false;

  constructor(root: HTMLElement, private game: Game) {
    this.el.innerHTML = `
      <div class="hud-top">
        <div class="plate" data-act="farm" data-arg="stats" role="button" tabindex="0" aria-label="Seviye, aşama ve istatistikler" title="İstatistikler">
          <span class="plate-lvl"><b data-ref="lvl">1</b></span>
          <span class="plate-body"><b data-ref="stage"></b><span class="plate-bar" data-ref="stageBar"><i></i></span></span>
        </div>
        <div class="wallet">
          <div class="pill gold" data-act="inventory" role="button" tabindex="0" aria-label="Altın, depo ve satış" data-ref="pGold">${icon('coin', 'ic pill-ic')}<b data-ref="gold">0</b><small data-ref="income">0/sn</small></div>
          <div class="pill gem" data-act="shop" data-arg="gems" role="button" tabindex="0" aria-label="Elmas mağazası" title="Elmas mağazası" data-ref="pGems">${icon('gem', 'ic pill-ic')}<b data-ref="gems">0</b><i class="pill-plus">${icon('plus')}</i></div>
          <div class="pill bead" data-act="shop" data-arg="decor" role="button" tabindex="0" aria-label="Nazar Boncuğu ve süs çarşısı" title="Süs çarşısı" data-ref="pBeads">${icon('bead', 'ic pill-ic')}<b data-ref="beads">0</b></div>
        </div>
        <div class="hud-right">
          <div class="boost" data-ref="boost">${icon('boost')}<b data-ref="boostText"></b></div>
          <button class="round-btn season" data-act="season" data-ref="season"></button>
          <button class="round-btn" data-act="settings" aria-label="Ayarlar" title="Ayarlar">${icon('gear')}</button>
        </div>
      </div>
      <div class="tracker" data-act="quest" role="button" tabindex="0" data-ref="tracker" aria-label="Görev: dokun, sana göstereyim">
        <div class="tracker-ic" data-ref="qIcon"></div>
        <div class="tracker-body">
          <div class="tracker-top"><small class="tracker-ch" data-ref="qChapter"></small><span class="tracker-reward" data-ref="qReward"></span></div>
          <span class="tracker-title" data-ref="qTitle"></span>
          <div class="tracker-row"><div class="bar thin"><i data-ref="qBar"></i></div><b class="tracker-num" data-ref="qNum"></b></div>
          <p class="tracker-hint" data-ref="qHint"></p>
        </div>
        <div class="tracker-go">${icon('target', 'ic sm')}<span>Göster</span></div>
        <div class="tracker-claim">${icon('gift', 'ic')}<span>Ödülü al</span></div>
      </div>
      <div class="cam-ctl" role="group" aria-label="Kamera">
        <button class="zoom" data-act="cam" data-arg="in" aria-label="Yakınlaştır" title="Yakınlaştır (+)">${icon('plus')}</button>
        <button class="zoom" data-act="cam" data-arg="out" aria-label="Uzaklaştır" title="Uzaklaştır (-)">${icon('minus')}</button>
        <button data-act="cam" data-arg="rotL" aria-label="Sola döndür" title="Sola döndür (Q)">${icon('rotL')}</button>
        <button data-act="cam" data-arg="rotR" aria-label="Sağa döndür" title="Sağa döndür (E)">${icon('rotR')}</button>
        <button data-act="cam" data-arg="home" aria-label="Tüm çiftliği göster" title="Tüm çiftliği göster (H)">${icon('target')}</button>
      </div>
      <nav class="dock" aria-label="Ana menü">
        <button data-act="farm"><span class="coin">${icon('home')}</span><span>Çiftlik</span><i class="badge" data-ref="bFarm"></i></button>
        <button data-act="inventory"><span class="coin">${icon('crate')}</span><span>Depo</span><i class="badge warn" data-ref="bInv"></i></button>
        <button data-act="logistics"><span class="coin">${icon('truck')}</span><span>Nakliye</span><i class="badge" data-ref="bLog"></i></button>
        <button data-act="orders"><span class="coin">${icon('orders')}</span><span>Siparişler</span><i class="badge" data-ref="bOrders"></i></button>
        <button data-act="city"><span class="coin">${icon('city')}</span><span>Şehir</span><i class="badge" data-ref="bCity"></i></button>
        <button data-act="regions" title="Harita (M)"><span class="coin">${icon('map')}</span><span>Harita</span><i class="badge" data-ref="bMap"></i></button>
        <button data-act="quests"><span class="coin">${icon('calendar')}</span><span>Görevler</span><i class="badge" data-ref="bQuests"></i></button>
      </nav>`;
    root.appendChild(this.el);
    this.parts = [['gold', this.ref('pGold')], ['gems', this.ref('pGems')], ['dock', this.dock], ['camera', q(this.el, '.cam-ctl')], ['season', this.ref('season')], ['tracker', this.ref('tracker')]];
    onTapAction(this.el, (act, arg, el) => { el.classList.remove('fresh'); this.onAction?.(act, arg); });
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (t && t.tagName !== 'BUTTON') { e.preventDefault(); this.onAction?.(t.dataset.act!, t.dataset.arg); }
    });
  }

  private seasonShown: string | undefined = '';
  /** The save the badge was drawn for: loading another one is not a change of season. */
  private seasonOf: unknown = null;

  private get dock() { return q(this.el, '.dock'); }
  private dockBtn(id: string) { return q(this.el, `.dock [data-act="${id}"]`); }
  private parts: [HudPart, HTMLElement][];
  /** Whether the tutorial has introduced a part of the screen yet. */
  shows: (p: HudPart) => boolean = () => true;
  /** Name of the open window, if any. */
  openWindow: () => string | null = () => null;

  /** Shows or hides a part; one that joins during play is marked until its first tap. */
  private reveal(el: HTMLElement, on: boolean) {
    const was = el.dataset.on;
    if (was === String(on)) return;
    el.dataset.on = String(on);
    toggle(el, 'off', !on);
    if (on && was === 'false') el.classList.add('fresh');
  }

  private ref(r: string) { return q(this.el, `[data-ref="${r}"]`); }

  update(dt: number) {
    const g = this.game, s = g.state;
    // count-up animation for gold
    const diff = s.gold - this.goldShown;
    this.goldShown = Math.abs(diff) < 1 || Math.abs(diff) > s.gold * 0.5 ? s.gold : this.goldShown + diff * Math.min(1, dt * 8);
    setText(this.ref('gold'), fmt(this.goldShown));
    setText(this.ref('income'), fmtRate(g.incomePerSecond()));
    setText(this.ref('gems'), fmt(s.gems));
    setText(this.ref('beads'), fmt(g.beadsAvailable()));
    this.reveal(this.ref('pBeads'), s.tutorial.done && s.heritage.beads > 0);
    setText(this.ref('lvl'), String(s.level));
    this.el.style.setProperty('--xp', `${Math.min(100, (s.xp / xpForLevel(s.level)) * 100).toFixed(1)}%`);
    // the farm's name and how far it is from its next stage
    const cur = STAGES[s.stage - 1], next = STAGES[s.stage];
    const pct = next ? Math.max(0, Math.min(1, (s.run.earned - cur.earningsRequired) / (next.earningsRequired - cur.earningsRequired))) : 1;
    // the plate carries the farm's name; an unnamed farm invites to choose one once the tutorial is over
    const ask = !s.farmName && s.tutorial.done, plate = q(this.el, '.plate');
    setText(this.ref('stage'), s.farmName || (ask ? 'Çiftliğine isim ver' : cur.name));
    plate.dataset.act = ask ? 'name' : 'farm';
    toggle(plate, 'ask', ask);
    this.ref('stageBar').style.setProperty('--p', `${(pct * 100).toFixed(1)}%`);
    this.ref('stageBar').title = next ? `Sonraki aşama: ${next.name}, %${Math.floor(pct * 100)}` : 'En yüksek aşama';
    // the storage button fills like a barrel
    const fill = Math.max(categoryUsed(s, 'raw') / categoryCapacity(s, 'raw'), categoryUsed(s, 'goods') / categoryCapacity(s, 'goods'));
    const inv = this.dockBtn('inventory');
    inv.style.setProperty('--fill', `${Math.min(100, fill * 100).toFixed(0)}%`);
    toggle(inv, 'high', fill >= 0.85);

    // parts the tutorial has not introduced yet stay away
    for (const [p, el] of this.parts) this.reveal(el, this.shows(p));
    const win = this.openWindow();
    for (const el of this.dock.children) toggle(el, 'on', (el as HTMLElement).dataset.act === win);
    this.el.parentElement?.classList.toggle('dock-window', !!win && !!this.dock.querySelector(`[data-act="${win}"]`));

    const boosting = g.now() < s.boosts.profitUntil;
    toggle(this.ref('boost'), 'show', boosting);
    const left = (s.boosts.profitUntil - g.now()) / 1000;
    if (boosting) setText(this.ref('boostText'), `×${s.boosts.profitMult} · ${left > 60 ? `${Math.ceil(left / 60)}dk` : `${Math.ceil(left)}sn`}`);

    // the season: its badge, and a word when a new one arrives
    const on = s.settings.seasons !== false, now = on ? seasonAt(s.stats.playSeconds ?? 0).season : null;
    if (now?.id !== this.seasonShown) {
      const el = this.ref('season');
      toggle(el, 'gone', !now);
      if (now) {
        setHTML(el, icon(now.id === 'summer' ? 'sun' : now.id));
        el.setAttribute('aria-label', `Mevsim: ${now.name}`); el.title = now.name;
        if (this.seasonShown && this.seasonOf === s) g.toast(now.hello, 'info');
      }
      this.seasonShown = now?.id;
    }
    this.seasonOf = s;

    const mq = currentMainQuest(s);
    const tr = this.ref('tracker');
    toggle(tr, 'gone', !mq);
    if (mq) {
      const p = mainQuestProgress(s)!;
      const ch = chapterOf(s.quests.mainIndex);
      const [a, b] = chapterRange(ch);
      setText(this.ref('qChapter'), `${ch.title} ${s.quests.mainIndex - a + 1}/${b - a}`);
      setHTML(this.ref('qIcon'), icon(GOAL_ICON[mq.goal.type] ?? 'scroll'));
      setHTML(this.ref('qReward'), `${mq.reward.gold ? `${icon('coin', 'ic xs')}${fmt(mq.reward.gold)}` : ''}${mq.reward.gems ? ` ${icon('gem', 'ic xs')}${mq.reward.gems}` : ''}`);
      setText(this.ref('qTitle'), mq.title);
      setText(this.ref('qNum'), p.target > 1 ? `${fmt(p.value)}/${fmt(p.target)}` : '');
      this.ref('qBar').style.width = `${((p.value / p.target) * 100).toFixed(1)}%`;
      toggle(tr, 'done', p.done);
      const peek = performance.now() < this.peekUntil;
      const showHint = (this.guideOn || peek) && !p.done;
      toggle(tr, 'peek', peek);
      toggle(tr, 'guiding', showHint);
      if (showHint) setText(this.ref('qHint'), questHint(mq, s));
    }
    // toasts and the coach sit just under the tracker, whatever its height
    const bottom = !tr.offsetWidth ? Math.max(this.el.querySelector('.plate')!.getBoundingClientRect().bottom, this.ref('pGold').getBoundingClientRect().bottom) : tr.getBoundingClientRect().bottom;
    if (Math.abs(bottom - this.trackerBottom) > 0.5) { this.trackerBottom = bottom; this.el.parentElement?.style.setProperty('--tracker-bottom', `${Math.round(bottom)}px`); }

    for (const id of ['orders', 'regions', 'city'] as const) this.reveal(this.dockBtn(id), dockOpen(s, id));
    this.badge('bFarm', BUILDINGS.filter((b) => !s.buildings[b.id].built && s.gold >= b.buildCost && isUnlockable(s, b.id).ok).length);
    this.badge('bCity', dockOpen(s, 'city') ? cityReady(g) + (s.city.event?.phase === 'wait' ? 1 : 0) : 0);
    const dailies = s.quests.daily.list.filter((d) => !d.claimed && dailyProgress(s, d) >= d.amount).length;
    const ach = ACHIEVEMENTS.filter((a) => { const t = achievementTier(s, a.id); return t.reached > t.claimed; }).length;
    this.badge('bQuests', dailies + ach);
    this.badge('bOrders', s.orders.list.filter((o) => g.canDeliverOrder(o)).length + (g.canDeliverRequest() ? 1 : 0));
    this.badge('bMap', REGIONS.filter((r) => r.id !== 'home' && !s.regions.includes(r.id) && s.stage >= r.stageRequired && (r.requires ?? []).every((n) => s.regions.includes(n)) && s.gold >= r.cost).length);
    this.badge('bLog', s.deliveries.list.filter((d) => (s.inventory[d.product] ?? 0) >= d.amount).length);
  }

  private badge(r: string, n: number) {
    const el = this.ref(r);
    setHTML(el, n > 0 ? String(n) : '');
    toggle(el, 'show', n > 0);
  }

  setStorageWarning(on: boolean) {
    const el = this.ref('bInv');
    setHTML(el, on ? '!' : '');
    toggle(el, 'show', on);
  }
}
