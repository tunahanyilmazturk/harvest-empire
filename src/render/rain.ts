import * as THREE from 'three';
import { globalUniforms } from './shaders';
import { LIGHT_GLSL } from './surface';
import { nearestFootprint } from './world/roads';
import { terrainHeight } from './world/terrain';

/**
 * Rain (v0.46). Streaks fall in a box round the camera target and are moved
 * entirely by the vertex shader; lamps light the ones falling past them at
 * night. Splashes spring up where drops land, and a rainbow stands over the
 * farm for a while when a daytime shower ends. What the rain does to roads,
 * roofs, soil and water is in `RAIN_GLSL` (surface.ts), driven by `uRain`
 * (falling now) and `uWet` (how soaked the ground is).
 */

/** Ground soaks in about 15 s of full rain and needs over a minute to dry (longer at night). */
export function wetStep(wet: number, rain: number, night: number, dt: number): number {
  return rain > wet ? Math.min(rain, wet + dt * rain / 15) : Math.max(rain, wet - dt * (1 - 0.5 * night) / 70);
}

const WIND = new THREE.Vector3(0.24, -1, 0.1).normalize();

export class Streaks {
  readonly mesh: THREE.Mesh;
  private m: THREE.ShaderMaterial;
  constructor(quality: number) {
    const n = [700, 1700, 2800][quality] ?? 1700;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, () => Math.random()), 4));
    g.instanceCount = n;
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      defines: { LAMPS: quality >= 1 ? 1 : 0 },
      uniforms: {
        uTime: globalUniforms.uTime, uLight: globalUniforms.uLight, uRain: globalUniforms.uRain, uLf: globalUniforms.uLf, uLfRect: globalUniforms.uLfRect,
        uAt: { value: new THREE.Vector3() }, uBox: { value: 90 }, uPx: { value: 0.001 }, uWind: { value: WIND },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime, uRain, uBox, uPx; uniform vec3 uAt, uWind, uLight;
        varying float vA; varying vec2 vQ; varying vec3 vC;
        ${LIGHT_GLSL}
        void main() {
          float h = uBox * 0.55, speed = 34.0 + aSeed.w * 16.0;
          float fall = mod(uTime * speed + aSeed.y * h, h), y = h - fall;
          // world-anchored: the box wraps round the target instead of dragging the drops along
          vec2 xz = mod(aSeed.xz * uBox + uWind.xz * fall / -uWind.y - uAt.xz, uBox) - uBox * 0.5 + uAt.xz;
          vec3 p = vec3(xz.x, y - 1.0, xz.y);
          float depth = max(1.0, -(viewMatrix * vec4(p, 1.0)).z);
          vec3 side = normalize(cross(uWind, cameraPosition - p));
          p += side * position.x * max(0.028, uPx * depth * 1.5) - uWind * position.y * (1.1 + aSeed.w * 1.1);
          vQ = vec2(position.x * 2.0, position.y);
          vA = step(fract(aSeed.w * 7.31 + aSeed.x), uRain * 1.05) * (0.45 + 0.55 * aSeed.w) * smoothstep(0.0, 4.0, h - y) * smoothstep(0.35, 0.65, depth / distance(cameraPosition, uAt)); // none right in front of the lens
          vC = vec3(0.80, 0.89, 1.0) * uLight;
          #if LAMPS > 0
            vC += nightLight(p) * 2.2;
          #endif
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying vec2 vQ; varying vec3 vC;
        void main() {
          // bright head, fading tail
          float a = vA * (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.12, vQ.y) * (1.0 - vQ.y) * 0.62;
          gl_FragColor = vec4(vC, a);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.m);
    this.mesh.frustumCulled = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 20;
  }
  update(target: THREE.Vector3, distance: number, pixels: number): void {
    this.mesh.visible = globalUniforms.uRain.value > 0.01;
    this.m.uniforms.uAt.value.copy(target);
    this.m.uniforms.uBox.value = THREE.MathUtils.clamp(distance * 1.35, 40, 130);
    this.m.uniforms.uPx.value = 1 / pixels;
  }
}

