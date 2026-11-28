// Tiny geometry builder: merges primitives into one BufferGeometry with vertex colours and
// extra per-vertex attributes used by the custom crowd shader:
//   aLeg  : 0 = static, ±1 = leg (swings around the hip), ±2 = arm (swings around the shoulder)
//   aGlow : emissive amount (visors, lamps, bullets)
//   aPart : 1 = optional part that can be hidden per instance (e.g. enemy shield)
import * as THREE from 'three';

export interface PartOpts {
  leg?: number;
  glow?: number;
  part?: number;
}

export class GeoBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private leg: number[] = [];
  private glow: number[] = [];
  private part: number[] = [];
  private idx: number[] = [];
  private tmpColor = new THREE.Color();

  add(src: THREE.BufferGeometry, m: THREE.Matrix4, color: number | THREE.Color, o: PartOpts = {}): this {
    const g = src.index ? src : src;
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3();
    const base = this.pos.length / 3;
    const c = typeof color === 'number' ? this.tmpColor.setHex(color) : color;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      this.col.push(c.r, c.g, c.b);
      this.leg.push(o.leg ?? 0);
      this.glow.push(o.glow ?? 0);
      this.part.push(o.part ?? 0);
    }
    if (g.index) {
      const ia = g.index.array;
      for (let i = 0; i < ia.length; i++) this.idx.push(ia[i] + base);
    } else {
      for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    }
    return this;
  }

  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o?: PartOpts, rx = 0, ry = 0, rz = 0) {
    return this.add(BOX, mat(x, y, z, w, h, d, rx, ry, rz), color, o);
  }
  cyl(r: number, h: number, x: number, y: number, z: number, color: number, o?: PartOpts, rx = 0, ry = 0, rz = 0, seg: 'lo' | 'hi' = 'lo') {
    return this.add(seg === 'lo' ? CYL : CYL_HI, mat(x, y, z, r * 2, h, r * 2, rx, ry, rz), color, o);
  }
  sphere(r: number, x: number, y: number, z: number, color: number, o?: PartOpts, sx = 1, sy = 1, sz = 1) {
    return this.add(SPHERE, mat(x, y, z, r * 2 * sx, r * 2 * sy, r * 2 * sz), color, o);
  }
  hemi(r: number, x: number, y: number, z: number, color: number, o?: PartOpts, sy = 1) {
    return this.add(HEMI, mat(x, y, z, r * 2, r * 2 * sy, r * 2), color, o);
  }
  cone(r: number, h: number, x: number, y: number, z: number, color: number, o?: PartOpts, rx = 0, ry = 0, rz = 0) {
    return this.add(CONE, mat(x, y, z, r * 2, h, r * 2, rx, ry, rz), color, o);
  }
  torus(r: number, x: number, y: number, z: number, color: number, o?: PartOpts, rx = 0, ry = 0, rz = 0, s = 1) {
    return this.add(TORUS, mat(x, y, z, r * 2, r * 2, r * 2 * s, rx, ry, rz), color, o);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLeg', new THREE.Float32BufferAttribute(this.leg, 1));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1);
const CYL_HI = new THREE.CylinderGeometry(0.5, 0.5, 1, 16, 1);
const SPHERE = new THREE.SphereGeometry(0.5, 12, 8);
const HEMI = new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
const CONE = new THREE.ConeGeometry(0.5, 1, 8, 1);
const TORUS = new THREE.TorusGeometry(0.4, 0.1, 6, 16);

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
export function mat(x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}
