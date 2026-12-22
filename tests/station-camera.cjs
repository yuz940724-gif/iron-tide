'use strict';
// Mobile-only regression. Orders use real touch targets and the shared Match;
// the routed test copy advances its own clock between gestures on long trips.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const url = process.argv[2] || 'http://127.0.0.1:18644/douyin/';
const probe = `
globalThis.viewProbe={
 state:()=>!run?{ready:false}:({
   sheet,mode,loading,drawer,cmdPause:commandPause,cam:{...cam},time:run.time,
   locked:tracking.locked,tracked:tracking.watching.filter(ownUnit).map(a=>a.id),
   selected:picked().map(a=>({id:a.id,k:a.k,x:a.x,y:a.y,point:project(a),order:a.order?.kind})),
   jobs:projects(run.p[0]).map(j=>[j.k,j.site?.x,j.site?.y]),owned:run.p[0].owned,
   controls:targets.map(({x,y,w,h,id})=>({id,x:x+w/2,y:y+h/2,w,h})),
   ready:!loading&&active&&targets.length>0,
 }),
 advance(n){
   for(let i=0;i<n*20;i++)update(.05);
   paint();
 },
 barracks(){const b=run.own(0,'barracks')[0];panTo(b);openBuilding(b);paint()},
 record(n){
   const points=[];
   for(let i=0;i<n*20;i++){update(.05);if(i%10===9){
    const a=picked()[0];const p=project(a);
    points.push({x:p.x,y:p.y,z:cam.z,cx:cam.x,cy:cam.y});
   }}
   paint();return points;
 }
}
`;
async function test() {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await b.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack?.slice(0, 380)));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.route('**/scenes/detail.js*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()) + '\n' + probe });
  });
  const draw = () =>
    page.evaluate(
      () =>
        new Promise((f) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => f()))),
        ),
    );
  const state = () => page.evaluate(() => viewProbe.state());
  const tap = async (x, y) => {
    await page.touchscreen.tap(x, y);
    await draw();
  };
  const step = (n) => page.evaluate((t) => viewProbe.advance(t), n);
  async function press(id, u = 0.5, v = 0.5) {
    const s = await state(),
      t = s.controls.find((t) => t.id === id);
    assert(t, 'Missing ' + id + ': ' + s.controls.map((a) => a.id).join('/'));
    await tap(t.x + (u - 0.5) * t.w, t.y + (v - 0.5) * t.h);
  }
  async function shot(name) {
    if (process.env.SHOTS)
      await page.screenshot({ path: path.join(process.env.SHOTS, name + '.jpg'), scale: 'css', quality: 94 });
  }
  async function drag() {
    await page.mouse.move(108, 255);
    await page.mouse.down();
    await page.mouse.move(276, 330, { steps: 6 });
    await page.mouse.up();
    await draw();
  }
  async function ready() {
    await page.waitForFunction(() => window.viewProbe && viewProbe.state().ready);
    await draw();
  }
  try {
    await page.goto(url);
    await page.locator('#enter').click();
    await ready();
    let s = await state();
    assert(s.locked);
    assert.equal(s.selected.length, 7);
    const initial = s.tracked;
    await press('home');
    assert((await state()).drawer);
    await press('front');
    assert.deepEqual((await state()).tracked, initial);
    await press('more');
    assert.equal((await state()).sheet, 'commands');
    await press('back');
    await press('fullBattle');
    assert(await page.evaluate(() => document.body.classList.contains('turned')));
    await page.locator('#turn').click();
    await draw();
    assert(!(await page.evaluate(() => document.body.classList.contains('turned'))));
    assert.equal((await state()).sheet, 'setup');
    await press('set/size/2');
    await press('start');
    await ready();
    assert.equal((await state()).selected[0].k, 'mcv');
    await press('deploy');
    await press('tactical');
    for (const name of ['power', 'refinery', 'barracks']) await press('buy/' + name);
    await press('sites');
    await press('place');
    await press('cancel');
    const first = (await state()).jobs[0];
    if (!(await state()).drawer) await press('facility');
    await press('autoSites');
    const plans = (await state()).jobs;
    assert.deepEqual(plans[0], first);
    assert.equal(new Set(plans.map((a) => a.slice(1).join(','))).size, 3);
    await shot('auto');
    await press('tactical');
    await step(30);
    assert.equal((await state()).owned.barracks, 1);
    await page.evaluate(() => viewProbe.barracks());
    await press('batch');
    await press('buy/rifle');
    await step(19);
    await press('front');
    s = await state();
    assert(s.locked && s.selected.length >= 3);
    const squad = s.tracked;
    await shot('troops');
    await press('advance');
    assert.equal((await state()).mode, 'march');
    await shot('target');
    await press('overview', 0.54, 0.64);
    s = await state();
    assert.equal(s.sheet, '');
    assert.equal(s.mode, '');
    assert(s.locked);
    assert(s.selected.some((a) => a.order === 'march'));
    await shot('begin');
    const frames = await page.evaluate(() => viewProbe.record(12));
    const travel =
      Math.hypot(frames.at(-1).cx - frames[0].cx, (frames.at(-1).cy - frames[0].cy) / 2) * s.cam.z;
    assert(travel > 420, 'camera travel ' + travel);
    assert(
      frames.every((p) => p.x > 0 && p.x < 390 && p.y > 120 && p.y < 711),
      'escort left viewport',
    );
    await shot('moving');
    await drag();
    s = await state();
    assert.equal(s.locked, false);
    await step(2);
    assert.deepEqual((await state()).cam, s.cam);
    await shot('free');
    await press('camera');
    assert((await state()).locked);
    await press('tactical');
    await press('focusView');
    await press('line');
    const frozen = (await state()).cam;
    await step(2);
    assert.deepEqual((await state()).cam, frozen);
    await press('cancel');
    await press('tactical');
    const beforeZoom = (await state()).cam.z;
    const cdp = await page.context().newCDPSession(page);
    async function pinch(type, span) {
      const touchPoints = span
        ? [
            { x: 195 - span, y: 380, id: 1 },
            { x: 195 + span, y: 380, id: 2 },
          ]
        : [];
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    }
    await pinch('touchStart', 48);
    for (const gap of [53, 58, 64, 69]) await pinch('touchMove', gap);
    await pinch('touchEnd', 0);
    await draw();
    const zoomed = await state();
    assert(zoomed.locked && zoomed.cam.z > beforeZoom * 1.2);
    await cdp.detach();
    await press('home');
    await step(1);
    s = await state();
    assert(s.drawer && !s.locked);
    await press('front');
    s = await state();
    assert.deepEqual(s.tracked, squad);
    assert(s.locked);
    assert(Math.abs(s.cam.z - zoomed.cam.z) < 0.001);
    assert(Math.abs(s.selected[0].point.x - 195) < 150);
    await shot('return');
    assert(!s.controls.some((t) => t.id === 'menu') && s.controls.some((t) => t.id === 'grid'));
    await press('radar', 0.66, 0.38);
    s = await state();
    assert.equal(s.locked, false);
    await step(1);
    assert.deepEqual((await state()).cam, s.cam);
    await press('camera');
    assert((await state()).locked);
    await press('home');
    await press('menu');
    const link = new URL(url);
    link.searchParams.set('play', 'skirmish');
    await page.goto(link.href);
    await ready();
    assert.equal((await state()).sheet, 'setup');
    await press('resume');
    await ready();
    s = await state();
    assert(
      !s.drawer &&
        s.controls.some((t) => t.id === 'facility') &&
        s.controls.some((t) => t.id === 'radar') &&
        !s.controls.some((t) => t.id === 'menu'),
    );
    await press('front');
    assert.deepEqual((await state()).tracked, squad);
    await press('advance');
    await press('push/1');
    s = await state();
    assert(s.locked && !s.mode && !s.sheet && s.selected.some((a) => a.order === 'march'));
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      squad.length,
      'troops,',
      Math.round(travel),
      'px travel,',
      frames.length,
      'samples, mixed siting, drag, radar, pause, pinch, HQ return and save/reload',
    );
  } catch (e) {
    await shot('failed');
    console.log('browser errors', errors.slice(0, 3));
    throw e;
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
