'use strict';
// Instrument a copy of the actual packaged entry in transit. The shipping
// game has neither a debug API nor a second simulation for the preview.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:18961/mini/';
const probe = `
globalThis.probe={
  state:()=>({opt,sw,sh,safeX,vw,vh,paused,loading,mode,sheet,cardPage,tab,targets,commandPause,cam,repeatOrder,alertText,
    time:run?.time,owned:run?.p[0].owned,queue:run?.p[0].queues,price:run?.p[0].money,selected:run&&picked().map(a=>a.k),
    groups,slots:run&&squadUnits(1).length,army:run&&run.a.filter(ownUnit).map(a=>({k:a.k,order:a.order,flight:a.flight})),fail:loadFailure}),
  at:k=>{const a=run.own(0,k)[0],p=project(a);return {x:p.x,y:p.y-cam.z*(D[k].b?17:7)};},
  advance:k=>{for(let i=0;i<(typeof k==='number'?k:D[k].time+1)/STEP&&run.result<0;i++)run.tick();paint();},
  stageTarget:()=>{
    const a=run.own(0,'rifle')[0];
    const b=run.add('rifle',1,a.x+140,a.y);
    panTo(b);lastFog=-1;paint();
    const p=project(b);
    return {x:p.x+31,y:p.y-9*cam.z,id:b.id};
  },
  clearTarget:id=>{run.a=run.a.filter(v=>v.id!==id);lastFog=-1;paint();},
  hide:suspendGame,show:resumeGame,
  focus:k=>{panTo(run.own(0,k)[0]);paint();},
  hit:(k,d)=>{run.hurt(run.own(0,k)[0],d,{source:-1,s:1});paint();},
  touch:(phase,pts)=>{for(const [id,x,y] of pts)touch({identifier:id,clientX:x,clientY:y},phase);paint();},
  change:()=>{wx.getWindowInfo=()=>({windowWidth:812,windowHeight:375,pixelRatio:3,safeArea:{left:44,top:0,bottom:354,right:768}});wx.getMenuButtonBoundingClientRect=()=>({left:674,bottom:38});resize();paint();},
  coverReady:()=>!!cover&&Object.keys(thumbs).length===3,
  strikePreview:()=>waitingStrike && project(waitingStrike.loc),
  packages:()=>[...packages.keys()]
};
`;
async function check(browser, width, height, full) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: true,
    isMobile: true,
    locale: 'zh-CN',
  });
  const errors = [];
  page.setDefaultTimeout(8500);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.stack.slice(0, 500));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 180));
  });
  await page.route('**/game/game.js*', async (r) => {
    const response = await r.fetch(),
      src = await response.text();
    assert(src.trimEnd().endsWith('})();'));
    await r.fulfill({ response, body: src.trimEnd().slice(0, -5) + probe + '})();' });
  });
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-wx-' + width + '-' + name + '.jpg', quality: 95 });
  };
  const state = async () => page.evaluate(() => probe.state());
  const advance = (k) => page.evaluate((k) => probe.advance(k), k);
  const point = ({ x, y, w = 0, h = 0 }) =>
    height > width ? [width - y - h / 2, x + w / 2] : [x + w / 2, y + h / 2];
  const waitPaint = () =>
    page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))));
  // Follow the same paths as a player. Never invoke a command directly.
  const present=async id=>(await state()).targets.some(t=>t.id===id);
  async function press(id,long=false) {
    if(!await present(id) && ['tab0','tab1','tab2','tab3','tab4','tab5','deck','tactical','map','screen','home','sites'].includes(id)) {
      if (await present('productionTabs')) await tapControl('productionTabs');
      else if (await present('quick')) await tapControl('quick');
      if (!await present(id) && await present('page')) await tapControl('page');
    }
    return tapControl(id,long);
  }
  async function tapControl(id, long = false) {
    const s = await state(),
      target = s.targets.find((v) => v.id === id);
    if (!target)
      throw Error(
        'missing ' +
          id +
          ' ' +
          JSON.stringify([s.sheet, s.mode, s.tab, s.alertText, s.fail, s.targets.map((t) => t.id)]),
      );
    const pos = point(target);
    if (long) {
      await page.mouse.move(...pos);
      await page.mouse.down();
      await page.waitForTimeout(480);
      await page.mouse.up();
    } else await page.touchscreen.tap(...pos);
    await waitPaint();
  }
  async function buy(k, long = false) {
    for (let i = 0; i < 6; i++) {
      if ((await state()).targets.some((t) => t.id === 'buy/' + k)) return press('buy/' + k, long);
      await press('cardNext');
    }
    throw Error('missing card ' + k);
  }
  async function prepare(k) {
    if (!await present('cardNext') && !await present('buy/'+k)) await press('tab0');
    await buy(k);
    await advance(k);
    await press('ready');
    await press('place');
    assert((await state()).owned[k], k);
  }
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.probe?.coverReady());
    await waitPaint();
    await shot('lobby');
    await press('country1');
    await press('pick/size');
    await press('size3');
    await press('pick/diff');
    await press('diff0');
    if (full) await press('nextMap');
    await press('tree');
    await press('back');
    await press('start');
    await page.waitForFunction(() => probe.state().sheet === 'error' || probe.state().time >= 0);
    await waitPaint();
    await shot('start');
    const s = await state();
    assert(!s.fail, s.fail);
    assert.deepEqual(await page.evaluate(() => probe.packages()), [
      'scenery',
      'buildings',
      'fleet',
      'map' + (full ? 4 : 3),
      'models',
    ]);
    assert.deepEqual(s.selected, ['mcv']);
    assert.equal(s.opt.country, 1);
    assert.equal(s.opt.size, 3);
    const pos = point(await page.evaluate(() => probe.at('mcv')));
    await page.touchscreen.tap(...pos);
    await waitPaint();
    assert((await state()).owned.hq);
    await buy('power', true);
    assert.equal((await state()).sheet, 'info');
    await press('back');
    await shot('power');
    await press('generator');
    await buy('refinery');
    await buy('barracks');
    await buy('power');
    assert.deepEqual(
      (await state()).queue[0].map((j) => j.k),
      ['power', 'refinery', 'barracks', 'power'],
    );
    await buy('power', true);
    assert.deepEqual(
      (await state()).queue[0].map((j) => j.k),
      ['power', 'refinery', 'barracks'],
    );
    await press('tactical');
    if(!await present('sites'))await press('tab0');
    await press('sites');
    assert.equal((await state()).mode, 'place');
    for (const kind of ['power', 'refinery', 'barracks']) {
      if (kind === 'refinery') await shot('grid');
      await press('place');
      assert((await state()).queue[0].find((j) => j.k === kind).site, kind);
    }
    const planned = await state();
    assert.equal(planned.mode, '');
    assert(!planned.owned.power);
    assert.equal(new Set(planned.queue[0].map((j) => j.site.x + '/' + j.site.y)).size, 3);
    await shot('planned');
    await press('queue');
    await shot('queue');
    await press('site/0');
    await press('nextSite');
    await press('cancel');
    assert.deepEqual((await state()).queue[0], planned.queue[0]);
    await press('tactical');
    await advance(27);
    for (const k of ['power', 'refinery', 'barracks', 'miner']) assert.equal((await state()).owned[k], 1, k);
    assert.equal((await state()).queue[0].length, 0);
    await shot('base');
    await press('tab2');
    await press('batch5');
    await press('buy/rifle');
    assert.equal((await state()).queue[2].length,0);
    await shot('barracks');
    await press('train');
    assert.equal((await state()).queue[2].length, 5);
    await advance(35);
    await press('tab5');
    await press('unit/rifle');
    await press('deck');
    await press('team1', true);
    await shot('deck');
    assert.equal((await state()).slots, 5);
    await press('tactical');
    const time = (await state()).time;
    await press('team1');
    await press('march');
    await press('radar');
    await page.waitForTimeout(175);
    const frozen = await state();
    assert(frozen.commandPause && frozen.time === time);
    assert(frozen.army.some((a) => a.k === 'rifle' && a.order?.kind === 'march'));
    const foe = await page.evaluate(() => probe.stageTarget());
    await press('attack');
    assert.equal((await state()).mode, 'attack');
    await page.touchscreen.tap(...point(foe));
    await waitPaint();
    const locked = await state();
    assert.equal(locked.mode, '');
    assert.equal(locked.army.filter((a) => a.order?.kind === 'attack' && a.order.id === foe.id).length, 5);
    assert(!locked.army.find((a) => a.k === 'miner').order);
    await shot('focus');
    await page.evaluate((id) => probe.clearTarget(id), foe.id);
    const truck = await page.evaluate(() => {
      probe.focus('miner');
      return probe.at('miner');
    });
    await page.touchscreen.tap(...point(truck));
    await waitPaint();
    await press('resumeMine');
    assert.deepEqual((await state()).selected, ['miner']);
    await press('team1');
    await press('tactical');
    await press('home');
    await shot('soldiers');
    await page.evaluate(() => {
      probe.hide();
      probe.show();
    });
    await waitPaint();
    assert((await state()).paused);
    await page.reload();
    await page.waitForFunction(() => window.probe?.coverReady());
    await waitPaint();
    await press('resume');
    await page.waitForFunction(() => probe.state().time >= 0);
    await waitPaint();
    assert.equal((await state()).slots, 5);
    if (full) await airWing();
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'lobby, selection, deployment, plan, train ×5, team, tactical, radar, focus, automatic mining, hide, resume',
      full ? 'and air support' : '',
    );
  } catch (e) {
    await shot('error');
    throw e;
  } finally {
    await page.close();
  }
  async function airWing() {
    const hit = (k, d) => page.evaluate(([k, d]) => probe.hit(k, d), [k, d]);
    const focus = async (k) => {
      const pos = await page.evaluate((k) => {
        probe.focus(k);
        return probe.at(k);
      }, k);
      await page.touchscreen.tap(...point(pos));
      await waitPaint();
    };
    await hit('rifle', 1000);
    await press('tactical');
    await press('deck');
    const before = await state();
    assert.equal(before.slots, 4);
    await press('replenish');
    const queued = await state();
    assert.equal(queued.queue[2].length, 1);
    assert.equal(queued.queue[2][0].squad, 1);
    assert.equal(before.price - queued.price, queued.queue[2][0].cost);
    await press('deck');
    assert(!(await state()).targets.find((t) => t.id === 'replenish'));
    await press('back');
    await press('tactical');
    await advance(10);
    assert.equal((await state()).slots, 5);
    await hit('power', 1);
    await press('danger');
    await press('tab0');
    await prepare('airfield');
    await prepare('lab');
    await focus('airfield');
    await press('hangarBuild');
    await buy('jet');
    await press('train');
    await buy('fighter');
    await press('train');
    await advance(40);
    await press('hangar');
    await shot('hangar');
    const aircraft = (await state()).targets.filter((t) => t.id.startsWith('air'));
    assert.equal(aircraft.length, 2);
    await press(aircraft[0].id);
    await press('bomb');
    await press('map');
    await shot('map');
    await press('overview');
    assert.equal((await state()).mode,'bomb');
    const aim = await page.evaluate(() => probe.strikePreview());
    assert(Math.abs(aim.x - width / 2) < 10 && Math.abs(aim.y - height / 2) < 10);
    await shot('bomb-target');
    await press('strikeConfirm');
    assert((await state()).army.some((t) => t.k === 'jet' && t.flight === 'strike'));
    await focus('airfield');
    await press(aircraft[1].id);
    await press('patrol');
    await press('radar');
    // The flight to the salt pan now starts farther from the map center.
    for (let n = 0; n < 12; n++) {
      await advance(4);
      if ((await state()).army.some((a) => a.k === 'jet' && a.flight === 'ready')) break;
    }
    const air = (await state()).army;
    assert(air.some((t) => t.k === 'jet' && t.flight === 'ready'));
    assert(air.some((t) => t.k === 'fighter' && t.flight === 'patrol'));
    await page.evaluate(()=>probe.focus('fighter'));
    await waitPaint();
    await shot('patrol');
    await press('return');
    await focus('barracks');
    await press('rally');
    await press('radar');
    assert.equal((await state()).mode, '');
    await press('home');
    await press('tactical');
    const start = await state();
    await page.evaluate(() => {
      probe.touch('down', [
        [1, 125, 155],
        [2, 325, 155],
      ]);
      probe.touch('move', [
        [1, 85, 155],
        [2, 365, 155],
      ]);
      probe.touch('up', [
        [1, 85, 155],
        [2, 365, 155],
      ]);
    });
    const pinch = await state();
    assert(pinch.cam.z > start.cam.z);
    assert.deepEqual(start.selected, pinch.selected);
    assert.deepEqual(start.army, pinch.army);
    await press('pause');
    await shot('pause');
    await press('sound');
    await press('mute');
    await press('back');
    await press('leave');
    assert((await state()).targets.some((t) => t.id === 'resume'));
    await press('nextMap');
    await press('start');
    await press('confirmNew');
    await page.waitForFunction(() => probe.state().time >= 0);
    await waitPaint();
    assert.deepEqual((await state()).selected, ['mcv']);
    assert.equal((await state()).opt.map, 2);
    assert.equal((await state()).slots, 0);
    await page.evaluate(() => probe.change());
    await waitPaint();
    await shot('insets');
    const safe = await state();
    const pause = safe.targets.find((t) => t.id === 'pause');
    assert(pause.x + pause.w <= 674);
    assert(safe.targets.every((t) => t.x >= 44 && t.x + t.w <= 769 && t.y + t.h <= 355));
  }
}
(async () => {
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    for (const [w, h, f] of [
      [844, 390, true],
      [320, 568, false],
      [390, 844, false],
    ])
      await check(b, w, h, f);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
