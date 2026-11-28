// Canvas-drawn textures: big outlined numbers for gates/crates, reward icons, road texture.
import * as THREE from 'three';
import type { RewardKind } from '../sim/config';

export const FONT = '"Russo One", "Arial Black", Impact, sans-serif';

export function formatNum(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.0', '') + 'M';
  if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1).replace('.0', '') + 'K';
  return String(Math.round(v));
}

/** A plane with text drawn on a canvas; redraw() only when the value changes. */
export class TextPlane {
  readonly mesh: THREE.Mesh;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private last = '';
  constructor(w: number, h: number, px = 256, aspect = 0.5) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = px;
    this.canvas.height = Math.round(px * aspect);
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    this.mesh.renderOrder = 8;
  }
  draw(text: string, color = '#ffffff', stroke = '#0b1a33', scale = 0.78) {
    if (text === this.last) return;
    this.last = text;
    const c = this.ctx, W = this.canvas.width, H = this.canvas.height;
    c.clearRect(0, 0, W, H);
    let size = H * scale;
    c.font = `${size}px ${FONT}`;
    const tw = c.measureText(text).width;
    if (tw > W * 0.94) {
      size *= (W * 0.94) / tw;
      c.font = `${size}px ${FONT}`;
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = size * 0.16;
    c.strokeStyle = stroke;
    c.strokeText(text, W / 2, H / 2 + size * 0.04);
    c.fillStyle = color;
    c.fillText(text, W / 2, H / 2 + size * 0.04);
    this.tex.needsUpdate = true;
  }
  dispose() {
    this.tex.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.geometry.dispose();
  }
}

const iconCache = new Map<string, THREE.CanvasTexture>();

