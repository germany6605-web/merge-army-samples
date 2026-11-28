// Procedural low-poly models. Soldiers follow the look of the 10 unit sprites in public/units
// (olive uniform, tan gear, yellow goggles, weapon per tier). Enemies are "scrap robots".
import * as THREE from 'three';
import { GeoBuilder } from './geo';
import type { WeaponKind } from '../sim/config';

export const HIP = 0.42;
export const SHOULDER = 0.78;

const C = {
  olive: 0x7f9c3c,
  oliveDark: 0x5e7a2c,
  tan: 0xd6a967,
  tanDark: 0xa8804a,
  boot: 0x4a3220,
  skin: 0xf1c29b,
  goggle: 0xffc21f,
  metal: 0x34373d,
  metalLight: 0x6b7079,
  wood: 0x8a5a33,
  ghillie: 0x6f7f34,
  ghillie2: 0x8c9a45,
  rocket: 0x55632e,
};

function weapon(b: GeoBuilder, w: WeaponKind) {
  const y = 0.72;
  switch (w) {
    case 'sling':
      b.box(0.04, 0.22, 0.04, 0.16, y, -0.3, C.wood).box(0.16, 0.04, 0.04, 0.16, y + 0.12, -0.3, C.wood);
      break;
    case 'knife':
      b.box(0.05, 0.05, 0.1, 0.17, y, -0.28, C.metal).box(0.03, 0.04, 0.22, 0.17, y, -0.44, 0xd9dee6, { glow: 0.15 });
      break;
    case 'pistol':
      b.box(0.07, 0.12, 0.08, 0.15, y - 0.03, -0.3, C.metal).box(0.07, 0.07, 0.24, 0.15, y + 0.04, -0.38, C.metal);
      break;
    case 'smg':
      b.box(0.08, 0.1, 0.36, 0.15, y, -0.36, C.metal).box(0.05, 0.16, 0.06, 0.15, y - 0.1, -0.34, C.metal).box(0.03, 0.03, 0.14, 0.15, y + 0.02, -0.6, C.metal);
      break;
    case 'rifle':
      b.box(0.08, 0.11, 0.5, 0.15, y, -0.38, C.metal).box(0.06, 0.08, 0.2, 0.15, y - 0.02, -0.08, C.wood)
        .box(0.02, 0.02, 0.18, 0.15, y, -0.72, 0xdfe3ea, { glow: 0.1 }).box(0.05, 0.14, 0.06, 0.15, y - 0.11, -0.4, C.metal);
      break;
    case 'shotgun':
      b.box(0.08, 0.1, 0.56, 0.15, y, -0.4, C.metal).box(0.07, 0.07, 0.16, 0.15, y - 0.07, -0.5, C.wood)
        .box(0.07, 0.09, 0.2, 0.15, y - 0.02, -0.06, C.wood);
      break;
    case 'assault':
      b.box(0.08, 0.12, 0.56, 0.15, y, -0.4, C.metal).box(0.06, 0.06, 0.12, 0.15, y + 0.09, -0.36, C.metal)
        .box(0.05, 0.16, 0.07, 0.15, y - 0.12, -0.38, C.tanDark).box(0.03, 0.03, 0.16, 0.15, y + 0.01, -0.74, C.metal);
      break;
    case 'mg':
      b.box(0.12, 0.14, 0.6, 0.15, y, -0.4, C.metal).cyl(0.035, 0.32, 0.15, y + 0.01, -0.86, C.metal, {}, Math.PI / 2)
        .box(0.12, 0.12, 0.14, 0.04, y - 0.08, -0.36, C.tanDark).box(0.02, 0.14, 0.02, 0.15, y - 0.1, -0.64, C.metal);
      break;
    case 'sniper':
      b.box(0.07, 0.1, 0.7, 0.15, y, -0.46, C.tanDark).cyl(0.025, 0.4, 0.15, y + 0.01, -0.96, C.metal, {}, Math.PI / 2)
        .cyl(0.04, 0.24, 0.15, y + 0.1, -0.42, C.metal, {}, Math.PI / 2).box(0.02, 0.02, 0.02, 0.15, y + 0.1, -0.55, 0x9dff7a, { glow: 1 });
      break;
    case 'rpg':
      b.cyl(0.085, 0.95, 0.17, y + 0.14, -0.22, C.rocket, {}, Math.PI / 2).cyl(0.11, 0.16, 0.17, y + 0.14, -0.74, C.oliveDark, {}, Math.PI / 2)
        .cone(0.1, 0.2, 0.17, y + 0.14, -0.9, 0x8a3b28, {}, -Math.PI / 2).box(0.05, 0.12, 0.06, 0.17, y, -0.25, C.metal);
      break;
  }
}

