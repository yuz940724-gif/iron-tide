'use strict';
// Exercise the hangar and live air orders with damaged aircraft. Pass an offline
// HTML file or a live URL. CAPTURE is an optional screenshot path prefix.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const input = process.argv[2] || 'IronTide.html';
const offline = !input.includes('://');

async function check(browser, width, height) {
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    locale: 'zh-CN',
  });
  if (offline) await page.context().setOffline(true);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(8500);
  const press = (selector) =>
    page
      .locator(selector + ':visible')
      .first()
      [touch ? 'tap' : 'click']();
  const action = (name) => press('[data-a="' + name + '"]');
  const tap = (x, y) => (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 94 });
  };
  try {
    await page.goto(offline ? pathToFileURL(input).href : input, { timeout: 60000 });
    await action('nation1');
    await action('size2');
    await action('start');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    await action('deploy');
    const heli = await page.evaluate(() => {
      run.ai.next = 900;
      const base = run.add('airfield', 0, 1800, 5980);
      run.refresh();
      const h = run.spawn(0, 'heli', base);
      const zone = { x: base.x + 600, y: base.y };
      run.command([h], zone, 'march');
      for (let i = 0; i < 4 / STEP; i++) run.tick();
      h.hp = 42;
      cam.z = Math.min(1.32, vw / 425, vh / 245);
      panTo(base);
      openBuilding(base);
      hud();
      draw();
      return h.id;
    });
    const berth = '.hangar [data-plane="' + heli + '"]';
    await press(berth);
    assert(await page.evaluate(() => picked()[0].k === 'heli'));
    await action('return');
    assert(await page.evaluate(() => picked()[0].flight === 'return' && picked()[0].hp === 42));
    const ids = await page.evaluate(() => {
      // Keep the gain animation clock in step with the fast-forwarded flight.
      performance.now = () => run.time * 1000;
      const base = run.own(0, 'airfield')[0],
        h = picked()[0];
      const f = run.spawn(0, 'fighter', base),
        b = run.spawn(0, 'jet', base);
      f.hp = 20;
      f.ammo = 0;
      b.hp = 30;
      run.command([b], { x: base.x + 440, y: base.y - 130 }, 'bomb');
      for (let i = 0; i < 8 / STEP && ![h, f, b].every(isParked); i++) run.tick();
      if (![h, f, b].every(isParked)) throw Error('Aircraft failed to return');
      for (let i = 0; i < 1.1 / STEP; i++) run.tick();
      panTo({ x: base.x - (vw > 560 ? 125 : 0), y: base.y + (vw > 560 ? 72 : 108) });
      openBuilding(base);
      hud();
      draw();
      return [f.id, b.id];
    });
    await page.waitForFunction(() => document.querySelector('.hangar')?.innerText.includes('维修中'));
    const slots = page.locator('.hangar small');
    assert.deepEqual(await slots.allTextContents(), ['维修中', '补给维修', '补给维修', '空位']);
    assert(
      await page.evaluate(() =>
        [...document.querySelectorAll('.hangar button')].every((b) => b.scrollWidth <= b.clientWidth + 1),
      ),
    );
    assert.equal(await page.locator('.hangar .repairing').count(), 3);
    await shot('air-repair');
    assert(
      await page.evaluate(() => {
        const base = run.own(0, 'airfield')[0],
          h = run.own(0, 'heli')[0],
          f = run.own(0, 'fighter')[0],
          b = run.own(0, 'jet')[0];
        if (!(h.hp > 42 && f.hp > 20 && b.hp > 30 && f.refill < 6 && b.refill < 10)) return false;
        const load = run.add('radar', 0, base.x - 690, base.y);
        run.refresh();
        const old = [h.hp, f.hp, b.hp, f.refill, b.refill];
        for (let i = 0; i < 2 / STEP; i++) run.tick();
        hud();
        draw();
        return !statPower(run.p[0]) && [h.hp, f.hp, b.hp, f.refill, b.refill].every((n, i) => n === old[i]);
      }),
    );
    assert.deepEqual(await slots.allTextContents(), ['缺电', '缺电', '缺电', '空位']);
    await press('.hangar [data-plane="' + ids[1] + '"]');
    assert.match(await page.locator('#selection').innerText(), /缺电/);
    await page.evaluate(() => {
      run.sell(run.own(0, 'radar')[0]);
      hud();
      draw();
    });
    assert.match(await page.locator('#selection').innerText(), /补给.*维修/);
    await page.evaluate(() => {
      for (let i = 0; i < 12 / STEP; i++) run.tick();
      openBuilding(run.own(0, 'airfield')[0]);
      hud();
      draw();
    });
    assert.deepEqual(await slots.allTextContents(), ['待命', '巡逻', '待命', '空位']);
    await press(berth);
    await action('move');
    const rect = await page.locator('#field').boundingBox();
    await tap(rect.x + rect.width * 0.71, rect.y + rect.height * 0.49);
    assert(
      await page.evaluate(
        () =>
          picked()[0].k === 'heli' &&
          isFlying(picked()[0]) &&
          !picked()[0].pad &&
          picked()[0].hp === picked()[0].max,
      ),
    );
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'recall, mixed apron, repair display, power loss, patrol and helicopter launch',
    );
  } catch (e) {
    await shot('air-fail');
    console.error(
      width,
      errors,
      await page
        .locator('body')
        .innerText()
        .then((s) => s.slice(-350))
        .catch(() => null),
    );
    throw e;
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const size of [
      [844, 390],
      [390, 844],
      [320, 568],
      [1366, 768],
    ])
      await check(browser, ...size);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
