import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, COUNTRY_MAP, PRODUCT_MAP } from '../data';
import type { BuildingDef } from '../data';
import type { Game } from '../game/Game';
import { buildingProgress, buildingStatus, buildingTier, storageFill } from '../game/status';
import { shipCapacity, shipTripTime, trainCapacity, trainTripTime, vehicleCapacity, vehicleTripTime } from '../game/economy';
import type { VehicleState } from '../game/state';
import { Atmosphere } from './Atmosphere';
import { CameraController } from './CameraController';
import { Effects } from './Effects';
import { PostFX } from './PostFX';
import { contactShadows, isContactGeometry, isContactMaterial } from './contact';
import { HIT_MATERIAL, PAL, isSharedMaterial, mat } from './materials';
import { box, isSharedGeometry, roundSphere } from './geom';
import { MODEL_FACTORIES, constructionSite, makeCrossing, makeShip, makeTrain, makeTruck, LOCO_LEN, type BuildingModel, type CrossingModel, type TrainModel, type ViewInfo } from './models';
import { makeSkyMaterial, globalUniforms } from './shaders';
import { TRUCK_ROUTE, World, riverX, terrainHeight } from './World';
import { CITY_ROUTE, CROSSING, RAIL_X, TRUCK_BRIDGE } from './roads';
import { RAIL_END } from './railway';
import { BRIDGE_Z, bridgeDeckY } from './river';

interface BuildingView {
  def: BuildingDef;
  root: THREE.Group;
  model?: BuildingModel;
  site?: THREE.Group;
  key: string;
  hit: THREE.Mesh;
  bounce: number;
}

/** Cab colours of the pickups, so a fleet of them is easy to tell apart. */
const TRUCK_PAINT = [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen, PAL.yellow];

interface TruckView {
  group: ReturnType<typeof makeTruck>;
  model: number;
  odo: number;
  dust: number;
  /** Shown position along the path (may lag the simulation at the level crossing). */
  e?: number;
}

export interface ScreenPoint { x: number; y: number; visible: boolean }

