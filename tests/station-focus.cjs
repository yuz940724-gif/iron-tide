'use strict';
// Drive the web shell, the inner canvas in a fixed portrait shell, or the
// SDK coordinate path. All gestures start from visible viewport coordinates.
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict'),
  path = require('node:path');
const url = new URL(process.argv[2] || 'http://127.0.0.1:18684/douyin/');
url.searchParams.set('scene', 'detail');
const sdk = process.env.STATION_TURN_SDK === '1';
const canvasTrial = sdk || url.searchParams.get('view') === 'canvas';
const probe = `
globalThis.focusProbe={
  state(){
    if(!active||!run||loading)return {};
    const rect=display.getBoundingClientRect(), turned=app.turned||document.body.classList.contains('turned');
    const xy=({x,y})=>turned?
      {x:rect.right-y*rect.width/sh,y:rect.top+x*rect.height/sw}:
      {x:rect.left+x*rect.width/sw,y:rect.top+y*rect.height/sh};
    const field=point=>xy(project(point));
    const visiblePoint=k=>{
      for(const a of run.own(0,k)){
        const v=project(a);
        v.y-=(D[k].b?14:9)*cam.z;
        if(!inside(app.box,v)||targets.some(t=>inside(t,v))||hitTest(v.x,v.y)!==a)continue;
        return {...xy(v),id:a.id};
      }
    };
    const selection=picked();
    const selected=selection[0];
    const p=run.p[0],q=projects(p);
    const draftSite=run.suggest(0,'power',null,{k:'power'},true);
    const v=draftSite&&project(draftSite);
    const controls=Object.fromEntries(targets.map(t=>[t.id,{...xy({x:t.x+t.w*.5,y:t.y+t.h*.5}),w:t.w,h:t.h}]));
    return {turned,wide:app.wide,sheet,cmd:commandPause,ready:!!targets.length,focus:inFocus(),mode,
      drawer,message:nowMs()<toastUntil?screenMessage:'',job:q.map(({k,site})=>({k,site})),controls,cam:{...cam},time:run.time,
      selected:selection.map(a=>a.id),orders:selection.map(a=>a.order?.kind),road:xy({x:sw*.6,y:sh*.55}),
      hq:visiblePoint('hq'),rifle:visiblePoint('rifle'),barracks:visiblePoint('barracks'),
      readySite:!!readyProject(p),repeat:repeatOrder,point:selected&&field(selected),site:v&&xy({x:v.x,y:v.y+30}),expected:draftSite,
      cash:p.money,locked:tracking.locked,own:p.owned,box:app.box,tray:trayBox};
  },
  readout(){
    const p=run.p[0],original=ui.fillText,labels=[];
    ui.fillText=function(s,...args){ labels.push(String(s));original.call(this,s,...args) };
    try{paint()}finally{ui.fillText=original}
    return {labels,money:String(fmt(p.money)),load:p.use+'/'+p.out};
  },
  step(t){for(let i=0;i<t*20;i++)run.tick(.05);paint()}
}
`;
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    if (sdk) {
      // Supply canvas pixels exactly as in a device test build. No CSS
      // transform or preview-only client coordinate path is available.
      await page.route('**/view-options.js', (r) =>
        r.fulfill({ contentType: 'text/javascript', body: 'export const testCanvasRotation=true;' }),
      );
      await page.route('**/main.js', async (r) => {
        const res = await r.fetch();
        const text = (await res.text()).replace(/preview:\s*!!dy.assetRoot/, 'preview:false');
        await r.fulfill({ response: res, body: text });
      });
      await page.addInitScript(() => {
        window.usedCanvasEvents = 0;
        for (const name of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'])
          window.addEventListener(
            name,
            (e) => {
              if (e.target.tagName !== 'CANVAS') return;
              const c = e.target,
                r = c.getBoundingClientRect();
              Object.defineProperties(e, {
                canvasX: { value: ((e.clientX - r.left) * c.width) / r.width },
                canvasY: { value: ((e.clientY - r.top) * c.height) / r.height },
                clientX: { value: NaN },
                clientY: { value: NaN },
              });
              window.usedCanvasEvents++;
            },
            true,
          );
      });
    }
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await page.route('**/scenes/detail.js*', async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()) + '\n' + probe });
    });
    const state = () => page.evaluate(() => focusProbe.state());
    const draw = () =>
      page.evaluate(
        () =>
          new Promise((f) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => f()))),
          ),
      );
    const shot = async (name) => {
      if (process.env.SHOTS)
        await page.screenshot({
          path: path.join(process.env.SHOTS, name + '.jpg'),
          quality: 96,
          scale: 'css',
        });
    };
    const tap = async (pos) => {
      assert(pos);
      await page.touchscreen.tap(pos.x, pos.y);
      await draw();
    };
    async function press(id, n = 1) {
      const s = await state(),
        p = s.controls[id];
      assert(p, id + ' missing in ' + JSON.stringify(Object.keys(s.controls)));
      assert(p.w >= 43.99 && p.h >= 43.99, id + ' touch target too small');
      for (let i = 0; i < n; i++) await page.touchscreen.tap(p.x, p.y);
      await draw();
    }
    const step = (t) => page.evaluate((t) => focusProbe.step(t), t);
    await page.goto(url.href, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.focusProbe?.state().ready);
    let s = await state();
    assert(!s.turned && !s.wide);
    const original = s.selected;
    const shell = () =>
      page.evaluate(() => {
        const c = document.querySelector('canvas'),
          b = document.querySelector('#back').getBoundingClientRect();
        return [
          innerWidth,
          innerHeight,
          c.width,
          c.height,
          b.left,
          b.top,
          b.width,
          b.height,
          getComputedStyle(document.body).transform,
          getComputedStyle(c).transform,
        ];
      });
    const upright = await shell();
    await shot('entry');
    await press('focusView');
    s = await state();
    assert(s.focus && s.cmd);
    assert.deepEqual(s.selected, original);
    assert.deepEqual(Object.keys(s.controls).sort(), [
      'camera',
      'focusView',
      'grid',
      'line',
      'radar',
      'tactical',
    ]);
    await shot('entry-focus');
    await press('line');
    assert.equal((await state()).mode, 'line');
    await press('cancel');
    assert((await state()).focus);
    await press('focusView');
    assert.deepEqual((await state()).selected, original);
    await press('fullBattle');
    s = await state();
    assert(s.turned && s.wide && s.sheet === 'setup');
    if (canvasTrial) {
      assert.deepEqual(await shell(), upright);
      assert(await page.locator('#turn').isHidden());
      await shot('turn-setup');
      await press('flipBattle');
      assert(!(await state()).turned);
      await press('flipBattle');
      assert((await state()).turned);
    }
    await press('back');
    s = await state();
    assert(!s.turned && !s.wide);
    assert.deepEqual(s.selected, original);
    await press('fullBattle');
    await press('set/size/2');
    await press('start');
    await page.waitForFunction(() => focusProbe.state().own?.mcv);
    await draw();
    await press('tactical');
    s = await state();
    assert(s.cmd && s.turned && s.focus && !s.drawer);
    assert.deepEqual(Object.keys(s.controls).sort(), [
      'camera',
      'deploy',
      'focusView',
      'grid',
      'radar',
      'tactical',
    ]);
    if (canvasTrial) await shot('turn-mcv');
    await tap(s.point);
    s = await state();
    assert(s.drawer && s.own.hq && s.controls['buy/power'] && !s.focus);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    if (canvasTrial) {
      await page.setViewportSize({ width: 320, height: 568 });
      await draw();
      s = await state();
      assert(s.wide && s.turned && s.tray.w / s.box.w <= 0.26);
      const cards = ['buy/power', 'buy/refinery', 'buy/barracks', 'buy/factory'];
      for (const id of cards) {
        const c = s.controls[id];
        assert(c.w >= 55 && c.h >= 52, id + ' too small');
      }
      const a = s.controls['buy/power'], b = s.controls['buy/refinery'];
      assert(b.y - a.y - a.w >= 5);
      await shot('compact-initial');
      await press('cards');
      assert((await state()).controls['buy/radar']);
      await press('cards');
      await press('cycle');
      assert((await state()).controls['buy/turret']);
      await press('close');
      await tap((await state()).hq);
      assert((await state()).controls['buy/power']);
      // With the host upright, the divider between columns runs along
      // the physical X axis. Tap in it, then lift just inside it.
      const gap = { x: a.x, y: (a.y + b.y) / 2 };
      await tap(gap);
      const empty = await state();
      assert(empty.drawer && !empty.job.length);
      await touch('touchStart', [{ x: a.x, y: a.y + a.w / 2 - 2 }]);
      await touch('touchMove', [gap]);
      await touch('touchEnd');
      await draw();
      const queued = await state();
      assert(queued.job.length === 1 && queued.job[0].k === 'power' && !queued.job[0].site);
      assert(queued.controls.autoSites && queued.controls.sites);
      for (const id of [...cards, 'cycle', 'cards']) assert.deepEqual(queued.controls[id], s.controls[id]);
      await shot('compact-queue');
      await touch('touchStart', [{ x: a.x, y: a.y }]);
      await page.waitForTimeout(520);
      await touch('touchEnd');
      await draw();
      const cancelled = await state();
      assert.equal(cancelled.job.length, 0);
      assert.equal(cancelled.cash, s.cash);
    }
    const start = s.controls['buy/power'],
      end = s.site;
    await touch('touchStart', [{ x: start.x, y: start.y }]);
    for (let i = 1; i <= 6; i++)
      await touch('touchMove', [
        { x: start.x + ((end.x - start.x) * i) / 6, y: start.y + ((end.y - start.y) * i) / 6 },
      ]);
    await touch('touchEnd');
    await draw();
    assert.deepEqual((await state()).job[0].site, s.expected);
    await press('buy/refinery', 2);
    await press('buy/barracks', 2);
    s = await state();
    assert(s.job.length === 3 && s.job.every((j) => j.site));
    assert.equal(s.cash, 7750);
    if (canvasTrial) {
      await shot('compact-drag-and-double-tap');
      await page.setViewportSize({ width: 390, height: 844 });
      await draw();
      assert.deepEqual((await state()).job, s.job);
      await shot('turn-build');
      console.log('PASS quarter-width drawer, paging, defense, gaps, hold, drag and double-tap at 568x320');
    }
    const flip = async () => {
      if (canvasTrial) {
        if ((await state()).sheet !== 'menu') await press('menu');
        await press('flipBattle');
      } else await page.locator('#turn').click();
      await draw();
    };
    if (!sdk) {
      await page.setViewportSize({ width: 844, height: 390 });
      await draw();
      const r = await state();
      assert(!r.turned && r.wide);
      assert.deepEqual(s.job, r.job);
      await page.setViewportSize({ width: 390, height: 844 });
      await draw();
      assert((await state()).turned);
    }
    await flip();
    let r = await state();
    assert(!r.turned && !r.wide);
    assert.deepEqual(s.job, r.job);
    await flip();
    assert((await state()).turned);
    if (canvasTrial) {
      await press('back');
      assert.deepEqual(await shell(), upright);
      assert.deepEqual(s.job, (await state()).job);
    }
    console.log(
      'PASS portrait entry, auto landscape, rotated drag & double tap, manual rotation, safe return',
    );
    await step(26);
    await press('close');
    assert((await state()).focus);
    await press('facility');
    assert((await state()).drawer);
    await press('close');
    assert((await state()).focus);
    const barracks = (await state()).barracks;
    assert(barracks, 'barracks not visible');
    await tap(barracks);
    assert((await state()).controls['buy/rifle']);
    await press('batch');
    await press('buy/rifle');
    await step(20);
    assert((await state()).drawer, 'training should not dismiss production');
    await press('front');
    s = await state();
    assert(s.focus && s.selected.length >= 4 && s.locked && s.controls.home && !s.drawer);
    assert.equal(s.repeat, 1);
    await shot('focused-army');
    const funds = await page.evaluate(() => focusProbe.readout());
    assert(funds.labels.includes(funds.money) && funds.labels.includes(funds.load), JSON.stringify(funds));
    assert.equal(funds.load, '65/185');
    await press('grid');
    assert.equal((await state()).sheet, 'grid');
    await press('back');
    const map = s.controls.radar;
    assert(map.w >= 44 && map.w <= 62 && map.h === 44);
    await touch('touchStart', [{ x: map.x, y: map.y }]);
    await page.waitForTimeout(540);
    await touch('touchEnd');
    await draw();
    assert.equal((await state()).sheet, 'map');
    await press('back');
    r = await state();
    assert(r.focus && r.locked);
    assert.deepEqual(r.selected, s.selected);
    assert.deepEqual(r.cam, s.cam);
    await press('radar');
    r = await state();
    assert(r.focus && !r.locked && Math.abs(r.cam.x - s.cam.x) > 200);
    assert.deepEqual(r.orders, s.orders);
    await press('camera');
    assert((await state()).locked);
    // Drag a short distance and hold. Releasing must not open the full map.
    await touch('touchStart', [{ x: map.x, y: map.y }]);
    await touch('touchMove', [{ x: map.x, y: map.y + 9 }]);
    await page.waitForTimeout(505);
    await touch('touchEnd');
    await draw();
    r = await state();
    assert(r.focus && !r.locked && r.sheet === '');
    await press('camera');
    console.log('PASS focused money, live power, grid, hold map, tap, drag and refollow');
    await press('advance');
    assert.equal((await state()).sheet, 'map');
    await press('overview');
    r = await state();
    assert(r.focus && r.orders.includes('march'));
    assert.deepEqual(s.selected, r.selected);
    await press('tactical');
    await page.waitForTimeout(420);
    await press('tactical');
    assert((await state()).time > r.time);
    await press('camera');
    assert(!(await state()).locked);
    await press('camera');
    assert((await state()).locked);
    // The selection rectangle is drawn on the phone as held in portrait.
    await press('focusView');
    await press('more');
    await press('box');
    assert.equal((await state()).mode, 'box');
    await touch('touchStart', [{ x: 270, y: 112 }]);
    for (let i = 1; i <= 8; i++)
      await touch('touchMove', [{ x: 270 - (192 * i) / 8, y: 112 + (470 * i) / 8 }]);
    await touch('touchEnd');
    await draw();
    const boxed = await state();
    assert.equal(boxed.mode, '');
    assert(boxed.selected.length >= 4);
    assert.deepEqual(boxed.selected, s.selected);
    await press('focusView');
    assert((await state()).focus);
    const z = (await state()).cam.z;
    const fingers = (d) => [
      { x: 188, y: 390 - d, id: 1 },
      { x: 188, y: 390 + d, id: 2 },
    ];
    await touch('touchStart', fingers(27));
    for (const d of [38, 44, 54, 62]) await touch('touchMove', fingers(d));
    await touch('touchEnd');
    await draw();
    assert((await state()).cam.z > z * 1.4);
    await cdp.detach();
    await press('focusView');
    r = await state();
    assert(!r.focus && r.controls.radar && r.controls.more);
    assert.deepEqual(r.selected, s.selected);
    // Use the real battlefield hit boxes. Tapping a soldier with construction
    // open must take us straight back into focus even from a manual expansion.
    await press('home');
    r = await state();
    assert(r.drawer && r.controls['buy/power']);
    await press('buy/power');
    r = await state();
    assert(r.drawer && r.job.length === 1 && !r.job[0].site);
    await shot('manage-base');
    assert(r.rifle, 'No infantry accessible at base');
    await tap(r.rifle);
    let returned = await state();
    assert.deepEqual(returned.selected, [r.rifle.id]);
    assert(returned.focus && !returned.drawer && returned.locked && !returned.controls['buy/power']);
    assert.deepEqual(returned.job, r.job);
    assert.equal(returned.message, '');
    assert.equal(returned.cash, r.cash);
    await shot('selected-rifle');
    await press('home');
    await press('close');
    await step(8);
    r = await state();
    assert(r.focus && r.readySite && r.hq);
    await tap(r.hq);
    r = await state();
    assert(r.drawer && r.readySite && r.mode === '' && r.controls['buy/power'] && r.controls.autoSites);
    await press('front');
    returned = await state();
    assert(returned.focus && returned.readySite && !returned.drawer && returned.selected.length === 1);
    assert.equal(returned.orders[0], 'march');
    console.log('PASS direct base and infantry taps, auto focus, ready queue, front recall and orders');
    await press('focusView');
    await press('menu');
    await press('returnDefense');
    await page.waitForFunction(() => focusProbe.state().ready && !focusProbe.state().wide);
    if (canvasTrial) assert.deepEqual(await shell(), upright);
    if (sdk) assert((await page.evaluate(() => window.usedCanvasEvents)) > 60);
    else await page.setViewportSize({ width: 844, height: 390 });
    await draw();
    await press('tactical');
    await page.waitForTimeout(1250);
    await press('tactical');
    await draw();
    await shot('battle-normal');
    await press('focusView');
    await shot('battle-focus');
    assert((await state()).focus);
    assert.deepEqual(errors, []);
    console.log(
      'PASS focus drawer, move orders, field follow, pause, rotated pinch, box selection & defense restored',
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
