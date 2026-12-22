import * as THREE from 'three';
import { CONFIG, SUMMER_LOOK, type SeasonLook } from '../data';
import { Flakes } from './flakes';
import { PAL, cachedMaterials } from './materials';
import { Rainbow, Splashes, Streaks, wetStep } from './rain';
import { globalUniforms } from './shaders';

/**
 * Day/night cycle, rain and snow, and the look of the season. Purely visual: it never touches game state, so
 * offline progress and the simulation stay deterministic.
 *
 * The cycle is a list of keyframes over a 0..1 phase. Each keyframe sets the
 * sky gradient, fog, sun/moon colour, intensity and direction, the ambient
 * light and how much windows and lamps glow.
 */
interface Key {
  p: number;
  top: number; horizon: number; fog: number;
  sun: number; sunI: number; sunDir: [number, number, number];
  hemiSky: number; hemiGround: number; hemiI: number;
  night: number;
}

const DAY: Omit<Key, 'p'> = { top: 0x5fb4e8, horizon: 0xd9f0f5, fog: 0xcfe9f2, sun: 0xfff0d8, sunI: 2.3, sunDir: [48, 58, -20], hemiSky: 0xd9ecff, hemiGround: 0xa9b27a, hemiI: 1.45, night: 0 };
const SUNSET: Omit<Key, 'p'> = { top: 0x4d78c0, horizon: 0xffbf86, fog: 0xf0c6a2, sun: 0xffa866, sunI: 2.2, sunDir: [70, 24, -8], hemiSky: 0xffd8c4, hemiGround: 0x9a8c66, hemiI: 1.15, night: 0.35 };
const NIGHT: Omit<Key, 'p'> = { top: 0x13224a, horizon: 0x34558a, fog: 0x2a3f68, sun: 0xaec6ff, sunI: 1.15, sunDir: [-36, 62, -30], hemiSky: 0x92a8e6, hemiGround: 0x3e4c66, hemiI: 0.95, night: 1 };
const DAWN: Omit<Key, 'p'> = { top: 0x6b90d2, horizon: 0xffd0ad, fog: 0xeed3c2, sun: 0xffc595, sunI: 1.6, sunDir: [-62, 26, -10], hemiSky: 0xffe0cf, hemiGround: 0x98a078, hemiI: 1.12, night: 0.35 };

/** Most of the cycle is daytime; the night is short and stays readable. */
const KEYS: Key[] = [
  { p: 0, ...DAY }, { p: 0.56, ...DAY }, { p: 0.64, ...SUNSET }, { p: 0.71, ...NIGHT },
  { p: 0.87, ...NIGHT }, { p: 0.94, ...DAWN }, { p: 1, ...DAY },
];

const RAIN_TINT = { top: new THREE.Color(0x7d8c9c), horizon: new THREE.Color(0xb4bec8), fog: new THREE.Color(0xaab4be) };
const WINDOW_GLOW = new THREE.Color(0xff9a34).multiplyScalar(0.95);
const LAMP_DAY = new THREE.Color(0x806010);
const LAMP_NIGHT = new THREE.Color(0xffe08a).multiplyScalar(1.6);

const ca = new THREE.Color(), cb = new THREE.Color();
function mix(a: number, b: number, t: number, out: THREE.Color) {
  return out.copy(ca.setHex(a)).lerp(cb.setHex(b), t);
}

export interface AtmosphereTargets {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  sky: THREE.ShaderMaterial;
  quality: number;
}

export class Atmosphere {
  /** Sun (or moon) direction offset from the camera target, read by the scene. */
  readonly sunOffset = new THREE.Vector3(48, 58, -20);
  /** 0 day … 1 night: how much artificial light shows. */
  night = 0;
  /** 0 clear … 1 full rain. */
  rain = 0;
  enabled = true;

  private phase = 0.12;
  private rainTarget = 0;
  private nextWeather: number;
  private stars: THREE.Points;
  /** The season's look, set by the scene every frame. */
  season: SeasonLook = SUMMER_LOOK;
  private flakes: Flakes;
  private streaks: Streaks;
  private splashes: Splashes;
  private bow = new Rainbow();
  /** A shower has soaked the farm and its rainbow is still to come. */
  private bowDue = false;
  private wet = 0;
  /** Counts lightning; the audio answers each with thunder. */
  strikes = 0;
  private nextStrike = 12;
  private flash = 0;
  private calmMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private scanTimer = 0;
  private fog: THREE.Fog;

