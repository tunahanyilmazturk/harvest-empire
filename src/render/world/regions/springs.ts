import * as THREE from 'three';
import { crownGeometry } from '../../foliage';
import { box, cyl } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { springsStep, springsWet, terrainHeight } from '../terrain';
import { addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

/**
 * Beyaz Travertenler (v0.16): white calcite terraces on the hillside west of
 * the river, turquoise pools on their flat steps with steam drifting off,
 * an old colonnade among the ruins, a boardwalk, and olive and fig trees on
 * the green ground east of the terraces.
 */
export function buildSprings(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group();
  const q = ctx.quality;
  const r = rng(1501);
  const [x0, z0, , z1] = ctx.region.rect;

  // ---- the boardwalk's line, worked out first so the pools leave room for it.
  // Its deck is smoothed over the terrace steps (a running maximum, then an
  // average), so it glides above them on posts instead of stepping like stairs.
  const wz = (z0 + z1) / 2 + 6;
  const walk: { x: number; z: number; y: number; a: number }[] = [];
  for (let x = x0 + 6; x < 12; x += 0.55) {
    const z = wz + Math.sin(x * 0.08) * 6;
    if (blockedLand(ctx, x, z, 2)) continue;
    walk.push({ x, z, y: terrainHeight(x, z) + 0.5, a: -Math.atan2(0.48 * Math.cos(x * 0.08), 1) });
  }
  const raw = walk.map((w) => w.y);
  const W = 5;
  const peak = raw.map((_, i) => Math.max(...raw.slice(Math.max(0, i - W), i + W + 1)));
  walk.forEach((w, i) => { const win = peak.slice(Math.max(0, i - W), i + W + 1); w.y = win.reduce((a, b) => a + b, 0) / win.length; });
  const nearWalk = (x: number, z: number, d: number) => walk.some((w) => Math.abs(w.x - x) < d && Math.abs(w.z - z) < d);

  // ---- the pools themselves are drawn by the ground shader along the terrace
  // steps (v0.40); here we only pick a few warm ones to steam
  const inPool = (x: number, z: number) => { const f = springsStep(x, z) % 1; return springsWet(x, z) > 0.6 && f > 0.15 && f < 0.75; };
  const steamAt: THREE.Vector3[] = [];
  for (let i = 0; i < 400 && steamAt.length < byQuality(q, [6, 12, 18]); i++) {
    const x = x0 + 4 + r() * (16 - x0), z = z0 + 3 + r() * (z1 - z0 - 6);
    if (inPool(x, z) && !nearWalk(x, z, 2) && steamAt.every((p) => Math.hypot(p.x - x, p.z - z) > 5)) steamAt.push(new THREE.Vector3(x, terrainHeight(x, z) + 0.2, z));
  }

  // ---- steam: soft puffs rising from a few warm pools
  const puffGeo = new THREE.IcosahedronGeometry(0.7, 1);
  const puffMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false });
  const PER = 3;
  const steam = steamAt.length ? new THREE.InstancedMesh(puffGeo, puffMat, steamAt.length * PER) : null;
  if (steam) { steam.frustumCulled = false; steam.raycast = () => {}; g.add(steam); }

  // ---- ruins: a colonnade with a broken architrave, fallen drums around it
  const free = (x: number, z: number) => !blockedLand(ctx, x, z, 4) && springsWet(x, z) < 0.3;
  let site: [number, number] = [-20, -134];
  for (let i = 0; i < 30 && blockedLand(ctx, site[0], site[1], 4); i++) site = [-40 + r() * 50, -180 + r() * 50];
  const ruin = new THREE.Group();
  const marble = 0xe9e3d6;
  ruin.add(box(14, 3.5, 5, PAL.stone, 0, -3.2, 0), box(13, 0.3, 4.2, marble, 0, 0.3, 0)); // a deep plinth, so a slope never shows under it
  const standing = [1, 1, 0.55, 1, 0.3, 1, 1];
  standing.forEach((k, i) => {
    const x = -6 + i * 2;
    ruin.add(box(0.9, 0.3, 0.9, marble, x, 0.6, -1.5), cyl(0.32, 0.36, 4.6 * k, marble, x, 0.9, -1.5, 10));
    if (k === 1) ruin.add(box(0.9, 0.35, 0.9, marble, x, 5.5, -1.5));
  });
  ruin.add(box(4.6, 0.6, 1, marble, -5, 5.85, -1.5), box(4.6, 0.6, 1, marble, 4, 5.85, -1.5));
  for (let i = 0; i < 5; i++) {
    const drum = cyl(0.36, 0.36, 0.9, marble, -5 + r() * 10, 0.75, 0.6 + r() * 1.2, 10);
    drum.rotation.z = Math.PI / 2; drum.rotation.y = r() * 3;
    ruin.add(drum);
  }
  let ry = -Infinity;
  for (const [ox, oz] of [[-7, -2.5], [7, -2.5], [-7, 2.5], [7, 2.5], [0, 0]]) ry = Math.max(ry, terrainHeight(site[0] + ox, site[1] + oz));
  ruin.position.set(site[0], ry, site[1]);
  ruin.rotation.y = r() * 0.6 - 0.3;
  ruin.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.add(ruin);

  // ---- the boardwalk: planks across the line, posts down to the rock, a rail each side
  const planks: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [], rails: THREE.Matrix4[] = [];
  walk.forEach((w, i) => {
    planks.push(placed(w.x, w.y, w.z, w.a));
    const px = -Math.sin(w.a), pz = -Math.cos(w.a); // across the path (left)
    for (const sd of [-0.95, 0.95]) {
      rails.push(placed(w.x + px * sd, w.y + 0.85, w.z + pz * sd, w.a));
      if (i % 4 === 0) {
        const gx = w.x + px * sd, gz = w.z + pz * sd, gy = terrainHeight(gx, gz) - 0.2;
        posts.push(placed(gx, gy, gz, 0, 1, w.y + 0.95 - gy, 1));
      }
    }
  });
  const plankGeo = new THREE.BoxGeometry(0.5, 0.1, 2.1); plankGeo.translate(0, 0.05, 0);
  const railGeo = new THREE.BoxGeometry(0.58, 0.08, 0.08);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 5); postGeo.translate(0, 0.5, 0);
  addAll(g, instanced(plankGeo, mat(PAL.wood), planks), instanced(railGeo, mat(PAL.woodDark), rails, false), instanced(postGeo, mat(PAL.woodDark), posts, false));

  // ---- olives, figs and grass on the green ground (mostly east, x > 6)
  const trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], tufts: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [60, 100, 150]), 1502, { margin: 2, spacing: 2, accept: (xx, zz) => (xx > 6 || r() < 0.15) && free(xx, zz) && Math.hypot(xx - site[0], zz - site[1]) > 10 })) {
    if (r() < 0.35) { tufts.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.6)); continue; }
    const s = 0.7 + r() * 0.5;
    trunks.push(placed(x, y, z, r() * 6, s, s, s, (r() - 0.5) * 0.3));
    crowns.push(placed(x, y + 1.9 * s, z, r() * 6, 1.5 * s, 1 * s, 1.5 * s));
  }
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2, 5); trunkGeo.translate(0, 1, 0);
  const crownGeo = crownGeometry(1.05); crownGeo.translate(0, 0.5, 0);
  const tuftGeo = new THREE.ConeGeometry(0.3, 0.6, 5); tuftGeo.translate(0, 0.3, 0);
  addAll(g, instanced(trunkGeo, mat(0x6f5a44), trunks), instanced(crownGeo, makeSwayMaterial(0x7d9a5a, 0.04), crowns), instanced(tuftGeo, makeSwayMaterial(0x9fb865, 0.07), tufts, false));

  const m4 = new THREE.Matrix4();
  return {
    group: g,
    update(t) {
      if (!steam) return;
      let n = 0;
      for (const [i, p] of steamAt.entries()) for (let k = 0; k < PER; k++) {
        const life = ((t * 0.22 + i * 0.37 + k / PER) % 1);
        const s = 0.6 + life * 1.6;
        m4.makeScale(s, s * 0.8, s).setPosition(p.x + Math.sin(t * 0.4 + i + k) * life * 1.2, p.y + life * 4, p.z + life * 0.8);
        steam.setMatrixAt(n++, m4);
      }
      steam.instanceMatrix.needsUpdate = true;
    },
  };
}
