import type { ShopItemDef } from './types';

/**
 * Premium-currency (gem) shop. Gems are earned through play only in this version.
 * Real-money purchases are intentionally NOT implemented – see platform/Monetization.ts.
 */
export const SHOP_ITEMS: ShopItemDef[] = [
  { id: 'warp_1h', name: 'Zaman Atlaması · 1 saat', description: 'Otomatik üretimin 1 saatlik kazancını anında al.', icon: 'clock', costGems: 20, effect: { type: 'timewarp', seconds: 3600 } },
  { id: 'warp_8h', name: 'Zaman Atlaması · 8 saat', description: 'Otomatik üretimin 8 saatlik kazancını anında al.', icon: 'clock', costGems: 130, effect: { type: 'timewarp', seconds: 8 * 3600 } },
  { id: 'boost_x2', name: 'Kâr Artışı ×2 · 15 dk', description: 'Tüm satışlar 15 dakika boyunca iki kat kazandırır. Üst üste alınırsa süre uzar.', icon: 'boost', costGems: 15, effect: { type: 'boost', mult: 2, seconds: 900 } },
  { id: 'offline_cap', name: 'Gece Vardiyası', description: 'Çevrimdışı kazanç süresi sınırını kalıcı olarak 2 saat uzatır.', icon: 'moon', costGems: 40, effect: { type: 'offlineCap', addSeconds: 7200, maxPurchases: 8, costGrowth: 1.6 } },
];
