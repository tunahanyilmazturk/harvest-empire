import * as THREE from 'three';
import { mat } from './materials';

interface Particle { alive: boolean; pos: THREE.Vector3; vel: THREE.Vector3; life: number; max: number; size: number; spin: number; rot: number; gravity: number; drag: number }

/**
 * Pooled instanced particle system (coins, grains, sparkles, dust).
 * One draw call per pool, no allocations after start-up.
 */
class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private ps: Particle[] = [];
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();
  private cursor = 0;

  constructor(geo: THREE.BufferGeometry, material: THREE.Material, private capacity: number) {
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    for (let i = 0; i < capacity; i++) {
      this.ps.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, max: 1, size: 1, spin: 0, rot: 0, gravity: 0, drag: 0 });
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.m4.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m4);
    }
  }

  emit(pos: THREE.Vector3, count: number, color: THREE.ColorRepresentation, opts: { speed?: number; up?: number; life?: number; size?: number; gravity?: number; spread?: number } = {}) {
    const c = new THREE.Color(color);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.capacity;
      const p = this.ps[i];
      const sp = opts.speed ?? 4, spread = opts.spread ?? 1;
      p.alive = true;
      p.pos.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * spread, 0, (Math.random() - 0.5) * spread));
      const a = Math.random() * Math.PI * 2;
      p.vel.set(Math.cos(a) * sp * Math.random(), (opts.up ?? 6) * (0.6 + Math.random() * 0.6), Math.sin(a) * sp * Math.random());
      p.life = 0;
      p.max = (opts.life ?? 1.2) * (0.7 + Math.random() * 0.6);
      p.size = (opts.size ?? 1) * (0.7 + Math.random() * 0.6);
      p.spin = (Math.random() - 0.5) * 12;
      p.rot = Math.random() * 6;
      p.gravity = opts.gravity ?? 14;
      p.drag = 0;
      this.mesh.setColorAt(i, c);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** A ball of sparks flying out in every direction and slowing down. */
  burst(pos: THREE.Vector3, count: number, color: THREE.ColorRepresentation, speed: number, size: number, life: number) {
    const first = this.cursor;
    this.emit(pos, count, color, { life, size, gravity: 1.7, spread: 0 });
    for (let n = 0; n < count; n++) {
      const p = this.ps[(first + n) % this.capacity], f = 1 - (2 * (n + 0.5)) / count, a = n * 2.4, r = Math.sqrt(1 - f * f);
      p.vel.set(Math.cos(a) * r, f, Math.sin(a) * r).multiplyScalar(speed * (0.85 + Math.random() * 0.25));
      p.drag = 1.1;
    }
  }

  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.ps[i];
      if (!p.alive) continue;
      any = true;
      p.life += dt;
      if (p.life >= p.max) {
        p.alive = false;
        this.m4.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m4);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.1 && p.vel.y < 0) { p.pos.y = 0.1; p.vel.multiplyScalar(0.4); p.vel.y *= -0.5; }
      p.rot += p.spin * dt;
      const k = 1 - p.life / p.max;
      const sc = p.size * Math.min(1, k * 3);
      this.q.setFromEuler(this.e.set(p.rot, p.rot * 0.7, 0));
      this.m4.compose(p.pos, this.q, this.s.set(sc, sc, sc));
      this.mesh.setMatrixAt(i, this.m4);
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Expanding ring used for upgrades and selection pulses. */
class RingPool {
  readonly group = new THREE.Group();
  private rings: { m: THREE.Mesh; t: number; max: number; scale: number }[] = [];
  constructor() {
    const geo = new THREE.RingGeometry(0.85, 1, 40);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      this.group.add(m);
      this.rings.push({ m, t: 1, max: 1, scale: 1 });
    }
  }
  emit(pos: THREE.Vector3, radius: number, color: number) {
    const r = this.rings.find((x) => x.t >= x.max) ?? this.rings[0];
    r.t = 0; r.max = 0.9; r.scale = radius;
    r.m.position.copy(pos).setY(pos.y + 0.3);
    (r.m.material as THREE.MeshBasicMaterial).color.setHex(color);
    r.m.visible = true;
  }
  update(dt: number) {
    for (const r of this.rings) {
      if (r.t >= r.max) { r.m.visible = false; continue; }
      r.t += dt;
      const k = r.t / r.max;
      r.m.scale.setScalar(r.scale * (0.3 + k * 1.2));
      (r.m.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    }
  }
}

