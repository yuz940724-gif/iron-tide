'use strict';
// Touch the public mobile entry. Inject the scenario into the test response only:
// no debug switch, fake UI or test units are included in the game bundle.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:18642/';
const scenario = `
globalThis.hudTest={
 state:()=>({targets:targets.map(({job,...r})=>r),view:[sw,sh,vw,vh],cam,mode,drawer,peekQueue,skin:!!skin,tab,
    settings:touchSettings,volume,ratio,time:run?.time,paused,commandPause,fail:loadFailure,sheet,
    selected:pickedSafe(),orders:run?picked().map(a=>a.order):[],money:run?.p[0].money,construction:run&&projects(run.p[0]),
    turned:run?.own(0,'power')[0]?.turned,base:run?.p[0].owned}),
 advance:n=>{for(let i=0;i<n/STEP;i++)run.tick();paint()},
 fixture:()=>{
    const b=base(),x=b.x+740,y=b.y-330;
    const me=(k,dx,dy)=>run.add(k,0,x+dx,y+dy);
    const squad=[me('volley',-172,-37),me('rifle',-133,48),me('rifle',-90,100),
      me('rifle',-133,146),me('tank',-24,-54),me('tank',-28,98)];
    const foe=run.add('tank',1,x+118,y-20);
    foe.dir=Math.PI;
    run.refresh();lastFog=lastMini=-100;
    choose([]);cam={x,y,z:1.43};bounded();paint();
    return {enemy:foe.id};
 },
 point:(k,s=0,i=0)=>{const a=run.own(s,k)[i];const p=project(a);return {x:p.x,y:p.y-cam.z*(D[k].b?18:8)}},
 base:()=>{choose([]);panTo(base());cam.z=1.05;paint()},
 support:()=>{
   const a=run.own(0,'tank')[0];const b=run.add('repairvan',0,a.x-141,a.y+76);a.hp-=200;
   lastFog=-1;choose([b]);panTo(a);paint();
 },
 income:()=>{
   const refinery=run.own(0,'refinery')[0],miner=run.own(0,'miner')[0];
   incomePulses.clear();
   const startMoney=run.p[0].money;
   for(let i=0;i<55/STEP&&!incomePulses.has('hud');i++)run.tick();
   lastFog=lastMini=-100;cam.z=1.14;panTo(refinery);choose([miner]);paint();
   return [incomePulses.get('hud')?.amount,run.p[0].money-startMoney];
 },
 defences:()=>{
   const h=base();
   for(let i=0;i<28/STEP&&!run.own(0,'factory').length;i++)run.tick();
   if(!run.own(0,'factory').length)throw Error('Factory did not complete');
   incomePulses.clear();run.refresh();panTo(h);cam.z=0.56;choose([]);paint();
 },
 fleet:()=>{
   for(let y=900;y<H-900;y+=80)for(let x=1100;x<W-1100;x+=80){
     if(![-176,-80,0,100,195].every(dx=>[-100,0,95].every(dy=>run.world.free(1,ix(x+dx,y+dy)))))continue;
     const ship=run.add('frigate',0,x+64,y+50),tender=run.add('tender',0,x-83,y-68);
     run.add('boat',0,x+155,y-55);ship.hp-=150;
     run.refresh();lastFog=lastMini=-100;cam.z=1.53;panTo({x,y});choose([tender]);paint();
     return ship.id;
   }
   throw Error('No open water');
 },
 win:()=>{
   const source=run.own(0,'frigate')[0].id;
   for(const a of run.a)if(a.s>0&&a.s!==NEUTRAL&&(a.k==='hq'||a.k==='mcv'))run.hurt(a,100000,{source,s:0});
   run.tick();paint();
   return {result:run.result,kills:run.p[0].kills};
 }
};
function pickedSafe(){return run?picked().map(a=>a.id):[]}
`;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    locale: 'zh-CN',
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url() + ' ' + r.status());
  });
  await page.route('**/mini/game/game.js*', async (route) => {
    const r = await route.fetch(),
      src = (await r.text()).trimEnd();
    assert(src.endsWith('})();'));
    await route.fulfill({ response: r, body: src.slice(0, -5) + scenario + '})();' });
  });
  const state = () => page.evaluate(() => hudTest.state());
  const tick = () =>
    page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + '-' + name + '.jpg', quality: 96 });
  };
  const button = async (id) => {
    const s = await state(),
      t = s.targets.find((t) => t.id === id);
    assert(t, id + ' missing ' + JSON.stringify([s.sheet, s.mode, s.targets.map((t) => t.id), s.fail, errors]));
    return { x: t.x + t.w / 2, y: t.y + t.h / 2 };
  };
  async function tapPoint(p) {
    await page.touchscreen.tap(p.x, p.y);
    await tick();
  }
  async function press(id) {
    await tapPoint(await button(id));
  }
  async function drag(a, b) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await tick();
    await page.mouse.up();
    await tick();
  }
  try {
    await page.goto(url, { waitUntil: 'commit' });
    await page.waitForFunction(
      () => globalThis.hudTest?.state().skin && hudTest.state().targets.some((t) => t.id === 'start'),
      null,
      { timeout: 10500 }
    );
    await page.waitForLoadState('networkidle');
    if (!url.includes('/mini/')) assert(new URL(page.url()).searchParams.has('web'));
    assert.deepEqual((await state()).view, [844, 390, 844, 390]);
    await shot('01-lobby');
    await press('tree');
    await shot('08-tech');
    await press('back');
    await press('start');
    await page.waitForFunction(() => hudTest.state().time != null || hudTest.state().fail);
    assert(!(await state()).fail);
    await tick();
    await shot('02-mcv');
    await press('deploy');
    await page.waitForFunction(() => hudTest.state().time > 0.95);
    await press('buy/power');
    await press('buy/refinery');
    await press('buy/barracks');
    assert.equal((await state()).money, 7750);
    await shot('03-drawer');
    await press('sites');
    await press('rotateSite');
    await press('restoreSite');
    await press('rotateSite');
    await press('place');
    assert((await state()).construction[0].site.turned);
    await shot('04-sites');
    await press('place');
    await press('place');
    assert(!(await state()).drawer);
    await page.evaluate(() => hudTest.advance(7));
    await shot('05-queue');
    await page.evaluate(() => hudTest.advance(21));
    await tick();
    assert((await state()).turned);
    await tapPoint(await page.evaluate(() => hudTest.point('barracks')));
    await press('batch5');
    await press('buy/rifle');
    await shot('07-rally');
    assert((await state()).drawer);
    await press('dismiss');
    await press('tactical');
    await press('quick');
    await press('tab0');
    await press('buy/factory');
    await press('buy/power');
    await press('dismiss');
    const { enemy } = await page.evaluate(() => hudTest.fixture());
    await press('box');
    await drag({ x: 134, y: 82 }, { x: 470, y: 314 });
    const squad = (await state()).selected;
    assert.equal(squad.length, 6);
    await shot('10-squad');
    await press('assign');
    const target = await page.evaluate(() => hudTest.point('tank', 1));
    await drag(await button('attack'), { x: target.x, y: target.y + 24 });
    assert((await state()).orders.every((o) => o?.id === enemy && o.kind === 'attack'));
    await page.waitForTimeout(1180);
    await tick();
    const before = await state();
    await shot('11-battle');
    await press('queue');
    assert((await state()).peekQueue);
    await shot('12-base');
    await press('previewQueue');
    await press('sites');
    for (let i = 0; i < 2; i++) await press('place');
    const after = await state();
    assert.deepEqual(after.selected, squad);
    assert.deepEqual(after.cam, before.cam);
    assert(after.orders.every((o) => o?.id === enemy));
    assert(after.construction.every((j) => j.site));
    await page.evaluate(() => hudTest.support());
    await press('followUnit');
    await tapPoint(await page.evaluate(() => hudTest.point('tank')));
    assert.equal((await state()).orders[0]?.kind, 'escort');
    await shot('13-repair');
    await press('map');
    await shot('14-map');
    await press('back');
    const [paid, delta] = await page.evaluate(() => hudTest.income());
    assert(paid > 0 && delta === paid);
    await shot('06-miner');
    await page.evaluate(() => hudTest.defences());
    await press('tab1');
    await press('buy/flak');
    await press('sites');
    assert.equal((await state()).mode, 'place');
    await shot('09-airdefense');
    await press('place');
    assert((await state()).construction.some((j) => j.k === 'flak' && j.site));
    await press('pause');
    await press('leave');
    await press('prevMap');
    await press('start');
    await press('confirmNew');
    await page.waitForFunction(() => hudTest.state().time != null || hudTest.state().fail);
    await tick();
    await press('tactical');
    const ship = await page.evaluate(() => hudTest.fleet());
    await press('followUnit');
    await tapPoint(await page.evaluate(() => hudTest.point('frigate')));
    const escort = (await state()).orders[0];
    assert.equal(escort.kind, 'escort');
    assert.equal(escort.id, ship);
    await shot('18-navy');
    await press('pause');
    await shot('19-settings');
    for (const k of ['wide', 'skipMiners', 'economy']) await press('setting/' + k);
    await press('slider/music');
    const config = await state();
    assert.deepEqual(config.settings, { wide: false, skipMiners: false, economy: true });
    assert.equal(config.volume.music, 50);
    await press('back');
    await page.evaluate(() => hudTest.advance(30));
    const outcome = await page.evaluate(() => hudTest.win());
    assert.equal(outcome.result, 0);
    assert.equal(outcome.kills, 3);
    assert.equal((await state()).sheet, 'finish');
    await page.waitForTimeout(800);
    await shot('20-stats');
    await press('leave');
    assert((await state()).targets.some((t) => t.id === 'start'));
    await page.reload();
    await page.waitForFunction(() => globalThis.hudTest?.state().skin);
    assert.deepEqual((await state()).settings, config.settings);
    assert.equal((await state()).volume.music, 50);
    assert.deepEqual(errors, []);
    console.log(
      'PASS mobile web routing, full viewport, rotation, six-unit box, drag attack, frontline camera and order retention, support, settings, results'
    );
  } catch (e) {
    await shot('failure');
    console.error(errors);
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
