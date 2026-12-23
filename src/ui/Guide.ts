import { cityBlocker, cityLevel } from '../game/city';
import { BUILDINGS, BUILDING_MAP, type QuestDef } from '../data';
import type { Game } from '../game/Game';
import type { GameState } from '../game/state';
import { earnStep, questCost } from '../game/nextStep';
import { currentMainQuest, mainQuestProgress } from '../game/progression';
import type { GameScene } from '../render/GameScene';
import type { BuildingPanel } from './BuildingPanel';
import type { Modals } from './Modals';
import { h, toggle } from './dom';

/** Where the guide points: a building in the world, or an element on screen. */
export type GuideTarget = { world: string } | { el: HTMLElement } | null;

/** Modal flows: which window and tab hold the button, and how to open the window. */
const MODAL_FLOWS: Partial<Record<string, { modal: string; tab?: string; sel: string; opener?: string }>> = {
  vehicles: { modal: 'logistics', tab: 'fleet', sel: '[data-act="vbuy"]' },
  vehicleUpgrades: { modal: 'logistics', tab: 'fleet', sel: '[data-act="vup"]' },
  deliveries: { modal: 'logistics', tab: 'deliveries', sel: '[data-act="dsend"]' },
  orders: { modal: 'orders', sel: '[data-act="deliver"], [data-act="prepare"]' },
  contracts: { modal: 'orders', sel: '[data-act="contract"]' },
  regions: { modal: 'regions', sel: '[data-act="rbuy"]' },
  sellModes: { modal: 'inventory', sel: '[data-act="sell"][data-arg$=":rail"]:not(.on)' },
  dailies: { modal: 'quests', tab: 'daily', sel: '[data-act="daily"]' },
  achievements: { modal: 'quests', tab: 'ach', sel: '[data-act="ach"]' },
};

/** Building panel button for goals done on a building. */
const PANEL_BUTTON: Partial<Record<string, string>> = {
  build: '[data-act="build"]', level: '[data-act="upgrade"]', upgrades: '[data-act="upgrade"]', hire: '[data-act="worker"]',
  hireManager: '[data-act="manager"]', prestige: '[data-act="prestige"]', perks: '[data-act="prestige"]',
  voyages: '[data-act="ship"]', trainTrips: '[data-act="train"]', cartUpgrades: '[data-act="cartup"]', taps: '[data-act="collect"]', trips: '[data-act="ship"]',
};

const visible = (el: Element | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
};
/** Visible and not faded out: the tracker fades under phone panels but keeps its box. */
const opaque = (el: Element | null): el is HTMLElement => visible(el) && getComputedStyle(el).opacity !== '0';

/** First visible match, preferring enabled buttons. */
function pick(root: ParentNode, sel: string): HTMLElement | null {
  const all = [...root.querySelectorAll<HTMLElement>(sel)].filter(visible);
  return all.find((e) => !(e as HTMLButtonElement).disabled) ?? all[0] ?? null;
}

/** Building a quest is done on, if any. */
export function questBuilding(q: QuestDef, s: GameState): string | undefined {
  const g = q.goal;
  if (g.type === 'hireManager') {
    return BUILDINGS.filter((b) => b.manager && s.buildings[b.id].built && !s.buildings[b.id].manager)
      .sort((a, b) => (a.manager!.levelRequired - s.buildings[a.id].level) - (b.manager!.levelRequired - s.buildings[b.id].level))[0]?.id;
  }
  if (g.type === 'prestige' || g.type === 'perks') return 'farmhouse';
  if (g.type === 'voyages') return 'port';
  if (g.type === 'trainTrips') return 'rail_station';
  if ((g.type === 'build' || g.type === 'level' || g.type === 'hire') && g.target) return g.target;
  if (g.type === 'taps') return 'wheat_field';
  if (g.type === 'trips') return 'truck_depot';
  return q.focus && BUILDING_MAP[q.focus] ? q.focus : undefined;
}

/**
 * Points at the next thing to tap for the current story quest: the building, then the
 * right button in its panel; or the dock button, the tab and the button in a window.
 * Always on for the first story quests and in the tutorial; afterwards after "Göster".
 */
