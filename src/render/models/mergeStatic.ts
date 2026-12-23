import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingModel, BuildingStatus, ViewInfo } from './types';

/**
 * Draw-call reduction for building models and region scenery.
 *
 * A model is built from dozens of small boxes and cylinders, each its own
 * mesh and therefore its own draw call (twice, with the shadow pass). Most of
 * them never move. This merges every static mesh that shares a material into
 * one mesh per material, so a building costs a handful of draw calls.
 *
 * Which parts move is found by probing: the model's update() runs through a
 * set of states (working, ready, full, idle, with and without a worker, over
 * time) and every object whose transform, visibility or material changes is
 * dynamic, together with everything below it. The probe's changes are undone
 * afterwards. Instanced meshes, transparent or custom-shader materials and
 * meshes with extra geometry attributes are left alone.
 */

const STATUSES: BuildingStatus[] = ['working', 'ready', 'full', 'noInput', 'idle'];

interface Snap { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; v: boolean; m: THREE.Material | THREE.Material[] | undefined }

function snapshot(root: THREE.Object3D): Snap[] {
  const out: Snap[] = [];
  root.traverse((o) => out.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible, m: (o as THREE.Mesh).material }));
  return out;
}

function changed(a: Snap): boolean {
  const o = a.o;
  return !o.position.equals(a.p) || !o.quaternion.equals(a.q) || !o.scale.equals(a.s) || o.visible !== a.v || (o as THREE.Mesh).material !== a.m;
}

/**
 * Runs `steps` (calls into an update function) and returns every object they move, hide or
 * re-material, plus objects they add. The objects' transforms, visibility and materials are
 * restored afterwards. If a step throws, everything counts as dynamic (nothing gets merged).
 * `reach` collects where the moving parts get to (boxes in the root's parent frame).
 */
export function probeDynamic(root: THREE.Object3D, steps: (() => void)[], reach?: THREE.Box3[]): Set<THREE.Object3D> {
  const dynamic = new Set<THREE.Object3D>();
  if (!steps.length) return dynamic;
  const before = snapshot(root);
  const known = new Set(before.map((s) => s.o));
  try {
    for (const step of steps) {
      step();
      for (const s of before) if (!dynamic.has(s.o) && changed(s)) dynamic.add(s.o);
      if (!reach) continue;
      root.updateMatrixWorld(true);
      for (const o of dynamic) if (o.visible) o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (!m.isMesh || !m.visible || (m as unknown as THREE.InstancedMesh).isInstancedMesh) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        reach.push(m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld));
      });
    }
  } catch {
    root.traverse((o) => dynamic.add(o));
  }
  // parts that say they move (doors, machines) may have stood still during the probe
  root.traverse((o) => { if (!known.has(o) || o.userData.moving) dynamic.add(o); });
  for (const s of before) {
    s.o.position.copy(s.p); s.o.quaternion.copy(s.q); s.o.scale.copy(s.s); s.o.visible = s.v;
    if (s.m !== undefined) (s.o as THREE.Mesh).material = s.m;
  }
  return dynamic;
}

/** Probe steps for a building model: every status, with and without a worker, over time. */
function modelSteps(model: BuildingModel, tier: number, stage: number): (() => void)[] {
  const update = model.update?.bind(model);
  if (!update) return [];
  const steps: (() => void)[] = [];
  let t = 0;
  for (const worker of [false, true]) for (const status of STATUSES) for (const progress of [0, 0.35, 0.7, 1]) {
    const at = (t += 1.7);
    const k = Math.round(at / 1.7);
    const storage = { docks: 1 + (k % 3), bays: [k % 2 ? progress : -1, k % 3 ? 0.5 : -1, k % 4 ? -1 : 0], mods: { dock: k % 3, forklift: k % 5, racks: k % 5, special: k % 4 } };
    const info: ViewInfo = { status, progress, level: 100, tier, worker, manager: worker, stage, fill: progress, storage, fair: k % 2 === 0 };
    steps.push(() => update(at, 0.25, info));
  }
  return steps;
}

function mergeable(m: THREE.Mesh): boolean {
  if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh) return false;
  const mt = m.material;
  if (!mt || Array.isArray(mt)) return false;
  if (mt.transparent || (mt as THREE.ShaderMaterial).isShaderMaterial) return false;
  // sway/grow materials bend vertices in object space: merging would move the pivot
  // (procedural surfaces only recolour by position, so they merge fine)
  if (mt.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !mt.userData.surface) return false;
  if (m.geometry.morphAttributes && Object.keys(m.geometry.morphAttributes).length) return false;
  if (m.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return false;
  if (m.renderOrder !== 0) return false;
  return !!m.geometry.attributes.position && !!m.geometry.attributes.normal;
}

/**
 * Merges the static meshes of a model in place. Returns how many meshes were folded away.
 * Call after anything that inspects the individual parts (contact shadows). `reach`: see probeDynamic.
 */
export function mergeStatic(model: BuildingModel, tier: number, stage: number, reach?: THREE.Box3[]): number {
  return mergeParts(model.group, probeDynamic(model.group, modelSteps(model, tier, stage), reach));
}

/**
 * Merges static meshes per material, each into the nearest moving ancestor (or the root): a worker's
 * body and head become one mesh that walks with the worker while its swinging arms stay separate.
 */
export function mergeParts(root: THREE.Object3D, dynamic: Set<THREE.Object3D>): number {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { anchor: THREE.Object3D; meshes: THREE.Mesh[] }>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!mergeable(m) || dynamic.has(m)) return;
    // anchor: the nearest dynamic ancestor (a bone always counts), or the root; hidden parts in between are left alone
    let anchor: THREE.Object3D | null = null;
    for (let p: THREE.Object3D | null = m; p; p = p.parent) {
      if (p !== root && !p.visible) return; // the root itself may be hidden (unbought region)
      if (p !== m && (p === root || dynamic.has(p) || (p as THREE.Bone).isBone)) { anchor = p; break; }
    }
    if (!anchor) return;
    const attrs = Object.keys(m.geometry.attributes).sort().join(',');
    const key = `${anchor.uuid}|${(m.material as THREE.Material).uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${attrs}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { anchor, meshes: [] }));
    b.meshes.push(m);
  });
  const inv = new THREE.Matrix4(), rel = new THREE.Matrix4();
  let folded = 0;
  for (const { anchor, meshes } of buckets.values()) {
    if (meshes.length < 2) continue;
    inv.copy(anchor.matrixWorld).invert();
    const geos = meshes.map((m) => {
      rel.multiplyMatrices(inv, m.matrixWorld);
      // shared (cached) geometry is never mutated: work on a non-indexed copy
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(rel);
      return g;
    });
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!merged) continue;
    const first = meshes[0];
    const out = new THREE.Mesh(merged, first.material);
    out.castShadow = first.castShadow;
    out.receiveShadow = first.receiveShadow;
    out.name = 'merged';
    anchor.add(out);
    for (const m of meshes) m.parent?.remove(m);
    folded += meshes.length - 1;
  }
  return folded;
}
