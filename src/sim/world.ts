// Pure gameplay simulation (no rendering). The view layer reads this state every frame
// and consumes `events` for effects, sounds and UI.
import {
  BOSSES, BOSS_ARENA, BULLET_RANGE, ENEMIES, ENEMY_ACTIVATE, MAX_TIER, ROAD_HALF, SOLDIER_SPACING,
  SQUAD_SPEED, STEER_LIMIT, coinPerKill, levelHp, squadFirepower, tierDef,
  type BossKind, type EnemyKind, type RewardKind,
} from './config';
import type { GateOp, LevelSpec } from './level';

export type Phase = 'run' | 'boss' | 'won' | 'lost';

export interface Loadout {
  tier: number;
  soldiers: number;
  dmgMult: number;
  rateMult: number;
  maxVisible: number;
  startDrone?: boolean;
  startMech?: boolean;
  startShield?: number;
}

export type EventType =
  | 'gate' | 'gateHit' | 'pad' | 'hit' | 'kill' | 'soldierDie' | 'crateHit' | 'crateBreak'
  | 'barrierHit' | 'barrierBreak' | 'reward' | 'explosion' | 'bossSpawn' | 'bossTelegraph'
  | 'bossAttack' | 'bossHit' | 'bossDie' | 'spawn' | 'shot' | 'win' | 'lose' | 'shieldHit'
  | 'shieldBreak' | 'allyDie' | 'airstrike' | 'tier' | 'contact' | 'minions' | 'revive';

export interface GameEvent {
  t: EventType;
  x: number;
  z: number;
  y?: number;
  v?: number;
  s?: string;
  id?: number;
}

export class Gate {
  passed = false;
  chosen = false;
  charge = 0;
  steps = 0;
  flash = 0;
  version = 0; // bump when the label must be redrawn
  constructor(
    public id: number, public pair: number, public z: number, public x0: number, public x1: number,
    public op: GateOp, public value: number, public stepCost: number,
  ) {}
  get good(): boolean {
    return this.op === 'mul' || (this.op === 'add' && this.value >= 0);
  }
  get cx(): number {
    return (this.x0 + this.x1) / 2;
  }
  label(): string {
    if (this.op === 'mul') return '×' + this.value;
    if (this.op === 'div') return '÷' + this.value;
    return (this.value >= 0 ? '+' : '−') + Math.abs(this.value);
  }
}

export class Crate {
  alive = true;
  flash = 0;
  maxHp: number;
  constructor(
    public id: number, public z: number, public x: number, public w: number, public hp: number,
    public reward: RewardKind, public amount: number, public barrier: boolean,
  ) {
    this.maxHp = hp;
  }
}

export class Pad {
  taken = false;
  constructor(public id: number, public z: number, public x: number, public value: number) {}
}

export class Enemy {
  alive = true;
  active = false;
  flash = 0;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  speed: number;
  radius: number;
  kills: number;
  phase: number;
  constructor(public id: number, public kind: EnemyKind, public x: number, public z: number, hpMul: number, rnd: number) {
    const d = ENEMIES[kind];
    this.hp = this.maxHp = d.hp * hpMul;
    this.shield = this.maxShield = d.shield * hpMul;
    this.speed = d.speed * (0.9 + rnd * 0.2);
    this.radius = d.radius;
    this.kills = d.kills;
    this.phase = rnd * 10;
  }
}

export type BossState = 'walk' | 'tele' | 'attack' | 'crush' | 'dead';
export class Boss {
  hp: number;
  maxHp: number;
  state: BossState = 'walk';
  stateT = 0;
  atkT = 2.0;
  flash = 0;
  minionT = 0;
  anim = 0;
  constructor(public kind: BossKind, public x: number, public z: number, hp: number) {
    this.hp = this.maxHp = hp;
  }
  get def() {
    return BOSSES[this.kind];
  }
}

export class Ally {
  alive = true;
  fireT = 0;
  hp: number;
  maxHp: number;
  y = 0;
  anim = 0;
  constructor(public id: number, public kind: 'mech' | 'drone', public x: number, public z: number, hp: number) {
    this.hp = this.maxHp = hp;
  }
}

export class Hazard {
  fired = false;
  constructor(
    public kind: 'circle' | 'lane', public x: number, public z: number, public r: number,
    public len: number, public t: number, public total: number,
  ) {}
}

export class Pickup {
  t = 0;
  constructor(public reward: RewardKind, public amount: number, public x: number, public z: number) {}
}

interface Bomb { x: number; z: number; t: number; dmg: number }

const MAXB = 1400;
const MAX_BULLET_RATE = 120; // projectiles per second, fixed so gameplay is identical on every device
const GOLDEN = 2.399963229728653;
const GRID_CELL = 2;
const GRID_COLS = Math.ceil((ROAD_HALF * 2 + 6) / GRID_CELL);
const GRID_ROWS = 52;

export class World {
  readonly spec: LevelSpec;
  readonly load: Loadout;
  readonly hpMul: number;
  phase: Phase = 'run';
  time = 0;
  winT = 0;
  revives = 0;

  // squad
  sx = 0;
  sz = 0;
  targetX = 0;
  n = 0;
  peak = 0;
  tier: number;
  vis = 0;
  readonly maxVis: number;
  px: Float32Array;
  pz: Float32Array;
  py: Float32Array;
  vy: Float32Array;
  fireT: Float32Array;
  anim: Float32Array;
  slotX: Float32Array;
  slotZ: Float32Array;
  frontOrder: Int32Array;
  slotsFor = -1;
  rx = 0.4;
  rz = 0.4;
  buffAtk = 0;
  buffRate = 0;
  shield = 0;
  speed = SQUAD_SPEED;

