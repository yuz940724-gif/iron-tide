'use strict';
// node tests/capture.cjs [standalone.html] — optional Chrome touch regression.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = (name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const terrain = JSON.parse(read('art/land/manifest.json'));
const source = ['rules.js', 'world.js', 'match.js'].map(read).join('\n');
const { Match, D, STEP, NEUTRAL, dist, ix } = vm.runInThisContext(
  '(() => {' + source + '\nreturn {Match, D, STEP, NEUTRAL, dist, ix};})()',
);
const opt = { map: 0, country: 0, enemy: 1, diff: 1 };
function setup() {
  const m = new Match(opt, terrain[0]);
  m.ai.next = 3600;
  const [well, other] = m.own(NEUTRAL, 'oil');
  const spawn = (offset, side = 0) => m.add('engineer', side, well.x + offset, well.y);
  return { m, well, other, spawn };
}
function advance(m, seconds) {
  for (let i = 0; i < seconds / STEP; i++) m.tick();
}

{
  const { m, well, other, spawn } = setup();
  const far = spawn(315),
    near = spawn(155);
  const escort = m.add('rifle', 0, well.x - 235, well.y);
  const squad = [far, escort, near];
  assert.equal(m.command(squad, well, 'capture', well), 1);
  assert.equal(near.order.id, well.id);
  assert.equal(far.order, null);
  assert.equal(escort.order, null);
  assert.equal(m.command(squad, well, 'capture', well), 0);
  assert.equal(m.command(squad, other, 'capture', other), 1);
  assert.equal(far.order.id, other.id);
  assert.equal(near.order.id, well.id);
  advance(m, 0.65);
  assert.equal(well.s, NEUTRAL);
  assert.ok(dist(near, well) < D.oil.size, 'engineer physically crosses the footprint');
  const approach = dist(near, well);
  m.refresh();
  assert.equal(dist(near, well), approach, 'unrelated construction does not restart entry');
  const restored = new Match(opt, terrain[0], JSON.parse(JSON.stringify(m.data())));
  const events = [];
  restored.notify = (kind, data) => events.push([kind, data]);
  advance(restored, 0.55);
  assert.equal(restored.alive(well.id).s, 0, 'immediate transfer after walking into the well');
  assert.ok(!restored.a.some((a) => a.id === near.id));
  assert.equal(restored.alive(far.id).order.id, other.id);
  assert.equal(restored.p[0].owned.engineer, 1);
  assert.equal(restored.p[0].loss + restored.p[1].kills, 0);
  assert.ok(!events.some(([kind]) => kind === 'dead'));
  assert.deepEqual(
    events.filter(([kind]) => kind === 'capture').map(([, data]) => data.engineerId),
    [near.id],
  );
  assert.equal(m.command([near], near, 'stop'), 1);
  assert.ok(m.world.free(0, ix(near.x, near.y)), 'cancelled engineer left the blocked cell');
  advance(m, 2);
  assert.equal(well.s, NEUTRAL);
  assert.ok(m.alive(near.id));
}
{
  const { m, well, other, spawn } = setup();
  const first = spawn(26),
    second = spawn(-28);
  // Earlier saves could have many engineers waiting on a single timer.
  for (const a of [first, second]) {
    a.order = { kind: 'capture', id: well.id };
    a.capture = 0.7;
  }
  m.bullets.push({ k: 'rifle', s: 1, id: first.id, t: 0, duration: STEP, damage: 500, x: first.x, y: first.y });
  m.tick();
  assert.equal(well.s, 0);
  assert.ok(!m.alive(first.id));
  assert.ok(m.alive(second.id));
  assert.equal(second.order, null);
  assert.equal(m.command([second], well, 'capture', well), 0);
  assert.equal(m.command([first], other, 'capture', other), 0);
  assert.equal(m.p[0].loss + m.p[1].kills, 0);
  const enemy = spawn(26, 1);
  assert.equal(m.command([enemy], well, 'capture', well), 1);
  m.tick();
  assert.equal(well.s, 1);
  assert.equal(m.p[1].owned.oil, 1);
  assert.ok(!m.p[0].owned.oil);
  assert.ok(!m.alive(enemy.id));
  assert.equal(m.p[1].loss + m.p[0].kills, 0);
  const own = m.own(0, 'mcv')[0];
  assert.ok(m.deploy(own));
  assert.equal(m.command([second], own, 'capture', own), 0, 'full health target');
  own.hp -= 30;
  second.x = own.x + D.hq.size + 20;
  second.y = own.y;
  advance(m, 1);
  assert.equal(own.hp, own.max, 'nearby automatic repair');
  assert.ok(m.alive(second.id));
  const hq = m.own(1, 'mcv')[0];
  assert.ok(m.deploy(hq));
  hq.hp -= 100;
  assert.equal(m.command([second], hq, 'capture', hq), 0);
  second.order = { kind: 'capture', id: -1 };
  m.tick();
  assert.equal(second.order, null, 'stale order dropped');
  assert.ok(m.alive(second.id));
}
{
  const m = new Match(opt, terrain[0]);
  const orders = [],
    entered = [];
  const enqueue = m.enqueue.bind(m);
  m.enqueue = (s, k) => {
    const ok = enqueue(s, k);
    if (ok && s === 1 && k === 'engineer') orders.push(m.time);
    return ok;
  };
  m.notify = (kind, data) => {
    if (kind === 'capture' && data.s === 1) entered.push(data.engineerId);
  };
  advance(m, 250);
  assert.ok(orders.length >= 2 && entered.length > 0, 'AI can pay for another engineer after entry');
  for (let i = 1; i < orders.length; i++) assert.ok(orders[i] - orders[i - 1] >= 90, 'AI engineer cooldown');
  for (const id of entered) assert.ok(!m.alive(id));
  assert.ok(entered.length <= orders.length);
}
console.log('Oil well entry, cancellation, save/resume, recapture and AI passed.');

