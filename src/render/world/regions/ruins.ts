import * as THREE from 'three';
import { crownGeometry, cypressGeometry, trunkGeometry } from '../../foliage';
import { box, cyl, group, roundSphere } from '../../geom';
import { PAL, mat } from '../../materials';
import { makeSwayMaterial } from '../../shaders';
import { THEATRE, terrainHeight } from '../terrain';
import { celsus } from './landmarks';
import { SITES } from '../terrain';
import { addAll, byQuality, cottage, drapedRect, drapedStrip, instanced, lantern, placed, plant, rng, scatter, stand, type SceneryBuild, type SceneryContext } from './shared';

const TEMPLE: [number, number] = [114, 168];
const AGORA: [number, number] = [91, 163];
const MARBLE = 0xece5d4, WORN = 0xd6ccb4;

/** Efes (v0.60): a theatre cut into the slope, a columned temple, a street of columns and olive groves. */
export function buildRuins(ctx: SceneryContext): SceneryBuild {
  const g = new THREE.Group(), q = ctx.quality, r = rng(621), { x: tx, z: tz, r0, r1 } = THEATRE;

  // ---- seats: stone blocks along every step, with stairways between the wedges
  const seats: THREE.Matrix4[] = [];
  for (let ring = 0; ring < 7; ring++) {
    const d = r0 + 1 + ring * 2, n = Math.floor((d * Math.PI) / 1.35);
    if (d > r1 + 0.5) break;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * 0.75 + (i / n) * Math.PI, f = ((i / n) * 5) % 1;
      if (f < 0.6 / d || (ring > 3 && r() < 0.07)) continue;
      const x = tx + Math.cos(a) * d, z = tz + Math.sin(a) * d;
      seats.push(placed(x, 1.8 + ring * 1.04, z, -a + Math.PI / 2, 1, 0.92 + r() * 0.12, 1));
    }
  }
  const seat = new THREE.BoxGeometry(1.24, 0.75, 1.35); seat.translate(0, 0.3, 0);
  addAll(g, instanced(seat, mat(MARBLE, { surface: 'stone' }), seats));
  const stage = group(cyl(r0 - 0.4, r0 - 0.4, 0.2, 0xe2d3b0, 0, 0, 0, 28));
  // the stage wall stands low, so the seats show over it
  stage.add(box(13, 0.9, 3, MARBLE, 0, 0, 7.6), box(13.4, 0.2, 3.3, WORN, 0, 0.9, 7.6));
  for (let i = 0; i < 6; i++) if (i !== 4) stage.add(cyl(0.26, 0.32, i === 1 ? 1.4 : 2.7, MARBLE, -5.5 + i * 2.2, 1.1, 7.8, 8));
  stage.add(box(4.9, 0.4, 0.8, MARBLE, 0, 3.8, 7.8));
  stand(g, stage, tx, tz, Math.PI / 4, 0.03);

  // ---- the temple: a stepped base, a colonnade with a broken corner, one gable still up
  const temple = group(box(17, 0.5, 11, WORN), box(16, 0.5, 10, MARBLE, 0, 0.5), box(15, 0.4, 9, WORN, 0, 1));
  const column = (x: number, z: number, h: number) => {
    temple.add(cyl(0.38, 0.46, h, MARBLE, x, 1.4, z, 10), cyl(0.6, 0.6, 0.22, WORN, x, 1.4, z, 10));
    if (h > 4.5) temple.add(box(1.15, 0.35, 1.15, MARBLE, x, 1.4 + h, z));
  };
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) column(-6.6 + i * 2.2, s * 3.8, s > 0 && i > 4 ? 1.2 + (6 - i) * 1.3 : 5);
  for (const z of [-1.3, 1.3]) { column(-6.6, z, 5); column(6.6, z, z > 0 ? 2.2 : 5); }
  temple.add(box(14.6, 0.7, 1.2, MARBLE, 0, 6.75, -3.8), box(10, 0.7, 1.2, MARBLE, -2.3, 6.75, 3.8), box(1.2, 0.7, 8.6, MARBLE, -6.6, 6.75, 0));
  const gable = new THREE.Shape([new THREE.Vector2(-4.6, 0), new THREE.Vector2(4.6, 0), new THREE.Vector2(0, 2.1)]);
  const front = new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: 0.8, bevelEnabled: false }), mat(MARBLE, { surface: 'stone' }));
  front.rotation.y = Math.PI / 2; front.position.set(-7, 7.45, 0); temple.add(front);
  temple.add(box(6, 2.6, 4.4, WORN, -1, 1.4, 0));
  // ---- the library of Celsus
  stand(g, celsus(), SITES.celsus.x, SITES.celsus.z, Math.PI / 4, 0.1);
  stand(g, temple, TEMPLE[0], TEMPLE[1], -0.35, -0.3);

  // ---- the paved street with its columns, some fallen
  const street: [number, number][] = [[123, 121], [120, 131], [118, 142], [117, 154]];
  g.add(drapedStrip(street, 4, mat(0xdfd5be, { surface: 'paving' }), 0.08));
  const pts = new THREE.CatmullRomCurve3(street.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const whole: THREE.Matrix4[] = [], drums: THREE.Matrix4[] = [], n = 9;
  for (let i = 1; i < n; i++) {
    const p = pts.getPointAt(i / n), t = pts.getTangentAt(i / n);
    for (const s of [-1, 1]) {
      const x = p.x - t.z * 3.1 * s, z = p.z + t.x * 3.1 * s, y = terrainHeight(x, z);
      if (r() < 0.62) whole.push(placed(x, y, z, 0, 1, 0.85 + r() * 0.2, 1));
      else for (let k = 0; k < 3; k++) drums.push(placed(x + k * 1.1 * t.x, y + 0.35, z + k * 1.1 * t.z, -Math.atan2(t.z, t.x) + r() * 0.3, 1, 1, 1, 0, Math.PI / 2));
    }
  }
  const col = new THREE.CylinderGeometry(0.3, 0.37, 4.2, 9); col.translate(0, 2.1, 0);
  addAll(g, instanced(col, mat(MARBLE, { surface: 'stone' }), whole), instanced(new THREE.CylinderGeometry(0.36, 0.36, 1, 9), mat(WORN, { surface: 'stone' }), drums));

  // ---- the market square: worn paving, a ring of columns round a statue
  const [ax, az] = AGORA;
  g.add(drapedRect(ax, az, 12.5, 12.5, Math.PI / 4, mat(0xdfd5be, { surface: 'paving' }), 0.1));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; if (i % 5 === 3) continue; stand(g, group(cyl(0.3, 0.36, i % 4 === 1 ? 1.5 : 3.6, MARBLE, 0, 0, 0, 9)), ax + Math.cos(a) * 5.4, az + Math.sin(a) * 5.4); }
  const statue = group(box(1.6, 1.3, 1.6, WORN), box(1.9, 0.2, 1.9, MARBLE, 0, 1.3), cyl(0.34, 0.62, 1.7, MARBLE, 0, 1.5, 0, 9), cyl(0.3, 0.36, 0.9, MARBLE, 0, 3.1, 0, 9), roundSphere(0.3, MARBLE, 0, 4.3, 0, 10), box(0.2, 1.3, 0.2, MARBLE, 0.5, 3.4, 0.2));
  statue.children[5].rotation.z = -0.5; stand(g, statue, ax, az, Math.PI / 4);

  // ---- olives, cypresses, fallen blocks
  const clear = (x: number, z: number) => Math.hypot(x - tx, z - tz) > r1 + 4 && Math.hypot(x - TEMPLE[0], z - TEMPLE[1]) > 12 && Math.hypot(x - AGORA[0], z - AGORA[1]) > 10 && !pts.getSpacedPoints(24).some((p) => Math.hypot(p.x - x, p.z - z) < 5);
  const olive = crownGeometry(1.5, 0.8); olive.translate(0, 2.2, 0);
  plant(g, r, scatter(ctx, byQuality(q, [22, 32, 44]), 622, { margin: 4, spacing: 6, accept: clear }), { trunk: trunkGeometry(0.16, 0.34, 1.6, 4, 0.8, 4), crown: olive, crownMat: makeSwayMaterial(0x93a86a, 0.03) });
  addAll(g, instanced(cypressGeometry(0.85, 6.6, 0.3), makeSwayMaterial(0x2c5a35, 0.015), scatter(ctx, 12, 623, { margin: 4, spacing: 9, accept: clear }).map(([x, z, y]) => placed(x, y, z, 0, 0.85 + r() * 0.4))));
  const block = new THREE.BoxGeometry(1.1, 0.7, 0.8); block.translate(0, 0.25, 0);
  addAll(g, instanced(block, mat(WORN, { surface: 'stone' }), scatter(ctx, byQuality(q, [20, 34, 50]), 624, { margin: 4, accept: clear }).map(([x, z, y]) => placed(x, y, z, r() * 6, 0.6 + r() * 0.7, 0.6 + r() * 0.7, 0.8 + r() * 0.5, 0.1, 0.15))));
  // the dig: a tent, a table and trestles
  stand(g, group(cottage(3.4, 1.7, 2.8, 0xf3e3c3, 0xe0803a), box(2.2, 0.9, 1, PAL.wood, 3.6, 0, 0.6), box(0.5, 0.5, 0.4, MARBLE, 3.5, 0.9, 0.6)), 74, 158, 0.9);
  for (const [x, z] of [[77, 160], [99, 158], [84, 168], [98, 152]]) g.add(lantern(x, terrainHeight(x, z), z));
  return { group: g };
}
