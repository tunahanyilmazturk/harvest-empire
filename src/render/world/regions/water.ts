import * as THREE from 'three';
import { globalUniforms } from '../../shaders';

/** An elliptical body of still water: centre, radii (metres). */
export interface Ellipse { x: number; z: number; rx: number; rz: number }

/** Colour sets for `waterEllipse`: shallow edge, middle, deep centre (linear 0..1 RGB). */
export const WATER_TONES = {
  lake: [[0.27, 0.66, 0.7], [0.16, 0.58, 0.74], [0.07, 0.34, 0.56]],
  sea: [[0.33, 0.78, 0.78], [0.12, 0.55, 0.78], [0.04, 0.27, 0.55]],
  pool: [[0.42, 0.84, 0.86], [0.2, 0.7, 0.82], [0.1, 0.5, 0.7]],
  spring: [[0.62, 0.93, 0.92], [0.32, 0.84, 0.88], [0.15, 0.66, 0.8]],
} as const satisfies Record<string, readonly (readonly [number, number, number])[]>;

/**
 * Still water over an ellipse (v0.16, the lake shader made reusable): depth
 * colour from the edge inwards, slow ripples, sun glints, `uLight` for night,
 * and an alpha fade past the rim so the shore line comes from the terrain.
 * `waves` adds a gentle swell and white crests near the shore (the sea).
 */
export function waterEllipse(e: Ellipse, y: number, tones: readonly (readonly [number, number, number])[], waves = false, segments = 48): THREE.Mesh {
  const geo = new THREE.CircleGeometry(1, segments, 0, Math.PI * 2);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, e.x + pos.getX(i) * e.rx * 1.14, 0, e.z + pos.getZ(i) * e.rz * 1.14);
  geo.computeVertexNormals();
  const [a, b, c] = tones.map((t) => new THREE.Vector3(...t));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: globalUniforms.uTime, uLight: globalUniforms.uLight,
      uC: { value: new THREE.Vector4(e.x, e.z, e.rx, e.rz) },
      uA: { value: a }, uB: { value: b }, uD: { value: c }, uWaves: { value: waves ? 1 : 0 },
    },
    vertexShader: `
      varying vec3 vW;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec3 vW;
      uniform float uTime, uWaves; uniform vec3 uLight, uA, uB, uD; uniform vec4 uC;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float e = length((vW.xz - uC.xy) / uC.zw);
        float depth = 1.0 - smoothstep(0.35, 1.0, e + (noise(vW.xz * 0.15) - 0.5) * 0.15);
        vec3 col = mix(uA, uB, smoothstep(0.0, 0.35, depth));
        col = mix(col, uD, smoothstep(0.35, 1.0, depth));
        float rip = noise(vW.xz * 0.6 + vec2(uTime * 0.12, uTime * 0.07)) * noise(vW.xz * 0.9 - vec2(uTime * 0.09, -uTime * 0.11));
        col += smoothstep(0.32, 0.52, rip) * 0.1;
        // sea: swell bands rolling towards the shore and foam where they break
        float swell = sin(e * 38.0 - uTime * 1.3 + noise(vW.xz * 0.08) * 6.0);
        col += uWaves * smoothstep(0.7, 1.0, swell) * 0.06 * (1.0 - depth);
        float foam = uWaves * smoothstep(0.86, 0.98, e) * smoothstep(0.45, 0.9, swell * 0.5 + 0.5 + (noise(vW.xz * 0.5 + uTime * 0.2) - 0.5) * 0.6);
        col = mix(col, vec3(0.95), foam * 0.75);
        float lum = dot(uLight, vec3(0.333));
        vec2 cell = floor(vW.xz * 2.2); float g = hash(cell);
        vec2 cp = fract(vW.xz * 2.2) - 0.5;
        float tw = sin(uTime * 2.6 + g * 40.0) * 0.5 + 0.5;
        col += step(0.982, g) * smoothstep(0.8, 1.0, tw) * (1.0 - smoothstep(0.03, 0.08, length(cp))) * smoothstep(0.7, 0.95, lum) * 0.9;
        col *= uLight;
        gl_FragColor = vec4(col, mix(0.8, 0.93, depth) * (1.0 - smoothstep(1.04, 1.13, e)));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.y = y;
  mesh.raycast = () => {};
  return mesh;
}
