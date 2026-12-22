'use strict';
// Only this local test response exposes battle internals. Actual gestures
// are Chromium touch events delivered through the same canvas as on a phone.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict'),
  path = require('node:path');
const probe = `
globalThis.v3={
  state(){
    if(!run||loading||!active)return {};
    const p=run.p[0],a=picked()[0];
    const tile=modelTiles.get(a);
    const center=a&&project(a);
    if(center)center.y-=(flightHeight(a)+(D[a.k].inf?13:9))*cam.z;
    const hit=center&&hitTest(center.x,center.y);
    return {sheet,mode,drawer,box:app.box,wide:app.wide,targets,cmd:commandPause,
      m:p.money,out:p.out,use:p.use,owned:p.owned,selected:a?.k,hit:hit?.k,center,
      draft:draft && {error:draft.error,k:draft.k},cam:{...cam},density:tile?.px,
      job:projects(p).map(({k,site,left})=>({k,site,left})),ready:targets.length>0};
  },
  home(){return project(base())},
  site(k){
    const job=unplaced(k)||{k}, v=run.suggest(0,k,null,job,true);
    return v&&{...project(v),world:v};
  },
  step(t) {for(let i=0;i<Math.round(t*20);i++)run.tick(.05);paint()},
  blackout(){for(const a of run.own(0,'power'))a.hp=0;run.refresh();paint()},
  raid(){
    const p=run.p[0], plants=run.own(0,'power');
    const hp=plants.map(a=>a.hp);
    for(const a of plants)a.hp=0;
    run.refresh();noteDanger(base());paint();
    this.recover=()=>{plants.forEach((a,i)=>{a.hp=hp[i]});run.refresh();paint()};
    return {use:p.use,out:p.out};
  },
  screen(name){panel(name);paint()},
  fixture(){
    const b=base();
    const addBuilding=k=>{const pos=run.suggest(0,k);run.add(k,0,pos.x,pos.y);run.refresh()};
    for(const k of ['power','factory','airfield'])addBuilding(k);
    const airport=run.own(0,'airfield')[0];
    const f=run.spawn(0,'fighter',airport);
    const t=run.add('tank',0,b.x+65,b.y-550);
    const r=run.add('rifle',0,b.x-42,b.y-495);
    t.dir=.63;r.dir=2.2;
    for(const [k,dx,dy] of [['heavy',142,-420],['rocket',-46,-405],['rifle',-85,-380],['repairvan',50,-388],['flakcar',-155,-445]])run.add(k,0,b.x+dx,b.y+dy);
    run.refresh();
    run.command([f],{x:b.x+1620,y:b.y-1120},'patrol');
    for(let i=0;i<60;i++)run.tick(.05);
    commandPause=true;
    cam.z=1.12;
    choose(run.a.filter(a=>ownUnit(a)&&isArmy(a)&&!D[a.k].air));
    returnToAction();toastUntil=0;paint();
  },
  focus(k){
    cam.z=1.12;choose(run.own(0,k).slice(0,1));returnToAction();toastUntil=0;paint();
  },
  track(t){
    let positions=[];
    const a=picked()[0],c=stationCenter();
    for(let i=0;i<t*20;i++){
      update(.05);const p=project(a);
      positions.push([Math.round(p.x-c.x),Math.round(p.y-(flightHeight(a)+10)*cam.z-c.y)]);
    }paint();return positions;
  }
};
`;
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await b.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack.slice(0, 255)));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url());
  });
  await page.route('**/scenes/detail.js*', async (r) => {
    const response = await r.fetch();
    await r.fulfill({ response, body: (await response.text()) + '\n' + probe });
  });
  const state = () => page.evaluate(() => v3.state());
  const draw = () =>
    page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        ),
    );
  const control = async (id) => {
    const s = await state();
    const t = s.targets.find((t) => t.id === id);
    assert(t, 'Missing ' + id + ' on ' + s.sheet + ' ' + s.targets.map((t) => t.id).join(','));
    return { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  };
  async function press(id, n = 1) {
    const { x, y } = await control(id);
    for (let i = 0; i < n; i++) await page.touchscreen.tap(x, y);
    await draw();
  }
  const shot = async (name, scale = 'css') => {
    if (process.env.SHOTS)
      await page.screenshot({ scale, quality: 96, path: path.join(process.env.SHOTS, name + '.jpg') });
  };
  const rotate = async (width, height) => {
    await page.setViewportSize({ width, height });
    await draw();
    assert.equal((await state()).wide, width > height);
  };
  const verify = (s, name) => {
    const b = s.box;
    for (const t of s.targets) {
      assert(
        t.w >= 43.99 &&
          t.h >= 43.99 &&
          t.x >= b.x - 0.1 &&
          t.y >= b.y - 0.1 &&
          t.x + t.w <= b.x + b.w + 0.1 &&
          t.y + t.h <= b.y + b.h + 0.1,
        JSON.stringify({ name, b, t }),
      );
      for (const o of s.targets) {
        if (t === o || t.id === 'surface' || o.id === 'surface') continue;
        assert(
          !(t.x < o.x + o.w - 0.1 && o.x < t.x + t.w - 0.1 && t.y < o.y + o.h - 0.1 && o.y < t.y + t.h - 0.1),
          JSON.stringify({ name, t, o }),
        );
      }
    }
  };
  const step = (t) => page.evaluate((t) => v3.step(t), t);
  try {
    const url = new URL(process.argv[2] || 'http://127.0.0.1:18674/douyin/');
    url.searchParams.set('play', 'skirmish');
    await page.goto(url.href);
    await page.waitForFunction(() => window.v3?.state().ready);
    await rotate(844, 390);
    await shot('setup-wide');
    verify(await state(), 'setup');
    await press('set/size/2');
    await press('start');
    await page.waitForFunction(() => v3.state().selected === 'mcv');
    await draw();
    await rotate(390, 844);
    const mcv = (await state()).center;
    await page.touchscreen.tap(mcv.x, mcv.y);
    await draw();
    assert((await state()).drawer);
    await press('tactical');
    await draw();
    assert.equal((await state()).out, 0);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, touchPoints = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    async function drag(k, valid, abort, screen) {
      const s = await state(),
        p = await control('buy/' + k);
      const site = await page.evaluate(([k, valid]) => (valid ? v3.site(k) : v3.home()), [k, valid]);
      const x = site.x,
        y = site.y + (s.wide ? 30 : 46);
      await touch('touchStart', [p]);
      for (let i = 1; i <= 6; i++)
        await touch('touchMove', [{ x: p.x + ((x - p.x) * i) / 6, y: p.y + ((y - p.y) * i) / 6 }]);
      await draw();
      const d = (await state()).draft;
      if (screen) await shot(screen, s.wide ? 'device' : 'css');
      assert(d);
      assert.equal(!d.error, valid, JSON.stringify({ d, site }));
      await touch(abort ? 'touchCancel' : 'touchEnd');
      await draw();
      assert.equal((await state()).draft, null);
      return site.world;
    }
    await drag('power', false, false, 'invalid');
    assert.equal((await state()).m, 10000);
    await drag('power', true, true);
    assert.equal((await state()).m, 10000);
    const gen = await drag('power', true, false, 'drop');
    let s = await state();
    assert.equal(s.job.length, 1);
    assert.equal(s.m, 9500);
    assert.deepEqual(s.job[0].site, gen);
    await press('buy/refinery', 2);
    s = await state();
    assert.equal(s.m, 8300);
    assert.equal(s.job.length, 2);
    assert(s.job[1].site);
    await rotate(844, 390);
    assert.deepEqual((await state()).job, s.job);
    await drag('barracks', true, false, 'drag-wide');
    s = await state();
    assert.equal(s.job.length, 3);
    assert.equal(s.m, 7750);
    assert(s.job.every((j) => j.site));
    await step(20);
    s = await state();
    assert.equal(s.out, 185);
    assert.equal(s.use, 55);
    await shot('build-wide', 'device');
    await press('grid');
    await shot('power-wide');
    await press('back');
    await step(6);
    assert.equal((await state()).use, 65);
    await page.evaluate(() => v3.blackout());
    assert.equal((await state()).out, 0);
    await press('grid');
    await shot('outage');
    await press('fastPower');
    await step(7);
    assert.equal((await state()).out, 185);
    console.log(
      'PASS invalid, aborted, valid drag, single charge double-tap, power recovery, rotation preserves reservations',
    );
    await rotate(568, 245);
    verify(await state(), 'short-browser');
    const ratio = await page.evaluate(
      () =>
        document.querySelector('canvas').getBoundingClientRect().width /
        document.querySelector('canvas').clientWidth,
    );
    const grid = await control('grid');
    await page.touchscreen.tap(grid.x * ratio, grid.y * ratio);
    await draw();
    assert.equal((await state()).sheet, 'grid');
    const back = await control('back');
    await page.touchscreen.tap(back.x * ratio, back.y * ratio);
    await draw();
    await rotate(568, 320);
    for (const name of ['', 'setup', 'menu', 'teams', 'tech', 'map', 'commands', 'grid', '']) {
      await page.evaluate((n) => v3.screen(n), name);
      verify(await state(), name);
    }
    await rotate(844, 390);
    await page.evaluate(() => v3.fixture());
    await draw();
    await press('focusView');
    await shot('army-wide', 'device');
    await press('focusView');
    const focusKeys = (await state()).targets.map((t) => t.id).sort();
    assert.deepEqual(focusKeys, ['advance', 'camera', 'focusView', 'grid', 'home', 'radar', 'tactical']);
    await shot('army-focus', 'device');
    await press('radar');
    const outage = await page.evaluate(() => v3.raid());
    await draw();
    assert(outage.use > 0 && outage.out === 0);
    await shot('raid-focus');
    for (const id of ['radar', 'danger', 'grid']) await control(id);
    await press('grid');
    assert.equal((await state()).sheet, 'grid');
    await press('back');
    await press('danger');
    assert(!(await state()).targets.some((t) => t.id === 'danger'));
    await page.evaluate(() => v3.recover());
    await press('camera');
    await press('focusView');
    for (const k of ['tank', 'rifle', 'fighter']) {
      await page.evaluate((k) => v3.focus(k), k);
      await draw();
      await press('inspect');
      s = await state();
      await shot(k + '-wide', 'device');
      verify(s, k);
      assert(s.cam.z > 3.4);
      assert.equal(s.selected, k);
      assert.equal(s.hit, k);
      assert(s.density, 'missing live model ' + k);
      await press('inspect');
      assert.equal((await state()).cam.z, 1.12);
      await rotate(390, 844);
      await press('inspect');
      s = await state();
      verify(s, k);
      assert.equal(s.hit, k);
      await shot(k + '-portrait', 'device');
      console.log('PASS 3D', k, 'zoom', s.cam.z, 'density', Math.round(10 * s.density) / 10);
      if (k === 'fighter') {
        await press('tactical');
        const samples = await page.evaluate(() => v3.track(6));
        const mx = Math.max(...samples.map(([x]) => Math.abs(x)));
        console.log('max flight tracking error px', mx);
        assert(mx < 125, 'near-view flight left screen: ' + mx);
        await press('tactical');
      }
      await rotate(844, 390);
    }
    await page.evaluate(() => v3.focus('rifle'));
    const fingers = (gap) => [
      { x: 313 - gap, y: 177, id: 1 },
      { x: 313 + gap, y: 177, id: 2 },
    ];
    await touch('touchStart', fingers(15));
    for (const gap of [22, 32, 43, 54, 74, 105, 142, 180]) await touch('touchMove', fingers(gap));
    await touch('touchEnd');
    await draw();
    s = await state();
    assert(s.cam.z > 3.4 && s.cam.z <= 10);
    await cdp.detach();
    assert.deepEqual(errors, []);
    console.log('PASS pinch, air tracking, hit test and wide controls at 568x320 and 844x390');
  } finally {
    if (errors.length) console.error(errors);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
