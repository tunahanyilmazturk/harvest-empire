import * as THREE from 'three';
import { globalUniforms } from './shaders';

/**
 * Procedural surfaces (v0.34).
 *
 * Every model is built from plain coloured boxes and cylinders. This patches
 * their shared Lambert materials so the colour carries a material: shingles on
 * roofs, boards on barn walls, plaster, paving, corrugated steel, wood grain,
 * glass that mirrors the sky. There are no textures: patterns are computed
 * from the object-space position, which survives merging static parts and
 * travels with moving ones. Fine patterns fade out before they get thinner
 * than a pixel, so nothing shimmers when the camera is far away.
 *
 * All of them also share the slow cloud shadows that drift over the valley
 * and a faint sky-coloured rim, which lifts silhouettes off the ground.
 */
export type Surface = 'plain' | 'plaster' | 'boards' | 'steel' | 'wood' | 'stone' | 'paving' | 'concrete' | 'roof' | 'metal' | 'glass' | 'curtain' | 'turf' | 'soil';

/** 0 low (no patterns), 1 medium, 2 high. Set once, before any model is built. */
let level = 2;
export function setSurfaceQuality(q: number) { level = q; }
export function surfaceQuality() { return level; }

export const NOISE_GLSL = /* glsl */ `
  float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float sHash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float sNoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 e = vec2(0.0, 1.0);
    return mix(mix(mix(sHash3(i), sHash3(i + e.yxx), f.x), mix(sHash3(i + e.xyx), sHash3(i + e.yyx), f.x), f.y),
               mix(mix(sHash3(i + e.xxy), sHash3(i + e.yxy), f.x), mix(sHash3(i + e.xyy), sHash3(i + e.yyy), f.x), f.y), f.z);
  }
  /* 0 on a grid line, 1 between lines; w = line half width; fades to 1 when lines get sub-pixel */
  float sLine(float c, float w) {
    float d = abs(fract(c - 0.5) - 0.5), fw = fwidth(c);
    return mix(smoothstep(w, w + max(fw, 0.02), d), 1.0, smoothstep(0.18, 0.5, fw));
  }
  float sFade(float c) { return 1.0 - smoothstep(0.25, 0.7, fwidth(c)); }
`;

export const CLOUD_GLSL = /* glsl */ `
  uniform float uTime; uniform float uCloud;
  float cloudShade(vec3 w) {
    vec2 p = w.xz * 0.021 + vec2(uTime * 0.011, uTime * 0.006);
    float n = sNoise(p) * 0.65 + sNoise(p * 2.3 + 7.1) * 0.35;
    return 1.0 - uCloud * 0.42 * smoothstep(0.5, 0.72, n);
  }
`;

/** Artificial light arriving at a world position (see lightField.ts). */
export const LIGHT_GLSL = /* glsl */ `
  uniform sampler2D uLf; uniform vec4 uLfRect;
  vec3 nightLight(vec3 w) {
    if (uLfRect.w <= 0.0) return vec3(0.0);
    vec2 uv = (w.xz - uLfRect.xy) * uLfRect.z;
    vec4 t = texture2D(uLf, uv);
    float l = t.r + t.g + t.b;
    if (l < 0.002) return vec3(0.0);
    float dy = w.y - t.a / l; // above the lamp it fades sooner than below
    vec2 e = min(uv, 1.0 - uv);
    // many lamps close together level off instead of burning out
    return t.rgb * uLfRect.w / (1.0 + 1.0 * l) * (dy > 0.0 ? 1.0 - smoothstep(0.5, 3.0, dy) : 1.0 - smoothstep(2.6, 7.5, -dy)) * smoothstep(0.0, 0.04, min(e.x, e.y));
  }
`;

