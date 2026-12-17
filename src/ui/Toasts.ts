import { h } from './dom';
import { icon } from './icons';

export class Toasts {
  private el = h('div', 'toasts');
  constructor(root: HTMLElement) { root.appendChild(this.el); }

  show(text: string, kind: 'info' | 'good' | 'warn' = 'info', ic?: string) {
    while (this.el.children.length >= 3) this.el.firstElementChild?.remove();
    const t = h('div', `toast toast-${kind}`, `${icon(ic ?? (kind === 'warn' ? 'warn' : kind === 'good' ? 'star' : 'scroll'))}<span class="toast-text"></span>`);
    t.querySelector('.toast-text')!.textContent = text;
    this.el.appendChild(t);
    requestAnimationFrame(() => t.classList.add('in'));
    setTimeout(() => { t.classList.remove('in'); t.classList.add('out'); setTimeout(() => t.remove(), 350); }, kind === 'warn' ? 3200 : 2600);
  }
}
