import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, CITY, CITY_MAP, type CityId } from '../../data';
import { villagerLine, type ChatLine } from '../../game/chatter';
import { makeVillager, poseIdle, poseTalk, poseWalk, poseWave, walkPhase, type VillagerStyle } from '../models';
import { doorSpots, onRoad, walkable, walkBetween, walkKnown, type Walk } from '../world/footpaths';
import { roadGround } from './FleetView';
import type { JunctionControl } from './junctionControl';
import type { FrameInfo, SceneContext } from './context';

const posOf = (id: string) => (BUILDING_MAP[id] ?? CITY_MAP[id as CityId]).position;
const STYLES: VillagerStyle[] = ['farmer', 'scarf', 'elder', 'kid', 'farmer', 'scarf'];
/** Most villagers that walk about. */
export const MAX_VILLAGERS = 24;
/** A villager waits at the kerb at most this long, then crosses (vehicles stop for them). */
const KERB_WAIT = 6;
/** Villagers further than this from the camera are not drawn. */
const FAR = 120;

/** How many villagers are about: more as the farm grows, few at night. */
export function villagerCount(stage: number, built: number, night: number): number {
  const n = Math.min(MAX_VILLAGERS, 3 + stage * 2 + Math.floor(built / 2));
  return night > 0.6 ? Math.ceil(n * 0.25) : n;
}

interface Walker {
  key: string;
  model: ReturnType<typeof makeVillager>;
  at: string;
  path: Walk | null;
  to: string;
  s: number;
  speed: number;
  wait: number;
  kerb: number;
  phase: number;
  yaw: number;
  /** Sideways step to the right of the path now (keeps right, and steps round others). */
  side: number;
  /** Which place near the building they stand on or walk to, so a crowd does not stack. */
  spot: number;
  /** Seconds they have been standing behind someone. */
  stuck: number;
  /** Speech bubble shown now (v0.26) and how long it stays. */
  say: (ChatLine & { t: number }) | null;
}

/** A speech bubble for the overlay. */
export interface Speech { key: string; pos: THREE.Vector3; text: string; focus?: string }

/** What the asker says when the goods arrive, or when nobody brought them. */
const THANKS = ['Eline sağlık, bereketli olsun!', 'Sağ ol evladım, Allah ne muradın varsa versin.', 'Tam da lazımdı, çok teşekkürler!', 'Helal olsun, bahşişin benden!'];
const GAVE_UP = ['Neyse, başka zaman artık…', 'Pazardan alırım ben de.', 'Bugün de olmadı, hayırlısı.'];

/** Seconds a bubble stays up: by length, longer when tapped. */
const sayTime = (text: string, tap: boolean) => Math.min(7, 2.5 + text.length * 0.045) + (tap ? 1.5 : 0);
/** Unprompted bubbles at once, and how close the camera has to be to hear them. */
const MAX_CHATTER = 2;
const HEAR = 60;

/** Simple deterministic random so a reload looks the same. */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; };
}

/**
 * Villagers (v0.25, own footpaths since v0.52): townsfolk walk beside the roads
 * and across the square, round everything that stands there, between the buildings of
 * the valley — to the market, the bakery, the mill — stop there a while and
 * walk on. Before stepping onto a road they wait at the kerb for an oncoming
 * vehicle; vehicles stop for anyone crossing. The crowd grows with the farm,
 * thins out at night, and opens umbrellas in the rain. Purely visual.
 */
export class PeopleView {
  private walkers: Walker[] = [];
  /** One new walk is worked out per frame at most. */
  private planned = false;
  private rand = rng(20251225);
  private tmpH = new THREE.Vector3();
  private cam: THREE.Vector3 | null = null;
  /** The villager the player tapped last (stands still while talking). */
  private listening = '';
  private chatT = 4;
  private rain = 0;
  private night = 0;
  /** The villager carrying the current request (v0.32), by walker key. */
  private asker = '';
  /** Where the last asker stood when their request ended (for the reward float). */
  lastAsk: THREE.Vector3 | null = null;
  /** A building finished a moment ago, for "congratulations" lines. */
  private recent: { id: string; t: number } | null = null;

  constructor(private ctx: SceneContext, private junctions: JunctionControl) {
    ctx.game.bus.on('built', ({ building }) => { this.recent = { id: building, t: 90 }; });
    ctx.game.bus.on('requestDelivered', () => this.thank(THANKS));
    ctx.game.bus.on('requestMissed', () => this.thank(GAVE_UP));
  }

