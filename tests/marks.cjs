'use strict';
// Exercise the real Canvas renderer with fixed mobile camera positions.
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
    const tests = await page.evaluate(async () => {
      await start(null, { country: 0, enemies: [1, 2, 3], map: 0, diff: 1 });
      paused = true;
      const results = {};
      run.deploy(base());
      run.time = 10;
      const { x, y } = base();
      const facility = run.add('barracks', 0, x + 280, y - 110);
      const sam = run.add('sam', 0, x + 880, y + 440);
      run.add('power', 0, x - 250, y + 180);
      run.refresh();
      const actors = ['rifle', 'tank', 'flakcar', 'rocket'].map((k, i) =>
        run.add(k, 0, x + 420 + 170 * (i % 2), y - 280 + 430 * Math.floor(i / 2)),
      );
      const enemy = run.add('heli', 1, x + 800, y - 20);
      run.time += 1;
      run.tickID++;
      cam = { x: x + 500, y: y + 10, z: 0.63 };
      sel = new Set([facility.id]);
      facility.rally = { x: x + 690, y: y - 120 };
      draw();
      minimap();
      const flagX = Math.round((facility.rally.x / W) * mini.canvas.width);
      const flagY = Math.round((facility.rally.y / H) * mini.canvas.height);
      const pixel = () => Array.from(mini.getImageData(flagX + 5, flagY - 18, 1, 1).data);
      results['visible rally flag'] = pixel().join(',') === '255,202,72,255';
      results['small infantry zoom boost'] = actorScale(actors[0]) > 1 && actorScale(facility) === 1;
      results['unit names'] = actors.every((a) => unitMarks.some((m) => m.actor === a));
      results['tap each name'] = unitMarks.every((m) => hitTest(m.x + m.w / 2, m.y + m.h / 2) === m.actor);
      const m = unitMarks.find((m) => m.actor === actors[0]);
      panTo(enemy);
      results['panning invalidates old hit regions'] = m && !unitMarkAt(m.x + m.w / 2, m.y + m.h / 2);
      cam = { x: x + 500, y: y + 10, z: 0.63 };
      sel = new Set([actors[2].id]);
      actors[2].hold = true;
      const paths = [];
      const oldStroke = ctx.stroke.bind(ctx);
      ctx.stroke = () => {
        paths.push([ctx.strokeStyle, ctx.getLineDash().length]);
        oldStroke();
      };
      draw();
      minimap();
      results['flag cleared on deselection'] = pixel().join(',') !== '255,202,72,255';
      const solid = () => paths.some(([color, n]) => color === '#ffcb63' && !n);
      const dashed = () => paths.some(([color, n]) => color === '#60e2ff' && n);
      results['dual weapon range'] = solid() && dashed();
      paths.length = 0;
      plan = { k: 'sam', x: x + 280, y: y + 350 };
      draw();
      results['air only preview'] = !solid() && dashed() && !unitMarks.length;
      results['existing AA coverage behind preview'] = paths.some(
        ([color, n]) => color === 'rgba(96, 226, 255, 0.6)' && n,
      );
      const oldOut = run.p[0].out;
      run.p[0].out = run.p[0].use;
      paths.length = 0;
      draw();
      results['power warning for added AA'] = !dashed() && paths.some(([color, n]) => color === '#ffa382' && n);
      run.p[0].out = oldOut;
      plan = null;
      sel = new Set([sam.id]);
      run.fire(sam, enemy);
      run.bullets[0].t = run.bullets[0].duration / 2;
      paths.length = 0;
      draw();
      results['SAM interception trail'] = paths.some(([color]) => color === '#a3f4ff');
      sel = new Set([enemy.id]);
      paths.length = 0;
      draw();
      results['no enemy weapon overlay'] = !solid() && !dashed();
      for (let i = 0; i < 45; i++)
        run.add(i % 2 ? 'rifle' : 'tank', 0, x + 450 + (i % 7) * 32, y - 270 + Math.floor(i / 7) * 40);
      run.tickID++;
      sel = new Set(actors.map((a) => a.id));
      draw();
      results['dense badges never overlap'] =
        unitMarks.length > 0 &&
        unitMarks.length < 45 &&
        unitMarks.every((m) =>
          unitMarks.every(
            (b) => m === b || m.x + m.w <= b.x || m.y + m.h <= b.y || b.x + b.w <= m.x || b.y + b.h <= m.y,
          ),
        );
      return results;
    });
    assert.deepEqual(errors, []);
    for (const [key, ok] of Object.entries(tests)) assert.ok(ok, key);
    console.log('Passed', Object.keys(tests).length, 'tactical rendering checks');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
