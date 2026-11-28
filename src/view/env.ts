// World dressing: 5 biomes with sky, animated sea/lava/sand, the bridge and distant scenery.
import * as THREE from 'three';
import { ROAD_HALF } from '../sim/config';
import { GeoBuilder } from './geo';
import { roadTexture } from './labels';

export interface Biome {
  ru: string;
  en: string;
  skyTop: number;
  skyHorizon: number;
  skyBottom: number;
  sun: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  fog: number;
  fogNear: number;
  fogFar: number;
  ground: 'water' | 'lava' | 'sand' | 'ice';
  deep: number;
  shallow: number;
  road: string;
  roadLine: string;
  roadEdge: string;
  deck: number;
  rail: number;
  lamp: number;
  decor: 'islands' | 'mesas' | 'city' | 'icebergs' | 'volcano';
  robot: { armor: number; dark: number; visor: number };
  exposure: number;
  /** warm light that follows the squad in dark biomes (candela, 0 = off) */
  squadLight?: number;
}

export const BIOMES: Biome[] = [
  {
    ru: 'Лазурный мост', en: 'Azure Bridge',
    skyTop: 0x2f7fdc, skyHorizon: 0xbfe3ff, skyBottom: 0x8fc8ee, sun: 0xfff1d6, sunIntensity: 2.6, sunDir: [-0.45, 0.85, 0.35],
    hemiSky: 0xcfe8ff, hemiGround: 0x5b6f7f, hemiIntensity: 1.1, fog: 0xa9d6f5, fogNear: 90, fogFar: 330,
    ground: 'water', deep: 0x0a4a86, shallow: 0x1d8ed1, road: '#a3a9b2', roadLine: '#ffffff', roadEdge: '#f2f2f2',
    deck: 0x9aa3ad, rail: 0x3c6f9e, lamp: 0xfff4c8, decor: 'islands', robot: { armor: 0xc8312d, dark: 0x3a2f33, visor: 0xffd23a }, exposure: 1.0,
  },
  {
    ru: 'Багровый каньон', en: 'Crimson Canyon',
    skyTop: 0x5a6fd1, skyHorizon: 0xffc27a, skyBottom: 0xe59a5c, sun: 0xffd2a1, sunIntensity: 2.4, sunDir: [0.55, 0.6, -0.2],
    hemiSky: 0xffe0bd, hemiGround: 0x7a4a2e, hemiIntensity: 1.0, fog: 0xf0b483, fogNear: 80, fogFar: 300,
    ground: 'sand', deep: 0xb8693b, shallow: 0xe3a265, road: '#a9a3a0', roadLine: '#fff4d6', roadEdge: '#ffe08a',
    deck: 0x8f857e, rail: 0x7a3f22, lamp: 0xffd9a0, decor: 'mesas', robot: { armor: 0x7c4bd6, dark: 0x2c2638, visor: 0x7cf9ff }, exposure: 1.0,
  },
  {
    ru: 'Неон-сити', en: 'Neon City',
    skyTop: 0x0a0a2a, skyHorizon: 0x47206e, skyBottom: 0x1a0f3a, sun: 0xb7c8ff, sunIntensity: 1.8, sunDir: [0.3, 0.8, 0.4],
    hemiSky: 0x8f7cff, hemiGround: 0x2b2450, hemiIntensity: 2.0, fog: 0x1d1240, fogNear: 60, fogFar: 260,
    ground: 'water', deep: 0x070718, shallow: 0x1a1550, road: '#4d5164', roadLine: '#59f3ff', roadEdge: '#ff4fd8',
    deck: 0x2b2d38, rail: 0xff3fd2, lamp: 0x6ff7ff, decor: 'city', robot: { armor: 0xff8a1f, dark: 0x2a2430, visor: 0xff3b6b }, exposure: 1.3, squadLight: 70,
  },
  {
    ru: 'Ледяной перевал', en: 'Frozen Pass',
    skyTop: 0x6aa6d8, skyHorizon: 0xeaf6ff, skyBottom: 0xcde6f5, sun: 0xffffff, sunIntensity: 2.3, sunDir: [-0.3, 0.7, 0.6],
    hemiSky: 0xeaf6ff, hemiGround: 0x6d8aa0, hemiIntensity: 1.25, fog: 0xdcefff, fogNear: 70, fogFar: 280,
    ground: 'ice', deep: 0x3f86b8, shallow: 0x9fd7f2, road: '#c9d3dc', roadLine: '#5aa9e6', roadEdge: '#ffffff',
    deck: 0xaebccb, rail: 0x2e5d86, lamp: 0xd8f1ff, decor: 'icebergs', robot: { armor: 0x2c9b5e, dark: 0x1f2b2a, visor: 0xff5a3c }, exposure: 0.95,
  },
  {
    ru: 'Вулкан', en: 'Volcano',
    skyTop: 0x2a0c0c, skyHorizon: 0xa8341c, skyBottom: 0x3a120a, sun: 0xffb37a, sunIntensity: 1.8, sunDir: [0.4, 0.7, -0.5],
    hemiSky: 0xff9a6a, hemiGround: 0x3a160c, hemiIntensity: 1.45, fog: 0x5a1c10, fogNear: 60, fogFar: 240,
    ground: 'lava', deep: 0x3a0a02, shallow: 0xff5a14, road: '#4a4442', roadLine: '#ffb03a', roadEdge: '#ff6a2a',
    deck: 0x3b3431, rail: 0x1f1b1a, lamp: 0xffa04a, decor: 'volcano', robot: { armor: 0x5f6f86, dark: 0x22252b, visor: 0x7cf9ff }, exposure: 1.15, squadLight: 40,
  },
];