/**
 * Dust puffs kicked up by wheels on dirt and soil. Each puff is a low-poly
 * ball with a little physics: it leaves the wheel with the vehicle's backward
 * motion plus a random sideways spread, slows down quickly in the air (drag),
 * drifts up (warm air) and with the breeze, swells as it spreads and then
 * shrinks away. Opaque and flat-shaded to match the cartoon style, so it
 * costs one draw call and no sorting.
 */
class DustPool {
  readonly mesh: THREE.InstancedMesh;
  private pos: Float32Array; private vel: Float32Array;
  private life: Float32Array; private max: Float32Array; private size: Float32Array; private rot: Float32Array;
  private cursor = 0;
  private live = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  private v = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();

  constructor(private capacity: number) {
    const geo = new THREE.IcosahedronGeometry(0.5, 0);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.pos = new Float32Array(capacity * 3); this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity).fill(1); this.max = new Float32Array(capacity).fill(1);
    this.size = new Float32Array(capacity); this.rot = new Float32Array(capacity);
    for (let i = 0; i < capacity; i++) { this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); this.mesh.setColorAt(i, this.c.set(0xffffff)); }
  }

  /** One puff at `p` moving with `vx, vy, vz` (world units/s). */
  puff(p: THREE.Vector3, vx: number, vy: number, vz: number, size: number, life: number, color: number) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.life[i] = 0; this.max[i] = life * (0.75 + Math.random() * 0.5);
    this.size[i] = size * (0.7 + Math.random() * 0.6); this.rot[i] = Math.random() * 6;
    // vary the tone a little so a cloud reads as many puffs
    this.c.set(color).offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
    this.mesh.setColorAt(i, this.c);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.live = 2;
  }

  update(dt: number, wind: number) {
    if (this.live <= 0) return;
    let any = false;
    const drag = Math.exp(-2.4 * dt);
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] >= this.max[i]) continue;
      any = true;
      this.life[i] += dt;
      const o = i * 3;
      const k = this.life[i] / this.max[i];
      if (k >= 1) { this.mesh.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); continue; }
      this.vel[o] = this.vel[o] * drag + wind * dt;
      this.vel[o + 1] = this.vel[o + 1] * drag + 0.9 * dt; // buoyancy
      this.vel[o + 2] = this.vel[o + 2] * drag + wind * 0.4 * dt;
      this.pos[o] += this.vel[o] * dt; this.pos[o + 1] += this.vel[o + 1] * dt; this.pos[o + 2] += this.vel[o + 2] * dt;
      if (this.pos[o + 1] < 0.15) { this.pos[o + 1] = 0.15; this.vel[o + 1] = Math.abs(this.vel[o + 1]) * 0.3; }
      // swell fast, linger, shrink away
      const grow = 1 - Math.pow(1 - Math.min(1, k * 3), 2);
      const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      const sc = this.size[i] * (0.35 + grow * 0.9) * fade;
      this.rot[i] += dt * 0.8;
      this.q.setFromEuler(this.e.set(this.rot[i], this.rot[i] * 0.6, 0));
      this.m4.compose(this.v.set(this.pos[o], this.pos[o + 1], this.pos[o + 2]), this.q, this.s.set(sc, sc * 0.8, sc));
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.live--;
  }
}

export class Effects {
  readonly group = new THREE.Group();
  private coins: ParticlePool;
  private bits: ParticlePool;
  /** Fireworks glow by themselves; made with the first one. */
  private sparks?: ParticlePool;
  private rings = new RingPool();
  private dustPool: DustPool;
  /** Breeze along +x for drifting dust (world units/s²). */
  wind = 0.5;

