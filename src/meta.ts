// Persistent progression: barracks (merge), upgrades, daily rewards, offline income, social bonuses.
// Saved as one compact JSON value (VK storage keeps up to 4096 chars per key).
import {
  BARRACKS_SLOTS, DAILY_REWARDS, MAX_TIER, UPGRADES, UPGRADE_KEYS, idleIncomePerMin, recruitPrice, shopTier, upgradeCost,
  type UpgradeKey,
} from './sim/config';
import type { Loadout } from './sim/world';
import type { Platform } from './platform';

export interface SaveData {
  v: number;
  level: number;
  coins: number;
  keys: number;
  barracks: number[];
  buys: number;
  buysTier: number;
  maxTier: number;
  upg: Record<UpgradeKey, number>;
  daily: { day: number; last: string };
  settings: { sound: boolean; music: boolean; vibro: boolean; lang: 'auto' | 'ru' | 'en'; quality: 'auto' | 'low' | 'medium' | 'high' };
  stats: { kills: number; best: number; bosses: number; runs: number; wins: number };
  lastSeen: number;
  tut: number;
  social: { group: number; fav: number; invites: number; shares: number };
}

const KEY = 'save_v1';

function defaults(): SaveData {
  const barracks = new Array(BARRACKS_SLOTS).fill(0);
  barracks[0] = 1;
  barracks[1] = 1;
  return {
    v: 1,
    level: 1,
    coins: 0,
    keys: 0,
    barracks,
    buys: 0,
    buysTier: 1,
    maxTier: 1,
    upg: { fire: 0, rate: 0, start: 0, income: 0 },
    daily: { day: 0, last: '' },
    settings: { sound: true, music: true, vibro: true, lang: 'auto', quality: 'auto' },
    stats: { kills: 0, best: 0, bosses: 0, runs: 0, wins: 0 },
    lastSeen: Date.now(),
    tut: 0,
    social: { group: 0, fav: 0, invites: 0, shares: 0 },
  };
}

export const TUT = { move: 1, gate: 2, bad: 4, crate: 8, pads: 16, horde: 32, boss: 64, merge: 128 } as const;