  constructor(private t: AtmosphereTargets) {
    this.fog = t.scene.fog as THREE.Fog;
    this.nextWeather = this.randomBetween(CONFIG.dayNight.rainEverySeconds) * 0.6;

    // stars: a dome of points that fades in at night
    const n = t.quality >= 2 ? 500 : 300;
    const sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = 0.15 + Math.random() * 0.85;
      const r = Math.sqrt(1 - y * y);
      sp.set([Math.cos(a) * r * 380, y * 380, Math.sin(a) * r * 380], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.visible = false;
    t.scene.add(this.stars);

    this.streaks = new Streaks(t.quality);
    this.splashes = new Splashes(t.quality);
    this.flakes = new Flakes(t.quality);
    t.scene.add(this.flakes.points, this.streaks.mesh, this.splashes.points, this.bow.mesh);
  }

  private randomBetween([a, b]: [number, number]) { return a + Math.random() * (b - a); }

  /** Jump to a phase (0..1) – used by tests and the debug console. */
  setPhase(p: number) { this.phase = ((p % 1) + 1) % 1; }
  get phaseValue() { return this.phase; }
  /** Force rain on/off (debug); the weather timer takes over again afterwards. */
  setRain(on: boolean) { this.rainTarget = on ? 1 : 0; this.nextWeather = on ? this.randomBetween(CONFIG.dayNight.rainSeconds) : this.randomBetween(CONFIG.dayNight.rainEverySeconds); }

  /** The part of the shower that falls as water (the rest is snow). */
  get liquid() { return this.rain * (1 - this.season.cold); }
  /** Winter opens with a long, soft snowfall. */
  firstSnow() { if (this.enabled) { this.rainTarget = 0.85; this.nextWeather = 150; } }

  /** `pixels` = height of the drawing in pixels over 2·tan(fov/2). */
  update(dt: number, target: THREE.Vector3, camera: THREE.Vector3, distance: number, pixels: number) {
    if (this.enabled) {
      this.phase = (this.phase + dt / CONFIG.dayNight.cycleSeconds) % 1;
      this.nextWeather -= dt;
      if (this.nextWeather <= 0) {
        const raining = this.rainTarget > 0;
        this.rainTarget = raining ? 0 : 0.6 + Math.random() * 0.4;
        this.nextWeather = this.randomBetween(raining ? CONFIG.dayNight.rainEverySeconds : CONFIG.dayNight.rainSeconds);
      }
    } else {
      this.phase = 0.12;
      this.rainTarget = 0;
    }
    this.rain += (this.rainTarget - this.rain) * Math.min(1, dt * 0.35);
    if (this.rain < 0.002) this.rain = 0;

    const { spring, autumn, snow, cold, melt } = this.season, liquid = this.liquid;
    globalUniforms.uSeason.value.set(spring, autumn, snow);
    this.wet = wetStep(this.wet, Math.max(liquid, melt * 0.6), this.night, dt);
    globalUniforms.uRain.value = liquid;
    globalUniforms.uWet.value = this.wet;
    // heavy showers bring a distant storm: one soft flash, never a flicker
    this.flash = Math.max(0, this.flash - dt * 1.6);
    if (cold < 0.1 && this.rainTarget > 0.8 && this.rain > 0.7 && (this.nextStrike -= dt) <= 0) {
      this.nextStrike = this.randomBetween([14, 34]);
      this.strikes++;
      if (!this.calmMotion) this.flash = 1;
    }

    // find surrounding keyframes
    let i = 0;
    while (i < KEYS.length - 2 && this.phase > KEYS[i + 1].p) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const k = THREE.MathUtils.smoothstep(this.phase, a.p, b.p);
    const r = this.rain;
    const { sun, hemi, sky } = this.t;

    mix(a.top, b.top, k, sky.uniforms.uTop.value).lerp(RAIN_TINT.top, r * 0.7 * (1 - this.night * 0.6));
    mix(a.horizon, b.horizon, k, sky.uniforms.uHorizon.value).lerp(RAIN_TINT.horizon, r * 0.7 * (1 - this.night * 0.6));
    mix(a.fog, b.fog, k, this.fog.color).lerp(RAIN_TINT.fog, r * 0.6 * (1 - this.night * 0.6));
    this.fog.near = 120 - r * 55;
    this.fog.far = 260 - r * 90;
    mix(a.sun, b.sun, k, sun.color);
    sun.intensity = THREE.MathUtils.lerp(a.sunI, b.sunI, k) * (1 - r * 0.62);
    mix(a.hemiSky, b.hemiSky, k, hemi.color);
    mix(a.hemiGround, b.hemiGround, k, hemi.groundColor);
    hemi.intensity = THREE.MathUtils.lerp(a.hemiI, b.hemiI, k) * (1 - r * 0.22) * (1 + this.flash * this.flash * 0.45);
    // the light of the season: golden in autumn, pale and blue-white over snow
    const day = 1 - this.night;
    sun.color.lerp(ca.setHex(0xffd9a0), autumn * (1 - snow) * 0.35 * day).lerp(ca.setHex(0xf1f3ff), snow * 0.5 * day);
    sun.intensity *= 1 - snow * 0.16 * day;
    hemi.groundColor.lerp(ca.setHex(0xb9c6da), snow * 0.7 * (0.35 + 0.65 * day));
    sky.uniforms.uTop.value.lerp(ca.setHex(0x8fbfe0), snow * 0.45 * day);
    this.sunOffset.set(
      THREE.MathUtils.lerp(a.sunDir[0], b.sunDir[0], k),
      THREE.MathUtils.lerp(a.sunDir[1], b.sunDir[1], k),
      THREE.MathUtils.lerp(a.sunDir[2], b.sunDir[2], k),
    );
    this.night = THREE.MathUtils.lerp(a.night, b.night, k);
    // unlit water: follow the ambient colour, darker at night and under rain
    globalUniforms.uLight.value.setRGB(1, 1, 1).lerp(ca.setHex(0x8fa6e0), this.night).multiplyScalar(THREE.MathUtils.lerp(1, 0.55, this.night) * (1 - r * 0.2));

    // v0.34: cloud shadows only under a clear daytime sun; glass and water mirror the sky of the moment
    globalUniforms.uCloud.value = (1 - this.night) * (1 - r);
    globalUniforms.uSkyTop.value.copy(sky.uniforms.uTop.value);
    globalUniforms.uSkyHor.value.copy(sky.uniforms.uHorizon.value);

    // stars
    const starOp = Math.max(0, this.night - 0.4) / 0.6 * (1 - r);
    (this.stars.material as THREE.PointsMaterial).opacity = starOp;
    this.stars.visible = starOp > 0.01;
    this.stars.position.set(target.x, 0, target.z);
    this.stars.rotation.y += dt * 0.004;

    // windows + lamps glow (rescan occasionally: models build materials lazily)
    this.scanTimer -= dt;
    if (this.scanTimer <= 0) { this.scanTimer = 0.25; this.applyGlow(Math.max(this.night, r * 0.35)); }

    this.streaks.update(target, distance, pixels);
    this.splashes.update(dt, target, distance, pixels);
    // petals and leaves ride the breeze in dry daylight hours
    const breeze = (1 - r) * (0.35 + 0.65 * day);
    this.flakes.update(target, distance, pixels, this.rain * cold, spring * breeze, autumn * (1 - snow) * breeze);
    if (liquid > 0.5) this.bowDue = true;
    if (this.bowDue && this.rainTarget === 0 && this.rain < 0.3) {
      this.bowDue = false;
      if (this.enabled && this.night < 0.2) this.bow.show(target, camera, distance);
    }
    this.bow.update(dt, camera, (1 - this.night) * (1 - r));
  }

  private applyGlow(g: number) {
    for (const m of cachedMaterials()) {
      const lm = m as THREE.MeshLambertMaterial;
      if (!lm.emissive) continue;
      const hex = lm.color.getHex();
      if (hex === PAL.glass) {
        // opaque panes are windows; translucent glass (greenhouses) glows softly
        lm.emissive.copy(WINDOW_GLOW).multiplyScalar(g * (lm.transparent ? 0.4 : 1.0));
      } else {
        // lamp bulbs are the yellow materials created with a built-in glow
        if (lm.userData.lamp === undefined) lm.userData.lamp = hex === PAL.yellow && lm.emissive.getHex() !== 0;
        if (lm.userData.lamp) lm.emissive.copy(LAMP_DAY).lerp(LAMP_NIGHT, g);
      }
    }
  }
}
