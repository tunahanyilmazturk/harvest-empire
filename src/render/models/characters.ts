import * as THREE from 'three';
import { box, cyl, group, roundSphere, sphere } from '../geom';
import { PAL } from '../materials';

/** Little stylised farm worker. `shirt` and hat colours identify the role. */
export function makeWorker(shirt: number, hat: number = PAL.yellow, hatStyle: 'straw' | 'cap' | 'chef' = 'straw'): THREE.Group & { userData: { legs: THREE.Object3D[]; arms: THREE.Object3D[] } } {
  const g = new THREE.Group() as any;
  const legL = box(0.16, 0.42, 0.16, PAL.denim, 0, -0.42, 0);
  const legR = box(0.16, 0.42, 0.16, PAL.denim, 0, -0.42, 0);
  const legPivotL = group(legL); legPivotL.position.set(-0.1, 0.42, 0);
  const legPivotR = group(legR); legPivotR.position.set(0.1, 0.42, 0);
  const body = cyl(0.2, 0.24, 0.5, shirt, 0, 0.4, 0, 8);
  const head = roundSphere(0.19, PAL.skin, 0, 1.08, 0, 10);
  const armL = box(0.11, 0.42, 0.11, shirt, 0, -0.4, 0);
  const armR = box(0.11, 0.42, 0.11, shirt, 0, -0.4, 0);
  const armPivotL = group(armL); armPivotL.position.set(-0.28, 0.86, 0);
  const armPivotR = group(armR); armPivotR.position.set(0.28, 0.86, 0);
  g.add(legPivotL, legPivotR, body, head, armPivotL, armPivotR);
  if (hatStyle === 'straw') {
    g.add(cyl(0.34, 0.34, 0.04, hat, 0, 1.2, 0, 12), cyl(0.15, 0.19, 0.16, hat, 0, 1.22, 0, 10));
  } else if (hatStyle === 'cap') {
    g.add(cyl(0.2, 0.2, 0.12, hat, 0, 1.2, 0, 10), box(0.2, 0.03, 0.18, hat, 0, 1.2, 0.18));
  } else {
    g.add(cyl(0.18, 0.15, 0.3, PAL.white, 0, 1.22, 0, 10), roundSphere(0.2, PAL.white, 0, 1.52, 0, 8));
  }
  // eyes
  g.add(sphere(0.03, PAL.black, -0.07, 1.1, 0.17, 0), sphere(0.03, PAL.black, 0.07, 1.1, 0.17, 0));
  g.userData = { legs: [legPivotL, legPivotR], arms: [armPivotL, armPivotR] };
  g.traverse((o: THREE.Object3D) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Walk-cycle pose. `phase` advances with distance travelled. */
export function poseWalk(w: THREE.Group, phase: number, amount = 1): void {
  const { legs, arms } = w.userData as { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  const s = Math.sin(phase) * 0.7 * amount;
  legs[0].rotation.x = s; legs[1].rotation.x = -s;
  arms[0].rotation.x = -s; arms[1].rotation.x = s;
}

/** Working pose: arms move up and down (hammering, kneading...). */
export function poseWork(w: THREE.Group, t: number): void {
  const { legs, arms } = w.userData as { legs: THREE.Object3D[]; arms: THREE.Object3D[] };
  legs[0].rotation.x = 0; legs[1].rotation.x = 0;
  arms[0].rotation.x = -1.2 + Math.sin(t * 8) * 0.5;
  arms[1].rotation.x = -1.2 + Math.cos(t * 8) * 0.5;
}

/**
 * Moves a worker between waypoints, pausing to "work" at each one.
 * Purely cosmetic; returns an updater.
 */
export function patrol(w: THREE.Group, points: THREE.Vector3[], speed = 1.4, pause = 1.6) {
  let i = 0, wait = Math.random() * pause, phase = 0;
  w.position.copy(points[0]);
  return (t: number, dt: number, active: boolean) => {
    if (!active) { poseWork(w, t * 0.2); return; }
    if (wait > 0) { wait -= dt; poseWork(w, t); return; }
    const target = points[(i + 1) % points.length];
    const d = target.clone().sub(w.position);
    d.y = 0;
    const dist = d.length();
    if (dist < 0.05) { i = (i + 1) % points.length; wait = pause; return; }
    const step = Math.min(dist, speed * dt);
    w.position.addScaledVector(d.normalize(), step);
    w.rotation.y = Math.atan2(d.x, d.z);
    phase += step * 5;
    poseWalk(w, phase);
    w.position.y = Math.abs(Math.sin(phase)) * 0.05;
  };
}

export function makeCow(): THREE.Group {
  const g = new THREE.Group();
  const body = box(1.0, 0.6, 1.5, PAL.cow, 0, 0.55, 0);
  g.add(body);
  // spots
  g.add(box(0.5, 0.35, 0.02, PAL.cowSpot, 0.2, 0.7, 0.76), box(0.02, 0.3, 0.5, PAL.cowSpot, 0.51, 0.75, -0.2), box(0.02, 0.35, 0.45, PAL.cowSpot, -0.51, 0.65, 0.3), box(0.55, 0.02, 0.5, PAL.cowSpot, -0.1, 1.15, -0.2));
  const head = new THREE.Group();
  head.add(box(0.55, 0.5, 0.55, PAL.cow, 0, -0.25, 0.15), box(0.5, 0.25, 0.25, PAL.pink, 0, -0.3, 0.48));
  head.add(cyl(0.04, 0.06, 0.22, PAL.cream, -0.2, 0.02, 0.05, 6), cyl(0.04, 0.06, 0.22, PAL.cream, 0.2, 0.02, 0.05, 6));
  head.add(sphere(0.05, PAL.black, -0.15, 0.05, 0.43, 0), sphere(0.05, PAL.black, 0.15, 0.05, 0.43, 0));
  head.add(box(0.18, 0.08, 0.12, PAL.cowSpot, -0.33, -0.02, 0.1), box(0.18, 0.08, 0.12, PAL.cowSpot, 0.33, -0.02, 0.1));
  head.position.set(0, 1.05, 0.8);
  g.add(head);
  const legs: THREE.Object3D[] = [];
  for (const [x, z] of [[-0.35, 0.55], [0.35, 0.55], [-0.35, -0.55], [0.35, -0.55]]) {
    const leg = group(box(0.18, 0.5, 0.18, PAL.cow, 0, -0.5, 0), box(0.2, 0.1, 0.2, PAL.cowSpot, 0, -0.55, 0));
    leg.position.set(x, 0.55, z);
    g.add(leg);
    legs.push(leg);
  }
  g.add(cyl(0.03, 0.03, 0.5, PAL.cow, 0, 0.5, -0.78, 5));
  g.userData = { legs, head };
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** Wander behaviour inside a rectangle for animals. */
export function wander(obj: THREE.Group, minX: number, maxX: number, minZ: number, maxZ: number, speed = 0.6) {
  const target = new THREE.Vector3();
  let wait = Math.random() * 3, phase = Math.random() * 10;
  const pick = () => target.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  obj.position.set(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ));
  pick();
  const { legs, head } = obj.userData as { legs: THREE.Object3D[]; head: THREE.Object3D };
  return (t: number, dt: number) => {
    if (wait > 0) {
      wait -= dt;
      head.rotation.x = 0.35 + Math.sin(t * 2 + phase) * 0.15; // grazing
      for (const l of legs) l.rotation.x *= 0.9;
      return;
    }
    head.rotation.x *= 0.9;
    const d = target.clone().sub(obj.position);
    const dist = d.length();
    if (dist < 0.1) { wait = 2 + Math.random() * 5; pick(); return; }
    const want = Math.atan2(d.x, d.z);
    let diff = want - obj.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    obj.rotation.y += diff * Math.min(1, dt * 3);
    obj.position.addScaledVector(d.normalize(), Math.min(dist, speed * dt));
    phase += dt * 6;
    legs[0].rotation.x = legs[3].rotation.x = Math.sin(phase) * 0.4;
    legs[1].rotation.x = legs[2].rotation.x = -Math.sin(phase) * 0.4;
  };
}

/**
 * Delivery truck. Tier changes size/colour: pickup → box truck → big rig; tier 4 is the
 * refrigerated rig (white reefer box with a cooling unit). `paint` overrides the cab colour.
 */
export function makeTruck(tier: number, paint?: number): THREE.Group & { userData: { wheels: THREE.Object3D[]; cargo: THREE.Group } } {
  const g = new THREE.Group() as any;
  const reefer = tier >= 4;
  tier = Math.min(tier, 3);
  const colors = [PAL.red, PAL.roofBlue, PAL.orange, PAL.roofGreen];
  const c = paint ?? colors[tier];
  const len = [2.6, 3.0, 3.6, 4.4][tier];
  const wheels: THREE.Object3D[] = [];
  // chassis
  g.add(box(1.3, 0.25, len, PAL.black, 0, 0.35, 0));
  // cab
  g.add(box(1.3, 0.9, 1.1, c, 0, 0.55, len / 2 - 0.55));
  g.add(box(1.22, 0.4, 0.05, PAL.glass, 0, 1.0, len / 2 + 0.01));
  g.add(box(1.32, 0.35, 0.6, PAL.glass, 0, 1.0, len / 2 - 0.5));
  g.add(box(1.3, 0.12, 1.1, c, 0, 1.4, len / 2 - 0.55));
  g.add(box(0.2, 0.12, 0.05, PAL.yellow, -0.45, 0.65, len / 2 + 0.02), box(0.2, 0.12, 0.05, PAL.yellow, 0.45, 0.65, len / 2 + 0.02));
  const bedLen = len - 1.2;
  const cargo = new THREE.Group();
  if (tier === 0) {
    // open bed with crates
    g.add(box(1.3, 0.35, bedLen, PAL.woodLight, 0, 0.6, -0.6));
    for (let i = 0; i < 4; i++) cargo.add(box(0.5, 0.45, 0.5, PAL.plank, (i % 2 ? 0.28 : -0.28), 0.95, -0.25 - Math.floor(i / 2) * 0.6));
  } else {
    // box body; cargo shown as a sliding crate stack at the rear
    g.add(box(1.4, 1.3, bedLen, tier >= 2 ? PAL.white : PAL.cream, 0, 0.6, -0.6));
    g.add(box(1.42, 0.25, bedLen * 0.7, reefer ? 0x5fb4e0 : c, 0, 1.1, -0.6));
    if (reefer) {
      // cooling unit on the front of the box and a frosty stripe
      g.add(box(1.0, 0.7, 0.3, PAL.metal, 0, 1.15, -0.6 + bedLen / 2 + 0.1));
      g.add(box(0.7, 0.08, 0.04, PAL.metalDark, 0, 1.5, -0.6 + bedLen / 2 + 0.26));
      g.add(box(1.43, 0.08, bedLen * 0.9, 0xbfe6f7, 0, 1.75, -0.6));
    }
    for (let i = 0; i < 2; i++) cargo.add(box(0.5, 0.4, 0.4, PAL.plank, -0.3 + i * 0.6, 1.95, -0.6));
  }
  g.add(cargo);
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.25, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const zs = tier >= 3 ? [len / 2 - 0.55, -len / 2 + 0.5, -len / 2 + 1.2] : [len / 2 - 0.55, -len / 2 + 0.55];
  for (const z of zs) for (const x of [-0.68, 0.68]) {
    const w = new THREE.Mesh(wheelGeo, (box(1, 1, 1, PAL.black).material as THREE.Material));
    w.position.set(x, 0.32, z);
    w.castShadow = true;
    g.add(w);
    wheels.push(w);
  }
  g.userData = { wheels, cargo };
  return g;
}

export function makeTractor(): THREE.Group & { userData: { wheels: THREE.Object3D[] } } {
  const g = new THREE.Group() as any;
  g.add(box(1.0, 0.6, 1.8, PAL.roofGreen, 0, 0.55, 0.2));
  g.add(box(0.9, 0.9, 0.8, PAL.roofGreen, 0, 1.1, -0.4));
  g.add(box(0.85, 0.5, 0.82, PAL.glass, 0, 1.3, -0.4));
  g.add(box(0.95, 0.08, 0.9, PAL.yellow, 0, 2.0, -0.4));
  g.add(cyl(0.06, 0.06, 0.6, PAL.black, 0.3, 1.1, 0.8, 6));
  const wheels: THREE.Object3D[] = [];
  const big = new THREE.CylinderGeometry(0.55, 0.55, 0.35, 12); big.rotateZ(Math.PI / 2);
  const small = new THREE.CylinderGeometry(0.32, 0.32, 0.25, 10); small.rotateZ(Math.PI / 2);
  const tire = box(1, 1, 1, PAL.black).material as THREE.Material;
  for (const x of [-0.65, 0.65]) {
    const b = new THREE.Mesh(big, tire); b.position.set(x, 0.55, -0.45); b.castShadow = true; g.add(b); wheels.push(b);
    const s = new THREE.Mesh(small, tire); s.position.set(x, 0.32, 0.85); s.castShadow = true; g.add(s); wheels.push(s);
  }
  // rear harvester rake
  g.add(box(2.2, 0.3, 0.3, PAL.yellow, 0, 0.35, -1.25));
  const driver = new THREE.Group();
  driver.add(roundSphere(0.17, PAL.skin, 0, 1.45, -0.4, 8), cyl(0.3, 0.3, 0.04, PAL.yellow, 0, 1.6, -0.4, 10));
  g.add(driver);
  g.userData = { wheels };
  return g;
}
