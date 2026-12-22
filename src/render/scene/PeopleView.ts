import * as THREE from 'three';
import { BUILDINGS } from '../../data';
import { villagerLine, type ChatLine } from '../../game/chatter';
import { makeVillager, poseIdle, poseTalk, poseWalk, poseWave, walkPhase, type VillagerStyle } from '../models';
import { routeBetween } from '../world/roadGraph';
import { onCarriageway, sidewalkOffset } from '../world/sidewalk';
import { LegPath } from './truckMotion';
import { roadGround } from './FleetView';
import type { JunctionControl } from './junctionControl';
import type { FrameInfo, SceneContext } from './context';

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
  path: LegPath | null;
  to: string;
  s: number;
  speed: number;
  wait: number;
  kerb: number;
  phase: number;
  yaw: number;
  /** Side offset now (eases between the sidewalk and the door). */
  side: number;
  /** Where beside the door this villager stands (-1..1), so a crowd does not stack. */
  spot: number;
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
 * Villagers (v0.25): townsfolk walk on the sidewalks between the buildings of
 * the valley — to the market, the bakery, the mill — stop there a while and
 * walk on. Before stepping onto a road they wait at the kerb for an oncoming
 * vehicle; vehicles stop for anyone crossing. The crowd grows with the farm,
 * thins out at night, and opens umbrellas in the rain. Purely visual.
 */
export class PeopleView {
  private walkers: Walker[] = [];
  private paths = new Map<string, LegPath | null>();
  private rand = rng(20251225);
  private tmpV = new THREE.Vector3();
  private tmpH = new THREE.Vector3();
  private tmpT = new THREE.Vector3();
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
    return BUILDINGS.filter((b) => !b.region && s.buildings[b.id]?.built).map((b) => b.id);
  }

  private path(a: string, b: string): LegPath | null {
    const k = `${a}>${b}`;
    if (!this.paths.has(k)) {
      const r = routeBetween(a, b);
      this.paths.set(k, r.road && r.pts.length >= 2 ? new LegPath([{ pts: r.pts, rev: false }]) : null);
    }
    return this.paths.get(k)!;
  }

  private nextStop(w: Walker, places: string[]): void {
    for (let tries = 0; tries < 6; tries++) {
      const to = places[Math.floor(this.rand() * places.length)];
      if (to === w.at) continue;
      const p = this.path(w.at, to);
      if (!p || p.L < 6 || p.L > 140) continue;
      w.to = to; w.path = p; w.s = 0;
      return;
    }
    w.path = null; w.wait = 2 + this.rand() * 3;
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
      this.walkers.push({ key: `v${i}`, model, at, path: null, to: at, s: 0, speed: (STYLES[i % STYLES.length] === 'elder' ? 0.9 : 1.25) + this.rand() * 0.35, wait: this.rand() * 4, kerb: 0, phase: 0, yaw: 0, side: 0, spot: this.rand() * 2 - 1, say: null });
    }
    this.rain = f.rain; this.night = night;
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
    // a villager answering a tap stands still while the bubble is up
    if (w.say && this.listening === w.key) { this.stand(w, f.time); return; }
    // where the next step would land, on the sidewalk
    const sNext = Math.min(path.L, w.s + w.speed * f.dt * (w.kerb < 0 ? 1.35 : 1));
    const cur = this.place(path, w.s, w.side, w.spot);
    const nxt = this.place(path, sNext, w.side, w.spot);
    // near the doors the villager walks the yard drive itself: not a crossing
    const wasOn = cur.kerbside && onCarriageway(cur.x, cur.z), willOn = nxt.kerbside && onCarriageway(nxt.x, nxt.z);
    let go = true;
    if (!wasOn && willOn && w.kerb >= 0) {
      // about to step onto a road: wait while a vehicle is coming
      if (w.kerb < KERB_WAIT && this.junctions.vehicleComing(nxt.x, nxt.z, 9)) { w.kerb += f.dt; go = false; }
    }
    if (go) {
      w.s = sNext;
      w.side = nxt.side;
      w.kerb = willOn ? -1 : 0;
    }
    const p = go ? nxt : cur;
    if (willOn && go) this.junctions.walker(p.x, p.z);
    // too far away to make out: skip drawing (they keep walking)
    m.visible = !this.cam || Math.hypot(p.x - this.cam.x, p.z - this.cam.z, this.cam.y) < FAR;
    const dyaw = Math.atan2(Math.sin(p.yaw - w.yaw), Math.cos(p.yaw - w.yaw));
    w.yaw += dyaw * Math.min(1, f.dt * 8);
    m.position.set(p.x, roadGround(p.x, p.z) - 0.05, p.z);
    m.rotation.y = w.yaw;
    if (go) { w.phase += walkPhase(m, w.speed * f.dt); poseWalk(m, w.phase); }
    else this.stand(w, f.time);
    if (w.s >= path.L - 1e-3) {
      // arrived: pause at the door, then walk on
      w.at = w.to; w.path = null; w.kerb = 0;
      w.wait = 2 + this.rand() * 6;
    }
  }

  /** Standing: talks with the hands while a bubble is up, waves when waiting with a request. */
  private stand(w: Walker, time: number): void {
    if (w.say) poseTalk(w.model, time);
    else if (w.key === this.asker && this.ctx.game.state.requests.active) poseWave(w.model, time);
    else poseIdle(w.model, time);
  }

  /** A point `s` along the route, moved to the right-hand sidewalk (to the door near the ends). */
  private place(path: LegPath, s: number, prevSide: number, spot: number): { x: number; z: number; yaw: number; side: number; kerbside: boolean } {
    const c = path.pointAt(s, this.tmpV);
    const fr = path.frameAt(s, this.tmpT);
    const ends = Math.min(1, s / 2.5, (path.L - s) / 2.5);
    const e = Math.max(0, ends);
    const target = sidewalkOffset(c.x, c.z) * e + spot * 1.1 * (1 - e);
    // ease the offset so a change of road width does not make the villager jump
    const side = prevSide + (target - prevSide) * 0.25;
    return { x: c.x - fr.dir.z * side, z: c.z + fr.dir.x * side, yaw: Math.atan2(fr.dir.x, fr.dir.z), side, kerbside: ends >= 1 };
  }
}
