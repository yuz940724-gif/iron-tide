'use strict';
// Touch the actual HTML controls, then drag the snapped placement preview.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const arg = process.argv[2] || 'IronTide.html',
  url = arg.includes('://') ? arg : pathToFileURL(arg).href;
async function check(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    locale: 'zh-CN',
  });
  page.setDefaultTimeout(45000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (key) =>
    page
      .locator('[data-a="' + key + '"]:visible')
      .first()
      .tap();
  const card = (k) => page.locator('#tray [data-k="' + k + '"]');
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({
        path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg',
        quality: 95,
        scale: 'css',
      });
  };
  const advance = (seconds) =>
    page.evaluate((seconds) => {
      for (let i = 0; i < seconds / STEP; i++) run.tick();
      hud();
      draw();
    }, seconds);
  const queue = () => page.evaluate(() => run.p[0].queues[0].map((j) => j.k));
  try {
    await page.goto(url, { timeout: 90000 });
    await button('start');
    await page.waitForFunction(() => run && !loading);
    await button('deploy');
    assert(await card('power').isVisible());
    assert.match(await card('power').innerText(), /发电站/);
    assert.match(await card('refinery').innerText(), /需要发电站/);
    await shot('start');
    await button('generator');
    for (const k of ['refinery', 'barracks', 'power']) await card(k).tap();
    assert.deepEqual(await queue(), ['power', 'refinery', 'barracks', 'power']);
    await advance(7);
    await button('ready');
    await shot('grid');
    const drag = await page.evaluate(() => {
      const r = stage.getBoundingClientRect();
      const at = (p) => {
        const pt = project(p);
        return { x: pt.x + r.left, y: pt.y + r.top };
      };
      const from = at(plan);
      const dest = run.buildCells(0, plan.k).find((p) => {
        const q = at(p);
        return (
          q.x > from.x + cam.z * 145 &&
          Math.abs(q.y - from.y) < 12 &&
          document.elementFromPoint(q.x, q.y) === stage
        );
      });
      return { from, to: at(dest), want: [dest.x, dest.y] };
    });
    const cdp = await page.context().newCDPSession(page);
    for (const [type, p] of [
      ['touchStart', drag.from],
      ['touchMove', drag.to],
      ['touchEnd', null],
    ]) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
    }
    assert.deepEqual(await page.evaluate(() => [plan.x, plan.y]), drag.want);
    await button('place');
    assert.deepEqual(await queue(), ['refinery', 'barracks', 'power']);
    assert.deepEqual(
      await page.evaluate(() => {
        const a = run.own(0, 'power')[0];
        return [a.x, a.y];
      }),
      drag.want,
    );
    for (const t of [12, 8, 7]) {
      await advance(t);
      await button('ready');
      await button('place');
    }
    assert.deepEqual(await queue(), []);
    assert.equal(await page.evaluate(() => run.own(0, 'power').length), 2);
    await advance(1);
    await shot('base');
    // Start at the front with a live rifle squad. Confirm all the sites from
    // the toolbar, edit one of two identical jobs, and leave the camera alone.
    const front = await page.evaluate(() => {
      if (!run.enqueue(0, 'rifle')) throw Error('rifle order');
      for (let i = 0; i < 6 / STEP; i++) run.tick();
      const soldier = run.own(0, 'rifle')[0];
      choose([soldier]);
      panTo({ x: W / 2, y: H / 2 });
      toggleTactical();
      return { cam: { ...cam }, id: soldier.id };
    });
    await button('tab0');
    for (const k of ['power', 'barracks', 'power']) await card(k).tap();
    await shot('button');
    await button('sites');
    for (const k of ['power', 'barracks', 'power']) {
      assert.equal(await page.evaluate(() => plan.k), k);
      if (k === 'barracks') await shot('siting');
      await button('place');
    }
    const planned = await page.evaluate(() => projects(run.p[0]).map((j) => j.site));
    assert.equal(planned.length, 3);
    assert.equal(new Set(planned.map((v) => v.x + '/' + v.y)).size, 3);
    assert.deepEqual(await page.evaluate(() => cam), front.cam);
    await button('sites');
    await button('nextSite');
    await button('nextSite');
    const moved = await page.evaluate(() => {
      const view = stage.getBoundingClientRect();
      for (const v of run.buildCells(0, plan.k, plan.job)) {
        const pt = project(v);
        const x = view.left + pt.x,
          y = view.top + pt.y;
        if (
          Math.abs(pt.x - project(plan).x) > 82 &&
          pt.x > 30 &&
          pt.x < vw - 54 &&
          pt.y > 50 &&
          pt.y < vh - 95 &&
          document.elementFromPoint(x, y) === stage
        )
          return { wanted: { x: v.x, y: v.y }, x, y };
      }
      throw Error('No visible adjustment');
    });
    await page.touchscreen.tap(moved.x, moved.y);
    planned[2] = moved.wanted;
    assert.deepEqual(await page.evaluate(() => projects(run.p[0]).map((j) => j.site)), planned);
    assert.deepEqual(await page.evaluate(() => cam), front.cam);
    assert.equal(await page.evaluate(() => mode), '');
    await button('speed');
    await advance(23);
    const after = await page.evaluate(
      (sites) => ({
        camera: cam,
        selected: [...sel],
        queue: projects(run.p[0]).length,
        kinds: sites.map((v) => run.a.find((a) => a.x === v.x && a.y === v.y && a.s === 0)?.k),
      }),
      planned,
    );
    assert.deepEqual(after, {
      camera: front.cam,
      selected: [front.id],
      queue: 0,
      kinds: ['power', 'barracks', 'power'],
    });
    await shot('front');
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'manual drag, advance siting, edit and automatic placement with front selection',
    );
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const size of [
      [844, 390],
      [390, 844],
      [568, 320],
    ])
      await check(browser, ...size);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
