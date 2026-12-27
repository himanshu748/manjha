// Manjha renderer: screens, the SmartSpectra session and the game loop.
import {
  SmartSpectraSDK,
  MetricType,
  ValidationCode,
  SmartSpectraErrorCode,
} from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import {
  fresh,
  BreathEngine,
  RateTracker,
  Score,
  CoherenceTracker,
  closeness,
  correlation,
  guideHeight,
  stringStrength,
  pechWinner,
} from './breath.js';
import { readMetrics, DemoSignal } from './signals.js';
import { Scene } from './game.js';
import { Cues } from './cues.js';

const $ = (id) => document.getElementById(id);
const ROUND_SEC = 150;
const MAX_WAIT = 55;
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

import { bindLesson } from './lesson.js';
import { Replay } from './record.js';
import { cameraPanel } from './preview.js';
const camera = cameraPanel();

const settings = {
  preview: false,
  rhythm: 'classic',
  sound: true,
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  highContrast: false,
};
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('manjha-settings') || '{}'));
} catch {}
const rhythm = () => RHYTHMS[settings.rhythm] || RHYTHMS.classic;
const scene = new Scene($('sky'));
const cues = new Cues();
const nowSec = () => Date.now() / 1000;
let config,
  demo = false,
  useConfigured = true,
  state = null,
  replay = null,
  closing = false,
  noticeUntil = 0;
const visible = (id, on) => $(id).classList.toggle('hidden', !on);
const show = (id) =>
  document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === id));
