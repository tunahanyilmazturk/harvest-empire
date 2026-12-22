import * as THREE from 'three';
import { box, cone, cyl, group, panel, sphere } from '../geom';
import { mat, PAL } from '../materials';
import { surfaceQuality } from '../surface';
import { bake } from './rig';
import type { ViewInfo } from './types';

/**
 * What makes buildings move (v0.38): doors, gears, belts, roof vents, stirrers,
 * hoists, flags, spray and gauges. A model makes one `Machinery`, adds parts to
 * it and calls `update` first in its own update. Machines run on `clock`, which
 * speeds up and runs down with `power`, so nothing starts or stops dead.
 * Low quality keeps the parts but leaves the purely decorative ones standing.
 */

const smooth = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
const noise = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
/** Marks a part as moving, so `mergeStatic` leaves it alone. */
const moving = <T extends THREE.Object3D>(o: T): T => { o.userData.moving = true; return o; };
const noShadow = <T extends THREE.Object3D>(o: T): T => { o.traverse((c) => { c.castShadow = false; }); return o; };

// ----------------------------------------------------------------- pure parts --

/** Turns `o` toward `target` the short way at `rate` radians a second: yard vehicles swing round instead of flipping. */
export function turnTo(o: THREE.Object3D, target: number, dt: number, rate = 2.6): void {
  let d = (target - o.rotation.y) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  o.rotation.y += Math.max(-rate * dt, Math.min(rate * dt, d));
}

/** Seconds a door stays open, and the least time between two openings of its own accord. */
export const DOOR_HOLD = 2.4, DOOR_REST = 9;

/**
 * When a building's doors open: goods go out at the end of a cycle and when the
 * player collects; a building that makes nothing opens now and then.
 */
export class DoorTimer {
  /** 0 shut … 1 open. */
  open = 0;
  private hold = 0;
  private rest: number;
  private last = 0;
  private was = '';
  constructor(private seed = 0) { this.rest = 1 + seed * DOOR_REST; }
  call(): void { this.hold = DOOR_HOLD; }
  update(dt: number, status: string, progress: number, timed: boolean): number {
    const done = (status === 'working' && progress < this.last - 0.3) || (status === 'ready' && this.was === 'working');
    this.last = progress; this.was = status;
    this.rest -= dt;
    if ((done || timed) && this.rest <= 0) { this.hold = DOOR_HOLD; this.rest = DOOR_REST * (timed ? 1.4 + this.seed : 1); }
    this.hold -= dt;
    this.open = Math.max(0, Math.min(1, this.open + (this.hold > 0 ? dt : -dt) / 0.7));
    return smooth(this.open);
  }
}

/**
 * Angle of a gear with `n` teeth that meshes with one of `m` teeth standing at angle `a`;
 * `dir` points from the first gear's axle to the second's.
 */
export function meshAngle(a: number, m: number, n: number, dir: number): number {
  return dir + Math.PI - Math.PI / n - ((a - dir) * m) / n;
}
const teethOf = (r: number) => Math.round(r * 22);

// ----------------------------------------------------------------- smoke --

const DUMMY = new THREE.Object3D();

/**
 * Smoke or steam: puffs swell, drift and thin out. When the fire goes out the
 * ones in the air still finish their way up. One instanced mesh per chimney.
 */
export function smokePuffs(parent: THREE.Group, x: number, y: number, z: number, count = 4) {
  const n = count + 2;
  const puffs = new THREE.InstancedMesh(sphere(0.27, 0xffffff, 0, 0, 0, 2).geometry, mat(0xf1f1f1, { opacity: 0.62 }), n);
  puffs.castShadow = false;
  puffs.boundingSphere = new THREE.Sphere(new THREE.Vector3(x + 0.3, y + 1.6, z + 0.3), 2.8);
  parent.add(puffs);
  const born = new Array<number>(n).fill(NaN), lit = new Array<boolean>(n).fill(false);
  return (t: number, active: boolean) => {
    let any = false;
    for (let i = 0; i < n; i++) {
      const c = t * 0.36 + i / n, b = Math.floor(c), k = c - b;
      if (b !== born[i]) { born[i] = b; lit[i] = active; }
      const r = noise(b * 7 + i);
      const size = lit[i] ? (0.45 + k * (1 + r * 0.7)) * smooth(k * 6) * smooth((1 - k) * 2.6) : 0;
      if (size > 0) any = true;
      DUMMY.position.set(x + Math.sin(k * 3.5 + r * 6) * 0.22 * k + k * k * 0.7, y + k * (2.7 + r * 0.7), z + k * 0.6 + (r - 0.5) * 0.3 * k);
      DUMMY.rotation.set(0, r * 6 + k, 0);
      DUMMY.scale.set(size, size * 0.86, size);
      DUMMY.updateMatrix();
      puffs.setMatrixAt(i, DUMMY.matrix);
    }
    puffs.visible = any;
    puffs.instanceMatrix.needsUpdate = true;
  };
}

