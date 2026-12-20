'use strict';
// Check mobile camera picking against the triangles in the actual game.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const name = process.argv[2] || 'IronTide.html',
  url = name.includes('://') ? name : pathToFileURL(name).href;
async function check(software) {
  const browser = await chromium.launch({ channel: 'chrome', args: software ? ['--disable-webgl'] : [] });
  try {
    const page = await browser.newPage({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(60000);
    await page.goto(url);
    for (let map = 0; map < 3; map++) {
      const q = await page.evaluate(
        async ({ map }) => {
          await start(null, { map, country: 0, diff: 0, enemies: [1, 2, 3] });
          paused = true;
          cam.z = 2.35;
          draw();
          let maxDrift = 0,
            tested = 0,
            gradeErrors = 0;
          const world = run.world,
            offsets = [0.01, 10, 20, 30, 39.99];
          let hill = null;
          for (let i = 0; i < N; i++) {
            if (world.steep(i)) continue;
            const p = center(i);
            if (world.mask[0][i]) {
              const grade = clamp(Math.round(groundHeight(p.x, p.y) / 4), -8, 13);
              if (world.height[i] !== grade) gradeErrors++;
              if (!hill && grade >= 5 && p.x > 900 && p.x < W - 900 && p.y > 900 && p.y < H - 900) hill = p;
            }
            for (const dx of offsets)
              for (const dy of offsets) {
                const x = p.x - 20 + dx,
                  y = p.y - 20 + dy;
                const depth = unprojectY(x, terrainY(x, y));
                maxDrift = Math.max(maxDrift, Math.abs(depth - y));
                tested++;
              }
          }
          const vehicle = run.add('tank', 0, hill.x, hill.y);
          choose([vehicle]);
          run.tickID++;
          panTo(vehicle);
          draw();
          const pt = project(vehicle);
          const initial = hitTest(pt.x, pt.y - 10 * cam.z) === vehicle;
          zoomTo(0.8, pt.x, pt.y);
          const focus = locate(pt.x, pt.y);
          const drift = dist(focus, vehicle);
          const near = riseFactor();
          zoomTo(2.35, pt.x, pt.y);
          draw();
          const again = hitTest(pt.x, pt.y - 10 * cam.z) === vehicle;
          const pixel = ctx.getImageData(34, 36, 16, 16).data;
          const colors = new Set(new Uint32Array(pixel.buffer)).size;
          const pitch = riseFactor() - near;
          return {
            driver: terrain.relief.software ? 'CPU' : 'WebGL',
            tested,
            peak: terrain.relief.peak,
            low: terrain.relief.floor,
            maxDrift,
            drift,
            gradeErrors,
            colors,
            initial,
            again,
            pitch,
          };
        },
        { map },
      );
      console.log('map', map, q.driver, q.tested, 'points', q.low, 'to', q.peak, 'pick error', q.maxDrift);
      assert.equal(q.driver, software ? 'CPU' : 'WebGL');
      assert(q.peak > 180 && (map !== 1 || q.low < -90));
      assert(q.tested > 600000 && q.maxDrift < 0.001 && q.drift < 0.001);
      assert(q.initial && q.again && q.colors > 8);
      assert.equal(q.gradeErrors, 0);
      assert(software ? q.pitch === 0 : q.pitch > 0.2);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
(async () => {
  await check(false);
  await check(true);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
