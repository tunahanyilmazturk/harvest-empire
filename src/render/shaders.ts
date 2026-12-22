import * as THREE from 'three';
import { patchClouds, surfaceQuality } from './surface';

/** Shared time uniform – updated once per frame by the renderer. */
/** uLight: overall light tint for unlit shaders (water) – driven by the day/night cycle. */
export const globalUniforms = { uTime: { value: 0 }, uWind: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) },
  /** v0.34: strength of the drifting cloud shadows, and the sky colours glass and water mirror. */
  uCloud: { value: 1 }, uSkyTop: { value: new THREE.Color(0x5fb4e8) }, uSkyHor: { value: new THREE.Color(0xd9f0f5) } };

/**
 * Wheat material: grows (scale Y), sways in the wind per instance and blends
 * from green to gold with `uGrowth`. One draw call for every stalk of a field.
 */
export function makeWheatMaterial(): THREE.MeshLambertMaterial & { userData: { uGrowth: { value: number } } } {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff }) as any;
  const uGrowth = { value: 0 };
  m.userData.uGrowth = uGrowth;
  m.onBeforeCompile = (shader: any) => {
    patchClouds(shader);
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWind = globalUniforms.uWind;
    shader.uniforms.uGrowth = uGrowth;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aHead; uniform float uTime; uniform float uWind; uniform float uGrowth; varying float vHead; varying float vH;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vHead = aHead; vH = position.y;
        float g = mix(0.1, 1.0, uGrowth);
        transformed.y *= g;
        transformed.xz *= mix(0.6, 1.0, uGrowth);
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = (sin(uTime * 1.7 + wp.x * 0.32 + wp.z * 0.21) * 0.16 + sin(uTime * 3.3 + wp.x * 0.8 + wp.z) * 0.05) * uWind;
        transformed.x += sway * position.y * g;
        transformed.z += sway * 0.45 * position.y * g;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uGrowth; varying float vHead; varying float vH;`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        vec3 young = vec3(0.42, 0.72, 0.27);
        vec3 ripe = vec3(0.93, 0.74, 0.30);
        vec3 headRipe = vec3(0.99, 0.83, 0.36);
        vec3 c = mix(young, ripe, smoothstep(0.45, 1.0, uGrowth));
        c = mix(c, mix(young * 1.12, headRipe, smoothstep(0.35, 0.95, uGrowth)), vHead);
        c *= 0.75 + 0.25 * clamp(vH * 1.2, 0.0, 1.0);
        vec4 diffuseColor = vec4(pow(c, vec3(2.2)), opacity);`);
  };
  return m;
}

/** Fruit that scales in with growth (instanced apples on orchard trees). */
export function makeGrowMaterial(color: number): THREE.MeshLambertMaterial & { userData: { uGrowth: { value: number } } } {
  const m = new THREE.MeshLambertMaterial({ color }) as any;
  const uGrowth = { value: 0 };
  m.userData.uGrowth = uGrowth;
  m.onBeforeCompile = (shader: any) => {
    shader.uniforms.uGrowth = uGrowth;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uGrowth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= max(0.001, uGrowth);');
  };
  return m;
}

/**
 * Foliage sway for instanced trees and bushes. Greens (v0.34) are painted as
 * leaves: lit yellow-green tops over cool dark undersides, and every plant a
 * slightly different hue. Shapes from foliage.ts bring their own shading, tones
 * and snow in `uv` (see there); other shapes get leaf clusters from noise.
 * `leaves` forces the leaf paint on for colours that are not green (blossom).
 */