const announce = (text) => ($('live').textContent = text);
function hint(text = '') {
  $('hint').textContent = text;
  visible('hint', !!text);
}
function error(text = '') {
  $('error').textContent = text;
  visible('error', !!text);
  if (text) $('error').scrollIntoView({ block: 'nearest' });
}
function toast(text) {
  noticeUntil = nowSec() + 3;
  hint(text);
  announce(text);
}
scene.onLantern = () => {
  if (!state || state.phase !== 'playing' || state.paused) return;
  state.score.bonus(20);
  if (settings.sound) cues.chime(880);
};
const selectedKey = () => (useConfigured ? config.apiKey : $('apiKey').value.trim());
function refreshStart() {
  const known = !!config.apiKey && useConfigured;
  $('liveMode').setAttribute('aria-pressed', String(!demo));
  $('demoMode').setAttribute('aria-pressed', String(demo));
  visible('cameraOptions', !demo);
  $('checkCamera').disabled = demo || !$('consent').checked;
  visible('demoInfo', demo);
  visible('savedRow', known);
  visible('keyRow', !known);
  $('keyStatus').textContent =
    { saved: 'Saved key available', env: 'Key from environment', file: 'Key from .env' }[config.keySource] ||
    'Key available';
  visible('forgetKey', config.keySource === 'saved');
  $('rememberKey').disabled = !config.canRemember || ['env', 'file'].includes(config.keySource);
  if ($('rememberKey').disabled) $('rememberKey').checked = false;
  $('startBtn').disabled =
    !!state || closing || (!demo && (!$('consent').checked || selectedKey().length < 8));
  visible('saveHint', $('record').checked);
  $('saveHint').textContent = 'Save on the results screen. The suggested folder is ' + (config.videoFolder || 'Videos') + '.';
  $('startLabel').textContent =
    (demo ? 'Watch demo' : 'Start flying') + ($('record').checked ? ' & record' : '');
}
function welcome(message = '') {
  camera.end();
  replay = null;
  noticeUntil = 0;
  for (const id of ['consent', 'record', 'telemetry', 'rememberKey']) $(id).checked = false;
  for (const id of [
    'resBreath',
    'resSync',
    'resScore',
    'resCut',
    'resRhythm',
    'live',
    'recordStatus',
    'pulse',
    'sync',
  ])
    $(id).textContent = '';
  $('apiKey').value = '';
  show('welcome');
  refreshStart();
  error(message);
  $('welcome').scrollTop = message ? $('welcome').scrollHeight : 0;
}
function packet(session, p) {
  if (state !== session) return;
  const s = session;
  s.engine.push(p.trace);
  s.breath.push(p.breathRate);
  s.heart.pushPulse(p.pulseRate);
  if (p.trace.length || p.pulseRate.length) s.transientUntil = 0;
  if (p.smile !== null) s.smile = p.smile;
  if (p.trace.length) {
    const target = Math.min(4, Math.max(1.2, nowSec() - s.engine.latestTime() + 0.45));
    s.lagSec += (target - s.lagSec) * 0.2;
  }
}
const errors = {
  [SmartSpectraErrorCode.kAuthenticationFailed]:
    'Presage rejected this key. Check it in the developer portal and enter a new key.',
  [SmartSpectraErrorCode.kCreditExhausted]:
    'Your Presage credits have run out. Check the portal or try the demo.',
  [SmartSpectraErrorCode.kMetricNotAuthorized]:
    'Your key does not include the requested metrics. Check your Presage plan.',
  [SmartSpectraErrorCode.kInputUnavailable]:
    'Camera unavailable. Check permission or switch camera mode under Play your way.',
  [SmartSpectraErrorCode.kNetworkError]: 'Presage could not connect. Check your network and retry.',
};
function fail(s, code, reason) {
  if (state !== s) return;
  if (code === SmartSpectraErrorCode.kAuthenticationFailed) useConfigured = false;
  stopRound(
    errors[code] || reason || 'The camera stopped. Allow camera access, check your key and try again.',
  );
}
const release = (stream) => stream?.getTracks().forEach((t) => t.stop());
async function startSignal(s, key) {
  if (s.demo) {
    s.signal = new DemoSignal((p) => packet(s, p));
    s.signal.start();
    return;
  }
  let stream;
  if (settings.preview) {
    // An Esc during the permission prompt invalidates the entire pending session.
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: false,
    });
    if (state !== s) {
      release(stream);
      return;
    }
    s.stream = stream;
    for (const t of stream.getTracks()) t.onended = () => fail(s);
  } else {
    if (!(await window.patang.askCamera())) throw new DOMException('Camera denied', 'NotAllowedError');
    if (state !== s) return;
  }
  $('calStatus').textContent = 'Camera ready. Starting Presage…';
  const sdk = (s.sdk = new SmartSpectraSDK({
    apiKey: key,
    requestedMetrics: [
      MetricType.CHEST_BREATHING,
      MetricType.BREATHING_RATE,
      MetricType.PULSE_RATE,
      MetricType.EXPRESSIONS,
    ],
    enableTelemetry: $('telemetry').checked,
    sendTimeoutMs: 30000,
  }));
  if (stream) sdk.useMediaStream(stream);
  sdk.on('metrics', (buf) => {
    if (state !== s) return;
    try {
      packet(s, readMetrics(decodeMetrics(buf)));
    } catch {
      fail(s, null, 'Could not read the Presage data. Restart the round.');
    }
  });
  sdk.on('validationStatus', (code) => {
    if (state === s)
      s.coaching = code === ValidationCode.kOk ? '' : HINTS[code] || 'Keep your face and shoulders in view.';
  });
  sdk.on('error', (code, _message, retryable) => {
    if (!retryable || errors[code])
      fail(
        s,
        code,
        'Presage stopped (SDK ' + code + '). Check your key or switch camera mode in Play your way.',
      );
    else if (state === s) {
      s.transient =
        {
          [SmartSpectraErrorCode.kTimestampGap]: 'Camera frames are arriving slowly.',
          [SmartSpectraErrorCode.kSustainedLowFrameRate]:
            'Close other camera apps to improve the frame rate.',
          [SmartSpectraErrorCode.kProcessingFailed]:
            'Presage is recovering. Keep your face still and well lit.',
        }[code] || 'Presage is recovering (SDK ' + code + ').';
      s.transientUntil = nowSec() + 2;
    }
  });
  if (stream) await sdk.start();
  else {
    // The SDK renderer has already attached the port and registered its decoders.
    // The utility process owns the camera, so no WebCodecs frame pump is needed.
    window.__smartspectraBridge.postMessage({ kind: 'startCamera' });
  }
}
async function beginRound() {
  if (state || closing || (!demo && (!$('consent').checked || selectedKey().length < 8))) return;
  const checkedCamera = camera.checking;
  camera.dismissCheck();
  const key = demo ? '' : selectedKey();
  const remember = !demo && !useConfigured && $('rememberKey').checked;
  const s = (state = {
    demo,
    phase: 'starting',
    started: nowSec(),
    elapsed: 0,
    phaseStart: 0,
    engine: new BreathEngine(),
    breath: new RateTracker(),
    heart: new CoherenceTracker(),
    score: new Score(),
    cut: 0,
    lostKites: 0,
    smile: null,
    lastSmileT: -99,
    coherence: null,
    bestCoherence: 0,
    rhythmAvg: 0,
    strength: 0,
    nextRivalT: 8,
    pech: null,
    lagSec: 1.5,
    coaching: '',
    lastCue: null,
    paused: false,
  });
  $('consent').checked = false;
  $('apiKey').value = '';
  scene.lanterns = [];
  scene.nextLanternT = 0;
  scene.rivals = [];
  scene.lost = null;
  scene.kiteY = null;
  scene.storm = 0;
  if (settings.sound) cues.resume();
  noticeUntil = 0;
  error();
  hint();
  show('calibrate');
  $('calStatus').textContent = demo
    ? 'Loading demo…'
    : 'Allow camera access to begin. Keep your face and shoulders in view.';
  $('calLabel').textContent = 'Getting ready';
  $('calBar').style.width = '0%';
  $('source').classList.toggle('demo', demo);
  $('source').textContent = demo ? 'Demo signal' : 'Presage · Starting';
  visible('source', true);
  visible('stopBtn', true);
  $('stopBtn').focus();
  try {
    if (remember) {
      const res = await window.patang.saveKey(key);
      if (state !== s) return;
      if (!res.saved) {
        fail(s, null, 'Could not save securely. Try again with Remember turned off.');
        return;
      }
      config = await window.patang.config();
      useConfigured = !!config.apiKey;
      if (state !== s) return;
    }
    await startSignal(s, key);
    if (state !== s) return;
    if (!demo) camera.attach(s, checkedCamera || !!s.stream);
    s.recordingRequested = $('record').checked;
    s.phase = 'calibrating';
    s.started = s.phaseStart = nowSec();
    visible('cue', true);
    $('source').textContent = (demo ? 'Demo signal' : 'Presage · Live') + (s.recorder ? '  • REC' : '');
    announce('Practice round. Follow the breathing cue.');
  } catch (e) {
    const code = e?.code;
    console.warn('Start failed', e?.name, code, s.sdk ? 'sensor' : 'camera');
    const reason =
      code === 'SMARTSPECTRA_IPC_TIMEOUT'
        ? 'Presage took too long to start. Close other camera apps and retry.'
        : e?.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow the camera in system settings, then try again or choose the demo.'
          : e?.name === 'NotFoundError'
            ? 'No camera found. Connect a camera or choose the demo.'
            : e?.name === 'NotReadableError'
              ? 'Camera unavailable. Close other camera apps and retry.'
              : 'Could not start. Check your camera, recording settings and Presage key, then try again.';
    fail(s, code, reason);
  }
}
function finishCalibration(s, now) {
  const xs = [],
    ys = [];
  for (let tau = s.calStart; tau < now - s.lagSec; tau += 0.1) {
    const raw = s.engine.rawAt(tau);
    if (raw !== null) {
      xs.push(raw);
      ys.push(guideHeight(tau - s.phaseStart, rhythm()));
    }
  }
  if (xs.length < 60 || !s.engine.range() || s.heart.setBaseline() === null) return;
  s.engine.invert = correlation(xs, ys) < 0;
  if (s.engine.invert) for (const p of s.heart.lift) p.v = 1 - p.v;
  s.engine._ema = null;
  s.phase = 'playing';
  s.phaseStart = now;
  s.elapsed = 0;
  show(null);
  visible('hud', true);
  hint();
  announce('Round started. Follow the bead. Rival kites are coming.');
}
async function stopRound(message = '') {
  if (!state) return;
  const s = state;
  closing = true;
  state = null;
  s.signal?.stop();
  release(s.stream);
  camera.end();
  for (const id of ['source', 'cue', 'hud', 'pech', 'stopBtn']) visible(id, false);
  show(null);
  hint();
  cues.stop();
  const video = s.recorder?.stop();
  if (s.sdk) {
    // stop() cancels the SDK's cloned track before the native teardown completes.
    try {
      await Promise.race([s.sdk.stop(), new Promise((r) => setTimeout(r, 1500))]);
    } catch {}
    s.sdk.destroy();
    window.patang.release?.();
  }
  replay = await video;
  closing = false;
  if (s.phase !== 'playing') {
    welcome(message);
    return;
  }
  $('resultMode').textContent = s.demo ? 'Demo · Synthetic signal' : 'Live · Presage SmartSpectra';
  $('resScore').textContent = Math.round(s.score.points);
  $('resCut').textContent = s.cut;
  $('resSync').textContent = Math.round(s.bestCoherence * 100) + '%';
  $('resRhythm').textContent = s.score.inRhythmPct() + '%';
  $('resTitle').textContent = s.cut >= 4 ? 'Sky champion' : s.cut >= 2 ? 'Golden string' : 'Good flight';
  const first = s.breath.first,
    last = s.breath.history.at(-1);
  $('resBreath').textContent =
    (message ? message + ' ' : '') +
    (first && last
      ? 'Breathing went from ' +
        Math.round(first.value) +
        ' to ' +
        Math.round(last.value) +
        ' breaths per minute. '
      : '') +
    'Starting pulse was about ' +
    Math.round(s.heart.baseline) +
    ' bpm. You lost ' +
    s.lostKites +
    ' kite' +
    (s.lostKites === 1 ? '' : 's') +
    '.';
  visible('saveVideo', !!replay);
  visible('revealVideo', false);
  $('revealVideo').textContent = config.revealLabel || 'Show in folder';
  $('recordStatus').textContent = replay
    ? 'Unsaved clip. Choose Save gameplay video before leaving this screen.'
    : s.recorder
      ? 'Recording unavailable. No clip was saved.'
      : 'No video saved. Readings cleared.';
  $('againBtn').textContent = s.demo ? 'Replay demo' : 'Fly again';
  show('results');
  $(replay ? 'saveVideo' : 'againBtn').focus();
  announce('Round complete. ' + s.cut + ' kites cut.');
}
// ---------- kite fights ----------
function updatePech(t, dt) {
  // Spawn rivals that get a little tougher as the round goes on.
  if (t < ROUND_SEC - 16 && t > state.nextRivalT && !scene.lost) {
    const progress = Math.min(1, t / ROUND_SEC);
    const strength = 0.3 + 0.4 * progress + (Math.random() - 0.5) * 0.1;
    scene.spawnRival(Math.max(0.2, Math.min(0.85, strength)), RIVAL_HUES[state.cut % RIVAL_HUES.length]);
    state.nextRivalT = t + RIVAL_EVERY;
  }
  const kiteX = scene.w * scene.kiteXFrac;
  for (const r of scene.rivals) {
    if (
      r.state === 'flying' &&
      !r.fought &&
      r.x - kiteX < scene.w * 0.205 &&
      r.x > kiteX &&
      !scene.lost &&
      !state.pech
    ) {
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
    $('pechText').textContent = `Strings crossed · ${left.toFixed(1)}s`;
    $('youPct').textContent = Math.round(state.strength * 100) + '%';
    $('rivalPct').textContent = Math.round(state.pech.rival.strength * 100) + '%';
    $('duelTip').textContent =
      pechWinner(state.strength, state.pech.rival.strength) === 'you'
        ? 'Keep breathing. You cut automatically at zero.'
        : 'Rival leads. Stay with the breathing cue.';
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
        toast('Kai Po Che! You cut their kite. +100');
        if (settings.sound) cues.win();
      } else {
        r.state = 'flying'; // they fly on past you
        state.lostKites++;
        scene.loseKite(kiteX, scene.kiteY || scene.h / 2);
        toast('Their bar was longer. Follow the ring for the next duel.');
        if (settings.sound) cues.lose();
      }
    }
  }
}

