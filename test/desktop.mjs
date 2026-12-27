import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Metrics } from '@smartspectra/node-sdk/messages';
const require = createRequire(import.meta.url);
const profile = mkdtempSync(join(tmpdir(), 'manjha-test-'));
const env = { ...process.env };
delete env.PRESAGE_API_KEY;
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({
  executablePath: require('electron'),
  args: ['test/desktop.cjs', '--user-data-dir=' + profile, '--mute-audio'],
  env,
});
try {
  const p = await app.firstWindow();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(() => {
    window.patang = {
      askCamera: async () => true,
      startPreview(draw) {
        window.drawPreview = draw;
        draw({ width: 1, height: 1, pixels: new Uint8Array([230, 160, 45, 255]).buffer });
      },
      stopPreview() {},
      config: async () => ({ demo: false, apiKey: '', canRemember: false }),
    };
    let callback;
    window.emitSensor = (m) => callback?.(m);
    window.__smartspectraBridge = {
      attach() {},
      close() {},
      onMessage: (f) => (callback = f),
      postMessage(m) {
        if (m.kind === 'startCamera' && !window.simulateCamera)
          queueMicrotask(() => callback?.({ kind: 'error', code: 2, retryable: false }));
        if (m.replyId) queueMicrotask(() => callback?.({ kind: 'ack', ok: true, replyId: m.replyId }));
      },
    };
    let clock = 0,
      nextId = 0,
      interval;
    const frames = new Map();
    window.gap = false;
    const epoch = Date.now();
    clock = performance.now();
    performance.now = () => clock;
    Date.now = () => epoch + clock;
    window.requestAnimationFrame = (cb) => {
      frames.set(++nextId, cb);
      return nextId;
    };
    window.cancelAnimationFrame = (id) => frames.delete(id);
    window.setInterval = (cb) => {
      interval = cb;
      return 1;
    };
    window.clearInterval = () => {
      interval = null;
    };
    window.advance = (n) => {
      while (n-- > 0) {
        clock += 100;
        if (!window.gap && Math.floor(clock / 100) % 5 === 0) interval?.();
        const batch = [...frames.values()];
        frames.clear();
        for (const cb of batch) cb(clock);
      }
    };
    localStorage.setItem('manjha-settings', JSON.stringify({ sound: false }));
    window.opens = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.simulateCamera) {
        const source = document.createElement('canvas');
        source.width = 640;
        source.height = 360;
        source.getContext('2d').fillRect(0, 0, 640, 360);
        window.checkStream = source.captureStream();
        return window.checkStream;
      }
      window.opens++;
      throw new DOMException('Denied', 'NotAllowedError');
    };
  });
  await p.goto(pathToFileURL(resolve('src/renderer/index.html')).href);
  await p.waitForSelector('#graphics:not(:empty)');
  console.log('Rendering mode:', await p.locator('#graphics').textContent());
  assert.match(await p.textContent('#welcome'), /Makar Sankranti/);
  await p.click('#learnBtn');
  await p.keyboard.down('Space');
  await p.evaluate(() => advance(41));
  await p.keyboard.up('Space');
  await p.evaluate(() => advance(64));
  assert.match(await p.innerText('#lessonStatus'), /cut the rival/);
  await p.click('#lessonDone');
  assert.equal(await p.evaluate(() => opens), 0);
  await p.fill('#apiKey', 'local-test-key');
  await p.check('#consent');
  await p.click('#startBtn');
  await p.waitForSelector('#error:visible');
  assert.match(await p.innerText('#error'), /rejected/);
  assert.equal(await p.isChecked('#consent'), false);
  assert.equal(await p.isDisabled('#checkCamera'), true);
  await p.evaluate(() => {
    window.simulateCamera = true;
  });
  await p.check('#consent');
  await p.click('#checkCamera');
  await p.waitForSelector('#cameraBody:visible');
  await p.uncheck('#consent');
  assert.equal(await p.evaluate(() => window.checkStream.active), false);
  assert.equal(await p.isVisible('#cameraDock'), false);
  await p.fill('#apiKey', 'local-test-key');
  await p.check('#consent');
  await p.click('#startBtn');
  await p.click('#cameraTab');
  await p.waitForSelector('#cameraFrame:visible');
  assert.equal(await p.evaluate(() => document.querySelector('#cameraFrame').width), 1);
  await p.click('#cameraTab');
  assert.equal(await p.evaluate(() => document.querySelector('#cameraFrame').width), 0);
  // Real decoder, deterministic camera packets, no hardware or credentials.
  async function streamFor(seconds, pulse) {
    const epoch = await p.evaluate(() => Math.floor(Date.now() * 1000));
    const packets = Array.from({ length: seconds }, (_, i) => {
      const timestamp = epoch + i * 1000000;
      const upperTrace = Array.from({ length: 20 }, (_, n) => ({
        timestamp: timestamp - (19 - n) * 50000,
        value: Math.sin(i * 0.63 + n * 0.0315),
      }));
      return Array.from(
        Metrics.encode({
          breathing: { upperTrace },
          cardio: { pulseRate: pulse ? [{ timestamp, value: 72 + 6 * Math.sin(i * 0.63) }] : [] },
        }).finish(),
      );
    });
    await p.evaluate((packets) => {
      for (const bytes of packets) {
        emitSensor({ kind: 'metrics', buffer: Uint8Array.from(bytes).buffer });
        advance(10);
      }
    }, packets);
  }
  await streamFor(23, false);
  assert.equal(await p.isVisible('#hud'), true);
  assert.match(await p.innerText('#strengthLabel'), /Breath only/);
  await streamFor(15, true);
  assert.match(await p.innerText('#pulse'), /bpm/i);
  const before = await p.innerText('#timer');
  await p.evaluate(() => emitSensor({ kind: 'validationStatus', code: 7 }));
  await streamFor(10, false);
  assert.equal(await p.innerText('#pulse'), '–');
  assert.equal(await p.innerText('#sync'), '–');
  assert.notEqual(await p.innerText('#timer'), before);
  assert.match(await p.innerText('#strengthLabel'), /Breath only/);
  await p.evaluate(() => advance(80));
  const protectedScore = await p.innerText('#score');
  await p.evaluate(() => advance(260));
  assert.match(await p.innerText('#hint'), /Paused/);
  assert.equal(await p.innerText('#score'), protectedScore);
  await streamFor(5, true);
  assert.doesNotMatch(await p.innerText('#hint'), /Paused/);
  await p.evaluate(() => advance(980));
  assert.equal(await p.isVisible('#reconnect'), true);
  await p.click('#reconnect');
  await p.waitForSelector('#cameraDock:visible');
  await streamFor(6, true);
  assert.doesNotMatch(await p.innerText('#hint'), /Paused/);
  assert.equal(await p.isVisible('#reconnect'), false);
  await p.evaluate(() => {
    emitSensor({ kind: 'error', code: 14, retryable: false });
    advance(4);
  });
  assert.equal(await p.isVisible('#reconnect'), true);
  assert.equal(await p.isVisible('#hud'), true);
  console.log(
    'PASS: breath-only calibration, delayed pulse, camera advice, 26s gap, 98s gap, reconnect, SDK stop',
  );
  await p.keyboard.press('Escape');
  await p.waitForSelector('#results:visible');
  await p.waitForSelector('#reviewBtn:visible', { timeout: 4000 });
  await p.click('#reviewBtn');
  assert.match(await p.innerText('#reviewMode'), /Live round/i);
  assert.ok((await p.locator('#pickFight option').count()) >= 1);
  await p.evaluate(() => advance(50));
  assert.match(await p.innerText('#elapsed'), /3.00s \/ 3.00s/);
  assert.match(await p.innerText('#why'), /base/);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#review', { state: 'hidden' });
  await p.waitForFunction(() => !document.querySelector('#pickFight').options.length, null, {
    polling: 30,
    timeout: 2000,
  });
  assert.equal(await p.locator('#pickFight option').count(), 0);
  assert.equal(await p.innerText('#why'), '');
  await p.click('#doneBtn');
  await p.waitForSelector('#welcome:visible');
  await p.evaluate(() => {
    window.simulateCamera = false;
    window.drawPreview({ width: 1, height: 1, pixels: new ArrayBuffer(4) });
  });
  assert.equal(await p.isVisible('#cameraDock'), false);
  assert.equal(await p.evaluate(() => document.querySelector('#cameraFrame').width), 0);
  await p.click('#settingsBtn');
  await p.check('#setContrast');
  await p.check('#setPreview');
  await p.click('#settingsDone');
  assert.equal(
    await p.evaluate(() => document.getElementById('startBtn').getBoundingClientRect().bottom <= innerHeight),
    true,
  );
  await p.fill('#apiKey', 'local-test-key');
  assert.equal(await p.isDisabled('#startBtn'), true);
  await p.check('#consent');
  await p.click('#startBtn');
  await p.waitForSelector('#error:visible');
  assert.match(await p.innerText('#error'), /denied/);
  assert.equal(await p.isChecked('#consent'), false);
  await p.click('#demoMode');
  await p.click('#startBtn');
  await p.evaluate(() => advance(222));
  assert.equal(await p.isVisible('#hud'), true);
  assert.equal(await p.isVisible('#cameraDock'), false);
  await p.evaluate(() => {
    window.gap = true;
    window.advance(80);
  });
  assert.match(await p.innerText('#hint'), /Paused/);
  const value = await p.innerText('#score');
  await p.evaluate(() => advance(20));
  assert.equal(await p.innerText('#score'), value);
  assert.equal(await p.innerText('#sync'), '–');
  await p.evaluate(() => {
    window.gap = false;
    window.advance(40);
  });
  assert.doesNotMatch(await p.innerText('#hint'), /Paused/);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#results:visible');
  await p.click('#doneBtn');
  await p.click('#liveMode');
  assert.equal(await p.isChecked('#consent'), false);
  assert.equal(await p.evaluate(() => opens), 1);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: camera check, preview, cleanup, tutorial, bad key, minimum size, consent, camera denial, demo, signal pause/resume, Esc, live re-entry',
  );
} catch (error) {
  console.error(
    error.message,
    error.stack?.split('\n').find((line) => line.includes('desktop.mjs')),
  );
  throw error;
} finally {
  await app.evaluate(({ app }) => app.exit(0)).catch(() => {});
  if (app.process().exitCode === null)
    await new Promise((r) => {
      const deadline = setTimeout(() => app.process().kill('SIGKILL'), 8000);
      app.process().once('exit', () => {
        clearTimeout(deadline);
        r();
      });
    });
  rmSync(profile, { recursive: true, force: true });
}
