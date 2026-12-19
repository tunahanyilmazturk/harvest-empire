import * as THREE from 'three';
import { box, cyl } from '../../geom';
import { PAL, mat } from '../../materials';
import { globalUniforms, makeSwayMaterial } from '../../shaders';
import { terrainHeight } from '../terrain';
import { addAll, blockedLand, byQuality, instanced, placed, rng, scatter, type SceneryBuild, type SceneryContext } from './shared';

const TRAVERTINE = 0xf2f0ea;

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

  // ---- pools on flat travertine steps (x < 16), each with a white lip
  const CELL = 3.5;
  const pools: THREE.Matrix4[] = [], lips: THREE.Matrix4[] = [], steamAt: THREE.Vector3[] = [];
  const pooled = new Set<string>();
  for (let x = x0 + 4; x < 14; x += CELL) for (let z = z0 + 3; z < z1 - 3; z += CELL) {
    const cx = x + CELL / 2, cz = z + CELL / 2;
    if (blockedLand(ctx, cx, cz, 3)) continue;
    const hs = [terrainHeight(x, z), terrainHeight(x + CELL, z), terrainHeight(x, z + CELL), terrainHeight(x + CELL, z + CELL), terrainHeight(cx, cz)];
    const lo = Math.min(...hs), hi = Math.max(...hs);
    if (hi - lo > 0.3 || r() < 0.15) continue;
    pooled.add(`${x},${z}`);
    // rounded pools: slightly irregular discs that overlap into chains
    const sx = CELL * (0.5 + r() * 0.12), sz = CELL * (0.5 + r() * 0.12);
    pools.push(placed(cx, hi + 0.2, cz, r() * 6, sx * 0.86, 1, sz * 0.86));
    lips.push(placed(cx, hi - 0.15, cz, 0, sx, 1, sz));
    if (r() < 0.22) steamAt.push(new THREE.Vector3(cx, hi + 0.2, cz));
  }
  const poolGeo = new THREE.CircleGeometry(1, 14); poolGeo.rotateX(-Math.PI / 2);
  const lipGeo = new THREE.CylinderGeometry(1, 1.05, 0.3, 14); lipGeo.translate(0, 0.15, 0);
  const poolMat = new THREE.MeshLambertMaterial({ color: 0x5fd3e0, emissive: 0x0d4a52, transparent: true, opacity: 0.9 });
  const pm = instanced(poolGeo, poolMat, pools, false);
  if (pm) pm.receiveShadow = true;
  addAll(g, instanced(lipGeo, mat(TRAVERTINE), lips, false), pm);

  // ---- steam: soft puffs rising from a few warm pools
  const puffGeo = new THREE.IcosahedronGeometry(0.7, 1);
  const puffMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false });
  const PER = 3;
  const steam = steamAt.length ? new THREE.InstancedMesh(puffGeo, puffMat, steamAt.length * PER) : null;
  if (steam) { steam.frustumCulled = false; steam.raycast = () => {}; g.add(steam); }

  // ---- ruins: a colonnade with a broken architrave, fallen drums around it
  const free = (x: number, z: number) => !blockedLand(ctx, x, z, 4) && ![...pooled].some((k) => { const [px, pz] = k.split(',').map(Number); return Math.hypot(px + CELL / 2 - x, pz + CELL / 2 - z) < 4; });
  let site: [number, number] = [-20, -134];
  for (let i = 0; i < 30 && !free(site[0], site[1]); i++) site = [-40 + r() * 50, -180 + r() * 50];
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

  // ---- boardwalk across the terraces, following the ground
  const planks: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [];
  const wz = (z0 + z1) / 2 + 6;
  for (let x = x0 + 6; x < 10; x += 1.1) {
    const z = wz + Math.sin(x * 0.08) * 6;
    if (blockedLand(ctx, x, z, 2)) continue;
    const y = terrainHeight(x, z) + 0.45;
    planks.push(placed(x, y, z, 0, 1, 1, 1));
    if (Math.round(x / 1.1) % 3 === 0) for (const s of [-0.9, 0.9]) posts.push(placed(x, y - 0.6, z + s, 0, 1, 1.4, 1));
  }
  const plankGeo = new THREE.BoxGeometry(1.18, 0.1, 2); plankGeo.translate(0, 0.05, 0);
  const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 1, 5); postGeo.translate(0, 0.5, 0);
  addAll(g, instanced(plankGeo, mat(PAL.wood), planks), instanced(postGeo, mat(PAL.woodDark), posts, false));

  // ---- olives, figs and grass on the green ground (mostly east, x > 6)
  const trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[] = [], tufts: THREE.Matrix4[] = [];
  for (const [x, z, y] of scatter(ctx, byQuality(q, [60, 100, 150]), 1502, { margin: 2, spacing: 2, accept: (xx, zz) => (xx > 6 || r() < 0.15) && free(xx, zz) && Math.hypot(xx - site[0], zz - site[1]) > 10 })) {
    if (r() < 0.35) { tufts.push(placed(x, y, z, r() * 6, 0.6 + r() * 0.6)); continue; }
    const s = 0.7 + r() * 0.5;
    trunks.push(placed(x, y, z, r() * 6, s, s, s, (r() - 0.5) * 0.3));
    crowns.push(placed(x, y + 1.9 * s, z, r() * 6, 1.5 * s, 1 * s, 1.5 * s));
  }
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 2, 5); trunkGeo.translate(0, 1, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1, 0); crownGeo.translate(0, 0.5, 0);
  const tuftGeo = new THREE.ConeGeometry(0.3, 0.6, 5); tuftGeo.translate(0, 0.3, 0);
  addAll(g, instanced(trunkGeo, mat(0x6f5a44), trunks), instanced(crownGeo, makeSwayMaterial(0x7d9a5a, 0.04), crowns), instanced(tuftGeo, makeSwayMaterial(0x9fb865, 0.07), tufts, false));

  const m4 = new THREE.Matrix4();
  return {
    group: g,
    update(t) {
      const l = globalUniforms.uLight.value;
      poolMat.emissive.setRGB(0.05 * l.r, 0.29 * l.g, 0.32 * l.b);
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
