import type { QuestDef } from '../data';
import { fmt } from '../core/format';
import { escapeHtml, h } from './dom';
import { icon } from './icons';

/** Card that celebrates a finished story quest and introduces the next one with Bekir Amca's line. */
export class QuestPop {
  private el = h('div', 'quest-pop');
  private timer = 0;

  constructor(root: HTMLElement) {
    root.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.hide(); });
  }

  show(done: QuestDef, next?: QuestDef) {
    const r = done.reward;
    const reward = `${r.gold ? `<span class="price">${icon('coin', 'ic sm')}+${fmt(r.gold)}</span>` : ''}${r.gems ? `<span class="price gem">${icon('gem', 'ic sm')}+${r.gems}</span>` : ''}`;
    this.el.innerHTML = `
      <div class="qp-head">${icon('check', 'ic')}<div><small>Görev tamamlandı</small><b>${escapeHtml(done.title)}</b></div><div class="qp-reward">${reward}</div></div>
      ${next ? `<div class="qp-next"><div class="coach-face">${icon('worker')}</div><div><small>Sıradaki</small><b>${escapeHtml(next.title)}</b>${next.story ? `<p>${escapeHtml(next.story)}</p>` : ''}</div></div>` : ''}`;
    this.el.classList.remove('in'); void this.el.offsetWidth; this.el.classList.add('in');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), next?.story ? 5200 : 3200);
  }

  hide() { this.el.classList.remove('in'); }
}