/** Soldier of a given tier (1..10). Origin at feet, facing -Z. */
export function soldierGeometry(tier: number, w: WeaponKind): THREE.BufferGeometry {
  const b = new GeoBuilder();
  const heavy = tier >= 5;
  // legs (pivot at the hip)
  for (const side of [-1, 1]) {
    b.box(0.15, 0.36, 0.17, side * 0.1, 0.24, 0, C.olive, { leg: side });
    b.box(0.17, 0.1, 0.24, side * 0.1, 0.05, -0.03, C.boot, { leg: side });
    if (heavy) b.box(0.16, 0.09, 0.05, side * 0.1, 0.28, -0.1, C.tan, { leg: side }); // knee pads
  }
  // torso + vest
  b.box(0.38, 0.36, 0.24, 0, 0.6, 0, C.olive);
  b.box(0.42, 0.28, 0.27, 0, 0.62, -0.005, tier >= 2 ? C.tan : C.oliveDark);
  if (tier >= 3) b.box(0.1, 0.1, 0.06, -0.12, 0.6, -0.15, C.tanDark).box(0.1, 0.1, 0.06, 0.03, 0.6, -0.15, C.tanDark);
  b.box(0.4, 0.06, 0.26, 0, 0.44, 0, C.tanDark); // belt
  b.box(0.3, 0.32, 0.14, 0, 0.66, 0.19, tier >= 2 ? C.tanDark : C.oliveDark); // backpack
  // arms reaching forward to the weapon
  b.box(0.11, 0.11, 0.34, 0.17, 0.7, -0.16, C.olive, {}, 0.15);
  b.box(0.11, 0.11, 0.34, -0.1, 0.7, -0.2, C.olive, {}, 0.15, 0.5);
  b.box(0.1, 0.1, 0.1, 0.16, 0.7, -0.33, C.tanDark).box(0.1, 0.1, 0.1, 0.02, 0.7, -0.36, C.tanDark); // gloves
  // head
  b.sphere(0.19, 0, 0.98, 0, C.skin);
  if (tier === 1) {
    b.hemi(0.2, 0, 1.03, 0, C.oliveDark, {}, 0.75); // cap
    b.box(0.22, 0.03, 0.12, 0, 1.05, -0.17, C.oliveDark);
  } else {
    b.hemi(0.225, 0, 1.0, 0, tier === 9 ? C.ghillie : C.olive, {}, 0.95); // helmet
    b.box(0.46, 0.05, 0.46, 0, 1.0, 0, tier === 9 ? C.ghillie : C.oliveDark).box(0.08, 0.06, 0.08, -0.16, 1.16, 0.08, C.tanDark);
    b.box(0.3, 0.08, 0.08, 0, 0.98, -0.18, C.goggle, { glow: 0.55 }); // goggles
    if (tier >= 4) b.box(0.24, 0.12, 0.08, 0, 0.88, -0.16, C.oliveDark); // face mask
  }
  if (tier === 9) {
    // ghillie suit tufts
    const tufts: [number, number, number][] = [[0.2, 0.75, 0.05], [-0.22, 0.62, 0.02], [0.05, 0.86, 0.15], [-0.1, 1.18, 0.02], [0.18, 1.12, -0.05], [0, 0.5, 0.14], [-0.2, 0.9, 0.1]];
    for (const [x, y, z] of tufts) b.box(0.16, 0.12, 0.12, x, y, z, Math.random() < 0.5 ? C.ghillie : C.ghillie2, {}, 0.3, 0.6, 0.2);
  }
  if (tier >= 8) b.box(0.08, 0.2, 0.06, -0.21, 0.66, -0.02, C.tanDark); // ammo
  weapon(b, w);
  return b.build();
}

