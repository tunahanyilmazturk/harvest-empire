import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './ui/styles.css';
import { CONFIG } from './data';
import { Game } from './game/Game';
import { createNewState, type Quality } from './game/state';
import { SaveManager } from './save/SaveManager';
import { LocalStorageAdapter, MemoryStorageAdapter } from './platform/StorageAdapter';
import { AudioManager } from './audio/AudioManager';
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

function setLoader(p: number, text?: string) {
  const fill = document.getElementById('loader-fill');
  if (fill) fill.style.width = `${Math.round(p * 100)}%`;
  if (text) { const t = document.getElementById('loader-text'); if (t) t.textContent = text; }
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot() {
  setLoader(0.1, 'Kayıt okunuyor…');
  const persistent = storageAvailable();
  const saves = new SaveManager(persistent ? new LocalStorageAdapter() : new MemoryStorageAdapter());
  const { state, source } = await saves.load();
  const game = new Game(state);
  (window as any).__game = game; // handy for debugging & automated tests

  const q = state.settings.quality === 'auto' ? detectQuality() : QUALITY_LEVEL[state.settings.quality];
  setLoader(0.3, 'Çiftlik inşa ediliyor…');
  await nextFrame();

  const canvas = document.getElementById('world') as HTMLCanvasElement;
  let scene: GameScene;
  try {
    scene = new GameScene(canvas, game, q);
  } catch (err) {
    console.error(err);
    setLoader(1, 'Bu cihazda WebGL başlatılamadı. Lütfen güncel bir tarayıcı deneyin.');
    return;
  }
  (window as any).__scene = scene;
  setLoader(0.75, "İşçiler uyandırılıyor…");
  await nextFrame();

  const audio = new AudioManager();
  audio.sfxOn = state.settings.sfx;
  audio.musicOn = state.settings.music;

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
    applySettings: () => { audio.setSfx(game.state.settings.sfx); audio.setMusic(game.state.settings.music); },
    qualityLabel: () => QUALITY_NAME[q],
  });
  (window as any).__ui = ui;

  // Offline progress since the last save
  if (source !== 'new') {
    const elapsed = (Date.now() - state.lastSaved) / 1000;
    const report = game.applyOffline(elapsed);
    if (report && elapsed >= CONFIG.offline.minSecondsForReport) setTimeout(() => ui.modals.showOffline(report), 500);
  } else if (source === 'new') {
    setTimeout(() => game.toast('Hoş geldin! Olgun başakları toplamak için tarladaki baloncuğa dokun.', 'info'), 1200);
  }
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
      audio.setRain(scene.atmosphere.rain);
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
  setLoader(1, 'Hazır!');
  requestAnimationFrame(loop);
  setTimeout(() => document.getElementById('loader')?.classList.add('done'), 250);
  setTimeout(() => document.getElementById('loader')?.remove(), 1200);
  void scene;
}

window.addEventListener('error', (e) => console.error('[Harvest Empire] unhandled error', e.error ?? e.message));
boot();
