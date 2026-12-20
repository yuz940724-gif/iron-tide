'use strict';
// Real pointer input over a staged, tactically paused battle.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const input = process.argv[2] || 'IronTide.html';
async function test(browser, width, height) {
  const touch = width < 1000;
  const p = await browser.newPage({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    locale: 'zh-CN',
  });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  p.setDefaultNavigationTimeout(75000);
  const shot = async (name) => {
    if (process.env.CAPTURE)
      await p.screenshot({
        path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg',
        quality: 95,
        scale: 'css',
      });
  };
  const action = (id) =>
    p
      .locator('#orders [data-a="' + id + '"]')
      .first()
      [touch ? 'tap' : 'click']();
  const at = (key, dx = 0, dy = 0) =>
    p.evaluate(
      ([k, dx, dy]) => {
        const u = scene[k],
          v = project(u),
          r = stage.getBoundingClientRect();
        return { x: r.left + v.x + dx, y: r.top + v.y + dy - cam.z * (flightHeight(u) + 9) };
      },
      [key, dx, dy],
    );
  const tap = async (key, dx = 0, dy = 0) => {
    const { x, y } = await at(key, dx, dy);
    await (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  };
  const drag = async (a, b, preview = false) => {
    const dev = touch && (await p.context().newCDPSession(p));
    if (touch) {
      await dev.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      await dev.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [b] });
    } else {
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(b.x, b.y, { steps: 3 });
    }
    if (preview) {
      assert(await p.evaluate(() => held?.pressed === scene.target), 'drag previews the target');
      await shot('aim');
    }
    if (touch) {
      await dev.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await dev.detach();
    } else await p.mouse.up();
  };
  const focused = () =>
    p.evaluate(
      () =>
        picked().length === 3 &&
        picked().every((a) => a.order?.kind === 'attack' && a.order.id === scene.target.id) &&
        !mode &&
        !scene.miner.order &&
        !scene.eng.order,
    );
  try {
    await p.goto(input.includes('://') ? input : pathToFileURL(input).href);
    await p.evaluate(async () => {
      await start(null, { map: 0, country: 0, enemy: 1, diff: 0 });
      deploy();
      commandPause = true;
      const x = 2280,
        y = 7030,
        make = (k, s, dx, dy) => run.add(k, s, x + dx, y + dy);
      window.scene = {
        tank: make('tank', 0, -105, 0),
        inf: make('rifle', 0, -185, -75),
        inf2: make('rifle', 0, -160, 89),
        eng: make('engineer', 0, -48, 80),
        miner: make('miner', 0, -245, 28),
        target: make('rifle', 1, 105, 0),
        air: make('heli', 1, 170, -103),
        far: make('tank', 0, -1700, -1500),
        empty: { k: 'tank', x: x + 120, y: y + 178 },
      };
      run.tickID++;
      lastFog = -1;
      cam.z = Math.min(1.1, vw / 600, vh / 370);
      panTo({ x, y });
      choose([]);
      hud();
      draw();
    });
    await action('screen');
    assert.deepEqual(
      await p.evaluate(() => picked().map((a) => a.k)),
      ['tank', 'rifle', 'rifle'],
      'only the on-screen combatants',
    );
    await shot('screen');
    await action('attack');
    await tap('empty');
    await tap('miner');
    assert(
      await p.evaluate(() => mode === 'attack' && picked().length === 3 && picked().every((a) => !a.order)),
      'no march or lost selection on a miss',
    );
    await tap('air');
    assert(await p.evaluate(() => mode === 'attack' && !scene.tank.order), 'incompatible target ignored');
    await tap('target', touch ? 34 : 18);
    assert(await focused(), 'expanded tap radius');
    await shot('focus');
    await p.evaluate(() => {
      scene.target.x += 2200;
      lastFog = -1;
      draw();
    });
    assert(
      await p.evaluate(() => !visible.includes(scene.target) && !drawFocus(visible)),
      'no target tracking into fog',
    );
    await p.evaluate(() => {
      scene.target.x -= 2200;
      lastFog = -1;
      draw();
    });
    await action('stop');
    if (touch) await action('attack');
    else await p.keyboard.press('c');
    await drag(await at('tank'), await at('target'), true);
    assert(await focused(), 'drag to lock');
    await action('stop');
    await action('march');
    await tap('target');
    assert(await focused(), 'march directly onto enemy focuses fire');
    await action('move');
    await tap('target');
    assert(
      await p.evaluate(() => picked().every((a) => a.order?.kind === 'move')),
      'forced move ignores enemy',
    );
    await action('deselect');
    await tap('target');
    await action('screenAttack');
    assert(await focused(), 'enemy first, then local squad');
    await action('stop');
    await action('box');
    await drag(await at('miner', -13, -55), await at('eng', 17, 26));
    assert.deepEqual(
      await p.evaluate(() => picked().map((a) => a.k)),
      ['tank', 'rifle', 'rifle'],
      'box excludes the engineer and truck',
    );
    await p.evaluate(() => {
      choose([]);
      Object.assign(scene.miner, { x: cam.x, y: 7030, cargo: 300, returning: true });
      run.behave(scene.miner, STEP);
      draw();
    });
    await tap('miner');
    assert(
      await p.evaluate(() => picked()[0] === scene.miner && unitState(scene.miner) === '缺精炼厂'),
      'state explains the standstill',
    );
    assert.match(await p.locator('[data-unit=miner] small').innerText(), /缺精炼厂/);
    await shot('miner');
    await action('resumeMine');
    assert(await p.evaluate(() => !scene.miner.order && scene.miner.cargo === 300 && scene.miner.returning));
    await p.evaluate(() => {
      const { target, miner } = scene;
      Object.assign(miner, { x: target.x, y: target.y + 1 });
      choose([scene.tank, scene.inf, scene.inf2]);
      draw();
    });
    await action('attack');
    await tap('target');
    assert(await focused(), 'a friendly vehicle in front does not intercept the attack tap');
    if (touch) {
      await p.evaluate(() => choose([]));
      await drag(await at('tank'), await at('tank', 10, 4));
      assert(await p.evaluate(() => picked()[0] === scene.tank), 'finger drift on a tap');
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS',
      width,
      height,
      'screen, aim, miss, air immunity, focus, march, move, enemy first, mixed box, miner',
    );
  } catch (e) {
    console.log(
      width,
      errors,
      await p.evaluate(() => [mode, picked().map((a) => [a.k, a.s, a.order?.kind]), vw, vh]),
    );
    await shot('fail');
    throw e;
  } finally {
    await p.close();
  }
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [w, h] of [
      [844, 390],
      [390, 844],
      [1366, 768],
      [320, 568],
    ])
      await test(browser, w, h);
  } finally {
    await browser.close();
  }
})();
