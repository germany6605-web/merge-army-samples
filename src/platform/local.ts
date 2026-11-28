// Plain browser / local development: localStorage saves and a demo "ad" overlay.
import type { Platform, PlatformUser } from './types';

export class LocalPlatform implements Platform {
  readonly name = 'local' as const;
  readonly client = 'web' as const;
  readonly supports = { leaderboard: false, invite: false, favorites: false, group: false, share: !!navigator.share, ads: true };

  async init() {}

  async user(): Promise<PlatformUser | null> {
    return null;
  }

  async load(key: string) {
    try {
      return localStorage.getItem('bs_' + key);
    } catch {
      return null;
    }
  }

  async save(key: string, value: string) {
    try {
      localStorage.setItem('bs_' + key, value);
    } catch {
      /* private mode */
    }
  }

  private fakeAd(label: string, ms: number): Promise<boolean> {
    return new Promise((res) => {
      const el = document.createElement('div');
      el.className = 'fake-ad';
      el.innerHTML = `<div class="fake-ad-box"><div class="fake-ad-title">${label}</div><div class="fake-ad-bar"><i></i></div><div class="fake-ad-note">Демо-реклама: на VK/OK здесь будет настоящий ролик</div></div>`;
      document.body.appendChild(el);
      const bar = el.querySelector('i') as HTMLElement;
      requestAnimationFrame(() => {
        bar.style.transition = `width ${ms}ms linear`;
        bar.style.width = '100%';
      });
      setTimeout(() => {
        el.remove();
        res(true);
      }, ms);
    });
  }

  showInterstitial() {
    return this.fakeAd('Реклама', 900);
  }

  showRewarded() {
    return this.fakeAd('Реклама за награду', 1500);
  }

  async invite() {
    return false;
  }

  async share(text: string) {
    try {
      await navigator.share?.({ text, url: location.href });
      return true;
    } catch {
      return false;
    }
  }

  async leaderboard() {
    return false;
  }

  async joinGroup() {
    return false;
  }

  async addToFavorites() {
    return false;
  }

  vibrate(kind: 'light' | 'medium' | 'heavy') {
    navigator.vibrate?.(kind === 'heavy' ? 40 : kind === 'medium' ? 20 : 8);
  }

  language(): 'ru' | 'en' {
    return (navigator.language || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';
  }

  onVisibility(cb: (visible: boolean) => void) {
    document.addEventListener('visibilitychange', () => cb(!document.hidden));
  }
}
