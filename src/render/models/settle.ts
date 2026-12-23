import * as THREE from 'three';
import { LOT_Y } from '../world/lots';

const box = new THREE.Box3(), size = new THREE.Vector3();

/**
 * Puts a model on its paved lot (v0.56): the lot is the ground now, so the
 * model's own yard slab goes, or two pavings would lie on top of each other.
 * What stood on the slab (or on the grass, without one) is lifted onto the
 * paving; returns how far.
 */
export function settleOnLot(model: THREE.Group): number {
  model.updateMatrixWorld(true);
  const slabs: THREE.Mesh[] = [];
  let top = 0;
  let quay = false;
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || (m.material as THREE.Material).transparent) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).getSize(size);
    if (box.min.y > 0.03 || box.min.y < -0.03 || size.x < 3.4 || size.z < 3.4) return;
    if (size.y <= LOT_Y + 0.01) { slabs.push(m); top = Math.max(top, box.max.y); }
    else if (size.x > 10 && size.y < 0.4) quay = true; // a quay's own deck stays
  });
  for (const m of slabs) m.removeFromParent();
  const lift = quay ? 0 : Math.max(0, LOT_Y - Math.max(top, 0.03));
  model.position.y += lift;
  return lift;
}
