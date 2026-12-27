import { DURATION, percent, verdict } from './duel.js';

// A scrubber over numeric snapshots. No camera frames, video, raw packets or persistent storage.
export function createReview() {
  const dialog = document.createElement('dialog');
  dialog.id = 'review';
  dialog.setAttribute('aria-labelledby', 'decision');
  dialog.innerHTML = `
    <div class="row"><div class="eyebrow" id="reviewMode"></div>
    <button id="closeReview" aria-label="Close replay">✕</button></div>
    <h2 id="decision"></h2>
    <div id="why"></div>
    <div class="row"><select id="pickFight" aria-label="Choose duel"></select><span id="elapsed"></span></div>
    <canvas id="trace" width="960" height="256" aria-label="Gold shows your string strength and blue shows your rival’s. The dotted line follows your kite."></canvas>
    <div class="row"><button id="playReview">Replay</button>
    <input id="seek" aria-label="Duel position" type="range" min="0" step="1"></div>
    <div class="readings"></div><p class="fine" id="breakdown"></p>
    <button class="primary" id="continueReview">Back to results</button>`;
  document.body.append(dialog);
  const el = (id) => dialog.querySelector('#' + id);
  const canvas = el('trace'),
    ctx = canvas.getContext('2d'),
    seek = el('seek'),
    picker = el('pickFight');
  const labels = ['Ring match', 'Pulse', 'Heart sync', 'You', 'Rival', 'Margin'];
  const values = labels.map((label) => {
    const tile = document.createElement('div'),
      num = document.createElement('b');
    tile.append(label, num);
    dialog.querySelector('.readings').append(tile);
    return num;
  });
  let history = [],
    current,
    raf,
    reduced;
  function draw(index) {
    const f = current.frames[index];
    seek.value = index;
    const time = f.t.toFixed(2) + 's / 3.00s';
    el('elapsed').textContent = time;
    seek.setAttribute('aria-valuetext', time);
    const pct = (n) => (n == null ? '—' : percent(n) + '%');
    const fields = [
      pct(f.accuracy),
      f.pulse == null ? '—' : Math.round(f.pulse) + ' bpm',
      pct(f.sync),
      pct(f.strength),
      pct(f.rival),
      (f.margin > 0 ? '+' : '') + f.margin,
    ];
    values.forEach((node, i) => (node.textContent = fields[i]));
    const x = (p) => 20 + (p.t / DURATION) * 920,
      y = (v) => 226 - v * 198;
    ctx.clearRect(0, 0, 960, 256);
    ctx.fillStyle = '#f9b54217';
    ctx.fillRect(572, 0, 388, 256);
    for (const n of [0, 0.25, 0.5, 0.75, 1]) {
      ctx.fillStyle = '#f3e7ff24';
      ctx.fillRect(20, y(n), 920, 2);
    }
    for (const [field, color] of [
      ['lift', '#f8ecff9c'],
      ['rival', '#71deff'],
      ['strength', '#ffcf77'],
    ]) {
      ctx.beginPath();
      ctx.lineWidth = field === 'lift' ? 3 : 6;
      ctx.setLineDash(field === 'lift' ? [7, 8] : []);
      for (const a of current.frames) ctx.lineTo(x(a), y(a[field]));
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x(f), y(f[field]), 8, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.fillStyle = '#fff';
    ctx.fillRect(x(f) - 1, 0, 2, 256);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = null;
    el('playReview').textContent = 'Replay';
  }
  function play() {
    if (raf) return stop();
    let start;
    const next = (ms) => {
      start ??= ms;
      const t = (ms - start) / 1500;
      const index = current.frames.findIndex((f) => f.t >= t);
      draw(index < 0 ? current.frames.length - 1 : index);
      if (t < DURATION) raf = requestAnimationFrame(next);
      else stop();
    };
    draw(0);
    raf = requestAnimationFrame(next);
    el('playReview').textContent = 'Pause';
  }
  function select() {
    stop();
    current = history[Number(picker.value)];
    seek.max = current.frames.length - 1;
    const f = current.final;
    el('decision').textContent = current.comeback
      ? 'Comeback cut!'
      : current.won
        ? 'Kai Po Che!'
        : 'Your string snapped';
    el('why').textContent = verdict(current);
    const outcome =
      f.margin === 0
        ? 'A visible tie goes to you.'
        : current.won
          ? 'Gold beat blue at zero.'
          : 'Blue beat gold at zero.';
    el('breakdown').textContent =
      outcome +
      ' ' +
      (current.type === 1 ? 'Guarding the ring reduced the feint by ' + percent(f.guard) + ' points. ' : '') +
      (el('reviewMode').textContent.startsWith('Simulation')
        ? 'Climb with the ring to build base strength. '
        : f.sync == null
          ? 'Breath alone set your base. '
          : 'Sync, rhythm and pulse set your base. ') +
      'The shaded final 1.2s adds up to 16 points for staying in the ring. Dots show kite height.';
    draw(current.frames.length - 1);
    if (!reduced) play();
  }
  el('playReview').onclick = play;
  seek.oninput = () => {
    stop();
    draw(Number(seek.value));
  };
  picker.onchange = select;
  el('closeReview').onclick = el('continueReview').onclick = () => dialog.close();
  function clear() {
    stop();
    history = [];
    current = null;
    picker.replaceChildren();
    ctx.clearRect(0, 0, 960, 256);
    for (const node of [...values, el('why'), el('breakdown'), el('decision')]) node.textContent = '';
  }
  dialog.onclose = clear;
  return {
    open(items, mode, motion, action = 'Back to results') {
      if (!items.length) return;
      history = items;
      reduced = motion;
      el('reviewMode').textContent = mode + ' · Duel replay';
      el('continueReview').textContent = action;
      picker.replaceChildren(
        ...items.map((r, i) => new Option(i + 1 + ' · ' + r.name + ' · ' + (r.won ? 'Win' : 'Loss'), i)),
      );
      picker.value = items.length - 1;
      dialog.showModal();
      select();
    },
    dialog,
    clear,
  };
}
