/**
 * Rasterises a laid-out DOM label into a bitmap, so world labels can be drawn
 * on one canvas instead of being moved as DOM boxes.
 *
 * Why: moving many small DOM boxes by fractions of a pixel every frame makes
 * some browsers re-draw or re-snap their text and borders, which reads as
 * jitter while the camera moves. A bitmap drawn on a canvas at a fractional
 * position is only resampled, so it glides with the 3D scene.
 *
 * The DOM stays the source of layout and style: the painter reads computed
 * styles and the boxes of the label's elements and text, then draws
 * backgrounds, borders (with radius), the box shadow, SVG icons and text. It
 * supports what the overlay labels use (no transforms inside, no clip-path).
 */

export interface LabelBitmap {
  canvas: HTMLCanvasElement;
  /** CSS size of the label's own box. */
  w: number;
  h: number;
  /** Padding (CSS px) around the box in the bitmap, for shadow and tail. */
  pad: number;
  /** The label's own opacity. */
  alpha: number;
}

const PAD = 14;
const images = new Map<string, HTMLImageElement>();

function svgImage(svg: SVGSVGElement, color: string, w: number, h: number, onLoad: () => void): HTMLImageElement | null {
  let src = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, color);
  if (!src.includes('xmlns=')) src = src.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  // rasterise at the drawn size (x2 for sharpness) rather than the viewBox size
  src = src.replace('<svg', `<svg width="${Math.ceil(w * 2)}" height="${Math.ceil(h * 2)}"`);
  let img = images.get(src);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
    images.set(src, img);
  }
  if (img.complete && img.naturalWidth > 0) return img;
  img.addEventListener('load', onLoad, { once: true });
  return null;
}

function parseShadow(v: string): { color: string; x: number; y: number } | null {
  if (!v || v === 'none') return null;
  const color = /rgba?\([^)]*\)|#[0-9a-f]{3,8}/i.exec(v)?.[0] ?? 'rgba(0,0,0,0.3)';
  const nums = v.replace(color, '').trim().split(/\s+/).map(parseFloat).filter((n) => !isNaN(n));
  if (nums.length < 2) return null;
  return { color, x: nums[0], y: nums[1] };
}

function radius(cs: CSSStyleDeclaration, w: number, h: number): number {
  const r = cs.borderTopLeftRadius;
  const n = parseFloat(r);
  if (isNaN(n)) return 0;
  return Math.min(r.endsWith('%') ? (n / 100) * Math.min(w, h) : n, w / 2, h / 2);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (r <= 0) { ctx.rect(x, y, w, h); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const transparent = (c: string) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);

/** Paints one element's box: shadow (root only), background and border. */
function paintBox(ctx: CanvasRenderingContext2D, cs: CSSStyleDeclaration, x: number, y: number, w: number, h: number, root: boolean) {
  const r = radius(cs, w, h);
  if (root) {
    const sh = parseShadow(cs.boxShadow);
    if (sh) { ctx.fillStyle = sh.color; roundRect(ctx, x + sh.x, y + sh.y, w, h, r); ctx.fill(); }
  }
  if (!transparent(cs.backgroundColor)) { ctx.fillStyle = cs.backgroundColor; roundRect(ctx, x, y, w, h, r); ctx.fill(); }
  const bw = parseFloat(cs.borderTopWidth) || 0;
  if (bw > 0 && cs.borderTopStyle !== 'none' && !transparent(cs.borderTopColor)) {
    ctx.strokeStyle = cs.borderTopColor;
    ctx.lineWidth = bw;
    roundRect(ctx, x + bw / 2, y + bw / 2, w - bw, h - bw, Math.max(0, r - bw / 2));
    ctx.stroke();
  }
}

/** The speech-bubble tail of collect bubbles (`::after`: a bordered square turned 45°). */
function paintTail(ctx: CanvasRenderingContext2D, el: HTMLElement, w: number, h: number) {
  const a = getComputedStyle(el, '::after');
  if (!a.content || a.content === 'none' || a.position !== 'absolute') return;
  const size = parseFloat(a.width) || 0;
  if (!size) return;
  // positioned against the padding box, then turned about its centre
  const rb = parseFloat(getComputedStyle(el).borderBottomWidth) || 0;
  const bottom = parseFloat(a.bottom) || 0;
  const cx = w / 2, cy = h - rb - bottom - size / 2;
  const d = (size / 2) * Math.SQRT2;
  const diamond = () => {
    ctx.beginPath();
    ctx.moveTo(cx, cy - d); ctx.lineTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy); ctx.closePath();
  };
  ctx.fillStyle = a.backgroundColor;
  diamond();
  ctx.fill();
  const bw = parseFloat(a.borderRightWidth) || 0;
  if (bw) {
    // border-right and border-bottom of the turned square form the "V": stroke
    // the outer edges twice as wide and keep the half inside the square
    ctx.save();
    diamond();
    ctx.clip();
    ctx.strokeStyle = a.borderRightColor;
    ctx.lineWidth = bw * 2;
    ctx.beginPath();
    ctx.moveTo(cx + d, cy); ctx.lineTo(cx, cy + d); ctx.lineTo(cx - d, cy);
    ctx.stroke();
    ctx.restore();
  }
}

function font(cs: CSSStyleDeclaration): string {
  return `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
}

/**
 * Paints `el` (which must be laid out, untransformed inside, and opaque) into a
 * bitmap at `dpr`. Returns null while an icon is still decoding; `onReady`
 * fires when it is worth trying again.
 */
export function paintLabel(el: HTMLElement, dpr: number, onReady: () => void): LabelBitmap | null {
  const root = el.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return null;
  // the element may be translated; work relative to its border box
  const ox = root.left, oy = root.top;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((w + PAD * 2) * dpr);
  canvas.height = Math.ceil((h + PAD * 2) * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  ctx.translate(PAD, PAD);

  const rcs = getComputedStyle(el);
  paintBox(ctx, rcs, 0, 0, w, h, true);
  paintTail(ctx, el, w, h);

  let pending = false;
  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? '';
        if (!text.trim()) continue;
        const parent = child.parentElement!;
        const cs = getComputedStyle(parent);
        const range = document.createRange();
        range.selectNodeContents(child);
        const r = range.getBoundingClientRect();
        ctx.font = font(cs);
        ctx.fillStyle = cs.color;
        ctx.textBaseline = 'alphabetic';
        const m = ctx.measureText(text.trim());
        const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
        const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
        const baseline = r.top - oy + (r.height - (asc + desc)) / 2 + asc;
        const lead = text.length - text.trimStart().length ? ctx.measureText(' ').width : 0;
        ctx.fillText(text.trim(), r.left - ox + lead, baseline);
        continue;
      }
      if (!(child instanceof Element)) continue;
      const cs = getComputedStyle(child);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = child.getBoundingClientRect();
      const x = r.left - ox, y = r.top - oy;
      if (child instanceof SVGSVGElement) {
        const img = svgImage(child, cs.color, r.width, r.height, onReady);
        if (img) ctx.drawImage(img, x, y, r.width, r.height);
        else pending = true;
        continue;
      }
      const op = parseFloat(cs.opacity);
      ctx.save();
      if (op < 1) ctx.globalAlpha *= op;
      paintBox(ctx, cs, x, y, r.width, r.height, false);
      walk(child);
      ctx.restore();
    }
  };
  walk(el);
  if (pending) return null;
  return { canvas, w, h, pad: PAD, alpha: parseFloat(rcs.opacity) || 1 };
}