export interface RobotLook {
  armor: number;
  dark: number;
  visor: number;
}

/** Scrap-robot grunt (scale it up for brutes). */
export function robotGeometry(kind: 'grunt' | 'brute' | 'shield' | 'bomber', look: RobotLook): THREE.BufferGeometry {
  const b = new GeoBuilder();
  if (kind === 'bomber') {
    b.sphere(0.36, 0, 0.5, 0, 0x2a2c31).torus(0.33, 0, 0.5, 0, look.armor, {}, Math.PI / 2, 0, 0, 1.6);
    b.cyl(0.05, 0.2, 0, 0.92, 0, 0x6b6f77).sphere(0.07, 0, 1.04, 0, 0xff5a1f, { glow: 2.2 });
    b.box(0.22, 0.07, 0.06, 0, 0.56, -0.34, look.visor, { glow: 1.6 });
    for (const side of [-1, 1]) b.box(0.1, 0.26, 0.12, side * 0.17, 0.13, 0, look.dark, { leg: side });
    return b.build();
  }
  for (const side of [-1, 1]) {
    b.box(0.15, 0.34, 0.17, side * 0.12, 0.25, 0, look.dark, { leg: side });
    b.box(0.19, 0.09, 0.25, side * 0.12, 0.045, -0.03, 0x24262b, { leg: side });
    b.box(0.12, 0.38, 0.13, side * 0.32, 0.6, 0, look.dark, { leg: side * 2 }); // arms
    b.box(0.16, 0.12, 0.16, side * 0.32, 0.38, -0.02, 0x2a2c31, { leg: side * 2 }); // claws
  }
  b.box(0.5, 0.42, 0.34, 0, 0.64, 0, look.armor);
  b.box(0.32, 0.2, 0.06, 0, 0.66, -0.18, look.dark);
  b.box(0.2, 0.06, 0.04, 0, 0.7, -0.215, look.visor, { glow: 0.9 }); // chest light
  b.box(0.36, 0.26, 0.3, 0, 1.0, 0, look.armor);
  b.box(0.28, 0.07, 0.05, 0, 1.02, -0.16, look.visor, { glow: 2.0 }); // visor
  b.cyl(0.015, 0.2, 0.1, 1.22, 0.05, 0x8b9099).sphere(0.035, 0.1, 1.33, 0.05, look.visor, { glow: 1.6 });
  if (kind === 'brute') {
    for (const side of [-1, 1]) b.box(0.24, 0.12, 0.3, side * 0.34, 0.86, 0, look.dark).cone(0.06, 0.14, side * 0.34, 0.98, 0, 0x8b9099);
    b.box(0.54, 0.1, 0.36, 0, 0.44, 0, 0x2a2c31);
  }
  if (kind === 'shield') {
    // riot shield in front, part=1 so it can be hidden when destroyed
    b.box(0.72, 0.86, 0.06, 0, 0.62, -0.36, 0x9fb4c8, { part: 1 });
    b.box(0.74, 0.06, 0.08, 0, 1.05, -0.36, 0x5c6b7a, { part: 1 }).box(0.74, 0.06, 0.08, 0, 0.19, -0.36, 0x5c6b7a, { part: 1 });
    b.box(0.5, 0.05, 0.02, 0, 0.72, -0.4, 0x7fe1ff, { part: 1, glow: 1.4 });
  }
  return b.build();
}

