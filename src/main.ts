import '@fontsource/russo-one/cyrillic-400.css';
import '@fontsource/russo-one/latin-400.css';
import '@fontsource/rubik/cyrillic-500.css';
import '@fontsource/rubik/latin-500.css';
import '@fontsource/rubik/cyrillic-700.css';
import '@fontsource/rubik/latin-700.css';
import './ui/styles.css';
import { Audio } from './audio';
import { Game } from './game';
import { setLang } from './i18n';
import { Meta } from './meta';
import { createPlatform } from './platform';
import { UI } from './ui/ui';
import { Renderer, detectQuality, type QualityName } from './view/renderer';

const loadingBar = document.querySelector<HTMLElement>('#loading .bar i');
const setProgress = (p: number) => {
  if (loadingBar) loadingBar.style.width = Math.round(p * 100) + '%';
};

async function boot() {
  setProgress(0.1);
  const platform = createPlatform();
  await platform.init();
  setProgress(0.3);
  const meta = new Meta(platform);
  await meta.load();
  const s = meta.data.settings;
  setLang(s.lang === 'auto' ? platform.language() : s.lang);
  setProgress(0.45);
  // fonts are used by canvas labels — wait for them (with a timeout)
  await Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
  setProgress(0.6);

  const audio = new Audio();
  audio.sound = s.sound;
  audio.music = s.music;
  const params = new URLSearchParams(location.search);
  const q = (params.get('q') as QualityName | null) ?? (s.quality === 'auto' ? detectQuality() : s.quality);
  const renderer = new Renderer(document.getElementById('stage')!, q);
  const ui = new UI(meta, platform, audio);
  const game = new Game(renderer, meta, platform, audio, ui);
  setProgress(0.85);
  game.toMenu();
  setProgress(1);
  document.getElementById('loading')?.classList.add('done');
  setTimeout(() => document.getElementById('loading')?.remove(), 600);

  const offline = meta.offlineEarnings();
  if (offline > 0) setTimeout(() => ui.showOffline(offline), 700);
  meta.save();

  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    try {
      game.frame(dt);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // expose for debugging / automated smoke tests
  (window as unknown as { __game: unknown }).__game = { game, meta, renderer };
  window.addEventListener('beforeunload', () => meta.save(true));
}

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('loading');
  if (el) el.innerHTML = `<div class="err">Ошибка запуска: ${String(e?.message ?? e)}</div>`;
});
