// Real pointer interactions. Only advance the simulation clock to skip construction timers.
'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
let url = process.argv[2] || 'http://127.0.0.1:8000/';
if (!url.includes('://')) url = pathToFileURL(url).href;
async function play(browser, width, height, touch, size) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    locale: 'zh-CN',
    deviceScaleFactor: 1,
  });
  if (url.startsWith('file:')) await context.setOffline(true);
  const page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(15000);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('requestfailed', (r) => errors.push(r.failure().errorText + ' ' + r.url().slice(0, 100)));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url().slice(0, 100));
  });
  const action = touch ? 'tap' : 'click';
  const ui = (key, parent = '') =>
    page
      .locator(parent + ' [data-a="' + key + '"]:visible')
      .first()
      [action]();
  const quick = (k) => page.locator('#buildingMenu [data-quick="' + k + '"]')[action]();
  async function field(k, side = 0) {
    const loc = await page.evaluate(
      ([k, side]) => {
        const v = k === 'plan' ? plan : run.own(side, k)[0];
        if (!v) throw Error('Missing ' + k);
        const r = stage.getBoundingClientRect(),
          p = project(v);
        const x = p.x + r.left,
          y = p.y + r.top - (k === 'plan' ? 0 : (k === 'mcv' ? 15 : 24) * cam.z);
        return [x, y, document.elementFromPoint(x, y)?.id];
      },
      [k, side]
    );
    assert.equal(loc[2], 'field', 'field tap hidden at ' + k + ': ' + loc);
    if (touch) await page.touchscreen.tap(loc[0], loc[1]);
    else await page.mouse.click(loc[0], loc[1]);
  }
  const advance = (seconds) =>
    page.evaluate((seconds) => {
      for (let i = 0; i < seconds / STEP; i++) run.tick();
      hud();
      draw();
    }, seconds);
  const volume = (key, n) =>
    page.locator('[data-volume="' + key + '"]').evaluate((e, n) => {
      e.value = n;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }, n);
  await page.goto(url, { timeout: 60000 });
  try {
    await ui('sound');
    assert.deepEqual(await page.evaluate(() => volume), { effects: 30, music: 0 });
    await volume('music', 12);
    await volume('effects', 17);
    await ui('back', '#popup');
    await page.reload({ timeout: 60000 });
    assert.deepEqual(await page.evaluate(() => volume), { effects: 17, music: 12 });
    assert.equal(await page.evaluate(() => opt.size), 4);
    await ui('size' + size);
    await ui('start');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    assert.deepEqual(await page.evaluate(() => [run.p.length, new Set(run.p.map((p) => p.c)).size]), [
      size,
      size,
    ]);
    await field('mcv');
    assert(await page.evaluate(() => base().k === 'hq'));
    await advance(1);
    await field('hq');
    await quick('power');
    assert.equal(await page.evaluate(() => run.p[0].queues[0][0].k), 'power');
    await advance(7);
    await field('hq');
    assert.equal(await page.evaluate(() => plan?.k), 'power');
    await field('plan');
    assert.equal(await page.evaluate(() => run.p[0].owned.power), 1);
    await advance(1);
    await field('power');
    await quick('barracks');
    await advance(8);
    await quick('barracks');
    await field('plan');
    await advance(1);
    await field('barracks');
    await quick('rifle');
    await quick('rifle');
    assert.deepEqual(
      await page.evaluate(() =>
        run.p[0].queues[2].map((j) => [j.k, j.sourceId === run.own(0, 'barracks')[0].id])
      ),
      [
        ['rifle', true],
        ['rifle', true],
      ]
    );
    await advance(7);
    assert.equal(await page.evaluate(() => run.own(0, 'rifle').length), 2);
    await ui('all', '#orders');
    for (let n = 1; n < size; n++) {
      await ui('ping');
      assert.equal(await page.evaluate(() => base(enemyCursor).s), n);
      await field('hq', n);
      assert(await page.evaluate((s) => run.own(0, 'rifle').every((a) => a.order?.id === base(s).id), n));
    }
    await ui('pause');
    assert.equal(await page.locator('#popup .roster span').count(), size);
    await ui('sound', '#popup');
    await ui('mute', '#popup');
    await ui('back', '#popup');
    await ui('leave', '#popup');
    await page.reload({ timeout: 60000 });
    assert.deepEqual(await page.evaluate(() => volume), { effects: 0, music: 0 });
    await ui('resume');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    assert.deepEqual(
      await page.evaluate(() => [
        run.p.length,
        run.p[0].owned.hq,
        run.p[0].owned.barracks,
        run.own(0, 'rifle').length,
      ]),
      [size, 1, 1, 2]
    );
    assert.deepEqual(errors, []);
    console.log(
      width,
      height,
      action,
      size,
      'countries: build, train, target every rival, sound and resume passed'
    );
  } catch (error) {
    console.error(
      width,
      errors,
      await page
        .evaluate(() => ({
          mode,
          buildingId,
          selection: picked().map((a) => a.k),
          menu: $('buildingMenu').innerText,
        }))
        .catch(() => null)
    );
    throw error;
  } finally {
    await context.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await play(browser, 390, 844, true, 4);
    await play(browser, 844, 390, true, 3);
    await play(browser, 1366, 768, false, 2);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
