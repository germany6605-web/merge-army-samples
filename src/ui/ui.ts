// DOM user interface: hub (battle / barracks / arsenal / rewards), HUD, modals, floating texts.
import { BIOMES } from '../view/env';
import { DAILY_REWARDS, MAX_TIER, UPGRADES, isBossLevel, biomeForLevel, tierDef, type UpgradeKey } from '../sim/config';
import { lang, setLang, t, type I18nKey } from '../i18n';
import type { Meta } from '../meta';
import { PLATFORM_CONFIG, type Platform } from '../platform';
import type { Audio } from '../audio';
import { ICON, coinStr, fmt } from './icons';
import type { World } from '../sim/world';

export interface UiActions {
  play(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  toMenu(): void;
  revive(): void;
  next(mult: number): void;
  settingsChanged(): void;
  previewChanged(): void;
}

const unitImg = (tier: number) => `./units/unit_${String(tier).padStart(2, '0')}.webp`;
const h = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
};

export class UI {
  private root: HTMLElement;
  private hub: HTMLElement;
  private hud: HTMLElement;
  private labels: HTMLElement;
  private modalRoot: HTMLElement;
  private tab: 'battle' | 'barracks' | 'arsenal' | 'rewards' = 'battle';
  actions!: UiActions;
  private squadLabel: HTMLElement;
  private bossBar: HTMLElement;
  private hintEl: HTMLElement;
  private hintTimer = 0;
  private lastHud = { coins: -1, n: -1, prog: -1, boss: -1, buffs: '' };
  private selected = -1;

  constructor(private meta: Meta, private platform: Platform, private audio: Audio) {
    this.root = document.getElementById('ui')!;
    this.labels = document.getElementById('labels')!;
    this.hub = h(`<div id="hub" class="hidden"></div>`);
    this.hud = h(`<div id="hud" class="hidden"></div>`);
    this.modalRoot = h(`<div id="modals"></div>`);
    this.root.append(this.hub, this.hud, this.modalRoot);
    this.squadLabel = h(`<div class="squad-label hidden"><span class="cnt">0</span></div>`);
    this.bossBar = h(`<div class="boss-bar hidden"><div class="boss-name"></div><div class="bar"><i></i></div><div class="boss-hp"></div></div>`);
    this.hintEl = h(`<div class="hint hidden"><div class="hand">${ICON.hand}</div><span></span></div>`);
    this.labels.append(this.squadLabel);
    this.root.append(this.bossBar, this.hintEl);
    this.root.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
  }

  // ------------------------------------------------------------------ common
  private btnSound() {
    this.audio.click();
    if (this.meta.data.settings.vibro) this.platform.vibrate('light');
  }
  toast(text: string) {
    const el = h(`<div class="toast">${text}</div>`);
    this.root.append(el);
    setTimeout(() => el.remove(), 2200);
  }
  modal(html: string, cls = ''): HTMLElement {
    const m = h(`<div class="modal-back"><div class="modal ${cls}">${html}</div></div>`);
    this.modalRoot.append(m);
    requestAnimationFrame(() => m.classList.add('show'));
    return m;
  }
  closeModal(m: HTMLElement) {
    m.classList.remove('show');
    setTimeout(() => m.remove(), 200);
  }
  closeAllModals() {
    this.modalRoot.innerHTML = '';
  }
  async rewarded(): Promise<boolean> {
    this.audio.setVisible(false);
    const ok = await this.platform.showRewarded();
    this.audio.setVisible(true);
    if (!ok) this.toast(t('noAds'));
    return ok;
  }

  // ------------------------------------------------------------------ hub
  showHub() {
    this.hub.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.renderHub();
  }
  hideHub() {
    this.hub.classList.add('hidden');
  }

