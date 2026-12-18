import { h } from './dom';
import { icon } from './icons';

interface Live { el: HTMLElement; timer: number; data: Record<string, number> }

/**
 * Short notifications. Toasts that share a `key` merge into one card instead of
 * stacking (e.g. several level-ups in a row read "Seviye 107! +9 elmas").
 */
export class Toasts {
  private el = h('div', 'toasts');
  private live = new Map<string, Live>();
  constructor(root: HTMLElement) { root.appendChild(this.el); }

  show(text: string, kind: 'info' | 'good' | 'warn' = 'info', ic?: string, key?: string) {
    const existing = key ? this.live.get(key) : undefined;
    if (existing) {
      existing.el.querySelector('.toast-text')!.textContent = text;
      existing.el.classList.remove('bump'); void existing.el.offsetWidth; existing.el.classList.add('bump');
      clearTimeout(existing.timer);
      existing.timer = this.schedule(existing.el, kind, key);
      this.el.appendChild(existing.el); // newest stays last
      return;
    }
    while (this.el.children.length >= 3) { const first = this.el.firstElementChild as HTMLElement; this.drop(first); first.remove(); }
    const t = h('div', `toast toast-${kind}`, `${icon(ic ?? (kind === 'warn' ? 'warn' : kind === 'good' ? 'star' : 'scroll'))}<span class="toast-text"></span>`);
    t.setAttribute('role', 'status');
    t.querySelector('.toast-text')!.textContent = text;
    this.el.appendChild(t);
    requestAnimationFrame(() => t.classList.add('in'));
    const timer = this.schedule(t, kind, key);
    if (key) this.live.set(key, { el: t, timer, data: {} });
  }

  /** Accumulating data for merged toasts (read/modify before calling show with the same key). */
  data(key: string): Record<string, number> { return this.live.get(key)?.data ?? {}; }
  setData(key: string, d: Record<string, number>) { const l = this.live.get(key); if (l) l.data = d; }

  private drop(el: HTMLElement) { for (const [k, l] of this.live) if (l.el === el) { clearTimeout(l.timer); this.live.delete(k); } }

  private schedule(t: HTMLElement, kind: string, key?: string) {
    return window.setTimeout(() => {
      if (key) this.live.delete(key);
      t.classList.remove('in'); t.classList.add('out');
      setTimeout(() => t.remove(), 350);
    }, kind === 'warn' ? 3200 : 2600);
  }
}
