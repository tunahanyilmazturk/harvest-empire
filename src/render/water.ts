import * as THREE from 'three';
import { globalUniforms } from './shaders';
import { CLOUD_GLSL, LIGHT_GLSL, NOISE_GLSL, RINGS_GLSL, SEASON_GLSL, surfaceQuality } from './surface';

/**
 * Water (v0.42): the river, the lake, the bay and the pool under the falls
 * share one look. Light nets (caustics) play over the sandy shallows, the deep
 * parts mirror the sky, drifting cloud shadows cross them like they cross the
 * land, and foam laps along the real shore line. Everything is computed from
 * world position and time; there are no textures. Low quality leaves out the
 * nets, reflections and clouds.
 */

/** Most obstacles (piers, piles, rocks, boats) the river draws foam and wakes around. */
export const WATER_OBSTACLES = 24;
/** The same for a lake, a bay or a pool. */
export const STILL_OBSTACLES = 14;

type Tone = readonly [number, number, number];
/** Shallow edge, middle and deep centre (linear RGB). */
export type WaterTones = readonly [Tone, Tone, Tone];
export const WATER_TONES = {
  river: [[0.30, 0.68, 0.66], [0.10, 0.52, 0.66], [0.035, 0.28, 0.50]],
  lake: [[0.30, 0.68, 0.64], [0.09, 0.50, 0.62], [0.03, 0.26, 0.46]],
  sea: [[0.34, 0.80, 0.74], [0.07, 0.52, 0.72], [0.02, 0.22, 0.48]],
  pool: [[0.36, 0.78, 0.78], [0.12, 0.60, 0.70], [0.04, 0.38, 0.55]],
} as const satisfies Record<string, WaterTones>;

const common = () => ({
  uTime: globalUniforms.uTime, uLight: globalUniforms.uLight, uCloud: globalUniforms.uCloud,
  uLf: globalUniforms.uLf, uLfRect: globalUniforms.uLfRect,
  uSkyTop: globalUniforms.uSkyTop, uSkyHor: globalUniforms.uSkyHor, uRain: globalUniforms.uRain, uSeason: globalUniforms.uSeason,
});
const toneUniforms = (t: WaterTones) => ({ uA: { value: new THREE.Vector3(...t[0]) }, uB: { value: new THREE.Vector3(...t[1]) }, uD: { value: new THREE.Vector3(...t[2]) } });
const noObstacles = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());

