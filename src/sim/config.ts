// Game balance & world constants. Everything numeric that a designer may want to tweak lives here.

export const GAME_TITLE = { ru: 'Бравый отряд', en: 'Brave Squad' };
export const GAME_SUBTITLE = { ru: 'Штурм моста', en: 'Bridge Assault' };

// ---------- World geometry (metres; forward is -Z) ----------
export const ROAD_HALF = 5.4; // drivable half-width of the bridge deck
export const GATE_GAP = 0.25; // half-gap between paired gates
export const SQUAD_SPEED = 7.2; // forward run speed
export const STEER_LIMIT = ROAD_HALF - 0.6;
export const BULLET_RANGE = 34;
export const ENEMY_ACTIVATE = 62; // enemies start marching when the squad is this close
export const SOLDIER_SPACING = 0.8;
export const UNIT_SCALE = 1.28; // visual scale of soldiers (formation spacing accounts for it)
export const BOSS_ARENA = 26; // distance boss starts from the squad when the fight begins

// ---------- Soldier tiers (index 1..10 matches public/units/unit_XX.webp) ----------
export type WeaponKind =
  | 'sling' | 'knife' | 'pistol' | 'smg' | 'rifle'
  | 'shotgun' | 'assault' | 'mg' | 'sniper' | 'rpg';

export interface TierDef {
  tier: number;
  ru: string;
  en: string;
  weapon: WeaponKind;
  dps: number; // damage per second of ONE soldier before upgrades
  interval: number; // seconds between shots of an emitting soldier (visual density)
  speed: number; // projectile speed m/s
  pierce: number; // how many enemies a projectile passes through
  splash: number; // splash radius (0 = none)
  pellets: number;
  spread: number; // radians
  color: number; // projectile colour
  size: number; // projectile visual scale
}

export const TIERS: TierDef[] = [
  { tier: 1, ru: 'Новобранец', en: 'Recruit', weapon: 'sling', dps: 2.0, interval: 0.55, speed: 34, pierce: 0, splash: 0, pellets: 1, spread: 0.04, color: 0xffe08a, size: 0.8 },
  { tier: 2, ru: 'Боец с ножом', en: 'Knife Fighter', weapon: 'knife', dps: 2.96, interval: 0.5, speed: 36, pierce: 0, splash: 0, pellets: 1, spread: 0.04, color: 0xdff3ff, size: 0.9 },
  { tier: 3, ru: 'Стрелок', en: 'Gunner', weapon: 'pistol', dps: 4.38, interval: 0.42, speed: 42, pierce: 0, splash: 0, pellets: 1, spread: 0.035, color: 0xffd24a, size: 1.0 },
  { tier: 4, ru: 'Автоматчик', en: 'SMG Trooper', weapon: 'smg', dps: 6.48, interval: 0.17, speed: 44, pierce: 0, splash: 0, pellets: 1, spread: 0.06, color: 0xffb13b, size: 0.85 },
  { tier: 5, ru: 'Штурмовик', en: 'Stormtrooper', weapon: 'rifle', dps: 9.6, interval: 0.34, speed: 48, pierce: 1, splash: 0, pellets: 1, spread: 0.03, color: 0xff9a2e, size: 1.1 },
  { tier: 6, ru: 'Дробовик', en: 'Shotgunner', weapon: 'shotgun', dps: 14.2, interval: 0.7, speed: 40, pierce: 0, splash: 0, pellets: 4, spread: 0.16, color: 0xffc85c, size: 0.9 },
  { tier: 7, ru: 'Спецназ', en: 'Commando', weapon: 'assault', dps: 21.0, interval: 0.2, speed: 52, pierce: 1, splash: 0, pellets: 1, spread: 0.035, color: 0x6fe3ff, size: 1.1 },
  { tier: 8, ru: 'Пулемётчик', en: 'Machine Gunner', weapon: 'mg', dps: 31.1, interval: 0.1, speed: 54, pierce: 1, splash: 0, pellets: 1, spread: 0.06, color: 0x52c8ff, size: 1.0 },
  { tier: 9, ru: 'Снайпер', en: 'Sniper', weapon: 'sniper', dps: 46.0, interval: 0.85, speed: 80, pierce: 5, splash: 0, pellets: 1, spread: 0.01, color: 0x9dff7a, size: 1.6 },
  { tier: 10, ru: 'Гранатомётчик', en: 'Rocketeer', weapon: 'rpg', dps: 68.0, interval: 1.05, speed: 30, pierce: 0, splash: 2.4, pellets: 1, spread: 0.02, color: 0xff6a3d, size: 1.5 },
];
export const MAX_TIER = TIERS.length;
export const tierDef = (t: number): TierDef => TIERS[Math.max(1, Math.min(MAX_TIER, t)) - 1];

