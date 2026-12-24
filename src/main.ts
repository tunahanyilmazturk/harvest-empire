import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './ui/styles.css';
import './ui/hud.css';
import './ui/market.css';
import './ui/loader.css';
import * as THREE from 'three';
import { BUILDINGS, BUILDING_MAP, CONFIG } from './data';
import { Game } from './game/Game';
import { createNewState, type Quality } from './game/state';
import { SaveManager } from './save/SaveManager';
import { LocalStorageAdapter, MemoryStorageAdapter } from './platform/StorageAdapter';
import { AudioManager, type AudioFrame } from './audio/AudioManager';
import type { AmbienceSource } from './audio/ambience';
import { GameScene } from './render/GameScene';
import { UI } from './ui/UI';

const QUALITY_LEVEL: Record<Exclude<Quality, 'auto'>, number> = { low: 0, medium: 1, high: 2 };
const QUALITY_NAME = ['Düşük', 'Orta', 'Yüksek'];

function detectQuality(): number {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const mem = (navigator as any).deviceMemory as number | undefined;
  const cores = navigator.hardwareConcurrency ?? 4;
  if ((mem && mem <= 2) || cores <= 2) return 0;
  if (coarse || (mem && mem <= 4)) return 1;
  return 2;
}

function storageAvailable(): boolean {
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch { return false; }
}

/** The loading screen's own script (index.html): it is there before this bundle is. */
interface Loader { go(p: number, seconds: number): void; text(t: string): void; started(): void; fail(t: string): void; leave(): void }
const loader = (window as unknown as { __loader: Loader }).__loader;
/** Drives the combine to `p` (0..1) of the field within `seconds`. */
function setLoader(p: number, text: string, seconds = 0.5) { loader.go(p, seconds); loader.text(text); }

/** Waits until the frame is really on screen, so transitions start before the main thread is busy again. */
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r)));

