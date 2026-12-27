import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BreathEngine,
  guideHeight,
  closeness,
  correlation,
  RateTracker,
  Score,
} from '../src/renderer/breath.js';
import { readMetrics } from '../src/renderer/signals.js';

const wave = (t, bpm = 6) => Math.sin((2 * Math.PI * bpm * t) / 60);

test('engine normalizes a breathing wave into 0..1 and follows it', () => {
  const e = new BreathEngine({ smoothing: 1 });
  const pts = [];
  for (let i = 0; i < 30 * 20; i++) pts.push({ t: 1000 + i / 30, v: 5 + 2 * wave(i / 30) });
  e.push(pts);
  const peakT = 1000 + 2.5 + 10; // sin peaks a quarter period in (2.5 s at 6 bpm)
  const troughT = 1000 + 7.5 + 10;
  assert.ok(e.liftAt(peakT) > 0.9, 'peak near top');
  assert.ok(e.liftAt(troughT) < 0.1, 'trough near bottom');
  e.invert = true;
  assert.ok(e.liftAt(peakT) < 0.1, 'invert flips it');
});

test('engine accepts SDK-style microsecond points, ignores duplicates and out-of-order', () => {
  const e = new BreathEngine();
  e.push([
    { value: 1, timestamp: 2e6 },
    { value: 2, timestamp: 3e6 },
  ]);
  e.push([
    { value: 9, timestamp: 3e6 },
    { value: 4, timestamp: 1e6 },
    { value: 3, timestamp: 4e6 },
  ]);
  assert.deepEqual(
    e.points.map((p) => p.t),
    [2, 3, 4],
  );
  assert.equal(e.rawAt(3), 9);
  assert.equal(e.rawAt(3.5), 6);
  assert.equal(e.rawAt(10), null);
});

test('engine holds the last lift through a gap instead of dropping the kite', () => {
  const e = new BreathEngine({ smoothing: 1 });
  const pts = [];
  for (let i = 0; i < 300; i++) pts.push({ t: i / 30, v: wave(i / 30, 12) });
  e.push(pts);
  const v = e.liftAt(9.9);
  assert.notEqual(v, null);
  assert.equal(e.liftAt(10.5), v);
  assert.equal(e.liftAt(50), null);
});

test('guide is 4 s in, 6 s out and stays inside the band', () => {
  assert.ok(Math.abs(guideHeight(0) - 0.12) < 1e-9);
  assert.ok(Math.abs(guideHeight(4) - 0.88) < 1e-9);
  assert.ok(Math.abs(guideHeight(10) - 0.12) < 1e-9);
  assert.ok(guideHeight(2) > guideHeight(1) && guideHeight(6) < guideHeight(5));
  for (let t = -20; t < 40; t += 0.37) {
    const g = guideHeight(t);
    assert.ok(g >= 0.12 - 1e-9 && g <= 0.88 + 1e-9);
  }
});

test('closeness and correlation behave', () => {
  assert.equal(closeness(0.5, 0.55), 1);
  assert.equal(closeness(0.5, 0.9), 0);
  assert.equal(closeness(null, 0.5), 0);
  const xs = [1, 2, 3, 4, 5];
  assert.ok(correlation(xs, xs) > 0.99);
  assert.ok(
    correlation(
      xs,
      xs.map((x) => -x),
    ) < -0.99,
  );
});

test('rate tracker keeps first and last stable readings', () => {
  const r = new RateTracker();
  r.push([
    { value: 14, stable: false, timestamp: 1e6 },
    { value: 13, stable: true, timestamp: 2e6 },
  ]);
  r.push([
    { value: 8, stable: true, timestamp: 9e6 },
    { value: 0, stable: true, timestamp: 10e6 },
  ]);
  assert.equal(r.first.value, 13);
  assert.equal(r.latest.value, 8);
  assert.equal(r.delta(), -5);
});

test('score counts time in rhythm and bonuses', () => {
  const s = new Score();
  for (let i = 0; i < 10; i++) s.frame(1, 0.1);
  for (let i = 0; i < 10; i++) s.frame(0.2, 0.1);
  s.bonus(50);
  assert.equal(s.inRhythmPct(), 50);
  assert.ok(Math.abs(s.bestStreak - 1) < 1e-9);
  assert.ok(s.points > 60);
});

test('readMetrics pulls trace, rates and the happy score from a decoded packet', () => {
  const m = {
    breathing: {
      upperTrace: [{ value: 0.3, timestamp: 5 }],
      rate: [{ value: 12, stable: true, timestamp: 6 }],
    },
    cardio: { pulseRate: [{ value: 70, stable: false, timestamp: 7 }] },
    face: {
      expression: [
        {
          scores: [
            { type: 6, confidence: 90 },
            { type: 5, confidence: 72 },
          ],
        },
      ],
    },
  };
  const r = readMetrics(m);
  assert.equal(r.trace[0].value, 0.3);
  assert.equal(r.breathRate[0].value, 12);
  assert.equal(r.pulseRate[0].value, 70);
  assert.equal(r.smile, 72);
  assert.deepEqual(readMetrics(null).trace, []);
});

