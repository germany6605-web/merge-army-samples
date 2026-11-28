// Procedural, seeded level generator. The same level number always yields the same layout.
// The designer-side "reference squad" follows a target curve (start → peak) so the numbers on
// gates, crates, hordes and the boss stay meaningful and never explode exponentially.
import {
  BIG_BOSS_ORDER, BOSSES, BULLET_RANGE, ENEMIES, ROAD_HALF, GATE_GAP, SQUAD_SPEED,
  biomeForLevel, isBossLevel, refSoldierDps, squadFirepower,
  type BossKind, type EnemyKind, type RewardKind,
} from './config';
import { Rng, hashSeed } from './rng';

export type GateOp = 'add' | 'mul' | 'div';

export interface GateSpec {
  pair: number;
  z: number;
  x0: number;
  x1: number;
  op: GateOp;
  value: number;
  stepCost: number; // damage needed for +1 (0 = the number cannot be changed by shooting)
}
export interface PadSpec { z: number; x: number; value: number }
export interface CrateSpec { z: number; x: number; w: number; hp: number; reward: RewardKind; amount: number }
export interface BarrierSpec { z: number; x: number; w: number; hp: number }
export interface EnemySpawn { kind: EnemyKind; x: number; z: number; hp: number }
export interface BossSpec { kind: BossKind; hp: number }

export interface LevelSpec {
  level: number;
  seed: number;
  biome: number;
  length: number; // the squad runs from z=0 to z=-length, then the boss fight starts
  boss: BossSpec;
  gates: GateSpec[];
  pads: PadSpec[];
  crates: CrateSpec[];
  barriers: BarrierSpec[];
  enemies: EnemySpawn[];
  refDps: number;
  hpPerSoldier: number;
  expected: number[];
  minionEvery: number;
  start: number;
  peak: number;
}

type Chunk = 'gates' | 'gatesBarrier' | 'pads' | 'crate' | 'crateLvl' | 'crateAlly' | 'horde' | 'hordeBig' | 'padsCrate';

export const startReference = (level: number) => Math.min(24, 2 + Math.floor((level - 1) / 2.5));
export const peakTarget = (level: number) => Math.round(26 + 6.5 * level + 0.03 * level * level);
const MAX_HORDE = 420;

/** Features unlock gradually — that is also the onboarding pacing. */
function unlocked(level: number) {
  return {
    brute: level >= 3,
    shield: level >= 4,
    bomber: level >= 7,
    barrier: level >= 3,
    mech: level >= 2,
    drone: level >= 4,
    lvlCrate: level >= 3,
    keys: level >= 2,
    airstrike: level >= 6,
    shieldBuff: level >= 6,
    div: level >= 4,
    mul: level >= 2,
  };
}

function chunkPlan(level: number, rng: Rng): Chunk[] {
  if (level === 1) return ['gates', 'pads', 'gates', 'crate', 'horde', 'gates', 'crate', 'hordeBig'];
  if (level === 2) return ['gates', 'crateAlly', 'horde', 'pads', 'gates', 'crate', 'horde', 'gates', 'hordeBig'];
  if (level === 3) return ['gates', 'gatesBarrier', 'crateLvl', 'horde', 'padsCrate', 'gates', 'horde', 'gates', 'hordeBig'];
  const plan: Chunk[] = ['gates'];
  const blocks = 3 + Math.min(2, Math.floor(level / 10)) + (isBossLevel(level) ? 1 : 0);
  for (let b = 0; b < blocks; b++) {
    if (b > 0) plan.push(rng.chance(0.35) ? 'gatesBarrier' : 'gates');
    const r = rng.next();
    if (r < 0.28) plan.push('pads');
    else if (r < 0.52) plan.push('padsCrate');
    else if (r < 0.74) plan.push('crate');
    else plan.push(rng.chance(0.5) ? 'crateAlly' : 'crateLvl');
    if (rng.chance(0.45)) plan.push('gates');
    plan.push(b === blocks - 1 ? 'hordeBig' : 'horde');
  }
  if (!plan.includes('crateLvl') && level % 2 === 0) plan.splice(2, 0, 'crateLvl');
  return plan;
}

