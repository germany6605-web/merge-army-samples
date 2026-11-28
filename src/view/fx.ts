// Visual effects: billboard particles (sparks, fire, smoke), physical debris, shock rings,
// projectile rendering and boss attack telegraphs.
import * as THREE from 'three';

const PARTICLE_VS = `
attribute vec3 iPos;
attribute vec4 iCol;
attribute float iSize;
varying vec4 vCol;
varying vec2 vUv;
void main() {
  vCol = iCol;
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * iSize;
  gl_Position = projectionMatrix * mv;
}`;
const PARTICLE_FS = `
varying vec4 vCol;
varying vec2 vUv;
uniform float uSoft;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, uSoft, d);
  if (a <= 0.003) discard;
  gl_FragColor = vec4(vCol.rgb, vCol.a * a);
}`;

export class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private max: number;
  private px: Float32Array; private py: Float32Array; private pz: Float32Array;
  private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private life: Float32Array; private maxLife: Float32Array;
  private size0: Float32Array; private size1: Float32Array;
  private grav: Float32Array; private drag: Float32Array;
  private cr: Float32Array; private cg: Float32Array; private cb: Float32Array; private ca: Float32Array;
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private aSize: THREE.InstancedBufferAttribute;
  private geo: THREE.InstancedBufferGeometry;

  constructor(max: number, additive: boolean, soft = 0.2) {
    this.max = max;
    const f = () => new Float32Array(max);
    this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.life = f(); this.maxLife = f(); this.size0 = f(); this.size1 = f(); this.grav = f(); this.drag = f();
    this.cr = f(); this.cg = f(); this.cb = f(); this.ca = f();
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iSize', this.aSize);
    geo.instanceCount = 0;
    this.geo = geo;
    const mat = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VS,
      fragmentShader: PARTICLE_FS,
      uniforms: { uSoft: { value: soft } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 5 : 4;
  }

  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number,
    s0: number, s1: number, color: number, alpha = 1, grav = 0, drag = 0, intensity = 1) {
    let i = this.n;
    if (i >= this.max) {
      i = Math.floor(Math.random() * this.max); // overwrite a random old particle
    } else this.n++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size0[i] = s0; this.size1[i] = s1;
    this.grav[i] = grav; this.drag[i] = drag;
    this.cr[i] = ((color >> 16) & 255) / 255 * intensity;
    this.cg[i] = ((color >> 8) & 255) / 255 * intensity;
    this.cb[i] = (color & 255) / 255 * intensity;
    this.ca[i] = alpha;
  }

  update(dt: number) {
    const P = this.aPos.array as Float32Array, Cc = this.aCol.array as Float32Array, S = this.aSize.array as Float32Array;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;
      const k = 1 - this.drag[i] * dt;
      this.vx[i] *= k; this.vy[i] = this.vy[i] * k - this.grav[i] * dt; this.vz[i] *= k;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      if (this.py[i] < 0.02 && this.grav[i] > 0) { this.py[i] = 0.02; this.vy[i] *= -0.3; }
      const t = 1 - this.life[i] / this.maxLife[i];
      // compact live particles to the front
      if (w !== i) {
        this.px[w] = this.px[i]; this.py[w] = this.py[i]; this.pz[w] = this.pz[i];
        this.vx[w] = this.vx[i]; this.vy[w] = this.vy[i]; this.vz[w] = this.vz[i];
        this.life[w] = this.life[i]; this.maxLife[w] = this.maxLife[i];
        this.size0[w] = this.size0[i]; this.size1[w] = this.size1[i];
        this.grav[w] = this.grav[i]; this.drag[w] = this.drag[i];
        this.cr[w] = this.cr[i]; this.cg[w] = this.cg[i]; this.cb[w] = this.cb[i]; this.ca[w] = this.ca[i];
      }
      P[w * 3] = this.px[w]; P[w * 3 + 1] = this.py[w]; P[w * 3 + 2] = this.pz[w];
      Cc[w * 4] = this.cr[w]; Cc[w * 4 + 1] = this.cg[w]; Cc[w * 4 + 2] = this.cb[w];
      Cc[w * 4 + 3] = this.ca[w] * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9);
      S[w] = this.size0[w] + (this.size1[w] - this.size0[w]) * t;
      w++;
    }
    this.n = w;
    this.geo.instanceCount = w;
    this.aPos.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }

  clear() {
    this.n = 0;
    this.geo.instanceCount = 0;
  }
}