  // bullets (struct of arrays)
  bx = new Float32Array(MAXB);
  by = new Float32Array(MAXB);
  bz = new Float32Array(MAXB);
  bvx = new Float32Array(MAXB);
  bvz = new Float32Array(MAXB);
  bdmg = new Float32Array(MAXB);
  blife = new Float32Array(MAXB);
  bpierce = new Int16Array(MAXB);
  bsplash = new Float32Array(MAXB);
  bkind = new Uint8Array(MAXB); // 0 soldier, 1 mech, 2 drone rocket, 3 soldier rocket
  btarget = new Int32Array(MAXB);
  bactive = new Uint8Array(MAXB);
  bcolor = new Uint32Array(MAXB);
  bsize = new Float32Array(MAXB);
  private bfree: number[] = [];
  bcount = 0;

  gates: Gate[] = [];
  crates: Crate[] = [];
  pads: Pad[] = [];
  enemies: Enemy[] = [];
  boss: Boss | null = null;
  allies: Ally[] = [];
  hazards: Hazard[] = [];
  pickups: Pickup[] = [];
  bombs: Bomb[] = [];
  events: GameEvent[] = [];

  kills = 0;
  coins = 0;
  keys = 0;
  gatesTaken = 0;
  private allyId = 0;

  // enemy spatial grid
  private gridStart = new Int32Array(GRID_COLS * GRID_ROWS + 1);
  private gridItems = new Int32Array(4096);
  private gridZ0 = 0;
  private activeList: number[] = [];
  private nextEnemyToActivate = 0;
  private enemyOrder: number[] = [];

  constructor(spec: LevelSpec, load: Loadout) {
    this.spec = spec;
    this.load = load;
    this.hpMul = levelHp(spec.level);
    this.tier = Math.max(1, Math.min(MAX_TIER, load.tier));
    this.maxVis = load.maxVisible;
    const m = this.maxVis;
    this.px = new Float32Array(m);
    this.pz = new Float32Array(m);
    this.py = new Float32Array(m);
    this.vy = new Float32Array(m);
    this.fireT = new Float32Array(m);
    this.anim = new Float32Array(m);
    this.slotX = new Float32Array(m);
    this.slotZ = new Float32Array(m);
    this.frontOrder = new Int32Array(m);
    for (let i = MAXB - 1; i >= 0; i--) this.bfree.push(i);

    spec.gates.forEach((g, i) => this.gates.push(new Gate(i, g.pair, g.z, g.x0, g.x1, g.op, g.value, g.stepCost)));
    let cid = 0;
    for (const c of spec.crates) this.crates.push(new Crate(cid++, c.z, c.x, c.w, c.hp, c.reward, c.amount, false));
    for (const b of spec.barriers) this.crates.push(new Crate(cid++, b.z, b.x, b.w, b.hp, 'coins', 0, true));
    spec.pads.forEach((p, i) => this.pads.push(new Pad(i, p.z, p.x, p.value)));
    let seed = spec.seed;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    spec.enemies.forEach((e, i) => this.enemies.push(new Enemy(i, e.kind, e.x, e.z, this.hpMul * e.hp, rnd())));
    this.enemyOrder = this.enemies.map((_, i) => i).sort((a, b) => this.enemies[b].z - this.enemies[a].z);

    this.n = 0;
    this.addSoldiers(Math.max(1, load.soldiers), 0, 0, false);
    this.peak = this.n;
    if (load.startMech) this.spawnAlly('mech');
    if (load.startDrone) this.spawnAlly('drone');
    if (load.startShield) this.shield += load.startShield;
  }

  // ---------------------------------------------------------------- helpers
  emit(t: EventType, x: number, z: number, v?: number, s?: string, y?: number, id?: number) {
    this.events.push({ t, x, z, v, s, y, id });
  }

  get progress(): number {
    return Math.min(1, -this.sz / this.spec.length);
  }

  soldierDps(): number {
    return tierDef(this.tier).dps * this.load.dmgMult * (1 + this.buffAtk);
  }
  rateMult(): number {
    return this.load.rateMult * (1 + this.buffRate);
  }
  squadDps(): number {
    return this.soldierDps() * this.rateMult() * squadFirepower(this.n);
  }

  private computeSlots() {
    const v = this.vis;
    if (this.slotsFor === v) return;
    this.slotsFor = v;
    const c = SOLDIER_SPACING / Math.sqrt(Math.PI);
    const rMax = c * Math.sqrt(Math.max(1, v)) + 0.25;
    const maxHalf = ROAD_HALF - 0.8;
    const ax = rMax > maxHalf ? maxHalf / rMax : 1;
    const az = 1 / ax;
    for (let k = 0; k < v; k++) {
      const r = c * Math.sqrt(k + 0.5);
      const th = k * GOLDEN;
      this.slotX[k] = Math.cos(th) * r * ax;
      this.slotZ[k] = Math.sin(th) * r * az;
    }
    this.rx = Math.max(0.45, rMax * ax);
    this.rz = Math.max(0.45, rMax * az);
    const idx: number[] = [];
    for (let k = 0; k < v; k++) idx.push(k);
    idx.sort((a, b) => this.slotZ[a] - this.slotZ[b] || Math.abs(this.slotX[a]) - Math.abs(this.slotX[b]));
    for (let k = 0; k < v; k++) this.frontOrder[k] = idx[k];
  }

  addSoldiers(k: number, x: number, z: number, hop = true) {
    if (k <= 0) return;
    this.n += k;
    this.peak = Math.max(this.peak, this.n);
    const target = Math.min(this.n, this.maxVis);
    let spawned = 0;
    while (this.vis < target) {
      const i = this.vis++;
      this.px[i] = x + (Math.random() - 0.5) * 1.6;
      this.pz[i] = z + (Math.random() - 0.5) * 1.2;
      this.py[i] = 0;
      this.vy[i] = hop ? 3 + Math.random() * 2.5 : 0;
      this.fireT[i] = Math.random() * 0.5;
      this.anim[i] = Math.random() * 10;
      spawned++;
    }
    if (spawned > 0) this.emit('spawn', x, z, spawned);
  }