export class Guide {
  private arrow = h('div', 'guide-arrow', '<span></span>');
  private ring = h('div', 'guide-ring');
  private spot = h('div', 'guide-spot');
  /** Quest id the player asked to be shown. */
  private shownFor: string | null = null;
  /** Dim the rest of the screen (tutorial). */
  spotlight = false;
  /** Set by the tutorial: overrides the quest target. */
  override: (() => GuideTarget) | null = null;
  target: GuideTarget = null;

  constructor(root: HTMLElement, private game: Game, private scene: GameScene, private panel: BuildingPanel, private modals: Modals, private autoUntil: number) {
    const layer = h('div', 'guide-layer');
    layer.append(this.spot, this.ring, this.arrow);
    root.appendChild(layer);
  }

  /** "Göster": keep guiding the current quest until it changes. */
  show() { this.shownFor = currentMainQuest(this.game.state)?.id ?? null; }
  stop() { this.shownFor = null; }
  get active(): boolean {
    const s = this.game.state;
    const q = currentMainQuest(s);
    if (this.override) return true;
    if (!q) return false;
    return s.quests.mainIndex < this.autoUntil || this.shownFor === q.id;
  }

  /** The thing to tap next for the current quest. */
  resolve(): GuideTarget {
    const s = this.game.state;
    const q = currentMainQuest(s);
    if (!q) return null;
    const tracker = document.querySelector<HTMLElement>('.tracker');
    if (mainQuestProgress(s)?.done) {
      if (this.modals.isOpen) return this.closeTarget();
      if (opaque(tracker)) return { el: tracker };
      // phone: the panel hides the tracker; closing it brings the reward button back
      return this.panel.openId && this.panel.isBottomSheet() ? this.elOrNull(pick(this.panel.el, '[data-act="close"]')) : null;
    }
    const g = q.goal;
    const flow = MODAL_FLOWS[g.type];
    if (flow) return this.flowTarget(flow);
    if (g.type === 'cityLevel' || g.type === 'cityPeople') {
      const id = g.type === 'cityPeople' ? 'city_homes' : g.target;
      // the building itself, or what it waits for
      const open = document.querySelector(`.backdrop.open [data-act="cbuild"][data-arg="${id}"]`);
      return this.flowTarget({ modal: 'city', sel: `[data-act="cbuild"][data-arg="${open ? id : 'city_hall'}"]` });
    }
    if (g.type === 'emergencies') { const c = document.querySelector<HTMLElement>('.alarm-tag.show:not(.going)'); return visible(c) ? { el: c } : cityLevel(s, 'city_police') ? null : this.flowTarget({ modal: 'city', sel: `[data-act="cbuild"][data-arg="${cityBlocker(s, 'city_police') ? 'city_hall' : 'city_police'}"]` }); }
    if (g.type === 'crates') { const c = document.querySelector<HTMLElement>('.crate-tag.show'); return visible(c) ? { el: c } : null; }
    const b = questBuilding(q, s);
    if (!b) return null;
    // the Legacy shop: farmhouse panel → Miras window → shop tab → a perk
    if (this.modals.openName === 'prestige' && g.type === 'perks') {
      const box = document.querySelector('.backdrop.open .modal')!;
      if (this.modals.openTab !== 'perks') return this.elOrNull(pick(box, '[data-act="tab"][data-arg="perks"]'));
      return this.elOrNull(pick(box, '[data-act="perk"]'));
    }
    if (this.modals.openName === 'prestige' && g.type === 'prestige') return this.elOrNull(pick(document.querySelector('.backdrop.open .modal')!, '[data-act="prestige"]'));
    if (this.modals.isOpen) return this.closeTarget();
    // too expensive yet: a new player is shown how to earn it instead of a button that does nothing
    if (s.quests.mainIndex < this.autoUntil && questCost(q, s) > s.gold) {
      const earn = earnStep(s);
      return earn === 'harvest' ? this.buildingTarget('wheat_field', PANEL_BUTTON.taps) : earn === 'ship' ? this.buildingTarget('truck_depot', PANEL_BUTTON.trips) : null;
    }
    if (g.type === 'taps' && !Object.keys(s.buildings.wheat_field.pending).length) return null;
    if (g.type === 'trips') { const earn = earnStep(s); if (earn !== 'ship') return earn ? this.buildingTarget('wheat_field', PANEL_BUTTON.taps) : null; }
    return this.buildingTarget(b, PANEL_BUTTON[g.type]);
  }

