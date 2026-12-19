'use strict';
// Use real screen taps for movement and focus. Only staging and game time are scripted.
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const input = process.argv[2] || 'IronTide.html';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height] of [
      [844, 390],
      [390, 844],
      [1366, 768],
      [320, 568],
    ]) {
      const touch = width < 1000;
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const shot = async (name) => {
        if (process.env.CAPTURE)
          await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 93 });
      };
      const tap = async (key) => {
        const [x, y] = await page.evaluate((key) => {
          const pt = project(window[key]),
            r = stage.getBoundingClientRect();
          return [r.left + pt.x, r.top + pt.y - (key === 'target' ? 9 : 0)];
        }, key);
        if (touch) await page.touchscreen.tap(x, y);
        else await page.mouse.click(x, y, { button: 'right' });
      };
      await page.goto(input.includes('://') ? input : pathToFileURL(input).href, { timeout: 60000 });
      await page.evaluate(async () => {
        await start(null, { map: 0, country: 0, enemy: 1, diff: 0 });
        deploy();
        run.ai.next = 900;
        window.team = ['tank', 'heavy', 'rifle', 'rifle', 'rocket', 'flakcar', 'siege', 'volley'].map((k, i) =>
          run.add(k, 0, 2000 + (i % 4) * 55, 6990 + Math.floor(i / 4) * 60),
        );
        choose(team);
        window.goal = { x: 3820, y: 7020 };
        cam.z = Math.min(1.2, vw / 480);
        panTo(goal);
        draw();
      });
      await tap('goal');
      assert.match(await page.locator('#formationInfo').innerText(), /分区推进/);
      await page.evaluate(() => {
        for (let i = 0; i < 7 / STEP; i++) run.tick();
        cam.z = Math.min(1.55, vw / 380, vh / 245);
        panTo({ x: team[0].x - 105, y: 6950 });
        hud();
        draw();
      });
      await shot('advance');
      await page.evaluate(() => {
        window.target = run.add('heavy', 1, team[0].x + 375, 7020);
        target.max = target.hp = 30000;
        target.cool = 90;
        run.command([target], target, 'hold');
        run.tick(); // Flush the visibility cache after staging a new enemy.
        cam.z = Math.min(1.3, vw / 750);
        panTo({ x: target.x - 130, y: 6990 });
        hud();
        draw();
      });
      await tap('target');
      assert.match(await page.locator('#formationInfo').innerText(), /分区集火/);
      await page.evaluate(() => {
        for (let i = 0; i < 6 / STEP; i++) run.tick();
        cam.z = Math.min(1.5, vw / 770, vh / 251);
        panTo({ x: target.x - 282, y: 6985 });
        hud();
        draw();
      });
      assert(await page.evaluate(() => team.every((a) => a.fire > 0)));
      await shot('battle');
      await page.evaluate(() => {
        const u = run.add('rifle', 0, 2150, 5800);
        choose([u]);
        panTo(u);
      });
      assert.match(await page.locator('#formationInfo').innerText(), /自动警戒/);
      await page.evaluate(() => {
        run.add('engineer', 1, 2540, 5800);
        for (let i = 0; i < 0.5 / STEP; i++) run.tick();
        hud();
        draw();
      });
      assert.match(await page.locator('#formationInfo').innerText(), /迎击/);
      await page.evaluate(() => {
        for (let i = 0; i < 2.5 / STEP; i++) run.tick();
        hud();
        draw();
      });
      assert.match(await page.locator('#formationInfo').innerText(), /交火/);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('Passed', width, height, 'attack-move, mixed attack and infantry statuses');
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
