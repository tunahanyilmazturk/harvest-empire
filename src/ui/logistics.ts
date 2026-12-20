import { CONFIG, CUSTOMERS, DRIVERS, FLEET_SLOTS, PRODUCTS, PRODUCT_MAP, ROUTES, VEHICLE_CLASSES } from '../data';
import type { RouteId } from '../data';
import type { Game } from '../game/Game';
import type { VehicleState } from '../game/state';
import {
  nextFleetSlot, railPriceMult, railableAmount, sellPrice, trainCapacity, trainPrice, trainTripTime, vehicleCapacity, vehiclePrice, vehicleRoundTrip,
} from '../game/economy';
import { DOCK_LABEL, tripStatus } from '../game/trip';
import { buildingProducing, questReached } from '../game/progression';
import { fmt, fmtTime } from '../core/format';
import { icon } from './icons';
import { platformTotal } from '../game/systems/yard';
import { howto } from './dom';

/**
 * Nakliye Merkezi (v0.14): the truck fleet, customers' delivery requests and the
 * freight train in one window. Pure HTML builders; Modals wires the actions.
 */

const CLASS_TONE = ['pickup', 'van', 'lorry', 'reefer'];

/** Road strip garage → loading dock(s) → destination, with the truck riding on it (v0.20). */
function routeLine(g: Game, v: VehicleState): string {
  const ts = tripStatus(g.state, v);
  const dest = v.job ? CUSTOMERS.find((c) => c.id === v.job!.customer) : null;
  const docks = ts.stopsAt.map((x) => `<span class="stop mid" style="left:${(x.at * 100).toFixed(1)}%" title="${DOCK_LABEL[x.dock].name}">${icon(x.dock === 'silo' ? 'wheat' : 'crate', 'ic xs')}</span>`).join('');
  return `<div class="route-line ${v.phase}">
    <span class="stop">${icon('home', 'ic sm')}</span>
    <div class="road">${docks}<i style="left:${(ts.road * 100).toFixed(1)}%" class="${ts.back ? 'back' : ''}">${icon('truck', 'ic sm')}</i></div>
    <span class="stop">${icon(dest ? dest.icon : v.route === 'city' ? 'city' : 'market', 'ic sm')}</span>
    <small>${ts.label}${v.phase !== 'idle' && v.phase !== 'queue' && ts.left >= 1 ? ` · ${fmtTime(Math.ceil(ts.left))}` : ''}</small>
  </div>`;
}

function cargoChips(v: VehicleState): string {
  const items = Object.entries(v.cargo).filter(([, n]) => n > 0);
  if (!items.length) return '';
  return `<div class="cargo">${items.slice(0, 6).map(([p, n]) => `<span class="chipp">${icon(PRODUCT_MAP[p].icon)}${fmt(n)}</span>`).join('')}${items.length > 6 ? `<span class="chipp">+${items.length - 6}</span>` : ''}</div>`;
}