// ---------- Enemies: the "Iron Horde" of scrap robots ----------
export type EnemyKind = 'grunt' | 'brute' | 'shield' | 'bomber';
export interface EnemyDef {
  hp: number; // multiplied by levelHp()
  shield: number;
  speed: number;
  radius: number;
  kills: number; // soldiers lost on contact
  scale: number;
  coin: number;
  blast: number;
}
export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  grunt: { hp: 3, shield: 0, speed: 3.0, radius: 0.42, kills: 1, scale: 1.0, coin: 1, blast: 0 },
  brute: { hp: 16, shield: 0, speed: 2.3, radius: 0.8, kills: 3, scale: 1.75, coin: 4, blast: 0 },
  shield: { hp: 7, shield: 22, speed: 2.1, radius: 0.55, kills: 2, scale: 1.25, coin: 3, blast: 0 },
  bomber: { hp: 3, shield: 0, speed: 4.6, radius: 0.45, kills: 6, scale: 0.95, coin: 2, blast: 2.8 },
};

export type BossKind = 'heavy' | 'colossus' | 'crab' | 'titan';
export interface BossDef {
  ru: string;
  en: string;
  speed: number;
  attack: 'slam' | 'artillery' | 'laser';
  period: number;
  scale: number;
  radius: number;
  seconds: number; // designed time-to-kill for a reference squad
}
export const BOSSES: Record<BossKind, BossDef> = {
  heavy: { ru: 'Тяжёлый дроид', en: 'Heavy Droid', speed: 1.6, attack: 'slam', period: 3.4, scale: 2.4, radius: 1.5, seconds: 5.5 },
  colossus: { ru: 'Колосс', en: 'Colossus', speed: 1.35, attack: 'slam', period: 3.0, scale: 4.2, radius: 2.4, seconds: 11 },
  crab: { ru: 'Краб-танк', en: 'Crab Tank', speed: 1.1, attack: 'artillery', period: 2.4, scale: 3.4, radius: 2.6, seconds: 12 },
  titan: { ru: 'Титан', en: 'Titan', speed: 1.2, attack: 'laser', period: 3.6, scale: 4.6, radius: 2.4, seconds: 13 },
};
export const BIG_BOSS_ORDER: BossKind[] = ['colossus', 'crab', 'titan'];

// ---------- Rewards in HP crates ----------
export type RewardKind = 'lvl' | 'atk' | 'rate' | 'men' | 'mech' | 'drone' | 'shield' | 'coins' | 'key' | 'airstrike';

// ---------- Difficulty reference ----------
/** DPS of ONE soldier of a player that is exactly "on curve" at this level. Enemy HP scales with it. */
export function refSoldierDps(level: number): number {
  const l = Math.max(1, level);
  // gentle onboarding for the first levels, then ~7.4%/level (≈ one merge tier every ~5.5 levels)
  const onboarding = l <= 5 ? 0.75 + 0.05 * (l - 1) : 1;
  return TIERS[0].dps * Math.pow(1.074, l - 1) * onboarding;
}
export function levelHp(level: number): number {
  return refSoldierDps(level) / TIERS[0].dps;
}
/** Effective firepower of n soldiers: grows sub-linearly so huge squads do not trivialise everything. */
export function squadFirepower(n: number): number {
  if (n <= 0) return 0;
  if (n <= 12) return n;
  return 12 * Math.pow(n / 12, 0.8);
}
export function isBossLevel(level: number): boolean {
  return level % 5 === 0;
}
export function biomeForLevel(level: number): number {
  return Math.floor((level - 1) / 5) % 5;
}

// ---------- Economy ----------
export const BARRACKS_SLOTS = 12;
export const UPGRADE_KEYS = ['fire', 'rate', 'start', 'income'] as const;
export type UpgradeKey = (typeof UPGRADE_KEYS)[number];
export const UPGRADES: Record<UpgradeKey, { base: number; growth: number; max: number; effect: number }> = {
  fire: { base: 60, growth: 1.26, max: 60, effect: 0.1 }, // +10% damage per level
  rate: { base: 80, growth: 1.3, max: 40, effect: 0.05 }, // +5% fire rate per level
  start: { base: 90, growth: 1.42, max: 25, effect: 1 }, // +1 starting soldier per level
  income: { base: 110, growth: 1.33, max: 40, effect: 0.08 }, // +8% coins per level
};
export function upgradeCost(key: UpgradeKey, lvl: number): number {
  const u = UPGRADES[key];
  return Math.round(u.base * Math.pow(u.growth, lvl));
}
/** Tier sold by the recruit button grows with the best tier ever merged. */
export function shopTier(maxTier: number): number {
  return Math.max(1, Math.min(MAX_TIER - 2, maxTier - 3));
}
export function recruitPrice(tier: number, buysAtTier: number): number {
  return Math.round(40 * Math.pow(2.05, tier - 1) * (1 + 0.06 * buysAtTier));
}
export function idleIncomePerMin(tiers: number[]): number {
  let s = 0;
  for (const t of tiers) if (t > 0) s += 0.8 * Math.pow(1.95, t - 1);
  return s;
}
export function levelReward(level: number): number {
  return Math.round((45 + 10 * level) * Math.pow(1.045, level - 1));
}
export function coinPerKill(level: number): number {
  return 0.35 * Math.pow(1.05, level - 1);
}
export const DAILY_REWARDS: { kind: 'coins' | 'unit' | 'keys'; amount: number }[] = [
  { kind: 'coins', amount: 150 },
  { kind: 'coins', amount: 300 },
  { kind: 'unit', amount: 1 },
  { kind: 'coins', amount: 600 },
  { kind: 'keys', amount: 3 },
  { kind: 'unit', amount: 2 },
  { kind: 'coins', amount: 2000 },
];
