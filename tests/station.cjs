'use strict';
// Exercise the actual client with browser input. Inspect state only in a routed
// test copy. The only fixture adds an airfield so flight controls can be checked.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:18644/douyin/';
const probe = `
globalThis.stationTest={
 same:()=>run===globalThis.initialRun,
 state:()=>({sheet,mode,loading,commandPause,following:tracking?.locked,targets:targets.map(({id,x,y,w,h})=>({id,x:x+w/2,y:y+h/2,w,h})),
   selected:picked().map(a=>a.k),orders:picked().filter(a=>a.order?.slot?.post).length,
   time:run.time,country:run.opt.country,map:run.opt.map,teams:run.opt.enemies.length,owned:run.p[0].owned,
   queue:run.p[0].queues[0],troops:run.p[0].queues[2].length,air:run.a.filter(a=>a.s===0&&D[a.k].air).map(a=>[a.k,a.flight,a.id])}),
 advance(seconds){for(let i=0;i<seconds/STEP;i++)run.tick();paint()},
 openBarracks(){openBuilding(run.own(0,'barracks')[0]);paint()},
 airport(){
   const p=run.suggest(0,'airfield');
   const b=run.add('airfield',0,p.x,p.y);
   run.refresh();
   run.spawn(0,'jet',b);run.spawn(0,'fighter',b);run.refresh();
   this.focus();
 },
 focus(){const a=run.own(0,'airfield')[0];panTo(a);openBuilding(a);paint()},
 finish(){const d=app.defense;for(let i=0;i<2000&&!d.done;i++)d.tick(.05);update(.02);paint()}
}
`;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 1,
    });
    const errors = [],
      requests = [];
    page.on('pageerror', (e) => errors.push(e.stack?.slice(0, 400)));
    page.on('request', (r) => requests.push(new URL(r.url()).pathname));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push([r.url(), r.status()]);
    });
    const inject = (file, src) =>
      page.route('**/' + file, async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()) + '\n' + src });
      });
    await inject('main.js', 'globalThis.station=app;globalThis.sceneReady=()=>!!current?.playable()');
    await inject('scenes/detail.js', probe);
    const settle = () =>
      page.evaluate(
        () =>
          new Promise((f) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => f()))),
          ),
      );
    const wait = () => page.waitForFunction(() => window.sceneReady?.(), null, { timeout: 15000 });
    const state = async () => page.evaluate(() => stationTest.state());
    const tap = (x, y) => page.touchscreen.tap(x, y);
    async function click(id) {
      await settle();
      const current = await state();
      const target = current.targets.find((v) => v.id === id);
      assert(
        target,
        'Missing ' +
          id +
          ' in ' +
          current.sheet +
          '/' +
          current.mode +
          ' ' +
          current.targets.map((t) => t.id),
      );
      // Browser preview can be a rotated play surface inside a portrait window.
      const turned = await page.evaluate(() => document.body.classList.contains('turned'));
      if (turned) await tap(page.viewportSize().width - target.y, target.x);
      else await tap(target.x, target.y);
      await settle();
    }
    async function drag(x, y, tx, ty, ms = 0) {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(tx, ty, { steps: 7 });
      if (ms) await page.waitForTimeout(ms);
      await page.mouse.up();
      await settle();
    }
    const enter = async () => {
      await page.locator('#enter').click();
      await wait();
      await settle();
    };
    const back = async () => {
      await page.locator('#back').click();
      await wait();
      await settle();
    };
    const loaded = async () => {
      await page.waitForFunction(
        () => window.stationTest && !stationTest.state().loading && !stationTest.state().sheet,
      );
      await settle();
    };
    try {
      await page.goto(url);
      await wait();
      assert(!requests.some((s) => s.includes('/map3/') || s.includes('/fleet/')));
      await drag(67, 700, 128, 700);
      await drag(67, 700, 67, 700, 501);
      assert.equal(await page.evaluate(() => station.defense.state), 'waiting');
      await tap(67, 700);
      await page.waitForFunction(() => station.defense.match.time > 0);
      await page.evaluate(() => {
        window.initialRun = station.defense.match;
      });
      await enter();
      assert(await page.evaluate(() => stationTest.same()));
      assert.equal((await state()).selected.length, 7);
      await back();
      await tap(308, 700);
      await enter();
      assert(await page.evaluate(() => stationTest.same()));
      assert.equal(await page.evaluate(() => station.defense.choice), 2);
      await click('tactical');
      const t = (await state()).time;
      await back();
      await page.waitForTimeout(250);
      await enter();
      assert((await state()).commandPause);
      await click('line');
      await drag(75, 364, 310, 377);
      assert.equal((await state()).time, t);
      assert((await state()).orders >= 5);
      await click('tactical');
      await page.evaluate(() => stationTest.finish());
      assert.equal((await state()).sheet, 'outcome');
      await click('setup');
      await click('back');
      assert.equal((await state()).sheet, 'outcome');
      await click('continueDefense');
      console.log(
        'PASS feed tap filtering, shared battle across scenes, tactical deployment and defense results',
      );
      await click('menu');
      await click('music');
      await click('music');
      await click('eco');
      await click('tech');
      await click('back');
      await click('menu');
      await click('setup');
      await click('set/country/3');
      await click('set/size/4');
      await click('nextMap');
      await click('nextMap');
      await click('start');
      await loaded();
      const base = await state();
      assert.equal(base.country, 3);
      assert.equal(base.teams, 3);
      assert.equal(base.map, 2);
      assert.deepEqual(base.selected, ['mcv']);
      await click('deploy');
      await click('tactical');
      const kinds = ['power', 'refinery', 'barracks'];
      for (const k of kinds) await click('buy/' + k);
      assert.deepEqual(
        (await state()).queue.map((v) => v.k),
        kinds,
      );
      await click('sites');
      await click('rotateSite');
      await click('rotateSite');
      for (const k of kinds) await click('place');
      assert.equal(new Set((await state()).queue.map((v) => v.site.x + ',' + v.site.y)).size, 3);
      await click('tactical');
      await page.evaluate(() => stationTest.advance(28));
      await settle();
      for (const k of [...kinds, 'miner']) assert((await state()).owned[k], k);
      await page.evaluate(() => stationTest.openBarracks());
      await click('batch');
      await click('buy/rifle');
      assert.equal((await state()).troops, 5);
      await click('close');
      await click('focusView');
      await click('menu');
      await click('teams');
      await click('back');
      await back();
      await enter();
      assert.equal((await state()).map, 2);
      assert((await state()).owned.barracks);
      console.log('PASS four factions, sea map, MCV, queue, three reserved sites, miner and return');
      await page.evaluate(() => stationTest.airport());
      await settle();
      const air = (await state()).air;
      assert.equal(air.length, 2);
      await click('air/' + air[0][2]);
      await click('bomb');
      await click('map');
      await click('overview');
      await click('strikeConfirm');
      assert.equal((await state()).air[0][1], 'strike');
      assert((await state()).following);
      await page.evaluate(() => stationTest.focus());
      await click('air/' + air[1][2]);
      await click('patrol');
      await click('radar');
      assert.equal((await state()).air[1][1], 'patrol');
      assert((await state()).following);
      await click('focusView');
      await click('menu');
      const key = 'iron-tide-station-preview-v1';
      await page.waitForFunction(
        (key) => JSON.parse(localStorage.getItem(key))?.battle?.match?.time >= 28,
        key,
        { timeout: 11000 },
      );
      await page.reload();
      await wait();
      await enter();
      await click('menu');
      await click('resume');
      await loaded();
      const resumed = await state();
      assert(resumed.owned.power);
      assert.equal(resumed.map, 2);
      assert(resumed.targets.some((t) => t.id === 'radar') && !resumed.targets.some((t) => t.id === 'menu'));
      await click('focusView');
      await click('menu');
      await click('setup');
      await click('start');
      assert.equal((await state()).sheet, 'setup');
      await click('back');
      await back();
      await tap(67, 700);
      await enter();
      assert(await page.evaluate(() => stationTest.same() === false && stationTest.state().map === 0));
      assert(await page.evaluate(() => station.archive.get('battle').match.opt.map === 2));
      console.log(
        'PASS hangar slots, air strike confirmation, fighter patrol, reload, overwrite guard and isolated defense',
      );
      assert.deepEqual(errors, []);
    } catch (err) {
      console.log('Browser errors', errors.slice(0, 4));
      throw err;
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