/** Rings of falling drops: `p` in metres, needs uTime and NOISE_GLSL. */
export const RINGS_GLSL = /* glsl */ `
  uniform float uRain;
  float rainRings(vec2 p) {
    float r = 0.0, vis = 1.0 - smoothstep(0.10, 0.32, fwidth(p.x) + fwidth(p.y));
    if (uRain < 0.02 || vis <= 0.0) return 0.0;
    for (int i = 0; i < 2; i++) {
      float s = float(i);
      vec2 q = p * (1.15 + s * 0.6) + s * 3.7, c = floor(q);
      float t = uTime * 1.25 + sHash(c + s * 17.0) * 7.0, k = fract(t), n = mod(floor(t), 61.0);
      vec2 o = 0.27 + 0.46 * vec2(sHash(c + n * 1.7), sHash(c + n * 2.3 + 5.0));
      r += smoothstep(0.055, 0.0, abs(length(fract(q) - o) - k * 0.26)) * (1.0 - k) * step(sHash(c + n * 3.1 + 9.0), uRain);
    }
    return r * vis;
  }
`;

/** Wet ground: puddles that grow as it soaks, mirroring the sky and the lamps. */
export const RAIN_GLSL = /* glsl */ `
  ${RINGS_GLSL}
  uniform float uWet; uniform vec3 uRainSky;
  float puddle(vec2 p, float bias) {
    float t = mix(1.0, 0.64, uWet);
    return smoothstep(t, t + 0.07, sNoise(p * 0.42 + 31.0) * 0.72 + sNoise(p * 1.5) * 0.28 + bias);
  }
  vec3 puddleLight(vec3 lit, float k) {
    if (k < 0.01) return lit;
    // clouds drift across the mirror; the shallow rim is just dark, wet ground
    vec3 m = lit * 0.45 + uRainSky * (0.08 + 0.32 * smoothstep(0.25, 0.75, sNoise(vWp.xz * 0.55 + uTime * 0.12))) + nightLight(vWp) * 0.6;
    lit = mix(lit * (1.0 - 0.35 * smoothstep(0.0, 0.4, k)), m, smoothstep(0.35, 1.0, k) * 0.85);
    return lit + rainRings(vWp.xz) * (0.03 + 0.34 * uRainSky) * k;
  }
`;

/** Snow lying on the land and the colours of the year; needs NOISE_GLSL. */
export const SEASON_GLSL = /* glsl */ `
  uniform vec3 uSeason;
  float snowCover(vec2 p, float bias) {
    if (uSeason.z <= 0.0) return 0.0;
    float n = sNoise(p * 0.33 + 9.0) * 0.62 + sNoise(p * 1.7) * 0.38;
    return smoothstep(0.0, 0.22, uSeason.z * 1.2 - n + bias);
  }
  vec3 snowTone(vec2 p) { return vec3(0.76, 0.83, 0.92) * (0.84 + 0.12 * sNoise(p * 0.13 + 3.0) + 0.10 * sNoise(p * 0.6 + 3.0)); }
  vec3 seasonGrass(vec3 g) {
    float l = dot(g, vec3(0.3, 0.6, 0.1));
    g = mix(g, g * vec3(0.92, 1.14, 0.80), uSeason.x * 0.6);
    return mix(g, vec3(1.45, 0.98, 0.30) * l, uSeason.y * 0.62);
  }
`;