  constructor(quality: number) {
    const coinGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 12);
    coinGeo.rotateX(Math.PI / 2);
    this.coins = new ParticlePool(coinGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x553300 }), quality >= 1 ? 160 : 60);
    this.bits = new ParticlePool(new THREE.IcosahedronGeometry(0.12, 0), mat(0xffffff, { flat: true }), quality >= 1 ? 260 : 100);
    this.dustPool = new DustPool(quality >= 2 ? 320 : quality === 1 ? 200 : 90);
    this.group.add(this.coins.mesh, this.bits.mesh, this.rings.group, this.dustPool.mesh);
  }

  coinBurst(pos: THREE.Vector3, count = 14) {
    this.coins.emit(pos, count, 0xffc83d, { speed: 4, up: 9, life: 1.4, size: 1.1 });
  }
  grains(pos: THREE.Vector3, color: THREE.ColorRepresentation, count = 18) {
    this.bits.emit(pos, count, color, { speed: 3, up: 6, life: 1.0, size: 1, spread: 2 });
  }
  sparkle(pos: THREE.Vector3, count = 24, color: THREE.ColorRepresentation = 0xfff3a0) {
    this.bits.emit(pos, count, color, { speed: 5, up: 7, life: 1.3, size: 0.9, gravity: 4, spread: 3 });
  }
  dust(pos: THREE.Vector3, radius: number) {
    this.bits.emit(pos, 40, 0xd9c3a0, { speed: radius * 1.2, up: 3, life: 1.2, size: 2.4, gravity: 2, spread: radius });
  }
  /**
   * Dust from a wheel at `pos` on a vehicle moving along (fx, fz) at `speed`.
   * Puffs are thrown backwards and sideways, faster vehicles throw bigger clouds.
   */
  wheelDust(pos: THREE.Vector3, fx: number, fz: number, speed: number, color: number, scale = 1) {
    const side = (Math.random() - 0.5) * 2;
    const back = speed * (0.25 + Math.random() * 0.2);
    this.dustPool.puff(pos, -fx * back - fz * side * 0.9, 0.4 + Math.random() * 0.9, -fz * back + fx * side * 0.9, (0.55 + Math.min(1, speed / 8) * 0.6) * scale, 1.4 + Math.random() * 0.6, color);
  }
  /** Dark smoke of a fire. */
  smoke(pos: THREE.Vector3) {
    this.dustPool.puff(pos, (Math.random() - 0.5) * 1.4, 4 + Math.random() * 2.5, (Math.random() - 0.5) * 1.4, 0.55 + Math.random() * 0.5, 2 + Math.random(), Math.random() < 0.5 ? 0x6d6865 : 0x8d8885);
  }
  ring(pos: THREE.Vector3, radius: number, color = 0xffe27a) {
    this.rings.emit(pos, radius, color);
  }
  confetti(pos: THREE.Vector3) {
    for (const c of [0xf25c54, 0xf7b267, 0x7cc456, 0x4f7fb8, 0xffffff]) this.bits.emit(pos, 20, c, { speed: 8, up: 14, life: 2.4, size: 1.2, gravity: 6, spread: 4 });
  }
  /** A burst high in the air, falling slowly. */
  firework(pos: THREE.Vector3, color: number) {
    if (!this.sparks) {
      this.sparks = new ParticlePool(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.7), fog: false }), 340);
      this.group.add(this.sparks.mesh);
    }
    this.sparks.burst(pos, 60, color, 6.5, 2.2, 3);
    this.sparks.burst(pos, 22, 0xfff3c0, 3.6, 1.6, 2.2);
  }
  update(dt: number) {
    this.sparks?.update(dt);
    this.coins.update(dt);
    this.bits.update(dt);
    this.rings.update(dt);
    this.dustPool.update(dt, this.wind);
  }
}
