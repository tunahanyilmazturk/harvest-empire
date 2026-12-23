import * as THREE from 'three';

/**
 * Soft contact shadows ("blob AO") under buildings, props and trees.
 *
 * Sun shadows alone leave a bright seam where a wall meets the grass and are
 * off entirely on low quality, which makes models look pasted on. Each blob is
 * one instance of a flat quad; the shader draws a rounded box with a fixed
 * fall-off in world units (read from the instance scale), so a large barn and
 * a small crate get the same soft edge width.
 */
const HALO = 0.9;

const material = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -3,
  polygonOffsetUnits: -3,
  uniforms: { uStrength: { value: 0.5 }, uRound: { value: 0.4 }, uHalo: { value: HALO } },
  vertexShader: /* glsl */ `
    uniform float uHalo;
    varying vec2 vLocal;
    varying vec2 vHalf;
    void main() {
      vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
      vLocal = position.xz * size;
      vHalf = max(size * 0.5 - uHalo, vec2(0.05));
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uStrength, uRound, uHalo;
    varying vec2 vLocal;
    varying vec2 vHalf;
    void main() {
      float r = min(vHalf.x, vHalf.y) * uRound;
      vec2 q = abs(vLocal) - vHalf + r;
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
      float a = 1.0 - smoothstep(-0.25, uHalo, d);
      gl_FragColor = vec4(0.04, 0.06, 0.03, a * (0.6 + 0.4 * a) * uStrength);
    }
  `,
});
const treeMaterial = material.clone();
treeMaterial.uniforms.uStrength.value = 0.42;
treeMaterial.uniforms.uRound.value = 1;

let quad: THREE.PlaneGeometry | null = null;
function unitQuad() {
  if (!quad) { quad = new THREE.PlaneGeometry(1, 1); quad.rotateX(-Math.PI / 2); }
  return quad;
}
export function isContactGeometry(g: THREE.BufferGeometry) { return g === quad; }
export function isContactMaterial(m: THREE.Material) { return m === material || m === treeMaterial; }

const tmpBox = new THREE.Box3();
const inv = new THREE.Matrix4();
const rel = new THREE.Matrix4();

/**
 * Builds the contact shadows for one building model: a blob under every
 * solid part that stands on the ground (walls, silos, tanks, vehicles), not
 * under thin posts, flat pads, crops or people who walk about. `floor`: height of the ground it stands on.
 */
export function contactShadows(model: THREE.Object3D, floor = 0.14): THREE.InstancedMesh | null {
  model.updateMatrixWorld(true);
  inv.copy(model.matrixWorld).invert();
  const boxes: THREE.Box3[] = [];
  const roams = (o: THREE.Object3D | null): boolean => !!o && o !== model && (!o.visible || o.userData.roams === true || roams(o.parent));
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || roams(m) || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
    const mt = m.material as THREE.Material;
    if (!mt || (mt as THREE.MeshBasicMaterial).visible === false || mt.transparent) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    rel.multiplyMatrices(inv, m.matrixWorld);
    tmpBox.copy(m.geometry.boundingBox!).applyMatrix4(rel);
    const w = tmpBox.max.x - tmpBox.min.x, d = tmpBox.max.z - tmpBox.min.z, h = tmpBox.max.y - tmpBox.min.y;
    if (tmpBox.min.y > 0.45 || h < 0.8) return; // floating parts, pads, low crops
    if (Math.min(w, d) < 0.45 || Math.max(w, d) > 16) return; // posts, wires, big ground slabs
    boxes.push(tmpBox.clone());
  });
  if (!boxes.length) return null;
  // merge parts that are nested inside a bigger one (doors, window frames)
  const kept = boxes.filter((b, i) => !boxes.some((o, j) => j !== i && o.containsBox(b) && !(b.containsBox(o) && j > i)));
  const im = new THREE.InstancedMesh(unitQuad(), material, kept.length);
  const m4 = new THREE.Matrix4();
  kept.forEach((b, i) => {
    const w = b.max.x - b.min.x + HALO * 2, d = b.max.z - b.min.z + HALO * 2;
    // sit on whatever the part stands on (grass or the building's own pad)
    m4.makeScale(w, 1, d).setPosition((b.min.x + b.max.x) / 2, Math.max(floor, b.min.y + 0.03), (b.min.z + b.max.z) / 2);
    im.setMatrixAt(i, m4);
  });
  im.renderOrder = -500;
  im.frustumCulled = false;
  im.raycast = () => {};
  return im;
}

/** Round blobs under trees and bushes: [x, y, z, radius] each. */
export function treeShadows(list: [number, number, number, number][]): THREE.InstancedMesh | null {
  if (!list.length) return null;
  const im = new THREE.InstancedMesh(unitQuad(), treeMaterial, list.length);
  const m4 = new THREE.Matrix4();
  list.forEach(([x, y, z, r], i) => { const s = (r + HALO) * 2; m4.makeScale(s, 1, s).setPosition(x, y + 0.08, z); im.setMatrixAt(i, m4); });
  im.renderOrder = -500;
  im.raycast = () => {};
  return im;
}
