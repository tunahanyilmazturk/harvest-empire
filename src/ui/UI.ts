import { CITY_MAP, MARKET, STALL_MAP, isCity, type CityId, type StallId } from '../data';
import { placeName } from '../game/chatter';
import { dockOpen } from '../game/progression';
import { EVENT_TEXT } from './city';
import { BUILDING_MAP, DISTRICTS, COUNTRY_MAP, MAIN_QUESTS, DRIVERS, HERITAGE_RANKS, PRODUCT_MAP, REGION_MAP, VEHICLE_CLASSES, seasonAt } from '../data';
import { buildingStatus } from '../game/status';
import type { Game } from '../game/Game';
import type { GameScene } from '../render/GameScene';
import type { AudioManager, Sfx } from '../audio/AudioManager';
import { categoryCapacity, categoryUsed, dockCount } from '../game/economy';
import { chapterOf, currentMainQuest, mainQuestProgress } from '../game/progression';
import { Guide } from './Guide';
import { QuestPop } from './QuestPop';
import { Visit } from './Visit';
import { Tutorial } from './Tutorial';
import { fmt, fmtTime } from '../core/format';
import { BuildingPanel } from './BuildingPanel';
import { HUD } from './HUD';
import { Modals, type ModalHost } from './Modals';
import { Overlay } from './Overlay';
import { cartSupply } from '../game/systems/carts';
import { Toasts } from './Toasts';

/** Composes every UI module and wires them to the game, scene and audio. */
export class UI {
  readonly hud: HUD;
  readonly overlay: Overlay;
  readonly panel: BuildingPanel;
  readonly modals: Modals;
  readonly toasts: Toasts;
  readonly guide: Guide;
  readonly visit: Visit;
  readonly tutorial: Tutorial;
  private questPop: QuestPop;
  /** The story reward shows in the quest card instead of a toast. */
  private quietReward = false;
  private acc = 0;