  /** Remove k soldiers. `inside` optionally restricts which visible soldiers die (area attacks). */
  killSoldiers(k: number, inside?: (x: number, z: number) => boolean, cause = 'contact') {
    if (k <= 0 || this.n <= 0) return;
    // shield absorbs contact/hazard kills
    if (this.shield > 0 && cause !== 'gate') {
      const a = Math.min(this.shield, k);
      this.shield -= a;
      k -= a;
      this.emit('shieldHit', this.sx, this.sz, a);
      if (this.shield <= 0) this.emit('shieldBreak', this.sx, this.sz);
      if (k <= 0) return;
    }
    k = Math.min(k, this.n);
    this.n -= k;
    const newVis = Math.min(this.n, this.maxVis);
    let remove = this.vis - newVis;
    let effects = Math.min(k, 10);
    // candidate visible soldiers: inside area, else front-most
    const cand: number[] = [];
    this.computeSlots();
    if (inside) {
      for (let i = 0; i < this.vis; i++) if (inside(this.px[i], this.pz[i])) cand.push(i);
    }
    if (cand.length < Math.max(remove, effects)) {
      for (let j = 0; j < this.vis && cand.length < Math.max(remove, effects) + 4; j++) {
        const i = this.frontOrder[j] ?? j;
        if (i < this.vis && !cand.includes(i)) cand.push(i);
      }
    }
    for (let j = 0; j < Math.min(effects, cand.length); j++) {
      const i = cand[j];
      this.emit('soldierDie', this.px[i], this.pz[i], this.tier);
    }
    // swap-remove from highest index down so indices stay valid
    const toRemove = cand.slice(0, remove).sort((a, b) => b - a);
    for (const i of toRemove) {
      const last = this.vis - 1;
      if (i !== last) {
        this.px[i] = this.px[last];
        this.pz[i] = this.pz[last];
        this.py[i] = this.py[last];
        this.vy[i] = this.vy[last];
        this.fireT[i] = this.fireT[last];
        this.anim[i] = this.anim[last];
      }
      this.vis--;
      remove--;
    }
    while (remove > 0 && this.vis > 0) {
      this.vis--;
      remove--;
    }
    if (this.n <= 0 && this.phase !== 'lost') {
      this.phase = 'lost';
      this.emit('lose', this.sx, this.sz);
    }
  }

  private spawnBullet(x: number, y: number, z: number, vx: number, vz: number, dmg: number, life: number,
    pierce: number, splash: number, kind: number, color: number, size: number, target = -1) {
    const i = this.bfree.pop();
    if (i === undefined) return;
    this.bx[i] = x; this.by[i] = y; this.bz[i] = z;
    this.bvx[i] = vx; this.bvz[i] = vz;
    this.bdmg[i] = dmg; this.blife[i] = life;
    this.bpierce[i] = pierce; this.bsplash[i] = splash;
    this.bkind[i] = kind; this.bcolor[i] = color; this.bsize[i] = size;
    this.btarget[i] = target;
    this.bactive[i] = 1;
    this.bcount++;
  }
  private killBullet(i: number) {
    if (!this.bactive[i]) return;
    this.bactive[i] = 0;
    this.bfree.push(i);
    this.bcount--;
  }

  spawnAlly(kind: 'mech' | 'drone') {
    const existing = this.allies.filter((a) => a.alive && a.kind === kind);
    if (kind === 'mech' && existing.length > 0) {
      existing[0].maxHp *= 1.5;
      existing[0].hp = existing[0].maxHp;
      this.emit('reward', existing[0].x, existing[0].z, 0, 'mechUp');
      return;
    }
    if (kind === 'drone' && existing.length >= 2) {
      this.buffAtk += 0.25;
      return;
    }
    const side = this.allies.some((a) => a.alive && a.kind === 'mech') ? -1 : 1;
    const a = new Ally(this.allyId++, kind, this.sx + side * 2.5, this.sz - 1, kind === 'mech' ? 22 : 1);
    a.y = kind === 'drone' ? 4 : 0;
    this.allies.push(a);
    this.emit('spawn', a.x, a.z, 1, kind);
  }

  // ---------------------------------------------------------------- rewards
  applyReward(r: RewardKind, amount: number, x: number, z: number) {
    switch (r) {
      case 'lvl':
        if (this.tier < MAX_TIER) {
          this.tier++;
          this.emit('tier', this.sx, this.sz, this.tier);
        } else {
          this.buffAtk += 0.5;
        }
        break;
      case 'atk': this.buffAtk = Math.min(3, this.buffAtk + amount / 100); break;
      case 'rate': this.buffRate = Math.min(2, this.buffRate + amount / 100); break;
      case 'men': this.addSoldiers(amount, x, z); break;
      case 'mech': this.spawnAlly('mech'); break;
      case 'drone': this.spawnAlly('drone'); break;
      case 'shield': this.shield += 25; break;
      case 'coins': this.coins += amount; break;
      case 'key': this.keys += 1; break;
      case 'airstrike': this.callAirstrike(); break;
    }
    this.emit('reward', this.sx, this.sz, amount, r);
  }

  callAirstrike() {
    const targets: { x: number; z: number }[] = [];
    const cand = this.enemies.filter((e) => e.alive && this.sz - e.z > 6 && this.sz - e.z < 52);
    for (let i = 0; i < 7; i++) {
      if (cand.length) {
        const e = cand[Math.floor(Math.random() * cand.length)];
        targets.push({ x: e.x, z: e.z - 1.5 });
      } else if (this.boss) {
        targets.push({ x: this.boss.x + (Math.random() - 0.5) * 3, z: this.boss.z + (Math.random() - 0.5) * 2 });
      } else {
        targets.push({ x: (Math.random() - 0.5) * ROAD_HALF * 2, z: this.sz - 15 - Math.random() * 25 });
      }
    }
    const dmg = this.squadDps() * 1.3 + 30 * this.hpMul;
    targets.forEach((t, i) => this.bombs.push({ x: t.x, z: t.z, t: 0.7 + i * 0.16, dmg }));
    this.emit('airstrike', this.sx, this.sz);
  }

