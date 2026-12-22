import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';

/**
 * Final look of the frame.
 *
 * - Low quality: plain `renderer.render`, tone mapping on the renderer.
 * - Medium: HDR composer (MSAA) → bloom (night only) → tone map → grade.
 * - High: as medium plus ground-truth ambient occlusion, which darkens the
 *   creases where walls meet the ground, roofs meet walls and props touch.
 *
 * The grade pass works in display space: a gentle S-curve, a little extra
 * saturation, warm highlights / cool shadows, and a soft vignette that frames
 * the diorama. Bloom is threshold-based, so only emissive windows, lamps and
 * the sun-lit sparkle on water bloom; during the day it is switched off.
 */
const GradeShader = {
  name: 'HarvestGrade',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSaturation: { value: 1.0 },
    uContrast: { value: 0.08 },
    uWarm: { value: new THREE.Vector3(1.02, 1.0, 0.96) },
    uCool: { value: new THREE.Vector3(0.96, 0.99, 1.05) },
    uVignette: { value: 0.32 },
    uNight: { value: 0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uSaturation, uContrast, uVignette, uNight, uAspect;
    uniform vec3 uWarm, uCool;
    varying vec2 vUv;
    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 c = tex.rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // split tone: cool shadows, warm highlights (cooler overall at night)
      vec3 tone = mix(uCool, uWarm, smoothstep(0.15, 0.85, l));
      tone = mix(tone, vec3(0.94, 0.98, 1.08), uNight * 0.6);
      c *= tone;
      // moonlight drains colour: cool dim tones turn slate blue, lamplight keeps its warmth
      float lampy = smoothstep(0.02, 0.22, c.r - c.b) * smoothstep(0.12, 0.4, c.r);
      c = mix(c, l * vec3(0.74, 0.95, 1.38) + vec3(0.0, 0.004, 0.018), uNight * 0.46 * (1.0 - smoothstep(0.45, 0.85, l)) * (1.0 - lampy));
      // saturation around luminance
      c = mix(vec3(l), c, uSaturation);
      // soft S-curve contrast
      vec3 s = c * c * (3.0 - 2.0 * c);
      c = mix(c, s, uContrast);
      // vignette, rounder on wide screens
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
      float v = smoothstep(0.35, 1.05, length(d) * (1.0 / max(1.0, uAspect * 0.62)));
      c *= 1.0 - v * uVignette;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), tex.a);
    }
  `,
};

export class PostFX {
  private composer?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private grade?: ShaderPass;
  private ao?: GTAOPass;
  private slowTime = 0;
  private started = 0;
  private lastFrame = 0;
  /** Meshes that exist only for picking: hidden from AO's normal pass. */
  private pickers: THREE.Object3D[] = [];

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera, quality: number) {
    if (quality < 1) return;
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    if (quality >= 2) {
      const ao = new GTAOPass(scene, camera, size.x, size.y);
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.6, thickness: 2.2, scale: 1.0, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      // AO is low-frequency: half resolution is ~4x cheaper and looks the same after the denoise
      const full = ao.setSize.bind(ao);
      ao.setSize = (w: number, h: number) => full(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
      composer.addPass(ao);
      this.ao = ao;
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.0, 0.5, 0.62);
    this.bloom.enabled = false;
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    composer.addPass(this.grade);
    this.composer = composer;
  }

  get enabled() { return !!this.composer; }
  /** Debug: the composer passes, to toggle and time them from the console. */
  get passes() { return this.composer?.passes ?? []; }

  /** Picking-only meshes must not cast AO. */
  registerPicker(o: THREE.Object3D) { this.pickers.push(o); }

  setSize(w: number, h: number) {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.grade!.uniforms.uAspect.value = w / Math.max(1, h);
  }

  /** night: 0 day … 1 night; rain dims the grade a touch. */
  setMood(night: number, rain: number) {
    if (!this.composer) return;
    const b = this.bloom!;
    b.strength = night * 0.6;
    b.enabled = night > 0.05;
    const u = this.grade!.uniforms;
    u.uNight.value = night;
    u.uSaturation.value = 1.0 - rain * 0.12 + night * 0.04;
    u.uVignette.value = 0.3 + night * 0.15;
  }

  /** true while ambient occlusion is on (High quality, not dropped for speed). */
  get aoActive() { return !!this.ao?.enabled; }

  /**
   * AO is the most expensive effect. If frames stay slow (under ~40 fps) for
   * a few seconds in the first minutes, it is switched off for this session
   * instead of making the whole game stutter.
   */
  watch() {
    if (!this.ao?.enabled) return;
    const now = performance.now() / 1000;
    if (!this.started) this.started = now;
    const dt = this.lastFrame ? now - this.lastFrame : 0;
    this.lastFrame = now;
    const age = now - this.started;
    if (age < 4 || age > 120) return; // skip shader compilation and loading; stop judging later
    this.slowTime = dt > 1 / 40 ? this.slowTime + Math.min(dt, 0.5) : Math.max(0, this.slowTime - dt * 0.5);
    if (this.slowTime > 3) this.ao.enabled = false;
  }

  render() {
    if (!this.composer) { this.renderer.render(this.scene, this.camera); return; }
    if (this.ao?.enabled) {
      for (const p of this.pickers) p.visible = false;
      this.composer.render();
      for (const p of this.pickers) p.visible = true;
    } else this.composer.render();
  }
}
