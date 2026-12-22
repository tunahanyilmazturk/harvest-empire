import * as THREE from 'three';
import { pineGeometry } from '../../foliage';
import { REGIONS, WORLD } from '../../../data';
import { box } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { RAIL_X, ROAD_TUNNEL_X } from '../roads';
import { RAIL_END } from '../railway';
import { bayEdge, landWeights, terrainHeight } from '../terrain';
import { addAll, byQuality, instanced, placed, rng } from './shared';

/**
 * The mountains round the map (never for sale): pines on the lower slopes,
 * scree and boulders higher up, and stone tunnel portals where the railway
 * and the city road leave the map.
 */
export function buildWild(quality: number): THREE.Group {
  const g = new THREE.Group();
  const r = rng(131);
  const half = WORLD.size / 2 - 4;
  // bucketed by quadrant so each part can be culled on its own
  const pinesQ: THREE.Matrix4[][] = [[], [], [], []], rocksQ: THREE.Matrix4[][] = [[], [], [], []];
  let count = 0;
  const target = byQuality(quality, [220, 400, 600]);
  for (let i = 0; i < target * 10 && count < target; i++) {
    const x = WORLD.centerX + (r() * 2 - 1) * half, z = WORLD.centerZ + (r() * 2 - 1) * half;
    const w = landWeights(x, z).wild;
    if (w < 0.6) continue;
    if (bayEdge(x, z) < 0.35) continue; // the open sea of the bay
    if (Math.abs(x - RAIL_X) < 10 && Math.abs(z) > RAIL_END - 6) continue;
    if (x < ROAD_TUNNEL_X + 6 && Math.abs(z - 12.4) < 9) continue;
    if (REGIONS.some((reg) => x > reg.rect[0] - 2 && x < reg.rect[2] + 2 && z > reg.rect[1] - 2 && z < reg.rect[3] + 2)) continue;
    const y = terrainHeight(x, z);
    const qd = (x < WORLD.centerX ? 0 : 1) + (z < WORLD.centerZ ? 0 : 2);
    if (y < 24 && r() < 0.75) { pinesQ[qd].push(placed(x, y, z, r() * 6, 1 + r() * 0.8)); count++; }
    else if (y < 30) { rocksQ[qd].push(placed(x, y - 0.3, z, r() * 6, 1 + r() * 2.2, 0.7 + r() * 1.2, 1 + r() * 2)); count++; }
  }
  const trunk = new THREE.CylinderGeometry(0.2, 0.3, 1.6, 5); trunk.translate(0, 0.8, 0);
  const pine = pineGeometry(1.6, 4.4, 0.9, true);
  const rock = new THREE.DodecahedronGeometry(1, 0); rock.translate(0, 0.3, 0);
  const pineMat = makeSwayMaterial(0x2f6e3e, 0.02);
  for (let k = 0; k < 4; k++) addAll(g, instanced(trunk, mat(PAL.trunk), pinesQ[k], false), instanced(pine, pineMat, pinesQ[k], false), instanced(rock, mat(0x8d8a80), rocksQ[k], false));

  // tunnel portals
  for (const dir of [1, -1]) {
    const p = tunnelPortal(5.4, 5.2);
    p.position.set(RAIL_X, 0, dir * RAIL_END);
    p.rotation.y = dir > 0 ? Math.PI : 0;
    g.add(p);
  }
  const road = tunnelPortal(6.2, 4.6);
  road.position.set(ROAD_TUNNEL_X, Math.max(0, terrainHeight(ROAD_TUNNEL_X + 0.6, 12.4)), 12.4);
  road.rotation.y = -Math.PI / 2;
  g.add(road);
  return g;
}

/** A stone arch with a dark mouth; local +z faces out of the mountain. */
function tunnelPortal(w: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(PAL.stone), dark = mat(0x1d1f24);
  const pillar = 1.1;
  g.add(box(pillar, h, 1.4, stone, -w / 2 - pillar / 2, 0, 0), box(pillar, h, 1.4, stone, w / 2 + pillar / 2, 0, 0));
  // arch voussoirs
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const a = Math.PI * (i / n);
    const bx = Math.cos(a) * (w / 2 + 0.55), by = h + Math.sin(a) * (w / 2) * 0.55;
    const b = box(0.9, 0.7, 1.5, i % 2 ? PAL.stone : PAL.stoneDark, bx, by - 0.35, 0);
    b.rotation.z = a - Math.PI / 2;
    g.add(b);
  }
  g.add(box(w + pillar * 2 + 2, 1.2, 1.6, stone, 0, h + w * 0.28 + 0.2, -0.1));
  // dark mouth: back plane and a half-disc on top
  g.add(box(w, h, 0.2, dark, 0, 0, -0.75));
  const top = new THREE.Mesh(new THREE.CircleGeometry(w / 2, 16, 0, Math.PI), dark);
  top.scale.y = 0.55;
  top.position.set(0, h, -0.74);
  g.add(top);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
