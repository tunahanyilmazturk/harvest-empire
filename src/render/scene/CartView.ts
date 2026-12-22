import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, PRODUCT_MAP } from '../../data';
import type { BuildingState } from '../../game/state';
import { CART } from '../../data';
import { cartCapacity, cartLeg, cartSource, hasCart, inputLimit } from '../../game/systems/carts';
import { PAL, mat } from '../materials';
import { makeCart } from '../models';
import { box } from '../geom';
import { routeBetween } from '../world/roadGraph';
import { LegPath, steerAngle, trail } from './truckMotion';
import type { JunctionControl } from './junctionControl';
import { roadGround } from './FleetView';
import type { FrameInfo, SceneContext } from './context';

const PAINT = [PAL.roofGreen, PAL.red, PAL.roofBlue, PAL.orange, PAL.yellow];
/** Sideways offset of the right-hand lane from the road centre. */
const LANE = 0.55;
/** Sacks per input stack beside the building, shown by how full its input heap is. */
const SACKS = 3;

interface View {
  id: string;
  cart: ReturnType<typeof makeCart>;
  heap: THREE.Group;
  stacks: { product: string; sacks: THREE.Mesh[] }[];
  key: string;
  path: LegPath | null;
  s: number;
  yaw: number;
  /** Headings of the two wagons. */
  tow: number;
  tow2: number;
  odo: number;
  tier: string;
}

const colorOf = (p: string) => parseInt(PRODUCT_MAP[p].color.slice(1), 16);

/**
 * Building carts (v0.21): each processing building's cart drives its trips
 * from the simulation along the road graph — out of the yard, on the
 * right-hand side of the road (so carts going opposite ways pass each
 * other), to the producing building, a pause while it loads, and home with
 * the wagon heaped in the colour of the goods. Beside each building a few
 * sacks show how full its input heap is.
 */
export class CartView {
  private views = new Map<string, View>();
  private paths = new Map<string, LegPath | null>();
  private tmpV = new THREE.Vector3();
  private tmpT = new THREE.Vector3();
  private tmpA = new THREE.Vector3();
  private rank = new Map<string, number>();

  constructor(private ctx: SceneContext, private junctions?: JunctionControl) {}

  clear(): void {
    for (const v of this.views.values()) { this.ctx.scene.remove(v.cart, v.heap); }
    this.views.clear();
  }

  /** Cart position (for tests and tags), or null. */
  worldPos(id: string): THREE.Vector3 | null {
    const v = this.views.get(id);
    return v ? v.cart.position.clone() : null;
  }

  private path(from: string, to: string): LegPath | null {
    const k = `${from}>${to}`;
    if (!this.paths.has(k)) {
      const r = routeBetween(from, to);
      this.paths.set(k, r.road && r.pts.length >= 2 ? new LegPath([{ pts: r.pts, rev: false }]) : null);
    }
    return this.paths.get(k)!;
  }

  private make(id: string, index: number): View {
    const cart = makeCart(PAINT[index % PAINT.length]);
    this.ctx.scene.add(cart);
    const heap = new THREE.Group();
    const stacks = BUILDING_MAP[id].recipe!.inputs.map((inp, i) => {
      const sacks: THREE.Mesh[] = [];
      for (let k = 0; k < SACKS; k++) {
        const m = box(0.5, 0.34, 0.62, mat(colorOf(inp.product)), (i - (BUILDING_MAP[id].recipe!.inputs.length - 1) / 2) * 0.62, k * 0.32, (k % 2) * 0.06);
        m.rotation.y = (k % 2 ? 0.25 : -0.15);
        heap.add(m);
        sacks.push(m);
      }
      return { product: inp.product, sacks };
    });
    // a pallet under the sacks
    heap.add(box(Math.max(0.8, stacks.length * 0.62 + 0.2), 0.1, 0.8, PAL.wood, 0, -0.1, 0));
    this.ctx.scene.add(heap);
    return { id, cart, heap, stacks, key: '', path: null, s: 0, yaw: 0, tow: 0, tow2: 0, odo: 0, tier: '' };
  }