/** Simple vector icons for crate rewards (no external assets needed). */
export function rewardIcon(r: RewardKind): THREE.CanvasTexture {
  const hit = iconCache.get(r);
  if (hit) return hit;
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d')!;
  const circle = (fill: string) => {
    const g = c.createRadialGradient(S / 2, S / 2 - 10, 8, S / 2, S / 2, S / 2);
    g.addColorStop(0, fill);
    g.addColorStop(1, shade(fill, -0.35));
    c.fillStyle = g;
    c.beginPath();
    c.arc(S / 2, S / 2, S / 2 - 6, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = '#ffffff';
    c.stroke();
  };
  const text = (t: string, size = 44, y = S / 2) => {
    c.font = `${size}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 7;
    c.strokeStyle = '#1b1b2a';
    c.strokeText(t, S / 2, y);
    c.fillStyle = '#fff';
    c.fillText(t, S / 2, y);
  };
  switch (r) {
    case 'lvl': circle('#ffb300'); text('LV', 40, 50); text('+1', 38, 88); break;
    case 'atk': circle('#ff4d4d'); text('ATK', 34, 50); text('%', 40, 88); break;
    case 'rate': circle('#ff8a00'); text('»', 70, 60); break;
    case 'men': circle('#2fa8ff'); drawMan(c, S); break;
    case 'mech': circle('#c9a23a'); text('MECH', 30); break;
    case 'drone': circle('#22c1c3'); drawDrone(c, S); break;
    case 'shield': circle('#4f7cff'); drawShield(c, S); break;
    case 'coins': circle('#ffd54a'); text('$', 64); break;
    case 'key': circle('#9c6bff'); drawKey(c, S); break;
    case 'airstrike': circle('#5c6b7a'); drawPlane(c, S); break;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  iconCache.set(r, tex);
  return tex;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (k < 0 ? v * k : (255 - v) * k))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
function drawMan(c: CanvasRenderingContext2D, S: number) {
  c.fillStyle = '#fff';
  c.beginPath(); c.arc(S / 2, S * 0.36, S * 0.12, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(S / 2, S * 0.7, S * 0.22, S * 0.18, 0, Math.PI, 0); c.fill();
  c.font = `38px ${FONT}`; c.fillStyle = '#ffe14d'; c.strokeStyle = '#1b1b2a'; c.lineWidth = 6;
  c.strokeText('+', S * 0.78, S * 0.3); c.fillText('+', S * 0.78, S * 0.3);
}
function drawShield(c: CanvasRenderingContext2D, S: number) {
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(S / 2, S * 0.2); c.lineTo(S * 0.75, S * 0.3); c.lineTo(S * 0.72, S * 0.6);
  c.quadraticCurveTo(S * 0.62, S * 0.78, S / 2, S * 0.84); c.quadraticCurveTo(S * 0.38, S * 0.78, S * 0.28, S * 0.6);
  c.lineTo(S * 0.25, S * 0.3); c.closePath(); c.fill();
}
function drawKey(c: CanvasRenderingContext2D, S: number) {
  c.strokeStyle = '#fff'; c.lineWidth = 12; c.lineCap = 'round';
  c.beginPath(); c.arc(S * 0.38, S * 0.42, S * 0.14, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.moveTo(S * 0.48, S * 0.52); c.lineTo(S * 0.74, S * 0.78); c.moveTo(S * 0.64, S * 0.68); c.lineTo(S * 0.72, S * 0.6); c.stroke();
}
function drawDrone(c: CanvasRenderingContext2D, S: number) {
  c.fillStyle = '#fff';
  c.fillRect(S * 0.38, S * 0.44, S * 0.24, S * 0.14);
  c.strokeStyle = '#fff'; c.lineWidth = 7;
  c.beginPath(); c.moveTo(S * 0.3, S * 0.36); c.lineTo(S * 0.7, S * 0.66); c.moveTo(S * 0.7, S * 0.36); c.lineTo(S * 0.3, S * 0.66); c.stroke();
  for (const [x, y] of [[0.28, 0.34], [0.72, 0.34], [0.28, 0.68], [0.72, 0.68]]) { c.beginPath(); c.ellipse(S * x, S * y, S * 0.12, S * 0.04, 0, 0, Math.PI * 2); c.fill(); }
}
function drawPlane(c: CanvasRenderingContext2D, S: number) {
  c.fillStyle = '#fff';
  c.beginPath();
  c.moveTo(S * 0.5, S * 0.18); c.lineTo(S * 0.56, S * 0.42); c.lineTo(S * 0.84, S * 0.56); c.lineTo(S * 0.56, S * 0.56);
  c.lineTo(S * 0.56, S * 0.74); c.lineTo(S * 0.66, S * 0.82); c.lineTo(S * 0.34, S * 0.82); c.lineTo(S * 0.44, S * 0.74);
  c.lineTo(S * 0.44, S * 0.56); c.lineTo(S * 0.16, S * 0.56); c.lineTo(S * 0.44, S * 0.42); c.closePath(); c.fill();
}

/** Road surface: asphalt noise, patches, tyre tracks, joints, lane dashes and edge stripes. Tiles along Z. */
export function roadTexture(base: string, line: string, edge: string): THREE.CanvasTexture {
  const W = 512, H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  c.fillStyle = base;
  c.fillRect(0, 0, W, H);
  // large soft patches
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W, y = Math.random() * H, r = 40 + Math.random() * 120;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() < 0.6;
    g.addColorStop(0, dark ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // tyre tracks
  for (const fx of [0.15, 0.35, 0.65, 0.85]) {
    const g = c.createLinearGradient(fx * W - 22, 0, fx * W + 22, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, 'rgba(0,0,0,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(fx * W - 22, 0, 44, H);
  }
  // grain
  const img = c.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18 + (Math.random() < 0.01 ? -30 : 0);
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  c.putImageData(img, 0, 0);
  // expansion joints
  c.fillStyle = 'rgba(0,0,0,0.18)';
  c.fillRect(0, 0, W, 4);
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.fillRect(0, 4, W, 2);
  c.fillStyle = 'rgba(0,0,0,0.08)';
  c.fillRect(0, H / 2, W, 2);
  // dashed lane lines
  c.fillStyle = line;
  for (const x of [W * 0.25, W * 0.75]) for (let y = 80; y < H; y += 512) c.fillRect(x - 5, y, 10, 300);
  c.globalAlpha = 0.45;
  for (let y = 200; y < H; y += 512) c.fillRect(W / 2 - 4, y, 8, 160);
  c.globalAlpha = 1;
  // edge stripes + kerb shadow
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fillRect(0, 0, 10, H);
  c.fillRect(W - 10, 0, 10, H);
  c.fillStyle = edge;
  c.fillRect(16, 0, 12, H);
  c.fillRect(W - 28, 0, 12, H);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export function stripeTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#f4c20d';
  c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#1d1d1f';
  for (let x = -64; x < 160; x += 32) {
    c.beginPath();
    c.moveTo(x, 64); c.lineTo(x + 16, 64); c.lineTo(x + 48, 0); c.lineTo(x + 32, 0);
    c.closePath(); c.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