function play(s, dt, lift, now) {
  const t = (s.elapsed += dt);
  const c = closeness(lift, guideHeight(t - s.lagSec, rhythm()));
  s.score.frame(c, dt);
  s.rhythmAvg += (c - s.rhythmAvg) * Math.min(1, dt / 8);
  s.coherence = s.heart.coherence(now).value;
  s.bestCoherence = Math.max(s.bestCoherence, s.coherence ?? 0);
  const arousal = s.heart.arousal();
  const target = stringStrength({ coherence: s.coherence, rhythm: s.rhythmAvg, arousalBpm: arousal });
  s.strength += (target - s.strength) * Math.min(1, dt * 1.5);
  updatePech(t, dt);
  const approaching = scene.rivals.find((r) => !r.fought && r.state === 'flying');
  const until = approaching
    ? Math.ceil((approaching.x - scene.w * (scene.kiteXFrac + 0.205)) / (scene.pxPerSec * 0.55))
    : null;
  $('coach').textContent = approaching
    ? 'Duel in ' + Math.max(1, until) + 's · Build your gold bar'
    : t < 7
      ? s.demo ? 'Demo flies itself · Try Learn to cut to practise' : 'Breathe with the ring · No buttons needed'
      : c > 0.96
        ? 'On rhythm · Keep it up'
        : 'Match the rise and fall of the ring';
  visible('coach', !s.pech);
  const goal = guideHeight(t - s.lagSec, rhythm());
  $('goal').style.left = scene.w * scene.kiteXFrac + 'px';
  $('goal').style.top = scene.yFor(goal) + 'px';
  $('goal').classList.toggle('aligned', c > 0.96);
  $('youTag').style.left = scene.w * scene.kiteXFrac + 'px';
  $('youTag').style.top = (scene.kiteY || scene.h / 2) + 'px';
  visible('youTag', !scene.lost);
  visible('goal', !scene.lost);
  if (!s.pech && now >= noticeUntil && s.smile >= SMILE_THRESHOLD && t - s.lastSmileT > SMILE_COOLDOWN) {
    s.lastSmileT = t;
    s.score.bonus(30);
    scene.burst(scene.w * scene.kiteXFrac, scene.kiteY || scene.h / 2, '#ffe6aa', 30, 'Shabash!');
    toast('Shabash! Smile bonus +30');
  }
  s.smile = null;
  const left = Math.ceil(Math.max(0, ROUND_SEC - t));
  $('timer').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  $('score').textContent = Math.round(s.score.points);
  $('cut').textContent = s.cut;
  $('sync').textContent = s.coherence === null ? '…' : Math.round(s.coherence * 100) + '%';
  $('strengthBar').style.width = Math.round(s.strength * 100) + '%';
  $('strengthLabel').textContent =
    Math.round(s.strength * 100) +
    '% · ' +
    (s.strength > 0.65 ? 'Golden' : s.strength > 0.4 ? 'Strong' : 'Building');
  visible('stormNote', arousal > 4);
  return Math.min(1, Math.max(0, (arousal - 2) / 8));
}

