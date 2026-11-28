// WebGL renderer + post-processing (bloom) with quality presets for phones and desktops.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type QualityName = 'low' | 'medium' | 'high';
export interface Quality {
  name: QualityName;
  pixelRatio: number;
  bloom: boolean;
  shadows: boolean;
  maxVisible: number;
  msaa: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', pixelRatio: 1, bloom: false, shadows: false, maxVisible: 110, msaa: 0 },
  medium: { name: 'medium', pixelRatio: 1.5, bloom: true, shadows: false, maxVisible: 170, msaa: 2 },
  high: { name: 'high', pixelRatio: 2, bloom: true, shadows: true, maxVisible: 240, msaa: 4 },
};

export function detectQuality(): QualityName {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (!mobile) return 'high';
  if (mem <= 2 || cores <= 4) return 'low';
  if (mem >= 6 && cores >= 8) return 'high';
  return 'medium';
}

export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.3, 900);
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  quality: Quality;
  private w = 1;
  private h = 1;

  constructor(private container: HTMLElement, quality: QualityName) {
    this.quality = { ...QUALITY[quality] };
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.quality.bloom, powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.id = 'gl';
    container.appendChild(this.renderer.domElement);
    this.setupComposer();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private setupComposer() {
    if (!this.quality.bloom) {
      this.composer = null;
      this.bloom = null;
      return;
    }
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.quality.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.45, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  setExposure(v: number) {
    this.renderer.toneMappingExposure = v;
  }

  /** Runtime downgrade if the device cannot keep up (called by the FPS watchdog). */
  downgrade(): boolean {
    if (this.quality.shadows) {
      this.quality.shadows = false;
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) m.needsUpdate = true;
      });
      return true;
    }
    if (this.quality.pixelRatio > 1) {
      this.quality.pixelRatio = Math.max(1, this.quality.pixelRatio - 0.5);
      this.resize();
      return true;
    }
    if (this.quality.bloom) {
      this.quality.bloom = false;
      this.composer?.dispose();
      this.setupComposer();
      return true;
    }
    return false;
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.w = w;
    this.h = h;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatio);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.bloom?.resolution.set((w * pr) / 2, (h * pr) / 2);
    }
  }

  get width() {
    return this.w;
  }
  get height() {
    return this.h;
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
