// Controlled inputs to the actual scoring functions. Synthetic fixture, not a camera study.
import { closeness, guideHeight, stringStrength } from '../src/renderer/breath.js';
import { startFight, opponent, stepFight } from '../src/renderer/duel.js';
function compare(shift, sync) {
  const fight = startFight(opponent(2), 5);
  let total = 0,
    base = 0,
    result;
  for (let i = 1; i <= 160; i++) {
    const t = i / 20;
    const lift = guideHeight(t + shift);
    const accuracy = closeness(lift, guideHeight(t));
    total += accuracy;
    const rhythm = total / i;
    const target = sync === null ? rhythm : stringStrength({ coherence: sync, rhythm, arousalBpm: 5 });
    base += (target - base) * 0.075;
    if (t >= 5)
      result = stepFight(fight, t, { base, accuracy, sync, lift, pulse: sync === null ? null : 77 }).result;
  }
  const f = result.final;
  return {
    shift,
    sync,
    match: Math.round((total / 160) * 100),
    gold: Math.round(f.strength * 100),
    blue: Math.round(f.rival * 100),
    margin: f.margin,
  };
}
console.table([compare(0, 0.8), compare(2, 0.8), compare(0, 0), compare(0, null)]);
