import type { CountryDef } from './types';

/**
 * Export markets. Demand for each product rotates between these countries on a
 * fixed clock (see economy.exportDemand), so prices are deterministic and the
 * offline simulation sees exactly what the live game would have.
 */
export const COUNTRIES: CountryDef[] = [
  { id: 'de', name: 'Almanya', colors: ['#2B2B2B', '#E2231A', '#F5C400'] },
  { id: 'jp', name: 'Japonya', colors: ['#FFFFFF', '#D7263D', '#FFFFFF'] },
  { id: 'br', name: 'Brezilya', colors: ['#2E9E44', '#F7D417', '#2E9E44'] },
  { id: 'ca', name: 'Kanada', colors: ['#D52B1E', '#FFFFFF', '#D52B1E'] },
  { id: 'eg', name: 'Mısır', colors: ['#CE1126', '#FFFFFF', '#2B2B2B'] },
  { id: 'no', name: 'Norveç', colors: ['#BA0C2F', '#FFFFFF', '#00205B'] },
  { id: 'in', name: 'Hindistan', colors: ['#FF9933', '#FFFFFF', '#138808'] },
  { id: 'au', name: 'Avustralya', colors: ['#012169', '#FFFFFF', '#E4002B'] },
];

export const COUNTRY_MAP: Record<string, CountryDef> = Object.fromEntries(COUNTRIES.map((c) => [c.id, c]));
