/** Minimal DOM helpers – keeps UI code declarative without a framework. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
}

export function q<T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string): T {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`UI element not found: ${sel}`);
  return el as T;
}

/** Sets text only when it changed (avoids layout thrash in per-frame updates). */
export function setText(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

/** Keys of the "Nasıl çalışır?" explanations the player has opened (kept across re-renders). */
const helpOpen = new Set<string>();
export function toggleHowto(key: string): void { if (!helpOpen.delete(key)) helpOpen.add(key); }
/**
 * A one-line hint with the longer explanation behind a "Nasıl çalışır?" link,
 * so windows open on their content instead of a paragraph. Toggled with the
 * `howto` tap action (handled by the window).
 */
export function howto(key: string, lead: string, more: string): string {
  const open = helpOpen.has(key);
  return `<div class="howto${open ? ' open' : ''}"><p class="hint">${lead} <button class="link howto-btn" data-act="howto" data-arg="${key}" aria-expanded="${open}">${open ? 'Gizle' : 'Nasıl çalışır?'}</button></p>${open ? `<p class="hint howto-more">${more}</p>` : ''}</div>`;
}

export function setHTML(el: Element, html: string) {
  if ((el as any)._html !== html) {
    el.innerHTML = html;
    (el as any)._html = html;
  }
}

/**
 * Positions a world-anchored label so its bottom-centre sits on (x, y).
 *
 * The position stays fractional: the 3D scene glides by fractions of a pixel
 * while the camera eases out, and a label rounded to whole pixels would stand
 * still for several frames and then jump (it looked frozen and wobbly). The
 * labels are their own compositor layers (`will-change: transform` in CSS), so
 * the browser moves the already-drawn bitmap instead of re-drawing the text,
 * which is what made fractional positions shimmer. The size is measured only
 * when the label's content or class changes.
 */
export function placeAt(el: HTMLElement, x: number, y: number) {
  const e = el as any;
  const key = el.className + '|' + (e._html ?? '');
  if (e._pk !== key || !e._pw) { e._pw = el.offsetWidth; e._ph = el.offsetHeight; e._pk = key; }
  el.style.transform = `translate3d(${(x - e._pw / 2).toFixed(2)}px, ${(y - e._ph).toFixed(2)}px, 0)`;
  e._pos = { x, y };
}

export function toggle(el: Element, cls: string, on: boolean) {
  if (el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Tap-action delegation. Resolves the `[data-act]` element under the finger on
 * pointerup, so taps still register if a live-updating list re-rendered the
 * button between pointerdown and pointerup. Scroll gestures are ignored.
 */
export function onTapAction(root: HTMLElement, handler: (act: string, arg: string | undefined, el: HTMLElement) => void) {
  let sx = 0, sy = 0, down = false;
  root.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; down = true; });
  root.addEventListener('pointerup', (e) => {
    if (!down) return;
    down = false;
    if (Math.abs(e.clientX - sx) + Math.abs(e.clientY - sy) > 12) return;
    const target = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const btn = target?.closest<HTMLElement>('[data-act]');
    if (!btn || !root.contains(btn) || btn.hasAttribute('disabled')) return;
    handler(btn.dataset.act!, btn.dataset.arg, btn);
  });
  // keyboard activation (Enter/Space on focused buttons)
  root.addEventListener('click', (e) => {
    if ((e as MouseEvent).detail !== 0) return; // pointer clicks handled above
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    if (!btn || btn.hasAttribute('disabled')) return;
    handler(btn.dataset.act!, btn.dataset.arg, btn);
  });
}

/** Breaks a line of speech into lines of at most `max` characters (the label painter draws one line per text). */
export function wrapLines(text: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/)) {
    if (cur && cur.length + 1 + w.length > max) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}
