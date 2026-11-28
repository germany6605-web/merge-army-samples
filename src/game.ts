// Game controller: menu ↔ run ↔ result state machine, input, events → sound/UI, ads.
import { BOSSES, ROAD_HALF, coinPerKill, isBossLevel, levelReward } from './sim/config';
import { generateLevel } from './sim/level';
import { World, type GameEvent } from './sim/world';
import { autopilot } from './sim/autopilot';
import { GameView } from './view/game-view';
import type { Renderer } from './view/renderer';
import type { Meta } from './meta';
import { TUT } from './meta';
import type { Platform } from './platform';
import type { Audio } from './audio';
import type { UI, UiActions } from './ui/ui';
import { lang, t } from './i18n';
import { fmt } from './ui/icons';

type State = 'menu' | 'play' | 'pause' | 'result';

export class Game implements UiActions {
  state: State = 'menu';
  private world: World | null = null;
  private view: GameView | null = null;
  private dragging = false;
  private lastX = 0;
  private keys = { left: false, right: false };
  private resultTimer = 0;
  private lastAd = 0;
  private levelsSinceAd = 0;
  private usedRevive = false;
  private droneBoost = false;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private downgrades = 0;
  private sq = { x: 0, y: 0, visible: false };
  private bs = { x: 0, y: 0, visible: false };
  private tmpP = { x: 0, y: 0, visible: false };
  private params = new URLSearchParams(location.search);
  private autoplay = this.params.get('autoplay') === '1';
  private vibroT = 0;
  private menuTime = 0;

  constructor(private r: Renderer, private meta: Meta, private platform: Platform, private audio: Audio, private ui: UI) {
    ui.actions = this;
    const lv = Number(this.params.get('lv'));
    if (lv > 0) meta.data.level = Math.floor(lv);
    this.bindInput();
    platform.onVisibility((v) => {
      audio.setVisible(v);
      if (!v && this.state === 'play') this.pause();
    });
  }

  // ------------------------------------------------------------------ input
  private bindInput() {
    const stage = document.getElementById('stage')!;
    const ui = document.getElementById('ui')!;
    const down = (e: PointerEvent) => {
      if (this.state !== 'play') return;
      if ((e.target as HTMLElement).closest('button, .modal')) return;
      this.dragging = true;
      this.lastX = e.clientX;
      this.ui.hideHint();
    };
    const move = (e: PointerEvent) => {
      if (!this.dragging || !this.world || this.state !== 'play') return;
      const dx = e.clientX - this.lastX;
      this.lastX = e.clientX;
      const metresPerPx = ((ROAD_HALF * 2) / Math.max(320, this.r.width)) * 1.35;
      this.world.targetX += dx * metresPerPx;
    };
    const up = () => (this.dragging = false);
    for (const el of [stage, ui]) el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
      if (e.key === 'Escape' && this.state === 'play') this.pause();
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
  }

  // ------------------------------------------------------------------ level lifecycle
  private buildLevel(level: number, drone = false) {
    this.view?.dispose();
    const spec = generateLevel(level);
    const load = this.meta.loadout(this.r.quality.maxVisible);
    if (drone) load.startDrone = true;
    this.world = new World(spec, load);
    this.view = new GameView(this.r, this.world);
    if (this.params.get('boss') === '1') {
      this.world.sz = -spec.length + 4;
    }
  }

  toMenu() {
    this.commitLoss();
    this.state = 'menu';
    this.ui.closeAllModals();
    this.ui.hideHud();
    this.buildLevel(this.meta.data.level);
    this.view!.menu = true;
    this.audio.setMusic(this.meta.data.settings.music);
    this.ui.showHub();
    if (this.meta.data.level === 2 && !(this.meta.data.tut & TUT.merge) && this.meta.unitCount() >= 2) {
      this.meta.data.tut |= TUT.merge;
      this.meta.save();
      setTimeout(() => this.ui.toast(t('tutMerge')), 600);
    }
  }

  previewChanged() {
    if (this.state === 'menu') {
      this.buildLevel(this.meta.data.level);
      this.view!.menu = true;
    }
  }

  play() {
    const lv = this.meta.data.level;
    const offerBoost = lv >= 4 && lv % 3 === 1 && this.platform.supports.ads && !this.autoplay;
    if (offerBoost) this.ui.showBoost((drone) => this.start(drone));
    else this.start(false);
  }

