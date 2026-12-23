import { cityCollector } from '../game/city';
import { EVENT_TEXT } from './city';
import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, COUNTRY_MAP, MARKET, PRODUCT_MAP, REGIONS, HOME_REGION } from '../data';
import { iconOf } from './farm';
import type { Game } from '../game/Game';
import type { GameScene } from '../render/GameScene';
import { buildingStatus } from '../game/status';
import { sellableAmount, shipCapacity, trainCapacity } from '../game/economy';
import { platformTotal } from '../game/systems/yard';
import { fmt, fmtTime } from '../core/format';
import { fairReady, fairRemaining } from '../game/market';
import { h, setHTML, toggle, placeAt, escapeHtml, wrapLines } from './dom';
import { paintLabel, type LabelBitmap } from './labelPaint';
import { flagHtml, icon } from './icons';

interface Bubble { id: string; el: HTMLElement; kind: string }

/** Closer than this the signs of locked plots open up to name and condition; further out they are small tokens. */
const NEAR = 44;

/** A sign (v0.53): picture with a badge; beside it the name, one short line and how much of the price is saved. */
function card(ic: string, badge: string, name: string, line: string, saved: number, small: boolean): string {
  const pic = `<i class="lb-pic">${icon(ic)}<i class="lb-badge">${icon(badge)}</i></i>`;
  if (small) return pic;
  const pct = Math.floor(saved * 20) * 5; // in steps, so the picture is not redrawn for every coin
  return `${pic}<div class="lb-text"><span>${name}</span><em>${line}</em>${pct > 0 && pct < 100 ? `<i class="lb-bar"><i style="width:${pct}%"></i></i>` : ''}</div>`;
}


/** The alarm floats above the building's own bubble. */
const ALARM_UP = new THREE.Vector3(0, 3.2, 0);

/**
 * World-anchored labels: collect bubbles, build signs, warnings, the truck and
 * ship cargo tags, the tutorial pointer and floating "+N" texts.
 *
 * The labels are laid out and clicked as DOM elements, but those elements are
 * invisible ("ghost"): each one is painted into a bitmap when its content
 * changes (`labelPaint.ts`) and the bitmaps are drawn on one canvas every frame
 * at the projected, fractional position. Moving DOM boxes by sub-pixel steps
 * made browsers re-draw or snap their text, which jittered while the camera
 * moved; a bitmap on a canvas is only resampled and glides with the scene. When
 * a label stops moving it is snapped to whole device pixels so it rests sharp.
 * Floating "+N" texts stay DOM: they are short-lived and do not follow the camera.
 */
export class Overlay {
  private layer = h('div', 'overlay');
  private bubbles = new Map<string, Bubble>();
  private floatPool: HTMLElement[] = [];
  /** Cargo tags, one per truck of the fleet (up to five). */
  private truckTags = Array.from({ length: 5 }, () => h('div', 'truck-tag ghost'));
  private trainTag = h('div', 'truck-tag train-cargo ghost');
  private shipTag = h('div', 'truck-tag ship-cargo');
  /** v0.59: the town hall's full safe, and the place that needs help. */
  private taxTag = h('button', 'bubble ghost tax-tag') as HTMLButtonElement;
  private alarmTag = h('button', 'bubble ghost alarm-tag') as HTMLButtonElement;
  /** v0.61: the fair can be called, or how long it still runs. */
  private fairTag = h('button', 'bubble ghost fair-tag') as HTMLButtonElement;
  onFair?: () => void;
  onTax?: () => void;
  onEmergency?: () => void;
  private crateTag = h('button', 'bubble ghost crate-tag') as HTMLButtonElement;
  /** The villager request bubble (v0.32): what they want and the tip. */
  private requestTag = h('button', 'bubble ghost request-tag') as HTMLButtonElement;
  /** Villager speech bubbles (v0.26). */
  private chatTags = Array.from({ length: 4 }, () => h('button', 'chat-tag ghost') as HTMLButtonElement);
  /** "For sale" signs over the locked map regions. */
  private regionTags = new Map<string, HTMLButtonElement>();
  private autoAgg = new Map<string, { product: string; amount: number; t: number }>();
  private canvas = h('canvas', 'label-canvas') as HTMLCanvasElement;
  private ctx = this.canvas.getContext('2d')!;
  private paints = new Map<HTMLElement, { key: string; bmp: LabelBitmap | null; dirty: boolean; x: number; y: number }>();
  private fontEpoch = 0;
  /** Signs shown as a token now: locked plots seen from afar, and whatever would cover another label. */
  private small = new Set<string>();
  /** Size of each sign when open, once it has been laid out. */
  private open = new Map<string, [number, number]>();
  private time = 0;
  onSelect?: (id: string) => void;
  onAction?: (id: string, kind: string) => void;
  onCrate?: () => void;
  onRequest?: () => void;
  onRegion?: (id: string) => void;