// ------------------------------------------------------------- the machinery --

type Step = (t: number, dt: number, info: ViewInfo) => void;
export type DoorKind = 'swing' | 'double' | 'roll' | 'barn';

export class Machinery {
  /** 0 standing … 1 at full speed. */
  power = 0;
  /** Machine time: advances only as fast as the machines run. */
  clock = 0;
  readonly doors: DoorTimer;
  private steps: Step[] = [];
  private openness = 0;
  /** `timed`: the building makes nothing, so its doors open now and then. */
  constructor(private g: THREE.Group, private timed = false) { this.doors = new DoorTimer(Math.random()); }

  update(t: number, dt: number, info: ViewInfo): void {
    const want = info.status === 'working' ? 1 : 0;
    this.power += (want - this.power) * Math.min(1, dt * (want ? 1.6 : 0.9));
    if (this.power < 0.004 && !want) this.power = 0;
    this.clock += dt * this.power;
    this.openness = this.doors.update(dt, info.status, info.progress, this.timed);
    for (const s of this.steps) s(t, dt, info);
  }
  /** For `onCollect`: the doors open for the goods. */
  collect = (): void => this.doors.call();

  /** Purely decorative motion: skipped at low quality, where the parts are merged with the building. */
  private decor(o: THREE.Object3D, step: Step): void {
    if (surfaceQuality() < 1) return;
    moving(o);
    this.steps.push(step);
  }

  /** A door in place of a `panel` (same arguments), with a dark doorway behind it unless the building is see-through. */
  door(w: number, h: number, color: number, x: number, y: number, z: number, rotY = 0, kind: DoorKind = 'swing', parent: THREE.Object3D = this.g, doorway = true): void {
    const frame = new THREE.Group();
    frame.position.set(x, y, z);
    frame.rotation.y = rotY;
    if (doorway) frame.add(panel(w, h, 0x2b211b, 0, 0, 0));
    parent.add(frame);
    const dark = new THREE.Color(color).multiplyScalar(0.72).getHex();
    if (kind === 'swing' || kind === 'double') {
      const n = kind === 'double' ? 2 : 1, lw = w / n;
      for (let i = 0; i < n; i++) {
        const side = i ? -1 : 1; // hinge on the left for the first leaf
        const leaf = moving(noShadow(bake(`leaf${lw},${h},${color},${side}`, () => [
          box(lw - 0.03, h - 0.03, 0.07, color, (side * lw) / 2, 0, 0),
          box(lw * 0.66, h * 0.32, 0.03, dark, (side * lw) / 2, h * 0.12, 0.04), box(lw * 0.66, h * 0.32, 0.03, dark, (side * lw) / 2, h * 0.55, 0.04),
          sphere(0.05, PAL.yellow, side * lw * 0.88, h * 0.48, 0.08, 0),
        ])));
        leaf.position.set((-side * w) / 2, 0, 0.06);
        frame.add(leaf);
        this.steps.push(() => { leaf.rotation.y = -side * this.openness * 1.75; });
      }
    } else if (kind === 'roll') {
      const leaf = moving(noShadow(bake(`roll${w},${h},${color}`, () => [box(w, h, 0.05, color, 0, -h, 0), ...Array.from({ length: 6 }, (_, i) => box(w, 0.035, 0.03, dark, 0, -h + ((i + 0.5) * h) / 6, 0.03))])));
      leaf.position.set(0, h, 0.06);
      frame.add(leaf, box(w + 0.14, 0.16, 0.18, dark, 0, h - 0.02, 0.06));
      this.steps.push(() => { leaf.scale.y = 1 - this.openness * 0.86; });
    } else {
      // barn: a pair of braced leaves on a rail
      const lw = w / 2;
      frame.add(box(w * 2 + 0.1, 0.07, 0.07, PAL.metalDark, 0, h + 0.02, 0.1));
      for (const side of [-1, 1]) {
        const leaf = moving(noShadow(bake(`barn${lw},${h},${color}`, () => {
          const len = Math.hypot(lw, h) - 0.2, a = Math.atan2(lw - 0.1, h - 0.1);
          const x1 = box(0.09, len, 0.03, PAL.white, 0, 0, 0.05); x1.position.y = h / 2; x1.rotation.z = a;
          return [box(lw - 0.02, h, 0.06, color, 0, 0, 0), group(x1), box(lw - 0.02, 0.1, 0.04, PAL.white, 0, 0, 0.05), box(lw - 0.02, 0.1, 0.04, PAL.white, 0, h - 0.1, 0.05), box(0.1, h, 0.04, PAL.white, -lw / 2 + 0.06, 0, 0.05), box(0.1, h, 0.04, PAL.white, lw / 2 - 0.06, 0, 0.05)];
        })));
        frame.add(leaf);
        this.steps.push(() => { leaf.position.set(side * lw * (0.5 + this.openness * 0.92), 0, 0.07); });
        leaf.position.set(side * lw * 0.5, 0, 0.07);
      }
    }
  }

