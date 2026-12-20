// Optional UI smoke test. Requires playwright-core and an installed Google Chrome.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');
let url = process.argv[2] || 'http://127.0.0.1:8000/';
if (!url.includes('://')) url = pathToFileURL(resolve(url)).href;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true }),
    errors = [];
  try {
    const ctx = await browser.newContext({
      isMobile: true,
      locale: 'zh-CN',
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
    });
    if (url.startsWith('file:')) await ctx.setOffline(true);
    const p = await ctx.newPage();
    p.on('pageerror', (err) => errors.push(err.message));
    p.on('request', (r) => {
      if (url.startsWith('file:') && /^https?:/.test(r.url())) errors.push('external request');
    });
    p.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 72));
    });
    const tap = async (id) =>
      p
        .locator('[data-a="' + id + '"]:visible')
        .first()
        .tap({ timeout: 7000 });
    await p.goto(url, { waitUntil: 'load', timeout: 45000 });
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [667, 375],
      [844, 390],
      [1280, 800],
      [430, 932],
    ]) {
      await p.setViewportSize({ width, height });
      const box = await p.locator('#begin').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      const rect = await p.locator('#lobby').evaluate((e) => ({ width: e.clientWidth, scroll: e.scrollWidth }));
      assert.ok(rect.scroll <= rect.width);
      console.log(width, height, 'start button bottom', Math.round(box.y + box.height));
    }
    for (let c = 0; c < 4; c++) {
      await tap('nation' + c);
      if (c) await tap('next');
      await tap('tree');
      assert(
        await p.evaluate(() =>
          document
            .querySelector('#popup')
            .textContent.includes(
              D[opt.country === 3 && opt.map !== 2 ? 'radar' : nations[opt.country].special].name,
            ),
        ),
      );
      await tap('back');
      await tap('start');
      await p.waitForFunction('run && !loading && run.result === -1', undefined, { timeout: 45000 });
      assert.deepEqual(
        await p.evaluate(() => [
          run.opt.country,
          run.opt.map,
          ...run.a.filter((a) => a.s === 0).map((a) => a.k),
        ]),
        [c, c % 3, 'mcv'],
      );
      await tap('deploy');
      await p.waitForFunction('run.p[0].owned.hq');
      await p.setViewportSize({ width: 844, height: 390 });
      await p.locator('[data-k="power"]').tap();
      assert(await p.evaluate(() => run.p[0].queues[0][0].k === 'power'));
      await tap('pause');
      await tap('tree');
      await tap('back');
      await tap('leave');
      await p.setViewportSize({ width: 390, height: 844 });
      console.log('OK country', c, 'map', c % 3);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
