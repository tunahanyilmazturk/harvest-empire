import type { ProductDef } from './types';

export const PRODUCTS: ProductDef[] = [
  { id: 'wheat', name: 'Buğday', category: 'raw', basePrice: 1, xp: 0.2, color: '#F2C14E', icon: 'wheat', defaultSell: 'surplus' },
  { id: 'flour', name: 'Un', category: 'goods', basePrice: 3.6, xp: 0.5, color: '#F4EEE1', icon: 'flour', defaultSell: 'surplus' },
  { id: 'bread', name: 'Ekmek', category: 'goods', basePrice: 17, xp: 2, color: '#C9813A', icon: 'bread', defaultSell: 'all' },
  { id: 'milk', name: 'Süt', category: 'raw', basePrice: 60, xp: 4, color: '#FFFFFF', icon: 'milk', defaultSell: 'surplus', cold: true },
  { id: 'cheese', name: 'Peynir', category: 'goods', basePrice: 420, xp: 20, color: '#FFC93C', icon: 'cheese', defaultSell: 'all', cold: true },
  { id: 'fish', name: 'Balık', category: 'raw', basePrice: 140, xp: 8, color: '#7FB3C8', icon: 'fish', defaultSell: 'surplus', cold: true },
  { id: 'smoked_fish', name: 'Tütsülenmiş Balık', category: 'goods', basePrice: 760, xp: 40, color: '#C8803A', icon: 'smokedFish', defaultSell: 'all', cold: true },
  { id: 'apple', name: 'Elma', category: 'raw', basePrice: 2600, xp: 60, color: '#E63B2E', icon: 'apple', defaultSell: 'surplus' },
  { id: 'juice', name: 'Meyve Suyu', category: 'goods', basePrice: 15000, xp: 250, color: '#FF9F1C', icon: 'juice', defaultSell: 'all' },
  { id: 'wool', name: 'Yün', category: 'raw', basePrice: 2_600, xp: 80, color: '#F3EEE2', icon: 'wool', defaultSell: 'surplus' },
  { id: 'yarn', name: 'İplik', category: 'goods', basePrice: 10_000, xp: 250, color: '#5B8FD6', icon: 'yarn', defaultSell: 'surplus' },
  { id: 'sweater', name: 'Kazak', category: 'goods', basePrice: 52_000, xp: 1_000, color: '#C8443A', icon: 'sweater', defaultSell: 'all' },
  { id: 'tomato', name: 'Domates', category: 'raw', basePrice: 90_000, xp: 300, color: '#E8412C', icon: 'tomato', defaultSell: 'surplus' },
  { id: 'beet', name: 'Şeker Pancarı', category: 'raw', basePrice: 500_000, xp: 2_000, color: '#9B2D5B', icon: 'beet', defaultSell: 'surplus' },
  { id: 'sugar', name: 'Şeker', category: 'goods', basePrice: 3_200_000, xp: 9_000, color: '#F4F1EC', icon: 'sugar', defaultSell: 'surplus' },
  { id: 'cake', name: 'Pasta', category: 'goods', basePrice: 18_000_000, xp: 40_000, color: '#F39BB5', icon: 'cake', defaultSell: 'all', cold: true },
  { id: 'honey', name: 'Bal', category: 'raw', basePrice: 60_000_000, xp: 120_000, color: '#F2A516', icon: 'honey', defaultSell: 'surplus' },
  { id: 'olive', name: 'Zeytin', category: 'raw', basePrice: 40_000_000, xp: 90_000, color: '#5E6B2A', icon: 'olive', defaultSell: 'surplus' },
  { id: 'olive_oil', name: 'Zeytinyağı', category: 'goods', basePrice: 260_000_000, xp: 450_000, color: '#B9B42E', icon: 'oliveOil', defaultSell: 'surplus' },
  { id: 'breakfast', name: 'Kahvaltı Sepeti', category: 'goods', basePrice: 1_300_000_000, xp: 2_000_000, color: '#E07A3C', icon: 'breakfast', defaultSell: 'all' },
  { id: 'canned', name: 'Konserve', category: 'goods', basePrice: 650_000, xp: 1_500, color: '#D9A441', icon: 'can', defaultSell: 'all' },
];

export const PRODUCT_MAP: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