let lastFrame = performance.now();
function frame(ms) {
  requestAnimationFrame(frame);
  if (ms - lastFrame < (state?.phase === 'playing' ? 31 : state?.demo ? 42 : 63)) return;
  const now = nowSec(),
    s = state,
    R = rhythm();
  const dt = Math.max(0, Math.min(0.2, (ms - lastFrame) / 1000));
  lastFrame = ms;
  if (!s || s.phase === 'starting') {
    if (s && now - s.started > 45) {
      fail(s, null, 'Camera startup timed out. Check permissions and try again.');
      return;
    }
    scene.draw({ idle: true, t: ms / 1000, lagSec: 1.5, lift: null, rhythm: R, strength: 0, arousal: 0 }, dt);
    return;
  }
  const packetTime = s.engine.latestTime(),
    readTime = now - s.lagSec;
  const pulse = s.heart.hr.at(-1);
  const heartOK = fresh(pulse?.t, now, 6);
  const lift = fresh(packetTime, now, 5) ? s.engine.liftAt(readTime) : null;
  const ready = lift !== null && heartOK && !s.coaching;
  const guidance = s.coaching || (now < s.transientUntil ? s.transient : '');
  if (!s.demo) camera.update(guidance, ready);
  const calibrating = s.phase === 'calibrating';
  let arousal = 0;
  $('pulse').textContent = heartOK ? Math.round(pulse.v) + ' bpm' : '–';
  if (calibrating) {
    if (now - s.started > MAX_WAIT) {
      const missing = !packetTime ? 'breath trace' : !heartOK ? 'pulse' : 'stable signal';
      fail(
        s,
        null,
        'Camera stopped. No ' +
          missing +
          '. ' +
          (guidance || 'Sit in even light with shoulders in view and retry.'),
      );
      return;
    }
    if (!packetTime || !fresh(packetTime, now, 5)) {
      s.calStart = null;
    } else if (!s.calStart) {
      s.calStart = s.phaseStart = now;
    }
    const progress = s.calStart ? Math.min(1, (now - s.calStart) / (2 * (R.inhale + R.exhale))) : 0;
    $('calBar').style.width = Math.round(progress * 100) + '%';
    $('calLabel').textContent = s.demo
      ? 'Synthetic practice'
      : 'Breath ' + (lift === null ? '…' : '✓') + '   ·   Pulse ' + $('pulse').textContent;
    $('calStatus').textContent =
      guidance ||
      (!packetTime
        ? 'Keep your face and shoulders in view.'
        : !heartOK
          ? 'Reading your pulse. Follow the breathing cue.'
          : 'Follow the glowing bead at your own pace.');
    if (s.recordingRequested && !s.recorder && ready) {
      try {
        s.recorder = new Replay(s.demo);
        $('source').textContent += '  • REC';
      } catch {
        fail(s, null, 'Cannot record on this device. Retry with recording off.');
        return;
      }
    }
    if (progress >= 1 && ready) {
      finishCalibration(s, now);
      if (s.phase === 'playing') return;
    }
  } else if (!ready) {
    if (!s.paused) {
      s.paused = now;
      s.coherence = null;
      s.strength = 0;
      s.rhythmAvg = 0;
      s.heart.clearWindow();
      s.smile = null;
      $('sync').textContent = '–';
      $('strengthLabel').textContent = 'Paused';
      $('strengthBar').style.width = '0%';
      visible('stormNote', false);
      visible('pech', false);
      visible('goal', false);
      visible('youTag', false);
      $('coach').textContent = 'Paused · Score protected';
      visible('coach', true);
      announce('Signal lost. Game paused.');
    }
    if (now - s.paused > 20) {
      fail(s, null, 'Signal lost. The camera is off. Check your lighting and try again.');
      return;
    }
    hint('Paused · ' + (s.coaching || 'Waiting for fresh breath and pulse readings…'));
  } else if (s.paused) {
    s.paused = false;
    hint();
    s.smile = null;
    s.lastCue = null;
    visible('pech', !!s.pech);
    announce('Signal restored. Round resumed.');
  }
  const t = calibrating ? now - s.phaseStart : s.elapsed;
  if (!s.paused) {
    if (now > noticeUntil) hint();
    s.heart.pushLift(readTime, lift);
    const g = guideHeight(t, R),
      rising = guideHeight(t + 0.05, R) > g;
    const cycle = t % (R.inhale + R.exhale);
    const seconds = Math.max(1, Math.ceil((rising ? R.inhale : R.inhale + R.exhale) - cycle));
    $('cueText').textContent = (rising ? 'Inhale ↑ ' : 'Exhale ↓ ') + seconds + 's';
    $('cueOrb').style.transform = 'scale(' + (settings.reducedMotion ? 1 : 0.6 + g * 0.8) + ')';
    if (settings.sound && s.lastCue !== rising) {
      cues.breath(rising, rising ? R.inhale : R.exhale);
      s.lastCue = rising;
    }
    if (!calibrating) arousal = play(s, dt, lift, now);
  } else $('cueText').textContent = 'Paused';
  scene.draw(
    {
      t,
      lagSec: s.lagSec,
      lift,
      closeness: closeness(lift, guideHeight(t - s.lagSec, R)),
      playing: !calibrating && !s.paused,
      rhythm: R,
      strength: s.strength,
      arousal,
    },
    s.paused ? 0 : dt,
  );
  s.recorder?.frame(ms, $('sky'), {
    duel: s.pech && !s.paused ? [s.strength, s.pech.rival.strength] : null,
    ring:
      !calibrating && !s.paused
        ? { x: scene.kiteXFrac, y: scene.yFor(guideHeight(t - s.lagSec, R)) / scene.h }
        : null,
    pulse: $('pulse').textContent,
    sync: calibrating ? '…' : $('sync').textContent,
    status: calibrating
      ? 'Calibration · Chest movement'
      : s.paused
        ? 'Paused · Signal lost'
        : s.pech
          ? $('pechText').textContent
          : now < noticeUntil
            ? $('hint').textContent
            : arousal > 0.25
              ? 'Storm · Pulse above baseline'
              : $('strengthLabel').textContent,
    time: calibrating ? 'Practice' : $('timer').textContent,
    score: Math.round(s.score.points),
    cut: s.cut,
    cue: $('cueText').textContent,
    lift,
  });
  if (s.elapsed >= ROUND_SEC) stopRound();
}
function applySettings() {
  document.body.classList.toggle('contrast', settings.highContrast);
  scene.highContrast = settings.highContrast;
  scene.reducedMotion = settings.reducedMotion;
}
async function init() {
  bindLesson(rhythm);
  window.patang.onSignalEnd?.(() => {
    if (state?.sdk) fail(state, null, 'Sensor stopped unexpectedly. Check the camera and try again.');
  });
  config = await window.patang.config();
  demo = config.demo;
  useConfigured = !!config.apiKey;
  $('graphics').textContent =
    $('sky').dataset.renderer === 'webgl2' ? '3D · WebGL' : '2D · Compatibility mode';
  for (const [id, name] of Object.entries({
    setPreview: 'preview',
    setRhythm: 'rhythm',
    setMotion: 'reducedMotion',
    setSound: 'sound',
    setContrast: 'highContrast',
  })) {
    const el = $(id),
      prop = id === 'setRhythm' ? 'value' : 'checked';
    el[prop] = settings[name];
    el.onchange = () => {
      settings[name] = el[prop];
      applySettings();
      try {
        localStorage.setItem('manjha-settings', JSON.stringify(settings));
      } catch {}
    };
  }
  for (const b of document.querySelectorAll('[data-open]'))
    b.onclick = () => window.patang.open(b.dataset.open);
  $('settingsBtn').onclick = () => $('settings').showModal();
  $('privacyBtn').onclick = () => {
    $('settings').showModal();
    $('setPreview').focus();
  };
  $('closeSettings').onclick = $('settingsDone').onclick = () => $('settings').close();
  $('settings').onclose = refreshStart;
  for (const id of ['consent', 'apiKey', 'record']) $(id).oninput = refreshStart;
  $('changeKey').onclick = () => {
    useConfigured = false;
    refreshStart();
    $('apiKey').focus();
  };
  $('forgetKey').onclick = async () => {
    if (!(await window.patang.forget()).forgotten) {
      error('Could not remove the saved key.');
      return;
    }
    config = await window.patang.config();
    useConfigured = false;
    refreshStart();
  };
  $('demoMode').onclick = () => {
    demo = true;
    welcome();
  };
  $('liveMode').onclick = () => {
    demo = false;
    welcome();
  };
  $('startBtn').onclick = beginRound;
  $('stopBtn').onclick = () => stopRound();
  const canLeave = () =>
    !replay || !$('revealVideo').classList.contains('hidden') ||
    window.confirm('Discard your unsaved recording? Choose Cancel to go back and save it.');
  $('againBtn').onclick = () => {
    if (!canLeave()) return;
    welcome();
    if (demo) beginRound();
    else $('consent').focus();
  };
  $('doneBtn').onclick = () => {
    if (canLeave()) welcome();
  };
  $('revealVideo').onclick = async () => {
    if (!(await window.patang.revealReplay())) {
      $('recordStatus').textContent = 'File moved or deleted. Save the clip again to choose a new location.';
      visible('revealVideo', false);
      visible('saveVideo', true);
    }
  };
  $('saveVideo').onclick = async () => {
    const clip = replay;
    if (!clip) return;
    $('saveVideo').disabled = true;
    try {
      const result = await window.patang.saveReplay(new Uint8Array(await clip.arrayBuffer()), demo);
      if (clip !== replay) return;
      if (result?.saved) {
        $('recordStatus').textContent = 'Saved to ' + result.path;
        visible('saveVideo', false);
        visible('revealVideo', true);
        $('revealVideo').focus();
      } else {
        $('recordStatus').textContent = result === 'cancelled'
          ? 'Save cancelled. You can try again.'
          : 'Could not save. Choose a writable .webm location.';
      }
    } catch {
      if (clip === replay)
        $('recordStatus').textContent = 'Could not save. Retry or choose a different location.';
    } finally {
      $('saveVideo').disabled = false;
    }
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state) stopRound();
      else camera.dismissCheck();
    }
  });
  window.addEventListener('pagehide', () => {
    release(state?.stream);
    state?.sdk?.destroy();
  });
  applySettings();
  welcome();
  requestAnimationFrame(frame);
  if (config.autoplay && demo)
    setTimeout(() => {
      if (demo && !state) beginRound();
    }, 1500);
}
init().catch(() => error('Could not load the desktop bridge. Launch Manjha with npm start.'));
