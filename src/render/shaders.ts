import * as THREE from 'three';
import { patchClouds, surfaceQuality } from './surface';

/** Shared time uniform – updated once per frame by the renderer. */
/** uLight: overall light tint for unlit shaders (water) – driven by the day/night cycle. */
export const globalUniforms = { uTime: { value: 0 }, uWind: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) },
  /** v0.34: strength of the drifting cloud shadows, and the sky colours glass and water mirror. */
  uCloud: { value: 1 }, uSkyTop: { value: new THREE.Color(0x5fb4e8) }, uSkyHor: { value: new THREE.Color(0xd9f0f5) },
  // v0.43: the lamplight map (see lightField.ts) and its corner x, z, 1/size and strength (0 = off)
  uLf: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) as THREE.Texture }, uLfRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  // v0.46: rain falling now, and how soaked the ground is (0..1)
  uRain: { value: 0 }, uWet: { value: 0 } };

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
          c *= 1.0 - 0.12 * uWet;
          diffuseColor.rgb = mix(c, vec3(0.88, 0.93, 1.0) * (0.86 + 0.14 * fine), snow);
        }`)
      // light shining through the leaves: the shaded side never goes black
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.10;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `sway2:${leafy ? 1 : 0}:${surfaceQuality()}`;
  return m;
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