  /**
   * A train of meshing gears on a wall: the first is the driver, each next one sits
   * at angle `at` from the one before. `rotY` turns the wall as for `panel`.
   */
  gears(x: number, y: number, z: number, rotY: number, train: { r: number; at?: number; color?: number }[], speed = 1.4): void {
    const wall = new THREE.Group();
    wall.position.set(x, y, z);
    wall.rotation.y = rotY;
    this.g.add(wall);
    let px = 0, py = 0, prev = 0;
    const list = train.map(({ r, at = 0, color = PAL.metalDark }) => {
      if (prev) { px += Math.cos(at) * (prev + r); py += Math.sin(at) * (prev + r); }
      prev = r;
      const n = teethOf(r);
      const gear = noShadow(bake(`gear${r},${color}`, () => {
        const parts: THREE.Object3D[] = [];
        const lay = (o: THREE.Mesh) => { o.position.y = 0; o.rotation.x = Math.PI / 2; return o; };
        parts.push(lay(cyl(r - 0.06, r - 0.06, 0.1, color, 0, 0, 0, 20)), lay(cyl(r * 0.72, r * 0.72, 0.13, new THREE.Color(color).multiplyScalar(0.65).getHex(), 0, 0, 0, 18)), lay(cyl(0.09, 0.09, 0.22, PAL.yellow, 0, 0, 0, 8)));
        for (let k = 0; k < 4; k++) { const s = box(0.1, r * 1.5, 0.16, color, 0, -r * 0.75, 0.0); parts.push(turnZ(group(s), (k * Math.PI) / 4)); }
        for (let k = 0; k < n; k++) parts.push(turnZ(group(box(0.075, 0.13, 0.1, color, r - 0.02, -0.065, 0)), (k * Math.PI * 2) / n));
        return parts;
      }));
      gear.position.set(px, py, 0.08);
      wall.add(gear);
      return { gear, n, at };
    });
    const pose = (a: number) => list.forEach((l, i) => { l.gear.rotation.z = a = i ? meshAngle(a, list[i - 1].n, l.n, l.at) : a; });
    pose(0);
    for (const l of list) this.decor(l.gear, () => {});
    if (surfaceQuality() >= 1) this.steps.push(() => pose(this.clock * speed));
  }