/** Ally mech (bigger, olive & gold). Returns rig parts for simple animation. */
export function buildMech(): { root: THREE.Group; legL: THREE.Object3D; legR: THREE.Object3D; torso: THREE.Object3D } {
  const mat = glowMaterial(0.42, 0.55);
  const root = new THREE.Group();
  const mk = (fn: (b: GeoBuilder) => void) => {
    const b = new GeoBuilder();
    fn(b);
    const m = new THREE.Mesh(b.build(), mat);
    m.castShadow = true;
    return m;
  };
  const legL = new THREE.Group();
  const legR = new THREE.Group();
  for (const [g, side] of [[legL, -1], [legR, 1]] as [THREE.Group, number][]) {
    g.position.set(side * 0.55, 1.4, 0);
    g.add(mk((b) => b.box(0.42, 0.8, 0.5, 0, -0.4, 0, 0x55632e).box(0.36, 0.7, 0.42, 0, -1.0, 0.05, 0xc9a23a).box(0.56, 0.18, 0.8, 0, -1.32, -0.1, 0x2c2f34)));
    root.add(g);
  }
  const torso = new THREE.Group();
  torso.position.y = 1.5;
  torso.add(mk((b) => {
    b.box(1.5, 0.9, 1.1, 0, 0.45, 0, 0xc9a23a).box(1.1, 0.55, 0.2, 0, 0.5, -0.6, 0x55632e);
    b.box(0.7, 0.16, 0.06, 0, 0.62, -0.72, 0x7cf9ff, { glow: 2.2 });
    b.box(0.6, 0.45, 0.6, 0, 1.12, 0.05, 0x55632e).box(0.5, 0.12, 0.05, 0, 1.15, -0.27, 0xffd34d, { glow: 2.4 });
    for (const side of [-1, 1]) {
      b.box(0.42, 0.42, 0.9, side * 0.98, 0.55, -0.2, 0x2c2f34);
      b.cyl(0.1, 0.9, side * 0.98, 0.62, -1.0, 0x3a3d42, {}, Math.PI / 2).cyl(0.13, 0.12, side * 0.98, 0.62, -1.45, 0xffd34d, { glow: 1.5 }, Math.PI / 2);
    }
    b.box(0.3, 0.3, 0.2, 0.4, 0.95, 0.55, 0x55632e).cyl(0.03, 0.5, 0.45, 1.3, 0.55, 0x9aa0a8);
  }));
  root.add(torso);
  return { root, legL, legR, torso };
}

export function buildDrone(): { root: THREE.Group; rotors: THREE.Object3D[] } {
  const mat = glowMaterial(0.4, 0.6);
  const root = new THREE.Group();
  const b = new GeoBuilder();
  b.box(0.7, 0.22, 0.9, 0, 0, 0, 0x55632e).box(0.5, 0.12, 0.3, 0, -0.14, -0.2, 0x2c2f34).box(0.3, 0.06, 0.04, 0, 0, -0.46, 0x7cf9ff, { glow: 2.5 });
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.box(0.08, 0.06, 0.8, x / 2, 0, z / 2, 0x2c2f34, {}, 0, Math.atan2(x, z));
  b.cyl(0.06, 0.4, 0.3, -0.22, -0.1, 0x3a3d42, {}, Math.PI / 2).cyl(0.06, 0.4, -0.3, -0.22, -0.1, 0x3a3d42, {}, Math.PI / 2);
  const body = new THREE.Mesh(b.build(), mat);
  root.add(body);
  const rotors: THREE.Object3D[] = [];
  const rb = new GeoBuilder();
  rb.box(0.9, 0.02, 0.08, 0, 0, 0, 0xcfd6de).cyl(0.06, 0.08, 0, 0, 0, 0x2c2f34);
  const rg = rb.build();
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
    const r = new THREE.Mesh(rg, mat);
    r.position.set(x, 0.12, z);
    root.add(r);
    rotors.push(r);
  }
  return { root, rotors };
}

export interface BossRig {
  root: THREE.Group;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legs: THREE.Object3D[];
  core: THREE.Mesh | null;
  materials: THREE.MeshStandardMaterial[];
}

/** Standard material that also renders the per-vertex aGlow attribute as emission (visors, cores, lights). */
export function glowMaterial(roughness: number, metalness: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlowV;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlowV = aGlow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlowV;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlowV;');
  };
  m.customProgramCacheKey = () => 'glow-v1';
  return m;
}

const lighten = (hex: number, k: number) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), k).getHex();

