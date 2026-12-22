import * as THREE from 'three';
import { box, cached, cone, cyl, gableRoof, group, mesh, panel, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { equip, makeWorker, patrol } from './characters';
import { bake, ball, pane, rod, soft, turned } from './rig';
import { container } from './vehicles';
import { Machinery, smokePuffs } from './machines';
import type { ModelFactory } from './types';

/**
 * Export port on the river bank. Local +X points at the water: the quay wall
 * stands at x = 5 and the wooden pier reaches to x ≈ 9.5 where the cargo ship
 * moors. Tiers add a gantry crane, more container stacks and a lighthouse.
 */
const CONTAINER_COLORS = [0xd2483a, 0x3f7fb8, 0xf2b630, 0x4f9a35, 0xe0803a, 0x7f8891];

export const port: ModelFactory = (tier) => {
  const g = new THREE.Group();
  const fx = new Machinery(g, true);
  // ground slab + quay wall dropping into the river
  const slab = box(11, 0.25, 11, PAL.stone, -0.5, 0, 0);
  slab.castShadow = false;
  g.add(slab);
  g.add(box(0.6, 2, 11, PAL.stoneDark, 4.8, -1.75, 0));
  for (let z = -4.5; z <= 4.5; z += 1.5) g.add(cyl(0.14, 0.18, 0.4, PAL.black, 4.3, 0.25, z, 8));
  // pier with piles
  g.add(box(4.6, 0.2, 2.2, PAL.plank, 7.3, 0.15, 0));
  for (let x = 5.6; x <= 9.4; x += 1.25) for (const z of [-0.95, 0.95]) g.add(cyl(0.15, 0.15, 2, PAL.woodDark, x, -1.7, z, 6));
  for (const x of [6.5, 9.2]) g.add(cyl(0.12, 0.15, 0.35, PAL.black, x, 0.35, 0.85, 8));

  // warehouse shed
  g.add(box(4.2, 2.6, 4, 0x6f8aa6, -3.4, 0.25, -2.8));
  g.add(gableRoof(4.2, 1.1, 4, PAL.roofGray, -3.4, 2.85, -2.8, 0.2));
  fx.door(2, 2, PAL.metalDark, -3.4, 0.25, -0.78, 0, 'roll');
  for (const x of [-4.8, -2]) g.add(panel(0.7, 0.6, PAL.glass, x, 1.6, -0.78));

  // container stacks (grow with tier)
  const stacks = [3, 5, 7, 9][tier];
  for (let i = 0; i < stacks; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const h = 1 + ((i * 7) % 3);
    for (let k = 0; k < h; k++) {
      const c = container(1, 0.9, 2.2, CONTAINER_COLORS[(i * 2 + k) % CONTAINER_COLORS.length]);
      c.position.set(-4 + col * 2.4, 0.25 + k * 0.92, 1.2 + row * 1.15);
      c.rotation.y = Math.PI / 2;
      g.add(c);
    }
  }

  // crane: a jib crane at first, a moving gantry crane from tier 1
  let trolley: THREE.Group | undefined;
  let hook: THREE.Mesh | undefined;
  let jib: THREE.Group | undefined;
  if (tier === 0) {
    jib = new THREE.Group();
    jib.add(box(0.3, 0.3, 4, PAL.yellow, 0, 0, 1.6), box(0.08, 1.6, 0.08, PAL.black, 0, -1.6, 3.4));
    jib.position.set(0, 4.6, 0);
    const post = group(cyl(0.25, 0.32, 4.6, PAL.yellow, 0, 0, 0, 8), box(0.8, 0.6, 0.8, PAL.metalDark, 0, 4.5, 0), jib);
    post.position.set(3.6, 0.25, 2.6);
    g.add(post);
  } else {
    const gz = -2.6;
    // land legs stand on the quay, water legs go down to the river bed
    for (const dz of [-0.9, 0.9]) g.add(box(0.28, 5.9, 0.28, PAL.orange, 2.6, 0.25, gz + dz), box(0.28, 7.75, 0.28, PAL.orange, 8.6, -1.6, gz + dz));
    g.add(box(8, 0.5, 2.1, PAL.orange, 5.6, 6.1, gz), box(1.4, 1, 1.4, PAL.white, 3.3, 6.6, gz));
    trolley = group(box(1, 0.4, 1.2, PAL.metalDark, 0, 0, 0));
    hook = box(0.06, 2.4, 0.06, PAL.black, 0, -2.4, 0);
    const hung = container(0.8, 0.7, 1.4, CONTAINER_COLORS[1]);
    hung.position.set(0, -3.1, 0);
    hung.rotation.y = Math.PI / 2;
    trolley.add(hook, hung);
    trolley.position.set(5, 5.9, gz);
    g.add(trolley);
  }
  // lighthouse at the end of the quay
  let lamp: THREE.Mesh | undefined;
  if (tier >= 3) {
    const lh = new THREE.Group();
    for (let k = 0; k < 4; k++) lh.add(cyl(0.75 - k * 0.08, 0.8 - k * 0.08, 1.2, k % 2 ? PAL.red : PAL.white, 0, k * 1.2, 0, 12));
    lh.add(cyl(0.6, 0.6, 0.2, PAL.black, 0, 4.8, 0, 12));
    lamp = roundSphere(0.45, mat(PAL.yellow, { emissive: 0x806010 }), 0, 5.35, 0, 10);
    lh.add(lamp, cone(0.65, 0.6, PAL.red, 0, 5.8, 0, 12));
    lh.position.set(3.9, 0.25, 4.6);
    g.add(lh);
  }
  // harbour office with a flag (tier 2+)
  if (tier >= 2) {
    g.add(box(2.2, 2, 2, PAL.cream, -0.2, 0.25, -4), gableRoof(2.2, 0.8, 2, PAL.roofBlue, -0.2, 2.25, -4, 0.15));
    g.add(panel(0.6, 0.6, PAL.glass, -0.6, 1.2, -2.98), panel(0.6, 0.6, PAL.glass, 0.4, 1.2, -2.98));
    g.add(cyl(0.05, 0.05, 4, PAL.white, 1.3, 0.25, -4.6, 6));
    fx.flag(1.1, 0.65, PAL.red, 1.34, 4.2, -4.6);
  }
  // dock worker walks the quay
  const worker = equip(makeWorker(0x3f7fb8, PAL.orange, 'cap'), 'check');
  g.add(worker);
  const walk = patrol(worker, [new THREE.Vector3(3.6, 0.25, -3.5), new THREE.Vector3(3.6, 0.25, 3.5), new THREE.Vector3(7.5, 0.25, 0)], 1.2, 2);

  return {
    group: g, anchorY: 7.5,
    onCollect: fx.collect,
    update(t, dt, info) {
      fx.update(t, dt, info);
      // v0.28: the crane works while the ship loads from the quay
      const loading = !!info.loading;
      if (trolley && hook) {
        // shuttle containers between quay and ship while the ship is moored
        // between loads the trolley waits out over the water, clear of the trucks parked on the quay
        const k = loading ? (Math.sin(t * 0.6) + 1) / 2 : 1;
        trolley.position.x += (3.4 + k * 4.8 - trolley.position.x) * Math.min(1, dt * 3);
        const lift = loading ? Math.abs(Math.sin(t * 1.2)) : 0;
        trolley.children[2].position.y = -3.1 + lift * 1.6;
        hook.scale.y = 1 - lift * 0.6;
        hook.position.y = -2.4 + lift * 0.8;
      }
      if (jib) jib.rotation.y = loading ? Math.sin(t * 0.5) * 0.9 : jib.rotation.y * 0.98;
      if (lamp) lamp.rotation.y = t * 2;
      worker.visible = info.worker || loading;
      walk(t, dt, true);
    },
  };
};

/** Cargo ship. `setLoad(0..1)` shows containers, `setFlag(colors)` paints the stern flag. */
export function makeShip(tier: number) {
  const g = new THREE.Group();
  const L = [6, 7, 8.5, 10][tier], W = [2.2, 2.4, 2.6, 2.9][tier];
  g.userData.beam = { front: L / 2 + W * 0.6, half: 0.6, reach: 14 };
  const bz = -L / 2 + 1;
  // hull (v0.36): lofted plan with a flared bow and a round stern, boot stripe, bulwark, bridge with wings
  g.add(bake(`ship${tier}`, () => {
    const NAVY = 0x24476b, tip = L / 2 + W * 0.72;
    /** One band of the hull between two heights; `k` narrows its foot. */
    const band = (y0: number, y1: number, k: number, grow: number, color: number) => mesh(cached(`hull${tier},${y0},${y1}`, () => {
      const plan: [number, number][] = [];
      const hw = W / 2 + grow;
      for (let i = 0; i <= 6; i++) { const a = (i / 6) * (Math.PI / 2); plan.push([hw * (1 - Math.pow(i / 6, 1.7)), L / 2 - W * 0.35 + (tip + grow - L / 2 + W * 0.35) * Math.sin(a)]); }
      const right = [[hw * 0.72, -L / 2 - 0.12], [hw * 0.95, -L / 2 + 0.25], ...plan] as [number, number][];
      const ring = [...right, ...right.slice(0, -1).reverse().map(([x, z]) => [-x, z] as [number, number])];
      const pos: number[] = [], n = ring.length;
      const foot = ring.map(([x, z]) => [x * k, z > 0 ? z * (1 - (1 - k) * 0.6) : z * (1 - (1 - k) * 0.25)] as [number, number]);
      for (let i = 0; i < n; i++) {
        const a = ring[i], b = ring[(i + 1) % n], c = foot[i], d = foot[(i + 1) % n];
        pos.push(c[0], y0, c[1], a[0], y1, a[1], d[0], y0, d[1], d[0], y0, d[1], a[0], y1, a[1], b[0], y1, b[1]);
        pos.push(0, y1, 0, b[0], y1, b[1], a[0], y1, a[1], 0, y0, 0, c[0], y0, c[1], d[0], y0, d[1]);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      return geo;
    }), color);
    const out: THREE.Object3D[] = [band(-0.5, 0.06, 0.82, -0.03, PAL.redDark), band(0.06, 0.16, 0.99, 0, PAL.white), band(0.16, 0.85, 0.97, 0.06, NAVY), band(0.85, 0.9, 1, 0.0, PAL.stone)];
    // hatch covers so an empty deck still reads as a cargo ship
    for (let z = -L / 2 + 2.4; z < L / 2 - 1.2; z += 1.15) out.push(soft(W - 0.6, 0.1, 0.95, 0x5d6168, 0, 0.88, z + 0.5, 0.03));
    // rails, bollards, anchors, mooring winch at the bow and a foremast
    for (const s of [-1, 1]) {
      out.push(soft(0.06, 0.22, L - 0.9, PAL.white, s * (W / 2 - 0.02), 0.88, -0.05, 0.02));
      for (const z of [-L / 2 + 0.4, 0, L / 2 - 0.6]) out.push(turned([[0.06, 0], [0.05, 0.12], [0.08, 0.16], [0, 0.18]], 0x3a3d42, s * (W / 2 - 0.2), 0.9, z, 8));
      out.push(ball(0.1, 0.16, 0.12, 0x3a3d42, s * W * 0.36, 0.45, L / 2 + W * 0.28, 8));
      const ring = mesh(cached('buoy', () => new THREE.TorusGeometry(0.17, 0.055, 6, 12)), 0xf07a2a, s * (W / 2 - 0.185), 1.45, bz); ring.rotation.y = Math.PI / 2; out.push(ring);
    }
    out.push(rod(0.13, 0.5, PAL.metalDark, 'x', 0, 1.05, L / 2 + W * 0.18, 10), cyl(0.04, 0.05, 1.3, PAL.white, 0, 0.88, L / 2 + W * 0.4, 7), ball(0.07, 0.07, 0.07, 0xfff1b8, 0, 2.2, L / 2 + W * 0.4, 8));
    // bridge: two stepped decks, a raked window band, wings, radar mast
    out.push(soft(W - 0.4, 0.75, 1.5, PAL.white, 0, 0.88, bz, 0.08), soft(W - 0.1, 0.07, 1.65, 0xd9dce0, 0, 1.6, bz, 0.02), soft(W - 0.7, 0.72, 1.15, PAL.white, 0, 1.66, bz - 0.08, 0.08), soft(W + 0.1, 0.1, 1.4, 0xf07a2a, 0, 2.36, bz - 0.04, 0.03));
    out.push(pane(W - 0.95, [bz + 0.5, 1.92], [bz + 0.53, 2.24]), soft(W - 0.66, 0.3, 0.8, PAL.glass, 0, 1.93, bz - 0.08, 0.01));
    for (const x of [-W / 4, 0, W / 4]) out.push(rod(0.11, 0.05, 0x8d949b, 'z', x, 1.25, bz + 0.75, 12), rod(0.08, 0.06, PAL.glass, 'z', x, 1.25, bz + 0.755, 12));
    out.push(cyl(0.035, 0.05, 0.9, PAL.white, 0, 2.45, bz + 0.3, 7), soft(0.7, 0.07, 0.1, 0x3a3d42, 0, 3.2, bz + 0.3, 0.02), soft(0.05, 0.05, 0.05, PAL.red, 0, 3.34, bz + 0.3));
    // funnel with a band
    out.push(turned([[0.27, 0], [0.23, 1.0], [0.25, 1.05]], PAL.red, 0, 2.42, bz - 0.35, 14), turned([[0.262, 0], [0.25, 0.22]], PAL.white, 0, 2.85, bz - 0.35, 14), turned([[0.26, 0], [0.26, 0.16], [0, 0.17]], 0x2b2b30, 0, 3.32, bz - 0.35, 14));
    return out;
  }));
  const smoke = smokePuffs(g, 0, 3.6, bz - 0.3, 3);
  // flag
  const flag = new THREE.Group();
  const stripes = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 0.7), new THREE.MeshLambertMaterial({ color: 0xffffff })); m.position.set(0, 0.18 - i * 0.18, -0.35); flag.add(m); return m; });
  flag.position.set(0, 3.4, -L / 2 + 0.1);
  g.add(cyl(0.04, 0.04, 2.4, PAL.white, 0, 1.2, -L / 2 + 0.1, 6), flag);
  // containers on deck
  const containers: THREE.Object3D[] = [];
  const rows = Math.floor((L - 2.6) / 1.15);
  for (let layer = 0; layer < (tier >= 2 ? 2 : 1); layer++) for (let r = 0; r < rows; r++) for (const x of [-W / 4, W / 4]) {
    const c = container(W / 2 - 0.15, 0.6, 1.05, CONTAINER_COLORS[(r * 3 + (x > 0 ? 1 : 0) + layer * 2) % CONTAINER_COLORS.length]);
    c.position.set(x, 0.96 + layer * 0.62, bz + 1.3 + r * 1.15);
    g.add(c);
    containers.push(c);
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return {
    group: g,
    /** Square-root scale: even a small load shows a few containers. */
    setLoad(f: number) { const k = f > 0 ? Math.sqrt(f) : 0; containers.forEach((c, i) => (c.visible = (i + 0.5) / containers.length <= k)); },
    setFlag(colors: string[]) { stripes.forEach((m, i) => (m.material as THREE.MeshLambertMaterial).color.set(colors[i] ?? colors[0])); },
    update(t: number, moving: boolean) { smoke(t, moving); },
    length: L,
  };
}
