'use strict';
// Exercise the on-map airfield, patrol commands, save/restore and manual recall.
// Only skip timers and supply the incoming enemy in an otherwise real battle.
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
  const tap = (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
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
    await act('nation1');
    await act('diff1');
    await act('start');
    await waitForRun();
    await act('deploy');
    const field = await p.evaluate(() => {
      for (const k of ['power', 'refinery', 'airfield']) {
        if (!run.enqueue(0, k)) throw Error(k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('Failed to place ' + k);
      }
      for (let i = 0; i < 22; i++) run.tick();
      const a = run.own(0, 'airfield')[0];
      choose([]);
      cam.z = 0.79;
      panTo(a);
      hud();
      draw();
      const pt = project(a),
        r = stage.getBoundingClientRect();
      return [r.left + pt.x, r.top + pt.y - 9];
    });
    await tap(...field);
    await shot('airfield');
    await press('#buildingMenu [data-quick=fighter]');
    assert(await p.evaluate(() => run.p[0].queues[4][0]?.sourceId === run.own(0, 'airfield')[0].id));
    await advance(14);
    await act('tab5');
    await press('[data-unit=fighter]');
    assert(await p.evaluate(() => picked()[0]?.flight === 'patrol' && picked()[0].ammo === 4));
    await act('patrol');
    const mini = await p.locator('#radar').boundingBox();
    await tap(mini.x + mini.width * 0.4, mini.y + mini.height * 0.62);
    assert(await p.evaluate(() => dist(picked()[0].patrol, { x: W * 0.4, y: H * 0.62 }) < 55));
    await advance(8);
    await act('locate');
    await act('patrol');
    const box = await p.locator('#field').boundingBox();
    const x = box.x + box.width * 0.47,
      y = box.y + box.height * 0.53;
    await tap(x, y);
    const zone = await p.evaluate(() => picked()[0].patrol);
    assert(await p.evaluate(() => mode === '' && dist(picked()[0].patrol, locate(vw * 0.47, vh * 0.53)) < 10));
    const state = await p.evaluate(() => {
      const f = picked()[0],
        field = run.add('airfield', 1, f.patrol.x - 520, f.patrol.y),
        b = run.spawn(1, 'jet', field);
      run.command([b], { x: f.patrol.x + 820, y: f.patrol.y }, 'bomb');
      for (let i = 0; i < 300 && f.flight !== 'resupply'; i++) run.tick();
      hud();
      draw();
      return [f.flight, f.ammo, b.hp <= 0];
    });
    assert.deepEqual(state, ['resupply', 0, true]);
    await act('pause');
    await press('.economy summary');
    await shot('economy');
    assert.equal(await p.locator('.economy tbody tr').count(), 4);
    assert(await p.evaluate(() => ['popup', 'game'].every((id) => $(id).scrollWidth <= $(id).clientWidth + 1)));
    assert(
      await p.evaluate(
        () => document.querySelector('.economy tbody tr:nth-child(2) td').textContent === fmt(run.p[1].money),
      ),
    );
    await act('save');
    await p.reload({ timeout: 60000 });
    await act('resume');
    await waitForRun();
    await advance(7);
    assert.deepEqual(
      await p.evaluate(() => {
        const f = picked()[0];
        return [f.flight, f.ammo, f.patrol];
      }),
      ['patrol', 4, zone],
    );
    await act('return');
    await advance(12);
    assert(await p.evaluate(() => picked()[0].flight === 'ready' && !picked()[0].patrol));
    await act('locate');
    await shot('ready');
    await act('patrol');
    await tap(x, y);
    assert(await p.evaluate(() => picked()[0].flight === 'patrol' && picked()[0].patrol !== null));
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'airfield tap, patrol via minimap and field, interception, rearming save, economy table and recall',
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
