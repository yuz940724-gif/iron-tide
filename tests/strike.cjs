'use strict';
// Test airfield reservations and bombing orders with touchscreen or mouse input.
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
      for (const ai of run.ais.slice(1)) ai.next = 1000;
      run.p[0].money = 20000;
      for (const k of ['power', 'refinery', 'airfield', 'lab', 'power']) {
        if (!run.enqueue(0, k)) throw Error(k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('Failed to place ' + k);
      }
      for (let i = 0; i < 22; i++) run.tick();
      for (const m of run.own(0, 'miner')) m.hp = 0;
      run.tick();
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
    const quick = (k) => press('#buildingMenu [data-quick=' + k + ']');
    const slots = () => p.locator('#buildingMenu .hangar button');
    await p.waitForSelector('.hangar button');
    assert.equal(await slots().count(), 4);
    for (const k of ['jet', 'fighter', 'heli', 'jet']) await quick(k);
    const reservation = () =>
      p.evaluate(() => {
        const field = run.own(0, 'airfield')[0];
        return [run.airfieldSlots(field), run.p[0].money, run.p[0].queues[4].length];
      });
    const full = await reservation();
    assert.deepEqual(full[0], { assigned: 0, queued: 4, free: 0 });
    assert.equal(full[2], 4);
    await quick('fighter');
    assert.deepEqual(await reservation(), full, 'fifth aircraft order did not change funds or queue');
    await shot('full');
    await advance(60);
    assert.deepEqual((await reservation())[0], { assigned: 4, queued: 0, free: 0 });
    assert.equal(await slots().locator('small').first().textContent(), '待命');
    assert.equal(await p.locator('#buildingMenu [data-quick=jet] small').textContent(), '机位已满');
    const bounds = await p.locator('#buildingMenu').boundingBox();
    assert(
      bounds.x >= 0 &&
        bounds.y >= 0 &&
        bounds.x + bounds.width <= width + 1 &&
        bounds.y + bounds.height <= height + 1,
    );
    await shot('hangar');
    await press('.hangar button:first-child');
    const flight = () => p.evaluate(() => [picked()[0]?.k, picked()[0]?.flight, picked()[0]?.ammo]);
    assert.deepEqual(await flight(), ['jet', 'ready', 1]);
    await act('bomb');
    assert(await p.evaluate(() => mode === 'bomb'));
    const mini = await p.locator('#radar').boundingBox();
    await tap(mini.x + mini.width * 0.44, mini.y + mini.height * 0.59);
    assert.deepEqual(await flight(), ['jet', 'strike', 1]);
    assert(await p.evaluate(() => mode === '' && dist(picked()[0].order, { x: W * 0.44, y: H * 0.59 }) < 75));
    await advance(2);
    await act('locate');
    await shot('strike');
    await act('return');
    await advance(5);
    assert.deepEqual(await flight(), ['jet', 'ready', 1]);
    const clickTarget = () =>
      p.evaluate(() => {
        const a = run.own(0, 'airfield')[0];
        const t = run.add('power', 1, a.x + 780, a.y + 180);
        run.scans.push({ s: 0, x: t.x, y: t.y, until: run.time + 60 });
        for (let i = 0; i < 1 / STEP; i++) run.tick();
        panTo(t);
        draw();
        const pt = project(t),
          r = stage.getBoundingClientRect();
        return [r.left + pt.x, r.top + pt.y - 9, t.id];
      });
    const [x, y, id] = await clickTarget();
    await tap(x, y);
    assert(await p.evaluate((id) => picked()[0]?.order?.id === id, id), 'direct enemy tap');
    await p.waitForTimeout(300);
    await shot('target');
    const landing = await p.evaluate(() => {
      const a = picked()[0];
      for (let i = 0; i < 15 / STEP && a.flight !== 'resupply'; i++) run.tick();
      hud();
      draw();
      return [a.flight, a.ammo, a.refill];
    });
    assert.deepEqual(landing, ['resupply', 0, 10]);
    assert(await p.evaluate((id) => run.alive(id).hp < run.alive(id).max, id));
    await act('locate');
    await act('bomb');
    assert(await p.evaluate(() => !mode));
    await shot('refill');
    await act('pause');
    await act('save');
    await p.reload({ timeout: 60000 });
    await act('resume');
    await waitForRun();
    assert.deepEqual(await flight(), ['jet', 'resupply', 0]);
    await advance(18);
    assert.deepEqual(await flight(), ['jet', 'ready', 1]);
    await press('[data-unit=jet]');
    assert(await p.evaluate(() => picked().length === 2));
    await act('bomb');
    const box = await p.locator('#field').boundingBox();
    await tap(box.x + box.width * 0.61, box.y + box.height * 0.55);
    assert(await p.evaluate(() => picked().every((a) => a.flight === 'strike')));
    await advance(20);
    assert(await p.evaluate(() => picked().every((a) => a.flight === 'ready' && a.ammo === 1)));
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'airfield capacity, individual aircraft selection, minimap, recall, direct tap, save and group strike',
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
