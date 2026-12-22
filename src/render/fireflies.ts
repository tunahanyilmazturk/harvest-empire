import * as THREE from 'three';
import type { Glow } from './lightField';
import { globalUniforms } from './shaders';
import { groundAt } from './world/ground';
import { terrainHeight } from './world/terrain';

/**
 * Fireflies (v0.43): they drift over the grass round the camera target on
 * clear nights and blink slowly. The nearest ones also light the ground.
 */
const RANGE = 42;
export class Fireflies {
  readonly points: THREE.Points;
  readonly glows: Glow[] = [];
  private home: Float32Array;
  private seed: Float32Array;
  private material: THREE.ShaderMaterial;

  constructor(quality: number) {
    const n = [24, 60, 100][quality] ?? 60;
    this.home = new Float32Array(n * 3).fill(1e6);
    this.seed = Float32Array.from({ length: n }, () => Math.random());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n), 1));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uSize: { value: 1 } },
      vertexShader: 'attribute float aLit; varying float vLit; uniform float uSize; void main() { vLit = aLit; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp(uSize * 0.42 / -v.z, 2.0, 40.0); }',
      fragmentShader: `varying float vLit; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float k = pow(max(0.0, 1.0 - d), 2.2) * 0.7 + smoothstep(0.28, 0.1, d); gl_FragColor = vec4(vec3(0.86, 1.0, 0.34) * k * vLit, 1.0); }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.raycast = () => {};
    const c = new THREE.Color(0.62, 0.9, 0.22);
    for (let i = 0; i < n; i++) this.glows.push({ x: 1e6, y: 0, z: 0, r: 1.3, c, k: 0 });
  }

  /** `amount` 0..1; `pixels` = height of the drawing in pixels over 2·tan(fov/2). */
  update(target: THREE.Vector3, amount: number, pixels: number): void {
    this.points.visible = amount > 0.02;
    if (!this.points.visible) { for (const g of this.glows) g.k = 0; return; }
    this.material.uniforms.uSize.value = pixels;
    const p = this.points.geometry.getAttribute('position') as THREE.BufferAttribute, lit = this.points.geometry.getAttribute('aLit') as THREE.BufferAttribute;
    const t = globalUniforms.uTime.value, h = this.home;
    for (let i = 0; i < p.count; i++) {
      const o = i * 3, s = this.seed[i], cyc = (t * (0.13 + s * 0.09) + s * 17) % 1;
      if (Math.hypot(h[o] - target.x, h[o + 2] - target.z) > RANGE * 1.15) {
        // a new home nearby, over grass; over water, sand or rock it stays dark and tries again next frame
        const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * RANGE;
        h[o] = target.x + Math.cos(a) * r; h[o + 2] = target.z + Math.sin(a) * r; h[o + 1] = terrainHeight(h[o], h[o + 2]);
        if (h[o + 1] < -0.15 || h[o + 1] > 9 || groundAt(h[o], h[o + 2], h[o + 1], 0).amount > 0.4) h[o] = 1e6;
      }
      const w = t * (0.35 + s * 0.3) + s * 60;
      const x = h[o] + Math.sin(w) * 1.6 + Math.sin(w * 2.3) * 0.5, y = h[o + 1] + 0.9 + s * 1.3 + Math.sin(w * 1.7) * 0.45, z = h[o + 2] + Math.cos(w * 0.8) * 1.6;
      p.setXYZ(i, x, y, z);
      const k = amount * THREE.MathUtils.smoothstep(cyc, 0, 0.18) * (1 - THREE.MathUtils.smoothstep(cyc, 0.45, 0.75));
      lit.setX(i, k);
      const g = this.glows[i]; g.x = x; g.y = y; g.z = z; g.k = k * 0.16;
    }
    p.needsUpdate = lit.needsUpdate = true;
  }
}
