import { CONFIG } from '../data';

/** Names Bekir Amca suggests; all fit the limit. */
export const FARM_NAMES = [
  'Çınaraltı Çiftliği', 'Gelincik Çiftliği', 'Söğütlü Çiftlik', 'Kırlangıç Çiftliği', 'Güneşli Tepe', 'Papatya Çiftliği',
  'Ihlamur Çiftliği', 'Meşeli Çiftlik', 'Dede Ocağı', 'Gümüşdere Çiftliği', 'Sarı Başak Çiftliği', 'Yeşil Avlu', 'Turna Çiftliği', 'Üç Kavak Çiftliği',
];

/** Another suggestion than the one shown. */
export function suggestFarmName(current: string, rand: () => number = Math.random): string {
  const pool = FARM_NAMES.filter((n) => n !== current);
  return pool[Math.floor(rand() * pool.length)];
}

/**
 * A name fit for every place that shows it: one line, limited length, and none of the
 * characters HTML gives a meaning to, so an imported save cannot smuggle markup in.
 */
export function cleanFarmName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const line = raw.normalize('NFC').replace(/\s+/g, ' ').replace(/[<>&"`\p{C}]/gu, '').trim();
  return [...line].slice(0, CONFIG.farmNameMax).join('').trim();
}
