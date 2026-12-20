// Chrome smoke test for map previews, fog of war and camera navigation.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
let url = process.argv[2] || 'http://127.0.0.1:8000/';
if (!url.includes('://')) url = pathToFileURL(url).href;
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, height] of [
      [390, 844],
      [320, 568],
      [844, 390],
      [1366, 768],
    ]) {
      const touch = width < 1000,
        errors = [];
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 1,
        isMobile: touch,
        hasTouch: touch,
        locale: 'zh-CN',
      });
      page.setDefaultTimeout(8000);
      if (url.startsWith('file:')) await page.context().setOffline(true);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url, { timeout: 45000 });
      const act = (name) =>
        page
          .locator('[data-a="' + name + '"]:visible')
          .first()
          [touch ? 'tap' : 'click']();
      const shot = async (name) => {
        if (process.env.CAPTURE)
          await page.screenshot({ path: process.env.CAPTURE + '-' + width + '-' + name + '.jpg', quality: 92 });
      };
      const fits = (id) =>
        page.locator(id).evaluate((e) => e.clientWidth >= e.scrollWidth && e.clientHeight >= e.scrollHeight);
      assert.match(await page.locator('#mapGrowth').innerText(), /2\.25/);
      assert.equal(await page.locator('#mapExtent').innerText(), '7200 × 8640');
      for (let size = 2; size <= 4; size++) {
        await act('size' + size);
        if (size > 2) await act('next');
        assert.equal(await page.locator('#startPins .basePin').count(), size);
        assert(
          await page.evaluate(() => {
            const rect = $('mapPreview').getBoundingClientRect();
            return (
              $('mapTitle').innerText === maps[opt.map] &&
              [...$('startPins').children].every((pin, s) => {
                const r = pin.getBoundingClientRect();
                return (
                  Math.abs(
                    r.left + r.width / 2 - rect.left - (rect.width * fieldStarts[opt.map][s][0]) / 1254,
                  ) < 1 &&
                  Math.abs(
                    r.top + r.height / 2 - rect.top - (rect.height * fieldStarts[opt.map][s][1]) / 1254,
                  ) < 1
                );
              })
            );
          }),
        );
        if (size === 4) await shot('setup');
        assert(await fits('#mapChoose'), 'Preview overflow at ' + width);
        await act('overview');
        assert.equal(await page.locator('#strategicMap.sizeMap .basePin').count(), size);
        assert.match(await page.locator('.mapNote').innerText(), [/鞍口/, /盐滩/, /港/][size - 2]);
        assert(await page.locator('#routeLayer').isVisible());
        await page.locator('#toggleRoutes')[touch ? 'tap' : 'click']();
        assert(!(await page.locator('#routeLayer').isVisible()));
        await page.locator('#toggleRoutes')[touch ? 'tap' : 'click']();
        if (size === 4) await shot('compare');
        assert(await fits('#popup'), 'Overview overflow at ' + width);
        if (size === 4) await page.keyboard.press('Escape');
        else await act('back');
      }
      await act('start');
      await page.waitForFunction('run && !loading && run.result === -1', undefined, { timeout: 45000 });
      const initial = await page.evaluate(() => {
        run.add('rifle', 1, W / 2, H / 2);
        run.add('rifle', 1, base().x + 175, base().y);
        return { cam, selection: [...sel], order: base().order };
      });
      await shot('play');
      await act('overview');
      assert(await page.evaluate(() => paused && modal === 'overview'));
      assert.equal(await page.locator('#strategicMap .basePin').count(), 4);
      assert.equal(await page.locator('#strategicMap .oilPin').count(), 4);
      assert.equal(await page.locator('#strategicMap .unitPin').count(), 1);
      const visibleOre = await page.evaluate(
        () => run.ores.filter((o) => dist(o, base()) <= run.sight(base())).length,
      );
      assert(visibleOre > 0);
      assert.equal(await page.locator('#strategicMap .orePin').count(), visibleOre);
      assert(await fits('#popup'));
      await shot('map');
      await act('back');
      assert(await page.evaluate(() => !paused && !modal));
      assert.deepEqual(await page.evaluate(() => cam), initial.cam);
      if (touch) await act('overview');
      else await page.keyboard.press('v');
      if (width === 390) {
        await page.setViewportSize({ width: height, height: width });
        await page.waitForFunction(() => vw > vh && vw === stage.clientWidth && vh === stage.clientHeight);
      }
      const board = page.locator('#strategicMap');
      const rect = await board.boundingBox();
      const frame = await page.locator('#cameraFrame').boundingBox();
      const { vw, vh } = await page.evaluate(() => ({ vw, vh }));
      assert(Math.abs(frame.width - (rect.width * vw) / initial.cam.z / 7200) < 1);
      assert(Math.abs(frame.height - (rect.height * vh * 2) / initial.cam.z / 8640) < 1);
      await board[touch ? 'tap' : 'click']({ position: { x: 0.73 * rect.width, y: 0.68 * rect.height } });
      assert(await page.evaluate(() => !paused && !modal));
      const after = await page.evaluate(() => ({ cam, selection: [...sel], order: base().order }));
      assert(Math.abs(after.cam.x / 7200 - 0.73) < 1.5 / rect.width);
      // Camera y is measured on the projected surface. An elevated target
      // must appear at the viewport center after jumping from the map.
      assert(await page.evaluate(() => Math.abs(project({ x: cam.x, y: H * 0.68 }).y - vh / 2) < 18));
      assert.deepEqual(after.selection, initial.selection);
      assert.deepEqual(after.order, initial.order);
      assert.deepEqual(errors, []);
      await page.close();
      console.log('OK map overview', width, height);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
