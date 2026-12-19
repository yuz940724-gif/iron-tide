'use strict';
// Simulate a temporary loss of connectivity in a browser on a static server.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const base = process.argv[2] || 'http://127.0.0.1:8000/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const tap = (selector) => p.locator(selector).tap({ timeout: 10000 });
    const ready = () => p.waitForFunction('run && !loading', undefined, { timeout: 50000 });
    await p.goto(base);
    await tap('#begin');
    await ready();
    await tap('#orders [data-a=deploy]');
    const previous = await p.evaluate(() => {
      run.p[0].money = 6123;
      for (let i = 0; i < 20 / STEP; i++) run.tick();
      storeGame();
      return run.time;
    });
    await p.route('**/forces.js*', (r) => r.abort('internetdisconnected'), { times: 1 });
    await p.reload({ waitUntil: 'load' });
    await p.locator('#reloadGame').waitFor();
    await Promise.all([p.waitForEvent('load'), tap('#reloadGame')]);
    await p.route('**/fighter.webp', (r) => r.abort('internetdisconnected'), { times: 1 });
    await tap('#continue');
    await p.locator('#retryBattle').waitFor();
    assert.equal(await p.evaluate(() => storage.get('battle').match.p[0].money), 6123);
    await tap('#retryBattle');
    await ready();
    assert(
      await p.evaluate((min) => run.p[0].money === 6123 && run.time >= min && base().k === 'hq', previous),
    );
    console.log('Passed script download retry and interrupted aircraft texture on save/resume');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
