'use strict';
// One factory per nation. Use real menu pagination and screen input, even
// for cards outside the first page that automation might scroll into view.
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
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 93 });
  };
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
      return [box.left + pt.x, box.top + pt.y - (D[k].b ? 22 : 9) * cam.z];
    }, k);
    await tap(...point);
  };
  const nextPage = async () => {
    const row = page.locator('#buildingMenu .quickCards'),
      left = await row.evaluate((el) => el.scrollLeft);
    await press('#buildingMenu [data-more]');
    await page.waitForFunction(
      (old) => Math.abs($('buildingMenu').querySelector('.quickCards').scrollLeft - old) > 1,
      left,
    );
  };
  const purchase = async (k) => {
    const card = page.locator('#buildingMenu [data-quick=' + k + ']');
    await card.waitFor({ state: 'attached' });
    await card.locator('img').evaluate((img) => img.decode());
    for (let i = 0; i < 3; i++) {
      const point = await card.evaluate((el) => {
        const r = el.getBoundingClientRect(),
          strip = el.parentElement.getBoundingClientRect();
        if (r.left < strip.left - 1 || r.right > strip.right + 1) return null;
        const x = r.left + r.width / 2,
          y = r.top + r.height / 2;
        if (!el.contains(document.elementFromPoint(x, y))) return null;
        return [x, y];
      });
      if (!point) {
        await nextPage();
        continue;
      }
      if (k === 'repairvan') await shot('factory');
      const before = await page.evaluate(() => run.p[0].money - run.p[0].earned);
      await tap(...point);
      assert(
        await page.evaluate(
          ({ k, before }) => {
            const p = run.p[0],
              job = p.queues[3].at(-1);
            return (
              job?.k === k &&
              job.sourceId === run.own(0, 'factory')[0].id &&
              before - p.money + p.earned === costs(p.c, k)
            );
          },
          { k, before },
        ),
        'Purchase through the selected factory: ' + k,
      );
      return;
    }
    assert.fail('Could not reach ' + k + ' through the factory pager at ' + width);
  };
  try {
    await page.goto(offline ? pathToFileURL(input).href : input, { timeout: 60000 });
    await action('nation' + nation);
    await action('size2');
    await action('start');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    await action('deploy');
    await page.evaluate(() => {
      for (const k of ['power', 'refinery', 'factory']) {
        if (!run.enqueue(0, k)) throw Error('purchase ' + k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('place ' + k);
      }
      cam.z = 0.85;
      const fac = run.own(0, 'factory')[0];
      panTo({ x: fac.x, y: fac.y - 100 });
      run.tick();
      hud();
      draw();
    });
    await pick('factory');
    assert.equal(await page.evaluate(() => run.p[0].c), nation);
    assert((await page.locator('#buildingMenu [data-quick]').count()) > 4);
    await nextPage();
    await purchase('repairvan');
    await purchase('tank');
    await page.evaluate(() => {
      for (let i = 0; i < (D.repairvan.time + D.tank.time + 2) / STEP; i++) run.tick();
      const truck = run.own(0, 'repairvan')[0],
        tank = run.own(0, 'tank')[0];
      run.command([truck], { x: 2190, y: 6900 }, 'move');
      run.command([tank], { x: 2440, y: 6900 }, 'move');
      for (let i = 0; i < 29 / STEP; i++) run.tick();
      choose([]);
      cam.z = Math.min(1.55, vw / 460, vh / 245);
      panTo({ x: 2315, y: 6840 });
      hud();
      draw();
    });
    await pick('repairvan');
    assert(await page.evaluate(() => picked().length === 1 && picked()[0].k === 'repairvan'));
    assert.match(await page.locator('#formationInfo').innerText(), /维修|抢修/);
    assert.doesNotMatch(await page.locator('#roster [data-unit=repairvan]').innerText(), /undefined/);
    await pick('tank');
    assert(
      await page.evaluate(() => {
        const truck = run.own(0, 'repairvan')[0],
          tank = run.own(0, 'tank')[0];
        return truck.order?.kind === 'escort' && truck.order.id === tank.id && picked()[0] === truck;
      }),
      'A full-health tank accepts an escort',
    );
    assert.match(await page.locator('#formationInfo').innerText(), /随|护/);
    // Switching selection and commanding only the tank should preserve its escort.
    await press('#roster [data-unit=tank]');
    const [x, y] = await page.evaluate(() => {
      cam.z = Math.min(1, vw / 700);
      panTo({ x: 3070, y: 6900 });
      draw();
      const b = stage.getBoundingClientRect();
      return [b.left + vw / 2, b.top + vh / 2];
    });
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y, { button: 'right' });
    assert(
      await page.evaluate(() => {
        const truck = run.own(0, 'repairvan')[0],
          tank = run.own(0, 'tank')[0];
        for (let i = 0; i < 10 / STEP; i++) run.tick();
        return (
          Math.abs(tank.x - 3070) < 20 &&
          truck.x < tank.x &&
          truck.order?.id === tank.id &&
          dist(truck, tank) <= D.repairvan.healRange
        );
      }),
      'Escort keeps up behind the moving tank',
    );
    await press('#roster [data-unit=repairvan]');
    if (process.env.CAPTURE) await page.locator('#toast').waitFor({ state: 'hidden' });
    assert(
      await page.evaluate(() => {
        const truck = run.own(0, 'repairvan')[0],
          tank = run.own(0, 'tank')[0],
          hurt = (tank.hp = 200);
        for (let i = 0; i < 4 / STEP && tank.hp === hurt; i++) run.tick();
        cam.z = Math.min(1.7, vw / 420, vh / 224);
        panTo({ x: (truck.x + tank.x) / 2, y: (truck.y + tank.y) / 2 - 60 });
        hud();
        draw();
        return tank.hp === hurt + D.repairvan.healAmount && truck.patient === tank.id && truck.healing;
      }),
      'Escort applies one repair pulse to the damaged tank',
    );
    assert.match(await page.locator('#formationInfo').innerText(), /修/);
    await shot('repair');
    await press('#orders [data-a=stop]');
    assert(await page.evaluate(() => !run.own(0, 'repairvan')[0].order), 'Stop releases the escort');
    assert(
      await page.evaluate(() => {
        const tank = run.own(0, 'tank')[0],
          before = tank.hp;
        for (let i = 0; i < 2 / STEP; i++) run.tick();
        return tank.hp > before && !run.own(0, 'repairvan')[0].order;
      }),
      'Nearby damaged vehicles receive repairs even without an escort order',
    );
    await press('#orders [data-a=all]');
    assert(
      await page.evaluate(
        () =>
          ['repairvan', 'tank'].every((k) => sel.has(run.own(0, k)[0].id)) &&
          !sel.has(run.own(0, 'miner')[0].id),
      ),
      'All troops selects the support vehicle but leaves miners working',
    );
    assert.deepEqual(errors, []);
    console.log(
      'Passed',
      width,
      height,
      'nation',
      nation,
      'factory pager, purchases, escort, repair, stop, all troops',
    );
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [w, h, nation] of [
      [844, 390, 0],
      [390, 844, 1],
      [320, 568, 2],
      [1366, 768, 3],
    ])
      await check(browser, w, h, nation);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
