'use strict';
// Freeze the real canvas at each stage of a two-fighter sortie.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const target = process.argv[2] || 'http://127.0.0.1:8000/';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(target.includes('://') ? target : pathToFileURL(target).href);
    const checks = await page.evaluate(async () => {
      await start(null, { country: 0, enemies: [1, 2, 3], map: 0, diff: 1 });
      paused = true;
      run.deploy(base());
      const { x, y } = base();
      const airfield = run.add('airfield', 0, x + 450, y - 20);
      const home = run.add('fighter', 0, x + 360, y - 780);
      const wing = run.add('fighter', 0, x + 670, y - 720);
      const hostile = run.add('fighter', 1, x + 560, y - 1150);
      for (const a of [home, wing, hostile]) {
        a.homeId = airfield.id;
        a.flight = 'patrol';
        a.ammo = FIGHTER_AMMO;
        a.patrol = { x: x + 500, y: y - 840 };
      }
      run.time = 12;
      run.tickID++;
      run.refresh();
      cam = { x: x + 500, y: y - 680, z: 0.55 };
      let labels = [],
        strokes = [],
        circles = [],
        bars = [];
      function spy(g, key, record) {
        const call = g[key].bind(g);
        g[key] = (...args) => {
          record(...args);
          return call(...args);
        };
      }
      for (const g of [ctx, mini]) {
        spy(g, 'stroke', () => strokes.push({ g, color: g.strokeStyle, dashed: !!g.getLineDash().length }));
        spy(g, 'ellipse', (x, y, rx, ry) => circles.push({ g, rx, ry }));
      }
      spy(ctx, 'fillText', (t) => labels.push(t));
      spy(ctx, 'fillRect', (x, y, w) => bars.push({ color: ctx.fillStyle, w }));
      const results = {};
      const paint = (...actors) => {
        sel = new Set(actors.map((a) => a.id));
        labels = [];
        strokes = [];
        circles = [];
        bars = [];
        draw();
        minimap();
      };
      const line = (which, color, dashed) =>
        strokes.some((s) => s.g === which && s.color === color && s.dashed === dashed);
      const touches = (a) => {
        const m = unitMarks.find((m) => m.actor === a);
        const p = project(a);
        return (
          m &&
          hitTest(m.x + m.w / 2, m.y + m.h / 2) === a &&
          hitTest(p.x, p.y - (flightHeight(a) + 7) * cam.z) === a
        );
      };
      paint(home, wing);
      results['one shared patrol center'] = labels.filter((t) => t === '巡逻区').length === 1;
      results['correct map projection'] = circles.some(
        (a) => a.g === ctx && a.rx === PATROL_RADIUS * cam.z && a.ry === a.rx / 2,
      );
      results['minimap projection'] = circles.some(
        (a) =>
          a.g === mini && Math.abs(a.rx - (PATROL_RADIUS * mini.canvas.width) / W) < 1e-5 && a.ry === a.rx / 2,
      );
      results['patrol and weapon ranges distinct'] = line(ctx, '#8affb5', false) && line(ctx, '#60e2ff', true);
      mode = 'patrol';
      patrolPreview = { x: x + 640, y: y - 1090 };
      paint(home);
      results['patrol preview hides previous orders'] =
        line(mini, '#8affb5', false) &&
        !line(ctx, '#60e2ff', true) &&
        labels.filter((t) => t === '巡逻区').length === 1;
      mode = '';
      patrolPreview = null;
      home.flight = 'intercept';
      home.ammo = 2;
      home.victim = hostile.id;
      paint(home);
      results['intercept target'] = line(ctx, '#ff8163', true) && labels.includes('战斗机·拦截');
      results['remaining ammunition'] = bars.filter((b) => b.color === '#8aeaff').length === 2;
      results['airborne hit targets'] = touches(home);
      home.victim = 0;
      home.flight = 'return';
      home.ammo = 0;
      paint(home);
      results['return route on both maps'] = line(ctx, '#ffcd64', true) && line(mini, '#ffcd64', true);
      results['patrol retained on return'] = labels.includes('巡逻区') && !line(ctx, '#60e2ff', true);
      home.landing = 0.5;
      paint(home);
      results['descent stays tappable'] = flightHeight(home) > 24 && flightHeight(home) < 30 && touches(home);
      home.flight = 'resupply';
      home.refill = FIGHTER_REFILL / 2;
      home.x = airfield.x + 155;
      home.y = airfield.y + 90;
      panTo(airfield);
      paint(home);
      results['rearming on ground'] =
        flightHeight(home) < 5 &&
        labels.includes('战斗机·补给') &&
        bars.some((b) => b.color === '#ffcd64' && b.w > 0);
      results['parked hit targets'] = touches(home);
      const power = run.p[0].out;
      run.p[0].out = 0;
      paint(home);
      results['blackout shown on grounded fighter'] = labels.includes('战斗机·缺电');
      run.p[0].out = power;
      home.flight = 'ready';
      home.patrol = null;
      paint(home);
      results['ready on ground'] =
        flightHeight(home) < 5 && !line(mini, '#8affb5', false) && !line(ctx, '#60e2ff', true);
      home.flight = 'patrol';
      home.liftOff = run.time - 0.3;
      paint(home);
      results['takeoff stays tappable'] = flightHeight(home) > 24 && flightHeight(home) < 30 && touches(home);
      panTo(hostile);
      paint(hostile);
      results['enemy plans and ammunition hidden'] =
        !line(mini, '#8affb5', false) && !labels.includes('巡逻区') && !bars.some((b) => b.color === '#8aeaff');
      const squadron = [
        home,
        wing,
        run.add('fighter', 0, x + 300, y - 780),
        run.add('fighter', 0, x + 480, y - 930),
      ];
      run.tickID++;
      for (const a of squadron) {
        run.command([a], airfield, 'return');
        run.landFighter(a, airfield, 12);
      }
      panTo(airfield);
      paint(...squadron);
      const airport = project(airfield);
      results['apron leaves airport and aircraft tappable'] =
        hitTest(airport.x, airport.y - 20 * cam.z) === airfield &&
        squadron.every((a) => {
          const p = project(a);
          return isParked(a) && hitTest(p.x, p.y - 10 * cam.z) === a;
        });
      return results;
    });
    assert.deepEqual(errors, []);
    for (const [key, ok] of Object.entries(checks)) assert.ok(ok, key);
    console.log('Passed', Object.keys(checks).length, 'patrol rendering checks');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