export function today(d = new Date()): string {
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

export class Meta {
  data: SaveData = defaults();
  private saveTimer: number | null = null;
  private lastSave = 0;
  constructor(private platform: Platform) {}

  async load() {
    const raw = await this.platform.load(KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<SaveData>;
        const d = defaults();
        this.data = {
          ...d,
          ...parsed,
          upg: { ...d.upg, ...(parsed.upg ?? {}) },
          daily: { ...d.daily, ...(parsed.daily ?? {}) },
          settings: { ...d.settings, ...(parsed.settings ?? {}) },
          stats: { ...d.stats, ...(parsed.stats ?? {}) },
          social: { ...d.social, ...(parsed.social ?? {}) },
        };
        const b = this.data.barracks;
        while (b.length < BARRACKS_SLOTS) b.push(0);
        b.length = BARRACKS_SLOTS;
      } catch {
        this.data = defaults();
      }
    }
  }

  /** Throttled save (VK Bridge has flood control). */
  save(immediate = false) {
    this.data.lastSeen = Date.now();
    const doSave = () => {
      this.saveTimer = null;
      this.lastSave = Date.now();
      this.platform.save(KEY, JSON.stringify(this.data));
    };
    if (immediate || Date.now() - this.lastSave > 4000) {
      if (this.saveTimer !== null) clearTimeout(this.saveTimer);
      doSave();
    } else if (this.saveTimer === null) {
      this.saveTimer = window.setTimeout(doSave, 4000);
    }
  }

  // ---------------------------------------------------------------- barracks
  squadTier(): number {
    return Math.max(1, ...this.data.barracks);
  }
  unitCount(): number {
    return this.data.barracks.filter((x) => x > 0).length;
  }
  startSoldiers(): number {
    return Math.max(1, this.unitCount() + this.data.upg.start * UPGRADES.start.effect);
  }
  shopTier(): number {
    return shopTier(this.data.maxTier);
  }
  recruitCost(): number {
    const t = this.shopTier();
    if (this.data.buysTier !== t) return recruitPrice(t, 0);
    return recruitPrice(t, this.data.buys);
  }
  freeSlot(): number {
    return this.data.barracks.findIndex((x) => x === 0);
  }
  buyRecruit(): number {
    const slot = this.freeSlot();
    const cost = this.recruitCost();
    if (slot < 0 || this.data.coins < cost) return -1;
    const t = this.shopTier();
    if (this.data.buysTier !== t) {
      this.data.buysTier = t;
      this.data.buys = 0;
    }
    this.data.coins -= cost;
    this.data.buys++;
    this.data.barracks[slot] = t;
    this.save();
    return slot;
  }
  /** Gift a unit (daily reward / chests). Returns the slot or -1 if full (converted to coins). */
  giftUnit(tier: number): number {
    const slot = this.freeSlot();
    if (slot < 0) {
      this.data.coins += recruitPrice(tier, 0);
      return -1;
    }
    this.data.barracks[slot] = Math.min(MAX_TIER, tier);
    return slot;
  }
  /** Drop slot a onto slot b: merge equal tiers, otherwise swap. Returns the new tier when a merge happened. */
  drop(a: number, b: number): { merged: boolean; tier: number; newMax: boolean } {
    const B = this.data.barracks;
    if (a === b || B[a] === 0) return { merged: false, tier: 0, newMax: false };
    if (B[a] === B[b] && B[a] < MAX_TIER) {
      const tier = B[a] + 1;
      B[b] = tier;
      B[a] = 0;
      const newMax = tier > this.data.maxTier;
      if (newMax) this.data.maxTier = tier;
      this.save();
      return { merged: true, tier, newMax };
    }
    [B[a], B[b]] = [B[b], B[a]];
    this.save();
    return { merged: false, tier: 0, newMax: false };
  }
  incomePerMin(): number {
    return idleIncomePerMin(this.data.barracks) * this.incomeMult();
  }

  // ---------------------------------------------------------------- upgrades
  incomeMult(): number {
    return 1 + this.data.upg.income * UPGRADES.income.effect;
  }
  upgradeCost(k: UpgradeKey): number {
    return upgradeCost(k, this.data.upg[k]);
  }
  canUpgrade(k: UpgradeKey): boolean {
    return this.data.upg[k] < UPGRADES[k].max && this.data.coins >= this.upgradeCost(k);
  }
  upgrade(k: UpgradeKey): boolean {
    if (!this.canUpgrade(k)) return false;
    this.data.coins -= this.upgradeCost(k);
    this.data.upg[k]++;
    this.save();
    return true;
  }
  get upgradeKeys() {
    return UPGRADE_KEYS;
  }

  loadout(maxVisible: number): Loadout {
    const u = this.data.upg;
    return {
      tier: this.squadTier(),
      soldiers: this.startSoldiers(),
      dmgMult: 1 + u.fire * UPGRADES.fire.effect,
      rateMult: 1 + u.rate * UPGRADES.rate.effect,
      maxVisible,
    };
  }

  // ---------------------------------------------------------------- daily & offline
  dailyAvailable(): boolean {
    return this.data.daily.last !== today();
  }
  /** index of the day that will be claimed now (0..6) */
  dailyIndex(): number {
    const d = this.data.daily;
    if (!d.last) return 0;
    const y = new Date();
    y.setDate(y.getDate() - 1);
    if (d.last === today(y)) return d.day % DAILY_REWARDS.length;
    if (d.last === today()) return (d.day + DAILY_REWARDS.length - 1) % DAILY_REWARDS.length;
    return 0; // streak lost
  }
  claimDaily(mult = 1): { kind: string; amount: number } | null {
    if (!this.dailyAvailable()) return null;
    const idx = this.dailyIndex();
    const r = DAILY_REWARDS[idx];
    const scale = 1 + (this.data.level - 1) * 0.06;
    let amount = r.amount;
    if (r.kind === 'coins') {
      amount = Math.round(r.amount * scale * mult);
      this.data.coins += amount;
    } else if (r.kind === 'keys') {
      this.data.keys += r.amount;
    } else {
      for (let i = 0; i < r.amount; i++) this.giftUnit(Math.max(1, this.shopTier() + (idx >= 5 ? 1 : 0)));
    }
    this.data.daily = { day: idx + 1, last: today() };
    this.save(true);
    return { kind: r.kind, amount };
  }
  offlineEarnings(): number {
    const mins = Math.min(180, (Date.now() - this.data.lastSeen) / 60000);
    if (mins < 3) return 0;
    return Math.floor(mins * this.incomePerMin());
  }

  // ---------------------------------------------------------------- runs
  finishRun(won: boolean, coins: number, keys: number, kills: number, peak: number) {
    const s = this.data.stats;
    s.runs++;
    s.kills += kills;
    s.best = Math.max(s.best, peak);
    this.data.coins += Math.round(coins);
    this.data.keys = Math.min(9, this.data.keys + keys);
    if (won) {
      s.wins++;
      if (this.data.level % 5 === 0) s.bosses++;
      this.data.level++;
    }
    this.save(true);
  }
}