  constructor(root: HTMLElement, private game: Game, private scene: GameScene) {
    root.appendChild(this.layer);
    this.layer.appendChild(this.canvas);
    this.shipTag.classList.add('ghost');
    document.fonts?.addEventListener?.('loadingdone', () => this.fontEpoch++);
    for (const t of this.truckTags) this.layer.appendChild(t);
    this.layer.appendChild(this.trainTag);
    this.layer.appendChild(this.shipTag);
    for (const [tag, act] of [[this.taxTag, () => this.onTax?.()], [this.alarmTag, () => this.onEmergency?.()], [this.fairTag, () => this.onFair?.()]] as const) {
      tag.type = 'button';
      tag.addEventListener('pointerdown', (e) => e.stopPropagation());
      tag.addEventListener('click', (e) => { e.stopPropagation(); act(); });
      this.layer.appendChild(tag);
    }
    this.crateTag.type = 'button';
    this.crateTag.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.crateTag.addEventListener('click', (e) => { e.stopPropagation(); this.onCrate?.(); });
    this.layer.appendChild(this.crateTag);
    this.requestTag.type = 'button';
    this.requestTag.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.requestTag.addEventListener('click', (e) => { e.stopPropagation(); this.onRequest?.(); });
    this.layer.appendChild(this.requestTag);
    for (const el of this.chatTags) {
      el.type = 'button';
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const f = el.dataset.focus;
        if (f) this.onSelect?.(f);
      });
      this.layer.appendChild(el);
    }
    for (const r of REGIONS) {
      if (r.id === HOME_REGION) continue;
      const el = h('button', 'bubble ghost region-tag') as HTMLButtonElement;
      el.type = 'button';
      el.dataset.region = r.id;
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => { e.stopPropagation(); this.onRegion?.(r.id); });
      this.layer.appendChild(el);
      this.regionTags.set(r.id, el);
    }
    for (const def of BUILDINGS) {
      const el = h('button', 'bubble ghost');
      el.type = 'button';
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const b = this.bubbles.get(def.id)!;
        if (b.kind === 'ready' || b.kind === 'ship' || b.kind === 'export') this.onAction?.(def.id, b.kind);
        else this.onSelect?.(def.id);
      });
      this.layer.appendChild(el);
      this.bubbles.set(def.id, { id: def.id, el, kind: '' });
    }
    for (let i = 0; i < 24; i++) {
      const f = h('div', 'floater');
      this.layer.appendChild(f);
      this.floatPool.push(f);
    }
    game.bus.on('collected', ({ building, product, amount, manual }) => {
      if (manual) this.float(this.scene.anchor(building), `+${fmt(amount)}`, product);
      else {
        const a = this.autoAgg.get(building) ?? { product, amount: 0, t: 0 };
        a.amount += amount; a.product = product;
        this.autoAgg.set(building, a);
      }
    });
    game.bus.on('shipSold', ({ revenue }) => this.float(this.scene.anchor('port').setY(8), `+${fmt(revenue)}`, 'coin', true));
    game.bus.on('requestDelivered', ({ gold }) => {
      const p = this.scene.requestEndPos();
      if (p) this.float(p, `+${fmt(gold)}`, 'coin', true);
    });
    game.bus.on('crateClaimed', ({ gold }) => {
      const p = this.scene.crateWorldPos();
      if (p) this.float(p, `+${fmt(gold)}`, 'coin', true);
    });
    game.bus.on('sold', ({ id, revenue, route }) => {
      // the market sale floats over the market; city and delivery sales over the truck (if it is in view)
      const p = route === 'market' ? this.scene.anchor('market').setY(7) : this.scene.truckWorldPos(id);
      if (p) this.float(p, `+${fmt(revenue)}`, route === 'delivery' ? 'gift' : 'coin', true);
    });
    game.bus.on('trainSold', ({ revenue }) => this.float(this.scene.anchor('rail_station').setY(8), `+${fmt(revenue)}`, 'coin', true));
  }

  float(world: THREE.Vector3, text: string, ic: string, big = false) {
    const p = this.scene.project(world);
    if (!p.visible) return;
    const f = this.floatPool.find((x) => !x.classList.contains('go')) ?? this.floatPool[0];
    f.className = `floater${big ? ' big' : ''}`;
    f.innerHTML = `${icon(ic)}<b></b>`;
    f.querySelector('b')!.textContent = text;
    f.style.transform = `translate(${p.x}px, ${p.y}px)`;
    void f.offsetWidth;
    f.classList.add('go');
    setTimeout(() => f.classList.remove('go'), 1300);
  }

  private bubbleContent(id: string): { kind: string; html: string; cls: string } {
    const s = this.game.state;
    const def = BUILDING_MAP[id];
    const st = buildingStatus(s, id);
    const b = s.buildings[id];
    if ((st === 'buildable' || st === 'locked') && !this.showsSign(id)) return { kind: '', html: '', cls: '' };
    if (st === 'buildable') {
      const c = card(iconOf(def), 'hammer', def.name, `${icon('coin', 'ic xs')}${fmt(def.buildCost)}`, s.gold / def.buildCost, this.small.has(id));
      return { kind: 'build', html: c, cls: `sign${this.small.has(id) ? ' small' : ''}${s.gold >= def.buildCost ? ' afford' : ''}` };
    }
    if (st === 'locked') {
      if (def.stageRequired > s.stage + 1) return { kind: '', html: '', cls: '' };
      // land not bought yet: the region's own "for sale" sign speaks for it
      if (def.region && def.region !== HOME_REGION && !s.regions.includes(def.region)) return { kind: '', html: '', cls: '' };
      const need = s.stage < def.stageRequired ? `${icon('star', 'ic xs')}Aşama ${def.stageRequired}` : `Önce ${BUILDING_MAP[def.requires.find((r) => !s.buildings[r].built) ?? def.requires[0]].name}`;
      return { kind: 'locked', html: card(iconOf(def), 'lock', def.name, need, 0, this.small.has(id)), cls: `sign locked${this.small.has(id) ? ' small' : ''}` };
    }
    if (st === 'ready') {
      const p = Object.keys(b.pending)[0];
      return { kind: 'ready', html: `${icon(PRODUCT_MAP[p].icon)}<b>+${fmt(b.pending[p])}</b>`, cls: 'collect' };
    }
    if (st === 'full') return { kind: 'full', html: `${icon('warn')}<b>Dolu</b>`, cls: 'chip warn' };
    if (st === 'noInput' && def.recipe && def.recipe.inputs.length) {
      // show the input that is actually missing (recipes may have several)
      const miss = def.recipe.inputs.find((i) => (b.input[i.product] ?? 0) < i.amount && s.inventory[i.product] < i.amount) ?? def.recipe.inputs.find((i) => (b.input[i.product] ?? 0) < i.amount) ?? def.recipe.inputs[0];
      return { kind: 'noInput', html: `${icon(PRODUCT_MAP[miss.product].icon)}<b>yok</b>`, cls: 'chip idle' };
    }
    if (def.kind === 'logistics' && s.deliveries.list.length > 0 && !b.manager && s.fleet.some((v) => v.phase === 'idle')) {
      return { kind: 'delivery', html: `${icon('gift')}<b>Teslimat</b>`, cls: 'collect offer' };
    }
    if (def.kind === 'logistics' && !b.worker && s.fleet.some((v) => v.phase === 'idle')) {
      const n = Object.keys(s.inventory).reduce((a, p) => a + sellableAmount(s, p), 0);
      if (n > 0) return { kind: 'ship', html: `${icon('truck')}<b>Gönder</b>`, cls: 'collect ship' };
    }
    if (def.kind === 'port' && !b.worker && s.ship.phase === 'idle') {
      const n = platformTotal(s, 'port');
      if (n >= 1) return { kind: 'export', html: `${icon('ship')}<b>Gönder %${Math.round(Math.min(1, n / Math.max(1, shipCapacity(s))) * 100)}</b>`, cls: 'collect ship' };
    }
    if (def.kind === 'station' && !b.worker && s.train.phase === 'idle') {
      const n = platformTotal(s, 'rail_station');
      if (n >= 1) return { kind: 'train', html: `${icon('train')}<b>Kaldır %${Math.round(Math.min(1, n / Math.max(1, trainCapacity(s))) * 100)}</b>`, cls: 'collect ship' };
    }
    if (def.kind === 'port' && !s.contracts.active && s.contracts.offers.length > 0) {
      return { kind: 'contract', html: `${icon('contract')}<b>Teklif</b>`, cls: 'collect offer' };
    }
    return { kind: '', html: '', cls: '' };
  }

  private townTags(): void {
    const s = this.game.state, e = s.city.event;
    const show = (el: HTMLElement, at: THREE.Vector3 | null, cls: string, html: string) => {
      const p = at && this.scene.project(at);
      if (!p?.visible) { toggle(el, 'show', false); return; }
      const c = `bubble ghost show ${cls}`;
      if (el.className !== c) el.className = c;
      setHTML(el, html);
      placeAt(el, p.x, p.y);
    };
    const now = this.game.now(), left = fairRemaining(s, now);
    show(this.fairTag, left || (s.buildings.market.built && fairReady(s, now)) ? this.scene.anchor('market') : null, left ? 'fair-tag going' : 'collect offer fair-tag', `${icon('market')}<b>${left ? `Şenlik ×${MARKET.fairMult} ${fmtTime(Math.ceil(left))}` : 'Şenlik'}</b>`);
    // worth a tap once it holds a few seconds of income
    const worth = s.city.purse >= Math.max(10, this.game.incomePerSecond() * 3) && !cityCollector(s);
    show(this.taxTag, worth ? this.scene.anchor('city_hall') : null, 'collect tax-tag', `${icon('coin')}<b>+${fmt(Math.floor(s.city.purse))}</b>`);
    show(this.alarmTag, e ? this.scene.anchor(e.at).add(ALARM_UP) : null, `alarm-tag${e?.phase === 'wait' ? ' warn' : ' going'}`, e ? `${icon(EVENT_TEXT[e.kind].icon)}<b>${e.phase === 'wait' ? EVENT_TEXT[e.kind].send : e.phase === 'drive' ? 'Yolda' : 'İş başında'}</b>` : '');
  }

  update(dt: number) {
    const s = this.game.state;
    for (const b of this.bubbles.values()) {
      const c = this.bubbleContent(b.id);
      b.kind = c.kind;
      if (!c.kind) { toggle(b.el, 'show', false); continue; }
      const p = this.scene.project(this.scene.anchor(b.id));
      toggle(b.el, 'show', p.visible);
      if (!p.visible) continue;
      const cls = `bubble ghost show ${c.cls}`;
      if (b.el.className !== cls) b.el.className = cls;
      setHTML(b.el, c.html);
      placeAt(b.el, p.x, p.y);
      if (c.kind === 'locked' || c.kind === 'build') b.el.setAttribute('aria-label', BUILDING_MAP[b.id].name);
    }
    this.townTags();
    // automated collections: aggregated floating numbers
    for (const [id, a] of this.autoAgg) {
      a.t += dt;
      if (a.t > 1.4) {
        this.float(this.scene.anchor(id), `+${fmt(a.amount)}`, PRODUCT_MAP[a.product].icon);
        this.autoAgg.delete(id);
      }
    }
    // truck cargo tag
    this.truckTags.forEach((tag, i) => {
      const v = s.fleet[i];
      const tp = v && v.phase === 'out' && v.cargoValue > 0 ? this.scene.truckWorldPos(v.id) : null;
      if (!v || !tp) { toggle(tag, 'show', false); return; }
      const p = this.scene.project(tp);
      toggle(tag, 'show', p.visible);
      setHTML(tag, `${v.job ? icon('gift', 'ic sm') : v.route === 'city' ? icon('city', 'ic sm') : ''}${icon('coin', 'ic sm')}${fmt(v.cargoValue)}`);
      placeAt(tag, p.x, p.y);
    });
    const trp = s.train.phase === 'out' && s.train.cargoValue > 0 ? this.scene.trainWorldPos() : null;
    if (trp) {
      const p = this.scene.project(trp);
      toggle(this.trainTag, 'show', p.visible);
      setHTML(this.trainTag, `${icon('train', 'ic sm')}${icon('coin', 'ic sm')}${fmt(s.train.cargoValue)}`);
      placeAt(this.trainTag, p.x, p.y);
    } else toggle(this.trainTag, 'show', false);
    // ship cargo tag: destination flag + locked value while sailing out
    const sp = this.scene.shipWorldPos();
    if (sp && s.ship.phase === 'out' && s.ship.cargoValue > 0) {
      const p = this.scene.project(sp);
      toggle(this.shipTag, 'show', p.visible);
      const c = COUNTRY_MAP[s.ship.country];
      setHTML(this.shipTag, `${s.ship.contract ? icon('contract', 'ic sm') : ''}${c ? flagHtml(c) : ''}${icon('coin', 'ic sm')}${fmt(s.ship.cargoValue)}`);
      placeAt(this.shipTag, p.x, p.y);
    } else toggle(this.shipTag, 'show', false);
    // river crate: a tap target riding above the drifting crate
    const cp = this.scene.crateWorldPos();
    if (cp) {
      const p = this.scene.project(cp);
      // the bubble look ('collect') only while shown, so building-bubble queries never pick the hidden tag
      const cls = p.visible ? 'bubble ghost crate-tag collect show' : 'bubble ghost crate-tag';
      if (this.crateTag.className !== cls) this.crateTag.className = cls;
      const c = s.river.crate;
      setHTML(this.crateTag, `${icon('crate')}<b>Sandık</b>${c && c.gems ? icon('gem', 'ic sm') : ''}`);
      placeAt(this.crateTag, p.x, p.y);
    } else if (this.crateTag.className !== 'bubble ghost crate-tag') this.crateTag.className = 'bubble ghost crate-tag';
    // region "for sale" signs: name + price, or the stage lock
    for (const [id, el] of this.regionTags) {
      const r = REGIONS.find((x) => x.id === id)!;
      if (s.regions.includes(id) || r.stageRequired > s.stage + 1 || !this.showsSign(id)) { if (el.className !== 'bubble ghost region-tag') el.className = 'bubble ghost region-tag'; continue; }
      const p = this.scene.project(this.scene.regionAnchor(id));
      // v0.16: corner and outer lands also wait for their neighbours
      const need = r.requires?.find((n) => !s.regions.includes(n));
      const ready = s.stage >= r.stageRequired && !need;
      const afford = ready && s.gold >= r.cost;
      const small = this.small.has(id);
      const cls = p.visible ? `bubble ghost region-tag sign show${small ? ' small' : ''}${ready ? '' : ' locked'}${afford ? ' afford' : ''}` : 'bubble ghost region-tag';
      if (el.className !== cls) el.className = cls;
      if (!p.visible) continue;
      setHTML(el, ready
        ? card('map', 'coin', r.name, `${icon('coin', 'ic xs')}${fmt(r.cost)}`, s.gold / r.cost, small)
        : card('map', 'lock', r.name, s.stage < r.stageRequired ? `${icon('star', 'ic xs')}Aşama ${r.stageRequired}` : `Önce ${REGIONS.find((x) => x.id === need)!.name}`, 0, small));
      el.setAttribute('aria-label', r.name);
      placeAt(el, p.x, p.y);
    }
    // villager request: product and amount over the asker; it bobs once the goods are in stock
    const q = s.requests.active;
    const rp = q ? this.scene.requestWorldPos() : null;
    const rpp = rp ? this.scene.project(rp) : null;
    if (q && rpp && rpp.visible) {
      const ok = this.game.canDeliverRequest();
      const cls = `bubble ghost request-tag show${ok ? ' ready' : ''}`;
      if (this.requestTag.className !== cls) this.requestTag.className = cls;
      setHTML(this.requestTag, `<small>${escapeHtml(q.name)}</small><span>${icon(PRODUCT_MAP[q.product].icon)}<b>${fmt(q.amount)}</b></span><em>${icon('coin', 'ic sm')}${fmt(q.gold)}${q.gems ? icon('gem', 'ic sm') : ''}</em>`);
      placeAt(this.requestTag, rpp.x, rpp.y);
    } else if (this.requestTag.className !== 'bubble ghost request-tag') this.requestTag.className = 'bubble ghost request-tag';
    // villager speech bubbles: one per speaking villager, a tip opens its building
    const talk = this.scene.villagerSpeech();
    this.chatTags.forEach((el, i) => {
      const sp = talk[i];
      const p = sp ? this.scene.project(sp.pos) : null;
      if (!sp || !p || !p.visible) { if (el.className !== 'chat-tag ghost') el.className = 'chat-tag ghost'; return; }
      const cls = `chat-tag ghost show${sp.focus ? ' tip' : ''}`;
      if (el.className !== cls) el.className = cls;
      if (sp.focus) el.dataset.focus = sp.focus; else delete el.dataset.focus;
      setHTML(el, `${wrapLines(sp.text, 26).map((l) => `<span>${escapeHtml(l)}</span>`).join('')}${sp.focus ? `<em>Göster</em>` : ''}`);
      placeAt(el, p.x, p.y);
    });
    // guide arrow over the building the current quest needs (set by the Guide)
    if (this.guideTarget) {
      const a = this.scene.anchor(this.guideTarget);
      const p = this.scene.project(a.setY(a.y + 3.2));
      this.ptr = p.visible ? p : null;
    } else this.ptr = null;
    this.arrange();
    this.time += dt;
    this.draw();
  }

  /**
   * Decide which signs may open: things to tap now come first, then plots for
   * sale (cheapest first), then locked ones. A sign that would cover an earlier
   * one stays a token; it needs some extra room to open, so nothing flickers.
   */
  private arrange(): void {
    type Rect = [number, number, number, number];
    const taken: Rect[] = [];
    const rect = (el: HTMLElement, w: number, h: number): Rect => { const p = (el as any)._pos; return [p.x - w / 2, p.y - h, p.x + w / 2, p.y]; };
    const signs: { id: string; el: HTMLElement; rank: number; locked: boolean }[] = [];
    for (const b of this.bubbles.values()) {
      if (!b.kind || !b.el.classList.contains('show')) continue;
      if (b.kind === 'build' || b.kind === 'locked') {
        const locked = b.kind === 'locked';
        signs.push({ id: b.id, el: b.el, locked, rank: b.id === this.guideTarget ? -1 : (locked ? 1e30 : 0) + BUILDING_MAP[b.id].buildCost });
      } else taken.push(rect(b.el, (b.el as any)._pw, (b.el as any)._ph));
    }
    for (const [id, el] of this.regionTags) if (el.classList.contains('show')) signs.push({ id, el, locked: el.classList.contains('locked'), rank: 1e29 });
    signs.sort((a, b) => a.rank - b.rank);
    const near = this.scene.controller.distance;
    for (const g of signs) {
      const was = this.small.has(g.id);
      if (!was) this.open.set(g.id, [(g.el as any)._pw, (g.el as any)._ph]);
      const [w, h] = this.open.get(g.id) ?? [130, 46], pad = was ? 10 : 0;
      const r = rect(g.el, w + pad, h + pad);
      const opens = (!g.locked || g.id === this.guideTarget || near < NEAR + (was ? 0 : 4)) && !taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
      if (opens) this.small.delete(g.id); else this.small.add(g.id);
      taken.push(opens ? r : rect(g.el, 38, 42));
    }
  }

  private ptr: { x: number; y: number } | null = null;
  /** Building the guide points at, drawn as a bobbing arrow. */
  guideTarget: string | null = null;
  /** The tutorial keeps the signs of other plots away. */
  showsSign: (id: string) => boolean = () => true;

  /** Bitmap for a ghost label, repainted when its class, content, scale or fonts change. */
  private bitmap(el: HTMLElement, dpr: number): LabelBitmap | null {
    const key = `${el.className}|${(el as any)._html ?? el.innerHTML}|${dpr}|${this.fontEpoch}`;
    let p = this.paints.get(el);
    if (!p) { p = { key: '', bmp: null, dirty: true, x: NaN, y: NaN }; this.paints.set(el, p); }
    if (p.key !== key || p.dirty) {
      const cn = el.className;
      el.classList.remove('ghost');
      const bmp = paintLabel(el, dpr, () => { p!.dirty = true; });
      el.className = cn; // same string, so the per-frame class check stays a no-op
      p.dirty = !bmp;
      if (bmp) { p.bmp = bmp; p.key = key; }
    }
    return p.bmp;
  }

  /** CSS-like idle motion, replayed on the canvas: bob for bubbles, shake for warnings. */
  private motion(el: HTMLElement): { dy: number; rot: number } {
    const c = el.classList;
    if (c.contains('collect') || (c.contains('request-tag') && c.contains('ready'))) {
      const period = c.contains('offer') ? 1.8 : 1.2;
      return { dy: -3 * (1 - Math.cos((this.time / period) * Math.PI * 2)), rot: 0 };
    }
    if (c.contains('warn')) {
      const f = (this.time / 1.6) % 1;
      const keys: [number, number][] = [[0.8, 0], [0.85, -12], [0.9, 12], [0.95, -6], [1, 0]];
      let rot = 0;
      for (let i = 1; i < keys.length; i++) {
        if (f <= keys[i][0] && f > keys[i - 1][0]) {
          const t = (f - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
          const e = t * t * (3 - 2 * t);
          rot = keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * e;
        }
      }
      return { dy: 0, rot: (rot * Math.PI) / 180 };
    }
    return { dy: 0, rot: 0 };
  }

  private draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const cw = this.layer.clientWidth, ch = this.layer.clientHeight;
    const W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
    const els = [...[...this.bubbles.values()].map((b) => b.el), ...this.truckTags, this.trainTag, this.shipTag, this.crateTag, this.taxTag, this.alarmTag, ...this.regionTags.values(), ...this.chatTags, this.requestTag];
    for (const el of els) {
      if (!el.classList.contains('show')) continue;
      const pos = (el as any)._pos as { x: number; y: number } | undefined;
      const bmp = pos && this.bitmap(el, dpr);
      if (!pos || !bmp) continue;
      const p = this.paints.get(el)!;
      let x = pos.x - bmp.w / 2, y = pos.y - bmp.h;
      // at rest, sit on whole device pixels so the text is sharp
      const still = Math.abs(x - p.x) < 0.05 && Math.abs(y - p.y) < 0.05;
      p.x = x; p.y = y;
      if (still) { x = Math.round(x * dpr) / dpr; y = Math.round(y * dpr) / dpr; }
      const m = this.motion(el);
      const sw = bmp.canvas.width / dpr, sh = bmp.canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = bmp.alpha;
      if (m.rot) {
        ctx.translate(x + bmp.w / 2, y + bmp.h / 2);
        ctx.rotate(m.rot);
        ctx.drawImage(bmp.canvas, -bmp.w / 2 - bmp.pad, -bmp.h / 2 - bmp.pad, sw, sh);
      } else ctx.drawImage(bmp.canvas, x - bmp.pad, y + m.dy - bmp.pad, sw, sh);
    }
    ctx.globalAlpha = 1;
    if (this.ptr) {
      // tutorial arrow: 44×54, bottom-centre on the point, bobbing 10px
      const w = 44, hh = 54;
      const x = this.ptr.x - w / 2, y = this.ptr.y - hh - 5 * (1 - Math.cos((this.time / 0.9) * Math.PI * 2));
      const pts = [[0.3, 0], [0.7, 0], [0.7, 0.5], [1, 0.5], [0.5, 1], [0, 0.5], [0.3, 0.5]];
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * w, y + py * hh) : ctx.moveTo(x + px * w, y + py * hh)));
      ctx.closePath();
      ctx.fillStyle = '#f5b82e';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3b2a1e';
      ctx.stroke();
    }
  }
}