export function makeSwayMaterial(color: number, strength = 0.08, leaves = false): THREE.MeshLambertMaterial {
  const r = (color >> 16) & 255, gr = (color >> 8) & 255, b = color & 255;
  const leafy = surfaceQuality() >= 1 && (leaves || (gr > r * 1.02 && gr > b * 1.12));
  const m = new THREE.MeshLambertMaterial({ color, flatShading: !leafy });
  m.onBeforeCompile = (shader) => {
    patchClouds(shader);
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWind = globalUniforms.uWind;
    shader.uniforms.uSway = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform float uWind; uniform float uSway; varying vec3 vLp; varying vec3 vLn; varying float vTint; varying vec2 vLeaf;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 wp0 = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 wp0 = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        vLp = position; vLn = normal; vLeaf = uv; vTint = fract(sin(wp0.x * 12.9 + wp0.z * 78.2) * 437.5);
        float sw = sin(uTime * 1.3 + wp0.x * 0.2 + wp0.z * 0.15) * uSway * uWind;
        transformed.x += sw * max(0.0, position.y + 0.5);
        transformed.z += sw * 0.6 * max(0.0, position.y + 0.5);`);
    if (!leafy) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLp; varying vec3 vLn; varying float vTint; varying vec2 vLeaf;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 n = normalize(vLn + 1e-5);
          float leaf = sNoise3(vLp * 3.6 + vTint * 40.0), fine = sNoise3(vLp * 9.0);
          float fade = 1.0 - smoothstep(0.3, 0.9, length(fwidth(vLp)) * 3.6);
          float cl = smoothstep(0.38, 0.62, leaf * 0.62 + fine * 0.38);
          float top = smoothstep(-0.55, 0.9, n.y);
          vec3 c = diffuseColor.rgb;
          c *= mix(vec3(0.62, 0.74, 0.80), vec3(1.16, 1.12, 0.86), top);
          float snow = 0.0;
          if (vLeaf.x > 9.0) {
            float open = vLeaf.x - 10.0, tone = vLeaf.y > 1.5 ? 0.5 : vLeaf.y;
            c *= mix(0.52, 1.18, smoothstep(0.0, 1.0, open)) * mix(0.88, 1.12, tone);
            c = mix(c, c * vec3(1.16, 1.04, 0.72), smoothstep(0.6, 1.0, tone) * open * 0.7);
            c *= mix(1.0, mix(0.90, 1.08, cl), fade);
            if (vLeaf.y > 1.5) snow = smoothstep(0.50, 0.60, vLeaf.y - 2.0 + (leaf - 0.5) * 0.5) * step(-0.2, n.y);
          } else c *= mix(1.0, mix(0.76, 1.16, cl), 0.35 + 0.65 * fade);
          c *= mix(vec3(0.90, 0.97, 1.0), vec3(1.14, 1.04, 0.84), vTint);
          diffuseColor.rgb = mix(c, vec3(0.88, 0.93, 1.0) * (0.86 + 0.14 * fine), snow);
        }`)
      // light shining through the leaves: the shaded side never goes black
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.10;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `sway2:${leafy ? 1 : 0}:${surfaceQuality()}`;
  return m;
}

/** Stylised flowing water with moving highlights and soft banks. */
/** Most obstacles (piers, piles, rocks) the water shader draws foam and wakes around. */
export const WATER_OBSTACLES = 24;

/**
 * Stylised river (v0.13): turquoise shallows over a deep channel, flow lines
 * that run faster in the middle, a broken foam line where the water meets the
 * bank, sun glints and foam collars with downstream wakes around piers and
 * rocks (`uObs`: x, z, radius in world units). Flows towards +z.
 */
