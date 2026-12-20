'use strict';
// Run with node tests/tracks.cjs <web URL or offline build> [v11 or v12 offline build].
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const url = (x) => (x.includes('://') ? x : pathToFileURL(x).href);
const target = url(process.argv[2] || 'IronTide.html');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const p = await browser.newPage({
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.setDefaultTimeout(60000);
    if (process.argv[3]) {
      await p.goto(url(process.argv[3]));
      const snapshot = await p.evaluate(async () => {
        await start(null, { country: 3, map: 2, diff: 0, enemies: [0, 1, 2] });
        paused = true;
        run.deploy(base());
        const site = run.suggest(0, 'dock');
        run.add('dock', 0, site.x, site.y);
        run.refresh();
        run.spawn(0, 'boat', run.own(0, 'dock')[0]);
        run.p[0].money = 6501;
        storeGame();
        return localStorage.getItem('tide-battle');
      });
      const atlas = JSON.parse(snapshot).match.battlefield;
      await p.goto(target);
      await p.evaluate((s) => localStorage.setItem('tide-battle', s), snapshot);
      await p.reload();
      await p.locator('#continue').tap();
      await p.waitForFunction(() => run && !loading);
      const legacy = await p.evaluate(() => {
        paused = true;
        const ship = run.own(0, 'boat')[0];
        return [
          terrain.id,
          !!run.world.map.bridges.length,
          base().x,
          run.p[0].money,
          run.world.free(1, ix(ship.x, ship.y)),
        ];
      });
      if (atlas) assert.deepEqual(legacy, [5, false, Math.round((152 * 7200) / 1254), 6501, true]);
      else assert.deepEqual(legacy, [2, true, 1000, 6501, true]);
      console.log('PASS old save with dock, ship, base and money');
    } else await p.goto(target);
    for (let id = 0; id < 3; id++) {
      await p.evaluate(async (map) => {
        await start(null, { map, country: 0, enemies: [1, 2, 3], diff: 1 });
        paused = true;
      }, id);
      const result = await p.evaluate(() => {
        const tracks = groundTracks.get(run),
          v = base(),
          m = run.world.map,
          home = { x: v.x, y: v.y };
        const initial = [run.battlefield, terrain.id, run.world.naval, run.a.filter((a) => a.s === 0).length];
        const move = (k, s, x, y, amount) => {
          const u = run.add(k, s, x + amount, y);
          tracks.travel(u, x, y);
          return u;
        };
        for (let k of ['boat', 'fighter', 'heli']) move(k, 0, v.x, v.y, 25);
        move('tank', 0, v.x, v.y, 500);
        move('tank', 1, base(1).x, base(1).y, 36);
        if (m.piers.length) move('tank', 0, m.piers[0].x, m.piers[0].y, 30);
        const hidden = tracks.count;
        const walker = move('rifle', 0, v.x, v.y, 38);
        const prints = tracks.marks.slice(0, tracks.count);
        const boots = prints.length === 3 && prints[0].v !== prints[1].v && prints[0].v === prints[2].v;
        const patterns = ['tank', 'heavy', 'scout', 'miner'].map((k) => {
          move(k, 0, v.x, v.y, 32);
          return tracks.marks[tracks.count - 1].v;
        });
        draw();
        const frozen = tracks.count;
        draw();
        const pausedOK = frozen === tracks.count && frozen > 10;
        run.time += 80;
        draw();
        return {
          initial,
          hidden,
          boots,
          patterns,
          pausedOK,
          expired: tracks.count,
          saved: JSON.stringify(run.data()).includes('marks'),
        };
      });
      assert.deepEqual(result.initial, [id + 1, id + 3, id === 2, 1]);
      assert.equal(result.hidden, 0);
      assert(result.boots && result.pausedOK && !result.saved);
      assert.equal(new Set(result.patterns).size, 4);
      assert.equal(result.expired, 0);
      // Use the actual simulation steps and renderer for a controlled formation.
      const count = await p.evaluate(async (map) => {
        await start(null, { map, country: 0, enemies: [1, 2, 3], diff: 0 });
        paused = true;
        const hq = base(),
          x = hq.x,
          y = hq.y;
        run.computer = () => {};
        run.deploy(hq);
        const startY = y - 460;
        const group = [];
        for (const [i, k] of ['scout', 'rifle', 'tank', 'heavy'].entries()) {
          const u = run.add(k, 0, x - 365, startY + 114 * i);
          group.push(u);
          run.command([u], { x: x + 360, y: u.y - 80 }, 'move');
        }
        for (let i = 0; i < 6 / STEP; i++) run.tick();
        choose([group[2]]);
        cam = { x, y: y - 229, z: 0.88 };
        bounded();
        hud();
        draw();
        return groundTracks.get(run).count;
      }, id);
      assert(count > 90);
      if (process.env.CAPTURE)
        await p.screenshot({ path: process.env.CAPTURE + '-tracks-' + id + '.jpg', quality: 95 });
      console.log('PASS map', id, 'hidden tracks, terrain, footprints, fade, live squad marks', count);
    }
    assert.deepEqual(errs, []);
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
