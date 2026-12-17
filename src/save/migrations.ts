/**
 * Save migrations, keyed by the version they upgrade FROM.
 * Each step must be pure and only reshape data; defaults for brand-new fields
 * are filled afterwards by normalize().
 *
 * Example: version 1 (early prototype) stored a single `money` field and had no
 * truck cargo value. Never delete old steps – players may return after months.
 */
export const MIGRATIONS: Record<number, (data: any) => any> = {
  1: (d) => {
    if (typeof d.money === 'number' && d.gold === undefined) d.gold = d.money;
    delete d.money;
    if (d.truck && d.truck.cargoValue === undefined) d.truck.cargoValue = 0;
    return d;
  },
};