  explode(x: number, z: number, r: number, dmg: number, hurtsSquad = false) {
    this.emit('explosion', x, z, r);
    const r2 = r * r;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x, dz = e.z - z;
      if (dx * dx + dz * dz < r2) this.damageEnemy(e, dmg * (1 - Math.sqrt(dx * dx + dz * dz) / (r * 1.4)), true);
    }
    if (this.boss && this.boss.state !== 'dead') {
      const dx = this.boss.x - x, dz = this.boss.z - z;
      const rr = r + this.boss.def.radius;
      if (dx * dx + dz * dz < rr * rr) this.damageBoss(dmg);
    }
    if (hurtsSquad) {
      let inside = 0;
      for (let i = 0; i < this.vis; i++) {
        const dx = this.px[i] - x, dz = this.pz[i] - z;
        if (dx * dx + dz * dz < r2) inside++;
      }
      const k = Math.max(inside > 0 ? 1 : 0, Math.round((inside * this.n) / Math.max(1, this.vis)));
      if (k > 0) this.killSoldiers(k, (sx, sz) => (sx - x) ** 2 + (sz - z) ** 2 < r2, 'blast');
    }
  }

  damageEnemy(e: Enemy, dmg: number, splash = false): boolean {
    if (!e.alive) return false;
    if (e.shield > 0 && !splash) {
      const a = Math.min(e.shield, dmg);
      e.shield -= a;
      dmg -= a;
      if (e.shield <= 0) this.emit('shieldBreak', e.x, e.z, 0, 'enemy');
    }
    e.hp -= dmg;
    e.flash = 0.09;
    if (e.hp <= 0) {
      this.killEnemy(e, true);
      return true;
    }
    return false;
  }

  killEnemy(e: Enemy, byPlayer: boolean) {
    if (!e.alive) return;
    e.alive = false;
    if (byPlayer) {
      this.kills++;
      this.coins += ENEMIES[e.kind].coin * coinPerKill(this.spec.level);
    }
    this.emit('kill', e.x, e.z, ENEMIES[e.kind].scale, e.kind, 0, e.id);
    if (e.kind === 'bomber') this.explode(e.x, e.z, ENEMIES.bomber.blast, 45 * this.hpMul, !byPlayer);
  }

  damageBoss(dmg: number) {
    const b = this.boss;
    if (!b || b.state === 'dead') return;
    b.hp -= dmg;
    b.flash = 0.08;
    if (b.hp <= 0) {
      b.hp = 0;
      b.state = 'dead';
      this.hazards.length = 0;
      this.kills++;
      this.coins += 25 * coinPerKill(this.spec.level) * (b.kind === 'heavy' ? 1 : 4);
      this.emit('bossDie', b.x, b.z, b.def.scale, b.kind);
      for (const e of this.enemies) if (e.alive && e.active) this.killEnemy(e, true);
      this.winT = 1.6;
    }
  }

  revive() {
    if (this.phase !== 'lost') return;
    this.revives++;
    this.phase = this.boss ? 'boss' : 'run';
    this.addSoldiers(Math.max(8, Math.round(this.peak * 0.3)), this.sx, this.sz, true);
    this.shield += 12;
    this.hazards.length = 0;
    for (const e of this.enemies) if (e.alive && this.sz - e.z < 16 && this.sz - e.z > -8) this.killEnemy(e, true);
    if (this.boss && this.boss.state !== 'dead') {
      this.boss.z = Math.min(this.boss.z, this.sz - 14);
      this.boss.state = 'walk';
      this.boss.atkT = 3;
    }
    this.emit('revive', this.sx, this.sz);
  }

  // ---------------------------------------------------------------- update
  update(dtTotal: number) {
    let left = Math.min(dtTotal, 0.1);
    while (left > 1e-6) {
      const dt = Math.min(left, 1 / 60);
      this.step(dt);
      left -= dt;
    }
  }

  private step(dt: number) {
    if (this.phase === 'won' || this.phase === 'lost') {
      this.moveSoldiers(dt);
      this.updateBullets(dt);
      return;
    }
    this.time += dt;
    const prevZ = this.sz;
    // ---- squad
    if (this.phase === 'run') {
      this.sz -= this.speed * dt;
      if (this.sz <= -this.spec.length) {
        this.sz = -this.spec.length;
        this.startBoss();
      }
    }
    const lim = Math.max(0, STEER_LIMIT - this.rx * 0.55);
    this.targetX = Math.max(-lim, Math.min(lim, this.targetX));
    this.sx += (this.targetX - this.sx) * Math.min(1, dt * 12);
    this.computeSlots();
    this.moveSoldiers(dt);

    // ---- gates
    for (const g of this.gates) {
      if (g.passed) continue;
      g.flash = Math.max(0, g.flash - dt);
      if (g.z <= prevZ + 0.001 && g.z > this.sz - 0.001) {
        // crossing this pair: the squad centre picks the gate it is inside (closest centre wins)
        let chosen: Gate | null = null;
        let bestD = Infinity;
        for (const o of this.gates) {
          if (o.pair !== g.pair) continue;
          o.passed = true;
          if (this.sx >= o.x0 - 0.35 && this.sx <= o.x1 + 0.35) {
            const d = Math.abs(this.sx - o.cx);
            if (d < bestD) {
              bestD = d;
              chosen = o;
            }
          }
        }
        if (chosen) this.passGate(chosen);
      } else if (g.z > this.sz + 2) {
        g.passed = true;
      }
    }
    // ---- pads
    for (const p of this.pads) {
      if (p.taken) continue;
      if (p.z > this.sz - this.rz - 0.3 && p.z < this.sz + this.rz * 0.5 + 0.3) {
        if (Math.abs(p.x - this.sx) < this.rx * 0.85 + 0.6) {
          p.taken = true;
          this.addSoldiers(p.value, p.x, p.z);
          this.emit('pad', p.x, p.z, p.value);
        }
      }
    }
    // ---- crates / barriers contact
    for (const c of this.crates) {
      if (!c.alive) continue;
      c.flash = Math.max(0, c.flash - dt);
      const front = this.sz - this.rz * 0.6;
      if (c.z + 0.6 >= front && c.z < prevZ + 1) {
        if (Math.abs(c.x - this.sx) < c.w / 2 + this.rx * 0.7) {
          const cost = Math.ceil(c.hp / this.spec.hpPerSoldier);
          const k = Math.min(cost, this.n);
          c.hp -= k * this.spec.hpPerSoldier;
          this.emit('contact', c.x, c.z, k, c.barrier ? 'barrier' : 'crate');
          this.killSoldiers(k, undefined, 'crate');
          if (c.hp <= 0.001) this.breakCrate(c);
          else if ((this.phase as Phase) !== 'lost') {
            // squad could not break through: everything left was used up
            this.killSoldiers(this.n, undefined, 'crate');
          }
        }
      }
    }

    // ---- enemies
    this.activateEnemies();
    this.updateEnemies(dt);
    this.buildGrid();

    // ---- shooting
    this.fireSquad(dt);
    this.updateAllies(dt);
    this.updateBullets(dt);

    // ---- boss
    if (this.boss) this.updateBoss(dt);
    this.updateHazards(dt);

    // ---- pickups & bombs
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt / 0.6;
      if (p.t >= 1) {
        this.applyReward(p.reward, p.amount, this.sx, this.sz);
        this.pickups.splice(i, 1);
      }
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t -= dt;
      if (b.t <= 0) {
        this.explode(b.x, b.z, 3.6, b.dmg);
        this.bombs.splice(i, 1);
      }
    }

    if (this.boss && this.boss.state === 'dead' && this.phase === 'boss') {
      this.winT -= dt;
      if (this.winT <= 0) {
        this.phase = 'won';
        this.emit('win', this.sx, this.sz);
      }
    }
  }

  private passGate(g: Gate) {
    g.chosen = true;
    this.gatesTaken++;
    const before = this.n;
    let after = before;
    if (g.op === 'add') after = before + g.value;
    else if (g.op === 'mul') after = before * g.value;
    else after = Math.floor(before / g.value);
    after = Math.max(0, Math.min(99999, Math.round(after)));
    const delta = after - before;
    this.emit('gate', g.cx, g.z, delta, g.label(), 0, g.id);
    if (delta > 0) this.addSoldiers(delta, this.sx, g.z);
    else if (delta < 0) this.killSoldiers(-delta, undefined, 'gate');
  }

  private breakCrate(c: Crate) {
    c.alive = false;
    if (c.barrier) {
      this.emit('barrierBreak', c.x, c.z, 0);
      return;
    }
    this.emit('crateBreak', c.x, c.z, c.amount, c.reward);
    this.pickups.push(new Pickup(c.reward, c.amount, c.x, c.z));
  }

  private startBoss() {
    this.phase = 'boss';
    const kind = this.spec.boss.kind;
    this.boss = new Boss(kind, 0, this.sz - BOSS_ARENA, this.spec.boss.hp);
    this.boss.minionT = this.spec.minionEvery > 0 ? 2.5 : 0;
    this.emit('bossSpawn', 0, this.boss.z, this.boss.maxHp, kind);
  }

  private moveSoldiers(dt: number) {
    const k = Math.min(1, dt * 9);
    const moving = this.phase === 'run' ? 1 : 0.35;
    for (let i = 0; i < this.vis; i++) {
      const tx = this.sx + this.slotX[i];
      const tz = this.sz + this.slotZ[i];
      this.px[i] += (tx - this.px[i]) * k;
      this.pz[i] += (tz - this.pz[i]) * k;
      if (this.vy[i] !== 0 || this.py[i] > 0) {
        this.vy[i] -= 22 * dt;
        this.py[i] += this.vy[i] * dt;
        if (this.py[i] <= 0) {
          this.py[i] = 0;
          this.vy[i] = 0;
        }
      }
      this.anim[i] += dt * (9 + (i % 7) * 0.25) * moving;
    }
  }

  private activateEnemies() {
    while (this.nextEnemyToActivate < this.enemyOrder.length) {
      const e = this.enemies[this.enemyOrder[this.nextEnemyToActivate]];
      if (this.sz - e.z < ENEMY_ACTIVATE) {
        e.active = true;
        this.nextEnemyToActivate++;
      } else break;
    }
  }

  private updateEnemies(dt: number) {
    const list = this.activeList;
    list.length = 0;
    const mech = this.allies.find((a) => a.alive && a.kind === 'mech');
    for (const e of this.enemies) {
      if (!e.alive || !e.active) continue;
      e.flash = Math.max(0, e.flash - dt);
      e.phase += dt * e.speed * 2.2;
      const dist = this.sz - e.z;
      e.z += e.speed * dt;
      const k = Math.max(0, Math.min(1, 1 - dist / 20));
      e.x += (this.sx - e.x) * k * 2.0 * dt;
      e.x = Math.max(-ROAD_HALF + 0.3, Math.min(ROAD_HALF - 0.3, e.x));
      // mech intercept
      if (mech) {
        const dx = e.x - mech.x, dz = e.z - mech.z;
        const rr = 1.25 + e.radius;
        if (dx * dx + dz * dz < rr * rr) {
          mech.hp -= e.kills;
          this.killEnemy(e, true);
          if (mech.hp <= 0) {
            mech.alive = false;
            this.emit('allyDie', mech.x, mech.z, 0, 'mech');
            this.explode(mech.x, mech.z, 3, 30 * this.hpMul);
          }
          continue;
        }
      }
      // contact with the formation (ellipse)
      const ex = (e.x - this.sx) / (this.rx + e.radius * 0.6);
      const ez = (e.z - this.sz) / (this.rz + e.radius * 0.6);
      if (ex * ex + ez * ez < 1) {
        const kx = e.x, kz = e.z;
        if (e.kind === 'bomber') {
          this.killEnemy(e, false);
        } else {
          this.killEnemy(e, false);
          this.killSoldiers(e.kills, (sx, sz) => (sx - kx) ** 2 + (sz - kz) ** 2 < 2.2, 'contact');
        }
        continue;
      }
      if (e.z > this.sz + 8) {
        e.alive = false;
        continue;
      }
      list.push(e.id);
    }
  }

  private buildGrid() {
    const z0 = this.sz - BULLET_RANGE - 20 - 8;
    this.gridZ0 = z0;
    const cells = GRID_COLS * GRID_ROWS;
    const start = this.gridStart;
    start.fill(0);
    const list = this.activeList;
    const cellOf = (e: Enemy) => {
      const cx = Math.floor((e.x + ROAD_HALF + 3) / GRID_CELL);
      const cz = Math.floor((e.z - z0) / GRID_CELL);
      if (cx < 0 || cx >= GRID_COLS || cz < 0 || cz >= GRID_ROWS) return -1;
      return cz * GRID_COLS + cx;
    };
    for (const id of list) {
      const c = cellOf(this.enemies[id]);
      if (c >= 0) start[c + 1]++;
    }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    if (this.gridItems.length < list.length) this.gridItems = new Int32Array(list.length * 2);
    const fill = start.slice(0, cells);
    for (const id of list) {
      const c = cellOf(this.enemies[id]);
      if (c >= 0) this.gridItems[fill[c]++] = id;
    }
  }

  /** Find the first enemy hit by a segment moving from z1 (near) to z2 (far, smaller z) at x. */
  private queryHit(x: number, z1: number, z2: number, pad: number, skip: Set<number> | null): Enemy | null {
    const zLo = Math.min(z1, z2) - 1, zHi = Math.max(z1, z2) + 1;
    const cx0 = Math.max(0, Math.floor((x - 1 + ROAD_HALF + 3) / GRID_CELL));
    const cx1 = Math.min(GRID_COLS - 1, Math.floor((x + 1 + ROAD_HALF + 3) / GRID_CELL));
    const cz0 = Math.max(0, Math.floor((zLo - this.gridZ0) / GRID_CELL));
    const cz1 = Math.min(GRID_ROWS - 1, Math.floor((zHi - this.gridZ0) / GRID_CELL));
    let best: Enemy | null = null;
    let bestZ = -Infinity;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * GRID_COLS + cx;
        for (let j = this.gridStart[c]; j < this.gridStart[c + 1]; j++) {
          const e = this.enemies[this.gridItems[j]];
          if (!e.alive || (skip && skip.has(e.id))) continue;
          const r = e.radius + pad;
          if (Math.abs(e.x - x) > r) continue;
          if (e.z + r < Math.min(z1, z2) || e.z - r > Math.max(z1, z2)) continue;
          if (e.z > bestZ) {
            bestZ = e.z;
            best = e;
          }
        }
      }
    }
    return best;
  }

  /** Up to 16 best targets ahead: near and in front of the squad first (lateral distance costs more). */
  private pickTargets(out: Enemy[]) {
    out.length = 0;
    const costs: number[] = [];
    for (const id of this.activeList) {
      const e = this.enemies[id];
      if (!e.alive) continue;
      const dz = this.sz - this.rz * 0.5 - e.z;
      if (dz < 0.5 || dz > BULLET_RANGE - 1) continue;
      const c = dz + Math.abs(e.x - this.sx) * 0.7;
      if (out.length < 16) {
        out.push(e);
        costs.push(c);
      } else {
        let worst = 0;
        for (let k = 1; k < 16; k++) if (costs[k] > costs[worst]) worst = k;
        if (c < costs[worst]) {
          out[worst] = e;
          costs[worst] = c;
        }
      }
    }
  }
  private targets: Enemy[] = [];

  private fireSquad(dt: number) {
    const td = tierDef(this.tier);
    const interval = td.interval / this.rateMult();
    const emitters = Math.max(1, Math.min(this.vis, Math.floor((MAX_BULLET_RATE * interval) / td.pellets)));
    const dmg = (this.soldierDps() * squadFirepower(this.n) * td.interval) / (emitters * td.pellets);
    const life = BULLET_RANGE / td.speed;
    const kind = td.weapon === 'rpg' ? 3 : 0;
    this.pickTargets(this.targets);
    const tg = this.targets;
    const boss = this.boss && this.boss.state !== 'dead' && this.sz - this.boss.z < BULLET_RANGE ? this.boss : null;
    let shots = 0;
    for (let j = 0; j < emitters; j++) {
      const i = this.frontOrder[j];
      if (i === undefined || i >= this.vis) continue;
      this.fireT[i] -= dt;
      if (this.fireT[i] > 0) continue;
      this.fireT[i] += interval * (0.85 + Math.random() * 0.3);
      if (this.fireT[i] < 0) this.fireT[i] = interval * Math.random();
      const ox = this.px[i] + 0.2, oz = this.pz[i] - 0.5;
      // aim: boss > enemies (biased to the nearest) > straight ahead
      let aim = 0;
      if (boss && (tg.length === 0 || Math.random() < 0.7)) {
        aim = Math.atan2(boss.x + (Math.random() - 0.5) * boss.def.radius - ox, oz - boss.z);
      } else if (tg.length > 0) {
        const e = tg[Math.floor(Math.pow(Math.random(), 1.7) * tg.length)];
        const tLead = (oz - e.z) / td.speed;
        aim = Math.atan2(e.x - ox, oz - (e.z + e.speed * tLead));
      }
      aim = Math.max(-0.75, Math.min(0.75, aim));
      for (let p = 0; p < td.pellets; p++) {
        const a = aim + (Math.random() - 0.5) * 2 * td.spread + (td.pellets > 1 ? (p - (td.pellets - 1) / 2) * td.spread * 0.6 : 0);
        this.spawnBullet(ox, 1.05 + this.py[i], oz,
          Math.sin(a) * td.speed, -Math.cos(a) * td.speed, dmg, life * (0.95 + Math.random() * 0.1),
          td.pierce, td.splash, kind, td.color, td.size);
      }
      shots++;
    }
    if (shots > 0) this.emit('shot', this.sx, this.sz, shots, td.weapon);
  }

  private updateAllies(dt: number) {
    const target = this.nearestEnemy(this.sx, this.sz, 40);
    for (const a of this.allies) {
      if (!a.alive) continue;
      if (a.hp <= 0) {
        a.alive = false;
        this.emit('allyDie', a.x, a.z, 0, a.kind);
        this.explode(a.x, a.z, 3, 30 * this.hpMul);
        continue;
      }
      a.anim += dt;
      if (a.kind === 'mech') {
        const side = this.sx > 0 ? -1 : 1;
        const tx = Math.max(-ROAD_HALF + 1.1, Math.min(ROAD_HALF - 1.1, this.sx + side * (this.rx + 1.15)));
        a.x += (tx - a.x) * Math.min(1, dt * 3);
        a.z += (this.sz - this.rz * 0.5 - 0.6 - a.z) * Math.min(1, dt * 4);
        a.fireT -= dt;
        if (a.fireT <= 0) {
          a.fireT = 0.18;
          const dmg = (this.soldierDps() * 7 + this.squadDps() * 0.12) * 0.18;
          for (const off of [-0.55, 0.55]) {
            this.spawnBullet(a.x + off, 2.3, a.z - 1.0, 0, -58, dmg / 2, BULLET_RANGE / 58, 2, 0, 1, 0xffe14d, 1.7);
          }
        }
      } else {
        const t = this.time + a.id * 1.7;
        a.x += (this.sx + Math.sin(t * 0.9) * 2.2 - a.x) * Math.min(1, dt * 3);
        a.z += (this.sz - 1.5 + Math.cos(t * 0.7) * 0.8 - a.z) * Math.min(1, dt * 3);
        a.y = 4 + Math.sin(t * 2.1) * 0.35;
        a.fireT -= dt;
        if (a.fireT <= 0 && (target || (this.boss && this.boss.state !== 'dead'))) {
          a.fireT = 0.85;
          const dmg = this.squadDps() * 0.32 * 0.85 + this.soldierDps() * 3;
          this.spawnBullet(a.x, a.y, a.z - 0.4, 0, -26, dmg, 2.4, 0, 2.2, 2, 0x7cf9ff, 1.4, target ? target.id : -2);
        }
      }
    }
  }

  nearestEnemy(x: number, z: number, range: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const id of this.activeList) {
      const e = this.enemies[id];
      if (!e.alive) continue;
      const dz = z - e.z;
      if (dz < -2 || dz > range) continue;
      const d = dz * dz + (e.x - x) * (e.x - x) * 0.5;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private updateBullets(dt: number) {
    const live = this.gates.filter((g) => !g.passed);
    const crates = this.crates.filter((c) => c.alive && c.z < this.sz + 1);
    const boss = this.boss && this.boss.state !== 'dead' ? this.boss : null;
    for (let i = 0; i < MAXB; i++) {
      if (!this.bactive[i]) continue;
      // homing rockets (drones)
      if (this.bkind[i] === 2) {
        const tid = this.btarget[i];
        let tx: number | null = null, tz = 0;
        if (tid >= 0 && this.enemies[tid]?.alive) {
          tx = this.enemies[tid].x;
          tz = this.enemies[tid].z;
        } else if (boss) {
          tx = boss.x;
          tz = boss.z;
        }
        if (tx !== null) {
          const dx = tx - this.bx[i], dz = tz - this.bz[i];
          const d = Math.hypot(dx, dz) || 1;
          const sp = 30;
          this.bvx[i] += (dx / d * sp - this.bvx[i]) * Math.min(1, dt * 5);
          this.bvz[i] += (dz / d * sp - this.bvz[i]) * Math.min(1, dt * 5);
        }
      }
      const oz = this.bz[i];
      this.bx[i] += this.bvx[i] * dt;
      this.bz[i] += this.bvz[i] * dt;
      this.blife[i] -= dt;
      if (this.blife[i] <= 0) {
        if (this.bsplash[i] > 0 && this.bkind[i] === 3) this.explode(this.bx[i], this.bz[i], this.bsplash[i], this.bdmg[i]);
        this.killBullet(i);
        continue;
      }
      if (this.phase === 'won' || this.phase === 'lost') continue;
      const x = this.bx[i], z = this.bz[i];
      let consumed = false;
      // bullets fly through gates and charge them ("+/−" numbers grow)
      for (const g of live) {
        if (g.z <= oz && g.z > z && x >= g.x0 && x <= g.x1) {
          this.hitGate(g, this.bdmg[i]);
          break;
        }
      }
      // crates & barriers
      for (const c of crates) {
        if (!c.alive) continue;
        if (Math.abs(x - c.x) <= c.w / 2 && z < c.z + 0.8 && oz > c.z - 0.8) {
          c.hp -= this.bdmg[i];
          c.flash = 0.08;
          this.emit(c.barrier ? 'barrierHit' : 'crateHit', x, c.z + 0.8, this.bdmg[i], undefined, this.by[i], c.id);
          if (c.hp <= 0) this.breakCrate(c);
          consumed = true;
          break;
        }
      }
      if (consumed) {
        if (this.bsplash[i] > 0) this.explode(x, z, this.bsplash[i] * 0.8, this.bdmg[i] * 0.5);
        this.killBullet(i);
        continue;
      }
      // boss
      if (boss) {
        const r = boss.def.radius;
        if (Math.abs(x - boss.x) < r && z < boss.z + r && oz > boss.z - r) {
          this.damageBoss(this.bdmg[i]);
          this.emit('bossHit', x, boss.z + r * 0.6, this.bdmg[i], undefined, this.by[i]);
          if (this.bsplash[i] > 0) this.explode(x, boss.z + r * 0.5, this.bsplash[i], this.bdmg[i] * 0.4);
          this.killBullet(i);
          continue;
        }
      }
      // enemies
      const e = this.queryHit(x, oz, z, 0.18, null);
      if (e) {
        const splash = this.bsplash[i];
        this.emit('hit', x, e.z + e.radius * 0.5, this.bdmg[i], e.shield > 0 ? 'shield' : undefined, this.by[i]);
        if (splash > 0) {
          this.explode(e.x, e.z, splash, this.bdmg[i]);
          this.killBullet(i);
          continue;
        }
        this.damageEnemy(e, this.bdmg[i]);
        if (this.bpierce[i] > 0) {
          this.bpierce[i]--;
          this.bdmg[i] *= 0.75;
          this.bz[i] = e.z - e.radius - 0.05;
        } else this.killBullet(i);
      }
    }
  }

  /** Bullets charge "+/−" gates: every step costs a bit more than the previous one. */
  private hitGate(g: Gate, dmg: number) {
    g.flash = 0.07;
    if (g.stepCost <= 0 || g.op !== 'add') return;
    g.charge += dmg;
    let changed = false;
    for (let guard = 0; guard < 50; guard++) {
      const cost = g.stepCost * (1 + 0.15 * g.steps);
      if (g.charge < cost || g.value >= 999) break;
      g.charge -= cost;
      g.value += 1;
      g.steps++;
      changed = true;
    }
    if (changed) {
      g.version++;
      this.emit('gateHit', g.cx, g.z, g.value, g.label(), 0, g.id);
    }
  }

  private updateBoss(dt: number) {
    const b = this.boss!;
    b.flash = Math.max(0, b.flash - dt);
    if (b.state === 'dead') return;
    b.anim += dt;
    const def = b.def;
    const contactZ = this.sz - this.rz - def.radius * 0.8;
    b.x += (this.sx * 0.6 - b.x) * Math.min(1, dt * 0.6);
    if (b.state === 'walk' || b.state === 'crush') {
      if (b.z < contactZ) {
        b.z += def.speed * dt;
        b.state = 'walk';
      } else {
        b.z = contactZ;
        b.state = 'crush';
        const rate = 3 + this.n * 0.05;
        b.stateT += dt * rate;
        if (b.stateT >= 1) {
          const k = Math.floor(b.stateT);
          b.stateT -= k;
          this.killSoldiers(k, undefined, 'boss');
          this.emit('bossAttack', b.x, b.z, k, 'crush');
        }
      }
      b.atkT -= dt;
      const dist = this.sz - b.z;
      if (b.atkT <= 0 && dist < 24 && b.state === 'walk') this.bossTelegraph(b);
    } else if (b.state === 'tele') {
      b.stateT -= dt;
      if (b.stateT <= 0) {
        b.state = 'attack';
        b.stateT = 0.45;
      }
    } else if (b.state === 'attack') {
      b.stateT -= dt;
      if (b.stateT <= 0) {
        b.state = 'walk';
        b.stateT = 0;
        b.atkT = def.period * (0.85 + Math.random() * 0.3);
      }
    }
    // minions on big boss levels
    if (this.spec.minionEvery > 0) {
      b.minionT -= dt;
      if (b.minionT <= 0) {
        b.minionT = this.spec.minionEvery;
        const count = 4 + Math.floor(this.spec.level / 10);
        for (let i = 0; i < count; i++) {
          const e = new Enemy(this.enemies.length, Math.random() < 0.2 ? 'brute' : 'grunt',
            b.x + (Math.random() - 0.5) * 6, b.z + 1.5 + Math.random(), this.hpMul, Math.random());
          e.active = true;
          this.enemies.push(e);
        }
        this.emit('minions', b.x, b.z, count);
      }
    }
  }

  private bossTelegraph(b: Boss) {
    const def = b.def;
    b.state = 'tele';
    b.stateT = def.attack === 'artillery' ? 1.35 : def.attack === 'laser' ? 1.15 : 0.95;
    const t = b.stateT;
    if (def.attack === 'slam') {
      const z = Math.min(this.sz - this.rz * 0.2, b.z + def.radius + 4);
      this.hazards.push(new Hazard('circle', this.sx, z, b.kind === 'heavy' ? 2.6 : 3.4, 0, t, t));
    } else if (def.attack === 'artillery') {
      for (let i = 0; i < 3; i++) {
        const x = Math.max(-ROAD_HALF + 1, Math.min(ROAD_HALF - 1, this.sx + (i - 1) * 2.6 + (Math.random() - 0.5)));
        this.hazards.push(new Hazard('circle', x, this.sz + (Math.random() - 0.5) * this.rz, 2.1, 0, t + i * 0.12, t + i * 0.12));
      }
    } else {
      this.hazards.push(new Hazard('lane', this.sx, (b.z + this.sz) / 2 + 3, 1.25, Math.abs(this.sz - b.z) + 8, t, t));
    }
    this.emit('bossTelegraph', b.x, b.z, t, def.attack);
  }

  private updateHazards(dt: number) {
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.t -= dt;
      if (!h.fired && h.t <= 0) {
        h.fired = true;
        let inside: (x: number, z: number) => boolean;
        if (h.kind === 'circle') inside = (x, z) => (x - h.x) ** 2 + (z - h.z) ** 2 < h.r * h.r;
        else inside = (x, z) => Math.abs(x - h.x) < h.r && Math.abs(z - h.z) < h.len / 2;
        let cnt = 0;
        for (let j = 0; j < this.vis; j++) if (inside(this.px[j], this.pz[j])) cnt++;
        const k = cnt === 0 ? 0 : Math.max(1, Math.round((cnt * this.n) / Math.max(1, this.vis)));
        this.emit('bossAttack', h.x, h.z, k, h.kind === 'circle' ? (this.boss?.def.attack === 'artillery' ? 'shell' : 'slam') : 'laser');
        if (k > 0) this.killSoldiers(k, inside, 'boss');
        // hazards also hurt nearby allies
        for (const a of this.allies) if (a.alive && a.kind === 'mech' && inside(a.x, a.z)) a.hp -= 6;
      }
      if (h.t < -0.35) this.hazards.splice(i, 1);
    }
  }
}