  /** The asker's last words when the request ends, then someone else may ask next time. */
  private thank(lines: string[]): void {
    const w = this.walkers.find((x) => x.key === this.asker);
    this.asker = '';
    this.lastAsk = w && w.model.visible ? w.model.position.clone().setY(w.model.position.y + 1.75 * w.model.scale.y) : null;
    if (!w || !w.model.visible) return;
    const text = lines[Math.floor(this.rand() * lines.length)];
    w.say = { text, t: sayTime(text, false) };
  }

  /**
   * The villager asking for something now: one of the right look (so the name fits),
   * near the camera if possible. Kept until the request ends or they leave the screen.
   */
  private askerWalker(onScreen?: (p: THREE.Vector3) => boolean): Walker | null {
    const q = this.ctx.game.state.requests.active;
    if (!q) { this.asker = ''; return null; }
    const seen = (x: Walker) => x.model.visible && (!onScreen || onScreen(this.head(x)));
    const cur = this.walkers.find((x) => x.key === this.asker);
    if (cur && seen(cur)) return cur;
    // the asker walked off screen (or there is none yet): someone in view takes the request over
    const vis = this.walkers.filter(seen);
    const same = vis.filter((x) => x.model.userData.style === q.style);
    const cam = this.cam;
    const dist = (x: Walker) => cam ? Math.hypot(x.model.position.x - cam.x, x.model.position.z - cam.z) : 0;
    const w = (same.length ? same : vis).sort((a, b) => dist(a) - dist(b))[0] ?? (cur?.model.visible ? cur : undefined);
    this.asker = w?.key ?? '';
    if (w) w.say = null;
    return w ?? null;
  }

  private head(w: Walker): THREE.Vector3 {
    return this.tmpH.copy(w.model.position).setY(w.model.position.y + 1.75 * w.model.scale.y);
  }

  /** Above the head of the villager with a request, or null. */
  requestPos(onScreen?: (p: THREE.Vector3) => boolean): THREE.Vector3 | null {
    const w = this.askerWalker(onScreen);
    return w ? w.model.position.clone().setY(w.model.position.y + 1.75 * w.model.scale.y) : null;
  }

  /** Whether villager `i` is the one with the request. */
  isAsker(i: number): boolean {
    return !!this.asker && this.walkers[i]?.key === this.asker && !!this.ctx.game.state.requests.active;
  }

  /** Villagers speaking now, with the point above their heads. */
  speeches(): Speech[] {
    const out: Speech[] = [];
    for (const w of this.walkers) {
      if (!w.say || !w.model.visible || (w.key === this.asker && this.ctx.game.state.requests.active)) continue;
      out.push({ key: w.key, pos: w.model.position.clone().setY(w.model.position.y + 1.75 * w.model.scale.y), text: w.say.text, focus: w.say.focus });
    }
    return out;
  }

  /** Visible villagers' heads (for tap picking). */
  heads(): { index: number; pos: THREE.Vector3 }[] {
    return this.walkers.map((w, index) => ({ index, w })).filter(({ w }) => w.model.visible)
      .map(({ index, w }) => ({ index, pos: w.model.position.clone().setY(w.model.position.y + 0.9 * w.model.scale.y) }));
  }

  /** Make villager `i` speak: a tip when tapped, small talk otherwise. */
  say(i: number, tap: boolean): ChatLine | null {
    const w = this.walkers[i];
    if (!w) return null;
    const line = villagerLine(this.ctx.game.state, {
      style: w.model.userData.style, at: w.path ? w.to : w.at, rain: this.rain, night: this.night, tap,
      recent: this.recent?.id ?? null, rand: this.rand,
    });
    // a tapped villager stops a moment to talk
    w.say = { ...line, t: sayTime(line.text, tap) };
    if (tap) this.listening = w.key;
    return line;
  }

  /** Every few seconds a villager near the camera says something. */
  private chatter(dt: number): void {
    for (const w of this.walkers) if (w.say && (w.say.t -= dt) <= 0) { w.say = null; if (this.listening === w.key) this.listening = ''; }
    if (this.recent && (this.recent.t -= dt) <= 0) this.recent = null;
    if ((this.chatT -= dt) > 0) return;
    this.chatT = 5 + this.rand() * 7;
    if (this.walkers.filter((w) => w.say).length >= MAX_CHATTER || !this.cam) return;
    const cam = this.cam;
    const near = this.walkers.map((w, i) => ({ w, i })).filter(({ w }) => w.model.visible && !w.say && w.key !== this.asker && Math.hypot(w.model.position.x - cam.x, w.model.position.z - cam.z, cam.y) < HEAR);
    if (!near.length) return;
    this.say(near[Math.floor(this.rand() * near.length)].i, false);
  }

