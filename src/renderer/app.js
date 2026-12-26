// Manjha renderer: screens, the SmartSpectra session and the game loop.
import { SmartSpectraSDK, breathingMetrics, cardioMetrics, MetricType, ValidationCode, SmartSpectraErrorCode } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { BreathEngine, RateTracker, Score, CoherenceTracker, closeness, correlation, guideHeight, stringStrength, pechWinner } from './breath.js';
import { readMetrics, DemoSignal } from './signals.js';
import { Scene } from './game.js';
import { Cues } from './cues.js';

const $ = (id) => document.getElementById(id);
const ROUND_SEC = 150;
const CAL_SEC = 20; // two 10-second breaths
const RHYTHMS = { classic: { inhale: 4, exhale: 6 }, gentle: { inhale: 3, exhale: 4 } };
const SMILE_THRESHOLD = 60;
const SMILE_COOLDOWN = 8;
const PECH_SEC = 3; // how long a kite fight lasts once strings cross
const RIVAL_EVERY = 14; // seconds between rivals
const RIVAL_HUES = [195, 140, 280, 25, 330, 55];

const HINTS = {
  [ValidationCode.kNoFaceFound]: 'I can’t see your face. Sit in front of the camera.',
  [ValidationCode.kMultipleFacesFound]: 'One player at a time, please.',
  [ValidationCode.kFaceNotCentered]: 'Move to the middle of the frame.',
  [ValidationCode.kFaceTooClose]: 'Lean back a little so your shoulders show.',
  [ValidationCode.kFaceTooFar]: 'Come a little closer.',
  [ValidationCode.kTooDark]: 'It’s a bit dark. Turn on a light in front of you.',
  [ValidationCode.kTooBright]: 'Too much light behind or on you.',
  [ValidationCode.kChestNotVisible]: 'Let the camera see your chest and shoulders.',
  [ValidationCode.kExcessiveMotion]: 'Try to sit still. Only your breath moves the kite.',
  [ValidationCode.kFaceNotForward]: 'Face the screen.',
  [ValidationCode.kFrameRateTooLow]: 'The camera is running slowly. Close other camera apps.',
};

const settings = Object.assign(
  { rhythm: 'classic', sound: true, reducedMotion: false, highContrast: false },
  JSON.parse(localStorage.getItem('manjha-settings') || '{}'),
);
const saveSettings = () => localStorage.setItem('manjha-settings', JSON.stringify(settings));
const rhythm = () => RHYTHMS[settings.rhythm] || RHYTHMS.classic;

const state = {
  config: null,
  sdk: null,
  demo: null,
  phase: 'welcome', // welcome | calibrating | playing | results
  engine: new BreathEngine(),
  breath: new RateTracker(),
  pulse: new RateTracker(),
  heart: new CoherenceTracker(),
  score: new Score(),
  lanterns: 0,
  cut: 0,
  lostKites: 0,
  t0: 0,
  lagSec: 1.5,
  lastSmileT: -99,
  smile: null,
  coherence: null,
  bestCoherence: 0,
  rhythmAvg: 0,
  strength: 0,
  nextRivalT: 8,
  pech: null,
  hrvLatest: null,
};

const scene = new Scene($('sky'));
const cues = new Cues();
scene.onLantern = () => {
  state.lanterns++;
  state.score.bonus(20);
  if (settings.sound) cues.chime(880);
};

const nowSec = () => Date.now() / 1000;
const gameT = () => nowSec() - state.t0;

function show(id) {
  for (const s of document.querySelectorAll('.screen')) s.classList.toggle('active', s.id === id);
}
function setHint(text) {
  $('hint').textContent = text || '';
  $('hint').classList.toggle('hidden', !text);
}
function announce(text) {
  $('live').textContent = text; // read by screen readers
}

// ---------- incoming signal ----------
function onPacket(p) {
  state.engine.push(p.trace);
  state.breath.push(p.breathRate);
  state.pulse.push(p.pulseRate);
  state.heart.pushPulse(p.pulseRate);
  if (p.hrv && p.hrv.length) state.hrvLatest = p.hrv[p.hrv.length - 1];
  if (p.smile !== null) state.smile = p.smile;
  const behind = nowSec() - state.engine.latestTime();
  if (Number.isFinite(behind) && state.engine.latestTime() > 0) {
    const target = Math.min(4, Math.max(1.2, behind + 0.35));
    state.lagSec += (target - state.lagSec) * 0.2;
  }
}

