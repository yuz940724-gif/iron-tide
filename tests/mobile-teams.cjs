'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
function url(file) {
  return file.includes('://') ? file : pathToFileURL(file).href;
}
const input = url(process.argv[2] || 'IronTide.html');
const legacy = process.argv[3] && url(process.argv[3]);

async function check(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
  });
  const errors = [];
  page.setDefaultTimeout(9000);
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (n) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-team-' + width + '-' + n + '.jpg', quality: 92 });
  };
  const tap = (s) =>
    page
      .locator(s + ':visible')
      .first()
      .tap();
  const action = (a) => tap('[data-a="' + a + '"]');
  const deck = () => tap('#commandButton');
  const tick = (seconds) =>
    page.evaluate((seconds) => {
      for (let i = 0; i < seconds / STEP; i++) run.tick();
      hud();
      draw();
    }, seconds);
  const ready = () => page.waitForFunction(() => typeof run !== 'undefined' && run && !loading);
  try {
    const testOld = legacy && width === 390;
    await page.goto(testOld ? legacy : input);
    await tap('#begin');
    await ready();
    await action('deploy');
    await page.evaluate(() => {
      for (const k of ['power', 'refinery', 'barracks']) {
        run.enqueue(0, k);
        run.p[0].queues[0][0].left = 0;
        run.place(0, k, run.suggest(0, k));
      }
      for (let i = 0; i < 2; i++) run.enqueue(0, 'rifle');
    });
    await tick(12);
    if (testOld) {
      const save = await page.evaluate(() => {
        choose(run.own(0, 'rifle'));
        group = [...sel];
        storeGame();
        return localStorage.getItem('tide-battle');
      });
      assert(!JSON.parse(save).templates);
      await page.goto(input);
      await page.evaluate((save) => localStorage.setItem('tide-battle', save), save);
      await page.reload();
      await tap('#continue');
      await ready();
      assert.equal(await page.evaluate(() => squadUnits(1).length), 2);
    }
    await action('tab2');
    await deck();
    await shot('deck');
    await tap('#deck [data-batch="5"]');
    await tap('[data-k=rifle]');
    assert(await page.evaluate(() => run.p[0].queues[2].length === 5 && repeatOrder === 1));
    await tick(30);
    await action('tab5');
    await tap('[data-unit=rifle]');
    await deck();
    assert(
      await page.evaluate(() =>
        [...document.querySelectorAll('#deck button:not(:disabled)')].every((b) => {
          const r = b.getBoundingClientRect();
          return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }),
      ),
      'Every enabled deck button can be touched',
    );
    const box = await page.locator('#deck [data-team="2"]').boundingBox();
    const session = await page.context().newCDPSession(page);
    const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await page.waitForTimeout(525);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForFunction(() => squadUnits(2).length === 7);
    await tap('#deck [data-a=tactical]');
    await page.waitForFunction(() => commandPause);
    const now = await page.evaluate(() => run.time);
    await deck();
    await tap('#deck [data-section="0"]');
    await shot('paused');
    assert(await page.evaluate(() => commandPause && picked().length === 7));
    await page.evaluate(() => {
      run.hurt(run.own(0, 'rifle')[0], 900, { s: 1, source: 0 });
      run.hurt(run.own(0, 'power')[0], 10, { s: 1, source: 0 });
      hud();
    });
    await tap('#contact');
    await tap('#teamRail [data-team="2"]');
    await deck();
    assert.equal(await page.evaluate(() => squadNeeds(2).count), 1);
    const old = await page.evaluate(() => run.p[0].money);
    await tap('#deck [data-a=replenish]');
    const info = await page.evaluate(() => [
      run.time,
      run.p[0].money,
      costs(run.p[0].c, 'rifle'),
      run.p[0].queues[2].length,
      squadNeeds(2).count,
    ]);
    assert.deepEqual(info, [now, old - info[2], info[2], 1, 0]);
    await tap('#speed');
    await tick(8);
    assert(await page.evaluate(() => !commandPause && squadUnits(2).length === 7));
    await deck();
    await tap('#deck [data-a=retreat]');
    assert(await page.evaluate(() => picked().some((a) => a.order?.kind === 'move')));
    await page.evaluate(() => storeGame());
    await page.reload();
    await tap('#continue');
    await ready();
    await tap('#teamRail [data-team="2"]');
    await shot('after');
    assert(await page.evaluate(() => squadUnits(2).length === 7 && picked().length === 7 && activeSlot === 2));
    assert.equal(await page.evaluate(() => squadUnits(1).length), testOld ? 1 : 0);
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'touch, long press, bulk training, frozen orders, alert, paid replacement, retreat, save',
      testOld ? 'and v10 import' : '',
    );
  } catch (e) {
    await shot('error');
    console.log(errors);
    throw e;
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [w, h] of [
      [390, 844],
      [844, 390],
      [320, 568],
      [568, 320],
    ])
      await check(browser, w, h);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
