import * as THREE from 'three';
import { box, cyl, sphere } from '../../geom';
import { mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { addAll, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Peri Bacaları (v0.16): a dusty valley of fairy chimneys (tuff cones with
 * dark basalt caps, some with doors and windows carved into them), stepped
 * mesas from the terrain, dry shrubs, and hot-air balloons drifting up over
 * the valley at dawn-like pace.
 */
export function buildCanyon(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(523);

  // ---- fairy chimneys on the lower ground, in clusters
  const cones: THREE.Matrix4[] = [], caps: THREE.Matrix4[] = [], doors: THREE.Matrix4[] = [];
  const centres = scatter(ctx, 9, 524, { margin: 8, spacing: 14, accept: (_x, _z, y) => y < 7 });
  for (const [cx, cz] of centres) {
    const n = byQuality(q, [4, 6, 8]);
    for (const [x, z, y] of scatter({ ...ctx, region: { ...ctx.region, rect: [cx - 9, cz - 9, cx + 9, cz + 9] } }, n, Math.floor(cx * 31 + cz), { margin: 0, roadMargin: 3, spacing: 3.2, accept: (_x, _z, yy) => yy < 8 })) {
      const h = 4 + r() * 6, w = 0.8 + h * 0.13 + r() * 0.4;
      cones.push(placed(x, y - 0.2, z, r() * 6, w, h, w));
      caps.push(placed(x, y - 0.2 + h * 0.96, z, r() * 6, w * 0.55, 0.9 + r() * 0.5, w * 0.55));
      if (h > 7) {
        // a carved door at the foot and a window above, facing a random way
        const a = r() * Math.PI * 2, rr = w * 0.92;
        doors.push(placed(x + Math.sin(a) * rr, y, z + Math.cos(a) * rr, a, 1, 1, 1));
        doors.push(placed(x + Math.sin(a) * rr * 0.62, y + h * 0.48, z + Math.cos(a) * rr * 0.62, a, 0.6, 0.55, 1));
      }
    }
  }
  const coneGeo = new THREE.ConeGeometry(1, 1, 9, 3);
  // a soft, slightly bulging cone of tuff
  const p = coneGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5; // 0..1
    const k = 1 + Math.sin(y * Math.PI) * 0.18;
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
  }
  coneGeo.computeVertexNormals();
  // soft strata of tuff: cream, rose and ochre bands up the chimney
  const bands = [new THREE.Color(0xf1dcbd), new THREE.Color(0xe3b48c), new THREE.Color(0xeccba2), new THREE.Color(0xd9a77c)];
  const cols: number[] = [], tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), t = y * 5.5;
    tmp.copy(bands[Math.floor(t) % bands.length]).lerp(bands[(Math.floor(t) + 1) % bands.length], THREE.MathUtils.smoothstep(t % 1, 0.7, 1));
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  coneGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const capGeo = new THREE.ConeGeometry(1, 1, 7); capGeo.translate(0, 0.5, 0);
  const doorGeo = new THREE.BoxGeometry(0.7, 1.3, 0.12); doorGeo.translate(0, 0.65, 0);
  const coneMesh = instanced(coneGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), cones);
  if (coneMesh) {
    // each chimney weathered a little differently
    const tints = [0xffffff, 0xfff1e6, 0xf6e6d6, 0xffe9dc];
    for (let i = 0; i < cones.length; i++) coneMesh.setColorAt(i, tmp.setHex(tints[Math.floor(r() * tints.length)]));
    coneMesh.instanceColor!.needsUpdate = true;
  }
  addAll(g, coneMesh, instanced(capGeo, mat(0x6b4b3a), caps), instanced(doorGeo, mat(0x3a2418), doors, false));

  // ---- loose boulders and dry shrubs
  const rocks: THREE.Matrix4[] = [], shrubs: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [60, 110, 170]), 525, { margin: 2 })) {
    if (r() < 0.4) rocks.push(placed(x, y - 0.1, z, r() * 6, 0.5 + r() * 1.3, 0.4 + r() * 0.7, 0.5 + r()));
    else shrubs.push(placed(x, y, z, r() * 6, 0.5 + r() * 0.5));
  }
  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0); rockGeo.translate(0, 0.3, 0);
  const shrubGeo = new THREE.IcosahedronGeometry(0.6, 0); shrubGeo.scale(1, 0.6, 1); shrubGeo.translate(0, 0.3, 0);
  addAll(g, instanced(rockGeo, mat(0xc98a5a), rocks), instanced(shrubGeo, makeSwayMaterial(0x8d9a52, 0.05), shrubs, false));

  // ---- hot-air balloons rising and sinking slowly over the valley
  const colors = [[0xe2574c, 0xf5c23e], [0x4f7fb8, 0xffffff], [0x5d9b50, 0xf5c23e], [0x9b4f8a, 0xf2e4c4]];
  const balloons: { g: THREE.Group; x: number; z: number; base: number; phase: number; speed: number }[] = [];
  const [x0, z0, x1, z1] = ctx.region.rect;
  for (let i = 0; i < byQuality(q, [2, 3, 4]); i++) {
    const b = new THREE.Group();
    const [c1, c2] = colors[i % colors.length];
    const env = sphere(3, c1, 0, 6, 0, 2);
    env.scale.set(1, 1.15, 1);
    const band = cyl(3.05, 3.05, 1.2, c2, 0, 5.4, 0, 16);
    b.add(env, band, cyl(1.1, 0.7, 1.4, c1, 0, 2.6, 0, 12));
    for (const [sx, sz] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) b.add(box(0.04, 1.6, 0.04, 0x3b2a1e, sx, 0.9, sz));
    b.add(box(1.1, 0.9, 1.1, 0x8a5a33, 0, 0, 0));
    b.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    const x = x0 + 14 + r() * (x1 - x0 - 28), z = z0 + 14 + r() * (z1 - z0 - 28);
    g.add(b);
    balloons.push({ g: b, x, z, base: 16 + r() * 14, phase: r() * 10, speed: 0.06 + r() * 0.05 });
  }
  return {
    group: g,
    update(t) {
      for (const b of balloons) {
        const k = t * b.speed + b.phase;
        b.g.position.set(b.x + Math.sin(k * 0.7) * 10, b.base + Math.sin(k) * 6, b.z + Math.cos(k * 0.5) * 8);
        b.g.rotation.y = k * 0.2;
      }
    },
  };
}
