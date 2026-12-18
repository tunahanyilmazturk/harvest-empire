import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, COUNTRY_MAP, PRODUCT_MAP } from '../data';
import type { Game } from '../game/Game';
import type { GameScene } from '../render/GameScene';
import { buildingStatus } from '../game/status';
import { exportableAmount, sellableAmount } from '../game/economy';
import { currentMainQuest } from '../game/progression';
import { fmt } from '../core/format';
import { h, setHTML, toggle } from './dom';
import { flagHtml, icon } from './icons';

interface Bubble { id: string; el: HTMLElement; kind: string }

/**
 * World-anchored DOM layer: collect bubbles, build signs, warnings, the truck
 * cargo tag, tutorial pointer and floating "+N" texts. DOM keeps text crisp on
 * every screen density and is cheap for a handful of elements.
 */
export class Overlay {
  private layer = h('div', 'overlay');
  private bubbles = new Map<string, Bubble>();
  private floatPool: HTMLElement[] = [];
  private truckTag = h('div', 'truck-tag');
  private shipTag = h('div', 'truck-tag ship-cargo');
  private pointer = h('div', 'tut-pointer', '<span></span>');
  private autoAgg = new Map<string, { product: string; amount: number; t: number }>();
  onSelect?: (id: string) => void;
  onAction?: (id: string, kind: string) => void;

  constructor(root: HTMLElement, private game: Game, private scene: GameScene) {
    root.appendChild(this.layer);
    this.layer.appendChild(this.truckTag);
    this.layer.appendChild(this.shipTag);
    this.layer.appendChild(this.pointer);
    for (const def of BUILDINGS) {
      const el = h('button', 'bubble');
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
    game.bus.on('sold', ({ revenue }) => this.float(this.scene.anchor('market').setY(7), `+${fmt(revenue)}`, 'coin', true));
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
    if (st === 'buildable') {
      const afford = s.gold >= def.buildCost;
      return { kind: 'build', html: `${icon('hammer')}<span>${def.name}</span><em>${icon('coin', 'ic sm')}${fmt(def.buildCost)}</em>`, cls: `sign${afford ? ' afford' : ''}` };
    }
    if (st === 'locked') {
      if (def.stageRequired > s.stage + 1) return { kind: '', html: '', cls: '' };
      const need = s.stage < def.stageRequired ? `Aşama ${def.stageRequired}` : `Önce ${BUILDING_MAP[def.requires.find((r) => !s.buildings[r].built) ?? def.requires[0]].name}`;
      return { kind: 'locked', html: `${icon('lock')}<span>${def.name}</span><em>${need}</em>`, cls: 'sign locked' };
    }
    if (st === 'ready') {
      const p = Object.keys(b.pending)[0];
      return { kind: 'ready', html: `${icon(PRODUCT_MAP[p].icon)}<b>+${fmt(b.pending[p])}</b>`, cls: 'collect' };
    }
    if (st === 'full') return { kind: 'full', html: icon('warn'), cls: 'chip warn' };
    if (st === 'noInput' && def.recipe && def.recipe.inputs.length) {
      // show the input that is actually missing (recipes may have several)
      const miss = def.recipe.inputs.find((i) => s.inventory[i.product] < i.amount) ?? def.recipe.inputs[0];
      return { kind: 'noInput', html: `${icon(PRODUCT_MAP[miss.product].icon)}${icon('pause', 'ic sm badge')}`, cls: 'chip idle' };
    }
    if (def.kind === 'logistics' && !b.worker && s.truck.phase === 'idle') {
      const n = Object.keys(s.inventory).reduce((a, p) => a + sellableAmount(s, p), 0);
      if (n > 0) return { kind: 'ship', html: `${icon('truck')}<b>Gönder</b>`, cls: 'collect ship' };
    }
    if (def.kind === 'port' && !b.worker && s.ship.phase === 'idle') {
      const n = Object.keys(s.inventory).reduce((a, p) => a + exportableAmount(s, p), 0);
      if (n > 0) return { kind: 'export', html: `${icon('ship')}<b>Gönder</b>`, cls: 'collect ship' };
    }
    if (def.kind === 'port' && !s.contracts.active && s.contracts.offers.length > 0) {
      return { kind: 'contract', html: `${icon('contract')}<b>Teklif</b>`, cls: 'collect offer' };
    }
    return { kind: '', html: '', cls: '' };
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
      const cls = `bubble show ${c.cls}`;
      if (b.el.className !== cls) b.el.className = cls;
      setHTML(b.el, c.html);
      b.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
    // automated collections: aggregated floating numbers
    for (const [id, a] of this.autoAgg) {
      a.t += dt;
      if (a.t > 1.4) {
        this.float(this.scene.anchor(id), `+${fmt(a.amount)}`, PRODUCT_MAP[a.product].icon);
        this.autoAgg.delete(id);
      }
    }
    // truck cargo tag
    const tp = this.scene.truckWorldPos();
    if (tp && s.truck.phase === 'out' && s.truck.cargoValue > 0) {
      const p = this.scene.project(tp);
      toggle(this.truckTag, 'show', p.visible);
      setHTML(this.truckTag, `${icon('coin', 'ic sm')}${fmt(s.truck.cargoValue)}`);
      this.truckTag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    } else toggle(this.truckTag, 'show', false);
    // ship cargo tag: destination flag + locked value while sailing out
    const sp = this.scene.shipWorldPos();
    if (sp && s.ship.phase === 'out' && s.ship.cargoValue > 0) {
      const p = this.scene.project(sp);
      toggle(this.shipTag, 'show', p.visible);
      const c = COUNTRY_MAP[s.ship.country];
      setHTML(this.shipTag, `${s.ship.contract ? icon('contract', 'ic sm') : ''}${c ? flagHtml(c) : ''}${icon('coin', 'ic sm')}${fmt(s.ship.cargoValue)}`);
      this.shipTag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    } else toggle(this.shipTag, 'show', false);
    // tutorial pointer for the first story quests
    const q = currentMainQuest(s);
    const showPtr = q && s.quests.mainIndex < 4 && q.focus && !this.scene.selected;
    if (showPtr) {
      const p = this.scene.project(this.scene.anchor(q.focus!).setY(this.scene.anchor(q.focus!).y + 3.2));
      toggle(this.pointer, 'show', p.visible);
      this.pointer.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    } else toggle(this.pointer, 'show', false);
  }
}