  /** Where the cart parks at home: the start of a route out, facing the road. */
  private parking(id: string): { x: number; z: number; yaw: number } {
    const s = this.ctx.game.state;
    const r = routeBetween(id, cartSource(s, id, BUILDING_MAP[id].recipe!.inputs[0].product));
    const [a, b] = r.pts.length >= 2 ? [r.pts[0], r.pts[1]] : [r.pts[0], r.pts[0]];
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]) || 0;
    return { x: a[0], z: a[1], yaw };
  }

  update(f: FrameInfo): void {
    const s = this.ctx.game.state;
    let index = 0;
    // carts loading at the same building wait one behind the other
    this.rank.clear();
    const seen = new Map<string, number>();
    for (const def of BUILDINGS) {
      const c = s.buildings[def.id]?.cart;
      if (!c || !hasCart(def.id) || !s.buildings[def.id].built || c.phase !== 'load' || !c.src) continue;
      const n = seen.get(c.src) ?? 0;
      seen.set(c.src, n + 1);
      this.rank.set(def.id, n);
    }
    for (const def of BUILDINGS) {
      if (!hasCart(def.id)) continue;
      index++;
      const b = s.buildings[def.id];
      let v = this.views.get(def.id);
      if (!b?.built) {
        if (v) { this.ctx.scene.remove(v.cart, v.heap); this.views.delete(def.id); }
        continue;
      }
      if (!v) { v = this.make(def.id, index); this.views.set(def.id, v); }
      this.pose(v, b, f);
    }
  }

  private blocked(self: View, x: number, z: number, yaw: number): boolean {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (const o of this.views.values()) {
      if (o === self || !o.path || !o.cart.visible) continue;
      const dx = o.cart.position.x - x, dz = o.cart.position.z - z;
      const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      if (ahead > 0.4 && ahead < 4.2 && side < 0.8 && Math.cos(o.yaw - yaw) > 0.5) return true;
    }
    return false;
  }

  private pose(v: View, b: BuildingState, f: FrameInfo): void {
    const s = this.ctx.game.state;
    const c = b.cart;
    const id = v.id;
    const cart = v.cart;
    const prevX = cart.position.x, prevZ = cart.position.z;
    const tier = `${b.cartUp.speed},${b.cartUp.cap}`;
    if (tier !== v.tier) { v.tier = tier; cart.userData.setTier(b.cartUp.speed, b.cartUp.cap); }
    // heap beside the yard edge: sacks by how full each input is
    const park = this.parking(id);
    const sideX = Math.cos(park.yaw), sideZ = -Math.sin(park.yaw);
    v.heap.position.set(park.x + sideX * 1.5 - Math.sin(park.yaw) * 0.6, roadGround(park.x, park.z) + 0.1, park.z + sideZ * 1.5 - Math.cos(park.yaw) * 0.6);
    v.heap.rotation.y = park.yaw;
    for (const st of v.stacks) {
      const share = (b.input[st.product] ?? 0) / Math.max(1, inputLimit(s, id, st.product));
      const n = Math.ceil(Math.min(1, share) * SACKS - 0.05);
      st.sacks.forEach((m, k) => { m.visible = k < n; });
    }
    v.heap.visible = v.stacks.some((st) => st.sacks[0].visible);
    // the trip
    let path: LegPath | null = null, key = '', target = 0;
    if ((c.phase === 'out' || c.phase === 'load') && c.src) {
      path = this.path(id, c.src); key = `o${c.src}`;
      target = c.phase === 'load' || !path ? (path?.L ?? 0) : path.sAt(c.t / Math.max(0.01, cartLeg(s, id, c.src)));
    } else if (c.phase === 'back' && c.src) {
      path = this.path(c.src, id); key = `b${c.src}`;
      target = path ? path.sAt(c.t / Math.max(0.01, cartLeg(s, id, c.src))) : 0;
    }
    const offroad = c.phase !== 'idle' && c.phase !== 'unload' && !path;
    cart.visible = !offroad;
    let px: number, pz: number, yaw: number, lane = 0;
    if (!path) {
      px = park.x; pz = park.z; yaw = park.yaw;
      v.key = ''; v.path = null; v.s = 0;
    } else {
      if (v.key !== key) { v.key = key; v.path = path; v.s = f.dt >= 0.5 ? target : Math.min(target, 0.5); }
      const vNom = path.L / Math.max(0.2, cartLeg(s, id, c.src!));
      // a second cart at the same source stops a cart length short
      if (c.phase === 'load') target = Math.max(0, target - (this.rank.get(id) ?? 0) * 4.6);
      let next = target > v.s ? Math.min(target, v.s + Math.max(vNom * 2.5, 6) * f.dt) : v.s;
      if (Math.abs(target - v.s) > 30) next = target;
      else if (next > v.s) {
        // keep a gap to a cart ahead going the same way
        const fr = path.frameAt(next, this.tmpT);
        const q = path.pointAt(next, this.tmpV);
        const fy = Math.atan2(fr.dir.x, fr.dir.z);
        if (this.blocked(v, q.x - fr.dir.z * LANE, q.z + fr.dir.x * LANE, fy) || this.junctions?.walkerAhead(q.x - fr.dir.z * LANE, q.z + fr.dir.x * LANE, fy)) next = v.s;
        else if (this.junctions && f.dt < 0.5) {
          // give way at junctions
          const a = path.pointAt(v.s, this.tmpA);
          if (!this.junctions.allow(`c${id}`, a.x, a.z, q.x, q.z, fy)) next = v.s;
        }
      }
      v.s = next;
      const p = path.pointAt(v.s, this.tmpV);
      const fr = path.frameAt(v.s, this.tmpT);
      yaw = Math.atan2(fr.dir.x, fr.dir.z);
      lane = LANE * Math.min(1, fr.fromEnd / 3);
      px = p.x - fr.dir.z * lane; pz = p.z + fr.dir.x * lane;
    }
    // load in the wagon
    let n = 0, cap = 0, col = 0xf2c14e;
    for (const p in c.cargo) { n += c.cargo[p]; if (c.cargo[p] > 0) col = colorOf(p); }
    if (n > 0) for (const p in c.cargo) cap += cartCapacity(s, id, p);
    const loading = c.phase === 'load' ? Math.min(1, c.t / CART.loadSeconds) : c.phase === 'unload' ? 1 - Math.min(1, c.t / CART.unloadSeconds) : 1;
    cart.userData.setLoad(n > 0 ? Math.max(0.35, Math.min(1, n / Math.max(1, cap))) * loading : 0, col);
    const moved = Math.hypot(px - prevX, pz - prevZ);
    const go = moved > 1e-4 && moved < 5 ? 1 : 0;
    v.odo += moved * go;
    for (const w of cart.userData.wheels) w.rotation.x += (moved * go) / 0.32;
    const rough = f.stage >= 4 ? 0.01 : f.stage >= 2 ? 0.025 : 0.05;
    const bump = Math.sin(v.odo * 3.1) * rough * go;
    // ease the heading so turns at the ends of a leg don't snap
    const dyaw = Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw));
    const turned = dyaw * Math.min(1, f.dt * 10);
    v.yaw += turned;
    if (!go && !path) v.yaw = yaw;
    cart.userData.drive(go ? steerAngle(turned, moved, 1.1) : 0, !!path, f.time + v.odo);
    // wagons follow the tractor round the bend
    if (moved >= 5 || (!path && !go)) v.tow = v.tow2 = v.yaw;
    v.tow = trail(v.tow, v.yaw, moved * go, 1.3); v.tow2 = trail(v.tow2, v.tow, moved * go, 1.6);
    cart.userData.setTow(v.tow - v.yaw, v.tow2 - v.tow);
    cart.position.set(px, roadGround(px, pz) + bump, pz);
    if (path && cart.visible) this.junctions?.report(`c${id}`, px, pz, yaw, f.dt > 0 && moved / f.dt > 0.3);
    cart.rotation.set(0, v.yaw, 0);
    cart.rotateZ(Math.sin(v.odo * 2.3) * rough * 0.5 * go);
  }
}