export class Splashes {
  readonly points: THREE.Points;
  private m: THREE.ShaderMaterial;
  private age: Float32Array;
  constructor(quality: number) {
    const n = [60, 170, 280][quality] ?? 170;
    this.age = Float32Array.from({ length: n }, () => 1 + Math.random());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1e5), 3));
    g.setAttribute('aAge', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uLight: globalUniforms.uLight, uSize: { value: 1 } },
      vertexShader: 'attribute float aAge; varying float vK; uniform float uSize; void main() { vK = aAge; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = aAge >= 1.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v; gl_PointSize = clamp(uSize * 0.95 / -v.z, 3.0, 46.0); }',
      fragmentShader: /* glsl */ `
        varying float vK; uniform vec3 uLight;
        float drop(vec2 c, float dir, float h) { return smoothstep(0.15, 0.05, length(c - vec2(dir * vK, 0.4 - h * 4.0 * vK * (1.0 - vK)))); }
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float e = length((c - vec2(0.0, 0.4)) * vec2(1.0, 1.75)), ring = smoothstep(0.14, 0.03, abs(e - vK * 0.8)) * (1.0 - vK);
          float a = max(ring * 0.7, max(drop(c, 0.55, 0.7), max(drop(c, -0.6, 0.55), drop(c, 0.05, 1.0))) * (1.0 - vK * vK));
          if (a < 0.02) discard;
          gl_FragColor = vec4(vec3(0.88, 0.95, 1.0) * uLight, a * 0.75);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.m);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.raycast = () => {};
  }
  update(dt: number, target: THREE.Vector3, distance: number, pixels: number): void {
    const rain = globalUniforms.uRain.value;
    this.points.visible = rain > 0.05;
    if (!this.points.visible) return;
    this.m.uniforms.uSize.value = pixels;
    const p = this.points.geometry.getAttribute('position') as THREE.BufferAttribute, a = this.points.geometry.getAttribute('aAge') as THREE.BufferAttribute;
    const reach = THREE.MathUtils.clamp(distance * 0.62, 14, 60);
    for (let i = 0; i < p.count; i++) {
      this.age[i] += dt / 0.42;
      if (this.age[i] >= 1.15 && Math.random() < rain) {
        const r = Math.sqrt(Math.random()) * reach, w = Math.random() * 6.283, x = target.x + Math.cos(w) * r, z = target.z + Math.sin(w) * r, y = terrainHeight(x, z);
        // roofs and water show their own rain
        if (y > -0.15 && nearestFootprint(x, z).d > 0.2) { p.setXYZ(i, x, y + 0.2, z); this.age[i] = Math.random() * 0.15; }
      }
      a.setX(i, Math.min(1, this.age[i]));
    }
    p.needsUpdate = a.needsUpdate = true;
  }
}

/** Seconds a rainbow stays, with its slow arrival and departure. */
const BOW_SECONDS = 48;

export class Rainbow {
  readonly mesh: THREE.Mesh;
  private m: THREE.ShaderMaterial;
  private t = Infinity;
  constructor() {
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uK: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uK;
        void main() {
          float r = length(vP), b = (r - 0.84) / 0.145;
          if (b < -0.15 || b > 1.15) discard;
          // red outside, violet inside
          vec3 c = clamp(abs(fract(clamp(1.0 - b, 0.0, 1.0) * 0.80 + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
          float a = smoothstep(-0.15, 0.18, b) * smoothstep(1.15, 0.82, b) * smoothstep(0.02, 0.42, vP.y);
          gl_FragColor = vec4(mix(c, vec3(1.0), 0.28), a * uK * 0.42);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0), this.m);
    this.mesh.visible = false;
    this.mesh.raycast = () => {};
    this.mesh.renderOrder = 19;
  }
  /** Stands it behind the farm, as seen from the camera. */
  show(target: THREE.Vector3, camera: THREE.Vector3, distance: number): void {
    const dx = target.x - camera.x, dz = target.z - camera.z, l = Math.hypot(dx, dz) || 1, far = distance * 0.1;
    this.mesh.position.set(target.x + (dx / l) * far, -1, target.z + (dz / l) * far);
    this.mesh.scale.setScalar(distance * (window.innerWidth < window.innerHeight * 0.8 ? 0.18 : 0.26)); // fits the view, upright phones too
    this.t = 0;
  }
  update(dt: number, camera: THREE.Vector3, clear: number): void {
    this.t += dt;
    const k = THREE.MathUtils.smoothstep(this.t, 0, 7) * (1 - THREE.MathUtils.smoothstep(this.t, BOW_SECONDS - 14, BOW_SECONDS)) * clear;
    this.mesh.visible = k > 0.01;
    this.m.uniforms.uK.value = k;
    this.mesh.rotation.y = Math.atan2(camera.x - this.mesh.position.x, camera.z - this.mesh.position.z);
  }
}
