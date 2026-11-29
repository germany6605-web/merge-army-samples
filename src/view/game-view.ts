// Scene for one level: reads the World every frame, renders it and turns events into effects.
import * as THREE from 'three';
import { BOSSES, ENEMIES, ROAD_HALF, UNIT_SCALE, tierDef, type EnemyKind } from '../sim/config';
import type { Crate, Gate, GameEvent, Pad, Pickup, World } from '../sim/world';
import { BlobShadows, Crowd } from './crowd';
import { Environment, type Biome } from './env';
import { BulletRenderer, Debris, Particles, Rings, Telegraphs } from './fx';
import { TextPlane, formatNum, rewardIcon, stripeTexture } from './labels';
import { buildBoss, buildDrone, buildMech, crateGeometry, robotGeometry, soldierGeometry, type BossRig } from './models';
import type { Renderer } from './renderer';

interface GateView { gate: Gate; group: THREE.Group; panel: THREE.Mesh; frame: THREE.MeshStandardMaterial; label: TextPlane; version: number; fade: number; color: number }
interface CrateView { crate: Crate; group: THREE.Group; mats: THREE.MeshStandardMaterial[]; label: TextPlane; icon: THREE.Sprite | null; shake: number; hp: number }
interface PadView { pad: Pad; mesh: THREE.Mesh; pop: number }
interface AllyView { root: THREE.Group; legL?: THREE.Object3D; legR?: THREE.Object3D; torso?: THREE.Object3D; rotors?: THREE.Object3D[]; alive: boolean }

const GATE_COLORS = { good: 0x2ea6ff, mul: 0x8a5cff, bad: 0xff3b4a };

export class GameView {
  readonly env: Environment;
  readonly biome: Biome;
  private root = new THREE.Group();
  private soldiers: Crowd;
  private soldierTier: number;
  private enemyCrowds: Record<EnemyKind, Crowd>;
  private blobs: BlobShadows;
  private bullets: BulletRenderer;
  private sparks: Particles;
  private smoke: Particles;
  private debris: Debris;
  private rings: Rings;
  private tele: Telegraphs;
  private gates: GateView[] = [];
  private crates: CrateView[] = [];
  private pads: PadView[] = [];
  private allies = new Map<number, AllyView>();
  private pickups = new Map<Pickup, THREE.Sprite>();
  private bossRig: BossRig | null = null;
  private bossScale = 1;
  private bossDeath = 0;
  private jets: { mesh: THREE.Object3D; t: number; x: number }[] = [];
  private shake = 0;
  time = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private firstFrame = true;
  private tmp = new THREE.Vector3();
  private crateGeo = crateGeometry();
  private stripes = stripeTexture();
  private padTextures = new Map<number, THREE.CanvasTexture>();
  private hitBudget = 0;
  private squadLight: THREE.PointLight | null = null;