const water = (obstacles: number) => /* glsl */ `
  uniform vec3 uLight, uSkyTop, uSkyHor, uA, uB, uD;
  uniform vec3 uObs[${obstacles}];
  ${NOISE_GLSL}
  ${SEASON_GLSL}
  ${CLOUD_GLSL}
  ${LIGHT_GLSL}
  ${RINGS_GLSL}
  vec3 depthTone(float d) { return mix(mix(uA, uB, smoothstep(0.0, 0.42, d)), uD, smoothstep(0.42, 1.0, d)); }
  /** 0 on the threads of a net of drifting cells, growing towards their middles. */
  float web(vec2 p, float t) {
    vec2 i = floor(p), f = fract(p);
    float a = 8.0, b = 8.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(sHash(i + g), sHash(i + g + 17.3));
      float d = length(g + 0.5 + 0.40 * sin(t + 6.2831 * o) - f);
      if (d < a) { b = a; a = d; } else b = min(b, d);
    }
    return b - a;
  }
  /** Foam collars round obstacles; with \`flow\` also a wake downstream (+z). */
  float collars(vec2 w, float flow) {
    float k = 0.0;
    for (int i = 0; i < ${obstacles}; i++) {
      vec3 o = uObs[i];
      if (o.z <= 0.0) continue;
      vec2 d = w - o.xy;
      float far = o.z * mix(1.0, 8.0, flow) + 2.0;
      if (dot(d, d) > far * far) continue;
      float dist = length(d);
      float ring = 1.0 - smoothstep(o.z, o.z + 0.22 + 0.28 * sNoise(vec2(atan(d.y, d.x) * 3.0, uTime * 1.6)), dist);
      // a faint ring leaves every now and then
      float ph = fract(uTime * 0.28 + float(i) * 0.37), rr = o.z + ph * 1.5;
      ring = max(ring * 0.85, (1.0 - smoothstep(0.03, 0.10, abs(dist - rr))) * (1.0 - ph) * 0.45 * (1.0 - flow));
      float down = max(d.y, 0.0);
      float tail = (1.0 - smoothstep(o.z * (0.8 + down * 0.18), o.z * (1.1 + down * 0.25) + 0.2, abs(d.x))) * (1.0 - smoothstep(0.0, o.z * 7.0 + 1.5, down)) * step(0.0, d.y);
      k = max(k, max(ring, flow * tail * smoothstep(0.45, 0.75, sNoise(vec2(d.x * 3.0, d.y * 1.2 - uTime * 2.2)))));
    }
    return k;
  }
  /** Light nets, sky, sun, foam, clouds and night over the depth colour. \`net\` = where to sample the nets. */
  vec3 finish(vec3 col, float depth, float foam, vec2 net, vec2 drift) {
    float lum = dot(uLight, vec3(0.333)), calm = 1.0 - foam;
    // at night the colours sink into slate blue
    float night = 1.0 - smoothstep(0.42, 0.9, lum);
    col = mix(col, dot(col, vec3(0.3, 0.5, 0.2)) * vec3(0.42, 0.74, 1.05), night * 0.6);
    vec3 lamps = vec3(0.0);
    // winter: colder water, and a rim of cracked ice over the shallows
    float ice = 0.0;
    if (uSeason.z > 0.0) {
      col = mix(col, col * vec3(0.66, 0.78, 0.90) + 0.03, uSeason.z * 0.85);
      ice = uSeason.z * (1.0 - smoothstep(0.0, 0.06, depth - uSeason.z * (0.12 + 0.75 * sNoise(vW.xz * 0.5 + 5.0))));
      calm *= 1.0 - ice;
    }
    #if WQ > 0
      float px = max(fwidth(net.x), fwidth(net.y));
      // out in the deep the nets are too faint to pay for
      float shoal = 1.0 - smoothstep(0.35, 0.8, depth), day = 0.35 + 0.65 * smoothstep(0.5, 0.95, lum);
      if (shoal > 0.0 && px < 0.45) {
      vec2 q = net * 0.6 + 1.3 * vec2(sNoise(net * 0.45 + 3.0), sNoise(net * 0.45 + 19.0)) + 0.3 * vec2(sNoise(net * 1.7), sNoise(net * 1.7 + 11.0));
      // the nets come and go in patches and their threads vary in width
      float patchy = smoothstep(0.28, 0.72, sNoise(net * 0.23 + vec2(uTime * 0.05, 5.0)));
      float n1 = web(q, uTime * 0.9);
      float net1 = patchy * (1.0 - smoothstep(0.0, 0.10 + 0.16 * patchy, n1)) * (1.0 - smoothstep(0.12, 0.45, px));
      col += vec3(0.75, 1.0, 0.92) * net1 * 0.22 * shoal * day * calm;
      }
      #if WQ > 1
        // a wide, soft net far below keeps the deep part from looking flat
        float n2 = web(net * 0.21 + 0.8 * vec2(sNoise(net * 0.17), sNoise(net * 0.17 + 9.0)), uTime * 0.35);
        col *= 1.0 + 0.16 * (1.0 - smoothstep(0.0, 0.4, n2)) * depth;
      #endif
    col *= 0.92 + 0.14 * sNoise(vW.xz * 0.07 + drift * 0.03);
      // ripples tilt the surface: it mirrors the sky and flashes in the sun
      vec2 rp = vW.xz * vec2(1.3, 1.0) + drift;
      float r0 = sNoise(rp) + 0.5 * sNoise(rp * 2.3 + 5.0);
      vec3 rn = normalize(vec3((sNoise(rp + vec2(0.35, 0.0)) + 0.5 * sNoise(rp * 2.3 + vec2(5.8, 5.0)) - r0) * 0.7, 1.0, (sNoise(rp + vec2(0.0, 0.35)) + 0.5 * sNoise(rp * 2.3 + vec2(5.0, 5.8)) - r0) * 0.7));
      vec3 vd = normalize(cameraPosition - vW), rf = reflect(-vd, rn);
      float fres = 0.05 + 0.75 * pow(1.0 - clamp(dot(rn, vd), 0.0, 1.0), 3.0);
      vec3 sky = mix(uSkyHor, uSkyTop, clamp(rf.y * 1.1, 0.0, 1.0));
      col = mix(col, sky / max(uLight, vec3(0.25)), fres * calm * (0.25 + 0.4 * depth));
      float flash = pow(max(dot(rf, normalize(vec3(48.0, 58.0, -20.0))), 0.0), 60.0);
      col += vec3(1.0, 0.95, 0.8) * flash * 0.5 * smoothstep(0.6, 0.95, lum);
      // rain roughens and greys the water; every drop leaves a ring
      col = mix(col, vec3(dot(col, vec3(0.3, 0.5, 0.2))) * vec3(0.80, 1.0, 1.08), uRain * 0.28);
      col += rainRings(vW.xz) * vec3(0.42, 0.50, 0.52) * calm;
      if (night > 0.0) {
        // the moon lays a broken silver path; lamps on the bank are drawn out towards the viewer
        // (on a calmer surface than the sky's, or its glitter would spill over the whole lake)
        vec3 mr = reflect(-vd, normalize(vec3(rn.x * 0.3, rn.y, rn.z * 0.3)));
        float m = max(dot(mr, normalize(vec3(-36.0, 62.0, -30.0))), 0.0);
        float chip = smoothstep(0.62, 0.80, sNoise(vW.xz * vec2(1.5, 3.4) + drift * 1.4)) * smoothstep(0.35, 0.65, sNoise(vW.xz * 0.35 - drift * 0.3));
        lamps += night * calm * (vec3(0.55, 0.68, 0.9) * pow(m, 30.0) * 0.10 + vec3(0.80, 0.90, 1.0) * pow(m, 70.0) * chip * 0.8);
        lamps += nightLight(vec3(vW.x + rn.x * 2.2, vW.y, vW.z + rn.z * 2.2)) * (0.16 + 0.4 * chip);
      }
    #endif
    if (ice > 0.0) col = mix(col, vec3(0.62, 0.78, 0.88) * (0.86 + 0.2 * sNoise(vW.xz * 1.9)) + 0.12 * smoothstep(0.06, 0.0, abs(sNoise(vW.xz * 1.1 + 20.0) - 0.5)), ice * 0.88);
    foam *= 1.0 - ice * 0.8;
    // sparks: small four-pointed glints
    vec2 cell = floor(vW.xz * 1.1); float g = sHash(cell + 0.5);
    vec2 cp = abs(fract(vW.xz * 1.1) - 0.5 - (vec2(sHash(cell + 3.7), sHash(cell + 9.1)) - 0.5) * 0.5);
    float tw = smoothstep(0.82, 1.0, sin(uTime * 2.2 + g * 90.0) * 0.5 + 0.5);
    float star = 1.0 - smoothstep(0.0, 0.16 * tw + 0.001, sqrt(cp.x) * sqrt(cp.y) * 1.6 + (cp.x + cp.y) * 0.55);
    col += step(0.93, g) * star * tw * (smoothstep(0.7, 0.95, lum) * 0.8 + night * 0.5) * calm;
    col = mix(col, vec3(0.93, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.88);
    #if WQ > 0
      col *= mix(1.0, cloudShade(vW), 0.6);
    #endif
    return col * uLight + lamps;
  }
`;