/** Gives a shader the season uniform; adds the helpers where `patchClouds` has not (low quality). */
export function patchSeason(shader: { uniforms: Record<string, unknown>; fragmentShader: string }) {
  shader.uniforms.uSeason = globalUniforms.uSeason;
  if (!shader.fragmentShader.includes('uniform vec3 uSeason;')) {
    // the noise may be defined further down: declare it, or bring it along
    const noise = shader.fragmentShader.includes('float sNoise(') ? 'float sNoise(vec2 p);' : NOISE_GLSL;
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${noise}\n${SEASON_GLSL}`);
  }
}

/** Snow lies thinner where it slides, is swept or is walked on; surfaces not listed stay clear. */
const SNOW_BIAS: Partial<Record<Surface, number>> = { roof: -0.5, turf: 0.2, soil: -0.35, paving: -0.52, concrete: -0.52, wood: -0.3, stone: -0.1, boards: -0.1, steel: -0.2, metal: -0.25 };

/** Adds lamplight and the drifting cloud shadows to a Lambert shader. Chains with other patches. */
export function patchClouds(shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) {
  if (level < 1) return;
  shader.uniforms.uTime = globalUniforms.uTime;
  shader.uniforms.uCloud = globalUniforms.uCloud;
  shader.uniforms.uLf = globalUniforms.uLf;
  shader.uniforms.uLfRect = globalUniforms.uLfRect;
  shader.uniforms.uRain = globalUniforms.uRain;
  shader.uniforms.uWet = globalUniforms.uWet;
  shader.uniforms.uSeason = globalUniforms.uSeason;
  shader.uniforms.uRainSky = globalUniforms.uSkyHor;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWp;')
    .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 cw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cw = instanceMatrix * cw;
        #endif
        vWp = (modelMatrix * cw).xyz; }`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${NOISE_GLSL}\n${CLOUD_GLSL}\n${LIGHT_GLSL}\n${RAIN_GLSL}\n${SEASON_GLSL}`)
    .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= cloudShade(vWp);\nif (uLfRect.w > 0.0) reflectedLight.directDiffuse += mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) + 0.07), 0.62) * nightLight(vWp);\n#include <aomap_fragment>');
}

/** Pattern code per surface: changes `diffuseColor.rgb` using P (object position) and N (object normal). */
const PATTERN: Record<Surface, string> = {
  plain: `c *= 0.975 + 0.05 * sNoise(uv * 2.3);`,
  // hand-trowelled plaster: soft patches, a little grime towards the ground
  plaster: `
    c *= 0.95 + 0.08 * sNoise(uv * 0.9) + 0.035 * (sNoise(uv * 7.0) - 0.5) * sFade(uv.x * 7.0);
    if (side > 0.5) c *= mix(vec3(0.80, 0.77, 0.70), vec3(1.0), smoothstep(0.0, 0.9, P.y + sNoise(uv * 1.7) * 0.5));`,
  // vertical barn boards: dark joints, each board its own tone, grain
  boards: `
    if (side > 0.5) {
      float b = uv.x / 0.36; float id = floor(b);
      c *= 0.9 + 0.17 * sHash(vec2(id, 3.0));
      c *= 0.95 + 0.1 * sNoise(vec2(uv.x * 16.0, uv.y * 0.9 + id * 5.0)) * sFade(uv.x * 16.0);
      c *= mix(0.62, 1.0, sLine(b, 0.05));
      c *= mix(0.78, 1.0, smoothstep(0.0, 0.8, P.y));
    }`,
  // corrugated sheet: rounded ribs, faint sheet joints
  steel: `
    if (side > 0.5) {
      float b = uv.x / 0.3;
      c *= mix(1.0, 0.88 + 0.2 * (0.5 + 0.5 * sin(b * 6.2832)), sFade(b));
      c *= mix(0.86, 1.0, sLine(uv.x / 2.4, 0.012));
      c *= mix(0.84, 1.0, smoothstep(0.0, 0.7, P.y));
    }`,
  wood: `
    c *= 0.9 + 0.2 * sNoise(vec2(uv.x * 13.0, uv.y * 1.1)) * sFade(uv.x * 13.0) + 0.06 * (sNoise(uv * 1.3) - 0.5);`,
  // coursed rubble: staggered blocks of uneven tone
  stone: `
    if (side > 0.5) {
      float r = uv.y / 0.34, row = floor(r);
      float bx = uv.x / 0.72 + sHash(vec2(row, 1.0)) * 0.9;
      c *= 0.86 + 0.24 * sHash(vec2(floor(bx), row)) + 0.06 * (sNoise(uv * 6.0) - 0.5) * sFade(uv.x * 6.0);
      c *= mix(0.72, 1.0, min(sLine(r, 0.05), sLine(bx, 0.026)));
    } else c *= 0.93 + 0.12 * sNoise(uv * 1.5);`,
  paving: `
    if (side < 0.5) {
      float r = uv.y / 0.8, row = floor(r);
      float bx = uv.x / 1.05 + 0.5 * mod(row, 2.0);
      c *= 0.92 + 0.13 * sHash(vec2(floor(bx), row)) + 0.05 * (sNoise(uv * 5.0) - 0.5) * sFade(uv.x * 5.0);
      c *= mix(0.80, 1.0, min(sLine(r, 0.028), sLine(bx, 0.021)));
    } else c *= 0.88;`,
  concrete: `
    c *= 0.92 + 0.12 * sNoise(uv * 0.8) + 0.05 * (sNoise(uv * 9.0) - 0.5) * sFade(uv.x * 9.0);
    if (side < 0.5) c *= mix(0.84, 1.0, min(sLine(uv.x / 2.6, 0.01), sLine(uv.y / 2.6, 0.01)));`,
  // shingles: staggered rows along the slope, each a different shade, shadow under every row
  roof: `
    float sl = abs(N.y);
    if (sl > 0.12 && sl < 0.985) {
      vec2 h = normalize(N.xz + 1e-5);
      float along = dot(P.xz, vec2(-h.y, h.x));
      float r = P.y / (0.34 * sqrt(max(0.05, 1.0 - sl * sl))), row = floor(r), f = fract(r);
      float bx = along / 0.42 + 0.5 * mod(row, 2.0);
      float vis = sFade(r);
      float tone = sHash(vec2(floor(bx), row));
      c *= mix(1.0, 0.86 + 0.26 * tone, vis);
      c = mix(c, c * vec3(1.06, 0.99, 0.92), step(0.82, tone) * vis);
      c *= mix(1.0, 0.70 + 0.30 * smoothstep(0.0, 0.2, 1.0 - f) , vis);
      c *= mix(1.0, 1.0 + 0.10 * smoothstep(0.35, 0.0, f), vis);
      c *= mix(0.86, 1.0, sLine(bx, 0.035));
    } else c *= 0.9;`,
  metal: `c *= 0.95 + 0.08 * sNoise(vec2(uv.x * 0.8, uv.y * 9.0)) * sFade(uv.y * 9.0);`,
  glass: ``,
  // glazed facade: mullions and floors, and at night only some of the rooms are lit
  curtain: `
    if (side > 0.5) {
      vec2 g = vec2(uv.x / 0.95, uv.y / 1.0);
      float fr = min(sLine(g.x, 0.045), sLine(g.y, 0.05));
      float lit = sHash(floor(g) + 11.0);
      c = mix(vec3(0.80, 0.82, 0.80), c * (0.82 + 0.3 * lit), fr);
      glow = fr * mix(0.10, 1.0, smoothstep(0.45, 0.6, lit)) * (0.7 + 0.5 * lit);
    }`,
  turf: `
    c *= 0.86 + 0.26 * sNoise(uv * 0.7);
    c *= 1.0 + 0.22 * (sNoise(uv * vec2(9.0, 5.0)) - 0.5) * sFade(uv.x * 9.0);`,
  soil: `
    c *= 0.88 + 0.2 * sNoise(uv * 1.1) + 0.16 * (sNoise(uv * 6.0) - 0.5) * sFade(uv.x * 6.0);`,
};

/** Patches a Lambert material with a surface. The result can still be merged (patterns use object space). */
export function applySurface(m: THREE.MeshLambertMaterial, kind: Surface): THREE.MeshLambertMaterial {
  if (level < 1) {
    // low quality: only roofs and lawns take the season
    if (kind !== 'roof' && kind !== 'turf') return m;
    m.onBeforeCompile = (shader) => {
      patchSeason(shader);
      shader.uniforms.uTurf = { value: kind === 'turf' ? 1 : 0 };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = normal;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOn; uniform float uTurf;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, seasonGrass(diffuseColor.rgb), uTurf);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.79, 0.90), uSeason.z * 0.85 * smoothstep(0.42, 0.62, normalize(vOn + 1e-5).y));`);
    };
    m.customProgramCacheKey = () => 'surface0';
    return m;
  }
  m.userData.surface = kind;
  // plain colours: only level tops (fields, lawns, decks), and never the painted figures and vehicles
  const bias = kind === 'plain' ? (m.vertexColors ? undefined : -0.3) : SNOW_BIAS[kind];
  const shiny = kind === 'glass' || kind === 'curtain' ? 1 : kind === 'metal' || kind === 'steel' ? 0.45 : 0;
  m.onBeforeCompile = (shader) => {
    patchClouds(shader);
    shader.uniforms.uSkyTop = globalUniforms.uSkyTop;
    shader.uniforms.uSkyHor = globalUniforms.uSkyHor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOp; varying vec3 vOn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOp; varying vec3 vOn; uniform vec3 uSkyTop; uniform vec3 uSkyHor;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float sGlow = 1.0, sPud = 0.0, sUp = 0.0;
        {
          float glow = 1.0;
          vec3 P = vOp, N = normalize(vOn + 1e-5), aN = abs(N);
          float side = step(aN.y, 0.7);
          vec2 uv = side < 0.5 ? P.xz : (aN.x > aN.z ? P.zy : P.xy);
          vec3 c = diffuseColor.rgb;
          ${PATTERN[kind]}
          ${kind === 'turf' ? 'c = seasonGrass(c);' : ''}
          if (uWet > 0.0) {
            sUp = clamp(N.y, 0.0, 1.0);
            c *= 1.0 - uWet * (0.08 + 0.20 * sUp);
            ${kind === 'paving' || kind === 'concrete' ? 'if (side < 0.5) sPud = puddle(vWp.xz, -0.06);' : ''}
          }
          ${bias === undefined ? '' : `if (uSeason.z > 0.0) {
            float sn = smoothstep(0.3, 0.7, snowCover(P.xz, ${bias.toFixed(2)})) * ${kind === 'plain' ? 'smoothstep(0.95, 0.99, N.y)' : 'smoothstep(0.42, 0.62, N.y)'};
            c = mix(c, snowTone(P.xz), sn * 0.94); sPud *= 1.0 - sn; sUp *= 1.0 - sn;
          }`}
          diffuseColor.rgb = c;
          sGlow = glow;
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= sGlow;')
      .replace('#include <opaque_fragment>', `
        {
          vec3 Vv = normalize(vViewPosition);
          float fr = pow(1.0 - clamp(dot(normal, Vv), 0.0, 1.0), 3.0);
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          outgoingLight += uSkyHor * fr * 0.10 * (0.6 + 0.4 * wn.y);
          // a film of water: roofs and paving shine
          outgoingLight += uSkyHor * uWet * sUp * (0.05 + 0.35 * fr);
          outgoingLight = puddleLight(outgoingLight, sPud);
          ${shiny > 0 ? `
          vec3 rf = inverseTransformDirection(reflect(-Vv, normal), viewMatrix);
          vec3 env = mix(uSkyHor, uSkyTop, clamp(rf.y * 1.4, 0.0, 1.0)) * (rf.y < 0.0 ? 0.35 : 1.0);
          ${shiny === 1 ? 'env += vec3(0.5) * smoothstep(0.47, 0.5, fract((vOp.x + vOp.z) * 0.55 + vOp.y * 0.55)) * smoothstep(0.72, 0.69, fract((vOp.x + vOp.z) * 0.55 + vOp.y * 0.55)) * uSkyHor;' : ''}
          outgoingLight = mix(outgoingLight, env, ${shiny.toFixed(2)} * (0.18 + 0.6 * fr));` : ''}
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `surface:${kind}:${level}:${bias === undefined ? 0 : 1}`;
  return m;
}
