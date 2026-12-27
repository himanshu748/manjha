import test from 'node:test';
import assert from 'node:assert/strict';
import { PracticeFlight } from '../web/flight.js';
import { Tournament } from '../src/renderer/duel.js';

function launch(index = 0, ghost = true) {
  const scene = { w: 900, h: 600, reducedMotion: true };
  const tournament = new Tournament(scene);
  tournament.history = Array(index).fill(null);
  return new PracticeFlight(tournament, index, { inhale: 3 + index, exhale: 5 - index }, 100, ghost);
}

test('eight seconds to cut with identical results, review and Ghost across frame rates', () => {
  for (let i = 0; i < 3; i++) {
    const run = (fps) => {
      const g = launch(i);
      for (let frame = 1; frame <= 8 * fps; frame++) {
        g.advance(100 + frame * 1000 / fps);
        if (frame === (3 + i) * fps) g.setHeld(false, 100 + frame * 1000 / fps);
        if (frame < 8 * fps) assert.equal(g.frame?.duel.result, undefined);
      }
      const result = g.frame.duel.result;
      assert.ok(result.won);
      assert.equal(result.frames.length, 61);
      assert.equal(g.path.length, 81);
      assert.equal(g.frame.t, 8);
      return [result, g.path];
    };
    const expected = run(60);
    for (const fps of [2, 5, 10, 15, 30, 120]) assert.deepEqual(run(fps), expected);
  }
});

test('inputs between slow paints and a long stall still produce one correct replay', () => {
  const a = launch(), b = launch();
  for (const g of [a, b]) {
    if (g === a) for (let ms = 100; ms < 2730; ms += 37) g.advance(ms);
    g.setHeld(false, 2730);
    g.setHeld(true, 3115);
    g.setHeld(false, 3240);
    if (g === a) for (let ms = 3250; ms < 8100; ms += 41) g.advance(ms);
    g.advance(8300);
    g.advance(15000);
    assert.equal(g.tournament.history.length, 1);
  }
  assert.deepEqual(a.tournament.history, b.tournament.history);
  assert.deepEqual(a.path, b.path);
});

test('hidden tabs freeze the round, release input and resume without charging the gap', () => {
  const g = launch(0, false);
  g.visibility(true, 3100);
  assert.equal(g.held, false);
  assert.equal(g.advance(60000), 3);
  g.visibility(false, 63100);
  g.advance(68099);
  assert.equal(g.frame.duel.result, undefined);
  g.advance(68100);
  assert.ok(g.frame.duel.result.won);
  assert.equal(g.path, null);
});