  private start(drone: boolean) {
    this.droneBoost = drone;
    this.buildLevel(this.meta.data.level, drone);
    this.usedRevive = false;
    this.state = 'play';
    this.ui.showHud(this.world!);
    this.audio.unlock();
    if (this.meta.data.level === 1) this.ui.hint(TUT.move, 'tutMove', 4.5, true);
  }

  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause';
    this.ui.showPause();
  }
  resume() {
    if (this.state === 'pause') this.state = 'play';
  }
  restart() {
    this.commitLoss();
    this.ui.closeAllModals();
    this.maybeInterstitial().then(() => this.start(this.droneBoost));
  }
  revive() {
    if (!this.world) return;
    this.usedRevive = true;
    this.pendingLoss = null;
    this.world.revive();
    this.state = 'play';
  }

  next(mult: number) {
    const w = this.world;
    if (!w) return;
    const reward = this.winReward(w) * mult;
    this.meta.finishRun(true, reward, w.keys, w.kills, w.peak);
    this.audio.coin();
    const after = () => (mult > 1 ? Promise.resolve() : this.maybeInterstitial()).then(() => this.toMenu());
    if (this.meta.data.keys >= 3) this.ui.showChests(after);
    else after();
  }

  settingsChanged() {
    const s = this.meta.data.settings;
    this.audio.setSound(s.sound);
    this.audio.setMusic(s.music);
  }

  private winReward(w: World): number {
    const base = levelReward(w.spec.level) + w.coins + Math.min(w.n, 400) * coinPerKill(w.spec.level) * 0.6;
    return Math.round(base * this.meta.incomeMult() * (isBossLevel(w.spec.level) ? 1.6 : 1));
  }
  private loseReward(w: World): number {
    return Math.round(w.coins * this.meta.incomeMult() * 0.8);
  }

  private async maybeInterstitial() {
    this.levelsSinceAd++;
    if (this.meta.data.level < 3 || this.levelsSinceAd < 2 || Date.now() - this.lastAd < 120_000) return;
    this.audio.setVisible(false);
    const shown = await this.platform.showInterstitial();
    this.audio.setVisible(true);
    if (shown) {
      this.lastAd = Date.now();
      this.levelsSinceAd = 0;
    }
  }

  // ------------------------------------------------------------------ frame
  frame(dt: number) {
    const w = this.world;
    const v = this.view;
    if (!w || !v) return;
    if (this.state === 'play') {
      if (this.keys.left) w.targetX -= 9 * dt;
      if (this.keys.right) w.targetX += 9 * dt;
      if (this.autoplay) w.targetX = autopilot(w, 1);
      w.update(dt);
      this.tutorial(w);
      this.handleEvents(w.events);
      v.update(dt, w.events);
      w.events.length = 0;
      this.watchFps(dt);
      if (w.phase === 'won' || w.phase === 'lost') {
        this.state = 'result';
        this.resultTimer = w.phase === 'won' ? 1.0 : 0.9;
      }
    } else if (this.state === 'result') {
      w.update(dt);
      this.handleEvents(w.events);
      v.update(dt, w.events);
      w.events.length = 0;
      if (this.resultTimer > 0) {
        this.resultTimer -= dt;
        if (this.resultTimer <= 0) this.showResult(w);
      }
    } else {
      // menu / pause: keep rendering, idle squad
      this.menuTime += dt;
      v.update(this.state === 'pause' ? 0 : dt, []);
    }
    if (this.state === 'play' || this.state === 'result' || this.state === 'pause') {
      v.project(w.sx, 1.4 + Math.min(2, w.rz * 0.25), w.sz - w.rz * 0.3, this.sq);
      let bossP: typeof this.bs | null = null;
      if (w.boss) bossP = v.project(w.boss.x, BOSSES[w.boss.kind].scale * 2.3, w.boss.z, this.bs);
      this.ui.updateHud(w, this.sq, bossP, dt);
    }
  }

  private pendingLoss: { reward: number; keys: number; kills: number; peak: number } | null = null;

  /** Coins of a lost run are kept even without reviving (committed when the player leaves). */
  private commitLoss() {
    const p = this.pendingLoss;
    if (!p) return;
    this.pendingLoss = null;
    this.meta.finishRun(false, p.reward, p.keys, p.kills, p.peak);
  }

  private showResult(w: World) {
    if (w.phase === 'won') {
      if (this.meta.data.settings.vibro) this.platform.vibrate('heavy');
      this.ui.showWin(w, this.winReward(w), w.keys);
    } else {
      const reward = this.loseReward(w);
      this.pendingLoss = { reward, keys: w.keys, kills: w.kills, peak: w.peak };
      const canRevive = !this.usedRevive && this.platform.supports.ads;
      this.ui.showLose(w, reward, canRevive);
    }
  }

  private tutorial(w: World) {
    const lv = w.spec.level;
    if (lv > 3) return;
    const sz = w.sz;
    const g = w.gates.find((x) => !x.passed);
    if (g && sz - g.z < 30) {
      if (!this.ui.hint(TUT.gate, 'tutGate', 3.6) && !g.good && sz - g.z < 22) this.ui.hint(TUT.bad, 'tutBad', 3);
    }
    const c = w.crates.find((x) => x.alive && !x.barrier && sz - x.z < 28 && sz - x.z > 0);
    if (c) this.ui.hint(TUT.crate, 'tutCrate', 3);
    const p = w.pads.find((x) => !x.taken && sz - x.z < 24 && sz - x.z > 0);
    if (p) this.ui.hint(TUT.pads, 'tutPads', 3);
    if (w.enemies.some((e) => e.active && e.alive && sz - e.z < 40)) this.ui.hint(TUT.horde, 'tutHorde', 3.2);
  }

  private floatAt(x: number, y: number, z: number, text: string, cls: string) {
    if (!this.view) return;
    this.view.project(x, y, z, this.tmpP);
    if (this.tmpP.visible) this.ui.float(this.tmpP.x, this.tmpP.y, text, cls);
  }

  private vibe(kind: 'light' | 'medium' | 'heavy') {
    if (!this.meta.data.settings.vibro) return;
    const now = performance.now();
    if (now - this.vibroT < 120) return;
    this.vibroT = now;
    this.platform.vibrate(kind);
  }

  private handleEvents(events: GameEvent[]) {
    const w = this.world!;
    const a = this.audio;
    for (const e of events) {
      switch (e.t) {
        case 'shot': a.shot(e.s ?? 'pistol'); break;
        case 'hit': case 'bossHit': a.hit(); break;
        case 'kill': a.kill(); break;
        case 'explosion': a.boom(e.v ?? 1); if ((e.v ?? 0) > 2.5) this.vibe('light'); break;
        case 'gate': {
          const d = e.v ?? 0;
          a.gate(d >= 0);
          this.floatAt(w.sx, 2.4, e.z, (d >= 0 ? '+' : '−') + fmt(Math.abs(d)), d >= 0 ? 'good' : 'bad');
          this.vibe(d >= 0 ? 'light' : 'medium');
          break;
        }
        case 'pad': a.pad(); this.floatAt(e.x, 1.6, e.z, '+' + (e.v ?? 1), 'good small'); break;
        case 'crateBreak': case 'barrierBreak': a.crate(); this.vibe('light'); break;
        case 'contact': a.crate(); this.vibe('medium'); break;
        case 'reward': {
          const r = e.s ?? '';
          const v = e.v ?? 0;
          const text: Record<string, string> = {
            lvl: t('rewardLvl'), atk: t('rewardAtk', { v }), rate: t('rewardRate', { v }), men: t('rewardMen', { v }),
            mech: t('rewardMech'), mechUp: t('rewardMechUp'), drone: t('rewardDrone'), shield: t('rewardShield'),
            coins: t('rewardCoins', { v }), key: t('rewardKey'), airstrike: t('rewardAir'),
          };
          if (r === 'lvl') a.levelUp();
          else a.reward();
          if (text[r]) this.floatAt(w.sx, 3.2, w.sz, text[r], 'reward');
          this.vibe('medium');
          break;
        }
        case 'bossSpawn': {
          a.roar();
          const def = BOSSES[(e.s ?? 'heavy') as keyof typeof BOSSES];
          this.ui.bossBanner(lang === 'ru' ? def.ru : def.en, e.s ?? '');
          this.ui.hint(TUT.boss, 'tutBoss', 3.2);
          this.vibe('heavy');
          break;
        }
        case 'bossTelegraph': a.warn(); break;
        case 'bossAttack': if (e.s === 'laser') a.laser(); else a.boom(2.5); this.vibe('heavy'); break;
        case 'bossDie': a.boom(5); this.vibe('heavy'); break;
        case 'shieldBreak': if (e.s !== 'enemy') a.warn(); break;
        case 'revive': a.levelUp(); break;
      }
    }
  }

  private watchFps(dt: number) {
    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 4) {
      const fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
      if (fps < 38 && this.downgrades < 4 && this.meta.data.settings.quality === 'auto') {
        if (this.r.downgrade()) this.downgrades++;
      }
    }
  }
}
