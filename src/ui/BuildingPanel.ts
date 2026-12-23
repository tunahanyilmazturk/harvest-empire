import { BUILDING_MAP, CART_UPGRADES, CONFIG, YARD_UPGRADES, COUNTRY_MAP, DRIVERS, KEEP_STEPS, PRODUCT_MAP, STAGES, STORAGE_MODULES, VEHICLE_CLASSES } from '../data';
import type { BuildingDef, CartUpgradeId, DockId, StorageModuleId } from '../data';
import type { Game } from '../game/Game';
import {
  categoryUsed, cycleTime, inputRate, marketMult, milestoneMults, nextMilestone, outputRate, outputRateAt,
  prevMilestoneLevel, sellPrice, storageCapacityOf, truckCapacity, upgradeCost, vehicleCapacity, vehicleRoundTrip,
  railPriceMult, trainCapacity, trainPrice, trainTripTime, dockCount, isDock, keepAmount, loadSeconds, moduleTier, nextModule,
  exportCountry, exportDemand, exportPrice, exportWindowRemaining, exportableAmount, portPriceMult, shipCapacity, shipTripTime,
} from '../game/economy';
import { buildingProgress, buildingStatus, buildingTier } from '../game/status';
import { cartStatus, tripStatus } from '../game/trip';
import { isUnlockable } from '../game/progression';
import { fmt, fmtRate, fmtTime } from '../core/format';
import { contractsHtml } from './contracts';
import { h, onTapAction, setHTML, setText, toggle, toggleHowto } from './dom';
import { cartCapacity, cartRound, cartSupply, inputLimit, nextCartUpgrade } from '../game/systems/carts';
import { feederCapacity, feederCount, feederLabel, nextYardUpgrade, platformTotal, yardSupply, yardTier, type TerminalId } from '../game/systems/yard';
import { flagHtml, icon } from './icons';
import { marketHtml, marketParts, type MarketTab } from './market';

const CHAIN_CLASS: Record<string, string> = { bread: 'chain-bread', dairy: 'chain-dairy', fruit: 'chain-fruit', core: 'chain-core', veggie: 'chain-veggie', export: 'chain-export', sugar: 'chain-sugar', wool: 'chain-wool', fish: 'chain-fish', breakfast: 'chain-breakfast', plains: 'chain-plains', forest: 'chain-forest', lake: 'chain-lake', highland: 'chain-highland', signature: 'chain-signature' };
const STATUS_TEXT: Record<string, [string, string]> = {
  working: ['Çalışıyor', 'ok'], ready: ['Toplanmayı bekliyor', 'ready'], full: ['Depo dolu', 'warn'], noInput: ['Girdi bekleniyor', 'idle'],
  idle: ['Hazır', 'ok'], locked: ['Kilitli', 'idle'], buildable: ['İnşa edilebilir', 'ready'],
};

function buildingIcon(def: BuildingDef): string {
  if (def.recipe) return PRODUCT_MAP[def.recipe.outputs[0].product].icon;
  return { storage: 'crate', logistics: 'truck', market: 'market', hq: 'home', producer: 'wheat', port: 'ship', station: 'train' }[def.kind];
}

const perMin = (perSec: number) => `${fmt(perSec * 60)}/dk`;

/**
 * Building details sheet (bottom sheet on phones, side card on desktop).
 * Structure is rebuilt only when the building or its staffing changes; values
 * refresh in place several times per second so buttons stay stable under the finger.
 */
export class BuildingPanel {
  readonly el = h('div', 'sheet');
  private id: string | null = null;
  private structKey = '';
  /** Town market (v0.61): the open tab, and whether the price board lists everything. */
  private marketTab: MarketTab = 'stalls';
  private marketAll = false;
  onClose?: () => void;
  onSfx?: (name: 'upgrade' | 'build' | 'hire' | 'error' | 'collect' | 'truck' | 'click') => void;
  onOpenPrestige?: () => void;
  onOpenLogistics?: () => void;
  onOpenInventory?: () => void;
  onNavigate?: (dir: number) => void;
  /** Upgrades done by the current press-and-hold; the release tap is skipped when > 0. */
  private heldUpgrades = 0;

  constructor(root: HTMLElement, private game: Game) {
    root.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('wheel', (e) => e.stopPropagation());
    onTapAction(this.el, (act, arg) => {
      if (!this.id) return;
      // the press already upgraded on its own (hold-to-repeat)
      if (act === 'upgrade' && this.heldUpgrades > 0) { this.heldUpgrades = 0; return; }
      this.act(act, arg);
    });
    this.bindHold();
    this.bindSwipe();
    window.addEventListener('keydown', (e) => {
      if (!this.id || (e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape' && !document.querySelector('.backdrop.open')) this.close();
      if (e.key === '[' || e.key === ']') this.onNavigate?.(e.key === ']' ? 1 : -1);
    });
  }

  /**
   * Press and hold "Geliştir": after a short delay it keeps upgrading, faster
   * the longer the finger stays down, and stops when gold runs out.
   */
  private bindHold() {
    let timer = 0, sx = 0, sy = 0;
    const stop = () => { clearTimeout(timer); timer = 0; };
    const tick = (delay: number) => {
      timer = window.setTimeout(() => {
        if (!this.id) return stop();
        const r = this.game.upgrade(this.id);
        if (!r.ok) { stop(); if (this.heldUpgrades > 0) { this.onSfx?.('error'); this.update(); } return; } // a failure on the first step is reported by the tap itself
        this.heldUpgrades++;
        this.onSfx?.('upgrade');
        this.update();
        tick(Math.max(70, delay * 0.82));
      }, delay);
    };
    this.el.addEventListener('pointerdown', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act="upgrade"]');
      if (!btn || btn.hasAttribute('disabled')) return;
      sx = e.clientX; sy = e.clientY;
      this.heldUpgrades = 0;
      stop();
      timer = window.setTimeout(() => tick(0), 380);
    });
    window.addEventListener('pointermove', (e) => { if (timer && Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 12) stop(); });
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }

