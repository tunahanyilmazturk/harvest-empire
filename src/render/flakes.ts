import * as THREE from 'three';
import { globalUniforms } from './shaders';
import { LIGHT_GLSL } from './surface';

/**
 * What drifts through the air (v0.47): snowflakes in winter showers, petals in
 * spring, leaves in autumn. One cloud of points in a world-anchored box round
 * the camera target, moved entirely by the vertex shader.
 */
export class Flakes {
  readonly points: THREE.Points;
  private m: THREE.ShaderMaterial;
  constructor(quality: number) {
    const n = [500, 1300, 2200][quality] ?? 1300;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, () => Math.random()), 4));
    this.m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      defines: { LAMPS: quality >= 1 ? 1 : 0 },
      uniforms: {
        uTime: globalUniforms.uTime, uLight: globalUniforms.uLight, uLf: globalUniforms.uLf, uLfRect: globalUniforms.uLfRect,
        uAt: { value: new THREE.Vector3() }, uBox: { value: 90 }, uSize: { value: 1 }, uAmount: { value: 0 },
        // 0 snow, 1 petals, 2 leaves
        uKind: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform float uTime, uBox, uSize, uAmount, uKind; uniform vec3 uAt, uLight;
        varying vec3 vC; varying float vA; varying vec2 vR;
        ${LIGHT_GLSL}
        void main() {
          float snow = step(uKind, 0.5), h = uBox * 0.5, w = aSeed.w, t = uTime + w * 90.0;
          float fall = mod(uTime * mix(1.1 + w * 0.9, 3.0 + w * 2.2, snow) + aSeed.y * h, h), y = h - fall;
          vec2 blow = vec2(0.55, 0.22) * fall + vec2(sin(t * 0.9 + aSeed.x * 6.0), cos(t * 0.7 + aSeed.z * 6.0)) * mix(1.1, 0.5, snow);
          vec2 xz = mod(aSeed.xz * uBox + blow - uAt.xz, uBox) - uBox * 0.5 + uAt.xz;
          vec3 p = vec3(xz.x, y - 0.6, xz.y);
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * v;
          float on = step(fract(w * 7.31 + aSeed.x), uAmount);
          // none right in front of the lens
          vA = on * smoothstep(0.0, 3.0, h - y) * smoothstep(0.35, 0.6, -v.z / distance(cameraPosition, uAt));
          gl_PointSize = vA > 0.0 ? max(mix(3.0, 1.8, snow), uSize * (uKind > 1.5 ? 0.46 : uKind > 0.5 ? 0.28 : 0.15 + 0.13 * w) / max(1.0, -v.z)) : 0.0;
          float a = t * (1.2 + w * 1.6);
          vR = vec2(cos(a), sin(a));
          vec3 leaf = w < 0.35 ? vec3(0.95, 0.55, 0.08) : w < 0.7 ? vec3(0.86, 0.27, 0.05) : vec3(0.62, 0.13, 0.05);
          vC = (uKind > 1.5 ? leaf : uKind > 0.5 ? mix(vec3(1.0, 0.62, 0.74), vec3(1.0, 0.92, 0.94), w) : vec3(0.95, 0.98, 1.0)) * uLight;
          #if LAMPS > 0
            vC += nightLight(p) * mix(0.6, 1.4, snow);
          #endif
        }`,
      fragmentShader: /* glsl */ `
        uniform float uKind; varying vec3 vC; varying float vA; varying vec2 vR;
        void main() {
          vec2 c = gl_PointCoord * 2.0 - 1.0;
          float a;
          if (uKind < 0.5) a = smoothstep(1.0, 0.25, length(c)) * 0.9;
          else { // a pointed oval, turning over as it falls
            c = vec2(c.x * vR.x - c.y * vR.y, c.x * vR.y + c.y * vR.x);
            a = smoothstep(0.05, -0.1, abs(c.y) - (0.25 + 0.3 * abs(vR.y)) * (1.0 - c.x * c.x));
          }
          if (a * vA < 0.02) discard;
          gl_FragColor = vec4(vC, a * vA);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.m);
    this.points.frustumCulled = false;
    this.points.visible = false;
    this.points.raycast = () => {};
    this.points.renderOrder = 20;
  }

  /** `snow` falling now, `petals` and `leaves` in the breeze: all 0..1. */
  update(target: THREE.Vector3, distance: number, pixels: number, snow: number, petals: number, leaves: number): void {
    const u = this.m.uniforms, drift = Math.max(petals, leaves) * 0.05;
    const kind = snow > 0.01 ? 0 : petals >= leaves ? 1 : 2, amount = kind ? drift : snow * 1.05;
    this.points.visible = amount > 0.002;
    if (!this.points.visible) return;
    u.uKind.value = kind; u.uAmount.value = amount;
    u.uAt.value.copy(target); u.uBox.value = THREE.MathUtils.clamp(distance * 1.3, 40, 130); u.uSize.value = pixels;
  }
}
