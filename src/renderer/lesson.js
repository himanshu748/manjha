// Camera-free exercise. The button substitutes for a breath only inside this dialog.
import { guideHeight, closeness, pechWinner } from './breath.js';

export function bindLesson(rhythm) {
  const $ = (id) => document.getElementById(id);
  const dialog = $('lesson'),
    pad = $('holdBreath');
  let phase = 'ready',
    held = false,
    lift = 0.12,
    elapsed = 0,
    meter = 0,
    previous = 0,
    frameId;
  function display(goal) {
    $('lessonGoal').style.bottom = goal * 100 + '%';
    $('lessonKite').style.bottom = lift * 100 + '%';
    $('practiceStrength').style.width = Math.round(meter * 100) + '%';
    $('practicePercent').textContent = Math.round(meter * 100) + '%';
    $('lessonGoal').classList.toggle('aligned', Math.abs(lift - goal) < 0.14);
  }
  function reset() {
    cancelAnimationFrame(frameId);
    held = false;
    lift = 0.12;
    elapsed = 0;
    meter = 0;
    phase = 'ready';
    $('lessonStatus').textContent = 'Hold the button to start';
    $('lessonStep').textContent =
      'Space is for practice only. Hold it to rise and release to fall. In live play, just breathe.';
    pad.textContent = 'Hold to practise · Space';
    display(0.12);
  }
  function tick(ms) {
    if (!dialog.open || phase !== 'running') return;
    const dt = Math.min(0.1, (ms - previous) / 1000);
    previous = ms;
    const r = rhythm(),
      total = r.inhale + r.exhale;
    elapsed += dt;
    const t = Math.min(total - 0.001, elapsed),
      goal = guideHeight(t, r);
    // Match the guide curve while the player holds or releases on cue.
    const delta = (0.76 * dt) / (held ? r.inhale : r.exhale);
    lift = Math.max(0.12, Math.min(0.88, lift + (held ? delta : -delta)));
    const left = Math.max(0, total - elapsed);
    const rising = elapsed < r.inhale;
    meter = Math.max(0, Math.min(1, meter + ((closeness(lift, goal) - 0.35) * 1.5 * dt) / total));
    display(goal);
    $('lessonStatus').textContent =
      (rising ? 'Hold · Breathe in' : 'Release · Breathe out') +
      '  ' +
      Math.ceil(rising ? r.inhale - elapsed : left) +
      's';
    pad.textContent = rising ? 'Keep holding' : 'Let go';
    $('lessonStep').textContent =
      left <= 3
        ? 'Strings crossed! The longer bar wins in ' + left.toFixed(1) + 's. Keep following the cue.'
        : rising
          ? 'Keep the kite inside the ring. Matching the rhythm fills your gold bar.'
          : 'Let go as the ring falls. The kite will cross the rival’s string automatically.';
    if (left > 0) {
      frameId = requestAnimationFrame(tick);
      return;
    }
    phase = 'done';
    held = false;
    const won = pechWinner(meter, 0.52) === 'you';
    $('lessonStatus').textContent = won ? 'You cut the rival!  +100' : 'The rival cut your string';
    $('lessonStep').textContent = won
      ? 'You reached 52% or more at zero. In live play, steady timing and heart–breath sync build your strength.'
      : 'Your bar was shorter at zero. Try holding through the rise, then let go as the ring falls.';
    pad.textContent = 'Practise again';
  }
  function down() {
    if (phase === 'done') {
      reset();
      return;
    }
    held = true;
    if (phase === 'ready') {
      phase = 'running';
      previous = performance.now();
      frameId = requestAnimationFrame(tick);
    }
  }
  pad.onpointerdown = (e) => {
    pad.setPointerCapture(e.pointerId);
    down();
  };
  pad.onlostpointercapture =
    pad.onpointerup =
    pad.onpointercancel =
      () => {
        held = false;
      };
  pad.onkeydown = (e) => {
    if (['Space', 'Enter'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) down();
    }
  };
  pad.onkeyup = () => {
    held = false;
  };
  pad.onblur = () => {
    held = false;
  };
  $('learnBtn').onclick = () => {
    reset();
    dialog.showModal();
    pad.focus();
  };
  $('lessonDone').onclick = $('lessonClose').onclick = () => dialog.close();
  dialog.onclose = () => {
    held = false;
    cancelAnimationFrame(frameId);
  };
}
