import { HOME_REGION, REGIONS, REGION_MAP } from '../data';
import type { Game } from '../game/Game';
import { fmt } from '../core/format';
import { h, setHTML } from './dom';
import { icon } from './icons';
import { landState } from './regions';

const LANDS = REGIONS.filter((r) => r.id !== HOME_REGION);

/**
 * Looking round a land before buying it (v0.60): its clouds part while the
 * camera is there. A bar names it, steps to the next land and leads home.
 */
export class Visit {
  private el = h('div', 'visit-bar');
  private at: string | null = null;

  constructor(private root: HTMLElement, private game: Game, private go: (id: string | null) => void) {
    root.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-visit]');
      if (!b || !this.at) return;
      const step = b.dataset.visit;
      if (step === 'home') { this.end(); return; }
      if (step === 'buy') { const id = this.at; if (this.game.buyRegion(id).ok) this.close(); return; }
      const i = LANDS.findIndex((r) => r.id === this.at);
      this.start(LANDS[(i + (step === 'next' ? 1 : LANDS.length - 1)) % LANDS.length].id);
    });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.at) this.end(); });
  }

  get active(): boolean { return this.at !== null; }

  start(id: string) {
    this.at = id;
    this.root.classList.add('visiting');
    this.update();
    this.go(id);
  }

  /** Back to the farm. */
  end() { this.close(); this.go(null); }

  /** Puts the bar away; the camera stays where it is. */
  close() { this.at = null; this.root.classList.remove('visiting'); }

  update() {
    if (!this.at) return;
    const r = REGION_MAP[this.at], st = landState(this.game, r), s = this.game.state;
    const sub = st === 'owned' ? 'Senin toprağın' : s.stage < r.stageRequired ? `Aşama ${r.stageRequired} olunca satın alabilirsin`
      : st === 'locked' ? `Önce ${REGION_MAP[r.requires!.find((n) => !this.game.regionOwned(n))!].name} gerekli` : `Satılık: ${fmt(r.cost)} altın`;
    setHTML(this.el, `<button class="btn btn-blue" data-visit="prev" aria-label="Önceki toprak"><span class="turn">${icon('up')}</span></button>
      <div><b>${r.name}</b><small>${sub}</small></div>
      <button class="btn btn-blue" data-visit="next" aria-label="Sonraki toprak"><span class="turn r">${icon('up')}</span></button>
      ${st === 'open' && s.gold >= r.cost ? `<button class="btn btn-gold" data-visit="buy">Satın al</button>` : ''}
      <button class="btn btn-green" data-visit="home">${icon('home')}Çiftliğe dön</button>`);
  }
}
