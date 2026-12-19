import * as THREE from 'three';
import { CROSSING, RAIL_X } from './roads';
import { PAL, mat } from '../materials';

/** The railway runs from z = −RAIL_END to +RAIL_END along x = RAIL_X. */
export const RAIL_END = 192;
/** Half width of the flat rail bed carved into the terrain. */
export const RAIL_BED_HALF = 2.6;
/** Gauge: distance of each rail from the track centre. */
const RAIL_OFF = 0.72;

/**
 * Static track (v0.14): a ballast bed, instanced sleepers and two steel rails along
 * the west edge of the valley. Sleepers are left out where the city road crosses,
 * the level crossing's deck covers that spot instead.
 */
export function buildRailway(height: (x: number, z: number) => number, quality: number): THREE.Group {
  const g = new THREE.Group();
  g.name = 'railway';
  const y0 = (z: number) => Math.max(0, height(RAIL_X, z));
  // ballast: one long strip following the (flat) bed
  const segs = 140;
  const bal = new THREE.PlaneGeometry(3.4, RAIL_END * 2, 1, segs);
  bal.rotateX(-Math.PI / 2);
  const p = bal.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, y0(p.getZ(i)) + 0.06);
  bal.computeVertexNormals();
  const ballast = new THREE.Mesh(bal, mat(0x9a9186));
  ballast.position.x = RAIL_X;
  ballast.receiveShadow = true;
  g.add(ballast);
  // sleepers
  const step = quality >= 1 ? 0.75 : 1.1;
  const zs: number[] = [];
  for (let z = -RAIL_END; z <= RAIL_END; z += step) if (Math.abs(z - CROSSING[1]) > 1.8) zs.push(z);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 0.14, 0.32), mat(PAL.woodDark), zs.length);
  const m = new THREE.Matrix4();
  zs.forEach((z, i) => { m.makeTranslation(RAIL_X, y0(z) + 0.14, z); sl.setMatrixAt(i, m); });
  sl.receiveShadow = true;
  g.add(sl);
  // rails: thin steel ribbons (two boxes per 10 m piece so they follow the bed)
  const piece = 10;
  const railGeo = new THREE.BoxGeometry(0.12, 0.14, piece + 0.02);
  const n = Math.round((RAIL_END * 2) / piece);
  const rails = new THREE.InstancedMesh(railGeo, mat(0xb8c0c8, { flat: false }), n * 2);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const z = -RAIL_END + piece * (i + 0.5);
    for (const dx of [-RAIL_OFF, RAIL_OFF]) { m.makeTranslation(RAIL_X + dx, y0(z) + 0.28, z); rails.setMatrixAt(k++, m); }
  }
  rails.castShadow = true;
  g.add(rails);
  return g;
}
