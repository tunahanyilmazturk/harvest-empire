import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { box, cyl, group, panel } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { fernGeometry } from '../../foliage';
import { terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, lantern, placed, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

const COLOURS: [number, number][] = [[0xe2483d, 0xffd45c], [0x2f86c9, 0xf7f3ea], [0xf08a32, 0xfff0c0], [0x7a4fb0, 0xf3a3c8], [0x2fa58c, 0xffe27a], [0xe05a8a, 0xffffff], [0x3f7fd0, 0xf5b83e], [0xc93a50, 0xf7f3ea]];

/** A hot-air balloon with coloured gores, a skirt, ropes and a wicker basket with people in it. */
function balloon(a: number, b: number): THREE.Group {
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) { const f = i / 14; prof.push(new THREE.Vector2(f > 0.98 ? 0.01 : 3.1 * Math.pow(Math.sin(Math.PI * Math.pow(f * 0.93 + 0.07, 1.25)), 0.72) + 0.1, 2.6 + f * 7)); }
  const geo = new THREE.LatheGeometry(prof, 16).toNonIndexed(), n = geo.attributes.position.count, col = new Float32Array(n * 3);
  const ca = new THREE.Color(a), cb = new THREE.Color(b), p = geo.attributes.position;
  for (let i = 0; i < n; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    const gore = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 8 + 1e-4) % 2 === 0, c = (y > 5.6 && y < 6.6) !== gore ? ca : cb;
    for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const skin = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const o = group(skin, cyl(0.75, 0.6, 0.75, 0xb07a42, 0, 0, 0, 8), cyl(0.82, 0.82, 0.12, 0x7a4f2c, 0, 0.72, 0, 8));
  for (const [x, z] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) o.add(cyl(0.025, 0.025, 2, 0x5a4a3a, x, 0.75, z, 3));
  const flame = cyl(0.02, 0.16, 0.5, mat(PAL.yellow, { emissive: 0x806010 }), 0, 1.9, 0, 6);
  o.add(flame, cyl(0.16, 0.2, 0.55, a, 0.25, 0.7, 0.1, 6), cyl(0.16, 0.2, 0.5, b, -0.25, 0.7, -0.1, 6));
  for (const [x, z] of [[0.25, 0.1], [-0.25, -0.1]]) { const h = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), mat(PAL.skin)); h.position.set(x, 1.36, z); o.add(h); }
  o.traverse((c) => { c.castShadow = true; });
  return o;
}