async function boot() {
  loader.started();
  setLoader(0.4, 'Çiftlik defteri açılıyor…');
  const persistent = storageAvailable();
  const saves = new SaveManager(persistent ? new LocalStorageAdapter() : new MemoryStorageAdapter());
  const { state, source } = await saves.load();
  const game = new Game(state);
  (window as any).__game = game; // handy for debugging & automated tests

  // `?quality=low|medium|high` overrides the setting for one visit (screenshots, tests)
  const forced = QUALITY_LEVEL[new URLSearchParams(location.search).get('quality') as keyof typeof QUALITY_LEVEL];
  const q = forced ?? (state.settings.quality === 'auto' ? detectQuality() : QUALITY_LEVEL[state.settings.quality]);
  setLoader(0.7, source === 'new' ? 'Vadi hazırlanıyor…' : 'Çiftliğine dönülüyor…', 6);
  await nextFrame();

  const canvas = document.getElementById('world') as HTMLCanvasElement;
  let scene: GameScene;
  try {
    scene = new GameScene(canvas, game, q);
  } catch (err) {
    console.error(err);
    loader.fail('Bu cihazda 3D görüntü (WebGL) başlatılamadı. Tarayıcını güncelleyip yeniden dene.');
    return;
  }
  (window as any).__scene = scene;
  setLoader(0.94, 'İşçiler uyandırılıyor…', 7);
  await nextFrame();

  const audio = new AudioManager();
  audio.sfxOn = state.settings.sfx;
  audio.musicOn = state.settings.music;
  audio.volumes = { music: state.settings.musicVol, sfx: state.settings.sfxVol, ambience: state.settings.ambVol };
  (window as any).__audio = audio;

  const saveNow = async () => saves.save(game.state);
  (window as any).__saveNow = saveNow;
  const ui = new UI(document.getElementById('ui')!, game, scene, audio, {
    saveNow,
    exportSave: () => saves.exportString(game.state),
    importSave: (text) => {
      const s = saves.importString(text);
      if (!s) return false;
      game.replaceState(s);
      saves.save(game.state);
      return true;
    },
    resetGame: async () => {
      await saves.wipe();
      game.replaceState(createNewState());
      await saves.save(game.state);
      game.toast('Yeni bir çiftlik seni bekliyor!', 'good');
    },
    applySettings: () => {
      const st = game.state.settings;
      audio.setSfx(st.sfx);
      audio.setMusic(st.music);
      audio.setVolumes({ music: st.musicVol, sfx: st.sfxVol, ambience: st.ambVol });
    },
    qualityLabel: () => QUALITY_NAME[q],
  });
  (window as any).__ui = ui;

  // Offline progress since the last save
  if (source !== 'new') {
    const elapsed = (Date.now() - state.lastSaved) / 1000;
    const report = game.applyOffline(elapsed);
    if (report && elapsed >= CONFIG.offline.minSecondsForReport) setTimeout(() => ui.modals.showOffline(report), 500);
  }
  // opening story and Bekir Amca's walkthrough for players who have not finished it
  setTimeout(() => ui.tutorial.begin(), source === 'new' ? 900 : 400);
  if (!persistent) game.toast('Tarayıcı depolaması kapalı: ilerleme kaydedilemeyecek.', 'warn');

  // first gesture unlocks audio (autoplay policy)
  const unlock = () => { audio.unlock(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  // Autosave + lifecycle
  setInterval(() => saveNow(), CONFIG.autosaveSeconds * 1000);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      saves.saveSync(game.state);
      audio.suspend(true);
    } else {
      audio.suspend(false);
      if (hiddenAt) {
        const elapsed = (Date.now() - hiddenAt) / 1000;
        hiddenAt = 0;
        last = performance.now();
        const report = game.applyOffline(elapsed);
        if (report && elapsed >= CONFIG.offline.minSecondsForReport) ui.modals.showOffline(report);
      }
    }
  });
  window.addEventListener('pagehide', () => saves.saveSync(game.state));
  window.addEventListener('beforeunload', () => saves.saveSync(game.state));

  // What the audio needs each frame: weather, where the camera looks, nearby animals.
  const CRITTERS: [string, AmbienceSource['kind']][] = [['cow_barn', 'cow'], ['sheep_farm', 'sheep'], ['apiary', 'bee'], ['port', 'gull']];
  const panOf = (x: number, z: number) => {
    const p = scene.project(new THREE.Vector3(x, 1, z));
    return Math.max(-1, Math.min(1, (p.x / window.innerWidth) * 2 - 1)) * 0.8;
  };
  const audioFrame = (): AudioFrame => {
    const c = scene.controller;
    const sources: AmbienceSource[] = [];
    for (const [id, kind] of CRITTERS) {
      if (!game.state.buildings[id]?.built) continue;
      const [x, z] = BUILDING_MAP[id].position;
      sources.push({ kind, x, z });
    }
    const working = BUILDINGS.filter((b) => game.state.buildings[b.id].running).map((b) => ({ id: b.id, x: b.position[0], z: b.position[1] }));
    return {
      night: scene.atmosphere.night, rain: scene.atmosphere.liquid, strikes: scene.atmosphere.strikes, stage: game.state.stage,
      listener: { x: c.target.x, z: c.target.z, distance: c.distance, night: scene.atmosphere.night, rain: scene.atmosphere.liquid, cold: Math.max(scene.atmosphere.season.snow, scene.atmosphere.season.autumn * 0.5) },
      sources, working, panOf,
    };
  };

  // Main loop: simulation in small fixed-ish steps, rendering every frame.
  let last = performance.now();
  let fpsAcc = 0, frames = 0, slowSeconds = 0;
  const loop = (t: number) => {
    const raw = (t - last) / 1000;
    last = t;
    if (!document.hidden) {
      const dt = Math.min(raw, 0.25);
      game.tick(dt);
      const rdt = Math.min(raw, 0.1);
      scene.render(rdt);
      audio.update(rdt, audioFrame());
      ui.frame(rdt);
      // adaptive hint: suggest lower quality if the device struggles
      fpsAcc += raw; frames++;
      if (fpsAcc > 2) {
        const fps = frames / fpsAcc;
        slowSeconds = fps < 24 ? slowSeconds + fpsAcc : 0;
        if (slowSeconds > 10 && q > 0 && game.state.settings.quality === 'auto' && !game.state.flags.qualityHint) {
          game.state.flags.qualityHint = true;
          game.toast('Oyun yavaş çalışıyor. Ayarlardan grafik kalitesini düşürebilirsin.', 'info');
        }
        fpsAcc = 0; frames = 0;
      }
    }
    requestAnimationFrame(loop);
  };
  ui.tutorial.stage();
  setLoader(1, source === 'new' ? 'Hoş geldin!' : 'Tekrar hoş geldin!', 0.6);
  requestAnimationFrame(loop);
  setTimeout(() => loader.leave(), 550);
  void scene;
}

window.addEventListener('error', (e) => console.error('[Bereket Vadisi] unhandled error', e.error ?? e.message));
boot().catch((err) => {
  console.error('[Bereket Vadisi] boot failed', err);
  loader.fail('Oyun açılırken bir sorun çıktı. Kaydın duruyor; yeniden dene.');
});
