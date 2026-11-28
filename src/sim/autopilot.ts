// Simple steering bot. Used by the headless balance simulator and by `?autoplay=1` (demo / screenshots).
import { ROAD_HALF } from './config';
import type { World } from './world';

export function autopilot(w: World, skill = 1): number {
  const sz = w.sz;
  // 1) dodge boss hazards
  for (const h of w.hazards) {
    if (h.fired) continue;
    const inside = h.kind === 'circle'
      ? Math.abs(w.sx - h.x) < h.r + w.rx * 0.5
      : Math.abs(w.sx - h.x) < h.r + w.rx * 0.6;
    if (inside) {
      const left = h.x - (h.r + w.rx + 0.6);
      const right = h.x + (h.r + w.rx + 0.6);
      return Math.abs(left) < Math.abs(right) && left > -ROAD_HALF ? left : right;
    }
  }
  // 2) next gate pair: pick the best outcome
  let bestGate: { x: number; val: number } | null = null;
  for (const g of w.gates) {
    if (g.passed) continue;
    const d = sz - g.z;
    if (d < 0 || d > 42) continue;
    const res = g.op === 'add' ? w.n + g.value : g.op === 'mul' ? w.n * g.value : Math.floor(w.n / g.value);
    // a barrier in front of this gate costs soldiers unless we shoot it down
    let penalty = 0;
    for (const c of w.crates) {
      if (c.alive && c.barrier && c.z > g.z && c.z < g.z + 9 && c.x >= g.x0 - 0.5 && c.x <= g.x1 + 0.5) {
        penalty += (c.hp / w.spec.hpPerSoldier) * 0.5;
      }
    }
    // a weaker player sometimes misreads a gate pair (decided once per pair)
    const misread = skill < 1 && ((g.pair * 2654435761) >>> 0) % 100 < (1 - skill) * 55;
    const val = (res - penalty) * (misread ? -1 : 1);
    if (!bestGate || val > bestGate.val) bestGate = { x: g.cx, val };
  }
  if (bestGate) return bestGate.x;
  // 3) crates with rewards: line up to focus fire
  let crateX: number | null = null;
  let crateD = Infinity;
  for (const c of w.crates) {
    if (!c.alive || c.barrier) continue;
    const d = sz - c.z;
    if (d < 1 || d > 34) continue;
    if (d < crateD) {
      crateD = d;
      crateX = c.x;
    }
  }
  // 4) pads
  let padX: number | null = null;
  for (const p of w.pads) {
    if (p.taken) continue;
    const d = sz - p.z;
    if (d < -1 || d > 18) continue;
    padX = p.x;
    break;
  }
  if (crateX !== null && skill >= 1) {
    // avoid touching an unbroken crate when it is about to be contacted
    const c = w.crates.find((cc) => cc.alive && !cc.barrier && sz - cc.z < 5 && sz - cc.z > 0);
    if (c && c.hp > w.spec.hpPerSoldier * w.n * 0.5) return c.x > 0 ? c.x - (c.w / 2 + w.rx + 0.4) : c.x + (c.w / 2 + w.rx + 0.4);
    return crateX;
  }
  if (padX !== null) return padX;
  // 5) horde: aim at the densest column ahead
  return 0;
}
