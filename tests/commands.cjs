'use strict';
// Real touches/mouse clicks on a fixed fixture, including the synthetic click
// a mobile browser sends after pointerup. Run with a URL or single-file build.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
let url = process.argv[2] || 'http://127.0.0.1:8000/';
if (!url.includes('://')) url = pathToFileURL(url).href;
async function test(browser, width, height, touch) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    isMobile: touch,
    hasTouch: touch,
    locale: 'zh-CN',
  });
  const p = await ctx.newPage(),
    errors = [];
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => errors.push(e.message));
  const press = (selector) =>
    p
      .locator(selector + ':visible')
      .first()
      [touch ? 'tap' : 'click']();
  const action = (k) => press('[data-a=' + k + ']');
  const tap = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const time = async (n) =>
    p.evaluate((seconds) => {
      for (let i = 0; i < seconds / STEP; i++) run.tick();
      hud();
      draw();
    }, n);
  const pos = async (k) =>
    p.evaluate((k) => {
      const a = run.own(0, k)[0],
        bb = stage.getBoundingClientRect(),
        pt = project(a);
      return [pt.x + bb.left, pt.y + bb.top - (D[k].b ? 22 : 9) * cam.z];
    }, k);
  try {
    await p.goto(url, { timeout: 60000 });
    await action('start');
    await p.waitForFunction('run&&!loading', undefined, { timeout: 60000 });
    await action('deploy');
    await p.evaluate(() => {
      for (const k of ['power', 'refinery', 'barracks']) {
        run.enqueue(0, k);
        run.p[0].queues[0][0].left = 0;
        run.place(0, k, run.suggest(0, k));
      }
      const a = run.own(0, 'barracks')[0];
      panTo({ ...a, y: a.y - 100 });
    });
    await time(1.25);
    await tap(...(await pos('barracks')));
    assert(await p.evaluate(() => picked()[0].k === 'barracks' && !$('buildingMenu').hidden));
    const [x, y] = await p.evaluate(() => {
      const r = stage.getBoundingClientRect();
      for (const f of [
        [0.82, 0.4],
        [0.19, 0.39],
        [0.18, 0.58],
        [0.13, 0.67],
        [0.9, 0.28],
        [0.72, 0.35],
        [0.27, 0.43],
      ]) {
        let x = vw * f[0],
          y = vh * f[1];
        if (!hitTest(x, y) && document.elementFromPoint(x + r.left, y + r.top) === stage)
          return [x + r.left, y + r.top];
      }
      throw Error('No empty ground to tap');
    });
    await tap(x, y);
    assert(await p.evaluate(() => !!run.own(0, 'barracks')[0].rally), 'tap empty ground should set flag');
    await press('#orders [data-a=rally]');
    // Choose a site directly under where the panel will reappear.
    const under = await p.evaluate(() => {
      const a = run.own(0, 'barracks')[0];
      const panel = $('buildingMenu');
      const backup = mode;
      mode = '';
      hud();
      const r = panel.querySelector('[data-quick=rocket]').getBoundingClientRect();
      mode = backup;
      hud();
      return [r.x + r.width / 2, r.y + r.height / 2];
    });
    await tap(...under);
    assert.deepEqual(
      await p.evaluate(() => [run.p[0].queues[2].length, picked()[0]?.k]),
      [0, 'barracks'],
      'touch must not leak to menu',
    );
    await press('#orders [data-a=rally]');
    const radar = await p.locator('#radar').boundingBox();
    await tap(radar.x + radar.width * 0.34, radar.y + radar.height * 0.77);
    assert(await p.evaluate(() => dist(run.own(0, 'barracks')[0].rally, { x: W * 0.34, y: H * 0.77 }) < 65));
    await press('[data-quick=rifle]');
    await press('[data-quick=rocket]');
    await press('[data-quick=rifle]');
    await time(38);
    assert(
      await p.evaluate(() => run.own(0, 'rifle').every((a) => dist(a, run.own(0, 'barracks')[0].rally) < 160)),
    );
    await press('#buildingMenu [data-a=clearRally]');
    assert(await p.evaluate(() => !run.own(0, 'barracks')[0].rally));
    await action('tab5');
    await press('[data-unit=rifle]');
    assert.deepEqual(await p.evaluate(() => picked().map((a) => a.k)), ['rifle', 'rifle']);
    await action('multi');
    await press('[data-unit=rocket]');
    assert.equal(await p.evaluate(() => picked().length), 3);
    await action('multi');
    await action('hold');
    assert(await p.evaluate(() => picked().every((a) => a.hold)));
    await press('#orders [data-a=home]');
    assert.equal(await p.evaluate(() => picked().length), 3);
    await action('locate');
    await action('screen');
    assert.equal(await p.evaluate(() => picked().length), 3);
    const destination = await p.evaluate(() => {
      const rect = stage.getBoundingClientRect();
      for (const [dx, dy] of [
        [0.2, 0.5],
        [0.75, 0.5],
        [0.27, 0.62],
        [0.83, 0.36],
      ]) {
        const x = vw * dx,
          y = vh * dy;
        if (document.elementFromPoint(x + rect.left, y + rect.top) === stage && !hitTest(x, y))
          return [x + rect.left, y + rect.top];
      }
    });
    await tap(...destination);
    assert(await p.evaluate(() => picked().every((a) => a.order?.kind === 'march' && !a.hold)));
    await action('move');
    await tap(...destination);
    assert(await p.evaluate(() => picked().every((a) => a.order?.kind === 'move')));
    await action('stop');
    await p.evaluate(() => {
      const center = { x: SX[0] + 850, y: SY[0] + 320 };
      panTo(center);
      cam.z = 0.95;
      picked().forEach((a, i) => {
        a.x = center.x + (i - 1) * 61;
        a.y = center.y;
      });
      choose([]);
      draw();
    });
    const field = await p.locator('#field').boundingBox();
    const cx = field.x + field.width / 2,
      cy = field.y + field.height / 2;
    if (touch) {
      const dev = await ctx.newCDPSession(p);
      const drag = (type, x, y) =>
        dev.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await drag('touchStart', cx - 97, cy - 44);
      await p.waitForTimeout(440);
      await drag('touchMove', cx + 90, cy + 30);
      await drag('touchEnd');
    } else {
      await p.mouse.move(cx - 97, cy - 44);
      await p.mouse.down();
      await p.mouse.move(cx + 90, cy + 30);
      await p.mouse.up();
    }
    assert.equal(await p.evaluate(() => picked().length), 3, 'drag to select');
    await p.evaluate(() => {
      run.tick();
      draw();
    });
    const label = await p.evaluate(() => {
      const m = unitMarks.find((t) => t.actor.k === 'rifle');
      const rect = stage.getBoundingClientRect();
      return [m.x + rect.left + m.w / 2, m.y + rect.top + m.h / 2];
    });
    await tap(...label);
    assert.deepEqual(await p.evaluate(() => picked().map((a) => a.k)), ['rifle']);
    const aircraft = await p.evaluate(() => {
      const a = run.add('heli', 0, cam.x, cam.y);
      run.tick();
      draw();
      const m = unitMarks.find((v) => v.actor === a);
      const r = stage.getBoundingClientRect();
      return { x: r.x + m.x + m.w / 2, y: r.y + m.y + m.h / 2 };
    });
    const dev = touch && (await ctx.newCDPSession(p));
    if (touch) await dev.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [aircraft] });
    else {
      await p.mouse.move(aircraft.x, aircraft.y);
      await p.mouse.down();
    }
    await p.evaluate(() => {
      run.own(0, 'heli')[0].x += 96;
      draw();
    });
    if (touch) await dev.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => picked().map((a) => a.k)), ['heli'], 'tap on a moving aircraft');
    // Pan across both axes into the far corner, then return without losing selection.
    await tap(radar.x + radar.width * 0.8, radar.y + radar.height * 0.81);
    assert(await p.evaluate(() => dist(cam, { x: W * 0.8, y: H * 0.81 }) < 80));
    await press('#orders [data-a=home]');
    assert(await p.evaluate(() => dist(cam, base()) < 100 && picked()[0]?.k === 'heli'));
    assert.deepEqual(
      await p.evaluate(() => [stage.clientHeight === vh, $('tabs').scrollWidth <= $('tabs').clientWidth]),
      [true, true],
    );
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'rally, menu safety, type selection, hold, advance, force move, drag selection, label tap, moving aircraft',
    );
  } catch (e) {
    console.error(
      width,
      errors,
      await p
        .evaluate(() => [mode, tab, picked().map((u) => [u.k, u.order?.kind]), $('toast').textContent])
        .catch(() => null),
    );
    throw e;
  } finally {
    await ctx.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const t of [
      [390, 844, true],
      [844, 390, true],
      [320, 568, true],
      [1366, 768, false],
    ])
      await test(browser, ...t);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
