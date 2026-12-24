import { mergeStatic } from './models/mergeStatic';
import * as THREE from 'three';
import { CITY_MAP, isCity, type CityId, COSMETIC_MAP, DISTRICTS, BUILDINGS, BUILDING_MAP, PRODUCT_MAP, REGION_MAP, HOME_REGION, CITY_REGION, SUMMER_LOOK, seasonAt, seasonLook, STALLS } from '../data';
import type { BuildingDef } from '../data';
import type { Game } from '../game/Game';
import { buildingProgress, buildingStatus, buildingTier, storageFill } from '../game/status';
import { cityTier } from '../game/city';
import { Fireflies } from './fireflies';
import { LightField } from './lightField';
import { Atmosphere } from './Atmosphere';
import { CameraController } from './CameraController';
import { Effects } from './Effects';
import { PostFX } from './PostFX';
import { contactShadows, isContactGeometry, isContactMaterial } from './contact';
import { HIT_MATERIAL, isSharedMaterial } from './materials';
import { isSharedGeometry } from './geom';
import { setSurfaceQuality } from './surface';
import { fairRemaining, stallLevel, stallLook } from '../game/market';
import { PITCHES } from './models/market';
import { MODEL_FACTORIES, constructionSite, type BuildingModel, type ViewInfo } from './models';
import { makeSkyMaterial, globalUniforms } from './shaders';
import { World, terrainHeight, SIGNAL_STAGE } from './world/World';
import { padHeight } from './world/terrain';
import { LOT_Y, lotOf } from './world/lots';
import { solidParts } from './world/lotDecor';
import { Cosmetics, FLEET_PAINT, cosmeticModel } from './world/cosmetics';
import { settleOnLot } from './models/settle';
import type { FrameInfo, SceneContext } from './scene/context';
import { FleetView } from './scene/FleetView';
import { CartView } from './scene/CartView';
import { FeederView } from './scene/FeederView';
import { QuayView } from './scene/QuayView';
import { JunctionControl } from './scene/junctionControl';
import { PeopleView } from './scene/PeopleView';
import { RailView } from './scene/RailView';
import { CityView } from './scene/CityView';
import { cityModel } from './models/city';
import { RiverTraffic } from './scene/RiverTraffic';

interface BuildingView {
  def: BuildingDef;
  root: THREE.Group;
  model?: BuildingModel;
  site?: THREE.Group;
  key: string;
  hit: THREE.Mesh;
  bounce: number;
}

export interface ScreenPoint { x: number; y: number; visible: boolean }

/**
 * Owns the Three.js renderer, scene graph, camera and every visual that
 * mirrors game state. Reads state each frame and reacts to game events; it
 * never mutates game state itself.
 */
