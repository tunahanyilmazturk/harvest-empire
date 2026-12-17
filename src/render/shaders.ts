import * as THREE from 'three';

/** Shared time uniform – updated once per frame by the renderer. */
/** uLight: overall light tint for unlit shaders (water) – driven by the day/night cycle. */
export const globalUniforms = { uTime: { value: 0 }, uWind: { value: 1 }, uLight: { value: new THREE.Color(1, 1, 1) } };

/**
 * Wheat material: grows (scale Y), sways in the wind per instance and blends
 * from green to gold with `uGrowth`. One draw call for every stalk of a field.
 */
export function makeWheatMaterial(): THREE.MeshLambertMaterial & { userData: { uGrowth: { value: number } } } {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff }) as any;
  const uGrowth = { value: 0 };
  m.userData.uGrowth = uGrowth;
  m.onBeforeCompile = (shader: any) => {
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

/** Foliage sway for instanced trees and bushes. */
export function makeSwayMaterial(color: number, strength = 0.08): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uWind = globalUniforms.uWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec4 wp0 = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 wp0 = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        float sw = sin(uTime * 1.3 + wp0.x * 0.2 + wp0.z * 0.15) * ${strength.toFixed(3)} * uWind;
        transformed.x += sw * max(0.0, position.y + 0.5);
        transformed.z += sw * 0.6 * max(0.0, position.y + 0.5);`);
  };
  return m;
}

/** Stylised flowing water with moving highlights and soft banks. */
export function makeWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: globalUniforms.uTime, uLight: globalUniforms.uLight },
    vertexShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        vec4 w = modelMatrix * vec4(p, 1.0);
        w.y += sin(w.x * 0.6 + uTime * 1.5) * 0.04 + sin(w.z * 0.5 + uTime) * 0.04;
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime; uniform vec3 uLight;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float edge = min(vUv.x, 1.0 - vUv.x);
        vec3 deep = vec3(0.16, 0.55, 0.78);
        vec3 shallow = vec3(0.36, 0.80, 0.88);
        vec3 col = mix(shallow, deep, smoothstep(0.0, 0.35, edge));
        vec2 flow = vec2(vUv.x * 6.0, vUv.y * 40.0 - uTime * 1.2);
        float n = noise(flow) * 0.6 + noise(flow * 2.3 + 4.0) * 0.4;
        float streak = smoothstep(0.72, 0.8, n);
        col += streak * 0.35;
        float foam = 1.0 - smoothstep(0.0, 0.06, edge);
        col = mix(col, vec3(0.95, 0.98, 1.0), foam * (0.6 + 0.4 * noise(vec2(vUv.y * 80.0, uTime))));
        gl_FragColor = vec4(col * uLight, 0.92);
        #include <colorspace_fragment>
      }`,
  });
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
