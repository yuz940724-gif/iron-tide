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
    const unit = await page.evaluate(() => innerWidth / testApp.width);
    assert((box.x + box.w) * unit <= width - 65 && (box.y + box.h) * unit <= height - 132);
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
    const press = async (id) => {
      // Locate the control using the display's true drawing matrix rather
      // than copying the game's inverse input formula.
      const t = await page.evaluate((id) => {
        const t = checkLayout().find((t) => t.id === id);
        if (!t) return;
        const c = testApp.canvas,
          m = testApp.g.getTransform();
        const p = m.transformPoint({ x: t.x + t.w / 2, y: t.y + t.h / 2 });
        return { x: (p.x * innerWidth) / c.width, y: (p.y * innerHeight) / c.height };
      }, id);
      assert(t, 'SDK control missing ' + id);
      await page.touchscreen.tap(t.x, t.y);
    };
    await press('focusView');
    await page.waitForFunction(
      () =>
        checkLayout().some((t) => t.id === 'focusView') &&
        checkLayout().some((t) => t.id === 'radar') &&
        !checkLayout().some((t) => t.id === 'menu'),
    );
    await shot('focus');
    const checkTargets = async (required) => {
      const { targets, box } = await page.evaluate(() => ({ targets: checkLayout(), box: testApp.box }));
      for (const key of required) assert(targets.some((t) => t.id === key), key);
      for (const t of targets) {
        assert(
          t.w >= 44 &&
            t.h >= 44 &&
            t.x >= box.x &&
            t.y >= box.y &&
            t.x + t.w <= box.x + box.w + 0.01 &&
            t.y + t.h <= box.y + box.h + 0.01,
          JSON.stringify({ t, box }),
        );
        for (const o of targets)
          if (t !== o)
            assert(
              t.x + t.w <= o.x + 0.01 ||
                o.x + o.w <= t.x + 0.01 ||
                t.y + t.h <= o.y + 0.01 ||
                o.y + o.h <= t.y + 0.01,
              JSON.stringify({ t, o, box }),
            );
      }
      return { targets, box };
    };
    const checkFocus = () => checkTargets(['grid', 'radar', 'tactical', 'focusView']);
    await checkFocus();
    await page.evaluate(() => {
      resetLayout(null);
      testScene('');
    });
    await checkFocus();
    await page.evaluate(() => {
      testApp.host.refreshSafeArea();
      testScene('');
    });
    await press('grid');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'back'));
    await press('back');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'focusView'));
    await press('focusView');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'fullBattle'));
    await press('fullBattle');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'start'));
    assert(
      await page.evaluate(
        () =>
          !testApp.preview &&
          !testApp.wide &&
          !document.body.classList.contains('turned') &&
          document.querySelector('#turn').hidden,
      ),
    );
    await press('back');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'fullBattle'));
    await page.evaluate(() => {
      testApp.canvasTrial = true;
    });
    await press('fullBattle');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'flipBattle'));
    const rotated = await page.evaluate(() => ({
      turned: testApp.turned,
      wide: testApp.wide,
      upright: testApp.canvas.height > testApp.canvas.width,
      box: testApp.box,
      host: document.body.classList.contains('turned'),
    }));
    assert(rotated.turned && rotated.wide && rotated.upright && !rotated.host);
    const z = rotated.box;
    assert(
      z.x * unit >= 72 &&
        (z.x + z.w) * unit <= height - 28 &&
        z.y * unit >= 44 &&
        (z.y + z.h) * unit <= width - 16,
    );
    await shot('rotated');
    for (const n of ['menu', 'commands', 'setup', 'map', 'teams', 'tech', 'setup']) {
      const controls = await page.evaluate((n) => {
        testScene(n);
        return checkLayout();
      }, n);
      for (const t of controls) {
        assert(
          t.x >= z.x - 0.01 &&
            t.y >= z.y - 0.01 &&
            t.x + t.w <= z.x + z.w + 0.01 &&
            t.y + t.h <= z.y + z.h + 0.01,
          JSON.stringify({ n, t, z }),
        );
        assert(t.w >= 43.99 && t.h >= 43.99, JSON.stringify({ n, t, z }));
      }
    }
    await page.evaluate(() =>
      resetLayout({
        safeArea: { left: 16, right: innerWidth, top: 72, bottom: innerHeight - 28 },
        avoidAreas: [{ x: innerWidth * 0.72, y: 0, width: innerWidth * 0.28, height: innerHeight }],
      }),
    );
    await page.waitForFunction(() => !testApp.turned && !testApp.wide);
    await page.evaluate(() => resetLayout(null));
    assert(await page.evaluate(() => !testApp.turned && !testApp.wide));
    await page.evaluate(() => testApp.host.refreshSafeArea());
    await page.waitForFunction(() => testApp.turned && checkLayout().some((t) => t.id === 'flipBattle'));
    await press('back');
    await page.waitForFunction(() => !testApp.turned && checkLayout().some((t) => t.id === 'fullBattle'));
    await page.evaluate(() => {
      testApp.canvasTrial = false;
    });
    for (const missing of [false, true]) {
      if (missing) await page.evaluate(() => resetLayout(null));
      box = await page.evaluate(() => testApp.box);
      assert((box.x + box.w) * unit <= width - 44);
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
          assert(Math.min(t.w, t.h) * unit + 0.001 >= (width * 88) / 720);
        }
      }
    }
    // Test the drawer against the smaller mock host rectangle, including
    // its gesture margins. Measure the first row rather than a title label.
    await page.evaluate(() => {
      testApp.canvasTrial = true;
      testApp.host.refreshSafeArea();
      testScene('');
    });
    await press('fullBattle');
    await page.waitForFunction(() => testApp.turned && checkLayout().some((t) => t.id === 'start'));
    await press('start');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'deploy'));
    await press('deploy');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'buy/power'));
    const required = ['buy/power', 'buy/refinery', 'buy/barracks', 'buy/factory', 'close', 'cycle', 'cards'];
    const layout = await checkTargets(required);
    const cards = layout.targets.filter((t) => t.id.startsWith('buy/'));
    const left = Math.min(...cards.map((t) => t.x));
    const right = Math.max(...cards.map((t) => t.x + t.w));
    assert((right - left) / layout.box.w <= (width === 320 ? 0.26 : 0.27));
    assert(cards.every((t) => t.w >= 55 && t.h >= 52));
    await press('buy/power');
    await page.waitForFunction(() => checkLayout().some((t) => t.id === 'autoSites'));
    await checkTargets([...required, 'sites', 'autoSites']);
    await shot('drawer');
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'DPR',
      dpr,
      'safe/avoid areas, physical pointer, hide and resume, SDK portrait and rotated controls, focus and drawer bounds',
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
    await run(b, 430, 932, 3);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
