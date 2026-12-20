'use strict';
// Exercise the Canvas overlays independently of the barracks and order UI.
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright-core');
const input = process.argv[2] || 'IronTide.html';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(input.includes('://') ? input : pathToFileURL(input).href);
    const result = await page.evaluate(async () => {
      await start(null, { country: 0, enemy: 1, map: 0, diff: 0 });
      paused = true;
      const medic = run.add('medic', 0, 2100, 6800);
      const patient = run.add('rifle', 0, 2220, 6800);
      patient.hp = patient.max - 5;
      run.command([medic], patient, 'escort', patient);
      run.tick();
      panTo({ x: (medic.x + patient.x) / 2, y: medic.y });
      choose([medic]);
      const labels = [],
        circles = [],
        lines = [];
      function spy(name, read) {
        const fn = ctx[name].bind(ctx);
        ctx[name] = (...args) => {
          read(...args);
          return fn(...args);
        };
      }
      spy('fillText', (text, x, y) => {
        if (text.startsWith('+')) labels.push({ text, x, y });
      });
      spy('stroke', () => {
        if (ctx.strokeStyle === healColor) lines.push(ctx.getLineDash().length);
      });
      spy('ellipse', (x, y, rx, ry) => circles.push({ x, y, rx, ry }));
      const checks = {};
      for (const zoom of [0.45, 1.1, 2.35]) {
        cam.z = zoom;
        bounded();
        labels.length = lines.length = circles.length = 0;
        draw();
        const pulse = labels[0];
        checks['range ' + zoom] = circles.some(
          (c) => c.x === medic.x && c.y === groundY(medic) && c.rx === D.medic.healRange && c.ry === c.rx / 2,
        );
        checks['connection ' + zoom] = lines.some((n) => n > 0);
        checks['last dose ' + zoom] = labels.length === 1 && pulse.text === '+5' && patient.hp === patient.max;
        checks['clear badges ' + zoom] =
          !!pulse &&
          unitMarks.every(
            (m) =>
              pulse.x + 12 < m.x || pulse.x - 12 > m.x + m.w || pulse.y + 10 < m.y || pulse.y - 10 > m.y + m.h,
          );
        const badge = unitMarks.find((m) => m.actor === medic);
        checks['tap medic cross ' + zoom] = !!badge && hitTest(badge.x + 9, badge.y + 9) === medic;
      }
      const enemy = run.add('medic', 1, 2080, 6950),
        other = run.add('rocket', 1, 2190, 6950);
      other.hp -= 9;
      run.tick();
      choose([enemy]);
      lines.length = labels.length = circles.length = 0;
      draw();
      checks['no enemy overlay'] =
        enemy.patient === other.id &&
        run.visible(enemy) &&
        !lines.some((n) => n > 0) &&
        !circles.some((c) => c.rx === D.medic.healRange) &&
        !labels.some((l) => l.text === '+9');
      return checks;
    });
    assert.deepEqual(errors, []);
    for (const [name, pass] of Object.entries(result)) assert.ok(pass, name);
    console.log('Passed', Object.keys(result).length, 'medic overlay checks');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
