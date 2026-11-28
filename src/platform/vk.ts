// VK Games / VK Mini Apps via VK Bridge. The same build also runs inside Odnoklassniki when the
// app is published there from the VK Mini Apps dashboard (vk_client=ok).
import bridge from '@vkontakte/vk-bridge';
import { PLATFORM_CONFIG, type Platform, type PlatformUser } from './types';

type AnyBridge = { send: (method: string, params?: Record<string, unknown>) => Promise<any>; subscribe: (cb: (e: any) => void) => void };
const vk = bridge as unknown as AnyBridge;

export class VkPlatform implements Platform {
  readonly name = 'vk' as const;
  client: 'vk' | 'ok' | 'web' = 'vk';
  readonly supports = { leaderboard: true, invite: true, favorites: true, group: PLATFORM_CONFIG.vkGroupId > 0, share: true, ads: true };
  private params: Record<string, string> = {};
  private visibilityCbs: ((v: boolean) => void)[] = [];
  private lastInterstitial = 0;

  constructor(urlParams: URLSearchParams) {
    urlParams.forEach((v, k) => (this.params[k] = v));
    if (this.params.vk_client === 'ok' || (this.params.vk_platform ?? '').endsWith('_ok')) this.client = 'ok';
    if (this.client === 'ok') {
      // leaderboard/favorites are VK-only dialogs
      this.supports.leaderboard = false;
      this.supports.favorites = false;
    }
  }

  async init() {
    vk.subscribe((e: any) => {
      const type = e?.detail?.type;
      if (type === 'VKWebAppViewHide') this.visibilityCbs.forEach((c) => c(false));
      if (type === 'VKWebAppViewRestore') this.visibilityCbs.forEach((c) => c(true));
    });
    await vk.send('VKWebAppInit').catch(() => undefined);
    try {
      const lp = await vk.send('VKWebAppGetLaunchParams');
      if (lp && typeof lp === 'object') for (const [k, v] of Object.entries(lp)) this.params[k] = String(v);
      if (this.params.vk_client === 'ok') this.client = 'ok';
    } catch {
      /* launch params from the URL are enough */
    }
    // preload ads so they show without delay later
    vk.send('VKWebAppCheckNativeAds', { ad_format: 'reward' }).catch(() => undefined);
    vk.send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }).catch(() => undefined);
  }

  async user(): Promise<PlatformUser | null> {
    try {
      const u = await vk.send('VKWebAppGetUserInfo');
      return { id: String(u.id), name: u.first_name ?? 'Командир', photo: u.photo_100 };
    } catch {
      return this.params.vk_user_id ? { id: this.params.vk_user_id, name: 'Командир' } : null;
    }
  }

  async load(key: string): Promise<string | null> {
    try {
      const r = await vk.send('VKWebAppStorageGet', { keys: [key] });
      const v = r?.keys?.[0]?.value;
      return v ? String(v) : null;
    } catch {
      return null;
    }
  }

  async save(key: string, value: string) {
    try {
      await vk.send('VKWebAppStorageSet', { key, value });
    } catch {
      /* flood control: the next save will retry */
    }
  }

  async showInterstitial(): Promise<boolean> {
    if (Date.now() - this.lastInterstitial < 90_000) return false;
    try {
      const r = await vk.send('VKWebAppShowNativeAds', { ad_format: 'interstitial' });
      if (r?.result) this.lastInterstitial = Date.now();
      return !!r?.result;
    } catch {
      return false;
    } finally {
      vk.send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }).catch(() => undefined);
    }
  }

  async showRewarded(): Promise<boolean> {
    try {
      const r = await vk.send('VKWebAppShowNativeAds', { ad_format: 'reward', use_waterfall: true });
      return !!r?.result;
    } catch {
      return false;
    } finally {
      vk.send('VKWebAppCheckNativeAds', { ad_format: 'reward' }).catch(() => undefined);
    }
  }

  async invite() {
    try {
      const r = await vk.send('VKWebAppShowInviteBox', { message: 'Помоги моему отряду штурмовать мост!' } as Record<string, unknown>);
      return r?.success !== false;
    } catch {
      return false;
    }
  }

  async share(_text: string) {
    try {
      await vk.send('VKWebAppShare', {});
      return true;
    } catch {
      return false;
    }
  }

  async leaderboard(level: number) {
    try {
      await vk.send('VKWebAppShowLeaderBoardBox', { user_result: level });
      return true;
    } catch {
      return false;
    }
  }

  async joinGroup() {
    if (!PLATFORM_CONFIG.vkGroupId) return false;
    try {
      const r = await vk.send('VKWebAppJoinGroup', { group_id: PLATFORM_CONFIG.vkGroupId });
      return !!r?.result;
    } catch {
      return false;
    }
  }

  async addToFavorites() {
    try {
      const r = await vk.send('VKWebAppAddToFavorites');
      return !!r?.result;
    } catch {
      return false;
    }
  }

  vibrate(kind: 'light' | 'medium' | 'heavy') {
    vk.send('VKWebAppTapticImpactOccurred', { style: kind }).catch(() => undefined);
  }

  language(): 'ru' | 'en' {
    const l = this.params.vk_language ?? 'ru';
    return l.startsWith('ru') || l === 'uk' || l === 'be' || l === 'kz' ? 'ru' : 'en';
  }

  onVisibility(cb: (visible: boolean) => void) {
    this.visibilityCbs.push(cb);
  }
}
