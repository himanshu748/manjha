import test from 'node:test';
import assert from 'node:assert/strict';
import { Tournament, startFight, stepFight, opponent } from '../src/renderer/duel.js';
import { stringStrength } from '../src/renderer/breath.js';
const sample = (base, accuracy) => ({ base, accuracy, pulse: null, sync: null, lift: 0.4 });
function run(index, base, accuracy, hz = 20) {
  const fight = startFight(opponent(index), 0);
  let out;
  for (let i = 0; i <= 3 * hz; i++) out = stepFight(fight, i / hz, sample(base, accuracy(i / hz)));
  return out.result;
}
test('recovery changes a loss into a visible tie win at any common frame rate', () => {
  for (const fps of [10, 20, 25, 30, 60]) {
    const r = run(0, 0.24, (t) => Number(t > 1.8), fps);
    assert.equal(r.final.margin, 0);
    assert.equal(r.comeback, true);
    assert.equal(run(0, 0.24, () => 0, fps).won, false);
    assert.equal(r.frames.at(-1).t, 3);
    assert.ok(r.frames.every((f) => f.sync === null && f.pulse === null));
  }
});
test('only the feint window changes the Trickster guard', () => {
  const weak = run(1, 0.5, () => 0),
    strong = run(1, 0.5, (t) => Number(t <= 2));
  assert.equal(weak.won, false);
  assert.equal(strong.won, true);
  assert.equal(Math.round(strong.final.guard * 100), 12);
  assert.ok(weak.frames.some((f) => f.dive < -0.9));
});
test('the King ramps up and changing sync alone can change the decision', () => {
  const results = [0, 0.85].map((coherence) =>
    run(2, stringStrength({ rhythm: 0.6, arousalBpm: 5, coherence }), () => 1),
  );
  assert.deepEqual(
    results.map((r) => r.won),
    [false, true],
  );
  assert.ok(results[0].frames[0].rival < results[0].final.rival);
});
test('recovered duel has a fresh 3s, one result and a clean replay', () => {
  const scene = { w: 1000, h: 600, reducedMotion: true };
  const match = new Tournament(scene);
  for (const t of [1, 5, 6, 7]) match.step(t, sample(0.1, 0));
  match.restart(7);
  assert.equal(match.step(8, sample(0.8, 1)).result, undefined);
  const { result } = match.step(10, sample(0.8, 1));
  assert.ok(result.frames.every((f) => f.base === 0.8));
  assert.equal(match.history.length, 1);
  assert.equal(match.step(10.05, sample(0.8, 1)).result, undefined);
  assert.equal(scene.snap, null);
});