async function startSignal() {
  if (state.config.demo) {
    state.demo = new DemoSignal(onPacket);
    state.demo.start();
    $('demoPill').classList.remove('hidden');
    return;
  }
  const sdk = new SmartSpectraSDK({
    apiKey: state.apiKey,
    requestedMetrics: [...breathingMetrics, ...cardioMetrics, MetricType.EXPRESSIONS],
    enableTelemetry: $('telemetry').checked,
  });
  sdk.on('streamAvailable', (stream) => {
    $('preview').srcObject = stream;
    $('preview').classList.remove('hidden');
  });
  sdk.on('metrics', (buf) => {
    try { onPacket(readMetrics(decodeMetrics(buf))); } catch (e) { console.warn('metrics decode failed', e); }
  });
  sdk.on('validationStatus', (code) => setHint(code === ValidationCode.kOk ? '' : HINTS[code] || ''));
  sdk.on('error', (code, message, retryable) => {
    console.error('SmartSpectra error', code, message);
    if (code === SmartSpectraErrorCode.kAuthenticationFailed) {
      setHint('Presage did not accept the API key. Check it on the start screen.');
      stopRound(true);
    } else if (!retryable) {
      setHint('The camera session stopped: ' + message);
    }
  });
  state.sdk = sdk;
  await sdk.start();
}

async function stopSignal() {
  if (state.demo) { state.demo.stop(); state.demo = null; }
  if (state.sdk) {
    const sdk = state.sdk;
    state.sdk = null;
    try { await sdk.stop(); } catch {}
    sdk.destroy();
  }
  $('preview').srcObject = null;
  $('preview').classList.add('hidden');
  $('demoPill').classList.add('hidden');
}

// ---------- flow ----------
async function beginRound() {
  Object.assign(state, {
    engine: new BreathEngine(), breath: new RateTracker(), pulse: new RateTracker(), heart: new CoherenceTracker(),
    score: new Score(), lanterns: 0, cut: 0, lostKites: 0, smile: null, coherence: null, bestCoherence: 0,
    rhythmAvg: 0, strength: 0, nextRivalT: 8, pech: null, hrvLatest: null,
  });
  scene.lanterns = []; scene.nextLanternT = 0; scene.rivals = []; scene.lost = null;
  scene.reducedMotion = settings.reducedMotion; scene.highContrast = settings.highContrast;
  document.body.classList.toggle('contrast', settings.highContrast);
  cues.resume();
  state.phase = 'calibrating';
  show('calibrate');
  $('calStatus').textContent = 'Starting camera…';
  $('calBar').style.width = '0%';
  try {
    await startSignal();
  } catch (e) {
    console.error(e);
    $('calStatus').textContent = 'Could not start the camera: ' + (e && e.message ? e.message : e);
    return;
  }
  state.t0 = nowSec();
  state.calStart = nowSec();
  $('cue').classList.remove('hidden');
}

function finishCalibration() {
  const xs = [], ys = [];
  for (let tau = state.calStart; tau < nowSec() - state.lagSec; tau += 0.1) {
    const raw = state.engine.rawAt(tau);
    if (raw === null) continue;
    xs.push(raw);
    ys.push(guideHeight(tau - state.t0, rhythm()));
  }
  const r = correlation(xs, ys);
  state.engine.invert = r < 0;
  state.heart.setBaseline();
  console.log('calibration correlation', r.toFixed(2), 'from', xs.length, 'samples; resting pulse', state.heart.baseline);
  state.phase = 'playing';
  state.t0 = nowSec();
  state.engine._ema = null;
  scene.lanterns = []; scene.nextLanternT = 0;
  show(null);
  $('hud').classList.remove('hidden');
  $('strengthWrap').classList.remove('hidden');
  announce('Round started. Breathe with the string. Rival kites are coming.');
}