  /** Bottom sheet: drag the coloured header down to dismiss it. */
  private bindSwipe() {
    let sy = -1;
    this.el.addEventListener('pointerdown', (e) => {
      const onHeader = (e.target as HTMLElement).closest('.packet') && !(e.target as HTMLElement).closest('button');
      sy = onHeader && this.isBottomSheet() ? e.clientY : -1;
    });
    window.addEventListener('pointermove', (e) => {
      if (sy < 0) return;
      const dy = Math.max(0, e.clientY - sy);
      this.el.style.transform = dy > 4 ? `translateY(${dy}px)` : '';
      this.el.style.transition = dy > 4 ? 'none' : '';
    });
    window.addEventListener('pointerup', (e) => {
      if (sy < 0) return;
      const dy = e.clientY - sy;
      sy = -1;
      this.el.style.transition = '';
      this.el.style.transform = '';
      if (dy > 70) this.close();
    });
  }

  isBottomSheet() { return this.el.offsetWidth > window.innerWidth * 0.8; }

  get openId() { return this.id; }

  open(id: string) {
    this.id = id;
    this.structKey = '';
    this.update();
    this.el.classList.add('open');
  }

  close() {
    if (!this.id) return;
    this.id = null;
    this.el.classList.remove('open');
    this.onClose?.();
  }

  private act(action: string, arg?: string) {
    const g = this.game;
    const id = this.id!;
    let r: { ok: boolean; reason?: string } = { ok: true };
    switch (action) {
      case 'close': this.close(); return;
      case 'nav': this.onNavigate?.(Number(arg)); return;
      case 'howto': toggleHowto(arg ?? ''); this.onSfx?.('click'); break;
      case 'mode': g.state.settings.buyMode = arg === 'max' ? 'max' : Number(arg); this.onSfx?.('click'); break;
      case 'upgrade': r = g.upgrade(id); if (r.ok) this.onSfx?.('upgrade'); break;
      case 'build': r = g.build(id); if (r.ok) this.onSfx?.('build'); break;
      case 'worker': r = g.hire(id, 'worker'); if (r.ok) this.onSfx?.('hire'); break;
      case 'manager': r = g.hire(id, 'manager'); if (r.ok) this.onSfx?.('hire'); break;
      case 'collect': r = g.collect(id); if (r.ok) this.onSfx?.('collect'); break;
      case 'ship': r = g.dispatchTruck(); if (r.ok) this.onSfx?.('truck'); break;
      case 'export': r = g.dispatchShip(); if (r.ok) this.onSfx?.('truck'); break;
      case 'train': r = g.dispatchTrain(); if (r.ok) this.onSfx?.('truck'); break;
      case 'logistics': this.onOpenLogistics?.(); return;
      case 'inventory': this.onOpenInventory?.(); return;
      case 'contract': r = g.acceptContract(arg!); if (r.ok) this.onSfx?.('hire'); break;
      case 'abandonContract': r = g.abandonContract(); if (r.ok) this.onSfx?.('error'); break;
      case 'prestige': this.onOpenPrestige?.(); return;
      case 'mod': r = g.buyModule(id, arg as StorageModuleId); if (r.ok) this.onSfx?.('upgrade'); break;
      case 'cartup': r = g.buyCartUpgrade(id, arg as CartUpgradeId); if (r.ok) this.onSfx?.('upgrade'); break;
      case 'yardup': r = g.buyYardUpgrade(id, arg ?? ''); if (r.ok) this.onSfx?.('upgrade'); break;
      case 'mktab': this.marketTab = arg as MarketTab; this.structKey = ''; this.onSfx?.('click'); break;
      case 'mkall': this.marketAll = !this.marketAll; this.onSfx?.('click'); break;
      case 'stall': r = g.buyStall(arg!); break;
      case 'fair': r = g.startFair(); break;
      case 'keep': { const [p, k] = arg!.split(':'); r = g.setKeep(p, Number(k)); if (r.ok) this.onSfx?.('click'); break; }
    }
    if (!r.ok) { this.onSfx?.('error'); g.toast(r.reason!, 'warn'); }
    this.update();
  }

  // ------------------------------------------------------------ structure --

