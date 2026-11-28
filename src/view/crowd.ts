// GPU-animated crowds: one InstancedMesh per model, legs/arms swing in the vertex shader,
// so hundreds of soldiers and robots cost a single draw call each.
import * as THREE from 'three';

export interface CrowdOpts {
  swing?: number;
  bob?: number;
  hip?: number;
  shoulder?: number;
  roughness?: number;
  metalness?: number;
  glow?: number;
  rim?: number;
  lambert?: boolean;
}

export function patchCrowdMaterial(mat: THREE.Material, o: CrowdOpts) {
  const uniforms = {
    uSwing: { value: o.swing ?? 0.75 },
    uBob: { value: o.bob ?? 0.05 },
    uHip: { value: o.hip ?? 0.42 },
    uShoulder: { value: o.shoulder ?? 0.8 },
    uGlowMul: { value: o.glow ?? 1 },
    uRim: { value: new THREE.Color(o.rim ?? 0x000000) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aLeg;
attribute float aGlow;
attribute float aPart;
attribute vec4 iAnim;
uniform float uSwing;
uniform float uBob;
uniform float uHip;
uniform float uShoulder;
varying float vGlow;
varying float vFlash;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 objectNormal = vec3( normal );
float crowdAng = 0.0;
float crowdPivot = 0.0;
float crowdLeg = aLeg;
if (abs(crowdLeg) > 0.5) {
  if (abs(crowdLeg) < 1.5) { crowdAng = sin(iAnim.x) * uSwing * sign(crowdLeg) * iAnim.w; crowdPivot = uHip; }
  else { crowdAng = -sin(iAnim.x) * uSwing * 0.55 * sign(crowdLeg) * iAnim.w; crowdPivot = uShoulder; }
}
float crowdC = cos(crowdAng);
float crowdS = sin(crowdAng);
objectNormal = vec3(objectNormal.x, objectNormal.y * crowdC - objectNormal.z * crowdS, objectNormal.y * crowdS + objectNormal.z * crowdC);`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = vec3( position );
{
  vec3 cp = transformed;
  cp.y -= crowdPivot;
  transformed.y = cp.y * crowdC - cp.z * crowdS + crowdPivot;
  transformed.z = cp.y * crowdS + cp.z * crowdC;
}
transformed.y += abs(sin(iAnim.x)) * uBob * iAnim.w;
if (aPart > 0.5 && iAnim.z < 0.5) transformed = vec3(0.0);
vGlow = aGlow;
vFlash = iAnim.y;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vGlow;
varying float vFlash;
uniform float uGlowMul;
uniform vec3 uRim;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.96, 0.9), clamp(vFlash, 0.0, 1.0));`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vGlow * uGlowMul + vec3(vFlash * 0.5);
float crowdRim = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
totalEmissiveRadiance += uRim * crowdRim;`,
      );
  };
  // distinct program cache key so patched and unpatched materials never share a program
  mat.customProgramCacheKey = () => 'crowd-v1-' + (o.lambert ? 'l' : 's');
  return uniforms;
}

export class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private anim: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  count = 0;
  readonly max: number;

  constructor(geo: THREE.BufferGeometry, max: number, o: CrowdOpts = {}) {
    this.max = max;
    const g = geo.clone();
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iAnim', this.anim);
    const mat = o.lambert
      ? new THREE.MeshLambertMaterial({ vertexColors: true })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: o.roughness ?? 0.7, metalness: o.metalness ?? 0.05 });
    patchCrowdMaterial(mat, o);
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  begin() {
    this.count = 0;
  }

  push(x: number, y: number, z: number, yaw: number, scale: number, phase: number, flash = 0, part = 1, swing = 1) {
    if (this.count >= this.max) return;
    const i = this.count++;
    this.q.setFromAxisAngle(this.up, yaw);
    this.p.set(x, y, z);
    this.s.set(scale, scale, scale);
    this.m.compose(this.p, this.q, this.s);
    this.m.toArray(this.mesh.instanceMatrix.array, i * 16);
    const a = this.anim.array as Float32Array;
    a[i * 4] = phase;
    a[i * 4 + 1] = flash;
    a[i * 4 + 2] = part;
    a[i * 4 + 3] = swing;
  }

  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.anim.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Soft round contact shadows for crowds (much cheaper than shadow maps on phones). */
export class BlobShadows {
  readonly mesh: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  count = 0;
  constructor(max: number) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, 'rgba(0,0,0,0.75)');
    grd.addColorStop(0.55, 'rgba(0,0,0,0.35)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
  }
  begin() {
    this.count = 0;
  }
  push(x: number, z: number, r: number) {
    if (this.count >= this.mesh.instanceMatrix.count) return;
    const e = this.m.elements;
    e[0] = r * 2; e[1] = 0; e[2] = 0; e[3] = 0;
    e[4] = 0; e[5] = 1; e[6] = 0; e[7] = 0;
    e[8] = 0; e[9] = 0; e[10] = r * 2; e[11] = 0;
    e[12] = x; e[13] = 0.03; e[14] = z; e[15] = 1;
    this.m.toArray(this.mesh.instanceMatrix.array, this.count * 16);
    this.count++;
  }
  end() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