async function stopRound(aborted = false) {
  if (state.phase === 'results' || state.phase === 'welcome') return;
  state.phase = aborted ? 'welcome' : 'results';
  $('hud').classList.add('hidden');
  $('cue').classList.add('hidden');
  $('strengthWrap').classList.add('hidden');
  $('pech').classList.add('hidden');
  state.pech = null;
  setHint(aborted ? $('hint').textContent : '');
  await stopSignal();
  if (aborted) { show('welcome'); return; }
  const s = state.score;
  $('resScore').textContent = Math.round(s.points);
  $('resCut').textContent = state.cut;
  $('resSync').textContent = Math.round(state.bestCoherence * 100) + '%';
  $('resRhythm').textContent = s.inRhythmPct() + '%';
  $('resTitle').textContent = state.cut >= 4 ? 'Sky champion' : state.cut >= 2 ? 'Golden string' : 'Good first flight';
  const b = state.breath;
  const lastB = b.history[b.history.length - 1];
  const lines = [];
  if (b.first && lastB) lines.push(`${state.config.demo ? 'Demo signal: b' : 'B'}reathing went from about ${b.first.value.toFixed(0)} to ${lastB.value.toFixed(0)} breaths a minute.`);
  if (state.heart.baseline) lines.push(`Resting pulse at the start was about ${Math.round(state.heart.baseline)}.`);
  if (state.lostKites) lines.push(`${state.lostKites} kite${state.lostKites > 1 ? 's' : ''} lost in fights. A calmer, slower breath makes the string stronger.`);
  $('resBreath').textContent = lines.join(' ') || 'The camera did not get a steady reading this round. Good light and a still seat help.';
  show('results');
  announce(`Round complete. ${state.cut} kites cut. Score ${Math.round(s.points)}.`);
}

// ---------- kite fights ----------
function updatePech(t, dt) {
  // Spawn rivals that get a little tougher as the round goes on.
  if (t > state.nextRivalT && !scene.lost) {
    const progress = Math.min(1, t / ROUND_SEC);
    const strength = 0.3 + 0.4 * progress + (Math.random() - 0.5) * 0.1;
    scene.spawnRival(Math.max(0.2, Math.min(0.85, strength)), RIVAL_HUES[state.cut % RIVAL_HUES.length]);
    state.nextRivalT = t + RIVAL_EVERY;
  }
  const kiteX = scene.w * scene.kiteXFrac;
  for (const r of scene.rivals) {
    if (r.state === 'flying' && !r.fought && r.x - kiteX < 260 && r.x > kiteX && !scene.lost && !state.pech) {
      r.fought = true;
      r.state = 'pech';
      state.pech = { rival: r, endsAt: t + PECH_SEC };
      $('pech').classList.remove('hidden');
      announce('Pech! Your strings are crossed. Breathe slow and steady.');
      if (settings.sound) cues.chime(440);
    }
  }
  if (state.pech) {
    const left = Math.max(0, state.pech.endsAt - t);
    $('pechText').textContent = `Pech! ${left.toFixed(1)}s`;
    $('pechYou').style.width = Math.round(state.strength * 100) + '%';
    $('pechThem').style.width = Math.round(state.pech.rival.strength * 100) + '%';
    if (left <= 0) {
      const r = state.pech.rival;
      const winner = pechWinner(state.strength, r.strength);
      $('pech').classList.add('hidden');
      state.pech = null;
      if (winner === 'you') {
        r.state = 'cut';
        state.cut++;
        state.score.bonus(100);
        scene.burst(r.x, r.y || scene.h / 3, '#ffd23f', 60, 'Kai Po Che!');
        announce('Kai Po Che! You cut their kite.');
        if (settings.sound) cues.win();
      } else {
        r.state = 'flying'; // they fly on past you
        state.lostKites++;
        scene.loseKite(kiteX, scene.kiteY || scene.h / 2);
        announce('Your string was cut. A new kite is up.');
        if (settings.sound) cues.lose();
      }
    }
  }
}

