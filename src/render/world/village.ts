import * as THREE from 'three';
import { BUILDING_MAP, DISTRICTS } from '../../data';
import { crownGeometry, trunkGeometry } from '../foliage';
import { box, cyl, group, roundSphere } from '../geom';
import { PAL, mat } from '../materials';
import { mergeParts } from '../models/mergeStatic';
import { makeSwayMaterial } from '../shaders';
import { terrainHeight } from './terrain';

/** The farm square (v0.44): paved ground between bread street and the Depo. Kept free of trees. */
export const SQUARE = { x: 9.6, z: 5.2, hx: 7.4, hz: 3 };

/** Paving, a fountain (a child of its own named `fountain`: the bazaar can replace it), benches, lanterns, flower beds and four trimmed trees. */
export function buildSquare(): THREE.Group {
  const g = new THREE.Group(), fountain = new THREE.Group(), { hx, hz } = SQUARE;
  fountain.name = 'fountain';
  g.add(box(hx * 2, 0.12, hz * 2, PAL.stone, 0, 0, 0), box(hx * 2 - 0.6, 0.16, hz * 2 - 0.6, 0xe6dcc4, 0, 0, 0));
  for (let i = -5; i <= 5; i++) for (let k = -2; k <= 2; k++) if ((i + k) % 2 && Math.hypot(i * 1.2, k * 1.05) > 2.2) g.add(box(1.14, 0.18, 1, 0xd6c8a8, i * 1.2, 0, k * 1.05));
  // the fountain
  const water = cyl(1.35, 1.35, 0.06, 0x7fd0e8, 0, 0.5, 0, 20);
  fountain.add(cyl(1.75, 1.85, 0.5, PAL.stone, 0, 0.1, 0, 20), cyl(1.42, 1.42, 0.52, 0x9aa4a8, 0, 0.1, 0, 20), cyl(1.8, 1.8, 0.1, 0xf0ead8, 0, 0.58, 0, 20), water);
  water.position.y += 0.13;
  fountain.add(cyl(0.2, 0.3, 1.2, 0xf0ead8, 0, 0.5, 0, 10), cyl(0.7, 0.3, 0.22, 0xf0ead8, 0, 1.6, 0, 14), cyl(0.58, 0.58, 0.05, 0x7fd0e8, 0, 1.8, 0, 14), roundSphere(0.2, PAL.gold, 0, 2, 0, 10));
  const bulb = mat(PAL.yellow, { emissive: 0x806010 });
  for (const sx of [-1, 1]) {
    // benches face the fountain
    g.add(box(0.5, 0.1, 1.8, PAL.wood, sx * 3.4, 0.5, 0), box(0.1, 0.5, 1.8, PAL.wood, sx * 3.68, 0.6, 0), box(0.4, 0.4, 0.12, PAL.woodDark, sx * 3.4, 0.12, -0.7), box(0.4, 0.4, 0.12, PAL.woodDark, sx * 3.4, 0.12, 0.7));
    for (const sz of [-1, 1]) {
      const x = sx * (hx - 1.3), z = sz * (hz - 0.95);
      g.add(box(1.3, 0.45, 1.3, PAL.woodDark, x, 0.1, z), box(1.1, 0.1, 1.1, PAL.soil, x, 0.5, z));
      const trunk = new THREE.Mesh(trunkGeometry(0.09, 0.14, 1.3, 2, 0.4), mat(PAL.trunk)); trunk.position.set(x, 0.55, z);
      const crown = new THREE.Mesh(crownGeometry(0.85, 1, 4 + sx + sz), makeSwayMaterial(PAL.leafLight, 0.02, false, 'tree')); crown.position.set(x, 2.3, z);
      trunk.castShadow = crown.castShadow = true;
      g.add(trunk, crown);
      const lx = sx * 2.5, lz = sz * (hz - 0.6), head = roundSphere(0.17, PAL.yellow, lx, 2.2, lz, 8);
      head.material = bulb;
      g.add(cyl(0.06, 0.09, 2.1, 0x2f3a35, lx, 0.1, lz, 6), head, cyl(0.04, 0.2, 0.12, 0x2f3a35, lx, 2.36, lz, 6));
      for (let k = 0; k < 4; k++) g.add(roundSphere(0.13, [PAL.red, PAL.yellow, PAL.pink, PAL.white][k], sx * (3.3 + k * 0.42), 0.26, sz * (hz - 0.55), 6));
    }
  }
  g.position.set(SQUARE.x, terrainHeight(SQUARE.x, SQUARE.z), SQUARE.z);
  g.add(fountain);
  mergeParts(g, new Set([fountain]));
  return g;
}

export function signTexture(name: string, color: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fff3d8'; c.fillRect(0, 0, 512, 128);
  c.fillStyle = color; c.fillRect(9, 9, 494, 110);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  let size = 84;
  do { c.font = `700 ${size}px Fredoka, system-ui, sans-serif`; size -= 2; } while (c.measureText(name).width > 460 && size > 28);
  c.lineWidth = 12; c.lineJoin = 'round'; c.strokeStyle = '#3b2a1e'; c.strokeText(name, 256, 68);
  c.fillStyle = '#ffffff'; c.fillText(name, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Name boards at the entrance of each street; one appears once its first building can be built. */
export class DistrictSigns {
  readonly group = new THREE.Group();
  private signs: { g: THREE.Group; stage: number }[] = [];
  /** The yard's board carries the farm's own name once it has one. */
  private yard!: { m: THREE.MeshLambertMaterial; name: string; color: string };
  private farmName = '';

  constructor() {
    for (const d of DISTRICTS) {
      if (!d.sign) continue;
      const g = group(cyl(0.09, 0.12, 2.2, PAL.woodDark, -1.7, 0, 0, 6), cyl(0.09, 0.12, 2.2, PAL.woodDark, 1.7, 0, 0, 6));
      const m = new THREE.MeshLambertMaterial({ map: signTexture(d.name, d.color) });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.05), m); board.position.z = 0.09;
      const back = board.clone(); back.position.z = -0.09; back.rotation.y = Math.PI;
      const head = group(box(4.4, 1.25, 0.14, PAL.woodDark, 0, -0.625, 0), board, back);
      head.position.set(0, 2.05, 0.16); head.rotation.x = -0.42; // leans back, so it reads from above
      g.add(head);
      const [x, z] = d.sign;
      if (d.id === 'center') { this.yard = { m, name: d.name, color: d.color }; g.scale.setScalar(1.3); }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = Math.PI / 4; // towards the resting camera
      mergeParts(g, new Set());
      g.traverse((o) => { o.raycast = () => {}; });
      this.signs.push({ g, stage: Math.min(...(d.buildings.length ? d.buildings : ['farmhouse']).map((b) => BUILDING_MAP[b].stageRequired)) });
      this.group.add(g);
    }
  }

  setFarmName(name: string): void {
    if (name === this.farmName) return;
    this.farmName = name;
    const { m } = this.yard;
    m.map?.dispose();
    m.map = signTexture(name || this.yard.name, this.yard.color);
  }

  setStage(stage: number): void { for (const s of this.signs) s.g.visible = stage >= s.stage; }
}