function vehicleCard(g: Game, v: VehicleState, i: number): string {
  const s = g.state, now = g.now();
  const cls = VEHICLE_CLASSES[v.cls];
  const next = VEHICLE_CLASSES[v.cls + 1];
  const cap = vehicleCapacity(s, v);
  const routes = (Object.keys(ROUTES) as RouteId[]).map((r) => {
    const locked = s.stage < ROUTES[r].stageRequired;
    return `<button data-act="route" data-arg="${v.id}:${r}" class="${v.route === r ? 'on' : ''}" ${locked ? 'disabled' : ''} title="${ROUTES[r].description}">${icon(r === 'city' ? 'city' : 'market', 'ic xs')}${ROUTES[r].name}${locked ? ` · A${ROUTES[r].stageRequired}` : ''}</button>`;
  }).join('');
  const status = v.job ? `${icon('gift', 'ic xs')}${g.customerName(v.job.customer)} için ${fmt(v.job.amount)} ${PRODUCT_MAP[v.job.product].name.toLocaleLowerCase('tr')}`
    : v.phase === 'out' || v.phase === 'unloading' ? `${icon('coin', 'ic xs')}${fmt(v.cargoValue)} değerinde yük`
      : v.phase === 'toDock' || v.phase === 'queue' || v.phase === 'loading' ? `${icon('coin', 'ic xs')}~${fmt(v.cargoValue)} değerinde yük alacak`
        : v.phase === 'back' ? 'Boş dönüyor' : 'Garajda, yük bekliyor';
  let up = '';
  if (next) {
    const locked = s.stage < next.stageRequired;
    up = `<button class="btn btn-green sm ${s.gold < next.cost ? 'poor' : ''}" data-act="vup" data-arg="${v.id}" ${locked || v.phase !== 'idle' ? 'disabled' : ''} title="${next.description}">${icon('up', 'ic sm')}${next.name}<em>${locked ? `Aşama ${next.stageRequired}` : `${icon('coin', 'ic xs')}${fmt(next.cost)}`}</em></button>`;
  } else up = '<span class="tag-max">En üst sınıf</span>';
  const cold = cls.coldMult > 1 ? `<span class="perk">${icon('snow', 'ic xs')}Soğuk zincir +%${Math.round((cls.coldMult - 1) * 100)}</span>` : '';
  const send = v.phase === 'idle' && !s.buildings.truck_depot.worker ? `<button class="btn btn-gold sm" data-act="vsend" data-arg="${v.id}">${icon('truck', 'ic sm')}Gönder</button>` : '';
  void now; void vehiclePrice;
  return `<div class="veh-card cls-${CLASS_TONE[v.cls]}">
    <div class="veh-head">
      <div class="veh-badge">${icon('truck', 'ic lg')}<b>${i + 1}</b></div>
      <div class="veh-title"><b>${cls.name}</b><small>${icon('worker', 'ic xs')}${DRIVERS[i] ?? 'Şoför'} · ${fmt(cap)} ürün · tur ~${vehicleRoundTrip(s, { ...v, job: null }).toFixed(0)}sn</small>${cold}</div>
      <div class="veh-act">${send}</div>
    </div>
    ${routeLine(g, v)}
    <div class="veh-status"><small>${status}</small>${cargoChips(v)}</div>
    <div class="veh-foot"><div class="seg sm route-seg" role="group" aria-label="Rota">${routes}</div>${up}</div>
  </div>`;
}

export function fleetHtml(g: Game): string {
  const s = g.state;
  const out = s.fleet.filter((v) => v.phase !== 'idle').length;
  const total = s.fleet.reduce((a, v) => a + vehicleCapacity(s, v), 0);
  const slot = nextFleetSlot(s);
  let buy = '';
  if (slot) {
    const lv = s.buildings.truck_depot.level;
    const ok = lv >= slot.depotLevel;
    buy = `<div class="row-card buy-veh">
      <div class="rc-ic">${icon('plus', 'ic lg')}</div>
      <div class="rc-main"><b>${s.fleet.length + 1}. kamyon</b><small>${DRIVERS[s.fleet.length]} direksiyona geçmeye hazır. Yeni kamyon pikap olarak gelir.</small>${ok ? '' : `<small>Nakliye seviye ${slot.depotLevel} gerekli (şu an ${lv})</small>`}</div>
      <div class="rc-side"><button class="btn btn-gold sm ${s.gold < slot.cost ? 'poor' : ''}" data-act="vbuy" ${ok ? '' : 'disabled'}>${icon('coin', 'ic sm')}${fmt(slot.cost)}</button></div>
    </div>`;
  } else buy = `<div class="row-card ghost">${icon('check')}<span>Filo tam: ${FLEET_SLOTS.length} kamyon</span></div>`;
  const auto = s.buildings.truck_depot.worker ? 'Şoförler mal birikince kendiliğinden yola çıkar.' : 'Şoför işe alınana kadar kamyonları elle gönder.';
  return `<div class="fleet-sum">
      <div><b>${s.fleet.length}</b><small>kamyon</small></div>
      <div><b>${out}</b><small>yolda</small></div>
      <div><b>${fmt(total)}</b><small>toplam kapasite</small></div>
      <div><b>${fmt(s.stats.deliveries ?? 0)}</b><small>teslimat</small></div>
    </div>
    ${howto('fleet', auto, "Kamyon garajdan çıkar, Ambar ve Depo rampasında yüklenir, pazara ya da şehre gidip satar. Şehrin fiyatı daha iyi ama yolu uzun. Rampa ve forklift eklemek için Ambar ya da Depo'ya dokun.")}
    ${s.fleet.map((v, i) => vehicleCard(g, v, i)).join('')}${buy}`;
}