export function makeWaterMaterial(width: number): THREE.ShaderMaterial & { uniforms: { uObs: { value: THREE.Vector3[] }; uLake: { value: THREE.Vector4 } } } {
  const obs = Array.from({ length: WATER_OBSTACLES }, () => new THREE.Vector3(0, -9999, 0));
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: globalUniforms.uTime, uLight: globalUniforms.uLight, uWidth: { value: width }, uSkyTop: globalUniforms.uSkyTop, uSkyHor: globalUniforms.uSkyHor, uCloud: globalUniforms.uCloud, uObs: { value: obs }, uLake: { value: new THREE.Vector4(0, 1e5, 1, 1) } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        w.y += sin(w.z * 0.35 + uTime * 1.1) * 0.025;
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime; uniform vec3 uLight; uniform float uWidth; uniform vec4 uLake; uniform vec3 uSkyTop; uniform vec3 uSkyHor; uniform float uCloud;
      uniform vec3 uObs[${WATER_OBSTACLES}];
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        // the lake (v0.15) draws its own water where the river runs into it
        if (length((vW.xz - uLake.xy) / uLake.zw) < 1.0) discard;
        float across = (vUv.x - 0.5) * uWidth;          // metres from the centre line
        float edge = uWidth * 0.5 - abs(across);        // metres from the ribbon edge
        float along = vUv.y * uWidth;                   // metres downstream
        // depth: sandy shallows -> turquoise -> deep channel, with slow patches
        float depth = smoothstep(0.4, 2.8, edge + (noise(vW.xz * 0.18) - 0.5) * 1.2);
        vec3 sandy = vec3(0.40, 0.70, 0.66);
        vec3 shallow = vec3(0.18, 0.62, 0.76);
        vec3 deep = vec3(0.06, 0.33, 0.58);
        vec3 col = mix(sandy, shallow, smoothstep(0.0, 0.45, depth));
        col = mix(col, deep, smoothstep(0.45, 1.0, depth));
        // flow lines: faster in the channel, slower by the banks
        float speed = mix(0.5, 1.6, depth);
        vec2 f1 = vec2(across * 2.6 + sin(along * 0.15) * 0.8, along * 0.16 - uTime * speed * 0.5);
        float n = noise(f1) * 0.6 + noise(f1 * vec2(2.1, 1.7) + 3.1) * 0.4;
        float lines = smoothstep(0.66, 0.7, n) * (1.0 - smoothstep(0.72, 0.78, n));
        col += lines * 0.20 * (0.4 + depth);
        // broad slow swells
        col *= 0.94 + 0.08 * noise(vec2(across * 0.5, along * 0.05 - uTime * 0.12));
        // soft caustic shimmer in the shallows
        float c = noise(vW.xz * 1.3 + vec2(uTime * 0.3, -uTime * 0.5)) * noise(vW.xz * 1.7 - vec2(uTime * 0.4, uTime * 0.2));
        col += smoothstep(0.25, 0.5, c) * 0.12 * (1.0 - depth);
        // sun glints: tiny twinkling sparks, gone at night
        float lum = dot(uLight, vec3(0.333));
        vec2 cell = floor(vW.xz * 2.5);
        float g = hash(cell);
        vec2 cp = fract(vW.xz * 2.5) - 0.5 - (vec2(hash(cell + 3.7), hash(cell + 9.1)) - 0.5) * 0.5;
        float tw = sin(uTime * 3.0 + g * 40.0) * 0.5 + 0.5;
        float spark = step(0.975, g) * smoothstep(0.75, 1.0, tw) * (1.0 - smoothstep(0.03, 0.09, length(cp * vec2(1.0, 0.6)))) * smoothstep(0.7, 0.95, lum);
        // foam collars and wakes around piers and rocks
        float wake = 0.0;
        for (int i = 0; i < ${WATER_OBSTACLES}; i++) {
          vec3 o = uObs[i];
          if (o.z <= 0.0) continue;
          vec2 d = vW.xz - o.xy;
          float r = o.z;
          float dist = length(d);
          float ring = 1.0 - smoothstep(r, r + 0.35 + 0.25 * noise(vec2(atan(d.y, d.x) * 3.0, uTime * 2.0)), dist);
          float down = max(d.y, 0.0);
          float tail = (1.0 - smoothstep(r * (0.8 + down * 0.18), r * (1.1 + down * 0.25) + 0.2, abs(d.x)))
                     * (1.0 - smoothstep(0.0, r * 7.0 + 1.5, down)) * step(0.0, d.y);
          float tn = noise(vec2(d.x * 3.0, d.y * 1.2 - uTime * 2.2));
          wake = max(wake, max(ring * 0.9, tail * smoothstep(0.45, 0.75, tn)));
        }
        // shoreline: broken, breathing foam line just inside the bank
        // (2D noise in world space: a 1D pattern along the river read as white dashes)
        float sn = noise(vW.xz * 1.3 + vec2(0.0, uTime * 0.35)) * 0.6 + noise(vW.xz * 3.1 - vec2(uTime * 0.45, 0.0)) * 0.4;
        float reach = 0.1 + 0.32 * sn + 0.06 * sin(uTime * 1.3 + along * 0.4);
        float shore = (1.0 - smoothstep(reach * 0.4, reach + 0.3, edge - 0.4)) * smoothstep(0.32, 0.72, sn) * 0.7;
        float foam = max(shore, wake);
        col = mix(col, vec3(0.96, 0.99, 1.0), clamp(foam, 0.0, 1.0) * 0.85);
        col += spark * 0.9;
        // v0.34: ripples tilt the surface, which mirrors the sky at grazing angles and flashes in the sun
        vec2 rp = vW.xz * vec2(1.5, 0.8) + vec2(uTime * 0.25, -uTime * 0.7);
        float r0 = noise(rp) + 0.5 * noise(rp * 2.3 + 5.0);
        vec3 rn = normalize(vec3((noise(rp + vec2(0.35, 0.0)) + 0.5 * noise(rp * 2.3 + vec2(5.8, 5.0)) - r0) * 0.75, 1.0, (noise(rp + vec2(0.0, 0.35)) + 0.5 * noise(rp * 2.3 + vec2(5.0, 5.8)) - r0) * 0.75));
        vec3 vdir = normalize(cameraPosition - vW);
        float fres = 0.10 + 0.75 * pow(1.0 - clamp(dot(rn, vdir), 0.0, 1.0), 3.0);
        vec3 rfl = reflect(-vdir, rn);
        vec3 skyc = mix(uSkyHor, uSkyTop, clamp(rfl.y * 1.1, 0.0, 1.0));
        col = mix(col, skyc / max(uLight, vec3(0.25)), fres * (1.0 - clamp(foam, 0.0, 1.0)) * 0.5);
        float flash = pow(max(dot(rfl, normalize(vec3(48.0, 58.0, -20.0))), 0.0), 60.0);
        col += vec3(1.0, 0.95, 0.8) * flash * 0.5 * smoothstep(0.6, 0.95, lum);
        float alpha = mix(0.7, 0.95, smoothstep(0.3, 2.2, edge));
        alpha = max(alpha, foam * 0.9);
        alpha *= smoothstep(0.0, 0.35, edge);
        gl_FragColor = vec4(col * uLight, alpha);
        #include <colorspace_fragment>
      }`,
  }) as THREE.ShaderMaterial & { uniforms: { uObs: { value: THREE.Vector3[] }; uLake: { value: THREE.Vector4 } } };
}

/** Vertical gradient sky dome. */
export function makeSkyMaterial(top: number, horizon: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: new THREE.Color(top) }, uHorizon: { value: new THREE.Color(horizon) } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vP; uniform vec3 uTop; uniform vec3 uHorizon;
      void main(){ float h = clamp(vP.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.7)), 1.0);
      #include <colorspace_fragment>
      }`,
  });
}