// ---------- loop ----------
let lastFrame = performance.now();
let lastCueDir = null;
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const R = rhythm();
  if (state.phase === 'calibrating') {
    const p = Math.min(1, (nowSec() - state.calStart) / CAL_SEC);
    $('calBar').style.width = (p * 100).toFixed(0) + '%';
    $('calStatus').textContent = state.engine.latestTime() ? 'Reading your breath and pulse…' : 'Waiting for the camera to find you…';
    if (!state.engine.latestTime()) state.calStart = nowSec();
    else if (p >= 1) { finishCalibration(); requestAnimationFrame(frame); return; }
  }

  const t = state.phase === 'welcome' || state.phase === 'results' ? now / 1000 : gameT();
  const live = state.phase === 'calibrating' || state.phase === 'playing';
  const playbackT = nowSec() - state.lagSec;
  const lift = live ? state.engine.liftAt(playbackT) : null;
  const guide = guideHeight(t - state.lagSec, R);
  const c = closeness(lift, guide);
  if (live) state.heart.pushLift(playbackT, lift);

  if (live) {
    const g = guideHeight(t, R);
    const rising = guideHeight(t + 0.05, R) > g;
    $('cueText').textContent = rising ? 'Breathe in' : 'Breathe out';
    $('cueOrb').style.transform = `scale(${0.6 + g * 0.8})`;
    if (settings.sound && rising !== lastCueDir) { cues.breath(rising, rising ? R.inhale : R.exhale); lastCueDir = rising; }
  }

  let arousalK = 0;
  if (state.phase === 'playing') {
    state.score.frame(c, dt);
    state.rhythmAvg += (c - state.rhythmAvg) * Math.min(1, dt / 8);
    const coh = state.heart.coherence();
    if (coh.value !== null) {
      state.coherence = coh.value;
      state.bestCoherence = Math.max(state.bestCoherence, coh.value);
    }
    const arousal = state.heart.arousal();
    arousalK = Math.min(1, Math.max(0, (arousal - 2) / 8));
    const target = stringStrength({ coherence: state.coherence || 0, rhythm: state.rhythmAvg, arousalBpm: arousal });
    state.strength += (target - state.strength) * Math.min(1, dt * 1.5);
    updatePech(t, dt);

    if (state.smile !== null && state.smile >= SMILE_THRESHOLD && t - state.lastSmileT > SMILE_COOLDOWN) {
      state.lastSmileT = t;
      state.score.bonus(30);
      scene.burst(scene.w * scene.kiteXFrac, scene.kiteY || scene.h / 2, '#ffe6aa', 30, 'Shabash!');
    }
    state.smile = null;
    const left = Math.max(0, ROUND_SEC - t);
    $('timer').textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    $('score').textContent = Math.round(state.score.points);
    $('cut').textContent = state.cut;
    $('sync').textContent = state.coherence === null ? '…' : Math.round(state.coherence * 100) + '%';
    const pr = state.pulse.latest;
    $('pulse').textContent = pr ? Math.round(pr.value) + (pr.stable ? '' : '…') : '–';
    $('strengthBar').style.width = Math.round(state.strength * 100) + '%';
    $('strengthLabel').textContent = state.strength > 0.65 ? 'Golden manjha' : state.strength > 0.4 ? 'Strong' : 'Cotton thread';
    $('stormNote').classList.toggle('hidden', arousalK < 0.25);
    if (left <= 0) stopRound();
  }

  scene.draw({ t, lagSec: state.lagSec, lift, closeness: c, playing: state.phase === 'playing', rhythm: R, strength: state.strength, arousal: arousalK }, dt);
  requestAnimationFrame(frame);
}

// ---------- welcome screen ----------
function refreshStart() {
  const keyOk = state.config.demo || state.config.apiKey || $('apiKey').value.trim().length > 8;
  $('startBtn').disabled = !($('consent').checked && keyOk);
}

function bindSettings() {
  $('setRhythm').value = settings.rhythm;
  $('setSound').checked = settings.sound;
  $('setMotion').checked = settings.reducedMotion;
  $('setContrast').checked = settings.highContrast;
  document.body.classList.toggle('contrast', settings.highContrast);
  $('setRhythm').addEventListener('change', (e) => { settings.rhythm = e.target.value; saveSettings(); });
  $('setSound').addEventListener('change', (e) => { settings.sound = e.target.checked; saveSettings(); });
  $('setMotion').addEventListener('change', (e) => { settings.reducedMotion = e.target.checked; saveSettings(); });
  $('setContrast').addEventListener('change', (e) => {
    settings.highContrast = e.target.checked; saveSettings();
    document.body.classList.toggle('contrast', settings.highContrast);
  });
}

async function init() {
  state.config = await window.patang.config();
  $('demoBadge').classList.toggle('hidden', !state.config.demo);
  $('keyRow').classList.toggle('hidden', state.config.demo || !!state.config.apiKey);
  for (const id of ['consent', 'apiKey']) $(id).addEventListener('input', refreshStart);
  for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => window.patang.open(b.dataset.open));
  bindSettings();
  $('startBtn').addEventListener('click', async () => {
    state.apiKey = state.config.apiKey || $('apiKey').value.trim();
    if (!state.config.apiKey && $('rememberKey').checked) {
      const res = await window.patang.saveKey(state.apiKey);
      if (!res.saved) console.warn('key not saved:', res.reason);
    }
    setHint('');
    beginRound();
  });
  $('againBtn').addEventListener('click', beginRound);
  $('doneBtn').addEventListener('click', () => { state.phase = 'welcome'; show('welcome'); });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && (state.phase === 'playing' || state.phase === 'calibrating')) stopRound(); });
  refreshStart();
  requestAnimationFrame(frame);
  if (state.config.autoplay && state.config.demo) {
    setTimeout(() => { $('consent').checked = true; refreshStart(); $('startBtn').click(); }, 1500);
  }
}

init();
