import { Scene } from '../src/renderer/game.js';
import { guideHeight, closeness, stringStrength } from '../src/renderer/breath.js';
import { Tournament, percent, hintFor, rivals } from '../src/renderer/duel.js';
import { duelMeter } from '../src/renderer/meter.js';
import { createReview } from '../src/renderer/review.js';
import { Cues } from '../src/renderer/cues.js';

const $ = (id) => document.getElementById(id),
  scene = new Scene($('sky')),
  review = createReview(),
  cues = new Cues();
const tempos = [3, 4, 5];
let rhythm = { inhale: 3, exhale: 5 };
const ghosts = [];
let history = [],
  game,
  held = false,
  last = 0;
$('motion').checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('ghost').onchange = () => {
  $('ghostNote').hidden = !$('ghost').checked;
  if (!$('ghost').checked) ghosts.length = 0;
};
function start() {
  if (game || review.dialog.open) return;
  if (history.length === 3) history = [];
  if ($('audio').checked) cues.resume();
  const index = history.length;
  rhythm = { inhale: tempos[index], exhale: 8 - tempos[index] };
  const tournament = new Tournament(scene, 5, 14);
  tournament.history = history;
  game = { t: 0, lift: 0.12, match: 0, peak: 0.12, tournament, index, path: [], lastPhase: null };
  held = true;
  $('home').hidden = true;
  $('play').hidden = false;
  $('feedback').hidden = $('ghostKite').hidden = true;
  $('name').textContent = rivals[index].name;
  $('total').textContent = 'Duel ' + (index + 1) + ' / 3 · ' + history.filter((h) => h.won).length + ' cuts';
  $('announce').textContent = 'Hold to climb. Release after ' + rhythm.inhale + ' seconds.';
  $('pad').disabled = false;
  $('pad').focus({ preventScroll: true });
}
function home(reset = false) {
  if (reset) history = [];
  game = null;
  held = false;
  cues.stop();
  $('play').hidden = true;
  $('home').hidden = false;
  const complete = history.length === 3;
  $('story').textContent = complete
    ? history.filter((r) => r.won).length + ' of 3 strings cut. One more flight?'
    : history.length
      ? 'Next rooftop · ' + rivals[history.length].name
      : '“One more kite. Then we’ll come downstairs.”';
  $('directions').textContent =
    history.length && !complete
      ? hintFor(rivals[history.length], 1) + ' Hold for ' + tempos[history.length] + ' seconds, then let go.'
      : 'Hold Space to climb. Release to descend. Stay in the ring until zero to cut the rival’s string.';
  $('launch').textContent = complete ? 'Hold to play again' : 'Hold Space or press here to fly';
  $('seeAll').hidden = !history.length;
  $('launch').focus({ preventScroll: true });
}
function showReview() {
  const next = history.length === 3 ? 'Finish flight' : 'Next rival · ' + rivals[history.length].name;
  review.open(history, 'Simulation', $('motion').checked, next);
}
review.dialog.addEventListener('close', () => home());
$('seeAll').onclick = showReview;
$('exit').onclick = () => home(true);
for (const el of [$('pad'), $('launch')]) {
  el.onpointerdown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    document.body.setPointerCapture(e.pointerId);
    if (!game) start();
    else held = true;
  };
  el.onclick = (e) => {
    if (e.detail === 0 && !game) start();
  };
}
const release = () => {
  held = false;
};
for (const event of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(event, release);
window.addEventListener('keydown', (e) => {
  if (review.dialog.open) return;
  if (e.key === 'Escape' && game) return home(true);
  if (!['Space', 'Enter'].includes(e.code)) return;
  if (!game && ![document.body, $('launch')].includes(e.target)) return;
  if (e.target === $('exit')) return;
  e.preventDefault();
  if (e.repeat) return;
  if (!game) start();
  else held = true;
});
window.addEventListener('keyup', (e) => {
  if (['Space', 'Enter'].includes(e.code)) release();
});
function draw(ms) {
  requestAnimationFrame(draw);
  if (ms - last < 28) return;
  const dt = Math.min(0.1, (ms - last) / 1000);
  last = ms;
  scene.reducedMotion = $('motion').checked;
  const g = game;
  if (!g) {
    if (!review.dialog.open)
      scene.draw({ idle: true, t: ms * 0.001, lagSec: 0, lift: null, rhythm, arousal: 0 }, dt);
    return;
  }
  const t = (g.t = Math.min(10, g.t + dt));
  const index = g.index;
  if (g.finished) {
    scene.draw({ ...g.snapshot, t }, dt);
    if (t >= 9.65) {
      game = null;
      held = false;
      cues.stop();
      showReview();
    }
    return;
  }
  const rising = t < rhythm.inhale - 1e-8,
    goal = guideHeight(t, rhythm);
  g.lift = Math.max(
    0.12,
    Math.min(0.88, g.lift + dt * 0.76 * (held ? 1 / rhythm.inhale : -1 / rhythm.exhale)),
  );
  const accuracy = closeness(g.lift, goal);
  g.match += dt * accuracy;
  g.peak = Math.max(g.peak, g.lift);
  const match = g.match / t;
  // An idle key can coincide with the bottom of the ring. Only a full flight produces a simulated pulse swing.
  const excursion = Math.min(1, (g.peak - 0.12) / 0.5);
  // Synthetic training inputs only. The desktop receives real values from SmartSpectra.
  const sync = excursion * match * [0.46, 0.6, 0.73][index],
    rise = [3, 7, 5][index] + 2 * Math.sin(t * 0.92);
  const pulse = 72 + rise;
  const base = excursion * stringStrength({ coherence: sync, rhythm: match, arousalBpm: rise });
  const duel = g.tournament.step(t, { base, accuracy, sync, lift: g.lift, pulse }, 8);
  duelMeter(duel, sync);
  $('coach').classList.toggle('hidden', !duel.approach);
  $('coach').textContent = rivals[index].strategy + ' Cut in ' + Math.max(0, Math.ceil(8 - t)) + 's.';
  if (rising !== g.lastPhase) {
    g.lastPhase = rising;
    if ($('audio').checked) cues.breath(rising, rising ? rhythm.inhale : rhythm.exhale);
    $('announce').textContent = rising ? 'Hold to climb' : 'Release to descend';
  }
  if (duel.started) $('announce').textContent = 'Strings crossed. ' + rivals[index].strategy;
  $('pad').textContent =
    (rising ? 'Hold to rise' : 'Release to fall') +
    ' · ' +
    Math.max(1, Math.ceil((rising ? rhythm.inhale : 8) - t - 1e-8)) +
    's';
  $('pad').classList.toggle('correct', rising === held);
  $('strength').textContent = 'String ' + percent(duel.strength) + '%';
  $('sync').textContent = Math.round(pulse) + ' bpm · ' + percent(sync) + '% sync';
  $('timer').textContent = Math.max(0, 8 - t).toFixed(1) + 's';
  const tick = Math.min(80, Math.floor(t * 10));
  if ($('ghost').checked) {
    g.path[tick] = g.lift;
    const prev = ghosts[index]?.[tick];
    $('ghostKite').hidden = prev == null;
    if (prev != null) {
      $('ghostKite').style.left = '20%';
      $('ghostKite').style.top = scene.yFor(prev) + 'px';
    }
  }
  $('goal').classList.toggle('aligned', accuracy === 1);
  $('goal').style.left = $('youTag').style.left = scene.w * scene.kiteXFrac + 'px';
  $('goal').style.top = scene.yFor(goal) + 'px';
  $('youTag').style.top = scene.yFor(g.lift) + 'px';
  $('goal').hidden = $('youTag').hidden = false;
  if (duel.result) {
    g.finished = true;
    if ($('ghost').checked) ghosts[index] = g.path;
    $('goal').hidden = $('youTag').hidden = $('ghostKite').hidden = true;
    const won = duel.result.won;
    $('feedback').hidden = false;
    $('announce').textContent = $('feedback').textContent = won
      ? 'Kai Po Che!   +100'
      : 'String cut · Keep your points';
    $('pad').textContent = 'Duel complete';
    $('pad').disabled = true;
    if ($('audio').checked) won ? cues.win() : cues.lose();
  }
  scene.draw(
    (g.snapshot = {
      t,
      lagSec: 0,
      lift: g.lift,
      closeness: accuracy,
      playing: true,
      rhythm,
      strength: duel.strength,
      arousal: Math.max(0, (rise - 2) / 8),
    }),
    dt,
  );
}
requestAnimationFrame(draw);
