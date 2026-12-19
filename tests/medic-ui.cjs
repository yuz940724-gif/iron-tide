'use strict';
// Train through the barracks, then use actual pointer events to select, escort and stop.
// Accelerate the simulation between orders. Only the infantryman's wound is synthetic.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const input = process.argv[2] || 'IronTide.html';
async function test(browser, width, height) {
  const touch = width < 1000;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    locale: 'zh-CN',
  });
  if (!input.includes('://')) await page.context().setOffline(true);
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 93 });
  };
  const press = (selector) =>
    page
      .locator(selector + ':visible')
      .first()
      [touch ? 'tap' : 'click']();
  const pick = async (k) => {
    const [x, y] = await page.evaluate((k) => {
      const u = run.own(0, k)[0],
        pt = project(u),
        r = stage.getBoundingClientRect();
      return [r.left + pt.x, r.top + pt.y - (D[k].b ? 22 : 9) * cam.z];
    }, k);
    if (touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
  };
  try {
    await page.goto(input.includes('://') ? input : pathToFileURL(input).href, { timeout: 60000 });
    await press('[data-a=nation0]');
    await press('[data-a=size2]');
    await press('[data-a=start]');
    await page.waitForFunction('run && !loading', undefined, { timeout: 60000 });
    await press('[data-a=deploy]');
    await page.evaluate(() => {
      for (const k of ['power', 'barracks']) {
        if (!run.enqueue(0, k)) throw Error('purchase ' + k);
        for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
        if (!run.place(0, k, run.suggest(0, k))) throw Error('place ' + k);
      }
      const b = run.own(0, 'barracks')[0];
      cam.z = 0.85;
      panTo({ x: b.x, y: b.y - 100 });
      for (let i = 0; i < 1 / STEP; i++) run.tick();
      hud();
      draw();
    });
    await pick('barracks');
    const card = page.locator('#buildingMenu [data-quick=medic]');
    assert(
      await card.evaluate(async (el) => {
        const r = el.getBoundingClientRect(),
          parent = el.parentElement.getBoundingClientRect();
        const icon = el.querySelector('img');
        await icon.decode();
        return (
          el === el.parentElement.children[3] &&
          r.left >= parent.left - 1 &&
          r.right <= parent.right + 1 &&
          icon.naturalWidth > 0
        );
      }),
      'Medic card should be visible with a portrait before any scrolling',
    );
    await shot('barracks');
    const funds = await page.evaluate(() => run.p[0].money);
    await press('#buildingMenu [data-quick=medic]');
    assert(
      await page.evaluate((before) => {
        const job = run.p[0].queues[2][0];
        return (
          job?.k === 'medic' &&
          job.sourceId === run.own(0, 'barracks')[0].id &&
          before - run.p[0].money === costs(run.p[0].c, 'medic')
        );
      }, funds),
      'The tapped barracks should accept and charge for one medic',
    );
    await press('#buildingMenu [data-quick=rifle]');
    await page.evaluate(() => {
      for (let i = 0; i < (D.medic.time + D.rifle.time + 2) / STEP; i++) run.tick();
      window.doc = run.own(0, 'medic')[0];
      window.infantry = run.own(0, 'rifle')[0];
      run.command([doc], { x: 2200, y: 6900 }, 'move');
      run.command([infantry], { x: 2420, y: 6900 }, 'move');
      for (let i = 0; i < 29 / STEP; i++) run.tick();
      choose([]);
      cam.z = Math.min(1.55, vw / 430, vh / 225);
      panTo({ x: 2310, y: 6860 });
      hud();
      draw();
    });
    await pick('medic');
    assert(await page.evaluate(() => picked().length === 1 && picked()[0] === doc));
    assert.match(await page.locator('#formationInfo').innerText(), /军医/);
    assert.doesNotMatch(await page.locator('#roster [data-unit=medic]').innerText(), /undefined/);
    await pick('rifle');
    assert(
      await page.evaluate(
        () => doc.order?.kind === 'escort' && doc.order.id === infantry.id && picked()[0] === doc,
      ),
      'A healthy infantryman can be assigned an escort',
    );
    assert.match(await page.locator('#formationInfo').innerText(), /随|护/);
    const followed = await page.evaluate(() => {
      const start = doc.x;
      run.command([infantry], { x: 2980, y: 6900 }, 'move');
      for (let i = 0; i < 10 / STEP; i++) run.tick();
      return doc.x > start + 360 && doc.order?.id === infantry.id;
    });
    assert(followed, 'The medic should move with its healthy escort target');
    if (process.env.CAPTURE) await page.locator('#toast').waitFor({ state: 'hidden' });
    const restored = await page.evaluate(() => {
      const hurt = (infantry.hp = 25);
      for (let i = 0; i < 5 / STEP && infantry.hp === hurt; i++) run.tick();
      cam.z = Math.min(1.7, vw / 370, vh / 196);
      panTo({ x: (infantry.x + doc.x) / 2, y: (infantry.y + doc.y) / 2 - 55 });
      hud();
      draw();
      return (
        infantry.hp > hurt &&
        doc.healing &&
        doc.patient === infantry.id &&
        dist(doc, infantry) <= D.medic.healRange
      );
    });
    assert(restored, 'The escort should actively heal a wounded infantryman in range');
    assert.match(await page.locator('#formationInfo').innerText(), /疗|救/);
    await shot('healing');
    await press('#orders [data-a=stop]');
    assert(await page.evaluate(() => !doc.order), 'Stop should end the escort assignment');
    await press('#orders [data-a=all]');
    assert(
      await page.evaluate(() => sel.has(doc.id) && sel.has(infantry.id)),
      'All troops should include medics',
    );
    assert.deepEqual(errors, []);
    console.log('Passed', width, height, 'medic training, escort, healing, stop and all troops');
  } finally {
    await page.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height] of [
      [844, 390],
      [390, 844],
      [320, 568],
      [1366, 768],
    ])
      await test(browser, width, height);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
