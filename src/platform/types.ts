export type PlatformName = 'vk' | 'ok' | 'local';

export interface PlatformUser {
  id: string;
  name: string;
  photo?: string;
}

/** Everything the game needs from VK / OK / a plain browser. */
export interface Platform {
  readonly name: PlatformName;
  /** where the game runs: 'vk' or 'ok' (VK Mini App inside OK reports 'ok') or 'web' */
  readonly client: 'vk' | 'ok' | 'web';
  readonly supports: { leaderboard: boolean; invite: boolean; favorites: boolean; group: boolean; share: boolean; ads: boolean };
  init(): Promise<void>;
  user(): Promise<PlatformUser | null>;
  load(key: string): Promise<string | null>;
  save(key: string, value: string): Promise<void>;
  showInterstitial(): Promise<boolean>;
  /** resolves true only when the reward must be granted (ad watched till the end) */
  showRewarded(): Promise<boolean>;
  invite(): Promise<boolean>;
  share(text: string): Promise<boolean>;
  leaderboard(level: number): Promise<boolean>;
  joinGroup(): Promise<boolean>;
  addToFavorites(): Promise<boolean>;
  vibrate(kind: 'light' | 'medium' | 'heavy'): void;
  language(): 'ru' | 'en';
  onVisibility(cb: (visible: boolean) => void): void;
}

export interface PlatformConfig {
  /** VK community id for the "join group" bonus (0 = hide the button) */
  vkGroupId: number;
  /** OK group id for the same bonus on native OK (0 = hide) */
  okGroupId: string;
  /** link shown in Settings → Support (moderation requirement) */
  supportUrl: string;
}

export const PLATFORM_CONFIG: PlatformConfig = {
  vkGroupId: 0,
  okGroupId: '',
  supportUrl: 'https://vk.com/support',
};
