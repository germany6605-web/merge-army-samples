// Headless balance check: plays levels with the autopilot and a "reference" player profile.
// Run: npm run balance  (optional args: fromLevel toLevel)
import { autopilot } from '../../src/sim/autopilot';
import { refSoldierDps, tierDef } from '../../src/sim/config';
import { generateLevel } from '../../src/sim/level';
import { World } from '../../src/sim/world';

const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? 40);

/** Reference profile: tier & upgrades that roughly match refSoldierDps(level). */
function profile(level: number) {
  let tier = 1;
  while (tier < 10 && tierDef(tier + 1).dps <= refSoldierDps(level) * 1.05) tier++;
  const mult = refSoldierDps(level) / tierDef(tier).dps;
  return { tier, dmgMult: Math.max(1, mult), soldiers: Math.min(24, 2 + Math.floor((level - 1) / 2.5)) };
}

let wins = 0;
const rows: string[] = [];
for (let level = from; level <= to; level++) {
  const spec = generateLevel(level);
  const p = profile(level);
  const results: string[] = [];
  let levelWins = 0;
  for (const skill of [1, 0.6]) {
    const w = new World(spec, { tier: p.tier, soldiers: p.soldiers, dmgMult: p.dmgMult, rateMult: 1, maxVisible: 200 });
    let t = 0;
    let peak = 0;
    while (w.phase !== 'won' && w.phase !== 'lost' && t < 240) {
      w.targetX = autopilot(w, skill);
      w.update(1 / 30);
      w.events.length = 0;
      peak = Math.max(peak, w.n);
      t += 1 / 30;
    }
    if (w.phase === 'won') levelWins++;
    results.push(`${w.phase === 'won' ? 'WIN ' : 'LOSE'} n=${String(w.n).padStart(4)} peak=${String(peak).padStart(4)} t=${t.toFixed(0)}s boss=${w.boss ? Math.round((w.boss.hp / w.boss.maxHp) * 100) + '%' : '-'}`);
  }
  wins += levelWins;
  rows.push(
    `L${String(level).padStart(2)} T${p.tier} len=${spec.length}m enemies=${String(spec.enemies.length).padStart(3)} gates=${spec.gates.length / 2} crates=${spec.crates.length} boss=${spec.boss.kind}:${spec.boss.hp} exp=${spec.expected.join('>')}\n     best: ${results[0]}\n     weak: ${results[1]}`,
  );
}
console.log(rows.join('\n'));
console.log(`\nwins ${wins}/${(to - from + 1) * 2}`);