async function touchCheck(url) {
  const { chromium } = require('playwright-core');
  const { pathToFileURL } = require('node:url');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height] of [
      [844, 390],
      [390, 844],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2,
        locale: 'zh-CN',
      });
      if (!url.includes('://')) await context.setOffline(true);
      const page = await context.newPage(),
        errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      const tap = (key) =>
        page
          .locator('[data-a="' + key + '"]:visible')
          .first()
          .tap({ timeout: 7000 });
      await page.goto(url.includes('://') ? url : pathToFileURL(url).href, { timeout: 60000 });
      await tap('nation0');
      await tap('size2');
      await tap('start');
      await page.waitForFunction('run&&!loading', undefined, { timeout: 60000 });
      await tap('deploy');
      await page.evaluate(() => {
        for (const k of ['power', 'barracks', 'engineer']) {
          if (!run.enqueue(0, k)) throw Error('purchase ' + k);
          for (let i = 0; i < (D[k].time + 1) / STEP; i++) run.tick();
          if (D[k].b && !run.place(0, k, run.suggest(0, k))) throw Error('place ' + k);
        }
        choose([]);
        cam.z = 0.8;
        window.touchEngineer = run.own(0, 'engineer')[0];
        window.touchWell = run
          .own(NEUTRAL, 'oil')
          .sort((a, b) => dist(touchEngineer, a) - dist(touchEngineer, b))[0];
      });
      const point = async (name) =>
        page.evaluate((name) => {
          const unit = window[name];
          panTo(unit);
          hud();
          draw();
          const pt = project(unit),
            rect = stage.getBoundingClientRect();
          return [rect.left + pt.x, rect.top + pt.y - 8];
        }, name);
      await page.touchscreen.tap(...(await point('touchEngineer')));
      assert.ok(await page.evaluate(() => sel.has(touchEngineer.id)), 'engineer touch selection');
      await page.touchscreen.tap(...(await point('touchWell')));
      assert.ok(await page.evaluate(() => touchEngineer.order?.id === touchWell.id), 'well touch order');
      const result = await page.evaluate(() => {
        for (let i = 0; i < 35 / STEP && touchWell.s !== 0; i++) run.tick();
        hud();
        draw();
        return {
          owner: touchWell.s,
          present: !!run.alive(touchEngineer.id),
          selected: sel.has(touchEngineer.id),
          loss: run.p[0].loss,
        };
      });
      assert.deepEqual(result, { owner: 0, present: false, selected: false, loss: 0 });
      assert.deepEqual(errors, []);
      console.log(width + ' × ' + height + ' touch entry passed.');
      await context.close();
    }
  } finally {
    await browser.close();
  }
}
if (process.argv[2])
  touchCheck(process.argv[2]).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