  /** Cleats running along a belt of length `len` whose top is at the given point; `rotY` 0 runs along +x. */
  belt(x: number, y: number, z: number, len: number, width: number, rotY: number, speed: number, parent: THREE.Object3D = this.g): void {
    if (surfaceQuality() < 1) return;
    const n = Math.max(4, Math.round(len / 0.32));
    const m = new THREE.InstancedMesh(box(0.05, 0.03, 1, 0x4a4f55).geometry, mat(0x4a4f55), n);
    m.castShadow = false;
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), len / 2 + 0.2);
    parent.add(moving(m));
    let shown = NaN;
    this.steps.push(() => {
      if (this.clock === shown) return;
      shown = this.clock;
      for (let i = 0; i < n; i++) {
        DUMMY.rotation.set(0, 0, 0); DUMMY.scale.set(1, 1, width);
        DUMMY.position.set(-len / 2 + ((((i / n) * len + this.clock * speed) % len) + len) % len, 0.015, 0);
        DUMMY.updateMatrix();
        m.setMatrixAt(i, DUMMY.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** Turning roof ventilator; the wind keeps it going slowly even when the hall is quiet. */
  vent(x: number, y: number, z: number, s = 1): void {
    this.g.add(cyl(0.2 * s, 0.24 * s, 0.35 * s, PAL.metal, x, y, z, 10));
    const top = noShadow(bake(`vent${s}`, () => [
      ...Array.from({ length: 10 }, (_, i) => { const f = box(0.03, 0.34 * s, 0.13 * s, i % 2 ? PAL.metal : PAL.metalDark, 0.24 * s, 0, 0); f.rotation.y = 0.7; const h = group(f); h.rotation.y = (i * Math.PI) / 5; return h; }),
      cyl(0.12 * s, 0.3 * s, 0.1 * s, PAL.metal, 0, 0.34 * s, 0, 12), cyl(0.18 * s, 0.18 * s, 0.34 * s, 0x3a3f45, 0, 0, 0, 10),
    ]));
    top.position.set(x, y + 0.36 * s, z);
    this.g.add(top);
    let a = 0;
    this.decor(top, (_t, dt) => { top.rotation.y = a += dt * (0.7 + this.power * 5); });
  }

  /** Paddle going round in an open pot of radius `r` whose surface is at (x, y, z). */
  stir(x: number, y: number, z: number, r: number, color: number = PAL.woodLight): void {
    const p = noShadow(bake(`stir${r},${color}`, () => {
      const rod = box(0.06, 0.95, 0.06, color, 0, -0.1, 0);
      const h = group(rod, box(0.2, 0.16, 0.05, color, 0, -0.14, 0));
      h.position.x = r * 0.5; h.rotation.z = 0.3;
      return [h];
    }));
    p.position.set(x, y, z);
    this.g.add(p);
    this.decor(p, (t) => { p.rotation.y = this.clock * 2.2; p.position.y = y + Math.sin(t * 3) * 0.015 * this.power; });
  }

  /** Mixer on a lidded tank: motor block, shaft and a turning cross. */
  agitator(x: number, y: number, z: number, parent: THREE.Object3D = this.g): void {
    const top = noShadow(bake('agitator', () => [cyl(0.05, 0.05, 0.3, PAL.metalDark, 0, 0, 0, 6), box(0.62, 0.06, 0.1, PAL.yellow, 0, 0.24, 0), box(0.1, 0.06, 0.62, PAL.yellow, 0, 0.24, 0), cyl(0.12, 0.12, 0.12, PAL.metalDark, 0, 0.22, 0, 8)]));
    top.position.set(x, y, z);
    parent.add(top);
    const seed = x * 3 + z;
    this.decor(top, () => { top.rotation.y = seed + this.clock * 3.4; });
  }

  /** Cloth on a pole at (x, y, z), its top edge at y; it streams to +x. */
  flag(w: number, h: number, color: number, x: number, y: number, z: number): void {
    const cols = 8, geo = new THREE.PlaneGeometry(w, h, cols, 1).toNonIndexed();
    geo.translate(w / 2, -h / 2, 0);
    const cloth = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide }));
    cloth.position.set(x, y, z);
    this.g.add(cloth);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute, rest = (pos.array as Float32Array).slice();
    const wave = (t: number) => {
      for (let i = 0; i < pos.count; i++) {
        const u = rest[i * 3] / w; // the pole holds the near edge
        pos.setZ(i, Math.sin(u * 5.5 - t * 5) * 0.13 * w * u);
        pos.setY(i, rest[i * 3 + 1] - u * u * 0.1 * w + Math.sin(u * 4 - t * 3.3) * 0.03 * w * u);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    };
    wave(0);
    this.decor(cloth, (t) => { wave(t); cloth.rotation.y = Math.sin(t * 0.7) * 0.22; });
  }

  /** Weathercock on a roof ridge. */
  vane(x: number, y: number, z: number): void {
    this.g.add(cyl(0.035, 0.045, 0.7, PAL.black, x, y, z, 6));
    const v = noShadow(bake('vane', () => {
      const tail = cone(0.17, 0.3, PAL.red, 0, 0, 0, 4); tail.position.set(-0.24, 0.2, 0); tail.rotation.z = 0.9; tail.scale.z = 0.3;
      const body = sphere(0.17, PAL.red, 0, 0.17, 0, 1); body.scale.set(1.25, 0.9, 0.35);
      const beak = cone(0.05, 0.12, PAL.yellow, 0, 0, 0, 5); beak.position.set(0.3, 0.36, 0); beak.rotation.z = -Math.PI / 2;
      const comb = sphere(0.07, 0xffc93c, 0.16, 0.46, 0, 0); comb.scale.z = 0.4;
      return [box(0.9, 0.035, 0.035, PAL.black, 0, -0.02, 0), body, sphere(0.09, PAL.red, 0.17, 0.35, 0, 1), beak, tail, comb];
    }));
    v.position.set(x, y + 0.68, z);
    this.g.add(v);
    this.decor(v, (t) => { v.rotation.y = 0.5 + Math.sin(t * 0.23) * 0.9 + Math.sin(t * 1.3) * 0.12; });
  }

  /**
   * Water drops thrown from each source: `reach` out, `up` high, falling `drop` below the nozzle.
   * `spin` turns the jets (sprinklers); `always` keeps them running when the building rests.
   */
  spray(sources: [number, number, number][], o: { reach: number; up: number; drop: number; jets?: number; per?: number; spin?: number; size?: number; always?: boolean }): void {
    if (surfaceQuality() < 1 || !sources.length) return;
    const { reach, up, drop, jets = 2, per = 6, spin = 0, size = 0.05, always = false } = o;
    const n = sources.length * jets * per;
    const m = new THREE.InstancedMesh(sphere(1, 0xffffff, 0, 0, 0, 0).geometry, mat(0xc4ecf7, { opacity: 0.85 }), n);
    m.castShadow = false;
    m.boundingSphere = new THREE.Sphere();
    const bounds = new THREE.Box3().setFromPoints(sources.map((s) => new THREE.Vector3(...s))).expandByScalar(reach + up);
    bounds.getBoundingSphere(m.boundingSphere);
    this.g.add(moving(m));
    let level = always ? 1 : 0;
    this.steps.push((t, dt, info) => {
      level += ((always || info.status === 'working' ? 1 : 0) - level) * Math.min(1, dt * 2);
      m.visible = level > 0.03;
      if (!m.visible) return;
      let i = 0;
      for (const [sx, sy, sz] of sources) for (let j = 0; j < jets; j++) for (let k = 0; k < per; k++) {
        const c = t * 1.15 + k / per + j * 0.37, u = c - Math.floor(c);
        // a drop keeps the heading its nozzle had when it left
        const a = (j / jets) * Math.PI * 2 + spin * (t - u / 1.15), r = u * reach * level;
        const fall = up * 4 * u * (1 - u) - drop * u * u;
        DUMMY.position.set(sx + Math.cos(a) * r, sy + fall * level, sz - Math.sin(a) * r);
        DUMMY.rotation.set(0, 0, 0);
        DUMMY.scale.setScalar(size * (0.7 + u * 0.6) * level);
        DUMMY.updateMatrix();
        m.setMatrixAt(i++, DUMMY.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    });
  }

  /** Upright level gauge on a silo or a wall (facing +z): how full the store is, red when nearly full. */
  gauge(x: number, y: number, z: number, h: number): void {
    this.g.add(box(0.36, h + 0.16, 0.06, PAL.white, x, y - 0.08, z), box(0.24, h, 0.06, 0x2f343a, x, y, z + 0.02));
    const bar = moving(box(0.18, h - 0.04, 0.05, 0x62c14a, 0, 0, 0));
    // the box stands on its own base, so scaling the holder fills it from below
    const holder = moving(group(bar));
    holder.position.set(x, y + 0.02, z + 0.05);
    this.g.add(noShadow(holder));
    const ok = mat(0x62c14a), high = mat(0xf0a030), full = mat(0xe0483a);
    let shown = 0;
    this.steps.push((_t, dt, info) => {
      shown += (info.fill - shown) * Math.min(1, dt * 3);
      holder.scale.y = Math.max(0.01, shown);
      bar.material = shown > 0.97 ? full : shown > 0.8 ? high : ok;
    });
  }

  /** Hoist on a beam: sacks go up on a rope while the mill runs. The beam sticks out to (x, z). */
  hoist(x: number, z: number, low: number, high: number): void {
    const rope = noShadow(box(0.03, 1, 0.03, PAL.woodDark, 0, -1, 0));
    const line = group(rope);
    const sack = noShadow(bake('sack', () => [cyl(0.2, 0.27, 0.42, 0xe6d3a3, 0, -0.62, 0, 9), cyl(0.09, 0.2, 0.12, 0xe6d3a3, 0, -0.2, 0, 9), cyl(0.12, 0.05, 0.08, 0xd2bb85, 0, -0.1, 0, 8)]));
    line.position.set(x, high + 0.3, z);
    sack.position.set(x, low + 0.6, z);
    this.g.add(line, sack);
    line.scale.y = high + 0.3 - low - 0.6;
    this.decor(line, () => {});
    this.decor(sack, () => {
      const u = (this.clock * 0.16) % 1, up = u < 0.6 ? smooth(u / 0.6) : 1 - smooth((u - 0.7) / 0.3);
      sack.position.y = low + 0.6 + (high - low - 0.6) * up;
      line.scale.y = high + 0.3 - sack.position.y;
      sack.rotation.y = Math.sin(this.clock * 1.7) * 0.5;
      // the miller takes the sack in at the top; the rope comes back down empty
      sack.visible = u < 0.66;
    });
  }
}

const turnZ = <T extends THREE.Object3D>(o: T, a: number): T => { o.rotation.z = a; return o; };
