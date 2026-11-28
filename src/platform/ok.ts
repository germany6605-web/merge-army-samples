// Native Odnoklassniki games platform (FAPI). Used only when the game is uploaded to OK directly
// (not through VK Mini Apps). FAPI is loaded on demand from api.ok.ru.
import { PLATFORM_CONFIG, type Platform, type PlatformUser } from './types';

declare global {
  interface Window {
    FAPI?: any;
    API_callback?: (method: string, result: string, data: unknown) => void;
  }
}

export class OkPlatform implements Platform {
  readonly name = 'ok' as const;
  readonly client = 'ok' as const;
  readonly supports = { leaderboard: false, invite: true, favorites: false, group: !!PLATFORM_CONFIG.okGroupId, share: true, ads: true };
  private params: Record<string, string> = {};
  private pending = new Map<string, (result: string, data: unknown) => void>();
  private ready = false;

  constructor(urlParams: URLSearchParams) {
    urlParams.forEach((v, k) => (this.params[k] = v));
  }

  private loadScript(src: string) {
    return new Promise<void>((res, rej) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => res();
      s.onerror = () => rej(new Error('fapi load failed'));
      document.head.appendChild(s);
    });
  }

  async init() {
    window.API_callback = (method, result, data) => {
      const cb = this.pending.get(method);
      if (cb) {
        this.pending.delete(method);
        cb(result, data);
      }
    };
    try {
      await this.loadScript('https://api.ok.ru/js/fapi5.js');
      const rp = window.FAPI.Util.getRequestParameters();
      await new Promise<void>((res) => window.FAPI.init(rp.api_server, rp.apiconnection, () => res(), () => res()));
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  private ui<T = unknown>(method: string, call: () => void, timeout = 60_000): Promise<{ result: string; data: T }> {
    return new Promise((res) => {
      const t = setTimeout(() => {
        this.pending.delete(method);
        res({ result: 'timeout', data: null as T });
      }, timeout);
      this.pending.set(method, (result, data) => {
        clearTimeout(t);
        res({ result, data: data as T });
      });
      try {
        call();
      } catch {
        clearTimeout(t);
        this.pending.delete(method);
        res({ result: 'error', data: null as T });
      }
    });
  }

  private rest<T = any>(params: Record<string, unknown>): Promise<T | null> {
    return new Promise((res) => {
      if (!this.ready) return res(null);
      try {
        window.FAPI.Client.call(params, (status: string, data: T) => res(status === 'ok' ? data : null));
      } catch {
        res(null);
      }
    });
  }

  async user(): Promise<PlatformUser | null> {
    const d = await this.rest<any>({ method: 'users.getCurrentUser', fields: 'first_name,pic128x128' });
    if (!d) return this.params.logged_user_id ? { id: this.params.logged_user_id, name: 'Командир' } : null;
    return { id: String(d.uid), name: d.first_name ?? 'Командир', photo: d.pic128x128 };
  }

  async load(key: string) {
    const d = await this.rest<any>({ method: 'storage.get', keys: key, scope: 'CUSTOM' });
    const v = d?.data?.[key];
    if (typeof v === 'string') return v;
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
    await this.rest({ method: 'storage.set', key, value });
  }

  async showInterstitial() {
    if (!this.ready) return false;
    const r = await this.ui('showAd', () => window.FAPI.UI.showAd(), 30_000);
    return r.result === 'ok';
  }

  async showRewarded() {
    if (!this.ready) return false;
    const loaded = await this.ui('loadAd', () => window.FAPI.UI.loadAd(), 15_000);
    if (loaded.result !== 'ok') return false;
    const shown = await this.ui('showLoadedAd', () => window.FAPI.UI.showLoadedAd(), 120_000);
    return shown.result === 'ok';
  }

  async invite() {
    if (!this.ready) return false;
    const r = await this.ui('showInvite', () => window.FAPI.UI.showInvite('Помоги моему отряду штурмовать мост!'));
    return r.result === 'ok';
  }

  async share(text: string) {
    if (!this.ready) return false;
    const r = await this.ui('postMediatopic', () => window.FAPI.UI.postMediatopic({ media: [{ type: 'text', text }] }, false));
    return r.result === 'ok';
  }

  async leaderboard() {
    return false;
  }

  async joinGroup() {
    if (!this.ready || !PLATFORM_CONFIG.okGroupId) return false;
    const r = await this.ui('joinGroup', () => window.FAPI.UI.joinGroup(PLATFORM_CONFIG.okGroupId));
    return r.result === 'ok';
  }

  async addToFavorites() {
    return false;
  }

  vibrate(kind: 'light' | 'medium' | 'heavy') {
    navigator.vibrate?.(kind === 'heavy' ? 40 : kind === 'medium' ? 20 : 10);
  }

  language(): 'ru' | 'en' {
    return 'ru';
  }

  onVisibility(cb: (visible: boolean) => void) {
    document.addEventListener('visibilitychange', () => cb(!document.hidden));
  }
}