  /** The button in the building's panel if that is open, else the building itself. */
  private buildingTarget(id: string, btn?: string): GuideTarget {
    if (this.panel.openId === id) {
      const el = btn ? pick(this.panel.el, btn) : null;
      if (el) {
        // it may lie under the panel's fixed upgrade bar: the arrow would then point at the wrong button
        const r = el.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!top || !(el.contains(top) || top.closest('.coach, .toast'))) el.scrollIntoView({ block: 'center' });
      }
      return this.elOrNull(el);
    }
    // a phone panel covers the farm: close it first
    if (this.spotlight && this.panel.openId && this.panel.isBottomSheet()) return this.elOrNull(pick(this.panel.el, '[data-act="close"]'));
    return { world: id };
  }

  private flowTarget(flow: { modal: string; tab?: string; sel: string; opener?: string }): GuideTarget {
    if (this.modals.openName === flow.modal) {
      const box = document.querySelector('.backdrop.open .modal');
      if (!box) return null;
      if (flow.tab && this.modals.openTab !== flow.tab) return this.elOrNull(pick(box, `[data-act="tab"][data-arg="${flow.tab}"]`));
      const el = pick(box, flow.sel);
      if (el) el.scrollIntoView({ block: 'nearest' });
      return this.elOrNull(el);
    }
    if (this.modals.isOpen) return this.closeTarget();
    if (this.panel.openId && this.panel.isBottomSheet()) return this.elOrNull(pick(this.panel.el, '[data-act="close"]'));
    return this.elOrNull(pick(document, flow.opener ?? `.dock [data-act="${flow.modal}"]`));
  }

  /** While another window is open: point at its close button, but only when asked to guide. */
  private closeTarget(): GuideTarget {
    const explicit = this.override || this.spotlight || this.shownFor === currentMainQuest(this.game.state)?.id;
    return explicit ? this.elOrNull(pick(document, '.backdrop.open .modal .x')) : null;
  }
  private elOrNull(el: HTMLElement | null): GuideTarget { return el ? { el } : null; }

  /** World point of a building's arrow. */
  worldPoint(id: string) {
    const a = this.scene.anchor(id);
    return this.scene.project(a.setY(a.y + 3.2));
  }

  /** Called every frame. Returns the building to mark in the world, if any. */
  update(): string | null {
    this.target = this.active ? (this.override ? this.override() : this.resolve()) : null;
    const t = this.target;
    let rect: { x: number; y: number; w: number; h: number } | null = null;
    let world: string | null = null;
    if (t && 'el' in t) {
      const r = t.el.getBoundingClientRect();
      rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    } else if (t && 'world' in t) {
      const p = this.worldPoint(t.world);
      // a round light on the building, just under the arrow
      if (p.visible) { world = t.world; rect = { x: p.x - 90, y: p.y - 45, w: 180, h: 180 }; }
    }
    const domTarget = !!rect && !world;
    toggle(this.ring, 'show', domTarget);
    toggle(this.arrow, 'show', domTarget);
    toggle(this.spot, 'show', this.spotlight && !!rect);
    toggle(this.spot, 'round', !!world);
    if (rect) {
      const pad = 6;
      if (domTarget) {
        this.ring.style.transform = `translate(${rect.x - pad}px, ${rect.y - pad}px)`;
        this.ring.style.width = `${rect.w + pad * 2}px`;
        this.ring.style.height = `${rect.h + pad * 2}px`;
        // point down from above, or up from below when the target is near the top
        const up = rect.y < 80;
        const ax = rect.x + rect.w / 2 - 17;
        const ay = up ? rect.y + rect.h + pad + 4 : rect.y - pad - 46;
        this.arrow.style.transform = `translate(${ax}px, ${ay}px)`;
        toggle(this.arrow, 'up', up);
      }
      this.spot.style.transform = `translate(${rect.x - pad * 2}px, ${rect.y - pad * 2}px)`;
      this.spot.style.width = `${rect.w + pad * 4}px`;
      this.spot.style.height = `${rect.h + pad * 4}px`;
    }
    return world;
  }
}