  private render(def: BuildingDef) {
    const s = this.game.state;
    const b = s.buildings[def.id];
    const tier = b.built ? buildingTier(s, def.id) : -1;
    const stars = [0, 1, 2, 3].map((i) => `<i class="${i <= tier ? 'on' : ''}">${icon('star', 'ic xs')}</i>`).join('');
    const header = `
      <header class="packet ${CHAIN_CLASS[def.chain] ?? 'chain-core'}">
        <div class="packet-art">${icon(buildingIcon(def), 'ic xl')}</div>
        <div class="packet-title">
          <h2>${def.name}</h2>
          <div class="packet-meta">${b.built && def.kind !== 'hq' ? `<span class="lvl" data-ref="lvl"></span><span class="stars">${stars}</span>` : def.kind === 'hq' ? `<span class="lvl">Aşama ${s.stage}</span>` : '<span class="lvl">İnşa edilmedi</span>'}</div>
        </div>
        <div class="sheet-nav">
          <button data-act="nav" data-arg="-1" aria-label="Önceki bina" title="Önceki bina">${icon('chevL')}</button>
          <button data-act="nav" data-arg="1" aria-label="Sonraki bina" title="Sonraki bina">${icon('chevR')}</button>
        </div>
        <button class="x" data-act="close" aria-label="Kapat">${icon('close')}</button>
      </header>`;
    let body = '';
    let foot = '';
    if (!b.built) body = this.renderUnbuilt(def);
    else if (def.kind === 'hq') body = this.renderHQ();
    else {
      body = `
        ${def.kind === 'market' ? marketHtml(this.marketTab) : `<p class="desc">${def.description}</p>
        <div class="status-row"><span class="status" data-ref="status"></span><div class="bar"><i data-ref="bar"></i></div><span class="bar-text" data-ref="barText"></span></div>
        <div class="info" data-ref="info"></div>`}
        ${def.kind === 'producer' ? `<button class="btn btn-gold wide" data-act="collect" data-ref="collect">${icon('wheat')}<span>Topla</span></button>` : ''}
        ${def.recipe?.inputs.length ? `<h3 class="sub">Araba</h3><div class="cart-sup" data-ref="cartSup"></div><div class="mods" data-ref="cartMods"></div>` : ''}
        ${def.kind === 'storage' ? `<h3 class="sub">Yükleme rampaları</h3><div class="ramps" data-ref="ramps"></div>
          <h3 class="sub">Geliştirme modülleri</h3><div class="mods" data-ref="mods"></div>
          <h3 class="sub">Ürünler ve rezerv</h3><p class="hint">Rezerv, deponun o kadarını hiçbir zaman satmaz: tesislerin hammaddesi bitmez.</p><div class="keep-list" data-ref="keep"></div>` : ''}
        ${def.kind === 'logistics' ? `<button class="btn btn-gold wide" data-act="ship" data-ref="ship">${icon('truck')}<span>Kamyonu yola çıkar</span></button><button class="btn btn-blue wide sm" data-act="logistics">${icon('route')}<span>Nakliye Merkezi</span></button>` : ''}
        ${def.kind === 'station' ? `<button class="btn btn-gold wide" data-act="train" data-ref="ship">${icon('train')}<span>Treni kaldır</span></button><button class="btn btn-blue wide sm" data-act="inventory">${icon('crate')}<span>Trene yüklenecek ürünleri seç</span></button>` : ''}
        ${def.kind === 'port' ? `<button class="btn btn-gold wide" data-act="export" data-ref="ship">${icon('ship')}<span>Gemiyi yola çıkar</span></button><button class="btn btn-blue wide sm" data-act="inventory">${icon('crate')}<span>İhraç edilecek ürünleri seç</span></button>` : ''}
        <div class="milestone" data-ref="milestone"></div>
        ${this.renderStaff(def)}`;
      foot = `
        <div class="upgrade-box">
          <div class="seg" role="group" aria-label="Satın alma miktarı">
            <button data-act="mode" data-arg="1">×1</button><button data-act="mode" data-arg="10">×10</button><button data-act="mode" data-arg="max">MAKS</button>
          </div>
          <button class="btn btn-green upgrade" data-act="upgrade" data-ref="upBtn">
            <span class="up-main">${icon('up')}<b data-ref="upLabel">Geliştir</b></span>
            <span class="up-sub" data-ref="upSub"></span>
            <span class="price" data-ref="upCost"></span>
          </button>
        </div>`;
    }
    this.el.className = `sheet open ${CHAIN_CLASS[def.chain] ?? ''}${def.kind === 'market' && b.built ? ' is-market' : ''}`;
    this.el.innerHTML = `${header}<div class="sheet-body">${body}</div>${foot ? `<footer class="sheet-foot">${foot}</footer>` : ''}`;
  }

