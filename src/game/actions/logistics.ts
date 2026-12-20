import { CONFIG, CUSTOMERS, PRODUCT_MAP, ROUTES, VEHICLE_CLASSES, YARD_UPGRADES } from '../../data';
import { nextYardUpgrade } from '../systems/yard';
import type { RouteId } from '../../data';
import { nextFleetSlot, vehicleCapacity } from '../economy';
import { makeDelivery, questReached } from '../progression';
import { railableAmount } from '../economy';
import { addStat, canServeDelivery, dispatchTrain as simDispatchTrain, dispatchTruck as simDispatchTruck, dispatchVehicle as simDispatchVehicle, startDelivery } from '../simulation';
import { createVehicle, type VehicleState } from '../state';
import { OK, fail, type ActionResult, type GameHost } from './host';

/**
 * Logistics actions (v0.14): the truck fleet, vehicle classes, routes,
 * customer deliveries and the freight train.
 */

/** Expires old customer requests and posts new ones (online only, after the early quests). */
export function deliveryBoard(g: GameHost, now: number): void {
  const s = g.state, L = CONFIG.logistics, d = s.deliveries;
  const later = () => now + (L.deliveryEverySeconds[0] + Math.random() * (L.deliveryEverySeconds[1] - L.deliveryEverySeconds[0])) * 1000;
  const gone = d.list.filter((x) => x.expiresAt <= now);
  if (gone.length) {
    d.list = d.list.filter((x) => x.expiresAt > now);
    for (const x of gone) g.bus.emit('deliveryMissed', { customer: x.customer });
  }
  if (!questReached(s, L.deliveryFromQuest)) return;
  if (!d.nextAt || d.nextAt > now + L.deliveryEverySeconds[1] * 1000) { d.nextAt = later(); return; }
  if (d.list.length >= L.deliverySlots || now < d.nextAt) return;
  const req = makeDelivery(s, now);
  d.nextAt = later();
  if (req) {
    d.list.push(req);
    g.bus.emit('deliveryRequest', { id: req.id, customer: req.customer, product: req.product });
  }
}


export function dispatchTruck(g: GameHost): ActionResult {
  if (!g.state.fleet.some((v) => v.phase === 'idle')) return fail(g.state.fleet.length > 1 ? 'Tüm kamyonlar yolda' : 'Kamyon yolda');
  if (!simDispatchTruck(g.ctx())) return fail('Satılacak ürün yok. Envanterden satış seçimlerini kontrol et.');
  return OK;
}

export function vehicle(g: GameHost, id: number): VehicleState | undefined {
  return g.state.fleet.find((v) => v.id === id);
}

/** Sends one specific truck on its route. */
export function dispatchVehicle(g: GameHost, id: number): ActionResult {
  const v = vehicle(g, id);
  if (!v) return fail('Kamyon bulunamadı');
  if (v.phase !== 'idle') return fail('Kamyon yolda');
  if (!simDispatchVehicle(g.ctx(), v)) return fail('Satılacak ürün yok. Envanterden satış seçimlerini kontrol et.');
  return OK;
}

/** Buys the next truck of the fleet (a pickup with its own driver). */
export function buyVehicle(g: GameHost): ActionResult {
  const s = g.state;
  const slot = nextFleetSlot(s);
  if (!slot) return fail('Filo tam');
  if (s.buildings.truck_depot.level < slot.depotLevel) return fail(`Nakliye seviye ${slot.depotLevel} gerekli`);
  if (s.gold < slot.cost) return fail('Yeterli altın yok');
  s.gold -= slot.cost;
  const id = Math.max(0, ...s.fleet.map((v) => v.id)) + 1;
  s.fleet.push(createVehicle(id));
  addStat(s, 'vehiclesBought', 1);
  g.bus.emit('vehicleBought', { id });
  return OK;
}

/** Cost of the next class for this truck, or undefined at the top class. */
export function vehicleUpgradeCost(g: GameHost, id: number): number | undefined {
  const v = vehicle(g, id);
  return v ? VEHICLE_CLASSES[v.cls + 1]?.cost : undefined;
}

/** Upgrades a truck to the next class: pikap → kamyonet → tır → soğutmalı tır. */
export function upgradeVehicle(g: GameHost, id: number): ActionResult {
  const s = g.state;
  const v = vehicle(g, id);
  if (!v) return fail('Kamyon bulunamadı');
  const next = VEHICLE_CLASSES[v.cls + 1];
  if (!next) return fail('En üst sınıf');
  if (v.phase !== 'idle') return fail('Kamyon garaja dönünce yükseltilebilir');
  if (s.stage < next.stageRequired) return fail(`Aşama ${next.stageRequired} gerekli`);
  if (s.gold < next.cost) return fail('Yeterli altın yok');
  s.gold -= next.cost;
  v.cls += 1;
  addStat(s, 'vehicleUpgrades', 1);
  g.bus.emit('vehicleUpgraded', { id, cls: v.cls });
  return OK;
}

