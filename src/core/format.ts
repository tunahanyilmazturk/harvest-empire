const SUFFIXES = ['', 'B', 'Mn', 'Mr', 'Tn', 'Kd', 'Kn', 'Sk', 'Sp', 'Ok', 'No', 'Dc'];

/**
 * Compact idle-game number formatting (Turkish short scale):
 * 1.2B (bin), 3.4Mn (milyon), 5.6Mr (milyar), Tn (trilyon)...
 * Beyond the table, falls back to letter pairs aa, ab, ...
 */
export function fmt(n: number, decimals = 1): string {
  if (!isFinite(n)) return '∞';
  const neg = n < 0;
  n = Math.abs(n);
  if (n < 1000) {
    const s = n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
    return (neg ? '-' : '') + s;
  }
  const tier = Math.floor(Math.log10(n) / 3);
  let suffix: string;
  if (tier < SUFFIXES.length) suffix = SUFFIXES[tier];
  else {
    const i = tier - SUFFIXES.length;
    suffix = String.fromCharCode(97 + Math.floor(i / 26) % 26) + String.fromCharCode(97 + (i % 26));
  }
  const scaled = n / Math.pow(1000, tier);
  const d = scaled >= 100 ? 0 : decimals;
  return (neg ? '-' : '') + scaled.toFixed(d).replace(/\.0+$/, '') + suffix;
}

export function fmtTime(seconds: number): string {
  seconds = Math.max(0, Math.floor(seconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}sa ${m}dk`;
  if (m > 0) return `${m}dk ${s}sn`;
  return `${s}sn`;
}

export function fmtRate(perSecond: number): string {
  if (perSecond > 0 && perSecond < 1) return `${fmt(perSecond * 60)}/dk`;
  return `${fmt(perSecond)}/sn`;
}

export function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

export function localDayKey(ms: number = Date.now()): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Deterministic small hash, used for save checksums. */
export function hashString(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
