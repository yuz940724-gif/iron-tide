'use strict';
// Vary the browser host's safe area. Also deliver physical canvas coordinates
// without clientX/Y, as provided by the station adapter. No SDK emulation ships.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:18644/douyin/';
const path = require('node:path');
async function run(browser, width, height, dpr) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: dpr,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/host.js', async (r) => {
    const res = await r.fetch();
    let src = await res.text();
    src = src.replace(
      'function snapshot()',
      `
    window.resetLayout=next=>layout(next);
    window.showPage=visible=>life({type:visible?'show':'hide',visible,scene});
    function snapshot(){
      const w=innerWidth,h=innerHeight;
      return {safeArea:{left:16,right:w-4,top:72,bottom:h-28},avoidAreas:scene==='feed'?
       [{left:w-65,top:100,width:65,height:h-130},{left:0,top:h-132,width:w,height:132}]:[]};
    }
    function webSnapshot()`,
    );
    await r.fulfill({ response: res, body: src });
  });
  for (const [file, extra] of [
    ['main.js', 'globalThis.testApp=app;globalThis.isReady=()=>current?.playable()'],
    [
      'scenes/detail.js',
      'globalThis.checkLayout=()=>targets.map(({id,x,y,w,h})=>({id,x,y,w,h}));globalThis.testScene=name=>{panel(name);paint()}',
    ],
  ]) {
    await page.route('**/' + file, async (r) => {
      const res = await r.fetch();
      let text = await res.text();
      if (file === 'main.js') text = text.replace(/preview:\s*!!dy.assetRoot/, 'preview:false');
      await r.fulfill({ response: res, body: text + '\n' + extra });
    });
  }
  const shot = async (name) => {
    if (process.env.SHOTS)
      await page.screenshot({
        path: path.join(process.env.SHOTS, width + '-' + name + '.jpg'),
        quality: 93,
        scale: 'css',
      });
  };
  const wait = () => page.waitForFunction(() => window.isReady?.());
  try {
    await page.goto(url);
    await wait();
    await shot('feed');
    let box = await page.evaluate(() => testApp.box);
    assert(box.x + box.w <= width - 65 && box.y + box.h <= height - 132);
    await page.evaluate(({ x, y, w, h }) => {
      const c = testApp.canvas;
      for (const type of ['pointerdown', 'pointerup']) {
        const event = new Event(type);
        Object.assign(event, {
          canvasX: ((x + w * 0.5) * c.width) / testApp.width,
          canvasY: ((y + h - 32) * c.height) / testApp.height,
          pointerId: 47,
        });
        c.dispatchEvent(event);
      }
    }, box);
    assert.equal(await page.evaluate(() => testApp.defense.choice), 1);
    await page.evaluate(() => showPage(false));
    const time = await page.evaluate(() => testApp.defense.match.time);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => testApp.defense.match.time), time);
    await page.evaluate(() => showPage(true));
    await page.locator('#enter').click();
    await wait();
    await shot('field');
    for (const missing of [false, true]) {
      if (missing) await page.evaluate(() => resetLayout(null));
      box = await page.evaluate(() => testApp.box);
      assert(box.x + box.w <= width - 44);
      for (const name of ['', 'commands', 'menu', 'setup', 'teams', 'tech', 'map']) {
        const controls = await page.evaluate((n) => {
          testScene(n);
          return checkLayout();
        }, name);
        if (name === 'setup') await shot(missing ? 'tiny' : 'setup');
        assert(controls.length > 0);
        for (const t of controls) {
          assert(
            t.x >= box.x - 0.01 &&
              t.y >= box.y - 0.01 &&
              t.x + t.w <= box.x + box.w + 0.01 &&
              t.y + t.h <= box.y + box.h + 0.01,
            JSON.stringify({ name, t, box }),
          );
          assert(t.w >= 44 && t.h >= 44, JSON.stringify({ name, t, box }));
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'DPR',
      dpr,
      'safe/avoid areas, physical pointer, hide and resume, control bounds',
    );
  } finally {
    await page.close();
  }
}
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await run(b, 320, 568, 1);
    await run(b, 390, 844, 2);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
