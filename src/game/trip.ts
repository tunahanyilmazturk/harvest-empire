import { BUILDING_MAP, CUSTOMERS, PRODUCT_MAP, TRUCK_TRIP } from '../data';
import { fmt } from '../core/format';
import type { DockId } from '../data';
import { legTime, loadSeconds, vehicleCapacity } from './economy';
import type { GameState, VehicleState } from './state';

/**
 * Where a truck is on its v0.20 trip, for the UI: a label, the seconds left in
 * this step, the share of the whole trip done, and how far along the road
 * strip (garage → docks → destination) the truck icon should sit.
 */
export interface TripStatus {
  label: string;
  left: number;
  progress: number;
  /** 0 at the garage, 1 at the destination; on the way home it runs back to 0. */
  road: number;
  /** Positions (0..1) of the docks on the road strip. */
  stopsAt: { dock: DockId; at: number }[];
  back: boolean;
}

export const DOCK_LABEL: Record<DockId, { name: string; to: string }> = {
  silo: { name: 'Ambar', to: "Ambar'a" },
  warehouse: { name: 'Depo', to: "Depo'ya" },
};

const total = (c: Record<string, number>) => { let n = 0; for (const p in c) n += c[p]; return n; };

export function tripStatus(state: GameState, v: VehicleState): TripStatus {
  const T = TRUCK_TRIP;
  if (v.phase === 'idle') return { label: 'Garajda', left: 0, progress: 0, road: 0, stopsAt: [], back: false };
  // expected timetable: one entry per step, in order
  const steps: { key: string; dur: number }[] = [];
  let at: 'depot' | DockId = 'depot';
  v.stops.forEach((d, i) => {
    steps.push({ key: `to${i}`, dur: legTime(state, v, at, d) });
    steps.push({ key: `dock${i}`, dur: T.dockIn + loadSeconds(state, d) / v.stops.length + T.dockOut });
    at = d;
  });
  const outDur = legTime(state, v, at, 'dest');
  steps.push({ key: 'out', dur: outDur }, { key: 'unload', dur: T.unloadSeconds }, { key: 'back', dur: legTime(state, v, 'depot', 'home') });
  const cur = v.phase === 'toDock' ? `to${v.stop}` : v.phase === 'queue' || v.phase === 'loading' ? `dock${v.stop}` : v.phase === 'out' ? 'out' : v.phase === 'unloading' ? 'unload' : 'back';
  const idx = Math.max(0, steps.findIndex((x) => x.key === cur));
  const inStep = v.phase === 'loading' ? (v.sub === 0 ? v.t : v.sub === 1 ? T.dockIn + v.t : steps[idx].dur - T.dockOut + v.t) : v.phase === 'queue' ? 0 : v.t;
  const done = steps.slice(0, idx).reduce((a, x) => a + x.dur, 0) + Math.min(inStep, steps[idx].dur);
  const all = steps.reduce((a, x) => a + x.dur, 0);
  const outbound = all - steps[steps.length - 1].dur - T.unloadSeconds;
  let acc = 0;
  const stopsAt: TripStatus['stopsAt'] = [];
  for (const x of steps) {
    if (x.key.startsWith('dock')) stopsAt.push({ dock: v.stops[Number(x.key.slice(4))], at: acc / outbound });
    acc += x.dur;
  }
  const back = v.phase === 'back';
  const road = back ? Math.max(0, 1 - v.t / Math.max(1e-6, steps[steps.length - 1].dur)) : Math.min(1, done / outbound);
  const dock = v.stops[v.stop];
  const cap = vehicleCapacity(state, v);
  let label: string;
  switch (v.phase) {
    case 'toDock': label = `${DOCK_LABEL[dock].to} gidiyor`; break;
    case 'queue': label = `${DOCK_LABEL[dock].name} rampası dolu, sırada`; break;
    case 'loading': label = v.sub === 0 ? 'Rampaya yanaşıyor' : v.sub === 1 ? `Yükleniyor ${Math.floor(total(v.cargo))}/${v.job ? v.job.amount : cap}` : 'Rampadan çıkıyor'; break;
    case 'out': label = v.job ? `${CUSTOMERS.find((c) => c.id === v.job!.customer)?.name ?? 'Müşteri'} yolunda` : v.route === 'city' ? 'Şehre gidiyor' : 'Pazara gidiyor'; break;
    case 'unloading': label = 'Boşaltıyor'; break;
    default: label = 'Garaja dönüyor';
  }
  return { label, left: Math.max(0, steps[idx].dur - inStep), progress: Math.min(1, done / all), road, stopsAt, back };
}

/** What a processing building's cart is doing (v0.21), for the building panel. */
export function cartStatus(state: GameState, id: string): string {
  const b = state.buildings[id];
  const c = b.cart;
  const name = c.src ? BUILDING_MAP[c.src].name : '';
  let n = 0, prod = '';
  for (const p in c.cargo) { n += c.cargo[p]; if (c.cargo[p] > 0) prod = PRODUCT_MAP[p].name.toLocaleLowerCase('tr'); }
  switch (c.phase) {
    case 'out': return `Yolda → ${name}`;
    case 'load': return `${name} · yükleniyor`;
    case 'back': return n > 0 ? `Dönüyor · ${fmt(n)} ${prod}` : 'Boş dönüyor (stok yok)';
    case 'unload': return 'Boşaltıyor';
    default: {
      if (c.t > 0) return 'Stok bekliyor';
      const inputs = BUILDING_MAP[id].recipe?.inputs ?? [];
      const empty = inputs.some((i) => (b.input[i.product] ?? 0) < i.amount && (state.inventory[i.product] ?? 0) < 1);
      return empty ? 'Stok bekliyor' : 'Bekliyor · yığın dolu';
    }
  }
}
