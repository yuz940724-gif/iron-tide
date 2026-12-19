'use strict';
// Inspect a mobile game canvas at each phase of a bombing run.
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
      await start(null, { country: 1, enemies: [0], map: 0, diff: 1 });
      paused = true;
      run.deploy(base());
      const { x, y } = base();
      run.add('power', 0, x - 220, y + 320);
      run.add('lab', 0, x + 280, y - 480);
      const field = run.add('airfield', 0, x + 470, y + 20);
      run.refresh();
      const jet = run.spawn(0, 'jet', field);
      const wing = run.spawn(0, 'jet', field);
      run.enqueue(0, 'fighter', field.id);
      run.time = 12;
      cam = { x: field.x, y: field.y, z: 0.45 };
      const checks = {},
        labels = [],
        strokes = [],
        circles = [],
        bars = [],
        bombs = [];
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
      spy(ctx, 'fill', () => {
        if (ctx.fillStyle === '#ff853f') bombs.push(ctx.getTransform());
      });
      const paint = (...actors) => {
        sel = new Set(actors.map((a) => a.id));
        labels.length = strokes.length = circles.length = bars.length = bombs.length = 0;
        run.tickID++;
        lastMini = -100;
        draw();
      };
      const lines = (g, color, dashed = true) =>
        strokes.filter((s) => s.g === g && s.color === color && s.dashed === dashed).length;
      const segments = (color) => bars.filter((b) => b.color === color);
      const touch = (a) => {
        const p = project(a);
        return hitTest(p.x, p.y - (flightHeight(a) + 7) * cam.z) === a;
      };
      const blast = (g, scale) =>
        circles.some((c) => c.g === g && Math.abs(c.rx - D.jet.splash * scale) < 0.001 && c.ry === c.rx / 2);
      paint(field);
      checks['field shows two reservations, one production order and one free berth'] =
        segments('#8aeaff').length === 2 &&
        segments('#ffcd64').length === 1 &&
        segments('#4e6069').length === 1;
      run.cancel(0, D.jet.tab, 'fighter');
      const squadron = [jet, wing, run.spawn(0, 'jet', field), run.spawn(0, 'jet', field)];
      paint(...squadron);
      checks['all four bombers are parked and tappable at minimum zoom'] = squadron.every(
        (a) => isParked(a) && flightHeight(a) < 5 && touch(a),
      );
      const airport = project(field);
      checks['airport remains tappable'] = hitTest(airport.x, airport.y - 20 * cam.z) === field;
      paint(jet);
      checks['one bomb ready'] = labels.includes('轰炸机·待命') && segments('#8aeaff').length === 1;
      const dest = { x: field.x + 310, y: field.y - 260 };
      mode = 'bomb';
      bombPreview = dest;
      paint(jet);
      checks['projected blast on both maps'] = blast(ctx, cam.z) && blast(mini, mini.canvas.width / W);
      checks['one highlighted flight path'] = lines(ctx, '#ff9771') === 1 && lines(mini, '#ff9771') === 1;
      mode = '';
      bombPreview = null;
      run.command([jet, wing], dest, 'bomb');
      run.time += 0.3;
      paint(jet, wing);
      checks['shared target shown once'] = lines(ctx, '#ff9771') === 1 && lines(mini, '#ff9771') === 1;
      checks['takeoff stays tappable'] = flightHeight(jet) > 24 && flightHeight(jet) < 30 && touch(jet);
      run.time += 1;
      Object.assign(jet, { x: field.x + 195, y: field.y - 170 });
      panTo(jet);
      paint(jet);
      checks['strike has a target, no continuous attack ring'] =
        labels.includes('轰炸机·出击') && blast(ctx, cam.z) && !lines(ctx, '#ffcb63', false);
      Object.assign(jet, { flight: 'return', order: null, ammo: 0, landing: 0.5 });
      const shot = { k: 'jet', s: 0, sx: jet.x, sy: jet.y, ...dest, t: 0.1, duration: 0.45, z: 52, endZ: 0 };
      run.bullets.push(shot);
      paint(jet);
      const early = bombs[0];
      shot.t = 0.4;
      paint(jet);
      checks['falling bomb travels and rotates toward impact'] =
        bombs.length === 1 && bombs[0].e > early?.e && bombs[0].b > early.b;
      checks['empty bomber returns with no attack order'] =
        labels.includes('轰炸机·返航') &&
        !segments('#8aeaff').length &&
        !lines(ctx, '#ff9771') &&
        lines(ctx, '#ffcd64') === 1 &&
        lines(mini, '#ffcd64') === 1;
      checks['descent stays tappable'] = flightHeight(jet) > 24 && flightHeight(jet) < 30 && touch(jet);
      run.bullets.length = 0;
      Object.assign(jet, { flight: 'resupply', refill: BOMBER_REFILL / 2 });
      paint(jet);
      checks['reloading on ground'] =
        flightHeight(jet) < 5 &&
        labels.includes('轰炸机·补给') &&
        segments('#ffcd64').some((b) => Math.abs(b.w * cam.z - 15) < 0.001);
      run.p[0].out = 0;
      paint(jet);
      checks['blackout interrupts resupply'] = labels.includes('轰炸机·缺电');
      Object.assign(jet, { flight: 'stranded', homeId: 0, pad: null });
      paint(jet);
      checks['stranded bomber waiting for a berth'] =
        labels.includes('轰炸机·等待机位') && !lines(mini, '#ffcd64') && !blast(ctx, cam.z);
      const hostile = run.add('jet', 1, jet.x, jet.y - 220);
      Object.assign(hostile, { flight: 'strike', order: { ...dest, kind: 'bomb' }, ammo: 1 });
      paint(hostile);
      checks['no enemy flight plan or ammo'] =
        visible.includes(hostile) &&
        !lines(mini, '#ff9771') &&
        !blast(ctx, cam.z) &&
        !segments('#8aeaff').length;
      return checks;
    });
    assert.deepEqual(errors, []);
    for (const [name, result] of Object.entries(checks)) assert.ok(result, name);
    console.log('Passed', Object.keys(checks).length, 'mobile bomber rendering checks');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
