import { Scene } from '../src/renderer/game.js';
import { PracticeFlight, REVIEW_AT } from './flight.js';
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
  game = new PracticeFlight(tournament, index, rhythm, performance.now(), $('ghost').checked);
  $('pad').textContent = 'Hold to rise · ' + rhythm.inhale + 's';
  $('timer').textContent = '8.0s';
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
    else game.setHeld(true, performance.now());
  };
  el.onclick = (e) => {
    if (e.detail === 0 && !game) start();
  };
}
const release = () => game?.setHeld(false, performance.now());
document.addEventListener('visibilitychange', () => {
  game?.visibility(document.hidden, performance.now());
  last = 0;
  slowFrames = fastFrames = 0;
  if (document.hidden) cues.stop();
  else if (game && $('audio').checked) {
    cues.resume();
    game.lastPhase = null;
  }
});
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
  else game.setHeld(true, performance.now());
});
window.addEventListener('keyup', (e) => {
  if (['Space', 'Enter'].includes(e.code)) release();
});
// Only lower the scene resolution after sustained slow frames. The HUD,
// controls and replay always stay at native resolution.
let slowFrames = 0, fastFrames = 0;
function adaptResolution(gap) {
  slowFrames = gap > 65 ? slowFrames + 1 : 0;
  fastFrames = gap < 42 ? fastFrames + 1 : 0;
  if (slowFrames < 5 && fastFrames < 120) return;
  const scale = slowFrames >= 5 ? 0.65 : 1;
  slowFrames = fastFrames = 0;
  if ((scene.renderScale ?? 1) === scale) return;
  scene.renderScale = scale;
  scene.resize();
}

function draw(ms) {
  requestAnimationFrame(draw);
  if (document.hidden || review.dialog.open || ms - last < 28) return;
  const gap = last ? ms - last : 0;
  if (gap) adaptResolution(gap);
  last = ms;
  scene.reducedMotion = $('motion').checked;
  const g = game;
  if (!g) {
    scene.draw({ idle: true, t: ms * 0.001, lagSec: 0, lift: null, rhythm, arousal: 0 }, Math.min(0.1, gap / 1000));
    return;
  }
  const elapsed = g.advance(performance.now());
  if (!g.frame) return;
  // Rendering can skip frames. Only paint the latest state, including after a stall.
  const dt = Math.min(0.25, elapsed - (g.lastPaint ?? 0));
  g.lastPaint = elapsed;
  if (g.finished) {
    scene.draw({ ...g.snapshot, t: elapsed }, dt);
    if (elapsed >= REVIEW_AT) {
      game = null;
      cues.stop();
      showReview();
    }
    return;
  }
  const { index, held } = g;
  const { t, goal, accuracy, sync, pulse, rise, duel } = g.frame;
  const rising = t < rhythm.inhale;
  duelMeter(duel, sync);
  $('coach').classList.toggle('hidden', !duel.approach);
  $('coach').textContent = rivals[index].strategy + ' Cut in ' + Math.max(0, Math.ceil(8 - t)) + 's.';
  if (rising !== g.lastPhase) {
    g.lastPhase = rising;
    if ($('audio').checked && !duel.result) cues.breath(rising, (rising ? rhythm.inhale : 8) - t);
    $('announce').textContent = rising ? 'Hold to climb' : 'Release to descend';
  }
  if (duel.left && !g.announced) {
    g.announced = true;
    $('announce').textContent = 'Strings crossed. ' + rivals[index].strategy;
  }
  $('pad').textContent =
    (rising ? 'Hold to rise' : 'Release to fall') +
    ' · ' +
    Math.max(1, Math.ceil((rising ? rhythm.inhale : 8) - t - 1e-8)) +
    's';
  $('pad').classList.toggle('correct', rising === held);
  $('strength').textContent = 'String ' + percent(duel.strength) + '%';
  $('sync').textContent = Math.round(pulse) + ' bpm · ' + percent(sync) + '% sync';
  $('timer').textContent = Math.max(0, 8 - t).toFixed(1) + 's';
  if (g.path) {
    const tick = g.path.length - 1;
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
    if (g.path) ghosts[index] = g.path;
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