/** Balon Vadisi (v0.60): pale cones with dark caps, homes cut into the rock and a sky full of balloons. */
export function buildBalloons(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(611), [x0, z0, x1, z1] = ctx.region.rect;
  const field: [number, number] = [-214, -76];
  const open = (x: number, z: number) => Math.hypot(x - field[0], z - field[1]) > 11;

  // three shapes of cone, each with its cap in one geometry; colours are in the vertices
  const cone = (seed: number, h: number, w: number, cap: boolean) => {
    const rr = rng(seed), prof = [[1, 0], [0.86, 0.16], [0.66, 0.42], [0.46, 0.68], [0.3, 0.86], [0.26, 0.93]].map(([x, y]) => new THREE.Vector2(x * w * (0.94 + rr() * 0.12), y * h));
    if (!cap) prof.push(new THREE.Vector2(0.01, h * 1.02));
    const parts = [new THREE.LatheGeometry(prof, 11)];
    if (cap) { const c = new THREE.ConeGeometry(w * 0.52, h * 0.24, 9); c.translate(0.05, h * 1.02, 0); parts.push(c as unknown as THREE.LatheGeometry); }
    parts.forEach((p, i) => {
      const n = p.attributes.position.count, col = new Float32Array(n * 3), c = new THREE.Color();
      for (let k = 0; k < n; k++) {
        const y = p.attributes.position.getY(k) / h;
        c.set(i ? 0x8a5f4a : 0xf0d8b6).lerp(new THREE.Color(0xd99f78), i ? 0 : (Math.sin(y * 19) * 0.5 + 0.5) * 0.45);
        c.toArray(col, k * 3);
      }
      p.setAttribute('color', new THREE.BufferAttribute(col, 3));
    });
    return mergeGeometries(parts.map((p) => p.toNonIndexed()));
  };
  const kinds = [cone(1, 7.5, 2.3, true), cone(2, 5.4, 2.1, true), cone(3, 9.5, 3, false)], lists: THREE.Matrix4[][] = [[], [], []];
  const stoneMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const homes: THREE.Group[] = [];
  scatter(ctx, byQuality(q, [34, 46, 58]), 612, { margin: 5, roadMargin: 4.6, spacing: 5.4, accept: open }).forEach(([x, z, y], i) => {
    const k = i % 3, s = 0.8 + r() * 0.65;
    lists[k].push(placed(x, y - 0.5, z, r() * 6, s, s * (0.85 + r() * 0.3), s));
    if (i % 5 === 0) {
      // a door, a window and a few dovecote holes on the side that faces the camera
      const w = [2.3, 2.1, 3][k] * s, home = group(panel(0.9, 1.6, PAL.woodDark, 0, 0.3, w * 0.86), panel(0.6, 0.6, PAL.glass, 0.1, 2.5, w * 0.68));
      for (let d = 0; d < 4; d++) home.add(box(0.22, 0.22, 0.1, 0x5a4034, -0.45 + d * 0.3, 3.5, w * 0.6));
      home.add(box(1.5, 0.14, 0.9, 0xd9b48c, 0, 0.1, w * 0.95));
      stand(g, home, x, z, Math.PI / 4); homes.push(home);
    }
  });
  kinds.forEach((k, i) => addAll(g, instanced(k, stoneMat, lists[i])));
  addAll(g, instanced(fernGeometry(0.6, 0.55), makeSwayMaterial(0xb0a45a, 0.05), scatter(ctx, byQuality(q, [50, 110, 170]), 613, { margin: 3 }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.7 + r() * 0.8)), false));

  // the launch field: a picnic rug, a truck-size basket waiting, lamps round it
  stand(g, group(cyl(8.5, 8.5, 0.05, 0xd8bd8a, 0, 0.02, 0, 28), cyl(0.75, 0.6, 0.75, 0xb07a42, 3, 0.05, 1, 8), box(2.4, 0.04, 1.8, 0xd2483a, -3, 0.08, 2.4)), field[0], field[1], 0.5, 0.25);
  for (let i = 0; i < 5; i++) { const a = i * 1.26, x = field[0] + Math.cos(a) * 9, z = field[1] + Math.sin(a) * 9; g.add(lantern(x, terrainHeight(x, z), z)); }

  const fleet = Array.from({ length: byQuality(q, [6, 8, 10]) }, (_, i) => {
    const b = balloon(...COLOURS[i % COLOURS.length]);
    g.add(b);
    return { b, x: x0 + 9 + r() * (x1 - x0 - 18), z: z0 + 9 + r() * (z1 - z0 - 18), h: 9 + (i % 4) * 4.5 + r() * 2, p: r() * 6, s: 0.85 + r() * 0.35 };
  });
  fleet[0].x = field[0]; fleet[0].z = field[1];
  return {
    group: g,
    update(t) {
      fleet.forEach((f, i) => {
        // the first one keeps taking off from the field and coming back to it
        const lift = i === 0 ? THREE.MathUtils.smoothstep(Math.sin(t * 0.09 - 1), -0.5, 0.7) * 14 + 0.5 : f.h + 6 + Math.sin(t * 0.22 + f.p) * 1.8;
        const k = i === 0 ? Math.min(1, lift / 14) : 1;
        f.b.position.set(f.x + Math.sin(t * 0.045 + f.p) * 7 * k, terrainHeight(f.x, f.z) + lift, f.z + Math.cos(t * 0.037 + f.p) * 7 * k);
        f.b.rotation.set(Math.sin(t * 0.6 + f.p) * 0.025, t * 0.05 + f.p, Math.cos(t * 0.5 + f.p) * 0.025);
        f.b.scale.setScalar(f.s);
      });
    },
  };
}