export function generateLevel(level: number): LevelSpec {
  const seed = hashSeed(level, 0x5eed);
  const rng = new Rng(seed);
  const feat = unlocked(level);
  const refDps = refSoldierDps(level);
  const hpMul = refDps / 2;
  const s0 = startReference(level);
  const P = peakTarget(level);
  const spec: LevelSpec = {
    level, seed, biome: biomeForLevel(level), length: 0,
    boss: { kind: 'heavy', hp: 100 },
    gates: [], pads: [], crates: [], barriers: [], enemies: [],
    refDps, hpPerSoldier: refDps * 1.25, expected: [], minionEvery: 0, start: s0, peak: P,
  };

  const plan = chunkPlan(level, rng);
  const gateTotal = plan.filter((c) => c === 'gates' || c === 'gatesBarrier').length;
  let gateIndex = 0;
  let s = s0; // reference squad size
  let mult = 1; // reference damage multiplier from in-level buffs
  let z = -24;
  let pairId = 0;
  const dpsTotal = () => refDps * mult * squadFirepower(s);
  // share of the squad's bullets that can hit an obstacle of width w (formation is wider than it)
  const hitShare = (w: number) => {
    const rMax = 0.451 * Math.sqrt(Math.min(s, 200)) + 0.25;
    return Math.min(1, (w + 0.5) / (2 * Math.min(ROAD_HALF - 0.8, rMax)));
  };

  const addGatePair = (zz: number, withBarrier: boolean) => {
    gateIndex++;
    const f = gateIndex / gateTotal;
    const target = Math.max(s + 2, s0 + (P - s0) * Math.pow(f, 0.85));
    const ratio = target / s;
    const goodLeft = rng.chance(0.5);
    type G = { op: GateOp; value: number };
    let good: G;
    // "+k" gates self-balance (a player who is ahead gains relatively less), so multipliers are
    // only used early in a level while the squad is small.
    if (feat.mul && s >= 3 && s <= 26 && ratio >= 1.8 && rng.chance(0.55)) good = { op: 'mul', value: ratio >= 2.7 && s < 14 ? 3 : 2 };
    else good = { op: 'add', value: Math.max(2, Math.round(target - s + rng.range(-1, 2))) };
    const apply = (g: G) => (g.op === 'add' ? s + g.value : g.op === 'mul' ? s * g.value : Math.floor(s / g.value));
    let other: G;
    const style = level <= 3 ? 'bad' : rng.pick(['bad', 'bad', 'close'] as const);
    if (style === 'close') {
      // both gates are positive: the player has to do the math (and can shoot the "+" one up)
      const res = apply(good) * rng.range(0.72, 0.92);
      if (good.op === 'mul') other = { op: 'add', value: Math.max(2, Math.round(res - s)) };
      else other = feat.mul && s >= 3 && s <= 30 && res / s >= 1.5 ? { op: 'mul', value: 2 } : { op: 'add', value: Math.max(1, Math.round((res - s) * 0.7)) };
      if (apply(other) > apply(good)) [good, other] = [other, good];
    } else if (feat.div && s >= 6 && rng.chance(0.3)) {
      other = { op: 'div', value: 2 };
    } else {
      other = { op: 'add', value: -Math.max(1, Math.round(s * rng.range(0.25, 0.55))) };
    }
    // ~3 s of half the reference squad's fire gives roughly +40% of the gate value (min +3);
    // every further step costs 15% more (see World.hitGate), so big squads cannot snowball.
    const stepCost = (g: G) => (g.op === 'add' ? (dpsTotal() * 1.5) / Math.max(3, 0.4 * Math.abs(g.value)) : 0);
    const mk = (g: G, left: boolean): GateSpec => ({
      pair: pairId, z: zz,
      x0: left ? -ROAD_HALF : GATE_GAP, x1: left ? -GATE_GAP : ROAD_HALF,
      op: g.op, value: g.value, stepCost: stepCost(g),
    });
    spec.gates.push(mk(good, goodLeft), mk(other, !goodLeft));
    pairId++;
    let best = Math.max(apply(good), apply(other));
    if (withBarrier && feat.barrier) {
      // the better gate is protected by a striped barrier: shoot it down or pay with soldiers
      const hp = Math.round(dpsTotal() * hitShare(ROAD_HALF - 0.6) * rng.range(1.1, 1.7));
      spec.barriers.push({ z: zz + 7, x: goodLeft ? -ROAD_HALF / 2 : ROAD_HALF / 2, w: ROAD_HALF - 0.6, hp });
      best -= Math.ceil(hp / spec.hpPerSoldier) * 0.15;
    }
    s = Math.max(1, best * 0.95);
  };

  const rewardPick = (): RewardKind => {
    const pool: [RewardKind, number][] = [['men', 4], ['atk', 2], ['rate', 2], ['coins', 1.4]];
    if (feat.keys) pool.push(['key', 1.2]);
    if (feat.shieldBuff) pool.push(['shield', 1]);
    if (feat.airstrike) pool.push(['airstrike', 1]);
    let tot = 0;
    for (const [, w] of pool) tot += w;
    let r = rng.next() * tot;
    for (const [k, w] of pool) {
      r -= w;
      if (r <= 0) return k;
    }
    return 'men';
  };

  const addCrate = (zz: number, x: number, reward: RewardKind) => {
    const hp = Math.max(6, Math.round(dpsTotal() * hitShare(1.9) * rng.range(1.1, 1.8)));
    let amount = 1;
    if (reward === 'men') amount = Math.max(3, Math.round(s * rng.range(0.2, 0.35)));
    else if (reward === 'coins') amount = Math.round(20 + level * 6);
    else if (reward === 'atk') amount = 50;
    else if (reward === 'rate') amount = 40;
    spec.crates.push({ z: zz, x, w: 1.9, hp, reward, amount });
    // expected value for the reference squad (assume it is collected ~70% of the time)
    if (reward === 'men') s += amount * 0.7;
    else if (reward === 'lvl') mult *= 1 + 0.48 * 0.7;
    else if (reward === 'atk') mult *= 1 + 0.5 * 0.7;
    else if (reward === 'rate') mult *= 1 + 0.4 * 0.7;
    else if (reward === 'mech' || reward === 'drone') mult *= 1.2;
  };

  const addPads = (zz: number, side: number, count: number) => {
    const value = level < 12 ? 1 : level < 30 ? 2 : 3;
    for (let i = 0; i < count; i++) spec.pads.push({ z: zz - i * 1.25, x: side * (ROAD_HALF - 0.95), value });
    s += count * value * 0.75;
    return count * 1.25;
  };

  const addHorde = (zz: number, big: boolean): number => {
    const share: Record<EnemyKind, number> = { grunt: 1, brute: 0, shield: 0, bomber: 0 };
    if (feat.brute) share.brute = Math.min(0.15, 0.05 + level * 0.004);
    if (feat.shield) share.shield = Math.min(0.16, 0.05 + level * 0.004);
    if (feat.bomber) share.bomber = Math.min(0.09, 0.03 + level * 0.002);
    share.grunt = 1 - share.brute - share.shield - share.bomber;
    let avgHp = 0;
    let avgKills = 0;
    for (const k of Object.keys(share) as EnemyKind[]) {
      const d = ENEMIES[k];
      avgHp += share[k] * (d.hp + d.shield) * hpMul;
      avgKills += share[k] * d.kills;
    }
    const cols = 9;
    const rowGap = 1.05;
    const lossFrac = (big ? 0.34 : 0.24) + 0.1 * Math.min(1, level / 40);
    let rows = 4;
    let n = 0;
    for (let it = 0; it < 3; it++) {
      const t = (BULLET_RANGE * 0.75 + Math.min(rows, MAX_HORDE / cols) * rowGap) / (SQUAD_SPEED + 2.8);
      const kill = (dpsTotal() * t * 0.9) / avgHp;
      n = Math.round(kill + (s * lossFrac) / avgKills);
      rows = Math.max(2, Math.ceil(n / cols));
    }
    // onboarding: the first levels are deliberately forgiving
    const ramp = level <= 1 ? 0.5 : level <= 2 ? 0.6 : level <= 3 ? 0.7 : level <= 5 ? 0.8 : level <= 9 ? 0.9 : 1;
    n = Math.max(level === 1 ? 6 : 8, Math.round(n * ramp));
    // very large hordes: keep the count playable and make each robot tougher instead
    const hpScale = n > MAX_HORDE ? n / MAX_HORDE : 1;
    n = Math.min(MAX_HORDE, n);
    rows = Math.max(2, Math.ceil(n / cols));
    const kinds: EnemyKind[] = [];
    for (const k of ['shield', 'brute', 'bomber'] as EnemyKind[]) {
      const c = Math.round(n * share[k]);
      for (let i = 0; i < c; i++) kinds.push(k);
    }
    while (kinds.length < n) kinds.push('grunt');
    kinds.length = n;
    for (let k = kinds.length - 1; k > 0; k--) {
      const j = Math.floor(rng.next() * (k + 1));
      const tmp = kinds[k];
      kinds[k] = kinds[j];
      kinds[j] = tmp;
    }
    const ordered: EnemyKind[] = [...kinds.filter((k) => k === 'shield'), ...kinds.filter((k) => k !== 'shield')];
    const width = ROAD_HALF * 2 - 1.2;
    let i = 0;
    for (let r = 0; r < rows && i < n; r++) {
      const inRow = Math.min(cols, n - i);
      for (let c = 0; c < inRow; c++, i++) {
        const x = -width / 2 + (width * (c + 0.5)) / inRow + rng.range(-0.25, 0.25);
        spec.enemies.push({ kind: ordered[i], x, z: zz - r * rowGap + rng.range(-0.3, 0.3), hp: hpScale });
      }
    }
    s = Math.max(2, s * (1 - lossFrac));
    return rows * rowGap;
  };

  for (const c of plan) {
    spec.expected.push(Math.round(s));
    switch (c) {
      case 'gates': addGatePair(z, false); z -= 32; break;
      case 'gatesBarrier': addGatePair(z - 6, true); z -= 38; break;
      case 'pads': { const len = addPads(z, rng.sign(), rng.int(6, 12)); z -= len + 16; break; }
      case 'padsCrate': {
        const side = rng.sign();
        const len = addPads(z, side, rng.int(6, 10));
        addCrate(z - len * 0.5, -side * rng.range(0.8, 2.4), rewardPick());
        z -= len + 18;
        break;
      }
      case 'crate': {
        if (rng.chance(0.45)) {
          addCrate(z, -2.6, rewardPick());
          addCrate(z, 2.6, rewardPick());
        } else addCrate(z, rng.range(-2.8, 2.8), rewardPick());
        z -= 26;
        break;
      }
      case 'crateLvl': addCrate(z, rng.range(-2.5, 2.5), feat.lvlCrate ? 'lvl' : 'atk'); z -= 26; break;
      case 'crateAlly': {
        const ally: RewardKind = feat.drone && rng.chance(0.45) ? 'drone' : feat.mech ? 'mech' : 'atk';
        addCrate(z, rng.range(-2.5, 2.5), ally);
        z -= 26;
        break;
      }
      case 'horde': { const d = addHorde(z, false); z -= d + 30; break; }
      case 'hordeBig': { const d = addHorde(z, true); z -= d + 26; break; }
    }
  }
  const bossKind: BossKind = isBossLevel(level) ? BIG_BOSS_ORDER[(level / 5 - 1) % BIG_BOSS_ORDER.length] : 'heavy';
  const def = BOSSES[bossKind];
  spec.boss = { kind: bossKind, hp: Math.round(dpsTotal() * def.seconds * (level <= 2 ? 0.6 : 1)) };
  spec.minionEvery = isBossLevel(level) ? Math.max(4, 7 - level * 0.05) : 0;
  spec.length = Math.round(-z + 6);
  spec.expected.push(Math.round(s));
  return spec;
}
