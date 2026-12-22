import { BUILDINGS, REGIONS, seasonAt } from '../data';
import type { Game } from '../game/Game';
import { xpForLevel } from '../game/economy';
import { achievementTier, chapterOf, chapterRange, currentMainQuest, dailyProgress, dockOpen, isUnlockable, mainQuestProgress } from '../game/progression';
import { questHint } from '../game/questHint';
import { ACHIEVEMENTS } from '../data';
import { fmt, fmtRate, fmtTime } from '../core/format';
import { h, onTapAction, q, setHTML, setText, toggle } from './dom';
import { icon } from './icons';

/** Always-visible heads-up display: currencies, level, quest tracker and dock. */
export class HUD {
  readonly el = h('div', 'hud');
  onAction?: (act: string, arg?: string) => void;
  private goldShown = 0;
  private trackerBottom = 0;
  /** The guide is pointing at the current quest: show its hint. */
  guideOn = false;

  constructor(root: HTMLElement, private game: Game) {
    this.el.innerHTML = `
      <div class="hud-top">
        <div class="hud-left">
          <div class="lvl-badge" data-act="farm" data-arg="stats" role="button" tabindex="0" aria-label="Oyuncu seviyesi ve istatistikler" title="İstatistikler"><div class="ring" data-ref="ring"></div><b data-ref="lvl">1</b></div>
          <div class="wallet">
            <div class="pill gold" data-act="inventory" role="button" tabindex="0">${icon('coin', 'ic pill-ic')}<b data-ref="gold">0</b><small data-ref="income">0/sn</small></div>
            <div class="pill gem" data-act="shop" role="button" tabindex="0" aria-label="Elmas mağazası" title="Mağaza">${icon('gem', 'ic pill-ic')}<b data-ref="gems">0</b><i class="pill-plus">${icon('plus')}</i></div>
          </div>
        </div>
        <div class="hud-right">
          <div class="boost" data-ref="boost">${icon('boost')}<b data-ref="boostText"></b></div>
          <button class="round-btn season" data-act="season" data-ref="season"></button>
          <button class="round-btn" data-act="settings" aria-label="Ayarlar">${icon('gear')}</button>
        </div>
      </div>
      <div class="tracker" data-act="quest" role="button" tabindex="0" data-ref="tracker" aria-label="Görev: dokun, sana göstereyim">
        <div class="tracker-ic">${icon('scroll')}</div>
        <div class="tracker-body">
          <small class="tracker-ch" data-ref="qChapter"></small>
          <span class="tracker-title" data-ref="qTitle"></span>
          <div class="tracker-row"><div class="bar thin"><i data-ref="qBar"></i></div><b class="tracker-num" data-ref="qNum"></b></div>
          <p class="tracker-hint" data-ref="qHint"></p>
        </div>
        <div class="tracker-go" data-ref="qGo">${icon('target', 'ic sm')}<span>Göster</span></div>
        <div class="tracker-claim" data-ref="qClaim">${icon('star', 'ic sm')}Ödülü al</div>
      </div>
      <div class="cam-ctl" role="group" aria-label="Kamera">
        <button class="zoom" data-act="cam" data-arg="in" aria-label="Yakınlaştır" title="Yakınlaştır (+)">${icon('plus')}</button>
        <button class="zoom" data-act="cam" data-arg="out" aria-label="Uzaklaştır" title="Uzaklaştır (-)">${icon('minus')}</button>
        <button data-act="cam" data-arg="rotL" aria-label="Sola döndür" title="Sola döndür (Q)">${icon('rotL')}</button>
        <button data-act="cam" data-arg="rotR" aria-label="Sağa döndür" title="Sağa döndür (E)">${icon('rotR')}</button>
        <button data-act="cam" data-arg="home" aria-label="Tüm çiftliği göster" title="Tüm çiftliği göster (H)">${icon('target')}</button>
      </div>
      <nav class="dock" aria-label="Ana menü">
        <button data-act="farm">${icon('home')}<span>Çiftlik</span><i class="badge" data-ref="bFarm"></i></button>
        <button data-act="quests">${icon('calendar')}<span>Görevler</span><i class="badge" data-ref="bQuests"></i></button>
        <button data-act="orders">${icon('orders')}<span>Siparişler</span><i class="badge" data-ref="bOrders"></i></button>
        <button data-act="inventory">${icon('crate')}<span>Depo</span><i class="badge warn" data-ref="bInv"></i></button>
        <button data-act="logistics">${icon('truck')}<span>Nakliye</span><i class="badge" data-ref="bLog"></i></button>
        <button data-act="regions" title="Harita (M)">${icon('map')}<span>Harita</span><i class="badge" data-ref="bMap"></i></button>
      </nav>`;
    root.appendChild(this.el);
    onTapAction(this.el, (act, arg) => this.onAction?.(act, arg));
    this.el.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (t && t.tagName !== 'BUTTON') { e.preventDefault(); this.onAction?.(t.dataset.act!, t.dataset.arg); }
    });
  }

  private seasonShown: string | undefined = '';
  /** The save the badge was drawn for: loading another one is not a change of season. */
  private seasonOf: unknown = null;

  private ref(r: string) { return q(this.el, `[data-ref="${r}"]`); }

  update(dt: number) {
    const g = this.game, s = g.state;
    // count-up animation for gold
    const diff = s.gold - this.goldShown;
    this.goldShown = Math.abs(diff) < 1 || Math.abs(diff) > s.gold * 0.5 ? s.gold : this.goldShown + diff * Math.min(1, dt * 8);
    setText(this.ref('gold'), fmt(this.goldShown));
    setText(this.ref('income'), fmtRate(g.incomePerSecond()));
    setText(this.ref('gems'), fmt(s.gems));
    setText(this.ref('lvl'), String(s.level));
    this.ref('ring').style.setProperty('--p', `${Math.min(100, (s.xp / xpForLevel(s.level)) * 100).toFixed(1)}%`);

    const boosting = g.now() < s.boosts.profitUntil;
    toggle(this.ref('boost'), 'show', boosting);
    if (boosting) setText(this.ref('boostText'), `×${s.boosts.profitMult} · ${fmtTime((s.boosts.profitUntil - g.now()) / 1000)}`);

    // the season: its badge, and a word when a new one arrives
    const on = s.settings.seasons !== false, now = on ? seasonAt(s.stats.playSeconds ?? 0).season : null;
    if (now?.id !== this.seasonShown) {
      const el = this.ref('season');
      toggle(el, 'hidden', !now);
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
    toggle(tr, 'hidden', !mq);
    if (mq) {
      const p = mainQuestProgress(s)!;
      const ch = chapterOf(s.quests.mainIndex);
      const [a, b] = chapterRange(ch);
      setText(this.ref('qChapter'), `Bölüm ${ch.id} · ${ch.title} · ${s.quests.mainIndex - a + 1}/${b - a}`);
      setText(this.ref('qTitle'), mq.title);
      setText(this.ref('qNum'), p.target > 1 ? `${fmt(p.value)}/${fmt(p.target)}` : '');
      this.ref('qBar').style.width = `${((p.value / p.target) * 100).toFixed(1)}%`;
      toggle(tr, 'done', p.done);
      const showHint = this.guideOn && !p.done;
      toggle(tr, 'guiding', showHint);
      if (showHint) setText(this.ref('qHint'), questHint(mq, s));
    }
    // toasts and the coach sit just under the tracker, whatever its height
    const bottom = tr.classList.contains('hidden') ? 84 : tr.getBoundingClientRect().bottom;
    if (Math.abs(bottom - this.trackerBottom) > 0.5) { this.trackerBottom = bottom; this.el.parentElement?.style.setProperty('--tracker-bottom', `${Math.round(bottom)}px`); }

    for (const id of ['orders', 'regions'] as const) toggle(q(this.el, `.dock [data-act="${id}"]`), 'off', !dockOpen(s, id));
    this.badge('bFarm', BUILDINGS.filter((b) => !s.buildings[b.id].built && s.gold >= b.buildCost && isUnlockable(s, b.id).ok).length);
    const dailies = s.quests.daily.list.filter((d) => !d.claimed && dailyProgress(s, d) >= d.amount).length;
    const ach = ACHIEVEMENTS.filter((a) => { const t = achievementTier(s, a.id); return t.reached > t.claimed; }).length;
    this.badge('bQuests', dailies + ach);
    this.badge('bOrders', s.orders.list.filter((o) => s.inventory[o.product] >= o.amount).length + (s.requests.active && s.inventory[s.requests.active.product] >= s.requests.active.amount ? 1 : 0));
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