import { CoherenceTracker, stringStrength, pechWinner } from '../src/renderer/breath.js';

test('coherence is high when pulse follows the breath, low when it does not', () => {
  const synced = new CoherenceTracker();
  const flat = new CoherenceTracker();
  const random = new CoherenceTracker();
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i <= 40 * 5; i++) {
    const t = 1000 + i / 5;
    const lift = 0.5 + 0.4 * Math.sin((2 * Math.PI * t) / 10);
    synced.pushLift(t, lift);
    flat.pushLift(t, lift);
    random.pushLift(t, lift);
    if (i % 5 === 0) {
      // Heart follows the breath 2 s later, swinging +/- 5 bpm.
      synced.pushPulse([{ t, v: 70 + 5 * Math.sin((2 * Math.PI * (t - 2)) / 10) }]);
      flat.pushPulse([{ t, v: 70 + 0.2 * rnd() }]);
      random.pushPulse([{ t, v: 70 + 8 * (rnd() - 0.5) }]);
    }
  }
  const c = synced.coherence();
  assert.ok(c.value > 0.85, `synced coherence ${c.value}`);
  assert.ok(Math.abs(c.lagSec - 2) <= 0.5, `lag ${c.lagSec}`);
  assert.equal(flat.coherence().value, 0, 'flat pulse has no rhythm');
  assert.ok(random.coherence().value < 0.5, `random ${random.coherence().value}`);
});

test('coherence waits for enough signal, arousal tracks pulse above resting', () => {
  const c = new CoherenceTracker();
  assert.equal(c.coherence().value, null);
  c.pushPulse([
    { t: 1, v: 70 },
    { t: 2, v: 72 },
    { t: 3, v: 71 },
  ]);
  assert.equal(c.setBaseline(), 71);
  c.pushPulse([
    { t: 4, v: 85 },
    { t: 5, v: 86 },
    { t: 6, v: 84 },
    { t: 7, v: 85 },
    { t: 8, v: 85 },
  ]);
  assert.ok(c.arousal() > 12);
  c.pushPulse([
    { t: 9, v: 300 },
    { t: 9.5, v: 'x' },
  ]);
  assert.equal(c.hr[c.hr.length - 1].t, 8, 'drops impossible readings');
});

test('string strength rewards coherence and calm; pech goes to the stronger string', () => {
  const strong = stringStrength({ coherence: 0.9, rhythm: 0.8, arousalBpm: 0 });
  const stormy = stringStrength({ coherence: 0.9, rhythm: 0.8, arousalBpm: 20 });
  const weak = stringStrength({ coherence: 0.1, rhythm: 0.2, arousalBpm: 5 });
  assert.ok(strong > stormy && stormy > weak);
  assert.ok(strong <= 1 && weak >= 0);
  assert.equal(pechWinner(0.6, 0.5), 'you');
  assert.equal(pechWinner(0.519, 0.521), 'you');
  assert.equal(pechWinner(0.514, 0.521), 'rival');
  assert.equal(pechWinner(0.4, 0.5), 'rival');
});

test('stale pulse and lift expire independently and reset without losing the baseline', () => {
  const c = new CoherenceTracker();
  for (let i = 0; i < 70; i++) {
    const t = 100 + i / 2,
      l = wave(t);
    c.pushPulse([{ t, v: 75 + 4 * l }]);
    c.pushLift(t, l);
  }
  assert.ok(c.coherence(135).value > 0.98);
  c.setBaseline();
  const base = c.baseline;
  c.pushLift(143, 1);
  assert.equal(c.coherence(143).value, null);
  c.pushPulse([{ t: 150, v: 76 }]);
  assert.equal(c.coherence(150).value, null);
  c.clearWindow();
  assert.equal(c.hr.length, 0);
  assert.equal(c.lift.length, 0);
  assert.equal(c.baseline, base);
  assert.equal(c.coherence(151).value, null);
});

test('live packets round-trip through the SDK protobuf decoder', async () => {
  const { Metrics, decodeMetrics } = await import('@smartspectra/node-sdk/messages');
  const timestamp = Date.now() * 1000;
  const packet = Metrics.encode({
    breathing: { upperTrace: [{ timestamp, value: 0.25 }], rate: [{ timestamp, value: 9, stable: true }] },
    cardio: { pulseRate: [{ timestamp, value: 73, stable: true }] },
    face: { expression: [{ scores: [{ type: 5, confidence: 85 }] }] },
  }).finish();
  const data = readMetrics(decodeMetrics(packet));
  assert.equal(data.trace[0].timestamp, timestamp);
  assert.equal(data.trace[0].value, 0.25);
  assert.equal(data.pulseRate[0].value, 73);
  assert.equal(data.smile, 85);
});