/** Bosses: heavy droid, colossus, crab tank, titan. Unit size (scaled by the view). */
export function buildBoss(kind: string, look: RobotLook): BossRig {
  const mat = glowMaterial(0.38, 0.62);
  const mk = (fn: (b: GeoBuilder) => void) => {
    const b = new GeoBuilder();
    fn(b);
    const m = new THREE.Mesh(b.build(), mat);
    m.castShadow = true;
    return m;
  };
  const root = new THREE.Group();
  const torso = new THREE.Group();
  const head = new THREE.Group();
  const armL = new THREE.Group();
  const armR = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  let core: THREE.Mesh | null = null;
  const A = look.armor, D = look.dark, V = look.visor;
  const AL = lighten(A, 0.25); // highlight plates
  const M = 0x8a919c; // bare metal
  const J = 0x2a2d33; // joints

  if (kind === 'crab') {
    torso.position.y = 0.8;
    torso.add(mk((b) => {
      b.box(1.8, 0.5, 1.4, 0, 0.1, 0, A).box(1.5, 0.12, 1.2, 0, 0.42, 0, AL).box(1.2, 0.3, 0.9, 0, 0.6, 0.05, D);
      b.box(1.0, 0.1, 0.05, 0, 0.16, -0.72, V, { glow: 2.4 }).box(0.25, 0.1, 0.05, -0.6, 0.16, -0.72, V, { glow: 2.4 }).box(0.25, 0.1, 0.05, 0.6, 0.16, -0.72, V, { glow: 2.4 });
      b.cyl(0.32, 0.3, 0, 0.88, 0.05, AL).cyl(0.2, 0.12, 0, 1.08, 0.05, D);
      for (const side of [-1, 1]) b.box(0.08, 0.3, 1.2, side * 0.92, 0.1, 0, M).sphere(0.1, side * 0.5, 0.75, -0.42, V, { glow: 2.2 });
    }));
    for (const side of [-1, 1]) {
      const arm = side < 0 ? armL : armR;
      arm.position.set(side * 0.55, 0.8 + 0.95, 0.05);
      arm.add(mk((b) => {
        b.box(0.36, 0.34, 0.55, 0, 0, 0, D).box(0.3, 0.08, 0.5, 0, 0.2, 0, AL);
        b.cyl(0.12, 1.25, 0, 0.02, -0.8, M, {}, Math.PI / 2, 0, 0, 'hi').cyl(0.16, 0.25, 0, 0.02, -0.3, J, {}, Math.PI / 2, 0, 0, 'hi');
        b.cyl(0.15, 0.14, 0, 0.02, -1.42, V, { glow: 2.4 }, Math.PI / 2, 0, 0, 'hi');
      }));
    }
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const k = (i % 3) - 1;
      const leg = new THREE.Group();
      leg.position.set(side * 0.85, 0.8, k * 0.48);
      leg.add(mk((b) => b
        .box(0.75, 0.16, 0.16, side * 0.36, 0.12, 0, D, {}, 0, 0, side * -0.5)
        .sphere(0.12, side * 0.72, 0.32, 0, J)
        .box(0.14, 0.78, 0.14, side * 0.82, -0.32, 0, A, {}, 0, 0, side * 0.25)
        .cone(0.08, 0.2, side * 0.92, -0.76, 0, M, {}, Math.PI)));
      legs.push(leg);
      root.add(leg);
    }
    root.add(torso, armL, armR);
    return { root, torso, head, armL, armR, legs, core, materials: [mat] };
  }

  const tall = kind === 'titan';
  const bulky = kind === 'colossus';
  const hip = tall ? 1.2 : 1.0;
  const w = bulky ? 1.35 : 1.05;
  const h = tall ? 1.15 : 0.9;
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * (bulky ? 0.42 : 0.35), hip, 0);
    leg.add(mk((b) => b
      .cyl(0.17, hip * 0.5, 0, -hip * 0.25, 0, J)
      .box(0.36, hip * 0.36, 0.3, 0, -hip * 0.22, -0.04, A)
      .sphere(0.17, 0, -hip * 0.52, 0, M)
      .box(0.32, hip * 0.42, 0.36, 0, -hip * 0.76, 0, A)
      .box(0.26, hip * 0.2, 0.06, 0, -hip * 0.72, -0.2, AL)
      .box(0.44, 0.16, 0.62, 0, -hip + 0.08, -0.08, J)));
    legs.push(leg);
    root.add(leg);
  }
  torso.position.y = hip;
  torso.add(mk((b) => {
    b.cyl(w * 0.32, 0.3, 0, 0.12, 0, J); // waist
    b.box(w, h * 0.72, 0.78, 0, h * 0.62, 0, A); // chest
    b.box(w * 0.86, h * 0.36, 0.1, 0, h * 0.66, -0.42, AL); // chest plate
    b.box(w * 0.12, h * 0.46, 0.06, -w * 0.38, h * 0.6, -0.44, V, { glow: 0.8 }).box(w * 0.12, h * 0.46, 0.06, w * 0.38, h * 0.6, -0.44, V, { glow: 0.8 });
    b.box(w * 0.62, h * 0.2, 0.7, 0, h * 0.2, 0, D); // abdomen
    b.box(w * 0.9, 0.06, 0.05, 0, h * 0.28, -0.36, V, { glow: 0.8 });
    b.box(w * 0.5, h * 0.4, 0.3, 0, h * 0.68, 0.48, D); // back reactor
    b.cyl(0.08, 0.5, -w * 0.18, h * 1.0, 0.5, M).cyl(0.08, 0.5, w * 0.18, h * 1.0, 0.5, M);
    for (const side of [-1, 1]) {
      b.sphere(bulky ? 0.36 : 0.28, side * (w / 2 + 0.12), h * 0.92, 0, AL); // shoulder pads
      if (bulky) b.cone(0.09, 0.34, side * (w / 2 + 0.16), h * 1.26, 0, M).cone(0.07, 0.24, side * (w / 2 + 0.36), h * 1.1, 0, M, {}, 0, 0, -side * 0.8);
    }
  }));
  core = new THREE.Mesh(new THREE.SphereGeometry(0.18, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(V).multiplyScalar(1.4), toneMapped: false }));
  core.position.set(0, h * 0.66, -0.49);
  torso.add(core);
  head.position.y = h + 0.05;
  head.add(mk((b) => {
    b.box(0.54, 0.4, 0.5, 0, 0.2, 0, A).box(0.6, 0.1, 0.56, 0, 0.42, 0, AL);
    b.box(0.44, 0.1, 0.06, 0, 0.22, -0.26, V, { glow: 2.6 });
    b.box(0.2, 0.16, 0.12, 0, 0.06, -0.24, J);
    b.cyl(0.02, 0.34, 0.18, 0.62, 0, M).sphere(0.05, 0.18, 0.8, 0, V, { glow: 2.4 });
    if (tall) b.cone(0.16, 0.3, 0, 0.62, 0.05, AL);
  }));
  torso.add(head);
  for (const side of [-1, 1]) {
    const arm = side < 0 ? armL : armR;
    arm.position.set(side * (w / 2 + 0.22), h * 0.88, 0);
    arm.add(mk((b) => {
      b.sphere(0.18, 0, 0, 0, J).cyl(0.13, 0.5, 0, -0.3, 0, M);
      b.box(0.3, 0.5, 0.32, 0, -0.66, 0, A).box(0.32, 0.12, 0.34, 0, -0.44, 0, AL);
      if (tall && side > 0) {
        b.cyl(0.11, 0.7, 0, -1.0, -0.22, M, {}, 0.6, 0, 0, 'hi').cyl(0.15, 0.12, 0, -1.25, -0.5, V, { glow: 2.4 }, 0.6, 0, 0, 'hi');
      } else {
        const f = bulky ? 0.56 : 0.4;
        b.box(f, f * 0.85, f, 0, -1.0, 0, J).box(f * 0.9, 0.08, f * 0.4, 0, -0.98, -f * 0.45, V, { glow: 1.6 });
      }
    }));
    torso.add(arm);
  }
  root.add(torso);
  return { root, torso, head, armL, armR, legs, core, materials: [mat] };
}

/** Wooden/metal crate geometry. */
export function crateGeometry(): THREE.BufferGeometry {
  const b = new GeoBuilder();
  b.box(1, 1, 1, 0, 0.5, 0, 0xa26b3b);
  for (const y of [0.06, 0.94]) b.box(1.04, 0.1, 1.04, 0, y, 0, 0x6d4424);
  for (const x of [-0.47, 0.47]) for (const z of [-0.47, 0.47]) b.box(0.1, 1.02, 0.1, x, 0.5, z, 0x6d4424);
  b.box(0.1, 1.2, 0.04, 0, 0.5, -0.51, 0x6d4424, {}, 0, 0, 0.78).box(0.1, 1.2, 0.04, 0, 0.5, -0.51, 0x6d4424, {}, 0, 0, -0.78);
  return b.build();
}