export function deliveriesHtml(g: Game): string {
  const s = g.state, now = g.now();
  const L = CONFIG.logistics;
  if (!questReached(s, L.deliveryFromQuest)) {
    return `<div class="row-card ghost">${icon('lock')}<span>Kasaba esnafı, çiftlik biraz büyüyünce teslimat istemeye başlayacak.</span></div>`;
  }
  const cards = s.deliveries.list.map((d) => {
    const c = CUSTOMERS.find((x) => x.id === d.customer)!;
    const p = PRODUCT_MAP[d.product];
    const have = Math.floor(s.inventory[d.product] ?? 0);
    const fits = s.fleet.some((v) => vehicleCapacity(s, v) >= d.amount);
    const truck = g.deliveryVehicle(d.id);
    const market = d.amount * sellPrice(s, d.product, now);
    const why = have < d.amount ? '' : !fits ? 'Daha büyük kamyon gerekli' : !truck ? 'Boşta kamyon yok' : '';
    return `<div class="row-card delivery">
      <div class="rc-ic cust">${icon(c.icon, 'ic lg')}</div>
      <div class="rc-main"><b>${c.name}</b><small>${icon(p.icon, 'ic xs')}${fmt(d.amount)} ${p.name.toLocaleLowerCase('tr')} istiyor · ${icon('clock', 'ic xs')}${fmtTime(Math.max(0, (d.expiresAt - now) / 1000))}</small>
        <div class="bar thin"><i style="width:${Math.min(100, (have / d.amount) * 100).toFixed(1)}%"></i></div>
        <small>Elinde ${fmt(have)} · pazarda ${fmt(market)} eder${why ? ` · <span class="short">${why}</span>` : ''}</small></div>
      <div class="rc-side"><span class="reward">${icon('coin', 'ic sm')}${fmt(d.gold)}${d.gems ? ` ${icon('gem', 'ic sm')}${d.gems}` : ''}</span>
        <button class="btn btn-green sm" data-act="dsend" data-arg="${d.id}" ${have >= d.amount && truck ? '' : 'disabled'}>${icon('truck', 'ic sm')}Gönder</button>
        ${have < d.amount && buildingProducing(d.product) ? `<button class="link" data-act="goto" data-arg="${d.product}">Üretime git</button>` : `<button class="link" data-act="ddecline" data-arg="${d.id}">Reddet</button>`}</div>
    </div>`;
  }).join('');
  const onRoad = s.fleet.filter((v) => v.job).map((v) => {
    const c = CUSTOMERS.find((x) => x.id === v.job!.customer)!;
    return `<div class="row-card on-road"><div class="rc-ic cust">${icon(c.icon, 'ic lg')}</div><div class="rc-main"><b>${c.name}</b>${routeLine(g, v)}</div><div class="rc-side"><span class="reward">${icon('coin', 'ic sm')}${fmt(v.job!.gold)}</span></div></div>`;
  }).join('');
  const empty = L.deliverySlots - s.deliveries.list.length;
  const wait = Math.max(0, (s.deliveries.nextAt - now) / 1000);
  const mgr = s.buildings.truck_depot.manager ? 'Lojistik müdürü Selin uygun istekleri boştaki kamyonlarla kendisi gönderir.' : 'Lojistik müdürü işe alınınca istekleri kendisi gönderir.';
  return `${howto('deliveries', `Esnaf pazar fiyatının ${L.deliveryReward[0]}–${L.deliveryReward[1]} katını öder.`, `Kasaba esnafı ürünlerini kapına kadar istiyor. Yükü uygun boştaki en küçük kamyon taşır; ödeme varışta. ${mgr}`)}
    ${cards}${empty > 0 ? `<div class="row-card ghost">${icon('clock')}<span>Yeni istek ${fmtTime(wait)} içinde</span></div>` : ''}
    ${onRoad ? `<h3 class="sub">Yoldaki teslimatlar</h3>${onRoad}` : ''}`;
}