/** Physical chunks (robot parts, crate planks, rubble). */
export class Debris {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private max: number;
  private d: Float32Array; // x y z vx vy vz rx ry rz wx wy wz life size
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  constructor(max: number) {
    this.max = max;
    this.d = new Float32Array(max * 14);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 });
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = false;
  }
  spawn(x: number, y: number, z: number, power: number, color: number, size: number) {
    const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    const o = i * 14;
    const a = Math.random() * Math.PI * 2;
    const sp = power * (0.4 + Math.random() * 0.8);
    this.d[o] = x; this.d[o + 1] = y; this.d[o + 2] = z;
    this.d[o + 3] = Math.cos(a) * sp; this.d[o + 4] = 2 + Math.random() * power * 1.3; this.d[o + 5] = Math.sin(a) * sp - power * 0.3;
    this.d[o + 6] = Math.random() * 6; this.d[o + 7] = Math.random() * 6; this.d[o + 8] = Math.random() * 6;
    this.d[o + 9] = (Math.random() - 0.5) * 16; this.d[o + 10] = (Math.random() - 0.5) * 16; this.d[o + 11] = (Math.random() - 0.5) * 16;
    this.d[o + 12] = 1.1 + Math.random() * 0.8;
    this.d[o + 13] = size * (0.6 + Math.random() * 0.7);
    this.mesh.setColorAt(i, this.c.setHex(color));
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt: number) {
    let w = 0;
    const d = this.d;
    for (let i = 0; i < this.n; i++) {
      const o = i * 14;
      d[o + 12] -= dt;
      if (d[o + 12] <= 0) continue;
      d[o + 4] -= 18 * dt;
      d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      if (d[o + 1] < d[o + 13] * 0.5) {
        d[o + 1] = d[o + 13] * 0.5;
        d[o + 4] *= -0.35; d[o + 3] *= 0.6; d[o + 5] *= 0.6;
        d[o + 9] *= 0.6; d[o + 10] *= 0.6; d[o + 11] *= 0.6;
      }
      d[o + 6] += d[o + 9] * dt; d[o + 7] += d[o + 10] * dt; d[o + 8] += d[o + 11] * dt;
      if (w !== i) {
        d.copyWithin(w * 14, o, o + 14);
        if (this.mesh.instanceColor) {
          const ca = this.mesh.instanceColor.array as Float32Array;
          ca[w * 3] = ca[i * 3]; ca[w * 3 + 1] = ca[i * 3 + 1]; ca[w * 3 + 2] = ca[i * 3 + 2];
        }
      }
      const wo = w * 14;
      const life = d[wo + 12];
      const sc = d[wo + 13] * Math.min(1, life * 2.5);
      this.e.set(d[wo + 6], d[wo + 7], d[wo + 8]);
      this.q.setFromEuler(this.e);
      this.p.set(d[wo], d[wo + 1], d[wo + 2]);
      this.s.set(sc, sc, sc);
      this.m.compose(this.p, this.q, this.s);
      this.m.toArray(this.mesh.instanceMatrix.array, w * 16);
      w++;
    }
    this.n = w;
    this.mesh.count = w;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
  clear() {
    this.n = 0;
    this.mesh.count = 0;
  }
}

/** Expanding shock rings on the road. */
export class Rings {
  private pool: { mesh: THREE.Mesh; t: number; dur: number; r: number }[] = [];
  readonly group = new THREE.Group();
  constructor(n: number) {
    const geo = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < n; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.pool.push({ mesh, t: 0, dur: 0, r: 1 });
    }
  }
  spawn(x: number, z: number, r: number, color: number, dur = 0.45, y = 0.08) {
    const it = this.pool.find((p) => !p.mesh.visible) ?? this.pool[0];
    it.mesh.visible = true;
    it.mesh.position.set(x, y, z);
    (it.mesh.material as THREE.MeshBasicMaterial).color.setHex(color).multiplyScalar(1.3);
    it.t = 0;
    it.dur = dur;
    it.r = r;
  }
  update(dt: number) {
    for (const p of this.pool) {
      if (!p.mesh.visible) continue;
      p.t += dt;
      const k = p.t / p.dur;
      if (k >= 1) {
        p.mesh.visible = false;
        continue;
      }
      const s = p.r * (0.2 + 0.8 * Math.sqrt(k));
      p.mesh.scale.set(s, 1, s);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
    }
  }
}

