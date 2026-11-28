// Picks the platform from launch parameters:
//  - vk_app_id / vk_platform in the URL → VK Bridge (VK, and OK via VK Mini Apps publishing)
//  - api_server + apiconnection         → native OK FAPI
//  - otherwise                          → local browser
import { LocalPlatform } from './local';
import { OkPlatform } from './ok';
import type { Platform } from './types';
import { VkPlatform } from './vk';

export function createPlatform(): Platform {
  const q = new URLSearchParams(location.search);
  const forced = q.get('platform');
  if (forced === 'local') return new LocalPlatform();
  if (q.has('vk_app_id') || q.has('vk_platform') || forced === 'vk') return new VkPlatform(q);
  if ((q.has('api_server') && q.has('apiconnection')) || forced === 'ok') return new OkPlatform(q);
  return new LocalPlatform();
}

export type { Platform } from './types';
export { PLATFORM_CONFIG } from './types';