  renderHub() {
    const d = this.meta.data;
    const tabs: [typeof this.tab, string, I18nKey][] = [
      ['barracks', ICON.barracks, 'barracks'], ['arsenal', ICON.wrench, 'arsenal'], ['battle', ICON.sword, 'battle'], ['rewards', ICON.gift, 'rewards'],
    ];
    const dailyBadge = this.meta.dailyAvailable() ? '<i class="badge">!</i>' : '';
    this.hub.innerHTML = `
      <div class="topbar">
        <div class="pill lvl">${t('level')} <b>${d.level}</b></div>
        <div class="pill coins">${coinStr(d.coins)}</div>
        <div class="pill keys">${ICON.key}<b>${d.keys}/3</b></div>
        <button class="icon-btn" data-a="settings">${ICON.gear}</button>
      </div>
      <div class="panel-wrap">${this.renderTab()}</div>
      <nav class="tabbar">${tabs.map(([k, ic, label]) => `<button class="tab ${this.tab === k ? 'on' : ''}" data-tab="${k}">${ic}<span>${t(label)}</span>${k === 'rewards' ? dailyBadge : ''}</button>`).join('')}</nav>`;
    this.hub.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => (b.onclick = () => {
      this.btnSound();
      this.tab = b.dataset.tab as typeof this.tab;
      this.selected = -1;
      if (this.tab === 'battle') this.actions.previewChanged();
      this.renderHub();
    }));
    this.hub.querySelector<HTMLElement>('[data-a="settings"]')!.onclick = () => {
      this.btnSound();
      this.showSettings();
    };
    this.bindTab();
  }

  private renderTab(): string {
    switch (this.tab) {
      case 'battle': return this.renderBattle();
      case 'barracks': return this.renderBarracks();
      case 'arsenal': return this.renderArsenal();
      case 'rewards': return this.renderRewards();
    }
  }

  private renderBattle(): string {
    const d = this.meta.data;
    const biome = BIOMES[biomeForLevel(d.level)];
    const tier = this.meta.squadTier();
    const boss = isBossLevel(d.level);
    const sup = this.platform.supports;
    return `
      <div class="battle">
        <div class="title"><h1>${lang === 'ru' ? 'Бравый отряд' : 'Brave Squad'}</h1><div class="sub">${lang === 'ru' ? 'Штурм моста' : 'Bridge Assault'}</div></div>
        <div class="level-card">
          <div class="biome">${lang === 'ru' ? biome.ru : biome.en}</div>
          <div class="lvl-num">${t('level')} ${d.level}${boss ? ` <span class="boss-tag">${t('bossLevel')}</span>` : ''}</div>
          <div class="road">${[0, 1, 2, 3, 4].map((i) => {
            const lv = Math.floor((d.level - 1) / 5) * 5 + 1 + i;
            return `<i class="${lv < d.level ? 'done' : lv === d.level ? 'cur' : ''} ${isBossLevel(lv) ? 'boss' : ''}">${isBossLevel(lv) ? ICON.skull : lv}</i>`;
          }).join('<b></b>')}</div>
        </div>
        <div class="spacer"></div>
        <div class="squad-pill">
          <img src="${unitImg(tier)}" alt="">
          <span><b>${lang === 'ru' ? tierDef(tier).ru : tierDef(tier).en}</b><small>${t('unitTier')} ${tier} · ${t('startSoldiers')}: ${this.meta.startSoldiers()}</small></span>
        </div>
        <button class="big-btn play" data-a="play">${t('play')}</button>
        <div class="side-btns">
          ${sup.leaderboard ? `<button class="round-btn" data-a="leader">${ICON.trophy}</button>` : ''}
          ${sup.invite ? `<button class="round-btn" data-a="invite">${ICON.people}</button>` : ''}
          ${sup.share ? `<button class="round-btn" data-a="share">${ICON.share}</button>` : ''}
        </div>
      </div>`;
  }

  private renderBarracks(): string {
    const d = this.meta.data;
    const cost = this.meta.recruitCost();
    const full = this.meta.freeSlot() < 0;
    const shop = this.meta.shopTier();
    return `
      <div class="panel barracks">
        <h2>${t('barracks')}</h2>
        <div class="stats">
          <div><span>${t('squadPower')}</span><b>${t('unitTier')} ${this.meta.squadTier()}</b></div>
          <div><span>${t('startSoldiers')}</span><b>${this.meta.startSoldiers()}</b></div>
          <div><span>${t('income')}</span><b>${ICON.coin}${fmt(this.meta.incomePerMin())}${t('perMin')}</b></div>
        </div>
        <div class="grid">${d.barracks.map((tier, i) => `
          <div class="slot ${tier ? 'has' : ''} ${this.selected === i ? 'sel' : ''}" data-slot="${i}">
            ${tier ? `<img draggable="false" src="${unitImg(tier)}" alt=""><i class="tier t${tier}">${tier}</i>` : ''}
          </div>`).join('')}
        </div>
        <div class="hint-line">${full ? t('slotsFull') : t('dragToMerge')}</div>
        <div class="row">
          <button class="big-btn buy ${full || d.coins < cost ? 'off' : ''}" data-a="buy"><img src="${unitImg(shop)}" alt=""><span>${t('recruit')}<small>${coinStr(cost)}</small></span></button>
          <button class="big-btn ad ${full ? 'off' : ''}" data-a="buyAd">${ICON.ad}<span>${t('recruit')}<small>${t('watchAd')}</small></span></button>
        </div>
      </div>`;
  }

  private renderArsenal(): string {
    const rows: [UpgradeKey, I18nKey, I18nKey, string][] = [
      ['fire', 'upFire', 'upFireD', ICON.fire], ['rate', 'upRate', 'upRateD', ICON.bolt], ['start', 'upStart', 'upStartD', ICON.people], ['income', 'upIncome', 'upIncomeD', ICON.coin],
    ];
    return `
      <div class="panel arsenal">
        <h2>${t('arsenal')}</h2>
        ${rows.map(([k, name, desc, ic]) => {
          const lvl = this.meta.data.upg[k];
          const max = lvl >= UPGRADES[k].max;
          const cost = this.meta.upgradeCost(k);
          return `<div class="upg">
            <div class="upg-ic">${ic}</div>
            <div class="upg-txt"><b>${t(name)}</b><span>${t(desc)}</span><i>${t('lvl')} ${lvl}</i></div>
            <button class="mid-btn ${max || !this.meta.canUpgrade(k) ? 'off' : ''}" data-up="${k}">${max ? t('max') : coinStr(cost)}</button>
          </div>`;
        }).join('')}
      </div>`;
  }

  private renderRewards(): string {
    const d = this.meta.data;
    const avail = this.meta.dailyAvailable();
    const idx = this.meta.dailyIndex();
    const sup = this.platform.supports;
    const scale = 1 + (d.level - 1) * 0.06;
    return `
      <div class="panel rewards">
        <h2>${t('daily')}</h2>
        <div class="days">${DAILY_REWARDS.map((r, i) => {
          const state = i < idx || (!avail && i === idx) ? 'taken' : i === idx && avail ? 'now' : '';
          const label = r.kind === 'coins' ? coinStr(Math.round(r.amount * scale)) : r.kind === 'keys' ? `${ICON.key}<b>${r.amount}</b>` : `<img src="${unitImg(Math.max(1, this.meta.shopTier() + (i >= 5 ? 1 : 0)))}" alt="">×${r.amount}`;
          return `<div class="day ${state}"><span>${t('day')} ${i + 1}</span><div>${label}</div></div>`;
        }).join('')}</div>
        <div class="row">
          <button class="big-btn ${avail ? '' : 'off'}" data-a="daily">${t('claim')}</button>
          <button class="big-btn ad ${avail ? '' : 'off'}" data-a="dailyAd">${ICON.ad}<span>${t('claimX', { x: 2 })}</span></button>
        </div>
        <div class="hint-line">${t('dailyHint')}</div>
        ${sup.group || sup.favorites || sup.invite || sup.leaderboard || sup.share ? `<h2>${t('social')}</h2>` : ''}
        <div class="social">
          ${sup.group ? `<button class="mid-btn wide ${d.social.group ? 'off' : ''}" data-a="group">${ICON.people} ${t('joinGroup')} <small>${coinStr(500)}</small></button>` : ''}
          ${sup.favorites ? `<button class="mid-btn wide ${d.social.fav ? 'off' : ''}" data-a="fav">${ICON.heart} ${t('favorites')} <small>${coinStr(300)}</small></button>` : ''}
          ${sup.invite ? `<button class="mid-btn wide ${d.social.invites >= 10 ? 'off' : ''}" data-a="invite">${ICON.people} ${t('invite')} <small>${coinStr(150)}</small></button>` : ''}
          ${sup.leaderboard ? `<button class="mid-btn wide" data-a="leader">${ICON.trophy} ${t('leaderboard')}</button>` : ''}
          ${sup.share ? `<button class="mid-btn wide" data-a="share">${ICON.share} ${t('share')}</button>` : ''}
        </div>
      </div>`;
  }

  private bindTab() {
    const q = (sel: string) => this.hub.querySelector<HTMLElement>(sel);
    const on = (sel: string, fn: () => void) => {
      const el = q(sel);
      if (el) el.onclick = () => {
        if (el.classList.contains('off')) return;
        this.btnSound();
        fn();
      };
    };
    on('[data-a="play"]', () => this.actions.play());
    on('[data-a="leader"]', () => this.platform.leaderboard(this.meta.data.level - 1));
    on('[data-a="share"]', async () => {
      const ok = await this.platform.share(t('shareText', { n: this.meta.data.level - 1 }));
      if (ok && this.meta.data.social.shares < 5) {
        this.meta.data.social.shares++;
        this.meta.data.coins += 50;
        this.meta.save();
        this.renderHub();
      }
    });
    on('[data-a="invite"]', async () => {
      const ok = await this.platform.invite();
      if (ok && this.meta.data.social.invites < 10) {
        this.meta.data.social.invites++;
        this.meta.data.coins += 150;
        this.meta.save();
        this.audio.coin();
        this.renderHub();
      }
    });
    on('[data-a="group"]', async () => {
      if (await this.platform.joinGroup()) {
        this.meta.data.social.group = 1;
        this.meta.data.coins += 500;
        this.meta.save(true);
        this.audio.coin();
        this.renderHub();
      }
    });
    on('[data-a="fav"]', async () => {
      if (await this.platform.addToFavorites()) {
        this.meta.data.social.fav = 1;
        this.meta.data.coins += 300;
        this.meta.save(true);
        this.audio.coin();
        this.renderHub();
      }
    });
    on('[data-a="daily"]', () => this.claimDaily(1));
    on('[data-a="dailyAd"]', async () => {
      if (await this.rewarded()) this.claimDaily(2);
    });
    on('[data-a="buy"]', () => {
      const slot = this.meta.buyRecruit();
      if (slot >= 0) {
        this.audio.coin();
        this.renderHub();
        this.popSlot(slot);
      }
    });
    on('[data-a="buyAd"]', async () => {
      if (this.meta.freeSlot() < 0) return;
      if (await this.rewarded()) {
        const slot = this.meta.giftUnit(this.meta.shopTier());
        this.meta.save();
        this.renderHub();
        if (slot >= 0) this.popSlot(slot);
      }
    });
    this.hub.querySelectorAll<HTMLElement>('[data-up]').forEach((b) => (b.onclick = () => {
      if (b.classList.contains('off')) return;
      if (this.meta.upgrade(b.dataset.up as UpgradeKey)) {
        this.audio.reward();
        this.renderHub();
      }
    }));
    if (this.tab === 'barracks') this.bindBarracks();
  }

  private claimDaily(mult: number) {
    const r = this.meta.claimDaily(mult);
    if (!r) return;
    this.audio.reward();
    this.toast(r.kind === 'coins' ? `+${fmt(r.amount)} 🪙` : r.kind === 'keys' ? `+${r.amount} 🔑` : `+${r.amount} ${t('recruit')}`);
    this.renderHub();
  }

  private popSlot(slot: number) {
    const el = this.hub.querySelector<HTMLElement>(`[data-slot="${slot}"]`);
    el?.classList.add('pop');
  }

  private bindBarracks() {
    const grid = this.hub.querySelector<HTMLElement>('.grid')!;
    let drag: { from: number; ghost: HTMLElement; sx: number; sy: number; moved: boolean } | null = null;
    const slotAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest('[data-slot]') as HTMLElement | null;
      return el ? Number(el.dataset.slot) : -1;
    };
    grid.onpointerdown = (e) => {
      const slotEl = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null;
      if (!slotEl) return;
      const from = Number(slotEl.dataset.slot);
      if (!this.meta.data.barracks[from]) {
        if (this.selected >= 0) this.dropUnit(this.selected, from);
        return;
      }
      const img = slotEl.querySelector('img');
      const ghost = h(`<div class="drag-ghost"><img src="${img?.getAttribute('src')}" alt=""></div>`);
      ghost.style.left = e.clientX + 'px';
      ghost.style.top = e.clientY + 'px';
      document.body.append(ghost);
      ghost.style.display = 'none';
      drag = { from, ghost, sx: e.clientX, sy: e.clientY, moved: false };
      grid.setPointerCapture(e.pointerId);
    };
    grid.onpointermove = (e) => {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) {
        drag.moved = true;
        drag.ghost.style.display = '';
        this.hub.querySelector(`[data-slot="${drag.from}"]`)?.classList.add('dragging');
      }
      drag.ghost.style.left = e.clientX + 'px';
      drag.ghost.style.top = e.clientY + 'px';
    };
    const end = (e: PointerEvent) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      d.ghost.remove();
      this.hub.querySelector(`[data-slot="${d.from}"]`)?.classList.remove('dragging');
      if (!d.moved) {
        // tap-to-select alternative to drag & drop
        if (this.selected >= 0 && this.selected !== d.from) this.dropUnit(this.selected, d.from);
        else {
          this.selected = this.selected === d.from ? -1 : d.from;
          this.renderHub();
        }
        return;
      }
      const to = slotAt(e.clientX, e.clientY);
      if (to >= 0) this.dropUnit(d.from, to);
    };
    grid.onpointerup = end;
    grid.onpointercancel = end;
  }

  private dropUnit(a: number, b: number) {
    this.selected = -1;
    const r = this.meta.drop(a, b);
    if (r.merged) {
      this.audio.merge();
      if (this.meta.data.settings.vibro) this.platform.vibrate('medium');
    }
    this.renderHub();
    if (r.merged) this.popSlot(b);
    if (r.newMax) this.showNewRank(r.tier);
  }

  showNewRank(tier: number) {
    this.audio.levelUp();
    const def = tierDef(tier);
    const m = this.modal(`
      <div class="rays"></div>
      <h2>${t('newRank')}</h2>
      <img class="rank-img" src="${unitImg(tier)}" alt="">
      <div class="rank-name">${lang === 'ru' ? def.ru : def.en}</div>
      <div class="rank-sub">${t('unitTier')} ${tier} / ${MAX_TIER}</div>
      <button class="big-btn" data-a="ok">${t('claim')}</button>`, 'rank');
    m.querySelector<HTMLElement>('[data-a="ok"]')!.onclick = () => {
      this.btnSound();
      this.closeModal(m);
    };
  }

  showOffline(amount: number) {
    const m = this.modal(`
      <h2>${t('offline')}</h2>
      <div class="big-reward">${coinStr(amount)}</div>
      <p>${t('offlineText')}</p>
      <div class="row">
        <button class="big-btn" data-a="take">${t('claim')}</button>
        <button class="big-btn ad" data-a="take2">${ICON.ad}<span>${t('claimX', { x: 2 })}</span></button>
      </div>`);
    const give = (k: number) => {
      this.meta.data.coins += amount * k;
      this.meta.save(true);
      this.audio.coin();
      this.closeModal(m);
      this.renderHub();
    };
    m.querySelector<HTMLElement>('[data-a="take"]')!.onclick = () => give(1);
    m.querySelector<HTMLElement>('[data-a="take2"]')!.onclick = async () => {
      if (await this.rewarded()) give(2);
    };
  }

  showSettings() {
    const s = this.meta.data.settings;
    const q: [string, I18nKey][] = [['auto', 'qAuto'], ['low', 'qLow'], ['medium', 'qMedium'], ['high', 'qHigh']];
    const m = this.modal(`
      <h2>${t('settings')}</h2>
      <label class="tgl"><span>${t('sound')}</span><input type="checkbox" data-s="sound" ${s.sound ? 'checked' : ''}><i></i></label>
      <label class="tgl"><span>${t('music')}</span><input type="checkbox" data-s="music" ${s.music ? 'checked' : ''}><i></i></label>
      <label class="tgl"><span>${t('vibro')}</span><input type="checkbox" data-s="vibro" ${s.vibro ? 'checked' : ''}><i></i></label>
      <div class="sel"><span>${t('quality')}</span><div>${q.map(([k, l]) => `<button class="chip ${s.quality === k ? 'on' : ''}" data-q="${k}">${t(l)}</button>`).join('')}</div></div>
      <div class="sel"><span>${t('language')}</span><div><button class="chip ${lang === 'ru' ? 'on' : ''}" data-l="ru">RU</button><button class="chip ${lang === 'en' ? 'on' : ''}" data-l="en">EN</button></div></div>
      <a class="mid-btn wide" href="${PLATFORM_CONFIG.supportUrl}" target="_blank" rel="noopener">${t('support')}</a>
      <div class="ver">${t('version')} 1.0.0</div>
      <button class="big-btn" data-a="close">${t('close')}</button>`);
    m.querySelectorAll<HTMLInputElement>('[data-s]').forEach((inp) => (inp.onchange = () => {
      const k = inp.dataset.s as 'sound' | 'music' | 'vibro';
      s[k] = inp.checked;
      this.meta.save();
      this.actions.settingsChanged();
    }));
    m.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => (b.onclick = () => {
      s.quality = b.dataset.q as typeof s.quality;
      this.meta.save(true);
      m.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
      this.toast(lang === 'ru' ? 'Применится после перезапуска' : 'Applies after restart');
    }));
    m.querySelectorAll<HTMLElement>('[data-l]').forEach((b) => (b.onclick = () => {
      s.lang = b.dataset.l as 'ru' | 'en';
      setLang(s.lang);
      this.meta.save();
      this.closeModal(m);
      this.renderHub();
    }));
    m.querySelector<HTMLElement>('[data-a="close"]')!.onclick = () => {
      this.btnSound();
      this.closeModal(m);
    };
  }

  // ------------------------------------------------------------------ HUD
  showHud(w: World) {
    this.hideHub();
    this.hud.classList.remove('hidden');
    this.lastHud = { coins: -1, n: -1, prog: -1, boss: -1, buffs: '' };
    this.hud.innerHTML = `
      <div class="hud-top">
        <div class="pill lvl">${t('level')} <b>${w.spec.level}</b></div>
        <div class="progress"><i></i><b class="skull">${ICON.skull}</b></div>
        <button class="icon-btn" data-a="pause">${ICON.pause}</button>
      </div>
      <div class="hud-row"><div class="pill coins">${coinStr(0)}</div><div class="buffs"></div></div>`;
    this.hud.querySelector<HTMLElement>('[data-a="pause"]')!.onclick = () => {
      this.btnSound();
      this.actions.pause();
    };
    this.squadLabel.classList.remove('hidden');
    this.bossBar.classList.add('hidden');
  }
  hideHud() {
    this.hud.classList.add('hidden');
    this.squadLabel.classList.add('hidden');
    this.bossBar.classList.add('hidden');
    this.hintEl.classList.add('hidden');
  }

  updateHud(w: World, squadScreen: { x: number; y: number; visible: boolean }, bossScreen: { x: number; y: number; visible: boolean } | null, dt = 1 / 60) {
    const L = this.lastHud;
    const coins = Math.floor(w.coins);
    if (coins !== L.coins) {
      L.coins = coins;
      const c = this.hud.querySelector('.coins b');
      if (c) c.textContent = fmt(coins);
    }
    const prog = Math.round(w.progress * 200) / 200;
    if (prog !== L.prog) {
      L.prog = prog;
      const bar = this.hud.querySelector<HTMLElement>('.progress i');
      if (bar) bar.style.width = prog * 100 + '%';
    }
    if (w.n !== L.n) {
      L.n = w.n;
      (this.squadLabel.firstElementChild as HTMLElement).textContent = fmt(w.n);
      this.squadLabel.classList.remove('bump');
      void this.squadLabel.offsetWidth;
      this.squadLabel.classList.add('bump');
    }
    this.squadLabel.style.transform = `translate(${squadScreen.x}px, ${squadScreen.y}px) translate(-50%, -100%)`;
    const buffs: string[] = [];
    if (w.buffAtk > 0) buffs.push(`<span class="buff">${ICON.fire}+${Math.round(w.buffAtk * 100)}%</span>`);
    if (w.buffRate > 0) buffs.push(`<span class="buff">${ICON.bolt}+${Math.round(w.buffRate * 100)}%</span>`);
    if (w.shield > 0) buffs.push(`<span class="buff">${ICON.shield}${w.shield}</span>`);
    const bs = buffs.join('');
    if (bs !== L.buffs) {
      L.buffs = bs;
      const el = this.hud.querySelector('.buffs');
      if (el) el.innerHTML = bs;
    }
    const b = w.boss;
    if (b && b.state !== 'dead') {
      this.bossBar.classList.remove('hidden');
      const k = Math.round((b.hp / b.maxHp) * 1000) / 1000;
      if (k !== L.boss) {
        L.boss = k;
        (this.bossBar.querySelector('.bar i') as HTMLElement).style.width = k * 100 + '%';
        this.bossBar.querySelector('.boss-hp')!.textContent = fmt(Math.ceil(b.hp));
        this.bossBar.querySelector('.boss-name')!.textContent = lang === 'ru' ? b.def.ru : b.def.en;
      }
      if (bossScreen && bossScreen.visible) this.bossBar.style.transform = `translate(${bossScreen.x}px, ${Math.max(70, bossScreen.y)}px) translate(-50%, -100%)`;
    } else this.bossBar.classList.add('hidden');
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.hintEl.classList.add('hidden');
    }
  }

  float(x: number, y: number, text: string, cls = '') {
    const el = h(`<div class="float ${cls}">${text}</div>`);
    const margin = Math.min(110, window.innerWidth * 0.28);
    x = Math.max(margin, Math.min(window.innerWidth - margin, x));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    this.labels.append(el);
    el.addEventListener('animationend', () => el.remove());
    if (this.labels.childElementCount > 40) this.labels.children[1]?.remove();
  }

  /** Tutorial hints are shown once each (bitmask in the save). */
  hint(bit: number, key: I18nKey, seconds = 3.5, hand = false) {
    if (this.meta.data.tut & bit) return false;
    this.meta.data.tut |= bit;
    this.meta.save();
    this.hintEl.querySelector('span')!.textContent = t(key);
    this.hintEl.classList.toggle('with-hand', hand);
    this.hintEl.classList.remove('hidden');
    this.hintTimer = seconds;
    return true;
  }
  hideHint() {
    this.hintTimer = 0;
    this.hintEl.classList.add('hidden');
  }

  bossBanner(name: string, kind = '') {
    // FIBO-generated portrait (public/art/boss_<kind>.jpg) is shown when present
    const img = kind && kind !== 'heavy' ? `<img src="./art/boss_${kind}.jpg" alt="" onerror="this.remove()">` : '';
    const el = h(`<div class="boss-banner">${img}<b>${t('bossIncoming')}</b><span>${name}</span></div>`);
    this.root.append(el);
    setTimeout(() => el.remove(), 2400);
  }

  // ------------------------------------------------------------------ dialogs in a run
  showPause() {
    const s = this.meta.data.settings;
    const m = this.modal(`
      <h2>${t('pause')}</h2>
      <label class="tgl"><span>${t('sound')}</span><input type="checkbox" data-s="sound" ${s.sound ? 'checked' : ''}><i></i></label>
      <label class="tgl"><span>${t('music')}</span><input type="checkbox" data-s="music" ${s.music ? 'checked' : ''}><i></i></label>
      <button class="big-btn" data-a="resume">${t('resume')}</button>
      <div class="row"><button class="mid-btn" data-a="restart">${t('restart')}</button><button class="mid-btn" data-a="menu">${t('toMenu')}</button></div>`);
    m.querySelectorAll<HTMLInputElement>('[data-s]').forEach((inp) => (inp.onchange = () => {
      const k = inp.dataset.s as 'sound' | 'music';
      s[k] = inp.checked;
      this.meta.save();
      this.actions.settingsChanged();
    }));
    m.querySelector<HTMLElement>('[data-a="resume"]')!.onclick = () => {
      this.closeModal(m);
      this.actions.resume();
    };
    m.querySelector<HTMLElement>('[data-a="restart"]')!.onclick = () => {
      this.closeModal(m);
      this.actions.restart();
    };
    m.querySelector<HTMLElement>('[data-a="menu"]')!.onclick = () => {
      this.closeModal(m);
      this.actions.toMenu();
    };
  }

  showBoost(onDone: (drone: boolean) => void) {
    const m = this.modal(`
      <h2>${t('boostTitle')}</h2>
      <div class="boost-ic">${ICON.bolt}</div>
      <p>${t('boostText')}</p>
      <button class="big-btn ad" data-a="yes">${ICON.ad}<span>${t('boostYes')}</span></button>
      <button class="mid-btn wide" data-a="no">${t('boostNo')}</button>`);
    m.querySelector<HTMLElement>('[data-a="yes"]')!.onclick = async () => {
      const ok = await this.rewarded();
      this.closeModal(m);
      onDone(ok);
    };
    m.querySelector<HTMLElement>('[data-a="no"]')!.onclick = () => {
      this.closeModal(m);
      onDone(false);
    };
  }

  showWin(w: World, reward: number, keys: number) {
    this.audio.win();
    const m = this.modal(`
      <div class="rays"></div>
      <h2 class="win">${t('victory')}</h2>
      <div class="stars">${ICON.star}${ICON.star}${ICON.star}</div>
      <div class="res-stats">
        <div><span>${t('survivors')}</span><b>${fmt(w.n)}</b></div>
        <div><span>${t('kills')}</span><b>${fmt(w.kills)}</b></div>
        ${keys ? `<div><span>${t('keys')}</span><b>${ICON.key} +${keys}</b></div>` : ''}
      </div>
      <div class="big-reward">${coinStr(reward)}</div>
      <button class="big-btn ad" data-a="x3">${ICON.ad}<span>${t('claimX', { x: 3 })}</span></button>
      <button class="mid-btn wide" data-a="x1">${t('claim')} ${coinStr(reward)}</button>`, 'result');
    m.querySelector<HTMLElement>('[data-a="x3"]')!.onclick = async () => {
      if (await this.rewarded()) {
        this.closeModal(m);
        this.actions.next(3);
      }
    };
    m.querySelector<HTMLElement>('[data-a="x1"]')!.onclick = () => {
      this.btnSound();
      this.closeModal(m);
      this.actions.next(1);
    };
  }

  showLose(w: World, reward: number, canRevive: boolean) {
    this.audio.lose();
    const m = this.modal(`
      <h2 class="lose">${t('defeat')}</h2>
      <div class="res-stats">
        <div><span>${t('kills')}</span><b>${fmt(w.kills)}</b></div>
        <div><span>${t('earned')}</span><b>${coinStr(reward)}</b></div>
      </div>
      ${canRevive ? `<p>${t('reviveHint')}</p><button class="big-btn ad" data-a="revive">${ICON.ad}<span>${t('revive')}</span></button>` : ''}
      <div class="row"><button class="mid-btn" data-a="retry">${t('retry')}</button><button class="mid-btn" data-a="menu">${t('toMenu')}</button></div>`, 'result');
    const rv = m.querySelector<HTMLElement>('[data-a="revive"]');
    if (rv) rv.onclick = async () => {
      if (await this.rewarded()) {
        this.closeModal(m);
        this.actions.revive();
      }
    };
    m.querySelector<HTMLElement>('[data-a="retry"]')!.onclick = () => {
      this.closeModal(m);
      this.actions.restart();
    };
    m.querySelector<HTMLElement>('[data-a="menu"]')!.onclick = () => {
      this.closeModal(m);
      this.actions.toMenu();
    };
  }

  showChests(onDone: () => void) {
    const d = this.meta.data;
    let opens = Math.min(3, Math.floor(d.keys / 1));
    const base = 40 + d.level * 12;
    const prizes = [1, 1, 1.5, 2, 2, 3, 4, 6, 10].sort(() => Math.random() - 0.5);
    const m = this.modal(`
      <h2>${t('chests')}</h2>
      <div class="hint-line">${t('chestsHint')}</div>
      <div class="keys-left">${ICON.key}<b>${opens}</b></div>
      <div class="chests">${prizes.map((_, i) => `<button class="chest" data-c="${i}">${ICON.chest}</button>`).join('')}</div>
      <button class="big-btn off" data-a="done">${t('next')}</button>`, 'chest-room');
    const doneBtn = m.querySelector<HTMLElement>('[data-a="done"]')!;
    m.querySelectorAll<HTMLElement>('[data-c]').forEach((b) => (b.onclick = () => {
      if (opens <= 0 || b.classList.contains('open')) return;
      opens--;
      d.keys = Math.max(0, d.keys - 1);
      const p = prizes[Number(b.dataset.c)];
      const amount = Math.round(base * p);
      b.classList.add('open');
      if (p >= 10 && this.meta.freeSlot() >= 0) {
        this.meta.giftUnit(this.meta.shopTier() + 1);
        b.innerHTML = `<img src="${unitImg(this.meta.shopTier() + 1)}" alt="">`;
      } else {
        d.coins += amount;
        b.innerHTML = `<span>${coinStr(amount)}</span>`;
      }
      this.audio.coin();
      m.querySelector('.keys-left b')!.textContent = String(opens);
      if (opens <= 0) {
        doneBtn.classList.remove('off');
        this.meta.save(true);
      }
    }));
    doneBtn.onclick = () => {
      if (opens > 0) return;
      this.closeModal(m);
      onDone();
    };
  }
}