/**
 * The river: runs towards +z, faster-looking threads along the channel, foam
 * along the banks and collars with wakes round `uObs` (x, z, radius). Where it
 * enters the lake (`uLake`: centre, radii) the lake is drawn over it.
 */
export function makeWaterMaterial(width: number): THREE.ShaderMaterial & { uniforms: { uObs: { value: THREE.Vector3[] }; uLake: { value: THREE.Vector4 } } } {
  return new THREE.ShaderMaterial({
    transparent: true,
    defines: { WQ: surfaceQuality() },
    uniforms: { ...common(), ...toneUniforms(WATER_TONES.river), uWidth: { value: width }, uObs: { value: noObstacles(WATER_OBSTACLES) }, uLake: { value: new THREE.Vector4(0, 1e5, 1, 1) } },
    vertexShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime; uniform vec4 uLake;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        // calm where it slips under the lake's surface, or its waves would cut holes in it
        w.y += sin(w.z * 0.35 + uTime * 1.1) * 0.025 * smoothstep(1.15, 1.5, length((w.xz - uLake.xy) / uLake.zw));
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vW;
      uniform float uWidth; uniform vec4 uLake;
      ${water(WATER_OBSTACLES)}
      void main() {
        float le = length((vW.xz - uLake.xy) / uLake.zw);
        if (le < 0.7) discard;
        float mouth = 1.0 - smoothstep(0.96, 1.16, le);  // no banks where it opens into the lake
        float across = (vUv.x - 0.5) * uWidth;           // metres from the centre line
        float edge = uWidth * 0.5 - abs(across);         // metres from the ribbon edge
        float along = vUv.y * uWidth;                    // metres downstream
        float depth = max(smoothstep(0.5, 3.4, edge + (sNoise(vW.xz * 0.2) - 0.5) * 1.3), mouth);
        vec3 col = depthTone(depth);
        // threads of current: long streaks carried along, all at one speed (at speeds that
        // differ across the river the pattern shears into ever thinner hairlines)
        vec2 f = vec2(across * 1.5 + sin(along * 0.16) * 0.7, along * 0.2 - uTime * 0.42);
        float n = sNoise(f) * 0.65 + sNoise(f * vec2(2.1, 1.9) + 3.1) * 0.35;
        float thread = smoothstep(0.56, 0.61, n) * (1.0 - smoothstep(0.61, 0.70, n));
        col += thread * vec3(0.10, 0.17, 0.17) * (0.3 + 0.7 * depth);
        // broken, breathing foam just inside the bank
        float sn = sNoise(vW.xz * 1.1 + vec2(0.0, -uTime * 0.35)) * 0.6 + sNoise(vW.xz * 2.7 - vec2(uTime * 0.3, uTime * 0.5)) * 0.4;
        float reach = 0.08 + 0.34 * sn + 0.07 * sin(uTime * 1.3 + along * 0.4);
        float shore = (1.0 - smoothstep(reach * 0.5, reach + 0.18, edge - 0.5)) * smoothstep(0.34, 0.6, sn) * 0.8 * (1.0 - mouth);
        float foam = max(shore, collars(vW.xz, 1.0) * 0.95);
        col = finish(col, depth, foam, vec2(across, (along - uTime * 1.6) * 0.62), vec2(uTime * 0.2, -uTime * 0.75));
        float alpha = max(mix(0.55, 0.96, smoothstep(0.3, 2.4, edge)), foam * 0.9) * smoothstep(0.0, 0.35, edge);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  }) as THREE.ShaderMaterial & { uniforms: { uObs: { value: THREE.Vector3[] }; uLake: { value: THREE.Vector4 } } };
}

/** An elliptical body of still water: centre, radii (metres). */
export interface Ellipse { x: number; z: number; rx: number; rz: number }

export interface StillWater {
  tones: WaterTones;
  /** Metres from the shore to the full deep colour. */
  deep: number;
  /** Ground height, to find where the water really ends. */
  heightAt: (x: number, z: number) => number;
  /** Rolling surf (the sea). */
  waves?: boolean;
  /** x, z, radius of things standing in the water; may be moved while the game runs. */
  obstacles?: THREE.Vector3[];
  /** 0..1: how much another body of water flows in here; the surface fades into it. */
  opening?: (x: number, z: number) => number;
  /** Where falling water lands (x, z): rings run out from it. */
  splash?: { x: number; z: number };
  segments?: number;
  /** Islands stand in it (v0.60): the surface is a grid that knows the way to the nearest shore. */
  islands?: boolean;
}

/** The surface as a grid: `aShore` is the distance to the nearest land, islands included. */
function islandWaterGeometry(e: Ellipse, y: number, heightAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const cell = 0.9, W = Math.ceil((e.rx * 2.6) / cell) + 1, H = Math.ceil((e.rz * 2.6) / cell) + 1, x0 = e.x - e.rx * 1.3, z0 = e.z - e.rz * 1.3;
  const h = new Float32Array(W * H), d = new Float32Array(W * H).fill(1e3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) h[j * W + i] = heightAt(x0 + i * cell, z0 + j * cell) - y;
  // cells beside the waterline start from the slope of the ground, the rest from their neighbours
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const k = j * W + i, wet = h[k] < 0;
    if ([k - 1, k + 1, k - W, k + W].some((n) => h[n] < 0 !== wet)) d[k] = Math.min(cell, Math.abs(h[k]) / Math.max(0.12, Math.hypot(h[k + 1] - h[k - 1], h[k + W] - h[k - W]) / (2 * cell)));
  }
  const pull = (k: number, n: number, s: number) => { if (d[n] + s < d[k]) d[k] = d[n] + s; };
  const a = cell, b = cell * Math.SQRT2;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; pull(k, k - 1, a); pull(k, k - W, a); pull(k, k - W - 1, b); pull(k, k - W + 1, b); }
  for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; pull(k, k + 1, a); pull(k, k + W, a); pull(k, k + W + 1, b); pull(k, k + W - 1, b); }
  const pos: number[] = [], shore: number[] = [], idx: number[] = [], at = new Int32Array(W * H).fill(-1);
  const inside = (k: number) => h[k] < 0 || d[k] < 1.6;
  const v = (k: number) => {
    if (at[k] < 0) { at[k] = shore.length; pos.push(x0 + (k % W) * cell, 0, z0 + Math.floor(k / W) * cell); shore.push(h[k] < 0 ? d[k] : -d[k]); }
    return at[k];
  };
  for (let j = 1; j < H - 2; j++) for (let i = 1; i < W - 2; i++) {
    const k = j * W + i, q = [k, k + 1, k + W, k + W + 1];
    if (!q.every(inside) || q.every((n) => h[n] >= 0)) continue;
    idx.push(v(k), v(k + W), v(k + 1), v(k + 1), v(k + W), v(k + W + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute('aOpen', new THREE.Float32BufferAttribute(new Float32Array(shore.length), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * The surface as rings that follow the shore: every spoke looks up where the
 * ground rises out of the water. `aShore` is the distance to that point in
 * metres (negative on land), `aOpen` the opening into other water.
 */
export function stillWaterGeometry(e: Ellipse, y: number, o: Pick<StillWater, 'heightAt' | 'opening' | 'segments' | 'islands'>): THREE.BufferGeometry {
  if (o.islands) return islandWaterGeometry(e, y, o.heightAt);
  const seg = o.segments ?? 96, far = 1.3;
  const least = Math.min(e.rx, e.rz);
  const rings = [-1.4, -0.4, 0.4, 1.4, 2.8, 4.2, 5.6, 7, 8.5, 10, 12, 14, 18].filter((s) => s < least * 0.6);
  const pos = [e.x, 0, e.z], shore = [least], open = [0], idx: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a) * e.rx, s = Math.sin(a) * e.rz, R = Math.hypot(c, s);
    let k = 0.55;
    while (k < far && o.heightAt(e.x + c * k, e.z + s * k) < y) k += 0.02;
    if (k < far) { let lo = k - 0.02, hi = k; for (let j = 0; j < 10; j++) { const m = (lo + hi) / 2; if (o.heightAt(e.x + c * m, e.z + s * m) < y) lo = m; else hi = m; } k = lo; } else k = 1.16;
    rings.forEach((d, j) => {
      const f = k - d / R, x = e.x + c * f, z = e.z + s * f;
      pos.push(x, 0, z); shore.push(d); open.push(o.opening?.(x, z) ?? 0);
      const n = rings.length, p = 1 + i * n + j, q = 1 + ((i + 1) % seg) * n + j;
      if (j < n - 1) idx.push(p, p + 1, q, q, p + 1, q + 1); else idx.push(p, 0, q);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute('aOpen', new THREE.Float32BufferAttribute(open, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A lake, a bay or a pool at height `y`. */
export function stillWater(e: Ellipse, y: number, o: StillWater): THREE.Mesh {
  const obs = o.obstacles ?? [];
  while (obs.length < STILL_OBSTACLES) obs.push(new THREE.Vector3());
  const m = new THREE.ShaderMaterial({
    transparent: true,
    defines: { WQ: surfaceQuality() },
    uniforms: {
      ...common(), ...toneUniforms(o.tones), uObs: { value: obs.slice(0, STILL_OBSTACLES) },
      uC: { value: new THREE.Vector4(e.x, e.z, e.rx, e.rz) }, uDeep: { value: o.deep }, uWaves: { value: o.waves ? 1 : 0 },
      uSplash: { value: new THREE.Vector3(o.splash?.x ?? 0, o.splash?.z ?? 0, o.splash ? 1 : 0) },
    },
    vertexShader: `
      attribute float aShore, aOpen;
      varying vec3 vW; varying vec2 vS;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vS = vec2(aShore, aOpen); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      varying vec3 vW; varying vec2 vS;
      uniform float uWaves, uDeep; uniform vec4 uC; uniform vec3 uSplash;
      ${water(STILL_OBSTACLES)}
      void main() {
        float s = vS.x, e = length((vW.xz - uC.xy) / uC.zw);
        float open = clamp(vS.y, 0.0, 1.0);
        float depth = smoothstep(0.0, uDeep, s + (sNoise(vW.xz * 0.16) - 0.5) * uDeep * 0.35);
        depth = max(depth, open * smoothstep(0.75, 1.0, e));
        vec3 col = depthTone(depth);
        float foam = 0.0, sn = 0.0;
        // a thin line of foam laps at the edge, and a fainter one keeps leaving it
        if (s < 2.4) {
        sn = sNoise(vW.xz * 1.1 + vec2(uTime * 0.16, 0.0)) * 0.6 + sNoise(vW.xz * 2.7 - vec2(0.0, uTime * 0.22)) * 0.4;
        float lap = 0.16 + 0.30 * sn + 0.10 * sin(uTime * 0.9 + vW.x * 0.25 + vW.z * 0.2);
        foam = (1.0 - smoothstep(lap * 0.6, lap + 0.10, s)) * smoothstep(0.34, 0.56, sn) * 0.65;
        float ph = fract(uTime * 0.11 + sNoise(vW.xz * 0.12) * 0.8);
        foam = max(foam, (1.0 - smoothstep(0.04, 0.16, abs(s - 0.4 - ph * 1.6))) * (1.0 - ph) * smoothstep(0.42, 0.6, sn) * 0.45);
        }
        if (uWaves > 0.5 && s < 24.0) {
          // surf: crests roll in, steepen and break up into lace behind their front
          float w = fract(s / 5.2 + uTime * 0.13 + sNoise(vW.xz * 0.07) * 1.1);
          float near = 1.0 - smoothstep(4.0, 12.0, s);
          float front = smoothstep(0.0, 0.05, w) * (1.0 - smoothstep(0.05, 0.14 + 0.34 * near, w));
          if (near * front > 0.0) {
          float lace = smoothstep(0.16 + w * 1.25, 0.36 + w * 1.25, sNoise(vW.xz * 0.9) * 0.45 + sNoise(vW.xz * 2.3 + 7.0) * 0.55);
          foam = max(foam, front * lace * near * 0.9);
          }
          col *= 1.0 + 0.10 * (smoothstep(0.6, 1.0, w) - 0.4) * (1.0 - smoothstep(8.0, 24.0, s)); // the back of the next swell
        }
        if (uSplash.z > 0.5) {
          float d = length(vW.xz - uSplash.xy);
          float churn = (1.0 - smoothstep(0.6, 3.0, d)) * smoothstep(0.36, 0.7, sNoise(vW.xz * 1.6 + uTime * vec2(0.9, -0.7)) * 0.6 + sNoise(vW.xz * 3.4 - uTime * 0.8) * 0.4 + 0.25 * (1.0 - smoothstep(0.0, 2.4, d)));
          float rings = smoothstep(0.80, 0.97, sin(d * 4.2 - uTime * 3.4 + sNoise(vW.xz * 0.8) * 1.6)) * (1.0 - smoothstep(1.5, 8.0, d));
          foam = max(foam, max(churn, rings * 0.38));
        }
        foam = max(foam * (1.0 - open), collars(vW.xz, 0.0) * 0.7);
        col = finish(col, depth, foam, vW.xz + vec2(uTime * 0.10, uTime * 0.06), vec2(uTime * 0.22, uTime * 0.16));
        float alpha = max(mix(0.42, 0.96, smoothstep(0.0, uDeep * 0.45, s)), foam * 0.9) * smoothstep(-0.7, 0.05, s);
        alpha = mix(alpha, 0.96 * (1.0 - smoothstep(0.84, 1.08, e)), open);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(stillWaterGeometry(e, y, o), m);
  mesh.position.y = y;
  mesh.raycast = () => {};
  return mesh;
}

/** Falling or rushing water on a sheet whose uv.y runs upstream. `fall` adds the glassy lip (y = 1) and the burst at the foot (y = 0). */
export function fallMaterial(fall: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    defines: fall ? { FALL: 1 } : {},
    uniforms: { uTime: globalUniforms.uTime, uLight: globalUniforms.uLight },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform vec3 uLight;
      ${NOISE_GLSL}
      void main() {
        float x = vUv.x, v = vUv.y, side = min(x, 1.0 - x);
        #ifdef FALL
          vec2 p = vec2(x * 7.0 + sNoise(vec2(x * 3.0, v * 2.0)) * 0.8, v * 3.2 + uTime * 1.5);
          float n = sNoise(p * vec2(1.0, 0.8)) * 0.5 + sNoise(p * vec2(2.7, 1.3) + vec2(4.0, uTime * 0.9)) * 0.5;
          float foot = 1.0 - smoothstep(0.02, 0.30, v), lip = smoothstep(0.86, 0.99, v);
          float white = clamp(smoothstep(0.40, 0.70, n) * (1.0 - 0.75 * lip) + foot * 0.35, 0.0, 1.0);
          vec3 c = mix(mix(vec3(0.22, 0.58, 0.72), vec3(0.10, 0.46, 0.60), lip), vec3(0.94, 0.985, 1.0), white);
          // darker gaps between the ropes of water
          c *= 0.88 + 0.14 * smoothstep(0.2, 0.5, sNoise(vec2(x * 16.0, v * 1.5 + uTime * 1.1)));
          float edge = smoothstep(0.0, 0.07, side - 0.09 * sNoise(vec2(v * 9.0 + uTime * 2.4, x > 0.5 ? 7.0 : 1.0)));
          gl_FragColor = vec4(c * uLight, mix(0.86, 0.97, white) * edge * smoothstep(0.0, 0.06, v));
        #else
          vec2 p = vec2(x * 3.4, v * 1.1 + uTime * 0.8);
          float n = sNoise(p) * 0.6 + sNoise(p * 2.3 + 5.0) * 0.4;
          float white = smoothstep(0.56, 0.62, n) * (1.0 - smoothstep(0.64, 0.74, n)) * 0.7 + (1.0 - smoothstep(0.08, 0.2, side)) * smoothstep(0.45, 0.65, n) * 0.6;
          gl_FragColor = vec4(mix(vec3(0.12, 0.50, 0.62), vec3(0.93, 0.98, 1.0), white) * uLight, 0.9 * smoothstep(0.0, 0.14, side));
        #endif
        #include <colorspace_fragment>
      }`,
  });
}

/** Soft spray drifting up from where water lands: camera-facing puffs animated on the GPU. */
export function sprayMist(x: number, y: number, z: number, spread: number, count: number): THREE.Mesh {
  const pos: number[] = [], corner: number[] = [], seed: number[] = [], idx: number[] = [];
  for (let i = 0; i < count; i++) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); corner.push(a, b); seed.push(i / count, (i * 0.618) % 1); }
    const k = i * 4; idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 2));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y + 2, z), spread + 5);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: globalUniforms.uTime, uLight: globalUniforms.uLight, uSpread: { value: spread } },
    vertexShader: `
      attribute vec2 aCorner, aSeed; uniform float uTime, uSpread; varying vec2 vC; varying vec2 vK;
      void main() {
        float k = fract(uTime * 0.16 + aSeed.x), a = aSeed.y * 6.2831;
        vec3 p = position + vec3(cos(a) * uSpread * (0.35 + k), 0.3 + k * (1.6 + aSeed.y * 2.0), sin(a) * uSpread * (0.35 + k));
        vec4 v = viewMatrix * modelMatrix * vec4(p, 1.0);
        v.xy += aCorner * (0.9 + k * 1.7);
        vC = aCorner; vK = vec2(k, aSeed.y);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      varying vec2 vC; varying vec2 vK; uniform float uTime; uniform vec3 uLight;
      ${NOISE_GLSL}
      void main() {
        float n = sNoise(vC * 1.7 + vK.y * 40.0 + uTime * 0.2);
        float a = (1.0 - smoothstep(0.1, 1.0, length(vC) + (n - 0.5) * 0.5)) * smoothstep(0.0, 0.2, vK.x) * (1.0 - smoothstep(0.45, 1.0, vK.x));
        gl_FragColor = vec4(vec3(0.95, 0.98, 1.0) * uLight, a * 0.24);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 3;
  mesh.raycast = () => {};
  return mesh;
}