  /** Ramps, modules and the per-product reserve of the Ambar / Depo (v0.20). */
  /** Yard trucks of the station or the port (v0.29): how well they keep up, engine and bed upgrades. */
  private yardHtml(id: TerminalId): string {
    const s = this.game.state;
    const pct = Math.round(Math.min(1, yardSupply(s, id)) * 100);
    const where = id === 'port' ? 'rıhtıma' : 'perona';
    const vehicle = id === 'port' ? 'gemi' : 'tren';
    const rows = (['speed', 'cap'] as const).map((k) => {
      const d = YARD_UPGRADES[k];
      const t = yardTier(s, id, k);
      const next = nextYardUpgrade(s, id, k);
      const dots = d.cost.map((_, i) => `<i class="${i < t ? 'on' : ''}"></i>`).join('');
      const eff = (tier: number) => k === 'speed' ? `hız ×${d.mult[tier]}` : `yük ×${d.mult[tier]}`;
      const btn = next
        ? `<button class="btn btn-green sm ${s.gold < next.cost ? 'poor' : ''}" data-act="yardup" data-arg="${k}">${icon('coin', 'ic xs')}${fmt(next.cost)}</button>`
        : `<span class="mod-max">${icon('check', 'ic sm')}</span>`;
      return `<div class="mod ${t > 0 ? 'has' : ''}">
        <div class="mod-ic">${icon(d.icon, 'ic')}</div>
        <div class="mod-main"><b>${d.name} · ${d.tiers[t]}</b><span class="dots">${dots}</span><small>${t > 0 ? eff(t) : 'Temel'}${next ? ` → ${eff(next.tier)}` : ''}</small></div>
        <div class="mod-side">${btn}</div>
      </div>`;
    }).join('');
    return `<div class="kv"><span>${icon('truck', 'ic sm')} Kamyonet · yük</span><b>${feederCount(s, id)} × ${fmt(feederCapacity(s, id))}</b></div>
      <div class="sup-row ${pct < 100 ? 'low' : ''}"><span>Tedarik</span><div class="bar"><i style="width:${pct}%"></i></div><b>%${pct}</b></div>
      ${pct < 100 ? `<p class="hint">Kamyonetler ${vehicle} dönene kadar ${where} bir yükün %${pct}'ini getirebiliyor. Motor ya da Kasa geliştir; ${id === 'port' ? 'liman' : 'istasyon'} 25. ve 50. seviyede birer kamyonet daha alır.</p>` : ''}
      <div class="mods">${rows}</div>`;
  }

  /** Cart section of a processing building (v0.22): what it does, how well it keeps up, upgrades. */
  private updateCart(id: string) {
    const g = this.game, s = g.state, b = s.buildings[id];
    const ref = (n: string) => this.el.querySelector(`[data-ref="${n}"]`) as HTMLElement | null;
    const sup = cartSupply(s, id);
    const pct = Math.round(sup * 100);
    const loads = BUILDING_MAP[id].recipe!.inputs.map((i) => `${icon(PRODUCT_MAP[i.product].icon, 'ic sm')}${fmt(cartCapacity(s, id, i.product))}`).join(' ');
    setHTML(ref('cartSup')!, `<div class="kv"><span>${icon('truck', 'ic sm')} Durum</span><b>${cartStatus(s, id)}</b></div>
      <div class="kv"><span>Yük · tur</span><b>${loads} · ~${Math.round(cartRound(s, id))}sn</b></div>
      <div class="sup-row ${pct < 100 ? 'low' : ''}"><span>Tedarik</span><div class="bar"><i style="width:${pct}%"></i></div><b>%${pct}</b></div>
      ${pct < 100 ? `<p class="hint">Araba binanın ihtiyacının %${pct}'ini getirebiliyor; bina zamanın bir kısmında girdi bekliyor. Motor ya da römork geliştir.</p>` : ''}`);
    const rows = (['speed', 'cap'] as const).map((k) => {
      const d = CART_UPGRADES[k];
      const t = b.cartUp[k];
      const next = nextCartUpgrade(s, id, k);
      const dots = d.cost.map((_, i) => `<i class="${i < t ? 'on' : ''}"></i>`).join('');
      const eff = (tier: number) => k === 'speed' ? `hız ×${d.mult[tier]}` : `yük ×${d.mult[tier]}`;
      const btn = next
        ? `<button class="btn btn-green sm ${s.gold < next.cost ? 'poor' : ''}" data-act="cartup" data-arg="${k}">${icon('coin', 'ic xs')}${fmt(next.cost)}</button>`
        : `<span class="mod-max">${icon('check', 'ic sm')}</span>`;
      return `<div class="mod ${t > 0 ? 'has' : ''}">
        <div class="mod-ic">${icon(d.icon, 'ic')}</div>
        <div class="mod-main"><b>${d.name} · ${d.tiers[t]}</b><span class="dots">${dots}</span><small>${t > 0 ? eff(t) : 'Temel'}${next ? ` → ${eff(next.tier)}` : ''}</small></div>
        <div class="mod-side">${btn}</div>
      </div>`;
    });
    setHTML(ref('cartMods')!, rows.join(''));
  }

  private updateStorage(dock: DockId) {
    const g = this.game, s = g.state, ref = (n: string) => this.el.querySelector(`[data-ref="${n}"]`) as HTMLElement | null;
    const n = dockCount(s, dock);
    const at = s.fleet.map((v, i) => ({ v, i })).filter(({ v }) => (v.phase === 'loading' || v.phase === 'queue') && v.stops[v.stop] === dock);
    const loading = at.filter(({ v }) => v.phase === 'loading');
    const queued = at.length - loading.length;
    const rows: string[] = [];
    for (let k = 0; k < 3; k++) {
      const open = k < n;
      const here = loading[k];
      const txt = !open ? 'Kapalı · Yükleme Rampası modülüyle açılır' : here ? `${DRIVERS[here.i] ?? 'Şoför'} · ${tripStatus(s, here.v).label}` : 'Boş';
      rows.push(`<div class="ramp ${open ? (here ? 'busy' : 'free') : 'closed'}"><b>${k + 1}</b><span>${txt}</span></div>`);
    }
    setHTML(ref('ramps')!, `${rows.join('')}<div class="kv"><span>Dolu kamyon yükleme süresi</span><b>${loadSeconds(s, dock).toFixed(1)}sn</b></div>${queued ? `<div class="kv warn"><span>Sırada bekleyen</span><b>${queued} kamyon</b></div>` : ''}`);
    const lv = s.buildings[dock].level;
    const effect = (id: StorageModuleId, t: number) => id === 'dock' ? `${1 + t} rampa` : id === 'forklift' ? `yükleme ×${(1 + 0.5 * t).toFixed(1)}` : id === 'racks' ? `kapasite +%${25 * t}`
      : dock === 'warehouse' ? `soğuk ürün +%${10 * t}` : `ham ürün +%${8 * t}`;
    setHTML(ref('mods')!, STORAGE_MODULES[dock].map((m) => {
      const t = moduleTier(s, dock, m.id);
      const next = nextModule(s, dock, m.id);
      const dots = m.levels.map((_, i) => `<i class="${i < t ? 'on' : ''}"></i>`).join('');
      const btn = !next ? '<span class="tag-max">En üst kademe</span>'
        : lv < next.level ? `<button class="btn sm" disabled>${icon('lock', 'ic xs')}Seviye ${next.level}</button>`
          : `<button class="btn btn-green sm ${s.gold < next.cost ? 'poor' : ''}" data-act="mod" data-arg="${m.id}">${icon('coin', 'ic xs')}${fmt(next.cost)}</button>`;
      return `<div class="mod ${t > 0 ? 'has' : ''}">
        <div class="mod-ic">${icon(m.icon, 'ic')}</div>
        <div class="mod-main"><b>${m.name}</b><span class="dots">${dots}</span><small>${t > 0 ? effect(m.id, t) : 'Yok'}${next ? ` → ${effect(m.id, next.tier)}` : ''}</small></div>
        <div class="mod-side">${btn}</div>
      </div>`;
    }).join(''));
    const cat = BUILDING_MAP[dock].storage!.categories[0];
    const cap = storageCapacityOf(s, dock);
    const prods = Object.keys(s.inventory).filter((p) => PRODUCT_MAP[p].category === cat && (s.inventory[p] > 0 || (s.stats[`produced_${p}`] ?? 0) > 0 || (s.keep[p] ?? 0) > 0));
    setHTML(ref('keep')!, prods.length ? prods.map((p) => {
      const k = s.keep[p] ?? 0;
      const share = cap > 0 ? Math.min(1, s.inventory[p] / cap) : 0;
      return `<div class="keep-row"><span class="kp-ic">${icon(PRODUCT_MAP[p].icon)}</span>
        <div class="kp-main"><b>${PRODUCT_MAP[p].name}</b><small>${fmt(s.inventory[p])} adet${k ? ` · ${fmt(keepAmount(s, p))} rezerv` : ''}</small><div class="kp-bar"><i style="width:${(share * 100).toFixed(1)}%"></i>${k ? `<em style="left:${(k * 100).toFixed(0)}%"></em>` : ''}</div></div>
        <div class="seg sm">${KEEP_STEPS.map((x) => `<button data-act="keep" data-arg="${p}:${x}" class="${k === x ? 'on' : ''}">${x ? `%${Math.round(x * 100)}` : 'Yok'}</button>`).join('')}</div>
      </div>`;
    }).join('') : '<small>Henüz ürün yok</small>');
  }

  private renderStaff(def: BuildingDef): string {
    const b = this.game.state.buildings[def.id];
    let html = '';
    if (def.worker) {
      html += `<div class="staff ${b.worker ? 'hired' : ''}">
        <div class="avatar">${icon('worker', 'ic lg')}</div>
        <div class="staff-info"><b>${def.worker.name} · ${def.worker.title}</b><small>${def.worker.description}</small></div>
        ${b.worker ? `<span class="hired-tag">${icon('check')}Çalışıyor</span>` : `<button class="btn btn-blue" data-act="worker" data-ref="workerBtn">İşe al<span class="price">${icon('coin', 'ic sm')}${fmt(def.worker.cost)}</span></button>`}
      </div>`;
    }
    if (def.manager) {
      const m = def.manager;
      const eff = m.effect.type === 'speed' ? `Hız ×${m.effect.mult}` : m.effect.type === 'capacity' ? `Kapasite ×${m.effect.mult}` : `Fiyatlar ×${m.effect.mult}`;
      html += `<div class="staff manager ${b.manager ? 'hired' : ''}">
        <div class="avatar">${icon('manager', 'ic lg')}</div>
        <div class="staff-info"><b>${m.name} · ${m.title}</b><small>${m.description} <em>${eff}</em></small></div>
        ${b.manager ? `<span class="hired-tag">${icon('check')}Görevde</span>` : `<button class="btn btn-blue" data-act="manager" data-ref="managerBtn"><span data-ref="mgrLabel">Yönetici al</span><span class="price">${icon('coin', 'ic sm')}${fmt(m.cost)}</span></button>`}
      </div>`;
    }
    return html ? `<h3 class="sub">Personel</h3>${html}` : '';
  }

  private renderUnbuilt(def: BuildingDef): string {
    const s = this.game.state;
    const u = isUnlockable(s, def.id);
    let produces = '';
    if (def.recipe) {
      const r = def.recipe;
      produces = `<div class="recipe">${r.inputs.map((i) => `<span class="chipp">${icon(PRODUCT_MAP[i.product].icon)}${i.amount} ${PRODUCT_MAP[i.product].name}</span>`).join('')}${r.inputs.length ? '<span class="arrow">→</span>' : ''}${r.outputs.map((o) => `<span class="chipp out">${icon(PRODUCT_MAP[o.product].icon)}${o.amount} ${PRODUCT_MAP[o.product].name}</span>`).join('')}<span class="cyc">${icon('clock', 'ic sm')}${r.cycleTime}sn</span></div>
      <p class="hint">Satış fiyatı: ${icon('coin', 'ic sm')}${fmt(sellPrice(s, r.outputs[0].product, this.game.now()))} / ${PRODUCT_MAP[r.outputs[0].product].name.toLocaleLowerCase('tr')}</p>`;
    }
    return `<p class="desc">${def.description}</p>${produces}
      ${u.ok ? '' : `<div class="req">${icon('lock')}<span>${u.reason}</span></div>`}
      <button class="btn btn-green wide big" data-act="build" data-ref="buildBtn" ${u.ok ? '' : 'disabled'}>${icon('hammer')}<b>İnşa et</b><span class="price">${icon('coin', 'ic sm')}${fmt(def.buildCost)}</span></button>`;
  }

  private renderHQ(): string {
    return `<p class="desc">${BUILDING_MAP.farmhouse.description}</p>
      <div data-ref="stage"></div>
      <h3 class="sub">Miras yatırımı</h3>
      <div class="prestige-card" data-ref="prestige"></div>
      <button class="btn btn-gold wide" data-act="prestige">${icon('sheaf')}<span>Miras ekranını aç</span></button>`;
  }

  // --------------------------------------------------------------- values --

  update() {
    if (!this.id) return;
    const g = this.game, s = g.state, id = this.id;
    const def = BUILDING_MAP[id];
    const b = s.buildings[id];
    const key = `${id}|${b.built}|${b.worker}|${b.manager}|${b.built ? buildingTier(s, id) : -1}|${s.stage}|${buildingStatus(s, id) === 'locked'}`;
    if (key !== this.structKey) { this.structKey = key; this.render(def); }
    const ref = (r: string) => this.el.querySelector<HTMLElement>(`[data-ref="${r}"]`);

    if (!b.built) {
      const btn = ref('buildBtn');
      if (btn && isUnlockable(s, id).ok) toggle(btn, 'poor', s.gold < def.buildCost);
      return;
    }
    if (def.kind === 'hq') { this.updateHQ(ref); return; }

    setText(ref('lvl')!, `Seviye ${b.level}`);
    if (def.kind === 'market') {
      for (const [k, html] of Object.entries(marketParts(g, this.marketTab, this.marketAll))) { const el = this.el.querySelector<HTMLElement>(`[data-part="${k}"]`); if (el) setHTML(el, html); }
    } else this.updateInfo(def, ref);

    // milestone track
    const nm = nextMilestone(def, b.level);
    if (nm) {
      const prev = prevMilestoneLevel(def, b.level);
      const pct = ((b.level - prev) / (nm.level - prev)) * 100;
      const parts = [nm.speedMult ? `Hız ×${nm.speedMult}` : '', nm.outputMult ? (def.kind === 'storage' || def.kind === 'logistics' || def.kind === 'port' || def.kind === 'station' ? `Kapasite ×${nm.outputMult}` : def.kind === 'market' ? `Fiyat ×${nm.outputMult}` : `Üretim ×${nm.outputMult}`) : '', nm.tier !== undefined ? 'Yeni görünüm' : ''].filter(Boolean).join(' + ');
      setHTML(ref('milestone')!, `<div class="ms-top"><span>${icon('star', 'ic sm')}Seviye ${nm.level}: <b>${parts}</b></span><span>${b.level}/${nm.level}</span></div><div class="bar thin"><i style="width:${pct.toFixed(1)}%"></i></div>`);
    } else setHTML(ref('milestone')!, '');

    // upgrade button
    const mode = s.settings.buyMode;
    this.el.querySelectorAll<HTMLElement>('.seg button').forEach((x) => toggle(x, 'on', String(mode) === x.dataset.arg));
    const n = g.buyCount(id);
    const upBtn = ref('upBtn')!;
    if (n <= 0) {
      setText(ref('upLabel')!, 'Maksimum seviye');
      setHTML(ref('upCost')!, '');
      setText(ref('upSub')!, '');
      upBtn.setAttribute('disabled', '');
    } else {
      const cost = upgradeCost(def, b.level, n);
      setText(ref('upLabel')!, `Geliştir +${n}`);
      setHTML(ref('upCost')!, `${icon('coin', 'ic sm')}${fmt(cost)}`);
      setText(ref('upSub')!, this.previewText(def, b.level, b.level + n));
      upBtn.removeAttribute('disabled');
      toggle(upBtn, 'poor', s.gold < cost);
    }
    const wb = ref('workerBtn');
    if (wb && def.worker) toggle(wb, 'poor', s.gold < def.worker.cost);
    const mb = ref('managerBtn');
    if (mb && def.manager) {
      const locked = b.level < def.manager.levelRequired;
      setText(ref('mgrLabel')!, locked ? `Seviye ${def.manager.levelRequired} gerekli` : 'Yönetici al');
      if (locked) mb.setAttribute('disabled', ''); else mb.removeAttribute('disabled');
      toggle(mb, 'poor', !locked && s.gold < def.manager.cost);
    }
  }

  private previewText(def: BuildingDef, from: number, to: number): string {
    const s = this.game.state;
    switch (def.kind) {
      case 'producer': return `${perMin(outputRateAt(s, def.id, from))} → ${perMin(outputRateAt(s, def.id, to))}`;
      case 'storage': return `Kapasite ${fmt(storageCapacityOf(s, def.id, from))} → ${fmt(storageCapacityOf(s, def.id, to))}`;
      case 'logistics': return `Kamyon başı kapasite ${fmt(truckCapacity(s, from))} → ${fmt(truckCapacity(s, to))}`;
      case 'station': return `Kapasite ${fmt(trainCapacity(s, from))} → ${fmt(trainCapacity(s, to))} · fiyat ×${railPriceMult(s, from).toFixed(2)} → ×${railPriceMult(s, to).toFixed(2)}`;
      case 'port': return `Kapasite ${fmt(shipCapacity(s, from))} → ${fmt(shipCapacity(s, to))} · fiyat ×${portPriceMult(s, from).toFixed(2)} → ×${portPriceMult(s, to).toFixed(2)}`;
      case 'market': return `Fiyat ×${marketMult(s, from).toFixed(2)} → ×${marketMult(s, to).toFixed(2)}`;
      default: return '';
    }
  }

  /** Status line, bar and facts of every building but the market. */
  private updateInfo(def: BuildingDef, ref: (r: string) => HTMLElement | null) {
    const g = this.game, s = g.state, id = def.id, b = s.buildings[id];
    const st = buildingStatus(s, id);
    const [stText, stCls] = STATUS_TEXT[st];
    const status = ref('status')!;
    setText(status, stText);
    status.className = `status s-${stCls}`;

    const bar = ref('bar')!, barText = ref('barText')!;
    let info = '';
    if (def.kind === 'producer') {
      const p = buildingProgress(s, id);
      bar.style.width = `${(p * 100).toFixed(1)}%`;
      const ct = cycleTime(s, id);
      setText(barText, b.running ? fmtTime(Math.ceil(ct - b.progress)) : '');
      const r = def.recipe!;
      const batches = b.level * milestoneMults(def, b.level).output;
      info = `<div class="recipe">${r.inputs.map((i) => `<span class="chipp">${icon(PRODUCT_MAP[i.product].icon)}${fmt(i.amount * batches)}</span>`).join('')}${r.inputs.length ? '<span class="arrow">→</span>' : ''}${r.outputs.map((o) => `<span class="chipp out">${icon(PRODUCT_MAP[o.product].icon)}${fmt(o.amount * batches)}</span>`).join('')}<span class="cyc">${icon('clock', 'ic sm')}${ct.toFixed(ct < 10 ? 1 : 0)}sn</span></div>
        <div class="kv"><span>Üretim</span><b>${perMin(outputRate(s, id))}</b></div>
        ${r.inputs.map((i) => { const nm = PRODUCT_MAP[i.product].name.toLocaleLowerCase('tr'); const heap = b.input[i.product] ?? 0; const short = heap < i.amount * batches; return `<div class="kv"><span>Tüketim · ${nm}</span><b>${perMin(inputRate(s, id, i.product))} <small class="${short ? 'short' : ''}">(kapıda ${fmt(heap)}/${fmt(inputLimit(s, id, i.product))}, depoda ${fmt(s.inventory[i.product])})</small></b></div>`; }).join('')}

        <div class="kv"><span>Değer</span><b>${icon('coin', 'ic sm')}${fmtRate(outputRate(s, id) * sellPrice(s, r.outputs[0].product, g.now()))}</b></div>`;
      const cb = ref('collect')!;
      toggle(cb, 'hidden', st !== 'ready');
      if (r.inputs.length) this.updateCart(id);
    } else if (def.kind === 'storage') {
      const cat = def.storage!.categories[0];
      const cap = storageCapacityOf(s, id);
      const used = categoryUsed(s, cat);
      bar.style.width = `${Math.min(100, (used / cap) * 100).toFixed(1)}%`;
      toggle(bar, 'danger', used >= cap);
      setText(barText, `${fmt(used)}/${fmt(cap)}`);
      const items = Object.keys(s.inventory).filter((p) => PRODUCT_MAP[p].category === cat && s.inventory[p] > 0);
      info = `<div class="kv"><span>Kapasite</span><b>${fmt(cap)}</b></div><div class="contents">${items.length ? items.map((p) => `<span class="chipp">${icon(PRODUCT_MAP[p].icon)}${fmt(s.inventory[p])}</span>`).join('') : '<small>Boş</small>'}</div>`;
      if (isDock(id)) this.updateStorage(id);
    } else if (def.kind === 'logistics') {
      const p = buildingProgress(s, id);
      bar.style.width = `${(p * 100).toFixed(1)}%`;
      const away = s.fleet.filter((v) => v.phase !== 'idle').length;
      setText(barText, away === 0 ? 'Tüm kamyonlar garajda' : `${away}/${s.fleet.length} kamyon yolda`);
      const rows = s.fleet.map((v, i) => {
        const where = tripStatus(s, v).label;
        return `<div class="kv"><span>${icon('truck', 'ic sm')} ${DRIVERS[i] ?? 'Şoför'} · ${VEHICLE_CLASSES[v.cls].name}</span><b>${where}</b></div>`;
      }).join('');
      const first = s.fleet[0];
      info = `<div class="kv"><span>Filo</span><b>${s.fleet.length} kamyon · ${fmt(s.fleet.reduce((a, v) => a + vehicleCapacity(s, v), 0))} ürün</b></div><div class="kv"><span>Tur süresi (1. kamyon)</span><b>~${vehicleRoundTrip(s, first).toFixed(0)}sn</b></div>${rows}
        ${s.deliveries.list.length ? `<div class="kv"><span>${icon('gift', 'ic sm')} Teslimat istekleri</span><b>${s.deliveries.list.length}</b></div>` : ''}`;
      const sb = ref('ship')!;
      toggle(sb, 'hidden', b.worker || !s.fleet.some((v) => v.phase === 'idle'));
    } else if (def.kind === 'station') {
      const p = buildingProgress(s, id);
      bar.style.width = `${(p * 100).toFixed(1)}%`;
      const tr = s.train;
      setText(barText, tr.phase === 'idle' ? 'Peronda bekliyor' : tr.phase === 'loading' ? 'Vagonlar yükleniyor' : tr.phase === 'out' ? 'Şehre gidiyor' : 'Dönüyor');
      const now = g.now();
      const cap = trainCapacity(s);
      const onPlatform = platformTotal(s, 'rail_station');
      const prods = Object.keys(PRODUCT_MAP).filter((pid) => s.sell[pid] === 'rail');
      const yard = s.train.feeders.map((f, i) => `<div class="kv"><span>${icon('truck', 'ic sm')} Kamyonet ${i + 1}</span><b>${feederLabel(f)}</b></div>`).join('');
      info = `<div class="kv"><span>Vagon kapasitesi</span><b>${fmt(cap)} ürün</b></div><div class="kv"><span>Sefer süresi</span><b>${trainTripTime(s).toFixed(0)}sn</b></div>
        <div class="kv"><span>Şehir fiyatı</span><b>pazar ×${railPriceMult(s).toFixed(2)}</b></div>
        <div class="kv"><span>${icon('crate', 'ic sm')} Peron</span><b>${fmt(onPlatform)} / ${fmt(cap)}</b></div>
        <div class="bar thin"><i style="width:${Math.min(100, onPlatform / Math.max(1, cap) * 100).toFixed(1)}%"></i></div>
        ${tr.phase !== 'idle' && tr.cargoValue > 0 ? `<div class="kv"><span>Yük değeri</span><b>${icon('coin', 'ic sm')}${fmt(tr.cargoValue)}</b></div>` : ''}
        <h3 class="sub">Kamyonetler</h3>${this.yardHtml('rail_station')}${yard}
        ${prods.length ? `<div class="contents">${prods.map((pid) => `<span class="chipp">${icon(PRODUCT_MAP[pid].icon)}${fmt(trainPrice(s, pid, now))}</span>`).join('')}</div>` : '<p class="hint">Depo menüsünden ürünleri "Tren" olarak işaretle: kamyonetler onları Ambar ve Depo\'dan perona taşır, tren şehre götürür.</p>'}`;
      const sb = ref('ship')!;
      toggle(sb, 'hidden', b.worker || tr.phase !== 'idle' || onPlatform < 1);
    } else if (def.kind === 'port') {
      const p = buildingProgress(s, id);
      bar.style.width = `${(p * 100).toFixed(1)}%`;
      const now = g.now();
      const dest = COUNTRY_MAP[s.ship.country];
      setText(barText, s.ship.phase === 'idle' ? 'Rıhtımda bekliyor' : s.ship.phase === 'loading' ? 'Vinç yüklüyor' : s.ship.phase === 'out' ? `${dest?.name ?? 'Yurt dışı'} yolunda` : 'Dönüyor');
      const qcap = shipCapacity(s);
      const onQuay = platformTotal(s, 'port');
      const yard = s.ship.feeders.map((f, i) => `<div class="kv"><span>${icon('truck', 'ic sm')} Kamyonet ${i + 1}</span><b>${feederLabel(f, 'port')}</b></div>`).join('');
      const prods = Object.keys(PRODUCT_MAP).filter((pid) => (s.stats[`produced_${pid}`] ?? 0) > 0 || s.sell[pid] === 'export');
      prods.sort((a, b2) => exportPrice(s, b2, now) - exportPrice(s, a, now));
      const left = exportWindowRemaining(now);
      const rows = prods.map((pid) => {
        const pr = PRODUCT_MAP[pid];
        const d = exportDemand(pid, now), soon = exportDemand(pid, now + 5 * 60_000);
        const c = exportCountry(pid, now);
        const tr = soon > d * 1.01 ? `<span class="trend-up">▲</span>` : soon < d * 0.99 ? `<span class="trend-down">▼</span>` : '';
        const on = s.sell[pid] === 'export';
        return `<div class="ex-row ${on ? '' : 'off'}">${icon(pr.icon, 'ic lg')}<div><b>${pr.name}</b><small>${flagHtml(c)}${c.name} · talep ×${d.toFixed(2)} ${tr}${on ? ` · ${fmt(exportableAmount(s, pid))} hazır` : ' · ihraç seçili değil'}</small></div><div class="ex-price">${icon('coin', 'ic sm')}${fmt(exportPrice(s, pid, now))}<small>pazar ${fmt(sellPrice(s, pid, now))}</small></div></div>`;
      }).join('');
      info = `<div class="kv"><span>Gemi kapasitesi</span><b>${fmt(shipCapacity(s))} ürün</b></div><div class="kv"><span>Sefer süresi</span><b>${shipTripTime(s).toFixed(0)}sn</b></div>
        <div class="kv"><span>İhracat fiyat bonusu</span><b>×${portPriceMult(s).toFixed(2)}</b></div>
        <div class="kv"><span>${icon('crate', 'ic sm')} Rıhtım</span><b>${fmt(onQuay)} / ${fmt(qcap)}</b></div>
        <div class="bar thin"><i style="width:${Math.min(100, onQuay / Math.max(1, qcap) * 100).toFixed(1)}%"></i></div>
        ${s.ship.phase !== 'idle' && s.ship.cargoValue > 0 ? `<div class="kv"><span>Yük değeri (sabitlendi)</span><b>${icon('coin', 'ic sm')}${fmt(s.ship.cargoValue)}</b></div>` : ''}
        <h3 class="sub">Kamyonetler</h3>${this.yardHtml('port')}${yard}
        ${contractsHtml(s, now)}
        <h3 class="sub">${icon('globe', 'ic sm')}İhracat panosu <small>· ${left > 0 ? `talepler ${fmtTime(Math.ceil(left))} sonra değişmeye başlar` : 'talepler şu an değişiyor'}</small></h3>
        <div class="export-board">${rows || '<small class="hint">Henüz ürün yok.</small>'}</div>
        <p class="hint">Kamyonetler "İhraç" ürünlerini Ambar ve Depo'dan rıhtıma taşır: önce sözleşme ürünü, sonra en yüksek ihracat fiyatlısı. Fiyat, ürün gemiye binerken sabitlenir. İşleyen binaların ihtiyacı kadar yedek bırakılır.</p>`;
      const sb = ref('ship')!;
      toggle(sb, 'hidden', b.worker || s.ship.phase !== 'idle' || onQuay < 1);
    }
    setHTML(ref('info')!, info);
  }

  private updateHQ(ref: (r: string) => HTMLElement | null) {
    const g = this.game, s = g.state;
    const next = STAGES.find((x) => x.id === s.stage + 1);
    const cur = STAGES.find((x) => x.id === s.stage)!;
    const pct = next ? Math.min(100, ((s.run.earned - cur.earningsRequired) / (next.earningsRequired - cur.earningsRequired)) * 100) : 100;
    setHTML(ref('stage')!, `
      <div class="stage-card"><b>${cur.name}</b><small>${cur.description}</small></div>
      ${next ? `<div class="ms-top"><span>Sonraki: <b>${next.name}</b></span><span>${fmt(s.run.earned)} / ${fmt(next.earningsRequired)}</span></div><div class="bar"><i style="width:${pct.toFixed(1)}%"></i></div>` : '<p class="hint">En yüksek aşamadasın. Kahvaltı Konağını büyüt, sonra Miras yatırımıyla bir sonraki tura daha güçlü başla.</p>'}
      <ol class="stages">${STAGES.map((st) => `<li class="${st.id <= s.stage ? 'done' : ''}">${st.id <= s.stage ? icon('check', 'ic sm') : `<span class="num">${st.id}</span>`}<span>${st.name}</span><em>Kâr ×${st.profitMult}</em></li>`).join('')}</ol>`);
    const tokens = g.prestigeAvailable();
    setHTML(ref('prestige')!, `${icon('sheaf', 'ic lg')}<div><b>${s.prestige.tokens} Altın Başak</b><small>Kalıcı kâr bonusu +%${Math.round(s.prestige.tokens * CONFIG.prestige.profitPerToken * 100)} · Mağazada harcanabilir: ${fmt(g.sheavesAvailable())}. ${tokens > 0 ? `Şimdi yatırım yaparsan +${tokens} kazanırsın.` : `Bu turda ${fmt(CONFIG.prestige.minRunEarnings)} altın kazanınca açılır.`}</small></div>`);
  }
}