  constructor(private r: Renderer, readonly world: World) {
    const spec = world.spec;
    this.env = new Environment(r.scene, spec.biome, spec.length, r.quality.shadows);
    this.biome = this.env.biome;
    r.setExposure(this.biome.exposure);
    r.scene.add(this.root);
    if (this.biome.squadLight) {
      this.squadLight = new THREE.PointLight(0xfff0d8, this.biome.squadLight, 0, 1.7);
      this.root.add(this.squadLight);
    }

    const maxVis = world.maxVis;
    this.soldierTier = world.tier;
    this.soldiers = new Crowd(soldierGeometry(world.tier, tierDef(world.tier).weapon), maxVis, { swing: 0.8, bob: 0.06, hip: 0.42, shoulder: 0.78, roughness: 0.7, glow: 1, rim: 0x3a5a2a });
    this.root.add(this.soldiers.mesh);

    const counts: Record<EnemyKind, number> = { grunt: 0, brute: 0, shield: 0, bomber: 0 };
    for (const e of spec.enemies) counts[e.kind]++;
    counts.grunt += 80;
    counts.brute += 20;
    const look = this.biome.robot;
    this.enemyCrowds = {
      grunt: new Crowd(robotGeometry('grunt', look), Math.max(8, counts.grunt), { swing: 0.7, bob: 0.04, hip: 0.42, shoulder: 0.8, roughness: 0.45, metalness: 0.55, glow: 1.2, rim: 0x5a1a1a }),
      brute: new Crowd(robotGeometry('brute', look), Math.max(4, counts.brute), { swing: 0.55, bob: 0.03, hip: 0.42, shoulder: 0.8, roughness: 0.45, metalness: 0.55, glow: 1.2, rim: 0x5a1a1a }),
      shield: new Crowd(robotGeometry('shield', look), Math.max(4, counts.shield), { swing: 0.6, bob: 0.03, hip: 0.42, shoulder: 0.8, roughness: 0.45, metalness: 0.55, glow: 1.2, rim: 0x5a1a1a }),
      bomber: new Crowd(robotGeometry('bomber', look), Math.max(4, counts.bomber), { swing: 0.9, bob: 0.08, hip: 0.26, shoulder: 0.5, roughness: 0.35, metalness: 0.6, glow: 1.4 }),
    };
    for (const c of Object.values(this.enemyCrowds)) this.root.add(c.mesh);

    this.blobs = new BlobShadows(maxVis + spec.enemies.length + 140);
    this.root.add(this.blobs.mesh);
    this.bullets = new BulletRenderer(1400);
    this.root.add(this.bullets.mesh);
    this.sparks = new Particles(r.quality.name === 'low' ? 500 : 1100, true, 0.15);
    this.smoke = new Particles(r.quality.name === 'low' ? 160 : 360, false, 0.35);
    this.debris = new Debris(r.quality.name === 'low' ? 160 : 360);
    this.rings = new Rings(14);
    this.tele = new Telegraphs();
    this.root.add(this.sparks.mesh, this.smoke.mesh, this.debris.mesh, this.rings.group, this.tele.group);

    for (const g of world.gates) this.gates.push(this.makeGate(g));
    for (const c of world.crates) this.crates.push(this.makeCrate(c));
    for (const p of world.pads) this.pads.push(this.makePad(p));
    // finish line before the boss arena
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 1.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.checker(), transparent: true, opacity: 0.9 }));
    fin.position.set(0, 0.025, -spec.length);
    this.root.add(fin);
  }

  private checker() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 16;
    const g = c.getContext('2d')!;
    for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 8, y * 8, 8, 8); }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  }

  // ------------------------------------------------------------------ builders
  private gateColor(g: Gate): number {
    if (g.op === 'mul') return GATE_COLORS.mul;
    return g.good ? GATE_COLORS.good : GATE_COLORS.bad;
  }

  private makeGate(g: Gate): GateView {
    const group = new THREE.Group();
    const w = g.x1 - g.x0;
    const color = this.gateColor(g);
    const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4, emissive: color, emissiveIntensity: 0.25 });
    const post = new THREE.BoxGeometry(0.22, 2.6, 0.32);
    for (const x of [g.x0 + 0.11, g.x1 - 0.11]) {
      const p = new THREE.Mesh(post, frame);
      p.position.set(x, 1.3, 0);
      p.castShadow = this.r.quality.shadows;
      group.add(p);
    }
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, 0.34), frame);
    top.position.set((g.x0 + g.x1) / 2, 2.6, 0);
    group.add(top);
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, 0.34), frame);
    base.position.set((g.x0 + g.x1) / 2, 0.05, 0);
    group.add(base);
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(w - 0.3, 2.4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    panel.position.set((g.x0 + g.x1) / 2, 1.3, 0);
    panel.renderOrder = 7;
    group.add(panel);
    const label = new TextPlane(Math.min(w - 0.3, 4.8), 2.2, 256, 0.5);
    label.mesh.position.set((g.x0 + g.x1) / 2, 1.4, -0.03);
    label.draw(g.label());
    group.add(label.mesh);
    group.position.z = g.z;
    this.root.add(group);
    return { gate: g, group, panel, frame, label, version: g.version, fade: 1, color };
  }

  private makeCrate(c: Crate): CrateView {
    const group = new THREE.Group();
    const mats: THREE.MeshStandardMaterial[] = [];
    if (c.barrier) {
      const mat = new THREE.MeshStandardMaterial({ map: this.stripes, roughness: 0.6, metalness: 0.2 });
      mats.push(mat);
      this.stripes.repeat.set(3, 1);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(c.w, 1.3, 0.55), mat);
      wall.position.y = 0.65;
      wall.castShadow = this.r.quality.shadows;
      group.add(wall);
      const capMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6 });
      mats.push(capMat);
      for (const x of [-c.w / 2 + 0.15, c.w / 2 - 0.15]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.5, 0.7), capMat);
        p.position.set(x, 0.75, 0);
        group.add(p);
      }
    } else {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
      mats.push(mat);
      const box = new THREE.Mesh(this.crateGeo, mat);
      box.scale.set(c.w, 1.45, 1.45);
      box.castShadow = this.r.quality.shadows;
      box.receiveShadow = this.r.quality.shadows;
      group.add(box);
    }
    const label = new TextPlane(2.4, 1.0, 256, 0.42);
    label.mesh.position.set(0, c.barrier ? 1.95 : 2.15, 0);
    label.draw(formatNum(Math.ceil(c.hp)));
    group.add(label.mesh);
    let icon: THREE.Sprite | null = null;
    if (!c.barrier) {
      icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: rewardIcon(c.reward), depthWrite: false, toneMapped: false }));
      icon.scale.set(1.25, 1.25, 1);
      icon.position.set(0, 3.25, 0);
      icon.renderOrder = 9;
      group.add(icon);
    }
    group.position.set(c.x, 0, c.z);
    this.root.add(group);
    return { crate: c, group, mats, label, icon, shake: 0, hp: c.hp };
  }

  private padTexture(v: number) {
    let t = this.padTextures.get(v);
    if (t) return t;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createLinearGradient(0, 0, 0, 128);
    grd.addColorStop(0, '#5fd0ff'); grd.addColorStop(1, '#1f78d6');
    g.fillStyle = grd;
    g.fillRect(4, 4, 120, 120);
    g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(6, 6, 116, 116);
    g.font = '64px "Russo One", "Arial Black", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 8; g.strokeStyle = '#0b2a55'; g.strokeText('+' + v, 64, 68);
    g.fillStyle = '#fff'; g.fillText('+' + v, 64, 68);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.padTextures.set(v, t);
    return t;
  }

  private makePad(p: Pad): PadView {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.12), [
      this.padSide, this.padSide, this.padSide, this.padSide,
      new THREE.MeshBasicMaterial({ map: this.padTexture(p.value), toneMapped: false }), this.padSide,
    ]);
    mesh.position.set(p.x, 0.62, p.z);
    this.root.add(mesh);
    return { pad: p, mesh, pop: 0 };
  }
  private padSide = new THREE.MeshStandardMaterial({ color: 0x1f78d6, roughness: 0.4, emissive: 0x0c3d7a, emissiveIntensity: 0.5 });

  private ensureAlly(id: number, kind: 'mech' | 'drone'): AllyView {
    let v = this.allies.get(id);
    if (v) return v;
    if (kind === 'mech') {
      const m = buildMech();
      v = { root: m.root, legL: m.legL, legR: m.legR, torso: m.torso, alive: true };
    } else {
      const d = buildDrone();
      v = { root: d.root, rotors: d.rotors, alive: true };
    }
    this.root.add(v.root);
    this.allies.set(id, v);
    this.burst(v.root.position.x, 1, v.root.position.z, 0xffe14d, 30, 6);
    return v;
  }

  // ------------------------------------------------------------------ effects
  burst(x: number, y: number, z: number, color: number, n: number, speed: number, size = 0.35, life = 0.5, grav = 6) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.sparks.spawn(x, y, z, Math.cos(a) * s, Math.sin(e) * s + 1, Math.sin(a) * s, life * (0.6 + Math.random() * 0.6), size, size * 0.2, color, 1, grav, 2, 2.2);
    }
  }
  fireball(x: number, z: number, r: number) {
    const n = Math.min(26, 8 + Math.round(r * 5));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = r * (1 + Math.random() * 2.5);
      this.sparks.spawn(x, 0.6 + Math.random() * r * 0.5, z, Math.cos(a) * s, 1 + Math.random() * r * 2, Math.sin(a) * s, 0.35 + Math.random() * 0.35,
        r * 0.9, r * 0.2, Math.random() < 0.5 ? 0xffa12b : 0xffe26b, 1, -1, 4, 2.6);
    }
    for (let i = 0; i < Math.min(10, 3 + r * 2); i++) {
      this.smoke.spawn(x + (Math.random() - 0.5) * r, 0.8, z + (Math.random() - 0.5) * r, (Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2,
        0.9 + Math.random() * 0.6, r * 0.8, r * 2.2, 0x3b3b40, 0.55, -0.5, 1.2);
    }
    this.rings.spawn(x, z, r * 1.6, 0xffb04a, 0.4);
    this.shake = Math.min(1.2, this.shake + r * 0.12);
  }
  private kill(x: number, z: number, scale: number, kind: string) {
    const look = this.biome.robot;
    const nd = kind === 'brute' ? 7 : 4;
    for (let i = 0; i < nd; i++) this.debris.spawn(x, 0.6 * scale, z, 3.2, i % 2 ? look.armor : look.dark, 0.16 * scale);
    this.burst(x, 0.8 * scale, z, look.visor, kind === 'brute' ? 14 : 7, 5, 0.3, 0.4);
    this.smoke.spawn(x, 0.7, z, 0, 1.2, 0, 0.6, 0.6 * scale, 1.6 * scale, 0x9aa0a8, 0.4, -0.5, 1);
  }

  handle(e: GameEvent) {
    const w = this.world;
    switch (e.t) {
      case 'shot': {
        if (this.hitBudget <= 0) break;
        const n = Math.min(4, e.v ?? 1);
        for (let k = 0; k < n; k++) {
          const i = w.frontOrder[Math.floor(Math.random() * Math.min(w.vis, 24))];
          if (i === undefined || i >= w.vis) continue;
          this.sparks.spawn(w.px[i] + 0.2, 1.05 + w.py[i], w.pz[i] - 0.75, 0, 0, -2, 0.06, 0.45, 0.2, tierDef(w.tier).color, 1, 0, 0, 3);
        }
        break;
      }
      case 'hit':
        if (this.hitBudget-- > 0) this.burst(e.x, e.y ?? 1, e.z, e.s === 'shield' ? 0x7fe1ff : 0xffd27a, 3, 4, 0.22, 0.25, 4);
        break;
      case 'bossHit':
        if (this.hitBudget-- > 0) this.burst(e.x, (e.y ?? 1) + 1, e.z, 0xffe0a0, 3, 6, 0.3, 0.3, 4);
        break;
      case 'kill': this.kill(e.x, e.z, e.v ?? 1, e.s ?? 'grunt'); break;
      case 'soldierDie':
        this.debris.spawn(e.x, 0.6, e.z, 2.4, 0x66773a, 0.12);
        this.smoke.spawn(e.x, 0.6, e.z, 0, 1.4, 0, 0.5, 0.4, 1.1, 0xffffff, 0.55, -0.6, 1.5);
        break;
      case 'gate': {
        const gv = this.gates.find((g) => g.gate.id === e.id);
        const col = gv ? gv.color : 0x2ea6ff;
        this.rings.spawn(this.world.sx, e.z, 4.5, col, 0.5, 1.0);
        this.burst(this.world.sx, 1.2, e.z, (e.v ?? 0) >= 0 ? 0x7fd3ff : 0xff6a6a, 40, 7, 0.35, 0.6, 5);
        break;
      }
      case 'gateHit': {
        const gv = this.gates.find((g) => g.gate.id === e.id);
        if (gv) this.burst(gv.gate.cx + (Math.random() - 0.5) * 3, 1.4 + Math.random(), gv.gate.z, 0xffffff, 2, 3, 0.25, 0.3, 0);
        break;
      }
      case 'pad': {
        const pv = this.pads.find((p) => p.pad.x === e.x && p.pad.z === e.z);
        if (pv) pv.pop = 0.001;
        this.burst(e.x, 0.8, e.z, 0x7fd3ff, 12, 4, 0.3, 0.4, 3);
        break;
      }
      case 'crateHit': case 'barrierHit': {
        const cv = this.crates.find((c) => c.crate.id === e.id);
        if (cv) cv.shake = 0.12;
        if (this.hitBudget-- > 0) this.burst(e.x, e.y ?? 1, e.z, e.t === 'barrierHit' ? 0xffd23a : 0xd9a066, 2, 3, 0.25, 0.3, 6);
        break;
      }
      case 'crateBreak': case 'barrierBreak': {
        const cv = this.crates.find((c) => c.crate.x === e.x && c.crate.z === e.z);
        const colors = e.t === 'barrierBreak' ? [0xf4c20d, 0x1d1d1f] : [0xa26b3b, 0x6d4424];
        for (let i = 0; i < 14; i++) this.debris.spawn(e.x + (Math.random() - 0.5), 0.8, e.z, 5, colors[i % 2], 0.28);
        this.burst(e.x, 1, e.z, 0xffe2a0, 24, 7, 0.4, 0.5, 5);
        this.smoke.spawn(e.x, 0.8, e.z, 0, 1, 0, 0.8, 1.2, 2.6, 0xd8cfc4, 0.45, -0.4, 1);
        this.shake = Math.min(1, this.shake + 0.15);
        if (cv) {
          cv.group.visible = false;
          if (cv.icon && e.t === 'crateBreak') {
            // the icon flies to the squad (pickup)
            const pk = this.world.pickups[this.world.pickups.length - 1];
            if (pk) {
              cv.group.remove(cv.icon);
              cv.icon.position.set(e.x, 3.2, e.z);
              this.root.add(cv.icon);
              this.pickups.set(pk, cv.icon);
              cv.icon = null;
            }
          }
        }
        break;
      }
      case 'contact': this.burst(e.x, 1, e.z, 0xffffff, 10, 5, 0.3, 0.4, 5); break;
      case 'reward': {
        const color = e.s === 'lvl' ? 0xffc21f : e.s === 'atk' ? 0xff5a5a : e.s === 'rate' ? 0xff9a2e : e.s === 'shield' ? 0x5f8cff : 0x7fd3ff;
        this.rings.spawn(w.sx, w.sz, 3 + w.rx, color, 0.6, 0.15);
        this.burst(w.sx, 1.2, w.sz, color, 30, 6, 0.35, 0.7, 4);
        break;
      }
      case 'tier': {
        this.rings.spawn(w.sx, w.sz, 4 + w.rx, 0xffd34d, 0.8, 0.2);
        this.rings.spawn(w.sx, w.sz, 2 + w.rx, 0xffffff, 0.5, 1.2);
        this.burst(w.sx, 1.5, w.sz, 0xffd34d, 60, 8, 0.4, 0.8, 3);
        break;
      }
      case 'explosion': this.fireball(e.x, e.z, e.v ?? 2); break;
      case 'bossAttack': {
        const k = e.s === 'crush' ? 0.3 : 1;
        if (e.s === 'laser') {
          for (let i = 0; i < 30; i++) this.sparks.spawn(e.x + (Math.random() - 0.5) * 1.5, 0.4, e.z + (Math.random() - 0.5) * 20, 0, 3, 0, 0.5, 0.9, 0.2, 0xff3b30, 1, 0, 1, 3);
          this.rings.spawn(e.x, e.z, 3, 0xff3b30, 0.4);
        } else this.fireball(e.x, e.z, e.s === 'crush' ? 1.2 : 2.6);
        this.shake = Math.min(1.5, this.shake + 0.6 * k);
        break;
      }
      case 'bossDie': {
        this.bossDeath = 0.001;
        for (let i = 0; i < 4; i++) setTimeout(() => this.fireball(e.x + (Math.random() - 0.5) * 4, e.z + (Math.random() - 0.5) * 3, 3.5), i * 180);
        for (let i = 0; i < 30; i++) this.debris.spawn(e.x, 2.5, e.z, 7, i % 2 ? this.biome.robot.armor : this.biome.robot.dark, 0.5);
        this.shake = 1.6;
        break;
      }
      case 'spawn':
        if (e.s === 'mech' || e.s === 'drone') break;
        this.burst(e.x, 0.6, e.z, 0xbfe9ff, Math.min(12, 2 + (e.v ?? 1)), 3, 0.3, 0.35, 2);
        break;
      case 'shieldHit': this.rings.spawn(w.sx, w.sz, 2 + w.rx, 0x5f8cff, 0.3, 0.6); break;
      case 'allyDie': this.fireball(e.x, e.z, 3); break;
      case 'airstrike': this.launchJets(); break;
      case 'minions': this.smoke.spawn(e.x, 1, e.z + 2, 0, 1, 0, 0.8, 2, 4, 0x6b6f77, 0.5, -0.3, 1); break;
      case 'revive':
        this.rings.spawn(w.sx, w.sz, 16, 0x7fd3ff, 0.9, 0.3);
        this.burst(w.sx, 1, w.sz, 0x7fd3ff, 80, 10, 0.4, 0.8, 2);
        break;
    }
  }

  private launchJets() {
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0x55632e, metalness: 0.6, roughness: 0.4 });
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.5, 4, 8).rotateX(-Math.PI / 2), mat);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(5, 0.12, 1.4), mat);
      wing.position.z = 0.6;
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1, 0.9), mat);
      tail.position.set(0, 0.5, 1.6);
      g.add(body, wing, tail);
      g.scale.setScalar(1.2);
      this.root.add(g);
      this.jets.push({ mesh: g, t: -i * 0.15, x: (i - 1) * 4 });
    }
  }

  // ------------------------------------------------------------------ per-frame
  update(dt: number, events: GameEvent[]) {
    this.time += dt;
    this.hitBudget = this.r.quality.name === 'low' ? 10 : 24;
    for (const e of events) this.handle(e);
    const w = this.world;

    // soldiers (swap the model when the squad levels up)
    if (w.tier !== this.soldierTier) {
      this.soldierTier = w.tier;
      this.root.remove(this.soldiers.mesh);
      this.soldiers.dispose();
      this.soldiers = new Crowd(soldierGeometry(w.tier, tierDef(w.tier).weapon), w.maxVis, { swing: 0.8, bob: 0.06, hip: 0.42, shoulder: 0.78, roughness: 0.7, glow: 1, rim: 0x3a5a2a });
      this.root.add(this.soldiers.mesh);
    }
    // in the hub the squad idles (gentle sway) instead of freezing mid-stride
    const running = this.menu ? 0.12 : w.phase === 'run' ? 1 : 0.15;
    this.soldiers.begin();
    this.blobs.begin();
    for (let i = 0; i < w.vis; i++) {
      const ph = this.menu ? this.time * 2.2 + i * 0.7 : w.anim[i];
      this.soldiers.push(w.px[i], w.py[i], w.pz[i], 0, UNIT_SCALE, ph, 0, 1, running);
      this.blobs.push(w.px[i], w.pz[i], 0.36 * UNIT_SCALE);
    }
    this.soldiers.end();

    // enemies
    for (const c of Object.values(this.enemyCrowds)) c.begin();
    const near = w.sz + 14, far = w.sz - 95;
    for (const e of w.enemies) {
      if (!e.alive || e.z > near || e.z < far) continue;
      const def = ENEMIES[e.kind];
      const sw = e.active ? 1 : 0.15;
      this.enemyCrowds[e.kind].push(e.x, 0, e.z, Math.PI + Math.sin(e.phase * 0.5) * 0.08, def.scale * 1.2, e.phase, e.flash > 0 ? 1 : 0, e.shield > 0 ? 1 : 0, sw);
      this.blobs.push(e.x, e.z, 0.42 * def.scale);
    }
    for (const c of Object.values(this.enemyCrowds)) c.end();

    // bullets
    this.bullets.begin();
    for (let i = 0; i < 1400; i++) {
      if (!w.bactive[i]) continue;
      const k = w.bkind[i];
      this.bullets.push(w.bx[i], w.by[i], w.bz[i], w.bvx[i], w.bvz[i], w.bcolor[i], w.bsize[i], k === 0 ? 2.2 : 3);
      if ((k === 2 || k === 3) && Math.random() < 0.5) {
        this.smoke.spawn(w.bx[i], w.by[i], w.bz[i] + 0.3, 0, 0.3, 0, 0.4, 0.25, 0.7, 0xcfd3d8, 0.45, -0.2, 2);
      }
    }
    this.bullets.end();

    this.updateGates(dt);
    this.updateCrates(dt);
    this.updatePads(dt);
    this.updateAllies(dt);
    this.updateBoss(dt);
    this.updatePickups();
    this.updateJets(dt);
    this.blobs.end();
    this.tele.update(w.hazards, this.time);
    this.sparks.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
    this.rings.update(dt);
    this.updateCamera(dt);
    this.squadLight?.position.set(w.sx, 6.5, w.sz - 1.5);
    this.env.update(this.time, this.r.camera, w.sz, w.sx);
    this.r.render();
  }

  private updateGates(dt: number) {
    const cam = this.r.camera;
    for (const gv of this.gates) {
      const g = gv.gate;
      if (gv.version !== g.version) {
        gv.version = g.version;
        gv.label.draw(g.label());
        const col = this.gateColor(g);
        if (col !== gv.color) {
          gv.color = col;
          (gv.panel.material as THREE.MeshBasicMaterial).color.setHex(col);
          gv.frame.color.setHex(col);
          gv.frame.emissive.setHex(col);
        }
        gv.group.scale.setScalar(1.06);
      }
      gv.group.scale.lerp(this.tmp.set(1, 1, 1), Math.min(1, dt * 8));
      const pm = gv.panel.material as THREE.MeshBasicMaterial;
      pm.opacity = (0.34 + (g.flash > 0 ? 0.25 : 0)) * gv.fade;
      if (g.passed) {
        gv.fade = Math.max(0, gv.fade - dt * (g.chosen ? 2.5 : 1.5));
        gv.label.mesh.visible = gv.fade > 0.3;
        if (g.chosen) gv.group.position.y = (1 - gv.fade) * 1.5;
        if (gv.fade <= 0) gv.group.visible = false;
      }
      // labels face the camera a bit (readability from the high camera angle)
      gv.label.mesh.rotation.x = Math.atan2(cam.position.y - 1.4, Math.max(1, cam.position.z - g.z)) * 0.6;
    }
  }

  private updateCrates(dt: number) {
    const camQ = this.r.camera.quaternion;
    for (const cv of this.crates) {
      const c = cv.crate;
      if (!cv.group.visible) continue;
      if (!c.alive) {
        cv.group.visible = false;
        continue;
      }
      if (Math.abs(cv.hp - c.hp) > 0.01) {
        cv.hp = c.hp;
        cv.label.draw(formatNum(Math.max(1, Math.ceil(c.hp))));
      }
      const flash = c.flash > 0 ? 0.7 : 0;
      for (const m of cv.mats) {
        m.emissive.setRGB(flash, flash * 0.9, flash * 0.7);
      }
      cv.shake = Math.max(0, cv.shake - dt);
      cv.group.position.x = c.x + (cv.shake > 0 ? (Math.random() - 0.5) * 0.08 : 0);
      cv.label.mesh.quaternion.copy(camQ);
      if (cv.icon) {
        cv.icon.position.y = 3.25 + Math.sin(this.time * 3 + c.id) * 0.12;
      }
    }
  }

  private updatePads(dt: number) {
    for (const pv of this.pads) {
      if (!pv.mesh.visible) continue;
      if (pv.pop > 0) {
        pv.pop += dt * 5;
        pv.mesh.scale.setScalar(1 + pv.pop * 0.6);
        pv.mesh.position.y = 0.62 + pv.pop * 1.4;
        if (pv.pop >= 1) pv.mesh.visible = false;
      } else if (pv.pad.taken) pv.pop = 0.001;
      else pv.mesh.rotation.y = Math.sin(this.time * 2 + pv.pad.z) * 0.2;
    }
  }

  private updateAllies(dt: number) {
    const w = this.world;
    for (const a of w.allies) {
      const v = this.ensureAlly(a.id, a.kind);
      if (!a.alive) {
        if (v.alive) {
          v.alive = false;
          v.root.visible = false;
        }
        continue;
      }
      v.root.position.set(a.x, a.y, a.z);
      if (a.kind === 'mech') {
        const ph = a.anim * 6;
        const amp = w.phase === 'run' ? 0.5 : 0.1;
        if (v.legL) v.legL.rotation.x = Math.sin(ph) * amp;
        if (v.legR) v.legR.rotation.x = -Math.sin(ph) * amp;
        if (v.torso) v.torso.position.y = 1.5 + Math.abs(Math.cos(ph)) * 0.08;
        this.blobs.push(a.x, a.z, 1.3);
        if (a.fireT > 0.13) for (const off of [-0.98, 0.98]) this.sparks.spawn(a.x + off, 2.12, a.z - 1.5, 0, 0, -3, 0.05, 0.7, 0.3, 0xffd34d, 1, 0, 0, 3);
      } else {
        v.root.rotation.z = Math.sin(this.time * 1.7 + a.id) * 0.12;
        if (v.rotors) for (const r of v.rotors) r.rotation.y += dt * 40;
        this.blobs.push(a.x, a.z, 0.7);
      }
    }
  }

  private updateBoss(dt: number) {
    const w = this.world;
    const b = w.boss;
    if (!b) return;
    if (!this.bossRig) {
      this.bossRig = buildBoss(b.kind, this.biome.robot);
      this.bossScale = BOSSES[b.kind].scale;
      this.bossRig.root.scale.setScalar(this.bossScale);
      this.bossRig.root.rotation.y = Math.PI;
      this.root.add(this.bossRig.root);
      this.smoke.spawn(b.x, 2, b.z, 0, 1, 0, 1.2, 4, 9, 0x6b6f77, 0.6, -0.2, 1);
    }
    const rig = this.bossRig;
    rig.root.position.set(b.x, 0, b.z);
    const ph = b.anim * 3.2;
    const walking = b.state === 'walk';
    const legAmp = walking ? 0.45 : 0.05;
    rig.legs.forEach((l, i) => (l.rotation.x = Math.sin(ph + (i % 2) * Math.PI + (i > 1 ? 0.8 : 0)) * legAmp));
    let armL = Math.sin(ph) * 0.3 * (walking ? 1 : 0.2), armR = -armL;
    if (b.state === 'tele') {
      armL = armR = -2.4; // raise
      rig.torso.rotation.x = -0.15;
    } else if (b.state === 'attack') {
      armL = armR = 0.9; // smash
      rig.torso.rotation.x = 0.25;
    } else if (b.state === 'crush') {
      armL = Math.sin(this.time * 9) * 1.2 - 0.4;
      armR = -Math.sin(this.time * 9) * 1.2 - 0.4;
      rig.torso.rotation.x = 0.2;
    } else rig.torso.rotation.x *= 0.9;
    rig.armL.rotation.x += (armL - rig.armL.rotation.x) * Math.min(1, dt * 10);
    rig.armR.rotation.x += (armR - rig.armR.rotation.x) * Math.min(1, dt * 10);
    const flash = b.flash > 0 ? 0.6 : 0;
    for (const m of rig.materials) m.emissive.setRGB(flash, flash * 0.9, flash * 0.8);
    if (rig.core) {
      const pulse = b.state === 'tele' ? 2 + Math.sin(this.time * 30) : 1 + Math.sin(this.time * 4) * 0.2;
      rig.core.scale.setScalar(pulse);
    }
    this.blobs.push(b.x, b.z, BOSSES[b.kind].radius * 1.2);
    if (b.state === 'dead') {
      this.bossDeath += dt;
      rig.root.rotation.x = Math.min(1.4, this.bossDeath * 1.6);
      rig.root.position.y = -this.bossDeath * 1.5;
      if (this.bossDeath > 1.4) rig.root.visible = false;
    }
  }

  private updatePickups() {
    const w = this.world;
    for (const [pk, sprite] of this.pickups) {
      if (!w.pickups.includes(pk)) {
        this.root.remove(sprite);
        this.pickups.delete(pk);
        continue;
      }
      const t = Math.min(1, pk.t);
      const x = pk.x + (w.sx - pk.x) * t;
      const z = pk.z + (w.sz - pk.z) * t;
      sprite.position.set(x, 3.2 * (1 - t) + 1.2 + Math.sin(t * Math.PI) * 2.5, z);
      sprite.scale.setScalar(1.25 + Math.sin(t * Math.PI) * 0.6);
    }
  }

  private updateJets(dt: number) {
    const w = this.world;
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i];
      j.t += dt;
      const t = Math.max(0, j.t);
      j.mesh.position.set(j.x, 16 - t * 2, w.sz + 30 - t * 70);
      j.mesh.visible = j.t > 0;
      if (j.t > 0 && Math.random() < 0.6) this.smoke.spawn(j.mesh.position.x, j.mesh.position.y, j.mesh.position.z + 2.5, 0, 0, 0, 0.6, 0.5, 1.6, 0xffffff, 0.5, 0, 0);
      if (j.t > 2) {
        this.root.remove(j.mesh);
        this.jets.splice(i, 1);
      }
    }
  }

  /** true while the hub is shown: a low cinematic camera with the sky in view */
  menu = false;

  private updateCamera(dt: number) {
    const w = this.world;
    const cam = this.r.camera;
    const aspect = cam.aspect;
    const portrait = aspect < 1;
    let tx: number, ty: number, tz: number, lookX: number, lookY: number, lookZ: number;
    if (this.menu) {
      cam.fov = portrait ? 62 : 48;
      const sway = Math.sin(this.time * 0.25) * 2.2;
      tx = 0.5 + sway * 0.25; ty = 2.4; tz = w.sz + 7;
      lookX = 0.15; lookY = -0.8; lookZ = w.sz - 12;
    } else {
      cam.fov = portrait ? 60 : 50;
      const fov = THREE.MathUtils.degToRad(cam.fov);
      // fit the road width at the squad's depth, then add room for big formations / the boss
      let dist = 6.4 / (Math.tan(fov / 2) * Math.min(aspect, 1.2));
      dist = Math.max(portrait ? 14 : 19, Math.min(26, dist)) + Math.max(0, w.rz - 2) * 0.7 + (w.phase === 'boss' ? 4 : 0);
      const pitch = THREE.MathUtils.degToRad(w.phase === 'boss' ? 36 : 40);
      // place the look point so the squad always sits in the lower part of the frame
      // (works for tall phones and wide desktop / VK iframe screens alike)
      const below = (fov / 2) * (w.phase === 'boss' ? 0.65 : 0.55);
      const H = Math.sin(pitch) * dist, D = Math.cos(pitch) * dist;
      const ahead = Math.max(3, D - H / Math.tan(pitch + below));
      lookX = w.sx * 0.45;
      lookY = 0;
      lookZ = w.sz - ahead;
      tx = lookX; ty = Math.sin(pitch) * dist; tz = lookZ + Math.cos(pitch) * dist;
    }
    cam.updateProjectionMatrix();
    if (this.firstFrame) {
      this.firstFrame = false;
      this.camPos.set(tx, ty, tz);
      this.camLook.set(lookX, lookY, lookZ);
    }
    const k = Math.min(1, dt * 4);
    this.camPos.x += (tx - this.camPos.x) * k;
    this.camPos.y += (ty - this.camPos.y) * k;
    this.camPos.z += (tz - this.camPos.z) * Math.min(1, dt * 10);
    this.camLook.x += (lookX - this.camLook.x) * k;
    this.camLook.y += (lookY - this.camLook.y) * k;
    this.camLook.z += (lookZ - this.camLook.z) * Math.min(1, dt * 10);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * 0.35;
    cam.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z);
    cam.lookAt(this.camLook.x, this.camLook.y, this.camLook.z);
  }

  /** World → CSS pixels (for DOM labels). */
  project(x: number, y: number, z: number, out: { x: number; y: number; visible: boolean }) {
    this.tmp.set(x, y, z).project(this.r.camera);
    out.x = (this.tmp.x * 0.5 + 0.5) * this.r.width;
    out.y = (-this.tmp.y * 0.5 + 0.5) * this.r.height;
    out.visible = this.tmp.z < 1 && this.tmp.z > -1;
    return out;
  }

  dispose() {
    this.env.dispose();
    this.r.scene.remove(this.root);
    this.soldiers.dispose();
    for (const c of Object.values(this.enemyCrowds)) c.dispose();
    for (const g of this.gates) g.label.dispose();
    for (const c of this.crates) c.label.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mt = m.material;
        if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
        else (mt as THREE.Material | undefined)?.dispose();
      }
    });
    this.crateGeo.dispose();
  }
}