export function railHtml(g: Game): string {
  const s = g.state, now = g.now();
  const st = s.buildings.rail_station;
  if (!st?.built) {
    return `<div class="row-card rail-teaser">
      <div class="rc-ic">${icon('train', 'ic lg')}</div>
      <div class="rc-main"><b>Tren İstasyonu</b><small>Aşama 3'te açılır. Yük treni "Tren" olarak işaretlenen ürünleri şehre taşır ve pazardan %40 daha pahalıya satar.</small></div>
      <div class="rc-side"><button class="btn btn-blue sm" data-act="focus" data-arg="rail_station">Göster</button></div>
    </div>`;
  }
  const tr = s.train;
  const trip = trainTripTime(s);
  let u = 0;
  if (tr.phase === 'out') u = Math.min(1, tr.t / (trip / 2));
  else if (tr.phase === 'back') u = Math.max(0, 1 - (tr.t - trip / 2) / (trip / 2));
  const ready = platformTotal(s, 'rail_station');
  const busy = tr.feeders.filter((f) => f.phase !== 'idle').length;
  const cap = trainCapacity(s);
  const prods = PRODUCTS.filter((p) => (s.stats[`produced_${p.id}`] ?? 0) > 0 || s.inventory[p.id] > 0);
  prods.sort((a, b) => trainPrice(s, b.id, now) - trainPrice(s, a.id, now));
  const rows = prods.map((p) => {
    const on = s.sell[p.id] === 'rail';
    return `<div class="ex-row ${on ? '' : 'off'}">${icon(p.icon, 'ic lg')}<div><b>${p.name}</b><small>${on ? `${fmt(railableAmount(s, p.id))} hazır` : 'trene yüklenmiyor'}</small></div><div class="ex-price">${icon('coin', 'ic sm')}${fmt(trainPrice(s, p.id, now))}<small>pazar ${fmt(sellPrice(s, p.id, now))}</small></div><button class="switch ${on ? 'on' : ''}" data-act="rail" data-arg="${p.id}" aria-pressed="${on}" aria-label="${p.name} trene"><i></i></button></div>`;
  }).join('');
  const send = tr.phase === 'idle' && !st.worker && ready >= 1 ? `<button class="btn btn-gold wide" data-act="tsend">${icon('train')}<span>Treni kaldır</span></button>` : '';
  return `<div class="train-card">
      <div class="rail-line"><span class="stop">${icon('train', 'ic sm')}</span><div class="track"><i style="left:${(u * 100).toFixed(1)}%"></i></div><span class="stop">${icon('city', 'ic sm')}</span></div>
      <div class="fleet-sum">
        <div><b>${tr.phase === 'idle' ? 'Peronda' : tr.phase === 'loading' ? 'Yükleniyor' : tr.phase === 'out' ? 'Şehre' : 'Dönüyor'}</b><small>${tr.phase === 'idle' || tr.phase === 'loading' ? `peron ${fmt(ready)}/${fmt(cap)}` : `${fmtTime(tr.phase === 'out' ? trip / 2 - tr.t : trip - tr.t)} kaldı`}</small></div>
        <div><b>${fmt(cap)}</b><small>vagon kapasitesi</small></div>
        <div><b>×${railPriceMult(s).toFixed(2)}</b><small>şehir fiyatı</small></div>
        <div><b>${fmt(s.stats.trainTrips ?? 0)}</b><small>sefer</small></div>
      </div>
      ${tr.phase === 'out' || tr.phase === 'loading' ? `<p class="hint">${icon('coin', 'ic xs')}${fmt(tr.cargoValue)} değerinde yük ${tr.phase === 'out' ? 'şehre gidiyor' : 'vagonlara yükleniyor'}.</p>` : ''}
      <p class="hint">${icon('truck', 'ic xs')}${tr.feeders.length} kamyonet malı Ambar ve Depo'dan perona taşıyor${busy ? ` (${busy} yolda)` : ''}.</p>
      ${send}
      <p class="hint">${st.worker ? 'Makinist vagonlar dolunca treni kendisi kaldırır.' : 'Makinist işe alınana kadar treni elle kaldır.'} Trene yüklenen ürünleri kamyonlar almaz; yedek, binalar için bırakılır.</p>
    </div>
    <h3 class="sub">Trene yüklenecek ürünler</h3>${rows || '<small class="hint">Henüz ürün yok.</small>'}`;
}
