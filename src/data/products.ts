import type { ProductDef } from './types';

export const PRODUCTS: ProductDef[] = [
  { id: 'wheat', name: 'Buğday', category: 'raw', basePrice: 1, xp: 0.2, color: '#F2C14E', icon: 'wheat', defaultSell: 'surplus' },
  { id: 'flour', name: 'Un', category: 'goods', basePrice: 3.6, xp: 0.5, color: '#F4EEE1', icon: 'flour', defaultSell: 'surplus' },
  { id: 'bread', name: 'Ekmek', category: 'goods', basePrice: 17, xp: 2, color: '#C9813A', icon: 'bread', defaultSell: 'all' },
  { id: 'milk', name: 'Süt', category: 'raw', basePrice: 60, xp: 4, color: '#FFFFFF', icon: 'milk', defaultSell: 'surplus' },
  { id: 'cheese', name: 'Peynir', category: 'goods', basePrice: 420, xp: 20, color: '#FFC93C', icon: 'cheese', defaultSell: 'all' },
  { id: 'apple', name: 'Elma', category: 'raw', basePrice: 2600, xp: 60, color: '#E63B2E', icon: 'apple', defaultSell: 'surplus' },
  { id: 'juice', name: 'Meyve Suyu', category: 'goods', basePrice: 15000, xp: 250, color: '#FF9F1C', icon: 'juice', defaultSell: 'all' },
];

export const PRODUCT_MAP: Record<string, ProductDef> = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