  constructor(root: HTMLElement, private game: Game, private scene: GameScene, private audio: AudioManager, host: Omit<ModalHost, 'game' | 'sfx' | 'focusBuilding' | 'focusRegion' | 'visitRegion' | 'showQuest' | 'claimQuest' | 'restartTutorial' | 'picture' | 'tryOut' | 'focusSign' | 'lookAtTown'>) {
    this.overlay = new Overlay(root, game, scene);
    this.hud = new HUD(root, game);
    this.panel = new BuildingPanel(root, game);
    this.toasts = new Toasts(root);
    this.modals = new Modals(root, { ...host, game, sfx: (n) => this.sfx(n as Sfx), focusBuilding: (id) => this.focus(id), lookAtTown: (id) => { this.deselect(); scene.lookAt(id); }, picture: (id) => scene.picture(id), tryOut: (id) => { this.deselect(); scene.tryOut(id); }, focusRegion: (id) => { this.deselect(); scene.lookAtRegion(id); }, visitRegion: (id) => { this.deselect(); this.visit.start(id); }, showQuest: () => this.showQuest(), claimQuest: () => this.claimQuest(), restartTutorial: () => this.tutorial.restart(), focusSign: () => { this.deselect(); scene.lookAtSign(); } });

    this.visit = new Visit(root, game, (id) => { this.sfx('click'); scene.visit(id); });
    this.guide = new Guide(root, game, scene, this.panel, this.modals, MAIN_QUESTS.findIndex((q) => q.id === 'q_upgrades10'));
    this.questPop = new QuestPop(root);
    this.tutorial = new Tutorial(root, game, this.guide);
    this.tutorial.scene = scene;
    this.tutorial.onSfx = (n) => this.sfx(n as Sfx);
    this.tutorial.onFocus = (id) => { if (this.panel.openId === id) return; this.deselect(); scene.lookAt(id); };

    this.tutorial.onClaim = () => this.claimQuest(true);
    this.hud.shows = (p) => this.tutorial.shows(p);
    this.hud.openWindow = () => this.modals.openName;
    this.overlay.showsSign = (id) => this.tutorial.showsSign(id);

    scene.controller.onTap = (x, y) => {
      if (this.modals.isOpen || this.visit.active) return;
      // a villager answers when tapped (v0.26)
      const vi = scene.pickVillager(x, y);
      if (vi >= 0 && scene.isRequestVillager(vi)) { this.answerRequest(); return; }
      if (vi >= 0) { scene.villagerSay(vi); this.sfx('click'); return; }
      const id = scene.pick(x, y);
      if (id) this.select(id);
      else this.deselect();
    };
    this.overlay.onSelect = (id) => this.select(id);
    this.overlay.onCrate = () => { game.claimCrate(); };
    this.overlay.onTax = () => { game.takeTax(); };
    // the button to start it is in the market's own window
    this.overlay.onFair = () => this.overlay.onSelect?.('market');
    this.overlay.onEmergency = () => { const at = game.state.city.event?.at; if (game.sendCrew().ok && at) scene.lookAt(at); };
    this.overlay.onRequest = () => this.answerRequest();
    this.overlay.onRegion = (id) => { this.sfx('click'); this.modals.open('regions', id); };
    this.overlay.onAction = (id, kind) => {
      if (kind === 'ready') { if (game.collect(id).ok) this.sfx('collect', id); }
      if (kind === 'ship') { const r = game.dispatchTruck(); if (r.ok) this.sfx('truck'); else game.toast(r.reason!, 'warn'); }
      if (kind === 'export') { const r = game.dispatchShip(); if (r.ok) this.sfx('horn'); else game.toast(r.reason!, 'warn'); }
      if (kind === 'train') { const r = game.dispatchTrain(); if (!r.ok) game.toast(r.reason!, 'warn'); }
      if (kind === 'delivery') this.modals.open('logistics', 'deliveries');
    };
    this.panel.onClose = () => scene.select(null);
    this.panel.onSfx = (n) => this.sfx(n, this.panel.openId);
    this.panel.onOpenPrestige = () => this.modals.open('prestige');
    this.panel.onOpenInventory = () => this.modals.open('inventory');
    this.panel.onOpenLogistics = () => this.modals.open('logistics');
    this.panel.onNavigate = (dir) => this.navigate(dir);
    this.hud.onAction = (act, arg) => this.hudAction(act, arg);

    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key.toLowerCase() === 'm') { if (this.modals.openName === 'regions') this.modals.close(); else if (!this.modals.isOpen) this.hudAction('regions'); }
    });

    const bus = game.bus;
    // v0.58 heritage
    bus.on('heritageGoal', ({ title, beads }) => { this.sfx('reward'); this.toasts.show(`${title} tamam · +${beads} Nazar Boncuğu`, 'good', 'bead'); });
    bus.on('heritageRank', ({ rank, gems }) => this.toasts.show(`Hanenin yeni rütbesi: ${HERITAGE_RANKS[rank - 1].name} · +${gems} elmas`, 'good', 'trophy'));
    // v0.59 town centre
    bus.on('cityBuilt', ({ building, level }) => { this.sfx(level === 1 ? 'build' : 'upgrade'); this.toasts.show(level === 1 ? `${placeName(building)} açıldı!` : `${placeName(building)} ${level}. seviyede`, 'good', CITY_MAP[building as CityId].icon); });
    bus.on('cityTax', ({ gold, auto }) => { if (!auto) { this.sfx('coin'); this.toasts.show(`Belediye kasası · +${fmt(gold)} altın`, 'good', 'city'); } });
    bus.on('cityEvent', ({ kind, at }) => { this.sfx('error'); this.toasts.show(`${EVENT_TEXT[kind].title}: ${placeName(at)}. Balona dokun, ekip yola çıksın`, 'warn', EVENT_TEXT[kind].icon); });
    bus.on('cityCrew', () => this.sfx('horn'));
    bus.on('cityEventDone', ({ kind, gold, gems }) => { this.sfx('reward'); this.toasts.show(`${EVENT_TEXT[kind].done} · +${fmt(gold)} altın${gems ? `, +${gems} elmas` : ''}`, 'good', EVENT_TEXT[kind].icon); });
    bus.on('cityEventMissed', ({ kind }) => this.toasts.show(EVENT_TEXT[kind].missed, 'info', EVENT_TEXT[kind].icon));
    // v0.61 town market
    bus.on('stallBought', ({ stall, level, lookChanged }) => { this.sfx(level === 1 ? 'build' : 'upgrade'); if (lookChanged) this.toasts.show(level === 1 ? `${STALL_MAP[stall as StallId].name} tezgâhı açıldı!` : `${STALL_MAP[stall as StallId].name} tezgâhı büyüdü`, 'good', STALL_MAP[stall as StallId].icon); });
    bus.on('fair', ({ seconds }) => { this.sfx('reward'); this.toasts.show(`Pazar şenliği başladı! ${seconds} saniye boyunca pazar fiyatları ×${MARKET.fairMult}`, 'good', 'market'); });
    bus.on('generation', (r) => this.modals.showGeneration(r));
    bus.on('toast', ({ text, kind }) => this.toasts.show(text, kind));
    // the first trips are worth watching: clear the view and follow the loading at the silo ramp
    bus.on('truckDepart', () => { if (this.tutorial.quiet && currentMainQuest(game.state)?.goal.type === 'trips') { this.modals.close(); this.deselect(); scene.lookAt('silo'); } });
    bus.on('sold', () => this.sfx('coin'));
    bus.on('crateSpawned', () => { if ((game.state.stats.crates ?? 0) < 3) this.toasts.show('Nehirde bir sandık akıyor! Kaçmadan dokun', 'info', 'crate'); });
    bus.on('crateClaimed', ({ gold, gems }) => { this.sfx('reward'); this.toasts.show(`Nehir sandığı · +${fmt(gold)} altın${gems ? `, +${gems} elmas` : ''}`, 'good', 'crate'); });
    // v0.32 villager requests
    const pname = (id: string) => PRODUCT_MAP[id].name.toLocaleLowerCase('tr');
    bus.on('requestNew', ({ name, product, amount }) => this.toasts.show(`${name} senden ${fmt(amount)} ${pname(product)} istiyor · balonuna dokun`, 'info', 'gift'));
    bus.on('requestDelivered', ({ name, gold, gems }) => { this.sfx('reward'); this.toasts.show(`${name} bahşiş verdi · +${fmt(gold)} altın${gems ? `, +${gems} elmas` : ''}`, 'good', 'gift'); });
    bus.on('requestMissed', ({ name }) => this.toasts.show(`${name} beklemekten vazgeçti`, 'info', 'gift'));
    bus.on('shipDepart', () => this.sfx('horn'));
    bus.on('trainDepart', () => this.sfx('whistle', 'rail_station'));
    bus.on('trainSold', ({ revenue }) => { this.sfx('coin'); if (!game.state.buildings.rail_station.worker) this.toasts.show(`Yük treni şehirde satış yaptı · +${fmt(revenue)} altın`, 'good', 'train'); });
    bus.on('deliveryRequest', ({ customer, product }) => this.toasts.show(`${game.customerName(customer)} ${PRODUCT_MAP[product].name.toLocaleLowerCase('tr')} istiyor · Nakliye Merkezi`, 'info', 'gift'));
    bus.on('deliveryDone', ({ customer, gold, gems }) => { this.sfx('reward'); this.toasts.show(`${game.customerName(customer)} teslimatı · +${fmt(gold)} altın${gems ? `, +${gems} elmas` : ''}`, 'good', 'gift'); });
    bus.on('vehicleBought', ({ id }) => this.toasts.show(`Filoya yeni kamyon katıldı · ${DRIVERS[id - 1] ?? 'Yeni şoför'} direksiyonda`, 'good', 'truck'));
    bus.on('vehicleUpgraded', ({ cls }) => this.toasts.show(`Kamyon yükseltildi: ${VEHICLE_CLASSES[cls].name}`, 'good', 'truck'));
    bus.on('moduleBought', ({ dock, name, tier }) => this.toasts.show(`${dock === 'silo' ? 'Ambar' : 'Depo'} · ${name} ${tier}. kademe`, 'good', 'crate'));
    bus.on('truckQueued', ({ dock }) => {
      // once per storage: explain the queue and point at the ramp module
      const flag = `tipQueue_${dock}`;
      if (game.state.flags[flag] || dockCount(game.state, dock as 'silo' | 'warehouse') > 1) return;
      game.state.flags[flag] = true;
      this.toasts.show(`${dock === 'silo' ? 'Ambar' : 'Depo'} rampası dolu, kamyon sırada bekliyor. Yeni rampa için binaya dokun: Yükleme Rampası modülü.`, 'info', 'truck');
    });
    // automated voyages (captain hired) stay quiet apart from the coin sound
    bus.on('shipSold', ({ revenue, country }) => { this.sfx('coin'); if (!game.state.buildings.port.worker) this.toasts.show(`${COUNTRY_MAP[country]?.name ?? 'Yurt dışı'} ihracatı tamamlandı · +${fmt(revenue)} altın`, 'good', 'ship'); });
    bus.on('levelUp', ({ level, gems }) => {
      this.sfx('levelUp');
      const total = (this.toasts.data('levelUp').gems ?? 0) + gems;
      this.toasts.show(`Seviye ${level}! +${total} elmas`, 'good', 'star', 'levelUp');
      this.toasts.setData('levelUp', { gems: total });
    });
    bus.on('questReady', () => this.sfx('reward'));
    bus.on('rewardClaimed', ({ gold, gems }) => !this.quietReward && this.toasts.show(`Ödül: ${gold ? `+${fmt(gold)} altın ` : ''}${gems ? `+${gems} elmas` : ''}`, 'good', 'star'));
    bus.on('achievement', ({ title, tier, gems }) => this.toasts.show(`Başarım: ${title} ${tier}. kademe · +${gems} elmas`, 'good', 'trophy'));
    bus.on('contractOffer', ({ country, product }) => this.toasts.show(`Yeni ihracat teklifi: ${COUNTRY_MAP[country]?.name ?? 'Yurt dışı'} ${PRODUCT_MAP[product].name.toLocaleLowerCase('tr')} istiyor`, 'info', 'contract'));
    bus.on('contractAccepted', ({ product }) => this.toasts.show(`Sözleşme kabul edildi · ${PRODUCT_MAP[product].name} artık "İhraç" modunda`, 'info', 'contract'));
    bus.on('contractDone', ({ country, gold, gems, streak }) => { this.sfx('reward'); this.toasts.show(`${COUNTRY_MAP[country]?.name ?? 'Yurt dışı'} sözleşmesi tamamlandı · +${fmt(gold)} altın, +${gems} elmas${streak > 1 ? ` · seri ${streak}` : ''}`, 'good', 'contract'); });
    bus.on('contractFailed', ({ country, reason }) => this.toasts.show(`${COUNTRY_MAP[country]?.name ?? 'Yurt dışı'} sözleşmesi ${reason === 'expired' ? 'süresi dolduğu için iptal oldu' : 'bırakıldı'} · seri sıfırlandı`, 'warn', 'contract'));
    bus.on('regionBought', ({ id }) => {
      const r = REGION_MAP[id];
      this.panel.close();
      this.sfx('fanfare');
      this.toasts.show(`${r.name} artık senin! Kâr +%${Math.round((r.profitMult - 1) * 100)}, +${r.gems} elmas`, 'good', 'map');
    });
    bus.on('orderReady', ({ product, amount }) => { this.sfx('reward'); this.toasts.show(`Sipariş hazır: ${fmt(amount)} ${pname(product)}. Teslim etmeyi unutma!`, 'good', 'orders'); });
    bus.on('orderDelivered', ({ gold }) => this.toasts.show(`Sipariş teslim edildi · +${fmt(gold)} altın`, 'good', 'orders'));
    bus.on('stageUp', ({ stage }) => { this.sfx('fanfare'); setTimeout(() => this.modals.showStage(stage), 600); });
    bus.on('built', ({ building }) => {
      this.toasts.show(`${BUILDING_MAP[building].name} inşa edildi!`, 'good', 'hammer');
      // v0.22: say so when the new building's cart cannot keep up with it
      const sup = cartSupply(this.game.state, building);
      if (sup < 0.8) this.toasts.show(`${BUILDING_MAP[building].name}'in arabası uzağa gidiyor ve ihtiyacın %${Math.round(sup * 100)}'ini getirebiliyor. Panelden motor ya da römork geliştir.`, 'info', 'truck');
    });
    bus.on('yardUpgraded', ({ building, name }) => this.toasts.show(`${BUILDING_MAP[building].name} kamyonetleri · ${name}`, 'good', 'truck'));
    bus.on('cartUpgraded', ({ building, name }) => this.toasts.show(`${BUILDING_MAP[building].name} arabası · ${name}`, 'good', 'truck'));
    bus.on('hired', ({ building, role }) => {
      const def = BUILDING_MAP[building];
      const st = role === 'worker' ? def.worker : def.manager;
      if (st) this.toasts.show(`${st.name} (${st.title}) işe başladı`, 'good', role === 'worker' ? 'worker' : 'manager');
    });
    bus.on('regionBought', () => this.visit.close());
    bus.on('reset', () => { this.visit.close(); this.panel.close(); this.deselect(); });
    let lastFullWarn = 0;
    bus.on('storageFull', ({ category }) => {
      const now = performance.now();
      if (!this.tutorial.running && now - lastFullWarn > 20000 && this.game.state.buildings.wheat_field.worker) {
        lastFullWarn = now;
        this.toasts.show(`${category === 'raw' ? 'Ambar' : 'Depo'} doldu, üretim yavaşladı. Depoyu geliştir veya daha çok sat.`, 'warn');
      }
    });
  }

  /** Plays an effect; with a building id it comes from that building's side of the screen. */
  sfx(n: Sfx, id?: string | null) {
    this.audio.play(n, id ? this.panOf(id) : 0);
  }

  private panOf(id: string): number {
    const p = this.scene.project(this.scene.anchor(id));
    return Math.max(-1, Math.min(1, (p.x / window.innerWidth) * 2 - 1)) * 0.7;
  }

  select(id: string) {
    if (isCity(id)) { this.openTown(id); return; }
    // open first so the panel can be measured, then frame the building in the space it leaves free
    this.panel.open(id);
    const f = this.freeArea();
    if (this.game.state.buildings[id].built) this.audio.playBuilding(id, this.panOf(id));
    this.scene.select(id, true, f.offset, f.zoom);
    this.sfx('open');
  }

  /** A town building was tapped: the window, once the story gets there. */
  private openTown(id: string): void {
    if (!dockOpen(this.game.state, 'city')) { this.game.toast('Çınarkent Belediyesi şimdilik kapalı. Bekir Amca zamanı gelince seni buraya yollayacak.', 'info'); return; }
    this.panel.close();
    this.modals.open('city', id);
  }

  /** Centre of the screen area not covered by the building panel, and how much to zoom out for it. */
  private freeArea(): { offset: { x: number; y: number }; zoom: number } {
    const W = window.innerWidth, H = window.innerHeight, el = this.panel.el;
    if (!this.panel.isBottomSheet()) {
      const covered = el.offsetWidth + 24;
      return { offset: { x: -covered / 2, y: 12 }, zoom: Math.min(1.4, W / Math.max(200, W - covered)) * 0.9 };
    }
    const top = 72; // currency bar
    const bottom = H - el.offsetHeight;
    const free = Math.max(120, bottom - top);
    // the building rises above its ground point, so aim a little below the middle
    return { offset: { x: 0, y: (top + bottom) / 2 - H / 2 + 18 }, zoom: Math.min(1.7, Math.max(1, (H * 0.55) / free)) };
  }

  /** Steps to the previous/next building, district by district, that is built or ready to build. */
  /** The villager's request bubble or the villager was tapped: hand it over, or show what is missing. */
  private answerRequest(): void {
    if (this.game.canDeliverRequest()) { this.game.deliverRequest(); return; }
    this.sfx('click');
    this.modals.open('orders');
  }

  private navigate(dir: number) {
    const s = this.game.state;
    const ids = DISTRICTS.flatMap((d) => d.buildings).filter((id) => s.buildings[id].built || buildingStatus(s, id) === 'buildable');
    if (!ids.length) return;
    const cur = this.panel.openId ? ids.indexOf(this.panel.openId) : -1;
    const next = ids[(cur + dir + ids.length) % ids.length];
    this.select(next);
  }

  deselect() {
    if (this.panel.openId) this.sfx('close');
    this.panel.close();
    this.scene.select(null);
  }

  focus(id: string) {
    this.select(id);
  }

  private hudAction(act: string, arg?: string) {
    if (act === 'season') {
      const { season, next, left } = seasonAt(this.game.state.stats.playSeconds ?? 0);
      this.game.toast(`Mevsim: ${season.name}. ${next.name} ${fmtTime(left)} sonra.`, 'info');
      return;
    }
    if (act === 'cam') {
      const c = this.scene.controller;
      if (arg === 'in') c.zoom(0.72);
      if (arg === 'out') c.zoom(1.38);
      if (arg === 'rotL') c.rotate(1);
      if (arg === 'rotR') c.rotate(-1);
      if (arg === 'home') { this.deselect(); c.home(); }
      this.sfx('click');
      return;
    }
    if (act === 'quest') {
      if (mainQuestProgress(this.game.state)?.done) { this.claimQuest(); return; }
      this.showQuest();
      return;
    }
    // the menu bar stays in reach under its windows: tapping the open one closes it
    if (this.modals.openName === act && !arg) { this.modals.close(); return; }
    this.sfx('click');
    this.modals.open(act, arg);
  }

  /** "Göster": point at the current quest's next step and fly to its building. */
  showQuest() {
    const s = this.game.state;
    const q = currentMainQuest(s);
    if (!q) return;
    this.guide.show();
    this.hud.peekQuest();
    this.sfx('click');
    const t = this.guide.resolve();
    if (t && 'world' in t) {
      // building quests open the panel straight away; others just frame the building
      const panelGoal = ['build', 'level', 'upgrades', 'hire', 'hireManager', 'prestige', 'perks', 'voyages', 'trainTrips'].includes(q.goal.type);
      if (panelGoal && (s.buildings[t.world]?.built || q.goal.type === 'build')) this.focus(t.world);
      else { this.deselect(); this.scene.lookAt(t.world); }
    }
  }

  /** Claims the story reward; opens the chapter card when a new chapter begins. */
  claimQuest(quiet = false) {
    const s = this.game.state;
    const q = currentMainQuest(s);
    const before = chapterOf(s.quests.mainIndex);
    this.quietReward = !quiet;
    const ok = !!q && this.game.claimMainQuest().ok;
    this.quietReward = false;
    if (!q || !ok) return;
    this.sfx('reward');
    this.guide.stop();
    if (quiet) return; // Bekir introduces the next step himself
    const next = currentMainQuest(s);
    const ch = chapterOf(s.quests.mainIndex);
    if (next && ch !== before) setTimeout(() => this.modals.showChapter(ch.id), 500);
    else this.questPop.show(q, next);
  }

  frame(dt: number) {
    this.overlay.guideTarget = this.guide.update();
    this.hud.guideOn = this.guide.active;
    this.overlay.update(dt);
    this.acc += dt;
    if (this.acc >= 0.1) {
      this.tutorial.update();
      this.hud.update(this.acc);
      this.visit.update();
      this.panel.update();
      const s = this.game.state;
      this.hud.setStorageWarning(categoryUsed(s, 'raw') >= categoryCapacity(s, 'raw') || categoryUsed(s, 'goods') >= categoryCapacity(s, 'goods'));
      this.acc = 0;
    }
    this.modalAcc += dt;
    if (this.modalAcc > 0.5) { this.modals.update(); this.modalAcc = 0; }
  }
  private modalAcc = 0;
}
