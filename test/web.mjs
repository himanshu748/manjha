import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  args: ['--enable-unsafe-swiftshader'],
});
try {
  for (const mobile of [false, true]) {
    const p = await b.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
      hasTouch: mobile,
    });
    const errors = [];
    p.on('pageerror', (e) => {
      console.log('error', e.message);
      errors.push(e.message);
    });
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await p.addInitScript(() => {
      let time = 0,
        i = 0;
      const q = new Map();
      performance.now = () => time;
      window.requestAnimationFrame = (cb) => {
        q.set(++i, cb);
        return i;
      };
      window.cancelAnimationFrame = (id) => q.delete(id);
      window.frame = (n, ms = 100) => {
        for (let j = 0; j < n; j++) {
          time += ms;
          const batch = [...q.values()];
          q.clear();
          for (const cb of batch) cb(time);
        }
      };
      if (innerWidth < 500) {
        const orig = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          return type === 'webgl2' ? null : orig.call(this, type, ...rest);
        };
      }
    });
    await p.goto(pathToFileURL(resolve('dist/index.html')).href);
    const advance = (n, ms = 100) => p.evaluate(([n, ms]) => frame(n, ms), [n, ms]);
    const shot = async (name) => {
      if (process.env.SHOTS)
        await p.screenshot({
          path: process.env.SHOTS + '/' + (mobile ? 'small-' : 'wide-') + name + '.jpg',
          quality: 87,
        });
    };
    await p.evaluate(() => document.fonts.ready);
    await advance(1);
    await shot('home');
    const fullWidth = await p.locator('#sky').evaluate((el) => el.width);
    console.log('renderer', await p.locator('#sky').getAttribute('data-renderer'));
    await p.locator('#ghost').press('Space');
    if (mobile) await p.locator('#motion').press('Space');
    await p.locator('#launch').focus();
    for (let i = 0; i < 3; i++) {
      if (i > 0) await p.locator('#launch').focus();
      if (!mobile) await p.keyboard.down('Space');
      else {
        const rect = await p.locator('#launch').boundingBox();
        await p.mouse.move(rect.x + 20, rect.y + 20);
        await p.mouse.down();
      }
      // Force slow frames for both renderers. Simulate exactly the same input
      // durations as at full speed and verify the exact 8-second deadline.
      const fps = [5, 2, 10][i];
      const step = 1000 / fps;
      await advance((3 + i) * fps, step);
      assert.match(await p.innerText('#pad'), /Release to fall/);
      assert.ok((await p.locator('#sky').evaluate((el) => el.width)) < fullWidth);
      if (!mobile) await p.keyboard.up('Space');
      else await p.mouse.up();
      await advance((3 - i) * fps, step);
      if (i === 0) await shot('fight');
      assert.ok(await p.isVisible('#pech'));
      await advance(2 * fps - 1, step);
      assert.equal(await p.isDisabled('#pad'), false);
      await advance(1, step);
      assert.equal(await p.innerText('#timer'), '0.0s');
      assert.equal(await p.isDisabled('#pad'), true);
      await advance(6);
      if (!i) await shot('cut');
      await advance(14);
      assert.ok(await p.isVisible('#review'));
      await advance(8);
      if (!mobile) assert.match(await p.innerText('#elapsed'), /^0\.\d+s/);
      await advance(40);
      if (!i) await shot('review');
      console.log(await p.innerText('#why'));
      assert.match(await p.innerText('#decision'), /Kai Po Che|Comeback/);
      assert.equal(await p.locator('#pickFight option').count(), i + 1);
      await p.locator('#seek').press('Home');
      assert.match(await p.innerText('#elapsed'), /^0.00/);
      await p.locator('#continueReview').press('Enter');
      await p.waitForSelector('#home:visible');
    }
    assert.match(await p.innerText('#story'), /3 of 3/);
    await p.locator('#launch').focus();
    await p.keyboard.press('Space');
    await advance(19);
    assert.ok(await p.isVisible('#ghostKite'));
    await advance(79);
    assert.match(await p.innerText('#decision'), /snapped/);
    await p.keyboard.press('Escape');
    await p.waitForSelector('#home:visible');
    await p.locator('#ghost').press('Space');
    await p.locator('#launch').focus();
    await p.keyboard.down('Space');
    await advance(18);
    await p.keyboard.up('Space');
    assert.equal(await p.isVisible('#ghostKite'), false);
    await p.keyboard.press('Escape');
    if (mobile) {
      await advance(120, 33);
      assert.equal(await p.locator('#sky').evaluate((el) => el.width), fullWidth);
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
