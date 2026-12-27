import { hintFor, percent } from './duel.js';
const $ = (id) => document.getElementById(id);
export function duelMeter({ rival, frame, left }, sync) {
  $('pech').classList.toggle('hidden', !left);
  if (!left) return;
  $('pechText').textContent = rival.name + ' · ' + left.toFixed(1) + 's';
  for (const [label, bar, value] of [
    ['youPct', 'pechYou', frame.strength],
    ['rivalPct', 'pechThem', frame.rival],
  ]) {
    $(bar).style.width = $(label).textContent = percent(value) + '%';
  }
  $('duelTip').textContent =
    left > 1.2
      ? hintFor(rival, sync)
      : frame.margin < 0
        ? 'Behind! Match the ring to recover.'
        : 'Stay with the ring. Auto-cut at zero.';
}
