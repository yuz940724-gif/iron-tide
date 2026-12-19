'use strict';
// Check first contact warnings and time controls with actual clicks/taps.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const url = process.argv[2] || 'http://127.0.0.1:8000/';
async function check(browser, width, height, touch) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: 1,
    locale: 'zh-CN',
  });
  if (!url.includes('://')) await ctx.setOffline(true);
  const p = await ctx.newPage(),
    errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('requestfailed', (r) => errors.push(r.url().slice(0, 90)));
  p.setDefaultTimeout(13000);
  const press = (selector) =>
    p
      .locator(selector + ':visible')
      .first()
      [touch ? 'tap' : 'click']();
  const act = (key) => press('[data-a="' + key + '"]');
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 93 });
  };
  const waitForRun = () => p.waitForFunction('run&&!loading', undefined, { timeout: 60000 });
  const advance = async (seconds) =>
    p.evaluate((seconds) => {
      for (let i = 0; i < seconds / STEP; i++) run.tick();
      hud();
      draw();
    }, seconds);
  try {
    await p.goto(url.includes('://') ? url : pathToFileURL(url).href, { timeout: 60000 });
    await shot('lobby');
    assert.deepEqual(await p.locator('#levels small').allTextContents(), ['04:30', '03:30', '02:30']);
    await act('nation0');
    await act('size2');
    await act('diff1');
    await act('start');
    await waitForRun();
    await act('deploy');
    assert(
      await p.evaluate(
        () =>
          W === 7200 &&
          H === 8640 &&
          run.nextRaid().departure === 210 &&
          $('mission').textContent.includes('首波出兵'),
      ),
    );
    const choosePace = async (speed) => {
      await act('speed');
      assert(await p.evaluate(() => paused));
      if (speed === 3) await shot('speed');
      const i = await p.evaluate((speed) => SPEEDS.indexOf(speed), speed);
      await act('pace' + i);
      assert.equal(await p.evaluate(() => SPEEDS[pace]), speed);
    };
    await choosePace(3);
    await advance(8);
    await act('pause');
    await act('save');
    await p.reload({ timeout: 60000 });
    await act('resume');
    await waitForRun();
    assert.equal(await p.evaluate(() => SPEEDS[pace]), 1);
    await p.evaluate(() => {
      for (const k of ['power', 'refinery', 'barracks', 'turret']) {
        if (!run.enqueue(0, k)) throw Error(k);
        for (let i = 0; i < (D[k].time + 2) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error(k);
      }
      for (const k of ['rifle', 'rocket', 'rifle', 'rocket']) if (!run.enqueue(0, k)) throw Error(k);
      choose([]);
      cam.z = 0.66;
      panTo(base());
      hud();
      draw();
    });
    await choosePace(3);
    await p.evaluate(() => {
      while (run.time < 183 && run.result === -1) run.tick();
      hud();
      draw();
    });
    assert.equal(await p.evaluate(() => SPEEDS[pace]), 1);
    assert(
      await p.evaluate(
        () => $('mission').classList.contains('urgent') && $('toast').textContent.includes('已回到'),
      ),
    );
    await shot('warning');
    await choosePace(0.5);
    await advance(31);
    assert.equal(await p.evaluate(() => SPEEDS[pace]), 0.5);
    assert(await p.evaluate(() => run.incoming.size > 0 && run.incoming.size <= 4 && !run.incoming.air));
    await shot('attack');
    assert(
      await p.evaluate(() => {
        const rect = (id) => $(id).getBoundingClientRect(),
          m = rect('mission'),
          r = rect('mini');
        return (m.right <= r.left || m.bottom < r.top) && document.body.scrollWidth <= innerWidth;
      }),
      'briefing must clear minimap',
    );
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'difficulty timings, large map, shared speed controls, warning and opening attack',
    );
  } catch (e) {
    console.error(width, errors, await p.evaluate(() => document.body.innerText.slice(-400)).catch(() => null));
    await shot('fail');
    throw e;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const size of [
      [390, 844, true],
      [844, 390, true],
      [320, 568, true],
      [1366, 768, false],
    ])
      await check(browser, ...size);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