  clear(): void {
    for (const w of this.walkers) this.ctx.scene.remove(w.model);
    this.walkers = [];
  }

  /** Built buildings in the home valley with a road route: the places villagers visit. */
  private places(): string[] {
    const s = this.ctx.game.state;
    return BUILDINGS.filter((b) => !b.region && s.buildings[b.id]?.built).map((b) => b.id).concat(CITY.filter((c) => s.city.levels[c.id] > 0).map((c) => c.id));
  }

  /** A place near building `id` nobody stands on or heads for. */
  private freeSpot(id: string): number {
    const n = doorSpots(id).length;
    const free = [...Array(n).keys()].filter((k) => !this.walkers.some((o) => (o.path ? o.to : o.at) === id && o.spot === k));
    return free.length ? free[Math.floor(this.rand() * free.length)] : -1;
  }

  private nextStop(w: Walker, places: string[]): void {
    w.path = null; w.wait = 2 + this.rand() * 3;
    for (let tries = 0; tries < 6; tries++) {
      const to = places[Math.floor(this.rand() * places.length)];
      if (to === w.at) continue;
      const [ax, az] = posOf(w.at), [bx, bz] = posOf(to);
      if (Math.hypot(ax - bx, az - bz) > 60) continue;
      const spot = this.freeSpot(to);
      if (spot < 0) continue;
      if (!walkKnown(w.at, w.spot, to, spot)) {
        if (this.planned) { w.wait = 0.05; return; }
        this.planned = true;
      }
      const p = walkBetween(w.at, w.spot, to, spot);
      if (!p || p.L < 3 || p.L > 140) continue;
      w.to = to; w.spot = spot; w.path = p; w.s = 0; w.kerb = 0; w.stuck = 0;
      return;
    }
  }

  update(f: FrameInfo, night: number, cam?: THREE.Vector3): void {
    this.cam = cam ?? null;
    const s = this.ctx.game.state;
    const places = this.places();
    const want = places.length < 2 ? 0 : villagerCount(s.stage, places.length, night);
    // grow the crowd up to the day's count; extra villagers go home at their next stop
    while (this.walkers.length < Math.min(MAX_VILLAGERS, places.length < 2 ? 0 : villagerCount(s.stage, places.length, 0))) {
      const i = this.walkers.length;
      const model = makeVillager(STYLES[i % STYLES.length], this.rand());
      model.visible = false;
      this.ctx.scene.add(model);
      const at = places[Math.floor(this.rand() * places.length)];
      this.walkers.push({ key: `v${i}`, model, at, path: null, to: at, s: 0, speed: (STYLES[i % STYLES.length] === 'elder' ? 0.9 : 1.25) + this.rand() * 0.35, wait: this.rand() * 4, kerb: 0, phase: 0, yaw: 0, side: 0, spot: Math.max(0, this.freeSpot(at)), stuck: 0, say: null });
    }
    this.rain = f.rain; this.night = night; this.planned = false;
    this.walkers.forEach((w, i) => this.step(w, i < want, places, f));
    this.chatter(f.dt);
  }