/** Chooses where a truck sells: the town market or the city wholesale market. */
export function setRoute(g: GameHost, id: number, route: RouteId): ActionResult {
  const v = vehicle(g, id);
  if (!v) return fail('Kamyon bulunamadı');
  const r = ROUTES[route];
  if (!r) return fail('Bilinmeyen rota');
  if (g.state.stage < r.stageRequired) return fail(`Aşama ${r.stageRequired} gerekli`);
  v.route = route;
  return OK;
}

/** Smallest idle truck that can carry this delivery right now. */
export function deliveryVehicle(g: GameHost, reqId: string): VehicleState | undefined {
  const s = g.state;
  const d = s.deliveries.list.find((x) => x.id === reqId);
  if (!d) return undefined;
  return s.fleet
    .filter((v) => canServeDelivery(s, v, d))
    .sort((a, b) => vehicleCapacity(s, a) - vehicleCapacity(s, b))[0];
}

/** Sends a truck with a customer's order. Pays (more than the market) when it arrives. */
export function sendDelivery(g: GameHost, reqId: string): ActionResult {
  const s = g.state;
  const d = s.deliveries.list.find((x) => x.id === reqId);
  if (!d) return fail('İstek artık geçerli değil');
  if ((s.inventory[d.product] ?? 0) < d.amount) return fail(`Yeterli ${PRODUCT_MAP[d.product].name.toLocaleLowerCase('tr')} yok`);
  if (!s.fleet.some((v) => vehicleCapacity(s, v) >= d.amount)) return fail('Bu yük için daha büyük bir kamyon gerekli');
  const v = deliveryVehicle(g, reqId);
  if (!v) return fail('Boşta uygun kamyon yok');
  startDelivery(g.ctx(), v, reqId);
  return OK;
}

/** Turns down a customer's request; a new one comes sooner. */
export function declineDelivery(g: GameHost, reqId: string): ActionResult {
  const d = g.state.deliveries;
  if (!d.list.some((x) => x.id === reqId)) return fail('İstek artık geçerli değil');
  d.list = d.list.filter((x) => x.id !== reqId);
  d.nextAt = Math.min(d.nextAt, g.now() + CONFIG.logistics.deliveryEverySeconds[0] * 1000);
  return OK;
}

export function customerName(_g: GameHost, id: string): string {
  return CUSTOMERS.find((c) => c.id === id)?.name ?? id;
}

export function dispatchTrain(g: GameHost): ActionResult {
  const s = g.state;
  if (!s.buildings.rail_station?.built) return fail('İstasyon inşa edilmemiş');
  if (s.train.phase === 'loading') return fail('Vagonlar yükleniyor');
  if (s.train.phase !== 'idle') return fail('Tren seferde');
  if (!simDispatchTrain(g.ctx())) {
    const coming = s.train.feeders.some((f) => f.phase !== 'idle') || Object.keys(s.inventory).some((p) => railableAmount(s, p) >= 1);
    return fail(coming ? 'Peron boş: kamyonetler malı Ambar ve Depo\'dan perona taşıyor.' : 'Trene yüklenecek ürün yok. Depo menüsünden ürünleri "Tren" olarak işaretle.');
  }
  return OK;
}

/** Yard truck upgrades (v0.29): a faster engine or a bigger bed for all yard trucks of the station or the port. */
export function buyYardUpgrade(g: GameHost, id: string, kind: string): ActionResult {
  const s = g.state;
  if (id !== 'rail_station' && id !== 'port') return fail('Bu binanın kamyoneti yok');
  if (kind !== 'speed' && kind !== 'cap') return fail('Bilinmeyen geliştirme');
  if (!s.buildings[id].built) return fail('Önce binayı inşa et');
  const next = nextYardUpgrade(s, id, kind);
  if (!next) return fail('En üst kademe');
  if (s.gold < next.cost) return fail('Yeterli altın yok');
  s.gold -= next.cost;
  s.buildings[id].cartUp[kind] = next.tier;
  addStat(s, 'yardUpgrades', 1);
  g.bus.emit('yardUpgraded', { building: id, kind, tier: next.tier, name: YARD_UPGRADES[kind].tiers[next.tier] });
  return OK;
}