/**
 * Owns the Three.js renderer, scene graph, camera and every visual that
 * mirrors game state. Reads state each frame and reacts to game events; it
 * never mutates game state itself.
 */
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
  /** One view per truck of the fleet (v0.14), keyed by vehicle id. */
  private trucks = new Map<number, TruckView>();
  /** Cached paths: `${slot}|${route}` → curve from that parking slot along the route. */
  private truckCurves = new Map<string, THREE.CatmullRomCurve3>();
  private train?: TrainModel;
  private trainWagons = -1;
  private trainSpeed = 0;
  private trainFront = 0;
  private crossing: CrossingModel;
  private crossingClosed = 0;
  /** Dust density by quality (fewer puffs on low). */
  private dustRate = 1;
  private ship?: ReturnType<typeof makeShip>;
  /** The river crate event (v0.13): a wooden crate drifting downstream. */
  private crate = makeRiverCrate();
  private crateId = 0;
  private shipTier = -1;
  private shipCurve: THREE.CatmullRomCurve3;
  private shipFlag = '';
  private selectRing: THREE.Mesh;
  private time = 0;
  private stage = 0;
  selected: string | null = null;
  private raycaster = new THREE.Raycaster();
  private tmpV = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, private game: Game, private quality: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality >= 1, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality >= 2 ? 2 : quality === 1 ? 1.5 : 1));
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
    this.crate.visible = false;
    this.scene.add(this.crate);

    const ringGeo = new THREE.RingGeometry(0.95, 1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.selectRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.6, depthWrite: false }));
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);

    this.crossing = makeCrossing(1.3);
    this.crossing.group.position.set(CROSSING[0], Math.max(0, terrainHeight(CROSSING[0], CROSSING[1])), CROSSING[1]);
    this.scene.add(this.crossing.group);
    // ship: from the port pier downstream (south) to the edge of the valley
    const pd = BUILDING_MAP.port;
    const pz = pd ? pd.position[1] : 37;
    const shipPts = [new THREE.Vector3(pd ? pd.position[0] + 10.7 : 34.7, 0, pz)];
    for (let z = pz + 8; z <= 118; z += 8) shipPts.push(new THREE.Vector3(riverX(z), 0, z));
    this.shipCurve = new THREE.CatmullRomCurve3(shipPts, false, 'centripetal');

    this.post = new PostFX(this.renderer, this.scene, this.camera, quality);

    this.controller = new CameraController(this.camera, canvas, { minX: -58, maxX: 62, minZ: -45, maxZ: 48 });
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
    root.position.set(def.position[0], 0, def.position[1]);
    root.rotation.y = def.rotation;
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(def.radius, def.radius, 7, 12), HIT_MATERIAL);
    hit.position.y = 3.5;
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
    const key = b.built ? `b${tier}s${v.def.kind === 'hq' ? s.stage : 0}` : status === 'buildable' ? 'site' : 'locked';
    if (key === v.key) return;
    const firstBuild = v.key !== '' && !v.key.startsWith('b') && key.startsWith('b');
    v.key = key;
    if (v.model) { v.root.remove(v.model.group); v.model.dispose?.(); disposeModel(v.model.group); v.model = undefined; }
    if (v.site) { v.root.remove(v.site); v.site = undefined; }
    if (b.built) {
      v.model = MODEL_FACTORIES[v.def.model](tier, s.stage, this.quality);
      const blobs = contactShadows(v.model.group);
      if (blobs) v.model.group.add(blobs);
      v.root.add(v.model.group);
    } else {
      v.site = constructionSite(v.def.radius, status === 'locked');
      v.root.add(v.site);
    }
    if (animate || firstBuild) {
      v.bounce = 1;
      this.effects.dust(v.root.position.clone(), v.def.radius);
    }
  }

  private syncAll() {
    for (const id of this.views.keys()) this.syncView(id);
    this.stage = this.game.state.stage;
    this.world.setStage(this.stage);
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
      if (tierChanged) { this.syncView(building, true); this.effects.sparkle(v.root.position.clone().setY(3), 40); }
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
    bus.on('stageUp', () => {
      this.syncAll();
      this.effects.confetti(this.views.get('farmhouse')!.root.position.clone().setY(4));
    });
    bus.on('crateClaimed', () => {
      const p = this.crate.position.clone();
      this.effects.coinBurst(p.clone().setY(0.6), 20);
      this.effects.sparkle(p.clone().setY(0.4), 26, 0x9fe3ff);
      this.effects.ring(p.clone().setY(-0.3), 1.6, 0xffffff);
    });
    bus.on('reset', () => { for (const v of this.views.values()) v.key = ''; this.syncAll(); this.clearTrucks(); this.trainWagons = -1; this.shipTier = -1; });
  }

  // ------------------------------------------------------------- picking ---

  pick(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects([...this.views.values()].map((v) => v.hit), false);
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
      const v = this.views.get(id)!;
      this.controller.flyTo(v.def.position[0], v.def.position[1], Math.max(28, v.def.radius * 5) * zoom, offset);
    }
  }

  anchor(id: string): THREE.Vector3 {
    const v = this.views.get(id)!;
    const y = v.model?.anchorY ?? 3.5;
    return this.tmpV.set(v.def.position[0], y, v.def.position[1]).clone();
  }

  project(world: THREE.Vector3): ScreenPoint {
    const p = world.clone().project(this.camera);
    const visible = p.z < 1 && p.x > -1.2 && p.x < 1.2 && p.y > -1.2 && p.y < 1.2;
    return { x: (p.x * 0.5 + 0.5) * this.canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * this.canvas.clientHeight, visible };
  }

  shipWorldPos(): THREE.Vector3 | null {
    return this.ship?.group.visible ? this.ship.group.position.clone().setY(4.2) : null;
  }

  /** Piles of the built waterside buildings standing in the river, in world space (foam in the water shader). */
  private waterside(): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = [];
    const s = this.game.state;
    const local: Record<string, [number, number, number][]> = {
      port: [[9.35, -0.95, 0.22], [9.35, 0.95, 0.22], [8.1, -0.95, 0.2], [8.1, 0.95, 0.2], [8.6, -2.6, 0.28]],
      fishing_pier: [[-1, 7.9, 0.2], [1, 7.9, 0.2], [-2.8, 7.3, 0.2], [2.8, 7.3, 0.2], [-1, 6.3, 0.18], [1, 6.3, 0.18]],
    };
    for (const [id, pts] of Object.entries(local)) {
      if (!s.buildings[id]?.built) continue;
      const d = BUILDING_MAP[id];
      const c = Math.cos(d.rotation), sn = Math.sin(d.rotation);
      for (const [lx, lz, r] of pts) {
        if (id === 'port' && lx === 8.6 && buildingTier(s, 'port') < 1) continue;
        out.push({ x: d.position[0] + lx * c + lz * sn, z: d.position[1] - lx * sn + lz * c, r });
      }
    }
    return out;
  }

  /** Label anchor above the drifting river crate, or null when there is none. */
  crateWorldPos(): THREE.Vector3 | null {
    return this.crate.visible ? this.crate.position.clone().setY(2) : null;
  }

  /** Path of a crate drifting downstream: enters south of the farm, leaves past the port. */
  private updateCrate() {
    const k = this.game.crateProgress();
    const id = this.game.state.river.crate?.id ?? 0;
    this.crate.visible = k !== null;
    if (k === null) return;
    if (id !== this.crateId) { this.crateId = id; this.crate.rotation.y = Math.random() * Math.PI; }
    const z = -24 + k * 52; // about 0.9 m/s past the farm, slow enough to tap on a phone
    // drift a little across the stream, but thread the middle arch of the bridge
    const x = riverX(z) + Math.sin(z * 0.13 + id) * 1.1 * THREE.MathUtils.smoothstep(Math.abs(z - BRIDGE_Z), 2, 9);
    this.crate.position.set(x, -0.42 + Math.sin(this.time * 1.8) * 0.06, z);
    this.crate.rotation.y += 0.004;
    this.crate.rotation.x = Math.sin(this.time * 1.3) * 0.08;
    this.crate.rotation.z = Math.cos(this.time * 1.1) * 0.08;
  }

  /** Where a truck is (for its cargo tag), or null when it has no view yet. */
  truckWorldPos(id: number): THREE.Vector3 | null {
    const v = this.trucks.get(id);
    return v ? v.group.position.clone().setY(3.2) : null;
  }

  /** The freight train's locomotive (for its tag), or null while it is off the map. */
  trainWorldPos(): THREE.Vector3 | null {
    return this.train?.group.visible ? this.train.group.position.clone().add(new THREE.Vector3(0, 4.6, -LOCO_LEN / 2)) : null;
  }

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

  private updateShip() {
    const s = this.game.state;
    const built = !!s.buildings.port?.built;
    if (!built) { if (this.ship) this.ship.group.visible = false; return; }
    const tier = buildingTier(s, 'port');
    if (tier !== this.shipTier) {
      if (this.ship) this.scene.remove(this.ship.group);
      this.ship = makeShip(tier);
      this.scene.add(this.ship.group);
      this.shipTier = tier;
      this.shipFlag = '';
    }
    const ship = this.ship!;
    ship.group.visible = true;
    const sh = s.ship;
    const trip = shipTripTime(s);
    let u = 0;
    if (sh.phase === 'out') u = Math.min(1, sh.t / (trip / 2));
    else if (sh.phase === 'back') u = Math.max(0, 1 - (sh.t - trip / 2) / (trip / 2));
    const e = u * u * (3 - 2 * u);
    const p = this.shipCurve.getPoint(e);
    const ahead = this.shipCurve.getPoint(Math.min(1, e + 0.01));
    const dir = ahead.sub(p);
    if (sh.phase === 'back') dir.negate();
    ship.group.position.set(p.x, -0.45 + Math.sin(this.time * 1.3) * 0.06, p.z);
    if (dir.lengthSq() > 1e-8) ship.group.rotation.y = Math.atan2(dir.x, dir.z);
    else ship.group.rotation.y = 0;
    ship.group.rotation.z = Math.sin(this.time * 0.9) * 0.02;
    // containers show the cargo while sailing out; at the pier they show what is waiting
    const cap = shipCapacity(s);
    let load = 0;
    if (sh.phase === 'out') load = Math.min(1, Object.values(sh.cargo).reduce((a, n) => a + n, 0) / cap);
    else if (sh.phase === 'idle') load = Math.min(1, Object.keys(s.inventory).reduce((a, k) => a + (s.sell[k] === 'export' ? s.inventory[k] : 0), 0) / cap);
    ship.setLoad(load);
    const flagKey = sh.country || 'tr';
    if (flagKey !== this.shipFlag) { ship.setFlag(COUNTRY_MAP[flagKey]?.colors ?? ['#E30A17', '#FFFFFF', '#E30A17']); this.shipFlag = flagKey; }
    ship.update(this.time, sh.phase !== 'idle');
  }

  private clearTrucks() {
    for (const v of this.trucks.values()) this.scene.remove(v.group);
    this.trucks.clear();
  }

  /** Path from a parking slot in the depot yard along a route (market or city). */
  private truckCurve(slot: number, route: 'market' | 'city'): THREE.CatmullRomCurve3 {
    const key = `${slot}|${route}`;
    let c = this.truckCurves.get(key);
    if (!c) {
      const pts = route === 'city' ? CITY_ROUTE : TRUCK_ROUTE;
      // slots side by side in front of the garage, across the drive
      const off = [0, -2.1, 2.1, -4.0, 4.0][slot] ?? 0;
      const first: [number, number] = [pts[0][0] + off * 0.98, pts[0][1] - off * 0.2 + Math.abs(off) * 0.12];
      c = new THREE.CatmullRomCurve3([first, ...pts.slice(1)].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
      this.truckCurves.set(key, c);
    }
    return c;
  }

  /** Curve parameters of the stop lines on either side of the level crossing. */
  private crossingStops(curve: THREE.CatmullRomCurve3): [number, number] {
    const c = curve as THREE.CatmullRomCurve3 & { stops?: [number, number] };
    if (!c.stops) {
      let out = 0, back = 1;
      for (let i = 0; i <= 2000; i++) {
        const k = i / 2000, p = curve.getPoint(k);
        if (Math.abs(p.z - CROSSING[1]) > 3) continue;
        if (p.x > CROSSING[0] + 4.6) out = k; // last point before the farm-side stop line
        if (p.x < CROSSING[0] - 4.6 && back === 1) back = k; // first point past the hill-side stop line
      }
      c.stops = [out, back];
    }
    return c.stops;
  }

  private updateTrucks(dt: number) {
    const s = this.game.state;
    const alive = new Set<number>();
    s.fleet.forEach((veh, slot) => {
      alive.add(veh.id);
      let view = this.trucks.get(veh.id);
      const model = [0, 1, 3, 4][veh.cls] ?? 0;
      if (!view || view.model !== model) {
        if (view) this.scene.remove(view.group);
        const group = makeTruck(model, model === 0 ? TRUCK_PAINT[slot % TRUCK_PAINT.length] : undefined);
        group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
        this.scene.add(group);
        view = { group, model, odo: view?.odo ?? 0, dust: 0, e: view?.e };
        this.trucks.set(veh.id, view);
      }
      this.updateTruck(veh, slot, view, dt);
    });
    for (const [id, v] of this.trucks) if (!alive.has(id)) { this.scene.remove(v.group); this.trucks.delete(id); }
  }

  private updateTruck(t: VehicleState, slot: number, view: TruckView, dt: number) {
    const s = this.game.state;
    const route = t.job ? 'market' : t.route;
    const curve = this.truckCurve(slot, route);
    const trip = vehicleTripTime(s, t);
    let u = 0; // 0 = depot, 1 = market / edge of the map
    if (t.phase === 'out') u = Math.min(1, t.t / (trip / 2));
    else if (t.phase === 'back') u = Math.max(0, 1 - (t.t - trip / 2) / (trip / 2));
    // ease at both ends
    let e = u * u * (3 - 2 * u);
    // city trucks wait at the level crossing while the barriers are down, then catch up
    if (route === 'city' && t.phase !== 'idle') {
      const [sOut, sIn] = this.crossingStops(curve);
      const prev = view.e ?? e;
      const blocked = this.crossingClosed > 0.05;
      let target = e;
      if (blocked && t.phase === 'out' && prev <= sOut + 1e-4 && e > sOut) target = sOut;
      if (blocked && t.phase === 'back' && prev >= sIn - 1e-4 && e < sIn) target = sIn;
      const lag = target - prev;
      const step = Math.max(Math.abs(lag) * Math.min(1, dt * 1.5), dt * 0.012);
      e = Math.abs(lag) <= step ? target : prev + Math.sign(lag) * step;
    }
    view.e = e;
    const p = curve.getPoint(e);
    const tan = curve.getTangent(e);
    const dir = t.phase === 'back' ? tan.clone().negate() : tan;
    const truck = view.group;
    // keep to the right-hand lane so trucks pass each other instead of overlapping
    const lane = t.phase === 'idle' ? 0 : 0.55 * Math.min(1, e * 12, (1 - e) * 12);
    p.x += -dir.z * lane; p.z += dir.x * lane;
    const prevX = truck.position.x, prevZ = truck.position.z;
    // bridge deck height, otherwise follow the (levelled) ground
    const bridgeX = TRUCK_ROUTE[TRUCK_BRIDGE[0]][0], bridgeX2 = TRUCK_ROUTE[TRUCK_BRIDGE[1]][0];
    const onBridge = route === 'market' && p.x > bridgeX - 0.5 && p.x < bridgeX2 + 0.5;
    const ground = onBridge ? Math.max(bridgeDeckY(p.x), Math.max(0, terrainHeight(p.x, p.z)) + 0.05) : Math.max(0, terrainHeight(p.x, p.z)) + 0.05;
    if (dir.lengthSq() > 1e-6 && t.phase !== 'idle') truck.rotation.y = Math.atan2(dir.x, dir.z);
    else if (t.phase === 'idle') { const q = curve.getPoint(0.02); truck.rotation.y = Math.atan2(q.x - p.x, q.z - p.z); }
    const moved = Math.hypot(p.x - prevX, p.z - prevZ);
    view.odo += moved;
    for (const w of truck.userData.wheels) w.rotation.x += moved / 0.32;
    truck.userData.cargo.visible = t.phase === 'out';
    // suspension: bumps keyed to distance travelled, rougher on dirt than on cobbles or asphalt
    const style = this.stage >= 4 || onBridge ? 0 : this.stage >= 2 ? 1 : 2;
    const rough = [0.012, 0.03, 0.06][style];
    const o = view.odo;
    const go = moved > 1e-4 && moved < 5 ? 1 : 0;
    const bump = (Math.sin(o * 2.9) * 0.6 + Math.sin(o * 7.3 + 1.3) * 0.4) * rough * go;
    truck.position.set(p.x, ground + bump, p.z);
    truck.rotation.z = (Math.sin(o * 2.1 + 0.7) * 0.5 + Math.sin(o * 5.7) * 0.5) * rough * 0.6 * go;
    truck.rotation.x = Math.sin(o * 3.4 + 2.1) * rough * 0.4 * go;
    // dust from the rear wheels on dirt (a little on cobbles), none when the road is wet
    const speed = dt > 0 && go ? moved / dt : 0;
    const rate = [0, 0.35, 1][style] * (1 - this.atmosphere.rain) * this.dustRate;
    if (rate > 0 && speed > 0.8) {
      view.dust += speed * dt * rate * 1.6;
      const fx = Math.sin(truck.rotation.y), fz = Math.cos(truck.rotation.y);
      while (view.dust >= 1) {
        view.dust -= 1;
        for (const sideX of [-0.75, 0.75]) {
          // rear axle, just behind the truck
          this.tmpV.set(p.x - fx * 1.5 + fz * sideX, ground + 0.25, p.z - fz * 1.5 - fx * sideX);
          this.effects.wheelDust(this.tmpV, fx, fz, speed, style === 2 ? 0xd6b98a : 0xd9cfb8, style === 2 ? 1 : 0.7);
        }
      }
    }
    void vehicleCapacity;
  }

  /**
   * Freight train: parked at the platform with its nose just short of the level crossing,
   * it pulls out north (+z) towards the city and comes back from the south, as if
   * round a loop. The barriers come down while any part of it is near the crossing.
   */
  private updateTrain(dt: number) {
    const s = this.game.state;
    const built = !!s.buildings.rail_station?.built;
    const wagons = built ? 3 + Math.min(3, buildingTier(s, 'rail_station')) : 0;
    if (wagons !== this.trainWagons) {
      if (this.train) this.scene.remove(this.train.group);
      this.train = built ? makeTrain(wagons) : undefined;
      if (this.train) this.scene.add(this.train.group);
      this.trainWagons = wagons;
    }
    const tr = s.train;
    let closed = 0;
    if (this.train) {
      const stop = CROSSING[1] - 3.6;
      const far = RAIL_END + this.train.length + 40;
      const trip = trainTripTime(s);
      let front = stop;
      if (tr.phase === 'out') { const u = Math.min(1, tr.t / (trip / 2)); front = stop + (far - stop) * u * u; }
      else if (tr.phase === 'back') { const u = Math.min(1, (tr.t - trip / 2) / (trip / 2)); front = stop - (far + stop) * (1 - u) * (1 - u); }
      const moved = front - this.trainFront;
      this.trainFront = front;
      this.trainSpeed = dt > 0 && Math.abs(moved) < 30 ? moved / dt : 0;
      const g = this.train.group;
      const tail = front - this.train.length;
      g.visible = tail < RAIL_END && front > -RAIL_END;
      g.position.set(RAIL_X, Math.max(0, terrainHeight(RAIL_X, front)), front);
      const load = tr.phase === 'out' ? Object.values(tr.cargo).reduce((a, n) => a + n, 0) / Math.max(1, trainCapacity(s))
        : tr.phase === 'idle' ? Object.keys(s.inventory).reduce((a, k) => a + (s.sell[k] === 'rail' ? s.inventory[k] : 0), 0) / Math.max(1, trainCapacity(s)) : 0;
      this.train.setLoad(Math.min(1, load));
      this.train.update(this.time, this.trainSpeed);
      const near = tail - 5 < CROSSING[1] && front + 16 > CROSSING[1];
      closed = tr.phase !== 'idle' && near ? 1 : 0;
    }
    // barriers move over about a second and a half
    this.crossingClosed += Math.sign(closed - this.crossingClosed) * Math.min(Math.abs(closed - this.crossingClosed), dt / 1.5);
    this.crossing.update(this.time, this.crossingClosed);
  }

  /** Dust from vehicles inside building models (the field tractor) on soil. */
  private updateDusters(dt: number) {
    if (dt <= 0) return;
    const wet = 1 - this.atmosphere.rain;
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

  render(dt: number) {
    this.time += dt;
    globalUniforms.uTime.value = this.time;
    const s = this.game.state;
    if (s.stage !== this.stage) this.syncAll();
    this.controller.update(dt);

    // sun follows the view so shadows stay crisp where the player looks
    const tgt = this.controller.target;
    const ext = THREE.MathUtils.clamp(this.controller.distance * 0.75, 25, 80);
    const cam = this.sun.shadow.camera;
    if (cam.right !== ext) { cam.left = -ext; cam.right = ext; cam.top = ext; cam.bottom = -ext; cam.near = 1; cam.far = 220; cam.updateProjectionMatrix(); }
    this.atmosphere.enabled = s.settings.dayNight !== false;
    this.atmosphere.update(dt, tgt);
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
      const v = this.views.get(this.selected)!;
      this.selectRing.visible = true;
      this.selectRing.position.set(v.def.position[0], 0.25, v.def.position[1]);
      this.selectRing.scale.setScalar(v.def.radius * (1.05 + Math.sin(this.time * 4) * 0.03));
    } else this.selectRing.visible = false;

    this.updateTrucks(dt);
    this.updateTrain(dt);
    this.updateDusters(dt);
    this.updateShip();
    this.updateCrate();
    this.world.river.setWaterside(this.waterside());
    this.world.update(this.time, dt, this.camera.position, this.controller.target);
    this.effects.update(dt);
    this.post.watch();
    this.post.setMood(this.atmosphere.night, this.atmosphere.rain);
    this.post.render();
  }

  buildingIds(): string[] { return [...this.views.keys()]; }
  getDef(id: string) { return BUILDING_MAP[id]; }
}

/** A small floating crate with a rope and a bright buoy so it reads on the water from afar. */
function makeRiverCrate(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.9, 0.7, 0.9, PAL.woodLight, 0, -0.25, 0));
  for (const y of [-0.2, 0.35]) g.add(box(0.94, 0.1, 0.94, PAL.woodDark, 0, y, 0));
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) g.add(box(0.1, 0.72, 0.1, PAL.woodDark, x, -0.26, z));
  g.add(box(0.5, 0.08, 0.5, PAL.gold, 0, 0.45, 0), roundSphere(0.16, mat(PAL.red, { emissive: 0x401010 }), 0.55, 0.05, 0.4, 8));
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Frees per-model GPU resources (instanced buffers, custom shader materials). Shared cache entries stay. */
function disposeModel(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose();
    if (m.geometry && !isSharedGeometry(m.geometry) && !isContactGeometry(m.geometry)) geos.add(m.geometry);
    for (const mt of Array.isArray(m.material) ? m.material : [m.material]) if (mt && !isSharedMaterial(mt) && !isContactMaterial(mt)) mats.add(mt);
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}