  private step(w: Walker, active: boolean, places: string[], f: FrameInfo): void {
    const m = w.model;
    m.userData.umbrella.visible = f.rain > 0.35;
    if (!places.includes(w.at)) { w.at = places[0]; w.path = null; }
    if (!w.path) {
      // standing at a building (or at home when not active)
      if (!active) { m.visible = false; return; }
      // the villager with a request waits where they are, so they are easy to find
      w.wait = w.key === this.asker && this.ctx.game.state.requests.active ? Math.max(w.wait - f.dt, 0.5) : w.wait - f.dt;
      if (w.wait > 0 && m.visible) { this.stand(w, f.time); return; }
      if (w.wait > 0) return;
      this.nextStop(w, places);
      if (!w.path) return;
    }
    const path = w.path;
    const cur = path.point(w.s);
    const here = { x: w.model.position.x, z: w.model.position.z };
    const wasOn = w.kerb < 0;
    // a villager answering a tap stands still while the bubble is up (but never on the road)
    if (w.say && this.listening === w.key && !wasOn && w.s > 0) { this.stand(w, f.time); return; }
    // keep right, step round anyone in the way
    const ahead = w.s > 0 ? this.ahead(w, here.x, here.z, cur.dx, cur.dz) : null;
    let want = 0.28;
    if (ahead) want = ahead.side > 0 ? w.side + ahead.side - 0.75 : w.side + ahead.side + 0.75;
    const sNext = Math.min(path.L, w.s + w.speed * f.dt * (wasOn ? 1.35 : 1));
    const nxt = path.point(sNext);
    const ends = Math.min(1, sNext, path.L - sNext);
    want *= Math.max(0, ends);
    // the path itself keeps clear of everything: only step aside where there is room, never onto the road
    const wx = nxt.x - nxt.dz * want, wz = nxt.z + nxt.dx * want;
    if (!walkable(wx, wz) || (onRoad(wx, wz) && !onRoad(nxt.x, nxt.z))) want = 0;
    const side = w.side + (want - w.side) * Math.min(1, f.dt * 6);
    let nx = nxt.x - nxt.dz * side, nz = nxt.z + nxt.dx * side;
    if (w.s > 0 || m.visible) {
      // at a corner the side step turns with the path: walk it, don't jump
      const d = Math.hypot(nx - here.x, nz - here.z), max = w.speed * f.dt * 2.2;
      if (d > max) { nx = here.x + ((nx - here.x) * max) / d; nz = here.z + ((nz - here.z) * max) / d; }
    }
    const willOn = onRoad(nxt.x, nxt.z);
    let go = true;
    if (!wasOn && willOn) {
      // about to step onto a road: let traffic pass, but not for ever (vehicles then stop)
      if (this.junctions.vehicleComing(nx, nz, w.kerb < KERB_WAIT ? 9 : 3.4)) { w.kerb += f.dt; go = false; }
    } else if (!wasOn && ahead && ahead.d < 0.6 && w.stuck < 1.5) { w.stuck += f.dt; go = false; }
    // never into the side of a vehicle that stands or passes there
    if (go && w.s > 0 && this.junctions.vehicleAt(nx, nz) && !this.junctions.vehicleAt(here.x, here.z) && (!wasOn || w.stuck < 2.5)) { w.stuck += f.dt; go = false; }
    if (go) {
      w.s = sNext; w.side = side;
      w.kerb = willOn ? -1 : 0;
      if (!ahead) w.stuck = 0;
    }
    if (w.kerb < 0) this.junctions.walker(go ? nx : here.x, go ? nz : here.z, !go);
    const px = go || w.s === 0 ? nx : here.x, pz = go || w.s === 0 ? nz : here.z;
    // too far away to make out: skip drawing (they keep walking)
    m.visible = !this.cam || Math.hypot(px - this.cam.x, pz - this.cam.z, this.cam.y) < FAR;
    const yaw = Math.atan2(nxt.dx, nxt.dz);
    w.yaw += Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw)) * Math.min(1, f.dt * 8);
    m.position.set(px, roadGround(px, pz) - 0.05, pz);
    m.rotation.y = w.yaw;
    if (go) { w.phase += walkPhase(m, w.speed * f.dt); poseWalk(m, w.phase); }
    else this.stand(w, f.time);
    if (w.s >= path.L - 1e-3) {
      // arrived: pause at the door, then walk on
      w.at = w.to; w.path = null; w.kerb = 0;
      w.wait = 2 + this.rand() * 6;
    }
  }

  /** The nearest villager right in front (within 1.4 units), and how far to the right they are. */
  private ahead(w: Walker, x: number, z: number, dx: number, dz: number): { d: number; side: number } | null {
    let best: { d: number; side: number } | null = null;
    for (const o of this.walkers) {
      if (o === w || !o.model.visible) continue;
      const ox = o.model.position.x - x, oz = o.model.position.z - z;
      const fwd = ox * dx + oz * dz, side = oz * dx - ox * dz;
      if (fwd > 0.05 && fwd < 1.4 && Math.abs(side) < 0.55 && (!best || fwd < best.d)) best = { d: fwd, side };
    }
    return best;
  }

  /** Standing: talks with the hands while a bubble is up, waves when waiting with a request. */
  private stand(w: Walker, time: number): void {
    if (w.say) poseTalk(w.model, time);
    else if (w.key === this.asker && this.ctx.game.state.requests.active) poseWave(w.model, time);
    else poseIdle(w.model, time);
  }
}