const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FS = `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBottom; uniform vec3 uSun; uniform vec3 uSunDir;
varying vec3 vDir;
void main() {
  float y = vDir.y;
  vec3 col = y > 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHorizon, uBottom, pow(clamp(-y, 0.0, 1.0), 0.4));
  float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 600.0) * 4.0 + pow(s, 12.0) * 0.25);
  gl_FragColor = vec4(col, 1.0);
}`;

const SEA_VS = `
uniform float uTime;
varying vec3 vWorld;
varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const SEA_FS = `
uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSunDir; uniform vec3 uSun;
uniform vec3 uFog; uniform float uFogNear; uniform float uFogFar; uniform int uKind; uniform vec3 uCam;
varying vec3 vWorld;
varying float vDepth;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
void main() {
  vec2 p = vWorld.xz;
  vec3 V = normalize(uCam - vWorld);
  vec3 col;
  if (uKind == 0 || uKind == 3) {
    float t = uTime;
    vec2 d1 = vec2(noise(p * 0.08 + t * 0.12) - 0.5, noise(p * 0.08 - t * 0.1 + 7.0) - 0.5);
    vec2 d2 = vec2(noise(p * 0.35 + t * 0.6) - 0.5, noise(p * 0.35 - t * 0.5 + 3.0) - 0.5);
    vec3 N = normalize(vec3((d1.x + d2.x * 0.5) * 0.9, 1.0, (d1.y + d2.y * 0.5) * 0.9));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    col = mix(uDeep, uShallow, 0.35 + 0.65 * fres);
    vec3 H = normalize(normalize(uSunDir) + V);
    float spec = pow(max(dot(N, H), 0.0), 220.0);
    col += uSun * spec * 2.5;
    float foam = smoothstep(0.72, 0.9, fbm(p * 0.25 + t * 0.15));
    col = mix(col, vec3(1.0), foam * 0.18);
    if (uKind == 3) {
      float ice = smoothstep(0.55, 0.6, fbm(p * 0.05));
      col = mix(col, vec3(0.92, 0.97, 1.0), ice * 0.85);
    }
  } else if (uKind == 1) {
    float n = fbm(p * 0.06 + vec2(uTime * 0.02, 0.0));
    float cracks = smoothstep(0.45, 0.55, fbm(p * 0.18 - uTime * 0.03));
    col = mix(uShallow * 1.6, uDeep, cracks);
    col += uShallow * pow(n, 3.0) * 1.2;
  } else {
    float dunes = fbm(p * 0.02) * 0.6 + fbm(p * 0.1) * 0.4;
    col = mix(uDeep, uShallow, dunes);
  }
  float f = smoothstep(uFogNear, uFogFar, vDepth);
  gl_FragColor = vec4(mix(col, uFog, f), 1.0);
}`;

export class Environment {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  private sky: THREE.Mesh;
  private sea: THREE.Mesh;
  private seaMat: THREE.ShaderMaterial;
  biome: Biome;
  private disposables: { dispose(): void }[] = [];

  constructor(private scene: THREE.Scene, biomeIndex: number, length: number, shadows: boolean) {
    this.biome = BIOMES[biomeIndex % BIOMES.length];
    const b = this.biome;
    scene.fog = new THREE.Fog(b.fog, b.fogNear, b.fogFar);
    scene.background = new THREE.Color(b.fog);

    this.hemi = new THREE.HemisphereLight(b.hemiSky, b.hemiGround, b.hemiIntensity);
    this.sun = new THREE.DirectionalLight(b.sun, b.sunIntensity);
    this.sun.position.set(b.sunDir[0] * 50, b.sunDir[1] * 50, b.sunDir[2] * 50);
    if (shadows) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(2048, 2048);
      const sc = this.sun.shadow.camera;
      sc.left = -18; sc.right = 18; sc.top = 30; sc.bottom = -22; sc.near = 1; sc.far = 140;
      this.sun.shadow.bias = -0.0006;
      this.sun.shadow.normalBias = 0.03;
    }
    this.group.add(this.hemi, this.sun, this.sun.target);

    // sky dome
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(b.skyTop) }, uHorizon: { value: new THREE.Color(b.skyHorizon) },
        uBottom: { value: new THREE.Color(b.skyBottom) }, uSun: { value: new THREE.Color(b.sun) },
        uSunDir: { value: new THREE.Vector3(...b.sunDir) },
      },
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);

    // sea / lava / sand
    const kind = { water: 0, lava: 1, sand: 2, ice: 3 }[b.ground];
    this.seaMat = new THREE.ShaderMaterial({
      vertexShader: SEA_VS, fragmentShader: SEA_FS, fog: false,
      uniforms: {
        uTime: { value: 0 }, uDeep: { value: new THREE.Color(b.deep) }, uShallow: { value: new THREE.Color(b.shallow) },
        uSunDir: { value: new THREE.Vector3(...b.sunDir) }, uSun: { value: new THREE.Color(b.sun) },
        uFog: { value: new THREE.Color(b.fog) }, uFogNear: { value: b.fogNear * 0.8 }, uFogFar: { value: b.fogFar },
        uKind: { value: kind }, uCam: { value: new THREE.Vector3() },
      },
    });
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400, 1, 1).rotateX(-Math.PI / 2), this.seaMat);
    this.sea.position.y = b.ground === 'sand' ? -38 : -7;
    this.group.add(this.sea);

    this.buildBridge(length, shadows);
    this.buildDecor(length);
    scene.add(this.group);
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private buildBridge(length: number, shadows: boolean) {
    const b = this.biome;
    const z0 = 60, z1 = -(length + 160);
    const L = z0 - z1;
    const zc = (z0 + z1) / 2;
    const W = ROAD_HALF * 2 + 1.6;
    const roadTex = this.track(roadTexture(b.road, b.roadLine, b.roadEdge));
    roadTex.repeat.set(1, L / 28);
    const roadMat = this.track(new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85, metalness: 0.05 }));
    const concrete = this.track(new THREE.MeshStandardMaterial({ color: b.deck, roughness: 0.9 }));
    const deck = new THREE.Mesh(this.track(new THREE.BoxGeometry(W, 0.9, L)), [concrete, concrete, roadMat, concrete, concrete, concrete]);
    deck.position.set(0, -0.45, zc);
    deck.receiveShadow = shadows;
    this.group.add(deck);
    // girder under the deck
    const girder = new THREE.Mesh(this.track(new THREE.BoxGeometry(W * 0.7, 1.4, L)), this.track(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.deck).multiplyScalar(0.6), roughness: 0.9 })));
    girder.position.set(0, -1.6, zc);
    this.group.add(girder);

    // curbs, rails, posts
    const railMat = this.track(new THREE.MeshStandardMaterial({ color: b.rail, roughness: 0.4, metalness: 0.6 }));
    const curbMat = this.track(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.deck).multiplyScalar(1.15), roughness: 0.8 }));
    for (const side of [-1, 1]) {
      const curb = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.45, 0.28, L)), curbMat);
      curb.position.set(side * (W / 2 - 0.22), 0.14, zc);
      curb.receiveShadow = shadows;
      this.group.add(curb);
      for (const y of [0.62, 1.02]) {
        const rail = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.08, 0.08, L)), railMat);
        rail.position.set(side * (W / 2 - 0.12), y, zc);
        this.group.add(rail);
      }
    }
    const postGeo = this.track(new THREE.BoxGeometry(0.1, 1.05, 0.1));
    const posts = Math.ceil(L / 2.2);
    const postMesh = new THREE.InstancedMesh(postGeo, railMat, posts * 2);
    const m = new THREE.Matrix4();
    let i = 0;
    for (let k = 0; k < posts; k++) {
      const z = z0 - k * 2.2;
      for (const side of [-1, 1]) postMesh.setMatrixAt(i++, m.makeTranslation(side * (W / 2 - 0.12), 0.52, z));
    }
    this.group.add(postMesh);

    // lamps
    const lampB = new GeoBuilder();
    lampB.cyl(0.07, 4.2, 0, 2.1, 0, 0x2e3238).box(0.08, 0.08, 1.1, 0, 4.15, -0.0, 0x2e3238, {}, 0, 0, 0)
      .box(0.5, 0.14, 0.3, 0, 4.1, 0, 0x2e3238).box(0.42, 0.06, 0.24, 0, 4.02, 0, b.lamp, { glow: 3 });
    const lampGeo = this.track(lampB.build());
    const lampMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5, emissive: new THREE.Color(0x000000) }));
    lampMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aGlow;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vG;');
    };
    const lamps = Math.ceil(L / 24);
    const lampMesh = new THREE.InstancedMesh(lampGeo, lampMat, lamps * 2);
    i = 0;
    const q = new THREE.Quaternion();
    for (let k = 0; k < lamps; k++) {
      const z = z0 - 6 - k * 24;
      for (const side of [-1, 1]) {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), side > 0 ? Math.PI / 2 : -Math.PI / 2);
        m.compose(new THREE.Vector3(side * (W / 2 + 0.15), 0, z), q, new THREE.Vector3(1, 1, 1));
        lampMesh.setMatrixAt(i++, m);
      }
    }
    this.group.add(lampMesh);

    // pillars into the water + suspension towers with cables
    const pillarGeo = this.track(new THREE.BoxGeometry(2.2, 40, 2.6));
    const pillarMat = this.track(new THREE.MeshStandardMaterial({ color: new THREE.Color(b.deck).multiplyScalar(0.85), roughness: 0.95 }));
    const nP = Math.ceil(L / 48);
    const pillars = new THREE.InstancedMesh(pillarGeo, pillarMat, nP);
    for (let k = 0; k < nP; k++) pillars.setMatrixAt(k, m.makeTranslation(0, -21.5, z0 - 20 - k * 48));
    this.group.add(pillars);

    const towerB = new GeoBuilder();
    for (const side of [-1, 1]) {
      towerB.box(0.9, 34, 0.9, side * (W / 2 + 0.9), 15, 0, b.rail).box(1.3, 0.8, 1.3, side * (W / 2 + 0.9), 32.2, 0, new THREE.Color(b.rail).multiplyScalar(0.7).getHex());
    }
    // only a high cross beam, well above the gameplay camera so it never hides the road
    towerB.box(W + 3, 0.9, 0.9, 0, 29, 0, b.rail);
    const towerGeo = this.track(towerB.build());
    const towerMat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 }));
    const nT = Math.ceil(L / 150);
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, nT);
    for (let k = 0; k < nT; k++) towers.setMatrixAt(k, m.makeTranslation(0, 0, z0 - 70 - k * 150));
    towers.castShadow = shadows;
    this.group.add(towers);
    // cables: fan from tower tops down to the deck edges
    const cableGeo = this.track(new THREE.CylinderGeometry(0.04, 0.04, 1, 4).translate(0, 0.5, 0));
    const cableMat = this.track(new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.4, metalness: 0.7 }));
    const perTower = 2 * 2 * 6;
    const cables = new THREE.InstancedMesh(cableGeo, cableMat, nT * perTower);
    i = 0;
    const from = new THREE.Vector3(), to = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < nT; k++) {
      const tz = z0 - 70 - k * 150;
      for (const side of [-1, 1]) for (const dirz of [-1, 1]) for (let c = 1; c <= 6; c++) {
        from.set(side * (W / 2 + 0.9), 31.5, tz);
        to.set(side * (W / 2 - 0.1), 1.1, tz + dirz * c * 11);
        dir.subVectors(to, from);
        const len = dir.length();
        q.setFromUnitVectors(up, dir.normalize());
        m.compose(from, q, new THREE.Vector3(1, len, 1));
        cables.setMatrixAt(i++, m);
      }
    }
    this.group.add(cables);
  }

  private buildDecor(length: number) {
    const b = this.biome;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const rnd = mulberry(1234 + length);
    const zFrom = 80, zTo = -(length + 220);
    const place = (mesh: THREE.InstancedMesh, count: number, xMin: number, xMax: number, y: number, sMin: number, sMax: number, yScale = 1) => {
      for (let k = 0; k < count; k++) {
        const side = k % 2 === 0 ? -1 : 1;
        p.set(side * (xMin + rnd() * (xMax - xMin)), y, zFrom + (zTo - zFrom) * (k / count) + rnd() * 20);
        const sc = sMin + rnd() * (sMax - sMin);
        s.set(sc, sc * yScale * (0.7 + rnd() * 0.6), sc);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
        m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
      }
      this.group.add(mesh);
    };
    const n = Math.ceil((zFrom - zTo) / 22);
    if (b.decor === 'islands') {
      const ib = new GeoBuilder();
      ib.hemi(1, 0, 0, 0, 0x4f9a46, {}, 0.6).cyl(1.02, 0.12, 0, 0, 0, 0xe8d39a);
      for (let t = 0; t < 4; t++) {
        const a = t * 1.7, r = 0.45;
        ib.cyl(0.03, 0.55, Math.cos(a) * r, 0.75, Math.sin(a) * r, 0x7a5a3a, {}, 0.15, 0, 0.1);
        ib.cone(0.16, 0.12, Math.cos(a) * r, 1.05, Math.sin(a) * r, 0x2f8a3a);
      }
      const geo = this.track(ib.build());
      const mat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
      place(new THREE.InstancedMesh(geo, mat, n), n, 40, 150, -7.2, 9, 26, 0.9);
    } else if (b.decor === 'mesas') {
      const mb = new GeoBuilder();
      mb.cyl(1, 1, 0, 0.5, 0, 0xb4532b, {}, 0, 0, 0, 'hi').cyl(1.02, 0.16, 0, 0.35, 0, 0xd9884b, {}, 0, 0, 0, 'hi').cyl(1.03, 0.1, 0, 0.75, 0, 0x8f3a1c, {}, 0, 0, 0, 'hi');
      const geo = this.track(mb.build());
      const mat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
      place(new THREE.InstancedMesh(geo, mat, n), n, 34, 140, -38, 10, 26, 3.2);
    } else if (b.decor === 'city') {
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 128;
      const c = cv.getContext('2d')!;
      c.fillStyle = '#0d0f1f'; c.fillRect(0, 0, 64, 128);
      for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) {
        if (Math.random() < 0.45) { c.fillStyle = ['#ffd37a', '#7cf9ff', '#ff6ad5', '#ffffff'][Math.floor(Math.random() * 4)]; c.fillRect(x, y, 4, 4); }
      }
      const tex = this.track(new THREE.CanvasTexture(cv));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(2, 3);
      const mat = this.track(new THREE.MeshStandardMaterial({ color: 0x1a1d33, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.3, roughness: 0.6 }));
      const geo = this.track(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
      place(new THREE.InstancedMesh(geo, mat, n * 2), n * 2, 28, 120, -7, 8, 18, 4.5);
    } else if (b.decor === 'icebergs') {
      const geo = this.track(new THREE.IcosahedronGeometry(1, 0));
      const mat = this.track(new THREE.MeshStandardMaterial({ color: 0xf2fbff, roughness: 0.3, metalness: 0.0, flatShading: true }));
      place(new THREE.InstancedMesh(geo, mat, n), n, 30, 130, -7, 5, 16, 0.8);
      const mgeo = this.track(new THREE.ConeGeometry(1, 1, 6));
      const mmat = this.track(new THREE.MeshStandardMaterial({ color: 0xdfeaf2, roughness: 0.8, flatShading: true }));
      place(new THREE.InstancedMesh(mgeo, mmat, Math.ceil(n / 3)), Math.ceil(n / 3), 160, 260, -7, 40, 70, 0.9);
    } else {
      const vb = new GeoBuilder();
      vb.cone(1, 1, 0, 0.5, 0, 0x2b1a15).cone(0.32, 0.2, 0, 1.0, 0, 0xff6a1a, { glow: 3 });
      const geo = this.track(vb.build());
      const mat = this.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aGlow;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vG;');
      };
      place(new THREE.InstancedMesh(geo, mat, Math.ceil(n / 2)), Math.ceil(n / 2), 50, 170, -8, 22, 50, 0.8);
    }
  }

  update(time: number, camera: THREE.Camera, focusZ: number, focusX: number) {
    this.seaMat.uniforms.uTime.value = time;
    this.seaMat.uniforms.uCam.value.copy(camera.position);
    this.sky.position.copy(camera.position);
    this.sea.position.x = 0;
    this.sea.position.z = Math.round(focusZ / 50) * 50;
    const d = this.biome.sunDir;
    this.sun.position.set(focusX + d[0] * 60, d[1] * 60, focusZ - 8 + d[2] * 60);
    this.sun.target.position.set(focusX * 0.5, 0, focusZ - 8);
  }

  dispose() {
    this.scene.remove(this.group);
    for (const d of this.disposables) d.dispose();
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mt = mesh.material;
        if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
        else mt?.dispose();
      }
    });
    if (this.sun.shadow.map) this.sun.shadow.map.dispose();
  }
}

function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
