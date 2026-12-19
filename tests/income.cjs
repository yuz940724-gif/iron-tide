'use strict';
// Exercise real refinery deposits and well payouts with mobile and desktop HUDs.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const url = process.argv[2] || 'http://127.0.0.1:8000/';
async function check(browser, width, height, touch) {
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    deviceScaleFactor: touch ? 2 : 1,
    locale: 'zh-CN',
  });
  if (!url.includes('://')) await context.setOffline(true);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const tap = (key) =>
    page
      .locator('[data-a="' + key + '"]:visible')
      .first()
      [touch ? 'tap' : 'click']();
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 90 });
  };
  try {
    await page.goto(url.includes('://') ? url : pathToFileURL(url).href, { timeout: 60000 });
    await tap('nation0');
    await tap('size2');
    await tap('start');
    await page.waitForFunction('run&&!loading', undefined, { timeout: 60000 });
    await tap('deploy');
    assert.equal(await page.locator('#funds svg').count(), 1);
    const receipt = await page.evaluate(() => {
      paused = true;
      for (const k of ['power', 'refinery']) {
        if (!run.enqueue(0, k)) throw Error('purchase ' + k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('place ' + k);
      }
      const refinery = run.own(0, 'refinery')[0];
      cam.z = 0.64;
      panTo(base());
      choose([]);
      const before = run.p[0].money;
      for (let i = 0; i < 25 / STEP && !run.p[0].earned; i++) run.tick();
      const amount = run.p[0].money - before;
      toastUntil = 0; // The manually advanced ticks skipped the build notice's timeout.
      window.payoutLabels = () => {
        const labels = [];
        const fill = ctx.fillText;
        ctx.fillText = function (text, x, y) {
          if (/^\+[\d,]+$/.test(text)) labels.push({ text, x, y });
          return fill.apply(this, arguments);
        };
        hud();
        draw();
        ctx.fillText = fill;
        return labels;
      };
      const labels = window.payoutLabels();
      return {
        amount,
        labels,
        roof: project(refinery).y - (art.refinery0.ay / art.refinery0.scale) * cam.z,
        hud: $('fundsGain').textContent,
        balance: $('fundsValue').textContent,
        cash: fmt(run.p[0].money),
      };
    });
    assert(receipt.amount > 0);
    assert.equal(receipt.balance, receipt.cash);
    assert.equal(receipt.hud, '+' + receipt.amount);
    assert.deepEqual(
      receipt.labels.map((l) => l.text),
      [receipt.hud],
    );
    assert(receipt.labels[0].y < receipt.roof);
    await page.waitForTimeout(200);
    await shot('ore');
    const gain = await page.evaluate(() => {
      const g = $('fundsGain').getBoundingClientRect(),
        h = $('topbar').getBoundingClientRect(),
        b = $('fundsValue').getBoundingClientRect();
      return {
        y: window.payoutLabels()[0]?.y,
        visible:
          g.width > 0 && g.left >= 0 && g.right <= h.right && g.bottom <= h.bottom + 1 && g.top >= b.bottom - 2,
      };
    });
    assert(gain.visible, 'HUD receipt should fit above the battlefield');
    assert(gain.y < receipt.labels[0].y, 'floating figure should rise');
    await page.waitForTimeout(800);
    const oil = await page.evaluate(() => {
      const [well, remote, other] = run.own(NEUTRAL, 'oil');
      well.s = remote.s = 0;
      other.s = 1;
      run.recount();
      cam.z = 0.89;
      panTo(well);
      const before = run.p[0].money;
      run.production(0, 1);
      run.production(1, 1);
      const labels = window.payoutLabels();
      return {
        labels,
        hud: $('fundsGain').textContent,
        total: run.p[0].money - before,
        title: project(well).y - (art.oil0.ay / art.oil0.scale) * cam.z - 13,
      };
    });
    assert.deepEqual(
      oil.labels.map((l) => l.text),
      ['+12'],
    );
    assert(oil.labels[0].y < oil.title - 12);
    assert.equal(oil.total, 24);
    assert.equal(oil.hud, '+24');
    await page.waitForTimeout(200);
    await shot('oil');
    const aggregated = await page.evaluate(() => {
      panTo(base());
      run.production(0, 1);
      return { hud: $('fundsGain').textContent, labels: window.payoutLabels() };
    });
    assert.equal(aggregated.hud, '+48', 'multiple wells aggregate into one credit, even out of view');
    assert.equal(aggregated.labels.filter((l) => l.text === '+24').length, 0);
    await page.waitForTimeout(1200);
    assert(await page.evaluate(() => !window.payoutLabels().length && $('fundsGain').hidden));
    assert.deepEqual(errors, []);
    console.log('Passed', width, height, 'refinery, well, offscreen income and HUD checks');
  } catch (e) {
    console.error(width, errors);
    await shot('error');
    throw e;
  } finally {
    await context.close();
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
