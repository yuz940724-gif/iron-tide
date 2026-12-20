'use strict';
// Exercise real dock purchases and direct orders on the water. Pass an offline
// HTML file or a live URL. CAPTURE is an optional screenshot path prefix.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const input = process.argv[2] || 'IronTide.html';
const offline = !input.includes('://');

async function check(browser, width, height, nation) {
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
  const pick = async (k) => {
    const point = await page.evaluate((k) => {
      const a = run.own(0, k)[0],
        pt = project(a),
        box = stage.getBoundingClientRect();
      return [box.left + pt.x, box.top + pt.y - (D[k].b ? 20 : 8) * cam.z];
    }, k);
    await tap(...point);
  };
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 94 });
  };
  try {
    await page.goto(offline ? pathToFileURL(input).href : input, { timeout: 60000 });
    await action('nation' + nation);
    await action('size2');
    await action('prev'); // Snow coast, with open water south of the offshore reef.
    await action('start');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    await action('deploy');
    await page.evaluate(() => {
      for (const k of routeTo(run.p[0].c, 'frigate').slice(0, -1)) {
        if (!run.enqueue(0, k)) throw Error('purchase ' + k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('place ' + k);
      }
      cam.z = 1.1;
      const dock = run.own(0, 'dock')[0];
      panTo({ x: dock.x, y: dock.y - 50 });
      hud();
      draw();
    });
    await pick('dock');
    assert.equal(await page.evaluate(() => run.p[0].c), nation);
    const card = page.locator('#buildingMenu [data-quick=tender]');
    await card.locator('img').evaluate((img) => img.decode());
    assert.match(await card.innerText(), /维修船/);
    await shot('dock');
    for (const k of ['tender', 'frigate', 'boat']) {
      // Check the card is reachable without Playwright auto-scrolling it into view.
      const point = await page.locator('#buildingMenu [data-quick=' + k + ']').evaluate((el) => {
        const r = el.getBoundingClientRect(),
          x = r.left + r.width / 2,
          y = r.top + r.height / 2;
        return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
      });
      assert(point, 'Visible dock card for ' + k);
      const before = await page.evaluate(() => run.p[0].money - run.p[0].earned);
      await tap(...point);
      assert(
        await page.evaluate(
          ({ k, before }) => {
            const p = run.p[0],
              job = p.queues[D[k].tab].at(-1);
            return (
              job?.k === k &&
              job.sourceId === run.own(0, 'dock')[0].id &&
              before - p.money + p.earned === costs(p.c, k)
            );
          },
          { k, before },
        ),
        'Purchase through selected dock at the national price: ' + k,
      );
    }
    await page.evaluate(() => {
      for (let i = 0; i < (D.tender.time + D.frigate.time + D.boat.time + 2) / STEP; i++) run.tick();
      for (const [k, x, y] of [
        ['tender', 1980, 4820],
        ['frigate', 2190, 4920],
        ['boat', 2860, 4920],
      ])
        run.command(run.own(0, k), { x, y }, 'move');
      for (let i = 0; i < 20 / STEP; i++) run.tick();
      choose([]);
      cam.z = 1.5;
      panTo({ x: 2085, y: 4800 });
      hud();
      draw();
    });
    await pick('tender');
    assert(await page.evaluate(() => picked().length === 1 && picked()[0].k === 'tender'));
    assert.match(await page.locator('#formationInfo').innerText(), /修/);
    await pick('frigate');
    assert(
      await page.evaluate(() => {
        const t = run.own(0, 'tender')[0],
          f = run.own(0, 'frigate')[0];
        return f.hp === f.max && t.order?.kind === 'escort' && t.order.id === f.id && picked()[0] === t;
      }),
      'Tapping a healthy frigate assigns an escort without switching selection',
    );
    assert.match(await page.locator('#formationInfo').innerText(), /随|护/);
    await press('#roster [data-unit=frigate]');
    const [x, y] = await page.evaluate(() => {
      cam.z = 1;
      panTo({ x: 2810, y: 5130 });
      draw();
      const b = stage.getBoundingClientRect();
      return [b.left + vw / 2, b.top + vh / 2];
    });
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y, { button: 'right' });
    assert(
      await page.evaluate(() => {
        const t = run.own(0, 'tender')[0],
          f = run.own(0, 'frigate')[0];
        for (let i = 0; i < 9 / STEP; i++) run.tick();
        return (
          dist(f, { x: 2810, y: 5130 }) < 20 &&
          t.x < f.x &&
          t.order?.id === f.id &&
          dist(t, f) <= D.tender.healRange
        );
      }),
      'Tender follows astern and stays within repair range',
    );
    await press('#roster [data-unit=tender]');
    if (process.env.CAPTURE) await page.locator('#toast').waitFor({ state: 'hidden' });
    const pulse = await page.evaluate(() => {
      const t = run.own(0, 'tender')[0],
        f = run.own(0, 'frigate')[0],
        before = (f.hp = Math.floor(f.max * 0.55));
      for (let i = 0; i < 2 / STEP && f.hp === before; i++) run.tick();
      cam.z = Math.min(1.9, vw / 490, vh / 255);
      panTo({ x: vw > 900 ? 2675 : 2720, y: 5040 });
      const text = [],
        fill = ctx.fillText;
      ctx.fillText = function (str, ...args) {
        if (ctx.fillStyle === repairColor && str.startsWith('+')) text.push(str);
        return fill.call(this, str, ...args);
      };
      hud();
      draw();
      ctx.fillText = fill;
      return {
        text,
        restored: f.hp - before,
        expected: D.tender.healAmount,
        repairing: t.patient === f.id && t.healing,
      };
    });
    assert(pulse.repairing);
    assert.equal(pulse.restored, pulse.expected);
    assert.deepEqual(pulse.text, ['+' + pulse.restored], 'The purple gain must match actual hull repairs');
    assert.match(await page.locator('#formationInfo').innerText(), /修/);
    await shot('fleet-repair');
    await press('#orders [data-a=hold]');
    assert(
      await page.evaluate(() => {
        const t = run.own(0, 'tender')[0],
          f = run.own(0, 'frigate')[0],
          where = { x: t.x, y: t.y },
          hp = f.hp;
        for (let i = 0; i < 2 / STEP; i++) run.tick();
        if (!t.hold || t.order || f.hp <= hp) return false;
        run.command([f], { x: 3250, y: 5130 }, 'move');
        for (let i = 0; i < 6 / STEP; i++) run.tick();
        return dist(t, where) < 1 && dist(t, f) > D.tender.healRange && !t.patient && f.hp < f.max;
      }),
      'Hold permits in-range repairs but prevents pursuit',
    );
    await press('#orders [data-a=stop]');
    assert(await page.evaluate(() => !picked()[0].hold && !picked()[0].order), 'Stop releases hold');
    await pick('boat');
    assert(await page.evaluate(() => picked()[0].order?.id === run.own(0, 'boat')[0].id));
    await press('#orders [data-a=stop]');
    assert(await page.evaluate(() => !picked()[0].order), 'Stop cancels escort');
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'nation',
      nation,
      'dock, escort, fleet repairs, floating gain, hold, stop',
    );
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await check(browser, 844, 390, 2);
    await check(browser, 1366, 768, 3);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