/** Projectiles: thin glowing streaks oriented along their velocity. */
export class BulletRenderer {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  constructor(max: number) {
    const geo = new THREE.BoxGeometry(0.07, 0.07, 0.7);
    const mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 3;
  }
  begin() {
    this.mesh.count = 0;
  }
  push(x: number, y: number, z: number, vx: number, vz: number, color: number, size: number, intensity: number) {
    const i = this.mesh.count;
    if (i >= this.mesh.instanceMatrix.count) return;
    const sp = Math.hypot(vx, vz) || 1;
    const fx = vx / sp, fz = vz / sp; // forward
    const len = Math.min(1.6, 0.35 + sp * 0.018) * size;
    const wid = size;
    // basis: X = right (perp in xz), Y = up, Z = forward
    const e = this.m.elements;
    e[0] = -fz * wid; e[1] = 0; e[2] = fx * wid; e[3] = 0;
    e[4] = 0; e[5] = wid; e[6] = 0; e[7] = 0;
    e[8] = fx * len; e[9] = 0; e[10] = fz * len; e[11] = 0;
    e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
    this.m.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.c.setHex(color).multiplyScalar(intensity);
    this.mesh.setColorAt(i, this.c);
    this.mesh.count = i + 1;
  }
  end() {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Telegraph decals for boss attacks: red circles / lanes that fill up before impact. */
export class Telegraphs {
  readonly group = new THREE.Group();
  private circles: THREE.Mesh[] = [];
  private fills: THREE.Mesh[] = [];
  private lanes: THREE.Mesh[] = [];
  private laneFills: THREE.Mesh[] = [];
  constructor() {
    const ringGeo = new THREE.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2);
    const discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
    const planeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mk = (geo: THREE.BufferGeometry, op: number) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: op, depthWrite: false, toneMapped: false }));
      m.visible = false;
      m.renderOrder = 2;
      this.group.add(m);
      return m;
    };
    for (let i = 0; i < 6; i++) {
      this.circles.push(mk(ringGeo, 0.9));
      this.fills.push(mk(discGeo, 0.35));
      this.lanes.push(mk(planeGeo, 0.25));
      this.laneFills.push(mk(planeGeo, 0.4));
    }
  }
  update(hazards: { kind: string; x: number; z: number; r: number; len: number; t: number; total: number; fired: boolean }[], time: number) {
    let ci = 0, li = 0;
    for (const h of hazards) {
      if (h.fired) continue;
      const k = 1 - Math.max(0, h.t) / Math.max(0.01, h.total);
      const pulse = 0.75 + 0.25 * Math.sin(time * 18);
      if (h.kind === 'circle' && ci < this.circles.length) {
        const c = this.circles[ci], f = this.fills[ci];
        c.visible = f.visible = true;
        c.position.set(h.x, 0.06, h.z);
        f.position.set(h.x, 0.05, h.z);
        c.scale.setScalar(h.r);
        f.scale.setScalar(h.r * k);
        (c.material as THREE.MeshBasicMaterial).opacity = 0.9 * pulse;
        ci++;
      } else if (h.kind === 'lane' && li < this.lanes.length) {
        const l = this.lanes[li], f = this.laneFills[li];
        l.visible = f.visible = true;
        l.position.set(h.x, 0.05, h.z);
        l.scale.set(h.r * 2, 1, h.len);
        f.position.set(h.x, 0.06, h.z);
        f.scale.set(h.r * 2 * k, 1, h.len);
        (l.material as THREE.MeshBasicMaterial).opacity = 0.25 * pulse;
        li++;
      }
    }
    for (let i = ci; i < this.circles.length; i++) this.circles[i].visible = this.fills[i].visible = false;
    for (let i = li; i < this.lanes.length; i++) this.lanes[i].visible = this.laneFills[i].visible = false;
  }
}