/** Static parts of each building are merged into one mesh per material (`?merge=0` turns it off for debugging). */
const MERGE_MODELS = typeof location === 'undefined' || new URLSearchParams(location.search).get('merge') !== '0';

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controller: CameraController;
  private world: World;
  readonly atmosphere: Atmosphere;
  private effects: Effects;
  readonly post: PostFX;
  private views = new Map<string, BuildingView>();
  private sun: THREE.DirectionalLight;
  private fleet: FleetView;
  private carts: CartView;
  private feeders: FeederView;
  private quayTrucks: FeederView;
  private quay: QuayView;
  /** Right of way at road junctions, shared by trucks and carts (v0.23). */
  readonly junctions = new JunctionControl();
  /** Villagers walking between the buildings (v0.25). */
  private people: PeopleView;
  private rail: RailView;
  private river: RiverTraffic;
  private city: CityView;
  /** Dust density by quality (fewer puffs on low). */
  private dustRate = 1;
  private lights?: LightField;
  private fireflies: Fireflies;
  private selectRing: THREE.Mesh;
  private time = 0;
  private stage = 0;
  selected: string | null = null;
  private raycaster = new THREE.Raycaster();
  private tmpV = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, private game: Game, private quality: number) {
    setSurfaceQuality(quality);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality >= 1, powerPreference: 'high-performance' });
    // `?renderScale=0.5` draws at a fraction of the pixel ratio: automated tests on a software GPU use it
    const scale = Number(new URLSearchParams(location.search).get('renderScale')) || 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality >= 2 ? 2 : quality === 1 ? 1.5 : 1) * Math.min(1, Math.max(0.25, scale)));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = quality >= 1;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // r18x: PCF is soft by default (uses shadow.radius)

    this.camera = new THREE.PerspectiveCamera(34, 1, 1, 700);
    this.scene.fog = new THREE.Fog(0xcfe9f2, 120, 260);

    const skyMat = makeSkyMaterial(0x5fb4e8, 0xd9f0f5);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 12), skyMat);
    this.scene.add(sky);

    const hemi = new THREE.HemisphereLight(0xd4ecff, 0x7d9a4c, 1.0);
    this.scene.add(hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    this.sun.castShadow = quality >= 1;
    const sm = quality >= 2 ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);

    this.world = new World(quality);
    this.scene.add(this.world.group);
    this.atmosphere = new Atmosphere({ scene: this.scene, sun: this.sun, hemi, sky: skyMat, quality });
    this.effects = new Effects(quality);
    this.dustRate = quality >= 1 ? 1 : 0.5;
    this.scene.add(this.effects.group);

    this.fireflies = new Fireflies(quality);
    this.scene.add(this.fireflies.points);
    if (quality >= 1) { this.lights = new LightField(this.scene); this.lights.extra = this.fireflies.glows; }

    const ringGeo = new THREE.RingGeometry(0.95, 1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.6, depthWrite: false }));
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);

    const ctx: SceneContext = { scene: this.scene, game: this.game, effects: this.effects, dustRate: this.dustRate };
    this.fleet = new FleetView(ctx, this.junctions);
    this.carts = new CartView(ctx, this.junctions);
    this.feeders = new FeederView(ctx, this.junctions, 'rail_station');
    this.quayTrucks = new FeederView(ctx, this.junctions, 'port');
    this.quay = new QuayView(ctx);
    this.people = new PeopleView(ctx, this.junctions);
    this.rail = new RailView(ctx);
    this.river = new RiverTraffic(ctx);
    this.city = new CityView(ctx, this.world, this.junctions, MERGE_MODELS, disposeModel);

    this.post = new PostFX(this.renderer, this.scene, this.camera, quality);
    for (const h of this.city.hits) this.post.registerPicker(h);

    this.controller = new CameraController(this.camera, canvas, this.game.cameraBounds());
    this.controller.heightAt = terrainHeight;
    this.world.regions.setOwned(this.game.state.regions, false);
    for (const def of BUILDINGS) this.createView(def);
    this.bindEvents();
    this.syncAll();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // portrait phones: start centred on the core farm rather than the whole valley
    if (this.camera.aspect < 0.8) this.controller.jumpTo(-9, 2, 66);
  }

  // ---------------------------------------------------------------- views --

  private createView(def: BuildingDef) {
    const root = new THREE.Group();
    root.position.set(def.position[0], padHeight(def.id), def.position[1]);
    root.rotation.y = def.rotation;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(def.radius, def.radius, 7, 12).translate(0, 3.5, 0), HIT_MATERIAL);
    hit.userData.buildingId = def.id;
    this.post?.registerPicker(hit);
    root.add(hit);
    this.scene.add(root);
    this.views.set(def.id, { def, root, key: '', hit, bounce: 0 });
  }

  /** Rebuilds a building model when its visual key (built/tier/stage) changes. */
  private syncView(id: string, animate = false) {
    const v = this.views.get(id)!;
    const s = this.game.state;
    const b = s.buildings[id];
    const status = buildingStatus(s, id);
    const tier = b.built ? buildingTier(s, id) : 0;
    // plots in land not bought yet stay hidden under the region's veil
    const unbought = !b.built && !!v.def.region && v.def.region !== HOME_REGION && !s.regions.includes(v.def.region);
    const looks = id === 'market' ? STALLS.map((d) => stallLook(stallLevel(s, d.id))) : undefined;
    const key = b.built ? `b${tier}s${v.def.kind === 'hq' ? s.stage : 0}${looks?.join('') ?? ''}` : unbought ? 'hidden' : status === 'buildable' ? 'site' : 'locked';
    if (key === v.key) return;
    const firstBuild = v.key !== '' && !v.key.startsWith('b') && key.startsWith('b');
    v.key = key;
    if (v.model) { v.root.remove(v.model.group); v.model.dispose?.(); disposeModel(v.model.group); v.model = undefined; }
    if (v.site) { v.root.remove(v.site); v.site = undefined; }
    v.hit.scale.y = 1;
    if (b.built) {
      v.model = MODEL_FACTORIES[v.def.model](tier, s.stage, this.quality, looks);
      const paved = lotOf(id)?.kind === 'paved';
      const lift = paved ? settleOnLot(v.model.group) : 0;
      const solid = paved ? solidParts(v.model.group) : undefined;
      const blobs = contactShadows(v.model.group, paved ? LOT_Y + 0.03 - lift : undefined);
      // after the contact shadows, which measure the individual parts
      if (MERGE_MODELS) mergeStatic(v.model, tier, s.stage, solid);
      // flowers and benches go where neither the model nor its forklifts and workers get to
      if (solid) this.world.decor.set(id, tier, solid);
      if (blobs) v.model.group.add(blobs);
      v.root.add(v.model.group);
    } else if (!unbought) {
      // an empty plot is flat: a tall tap area would cover the building behind it
      v.hit.scale.y = 0.3;
      v.site = constructionSite(v.def.radius, status === 'locked');
      v.root.add(v.site);
    }
    v.hit.userData.hidden = unbought;
    if (animate || firstBuild) {
      v.bounce = 1;
      this.effects.dust(v.root.position.clone(), v.def.radius);
    }
  }

  private syncAll() {
    for (const id of this.views.keys()) this.syncView(id);
    this.city.sync();
    this.stage = this.game.state.stage;
    this.world.setStage(this.stage);
    this.syncDrives();
    this.syncCosmetics();
  }

  // ------------------------------------------------------- bazaar (v0.58) --

  /** Item being tried out before buying, and until when. */
  private trying: { id: string; until: number } | null = null;

  private syncCosmetics() {
    const worn = { ...this.game.state.heritage.worn };
    if (this.trying) worn[COSMETIC_MAP[this.trying.id].slot] = this.trying.id;
    this.world.balloonHeld = !!this.trying && COSMETIC_MAP[this.trying.id].slot === 'balloon';
    this.world.setCosmetics(worn);
    this.fleet.setPaint(FLEET_PAINT[worn.truck]);
  }

  /** Flies to an item of the bazaar and shows it for a while, owned or not. */
  tryOut(id: string, seconds = 12) {
    this.trying = { id, until: this.time + seconds };
    this.syncCosmetics();
    const [x, z, d] = Cosmetics.spot(id), slot = COSMETIC_MAP[id].slot, truck = this.fleet.anyTruck();
    if (slot === 'balloon') this.controller.flyTo(4, 6, 58, undefined, 17);
    else if (id === 'fireworks') this.controller.flyTo(x, z, d, undefined, 13);
    else if (slot === 'truck' && truck) this.controller.flyTo(truck.x, truck.z, 30);
    else this.controller.flyTo(x, z, d);
  }

  private pictures = new Map<string, string>();
  private pictureQueue = new Set<string>();

  /** Small picture of an item (data URL); undefined until it has been drawn, one per frame. */
  picture(id: string): string | undefined {
    const p = this.pictures.get(id);
    if (!p) this.pictureQueue.add(id);
    return p;
  }

  private studio?: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; rt: THREE.WebGLRenderTarget };
  private drawPicture(id: string) {
    const N = 224;
    if (!this.studio) {
      const scene = new THREE.Scene(), key = new THREE.DirectionalLight(0xfff0d8, 2.6);
      key.position.set(3, 6, 5);
      scene.add(new THREE.HemisphereLight(0xe4f2ff, 0xb8a888, 1.7), key);
      this.studio = { scene, camera: new THREE.PerspectiveCamera(24, 1, 0.1, 400), rt: new THREE.WebGLRenderTarget(N, N, { samples: 4 }) };
    }
    const { scene, camera, rt } = this.studio, r = this.renderer, town = id.split('@'), model = town[1] ? cityPicture(town[0] as CityId, +town[1]) : cosmeticModel(id);
    scene.add(model);
    const ball = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    const slot = COSMETIC_MAP[id]?.slot, flat = id === 'kites' || id === 'fireworks' || slot === 'balloon';
    camera.position.copy(ball.center).add(new THREE.Vector3(0.55, flat ? 0.12 : 0.5, 1).normalize().multiplyScalar(ball.radius * (slot === 'over' || town[1] ? 4.1 : 4.6)));
    camera.lookAt(ball.center);
    const color = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), old = r.getRenderTarget(), px = new Uint8Array(N * N * 4);
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(rt);
    r.clear();
    r.render(scene, camera);
    r.readRenderTargetPixels(rt, 0, 0, N, N, px);
    r.setRenderTarget(old);
    r.setClearColor(color, alpha);
    scene.remove(model);
    disposeModel(model);
    // the target holds premultiplied linear light, bottom row first
    const cv = document.createElement('canvas'), c = cv.getContext('2d')!, img = c.createImageData(N, N);
    cv.width = cv.height = N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const s = ((N - 1 - y) * N + x) * 4, d = (y * N + x) * 4, a = px[s + 3] / 255;
      for (let k = 0; k < 3; k++) img.data[d + k] = a ? 255 * Math.pow(Math.min(1, px[s + k] / 255 / a), 1 / 2.2) : 0;
      img.data[d + 3] = px[s + 3];
    }
    c.putImageData(img, 0, 0);
    this.pictures.set(id, cv.toDataURL('image/webp', 0.86));
  }

  /** Drives run from the road to each standing building, as deep as its model needs. */
  private syncDrives() {
    const s = this.game.state, tiers = new Map<string, number>();
    for (const id of this.views.keys()) if (s.buildings[id].built) tiers.set(id, buildingTier(s, id));
    for (const [id, t] of this.city.tiers()) tiers.set(id, t);
    this.world.setBuilt(tiers);
  }

  private bindEvents() {
    const bus = this.game.bus;
    bus.on('collected', ({ building, product, manual }) => {
      const v = this.views.get(building);
      if (!v) return;
      if (manual) v.bounce = Math.max(v.bounce, 0.5);
      const p = this.anchor(building);
      if (manual || Math.random() < 0.3) this.effects.grains(p.setY(1.5), PRODUCT_MAP[product].color, manual ? 22 : 6);
      v.model?.onCollect?.();
    });
    bus.on('sold', () => {
      const m = this.views.get('market')!;
      this.effects.coinBurst(m.root.position.clone().setY(3), 18);
    });
    bus.on('upgraded', ({ building, tierChanged }) => {
      const v = this.views.get(building)!;
      v.bounce = Math.max(v.bounce, tierChanged ? 1 : 0.35);
      this.effects.ring(v.root.position, v.def.radius * 1.1);
      if (tierChanged) { this.syncView(building, true); this.syncDrives(); this.effects.sparkle(v.root.position.clone().setY(3), 40); }
    });
    bus.on('stallBought', ({ stall, lookChanged }) => {
      const v = this.views.get('market')!, [x, z] = PITCHES[STALLS.findIndex((d) => d.id === stall)];
      const p = v.root.position.clone().add(new THREE.Vector3(x, 1.6, z));
      if (lookChanged) { this.syncView('market'); this.effects.dust(p.clone().setY(0.3), 1.6); }
      this.effects.sparkle(p, lookChanged ? 40 : 18);
    });
    bus.on('fair', () => {
      const c = this.views.get('market')!.root.position;
      for (const [x, z] of [[-5, 3], [5, 3], [0, 0]]) this.effects.confetti(new THREE.Vector3(c.x + x, 4, c.z + z));
    });
    bus.on('built', ({ building }) => {
      this.syncAll();
      const v = this.views.get(building)!;
      this.effects.sparkle(v.root.position.clone().setY(2), 50);
      this.effects.ring(v.root.position, v.def.radius * 1.3, 0xffffff);
    });
    bus.on('hired', ({ building }) => {
      const v = this.views.get(building)!;
      this.effects.sparkle(v.root.position.clone().setY(3), 30, 0x9fe3ff);
      v.bounce = Math.max(v.bounce, 0.4);
    });
    bus.on('cosmetics', ({ id, bought }) => {
      this.trying = null;
      this.syncCosmetics();
      if (!bought) return;
      const [x, z] = Cosmetics.spot(id);
      if (COSMETIC_MAP[id].kind === 'decor') { const p = new THREE.Vector3(x, 3, z); this.effects.confetti(p); this.effects.sparkle(p, 40); }
    });
    bus.on('stageUp', () => {
      this.syncAll();
      this.effects.confetti(this.views.get('farmhouse')!.root.position.clone().setY(4));
    });
    bus.on('regionBought', ({ id }) => {
      this.world.regions.setOwned(this.game.state.regions, true);
      this.syncAll();
      this.controller.setBounds(this.game.cameraBounds());
      const r = REGION_MAP[id];
      this.lookAtRegion(id);
      const p = new THREE.Vector3(r.sign[0], 5, r.sign[1]);
      this.effects.confetti(p);
      this.effects.sparkle(p, 60);
    });
    bus.on('reset', () => {
      this.world.regions.setOwned(this.game.state.regions, false);
      this.controller.setBounds(this.game.cameraBounds()); for (const v of this.views.values()) v.key = ''; this.syncAll(); this.fleet.clear(); this.carts.clear(); this.feeders.clear(); this.quayTrucks.clear(); this.people.clear(); this.junctions.clear(); this.rail.reset(); this.river.reset(); });
  }

  // ------------------------------------------------------------- picking ---

  /** Villager under a tap (nearest head within reach on screen), or -1. */
  pickVillager(clientX: number, clientY: number): number {
    const rect = this.canvas.getBoundingClientRect();
    let best = -1, bd = 22;
    for (const h of this.people.heads()) {
      const p = this.project(h.pos);
      if (!p.visible) continue;
      const d = Math.hypot(p.x + rect.left - clientX, p.y + rect.top - clientY);
      if (d < bd) { bd = d; best = h.index; }
    }
    return best;
  }

  /** A tapped villager answers (a farm tip when there is one). */
  villagerSay(i: number) { return this.people.say(i, true); }

  /** Speech bubbles to draw. */
  villagerSpeech() { return this.people.speeches(); }
  /** Above the villager with a request (v0.32), or null. */
  requestWorldPos() {
    return this.people.requestPos((p) => { const q = this.project(p); return q.visible && q.x > 40 && q.y > 90 && q.x < innerWidth - 40 && q.y < innerHeight - 40; });
  }
  isRequestVillager(i: number) { return this.people.isAsker(i); }
  /** Where the asker stood when their request ended. */
  requestEndPos() { return this.people.lastAsk; }

  pick(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.views.values()].filter((v) => !v.hit.userData.hidden).map((v) => v.hit).concat(this.city.hits), false);
    return hits.length ? (hits[0].object.userData.buildingId as string) : null;
  }

  /**
   * Highlights a building and flies the camera to it. `offset` (screen pixels
   * from the centre) places it in the area the UI leaves free; `zoom` > 1 pulls
   * back when that area is small.
   */
  select(id: string | null, focus = true, offset?: { x: number; y: number }, zoom = 1) {
    this.selected = id;
    if (id && focus) {
      const v = { def: this.place(id) };
      this.controller.flyTo(v.def.position[0], v.def.position[1], Math.max(28, v.def.radius * 5) * zoom, offset);
    }
  }

  /** Position and size of a building, the farm's or the town's. */
  private place(id: string): { position: readonly number[]; radius: number } { return isCity(id) ? CITY_MAP[id] : this.views.get(id)!.def; }

  anchor(id: string): THREE.Vector3 {
    if (isCity(id)) return this.city.anchor(id);
    const v = this.views.get(id)!;
    const y = v.model?.anchorY ?? 3.5;
    return this.tmpV.set(v.def.position[0], y + v.root.position.y, v.def.position[1]).clone();
  }

  project(world: THREE.Vector3): ScreenPoint {
    const p = world.clone().project(this.camera);
    const visible = p.z < 1 && p.x > -1.2 && p.x < 1.2 && p.y > -1.2 && p.y < 1.2;
    return { x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight, visible };
  }

  shipWorldPos(): THREE.Vector3 | null { return this.river.shipWorldPos(); }
  crateWorldPos(): THREE.Vector3 | null { return this.river.crateWorldPos(); }
  truckWorldPos(id: number): THREE.Vector3 | null { return this.fleet.worldPos(id); }
  cartWorldPos(id: string): THREE.Vector3 | null { return this.carts.worldPos(id); }
  feederWorldPos(i: number, port = false): THREE.Vector3 | null { return (port ? this.quayTrucks : this.feeders).worldPos(i); }
  trainWorldPos(): THREE.Vector3 | null { return this.rail.worldPos(); }
  /** 0..1 barrier state of the level crossing (read by the browser tests). */
  get crossingClosed(): number { return this.rail.closed; }

  // ---------------------------------------------------------------- frame --

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h);
    this.camera.aspect = w / h;
    // keep the farm framed on tall phone screens
    this.camera.fov = w / h < 0.8 ? 46 : 34;
    this.camera.updateProjectionMatrix();
  }

  /** Dust from vehicles inside building models (the field tractor) on soil. */
  private updateDusters(dt: number) {
    if (dt <= 0) return;
    const wet = (1 - this.atmosphere.rain) * (1 - this.atmosphere.season.snow * 0.8);
    for (const v of this.views.values()) {
      for (const d of v.model?.dusters ?? []) {
        const st = (d.userData.dust ??= { x: NaN, z: NaN, acc: 0 }) as { x: number; z: number; acc: number };
        d.getWorldPosition(this.tmpV);
        const moved = Number.isNaN(st.x) ? 0 : Math.hypot(this.tmpV.x - st.x, this.tmpV.z - st.z);
        const fx = moved > 1e-5 ? (this.tmpV.x - st.x) / moved : 0, fz = moved > 1e-5 ? (this.tmpV.z - st.z) / moved : 0;
        st.x = this.tmpV.x; st.z = this.tmpV.z;
        if (!d.visible || moved > 3) continue; // hidden or teleported (path wrap)
        const speed = moved / dt;
        st.acc += speed * dt * 0.9 * wet * this.dustRate;
        while (st.acc >= 1) {
          st.acc -= 1;
          this.tmpV.y += 0.2;
          this.effects.wheelDust(this.tmpV.clone().addScaledVector(new THREE.Vector3(fx, 0, fz), -1.1), fx, fz, speed, 0xa98a62, 0.8);
        }
      }
    }
  }

  private lastSeason: string | null = null;

  render(dt: number) {
    this.time += dt;
    globalUniforms.uTime.value = this.time;
    const s = this.game.state;
    if (s.stage !== this.stage) this.syncAll();
    this.world.setFarmName(s.farmName);
    if (this.story) this.storyCamera();
    this.controller.update(dt);

    // sun follows the view so shadows stay crisp where the player looks
    const tgt = this.controller.target;
    const ext = THREE.MathUtils.clamp(this.controller.distance * 0.75, 25, 80);
    const cam = this.sun.shadow.camera;
    if (cam.right !== ext) { cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext; cam.near = 1; cam.far = 220; cam.updateProjectionMatrix(); }
    this.atmosphere.enabled = s.settings.dayNight !== false || this.story === 'city';
    const pixels = this.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    const played = s.stats.playSeconds ?? 0, now = s.settings.seasons === false ? null : seasonAt(played).season.id;
    this.atmosphere.season = now ? seasonLook(played) : SUMMER_LOOK;
    if (now === 'winter' && this.lastSeason === 'autumn') this.atmosphere.firstSnow();
    this.lastSeason = now;
    this.atmosphere.update(dt, tgt, this.camera.position, this.controller.distance, pixels);
    this.world.setWeather(this.atmosphere.rain, this.atmosphere.night);
    const so = this.atmosphere.sunOffset;
    this.sun.position.set(tgt.x + so.x, so.y, tgt.z + so.z);
    this.sun.target.position.copy(tgt);

    for (const [id, v] of this.views) {
      this.syncView(id);
      const b = s.buildings[id];
      if (v.model?.update) {
        const info: ViewInfo = {
          status: buildingStatus(s, id), progress: buildingProgress(s, id), level: b.level, tier: buildingTier(s, id),
          worker: b.worker, manager: b.manager, stage: s.stage, fill: storageFill(s, id),
          storage: id === 'silo' || id === 'warehouse' ? { ...this.fleet.dockActivity(id), mods: s.storage[id] } : undefined,
          fair: id === 'market' && fairRemaining(s, this.game.now()) > 0,
          loading: id === 'port' ? s.ship.phase === 'loading' : id === 'rail_station' ? s.train.phase === 'loading' : false,
        };
        v.model.update(this.time, dt, info);
      }
      if (v.bounce > 0) {
        v.bounce = Math.max(0, v.bounce - dt * 1.8);
        const k = v.bounce;
        const sq = Math.sin(k * Math.PI * 3) * 0.08 * k;
        v.root.scale.set(1 - sq, 1 + sq, 1 - sq);
      } else if (v.root.scale.x !== 1) v.root.scale.set(1, 1, 1);
    }

    if (this.selected) {
      const v = { def: this.place(this.selected), root: this.views.get(this.selected)?.root ?? { position: { y: 0 } } };
      this.selectRing.visible = true;
      this.selectRing.position.set(v.def.position[0], v.root.position.y + 0.25, v.def.position[1]);
      this.selectRing.scale.setScalar(v.def.radius * (1.05 + Math.sin(this.time * 4) * 0.03));
    } else this.selectRing.visible = false;

    const frame: FrameInfo = { time: this.time, dt, stage: s.stage, rain: this.atmosphere.rain };
    this.rail.update(frame);
    this.junctions.signals = frame.stage >= SIGNAL_STAGE;
    this.junctions.begin(frame.dt);
    this.world.updateSignals((j, a) => this.junctions.light(j, a));
    this.fleet.update(frame, this.rail.closed);
    this.carts.update(frame);
    this.feeders.update(frame);
    this.quayTrucks.update(frame);
    this.quay.update();
    this.people.update(frame, this.atmosphere.night, this.camera.position);
    if (this.city.sync()) this.syncDrives();
    this.city.update(frame, (id) => this.anchor(id));
    this.updateDusters(dt);
    this.river.update(frame);
    this.world.river.setWaterside(this.river.waterside());
    this.world.update(this.time, dt, this.camera.position, this.controller.target);
    if (this.trying && this.time > this.trying.until) { this.trying = null; this.syncCosmetics(); }
    this.world.cosmetics.update(this.time, dt, this.atmosphere.night, this.effects, this.trying?.id === 'fireworks');
    for (const id of this.pictureQueue) { this.pictureQueue.delete(id); this.drawPicture(id); break; }
    this.effects.update(dt);
    this.post.watch();
    this.post.setMood(this.atmosphere.night, this.atmosphere.rain);
    const { night, rain } = this.atmosphere;
    this.fireflies.update(tgt, Math.max(0, night - 0.5) * 2 * (1 - rain) * (1 - this.atmosphere.season.autumn), pixels);
    this.lights?.render(this.renderer, tgt, this.controller.distance, Math.max(night, rain * 0.35) * 1.55, dt);
    this.post.render();
  }

  /** Flies the camera over a region: owned land from its near half, locked land at its sign. */
  /** Frames a building without selecting it. */
  lookAt(id: string) {
    if (!isCity(id) && !this.views.has(id)) return;
    const { position: [x, z], radius } = this.place(id);
    this.controller.flyTo(x, z, Math.max(34, radius * 6));
  }

  /** The opening story (v0.62): the city at dusk, then the drive to the village; null hands the view back to the farm. */
  private story: 'city' | 'ride' | null = null;
  setStory(shot: 'city' | 'ride' | null) {
    if (shot === this.story) return;
    this.story = shot;
    this.fleet.stopRide();
    if (shot === 'city') { this.atmosphere.setPhase(STORY_DUSK); this.controller.jumpTo(...STORY_VIEW); }
    else if (shot === 'ride') {
      this.atmosphere.setPhase(0.06);
      this.fleet.startRide(STORY_RIDE);
      this.controller.jumpTo(-90, 0, 40);
    } else this.controller.home();
  }
  /** How far the story's drive has come (0..1). */
  get storyShare(): number { return this.fleet.rideShare ?? 0; }
  private storyCamera() {
    if (this.story === 'city') this.controller.flyTo(STORY_VIEW[0] + Math.sin(this.time * 0.09) * 7, STORY_VIEW[1] + Math.cos(this.time * 0.07) * 4, STORY_VIEW[2]);
    const p = this.story === 'ride' ? this.fleet.anyTruck() : undefined;
    if (p) this.controller.flyTo(p.x + 3, p.z, 38); // looking a little ahead of the bonnet
  }

  /** The whole of Çınarkent. */
  lookAtCity() { this.controller.flyTo(-91, 0, 92); }
  crewWorldPos(): THREE.Vector3 | null { return this.city.crewPos(); }

  /** The board in the yard with the farm's name on it. */
  lookAtSign() {
    const [x, z] = DISTRICTS.find((d) => d.id === 'center')!.sign!;
    this.controller.flyTo(x, z, 30);
  }

  lookAtRegion(id: string) {
    const r = REGION_MAP[id];
    if (!r) return;
    this.select(null);
    if (id === 'home') { this.controller.home(); return; }
    if (id === CITY_REGION) { this.lookAtCity(); return; }
    const [x0, z0, x1, z1] = r.rect;
    const owned = this.game.regionOwned(id);
    if (owned) this.controller.flyTo((r.sign[0] * 2 + (x0 + x1) / 2) / 3, (r.sign[1] * 2 + (z0 + z1) / 2) / 3, 105);
    else this.controller.flyTo(r.sign[0], r.sign[1], 80);
  }

  /** Shows a land whether it is owned or not (v0.60); null puts its veil back and flies home. */
  visit(id: string | null) {
    this.world.regions.visit(id && !this.game.regionOwned(id) ? id : null);
    const b = this.game.cameraBounds(), r = id ? REGION_MAP[id] : null;
    if (r) {
      // the camera may roam the owned land and this one
      const [x0, z0, x1, z1] = r.view;
      this.controller.setBounds({ minX: Math.min(b.minX, x0), minZ: Math.min(b.minZ, z0), maxX: Math.max(b.maxX, x1), maxZ: Math.max(b.maxZ, z1) });
      this.select(null);
      this.controller.flyTo((r.rect[0] + r.rect[2]) / 2 + 4, (r.rect[1] + r.rect[3]) / 2 + 4, 92);
    } else { this.controller.setBounds(b); this.controller.home(); }
  }

  /** Label anchor for a region's "for sale" sign. */
  regionAnchor(id: string): THREE.Vector3 {
    const r = REGION_MAP[id];
    return new THREE.Vector3(r.sign[0], Math.max(0, terrainHeight(r.sign[0], r.sign[1])) + 4.6, r.sign[1]);
  }

  buildingIds(): string[] { return [...this.views.keys()]; }
  getDef(id: string) { return BUILDING_MAP[id]; }
}

/** The opening story: time of day and view of the city, and how long the drive takes. */
const STORY_DUSK = 0.7, STORY_VIEW: [number, number, number] = [-92, 0, 78], STORY_RIDE = 19;

/** A town building as it looks at `level`, for its card. */
function cityPicture(id: CityId, level: number): THREE.Group {
  const m = cityModel(id, cityTier(level), level);
  m.update?.(1, 0, {} as ViewInfo);
  return m.group;
}

/** Frees per-model GPU resources (instanced buffers, custom shader materials). Shared cache entries stay. */
function disposeModel(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) (m as THREE.SkinnedMesh).skeleton.dispose();
    if (m.geometry && !isSharedGeometry(m.geometry) && !isContactGeometry(m.geometry)) geos.add(m.geometry);
    for (const mt of Array.isArray(m.material) ? m.material : [m.material]) if (mt && !isSharedMaterial(mt) && !isContactMaterial(mt)) mats.add(mt);
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}
